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
  albedo: string;
  normal: string;
  roughness?: string;
  contrast: number;
  warmth: [number, number, number];
}

const CURATED_PBR_SETS: Partial<Record<PbrSurfaceKind, CuratedPbrAssetUrls>> = {
  wood_grain: {
    albedo: './textures/walnut_wood.jpg',
    normal: './textures/walnut_wood_normal.png',
    roughness: './textures/walnut_wood_roughness.png',
    contrast: 0.78,
    warmth: [1.03, 0.99, 0.94],
  },
  burled_wood: {
    albedo: './textures/walnut_wood.jpg',
    normal: './textures/walnut_wood_normal.png',
    roughness: './textures/walnut_wood_roughness.png',
    contrast: 0.65,
    warmth: [1.04, 0.98, 0.94],
  },
  brushed_metal: {
    albedo: './textures/antique_brass.jpg',
    normal: './textures/antique_brass_normal.png',
    roughness: './textures/antique_brass_roughness.png',
    contrast: 0.55,
    warmth: [1.02, 1.0, 0.96],
  },
  linen_weave: {
    albedo: './textures/card_linen.jpg',
    normal: './textures/card_linen_normal.png',
    roughness: './textures/card_linen_roughness.png',
    contrast: 0.52,
    warmth: [1.01, 1.01, 0.98],
  },
  wool_baize: {
    albedo: './textures/felt_baize_neutral.jpg',
    normal: './textures/felt_baize_normal.png',
    roughness: './textures/felt_baize_roughness.png',
    contrast: 0.62,
    warmth: [0.99, 1.02, 0.99],
  },
  veined_slate: {
    albedo: './textures/marble_emerald_albedo.jpg',
    normal: './textures/marble_emerald_normal.jpg',
    roughness: './textures/marble_emerald_roughness.jpg',
    contrast: 0.68,
    warmth: [0.98, 1.0, 1.03],
  },
  honed_stone: {
    albedo: './textures/marble_emerald_albedo.jpg',
    normal: './textures/marble_emerald_normal.jpg',
    roughness: './textures/marble_emerald_roughness.jpg',
    contrast: 0.52,
    warmth: [1.01, 0.99, 0.97],
  },
};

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

