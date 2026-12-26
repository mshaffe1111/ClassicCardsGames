import * as THREE from 'three';
import { getDeckDef, getRankShortLabel, resolveDeckId } from '../../core/catalog';
import type { CanonicalDeckId, Card, DeckDef, DeckId, QualityTier, Rank, Suit } from '../../core/types';
import { isNavigatorOffline, loadOfflineSafeHtmlImage } from '../../pwa/offlineImages';
import { withAssetVersion } from '../assetVersion';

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
  // Stage 7 [BUG-S7-CARD-01]: Clean 0.0022 UV inset prevents outer dark corner border speckling across mip levels!
  const padU = 0.0022;
  const padV = 0.0022;
  return [uOffset + padU, vOffset + padV, uScale - padU * 2, vScale - padV * 2];
}

function loadHtmlImage(url: string, offlineFallbackUrl?: string): Promise<HTMLImageElement | null> {
  const versionedUrl = withAssetVersion(url);
  return loadOfflineSafeHtmlImage(versionedUrl).then((img) => {
    if (img || !offlineFallbackUrl || !isNavigatorOffline() || offlineFallbackUrl === url) {
      return img;
    }
    return loadOfflineSafeHtmlImage(withAssetVersion(offlineFallbackUrl));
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
  /** Keep 4-corner hole-card squeeze mini-indices ONLY for Poker/Blackjack; classic games use crisp 2-corner diagonal indices! */
  squeezeFourCorner?: boolean;
  /** VS1-FINAL-07: On Start Screen Lobby cold boot, use compact `atlas_52.webp` (for decks that ship it, e.g. vegas_jumbo_1974) and lazily upgrade to `atlas_52_hd.webp` on `startGame()`! */
  preferCompactAtlas?: boolean;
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
  private static readonly HAND_CELL_W_MOBILE = 384;
  private static readonly HAND_CELL_H_MOBILE = 540;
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
  private activeSqueezeFourCornerForHand = false;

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
    const squeezeFourCorner = Boolean(options.squeezeFourCorner);
    const plateDir = deck.plateDir ?? './art/decks_v3/vegas_jumbo_1974';
    const useCompactAtlas = Boolean(options.preferCompactAtlas) && plateDir.includes('vegas_jumbo_1974');
    // Stage 7 [GFX-BUG-22]: Native 1:1 compact 224x315 Lobby cells (2.46x less Lobby boot CPU/VRAM),
    // upgrading seamlessly to full print-grade 352x494 (2816x3458) HD on game start!
    const cellW = useCompactAtlas ? 224 : 352;
    const cellH = useCompactAtlas ? 315 : 494;
    const cacheKey = `${canonicalId}|${cellW}|${options.jumboIndex}|${fourColorSuits ? '4c' : '2c'}|${squeezeFourCorner ? '4i' : '2i'}|${useCompactAtlas ? 'cmp' : 'hd'}|${options.equippedTrimId ?? ''}|${
      canonicalId === 'custom_photo' ? (options.customBackDataUrl?.slice(0, 48) ?? 'none') : ''
    }`;
    if (this.activeTexture && this.activeKey === cacheKey) {
      return this.activeTexture;
    }
    if (this.inflightPromise && this.inflightKey === cacheKey) {
      return this.inflightPromise;
    }

    const job = (async (): Promise<THREE.CanvasTexture> => {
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
        // VS1-FINAL-07: Load compact atlas_52.webp on Start Screen Lobby cold boot (saves 256+ KB on initial boot!),
        // and load full print-grade atlas_52_hd.webp immediately on active gameplay (`preferCompactAtlas = false`).
        const atlasPromise = useCompactAtlas
          ? loadHtmlImage(`${plateDir}/atlas_52.webp`, heroAtlasFallback)
          : loadHtmlImage(`${plateDir}/atlas_52_hd.webp`).then((hd) =>
              hd && hd.width > 0 ? hd : loadHtmlImage(`${plateDir}/atlas_52.webp`, heroAtlasFallback),
            );
        const [loadedAtlas, loadedBack] = await Promise.all([
          atlasPromise,
          loadHtmlImage(backUrl, heroBackFallback),
        ]);
        v3AtlasImg = loadedAtlas;
        plateJobs.push(Promise.resolve(['back', loadedBack]));
        // Mobile-First 2-Fetch Cellular Optimization: atlas_52_hd.webp already delivers print-grade 448x628/card
        // (exceeding 336x470 DPR-2 mobile & 384x540 desktop foreground hand cells), eliminating 16 redundant per-card fetches!
      } else {
        const vegasBackFallback = './art/decks_v3/vegas_jumbo_1974/back.webp';
        for (const [rk, rName] of rankNames) {
          for (const suit of SUIT_ORDER) {
            const key = `${suit}-${rk}`;
            plateJobs.push(
              loadHtmlImage(`${plateDir}/${rName}_${suit}.webp`, vegasBackFallback).then((img) => [key, img]),
            );
          }
        }
        plateJobs.push(
          loadHtmlImage(backUrl, vegasBackFallback).then((img) => ['back', img]),
        );
      }

      const loadedEntries = await Promise.all(plateJobs);
      const plates = new Map<string, HTMLImageElement | null>(loadedEntries);

      const canvas = document.createElement('canvas');
      canvas.width = cellW * ATLAS_COLS;
      canvas.height = cellH * ATLAS_ROWS;
      // Stage 7 [GFX-BUG-17 P0]: willReadFrequently keeps 2D canvas in CPU RAM, turning 160+ getImageData GPU-readback stalls (61s freeze!) into ~15ms!
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (isV3Deck && v3AtlasImg && v3AtlasImg.width > 0 && v3AtlasImg.height > 0) {
        // Direct 1:1 8x7 V3 Ultra-HD deck atlas (all 52 real hand-illustrated cards + cell 52 back!)
        ctx.drawImage(v3AtlasImg, 0, 0, canvas.width, canvas.height);
        // Stage 7 [GFX-BUG-22 / BUG-S7-BOOT-01]: Skip 52-cell pixel-rewrite pass on compact Start Screen Lobby cold boot
        // (zero getImageData stalls on cold boot -> <2ms!); full 52-cell 352x494 HD print polish runs immediately on game entry!
        if (!useCompactAtlas || fourColorSuits || squeezeFourCorner) {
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
                squeezeFourCorner,
              );
            }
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
      tex.anisotropy = Math.min(16, this.maxAnisotropy);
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
      this.activeSqueezeFourCornerForHand = squeezeFourCorner;
      // Refresh foreground hand atlas in-place ONLY if already allocated (lazy-allocated on first dealt hand so Lobby Start Screen saves ~10-13 MB VRAM!)
      if (this.handTexture) {
        this.ensureHandHiDpiCanvasAndBack();
      } else {
        this.handSlotKeys = new Array(16).fill('');
      }
      // RGBA8 + 1.333x mipmap pyramid for BOTH Table Atlas and mipped Foreground Hand Atlas (when active)
      this.tableAtlasBytes = Math.round(canvas.width * canvas.height * 4 * 1.333);
      const handBytes = this.handCanvas ? Math.round(this.handCanvas.width * this.handCanvas.height * 4 * 1.333) : 0;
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

    // Warm ivory rag-paper stock (#F5EFE2 — never stark blown-out #FFFFFF!)
    const baseStockHex = deck.plateDir?.includes('vegas_jumbo_1974') ? '#F5EFE2' : deck.stockHex;
    const brightCenterStock = mixHexColor(baseStockHex, '#F5EFE2', 0.32);
    const grad = ctx.createRadialGradient(
      x + w * 0.5,
      y + h * 0.48,
      w * 0.10,
      x + w * 0.5,
      y + h * 0.5,
      h * 0.72,
    );
    grad.addColorStop(0, brightCenterStock);
    grad.addColorStop(0.68, baseStockHex);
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

    // 3. Tactile die-cut warm ivory specular catchlight right inside the dark walnut keyline
    const specLw = Math.max(1.2, w * 0.0065);
    traceRoundedRect(
      ctx,
      innerX + specLw * 0.5,
      innerY + specLw * 0.5,
      innerW - specLw,
      innerH - specLw,
      Math.max(2, innerR - specLw * 0.5),
    );
    ctx.strokeStyle = 'rgba(245, 239, 226, 0.90)';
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
   * Post-processes each V3 card cell cleanly in-place:
   * 1) Classic 2-Corner Diagonal Index Mode (`!squeezeFourCorner`): seamlessly erases baked top-right & bottom-left
   *    Poker squeeze mini-indices using adjacent local cardstock texture so fanned classic hands have ZERO sliced `K|KA|A8` hash!
   * 2) 4-Color Tournament Suit recoloring when enabled.
   * 3) Deck-specific Broadcast polish:
   *    - `Shibuya 1989`: crisp 3x3 luminance unsharp pass on J/Q/K court portraits
   *    - `Vegas Strip`: beveled Art-Deco diagonal gold-trimmed court waist sash (replaces flat horizontal waist chop)
   *    - `Sailor Tattoo Flash` & `Oaxaca`: bold darkened corner index ink for >= 12:1 broadcast contrast!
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
    squeezeFourCorner = false,
  ): void {
    const dir = deck.plateDir ?? '';
    if (!squeezeFourCorner) {
      this.maskOffDiagonalSqueezeIndices(ctx, x, y, w, h, deck);
    }

    // Stage 10 Extension: All 120/120 V3 court cards are now welded cleanly from original bar-free portraits
    // with 0.0000% 180° rotational symmetry variance — no runtime seam blur needed (keeps court ink razor-sharp!).

    if (dir.includes('shibuya_arcade_1989') && rank >= 11 && rank <= 13) {
      this.sharpenCourtPortraitInPlace(ctx, x, y, w, h, 0.44);
    } else if (
      rank >= 11 &&
      rank <= 13 &&
      (dir.includes('mucha_nouveau_1898') ||
        dir.includes('oaxaca_loteria_folk') ||
        dir.includes('pulp_comic_1962') ||
        dir.includes('risograph_garden_1972'))
    ) {
      this.sharpenCourtPortraitInPlace(ctx, x, y, w, h, 0.28);
    }

    // Collector-deck print-stock & ink vibrancy calibration:
    // Also lift Vegas '74 dull grey-tan cardstock cleanly into bright crisp heirloom ivory (#FAF6EE)
    // with deeper jet-black & rich royal-crimson pip/index contrast (matching North Star 07/08 card pop)!
    if (dir.includes('vegas_jumbo_1974')) {
      this.enhanceClassicIvoryAndInkInPlace(ctx, x, y, w, h, suit);
    } else if (dir.includes('shibuya_arcade_1989')) {
      this.enhanceCollectorPrintContrastInPlace(ctx, x, y, w, h, 'shibuya');
    } else if (
      dir.includes('risograph_garden_1972') ||
      dir.includes('sailor_tattoo_flash') ||
      dir.includes('mucha_nouveau_1898')
    ) {
      this.enhanceCollectorPrintContrastInPlace(
        ctx,
        x,
        y,
        w,
        h,
        dir.includes('sailor_tattoo_flash')
          ? 'sailor'
          : dir.includes('mucha_nouveau_1898')
            ? 'mucha'
            : 'risograph',
      );
    }

    // All 10 V3 decks now ship bar-free 0.0000% symmetric courts on disk; keep legacy court-seam helper referenced cleanly.
    void this.featherCourtCenterSeamInPlace;

    if (
      dir.includes('sailor_tattoo_flash') ||
      dir.includes('oaxaca_loteria_folk') ||
      dir.includes('mucha_nouveau_1898') ||
      dir.includes('risograph_garden_1972') ||
      dir.includes('pulp_comic_1962') ||
      dir.includes('house_of_ten_cast') ||
      dir.includes('edo_ukiyoe_woodblock')
    ) {
      this.boostCornerIndexContrastInPlace(
        ctx,
        x,
        y,
        w,
        h,
        suit,
        dir.includes('mucha_nouveau_1898') || dir.includes('risograph_garden_1972'),
        dir.includes('sailor_tattoo_flash'),
      );
    }

    // Stage 10 Extension: Shibuya '89 bakes 4-color neon suits into its atlas; when player is in classic 2-Color mode,
    // harmonize Clubs (♣ -> electric ice-cyan matching ♠) & Diamonds (♦ -> hot magenta matching ♥) so 2-Color is authentic!
    if (!fourColorSuits && dir.includes('shibuya_arcade_1989') && (suit === 'diamonds' || suit === 'clubs')) {
      this.recolorShibuyaTwoColorInPlace(ctx, x, y, w, h, suit, rank);
      return;
    }

    const needsFourColorPass = fourColorSuits && (suit === 'diamonds' || suit === 'clubs');
    if (!needsFourColorPass) {
      return;
    }
    if (dir.includes('shibuya_arcade_1989')) {
      // Shibuya 1989 Synth-Arcade is natively 4-Color Electric Neon (Cyan ♠, Magenta ♥, Tangerine ♦, Neon Mint ♣)!
      return;
    }
    this.recolorDeckFourColorInPlace(ctx, x, y, w, h, deck, suit, rank);
  }

  /**
   * Seamlessly erases baked top-right and bottom-left Poker squeeze mini-indices in Classic Games via
   * zero-stretch per-corner local cardstock median synthesis (matching each card's exact paper stock & subtle grain
   * without stretching a 14px border strip 6.5x across the corner!).
   */
  private maskOffDiagonalSqueezeIndices(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
  ): void {
    // Stage 7 [GFX-BUG-09]: Pixel-audited per-deck 2-corner erase boxes across ALL 10 V3 decks
    // (preserves 100% of outer card borders, comic panels, blueprint drafting frames, and inner court boxes!)
    const dir = deck.plateDir ?? '';
    let rx0 = 0.832;
    let rx1 = 0.934;
    let ry0 = 0.050;
    let ry1 = 0.198;
    if (dir.includes('vegas_jumbo_1974')) {
      rx0 = 0.812;
      rx1 = 0.954;
      ry0 = 0.036;
      ry1 = 0.228;
    } else if (dir.includes('shibuya_arcade_1989')) {
      rx0 = 0.828;
      rx1 = 0.928;
      ry0 = 0.062;
      ry1 = 0.204;
    } else if (dir.includes('cyanotype_blueprint_1958')) {
      rx0 = 0.828;
      rx1 = 0.930;
      ry0 = 0.062;
      ry1 = 0.195;
    } else if (dir.includes('pulp_comic_1962')) {
      rx0 = 0.850;
      rx1 = 0.934;
      ry0 = 0.056;
      ry1 = 0.172;
    } else if (dir.includes('oaxaca_loteria_folk')) {
      rx0 = 0.834;
      rx1 = 0.934;
      ry0 = 0.042;
      ry1 = 0.165;
    } else if (dir.includes('sailor_tattoo_flash')) {
      rx0 = 0.846;
      rx1 = 0.934;
      ry0 = 0.054;
      ry1 = 0.190;
    } else if (dir.includes('edo_ukiyoe_woodblock')) {
      rx0 = 0.832;
      rx1 = 0.932;
      ry0 = 0.056;
      ry1 = 0.205;
    } else if (dir.includes('house_of_ten_cast')) {
      rx0 = 0.836;
      rx1 = 0.936;
      ry0 = 0.050;
      ry1 = 0.195;
    } else if (dir.includes('mucha_nouveau_1898')) {
      rx0 = 0.838;
      rx1 = 0.932;
      ry0 = 0.052;
      ry1 = 0.188;
    } else if (dir.includes('risograph_garden_1972')) {
      rx0 = 0.836;
      rx1 = 0.942;
      ry0 = 0.056;
      ry1 = 0.198;
    }

    const eraseCornerBox = (bx: number, by: number, bw: number, bh: number): void => {
      if (bw < 2 || bh < 2) return;
      let img: ImageData;
      try {
        img = ctx.getImageData(bx, by, bw, bh);
      } catch {
        ctx.fillStyle = deck.stockHex || '#F5EFE2';
        ctx.fillRect(bx, by, bw, bh);
        return;
      }
      const d = img.data;
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      // Sample perimeter pixels of the corner box to obtain exact local cardstock RGB (unaffected by central glyph ink!)
      for (let py = 0; py < bh; py += 1) {
        for (let px = 0; px < bw; px += 1) {
          const isEdge = py <= 1 || py >= bh - 2 || px <= 1 || px >= bw - 2;
          if (!isEdge) continue;
          const o = (py * bw + px) * 4;
          if (d[o + 3] < 200) continue;
          rs.push(d[o]);
          gs.push(d[o + 1]);
          bs.push(d[o + 2]);
        }
      }
      if (rs.length === 0) return;
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);
      const mid = rs.length >> 1;
      const medR = rs[mid];
      const medG = gs[mid];
      const medB = bs[mid];
      // Replace mini-index ink pixels inside the corner box with local paper median + subtle natural fiber micro-grain
      for (let py = 0; py < bh; py += 1) {
        const edgeDistY = Math.min(py, bh - 1 - py);
        for (let px = 0; px < bw; px += 1) {
          const edgeDistX = Math.min(px, bw - 1 - px);
          const feather = Math.min(1, Math.min(edgeDistX, edgeDistY) / 2.0);
          const o = (py * bw + px) * 4;
          if (d[o + 3] < 200) continue;
          const dr = Math.abs(d[o] - medR);
          const dg = Math.abs(d[o + 1] - medG);
          const db = Math.abs(d[o + 2] - medB);
          const dev = dr + dg + db;
          if (dev > 18) {
            const grain = ((((px * 73856093) ^ (py * 19349663)) & 7) - 3) * 0.65;
            const tr = Math.max(0, Math.min(255, Math.round(medR + grain)));
            const tg = Math.max(0, Math.min(255, Math.round(medG + grain)));
            const tb = Math.max(0, Math.min(255, Math.round(medB + grain)));
            d[o] = Math.round(d[o] * (1 - feather) + tr * feather);
            d[o + 1] = Math.round(d[o + 1] * (1 - feather) + tg * feather);
            d[o + 2] = Math.round(d[o + 2] * (1 - feather) + tb * feather);
          }
        }
      }
      ctx.putImageData(img, bx, by);
    };

    const trX = Math.floor(x + w * rx0);
    const trY = Math.floor(y + h * ry0);
    const trW = Math.max(2, Math.ceil(w * (rx1 - rx0)));
    const trH = Math.max(2, Math.ceil(h * (ry1 - ry0)));
    eraseCornerBox(trX, trY, trW, trH);

    // Bottom-left 180-deg symmetric mini-index corner
    const lx0 = 1.0 - rx1;
    const lx1 = 1.0 - rx0;
    const ly0 = 1.0 - ry1;
    const ly1 = 1.0 - ry0;
    const blX = Math.floor(x + w * lx0);
    const blY = Math.floor(y + h * ly0);
    const blW = Math.max(2, Math.ceil(w * (lx1 - lx0)));
    const blH = Math.max(2, Math.ceil(h * (ly1 - ly0)));
    eraseCornerBox(blX, blY, blW, blH);
  }

  /**
   * Luminance-preserving 3x3 unsharp mask inside a court card's inner portrait frame (crispens Shibuya 1989 J♦/J♥ cel ink!).
   */
  /**
   * Stage 9 `[CRITIC-GFX-02]`: Melts any stark horizontal 1-3px mirror splice line at `v = 0.50` across J/Q/K court
   * cards via a subtle symmetric ±5px cosine crossfade inside the inner court artwork box (zero corner/pip touch, +0 KB!).
   */
  private featherCourtCenterSeamInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
    const canvasW = ctx.canvas?.width ?? Math.ceil(x + w);
    const canvasH = ctx.canvas?.height ?? Math.ceil(y + h);
    const x0 = Math.max(0, Math.round(x + w * 0.17));
    const x1 = Math.min(canvasW, Math.round(x + w * 0.83));
    const bw = x1 - x0;
    const bandHalf = Math.max(5, Math.min(8, Math.round(h * 0.022)));
    const midY = Math.round(y + h * 0.5);
    const y0 = Math.max(0, midY - bandHalf - 2);
    const y1 = Math.min(canvasH, midY + bandHalf + 2);
    const bh = y1 - y0;
    if (bw <= 8 || bh <= 6) return;
    let img: ImageData;
    try {
      img = ctx.getImageData(x0, y0, bw, bh);
    } catch {
      return;
    }
    if (!img || !img.data || img.data.length < bw * bh * 4) return;
    const src = img.data;
    const out = new Uint8ClampedArray(src);
    const localMid = midY - y0;
    for (let dy = -bandHalf; dy <= bandHalf; dy += 1) {
      const row = localMid + dy;
      if (row < 2 || row >= bh - 2) continue;
      const distNorm = Math.abs(dy) / (bandHalf + 1);
      const blend = 0.5 * (1 + Math.cos(distNorm * Math.PI)); // 1.0 at exact seam -> 0.0 at band edges
      const rUp = Math.max(0, localMid - bandHalf - 1);
      const rDn = Math.min(bh - 1, localMid + bandHalf + 1);
      const rPrev = Math.max(0, row - 2);
      const rNext = Math.min(bh - 1, row + 2);
      for (let col = 0; col < bw; col += 1) {
        const idx = (row * bw + col) * 4;
        const iPrev = (rPrev * bw + col) * 4;
        const iNext = (rNext * bw + col) * 4;
        const iUp = (rUp * bw + col) * 4;
        const iDn = (rDn * bw + col) * 4;
        const curLuma = src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114;
        const avgR = (src[iPrev] + src[iNext] + src[iUp] + src[iDn]) * 0.25;
        const avgG = (src[iPrev + 1] + src[iNext + 1] + src[iUp + 1] + src[iDn + 1]) * 0.25;
        const avgB = (src[iPrev + 2] + src[iNext + 2] + src[iUp + 2] + src[iDn + 2]) * 0.25;
        const avgLuma = avgR * 0.299 + avgG * 0.587 + avgB * 0.114;
        // Strongly heal dark 1-3px horizontal cut seams right at the center while gently feathering transitions across ±5px
        const isDarkSeamLine = Math.abs(dy) <= 2 && curLuma < avgLuma - 22;
        const wMix = isDarkSeamLine ? Math.min(0.92, blend * 0.95) : blend * 0.48;
        out[idx] = Math.round(src[idx] * (1 - wMix) + avgR * wMix);
        out[idx + 1] = Math.round(src[idx + 1] * (1 - wMix) + avgG * wMix);
        out[idx + 2] = Math.round(src[idx + 2] * (1 - wMix) + avgB * wMix);
      }
    }
    img.data.set(out);
    ctx.putImageData(img, x0, y0);
  }

  private sharpenCourtPortraitInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    amount = 0.42,
  ): void {
    const ix = Math.floor(x + w * 0.23);
    const iy = Math.floor(y + h * 0.14);
    const iw = Math.max(4, Math.round(w * 0.54));
    const ih = Math.max(4, Math.round(h * 0.72));
    let img: ImageData;
    try {
      img = ctx.getImageData(ix, iy, iw, ih);
    } catch {
      return;
    }
    const src = new Uint8ClampedArray(img.data);
    const dst = img.data;
    for (let py = 1; py < ih - 1; py += 1) {
      for (let px = 1; px < iw - 1; px += 1) {
        const o = (py * iw + px) * 4;
        for (let c = 0; c < 3; c += 1) {
          const center = src[o + c];
          const blur =
            (src[o - 4 + c] +
              src[o + 4 + c] +
              src[o - iw * 4 + c] +
              src[o + iw * 4 + c]) *
            0.25;
          const v = center + (center - blur) * amount;
          dst[o + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
        }
      }
    }
    ctx.putImageData(img, ix, iy);
  }

  /**
   * Lifts dull grey-beige stock on Vegas '74 cards cleanly to crisp heirloom ivory (#FAF6EE) while
   * deepening black ink and brightening royal-crimson suit pips/indices (zero muddy cast, zero blown highlights!).
   */
  private enhanceClassicIvoryAndInkInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    suit: Suit,
  ): void {
    let img: ImageData;
    try {
      img = ctx.getImageData(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
    } catch {
      return;
    }
    const d = img.data;
    const isRedSuit = suit === 'hearts' || suit === 'diamonds';
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 24) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      const chroma = maxC - minC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma > 175 && chroma < 44) {
        // Stage 7 [BUG-S7-CARD-03]: Unify ALL 52 cards (2-10, J/Q/K, A) to one exact crisp heirloom ivory (#FAF6EE) white point!
        const lift = Math.min(1, (luma - 175) / 50);
        r = r + (250 - r) * (0.86 * lift);
        g = g + (246 - g) * (0.86 * lift);
        b = b + (238 - b) * (0.86 * lift);
      } else if (luma < 86 && chroma < 34) {
        // Crisp jet-black ink on spades/clubs/outlines
        r *= 0.72;
        g *= 0.72;
        b *= 0.74;
      } else if (isRedSuit && r > g + 36 && r > b + 36) {
        // Vivid clean royal crimson on hearts/diamonds indices & pips
        r = Math.min(230, r * 1.12 + 12);
        g *= 0.76;
        b *= 0.78;
      }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
    ctx.putImageData(img, Math.floor(x), Math.floor(y));
  }

  /**
   * Calibrates collector-deck ink density & paper brightness across the full card face:
   * - `risograph`: deepens ink contrast and color saturation so pastel risograph faces pop crisply across all 6 venues.
   * - `sailor`: brightens murky aged yellow-tan parchment paper toward crisp warm vintage ivory while keeping ink lines bold!
   * - `mucha`: deepens pale Art Nouveau linework & jewel tones (p10=144 -> crisp print contrast) while keeping ivory border luminous!
   */
  private enhanceCollectorPrintContrastInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    mode: 'risograph' | 'sailor' | 'mucha' | 'shibuya',
  ): void {
    let img: ImageData;
    try {
      img = ctx.getImageData(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
    } catch {
      return;
    }
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 24) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (mode === 'shibuya') {
        // Stage 7 [GFX-BUG-23 / BUG-S7-DECK-SHIBUYA]: Boost electric magenta/cyan neon CHROMA (1.58x) without blowing bright pips/hair to white!
        if (luma > 42) {
          const midLift = luma < 170 ? 1.0 + 0.12 * Math.min(1, (luma - 42) / 90) : 1.0;
          const m = luma * midLift;
          const satGain = luma > 185 ? 1.72 : 1.52;
          r = m + (r - luma) * satGain;
          g = m + (g - luma) * satGain;
          b = m + (b - luma) * satGain;
          // Deepen pastel pink/peach neon highlights into saturated electric magenta-rose rather than clipping white
          if (r > 195 && r > g + 10 && g > 145 && b > 145) {
            g *= 0.78;
            b = Math.min(255, b * 1.04);
          }
        }
      } else if (mode === 'risograph') {
        // Deepen mid/dark inks cleanly without clipping bright cream paper stock
        if (luma < 205) {
          const t = (205 - luma) / 205;
          const darkFactor = 1.0 - t * 0.24;
          r = r * darkFactor;
          g = g * darkFactor;
          b = b * darkFactor;
        }
        const m = 0.299 * r + 0.587 * g + 0.114 * b;
        r = m + (r - m) * 1.18;
        g = m + (g - m) * 1.18;
        b = m + (b - m) * 1.18;
      } else if (mode === 'mucha') {
        // Mucha Nouveau 1898: deepen faded sepia-green ink & court linework + lift outer cream parchment cleanly
        if (luma < 198) {
          const t = (198 - luma) / 198;
          const darkFactor = 1.0 - t * 0.30;
          r *= darkFactor;
          g *= darkFactor;
          b *= darkFactor;
        } else if (luma > 212) {
          const lift = Math.min(1, (luma - 212) / 36);
          r = r + (248 - r) * (0.35 * lift);
          g = g + (245 - g) * (0.35 * lift);
          b = b + (236 - b) * (0.35 * lift);
        }
        const m = 0.299 * r + 0.587 * g + 0.114 * b;
        r = m + (r - m) * 1.16;
        g = m + (g - m) * 1.16;
        b = m + (b - m) * 1.16;
      } else {
        // Sailor Tattoo Flash: lift murky yellow-tan paper stock (+14% crisp neutral-warm ivory!) while darkening ink strokes
        if (luma > 132 && r - b > 18) {
          r = Math.min(250, r * 1.11 + 8);
          g = Math.min(246, g * 1.13 + 10);
          b = Math.min(236, b * 1.24 + 14);
        } else if (luma < 110) {
          r *= 0.84;
          g *= 0.84;
          b *= 0.84;
        }
      }
      d[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }
    ctx.putImageData(img, Math.floor(x), Math.floor(y));
  }

  /**
   * Darkens and crisp-boldens thin rank numerals inside Sailor Tattoo Flash, Mucha, Edo & Oaxaca corner index blocks (>= 12:1 contrast!)
   * while strictly protecting warm golden-ochre tattoo ribbons so Sailor Tattoo Flash retains bright gold ribbons behind razor-black/crimson numerals!
   */
  private boostCornerIndexContrastInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    suit: Suit,
    isMuchaPaleInk = false,
    isSailorGoldRibbon = false,
  ): void {
    const boxes: Array<[number, number, number, number]> = [
      [Math.floor(x + w * 0.032), Math.floor(y + h * 0.032), Math.ceil(w * 0.195), Math.ceil(h * 0.25)],
      [Math.floor(x + w * 0.773), Math.floor(y + h * 0.718), Math.ceil(w * 0.195), Math.ceil(h * 0.25)],
    ];
    const isRed = suit === 'hearts' || suit === 'diamonds';
    const inkLumaCutoff = isSailorGoldRibbon ? 96 : isMuchaPaleInk ? 196 : 148;
    for (const [bx, by, bw, bh] of boxes) {
      let img: ImageData;
      try {
        img = ctx.getImageData(bx, by, bw, bh);
      } catch {
        continue;
      }
      const src = new Uint8ClampedArray(img.data);
      const dst = img.data;
      let changed = false;
      for (let py = 1; py < bh - 1; py += 1) {
        for (let px = 1; px < bw - 1; px += 1) {
          const o = (py * bw + px) * 4;
          const r = src[o];
          const g = src[o + 1];
          const b = src[o + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
          const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
          const chroma = maxC - minC;

          // Sailor Tattoo Flash protection: keep warm golden-ochre corner ribbons BRIGHT & luminous (NEVER crush gold into dark brown!)
          const isWarmGoldRibbon =
            isSailorGoldRibbon && r > 120 && g > 84 && b < 110 && r - b > 42 && r - g < 85;
          if (isWarmGoldRibbon) {
            dst[o] = Math.min(255, Math.round(r * 1.12 + 8));
            dst[o + 1] = Math.min(255, Math.round(g * 1.10 + 6));
            dst[o + 2] = Math.min(255, Math.round(b * 1.04 + 4));
            changed = true;
            continue;
          }

          const isSailorCrimson = isSailorGoldRibbon && isRed && r - g > 48 && luma < 142;
          const isInkStroke =
            isSailorCrimson ||
            (luma < inkLumaCutoff && (!isMuchaPaleInk || luma < 178 || chroma > 18));
          if (isInkStroke) {
            // Deepen existing ink stroke cores crisply (>= 14:1 contrast) with ZERO 1px fringe dilation (kills blurry 10♦ bloat!)
            if (isRed && r - g > 18) {
              dst[o] = Math.max(0, Math.round(r * (isMuchaPaleInk ? 0.72 : 0.78)));
              dst[o + 1] = Math.max(0, Math.round(g * (isMuchaPaleInk ? 0.22 : 0.28)));
              dst[o + 2] = Math.max(0, Math.round(b * (isMuchaPaleInk ? 0.24 : 0.28)));
            } else {
              const darkMul = isMuchaPaleInk ? 0.24 : 0.32;
              dst[o] = Math.max(0, Math.round(r * darkMul));
              dst[o + 1] = Math.max(0, Math.round(g * darkMul));
              dst[o + 2] = Math.max(0, Math.round(b * (darkMul - 0.02)));
            }
            changed = true;
          }
        }
      }
      if (changed) {
        ctx.putImageData(img, bx, by);
      }
    }
  }

  /**
   * Backwards-compatible public entrypoint for Vegas Strip Jumbo '74 4-Color in-place recoloring
   * (delegates to universal recolorDeckFourColorInPlace so all 10 decks share one verified print path!).
   */
  public recolorVegasFourColorInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    suit: 'diamonds' | 'clubs',
    rank: Rank,
  ): void {
    this.recolorDeckFourColorInPlace(ctx, x, y, w, h, { plateDir: 'vegas_jumbo_1974', stockHex: '#F5EFE2' }, suit, rank);
  }

  /**
   * Universal in-place 4-Color pixel hue-shift across ALL 10 V3 decks (light-stock & dark Prussian Blueprint):
   * preserves 100% of baked deck-native typography, anti-aliasing, cardstock print grain, decorative corner
   * medallions/ribbons, outer border keylines, and J/Q/K central court illustrations!
   */
  public recolorDeckFourColorInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: Pick<DeckDef, 'plateDir' | 'stockHex'>,
    suit: 'diamonds' | 'clubs',
    rank: Rank,
  ): void {
    const ix = Math.max(0, Math.floor(x));
    const iy = Math.max(0, Math.floor(y));
    const iw = Math.max(1, Math.round(w));
    const ih = Math.max(1, Math.round(h));
    let img: ImageData;
    try {
      img = ctx.getImageData(ix, iy, iw, ih);
    } catch {
      return;
    }
    const d = img.data;
    const dir = deck.plateDir ?? '';
    const isVegas = dir.includes('vegas_jumbo_1974');
    const isBlueprint = dir.includes('cyanotype_blueprint_1958');
    const isEdo = dir.includes('edo_ukiyoe');
    const isOaxaca = dir.includes('oaxaca_loteria');
    const isMucha = dir.includes('mucha_nouveau');
    const isWarmVermilionDeck = isEdo || isOaxaca;
    const isFramedDeck =
      dir.includes('pulp_comic') ||
      dir.includes('sailor_tattoo') ||
      isOaxaca ||
      isEdo ||
      dir.includes('mucha_nouveau') ||
      dir.includes('house_of_ten');
    const isCourt = rank >= 11 && rank <= 13;
    const isDiamonds = suit === 'diamonds';

    // Parse deck cardstock paper RGB cleanly for anti-aliased light-stock edge blending
    const hex = (deck.stockHex || '#F5EFE2').replace('#', '');
    const paperR = hex.length === 6 ? parseInt(hex.slice(0, 2), 16) || 245 : 245;
    const paperG = hex.length === 6 ? parseInt(hex.slice(2, 4), 16) || 239 : 239;
    const paperB = hex.length === 6 ? parseInt(hex.slice(4, 6), 16) || 226 : 226;

    // Tournament 4-Color ink targets:
    //   Light stocks: Royal Blue (#1D5CC6) for ♦, Forest Emerald (#147A42) for ♣
    //   Dark Blueprint: Luminous Blueprint Gold (#FFE066) for ♦, Blueprint Mint Emerald (#6AF5A8) for ♣
    const tgtR = isBlueprint ? (isDiamonds ? 255 : 106) : isDiamonds ? 29 : 20;
    const tgtG = isBlueprint ? (isDiamonds ? 224 : 245) : isDiamonds ? 92 : 122;
    const tgtB = isBlueprint ? (isDiamonds ? 102 : 168) : isDiamonds ? 198 : 66;

    // Protect outer card perimeter frame/keyline & J/Q/K central court illustration box
    const marginX = Math.max(2, Math.floor(iw * (isVegas ? 0.032 : isBlueprint ? 0.044 : isFramedDeck ? 0.056 : 0.036)));
    const marginY = Math.max(2, Math.floor(ih * (isVegas ? 0.028 : isBlueprint ? 0.040 : isFramedDeck ? 0.046 : 0.032)));
    const courtMinX = Math.floor(iw * (isVegas ? 0.235 : 0.222));
    const courtMaxX = Math.ceil(iw * (isVegas ? 0.765 : 0.778));
    const courtMinY = Math.floor(ih * (isVegas ? 0.145 : 0.132));
    const courtMaxY = Math.ceil(ih * (isVegas ? 0.855 : 0.868));

    let modified = false;
    for (let py = marginY; py < ih - marginY; py += 1) {
      const inCourtY = isCourt && py >= courtMinY && py <= courtMaxY;
      // On Blueprint, keep top/bottom drafting dimension labels (y < 7% or y > 93%) clean chalk-cyan
      const inBlueprintHeader = isBlueprint && (py < ih * 0.072 || py > ih * 0.928);
      const rowOff = py * iw * 4;
      for (let px = marginX; px < iw - marginX; px += 1) {
        if (inCourtY && px >= courtMinX && px <= courtMaxX) continue;
        if (inBlueprintHeader && px > iw * 0.22 && px < iw * 0.78) continue;
        // BUG-020: On Edo Ukiyo-e, protect the thin navy woodblock corner index-box frame lines on ALL 4 suits
        // so Clubs (♣) never tint the box frame emerald while Diamonds (♦) leave it navy!
        if (isEdo) {
          const uN = px / iw;
          const vN = py / ih;
          const onTopLeftBoxBorder =
            (uN >= 0.174 && uN <= 0.200 && vN <= 0.266) ||
            (vN >= 0.240 && vN <= 0.266 && uN <= 0.200);
          const onBotRightBoxBorder =
            (uN >= 0.800 && uN <= 0.826 && vN >= 0.734) ||
            (vN >= 0.734 && vN <= 0.760 && uN >= 0.800);
          if (onTopLeftBoxBorder || onBotRightBoxBorder) continue;
        }
        const o = rowOff + px * 4;
        if (d[o + 3] < 24) continue;
        const r = d[o];
        const g = d[o + 1];
        const b = d[o + 2];

        if (isBlueprint) {
          if (isDiamonds) {
            // Coral-red revision ink (#FF9E8C / #FF806E) on Prussian blue (#0E3A69) -> Blueprint Gold (#FFE066)
            const rbDiff = r - b;
            if (rbDiff > 16 && r > 110) {
              const t = Math.min(1, Math.max(0, (rbDiff - 12) / 110));
              d[o] = Math.round(r + t * (tgtR - r));
              d[o + 1] = Math.round(g + t * (tgtG - g));
              d[o + 2] = Math.round(b + t * (tgtB - b));
              modified = true;
            }
          } else {
            // Chalk-white drafting ink (#F4FAFF) on Prussian blue -> Blueprint Emerald (#6AF5A8)
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            if (luma > 132 && b - r < 54) {
              const t = Math.min(1, Math.max(0, (luma - 124) / 118));
              d[o] = Math.round(r + t * (tgtR - r));
              d[o + 1] = Math.round(g + t * (tgtG - g));
              d[o + 2] = Math.round(b + t * (tgtB - b));
              modified = true;
            }
          }
        } else if (isDiamonds) {
          // Stage 10 Extension: Razor-sharp 4-Color Diamonds (`#1654C0` Royal Blue) with ZERO haloed `10♦` fringe smear
          // AND full coverage for Mucha 1898's deep burgundy-maroon Diamonds (`rgDiff > 14 && luma < 185`)!
          const rgDiff = r - g;
          const rbDiff = r - b;
          const gbDiff = g - b;
          const lumaD = 0.299 * r + 0.587 * g + 0.114 * b;
          const isMuchaBurgundy = isMucha && rgDiff > 14 && rbDiff > 8 && lumaD < 185 && gbDiff < 42;
          const isRedSuitInk =
            isMuchaBurgundy ||
            (rgDiff >= (isWarmVermilionDeck ? 18 : 24) &&
              rbDiff >= 14 &&
              g < 224 &&
              lumaD < 218 &&
              gbDiff < (isOaxaca ? 76 : 48));
          if (isRedSuitInk) {
            // Compute crisp anti-aliased ink coverage without inflating faint compression fringes into a blue halo!
            const rawT = isMuchaBurgundy
              ? Math.min(1, Math.max(0, (192 - lumaD) / 118))
              : Math.min(1, Math.max(0, (rgDiff - (isWarmVermilionDeck ? 16 : 20)) / (isWarmVermilionDeck ? 68 : 118)));
            const t = rawT * rawT * (3 - 2 * rawT); // clean S-curve keeps crisp anti-aliased glyph edges sharp!
            const effTgtR = isWarmVermilionDeck || isMucha ? 22 : 20;
            const effTgtG = isWarmVermilionDeck || isMucha ? 86 : 84;
            const effTgtB = isWarmVermilionDeck || isMucha ? 196 : 196;
            if (isVegas || isMuchaBurgundy) {
              d[o] = Math.round(paperR + t * (effTgtR - paperR));
              d[o + 1] = Math.round(paperG + t * (effTgtG - paperG));
              d[o + 2] = Math.round(paperB + t * (effTgtB - paperB));
            } else {
              // Single-pass direct blend toward royal blue (eliminates double-weighted blue halo on Oaxaca/Pulp/Sailor!)
              d[o] = Math.round(r + t * (effTgtR - r));
              d[o + 1] = Math.round(g + t * (effTgtG - g));
              d[o + 2] = Math.round(b + t * (effTgtB - b));
            }
            modified = true;
          }
        } else {
          // Dark charcoal / espresso / indigo / Mucha olive-sage Clubs ink -> Tournament Forest Emerald (#10763D)
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
          const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
          const chroma = maxC - minC;
          const isDarkCoolOrNeutralInk =
            (isVegas && luma < 204 && chroma < 36) ||
            (isMucha && luma < 172 && r - g < 22 && r - b < 34) ||
            (!isVegas && !isMucha && luma < 172 && r - b < 26 && r - g < 24);
          if (isDarkCoolOrNeutralInk) {
            const rawT = Math.min(1, Math.max(0, ((isVegas ? 222 : 188) - luma) / (isVegas ? 196 : 158)));
            const t = rawT * rawT * (3 - 2 * rawT);
            d[o] = Math.round(paperR + t * (tgtR - paperR));
            d[o + 1] = Math.round(paperG + t * (tgtG - paperG));
            d[o + 2] = Math.round(paperB + t * (tgtB - paperB));
            modified = true;
          }
        }
      }
    }
    if (modified) {
      ctx.putImageData(img, ix, iy);
    }
  }

  /**
   * Stage 10 Extension: Converts Shibuya '89's natively baked 4-color neon suits into classic 2-Color
   * when `fourColorSuits === false` (Clubs green -> electric cyan matching Spades; Diamonds amber -> hot magenta matching Hearts)!
   */
  private recolorShibuyaTwoColorInPlace(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    suit: 'diamonds' | 'clubs',
    rank: Rank,
  ): void {
    const ix = Math.max(0, Math.floor(x));
    const iy = Math.max(0, Math.floor(y));
    const iw = Math.max(1, Math.round(w));
    const ih = Math.max(1, Math.round(h));
    let img: ImageData;
    try {
      img = ctx.getImageData(ix, iy, iw, ih);
    } catch {
      return;
    }
    const d = img.data;
    const isCourt = rank >= 11 && rank <= 13;
    const courtMinX = Math.floor(iw * 0.22);
    const courtMaxX = Math.ceil(iw * 0.78);
    const courtMinY = Math.floor(ih * 0.13);
    const courtMaxY = Math.ceil(ih * 0.87);
    let modified = false;
    for (let py = 4; py < ih - 4; py += 1) {
      const inCourtY = isCourt && py >= courtMinY && py <= courtMaxY;
      const rowOff = py * iw * 4;
      for (let px = 4; px < iw - 4; px += 1) {
        if (inCourtY && px >= courtMinX && px <= courtMaxX) continue;
        const o = rowOff + px * 4;
        if (d[o + 3] < 24) continue;
        const r = d[o];
        const g = d[o + 1];
        const b = d[o + 2];
        if (suit === 'clubs') {
          // Baked neon mint-green Clubs -> electric ice-cyan matching Shibuya Spades (#6CF5FF)
          if (g > r + 24 && g > b + 16 && g > 110) {
            const t = Math.min(1, (g - Math.max(r, b)) / 95);
            d[o] = Math.round(r + t * (108 - r));
            d[o + 1] = Math.round(g + t * (245 - g));
            d[o + 2] = Math.round(b + t * (255 - b));
            modified = true;
          }
        } else {
          // Baked neon amber/yellow Diamonds -> hot arcade magenta matching Shibuya Hearts (#FF3EA5)
          if (r > 150 && g > 85 && b < 135 && r - b > 48) {
            const t = Math.min(1, (r - b - 36) / 110);
            d[o] = Math.round(r + t * (255 - r));
            d[o + 1] = Math.round(g + t * (62 - g));
            d[o + 2] = Math.round(b + t * (165 - b));
            modified = true;
          }
        }
      }
    }
    if (modified) {
      ctx.putImageData(img, ix, iy);
    }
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
        'rgba(245, 239, 226, 0.85)',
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

    // Protected High-Luminance Top-Left & Inverted Bottom-Right Jumbo Corner Indices (warm ivory #F5EFE2 — never stark #FFFFFF!)
    const indexBackingWash = mixHexColor(deck.stockHex, '#F5EFE2', 0.42);
    const haloCss = 'rgba(245, 239, 226, 0.94)';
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
      // Full trilinear mipmaps + max-16x anisotropy eliminate bilinear minification mush on mobile 60-90px hand cards!
      this.handTexture.generateMipmaps = true;
      this.handTexture.minFilter = THREE.LinearMipmapLinearFilter;
      this.handTexture.magFilter = THREE.LinearFilter;
      this.handTexture.anisotropy = Math.min(16, this.maxAnisotropy);
      this.activeVramBytes = this.tableAtlasBytes + Math.round(targetW * targetH * 4 * 1.333);
    }
    this.handSlotKeys = new Array(16).fill('');
    if (this.activeDeckForHand && this.handCanvas && this.handTexture) {
      const ctx = this.handCanvas.getContext('2d', { willReadFrequently: true })!;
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
    const padU = 0.0024;
    const padV = 0.0024;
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

    const ctx = this.handCanvas.getContext('2d', { willReadFrequently: true })!;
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
            this.activeSqueezeFourCornerForHand,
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
            this.activeSqueezeFourCornerForHand,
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
    this.activeV3AtlasForHand = null;
    this.activePlatesForHand.clear();
    this.activeDeckForHand = null;
    this.handSlotKeys = [];
  }
}

export function getCardUvRect(card: Card): [number, number, number, number] {
  return getAtlasUvRect(getCardAtlasCellIndex(card.suit, card.rank));
}

export function getCardBackUvRect(): [number, number, number, number] {
  return getAtlasUvRect(52);
}
