import * as THREE from 'three';
import { getDeckDef, getRankShortLabel, resolveDeckId } from '../../core/catalog';
import type { CanonicalDeckId, Card, DeckDef, DeckId, QualityTier, Rank, Suit } from '../../core/types';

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

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawSuitVectorPath(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  const r = size * 0.5;
  ctx.beginPath();

  if (suit === 'hearts') {
    ctx.moveTo(0, r * 0.88);
    ctx.bezierCurveTo(-r * 1.06, r * 0.16, -r * 0.98, -r * 0.84, -r * 0.46, -r * 0.84);
    ctx.bezierCurveTo(-r * 0.14, -r * 0.84, 0, -r * 0.52, 0, -r * 0.36);
    ctx.bezierCurveTo(0, -r * 0.52, r * 0.14, -r * 0.84, r * 0.46, -r * 0.84);
    ctx.bezierCurveTo(r * 0.98, -r * 0.84, r * 1.06, r * 0.16, 0, r * 0.88);
  } else if (suit === 'diamonds') {
    ctx.moveTo(0, -r * 0.96);
    ctx.quadraticCurveTo(r * 0.36, -r * 0.34, r * 0.80, 0);
    ctx.quadraticCurveTo(r * 0.36, r * 0.34, 0, r * 0.96);
    ctx.quadraticCurveTo(-r * 0.36, r * 0.34, -r * 0.80, 0);
    ctx.quadraticCurveTo(-r * 0.36, -r * 0.34, 0, -r * 0.96);
  } else if (suit === 'spades') {
    ctx.moveTo(0, -r * 0.94);
    ctx.bezierCurveTo(r * 0.98, -r * 0.14, r * 0.94, r * 0.56, r * 0.42, r * 0.56);
    ctx.bezierCurveTo(r * 0.22, r * 0.56, r * 0.10, r * 0.42, r * 0.07, r * 0.32);
    ctx.lineTo(r * 0.26, r * 0.92);
    ctx.lineTo(-r * 0.26, r * 0.92);
    ctx.lineTo(-r * 0.07, r * 0.32);
    ctx.bezierCurveTo(-r * 0.10, r * 0.42, -r * 0.22, r * 0.56, -r * 0.42, r * 0.56);
    ctx.bezierCurveTo(-r * 0.94, r * 0.56, -r * 0.98, -r * 0.14, 0, -r * 0.94);
  } else {
    // High-separation 3-orb trefoil Club + flared pedestal
    const orbR = r * 0.37;
    ctx.arc(0, -r * 0.44, orbR, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.42 + orbR, r * 0.12);
    ctx.arc(-r * 0.42, r * 0.12, orbR, 0, Math.PI * 2);
    ctx.moveTo(r * 0.42 + orbR, r * 0.12);
    ctx.arc(r * 0.42, r * 0.12, orbR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.09, r * 0.05);
    ctx.lineTo(r * 0.09, r * 0.05);
    ctx.lineTo(r * 0.27, r * 0.92);
    ctx.lineTo(-r * 0.27, r * 0.92);
    ctx.closePath();
  }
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

function getSuitInkColor(deck: DeckDef, suit: Suit): string {
  if (deck.fourColor) {
    if (suit === 'hearts') return deck.redInkHex;
    if (suit === 'diamonds') return deck.diamondInkHex ?? '#0F4AA6';
    if (suit === 'clubs') return deck.clubInkHex ?? '#0A6234';
    return deck.blackInkHex;
  }
  return suit === 'hearts' || suit === 'diamonds' ? deck.redInkHex : deck.blackInkHex;
}

export class CardAtlasComposer {
  private readonly maxAnisotropy: number;
  private activeTexture: THREE.CanvasTexture | null = null;
  private activeKey = '';
  private activeVramBytes = 0;
  private inflightKey = '';
  private inflightPromise: Promise<THREE.CanvasTexture> | null = null;

  // Dedicated 4x4 (16-slot) 384x540 texels/card Foreground Hand Hi-DPI Atlas (12.66 MB linear, 0 mipmap bloat!)
  private static readonly HAND_COLS = 4;
  private static readonly HAND_ROWS = 4;
  private static readonly HAND_CELL_W = 384;
  private static readonly HAND_CELL_H = 540;
  private handCanvas: HTMLCanvasElement | null = null;
  private handTexture: THREE.CanvasTexture | null = null;
  private handSlotKeys: string[] = [];
  private activeDeckForHand: DeckDef | null = null;
  private activePlatesForHand = new Map<string, HTMLImageElement | null>();
  private activeJumboForHand = true;
  private activeTrimForHand?: string;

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
    options: {
      jumboIndex: boolean;
      qualityTier: QualityTier;
      customBackDataUrl?: string;
      equippedTrimId?: string;
    },
  ): Promise<THREE.CanvasTexture> {
    const canonicalId: CanonicalDeckId = resolveDeckId(deckId);
    const deck = getDeckDef(canonicalId);
    // 2-Tier Atlas Architecture:
    // - Table Atlas: 288x403 on desktop 'high', 176x246 on mobile 'balanced' (12.9 MB mipmapped) for Pond, Rivals & 0.8x Melds
    // - Foreground Hand Atlas: dedicated 4x4 @ 384x540 texels/card (12.7 MB linear) so player hand is razor-sharp >= 384x540 on DPR-2 mobile within <= 42 MB total VRAM!
    const cellW = options.qualityTier === 'high' ? 224 : 152;
    const cellH = Math.round(cellW * 1.4);

    const cacheKey = `${canonicalId}|${cellW}|${options.jumboIndex}|${options.equippedTrimId ?? ''}|${
      canonicalId === 'custom_photo' ? (options.customBackDataUrl?.slice(0, 48) ?? 'none') : ''
    }`;
    if (this.activeTexture && this.activeKey === cacheKey) {
      return this.activeTexture;
    }
    if (this.inflightPromise && this.inflightKey === cacheKey) {
      return this.inflightPromise;
    }

    const job = (async (): Promise<THREE.CanvasTexture> => {
      const plateDir = deck.plateDir ?? './art/decks/hoyle_heritage';
      const plateJobs: Array<Promise<[string, HTMLImageElement | null]>> = [];

      const rankNames: Array<[Rank, string]> = [
        [11, 'jack'],
        [12, 'queen'],
        [13, 'king'],
        [14, 'ace'],
      ];
      for (const [rk, rName] of rankNames) {
        for (const suit of SUIT_ORDER) {
          const key = `${suit}-${rk}`;
          plateJobs.push(
            loadHtmlImage(`${plateDir}/${rName}_${suit}.webp`).then((img) => [key, img]),
          );
        }
      }

      const backUrl =
        canonicalId === 'custom_photo' && options.customBackDataUrl
          ? options.customBackDataUrl
          : `${plateDir}/back.webp`;
      plateJobs.push(loadHtmlImage(backUrl).then((img) => ['back', img]));

      const loadedEntries = await Promise.all(plateJobs);
      const plates = new Map<string, HTMLImageElement | null>(loadedEntries);

      const canvas = document.createElement('canvas');
      canvas.width = cellW * ATLAS_COLS;
      canvas.height = cellH * ATLAS_ROWS;
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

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
      this.activePlatesForHand = plates;
      this.activeJumboForHand = options.jumboIndex;
      this.activeTrimForHand = options.equippedTrimId;
      this.ensureHandHiDpiCanvasAndBack();
      // RGBA8 + 1.33x mipmap pyramid + 384x540 Hand Atlas
      const handBytes =
        this.handCanvas ? this.handCanvas.width * this.handCanvas.height * 4 : 0;
      this.activeVramBytes = Math.round(canvas.width * canvas.height * 4 * 1.333) + handBytes;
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

  private drawStockBackground(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    deck: DeckDef,
    equippedTrimId?: string,
  ): void {
    const grad = ctx.createRadialGradient(
      x + w * 0.5,
      y + h * 0.5,
      w * 0.12,
      x + w * 0.5,
      y + h * 0.5,
      h * 0.72,
    );
    grad.addColorStop(0, deck.stockHex);
    grad.addColorStop(1, deck.stockEdgeHex);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Subtle cotton-linen paper weave lines
    ctx.strokeStyle = 'rgba(70, 52, 32, 0.045)';
    ctx.lineWidth = 1;
    for (let ly = y + 6; ly < y + h; ly += 8) {
      ctx.beginPath();
      ctx.moveTo(x, ly);
      ctx.lineTo(x + w, ly);
      ctx.stroke();
    }

    if (equippedTrimId) {
      ctx.strokeStyle =
        equippedTrimId === 'trim_reef_pearl'
          ? 'rgba(130, 212, 208, 0.68)'
          : equippedTrimId === 'trim_emerald_club'
            ? 'rgba(38, 128, 82, 0.72)'
            : 'rgba(212, 168, 71, 0.68)';
      ctx.lineWidth = Math.max(2, w * 0.014);
      ctx.strokeRect(x + w * 0.025, y + h * 0.018, w * 0.95, h * 0.964);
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
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    this.drawStockBackground(ctx, x, y, w, h, deck, equippedTrimId);

    const ink = getSuitInkColor(deck, suit);
    // Protected 22% corner index gutter! Center art/pip frame sits cleanly inside [22.5%..77.5%] horizontally or framed nicely
    const frameX = x + w * 0.215;
    const frameY = y + h * 0.135;
    const frameW = w * 0.57;
    const frameH = h * 0.73;

    if (rank >= 11 && plate) {
      // Bespoke court or Ace illustration cleanly framed inside gold/ink rule — NEVER intruding into corner index gutter!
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
    } else if (rank === 14) {
      drawSuitVectorPath(ctx, suit, x + w * 0.5, y + h * 0.5, w * 0.36, ink);
    } else {
      // Uncluttered high-legibility 2..10 vector pip field
      ctx.strokeStyle = `${deck.foilHex}66`;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(frameX, frameY, frameW, frameH);

      const layout = PIP_LAYOUTS[rank] ?? [];
      const pipSize = w * 0.155;
      for (const [px, py, inverted] of layout) {
        const cx = x + w * 0.5 + px * (frameW * 0.52);
        const cy = y + h * 0.5 + py * (frameH * 0.43);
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
    const drawCornerIndex = () => {
      const gutterCx = w * 0.112;
      const rankFontPx = Math.round(h * (jumboIndex ? 0.152 : 0.132));
      const rankLabel = getRankShortLabel(rank);
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${rankFontPx}px Georgia, "Times New Roman", serif`;

      if (rankLabel === '10') {
        // Tightened tabular "10" ligature so it never clips into the center border!
        ctx.save();
        ctx.translate(gutterCx, h * 0.036);
        ctx.scale(0.82, 1.0);
        ctx.fillText('10', 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(rankLabel, gutterCx, h * 0.036);
      }

      const pipSize = h * (jumboIndex ? 0.098 : 0.086);
      drawSuitVectorPath(ctx, suit, gutterCx, h * 0.036 + rankFontPx * 1.18, pipSize, ink);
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

    // Enforce mandatory 5% warm stock outer border on all card backs so face-down stacks separate cleanly on dark tables!
    ctx.fillStyle = deck.stockHex;
    ctx.fillRect(x, y, w, h);

    const borderX = Math.round(w * 0.048);
    const borderY = Math.round(h * 0.036);
    if (backImg) {
      ctx.drawImage(backImg, x + borderX, y + borderY, w - borderX * 2, h - borderY * 2);
    } else {
      ctx.fillStyle = deck.primaryColor;
      ctx.fillRect(x + borderX, y + borderY, w - borderX * 2, h - borderY * 2);
    }

    ctx.strokeStyle =
      equippedTrimId === 'trim_reef_pearl'
        ? '#82D4D0'
        : equippedTrimId === 'trim_emerald_club'
          ? '#2E8B57'
          : deck.trimColor;
    ctx.lineWidth = Math.max(2, w * 0.012);
    ctx.strokeRect(x + borderX, y + borderY, w - borderX * 2, h - borderY * 2);
    ctx.restore();
  }

  private ensureHandHiDpiCanvasAndBack(): void {
    const cw = CardAtlasComposer.HAND_CELL_W;
    const ch = CardAtlasComposer.HAND_CELL_H;
    if (!this.handCanvas) {
      this.handCanvas = document.createElement('canvas');
      this.handCanvas.width = cw * CardAtlasComposer.HAND_COLS; // 1536
      this.handCanvas.height = ch * CardAtlasComposer.HAND_ROWS; // 2160
      this.handTexture = new THREE.CanvasTexture(this.handCanvas);
      this.handTexture.colorSpace = THREE.SRGBColorSpace;
      this.handTexture.generateMipmaps = false;
      this.handTexture.minFilter = THREE.LinearFilter;
      this.handTexture.magFilter = THREE.LinearFilter;
    }
    this.handSlotKeys = new Array(16).fill('');
    if (this.activeDeckForHand && this.handCanvas && this.handTexture) {
      const ctx = this.handCanvas.getContext('2d')!;
      // Slot 15 (bottom-right) permanently stores high-DPI Card Back for the foreground hand mesh
      const col = 15 % CardAtlasComposer.HAND_COLS;
      const row = Math.floor(15 / CardAtlasComposer.HAND_COLS);
      this.drawCardBackCell(
        ctx,
        col * cw,
        row * ch,
        cw,
        ch,
        this.activeDeckForHand,
        this.activePlatesForHand.get('back') ?? null,
        this.activeTrimForHand,
      );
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
    if (!this.handCanvas || !this.handTexture || !this.activeDeckForHand) return result;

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
    const cw = CardAtlasComposer.HAND_CELL_W;
    const ch = CardAtlasComposer.HAND_CELL_H;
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
        this.drawCardFaceCell(
          ctx,
          col * cw,
          row * ch,
          cw,
          ch,
          this.activeDeckForHand,
          c.suit,
          c.rank,
          this.activePlatesForHand.get(`${c.suit}-${c.rank}`) ?? null,
          this.activeJumboForHand,
          this.activeTrimForHand,
        );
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