function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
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
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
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
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildInitialFallbackSet(
  kind: PbrSurfaceKind,
  anisotropy: number,
  size = 256,
): PbrTextureSet {
  if (kind === 'smooth_ceramic') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const height = new Float32Array(64 * 64);
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        height[y * 64 + x] = valueNoiseTileable(x, y, 64, 401) * 0.15;
      }
    }
    const normalMap = buildNormalFromHeight(height, 64, 0.6, anisotropy);
    return {
      map: null,
      normalMap,
      roughness: 0.32,
      metalness: 0.02,
      normalScale: 0.08,
    };
  }

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  let roughness = 0.72;
  let metalness = 0.02;
  let normalStrength = 2.6;
  let normalScale = 0.52;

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
        roughness = 0.74;
        normalStrength = 3.4;
        normalScale = 0.54;
        const pebble = fbmTileable(u, v, 32, 3, 167);
        const hideCrease = fbmTileable(u, v, 8, 2, 193);
        const dome = Math.pow(pebble, 0.84);
        hVal = dome * 0.75 + hideCrease * 0.25;
        lum = 0.80 + (dome - 0.5) * 0.16 + (hideCrease - 0.5) * 0.07;
        rTint = 1.02;
        gTint = 0.99;
        bTint = 0.96;
      } else if (kind === 'brushed_metal') {
        roughness = 0.26;
        metalness = 0.90;
        normalStrength = 1.8;
        normalScale = 0.28;
        const brush = valueNoiseTileable(u * 16, v * 128, 128, 277);
        const patina = fbmTileable(u, v, 6, 3, 307);
        hVal = brush * 0.55 + patina * 0.45;
        lum = 0.86 + (brush - 0.5) * 0.10 + (patina - 0.5) * 0.10;
        rTint = 1.02;
        gTint = 1.0;
        bTint = 0.95;
      } else if (kind === 'linen_weave') {
        roughness = 0.90;
        normalStrength = 3.2;
        normalScale = 0.46;
        const slub = fbmTileable(u, v, 24, 3, 53);
        const fine = valueNoiseTileable(u * 96, v * 96, 96, 71);
        hVal = fine * 0.65 + slub * 0.35;
        lum = 0.86 + (fine - 0.5) * 0.08 + (slub - 0.5) * 0.06;
      } else if (kind === 'wool_baize') {
        roughness = 0.94;
        normalStrength = 2.8;
        normalScale = 0.42;
        const fiber = valueNoiseTileable(u * 128, v * 128, 128, 211);
        const brush = fbmTileable(u, v, 16, 3, 239);
        hVal = fiber * 0.65 + brush * 0.35;
        lum = 0.84 + (fiber - 0.5) * 0.10 + (brush - 0.5) * 0.08;
      } else if (kind === 'veined_slate' || kind === 'honed_stone') {
        roughness = kind === 'honed_stone' ? 0.60 : 0.54;
        normalStrength = 2.4;
        normalScale = 0.40;
        const baseStone = fbmTileable(u, v, 8, 4, 89);
        const vein = Math.max(0, 1.0 - Math.abs(fbmTileable(u + baseStone * 0.1, v, 6, 3, 131) - 0.5) * 24);
        hVal = baseStone * 0.85 - vein * 0.15;
        lum = 0.82 + (baseStone - 0.5) * 0.14 + vein * 0.16;
      } else {
        // wood_grain / burled_wood fine linear pore grain (zero coarse contour rings!)
        roughness = kind === 'burled_wood' ? 0.48 : 0.64;
        normalStrength = 2.6;
        normalScale = 0.48;
        const streak = fbmTileable(u * 0.35, v, 12, 4, 19);
        const pores = valueNoiseTileable(u * 24, v * 128, 128, 29);
        hVal = streak * 0.62 + pores * 0.38;
        lum = 0.82 + (streak - 0.5) * 0.16 + (pores - 0.5) * 0.09;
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
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const normalMap = buildNormalFromHeight(height, size, normalStrength, anisotropy);
  return { map, normalMap, roughness, metalness, normalScale };
}

