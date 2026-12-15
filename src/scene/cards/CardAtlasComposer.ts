import * as THREE from 'three';
import { getDeckDef, getRankShortLabel, resolveDeckId } from '../../core/catalog';
import type { CanonicalDeckId, Card, DeckDef, DeckId, QualityTier, Rank, Suit } from '../../core/types';
import { isNavigatorOffline, loadOfflineSafeHtmlImage } from '../../pwa/offlineImages';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 7; // 56 cells: 0..51 = 52 cards, 52 = card back, 53 = wax seal, 54 = leather envelope, 55 = brass compass

const SUIT_ORDER: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANK_ORDER: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export function getCardAtlasCellIndex(suit: Suit, rank: Rank): number {
  const sIdx = SUIT_ORDER.indexOf(suit);
  const rIdx = RANK_ORDER.indexOf(rank);
  return sIdx * 13 + rIdx;
}

export function getAtlasUvRect(cellIndex: number): [number, number, number, number] {
  const col = cellIndex % ATLAS_COLS;
  const row = Math.floor(cellIndex / ATLAS_COLS);
  const uScale = 1 / ATLAS_COLS;
  const vScale = 1 / ATLAS_ROWS;
  // Canvas Y=0 is top; Three.js Texture flipY=true puts Canvas top at V=1.0
  const uOffset = col * uScale;
  const vOffset = 1 - (row + 1) * vScale;
  // Inset by 0.0015 UV to prevent bilinear bleed across adjacent atlas cells!
  const padU = 0.0012;
  const padV = 0.0012;
  return [uOffset + padU, vOffset + padV, uScale - padU * 2, vScale - padV * 2];
}

