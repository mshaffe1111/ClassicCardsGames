import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CanonicalWorldId, SeatCompass6Max } from '../../core/types';
import { isNavigatorOffline, lookupCachedArrayBuffer } from '../../pwa/offlineImages';
import {
  normalizePokerSeatKey,
  type BlackjackShoeVisualState,
  type ChipDragPreviewState,
  type ChipTransferSpec,
  type PokerBlackjackVisualState,
  type PokerSeatKey,
} from '../DirectorVisualContract';
import {
  HUMAN_SOUTH_POKER_SEAT,
  TABLE_WORLD_SPECS,
  type SeatPoseSpec,
} from '../tables/TableRegistry';

export const MAX_CLAY_CHIP_INSTANCES = 256;
export const MAX_CHIP_SHADOW_INSTANCES = 48;
export const CHIP_RADIUS_M = 0.0226;
export const CHIP_HEIGHT_M = 0.0044;
export const CHIP_MAX_JITTER_M = 0.00115; // <= 1.2mm organic hand-stacked offset

/** Exact world-space dispensing chute mouth of the angled 3D Blackjack shoe (+0.246, 0, -0.192, yaw -0.24 rad — Stage 10 +3.6cm Dealer 7-card clearance!). */
export const BLACKJACK_SHOE_MOUTH_WORLD: readonly [number, number, number] = [0.212, 0.024, -0.096];
/** Exact world-space mouth of the smoked-acrylic Blackjack discard tray (-0.246, 0, -0.192, yaw +0.24 rad — Stage 10 +3.6cm Dealer 7-card clearance!). */
export const BLACKJACK_DISCARD_MOUTH_WORLD: readonly [number, number, number] = [-0.242, 0.034, -0.159];
/** Exact world-space inward angle of the Blackjack shoe chute. */
export const BLACKJACK_SHOE_YAW_RAD = -0.24;
/** Dealer casino chip rack anchor strictly outboard-north of Dealer's card lane (`[BUG-S10A-03]` — zero chips on Dealer J♠/6♦!). */
export const BLACKJACK_DEALER_TRAY_WORLD: readonly [number, number, number] = [0.215, 0.0026, -0.258];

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
    bodyHex: '#EAE1D0',
    stripeHex: '#184A84',
    inlayHex: '#FCF7EB',
    textHex: '#123661',
  },
  {
    index: 1,
    value: 5,
    label: '$5',
    bodyHex: '#C21822',
    stripeHex: '#F5EBD6',
    inlayHex: '#F9F2E2',
    textHex: '#941119',
  },
  {
    index: 2,
    value: 25,
    label: '$25',
    bodyHex: '#10844B',
    stripeHex: '#F4C64A',
    inlayHex: '#FCF8EC',
    textHex: '#0A4C2C',
  },
  {
    index: 3,
    value: 100,
    label: '$100',
    bodyHex: '#151821',
    stripeHex: '#F0BE45',
    inlayHex: '#1F232E',
    textHex: '#F9DC82',
  },
  {
    index: 4,
    value: 500,
    label: '$500',
    bodyHex: '#63228E',
    stripeHex: '#EFE2BE',
    inlayHex: '#F6EEF9',
    textHex: '#431564',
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

      // Rich dark milled clay grooves near top/bottom chamfers + 24 vertical milled edge-reed ticks (02b weighty stacks!)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(256, y0, 256, 12);
      ctx.fillRect(256, y0 + rowH - 12, 256, 12);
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

export const POKER_PUCK_ROUGHNESS = 0.44;
export const POKER_PUCK_METALNESS = 0.20;

function clampToInnerFeltEllipse(x: number, z: number, isRoundTable = false): [number, number] {
  const maxRx = isRoundTable ? 0.308 : POKER_CHIP_ELLIPSE_BOUNDS.maxAbsX;
  const maxRz = isRoundTable ? 0.252 : POKER_CHIP_ELLIPSE_BOUNDS.ellipseRadiusZ;
  const cx = THREE.MathUtils.clamp(x, -maxRx, maxRx);
  const cz = THREE.MathUtils.clamp(z, POKER_CHIP_ELLIPSE_BOUNDS.minZ, isRoundTable ? 0.248 : POKER_CHIP_ELLIPSE_BOUNDS.maxZ);
  const nx = cx / maxRx;
  const nz = (cz - POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ) / maxRz;
  const r2 = nx * nx + nz * nz;
  if (r2 <= 1.0) return [cx, cz];
  const invR = 0.985 / Math.sqrt(r2);
  return [
    cx * invR,
    POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ + (cz - POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ) * invR,
  ];
}

function clampPuckInsidePlayfieldRing(
  x: number,
  z: number,
  isPortrait = false,
  isRoundTable = false,
): [number, number] {
  // Keeps East/West/South D/SB/BB pucks cleanly inside the felt ring WITHOUT radially squeezing South/Side pucks back into Hero's hole cards!
  // [BUG-S3-C4-WIDE-02] On rectangular Landscape 6-Max tables (Park Bench, Pullman, Kitchen, Velvet), allow full ±0.402m table width
  // with rounded-rectangle corner bevel so north-corner & flank pockets never squeeze back into Board/sibling pucks!
  if (!isRoundTable && !isPortrait) {
    // Stage 11 (`step_139` / `step_208` / `step_214` Hold'em D/SB/BB rail-perched puck KILLER):
    // Keep rectangular Landscape pucks strictly inboard on inner planks/baize (`|x| <= 0.292m`, `z in [-0.218, +0.228]`)!
    const cx = THREE.MathUtils.clamp(x, -0.292, 0.292);
    const cz = THREE.MathUtils.clamp(z, -0.218, 0.228);
    return [cx, cz];
  }
  const maxRx = isRoundTable ? (isPortrait ? 0.328 : 0.298) : 0.312;
  const maxRz = isRoundTable ? (isPortrait ? 0.312 : 0.288) : 0.292;
  const centerZ = isRoundTable ? 0.0 : POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ;
  const cx = THREE.MathUtils.clamp(x, -maxRx, maxRx);
  const cz = THREE.MathUtils.clamp(z, -0.268, 0.262);
  const nx = cx / maxRx;
  const nz = (cz - centerZ) / maxRz;
  const r2 = nx * nx + nz * nz;
  const invR = r2 <= 1.0 ? 1.0 : 0.985 / Math.sqrt(r2);
  const ellX = cx * invR;
  const ellZ = centerZ + (cz - centerZ) * invR;
  // Stage 5 C4 (Lead C3 `06`/`07` `[D]` puck 5-8% right-edge shave FIX + `Plate 15`):
  // Pull Portrait puck X strictly inside ±0.174m (42px clean right-edge margin inside 448px Portrait & >=4.6cm clear of Hero's ±0.128m hole cards!)
  return [isPortrait ? THREE.MathUtils.clamp(ellX, -0.174, 0.174) : ellX, ellZ];
}

const PUCK_ATLAS_CELLS: ReadonlyArray<{
  index: number;
  label: 'D' | 'SB' | 'BB';
  bgHex: string;
  rimHex: string;
  textHex: string;
  keylineHex: string;
}> = [
  { index: 0, label: 'D', bgHex: '#DFCEAA', rimHex: '#C99B3B', textHex: '#120E09', keylineHex: '#F3E6C8' },
  { index: 1, label: 'SB', bgHex: '#164F96', rimHex: '#E8BD56', textHex: '#FFFFFF', keylineHex: '#0A2447' },
  { index: 2, label: 'BB', bgHex: '#7E1018', rimHex: '#E8BD56', textHex: '#FFF6E4', keylineHex: '#3B0509' },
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

      // Luxury Monte Carlo Casino Button: deep satin recessed enamel medallion + engraved guilloché sunburst + 36-tick knurled antique-gold bezel (ZERO white glare washout!)
      const grad = ctx.createRadialGradient(cx - 24, cy - 24, 10, cx, cy, 100);
      grad.addColorStop(0, def.bgHex);
      grad.addColorStop(0.76, def.bgHex);
      grad.addColorStop(0.92, def.keylineHex);
      grad.addColorStop(1, def.rimHex);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, cellW, 206);

      // Subtle concentric engraved guilloché sunburst rays inside medallion
      ctx.save();
      ctx.strokeStyle = def.label === 'D' ? 'rgba(130, 96, 36, 0.16)' : 'rgba(255, 240, 200, 0.14)';
      ctx.lineWidth = 1.4;
      for (let gIdx = 0; gIdx < 24; gIdx += 1) {
        const ga = (gIdx / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ga) * 44, cy + Math.sin(ga) * 44);
        ctx.lineTo(cx + Math.cos(ga) * 74, cy + Math.sin(ga) * 74);
        ctx.stroke();
      }
      ctx.restore();

      // Brushed antique-gold outer chamfer bezel with metallic light sweep
      const bezelGrad = ctx.createLinearGradient(cx - 92, cy - 92, cx + 92, cy + 92);
      bezelGrad.addColorStop(0, '#FFF1B8');
      bezelGrad.addColorStop(0.35, def.rimHex);
      bezelGrad.addColorStop(0.68, '#9A7228');
      bezelGrad.addColorStop(1, '#F6DA86');
      ctx.beginPath();
      ctx.arc(cx, cy, 90, 0, Math.PI * 2);
      ctx.strokeStyle = bezelGrad;
      ctx.lineWidth = 11.5;
      ctx.stroke();

      // 36 fine knurled brass coin ticks along the outer bevel ring
      ctx.save();
      ctx.strokeStyle = 'rgba(28, 18, 6, 0.34)';
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 36; k += 1) {
        const ka = (k / 36) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ka) * 84, cy + Math.sin(ka) * 84);
        ctx.lineTo(cx + Math.cos(ka) * 95, cy + Math.sin(ka) * 95);
        ctx.stroke();
      }
      ctx.restore();

      // Recessed inner dish shadow + crisp specular highlight arc
      ctx.beginPath();
      ctx.arc(cx, cy, 78, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(12, 8, 4, 0.56)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 74, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.42)';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Bold engraved Monte Carlo serif puck lettering with subtle emboss drop shadow
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = def.label === 'D' ? '900 92px Georgia, serif' : '900 70px Georgia, serif';
      ctx.lineJoin = 'round';
      ctx.fillStyle = 'rgba(10, 6, 2, 0.48)';
      ctx.fillText(def.label, cx + 2, cy + 6);
      ctx.strokeStyle = def.keylineHex;
      ctx.lineWidth = 5.5;
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeText(def.label, cx, cy + 3);
      }
      ctx.fillStyle = def.textHex;
      ctx.fillText(def.label, cx, cy + 3);

      // Bottom 20% strip (y in [206..255]) -> knurled brushed antique-brass beveled side rim + deep grounded drop-shadow foot!
      const rimGrad = ctx.createLinearGradient(x0, 206, x0, 256);
      rimGrad.addColorStop(0.0, '#FFF0B4');
      rimGrad.addColorStop(0.26, def.rimHex);
      rimGrad.addColorStop(0.68, '#7A591C');
      rimGrad.addColorStop(1.0, '#140C04');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(x0, 206, cellW, 50);
      for (let m = 0; m < 32; m += 1) {
        const mx = x0 + (m / 32) * cellW;
        ctx.fillStyle = 'rgba(14, 9, 3, 0.24)';
        ctx.fillRect(mx, 208, 3, 36);
      }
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

function computeBlackjackBetSpotPos(
  lanePos: [number, number, number],
  isPortrait2x2: boolean,
  isPortrait = false,
): [number, number] {
  const rawX = isPortrait2x2
    ? lanePos[0] + (lanePos[0] < 0 ? -0.108 : 0.108)
    : lanePos[0];
  // Stage 7 [BUG-GFX-07] + Stage 10 Band-3 Calibration:
  // Clean separation below Hero's cards while keeping 2-hand Split & Landscape betting circles 100% inside the felt & above the bottom dock!
  const portraitZStep = lanePos[2] > 0.085 ? 0.114 : 0.128;
  const rawZ = isPortrait2x2 ? lanePos[2] + 0.020 : lanePos[2] + (isPortrait ? portraitZStep : 0.132);
  return clampToInnerFeltEllipse(rawX, rawZ);
}