function loadImageAsync(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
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
  private floorCache = new Map<string, THREE.CanvasTexture>();
  private readonly maxAnisotropy: number;
  private disposed = false;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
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
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    this.loadingKinds.add(kind);

    const shortEdge =
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
        : 800;
    // Mobile caps 3x3-tiled PBR detail maps at 256px (768 effective surface texels across 780px DPR-2 phone!) so 1K grain fits cleanly inside <= 42 MB VRAM!
    const dim = shortEdge < 500 ? 256 : 512;

    void Promise.all([
      loadImageAsync(spec.albedo),
      loadImageAsync(spec.normal),
      spec.roughness ? loadImageAsync(spec.roughness) : Promise.resolve(null),
    ]).then(([albedoImg, normalImg, roughImg]) => {
      if (this.disposed || !albedoImg || !normalImg) return;

      // Luminance-normalize curated photographic albedo around 0.86 neutral so GLB vertexColors tint species cleanly!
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
        const norm = Math.max(0.54, Math.min(1.06, 0.86 + (lum - meanLum) * spec.contrast));
        d[i] = Math.min(255, Math.round(norm * spec.warmth[0] * 255));
        d[i + 1] = Math.min(255, Math.round(norm * spec.warmth[1] * 255));
        d[i + 2] = Math.min(255, Math.round(norm * spec.warmth[2] * 255));
      }
      actx.putImageData(idata, 0, 0);

      const newMap = new THREE.CanvasTexture(ac);
      newMap.colorSpace = THREE.SRGBColorSpace;
      newMap.wrapS = THREE.RepeatWrapping;
      newMap.wrapT = THREE.RepeatWrapping;
      newMap.generateMipmaps = true;
      newMap.minFilter = THREE.LinearMipmapLinearFilter;
      newMap.anisotropy = this.maxAnisotropy;

      const nc = document.createElement('canvas');
      nc.width = dim;
      nc.height = dim;
      nc.getContext('2d')!.drawImage(normalImg, 0, 0, dim, dim);
      const newNormal = new THREE.CanvasTexture(nc);
      newNormal.colorSpace = THREE.NoColorSpace;
      newNormal.wrapS = THREE.RepeatWrapping;
      newNormal.wrapT = THREE.RepeatWrapping;
      newNormal.generateMipmaps = true;
      newNormal.minFilter = THREE.LinearMipmapLinearFilter;
      newNormal.anisotropy = this.maxAnisotropy;

      let newRough: THREE.CanvasTexture | null = null;
      if (roughImg) {
        const rc = document.createElement('canvas');
        rc.width = Math.max(128, dim >> 1);
        rc.height = Math.max(128, dim >> 1);
        rc.getContext('2d')!.drawImage(roughImg, 0, 0, rc.width, rc.height);
        newRough = new THREE.CanvasTexture(rc);
        newRough.colorSpace = THREE.NoColorSpace;
        newRough.wrapS = THREE.RepeatWrapping;
        newRough.wrapT = THREE.RepeatWrapping;
        newRough.generateMipmaps = true;
        newRough.minFilter = THREE.LinearMipmapLinearFilter;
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
          // Clear, translucent, specular optical glass lens / crystal tumbler!
          mat.map = null;
          mat.normalMap = null;
          mat.transparent = true;
          mat.opacity = 0.34;
          mat.roughness = 0.04;
          mat.metalness = 0.14;
          mat.envMapIntensity = 1.45;
          mat.depthWrite = false;
          mat.needsUpdate = true;
        }
      }
    });
  }

  /**
   * Wide 8.2m-radius perspective-grounded architectural room floor at y = -0.74m:
   * Eliminates 100% of cyclorama floor cutoffs in corners/portrait viewports while baking a soft feathered
   * under-table multiply contact shadow directly beneath the pedestal/legs!
   */
  public getGroundedFloorTexture(worldId: CanonicalWorldId): THREE.CanvasTexture {
    const existing = this.floorCache.get(worldId);
    if (existing) return existing;

    for (const old of this.floorCache.values()) old.dispose();
    this.floorCache.clear();

    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    const palettes: Record<
      CanonicalWorldId,
      { base: string; plankA: string; plankB: string; rugBorder?: string; rugFill?: string; shadow: string; edge: string }
    > = {
      park_bench: {
        base: '#403628',
        plankA: '#4E4231',
        plankB: '#382E22',
        rugBorder: '#6D5B3E',
        rugFill: '#453A2A',
        shadow: '14, 10, 5',
        edge: '#2C271D',
      },
      kitchen_morning: {
        base: '#4F3724',
        plankA: '#5E422C',
        plankB: '#442F1E',
        rugBorder: '#856242',
        rugFill: '#525847',
        shadow: '20, 12, 6',
        edge: '#38271B',
      },
      aquarium_slate: {
        base: '#142630',
        plankA: '#1A313D',
        plankB: '#11202A',
        rugBorder: '#336B70',
        rugFill: '#18303A',
        shadow: '3, 10, 14',
        edge: '#0C1A22',
      },
      conservatory_hearth: {
        base: '#4A2C20',
        plankA: '#5C3728',
        plankB: '#3D231A',
        rugBorder: '#B07B42',
        rugFill: '#6E2B24',
        shadow: '18, 9, 5',
        edge: '#2F1B14',
      },
      pullman_express: {
        base: '#311C15',
        plankA: '#40241B',
        plankB: '#281610',
        rugBorder: '#A67B38',
        rugFill: '#561E1C',
        shadow: '12, 6, 4',
        edge: '#1E151A',
      },
      velvet_club: {
        base: '#2F1B15',
        plankA: '#3D231B',
        plankB: '#251510',
        rugBorder: '#9A7130',
        rugFill: '#481B1D',
        shadow: '12, 6, 4',
        edge: '#20130F',
      },
    };

    const pal = palettes[worldId];
    ctx.fillStyle = pal.base;
    ctx.fillRect(0, 0, size, size);

    if (worldId === 'park_bench' || worldId === 'aquarium_slate') {
      // Fine architectural flagstone / terrazzo tiles (~45cm slabs across 12m disc, never oversized blocks!)
      const step = 20;
      for (let y = 0; y < size; y += step) {
        const rowShift = ((y / step) % 2) * (step * 0.5);
        for (let x = -step; x < size + step; x += step) {
          const h = hash2d(Math.floor(x / step), Math.floor(y / step), 77);
          ctx.fillStyle = h > 0.5 ? pal.plankA : pal.plankB;
          ctx.fillRect(x + rowShift + 1, y + 1, step - 2, step - 2);
        }
      }
    } else {
      // Fine hardwood parquet floorboards (~18cm x 75cm strips across 12m disc!)
      const plankH = 8;
      const plankW = 34;
      for (let y = 0; y < size; y += plankH) {
        const shift = ((y / plankH) % 3) * 11;
        for (let x = -plankW; x < size + plankW; x += plankW) {
          const h = hash2d(Math.floor(x / plankW), Math.floor(y / plankH), 31);
          ctx.fillStyle = h > 0.48 ? pal.plankA : pal.plankB;
          ctx.fillRect(x + shift + 0.5, y + 0.5, plankW - 1, plankH - 1);
        }
      }
    }

    const half = size * 0.5;
    // Floor disc is centered at (0, -0.74, 0) with radius = 7.6m:
    // Canvas y = 0 corresponds to world z = -7.6m (far vista behind chairs); canvas y = size corresponds to world z = +7.6m (near player)!
    // Woven parlor rug / brass terrazzo inlay ring centered directly beneath the table (0, 0) (r = ~2.25m -> 0.148 * size)
    if (pal.rugFill && pal.rugBorder) {
      const rugR = size * 0.148;
      ctx.fillStyle = pal.rugFill;
      ctx.beginPath();
      ctx.arc(half, half, rugR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.rugBorder;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(half, half, rugR - 8, 0, Math.PI * 2);
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // Tight soft feathered under-table multiply contact shadow directly under table pedestal/legs (r = 0 .. 0.76m — never darkening foreground floor!)
    const contactR = size * 0.050;
    const contact = ctx.createRadialGradient(half, half, size * 0.008, half, half, contactR);
    contact.addColorStop(0.0, `rgba(${pal.shadow}, 0.50)`);
    contact.addColorStop(0.60, `rgba(${pal.shadow}, 0.22)`);
    contact.addColorStop(1.0, `rgba(${pal.shadow}, 0.0)`);
    ctx.fillStyle = contact;
    ctx.fillRect(0, 0, size, size);

    // Subtle outer corner vignette so foreground & side floor corners stay warm, visible, and grounded
    const vig = ctx.createRadialGradient(half, half, size * 0.24, half, half, half * 0.96);
    vig.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
    vig.addColorStop(0.78, 'rgba(10, 6, 3, 0.16)');
    vig.addColorStop(1.0, pal.edge);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);

    // Directional Far-Horizon Alpha Feather:
    // Keep 100% opaque floor under the table, below the tray, and in ALL lower/side corners (z >= -1.35m),
    // while feathering alpha smoothly to 0 across z = -1.35m .. -2.65m so the upper 45% of the screen reveals the full unobstructed 2:1 room/park/aquarium vista!
    const zOpaqueEndY = half * (1 - 1.35 / 7.6); // ~0.411 * size
    const zClearStartY = half * (1 - 2.65 / 7.6); // ~0.325 * size
    const imgData = ctx.getImageData(0, 0, size, size);
    const px = imgData.data;
    for (let y = 0; y < size; y += 1) {
      let zAlpha = 1.0;
      if (y <= zClearStartY) {
        zAlpha = 0.0;
      } else if (y < zOpaqueEndY) {
        const t = (y - zClearStartY) / Math.max(1e-4, zOpaqueEndY - zClearStartY);
        zAlpha = t * t * (3 - 2 * t);
      }
      for (let x = 0; x < size; x += 1) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const rNorm = Math.hypot(dx, dy);
        const rAlpha = rNorm <= 0.88 ? 1.0 : rNorm >= 0.99 ? 0.0 : 1.0 - (rNorm - 0.88) / 0.11;
        px[(y * size + x) * 4 + 3] = Math.round(255 * zAlpha * rAlpha);
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    this.floorCache.set(worldId, tex);
    return tex;
  }

  public dispose(): void {
    this.disposed = true;
    for (const p of this.cache.values()) {
      p.map?.dispose();
      p.normalMap?.dispose();
      p.roughnessMap?.dispose();
    }
    this.cache.clear();
    this.boundMaterials.clear();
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