function loadHtmlImage(url: string, offlineFallbackUrl?: string): Promise<HTMLImageElement | null> {
  return loadOfflineSafeHtmlImage(url).then((img) => {
    if (img || !offlineFallbackUrl || !isNavigatorOffline() || offlineFallbackUrl === url) {
      return img;
    }
    return loadOfflineSafeHtmlImage(offlineFallbackUrl);
  });
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (r <= 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function mixHexColor(hexA: string, hexB: string, t: number): string {
  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ];
    }
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

function buildSuitVectorPath(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  r: number,
): void {
  ctx.beginPath();
  if (suit === 'hearts') {
    ctx.moveTo(0, r * 0.90);
    ctx.bezierCurveTo(-r * 1.08, r * 0.18, -r * 1.00, -r * 0.84, -r * 0.47, -r * 0.84);
    ctx.bezierCurveTo(-r * 0.15, -r * 0.84, 0, -r * 0.52, 0, -r * 0.34);
    ctx.bezierCurveTo(0, -r * 0.52, r * 0.15, -r * 0.84, r * 0.47, -r * 0.84);
    ctx.bezierCurveTo(r * 1.00, -r * 0.84, r * 1.08, r * 0.18, 0, r * 0.90);
    ctx.closePath();
  } else if (suit === 'diamonds') {
    ctx.moveTo(0, -r * 0.96);
    ctx.quadraticCurveTo(r * 0.38, -r * 0.34, r * 0.82, 0);
    ctx.quadraticCurveTo(r * 0.38, r * 0.34, 0, r * 0.96);
    ctx.quadraticCurveTo(-r * 0.38, r * 0.34, -r * 0.82, 0);
    ctx.quadraticCurveTo(-r * 0.38, -r * 0.34, 0, -r * 0.96);
    ctx.closePath();
  } else if (suit === 'spades') {
    ctx.moveTo(0, -r * 0.95);
    ctx.bezierCurveTo(r * 1.00, -r * 0.14, r * 0.95, r * 0.56, r * 0.43, r * 0.56);
    ctx.bezierCurveTo(r * 0.22, r * 0.56, r * 0.11, r * 0.42, r * 0.08, r * 0.32);
    ctx.lineTo(r * 0.28, r * 0.93);
    ctx.lineTo(-r * 0.28, r * 0.93);
    ctx.lineTo(-r * 0.08, r * 0.32);
    ctx.bezierCurveTo(-r * 0.11, r * 0.42, -r * 0.22, r * 0.56, -r * 0.43, r * 0.56);
    ctx.bezierCurveTo(-r * 0.95, r * 0.56, -r * 1.00, -r * 0.14, 0, -r * 0.95);
    ctx.closePath();
  } else {
    // High-separation 3-orb trefoil Club + flared pedestal
    const orbR = r * 0.375;
    ctx.arc(0, -r * 0.46, orbR, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.44 + orbR, r * 0.11);
    ctx.arc(-r * 0.44, r * 0.11, orbR, 0, Math.PI * 2);
    ctx.moveTo(r * 0.44 + orbR, r * 0.11);
    ctx.arc(r * 0.44, r * 0.11, orbR, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.10, r * 0.04);
    ctx.lineTo(r * 0.10, r * 0.04);
    ctx.lineTo(r * 0.29, r * 0.93);
    ctx.lineTo(-r * 0.29, r * 0.93);
    ctx.closePath();
  }
}

function drawSuitVectorPath(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  cx: number,
  cy: number,
  size: number,
  color: string,
  haloColor?: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const r = size * 0.5;
  buildSuitVectorPath(ctx, suit, r);
  if (haloColor) {
    ctx.strokeStyle = haloColor;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.5, size * 0.075);
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

const PIP_LAYOUTS: Record<number, Array<[number, number, boolean?]>> = {
  2: [[0, -0.66], [0, 0.66, true]],
  3: [[0, -0.68], [0, 0], [0, 0.68, true]],
  4: [[-0.44, -0.66], [0.44, -0.66], [-0.44, 0.66, true], [0.44, 0.66, true]],
  5: [[-0.44, -0.66], [0.44, -0.66], [0, 0], [-0.44, 0.66, true], [0.44, 0.66, true]],
  6: [[-0.44, -0.68], [0.44, -0.68], [-0.44, 0], [0.44, 0], [-0.44, 0.68, true], [0.44, 0.68, true]],
  7: [[-0.44, -0.68], [0.44, -0.68], [0, -0.34], [-0.44, 0], [0.44, 0], [-0.44, 0.68, true], [0.44, 0.68, true]],
  8: [[-0.44, -0.68], [0.44, -0.68], [0, -0.34], [-0.44, 0], [0.44, 0], [0, 0.34, true], [-0.44, 0.68, true], [0.44, 0.68, true]],
  9: [
    [-0.44, -0.72], [0.44, -0.72],
    [-0.44, -0.24], [0.44, -0.24],
    [0, 0],
    [-0.44, 0.24, true], [0.44, 0.24, true],
    [-0.44, 0.72, true], [0.44, 0.72, true],
  ],
  10: [
    [-0.44, -0.72], [0.44, -0.72],
    [0, -0.48],
    [-0.44, -0.24], [0.44, -0.24],
    [-0.44, 0.24, true], [0.44, 0.24, true],
    [0, 0.48, true],
    [-0.44, 0.72, true], [0.44, 0.72, true],
  ],
};

function getSuitInkColor(deck: DeckDef, suit: Suit, fourColorOverride = false): string {
  const isDarkDeck =
    Boolean(deck.plateDir?.includes('shibuya_arcade_1989')) ||
    Boolean(deck.plateDir?.includes('cyanotype_blueprint_1958'));
  if (fourColorOverride || deck.fourColor) {
    if (isDarkDeck) {
      if (suit === 'spades') return '#4CEFFF';
      if (suit === 'hearts') return '#FF4AA8';
      if (suit === 'diamonds') return '#FFD147';
      return '#43FA96';
    }
    if (suit === 'spades') return '#101318';
    if (suit === 'hearts') return '#C41624';
    if (suit === 'diamonds') return '#0B56C6';
    return '#0F7B3F';
  }
  return suit === 'hearts' || suit === 'diamonds' ? deck.redInkHex : deck.blackInkHex;
}

export interface DeckAtlasOptions {
  jumboIndex: boolean;
  qualityTier: QualityTier;
  customBackDataUrl?: string;
  equippedTrimId?: string;
  fourColorSuits?: boolean;
}

export class CardAtlasComposer {
  private readonly maxAnisotropy: number;
  private activeTexture: THREE.CanvasTexture | null = null;
  private activeKey = '';
  private activeVramBytes = 0;
  private inflightKey = '';
  private inflightPromise: Promise<THREE.CanvasTexture> | null = null;

  // Dedicated 4x4 (16-slot) Foreground Hand Hi-DPI Atlas (un-mipped LinearFilter for zero mip-blur softness & -25% VRAM:
  // 336x470/card on mobile -> ~9.6 MB, 384x540/card on desktop -> ~12.7 MB, fed from 448x628/700x980 print-grade sources!)
  private static readonly HAND_COLS = 4;
  private static readonly HAND_ROWS = 4;
  private static readonly HAND_CELL_W_DESKTOP = 384;
  private static readonly HAND_CELL_H_DESKTOP = 540;
  private static readonly HAND_CELL_W_MOBILE = 336;
  private static readonly HAND_CELL_H_MOBILE = 470;
  private tableAtlasBytes = 0;
  private handCellW = CardAtlasComposer.HAND_CELL_W_DESKTOP;
  private handCellH = CardAtlasComposer.HAND_CELL_H_DESKTOP;
  private handCanvas: HTMLCanvasElement | null = null;
  private handTexture: THREE.CanvasTexture | null = null;
  private handSlotKeys: string[] = [];
  private activeDeckForHand: DeckDef | null = null;
  private activeV3AtlasForHand: HTMLImageElement | null = null;
  private activePlatesForHand = new Map<string, HTMLImageElement | null>();
  private activeJumboForHand = true;
  private activeTrimForHand?: string;
  private activeFourColorForHand = false;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.max(1, Math.min(16, maxAnisotropy));
  }

  public getActiveTexture(): THREE.CanvasTexture | null {
    return this.activeTexture;
  }

  public getForegroundHandTexture(): THREE.CanvasTexture | null {
    return this.handTexture;
  }

  public getActiveVramMB(): number {
    return Number((this.activeVramBytes / (1024 * 1024)).toFixed(2));
  }

  public async ensureDeckAtlas(
    deckId: DeckId,
    options: DeckAtlasOptions,
  ): Promise<THREE.CanvasTexture> {
    const canonicalId: CanonicalDeckId = resolveDeckId(deckId);
    const deck = getDeckDef(canonicalId);
    const fourColorSuits = Boolean(options.fourColorSuits);
    // 2-Tier Ultra-Crisp Atlas Architecture (strict <= 40 MB Mobile / <= 68 MB Desktop VRAM budget):
    // - Table Atlas: 204x286 on desktop 'high' (~16.6 MB), 168x235 on mobile 'balanced' (~11.2 MB) paired with -0.85 LOD bias + 4-tap unsharp mask!
    // - Foreground Hand Atlas: lazy-allocated un-mipped 4x4 @ 384x540 desktop (~12.7 MB) / 336x470 mobile (~9.6 MB) — zero mip-blur softening!
    const cellW = options.qualityTier === 'high' ? 204 : 168;
    const cellH = Math.round(cellW * 1.4);

    const cacheKey = `${canonicalId}|${cellW}|${options.jumboIndex}|${fourColorSuits ? '4c' : '2c'}|${options.equippedTrimId ?? ''}|${
      canonicalId === 'custom_photo' ? (options.customBackDataUrl?.slice(0, 48) ?? 'none') : ''
    }`;
    if (this.activeTexture && this.activeKey === cacheKey) {
      return this.activeTexture;
    }
    if (this.inflightPromise && this.inflightKey === cacheKey) {
      return this.inflightPromise;
    }

    const job = (async (): Promise<THREE.CanvasTexture> => {
      const plateDir = deck.plateDir ?? './art/decks_v3/vegas_jumbo_1974';
      const isV3Deck = plateDir.includes('decks_v3/');
      const plateJobs: Array<Promise<[string, HTMLImageElement | null]>> = [];
      let v3AtlasImg: HTMLImageElement | null = null;

      const rankNames: Array<[Rank, string]> = [
        [11, 'jack'],
        [12, 'queen'],
        [13, 'king'],
        [14, 'ace'],
      ];

      const backUrl =
        canonicalId === 'custom_photo' && options.customBackDataUrl
          ? options.customBackDataUrl
          : `${plateDir}/back.webp`;

      if (isV3Deck) {
        const heroAtlasFallback = './art/decks_v3/vegas_jumbo_1974/atlas_52.webp';
        const heroBackFallback = './art/decks_v3/vegas_jumbo_1974/back.webp';
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        // Load print-grade 3584x4396 (448x628/card) HD atlas when online; fall back cleanly to precached atlas_52.webp offline!
        const atlasPromise = !isOffline
          ? loadHtmlImage(`${plateDir}/atlas_52_hd.webp`).then((hd) =>
              hd && hd.width > 0 ? hd : loadHtmlImage(`${plateDir}/atlas_52.webp`, heroAtlasFallback),
            )
          : loadHtmlImage(`${plateDir}/atlas_52.webp`, heroAtlasFallback);
        const [loadedAtlas, loadedBack] = await Promise.all([
          atlasPromise,
          loadHtmlImage(backUrl, heroBackFallback),
        ]);
        v3AtlasImg = loadedAtlas;
        plateJobs.push(Promise.resolve(['back', loadedBack]));
        // Mobile-First 2-Fetch Cellular Optimization: atlas_52_hd.webp already delivers print-grade 448x628/card
        // (exceeding 336x470 DPR-2 mobile & 384x540 desktop foreground hand cells), eliminating 16 redundant per-card fetches!
      } else {
        for (const [rk, rName] of rankNames) {
          for (const suit of SUIT_ORDER) {
            const key = `${suit}-${rk}`;
            const heroPlateUrl = `./art/decks/hoyle_heritage/${rName}_${suit}.webp`;
            plateJobs.push(
              loadHtmlImage(`${plateDir}/${rName}_${suit}.webp`, heroPlateUrl).then((img) => [key, img]),
            );
          }
        }
        plateJobs.push(
          loadHtmlImage(backUrl, './art/decks/hoyle_heritage/back.webp').then((img) => ['back', img]),
        );
      }

      const loadedEntries = await Promise.all(plateJobs);
      const plates = new Map<string, HTMLImageElement | null>(loadedEntries);

      const canvas = document.createElement('canvas');
      canvas.width = cellW * ATLAS_COLS;
      canvas.height = cellH * ATLAS_ROWS;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (isV3Deck && v3AtlasImg && v3AtlasImg.width > 0 && v3AtlasImg.height > 0) {
        // Direct 1:1 8x7 V3 Ultra-HD deck atlas (all 52 real hand-illustrated cards + cell 52 back!)
        ctx.drawImage(v3AtlasImg, 0, 0, canvas.width, canvas.height);
        for (const suit of SUIT_ORDER) {
          for (const rank of RANK_ORDER) {
            const cellIdx = getCardAtlasCellIndex(suit, rank);
            const col = cellIdx % ATLAS_COLS;
            const row = Math.floor(cellIdx / ATLAS_COLS);
            this.enhanceV3CardLegibilityAndSuits(
              ctx,
              col * cellW,
              row * cellH,
              cellW,
              cellH,
              deck,
              suit,
              rank,
              fourColorSuits,
            );
          }
        }
        const backImg = plates.get('back');
        if (backImg && backImg.width > 0) {
          const col = 52 % ATLAS_COLS;
          const row = Math.floor(52 / ATLAS_COLS);
          ctx.drawImage(backImg, col * cellW, row * cellH, cellW, cellH);
        }
      } else {
        // Draw all 52 card faces
        for (const suit of SUIT_ORDER) {
          for (const rank of RANK_ORDER) {
            const cellIdx = getCardAtlasCellIndex(suit, rank);
            const col = cellIdx % ATLAS_COLS;
            const row = Math.floor(cellIdx / ATLAS_COLS);
            this.drawCardFaceCell(
              ctx,
              col * cellW,
              row * cellH,
              cellW,
              cellH,
              deck,
              suit,
              rank,
              plates.get(`${suit}-${rank}`) ?? null,
              options.jumboIndex,
              options.equippedTrimId,
              fourColorSuits,
            );
          }
        }

        // Cell 52: Card Back
        {
          const col = 52 % ATLAS_COLS;
          const row = Math.floor(52 / ATLAS_COLS);
          this.drawCardBackCell(
            ctx,
            col * cellW,
            row * cellH,
            cellW,
            cellH,
            deck,
            plates.get('back') ?? null,
            options.equippedTrimId,
          );
        }
      }

      // Dispose previous deck atlas immediately (Active-Deck-Only Policy!)
      if (this.activeTexture) {
        this.activeTexture.dispose();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAnisotropy;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;

      this.activeTexture = tex;
      this.activeKey = cacheKey;
      this.activeDeckForHand = deck;
      this.activeV3AtlasForHand = v3AtlasImg;
      this.activePlatesForHand = plates;
      this.activeJumboForHand = options.jumboIndex;
      this.activeTrimForHand = options.equippedTrimId;
      this.activeFourColorForHand = fourColorSuits;
      // Refresh foreground hand atlas in-place ONLY if already allocated (lazy-allocated on first dealt hand so Lobby Start Screen saves ~10-13 MB VRAM!)
      if (this.handTexture) {
        this.ensureHandHiDpiCanvasAndBack();
      } else {
        this.handSlotKeys = new Array(16).fill('');
      }
      // RGBA8 + 1.333x mipmap pyramid for Table Atlas; un-mipped 1.0x RGBA8 for Foreground Hand Atlas (when active)
      this.tableAtlasBytes = Math.round(canvas.width * canvas.height * 4 * 1.333);
      const handBytes = this.handCanvas ? this.handCanvas.width * this.handCanvas.height * 4 : 0;
      this.activeVramBytes = this.tableAtlasBytes + handBytes;
      return tex;
    })();

    this.inflightKey = cacheKey;
    this.inflightPromise = job;
    try {
      return await job;
    } finally {
      if (this.inflightPromise === job) {
        this.inflightPromise = null;
        this.inflightKey = '';
      }
    }
  }

  // Matches 3D rounded card geometry corner radius (0.0065m / 0.116m = 5.603% of card width)
  private static readonly MESH_CORNER_R_FRAC = 0.0065 / 0.116;

  private drawStockBackground(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    equippedTrimId?: string,
  ): void {
    // 1. High-contrast dark walnut/charcoal outer keyline perimeter (survives UV bleed inset AND 3D rounded corners!)
    const keylineHex = deck.fourColor ? '#1A1D24' : '#221813';
    ctx.fillStyle = keylineHex;
    ctx.fillRect(x, y, w, h);

    const meshCornerR = w * CardAtlasComposer.MESH_CORNER_R_FRAC;
    const keylineInset = Math.max(2.6, w * 0.0235);
    const innerX = x + keylineInset;
    const innerY = y + keylineInset;
    const innerW = w - keylineInset * 2;
    const innerH = h - keylineInset * 2;
    const innerR = Math.max(2.5, meshCornerR - keylineInset);

    // 2. Crisp warm ivory stock body clipped cleanly inside the concentric rounded keyline
    ctx.save();
    traceRoundedRect(ctx, innerX, innerY, innerW, innerH, innerR);
    ctx.clip();

    const brightCenterStock = mixHexColor(deck.stockHex, '#FFFFFF', 0.26);
    const grad = ctx.createRadialGradient(
      x + w * 0.5,
      y + h * 0.48,
      w * 0.10,
      x + w * 0.5,
      y + h * 0.5,
      h * 0.72,
    );
    grad.addColorStop(0, brightCenterStock);
    grad.addColorStop(0.68, deck.stockHex);
    grad.addColorStop(1, deck.stockEdgeHex);
    ctx.fillStyle = grad;
    ctx.fillRect(innerX, innerY, innerW, innerH);

    // Subtle cotton-linen paper weave lines
    ctx.strokeStyle = 'rgba(70, 52, 32, 0.032)';
    ctx.lineWidth = 1;
    for (let ly = y + 6; ly < y + h; ly += 8) {
      ctx.beginPath();
      ctx.moveTo(innerX, ly);
      ctx.lineTo(innerX + innerW, ly);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Tactile die-cut ivory specular catchlight right inside the dark walnut keyline
    const specLw = Math.max(1.2, w * 0.0065);
    traceRoundedRect(
      ctx,
      innerX + specLw * 0.5,
      innerY + specLw * 0.5,
      innerW - specLw,
      innerH - specLw,
      Math.max(2, innerR - specLw * 0.5),
    );
    ctx.strokeStyle = 'rgba(255, 253, 247, 0.90)';
    ctx.lineWidth = specLw;
    ctx.stroke();

    // 4. Subtle warm inner bevel rule (upgraded to collector foil when a trim is equipped)
    const bevelInset = keylineInset + Math.max(2.2, w * 0.013);
    const bevelR = Math.max(2, meshCornerR - bevelInset);
    traceRoundedRect(
      ctx,
      x + bevelInset,
      y + bevelInset,
      w - bevelInset * 2,
      h - bevelInset * 2,
      bevelR,
    );
    if (equippedTrimId) {
      ctx.strokeStyle =
        equippedTrimId === 'trim_reef_pearl'
          ? 'rgba(130, 212, 208, 0.82)'
          : equippedTrimId === 'trim_emerald_club'
            ? 'rgba(38, 128, 82, 0.85)'
            : 'rgba(212, 168, 71, 0.84)';
      ctx.lineWidth = Math.max(2, w * 0.013);
    } else {
      ctx.strokeStyle = 'rgba(112, 82, 46, 0.28)';
      ctx.lineWidth = Math.max(1.1, w * 0.0055);
    }
    ctx.stroke();
  }

  /**
   * Overdraws crisp, high-legibility corner indices & solid suit pips on ornate V3 decks
   * (Vegas squeeze corners, Mucha 1898 bold corners + distinct spades/clubs, Edo Ukiyo-e crimson ink,
   * Shibuya 1989 solid neon pips) AND applies global 4-Color Suit tournament palettes to ANY deck when enabled!
   */
  private enhanceV3CardLegibilityAndSuits(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    suit: Suit,
    rank: Rank,
    fourColorSuits: boolean,
  ): void {
    const dir = deck.plateDir ?? '';
    const isVegas = dir.includes('vegas_jumbo_1974');
    const isMucha = dir.includes('mucha_nouveau_1898');
    const isEdo = dir.includes('edo_ukiyoe_woodblock');
    const isShibuya = dir.includes('shibuya_arcade_1989');
    const isDarkDeck = isShibuya || dir.includes('cyanotype_blueprint_1958');

    if (isVegas) {
      this.enhanceVegasSqueezeCornerIndices(ctx, x, y, w, h, deck, suit, rank, fourColorSuits);
    }

    const needsFourColorPass = fourColorSuits && (suit === 'diamonds' || suit === 'clubs');
    if (!isMucha && !isEdo && !isShibuya && !needsFourColorPass) {
      return;
    }

    const rankLabel = getRankShortLabel(rank);
    const ink = fourColorSuits
      ? getSuitInkColor(deck, suit, true)
      : isMucha
        ? suit === 'hearts' || suit === 'diamonds'
          ? '#A41724'
          : suit === 'clubs'
            ? '#133A26'
            : '#14171A'
        : isEdo
          ? suit === 'hearts' || suit === 'diamonds'
            ? '#B5121B'
            : '#162438'
          : isShibuya
            ? getSuitInkColor(deck, suit, true)
            : getSuitInkColor(deck, suit, false);

    const backingHex = isShibuya
      ? '#151226'
      : isMucha
        ? '#F1ECE0'
        : isEdo
          ? '#E5DEC9'
          : isVegas
            ? '#F9F5E6'
            : isDarkDeck
              ? '#142642'
              : deck.stockHex;

    // 1. High-Contrast Bold Corner Indices (Top-Left & Inverted Bottom-Right)
    if (isMucha || isEdo || isShibuya || needsFourColorPass) {
      const drawBoldCorner = () => {
        const cx = isMucha ? w * 0.108 : isEdo ? w * 0.104 : isShibuya ? w * 0.110 : w * 0.118;
        const topY = h * 0.036;
        const fontPx = Math.max(12, Math.round(h * (isVegas ? 0.145 : 0.118)));
        const pipSize = h * (isVegas ? 0.095 : 0.082);
        const padW = w * (isMucha ? 0.202 : isVegas ? 0.188 : 0.160);
        const padH = fontPx * (isMucha ? 1.04 : 0.96) + pipSize * (isMucha ? 1.24 : 1.15);

        ctx.save();
        ctx.fillStyle = backingHex;
        traceRoundedRect(ctx, cx - padW * 0.5, topY - h * 0.008, padW, padH, padW * 0.28);
        ctx.fill();
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = isMucha
          ? `900 ${fontPx}px Georgia, "Times New Roman", serif`
          : `900 ${fontPx}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = isDarkDeck ? 'rgba(10, 8, 22, 0.90)' : 'rgba(255, 253, 247, 0.92)';
        ctx.lineWidth = Math.max(1.8, w * 0.011);
        ctx.fillStyle = ink;

        const baseY = topY + fontPx * 0.84;
        if (rankLabel === '10' || rankLabel === 'Q') {
          ctx.save();
          ctx.translate(cx, baseY);
          ctx.scale(rankLabel === '10' ? 0.74 : 0.90, 1.0);
          ctx.strokeText(rankLabel, 0, 0);
          ctx.fillText(rankLabel, 0, 0);
          ctx.restore();
        } else {
          ctx.strokeText(rankLabel, cx, baseY);
          ctx.fillText(rankLabel, cx, baseY);
        }

        const pipCy = topY + fontPx * 0.96 + pipSize * 0.46;
        const pipHalo = isShibuya ? 'rgba(255, 255, 255, 0.42)' : isDarkDeck ? 'rgba(10, 8, 22, 0.85)' : 'rgba(255, 253, 247, 0.86)';
        drawSuitVectorPath(ctx, suit, cx, pipCy, pipSize, ink, pipHalo);
      };

      ctx.save();
      ctx.translate(x, y);
      drawBoldCorner();
      ctx.restore();

      ctx.save();
      ctx.translate(x + w, y + h);
      ctx.rotate(Math.PI);
      drawBoldCorner();
      ctx.restore();
    }

    // 2. Solid High-Contrast Center Pips (Shibuya solid neon pips, Edo rich crimson red pips, or Global 4-Color Diamonds/Clubs)
    const shouldRefreshCenterPips =
      (rank >= 2 && rank <= 10 && (isShibuya || (isEdo && (suit === 'hearts' || suit === 'diamonds')) || needsFourColorPass)) ||
      (rank === 14 && (isShibuya || (isEdo && (suit === 'hearts' || suit === 'diamonds')) || (needsFourColorPass && (suit === 'diamonds' || suit === 'clubs'))));

    if (shouldRefreshCenterPips) {
      const frameX = x + w * 0.22;
      const frameY = y + h * 0.15;
      const frameW = w * 0.56;
      const frameH = h * 0.70;
      const pipHalo = isShibuya
        ? 'rgba(255, 255, 255, 0.48)'
        : isDarkDeck
          ? 'rgba(8, 12, 24, 0.75)'
          : 'rgba(255, 253, 247, 0.72)';

      if (rank === 14) {
        if (needsFourColorPass || isShibuya || isEdo) {
          ctx.save();
          ctx.fillStyle = backingHex;
          ctx.beginPath();
          ctx.ellipse(x + w * 0.5, y + h * 0.5, w * 0.21, h * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          drawSuitVectorPath(ctx, suit, x + w * 0.5, y + h * 0.5, w * 0.34, ink, pipHalo);
        }
      } else {
        const layout = PIP_LAYOUTS[rank] ?? [];
        const pipSize = w * (isShibuya ? 0.162 : 0.154);
        // Clean interior pip field mask when re-coloring 4-color / Edo / Shibuya so old faded/hollow ink never ghosts behind!
        ctx.save();
        ctx.fillStyle = backingHex;
        traceRoundedRect(ctx, frameX + w * 0.015, frameY + h * 0.015, frameW - w * 0.03, frameH - h * 0.03, w * 0.06);
        ctx.fill();
        ctx.restore();

        for (const [px, py, inverted] of layout) {
          const cx = x + w * 0.5 + px * (frameW * 0.50);
          const cy = y + h * 0.5 + py * (frameH * 0.43);
          ctx.save();
          if (inverted) {
            ctx.translate(cx, cy);
            ctx.rotate(Math.PI);
            drawSuitVectorPath(ctx, suit, 0, 0, pipSize, ink, pipHalo);
          } else {
            drawSuitVectorPath(ctx, suit, cx, cy, pipSize, ink, pipHalo);
          }
          ctx.restore();
        }
      }
    }
  }

  /**
   * Overdraws crisp, slightly enlarged (+45%) vector corner squeeze mini-indices on Vegas Strip Jumbo '74
   * (top-right & inverted bottom-left) so rotated tabletop discards (e.g. 3♠) read effortlessly!
   */
  private enhanceVegasSqueezeCornerIndices(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    suit: Suit,
    rank: Rank,
    fourColorSuits = false,
  ): void {
    const ink = getSuitInkColor(deck, suit, fourColorSuits);
    const rankLabel = getRankShortLabel(rank);
    const drawMiniCorner = () => {
      const cx = w * 0.896;
      const topY = h * 0.042;
      const fontPx = Math.max(10, Math.round(h * 0.075));
      const pipSize = h * 0.053;

      // Cleanly cover the smaller baked squeeze glyph with matched warm cream Vegas cardstock (#F9F5E6)
      ctx.fillStyle = '#F9F5E6';
      ctx.fillRect(w * 0.818, h * 0.028, w * 0.152, h * 0.162);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `900 ${fontPx}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
      ctx.fillStyle = ink;
      const baseY = topY + fontPx * 0.82;
      if (rankLabel === '10') {
        ctx.save();
        ctx.translate(cx, baseY);
        ctx.scale(0.76, 1.0);
        ctx.fillText(rankLabel, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(rankLabel, cx, baseY);
      }
      drawSuitVectorPath(ctx, suit, cx, topY + fontPx * 0.96 + pipSize * 0.44, pipSize, ink);
    };

    ctx.save();
    ctx.translate(x, y);
    drawMiniCorner();
    ctx.restore();

    ctx.save();
    ctx.translate(x + w, y + h);
    ctx.rotate(Math.PI);
    drawMiniCorner();
    ctx.restore();
  }

  private drawCardFaceCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    suit: Suit,
    rank: Rank,
    plate: HTMLImageElement | null,
    jumboIndex: boolean,
    equippedTrimId?: string,
    fourColorSuits = false,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    this.drawStockBackground(ctx, x, y, w, h, deck, equippedTrimId);

    const ink = getSuitInkColor(deck, suit, fourColorSuits);
    // Protected 24.0% corner index gutter! Center art/pip frame sits cleanly inside [24.0%..76.0%] horizontally
    const frameX = x + w * 0.240;
    const frameY = y + h * 0.142;
    const frameW = w * 0.520;
    const frameH = h * 0.716;

    if (rank >= 11 && plate) {
      // Bespoke court or Ace illustration cleanly framed inside gilt/ink rule — NEVER intruding into corner index gutter!
      ctx.save();
      ctx.fillStyle = deck.stockHex;
      ctx.fillRect(frameX - 2, frameY - 2, frameW + 4, frameH + 4);
      ctx.beginPath();
      ctx.rect(frameX, frameY, frameW, frameH);
      ctx.clip();

      if (rank === 14) {
        // Ace plate centered generously
        const pad = frameW * 0.04;
        ctx.drawImage(plate, frameX + pad, frameY + frameH * 0.12, frameW - pad * 2, frameH * 0.76);
      } else if (deck.doubleHeadedCourts) {
        // Authentic 1890s double-headed reversible court illustration with central gilt sash!
        const halfH = frameH * 0.5;
        const srcCropH = Math.max(1, Math.round(plate.height * 0.62));
        ctx.drawImage(plate, 0, 0, plate.width, srcCropH, frameX, frameY, frameW, halfH);
        ctx.save();
        ctx.translate(frameX + frameW, frameY + frameH);
        ctx.rotate(Math.PI);
        ctx.drawImage(plate, 0, 0, plate.width, srcCropH, 0, 0, frameW, halfH);
        ctx.restore();

        // Central reversible sash band
        const sashH = Math.max(4, frameH * 0.026);
        ctx.fillStyle = deck.stockHex;
        ctx.fillRect(frameX, frameY + halfH - sashH * 0.5, frameW, sashH);
        ctx.strokeStyle = deck.foilHex;
        ctx.lineWidth = Math.max(1.2, w * 0.005);
        ctx.beginPath();
        ctx.moveTo(frameX, frameY + halfH - sashH * 0.5);
        ctx.lineTo(frameX + frameW, frameY + halfH - sashH * 0.5);
        ctx.moveTo(frameX, frameY + halfH + sashH * 0.5);
        ctx.lineTo(frameX + frameW, frameY + halfH + sashH * 0.5);
        ctx.stroke();
      } else {
        ctx.drawImage(plate, frameX, frameY, frameW, frameH);
      }
      ctx.restore();

      ctx.strokeStyle = deck.foilHex;
      ctx.lineWidth = Math.max(1.8, w * 0.008);
      ctx.strokeRect(frameX, frameY, frameW, frameH);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(frameX + 3, frameY + 3, frameW - 6, frameH - 6);
    } else if (rank >= 11 && rank <= 13) {
      // Offline / headless court-card heraldic medallion fallback (never leaves J/Q/K blank when plate is uncached!)
      ctx.strokeStyle = deck.foilHex;
      ctx.lineWidth = Math.max(1.8, w * 0.008);
      ctx.strokeRect(frameX, frameY, frameW, frameH);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(frameX + 3, frameY + 3, frameW - 6, frameH - 6);

      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      drawSuitVectorPath(ctx, suit, cx, cy - frameH * 0.22, w * 0.20, ink);
      ctx.save();
      ctx.translate(cx, cy + frameH * 0.22);
      ctx.rotate(Math.PI);
      drawSuitVectorPath(ctx, suit, 0, 0, w * 0.20, ink);
      ctx.restore();

      ctx.fillStyle = deck.foilHex;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.145, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.4, w * 0.006);
      ctx.stroke();

      ctx.fillStyle = deck.stockHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(w * 0.17)}px Georgia, serif`;
      ctx.fillText(getRankShortLabel(rank), cx, cy + 1);
    } else if (rank === 14) {
      drawSuitVectorPath(
        ctx,
        suit,
        x + w * 0.5,
        y + h * 0.5,
        w * 0.35,
        ink,
        'rgba(255, 253, 247, 0.85)',
      );
    } else {
      // Uncluttered high-legibility 2..10 vector pip field
      ctx.strokeStyle = `${deck.foilHex}59`;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(frameX, frameY, frameW, frameH);

      const layout = PIP_LAYOUTS[rank] ?? [];
      const pipSize = w * 0.148;
      for (const [px, py, inverted] of layout) {
        const cx = x + w * 0.5 + px * (frameW * 0.51);
        const cy = y + h * 0.5 + py * (frameH * 0.425);
        ctx.save();
        if (inverted) {
          ctx.translate(cx, cy);
          ctx.rotate(Math.PI);
          drawSuitVectorPath(ctx, suit, 0, 0, pipSize, ink);
        } else {
          drawSuitVectorPath(ctx, suit, cx, cy, pipSize, ink);
        }
        ctx.restore();
      }
    }

    // Protected High-Luminance Top-Left & Inverted Bottom-Right Jumbo Corner Indices!
    const indexBackingWash = mixHexColor(deck.stockHex, '#FFFFFF', 0.36);
    const haloCss = 'rgba(255, 253, 247, 0.94)';
    const drawCornerIndex = () => {
      const gutterCx = w * 0.130;
      const topY = h * 0.044;
      const rankFontPx = Math.round(h * (jumboIndex ? 0.164 : 0.138));
      const pipSize = h * (jumboIndex ? 0.112 : 0.092);
      const rankLabel = getRankShortLabel(rank);

      // Clean luminous corner gutter pill wash so weave/vignette never muddies exposed fanned indices
      const pillW = w * 0.172;
      const pillH = rankFontPx * 1.06 + pipSize * 1.06;
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = indexBackingWash;
      traceRoundedRect(ctx, gutterCx - pillW * 0.5, topY - h * 0.008, pillW, pillH, pillW * 0.32);
      ctx.fill();
      ctx.restore();

      // Bold full-cap-height lining numerals & court letters (zero sunken old-style figures!)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `900 ${rankFontPx}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = haloCss;
      ctx.lineWidth = Math.max(1.8, w * 0.010);
      ctx.fillStyle = ink;

      const baselineY = topY + rankFontPx * 0.84;
      if (rankLabel === '10' || rankLabel === 'Q') {
        // Tightened tabular "10" ligature & balanced "Q" width so indices never kiss outer bevels or court frames
        const scaleX = rankLabel === '10' ? 0.76 : 0.91;
        ctx.save();
        ctx.translate(gutterCx, baselineY);
        ctx.scale(scaleX, 1.0);
        ctx.strokeText(rankLabel, 0, 0);
        ctx.fillText(rankLabel, 0, 0);
        ctx.restore();
      } else {
        ctx.strokeText(rankLabel, gutterCx, baselineY);
        ctx.fillText(rankLabel, gutterCx, baselineY);
      }

      const pipCy = topY + rankFontPx * 1.02 + pipSize * 0.46;
      drawSuitVectorPath(ctx, suit, gutterCx, pipCy, pipSize, ink, haloCss);
    };

    ctx.save();
    ctx.translate(x, y);
    drawCornerIndex();
    ctx.restore();

    ctx.save();
    ctx.translate(x + w, y + h);
    ctx.rotate(Math.PI);
    drawCornerIndex();
    ctx.restore();

    ctx.restore();
  }

  private drawCardBackCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    backImg: HTMLImageElement | null,
    equippedTrimId?: string,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // 1. Crisp outer dark walnut/charcoal keyline border + warm inner stock bevel (separates face-down Pond, Stock & Rival fans!)
    this.drawStockBackground(ctx, x, y, w, h, deck, equippedTrimId);

    // 2. Inset back plate cleanly inside the 6% warm stock margin
    const meshCornerR = w * CardAtlasComposer.MESH_CORNER_R_FRAC;
    const borderX = Math.round(w * 0.064);
    const borderY = Math.round(h * 0.048);
    const plateW = w - borderX * 2;
    const plateH = h - borderY * 2;
    const plateR = Math.max(2, meshCornerR - borderX * 0.75);

    ctx.save();
    traceRoundedRect(ctx, x + borderX, y + borderY, plateW, plateH, plateR);
    ctx.clip();
    if (backImg) {
      ctx.drawImage(backImg, x + borderX, y + borderY, plateW, plateH);
    } else {
      ctx.fillStyle = deck.primaryColor;
      ctx.fillRect(x + borderX, y + borderY, plateW, plateH);
    }
    ctx.restore();

    traceRoundedRect(ctx, x + borderX, y + borderY, plateW, plateH, plateR);
    ctx.strokeStyle =
      equippedTrimId === 'trim_reef_pearl'
        ? '#82D4D0'
        : equippedTrimId === 'trim_emerald_club'
          ? '#2E8B57'
          : deck.trimColor;
    ctx.lineWidth = Math.max(2, w * 0.012);
    ctx.stroke();
    ctx.restore();
  }

  private ensureHandHiDpiCanvasAndBack(): void {
    const shortEdge =
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
        : 800;
    const isMobileHand = shortEdge < 500;
    const cw = isMobileHand
      ? CardAtlasComposer.HAND_CELL_W_MOBILE
      : CardAtlasComposer.HAND_CELL_W_DESKTOP;
    const ch = isMobileHand
      ? CardAtlasComposer.HAND_CELL_H_MOBILE
      : CardAtlasComposer.HAND_CELL_H_DESKTOP;
    this.handCellW = cw;
    this.handCellH = ch;
    const targetW = cw * CardAtlasComposer.HAND_COLS;
    const targetH = ch * CardAtlasComposer.HAND_ROWS;
    if (!this.handCanvas || this.handCanvas.width !== targetW || this.handCanvas.height !== targetH) {
      if (this.handTexture) {
        this.handTexture.dispose();
      }
      this.handCanvas = document.createElement('canvas');
      this.handCanvas.width = targetW;
      this.handCanvas.height = targetH;
      this.handTexture = new THREE.CanvasTexture(this.handCanvas);
      this.handTexture.colorSpace = THREE.SRGBColorSpace;
      // Un-mipped LinearFilter eliminates mip-level softening on foreground hand cards AND cuts 25% GPU VRAM!
      this.handTexture.generateMipmaps = false;
      this.handTexture.minFilter = THREE.LinearFilter;
      this.handTexture.magFilter = THREE.LinearFilter;
      this.handTexture.anisotropy = 1;
      this.activeVramBytes = this.tableAtlasBytes + targetW * targetH * 4;
    }
    this.handSlotKeys = new Array(16).fill('');
    if (this.activeDeckForHand && this.handCanvas && this.handTexture) {
      const ctx = this.handCanvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Slot 15 (bottom-right) permanently stores high-DPI Card Back for the foreground hand mesh
      const col = 15 % CardAtlasComposer.HAND_COLS;
      const row = Math.floor(15 / CardAtlasComposer.HAND_COLS);
      const backImg = this.activePlatesForHand.get('back') ?? null;
      if (this.activeDeckForHand.plateDir?.includes('decks_v3/') && backImg && backImg.width > 0) {
        ctx.clearRect(col * cw, row * ch, cw, ch);
        ctx.drawImage(backImg, col * cw, row * ch, cw, ch);
      } else if (
        this.activeDeckForHand.plateDir?.includes('decks_v3/') &&
        this.activeV3AtlasForHand &&
        this.activeV3AtlasForHand.width > 0
      ) {
        const srcCellW = this.activeV3AtlasForHand.width / ATLAS_COLS;
        const srcCellH = this.activeV3AtlasForHand.height / ATLAS_ROWS;
        const bCol = 52 % ATLAS_COLS;
        const bRow = Math.floor(52 / ATLAS_COLS);
        ctx.clearRect(col * cw, row * ch, cw, ch);
        ctx.drawImage(
          this.activeV3AtlasForHand,
          bCol * srcCellW,
          bRow * srcCellH,
          srcCellW,
          srcCellH,
          col * cw,
          row * ch,
          cw,
          ch,
        );
      } else {
        this.drawCardBackCell(
          ctx,
          col * cw,
          row * ch,
          cw,
          ch,
          this.activeDeckForHand,
          backImg,
          this.activeTrimForHand,
        );
      }
      this.handSlotKeys[15] = '__BACK__';
      this.handTexture.needsUpdate = true;
    }
  }

  public static getHandAtlasUvRect(slotIndex: number): [number, number, number, number] {
    const col = slotIndex % CardAtlasComposer.HAND_COLS;
    const row = Math.floor(slotIndex / CardAtlasComposer.HAND_COLS);
    const uScale = 1 / CardAtlasComposer.HAND_COLS;
    const vScale = 1 / CardAtlasComposer.HAND_ROWS;
    const uOffset = col * uScale;
    const vOffset = 1 - (row + 1) * vScale;
    const padU = 0.0015;
    const padV = 0.0015;
    return [uOffset + padU, vOffset + padV, uScale - padU * 2, vScale - padV * 2];
  }

  /**
   * Incrementally syncs up to 15 unique foreground player hand cards at full 384x540 texels/card clarity!
   * Returns a map of card.id -> [u, v, uw, vh] in the Foreground Hand Atlas.
   */
  public syncForegroundHandCards(cards: Card[]): Map<string, [number, number, number, number]> {
    const result = new Map<string, [number, number, number, number]>();
    if (!this.activeDeckForHand || cards.length === 0) return result;
    if (!this.handCanvas || !this.handTexture) {
      this.ensureHandHiDpiCanvasAndBack();
    }
    if (!this.handCanvas || !this.handTexture) return result;

    const uniqueCards: Card[] = [];
    const seen = new Set<string>();
    for (const c of cards) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        uniqueCards.push(c);
      }
      if (uniqueCards.length >= 15) break;
    }

    const deckPrefix = `${this.activeKey}|`;
    const wantedKeys = new Set(uniqueCards.map((c) => `${deckPrefix}${c.id}`));

    // Keep existing slots that are still in the player's hand -> 0 canvas redraws on steady frames!
    const cardToSlot = new Map<string, number>();
    for (let s = 0; s < 15; s += 1) {
      const k = this.handSlotKeys[s];
      if (k && wantedKeys.has(k)) {
        cardToSlot.set(k.slice(deckPrefix.length), s);
      }
    }

    const ctx = this.handCanvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const cw = this.handCellW;
    const ch = this.handCellH;
    let dirty = false;

    for (const c of uniqueCards) {
      let slot = cardToSlot.get(c.id);
      if (slot === undefined) {
        // Claim first free/evictable slot 0..14
        for (let s = 0; s < 15; s += 1) {
          if (!wantedKeys.has(this.handSlotKeys[s])) {
            slot = s;
            break;
          }
        }
        if (slot === undefined) continue;
        const col = slot % CardAtlasComposer.HAND_COLS;
        const row = Math.floor(slot / CardAtlasComposer.HAND_COLS);
        const isV3Deck = Boolean(this.activeDeckForHand.plateDir?.includes('decks_v3/'));
        const hiResCardImg = this.activePlatesForHand.get(`${c.suit}-${c.rank}`) ?? null;
        if (isV3Deck && hiResCardImg && hiResCardImg.width > 0) {
          // Full 700x980 V3 Court / Ace plate stamped straight into 384x540 foreground hand cell!
          ctx.clearRect(col * cw, row * ch, cw, ch);
          ctx.drawImage(hiResCardImg, col * cw, row * ch, cw, ch);
          this.enhanceV3CardLegibilityAndSuits(
            ctx,
            col * cw,
            row * ch,
            cw,
            ch,
            this.activeDeckForHand,
            c.suit,
            c.rank,
            this.activeFourColorForHand,
          );
        } else if (isV3Deck && this.activeV3AtlasForHand && this.activeV3AtlasForHand.width > 0) {
          // Direct high-res crop from V3 8x7 atlas_52.webp!
          const cellIdx = getCardAtlasCellIndex(c.suit, c.rank);
          const srcCol = cellIdx % ATLAS_COLS;
          const srcRow = Math.floor(cellIdx / ATLAS_COLS);
          const srcW = this.activeV3AtlasForHand.width / ATLAS_COLS;
          const srcH = this.activeV3AtlasForHand.height / ATLAS_ROWS;
          ctx.clearRect(col * cw, row * ch, cw, ch);
          ctx.drawImage(
            this.activeV3AtlasForHand,
            srcCol * srcW,
            srcRow * srcH,
            srcW,
            srcH,
            col * cw,
            row * ch,
            cw,
            ch,
          );
          this.enhanceV3CardLegibilityAndSuits(
            ctx,
            col * cw,
            row * ch,
            cw,
            ch,
            this.activeDeckForHand,
            c.suit,
            c.rank,
            this.activeFourColorForHand,
          );
        } else {
          this.drawCardFaceCell(
            ctx,
            col * cw,
            row * ch,
            cw,
            ch,
            this.activeDeckForHand,
            c.suit,
            c.rank,
            hiResCardImg,
            this.activeJumboForHand,
            this.activeTrimForHand,
            this.activeFourColorForHand,
          );
        }
        this.handSlotKeys[slot] = `${deckPrefix}${c.id}`;
        cardToSlot.set(c.id, slot);
        dirty = true;
      }
      result.set(c.id, CardAtlasComposer.getHandAtlasUvRect(slot));
    }

    if (dirty) {
      this.handTexture.needsUpdate = true;
    }
    return result;
  }

  public dispose(): void {
    if (this.activeTexture) {
      this.activeTexture.dispose();
      this.activeTexture = null;
      this.activeVramBytes = 0;
    }
    if (this.handTexture) {
      this.handTexture.dispose();
      this.handTexture = null;
      this.handCanvas = null;
    }
  }
}

export function getCardUvRect(card: Card): [number, number, number, number] {
  return getAtlasUvRect(getCardAtlasCellIndex(card.suit, card.rank));
}

export function getCardBackUvRect(): [number, number, number, number] {
  return getAtlasUvRect(52);
}
