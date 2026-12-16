import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CanonicalWorldId, SeatCompass6Max } from '../../core/types';
import { isNavigatorOffline, lookupCachedArrayBuffer } from '../../pwa/offlineImages';
import {
  normalizePokerSeatKey,
  type BlackjackShoeVisualState,
  type PokerBlackjackVisualState,
  type PokerSeatKey,
} from '../DirectorVisualContract';
import {
  HUMAN_SOUTH_POKER_SEAT,
  TABLE_WORLD_SPECS,
  type SeatPoseSpec,
} from '../tables/TableRegistry';

export const MAX_CLAY_CHIP_INSTANCES = 256;
export const CHIP_RADIUS_M = 0.0195;
export const CHIP_HEIGHT_M = 0.0034;
export const CHIP_MAX_JITTER_M = 0.00115; // <= 1.2mm organic hand-stacked offset

export interface ChipDenominationDef {
  index: number;
  value: number;
  label: string;
  bodyHex: string;
  stripeHex: string;
  inlayHex: string;
  textHex: string;
}

export const CHIP_DENOMINATIONS: readonly ChipDenominationDef[] = [
  {
    index: 0,
    value: 1,
    label: '$1',
    bodyHex: '#F3ECE0',
    stripeHex: '#1F538D',
    inlayHex: '#FFFDF8',
    textHex: '#183C68',
  },
  {
    index: 1,
    value: 5,
    label: '$5',
    bodyHex: '#BE1E27',
    stripeHex: '#F7F1E2',
    inlayHex: '#FBF5E8',
    textHex: '#9C151D',
  },
  {
    index: 2,
    value: 25,
    label: '$25',
    bodyHex: '#147A4B',
    stripeHex: '#E0B446',
    inlayHex: '#FAF4E3',
    textHex: '#105A37',
  },
  {
    index: 3,
    value: 100,
    label: '$100',
    bodyHex: '#1B1D24',
    stripeHex: '#E4B84D',
    inlayHex: '#232630',
    textHex: '#F6D67A',
  },
  {
    index: 4,
    value: 500,
    label: '$500',
    bodyHex: '#5A287D',
    stripeHex: '#D8DFE8',
    inlayHex: '#F5F0FA',
    textHex: '#461B66',
  },
] as const;

export interface ChipStackColumn {
  denomIndex: number;
  value: number;
  count: number;
}

/**
 * Pure deterministic breakdown of a chip amount into casino denominations ($500/$100/$25/$5/$1)
 * grouped into visually balanced vertical stacks (<= maxChipsPerColumn per column, bounded by maxTotalChips).
 */
export function decomposeChipsToStacks(
  amount: number,
  maxTotalChips = 36,
  maxChipsPerColumn = 12,
): ChipStackColumn[] {
  const cleanAmount = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (cleanAmount <= 0 || maxTotalChips <= 0) return [];

  const desc = [...CHIP_DENOMINATIONS].sort((a, b) => b.value - a.value);
  const rawCounts: Array<{ denomIndex: number; value: number; count: number }> = [];
  let rem = cleanAmount;

  for (const d of desc) {
    if (rem >= d.value) {
      const cnt = Math.floor(rem / d.value);
      rem -= cnt * d.value;
      rawCounts.push({ denomIndex: d.index, value: d.value, count: cnt });
    }
  }
  if (rawCounts.length === 0) {
    rawCounts.push({ denomIndex: 0, value: 1, count: 1 });
  }

  // Cap total physical chips while preserving denomination presence proportionally
  const totalRaw = rawCounts.reduce((acc, c) => acc + c.count, 0);
  const scaled = rawCounts.map((entry) => ({ ...entry }));
  if (totalRaw > maxTotalChips) {
    let remainingBudget = maxTotalChips;
    for (let i = 0; i < scaled.length; i += 1) {
      const reserveRest = scaled.length - 1 - i;
      const share = Math.max(
        1,
        Math.round((scaled[i].count / totalRaw) * maxTotalChips),
      );
      const capped = Math.min(scaled[i].count, Math.max(1, remainingBudget - reserveRest), share);
      scaled[i].count = capped;
      remainingBudget = Math.max(0, remainingBudget - capped);
    }
  }

  const columns: ChipStackColumn[] = [];
  const colCap = Math.max(1, maxChipsPerColumn);
  for (const item of scaled) {
    let left = item.count;
    while (left > 0) {
      const take = Math.min(colCap, left);
      columns.push({
        denomIndex: item.denomIndex,
        value: item.value,
        count: take,
      });
      left -= take;
    }
  }
  return columns;
}

/**
 * Deterministic low-discrepancy jitter in [-1, +1] so chip stacks look hand-stacked
 * without shimmering frame-to-frame.
 */