function drawBlackjackFeltInlayCanvas(
  canvas: HTMLCanvasElement,
  activeHandIndex: number | null,
  handCount = 2,
  isPortrait = false,
  insuranceActive = false,
  showSideBet21Plus3 = false,
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const goldMain = insuranceActive ? '#FFE48E' : '#DFB85C';
  const goldInner = insuranceActive ? 'rgba(255, 232, 152, 0.96)' : 'rgba(223, 184, 92, 0.84)';
  const inkShadow = 'rgba(18, 12, 4, 0.44)';

  // Map world (wx, wz) inside [x: -0.29..+0.29, z: -0.055..+0.305] to canvas pixels
  const toPxX = (wx: number) => ((wx + 0.29) / 0.58) * width;
  const toPxY = (wz: number) => ((wz + 0.055) / 0.36) * height;
  const scaleX = width / 0.58;

  // 1. Curved Gold-Leaf Insurance Crescent ("INSURANCE PAYS 2 TO 1" — permanent Monte Carlo felt print, glowing luminous antique-gold when Insurance is open!)
  const arcCx = toPxX(0);
  const arcCy = toPxY(0.242);
  const rOuterPx = 0.298 * scaleX;
  const rInnerPx = 0.246 * scaleX;
  const rMidPx = (rOuterPx + rInnerPx) * 0.5;
  const halfAng = 0.68;
  const aStart = -Math.PI * 0.5 - halfAng;
  const aEnd = -Math.PI * 0.5 + halfAng;

  if (insuranceActive) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(arcCx, arcCy, rMidPx, aStart, aEnd);
    ctx.strokeStyle = 'rgba(255, 224, 124, 0.28)';
    ctx.lineWidth = (rOuterPx - rInnerPx) * 1.12;
    ctx.stroke();
    ctx.restore();
  }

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

  // 2. Crisp Monte Carlo Inlaid Gold Betting Circles dynamically matched to 1..4 active Blackjack hands!
  //    Active hand receives a luminous antique-gold halo ring + bright inner rim so player instantly sees which split hand is active!
  const clampedCount = Math.max(1, Math.min(4, Math.round(handCount || 1)));
  const isPortrait2x2 = isPortrait && clampedCount >= 3;
  const lanes = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(clampedCount, isPortrait);
  const circleRadiusM = clampedCount >= 3 ? 0.028 : 0.036;
  const innerRadiusM = clampedCount >= 3 ? 0.022 : 0.029;
  lanes.forEach((lanePos, spotIdx) => {
    const [bx, bz] = computeBlackjackBetSpotPos(lanePos, isPortrait2x2, isPortrait);
    const cx = toPxX(bx);
    const cy = toPxY(bz);
    const rOut = circleRadiusM * scaleX;
    const rIn = innerRadiusM * scaleX;
    const isActiveSpot = activeHandIndex === spotIdx;

    if (isActiveSpot) {
      const aura = ctx.createRadialGradient(cx, cy, rIn * 0.65, cx, cy, rOut * 1.62);
      aura.addColorStop(0.0, 'rgba(255, 224, 128, 0.44)');
      aura.addColorStop(0.55, 'rgba(246, 200, 88, 0.30)');
      aura.addColorStop(1.0, 'rgba(246, 200, 88, 0.0)');
      ctx.beginPath();
      ctx.arc(cx, cy, rOut * 1.62, 0, Math.PI * 2);
      ctx.fillStyle = aura;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, rOut, 0, Math.PI * 2);
    ctx.fillStyle = isActiveSpot ? 'rgba(255, 224, 130, 0.24)' : 'rgba(223, 184, 92, 0.09)';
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
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-6.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // 3. Stage 11 (`step_92`): Brushed-Brass "21+3" Side-Bet Diamond — HIDDEN when no 21+3 side-bet is active
  //    (kills half-clipped empty diamond behind the bottom bet dock!), and placed cleanly beside the gold circle above the dock when active!
  if (clampedCount === 1 && showSideBet21Plus3) {
    const [dxW, dzW] = clampToInnerFeltEllipse(isPortrait ? -0.108 : -0.128, isPortrait ? 0.208 : 0.215);
    const dCx = toPxX(dxW);
    const dCy = toPxY(dzW);
    const dHalf = 0.025 * scaleX;
    ctx.save();
    ctx.translate(dCx, dCy);
    ctx.beginPath();
    ctx.moveTo(0, -dHalf);
    ctx.lineTo(dHalf * 1.18, 0);
    ctx.lineTo(0, dHalf);
    ctx.lineTo(-dHalf * 1.18, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(223, 184, 92, 0.16)';
    ctx.fill();
    ctx.strokeStyle = inkShadow;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = '#DFB85C';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.font = '800 18px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F2D485';
    ctx.fillText('21+3', 0, 1);
    ctx.restore();
  }
}

function drawPokerAllInFeltLineCanvas(
  canvas: HTMLCanvasElement,
  dragProgress01: number,
  isAllIn: boolean,
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const toPxX = (wx: number) => ((wx + 0.29) / 0.58) * width;
  const toPxY = (wz: number) => ((wz + 0.055) / 0.36) * height;
  const intensity = THREE.MathUtils.clamp(isAllIn ? 1.0 : dragProgress01, 0, 1);
  if (intensity <= 0.04) return;

  // Curved antique-gold betting line arching cleanly across South felt between stack & pot!
  const yLine = toPxY(0.148);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(toPxX(-0.24), yLine + 24);
  ctx.quadraticCurveTo(toPxX(0.0), yLine - 28, toPxX(0.24), yLine + 24);
  if (isAllIn) {
    ctx.strokeStyle = 'rgba(255, 224, 118, 0.34)';
    ctx.lineWidth = 26;
    ctx.stroke();
  }
  ctx.strokeStyle = isAllIn
    ? 'rgba(255, 236, 156, 0.96)'
    : `rgba(223, 184, 92, ${(0.35 + intensity * 0.50).toFixed(2)})`;
  ctx.lineWidth = isAllIn ? 6.5 : 3.8;
  ctx.setLineDash(isAllIn ? [] : [18, 12]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp gold ALL-IN bet target ring cleanly north of the white [D] Dealer puck (zero chip-on-puck stabbing!)
  const ringCx = toPxX(0.205);
  const ringCy = toPxY(0.102);
  const ringR = (isAllIn ? 48 : 38) * (0.9 + intensity * 0.14);
  const grad = ctx.createRadialGradient(ringCx, ringCy, ringR * 0.25, ringCx, ringCy, ringR * 1.55);
  grad.addColorStop(0.0, isAllIn ? 'rgba(255, 228, 128, 0.52)' : 'rgba(223, 184, 92, 0.22)');
  grad.addColorStop(1.0, 'rgba(255, 228, 128, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR * 1.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = isAllIn ? '#FFF0A8' : '#DFB85C';
  ctx.lineWidth = isAllIn ? 5.0 : 3.0;
  ctx.stroke();

  if (isAllIn) {
    ctx.font = '900 30px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(18, 12, 4, 0.78)';
    ctx.lineWidth = 4.5;
    const textY = toPxY(0.205);
    ctx.strokeText('ALL-IN', toPxX(0.0), textY);
    ctx.fillStyle = '#FFE999';
    ctx.fillText('ALL-IN', toPxX(0.0), textY);
  }
  ctx.restore();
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
  private readonly chipShadowTex: THREE.CanvasTexture;
  private readonly chipShadowMat: THREE.MeshBasicMaterial;
  private readonly chipShadowMesh: THREE.InstancedMesh;
  private staticChipCount = 0;
  private lastPotAmount = 0;
  private lastSyncedMode: 'inactive' | 'poker' | 'blackjack' = 'inactive';
  private lastSeatBetChips: Partial<Record<SeatCompass6Max, number>> = {};
  private lastSeatStackChips: Partial<Record<SeatCompass6Max, number>> = {};
  private lastAllInSeats = new Set<SeatCompass6Max>();
  private lastPotWinnerSeat: SeatCompass6Max | null = null;
  private lastBjSplitHands: Array<{ betChips: number; doubleDownCardId?: string }> = [];
  private lastActiveBjHeroWagers: Array<{ betChips: number; doubleDownCardId?: string }> = [];
  private lastBjPayoutSeq: number | null = null;
  private lastBjPushSeq: number | null = null;
  private lastBjInsuranceActive = false;
  private lastBjSplitCount = 1;
  // Stage 9: Live camera-unprojected Studio Monitor bezel felt anchors + monotonic chip launch dedupe (`+0` draws!)
  private monitorWorldAnchors = new Map<string, [number, number, number]>();
  private lastChipLaunchSeq = -1;
  private seatLastChipLaunchMs = new Map<SeatCompass6Max, number>();
  private lastHasCommunityBoard = false;
  private lastHasShowdownRevealed = false;
  private lastHasHeroHoleCards = true;
  private chipDragPreview: ChipDragPreviewState | null = null;
  private lastPokerAllInLineSig = '';
  private readonly activeChipTosses: Array<{
    fromX: number;
    fromY: number;
    fromZ: number;
    ctrlX: number;
    ctrlZ: number;
    toX: number;
    toZ: number;
    toY: number;
    denomIndex: number;
    elapsedSec: number;
    durationSec: number;
    delaySec: number;
    spinSpeed: number;
    arcHeight: number;
    maxTilt: number;
    yawEnd: number;
    style: NonNullable<ChipTransferSpec['style']>;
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
  private lastBlackjackInlaySignature = '';
  private lastNonZeroPokerPotChips = 0;
  private puckScale = 1.0;

  // Dynamic Active-Deck Card-Back Texture applied onto Blackjack shoeCardWedge & discardStack (ZERO generic red blocks!)
  private deckBackTex: THREE.CanvasTexture | null = null;
  private deckBackMat: THREE.MeshStandardMaterial | null = null;
  private deckEdgeMat: THREE.MeshStandardMaterial | null = null;

  // Lazy-Loaded 3D Blackjack Multi-Deck Shoe & Discard Tray — compressed from 11 draws -> strictly 3 draws!
  // (Draw 1: BlackjackShoeOpaqueBatch [shoe_body + cut_card_marker], Draw 2: BlackjackDeckStacksBatch [shoe_card_wedge + discard_stack], Draw 3: discard_tray single-pass glass!)
  private shoeGroup: THREE.Group | null = null;
  private shoePivot: THREE.Group | null = null;
  private shoeLoadRequested = false;
  private onBlackjackShoeMountedCb: (() => void) | null = null;
  private shoeCardWedge: THREE.Object3D | null = null;
  private shoeCardWedgeBaseScaleZ = 1.0;
  private discardStack: THREE.Object3D | null = null;
  private discardStackBaseScaleY = 1.0;
  private cutCardMarker: THREE.Object3D | null = null;
  private cutCardFrontZ = 0;
  private shoeWedgeLenM = 0.118;
  private lastBlackjackShoeState: BlackjackShoeVisualState | null = null;
  private dealerPeekingActive = false;
  private shoeOpaqueBatchMesh: THREE.Mesh | null = null;
  private shoeOpaqueBatchParts: Array<{
    proxy: THREE.Object3D;
    basePositions: Float32Array;
    baseNormals: Float32Array;
    vertOffset: number;
    vertCount: number;
  }> = [];
  private shoeDeckBatchMesh: THREE.Mesh | null = null;
  private shoeDeckBatchParts: Array<{
    proxy: THREE.Object3D;
    basePositions: Float32Array;
    baseNormals: Float32Array;
    vertOffset: number;
    vertCount: number;
  }> = [];
  private readonly shoeScratchMat = new THREE.Matrix4();
  private readonly shoeScratchNormMat = new THREE.Matrix3();
  private readonly shoeScratchVec = new THREE.Vector3();
  private readonly shoeScratchRootInv = new THREE.Matrix4();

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
      bumpScale: 0.0018,
      vertexColors: true,
      roughness: 0.54,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -1.5,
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
    this.chipMesh.renderOrder = 3;
    this.root.add(this.chipMesh);

    // 1b. Stage 4 1-Draw Instanced 3mm Grounded Clay Chip Stack Contact AO Shadow Discs (weights every chip column into the felt!)
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 64;
    shCanvas.height = 64;
    const shCtx = shCanvas.getContext('2d');
    if (shCtx) {
      const grad = shCtx.createRadialGradient(32, 32, 10, 32, 32, 31);
      grad.addColorStop(0.0, 'rgba(10, 6, 3, 0.86)');
      grad.addColorStop(0.56, 'rgba(12, 7, 4, 0.64)');
      grad.addColorStop(0.80, 'rgba(14, 9, 5, 0.24)');
      grad.addColorStop(1.0, 'rgba(14, 9, 5, 0.0)');
      shCtx.fillStyle = grad;
      shCtx.fillRect(0, 0, 64, 64);
    }
    this.chipShadowTex = new THREE.CanvasTexture(shCanvas);
    this.chipShadowTex.colorSpace = THREE.SRGBColorSpace;
    const shGeom = new THREE.PlaneGeometry(CHIP_RADIUS_M * 2.86, CHIP_RADIUS_M * 2.86);
    shGeom.rotateX(-Math.PI * 0.5);
    this.chipShadowMat = new THREE.MeshBasicMaterial({
      map: this.chipShadowTex,
      transparent: true,
      opacity: 0.72,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.chipShadowMesh = new THREE.InstancedMesh(shGeom, this.chipShadowMat, MAX_CHIP_SHADOW_INSTANCES);
    this.chipShadowMesh.name = 'InstancedClayChipShadows';
    this.chipShadowMesh.count = 0;
    this.chipShadowMesh.frustumCulled = false;
    this.chipShadowMesh.renderOrder = 2;
    this.root.add(this.chipShadowMesh);

    // 2. 1-Draw Instanced Dealer (D), Small Blind (SB), and Big Blind (BB) Pucks (single 3x1 atlas!)
    this.puckAtlasTex = buildPuckAtlasTexture(this.maxAnisotropy);
    this.puckIndexAttr = new THREE.InstancedBufferAttribute(new Float32Array(3), 1);
    const puckGeom = buildBeveledPuckGeometry();
    puckGeom.setAttribute('aPuckIndex', this.puckIndexAttr);

    this.puckMat = new THREE.MeshStandardMaterial({
      // BT.709 Greyscale calibrated antique ivory clay (eliminates >225 red white-clip on [D] Dealer button across all 6 venues!)
      color: '#DFD6C5',
      map: this.puckAtlasTex,
      vertexColors: true,
      roughness: POKER_PUCK_ROUGHNESS,
      metalness: POKER_PUCK_METALNESS,
      polygonOffset: true,
      polygonOffsetFactor: -2.5,
      polygonOffsetUnits: -2.5,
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
    // Baked dark felt-contact drop-shadow foot skirt grounds all 3 pucks while saving 1 shadow draw call (<= 20 draws!)
    this.puckMesh.castShadow = false;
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
   * Stage 4 `[BUG-S4-C2-10]` KILLER: Hides static & mid-flight clay chips during tight `macro_card_reveal_cam`
   * (Dealer Blackjack flip / River reveal) so ZERO red/green chips ever cross over Dealer's face-up `J♥` while keeping
   * the gold felt inlay & Blackjack shoe visible!
   */
  public setMacroCardRevealChipHide(hide: boolean): void {
    if (this.disposed) return;
    if (hide) {
      this.chipMesh.visible = false;
      this.chipShadowMesh.visible = false;
    } else {
      this.chipMesh.visible = true;
      this.chipShadowMesh.visible = this.activeMode === 'poker' && this.chipShadowMesh.count > 0;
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
    this.deckBackMat.vertexColors = true;
    this.deckBackMat.needsUpdate = true;
    if (this.shoeDeckBatchMesh) {
      this.shoeDeckBatchMesh.material = this.deckBackMat;
    }
  }

  private buildDynamicMergedShoeBatch(
    batchName: string,
    entries: Array<{ proxy: THREE.Object3D; geom: THREE.BufferGeometry; isCardWedge?: boolean }>,
    material: THREE.Material,
    paintCardBackUvs: boolean,
  ): {
    mesh: THREE.Mesh;
    parts: Array<{
      proxy: THREE.Object3D;
      basePositions: Float32Array;
      baseNormals: Float32Array;
      vertOffset: number;
      vertCount: number;
    }>;
  } | null {
    const valid = entries.filter((e) => e.geom && e.geom.getAttribute('position'));
    if (valid.length === 0) return null;
    let totalVerts = 0;
    const allIndices: number[] = [];
    const parts: Array<{
      proxy: THREE.Object3D;
      basePositions: Float32Array;
      baseNormals: Float32Array;
      vertOffset: number;
      vertCount: number;
    }> = [];
    const mergedPos: number[] = [];
    const mergedNorm: number[] = [];
    const mergedUv: number[] = [];
    const mergedCol: number[] = [];

    for (const entry of valid) {
      const geom = entry.geom;
      const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
      const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const uvAttr = geom.getAttribute('uv') as THREE.BufferAttribute | undefined;
      const colAttr = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
      const vertCount = posAttr.count;
      const vertOffset = totalVerts;
      const basePositions = new Float32Array(vertCount * 3);
      const baseNormals = new Float32Array(vertCount * 3);

      geom.computeBoundingBox();
      const bb = geom.boundingBox;
      const minX = bb?.min.x ?? -0.05;
      const spanX = Math.max(1e-4, (bb?.max.x ?? 0.05) - minX);
      const minY = bb?.min.y ?? 0;
      const spanY = Math.max(1e-4, (bb?.max.y ?? 0.05) - minY);
      const minZ = bb?.min.z ?? -0.05;
      const spanZ = Math.max(1e-4, (bb?.max.z ?? 0.05) - minZ);

      for (let i = 0; i < vertCount; i += 1) {
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        const nx = normAttr ? normAttr.getX(i) : 0;
        const ny = normAttr ? normAttr.getY(i) : 1;
        const nz = normAttr ? normAttr.getZ(i) : 0;
        basePositions[i * 3] = px;
        basePositions[i * 3 + 1] = py;
        basePositions[i * 3 + 2] = pz;
        baseNormals[i * 3] = nx;
        baseNormals[i * 3 + 1] = ny;
        baseNormals[i * 3 + 2] = nz;
        mergedPos.push(px, py, pz);
        mergedNorm.push(nx, ny, nz);

        if (paintCardBackUvs) {
          const isCardFace = Math.abs(ny) > 0.55 || (Boolean(entry.isCardWedge) && Math.abs(nz) > 0.45);
          if (isCardFace) {
            const u = THREE.MathUtils.clamp((px - minX) / spanX, 0.02, 0.98);
            const v =
              Math.abs(ny) > 0.55
                ? THREE.MathUtils.clamp((pz - minZ) / spanZ, 0.02, 0.98)
                : THREE.MathUtils.clamp((py - minY) / spanY, 0.02, 0.98);
            mergedUv.push(u, 1.0 - v);
            mergedCol.push(1.0, 1.0, 1.0);
          } else {
            // Warm ivory cardstock cut-edges along stack sides
            mergedUv.push(0.004, 0.004);
            mergedCol.push(0.94, 0.90, 0.82);
          }
        } else {
          mergedUv.push(uvAttr ? uvAttr.getX(i) : 0, uvAttr ? uvAttr.getY(i) : 0);
          if (colAttr) {
            mergedCol.push(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
          } else {
            mergedCol.push(1.0, 1.0, 1.0);
          }
        }
      }

      const idxAttr = geom.getIndex();
      if (idxAttr) {
        for (let k = 0; k < idxAttr.count; k += 1) {
          allIndices.push(vertOffset + idxAttr.getX(k));
        }
      } else {
        for (let k = 0; k < vertCount; k += 1) {
          allIndices.push(vertOffset + k);
        }
      }

      parts.push({ proxy: entry.proxy, basePositions, baseNormals, vertOffset, vertCount });
      totalVerts += vertCount;
    }

    const outGeom = new THREE.BufferGeometry();
    outGeom.setAttribute('position', new THREE.Float32BufferAttribute(mergedPos, 3));
    outGeom.setAttribute('normal', new THREE.Float32BufferAttribute(mergedNorm, 3));
    outGeom.setAttribute('uv', new THREE.Float32BufferAttribute(mergedUv, 2));
    outGeom.setAttribute('color', new THREE.Float32BufferAttribute(mergedCol, 3));
    outGeom.setIndex(allIndices);

    const mesh = new THREE.Mesh(outGeom, material);
    mesh.name = batchName;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return { mesh, parts };
  }

  private syncBatchedShoeMeshes(): void {
    if (!this.shoeGroup) return;
    this.shoeGroup.updateMatrixWorld(true);
    this.shoeScratchRootInv.copy(this.shoeGroup.matrixWorld).invert();

    const updateBatch = (
      mesh: THREE.Mesh | null,
      parts: Array<{
        proxy: THREE.Object3D;
        basePositions: Float32Array;
        baseNormals: Float32Array;
        vertOffset: number;
        vertCount: number;
      }>,
    ) => {
      if (!mesh || parts.length === 0) return;
      const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const normAttr = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const v = this.shoeScratchVec;
      let anyVisible = false;
      for (const part of parts) {
        const visible = part.proxy.visible;
        if (!visible) {
          for (let i = 0; i < part.vertCount; i += 1) {
            posAttr.setXYZ(part.vertOffset + i, 0, -99, 0);
          }
          continue;
        }
        anyVisible = true;
        this.shoeScratchMat.multiplyMatrices(this.shoeScratchRootInv, part.proxy.matrixWorld);
        this.shoeScratchNormMat.getNormalMatrix(this.shoeScratchMat);
        for (let i = 0; i < part.vertCount; i += 1) {
          const b = i * 3;
          v.set(part.basePositions[b], part.basePositions[b + 1], part.basePositions[b + 2]).applyMatrix4(
            this.shoeScratchMat,
          );
          posAttr.setXYZ(part.vertOffset + i, v.x, v.y, v.z);
          v.set(part.baseNormals[b], part.baseNormals[b + 1], part.baseNormals[b + 2])
            .applyMatrix3(this.shoeScratchNormMat)
            .normalize();
          normAttr.setXYZ(part.vertOffset + i, v.x, v.y, v.z);
        }
      }
      mesh.visible = anyVisible;
      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
    };

    updateBatch(this.shoeOpaqueBatchMesh, this.shoeOpaqueBatchParts);
    updateBatch(this.shoeDeckBatchMesh, this.shoeDeckBatchParts);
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

  public getBlackjackShoeMouthWorldPos(): [number, number, number] {
    return [
      BLACKJACK_SHOE_MOUTH_WORLD[0],
      BLACKJACK_SHOE_MOUTH_WORLD[1],
      BLACKJACK_SHOE_MOUTH_WORLD[2],
    ];
  }

  public getSouthChipStackWorldPos(): [number, number, number] {
    return this.resolveSeatStackOrBetPos('south', 'stack');
  }

  public getActiveChipDragPreview(): ChipDragPreviewState | null {
    return this.chipDragPreview ? { ...this.chipDragPreview } : null;
  }

  /**
   * Direct 3D South chip-stack forward-drag preview: physically slides/grows a live clay chip column
   * across the felt toward the betting line and ignites a brushed-gold ALL-IN line at >= 88%!
   */
  public setChipDragPreview(preview: ChipDragPreviewState | null): void {
    if (this.disposed) return;
    if (!preview || !(preview.amountChips > 0) || preview.dragProgress01 <= 0.01) {
      if (this.chipDragPreview === null) return;
      this.chipDragPreview = null;
      this.lastPokerAllInLineSig = '';
      if (this.activeMode === 'poker') {
        this.insuranceArcMesh.visible = false;
      }
      this.flushActiveChipTosses();
      return;
    }
    this.chipDragPreview = {
      amountChips: Math.max(1, Math.round(preview.amountChips)),
      dragProgress01: THREE.MathUtils.clamp(preview.dragProgress01, 0, 1),
      isAllIn: Boolean(preview.isAllIn || preview.dragProgress01 >= 0.88),
      handIndex: preview.handIndex,
    };
    if (this.activeMode === 'poker') {
      const qBucket = Math.round(this.chipDragPreview.dragProgress01 * 12);
      const sig = `allin:${qBucket}:${this.chipDragPreview.isAllIn ? 1 : 0}`;
      if (sig !== this.lastPokerAllInLineSig) {
        this.lastPokerAllInLineSig = sig;
        this.lastBlackjackInlaySignature = '';
        drawPokerAllInFeltLineCanvas(
          this.insuranceArcCanvas,
          this.chipDragPreview.dragProgress01,
          Boolean(this.chipDragPreview.isAllIn),
        );
        this.insuranceArcTex.needsUpdate = true;
      }
      const isRusticTable =
        this.activeWorldId === 'park_bench' || this.activeWorldId === 'kitchen_morning';
      this.insuranceArcMesh.visible = !isRusticTable;
    }
    this.flushActiveChipTosses();
  }

  private resolveSeatStackOrBetPos(
    seatKey: PokerSeatKey,
    preferZone: 'stack' | 'bet',
  ): [number, number, number] {
    const seatMap = this.resolveSeatPoseMap();
    const canon = normalizePokerSeatKey(seatKey);
    // Stage 7.5 [P0-BJ-CRASH]: Always fall back to a valid SeatPose & safe coordinates if an unmapped seat key
    // (e.g., 'dealer', 'house', 'push', or 1P solo seat) reaches triggerPotSweepToSeat / chip transfers!
    const pose =
      seatMap[canon] ??
      seatMap.north ??
      seatMap.south ??
      (Object.values(seatMap)[0] as (typeof seatMap)[keyof typeof seatMap] | undefined);
    const isPortraitPoker = this.puckScale > 1.05 && this.activeMode === 'poker';
    if (preferZone === 'stack') {
      const p: readonly [number, number, number] =
        this.activeMode === 'blackjack' && canon === 'south'
          ? this.lastBjSplitCount >= 3
            ? [-0.315, 0.0026, 0.175]
            : [-0.275, 0.0026, 0.218]
          : this.activeMode === 'poker' && canon === 'south'
            ? [-0.265, 0.0026, 0.178]
            : (pose?.stackPos ?? pose?.forearmsPos ?? [0, 0.0026, -0.18]);
      const cz =
        isPortraitPoker && canon === 'north'
          ? Math.min(p[2], -0.228)
          : isPortraitPoker && p[2] > 0.04
            ? Math.max(p[2], 0.155)
            : p[2];
      return [p[0], 0.0026, cz];
    }
    const p: readonly [number, number, number] =
      this.activeMode === 'poker' && canon === 'south'
        ? [0.248, 0.0026, 0.148]
        : (pose?.betZonePos ?? pose?.handAnchorPos ?? [0, 0.0026, -0.06]);
    const cz =
      isPortraitPoker && canon === 'north'
        ? Math.min(p[2], -0.228)
        : isPortraitPoker && p[2] > 0.04
          ? Math.max(p[2], 0.148)
          : p[2];
    return [p[0], 0.0026, cz];
  }

  /** Stage 9: Sets live camera-unprojected felt anchors right beneath each active Studio Monitor bezel (`+0` draws). */
  public setMonitorWorldAnchors(
    anchors: ReadonlyMap<string, [number, number, number]> | null,
  ): void {
    this.monitorWorldAnchors.clear();
    if (!anchors || anchors.size === 0) return;
    for (const [key, pos] of anchors.entries()) {
      this.monitorWorldAnchors.set(key.trim().toLowerCase(), [pos[0], pos[1], pos[2]]);
    }
  }

  /** Stage 9: Returns interpolated world `(x, z)` of the primary airborne clay chip toss for live sibling monitor eye-gaze! */
  public getPrimaryAirborneChipWorldPos(): { x: number; z: number } | null {
    for (let i = this.activeChipTosses.length - 1; i >= 0; i -= 1) {
      const toss = this.activeChipTosses[i];
      const localT = (toss.elapsedSec - toss.delaySec) / Math.max(0.05, toss.durationSec);
      if (localT < 0 || localT >= 1) continue;
      const ease = 1 - (1 - localT) * (1 - localT) * (1 - localT);
      const inv = 1 - ease;
      return {
        x: inv * inv * toss.fromX + 2 * inv * ease * toss.ctrlX + ease * ease * toss.toX,
        z: inv * inv * toss.fromZ + 2 * inv * ease * toss.ctrlZ + ease * ease * toss.toZ,
      };
    }
    return null;
  }

  private resolveMonitorAnchorForSeat(seatKey: string | PokerSeatKey): [number, number, number] | null {
    if (this.monitorWorldAnchors.size === 0 || !seatKey) return null;
    const raw = String(seatKey).trim().toLowerCase();
    if (!raw || raw === 'south' || raw === 'human' || raw === 'hero' || raw === 'you' || raw === 'player') {
      return null;
    }
    const direct = this.monitorWorldAnchors.get(raw);
    if (direct) return direct;
    const canon = normalizePokerSeatKey(raw as PokerSeatKey);
    if (canon && canon !== 'south') {
      return this.monitorWorldAnchors.get(canon) ?? null;
    }
    return null;
  }

  /**
   * Stage 9 Auditor Catch (`pk6max_postfold_end.png`): Canonical zero-overlap Main Pot coordinates
   * strictly CLEAR of all 5 Community Board cards across Portrait & Landscape (Pre-Flop, Flop/Turn/River, Post-Fold & Showdown!).
   */
  private computePokerMainPotPos(
    hasCommunityBoard: boolean,
    hasShowdownRevealed: boolean,
    hasHeroHoleCards: boolean,
  ): [number, number, number] {
    const spec = TABLE_WORLD_SPECS[this.activeWorldId] ?? TABLE_WORLD_SPECS.park_bench;
    const [px, py] = spec.pokerAnchors.mainPotPos;
    const isPortraitPoker = this.puckScale > 1.05 && this.activeMode === 'poker';
    if (isPortraitPoker) {
      if (hasShowdownRevealed) {
        // Huge 17cm open felt river between Showdown Community Board (bottom -0.001m) & Hero Hole Cards (top +0.169m)!
        return [0.0, py, 0.090];
      }
      if (hasCommunityBoard) {
        // Stage 9 RC2 `[S9-RC-GFX-01]`: Post-fold (no Hero hole cards) drops to z=+0.092 (8.5cm clear below 9♠);
        // active Hero parks at z=+0.044 dead-center in the open felt river (+15mm below Flop AND +16mm above Hero hole cards — ZERO peek behind A♥/6♠!).
        return [0.0, py, hasHeroHoleCards ? 0.044 : 0.092];
      }
      return [0.0, py, -0.055];
    }
    // Landscape / Desktop:
    // - 2P straight-on iso (`monitorWorldAnchors.size === 0`) has low camera pitch where z=-0.214 peeks behind tilted Flop cards #2/#3;
    //   park Main Pot cleanly in the wide-open left-mid felt pocket (-0.235, +0.048) strictly clear of all 5 board cards AND Hero hole cards!
    // - 4P/6-Max steep overhead (`monitorWorldAnchors.size > 0`) parks cleanly at z=-0.214 (>=2.9cm pure felt above 9♠!).
    if (hasCommunityBoard && this.monitorWorldAnchors.size === 0) {
      return [-0.235, py, 0.048];
    }
    return [px, py, hasCommunityBoard ? -0.214 : -0.175];
  }

  /**
   * Stage 9 Auditor `[BUG-S9A-04]` (`pk6max_postfold_end.png` chips landing on 5♣/A♥ FIX):
   * Hard Community-Board Exclusion Zone Guard ensuring NO resting Poker chip cluster AND NO chip-toss landing point
   * EVER lands inside the 5-card Community Board rectangle across Portrait OR Landscape!
   */
  private avoidCommunityBoardZone(x: number, z: number): [number, number] {
    if (this.activeMode !== 'poker' || !this.lastHasCommunityBoard) {
      return [x, z];
    }
    const isPortraitPoker = this.puckScale > 1.05;
    if (isPortraitPoker) {
      const boardHalfX = 0.228;
      const boardMinZ = -0.145;
      const boardMaxZ = 0.036;
      if (Math.abs(x) <= boardHalfX && z >= boardMinZ && z <= boardMaxZ) {
        const pushSouthZ = this.lastHasShowdownRevealed || !this.lastHasHeroHoleCards ? 0.092 : 0.068;
        return [x, z < -0.072 ? -0.165 : pushSouthZ];
      }
      return [x, z];
    }
    const boardHalfX = 0.395;
    const boardMinZ = -0.176;
    const boardMaxZ = 0.032;
    if (Math.abs(x) <= boardHalfX && z >= boardMinZ && z <= boardMaxZ) {
      return [x, z < -0.072 ? -0.214 : 0.066];
    }
    return [x, z];
  }

  /**
   * Stage 10 Hard Blackjack Card-Zone Chip Exclusion Guard (`Critic step_48` + Auditor `[BUG-S10A-03]` KILLER):
   * Guarantees ZERO resting OR flying Blackjack chips ever land inside Dealer's card lane (`|x| <= 0.195, z in [-0.262, -0.105]`)
   * OR Hero's dealt card box (`|x| <= 0.148, z in [+0.010, +0.142]` -> pushed cleanly into the empty gold betting circle at `z = +0.186`!)
   */
  private avoidBlackjackDealerAndCardZones(x: number, z: number): [number, number] {
    if (this.activeMode !== 'blackjack') {
      return [x, z];
    }
    if (Math.abs(x) <= 0.195 && z >= -0.262 && z <= -0.105) {
      if (z < -0.220) {
        return [x >= 0 ? 0.218 : -0.218, z];
      }
      return [x, -0.092];
    }
    if (Math.abs(x) <= 0.148 && z >= 0.010 && z <= 0.142) {
      return [x, 0.186];
    }
    return [x, z];
  }

  private resolveChipEndpointWorldPos(
    endpoint: ChipTransferSpec['from'] | ChipTransferSpec['to'],
    role: 'from' | 'to',
    style: NonNullable<ChipTransferSpec['style']>,
  ): [number, number, number] {
    const isPortrait = this.puckScale > 1.05;
    const liveMainPotPos = this.computePokerMainPotPos(
      this.lastHasCommunityBoard,
      this.lastHasShowdownRevealed,
      this.lastHasHeroHoleCards,
    );
    if (endpoint === 'main_pot' || endpoint === 'pot') {
      return liveMainPotPos;
    }
    const epNorm = String(endpoint ?? '').toLowerCase();
    if (
      epNorm === 'dealer_tray' ||
      epNorm === 'house' ||
      epNorm === 'dealer' ||
      (this.activeMode === 'blackjack' && epNorm === 'north')
    ) {
      return [
        BLACKJACK_DEALER_TRAY_WORLD[0],
        BLACKJACK_DEALER_TRAY_WORLD[1],
        BLACKJACK_DEALER_TRAY_WORLD[2],
      ];
    }
    if (
      endpoint === 'bj_hand_0' ||
      endpoint === 'bj_hand_1' ||
      endpoint === 'bj_hand_2' ||
      endpoint === 'bj_hand_3'
    ) {
      const handIdx = Number(endpoint.slice(-1)) || 0;
      const count = Math.max(handIdx + 1, Math.min(4, this.lastBjSplitCount || 1));
      const isPortrait2x2 = isPortrait && count >= 3;
      const lanes = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(count, isPortrait);
      const lanePos = lanes[Math.min(handIdx, lanes.length - 1)] ?? [0, 0.0026, 0.14];
      const [bx, bz] = computeBlackjackBetSpotPos(lanePos, isPortrait2x2, isPortrait);
      if (style === 'bj_insurance') {
        return [-0.232, 0.0026, 0.030];
      }
      return [bx, 0.0026, bz];
    }
    const seatKey = endpoint as PokerSeatKey;
    // Stage 9 Bezel-Break Chip Physics (closes Auditor `HECTOR CALLS $25` 0px movement!):
    // Whenever Studio Monitors are active in Poker, launch chips literally OUT OF the acting rival's live Monitor
    // bottom-center bezel visibly across open green felt toward the Center Pot — and sweep winning Pots straight UP into the winner's bezel!
    if (this.activeMode === 'poker' && this.monitorWorldAnchors.size > 0) {
      const monPos = this.resolveMonitorAnchorForSeat(seatKey);
      if (monPos) {
        if (role === 'from') {
          return [monPos[0], 0.0032, monPos[2]];
        }
        if (style === 'pot_sweep') {
          return [monPos[0], 0.0032, monPos[2]];
        }
        // Stage 9 `[BUG-S9A-04]`: When a Community Board is live, ALWAYS deliver monitor bezel bets/shoves cleanly into
        // `liveMainPotPos` (NEVER interpolating to `travelT=0.72` right onto `z=+0.003` on top of 5♣/A♥!), clamped outside the board box!
        const travelT = this.lastHasCommunityBoard ? 1.0 : style === 'all_in_splash' ? 0.92 : 0.72;
        const rawTx = THREE.MathUtils.lerp(monPos[0], liveMainPotPos[0], travelT);
        const rawTz = THREE.MathUtils.lerp(monPos[2], liveMainPotPos[2], travelT);
        const [safeTx, safeTz] = this.avoidCommunityBoardZone(rawTx, rawTz);
        return [safeTx, 0.0028, safeTz];
      }
    }
    if (role === 'from') {
      const preferZone: 'stack' | 'bet' = style === 'pot_collect' ? 'bet' : 'stack';
      return this.resolveSeatStackOrBetPos(seatKey, preferZone);
    }
    const preferZone: 'stack' | 'bet' = style === 'pot_sweep' ? 'stack' : 'bet';
    return this.resolveSeatStackOrBetPos(seatKey, preferZone);
  }

  /**
   * Launches physical 3D clay-chip trajectories inside the SAME 1-draw-call InstancedClayChips mesh (+0 draw calls!).
   * Supports all 9 casino styles: bet_slide, all_in_splash, pot_collect, pot_sweep, double_down,
   * blackjack_payout (1:1 / 3:2), bj_wager, bj_insurance, and bj_loss.
   */
  public triggerChipTransfer(spec: ChipTransferSpec, opts?: { isBlackjack3To2?: boolean }): void {
    if (this.disposed || this.activeMode === 'inactive' || !spec || !(spec.amount > 0)) return;
    // Stage 4 Producer Catch (Portrait 4P Blackjack): suppress orphaned off-screen side-seat chip flights so ZERO purple/red
    // chips ever fly onto or away from empty left/right felt edges when side CPU rivals are off-screen!
    if (this.activeMode === 'blackjack' && this.puckScale > 1.05) {
      const isOffscreenSide = (ep: ChipTransferSpec['from']) =>
        ep === 'west' ||
        ep === 'east' ||
        ep === 'west_near' ||
        ep === 'east_near' ||
        ep === 'west_far' ||
        ep === 'east_far' ||
        ep === 'north_west' ||
        ep === 'north_east';
      if (isOffscreenSide(spec.from) || isOffscreenSide(spec.to)) {
        return;
      }
    }
    const style: NonNullable<ChipTransferSpec['style']> =
      spec.style ??
      (spec.from === 'main_pot' || spec.from === 'pot'
        ? 'pot_sweep'
        : spec.from === 'dealer_tray' || spec.from === 'house'
          ? 'blackjack_payout'
          : spec.to === 'main_pot' || spec.to === 'pot'
            ? 'pot_collect'
            : spec.to === 'dealer_tray' || spec.to === 'house'
              ? 'bj_loss'
              : 'bet_slide');

    const fromPos = this.resolveChipEndpointWorldPos(spec.from, 'from', style);
    const toPos = this.resolveChipEndpointWorldPos(spec.to, 'to', style);
    const isMonitorBezelPokerLaunch =
      this.activeMode === 'poker' &&
      this.monitorWorldAnchors.size > 0 &&
      (this.resolveMonitorAnchorForSeat(spec.from as PokerSeatKey) !== null ||
        this.resolveMonitorAnchorForSeat(spec.to as PokerSeatKey) !== null);
    const isBigRaiseStack = style === 'bet_slide' && spec.amount >= 100;

    const sloppiness = THREE.MathUtils.clamp(spec.tellSloppiness01 ?? 0.32, 0, 1);
    // Stage 9 Bezel-Break Chip Physics: readable 340-480ms clay chip arcs out of Studio Monitor bezels into Pot
    // (snappy casino rhythm on Table View, unmistakably visible across open green baize in TV Broadcast!).
    const styleCfg: Record<
      NonNullable<ChipTransferSpec['style']>,
      {
        maxChips: number;
        durationSec: number;
        staggerSec: number;
        arcBase: number;
        arcJitter: number;
        maxTilt: number;
        scatterX: number;
        scatterZ: number;
        curveBow: number;
        spinScale: number;
      }
    > = {
      bet_slide: {
        maxChips: isMonitorBezelPokerLaunch ? (isBigRaiseStack ? 11 : 8) : 7,
        durationSec: isMonitorBezelPokerLaunch ? (isBigRaiseStack ? 0.39 : 0.34) : 0.215,
        staggerSec: isMonitorBezelPokerLaunch ? 0.024 : 0.022,
        arcBase: (isMonitorBezelPokerLaunch ? 0.022 : 0.011) + sloppiness * 0.014,
        arcJitter: (isMonitorBezelPokerLaunch ? 0.007 : 0.004) + sloppiness * 0.008,
        maxTilt: (isMonitorBezelPokerLaunch ? 0.11 : 0.05) + sloppiness * 0.14,
        scatterX: 0.006 + sloppiness * 0.022,
        scatterZ: 0.006 + sloppiness * 0.016,
        curveBow: isMonitorBezelPokerLaunch ? 0.022 : 0.012,
        spinScale: 3.4 + sloppiness * 4.2,
      },
      bj_wager: {
        maxChips: 7,
        durationSec: 0.32,
        staggerSec: 0.020,
        arcBase: 0.016,
        arcJitter: 0.005,
        maxTilt: 0.08,
        scatterX: 0.006,
        scatterZ: 0.006,
        curveBow: 0.016,
        spinScale: 3.4,
      },
      bj_insurance: {
        maxChips: 4,
        durationSec: 0.34,
        staggerSec: 0.022,
        arcBase: 0.018,
        arcJitter: 0.005,
        maxTilt: 0.09,
        scatterX: 0.004,
        scatterZ: 0.004,
        curveBow: 0.018,
        spinScale: 3.6,
      },
      all_in_splash: {
        maxChips: isMonitorBezelPokerLaunch ? 14 : 12,
        durationSec: isMonitorBezelPokerLaunch ? 0.42 : 0.27,
        staggerSec: 0.022,
        arcBase: (isMonitorBezelPokerLaunch ? 0.032 : 0.024) + sloppiness * 0.015,
        arcJitter: 0.012 + sloppiness * 0.010,
        maxTilt: 0.20 + sloppiness * 0.10,
        scatterX: 0.018 + sloppiness * 0.022,
        scatterZ: 0.015 + sloppiness * 0.016,
        curveBow: 0.028,
        spinScale: 6.8 + sloppiness * 2.8,
      },
      pot_collect: {
        maxChips: 8,
        durationSec: isMonitorBezelPokerLaunch ? 0.29 : 0.22,
        staggerSec: 0.018,
        arcBase: 0.026,
        arcJitter: 0.009,
        maxTilt: 0.16,
        scatterX: 0.014,
        scatterZ: 0.012,
        curveBow: 0.018,
        spinScale: 5.2,
      },
      pot_sweep: {
        maxChips: 16,
        durationSec: isMonitorBezelPokerLaunch ? 0.46 : 0.36,
        staggerSec: 0.020,
        arcBase: isMonitorBezelPokerLaunch ? 0.026 : 0.019,
        arcJitter: 0.008,
        maxTilt: 0.10,
        scatterX: 0.018,
        scatterZ: 0.015,
        curveBow: 0.060,
        spinScale: 4.5,
      },
      double_down: {
        maxChips: 10,
        durationSec: 0.36,
        staggerSec: 0.020,
        arcBase: 0.020,
        arcJitter: 0.006,
        maxTilt: 0.10,
        scatterX: 0.008,
        scatterZ: 0.006,
        curveBow: 0.020,
        spinScale: 4.2,
      },
      blackjack_payout: {
        maxChips: opts?.isBlackjack3To2 ? 16 : 12,
        durationSec: 0.46,
        staggerSec: opts?.isBlackjack3To2 ? 0.018 : 0.020,
        arcBase: opts?.isBlackjack3To2 ? 0.032 : 0.024,
        arcJitter: 0.010,
        maxTilt: opts?.isBlackjack3To2 ? 0.14 : 0.11,
        scatterX: 0.013,
        scatterZ: 0.010,
        curveBow: opts?.isBlackjack3To2 ? 0.044 : 0.030,
        spinScale: 5.2,
      },
      bj_push: {
        maxChips: 8,
        durationSec: 0.34,
        staggerSec: 0.020,
        arcBase: 0.016,
        arcJitter: 0.005,
        maxTilt: 0.07,
        scatterX: 0.008,
        scatterZ: 0.006,
        curveBow: 0.018,
        spinScale: 3.2,
      },
      bj_loss: {
        maxChips: 9,
        durationSec: 0.38,
        staggerSec: 0.018,
        arcBase: 0.016,
        arcJitter: 0.005,
        maxTilt: 0.08,
        scatterX: 0.008,
        scatterZ: 0.006,
        curveBow: 0.028,
        spinScale: 3.6,
      },
    };

    const cfg = styleCfg[style];
    const cols = decomposeChipsToStacks(spec.amount, cfg.maxChips, 6);
    if (cols.length === 0) return;

    // Perpendicular lateral curve vector so pot sweeps & payouts glide in graceful curved casino ribbons!
    const dx = toPos[0] - fromPos[0];
    const dz = toPos[2] - fromPos[2];
    const dist = Math.max(0.05, Math.hypot(dx, dz));
    const perpX = -dz / dist;
    const perpZ = dx / dist;
    const curveSign = toPos[0] >= fromPos[0] ? 1 : -1;

    // Trim oldest queued tosses if near instanced chip budget so staticChipCount + flying <= 256
    const maxQueued = Math.max(12, Math.min(54, MAX_CLAY_CHIP_INSTANCES - this.staticChipCount));
    if (this.activeChipTosses.length + cfg.maxChips > maxQueued) {
      const overflow = this.activeChipTosses.length + cfg.maxChips - maxQueued;
      if (overflow > 0) {
        this.activeChipTosses.splice(0, Math.min(overflow, this.activeChipTosses.length));
      }
    }

    // Stage 9 Auditor `S9-Q2` (`pk4p_showdown.png` pot_sweep streaming flat across 5♠ FIX):
    // Whenever a Poker chip flight crosses the active Community Board Z-band (-0.11..+0.01), sweep the Bezier ribbon
    // cleanly AROUND the flank AND lifted vertically above the elevated 5-card Showdown board so zero chips bury board cards!
    const crossesCommunityBoard =
      this.activeMode === 'poker' &&
      this.lastHasCommunityBoard &&
      ((fromPos[2] > -0.015 && toPos[2] < -0.095) || (fromPos[2] < -0.095 && toPos[2] > -0.015));
    // Stage 10 Auditor `[BUG-S10A-03]` (`bj_1p_settled_h1`, `bj_3p_settled_h1`, `bj_4p_dealer_turn_t1000ms` KILLER):
    // Sweep ALL Blackjack payout/loss/push chip ribbons cleanly AROUND the right flank (`|midX| >= 0.258/0.315`, lifted +3.6cm)
    // so ZERO settlement chips ever stream across Dealer's J♠/6♦/2♦ OR Hero's J♥ A♠/6♥ 7♥ mid-flight!
    const toNorm = String(spec.to ?? '').toLowerCase();
    const isToDealerTray =
      toNorm === 'dealer_tray' ||
      toNorm === 'house' ||
      toNorm === 'dealer' ||
      (this.activeMode === 'blackjack' && toNorm === 'north');
    const isBjCardCrossingFlight =
      this.activeMode === 'blackjack' &&
      (style === 'blackjack_payout' || style === 'bj_loss' || style === 'bj_push' || style === 'pot_sweep' || isToDealerTray);
    const boardFlankSign = isBjCardCrossingFlight ? 1 : (fromPos[0] + toPos[0]) >= 0 ? 1 : -1;
    const minBoardClearX = isBjCardCrossingFlight
      ? (this.puckScale > 1.05 ? 0.258 : 0.315)
      : (this.puckScale > 1.05 ? 0.168 : 0.245);
    const boardArcBoost = crossesCommunityBoard
      ? (style === 'pot_sweep' ? 0.042 : 0.020)
      : isBjCardCrossingFlight
        ? 0.036
        : 0;

    let seq = 0;
    for (const col of cols) {
      for (let i = 0; i < col.count && seq < cfg.maxChips; i += 1) {
        const jx = deterministicJitter(seq * 19 + spec.amount, 3.1) * cfg.scatterX;
        const jz = deterministicJitter(seq * 23 + spec.amount, 5.7) * cfg.scatterZ;
        const fromJx = deterministicJitter(seq * 13 + spec.amount, 1.9) * 0.008;
        const fromJz = deterministicJitter(seq * 17 + spec.amount, 4.1) * 0.008;
        const ribbonLane =
          style === 'pot_sweep' || style === 'all_in_splash'
            ? ((seq % 3) - 1) * 0.018
            : style === 'blackjack_payout' && opts?.isBlackjack3To2
              ? ((seq % 2) * 2 - 1) * 0.022
              : 0;
        const rawMidX = (fromPos[0] + toPos[0]) * 0.5 + perpX * (cfg.curveBow * curveSign + ribbonLane);
        const midX = crossesCommunityBoard || isBjCardCrossingFlight
          ? boardFlankSign * Math.max(Math.abs(rawMidX), minBoardClearX) + ribbonLane * 0.45
          : rawMidX;
        const midZ = (fromPos[2] + toPos[2]) * 0.5 + perpZ * (cfg.curveBow * curveSign + ribbonLane);
        const rawToX = toPos[0] + jx;
        const rawToZ = toPos[2] + jz;
        // Never clamp `dealer_tray` lost chips back southward into Dealer's card lane (z=-0.22)!
        const [clampedToX, clampedToZ] = isToDealerTray
          ? [Math.max(0.208, rawToX), Math.min(-0.248, rawToZ)]
          : (() => {
              const [pokerSafeToX, pokerSafeToZ] = this.avoidCommunityBoardZone(rawToX, rawToZ);
              const [safeToX, safeToZ] = this.avoidBlackjackDealerAndCardZones(pokerSafeToX, pokerSafeToZ);
              return clampToInnerFeltEllipse(safeToX, safeToZ);
            })();
        this.activeChipTosses.push({
          fromX: fromPos[0] + fromJx,
          fromY: fromPos[1] + CHIP_HEIGHT_M * (0.5 + (seq % 4) * 0.65),
          fromZ: fromPos[2] + fromJz,
          ctrlX: midX,
          ctrlZ: midZ,
          toX: clampedToX,
          toZ: clampedToZ,
          toY: toPos[1] + CHIP_HEIGHT_M * (0.6 + (seq % 6) * 0.72),
          denomIndex: col.denomIndex,
          elapsedSec: 0,
          durationSec: cfg.durationSec,
          delaySec: seq * cfg.staggerSec,
          spinSpeed: (seq % 2 === 0 ? 1 : -1) * (cfg.spinScale + (seq % 4) * 0.55),
          arcHeight: cfg.arcBase + boardArcBoost + (seq % 3) * (cfg.arcJitter * 0.5),
          maxTilt: cfg.maxTilt,
          yawEnd: deterministicJitter(seq * 11, 7.3) * Math.PI,
          style,
        });
        seq += 1;
      }
    }
    this.flushActiveChipTosses();
  }

  /**
   * Launches a crisp ballistic clay-chip toss arc from any 6-Max seat into the center pot
   * inside the SAME 1-draw-call InstancedClayChips mesh (+0 draw calls!).
   */
  public triggerChipToss(fromSeat: PokerSeatKey, amount: number): void {
    this.triggerChipTransfer({
      from: fromSeat,
      to: 'main_pot',
      amount,
      style: 'pot_collect',
    });
  }

  private flushActiveChipTosses(): void {
    const dummy = new THREE.Object3D();
    let idx = this.staticChipCount;
    for (const toss of this.activeChipTosses) {
      if (idx >= MAX_CLAY_CHIP_INSTANCES) break;
      const localT = (toss.elapsedSec - toss.delaySec) / Math.max(0.05, toss.durationSec);
      if (localT < 0) continue;
      const t = Math.min(1, localT);
      // Smooth ease-out quadratic Bezier ribbon across the felt + crisp gravity arc + micro settle bounce!
      const ease =
        toss.style === 'pot_sweep'
          ? t < 0.5
            ? 2 * t * t
            : 1 - Math.pow(-2 * t + 2, 2) / 2
          : 1 - (1 - t) * (1 - t) * (1 - t);
      const inv = 1 - ease;
      const x = inv * inv * toss.fromX + 2 * inv * ease * toss.ctrlX + ease * ease * toss.toX;
      const z = inv * inv * toss.fromZ + 2 * inv * ease * toss.ctrlZ + ease * ease * toss.toZ;
      const baseY = toss.fromY + (toss.toY - toss.fromY) * ease;
      const arc = Math.sin(t * Math.PI) * toss.arcHeight;
      const settleBounce =
        t > 0.84 ? Math.sin(((t - 0.84) / 0.16) * Math.PI) * 0.0028 : 0;
      const y = baseY + arc + settleBounce;
      const tilt = Math.sin(t * Math.PI) * toss.maxTilt;

      dummy.position.set(x, y, z);
      dummy.rotation.set(tilt, toss.yawEnd + (1 - ease) * toss.spinSpeed, tilt * 0.55);
      // Stage 10 `[BUG-S10A-03]`: smoothly tuck lost house-rake chips into the Dealer chip rack at t > 0.78!
      const lossTuckScale =
        toss.style === 'bj_loss' && t > 0.78
          ? THREE.MathUtils.lerp(1.0, 0.08, (t - 0.78) / 0.22)
          : 1.0;
      dummy.scale.setScalar(lossTuckScale);
      dummy.updateMatrix();
      this.chipMesh.setMatrixAt(idx, dummy.matrix);
      this.chipDenomAttr.setX(idx, toss.denomIndex);
      idx += 1;
    }

    // Live Direct 3D South Chip-Stack Drag Preview column sliding forward across the felt toward the betting line!
    if (this.chipDragPreview && this.activeMode !== 'inactive' && idx < MAX_CLAY_CHIP_INSTANCES) {
      const dp = this.chipDragPreview;
      const fromP = this.resolveSeatStackOrBetPos('south', 'stack');
      const toEndpoint: ChipTransferSpec['to'] =
        this.activeMode === 'blackjack'
          ? (`bj_hand_${Math.max(0, Math.min(3, dp.handIndex ?? 0))}` as 'bj_hand_0')
          : 'south';
      const toP =
        this.activeMode === 'blackjack'
          ? this.resolveChipEndpointWorldPos(toEndpoint, 'to', 'bj_wager')
          : ([this.puckScale > 1.05 ? 0.218 : 0.236, 0.0026, this.puckScale > 1.05 ? 0.095 : 0.102] as const);
      const easeP = 1 - Math.pow(1 - dp.dragProgress01, 2.2);
      let curX = THREE.MathUtils.lerp(fromP[0], toP[0], easeP);
      let curZ = THREE.MathUtils.lerp(fromP[2], toP[2], easeP);
      // Hard puck-clearance guard: All-In / Raise preview chips NEVER clip through Dealer [D], [SB], or [BB] pucks!
      if (this.activeMode === 'poker') {
        const minClearPuck = 0.025 * Math.max(1.0, this.puckScale) + CHIP_RADIUS_M * 2.25 + 0.018;
        for (const puck of [this.dealerPuck, this.smallBlindPuck, this.bigBlindPuck]) {
          if (!puck.anchor.visible) continue;
          const px = puck.curPos.x;
          const pz = puck.curPos.z;
          const d = Math.hypot(curX - px, curZ - pz);
          if (d < minClearPuck) {
            curZ = Math.min(curZ, pz - minClearPuck);
          }
        }
      }
      const previewCols = decomposeChipsToStacks(dp.amountChips, dp.isAllIn ? 12 : 8, 8).slice(0, 2);
      previewCols.forEach((col, ci) => {
        const colOx = previewCols.length > 1 ? (ci - 0.5) * CHIP_RADIUS_M * 2.1 : 0;
        for (let hi = 0; hi < col.count && idx < MAX_CLAY_CHIP_INSTANCES; hi += 1) {
          const [cx, cz] = clampToInnerFeltEllipse(curX + colOx, curZ);
          const lift = dp.isAllIn ? 0.0055 : 0.0032 * dp.dragProgress01;
          dummy.position.set(cx, 0.0026 + lift + CHIP_HEIGHT_M * (0.5 + hi), cz);
          dummy.rotation.set(dp.dragProgress01 * 0.05, ci * 0.7 + hi * 0.25, 0);
          dummy.scale.setScalar(dp.isAllIn ? 1.06 : 1.02);
          dummy.updateMatrix();
          this.chipMesh.setMatrixAt(idx, dummy.matrix);
          this.chipDenomAttr.setX(idx, col.denomIndex);
          idx += 1;
        }
      });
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
      // Stage 9 `[CRITIC-GFX-01]`: Authentic casino Dealer button scale (~1.18x poker chip diameter, killing giant coaster pucks!)
      const visualPuckScale = this.puckScale > 1.05 ? 0.90 : 0.84;
      dummy.scale.setScalar(visualPuckScale);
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

  public setOnBlackjackShoeMounted(cb: (() => void) | null): void {
    this.onBlackjackShoeMountedCb = cb;
  }

  public isBlackjackShoeMounted(): boolean {
    return Boolean(this.shoeGroup);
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
          // Grounded via 0-extra-draw V3GroundingContactBatch tabletop contact shadows -> saves 5 shadow draw calls!
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial & { forceSinglePass?: boolean };
            if (std && mesh.geometry.attributes.color) {
              std.vertexColors = true;
            }
            if (std && std.transparent && std.side === THREE.DoubleSide) {
              // Single-pass smoked acrylic discard tray -> saves 1 double-pass draw call!
              std.forceSinglePass = true;
            }
          }
        }
      });

      // Symmetrical dealer-side pivots (+0.26 / -0.26, z = -0.20) angled inward ±0.24 rad so shoe_card_wedge
      // scales & cut_card_marker translates cleanly along the angled shoe chute across all 6 venues!
      const shoePivot = new THREE.Group();
      shoePivot.name = 'BlackjackShoePivot';
      // Stage 10 Dealer 5-to-7 Card Clearance (`bj_1p_settled_h1` shoe/tray impalement KILLER):
      // Seated at x=±0.246, z=-0.192 -> inner edges at |x| >= 0.215m give +5.3cm pure emerald clearance even on a 7-card Dealer hand!
      shoePivot.position.set(0.246, 0.0, -0.192);
      shoePivot.rotation.y = SHOE_INWARD_YAW_RAD;

      const discardPivot = new THREE.Group();
      discardPivot.name = 'BlackjackDiscardPivot';
      discardPivot.position.set(-0.246, 0.0, -0.192);
      discardPivot.rotation.y = DISCARD_INWARD_YAW_RAD;

      const extractFirstMesh = (rootNode: THREE.Object3D): THREE.Mesh | null => {
        let found: THREE.Mesh | null = null;
        rootNode.traverse((o) => {
          if (!found && (o as THREE.Mesh).isMesh) {
            found = o as THREE.Mesh;
          }
        });
        return found;
      };

      const replaceWithProxy = (
        name: string,
        pivot: THREE.Group,
        pivotOrigin: THREE.Vector3,
      ): { proxy: THREE.Object3D; geom: THREE.BufferGeometry; mat: THREE.Material } | null => {
        const node = scene.getObjectByName(name);
        if (!node) return null;
        const srcMesh = extractFirstMesh(node);
        const proxy = new THREE.Object3D();
        proxy.name = name;
        proxy.position.copy(node.position).sub(pivotOrigin);
        proxy.rotation.copy(node.rotation);
        proxy.scale.copy(node.scale);
        pivot.add(proxy);
        node.removeFromParent();
        if (!srcMesh) return null;
        const geom = srcMesh.geometry.clone();
        const mat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
        srcMesh.geometry.dispose();
        return { proxy, geom, mat };
      };

      const reparentKeepMesh = (name: string, pivot: THREE.Group, pivotOrigin: THREE.Vector3) => {
        const node = scene.getObjectByName(name);
        if (!node) return null;
        node.position.sub(pivotOrigin);
        pivot.add(node);
        return node;
      };

      const bodyData = replaceWithProxy('shoe_body', shoePivot, SHOE_TABLE_ORIGIN);
      const wedgeData = replaceWithProxy('shoe_card_wedge', shoePivot, SHOE_TABLE_ORIGIN);
      const cutData = replaceWithProxy('cut_card_marker', shoePivot, SHOE_TABLE_ORIGIN);
      const discardTrayNode = reparentKeepMesh('discard_tray', discardPivot, DISCARD_TABLE_ORIGIN);
      // Stage 4 Wave 4.3 Casino Materiality: Rich smoked obsidian crystal acrylic discard tray over emerald felt (kills pale foggy grey box!)
      if (discardTrayNode) {
        discardTrayNode.traverse((child) => {
          const dm = child as THREE.Mesh;
          if (!dm.isMesh) return;
          const std = dm.material as THREE.MeshStandardMaterial | undefined;
          if (std && std.isMeshStandardMaterial) {
            std.color.set('#1C1915');
            std.envMapIntensity = 0.28;
            std.roughness = 0.24;
            std.metalness = 0.12;
            std.opacity = Math.min(std.opacity ?? 1.0, 0.52);
            std.needsUpdate = true;
          }
        });
      }
      const discardStackData = replaceWithProxy('discard_stack', discardPivot, DISCARD_TABLE_ORIGIN);

      this.shoeCardWedge = wedgeData?.proxy ?? null;
      this.cutCardMarker = cutData?.proxy ?? null;
      this.discardStack = discardStackData?.proxy ?? null;

      scene.add(shoePivot);
      scene.add(discardPivot);

      // Draw 1: Merged opaque shoe housing + canary/red cut card (MasterSmoothPBR w/ vertex colors!)
      const opaqueEntries: Array<{ proxy: THREE.Object3D; geom: THREE.BufferGeometry }> = [];
      if (bodyData) opaqueEntries.push({ proxy: bodyData.proxy, geom: bodyData.geom });
      if (cutData) opaqueEntries.push({ proxy: cutData.proxy, geom: cutData.geom });
      const opaqueMat =
        bodyData?.mat ??
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          vertexColors: true,
          roughness: 0.60,
          metalness: 0.04,
          envMapIntensity: 0.22,
        });
      // Stage 4 Wave 4.3 Casino Materiality: Deep smoked-walnut satin lacquer shoe hood (kills pale beige plastic top & sky glare square!)
      if ((opaqueMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const stdOpaque = opaqueMat as THREE.MeshStandardMaterial;
        stdOpaque.color.multiplyScalar(0.76);
        stdOpaque.envMapIntensity = 0.30;
        stdOpaque.roughness = 0.40;
        stdOpaque.metalness = 0.12;
      }
      const opaqueBuilt = this.buildDynamicMergedShoeBatch(
        'BlackjackShoeOpaqueBatch',
        opaqueEntries,
        opaqueMat,
        false,
      );
      if (opaqueBuilt) {
        this.shoeOpaqueBatchMesh = opaqueBuilt.mesh;
        this.shoeOpaqueBatchParts = opaqueBuilt.parts;
        scene.add(opaqueBuilt.mesh);
      }
      opaqueEntries.forEach((e) => e.geom.dispose());

      // Draw 2: Merged active-deck shoe wedge + growing discard stack (shares live active deckBackMat!)
      const deckEntries: Array<{ proxy: THREE.Object3D; geom: THREE.BufferGeometry; isCardWedge?: boolean }> = [];
      if (wedgeData) deckEntries.push({ proxy: wedgeData.proxy, geom: wedgeData.geom, isCardWedge: true });
      if (discardStackData) deckEntries.push({ proxy: discardStackData.proxy, geom: discardStackData.geom });
      const deckMat =
        this.deckBackMat ??
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          vertexColors: true,
          roughness: 0.48,
          metalness: 0.04,
        });
      const deckBuilt = this.buildDynamicMergedShoeBatch(
        'BlackjackDeckStacksBatch',
        deckEntries,
        deckMat,
        true,
      );
      if (deckBuilt) {
        this.shoeDeckBatchMesh = deckBuilt.mesh;
        this.shoeDeckBatchParts = deckBuilt.parts;
        scene.add(deckBuilt.mesh);
      }
      deckEntries.forEach((e) => e.geom.dispose());

      this.shoePivot = shoePivot;
      this.shoeGroup = scene;
      this.shoeGroup.visible = this.activeMode === 'blackjack';
      this.root.add(this.shoeGroup);

      this.shoeCardWedgeBaseScaleZ = this.shoeCardWedge?.scale.z ?? 1.0;
      this.discardStackBaseScaleY = this.discardStack?.scale.y ?? 1.0;

      if (this.shoeCardWedge) {
        this.cutCardFrontZ = this.shoeCardWedge.position.z;
      }

      // Stage 3 [s3_04a/04b]: Hide discard_stack before first deal so empty smoked acrylic tray reveals its clean emerald velvet floor!
      if (this.discardStack) {
        this.discardStack.visible = false;
      }
      if (this.lastBlackjackShoeState) {
        this.applyBlackjackShoeVisuals(this.lastBlackjackShoeState);
      }
      this.applyDeckBackToShoeStacks();
      this.syncBatchedShoeMeshes();
      this.onBlackjackShoeMountedCb?.();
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
    this.syncBatchedShoeMeshes();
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
    const spacing =
      n >= 4
        ? 0.145
        : n === 3
          ? 0.175
          : isPortrait
            ? 0.212
            : 0.256;
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i += 1) {
      const centered = i - (n - 1) * 0.5;
      const x = centered * spacing;
      // Stage 4 `[BUG-S4-C2-11]` + Stage 10 Band-3 Calibration (`bj_4p_after_split` ZERO-OVERLAP LOCK):
      // Portrait 1-hand stays at z=0.064 (cleanly above bottom bar); Portrait 2-hand Split anchors cleanly in Band 3
      // at (±0.106, z=0.102) & Landscape 2-hand Split at (±0.128, z=0.114), strictly clear of Band 2 Tablemates!
      const z =
        n === 1
          ? (isPortrait ? 0.064 : 0.098)
          : n === 2
            ? (isPortrait ? 0.102 : 0.114)
            : 0.120 - Math.abs(centered) * 0.008;
      out.push([x, 0.0026, z]);
    }
    return out;
  }

  public syncVisualState(state: PokerBlackjackVisualState | null): void {
    if (this.disposed) return;

    if (!state || state.mode === 'inactive') {
      this.activeMode = 'inactive';
      this.lastSyncedMode = 'inactive';
      this.root.visible = false;
      this.staticChipCount = 0;
      this.lastPotAmount = 0;
      this.lastSeatBetChips = {};
      this.lastSeatStackChips = {};
      this.lastAllInSeats.clear();
      this.lastPotWinnerSeat = null;
      this.lastBjSplitHands = [];
      this.lastActiveBjHeroWagers = [];
      this.lastBjPayoutSeq = null;
      this.lastBjPushSeq = null;
      this.lastBjInsuranceActive = false;
      this.lastBjSplitCount = 1;
      this.chipDragPreview = null;
      this.lastPokerAllInLineSig = '';
      this.activeChipTosses.length = 0;
      this.chipMesh.count = 0;
      this.chipMesh.instanceMatrix.needsUpdate = true;
      this.chipShadowMesh.count = 0;
      this.chipShadowMesh.instanceMatrix.needsUpdate = true;
      this.dealerPuck.anchor.visible = false;
      this.smallBlindPuck.anchor.visible = false;
      this.bigBlindPuck.anchor.visible = false;
      this.flushPuckInstances();
      this.insuranceArcMesh.visible = false;
      this.dealerPeekingActive = false;
      if (this.shoeGroup) this.shoeGroup.visible = false;
      return;
    }

    const prevMode = this.lastSyncedMode;
    this.activeMode = state.mode;
    this.root.visible = true;
    if (state.mode === 'blackjack') {
      this.lastBjSplitCount = Math.max(1, Math.min(4, state.blackjackSplitHands?.length || 1));
    }

    if (state.mode === 'blackjack') {
      this.ensureBlackjackShoeLoaded();
      if (this.shoeGroup) this.shoeGroup.visible = true;
      if (state.blackjackShoe) {
        this.applyBlackjackShoeVisuals(state.blackjackShoe);
      }
      // Permanent Monte Carlo Blackjack felt inlay (INSURANCE PAYS 2 TO 1 + dynamic 1..4 gold betting circles + brushed-brass 21+3 diamond on single hand!)
      const splitCount = Math.max(1, Math.min(4, state.blackjackSplitHands?.length || 1));
      const isPortraitInlay = this.puckScale > 1.05;
      const insGlow = Boolean(state.blackjackInsuranceActive);
      const hasActiveSideBet21Plus3 = Boolean((state.blackjackSideBet21Plus3Chips ?? 0) > 0);
      const activeIdx =
        state.blackjackSplitHands?.find((h) => h.isActive)?.handIndex ??
        (state.blackjackSplitHands ? state.blackjackSplitHands.findIndex((h) => h.isActive) : -1);
      const resolvedActive = activeIdx >= 0 ? activeIdx : null;
      const inlaySig = `${resolvedActive ?? 'none'}:${splitCount}:${isPortraitInlay ? 'P' : 'L'}:${insGlow ? 'I1' : 'I0'}:${hasActiveSideBet21Plus3 ? 'S1' : 'S0'}`;
      if (resolvedActive !== this.lastActiveBlackjackHandIdx || inlaySig !== this.lastBlackjackInlaySignature) {
        this.lastActiveBlackjackHandIdx = resolvedActive;
        this.lastBlackjackInlaySignature = inlaySig;
        this.lastPokerAllInLineSig = '';
        drawBlackjackFeltInlayCanvas(
          this.insuranceArcCanvas,
          resolvedActive,
          splitCount,
          isPortraitInlay,
          insGlow,
          hasActiveSideBet21Plus3,
        );
        this.insuranceArcTex.needsUpdate = true;
      }
      const isRusticTable =
        this.activeWorldId === 'park_bench' || this.activeWorldId === 'kitchen_morning';
      this.insuranceArcMesh.visible = !isRusticTable;
    } else {
      this.dealerPeekingActive = false;
      if (state.chipDragPreview !== undefined) {
        this.chipDragPreview =
          state.chipDragPreview && state.chipDragPreview.dragProgress01 > 0.01
            ? { ...state.chipDragPreview }
            : null;
      }
      const isRusticTable =
        this.activeWorldId === 'park_bench' || this.activeWorldId === 'kitchen_morning';
      if (this.chipDragPreview && !isRusticTable) {
        const qBucket = Math.round(this.chipDragPreview.dragProgress01 * 12);
        const allInFlag = Boolean(
          this.chipDragPreview.isAllIn || this.chipDragPreview.dragProgress01 >= 0.88,
        );
        const sig = `allin:${qBucket}:${allInFlag ? 1 : 0}`;
        if (sig !== this.lastPokerAllInLineSig) {
          this.lastPokerAllInLineSig = sig;
          this.lastBlackjackInlaySignature = '';
          drawPokerAllInFeltLineCanvas(
            this.insuranceArcCanvas,
            this.chipDragPreview.dragProgress01,
            allInFlag,
          );
          this.insuranceArcTex.needsUpdate = true;
        }
        this.insuranceArcMesh.visible = true;
      } else {
        this.insuranceArcMesh.visible = false;
      }
      if (this.shoeGroup) this.shoeGroup.visible = false;
    }

    const seatMap = this.resolveSeatPoseMap();

    // 1. Pack all 3D Clay Chips FIRST so we have exact physical chip-cluster footprints for deterministic
    //    zero-overlap Dealer / Small Blind / Big Blind puck placement across ALL 6 seats & ALL 6 table shapes!
    let chipIdx = 0;
    let chipShadowIdx = 0;
    const dummy = new THREE.Object3D();
    const occupiedChipZones: Array<{ x: number; z: number; r: number }> = [];
    const pushChipColumnShadow = (colX: number, colZ: number, stackCount: number) => {
      if (chipShadowIdx >= MAX_CHIP_SHADOW_INSTANCES) return;
      const heightBoost = 1.0 + Math.min(0.28, (stackCount - 1) * 0.032);
      // Directional warm-lamp cast offset (-X/+Z away from practical right-rear key light)
      dummy.position.set(colX - 0.0042 * heightBoost, 0.0014, colZ + 0.0052 * heightBoost);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(heightBoost, 1.0, heightBoost);
      dummy.updateMatrix();
      this.chipShadowMesh.setMatrixAt(chipShadowIdx, dummy.matrix);
      chipShadowIdx += 1;
    };

    const isRoundTable =
      this.activeWorldId === 'aquarium_slate' ||
      this.activeWorldId === 'velvet_club' ||
      this.activeWorldId === 'conservatory_hearth';
    const emitChipCluster = (
      centerX: number,
      centerY: number,
      centerZ: number,
      amount: number,
      maxChips: number,
      seedSalt: number,
      colSpacing = CHIP_RADIUS_M * 2.18,
      maxColumns = 5,
      horizontalRow = false,
      isRichPotMound = false,
    ) => {
      // Stage 9 `[CRITIC-GFX-01]`: Richer multi-denomination casino pot mounds for $300+ / $500+ / $1,500+ Hold'em pots
      // so a $1,975 River pot looks like a real multi-stack casino mound instead of 5 sparse chips!
      let rawCols: ChipStackColumn[];
      if (isRichPotMound && amount >= 300) {
        const moundMaxPerCol = amount >= 1500 ? 7 : 6;
        const targetChips = Math.min(
          maxChips,
          amount >= 1500 ? 26 : amount >= 500 ? 18 : 13,
        );
        const expanded: ChipStackColumn[] = [];
        let rem = Math.round(amount);
        // Reserve 1 top purple $500 column (2-3 chips) on $1,000+ pots, then break remainder into lush $100/$25/$5 casino columns!
        if (rem >= 1000) {
          const p500 = Math.min(3, Math.floor((rem - 500) / 500));
          if (p500 > 0) {
            expanded.push({ denomIndex: 0, value: 500, count: p500 });
            rem -= p500 * 500;
          }
        }
        const c100 = Math.min(moundMaxPerCol, Math.floor(rem / 100));
        if (c100 > 0) {
          expanded.push({ denomIndex: 1, value: 100, count: c100 });
          rem -= c100 * 100;
        }
        const c25 = Math.min(moundMaxPerCol, Math.floor(rem / 25));
        if (c25 > 0) {
          expanded.push({ denomIndex: 2, value: 25, count: c25 });
          rem -= c25 * 25;
        }
        const usedNow = expanded.reduce((s, c) => s + c.count, 0);
        const needMore = Math.max(0, targetChips - usedNow);
        if (needMore > 0) {
          const extraRed = Math.min(moundMaxPerCol, needMore);
          if (extraRed > 0) {
            expanded.push({ denomIndex: 3, value: 5, count: extraRed });
          }
        }
        rawCols = expanded.length > 0 ? expanded : decomposeChipsToStacks(amount, maxChips, moundMaxPerCol);
      } else {
        rawCols = decomposeChipsToStacks(amount, maxChips, 12);
      }
      if (rawCols.length === 0) return;
      const cols = rawCols.slice(0, Math.max(1, maxColumns));
      const nCols = cols.length;
      // [CHIP-ZFIGHT-1/2 KILLER]: Guarantee every column chord >= 2.15 * CHIP_RADIUS_M (0.042m > 0.039m diameter!)
      // AND inset the cluster center cleanly away from the curved rail BEFORE adding (ox, oz) so outer columns NEVER crush
      // onto the same rail coordinate & Z-fight at identical Y!
      const stepXRow = Math.max(colSpacing, CHIP_RADIUS_M * 2.22);
      const ringR = horizontalRow
        ? ((nCols - 1) * 0.5) * stepXRow
        : nCols === 2
          ? colSpacing * 0.52
          : nCols === 3
            ? colSpacing * 0.68
            : nCols === 4
              ? colSpacing * 0.82
              : nCols >= 5
                ? colSpacing * 0.98
                : 0;
      const footprintRadius = ringR + CHIP_RADIUS_M * 1.08;
      // Pull cluster center inward by ringR so EVERY child column stays naturally inside the felt without per-column crushing!
      // Stage 9 `[BUG-S9A-04]` + Stage 10 Blackjack Dealer Exclusion: Enforce BOTH Community Board AND Blackjack Dealer Exclusion!
      const [pokerSafeCx, pokerSafeCz] = this.avoidCommunityBoardZone(centerX, centerZ);
      const [boardSafeCx, boardSafeCz] = this.avoidBlackjackDealerAndCardZones(pokerSafeCx, pokerSafeCz);
      const rawClamped = clampToInnerFeltEllipse(boardSafeCx, boardSafeCz, isRoundTable);
      let baseCx = rawClamped[0];
      let baseCz = rawClamped[1];
      if (ringR > 0.001) {
        const rxLimit = Math.max(0.08, (isRoundTable ? 0.345 : 0.375) - ringR);
        const rzLimit = Math.max(0.08, (isRoundTable ? 0.325 : 0.305) - (horizontalRow ? CHIP_RADIUS_M * 1.15 : ringR));
        const czOff = baseCz - POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ;
        const n2 = (baseCx / rxLimit) ** 2 + (czOff / rzLimit) ** 2;
        if (n2 > 1.0) {
          const s = 0.985 / Math.sqrt(n2);
          baseCx *= s;
          baseCz = POKER_CHIP_ELLIPSE_BOUNDS.ellipseCenterZ + czOff * s;
        }
      }
      occupiedChipZones.push({ x: baseCx, z: baseCz, r: footprintRadius });
      for (let ci = 0; ci < nCols && chipIdx < MAX_CLAY_CHIP_INSTANCES; ci += 1) {
        const col = cols[ci];
        let ox = 0;
        let oz = 0;
        if (horizontalRow) {
          ox = (ci - (nCols - 1) * 0.5) * stepXRow;
          oz = 0;
        } else if (nCols === 2) {
          ox = (ci - 0.5) * stepXRow;
        } else if (nCols >= 3) {
          const ringAng = (ci / nCols) * Math.PI * 2 + 0.4;
          ox = Math.cos(ringAng) * ringR;
          oz = Math.sin(ringAng) * ringR * 0.96;
        }

        const [colX, colZ] = clampToInnerFeltEllipse(baseCx + ox, baseCz + oz, isRoundTable);
        // BUG-NS-CIRCLED-04 FIX: Register EVERY individual chip column into occupiedChipZones
        // so D/SB/BB pucks NEVER impale outer columns of a multi-column chip cluster!
        occupiedChipZones.push({ x: colX, z: colZ, r: CHIP_RADIUS_M * 1.18 });
        pushChipColumnShadow(colX, colZ, col.count);
        // Deterministic per-column + per-height micro-Y bias kills 100% of coplanar top-face Z-fighting on mobile GPUs!
        const colYBias = ci * 0.00024;
        for (let hi = 0; hi < col.count && chipIdx < MAX_CLAY_CHIP_INSTANCES; hi += 1) {
          const jx = deterministicJitter(seedSalt + ci * 13 + hi, 1.3) * (CHIP_MAX_JITTER_M * 0.72);
          const jz = deterministicJitter(seedSalt + ci * 17 + hi, 2.9) * (CHIP_MAX_JITTER_M * 0.72);
          const yaw = deterministicJitter(seedSalt + ci * 23 + hi, 5.1) * Math.PI;
          const py = centerY + CHIP_HEIGHT_M * (0.5 + hi) + hi * 0.00014 + colYBias;
          const [chipX, chipZ] = clampToInnerFeltEllipse(colX + jx, colZ + jz, isRoundTable);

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

    // 1a. Main Pot & Side Pots: STRICTLY Poker only (never emit pokerPotChips on Blackjack Dealer's hole card in c4_09!)
    const isPortraitPoker = this.puckScale > 1.05 && state.mode === 'poker';
    const hasShowdownRevealedRivalsNow = Boolean(
      state.mode === 'poker' &&
        state.revealedRivalHoleCards &&
        Object.values(state.revealedRivalHoleCards).some((cards) => Boolean(cards && cards.length > 0)),
    );
    if (state.mode === 'poker') {
      if (state.pokerPotChips && state.pokerPotChips > 0) {
        this.lastNonZeroPokerPotChips = state.pokerPotChips;
      } else if (!hasShowdownRevealedRivalsNow) {
        this.lastNonZeroPokerPotChips = 0;
      }
    } else {
      this.lastNonZeroPokerPotChips = 0;
    }
    // Stage 5 C4 (`[BUG-C3-P0-02]` Showdown `$975` pot chips vanished because rules.ts zeroes pokerPotChips on settlement FIX):
    // Keep the contested clay pot stack gleaming on the felt during Showdown (`Plate 13`) until next hand deals!
    const effectivePokerPotChips =
      state.mode === 'poker'
        ? state.pokerPotChips && state.pokerPotChips > 0
          ? state.pokerPotChips
          : hasShowdownRevealedRivalsNow
            ? this.lastNonZeroPokerPotChips
            : 0
        : 0;
    const hasCommunityBoardNow = Boolean(state.communityCards && state.communityCards.length > 0);
    const hasHeroHoleCardsNow = Boolean(state.pokerHoleCards && state.pokerHoleCards.length > 0);
    this.lastHasCommunityBoard = hasCommunityBoardNow;
    this.lastHasShowdownRevealed = hasShowdownRevealedRivalsNow;
    this.lastHasHeroHoleCards = hasHeroHoleCardsNow;
    if (state.mode === 'poker' && effectivePokerPotChips > 0) {
      // Stage 9 Auditor Catch (`pk6max_postfold_end.png` tall black pot stack ON TOP OF 9♠ board card FIX):
      // Place Main Pot strictly CLEAR of all 5 Community Board cards across Portrait & Landscape (`computePokerMainPotPos`)!
      const [potX, py, potZ] = this.computePokerMainPotPos(
        hasCommunityBoardNow,
        hasShowdownRevealedRivalsNow,
        hasHeroHoleCardsNow,
      );
      const portraitTightBoardPot = isPortraitPoker && hasCommunityBoardNow && !hasShowdownRevealedRivalsNow && hasHeroHoleCardsNow;
      const isBigPot = effectivePokerPotChips >= 500;
      const isMegaPot = effectivePokerPotChips >= 1500;
      emitChipCluster(
        potX,
        py,
        potZ,
        effectivePokerPotChips,
        portraitTightBoardPot
          ? (isBigPot ? 16 : 12)
          : isPortraitPoker
            ? (isMegaPot ? 22 : isBigPot ? 18 : 14)
            : (isMegaPot ? 28 : isBigPot ? 22 : 18),
        101,
        portraitTightBoardPot ? CHIP_RADIUS_M * 1.92 : CHIP_RADIUS_M * 2.02,
        portraitTightBoardPot ? (isBigPot ? 3 : 2) : (isMegaPot ? 4 : 3),
        true,
        true,
      );
    }
    if (state.mode === 'poker' && state.pokerSidePots && state.pokerSidePots.length > 0) {
      state.pokerSidePots.forEach((potAmt, idx) => {
        if (!potAmt || potAmt <= 0) return;
        const sideX = (idx % 2 === 0 ? -1 : 1) * 0.148;
        emitChipCluster(sideX, 0.0026, -0.218, potAmt, 14, 210 + idx * 37);
      });
    }

    // 1b. Per-seat Chip Stacks & Active Street Bet Splashes across all 6 seats
    //     Growing High-Roller South Chip Fortress: upgrades denomination & tower height at $1k / $2.5k / $5k+
    //     while STRICTLY capping Mobile Portrait to <= 2 tidy iconic columns (0px Community Card or puck occlusion!)
    const isPortraitViewport = this.puckScale > 1.05;
    const hasShowdownRevealedRivals = Boolean(
      state.mode === 'poker' &&
        state.revealedRivalHoleCards &&
        Object.values(state.revealedRivalHoleCards).some((cards) => Boolean(cards && cards.length > 0)),
    );
    const seatEntries = Object.entries(state.seatStackChips ?? {}) as Array<[PokerSeatKey, number | undefined]>;
    seatEntries.forEach(([seatKey, stackAmt], idx) => {
      if (!stackAmt || stackAmt <= 0) return;
      const canon = normalizePokerSeatKey(seatKey);
      // [BUG-RM1-05B / BUG-RM4-03] During Poker Showdown when rival hole cards are tabled on the felt, suppress rival chip stacks
      // across BOTH Portrait AND Desktop/Wide so ZERO purple chips collide underneath tabled 8♥/9♥/10♥ Showdown cards!
      if (hasShowdownRevealedRivals && canon !== 'south') {
        return;
      }
      // Stage 10 Extension `[S10E-GFX-07]`: Suppress ALL static Blackjack bankroll towers across Portrait, Landscape, & Desktop
      // (kills phantom left Solo 1P Landscape chip stack at [-0.255, 0.210]! Active bets gleam inside gold bet circles.)
      if (state.mode === 'blackjack') {
        return;
      }
      if (isPortraitPoker && canon !== 'south') {
        return;
      }
      const pose =
        seatMap[canon] ??
        seatMap.north ??
        seatMap.south ??
        (Object.values(seatMap)[0] as (typeof seatMap)[keyof typeof seatMap] | undefined);
      const p =
        state.mode === 'poker' && canon === 'south'
          ? (isPortraitPoker ? ([-0.194, 0.0026, 0.206] as const) : ([-0.268, 0.0026, 0.178] as const))
          : (pose?.stackPos ?? pose?.forearmsPos ?? ([0, 0.0026, -0.18] as const));
      // Stage 7 [BUG-GFX-04]: Clear Portrait Poker Hero hole-card lane completely — tuck South stack neatly outward
      // (x=-0.194, z=0.206, 1-col) & park west_near/east_near rival stacks cleanly in upper flanks (z=-0.168, 1-col)
      // so Hero hole cards own wide-open unobstructed felt with ZERO edge crowding!
      const cx =
        isPortraitPoker && canon === 'north'
          ? Math.max(p[0], 0.178)
          : isPortraitPoker && canon === 'south'
            ? THREE.MathUtils.clamp(p[0], -0.196, 0.196)
            : isPortraitPoker
              ? Math.sign(p[0] || 1) * Math.min(Math.abs(p[0]), 0.180)
              : p[0];
      const cz =
        isPortraitPoker && (canon === 'north' || canon === 'west_far' || canon === 'east_far')
          ? Math.min(p[2], -0.206)
          : !isPortraitPoker && state.mode === 'poker' && (canon === 'north' || canon === 'west_far' || canon === 'east_far')
            ? Math.max(p[2], -0.214)
            : isPortraitPoker && (canon === 'west_near' || canon === 'east_near')
              ? -0.168
              : isPortraitPoker && p[2] > 0.04
                ? Math.max(p[2], 0.204)
                : p[2];
      if (canon === 'south') {
        const isWhale = stackAmt >= 5000;
        const isVip = stackAmt >= 2500;
        const isHighRoller = stackAmt >= 1000;
        const maxSouthCols = isPortraitViewport ? 1 : isWhale ? 4 : isVip ? 3 : isHighRoller ? 3 : 2;
        const maxSouthChips = isPortraitViewport
          ? isWhale
            ? 12
            : isHighRoller
              ? 10
              : 8
          : isWhale
            ? 32
            : isVip
              ? 26
              : isHighRoller
                ? 22
                : 16;
        emitChipCluster(cx, 0.0026, cz, stackAmt, maxSouthChips, 400 + idx * 53, CHIP_RADIUS_M * 2.12, maxSouthCols);
      } else {
        const maxRivalCols = isPortraitViewport ? 1 : 3;
        emitChipCluster(cx, 0.0026, cz, stackAmt, isPortraitViewport ? 8 : 14, 400 + idx * 53, CHIP_RADIUS_M * 2.14, maxRivalCols);
      }
    });

    const hasActiveBjSplitWagers = Boolean(
      state.mode === 'blackjack' &&
        state.blackjackSplitHands &&
        state.blackjackSplitHands.some((h) => (h.betChips ?? 0) > 0),
    );
    const betEntries = Object.entries(state.seatBetChips ?? {}) as Array<[PokerSeatKey, number | undefined]>;
    betEntries.forEach(([seatKey, betAmt], idx) => {
      if (!betAmt || betAmt <= 0) return;
      const canon = normalizePokerSeatKey(seatKey);
      if (hasShowdownRevealedRivals && canon !== 'south') {
        return;
      }
      // Stage 10 Band-2 Blackjack Tablemate Wager Lane:
      // Suppress orphaned Portrait side-seat bets ONLY when no active multi-seat tablemate hands exist (`c4Rig` Solo/Test invariant!).
      // When tablemates ARE seated (`blackjackTablemateHands.length > 0`), render tidy max-4-chip wagers cleanly SOUTH of their Band-2 cards!
      const hasMultiSeatBjTablemates = Boolean(
        state.mode === 'blackjack' &&
          state.blackjackTablemateHands &&
          state.blackjackTablemateHands.length > 0,
      );
      if (state.mode === 'blackjack' && isPortraitViewport && canon !== 'south' && !hasMultiSeatBjTablemates) {
        return;
      }
      // BUG-079 FIX: In Solo/Multi Blackjack, NEVER drop a stray right-side chip from seatBetChips.south!
      // When splitHands already render the wager, skip; during pre-deal betting, lock South's wager DEAD-CENTER inside the gold betting circle!
      if (state.mode === 'blackjack' && canon === 'north') {
        // RM-Q5 FIX: Blackjack Dealer (north) NEVER posts a player bet chip (eliminates stray green $25 chip on Dealer's hole card!)
        return;
      }
      if (state.mode === 'blackjack' && canon === 'south') {
        if (hasActiveBjSplitWagers) return;
        const lane0 = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(1, isPortraitViewport)[0] ?? [0, 0.0026, 0.098];
        const [bx, bz] = computeBlackjackBetSpotPos(lane0, false, isPortraitViewport);
        emitChipCluster(bx, 0.0026, bz, betAmt, 10, 700 + idx * 41);
        return;
      }
      const pose =
        seatMap[canon] ??
        seatMap.north ??
        seatMap.south ??
        (Object.values(seatMap)[0] as (typeof seatMap)[keyof typeof seatMap] | undefined);
      // Keep South active bet stack strictly outboard of South's 2 Hole Cards AND clear of South pucks;
      // in 4P Blackjack ([BUG-S3-WIDE-01 / BUG-S3-C5-01]), place West/East tablemate bet chips strictly south of dealt cards
      // (>= 6.5cm pure green felt clear of West/East dealt face-up cards at ±0.172/+0.062 Portrait, AND clear of discard tray/shoe)!
      const isSoloBjTablemate = Boolean(
        state.mode === 'blackjack' &&
          state.blackjackTablemateHands &&
          state.blackjackTablemateHands.length === 1,
      );
      const p =
        state.mode === 'poker' && canon === 'south'
          ? (isPortraitPoker ? ([0.186, 0.0026, 0.148] as const) : ([0.228, 0.0026, 0.112] as const))
          : isSoloBjTablemate && isPortraitViewport && (canon === 'west_far' || canon === 'west_near')
            ? ([-0.146, 0.0026, 0.056] as const)
            : isSoloBjTablemate && isPortraitViewport && (canon === 'east_far' || canon === 'east_near')
              ? ([0.146, 0.0026, 0.056] as const)
              : state.mode === 'blackjack' && canon === 'west_far'
                ? (isPortraitViewport ? ([-0.160, 0.0026, -0.004] as const) : ([-0.256, 0.0026, 0.008] as const))
                : state.mode === 'blackjack' && canon === 'west_near'
                  ? (isPortraitViewport ? ([-0.166, 0.0026, 0.138] as const) : ([-0.238, 0.0026, 0.152] as const))
                  : state.mode === 'blackjack' && canon === 'east_far'
                    ? (isPortraitViewport ? ([0.160, 0.0026, -0.004] as const) : ([0.256, 0.0026, 0.008] as const))
                    : state.mode === 'blackjack' && canon === 'east_near'
                      ? (isPortraitViewport ? ([0.166, 0.0026, 0.138] as const) : ([0.238, 0.0026, 0.152] as const))
                      : (pose?.betZonePos ?? pose?.handAnchorPos ?? ([0, 0.0026, -0.06] as const));
      // Stage 11 (`step_154` Hold'em 4P Portrait tidy blind/bet pockets): keep rival bet stacks tightly aligned inboard
      // (`|betX| <= 0.156`, pre-flop north rail `z=-0.156` / post-flop open river `z=+0.052`, 1 column) so chips never scatter!
      const betX =
        isPortraitPoker && canon !== 'south'
          ? Math.sign(p[0] || 1) * Math.min(Math.abs(p[0]), 0.156)
          : p[0];
      const cz =
        isPortraitPoker && (canon === 'north' || canon === 'west_far' || canon === 'east_far')
          ? Math.min(p[2], -0.228)
          : state.mode === 'poker' && (canon === 'west_far' || canon === 'east_far' || canon === 'north')
            ? Math.min(p[2], -0.236)
            : isPortraitPoker && (canon === 'west_near' || canon === 'east_near')
              ? hasCommunityBoardNow
                ? 0.052
                : -0.156
              : isPortraitPoker && canon !== 'south' && p[2] > 0.04
                ? Math.max(p[2], 0.148)
                : p[2];
      const maxBetChipsForSeat = state.mode === 'blackjack' && canon !== 'south' ? 4 : isPortraitPoker ? 8 : 10;
      const maxBetColsForSeat = (state.mode === 'blackjack' && canon !== 'south') || isPortraitPoker ? 1 : 2;
      emitChipCluster(betX, 0.0026, cz, betAmt, maxBetChipsForSeat, 700 + idx * 41, CHIP_RADIUS_M * 2.15, maxBetColsForSeat);
    });

    // 1b1b. Stage 11 (`step_92`): Live 21+3 side-bet clay chip stack resting directly on the active 21+3 felt diamond!
    if (
      state.mode === 'blackjack' &&
      (state.blackjackSideBet21Plus3Chips ?? 0) > 0 &&
      Math.max(1, state.blackjackSplitHands?.length || 1) === 1
    ) {
      const [sxW, szW] = clampToInnerFeltEllipse(isPortraitViewport ? -0.108 : -0.128, isPortraitViewport ? 0.208 : 0.215);
      emitChipCluster(sxW, 0.0026, szW, state.blackjackSideBet21Plus3Chips ?? 0, 5, 789, CHIP_RADIUS_M * 2.1, 1);
    }

    // 1b2. Stage 10 Multi-Seat Blackjack Tablemate Wagers (`blackjackTablemateHands[].betChips` fallback when not in `seatBetChips`!)
    if (state.mode === 'blackjack' && state.blackjackTablemateHands && state.blackjackTablemateHands.length > 0) {
      const isSoloBjTmFallback = state.blackjackTablemateHands.length === 1;
      const emittedSeatBetSet = new Set<SeatCompass6Max>(
        betEntries
          .filter(([, amt]) => (amt ?? 0) > 0)
          .map(([sk]) => normalizePokerSeatKey(sk)),
      );
      const usedBjTmChipSlots = new Set<string>();
      state.blackjackTablemateHands.forEach((tm, tmIdx) => {
        const tmBet = tm.betChips ?? 0;
        if (tmBet <= 0) return;
        let canon = normalizePokerSeatKey(tm.compass);
        if (canon === 'north' || canon === 'south' || emittedSeatBetSet.has(canon)) return;
        if (usedBjTmChipSlots.has(canon)) {
          canon = canon === 'west_far' ? 'west_near' : canon === 'west_near' ? 'west_far' : canon === 'east_far' ? 'east_near' : 'east_far';
        }
        usedBjTmChipSlots.add(canon);
        const spot: readonly [number, number] =
          isSoloBjTmFallback && isPortraitViewport && (canon === 'west_far' || canon === 'west_near')
            ? [-0.146, 0.056]
            : isSoloBjTmFallback && isPortraitViewport && (canon === 'east_far' || canon === 'east_near')
              ? [0.146, 0.056]
              : canon === 'west_far'
                ? (isPortraitViewport ? [-0.160, -0.004] : [-0.256, 0.008])
                : canon === 'west_near'
                  ? (isPortraitViewport ? [-0.166, 0.138] : [-0.238, 0.152])
                  : canon === 'east_far'
                    ? (isPortraitViewport ? [0.160, -0.004] : [0.256, 0.008])
                    : (isPortraitViewport ? [0.166, 0.138] : [0.238, 0.152]);
        emitChipCluster(spot[0], 0.0026, spot[1], tmBet, 4, 830 + tmIdx * 31, CHIP_RADIUS_M * 2.15, 1);
      });
    }

    // 1c. Reserve active South Raise / All-In preview stack in occupiedChipZones so [D]/[SB]/[BB] never intersect it!
    if (this.chipDragPreview && state.mode === 'poker') {
      const dp = this.chipDragPreview;
      const fromP = this.resolveSeatStackOrBetPos('south', 'stack');
      const toPx = isPortraitViewport ? 0.218 : 0.236;
      const toPz = isPortraitViewport ? 0.095 : 0.102;
      const easeP = 1 - Math.pow(1 - dp.dragProgress01, 2.2);
      const [prevX, prevZ] = clampToInnerFeltEllipse(
        THREE.MathUtils.lerp(fromP[0], toPx, easeP),
        THREE.MathUtils.lerp(fromP[2], toPz, easeP),
      );
      occupiedChipZones.push({ x: prevX, z: prevZ, r: CHIP_RADIUS_M * 2.45 });
    }

    // 2. Sync Dealer / Small Blind / Big Blind Pucks AFTER chip clusters with a strict non-overlap solver:
    //    BUG-NS-CIRCLED-04 FIX: Penalty hierarchy puck-on-puck (2600+) > chip-impale HARD BAN (1800+) > card-burial (700+)
    //    so pucks NEVER deliberately sacrifice themselves into a chip stack to avoid the board box!
    const placedPucks: Array<{ x: number; z: number }> = [];
    // Stage 9 `[CRITIC-GFX-01]`: Match authentic casino puck radius (~1.18x poker chip diameter)
    const visualPuckScaleForRadius = this.puckScale > 1.05 ? 0.90 : 0.84;
    const puckRadiusM = 0.0268 * visualPuckScaleForRadius;
    const evaluatePuckCandidate = (
      cx: number,
      cz: number,
      isPortraitPuck: boolean,
      ownerSeat?: SeatCompass6Max,
    ): number => {
      let penalty = 0;
      for (const czZone of occupiedChipZones) {
        // Stage 3 Pixel 11 Pro XL Fix (Producer Photos #2 & #3): hard >= 0.085m chip-to-puck repulsion radius so
        // bet chip stacks NEVER overlap or Z-fight inside circular [SB]/[BB]/[D] pucks across Portrait & Landscape!
        const minClear = Math.max(0.085, puckRadiusM + czZone.r + 0.024);
        const d = Math.hypot(cx - czZone.x, cz - czZone.z);
        if (d < minClear) {
          penalty += 3800 + (minClear - d) * 3200;
        }
      }
      for (const prev of placedPucks) {
        const minPuckClear = isPortraitPuck
          ? Math.max(0.118, puckRadiusM * 2.0 + 0.050)
          : Math.max(0.108, puckRadiusM * 2.0 + 0.048);
        const d = Math.hypot(cx - prev.x, cz - prev.z);
        if (d < minPuckClear) {
          // Stage 7 [GFX-BUG-21A]: Hard puck separation (7200+ > chip=3800), strictly under board=7600 & hero=7800
          // so pucks NEVER touch chips/sibling pucks AND NEVER jump into Hero hole cards or Community Board!
          penalty += 7200 + (minPuckClear - d) * 4000;
        }
      }
      // Stage 10 Extension `[S10E-GFX-09]` (Lead `step_108_shot_2`, `step_120_shot_2`):
      // Hard-fence Hero vs Rival lanes (> hero=7800, board=7600, puck=7200, chip=3800) so Rival D/SB/BB pucks
      // NEVER teleport south beside `You` (cz > 0.045) and South pucks NEVER jump into the rival north rail!
      if (ownerSeat === 'south' && cz < 0.04) {
        penalty += 9200;
      }
      if (ownerSeat && ownerSeat !== 'south' && cz > 0.045) {
        penalty += 9200;
      }
      if ((ownerSeat === 'north' || (isPortraitPuck && ownerSeat && ownerSeat !== 'south')) && cz > -0.175) {
        penalty += 2400;
      }
      // BUG-PLAY-02B + [BUG-S3-C5-11] FIX: Widen boardMinZ north exclusion (-0.182 - puckRadiusM) so [BB]/[SB]/[D]
      // NEVER land underneath the top corners of Flop/Turn/River cards (10♠/J♠/K♣) while keeping Landscape/Portrait pockets 0-penalty!
      const boardHalfW = (isPortraitPuck ? 0.268 : 0.352) + puckRadiusM;
      const boardMinZ = -0.182 - puckRadiusM;
      const boardMaxZ = (isPortraitPuck ? 0.070 : 0.082) + puckRadiusM;
      if (Math.abs(cx) < boardHalfW && cz > boardMinZ && cz < boardMaxZ) {
        // STRICTLY ABOVE puck-on-puck (7200) & chip overlap (3800) so pucks NEVER jump into the 5-card Community Board!
        penalty += 7600;
      }
      // Stage 8 + Stage 11 (`step_139`): Rectangular Landscape Hero hole cards span |x| <= 0.19m -> heroHalfW = 0.218 keeps South [D] at ±0.268m zero-penalty & firmly inboard!
      const heroHalfW = (isPortraitPuck ? 0.136 : isRoundTable ? 0.252 : 0.218) + puckRadiusM;
      if (Math.abs(cx) < heroHalfW && cz > 0.072 - puckRadiusM && cz < 0.345 + puckRadiusM) {
        // STRICTLY ABOVE puck-on-puck (7200) & chip overlap (3800) so South BB/SB/D NEVER lands on Hero's hole cards!
        penalty += 7800;
      }
      // Gameplay catch (ceremony_05): Exclude Hold'em folded muck bay (-0.28, -0.17) cleanly without starving (-0.220, -0.215) North pocket!
      if (Math.hypot(cx - -0.28, cz - -0.17) < puckRadiusM + 0.040) {
        penalty += 2300;
      }
      const hasRevealedRivals = Boolean(
        state.revealedRivalHoleCards &&
          Object.values(state.revealedRivalHoleCards).some((cards) => Boolean(cards && cards.length > 0)),
      );
      if (hasRevealedRivals && Math.abs(cx) < 0.305 && cz < -0.175) {
        penalty += 3200;
      }
      return penalty;
    };

    const hasRevealedShowdownRivals = Boolean(
      state.revealedRivalHoleCards &&
        Object.values(state.revealedRivalHoleCards).some((cards) => Boolean(cards && cards.length > 0)),
    );

    const syncPuck = (
      puck: AnimatedPuckState,
      seatKey: PokerSeatKey | undefined,
      offsetX = 0,
      offsetZ = 0,
    ) => {
      // BUG-P2-G2-02 FIX: During Poker Showdown when rival hole cards are tabled across Row 1 + 5-card Board + Hero Row 3,
      // hide blind/dealer pucks cleanly so ZERO pucks ever get buried underneath tabled Showdown cards!
      if (!seatKey || state.mode !== 'poker' || hasRevealedShowdownRivals) {
        puck.anchor.visible = false;
        return;
      }
      const canonicalSeat = normalizePokerSeatKey(seatKey);
      const pose =
        seatMap[canonicalSeat] ??
        seatMap.north ??
        seatMap.south ??
        (Object.values(seatMap)[0] as (typeof seatMap)[keyof typeof seatMap] | undefined);
      const basePos = pose?.dealerPuckPos ?? pose?.betZonePos ?? pose?.handAnchorPos ?? ([0, 0.0026, -0.18] as const);
      const isPortraitPuck = this.puckScale > 1.05;
      let rawPx = basePos[0] + offsetX;
      let rawPz = basePos[2] + offsetZ;
      if (canonicalSeat === 'south') {
        // Stage 5 C4 + Stage 8 + Stage 11 (`step_139` / Test #44): Portrait South [D]/[SB] inside |x| <= 0.174m,
        // Round & Rectangular 6-Max Landscape cleanly inboard at ±0.278m, z=0.192 (0.094m clear of South bet stack at 0.228/0.112,
        // 100% clear of Hero hole cards |x|<=0.195, AND firmly inboard of wood rails <= 0.292m!).
        rawPx = isPortraitPuck
          ? (offsetX < -0.02 ? -0.174 : 0.174)
          : (offsetX < -0.02 ? -0.278 : 0.278);
        rawPz = isPortraitPuck ? 0.176 : isRoundTable ? 0.142 : 0.192;
      } else if (canonicalSeat === 'north') {
        rawPx = offsetX < -0.02 ? -0.174 : offsetX > 0.02 ? -0.074 : -0.174;
        rawPz = offsetX < -0.02 ? -0.234 : offsetX > 0.02 ? -0.258 : -0.234;
      } else if (canonicalSeat === 'west_near' || canonicalSeat === 'east_near') {
        const sideSign = canonicalSeat === 'west_near' ? -1 : 1;
        rawPx = sideSign * (isPortraitPuck ? 0.174 : isRoundTable ? 0.225 : 0.278);
        rawPz = isPortraitPuck ? -0.222 : isRoundTable ? -0.215 : -0.165;
      } else if (canonicalSeat === 'west_far' || canonicalSeat === 'east_far') {
        const sideSign = canonicalSeat === 'west_far' ? -1 : 1;
        rawPx = sideSign * (isPortraitPuck ? 0.174 : 0.228);
        rawPz = -0.218;
      } else if (Math.abs(rawPx) <= 0.42 && rawPz > -0.205 && rawPz < 0.105) {
        rawPz = rawPz < -0.04 ? -0.238 : 0.125;
      }

      const [anchorPx, anchorPz] = clampPuckInsidePlayfieldRing(rawPx, rawPz, isPortraitPuck, isRoundTable);
      const candidateOffsets: ReadonlyArray<[number, number]> = [
        [0, 0],
        // Explicit zero-overlap perimeter pockets strictly clear of BOTH padded 5-card Board AND padded Hero Hole Cards AND chips:
        [-0.212 - anchorPx, -0.234 - anchorPz],
        [-0.092 - anchorPx, -0.258 - anchorPz],
        [-0.148 - anchorPx, -0.252 - anchorPz],
        [0.145 - anchorPx, -0.252 - anchorPz],
        [-0.045 - anchorPx, -0.260 - anchorPz],
        [0.055 - anchorPx, -0.260 - anchorPz],
        [0.225 - anchorPx, -0.210 - anchorPz],
        [-0.255 - anchorPx, -0.185 - anchorPz],
        [0.255 - anchorPx, -0.185 - anchorPz],
        [-0.242 - anchorPx, -0.232 - anchorPz],
        [0.242 - anchorPx, -0.232 - anchorPz],
        [-0.215 - anchorPx, -0.195 - anchorPz],
        [0.215 - anchorPx, -0.195 - anchorPz],
        [-0.185 - anchorPx, -0.218 - anchorPz],
        [0.185 - anchorPx, -0.218 - anchorPz],
        [-0.275 - anchorPx, 0.135 - anchorPz],
        [0.275 - anchorPx, 0.135 - anchorPz],
        [-0.278 - anchorPx, 0.192 - anchorPz],
        [0.278 - anchorPx, 0.192 - anchorPz],
        [-0.278 - anchorPx, 0.102 - anchorPz],
        [0.278 - anchorPx, 0.102 - anchorPz],
        // Wide Landscape 6-Max non-touching north & flank perimeter pockets strictly clear of Community Board & sibling pucks!
        [-0.310 - anchorPx, -0.236 - anchorPz],
        [0.310 - anchorPx, -0.236 - anchorPz],
        [0.0 - anchorPx, -0.266 - anchorPz],
        [-0.365 - anchorPx, -0.165 - anchorPz],
        [0.365 - anchorPx, -0.165 - anchorPz],
        [-0.355 - anchorPx, -0.115 - anchorPz],
        [0.355 - anchorPx, -0.115 - anchorPz],
        [-0.360 - anchorPx, -0.040 - anchorPz],
        [0.360 - anchorPx, -0.040 - anchorPz],
        [-0.340 - anchorPx, 0.025 - anchorPz],
        [0.340 - anchorPx, 0.025 - anchorPz],
        ...(isPortraitPuck
          ? ([
              [-0.168 - anchorPx, -0.246 - anchorPz],
              [0.162 - anchorPx, -0.246 - anchorPz],
              [0.088 - anchorPx, -0.256 - anchorPz],
              [-0.018 - anchorPx, -0.262 - anchorPz],
              [0.172 - anchorPx, -0.220 - anchorPz],
              [-0.172 - anchorPx, -0.220 - anchorPz],
              [0.228 - anchorPx, 0.168 - anchorPz],
              [-0.228 - anchorPx, 0.168 - anchorPz],
              [0.226 - anchorPx, 0.228 - anchorPz],
              [-0.226 - anchorPx, 0.228 - anchorPz],
              [0.228 - anchorPx, 0.118 - anchorPz],
              [-0.228 - anchorPx, 0.118 - anchorPz],
              [0.218 - anchorPx, -0.226 - anchorPz],
              [-0.218 - anchorPx, -0.226 - anchorPz],
            ] as ReadonlyArray<[number, number]>)
          : ([] as ReadonlyArray<[number, number]>)),
        [0.320 - anchorPx, 0.182 - anchorPz],
        [-0.320 - anchorPx, 0.182 - anchorPz],
        [0.328 - anchorPx, 0.155 - anchorPz],
        [-0.328 - anchorPx, 0.155 - anchorPz],
        [0.342 - anchorPx, 0.125 - anchorPz],
        [-0.342 - anchorPx, 0.125 - anchorPz],
        [0.294 - anchorPx, 0.128 - anchorPz],
        [-0.294 - anchorPx, 0.128 - anchorPz],
        [0.392 - anchorPx, -0.198 - anchorPz],
        [-0.392 - anchorPx, -0.198 - anchorPz],
        [0.392 - anchorPx, 0.132 - anchorPz],
        [-0.392 - anchorPx, 0.132 - anchorPz],
        [0.316 - anchorPx, 0.072 - anchorPz],
        [-0.316 - anchorPx, 0.072 - anchorPz],
        [0.318 - anchorPx, 0.015 - anchorPz],
        [-0.318 - anchorPx, 0.015 - anchorPz],
        [0.095, 0],
        [-0.095, 0],
        [0, -0.095],
        [0, 0.095],
        [0.145, -0.045],
        [-0.145, -0.045],
        [0.145, 0.055],
        [-0.145, 0.055],
      ];
      let bestX = anchorPx;
      let bestZ = anchorPz;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const [dx, dz] of candidateOffsets) {
        const [candX, candZ] = clampPuckInsidePlayfieldRing(anchorPx + dx, anchorPz + dz, isPortraitPuck, isRoundTable);
        const pen = evaluatePuckCandidate(candX, candZ, isPortraitPuck, canonicalSeat);
        const distCost = Math.hypot(candX - anchorPx, candZ - anchorPz) * 2.5;
        const score = pen + distCost;
        if (score < bestScore) {
          bestScore = score;
          bestX = candX;
          bestZ = candZ;
          if (pen === 0 && distCost < 0.01) break;
        }
      }
      placedPucks.push({ x: bestX, z: bestZ });
      // Tiny per-puck Y bias eliminates any sub-millimeter depth-buffer Z-fighting even mid-glide
      const puckYBias = (placedPucks.length - 1) * 0.00022;
      puck.targetPos.set(bestX, 0.003 + 0.0028 + puckYBias, bestZ);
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
    const sameDealerBb =
      state.dealerSeat &&
      state.bigBlindSeat &&
      normalizePokerSeatKey(state.dealerSeat) === normalizePokerSeatKey(state.bigBlindSeat);
    syncPuck(this.dealerPuck, state.dealerSeat, 0, 0);
    // Stage 9 `[CRITIC-GFX-01]`: Authentic WSOP casino rules — hide SB & BB markers once the Flop deals so only `[D]` stays on felt!
    syncPuck(this.smallBlindPuck, hasCommunityBoardNow ? undefined : state.smallBlindSeat, sameDealerSb ? -0.12 : 0, 0);
    syncPuck(this.bigBlindPuck, hasCommunityBoardNow ? undefined : state.bigBlindSeat, sameDealerBb ? 0.12 : 0, 0);
    this.flushPuckInstances();

    // 2c. Blackjack South 1..4 Split Hand bet lanes (2x2 Portrait grid for 3-4 splits + twin matching Double-Down stacks!)
    //     Stage 10 (`bj_1p_dealer_turn_t0ms` persistence): Keep Hero's wager chips gleaming through dealer_peek/dealer_runout
    //     if `betChips` momentarily zeroes before `blackjackPayoutEvent` arrives!
    if (state.mode === 'blackjack' && state.blackjackSplitHands && state.blackjackSplitHands.length > 0) {
      const hasAnyPositiveSplitBet = state.blackjackSplitHands.some((h) => (h.betChips ?? 0) > 0);
      const hasAnyDealtHeroCards = state.blackjackSplitHands.some((h) => (h.cards?.length ?? 0) > 0);
      if (hasAnyPositiveSplitBet) {
        this.lastActiveBjHeroWagers = state.blackjackSplitHands.map((h) => ({
          betChips: h.betChips ?? 0,
          doubleDownCardId: h.doubleDownCardId,
        }));
      } else if (!hasAnyDealtHeroCards || Boolean(state.blackjackPayoutEvent)) {
        this.lastActiveBjHeroWagers = [];
      }
      const isPortraitBj = this.puckScale > 1.05;
      const isPortrait2x2 = isPortraitBj && state.blackjackSplitHands.length >= 3;
      const lanePositions = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(
        state.blackjackSplitHands.length,
        isPortraitBj,
      );
      state.blackjackSplitHands.forEach((hand, idx) => {
        const cachedWager = !state.blackjackPayoutEvent && hasAnyDealtHeroCards
          ? this.lastActiveBjHeroWagers[idx]
          : undefined;
        const effectiveBetChips =
          hand.betChips && hand.betChips > 0
            ? hand.betChips
            : cachedWager?.betChips ?? 0;
        if (!effectiveBetChips || effectiveBetChips <= 0) return;
        const lanePos = lanePositions[Math.min(idx, lanePositions.length - 1)];
        // Share exact clamped coordinates with drawBlackjackFeltInlayCanvas() -> 0.0mm dead-center chip-to-circle lock!
        const [betX, betZ] = computeBlackjackBetSpotPos(lanePos, isPortrait2x2, isPortraitBj);
        const isDoubled = Boolean(hand.doubleDownCardId || cachedWager?.doubleDownCardId);
        if (isDoubled && effectiveBetChips >= 2 && effectiveBetChips % 2 === 0) {
          // Twin matched-denomination chip stacks for authentic casino Double-Down presentation!
          // On compact Portrait 2x2 split grid, stack twin columns along Z outboard of cards so ZERO chips touch card faces!
          const halfBet = Math.floor(effectiveBetChips / 2);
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
          emitChipCluster(betX, 0.0026, betZ, effectiveBetChips, 10, 950 + idx * 29);
        }
      });
      // When Insurance is open, place a crisp 2-chip Insurance side-bet on the left horn of the gold INSURANCE PAYS 2 TO 1 arc (0px letter/card overlap!)
      if (state.blackjackInsuranceActive) {
        emitChipCluster(-0.232, 0.0026, 0.030, 50, 2, 1210);
      }
    }

    this.staticChipCount = chipIdx;
    // Keep Blackjack strictly <= 20 draw calls across ALL 6 worlds (Blackjack renders real PCF castShadow + inlaid betting-circle AO;
    // Poker activates the extra instanced 3mm clay-stack contact AO shadow disc mesh cleanly at ~15 <= 20 draws!)
    const showChipShadowDiscs = state.mode === 'poker' && chipShadowIdx > 0;
    this.chipShadowMesh.visible = showChipShadowDiscs;
    this.chipShadowMesh.count = showChipShadowDiscs ? chipShadowIdx : 0;
    this.chipShadowMesh.instanceMatrix.needsUpdate = true;
    const nextPot = state.pokerPotChips ?? 0;

    // Normalize seat maps for clean same-mode state diffing (NEVER fires spurious animations on initial cold mount!)
    const nextBetMap: Partial<Record<SeatCompass6Max, number>> = {};
    for (const [seatKey, amt] of betEntries) {
      if (amt && amt > 0) {
        nextBetMap[normalizePokerSeatKey(seatKey)] = amt;
      }
    }
    const nextStackMap: Partial<Record<SeatCompass6Max, number>> = {};
    for (const [seatKey, amt] of seatEntries) {
      if (amt && amt > 0) {
        nextStackMap[normalizePokerSeatKey(seatKey)] = amt;
      }
    }
    const nextAllInSet = new Set<SeatCompass6Max>(
      (state.pokerAllInSeats ?? []).map((s) => normalizePokerSeatKey(s)),
    );
    const nextPotWinner: SeatCompass6Max | null = state.potWinnerSeat
      ? normalizePokerSeatKey(state.potWinnerSeat)
      : null;

    let launchedTransfer = false;
    const nowLaunchMs = performance.now();
    if (prevMode === state.mode) {
      if (state.mode === 'poker') {
        // 0. Stage 9 Explicit Monotonic Chip Launch (`state.lastChipLaunch`, exact `betDeltaChips` from acting monitor bezel -> Pot!)
        const explicitLaunchSeats = new Set<SeatCompass6Max>();
        if (
          state.lastChipLaunch &&
          state.lastChipLaunch.seq !== this.lastChipLaunchSeq &&
          state.lastChipLaunch.betDeltaChips > 0
        ) {
          this.lastChipLaunchSeq = state.lastChipLaunch.seq;
          const evSeatRaw = (state.lastChipLaunch.compass ?? state.lastChipLaunch.seatId) as PokerSeatKey;
          const evCanon = normalizePokerSeatKey(evSeatRaw);
          const isAllInEv = state.lastChipLaunch.kind === 'all_in';
          const slop01 =
            state.lastChipLaunch.splashStyle === 'sloppy_bluff'
              ? 0.85
              : state.lastChipLaunch.splashStyle === 'measured_value'
                ? 0.18
                : 0.42;
          this.triggerChipTransfer({
            from: evCanon,
            to: isAllInEv ? 'main_pot' : evCanon,
            amount: state.lastChipLaunch.betDeltaChips,
            style: isAllInEv ? 'all_in_splash' : 'bet_slide',
            tellSloppiness01: slop01,
          });
          explicitLaunchSeats.add(evCanon);
          this.seatLastChipLaunchMs.set(evCanon, nowLaunchMs);
          launchedTransfer = true;
        }
        // 1. All-In cascading 12-14 chip shove!
        const justWentAllIn = new Set<SeatCompass6Max>();
        for (const seat of nextAllInSet) {
          if (!this.lastAllInSeats.has(seat)) {
            justWentAllIn.add(seat);
            if (explicitLaunchSeats.has(seat)) continue;
            const betDelta = Math.max(0, (nextBetMap[seat] ?? 0) - (this.lastSeatBetChips[seat] ?? 0));
            const stackDrop = Math.max(0, (this.lastSeatStackChips[seat] ?? 0) - (nextStackMap[seat] ?? 0));
            const shoveAmt = Math.max(betDelta, stackDrop, nextBetMap[seat] ?? 0, 250);
            this.triggerChipTransfer({ from: seat, to: 'main_pot', amount: shoveAmt, style: 'all_in_splash' });
            this.seatLastChipLaunchMs.set(seat, nowLaunchMs);
            launchedTransfer = true;
          }
        }
        // 2. Per-seat bet slides from monitor bezel / stack -> visible open-felt bet zone / Pot!
        for (const [seat, nextAmt] of Object.entries(nextBetMap) as Array<[SeatCompass6Max, number]>) {
          if (justWentAllIn.has(seat) || explicitLaunchSeats.has(seat)) continue;
          const prevAmt = this.lastSeatBetChips[seat] ?? 0;
          const lastFiredAt = this.seatLastChipLaunchMs.get(seat) ?? -1e9;
          if (nextAmt > prevAmt && nowLaunchMs - lastFiredAt > 360) {
            this.triggerChipTransfer({
              from: seat,
              to: seat,
              amount: nextAmt - prevAmt,
              style: 'bet_slide',
            });
            this.seatLastChipLaunchMs.set(seat, nowLaunchMs);
            launchedTransfer = true;
          }
        }
        // 3. Street-end pot collection from bets -> main pot!
        if (nextPot > this.lastPotAmount && this.lastPotAmount > 0) {
          const sweptSeats: Array<[SeatCompass6Max, number]> = [];
          for (const [seat, prevAmt] of Object.entries(this.lastSeatBetChips) as Array<[SeatCompass6Max, number]>) {
            const nextAmt = nextBetMap[seat] ?? 0;
            if (prevAmt > 0 && nextAmt < prevAmt) {
              sweptSeats.push([seat, prevAmt - nextAmt]);
            }
          }
          if (sweptSeats.length > 0) {
            for (const [seat, amt] of sweptSeats) {
              this.triggerChipTransfer({ from: seat, to: 'main_pot', amount: amt, style: 'pot_collect' });
            }
          } else {
            const activeBetSeat =
              betEntries.find(([, amt]) => (amt ?? 0) > 0)?.[0] ?? state.dealerSeat ?? 'south';
            this.triggerChipTransfer({
              from: activeBetSeat,
              to: 'main_pot',
              amount: nextPot - this.lastPotAmount,
              style: 'pot_collect',
            });
          }
          launchedTransfer = true;
        }
        // 4. Showdown curved 3D clay pot sweep from main pot -> winner stack!
        if (nextPotWinner && nextPotWinner !== this.lastPotWinnerSeat && (this.lastPotAmount > 0 || nextPot > 0)) {
          this.triggerChipTransfer({
            from: 'main_pot',
            to: nextPotWinner,
            amount: Math.max(this.lastPotAmount, nextPot, 100),
            style: 'pot_sweep',
          });
          launchedTransfer = true;
        } else if (!nextPotWinner && this.lastPotAmount > 0 && nextPot === 0) {
          // Automatic fallback: detect single winning seat whose stack jumped by >= 50% of previous pot!
          let bestWinner: SeatCompass6Max | null = null;
          let bestGain = 0;
          for (const [seat, nextStack] of Object.entries(nextStackMap) as Array<[SeatCompass6Max, number]>) {
            const gain = nextStack - (this.lastSeatStackChips[seat] ?? 0);
            if (gain >= this.lastPotAmount * 0.45 && gain > bestGain) {
              bestGain = gain;
              bestWinner = seat;
            }
          }
          if (bestWinner) {
            this.triggerChipTransfer({
              from: 'main_pot',
              to: bestWinner,
              amount: this.lastPotAmount,
              style: 'pot_sweep',
            });
            launchedTransfer = true;
          }
        }
      } else if (state.mode === 'blackjack') {
        const hands = state.blackjackSplitHands ?? [];
        // 1. Explicit monotonic Blackjack Dealer-to-Player payout or House loss rake (supports both Graphics & Gameplay schemas 1:1!)
        if (
          state.blackjackPayoutEvent &&
          state.blackjackPayoutEvent.seq !== this.lastBjPayoutSeq
        ) {
          const ev = state.blackjackPayoutEvent;
          const resolvedAmt = Math.abs(ev.amount ?? ev.netChips ?? 0);
          const handKey = `bj_hand_${Math.max(0, Math.min(3, Math.round(ev.handIndex ?? 0)))}` as
            | 'bj_hand_0'
            | 'bj_hand_1'
            | 'bj_hand_2'
            | 'bj_hand_3';
          if (ev.ratio === 'loss' || (ev.netChips !== undefined && ev.netChips < 0)) {
            this.triggerChipTransfer({
              from: handKey,
              to: 'dealer_tray',
              amount: Math.max(10, resolvedAmt || 25),
              style: 'bj_loss',
            });
            launchedTransfer = true;
          } else if (ev.ratio === 'push') {
            const pushAmt = Math.max(
              10,
              resolvedAmt ||
                this.lastBjSplitHands[Math.max(0, Math.min(3, Math.round(ev.handIndex ?? 0)))]?.betChips ||
                25,
            );
            this.triggerChipTransfer({
              from: handKey,
              to: 'south',
              amount: pushAmt,
              style: 'bj_push',
            });
            launchedTransfer = true;
          } else if (resolvedAmt > 0) {
            this.triggerChipTransfer(
              {
                from: 'dealer_tray',
                to: handKey,
                amount: resolvedAmt,
                style: 'blackjack_payout',
              },
              { isBlackjack3To2: Boolean(ev.isBlackjack3To2 || ev.ratio === '3:2') },
            );
            launchedTransfer = true;
          }
        }
        // 1b. Stage 10 Explicit Push Return Sequence (`state.blackjackPushSeq`) -> crisp tap-back chip return to South!
        if (
          typeof state.blackjackPushSeq === 'number' &&
          state.blackjackPushSeq > 0 &&
          state.blackjackPushSeq !== this.lastBjPushSeq
        ) {
          this.lastBjPushSeq = state.blackjackPushSeq;
          const pushAmt = Math.max(10, hands[0]?.betChips || this.lastBjSplitHands[0]?.betChips || 25);
          this.triggerChipTransfer({
            from: 'bj_hand_0',
            to: 'south',
            amount: pushAmt,
            style: 'bj_push',
          });
          launchedTransfer = true;
        }
        // 2. Per-hand Double-Down matched twin-chip slide & fresh wager slide!
        hands.forEach((hand, idx) => {
          const prev = this.lastBjSplitHands[idx];
          const handKey = `bj_hand_${Math.max(0, Math.min(3, hand.handIndex ?? idx))}` as
            | 'bj_hand_0'
            | 'bj_hand_1'
            | 'bj_hand_2'
            | 'bj_hand_3';
          const newlyDoubled = Boolean(hand.doubleDownCardId) && !prev?.doubleDownCardId;
          const prevBet = prev?.betChips ?? 0;
          if (newlyDoubled || (prevBet > 0 && hand.betChips >= prevBet * 1.85)) {
            this.triggerChipTransfer({
              from: 'south',
              to: handKey,
              amount: Math.max(10, hand.betChips - prevBet || Math.floor(hand.betChips * 0.5)),
              style: 'double_down',
            });
            launchedTransfer = true;
          } else if (hand.betChips > prevBet && hand.betChips > 0) {
            this.triggerChipTransfer({
              from: 'south',
              to: handKey,
              amount: hand.betChips - prevBet,
              style: 'bj_wager',
            });
            launchedTransfer = true;
          }
        });
        // 3. Insurance side-bet slide onto left horn of the gold INSURANCE PAYS 2 TO 1 arc!
        if (state.blackjackInsuranceActive && !this.lastBjInsuranceActive) {
          this.triggerChipTransfer({
            from: 'south',
            to: 'bj_hand_0',
            amount: 50,
            style: 'bj_insurance',
          });
          launchedTransfer = true;
        }
      }
    }

    if (!launchedTransfer) {
      this.chipMesh.count = chipIdx;
      this.chipMesh.instanceMatrix.needsUpdate = true;
      this.chipDenomAttr.needsUpdate = true;
      if (this.activeChipTosses.length > 0 || this.chipDragPreview !== null) {
        this.flushActiveChipTosses();
      }
    }

    this.lastSyncedMode = state.mode;
    this.lastPotAmount = nextPot;
    this.lastSeatBetChips = nextBetMap;
    this.lastSeatStackChips = nextStackMap;
    this.lastAllInSeats = nextAllInSet;
    this.lastPotWinnerSeat = nextPotWinner;
    this.lastBjSplitHands = (state.blackjackSplitHands ?? []).map((h) => ({
      betChips: h.betChips,
      doubleDownCardId: h.doubleDownCardId,
    }));
    this.lastBjPayoutSeq = state.blackjackPayoutEvent?.seq ?? this.lastBjPayoutSeq;
    this.lastBjPushSeq = state.blackjackPushSeq ?? this.lastBjPushSeq;
    this.lastBjInsuranceActive = Boolean(state.blackjackInsuranceActive);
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
      const nextYaw =
        SHOE_INWARD_YAW_RAD + (this.dealerPeekingActive ? Math.sin(elapsedSec * 5.2) * 0.014 : 0);
      if (Math.abs(nextYaw - this.shoePivot.rotation.y) > 1e-5) {
        this.shoePivot.rotation.y = nextYaw;
        this.syncBatchedShoeMeshes();
      }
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
    this.chipShadowMesh.geometry.dispose();
    this.chipShadowMat.dispose();
    this.chipShadowTex.dispose();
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
      this.shoeOpaqueBatchMesh = null;
      this.shoeOpaqueBatchParts = [];
      this.shoeDeckBatchMesh = null;
      this.shoeDeckBatchParts = [];
    }
    this.root.removeFromParent();
  }
}