function deterministicJitter(seedA: number, seedB: number): number {
  const s = Math.sin(seedA * 127.1 + seedB * 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2.0 - 1.0;
}

/**
 * Builds a lean 14-segment beveled Monte Carlo casino clay chip BufferGeometry (r = 0.0195m, h = 0.0034m, 98 tris/chip <= 100!)
 * with baked inter-chip & felt-contact vertex AO (`color`), Paulson clay bump-map UV alignment, and clean dual-zone UVs:
 *  - Top cap: u in [0.02..0.48], v in [0.02..0.98] -> left half of denomination atlas + recessed inlay bump ring
 *  - Milled outer rim + dark grounded bottom foot: u in [0.52..0.98], v in [0.05..0.95] -> right half 6-spot edge stripes & 24 reed flutes!
 */
function buildBeveledClayChipGeometry(
  radius = CHIP_RADIUS_M,
  height = CHIP_HEIGHT_M,
  radialSegs = 14,
): THREE.BufferGeometry {
  const hy = height * 0.5;
  const bev = Math.min(0.00062, height * 0.20);
  const rInner = radius - bev;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // 1. Top Cap (+Y, 14 tris — procedural Paulson bumpMap delivers recessed inlay dish & crown bevel at 0 extra tris!)
  const topCenter = 0;
  positions.push(0, hy, 0);
  normals.push(0, 1, 0);
  uvs.push(0.25, 0.5);
  colors.push(0.99, 0.99, 0.98);

  for (let i = 0; i <= radialSegs; i += 1) {
    const a = (i / radialSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * rInner, hy, sa * rInner);
    normals.push(0, 1, 0);
    uvs.push(0.25 + ca * 0.225, 0.5 - sa * 0.45);
    colors.push(1.0, 1.0, 1.0);
  }
  for (let i = 0; i < radialSegs; i += 1) {
    indices.push(topCenter, topCenter + 1 + i + 1, topCenter + 1 + i);
  }

  // 2. Beveled Milled Outer Rim + Baked Felt-Contact / Inter-Chip AO Skirt (4 rings = 84 tris -> 98 tris total/chip!)
  const rimProfile: Array<[number, number, number, number, number, number]> = [
    [rInner, hy, 0.35, 0.937, 0.94, 0.98],
    [radius, hy - bev, 0.96, 0.280, 0.78, 0.95],
    [radius, -hy + bev * 0.85, 0.98, -0.140, 0.24, 0.78],
    [rInner * 0.985, -hy, 0.72, -0.690, 0.06, 0.44],
  ];
  const rimBase = positions.length / 3;
  const stride = radialSegs + 1;
  for (let r = 0; r < rimProfile.length; r += 1) {
    const [rad, yVal, nr, ny, vCoord, shade] = rimProfile[r];
    for (let i = 0; i <= radialSegs; i += 1) {
      const frac = i / radialSegs;
      const a = frac * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * rad, yVal, sa * rad);
      normals.push(ca * nr, ny, sa * nr);
      uvs.push(0.51 + frac * 0.48, vCoord);
      colors.push(shade, shade * 0.99, shade * 0.97);
    }
  }
  for (let r = 0; r < rimProfile.length - 1; r += 1) {
    for (let i = 0; i < radialSegs; i += 1) {
      const a = rimBase + r * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Paints a paired 512x640 procedural clay micro-grain & 24-flute milled edge-reed bump map
 * matching buildClayChipAtlasTexture() UVs so overhead warm lamps pick up tactile Paulson clay relief!
 */
function buildClayChipBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const rowH = 128;
  const width = 512;
  const height = rowH * CHIP_DENOMINATIONS.length;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, width, height);

    CHIP_DENOMINATIONS.forEach((_denom, idx) => {
      const y0 = idx * rowH;
      const cx = 128;
      const cy = y0 + 64;

      // Subtle Paulson clay composite micro-grain speckles on top face
      for (let g = 0; g < 160; g += 1) {
        const ang = deterministicJitter(idx * 31 + g, 4.7) * Math.PI;
        const dist = (0.5 + 0.5 * deterministicJitter(idx * 17 + g, 9.3)) * 58;
        const gx = cx + Math.cos(ang) * dist;
        const gy = cy + Math.sin(ang) * dist;
        ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
        ctx.fillRect(gx, gy, 1.8, 1.8);
      }

      // Recessed center inlay mold-step ring + outer crown bevel ridge
      ctx.beginPath();
      ctx.arc(cx, cy, 43, 0, Math.PI * 2);
      ctx.strokeStyle = '#3A3A3A';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.strokeStyle = '#C8C8C8';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // 24 crisp vertical milled clay edge-reed flutes along right-half rim band!
      const flutes = 24;
      const step = 256 / flutes;
      for (let f = 0; f < flutes; f += 1) {
        const fx = 256 + f * step;
        ctx.fillStyle = '#505050';
        ctx.fillRect(fx, y0 + 8, step * 0.38, rowH - 16);
        ctx.fillStyle = '#B8B8B8';
        ctx.fillRect(fx + step * 0.42, y0 + 8, step * 0.36, rowH - 16);
      }
      // Top & bottom chamfer bevel dark seams on rim
      ctx.fillStyle = '#383838';
      ctx.fillRect(256, y0, 256, 8);
      ctx.fillRect(256, y0 + rowH - 8, 256, 8);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paints a single 512x640 atlas containing all 5 Monte Carlo clay chip denominations
 * (top medallion inlay in left half, 6-spot milled clay rim stripes in right half).
 */
function buildClayChipAtlasTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const rowH = 128;
  const width = 512;
  const height = rowH * CHIP_DENOMINATIONS.length; // 640
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    CHIP_DENOMINATIONS.forEach((denom, idx) => {
      const y0 = idx * rowH;
      const cx = 128;
      const cy = y0 + 64;

      // Left half: chip top face medallion
      ctx.fillStyle = denom.bodyHex;
      ctx.fillRect(0, y0, 256, rowH);

      // 6 radial clay edge-spot stripes wrapping from rim toward center inlay
      const numSpots = 6;
      for (let s = 0; s < numSpots; s += 1) {
        const a0 = (s / numSpots) * Math.PI * 2 - 0.17;
        const a1 = a0 + 0.34;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 62, a0, a1);
        ctx.closePath();
        ctx.fillStyle = denom.stripeHex;
        ctx.fill();
      }

      // Recessed matte clay ring & inner crown bezel
      ctx.beginPath();
      ctx.arc(cx, cy, 43, 0, Math.PI * 2);
      ctx.fillStyle = denom.bodyHex;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fillStyle = denom.inlayHex;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.strokeStyle = denom.stripeHex;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Bold casino denomination numeral
      ctx.fillStyle = denom.textHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = denom.label.length >= 4 ? '900 22px Georgia, serif' : '900 28px Georgia, serif';
      ctx.fillText(denom.label, cx, cy + 1);

      // Right half: continuous milled rim band with 6 crisp contrasting clay edge-spots
      ctx.fillStyle = denom.bodyHex;
      ctx.fillRect(256, y0, 256, rowH);

      const spotStep = 256 / numSpots;
      ctx.fillStyle = denom.stripeHex;
      for (let s = 0; s < numSpots; s += 1) {
        const sx = 256 + s * spotStep + spotStep * 0.24;
        ctx.fillRect(sx, y0 + 4, spotStep * 0.44, rowH - 8);
      }

      // Subtle dark milled clay grooves near top/bottom chamfers + 24 vertical milled edge-reed ticks
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(256, y0, 256, 10);
      ctx.fillRect(256, y0 + rowH - 10, 256, 10);
      const reedStep = 256 / 24;
      for (let r = 0; r < 24; r += 1) {
        const rx = 256 + r * reedStep;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(rx, y0 + 10, reedStep * 0.32, rowH - 20);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(rx + reedStep * 0.36, y0 + 10, reedStep * 0.24, rowH - 20);
      }
      // Subtle Monte Carlo clay speckles across top medallion outer ring
      for (let g = 0; g < 64; g += 1) {
        const ang = deterministicJitter(idx * 41 + g, 2.3) * Math.PI;
        const rad = 43 + (0.5 + 0.5 * deterministicJitter(idx * 19 + g, 7.1)) * 18;
        ctx.fillStyle = g % 2 === 0 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.12)';
        ctx.fillRect(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 1.5, 1.5);
      }
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export const POKER_CHIP_ELLIPSE_BOUNDS = {
  maxAbsX: 0.36,
  minZ: -0.25,
  maxZ: 0.26,
  ellipseCenterZ: 0.005,
  ellipseRadiusZ: 0.265,
} as const;

export const POKER_PUCK_ROUGHNESS = 0.78;
export const POKER_PUCK_METALNESS = 0.08;

function clampToInnerFeltEllipse(x: number, z: number): [number, number] {
  const cx = THREE.MathUtils.clamp(x, -POKER_CHIP_ELLIPSE_BOUNDS.maxAbsX, POKER_CHIP_ELLIPSE_BOUNDS.maxAbsX);
  const cz = THREE.MathUtils.clamp(z, POKER_CHIP_ELLIPSE_BOUNDS.minZ, POKER_CHIP_ELLIPSE_BOUNDS.maxZ);
  const nx = cx / POKER_CHIP_ELLIPSE_BOUNDS.maxAbsX;
  const nz = (cz - POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ) / POKER_CHIP_ELLIPSE_BOUNDS.ellipseRadiusZ;
  const r2 = nx * nx + nz * nz;
  if (r2 <= 1.0) return [cx, cz];
  const invR = 0.985 / Math.sqrt(r2);
  return [
    cx * invR,
    POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ + (cz - POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ) * invR,
  ];
}

const PUCK_ATLAS_CELLS: ReadonlyArray<{
  index: number;
  label: 'D' | 'SB' | 'BB';
  bgHex: string;
  rimHex: string;
  textHex: string;
  keylineHex: string;
}> = [
  { index: 0, label: 'D', bgHex: '#EFE2C6', rimHex: '#C99B3B', textHex: '#120E09', keylineHex: '#FAF3E1' },
  { index: 1, label: 'SB', bgHex: '#2068B8', rimHex: '#ECC25E', textHex: '#FFFFFF', keylineHex: '#0D2F59' },
  { index: 2, label: 'BB', bgHex: '#9E1922', rimHex: '#ECC25E', textHex: '#FFF8E8', keylineHex: '#46080C' },
] as const;

/**
 * Packs D, SB, and BB puck faces + brushed antique-brass rim/contact-shadow band into 1 single
 * 3x1 (768x256) canvas atlas so ALL 3 poker pucks render in strictly 1 single InstancedMesh draw call!
 */
function buildPuckAtlasTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const cellW = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = cellW * PUCK_ATLAS_CELLS.length; // 768
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (const def of PUCK_ATLAS_CELLS) {
      const x0 = def.index * cellW;
      const cx = x0 + cellW * 0.5;
      const cy = 102; // Top 80% of cell (y in [0..204]) -> top puck medallion

      // Top medallion background
      const grad = ctx.createRadialGradient(cx - 18, cy - 18, 10, cx, cy, 100);
      grad.addColorStop(0, def.bgHex);
      grad.addColorStop(0.84, def.bgHex);
      grad.addColorStop(1, def.rimHex);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, cellW, 206);

      // Engraved double antique-brass bezel ring
      ctx.beginPath();
      ctx.arc(cx, cy, 88, 0, Math.PI * 2);
      ctx.strokeStyle = def.rimHex;
      ctx.lineWidth = 8.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 76, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(20, 14, 8, 0.44)';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Bold high-contrast matte enamel Monte Carlo serif puck lettering (zero blown-out specular glare!)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = def.label === 'D' ? '900 94px Georgia, serif' : '900 72px Georgia, serif';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = def.keylineHex;
      ctx.lineWidth = 6.5;
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeText(def.label, cx, cy + 3);
      }
      ctx.fillStyle = def.textHex;
      ctx.fillText(def.label, cx, cy + 3);

      // Bottom 20% strip (y in [206..255]) -> brushed antique-brass beveled side rim + grounded drop-shadow foot!
      const rimGrad = ctx.createLinearGradient(x0, 206, x0, 256);
      rimGrad.addColorStop(0.0, '#E8C56E');
      rimGrad.addColorStop(0.32, def.rimHex);
      rimGrad.addColorStop(0.72, '#8F6B26');
      rimGrad.addColorStop(1.0, '#2A1D0D');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(x0, 206, cellW, 50);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-material beveled brass-and-ivory poker puck BufferGeometry (20 radial segs, 100 tris)
 * with baked felt-contact drop-shadow vertex AO on its flared bottom skirt — zero extra shadow/rim meshes!
 */
function buildBeveledPuckGeometry(
  rTop = 0.0222,
  rBottom = 0.0246,
  height = 0.0056,
  radialSegs = 20,
): THREE.BufferGeometry {
  const hy = height * 0.5;
  const bev = 0.0010;
  const rFlat = rTop - bev;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // 1. Top medallion cap (+Y -> atlas cell top circle [u: 0.13..0.87, v: 0.23..0.97])
  const topCenter = 0;
  positions.push(0, hy, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.60);
  colors.push(1, 1, 1);
  for (let i = 0; i <= radialSegs; i += 1) {
    const a = (i / radialSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * rFlat, hy, sa * rFlat);
    normals.push(0, 1, 0);
    uvs.push(0.5 + ca * 0.365, 0.60 - sa * 0.365);
    colors.push(1, 1, 1);
  }
  for (let i = 0; i < radialSegs; i += 1) {
    indices.push(topCenter, topCenter + 1 + i + 1, topCenter + 1 + i);
  }

  // 2. Beveled antique-brass rim + dark felt-contact drop-shadow foot skirt (maps to bottom 20% brass strip)
  // [radius, y, nr, ny, vCoord, shade]
  const rimProfile: Array<[number, number, number, number, number, number]> = [
    [rFlat, hy, 0.35, 0.937, 0.185, 1.0],
    [rTop, hy - bev, 0.94, 0.340, 0.145, 0.96],
    [rBottom, -hy + 0.0004, 0.98, 0.180, 0.055, 0.78],
    [rBottom + 0.0022, -hy, 0.0, 1.0, 0.015, 0.34],
  ];
  const rimBase = positions.length / 3;
  const stride = radialSegs + 1;
  for (let r = 0; r < rimProfile.length; r += 1) {
    const [rad, yVal, nr, ny, vCoord, shade] = rimProfile[r];
    for (let i = 0; i <= radialSegs; i += 1) {
      const frac = i / radialSegs;
      const a = frac * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * rad, yVal, sa * rad);
      normals.push(ca * nr, ny, sa * nr);
      uvs.push(0.06 + frac * 0.88, vCoord);
      colors.push(shade, shade * 0.98, shade * 0.94);
    }
  }
  for (let r = 0; r < rimProfile.length - 1; r += 1) {
    for (let i = 0; i < radialSegs; i += 1) {
      const a = rimBase + r * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function drawBlackjackFeltInlayCanvas(
  canvas: HTMLCanvasElement,
  activeHandIndex: number | null,
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const goldMain = '#DFB85C';
  const goldInner = 'rgba(223, 184, 92, 0.84)';
  const inkShadow = 'rgba(18, 12, 4, 0.44)';

  // Map world (wx, wz) inside [x: -0.29..+0.29, z: -0.055..+0.305] to canvas pixels
  const toPxX = (wx: number) => ((wx + 0.29) / 0.58) * width;
  const toPxY = (wz: number) => ((wz + 0.055) / 0.36) * height;
  const scaleX = width / 0.58;

  // 1. Curved Gold-Leaf Insurance Crescent ("INSURANCE PAYS 2 TO 1" — permanent Monte Carlo felt print!)
  const arcCx = toPxX(0);
  const arcCy = toPxY(0.242);
  const rOuterPx = 0.298 * scaleX;
  const rInnerPx = 0.246 * scaleX;
  const rMidPx = (rOuterPx + rInnerPx) * 0.5;
  const halfAng = 0.68;
  const aStart = -Math.PI * 0.5 - halfAng;
  const aEnd = -Math.PI * 0.5 + halfAng;

  const strokeArc = (rPx: number, lw: number, col: string) => {
    ctx.beginPath();
    ctx.arc(arcCx, arcCy, rPx, aStart, aEnd);
    ctx.strokeStyle = inkShadow;
    ctx.lineWidth = lw + 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(arcCx, arcCy, rPx, aStart, aEnd);
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.stroke();
  };
  strokeArc(rOuterPx, 3.6, goldMain);
  strokeArc(rOuterPx - 9, 1.5, goldInner);
  strokeArc(rInnerPx + 9, 1.5, goldInner);
  strokeArc(rInnerPx, 3.6, goldMain);

  const label = 'INSURANCE PAYS 2 TO 1';
  const chars = Array.from(label);
  ctx.font = '700 35px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textHalfAng = 0.58;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch === ' ') continue;
    const frac = chars.length > 1 ? i / (chars.length - 1) : 0.5;
    const ang = -Math.PI * 0.5 - textHalfAng + frac * textHalfAng * 2;
    const px = arcCx + Math.cos(ang) * rMidPx;
    const py = arcCy + Math.sin(ang) * rMidPx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang + Math.PI * 0.5);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = inkShadow;
    ctx.lineWidth = 3.5;
    ctx.strokeText(ch, 0, 1.2);
    ctx.fillStyle = goldMain;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }

  // 2. Two Crisp Monte Carlo Inlaid Gold Betting Circles cleanly SOUTH of Player Split Hands (x = +-0.124, z = +0.268)
  //    Active hand receives a luminous antique-gold halo ring + bright inner rim so player instantly sees which split hand is active!
  const spots = [-0.124, 0.124];
  spots.forEach((bx, spotIdx) => {
    const cx = toPxX(bx);
    const cy = toPxY(0.268);
    const rOut = 0.036 * scaleX;
    const rIn = 0.029 * scaleX;
    const isActiveSpot = activeHandIndex === spotIdx;

    if (isActiveSpot) {
      const aura = ctx.createRadialGradient(cx, cy, rIn * 0.65, cx, cy, rOut * 1.62);
      aura.addColorStop(0.0, 'rgba(255, 224, 128, 0.42)');
      aura.addColorStop(0.55, 'rgba(246, 200, 88, 0.30)');
      aura.addColorStop(1.0, 'rgba(246, 200, 88, 0.0)');
      ctx.beginPath();
      ctx.arc(cx, cy, rOut * 1.62, 0, Math.PI * 2);
      ctx.fillStyle = aura;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, rOut, 0, Math.PI * 2);
    ctx.fillStyle = isActiveSpot ? 'rgba(255, 224, 130, 0.22)' : 'rgba(223, 184, 92, 0.09)';
    ctx.fill();
    ctx.strokeStyle = inkShadow;
    ctx.lineWidth = isActiveSpot ? 6.5 : 5.0;
    ctx.stroke();
    ctx.strokeStyle = isActiveSpot ? '#FFE48E' : goldMain;
    ctx.lineWidth = isActiveSpot ? 4.4 : 3.0;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, rIn, 0, Math.PI * 2);
    ctx.strokeStyle = isActiveSpot ? '#FFF2BD' : goldInner;
    ctx.lineWidth = isActiveSpot ? 2.4 : 1.6;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = isActiveSpot ? 'rgba(255, 236, 165, 0.78)' : 'rgba(223, 184, 92, 0.48)';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

function buildInsuranceArcTexture(maxAnisotropy: number): {
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 636;
  drawBlackjackFeltInlayCanvas(canvas, null);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { canvas, tex };
}

function buildInsuranceArcGeometry(): THREE.BufferGeometry {
  // Flat 2-triangle quad covering x = -0.29..+0.29, z = -0.055..+0.305 at y = 0.0018m (1 draw call for Insurance Arc + 2 Gold Betting Circles!)
  const geom = new THREE.PlaneGeometry(0.58, 0.36, 1, 1);
  geom.rotateX(-Math.PI * 0.5);
  geom.translate(0, 0.0018, 0.125);
  return geom;
}

interface AnimatedPuckState {
  puckIndex: number;
  anchor: THREE.Object3D;
  curPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  initialized: boolean;
}

const SHOE_TABLE_ORIGIN = new THREE.Vector3(0.26, 0.0, -0.20);
const DISCARD_TABLE_ORIGIN = new THREE.Vector3(-0.26, 0.0, -0.20);
const SHOE_INWARD_YAW_RAD = -0.24;
const DISCARD_INWARD_YAW_RAD = 0.24;

export class PokerBlackjackPropsRig {
  public readonly root = new THREE.Group();

  private readonly loader: GLTFLoader;
  private readonly maxAnisotropy: number;
  private activeWorldId: CanonicalWorldId = 'park_bench';
  private activeMode: 'inactive' | 'poker' | 'blackjack' = 'inactive';
  private disposed = false;

  // 1-Draw Instanced 3D Clay Chips (capacity 256, 18-seg beveled Paulson clay w/ bump + felt-contact AO!)
  private readonly chipAtlasTex: THREE.CanvasTexture;
  private readonly chipBumpTex: THREE.CanvasTexture;
  private readonly chipDenomAttr: THREE.InstancedBufferAttribute;
  private readonly chipMat: THREE.MeshStandardMaterial;
  private readonly chipMesh: THREE.InstancedMesh;
  private staticChipCount = 0;
  private lastPotAmount = 0;
  private readonly activeChipTosses: Array<{
    fromX: number;
    fromZ: number;
    toX: number;
    toZ: number;
    toY: number;
    denomIndex: number;
    elapsedSec: number;
    durationSec: number;
    delaySec: number;
    spinSpeed: number;
    arcHeight: number;
    yawEnd: number;
  }> = [];

  // 1-Draw Instanced Dealer (D), Small Blind (SB), and Big Blind (BB) Pucks (single 3x1 atlas!)
  private readonly puckAtlasTex: THREE.CanvasTexture;
  private readonly puckIndexAttr: THREE.InstancedBufferAttribute;
  private readonly puckMat: THREE.MeshStandardMaterial;
  private readonly puckMesh: THREE.InstancedMesh;
  private readonly puckScratchDummy = new THREE.Object3D();
  private readonly dealerPuck: AnimatedPuckState;
  private readonly smallBlindPuck: AnimatedPuckState;
  private readonly bigBlindPuck: AnimatedPuckState;

  // Blackjack Inlaid Gold-Leaf Insurance Arc + Active-Hand Glow Circles (1 single draw call!)
  private readonly insuranceArcCanvas: HTMLCanvasElement;
  private readonly insuranceArcTex: THREE.CanvasTexture;
  private readonly insuranceArcMesh: THREE.Mesh;
  private readonly insuranceArcMat: THREE.MeshStandardMaterial;
  private lastActiveBlackjackHandIdx: number | null = null;
  private puckScale = 1.0;

  // Dynamic Active-Deck Card-Back Texture applied onto Blackjack shoeCardWedge & discardStack (ZERO generic red blocks!)
  private deckBackTex: THREE.CanvasTexture | null = null;
  private deckBackMat: THREE.MeshStandardMaterial | null = null;
  private deckEdgeMat: THREE.MeshStandardMaterial | null = null;

  // Lazy-Loaded 3D Blackjack Multi-Deck Shoe & Discard Tray (strictly <= 5 primitives!)
  private shoeGroup: THREE.Group | null = null;
  private shoePivot: THREE.Group | null = null;
  private shoeLoadRequested = false;
  private shoeCardWedge: THREE.Object3D | null = null;
  private shoeCardWedgeBaseScaleZ = 1.0;
  private discardStack: THREE.Object3D | null = null;
  private discardStackBaseScaleY = 1.0;
  private cutCardMarker: THREE.Object3D | null = null;
  private cutCardFrontZ = 0;
  private shoeWedgeLenM = 0.118;
  private lastBlackjackShoeState: BlackjackShoeVisualState | null = null;
  private dealerPeekingActive = false;

  constructor(parentScene: THREE.Scene, loader: GLTFLoader, maxAnisotropy = 4) {
    this.loader = loader;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'PokerBlackjackPropsRigRoot';
    // ZERO draw calls when inactive in standard 6 Classic games!
    this.root.visible = false;
    parentScene.add(this.root);

    // 1. 1-Draw Instanced 3D Clay Chips (Paulson clay micro-grain bump, baked contact AO & castShadow!)
    this.chipAtlasTex = buildClayChipAtlasTexture(this.maxAnisotropy);
    this.chipBumpTex = buildClayChipBumpTexture(this.maxAnisotropy);
    this.chipDenomAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CLAY_CHIP_INSTANCES),
      1,
    );
    const chipGeom = buildBeveledClayChipGeometry();
    chipGeom.setAttribute('aChipDenom', this.chipDenomAttr);

    this.chipMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: this.chipAtlasTex,
      bumpMap: this.chipBumpTex,
      bumpScale: 0.0012,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.06,
    });
    this.chipMat.customProgramCacheKey = () => 'clay_chip_instanced_5denom_v2_pbr';
    this.chipMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aChipDenom;
           varying float vChipDenom;
           varying vec2 vChipRawUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vChipDenom = aChipDenom;
           vChipRawUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vChipDenom;
           varying vec2 vChipRawUv;
           vec2 computeChipAtlasUv(vec2 rawUv, float denomVal) {
             float denomRow = clamp(floor(denomVal + 0.5), 0.0, 4.0);
             float vBandMin = (4.0 - denomRow) * 0.20 + 0.004;
             float vBandSpan = 0.192;
             return vec2(clamp(rawUv.x, 0.002, 0.998), vBandMin + clamp(rawUv.y, 0.0, 1.0) * vBandSpan);
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec2 chipAtlasUv = computeChipAtlasUv(vChipRawUv, vChipDenom);
             diffuseColor *= texture2D(map, chipAtlasUv);
           #endif`,
        )
        .replace(
          '#include <bumpmap_pars_fragment>',
          `#ifdef USE_BUMPMAP
             uniform sampler2D bumpMap;
             uniform float bumpScale;
             vec2 dHdxy_fwd() {
               vec2 chipBumpUv = computeChipAtlasUv(vChipRawUv, vChipDenom);
               vec2 dSTdx = dFdx( chipBumpUv );
               vec2 dSTdy = dFdy( chipBumpUv );
               float Hll = bumpScale * texture2D( bumpMap, chipBumpUv ).x;
               float dBx = bumpScale * texture2D( bumpMap, chipBumpUv + dSTdx ).x - Hll;
               float dBy = bumpScale * texture2D( bumpMap, chipBumpUv + dSTdy ).x - Hll;
               return vec2( dBx, dBy );
             }
             vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
               vec3 vSigmaX = dFdx( surf_pos.xyz );
               vec3 vSigmaY = dFdy( surf_pos.xyz );
               vec3 vN = surf_norm;
               vec3 R1 = cross( vSigmaY, vN );
               vec3 R2 = cross( vN, vSigmaX );
               float fDet = dot( vSigmaX, R1 ) * faceDirection;
               vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
               return normalize( abs( fDet ) * surf_norm - vGrad );
             }
           #endif`,
        );
    };

    this.chipMesh = new THREE.InstancedMesh(chipGeom, this.chipMat, MAX_CLAY_CHIP_INSTANCES);
    this.chipMesh.name = 'InstancedClayChips';
    this.chipMesh.count = 0;
    this.chipMesh.castShadow = true;
    this.chipMesh.receiveShadow = true;
    this.chipMesh.frustumCulled = false;
    this.root.add(this.chipMesh);

    // 2. 1-Draw Instanced Dealer (D), Small Blind (SB), and Big Blind (BB) Pucks (single 3x1 atlas!)
    this.puckAtlasTex = buildPuckAtlasTexture(this.maxAnisotropy);
    this.puckIndexAttr = new THREE.InstancedBufferAttribute(new Float32Array(3), 1);
    const puckGeom = buildBeveledPuckGeometry();
    puckGeom.setAttribute('aPuckIndex', this.puckIndexAttr);

    this.puckMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: this.puckAtlasTex,
      vertexColors: true,
      roughness: POKER_PUCK_ROUGHNESS,
      metalness: POKER_PUCK_METALNESS,
    });
    this.puckMat.customProgramCacheKey = () => 'poker_puck_instanced_3x1_v1';
    this.puckMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aPuckIndex;
           varying float vPuckIndex;
           varying vec2 vPuckRawUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vPuckIndex = aPuckIndex;
           vPuckRawUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vPuckIndex;
           varying vec2 vPuckRawUv;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             float puckCol = clamp(floor(vPuckIndex + 0.5), 0.0, 2.0);
             float uAtlas = (puckCol + clamp(vPuckRawUv.x, 0.006, 0.994)) / 3.0;
             vec2 puckAtlasUv = vec2(uAtlas, clamp(vPuckRawUv.y, 0.004, 0.996));
             diffuseColor *= texture2D(map, puckAtlasUv);
           #endif`,
        );
    };

    this.puckMesh = new THREE.InstancedMesh(puckGeom, this.puckMat, 3);
    this.puckMesh.name = 'PokerPucksInstanced';
    this.puckMesh.count = 0;
    this.puckMesh.visible = false;
    this.puckMesh.castShadow = true;
    this.puckMesh.receiveShadow = true;
    this.puckMesh.frustumCulled = false;
    this.root.add(this.puckMesh);

    const createPuckState = (name: string, puckIndex: number): AnimatedPuckState => {
      const anchor = new THREE.Object3D();
      anchor.name = name;
      anchor.visible = false;
      this.root.add(anchor);
      return {
        puckIndex,
        anchor,
        curPos: new THREE.Vector3(),
        targetPos: new THREE.Vector3(),
        initialized: false,
      };
    };

    this.dealerPuck = createPuckState('DealerPuck_D', 0);
    this.smallBlindPuck = createPuckState('SmallBlindPuck_SB', 1);
    this.bigBlindPuck = createPuckState('BigBlindPuck_BB', 2);

    // 3. Blackjack Inlaid Gold-Leaf Felt Print ("INSURANCE PAYS 2 TO 1" + Twin Gold Betting Circles + Active-Hand Halo!)
    const arcGeom = buildInsuranceArcGeometry();
    const arcBundle = buildInsuranceArcTexture(this.maxAnisotropy);
    this.insuranceArcCanvas = arcBundle.canvas;
    this.insuranceArcTex = arcBundle.tex;
    this.insuranceArcMat = new THREE.MeshStandardMaterial({
      map: this.insuranceArcTex,
      transparent: true,
      opacity: 0.80,
      roughness: 0.72,
      metalness: 0.24,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.insuranceArcMesh = new THREE.Mesh(arcGeom, this.insuranceArcMat);
    this.insuranceArcMesh.name = 'BlackjackInsuranceArcRail';
    this.insuranceArcMesh.visible = false;
    this.insuranceArcMesh.renderOrder = 3;
    this.root.add(this.insuranceArcMesh);
  }

  public setWorldId(worldId: CanonicalWorldId): void {
    this.activeWorldId = worldId;
  }

  public setPortraitScale(isPortrait: boolean): void {
    const nextScale = isPortrait ? 1.34 : 1.0;
    if (Math.abs(nextScale - this.puckScale) > 0.001) {
      this.puckScale = nextScale;
      this.flushPuckInstances();
    }
  }

  /**
   * Crops the active deck's real card-back texture from the live deck atlas and maps it directly
   * onto BOTH the Blackjack dealing shoe wedge and discard tray stack (eliminating generic solid-red blocks!).
   */
  public setDeckBackTexture(atlasTex: THREE.Texture | null, backUvRect?: THREE.Vector4): void {
    if (this.disposed || !atlasTex) return;
    const img = atlasTex.image as CanvasImageSource & { width?: number; height?: number } | undefined;
    const iw = img?.width ?? 0;
    const ih = img?.height ?? 0;
    if (!img || iw < 16 || ih < 16) return;

    const u0 = backUvRect ? backUvRect.x : 0;
    const v0 = backUvRect ? backUvRect.y : 0;
    const uw = backUvRect ? backUvRect.z : 1 / 8;
    const vh = backUvRect ? backUvRect.w : 1 / 7;
    // CanvasTexture / WebGL flipY=true -> v0 is measured from bottom; convert to top-down canvas pixels
    const sx = Math.max(0, Math.round(u0 * iw));
    const sw = Math.max(8, Math.round(uw * iw));
    const sh = Math.max(8, Math.round(vh * ih));
    const sy = Math.max(0, Math.round((1.0 - v0 - vh) * ih));

    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 356;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    } catch {
      return;
    }

    this.deckBackTex?.dispose();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, this.maxAnisotropy));
    tex.needsUpdate = true;
    this.deckBackTex = tex;

    if (!this.deckBackMat) {
      this.deckBackMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: tex,
        roughness: 0.48,
        metalness: 0.04,
      });
    } else {
      this.deckBackMat.map = tex;
      this.deckBackMat.needsUpdate = true;
    }
    if (!this.deckEdgeMat) {
      this.deckEdgeMat = new THREE.MeshStandardMaterial({
        color: '#EAE0CC',
        roughness: 0.65,
        metalness: 0.02,
      });
    }
    this.applyDeckBackToShoeStacks();
  }

  private applyDeckBackToShoeStacks(): void {
    if (!this.deckBackMat) return;
    const retextureStack = (node: THREE.Object3D | null) => {
      if (!node) return;
      node.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const geom = mesh.geometry as THREE.BufferGeometry;
        const pos = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
        const norm = geom.getAttribute('normal') as THREE.BufferAttribute | undefined;
        if (pos) {
          geom.computeBoundingBox();
          const bb = geom.boundingBox;
          if (bb) {
            const minX = bb.min.x;
            const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
            const minZ = bb.min.z;
            const spanZ = Math.max(1e-4, bb.max.z - bb.min.z);
            const minY = bb.min.y;
            const spanY = Math.max(1e-4, bb.max.y - bb.min.y);
            const uvs = new Float32Array(pos.count * 2);
            const cols = new Float32Array(pos.count * 3);
            for (let i = 0; i < pos.count; i += 1) {
              const px = pos.getX(i);
              const py = pos.getY(i);
              const pz = pos.getZ(i);
              const ny = norm ? Math.abs(norm.getY(i)) : 1.0;
              const nz = norm ? Math.abs(norm.getZ(i)) : 0.0;
              const isCardFace = ny > 0.55 || (node === this.shoeCardWedge && nz > 0.45);
              if (isCardFace) {
                const u = THREE.MathUtils.clamp((px - minX) / spanX, 0.02, 0.98);
                const v =
                  ny > 0.55
                    ? THREE.MathUtils.clamp((pz - minZ) / spanZ, 0.02, 0.98)
                    : THREE.MathUtils.clamp((py - minY) / spanY, 0.02, 0.98);
                uvs[i * 2] = u;
                uvs[i * 2 + 1] = 1.0 - v;
                cols[i * 3] = 1.0;
                cols[i * 3 + 1] = 1.0;
                cols[i * 3 + 2] = 1.0;
              } else {
                // Warm ivory cardstock cut-edges along stack sides (avoid sampling dark navy/black deck-back corner pixels!)
                uvs[i * 2] = 0.004;
                uvs[i * 2 + 1] = 0.004;
                cols[i * 3] = 0.94;
                cols[i * 3 + 1] = 0.90;
                cols[i * 3 + 2] = 0.82;
              }
            }
            geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            geom.setAttribute('color', new THREE.BufferAttribute(cols, 3));
            this.deckBackMat!.vertexColors = true;
            this.deckBackMat!.needsUpdate = true;
            // Assign dedicated pure cotton-ivory edge material to edge-only meshes when no card face vertices exist!
            const hasFaceVerts = cols.some((v, idx) => idx % 3 === 0 && v > 0.99);
            if (!hasFaceVerts && this.deckEdgeMat) {
              mesh.material = this.deckEdgeMat;
              return;
            }
          }
        }
        mesh.material = this.deckBackMat!;
      });
    };
    retextureStack(this.shoeCardWedge);
    retextureStack(this.discardStack);
  }

  public isActive(): boolean {
    return this.activeMode !== 'inactive' && this.root.visible;
  }

  public isDealerPeekingHoleCard(): boolean {
    return this.activeMode === 'blackjack' && this.dealerPeekingActive;
  }

  public getRenderedChipCount(): number {
    return this.root.visible ? this.chipMesh.count : 0;
  }

  public getRenderedPuckCount(): number {
    return this.root.visible && this.puckMesh.visible ? this.puckMesh.count : 0;
  }

  public getActiveChipTossCount(): number {
    return this.activeChipTosses.length;
  }

  /**
   * Launches a crisp 380ms ballistic clay-chip toss arc from any 6-Max seat into the center pot
   * inside the SAME 1-draw-call InstancedClayChips mesh (+0 draw calls!).
   */
  public triggerChipToss(fromSeat: PokerSeatKey, amount: number): void {
    if (this.disposed || this.activeMode === 'inactive' || amount <= 0) return;
    const seatMap = this.resolveSeatPoseMap();
    const canon = normalizePokerSeatKey(fromSeat);
    const pose = seatMap[canon];
    const origin = pose.betZonePos ?? pose.stackPos ?? pose.handAnchorPos;
    const spec = TABLE_WORLD_SPECS[this.activeWorldId] ?? TABLE_WORLD_SPECS.park_bench;
    const [potX, potY, potZRaw] = spec.pokerAnchors.mainPotPos;
    const potZ = this.puckScale > 1.05 && this.activeMode === 'poker' ? Math.max(potZRaw, 0.145) : potZRaw;

    const cols = decomposeChipsToStacks(amount, 6, 4);
    let seq = 0;
    for (const col of cols) {
      for (let i = 0; i < col.count && seq < 6; i += 1) {
        const jx = deterministicJitter(seq * 19 + amount, 3.1) * 0.018;
        const jz = deterministicJitter(seq * 23 + amount, 5.7) * 0.014;
        this.activeChipTosses.push({
          fromX: origin[0],
          fromZ: origin[2],
          toX: potX + jx,
          toZ: potZ + jz,
          toY: potY + CHIP_HEIGHT_M * (0.6 + seq * 0.75),
          denomIndex: col.denomIndex,
          elapsedSec: 0,
          durationSec: 0.38,
          delaySec: seq * 0.038,
          spinSpeed: (seq % 2 === 0 ? 1 : -1) * (5.8 + seq * 0.6),
          arcHeight: 0.048 + (seq % 3) * 0.012,
          yawEnd: deterministicJitter(seq * 11, 7.3) * Math.PI,
        });
        seq += 1;
      }
    }
    this.flushActiveChipTosses();
  }

  private flushActiveChipTosses(): void {
    const dummy = new THREE.Object3D();
    let idx = this.staticChipCount;
    for (const toss of this.activeChipTosses) {
      if (idx >= MAX_CLAY_CHIP_INSTANCES) break;
      const localT = (toss.elapsedSec - toss.delaySec) / Math.max(0.05, toss.durationSec);
      if (localT < 0) continue;
      const t = Math.min(1, localT);
      // Ease-out cubic horizontal slide + crisp parabolic gravity arc + gentle land settle
      const ease = 1 - (1 - t) * (1 - t) * (1 - t);
      const x = toss.fromX + (toss.toX - toss.fromX) * ease;
      const z = toss.fromZ + (toss.toZ - toss.fromZ) * ease;
      const arc = Math.sin(t * Math.PI) * toss.arcHeight;
      const y = toss.toY + arc;
      const tilt = Math.sin(t * Math.PI) * 0.24;

      dummy.position.set(x, y, z);
      dummy.rotation.set(tilt, toss.yawEnd + (1 - ease) * toss.spinSpeed, tilt * 0.6);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      this.chipMesh.setMatrixAt(idx, dummy.matrix);
      this.chipDenomAttr.setX(idx, toss.denomIndex);
      idx += 1;
    }
    this.chipMesh.count = idx;
    this.chipMesh.instanceMatrix.needsUpdate = true;
    this.chipDenomAttr.needsUpdate = true;
  }

  private flushPuckInstances(): void {
    const pucks = [this.dealerPuck, this.smallBlindPuck, this.bigBlindPuck];
    let idx = 0;
    const dummy = this.puckScratchDummy;
    for (const puck of pucks) {
      if (!puck.anchor.visible) continue;
      puck.anchor.position.copy(puck.curPos);
      dummy.position.copy(puck.curPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(this.puckScale);
      dummy.updateMatrix();
      this.puckMesh.setMatrixAt(idx, dummy.matrix);
      this.puckIndexAttr.setX(idx, puck.puckIndex);
      idx += 1;
    }
    this.puckMesh.count = idx;
    this.puckMesh.visible = idx > 0;
    this.puckMesh.instanceMatrix.needsUpdate = true;
    this.puckIndexAttr.needsUpdate = true;
  }

  private resolveSeatPoseMap(): Record<SeatCompass6Max, SeatPoseSpec> {
    const spec = TABLE_WORLD_SPECS[this.activeWorldId] ?? TABLE_WORLD_SPECS.park_bench;
    const seats5 = spec.seats[5];
    const byCompass: Partial<Record<SeatCompass6Max, SeatPoseSpec>> = {
      south: HUMAN_SOUTH_POKER_SEAT,
    };
    for (const s of seats5) {
      if (s.compass6Max) {
        byCompass[s.compass6Max] = s;
      }
    }
    return {
      south: byCompass.south ?? HUMAN_SOUTH_POKER_SEAT,
      west_near: byCompass.west_near ?? seats5[0],
      west_far: byCompass.west_far ?? seats5[1],
      north: byCompass.north ?? seats5[2],
      east_far: byCompass.east_far ?? seats5[3],
      east_near: byCompass.east_near ?? seats5[4],
    };
  }

  private ensureBlackjackShoeLoaded(): void {
    if (this.shoeLoadRequested || this.disposed) return;
    this.shoeLoadRequested = true;
    const url = './models/blackjack_shoe.glb';

    const mountShoe = (scene: THREE.Group) => {
      if (this.disposed) {
        this.disposeTree(scene);
        return;
      }
      scene.name = 'BlackjackShoeAssembly';
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std && mesh.geometry.attributes.color) {
              std.vertexColors = true;
            }
          }
        }
      });

      // Symmetrical dealer-side pivots (+0.26 / -0.26, z = -0.20) angled inward ±0.24 rad so shoe_card_wedge
      // scales & cut_card_marker translates cleanly along the angled shoe chute across all 6 venues!
      const shoePivot = new THREE.Group();
      shoePivot.name = 'BlackjackShoePivot';
      shoePivot.position.copy(SHOE_TABLE_ORIGIN);
      shoePivot.rotation.y = SHOE_INWARD_YAW_RAD;

      const discardPivot = new THREE.Group();
      discardPivot.name = 'BlackjackDiscardPivot';
      discardPivot.position.copy(DISCARD_TABLE_ORIGIN);
      discardPivot.rotation.y = DISCARD_INWARD_YAW_RAD;

      const reparentWithOffset = (name: string, pivot: THREE.Group, pivotOrigin: THREE.Vector3) => {
        const node = scene.getObjectByName(name);
        if (!node) return null;
        node.position.sub(pivotOrigin);
        pivot.add(node);
        return node;
      };

      reparentWithOffset('shoe_body', shoePivot, SHOE_TABLE_ORIGIN);
      this.shoeCardWedge = reparentWithOffset('shoe_card_wedge', shoePivot, SHOE_TABLE_ORIGIN);
      this.cutCardMarker = reparentWithOffset('cut_card_marker', shoePivot, SHOE_TABLE_ORIGIN);
      reparentWithOffset('discard_tray', discardPivot, DISCARD_TABLE_ORIGIN);
      this.discardStack = reparentWithOffset('discard_stack', discardPivot, DISCARD_TABLE_ORIGIN);

      scene.add(shoePivot);
      scene.add(discardPivot);

      this.shoePivot = shoePivot;
      this.shoeGroup = scene;
      this.shoeGroup.visible = this.activeMode === 'blackjack';
      this.root.add(this.shoeGroup);

      this.shoeCardWedgeBaseScaleZ = this.shoeCardWedge?.scale.z ?? 1.0;
      this.discardStackBaseScaleY = this.discardStack?.scale.y ?? 1.0;

      if (this.shoeCardWedge) {
        this.cutCardFrontZ = this.shoeCardWedge.position.z;
      }

      if (this.lastBlackjackShoeState) {
        this.applyBlackjackShoeVisuals(this.lastBlackjackShoeState);
      }
      this.applyDeckBackToShoeStacks();
    };

    if (isNavigatorOffline()) {
      void lookupCachedArrayBuffer(url).then((buf) => {
        if (!buf || this.disposed) return;
        this.loader.parse(
          buf,
          '',
          (gltf) => mountShoe(gltf.scene),
          () => {},
        );
      });
      return;
    }

    void this.loader
      .loadAsync(url)
      .then((gltf) => mountShoe(gltf.scene))
      .catch(() => {
        // Non-fatal in offline/test environments without GLB server
      });
  }

  private applyBlackjackShoeVisuals(shoe: BlackjackShoeVisualState): void {
    this.lastBlackjackShoeState = { ...shoe };
    this.dealerPeekingActive = Boolean(shoe.dealerPeekingHoleCard);

    const total = Math.max(1, shoe.totalCards);
    const remaining = Math.max(0, Math.min(total, shoe.remainingCards));
    const remainingRatio = remaining / total;
    const usedRatio = 1.0 - remainingRatio;
    const cutDepthRatio = THREE.MathUtils.clamp(shoe.cutCardDepthCards / total, 0.04, 0.96);

    if (this.shoeCardWedge) {
      this.shoeCardWedge.visible = remaining > 0;
      this.shoeCardWedge.scale.z = this.shoeCardWedgeBaseScaleZ * Math.max(0.035, remainingRatio);
    }

    if (this.discardStack) {
      this.discardStack.visible = usedRatio > 0.005;
      this.discardStack.scale.y = this.discardStackBaseScaleY * Math.max(0.02, usedRatio);
    }

    if (this.cutCardMarker) {
      // Position the canary-yellow cut card inside the remaining shoe depth (slides forward toward dispensing lip!)
      const cardsBeforeCut = Math.max(0, remainingRatio - cutDepthRatio);
      this.cutCardMarker.visible = remaining > 0;
      this.cutCardMarker.position.z = this.cutCardFrontZ - cardsBeforeCut * this.shoeWedgeLenM;
    }
  }

  /**
   * Computes canonical tabletop X/Z centers for 1..4 Blackjack South split-hand bet lanes.
   * On Mobile Portrait (`isPortrait = true`) with 3–4 split hands, switches to a crisp 2x2 grid
   * (`x = +-0.13m`, `z = +0.05m & +0.23m`) so cards never shrink into 4 tiny horizontal stamps!
   */
  public static getBlackjackSplitLanePositions(
    handCount: number,
    isPortrait = false,
  ): Array<[number, number, number]> {
    const n = Math.max(1, Math.min(4, Math.round(handCount)));
    if (isPortrait && n >= 3) {
      const portraitGrid: Array<[number, number, number]> = [
        [-0.13, 0.0026, 0.05],
        [0.13, 0.0026, 0.05],
        [-0.13, 0.0026, 0.23],
        [0.13, 0.0026, 0.23],
      ];
      return portraitGrid.slice(0, n);
    }
    const spacing = n >= 4 ? 0.145 : n === 3 ? 0.175 : 0.248;
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i += 1) {
      const centered = i - (n - 1) * 0.5;
      const x = centered * spacing;
      const z = 0.140 - Math.abs(centered) * 0.008;
      out.push([x, 0.0026, z]);
    }
    return out;
  }

  public syncVisualState(state: PokerBlackjackVisualState | null): void {
    if (this.disposed) return;

    if (!state || state.mode === 'inactive') {
      this.activeMode = 'inactive';
      this.root.visible = false;
      this.staticChipCount = 0;
      this.lastPotAmount = 0;
      this.activeChipTosses.length = 0;
      this.chipMesh.count = 0;
      this.chipMesh.instanceMatrix.needsUpdate = true;
      this.dealerPuck.anchor.visible = false;
      this.smallBlindPuck.anchor.visible = false;
      this.bigBlindPuck.anchor.visible = false;
      this.flushPuckInstances();
      this.insuranceArcMesh.visible = false;
      this.dealerPeekingActive = false;
      if (this.shoeGroup) this.shoeGroup.visible = false;
      return;
    }

    this.activeMode = state.mode;
    this.root.visible = true;

    if (state.mode === 'blackjack') {
      this.ensureBlackjackShoeLoaded();
      if (this.shoeGroup) this.shoeGroup.visible = true;
      if (state.blackjackShoe) {
        this.applyBlackjackShoeVisuals(state.blackjackShoe);
      }
      // Permanent Monte Carlo Blackjack felt inlay (INSURANCE PAYS 2 TO 1 + twin gold betting circles + active-hand highlight!)
      const activeIdx =
        state.blackjackSplitHands?.find((h) => h.isActive)?.handIndex ??
        (state.blackjackSplitHands ? state.blackjackSplitHands.findIndex((h) => h.isActive) : -1);
      const resolvedActive = activeIdx >= 0 ? activeIdx : null;
      if (resolvedActive !== this.lastActiveBlackjackHandIdx) {
        this.lastActiveBlackjackHandIdx = resolvedActive;
        drawBlackjackFeltInlayCanvas(this.insuranceArcCanvas, resolvedActive);
        this.insuranceArcTex.needsUpdate = true;
      }
      const isRusticTable =
        this.activeWorldId === 'park_bench' || this.activeWorldId === 'kitchen_morning';
      this.insuranceArcMesh.visible = !isRusticTable;
    } else {
      this.dealerPeekingActive = false;
      this.insuranceArcMesh.visible = false;
      if (this.shoeGroup) this.shoeGroup.visible = false;
    }

    const seatMap = this.resolveSeatPoseMap();
    const spec = TABLE_WORLD_SPECS[this.activeWorldId] ?? TABLE_WORLD_SPECS.park_bench;
    const anchors = spec.pokerAnchors;

    // 1. Sync Dealer / Small Blind / Big Blind Pucks into 1 single InstancedMesh draw call!
    const syncPuck = (
      puck: AnimatedPuckState,
      seatKey: PokerSeatKey | undefined,
      offsetX = 0,
      offsetZ = 0,
    ) => {
      if (!seatKey || state.mode !== 'poker') {
        puck.anchor.visible = false;
        return;
      }
      const canonicalSeat = normalizePokerSeatKey(seatKey);
      const pose = seatMap[canonicalSeat];
      const basePos = pose.dealerPuckPos ?? pose.betZonePos ?? pose.handAnchorPos;
      // On narrow mobile portrait, nudge North SB/D puck cleanly north of enlarged 1.44x Flop cards (0px card overlap!)
      const portraitNorthShiftX = this.puckScale > 1.05 && canonicalSeat === 'north' ? -0.055 : 0;
      const portraitNorthShiftZ = this.puckScale > 1.05 && canonicalSeat === 'north' ? -0.098 : 0;
      const [clampedPx, clampedPz] = clampToInnerFeltEllipse(
        basePos[0] + offsetX + portraitNorthShiftX,
        basePos[2] + offsetZ + portraitNorthShiftZ,
      );
      puck.targetPos.set(clampedPx, 0.003 + 0.0028, clampedPz);
      if (!puck.initialized) {
        puck.curPos.copy(puck.targetPos);
        puck.anchor.position.copy(puck.curPos);
        puck.initialized = true;
      }
      puck.anchor.visible = true;
    };

    const sameDealerSb =
      state.dealerSeat &&
      state.smallBlindSeat &&
      normalizePokerSeatKey(state.dealerSeat) === normalizePokerSeatKey(state.smallBlindSeat);
    syncPuck(this.dealerPuck, state.dealerSeat, 0, 0);
    syncPuck(this.smallBlindPuck, state.smallBlindSeat, sameDealerSb ? -0.052 : 0, sameDealerSb ? 0.012 : 0);
    syncPuck(this.bigBlindPuck, state.bigBlindSeat, 0, 0);
    this.flushPuckInstances();

    // 2. Pack all 3D Clay Chips into 1 single InstancedMesh draw call!
    let chipIdx = 0;
    const dummy = new THREE.Object3D();

    const emitChipCluster = (
      centerX: number,
      centerY: number,
      centerZ: number,
      amount: number,
      maxChips: number,
      seedSalt: number,
      colSpacing = CHIP_RADIUS_M * 2.18,
    ) => {
      const cols = decomposeChipsToStacks(amount, maxChips, 12);
      if (cols.length === 0) return;
      const nCols = cols.length;
      for (let ci = 0; ci < nCols && chipIdx < MAX_CLAY_CHIP_INSTANCES; ci += 1) {
        const col = cols[ci];
        let ox = 0;
        let oz = 0;
        if (nCols === 2) {
          ox = (ci - 0.5) * colSpacing;
        } else if (nCols >= 3) {
          const ringAng = (ci / nCols) * Math.PI * 2 + 0.4;
          const ringR = colSpacing * (nCols <= 4 ? 0.62 : 0.78);
          ox = Math.cos(ringAng) * ringR;
          oz = Math.sin(ringAng) * ringR * 0.78;
        }

        for (let hi = 0; hi < col.count && chipIdx < MAX_CLAY_CHIP_INSTANCES; hi += 1) {
          const jx = deterministicJitter(seedSalt + ci * 13 + hi, 1.3) * CHIP_MAX_JITTER_M;
          const jz = deterministicJitter(seedSalt + ci * 17 + hi, 2.9) * CHIP_MAX_JITTER_M;
          const yaw = deterministicJitter(seedSalt + ci * 23 + hi, 5.1) * Math.PI;
          const py = centerY + CHIP_HEIGHT_M * (0.5 + hi);
          const [chipX, chipZ] = clampToInnerFeltEllipse(centerX + ox + jx, centerZ + oz + jz);

          dummy.position.set(chipX, py, chipZ);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.setScalar(1.0);
          dummy.updateMatrix();

          this.chipMesh.setMatrixAt(chipIdx, dummy.matrix);
          this.chipDenomAttr.setX(chipIdx, col.denomIndex);
          chipIdx += 1;
        }
      }
    };

    // 2a. Main Pot & Side Pots at center felt (pushed safely SOUTH on mobile portrait so chips NEVER touch Flop borders!)
    const isPortraitPoker = this.puckScale > 1.05 && state.mode === 'poker';
    if (state.pokerPotChips && state.pokerPotChips > 0) {
      const [px, py, pz] = anchors.mainPotPos;
      emitChipCluster(px, py, isPortraitPoker ? Math.max(pz, 0.145) : pz, state.pokerPotChips, 24, 101);
    }
    if (state.pokerSidePots && state.pokerSidePots.length > 0) {
      state.pokerSidePots.forEach((potAmt, idx) => {
        if (!potAmt || potAmt <= 0) return;
        const pos = anchors.sidePotPositions[idx % anchors.sidePotPositions.length] ?? [
          (idx % 2 === 0 ? -1 : 1) * 0.14,
          0.0026,
          0.082,
        ];
        emitChipCluster(pos[0], pos[1], isPortraitPoker ? Math.max(pos[2], 0.145) : pos[2], potAmt, 14, 210 + idx * 37);
      });
    }

    // 2b. Per-seat Chip Stacks & Active Street Bet Splashes across all 6 seats
    const seatEntries = Object.entries(state.seatStackChips ?? {}) as Array<[PokerSeatKey, number | undefined]>;
    seatEntries.forEach(([seatKey, stackAmt], idx) => {
      if (!stackAmt || stackAmt <= 0) return;
      const canon = normalizePokerSeatKey(seatKey);
      const pose = seatMap[canon];
      const p =
        state.mode === 'blackjack' && canon === 'south'
          ? ([-0.258, 0.0026, 0.228] as const)
          : (pose.stackPos ?? pose.forearmsPos);
      const cz = isPortraitPoker && canon === 'north' ? Math.min(p[2], -0.228) : isPortraitPoker && p[2] > 0.04 ? Math.max(p[2], 0.155) : p[2];
      emitChipCluster(p[0], 0.0026, cz, stackAmt, 16, 400 + idx * 53);
    });

    const betEntries = Object.entries(state.seatBetChips ?? {}) as Array<[PokerSeatKey, number | undefined]>;
    betEntries.forEach(([seatKey, betAmt], idx) => {
      if (!betAmt || betAmt <= 0) return;
      const canon = normalizePokerSeatKey(seatKey);
      const pose = seatMap[canon];
      const p = pose.betZonePos ?? pose.handAnchorPos;
      const cz = isPortraitPoker && canon === 'north' ? Math.min(p[2], -0.228) : isPortraitPoker && p[2] > 0.04 ? Math.max(p[2], 0.155) : p[2];
      emitChipCluster(p[0], 0.0026, cz, betAmt, 10, 700 + idx * 41);
    });

    // 2c. Blackjack South 1..4 Split Hand bet lanes (2x2 Portrait grid for 3-4 splits + twin matching Double-Down stacks!)
    if (state.mode === 'blackjack' && state.blackjackSplitHands && state.blackjackSplitHands.length > 0) {
      const isPortraitBj = this.puckScale > 1.05;
      const isPortrait2x2 = isPortraitBj && state.blackjackSplitHands.length >= 3;
      const lanePositions = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(
        state.blackjackSplitHands.length,
        isPortraitBj,
      );
      state.blackjackSplitHands.forEach((hand, idx) => {
        if (!hand.betChips || hand.betChips <= 0) return;
        const lanePos = lanePositions[Math.min(idx, lanePositions.length - 1)];
        const betX = isPortrait2x2
          ? lanePos[0] + (lanePos[0] < 0 ? -0.118 : 0.118)
          : lanePos[0];
        const betZ = isPortrait2x2 ? lanePos[2] + 0.024 : lanePos[2] + 0.152;
        const isDoubled = Boolean(hand.doubleDownCardId);
        if (isDoubled && hand.betChips >= 2 && hand.betChips % 2 === 0) {
          // Twin matched-denomination chip stacks for authentic casino Double-Down presentation!
          // On compact Portrait 2x2 split grid, stack twin columns along Z outboard of cards so ZERO chips touch card faces!
          const halfBet = Math.floor(hand.betChips / 2);
          const twinOffset = CHIP_RADIUS_M * 1.15;
          if (isPortrait2x2) {
            emitChipCluster(betX, 0.0026, betZ - twinOffset, halfBet, 6, 950 + idx * 29);
            emitChipCluster(betX, 0.0026, betZ + twinOffset, halfBet, 6, 950 + idx * 29 + 13);
          } else {
            emitChipCluster(betX - twinOffset, 0.0026, betZ, halfBet, 6, 950 + idx * 29);
            emitChipCluster(betX + twinOffset, 0.0026, betZ, halfBet, 6, 950 + idx * 29 + 13);
          }
        } else {
          // Bet stack sits centered INSIDE its inlaid gold betting circle cleanly SOUTH of the cards (0px card overlap!)
          emitChipCluster(betX, 0.0026, betZ, hand.betChips, 10, 950 + idx * 29);
        }
      });
      // When Insurance is open, place a crisp 2-chip Insurance side-bet on the left horn of the gold INSURANCE PAYS 2 TO 1 arc (0px letter overlap!)
      if (state.blackjackInsuranceActive) {
        emitChipCluster(-0.214, 0.0026, 0.042, 50, 2, 1210);
      }
    }

    this.staticChipCount = chipIdx;
    const nextPot = state.pokerPotChips ?? 0;
    if (state.mode === 'poker' && nextPot > this.lastPotAmount && this.lastPotAmount > 0) {
      const activeBetSeat =
        betEntries.find(([, amt]) => (amt ?? 0) > 0)?.[0] ?? state.dealerSeat ?? 'south';
      this.triggerChipToss(activeBetSeat, nextPot - this.lastPotAmount);
    } else {
      this.chipMesh.count = chipIdx;
      this.chipMesh.instanceMatrix.needsUpdate = true;
      this.chipDenomAttr.needsUpdate = true;
      if (this.activeChipTosses.length > 0) {
        this.flushActiveChipTosses();
      }
    }
    this.lastPotAmount = nextPot;
  }

  public update(elapsedSec: number, deltaSec: number): void {
    if (!this.root.visible) return;
    const clampedDt = Math.min(0.08, Math.max(0.001, deltaSec));
    const lerpAlpha = 1 - Math.exp(-clampedDt * 12.0);

    let pucksMoved = false;
    for (const puck of [this.dealerPuck, this.smallBlindPuck, this.bigBlindPuck]) {
      if (!puck.anchor.visible) continue;
      if (puck.curPos.distanceToSquared(puck.targetPos) > 1e-8) {
        puck.curPos.lerp(puck.targetPos, lerpAlpha);
        pucksMoved = true;
      }
    }
    if (pucksMoved) {
      this.flushPuckInstances();
    }

    if (this.activeChipTosses.length > 0) {
      for (let i = this.activeChipTosses.length - 1; i >= 0; i -= 1) {
        const toss = this.activeChipTosses[i];
        toss.elapsedSec += clampedDt;
        if (toss.elapsedSec >= toss.delaySec + toss.durationSec) {
          this.activeChipTosses.splice(i, 1);
        }
      }
      this.flushActiveChipTosses();
    }

    if (this.shoeGroup && this.shoeGroup.visible && this.shoePivot) {
      // Subtle tactile dealer-peek angle tremor on dealing shoe when checking hole card
      this.shoePivot.rotation.y =
        SHOE_INWARD_YAW_RAD + (this.dealerPeekingActive ? Math.sin(elapsedSec * 5.2) * 0.014 : 0);
    }
  }

  private disposeTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat) mat.dispose();
      }
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.chipMesh.geometry.dispose();
    this.chipMat.dispose();
    this.chipAtlasTex.dispose();
    this.chipBumpTex.dispose();
    this.puckMesh.geometry.dispose();
    this.puckMat.dispose();
    this.puckAtlasTex.dispose();
    this.insuranceArcMesh.geometry.dispose();
    this.insuranceArcMat.dispose();
    this.insuranceArcTex.dispose();
    this.deckBackTex?.dispose();
    this.deckBackMat?.dispose();
    this.deckEdgeMat?.dispose();
    if (this.shoeGroup) {
      this.disposeTree(this.shoeGroup);
      this.shoeGroup.removeFromParent();
      this.shoeGroup = null;
      this.shoePivot = null;
    }
    this.root.removeFromParent();
  }
}
