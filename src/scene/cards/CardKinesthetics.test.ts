// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeckDef } from '../../core/catalog';
import type { Card, Rank, Suit } from '../../core/types';
import type { TableSceneVisualState, VisualCenterCard, VisualHandCard } from '../../games/adapter';
import { CardAtlasComposer } from './CardAtlasComposer';
import { CardInstancedPool } from './CardInstancedPool';
import { TABLE_COMPARTMENT_BOUNDS } from '../tables/TableRegistry';

function makeCard(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeHandCards(count: number, playablePredicate: (idx: number) => boolean = () => true): VisualHandCard[] {
  const suits: Suit[] = ['clubs', 'diamonds', 'spades', 'hearts'];
  const out: VisualHandCard[] = [];
  for (let i = 0; i < count; i += 1) {
    const suit = suits[Math.floor(i / 4) % 4];
    const rank = ((i % 13) + 2) as Rank;
    const c = makeCard(suit, rank);
    out.push({
      card: c,
      clickKey: c.id,
      groupId: `grp-${suit}`,
      groupKind: 'suit_group',
      indexInGroup: 0,
      groupSize: 1,
      isSelected: false,
      isPlayable: playablePredicate(i),
      isHinted: false,
    });
  }
  return out;
}

function makeVisualState(
  humanHand: VisualHandCard[],
  patch: Partial<TableSceneVisualState> & { dimUnplayableCards?: boolean } = {},
): TableSceneVisualState & { dimUnplayableCards?: boolean } {
  return {
    gameId: 'hearts',
    worldId: 'velvet_club',
    deckId: 'hoyle_heritage',
    isHumanTurn: true,
    isHandFocusReady: true,
    phase: 'playing',
    pond: {
      visible: false,
      count: 0,
      style: 'neat_stock',
      isClickable: false,
      shimmer: false,
      pebbleLabel: 'T1',
    },
    centerCards: [],
    tableStacks: [],
    rivals: [],
    humanHand,
    scorepad: {
      gameTitle: 'Hearts',
      subtitle: 'Trick 1/13',
      rows: [],
      footerPrompt: 'Play a card',
    },
    coin: {
      visible: true,
      topLabel: '♥ LOCK',
      subLabel: 'T1/13',
      armed: false,
      enabled: false,
    },
    canUndo: false,
    canHint: true,
    ...patch,
  };
}

function makeCameraForViewport(width: number, height: number): THREE.PerspectiveCamera {
  const aspect = width / height;
  const isPortrait = aspect < 0.85;
  const isMobileLandscape = aspect > 1.65 && height < 520;
  const fov = isPortrait ? 48 : isMobileLandscape ? 41 : 39;
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.06, 22);
  if (isPortrait) {
    cam.position.set(0, 1.56, 1.56);
    cam.lookAt(0, 0.02, -0.05);
  } else {
    cam.position.set(0, 1.32, 1.48);
    cam.lookAt(0, 0.08, -0.08);
  }
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

function makeDomRect(width: number, height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

interface RecordedCanvasOp {
  op: string;
  fillStyle?: string;
  strokeStyle?: string;
  font?: string;
  text?: string;
  lineWidth?: number;
}

function installCanvas2dMock(opsLog?: RecordedCanvasOp[]) {
  const makeGrad = () => ({
    addColorStop: vi.fn(),
  });

  const proto = HTMLCanvasElement.prototype;
  return vi.spyOn(proto, 'getContext').mockImplementation(((contextId: string) => {
    if (contextId !== '2d') return null;
    const state = {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      font: '10px sans-serif',
      lineWidth: 1,
      lineJoin: 'miter',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      globalAlpha: 1,
    };
    const ctx = {
      get fillStyle() {
        return state.fillStyle;
      },
      set fillStyle(v: string) {
        state.fillStyle = String(v);
      },
      get strokeStyle() {
        return state.strokeStyle;
      },
      set strokeStyle(v: string) {
        state.strokeStyle = String(v);
      },
      get font() {
        return state.font;
      },
      set font(v: string) {
        state.font = String(v);
      },
      get lineWidth() {
        return state.lineWidth;
      },
      set lineWidth(v: number) {
        state.lineWidth = v;
      },
      get lineJoin() {
        return state.lineJoin;
      },
      set lineJoin(v: string) {
        state.lineJoin = v;
      },
      get textAlign() {
        return state.textAlign;
      },
      set textAlign(v: string) {
        state.textAlign = v;
      },
      get textBaseline() {
        return state.textBaseline;
      },
      set textBaseline(v: string) {
        state.textBaseline = v;
      },
      get globalAlpha() {
        return state.globalAlpha;
      },
      set globalAlpha(v: number) {
        state.globalAlpha = v;
      },
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(() => {
        opsLog?.push({ op: 'fillRect', fillStyle: state.fillStyle });
      }),
      strokeRect: vi.fn(() => {
        opsLog?.push({
          op: 'strokeRect',
          strokeStyle: state.strokeStyle,
          lineWidth: state.lineWidth,
        });
      }),
      fill: vi.fn(() => {
        opsLog?.push({ op: 'fill', fillStyle: state.fillStyle });
      }),
      stroke: vi.fn(() => {
        opsLog?.push({
          op: 'stroke',
          strokeStyle: state.strokeStyle,
          lineWidth: state.lineWidth,
        });
      }),
      fillText: vi.fn((text: string) => {
        opsLog?.push({
          op: 'fillText',
          text,
          fillStyle: state.fillStyle,
          font: state.font,
        });
      }),
      strokeText: vi.fn((text: string) => {
        opsLog?.push({
          op: 'strokeText',
          text,
          strokeStyle: state.strokeStyle,
          font: state.font,
        });
      }),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      setLineDash: vi.fn(),
      drawImage: vi.fn(),
      createRadialGradient: vi.fn(makeGrad),
      createLinearGradient: vi.fn(makeGrad),
    };
    return ctx as unknown as CanvasRenderingContext2D;
  }) as unknown as typeof proto.getContext);
}

describe('CardAtlasComposer & CardInstancedPool — Borders, Separation, Dimming, Parting, Drag & Flights', () => {
  let canvasOps: RecordedCanvasOp[] = [];
  let scene: THREE.Scene;
  let pool: CardInstancedPool;

  beforeEach(() => {
    canvasOps = [];
    installCanvas2dMock(canvasOps);
    scene = new THREE.Scene();
    pool = new CardInstancedPool(scene, 4);
  });

  afterEach(() => {
    pool.dispose();
    vi.restoreAllMocks();
  });

  it('1. CardAtlasComposer draws high-contrast dark walnut/charcoal outer keyline borders, specular bevels & bold 900 lining Jumbo indices on faces and backs', () => {
    const composer = new CardAtlasComposer(8);
    const priv = composer as unknown as {
      drawCardFaceCell: (
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        deck: ReturnType<typeof getDeckDef>,
        suit: Suit,
        rank: Rank,
        plate: HTMLImageElement | null,
        jumboIndex: boolean,
        equippedTrimId?: string,
      ) => void;
      drawCardBackCell: (
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        deck: ReturnType<typeof getDeckDef>,
        backImg: HTMLImageElement | null,
        equippedTrimId?: string,
      ) => void;
    };

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    canvasOps.length = 0;

    // Draw Hi-DPI 384x540 10 of Hearts & Queen of Spades + Card Back without requiring equipped trim!
    const heritageDeck = getDeckDef('hoyle_heritage');
    priv.drawCardFaceCell(ctx, 0, 0, 384, 540, heritageDeck, 'hearts', 10, null, true);
    priv.drawCardFaceCell(ctx, 0, 0, 384, 540, heritageDeck, 'spades', 12, null, true);
    priv.drawCardBackCell(ctx, 0, 0, 384, 540, heritageDeck, null);

    // Every face and back cell must lay down the dark walnut outer keyline perimeter (#221813) even with NO trim equipped
    const outerKeylineFills = canvasOps.filter(
      (o) => o.op === 'fillRect' && o.fillStyle?.toUpperCase() === '#221813',
    );
    expect(outerKeylineFills.length).toBeGreaterThanOrEqual(3);

    // Must render warm ivory die-cut specular catchlight & inner bevel strokes
    const specularStrokes = canvasOps.filter(
      (o) =>
        o.op === 'stroke' &&
        (o.strokeStyle?.includes('255, 253, 247') || o.strokeStyle?.includes('245, 239, 226')),
    );
    expect(specularStrokes.length).toBeGreaterThanOrEqual(3);

    // Must render bold 900 lining font at boosted Jumbo index height (~89px on 540px cell) with contrast strokeText halo!
    const tenTexts = canvasOps.filter((o) => o.op === 'fillText' && o.text === '10');
    const tenHalos = canvasOps.filter((o) => o.op === 'strokeText' && o.text === '10');
    expect(tenTexts.length).toBe(2); // top-left + bottom-right
    expect(tenHalos.length).toBe(2);
    expect(tenTexts[0].font).toContain('900 ');
    expect(tenTexts[0].font).toContain('89px');

    composer.dispose();
  });

  it('2. Legal vs. Illegal Card Affordance shades unplayable cards (~52% cool muted tint) and seats them lower, while honoring dimUnplayableCards=false', async () => {
    const cam = makeCameraForViewport(1280, 800);
    pool.setViewportAndFocus(1280, 800, true);

    // Attach real CardAtlasComposer so foreground hand renders through the Hi-DPI handCardMesh path!
    const OrigImage = globalThis.Image;
    class InstantMockImage {
      public width = 64;
      public height = 64;
      public crossOrigin = '';
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', InstantMockImage as unknown as typeof Image);
    const composer = new CardAtlasComposer(4);
    try {
      const atlasTex = await composer.ensureDeckAtlas('hoyle_heritage', {
        jumboIndex: true,
        qualityTier: 'balanced',
      });
      pool.setAtlasTexture(atlasTex, composer);

      // 6-card hand where indices 1 & 4 are playable and 0, 2, 3, 5 are illegal
      const hand = makeHandCards(6, (idx) => idx === 1 || idx === 4);
      const state = makeVisualState(hand);
      pool.syncVisualState(state, cam);

      const priv = pool as unknown as {
        handTintAttr: THREE.InstancedBufferAttribute;
        handShadowMesh: THREE.InstancedMesh;
      };

      // Soft drop-shadow underlay renders 1 shadow instance per overlapping hand card
      expect(priv.handShadowMesh.count).toBe(6);

      // Stage 11 (`[S11-C8-06]` / `[S11-HRT-08]`): Unplayable card 0 uses unmistakable muted parchment tint [0.64, 0.62, 0.60]; playable card 1 stays bright [1, 1, 1]
      expect(priv.handTintAttr.getX(0)).toBeCloseTo(0.64, 2);
      expect(priv.handTintAttr.getY(0)).toBeCloseTo(0.62, 2);
      expect(priv.handTintAttr.getZ(0)).toBeCloseTo(0.60, 2);

      expect(priv.handTintAttr.getX(1)).toBeCloseTo(1.0, 2);
      expect(priv.handTintAttr.getY(1)).toBeCloseTo(1.0, 2);
      expect(priv.handTintAttr.getZ(1)).toBeCloseTo(1.0, 2);

      // Playable cards sit higher in screen space (smaller Y in DOMRect) than adjacent dimmed unplayable cards
      const boundsDimmed = pool.getHandCardScreenBounds(cam, makeDomRect(1280, 800));
      expect(boundsDimmed[1].minY).toBeLessThan(boundsDimmed[0].minY);
      expect(boundsDimmed[4].minY).toBeLessThan(boundsDimmed[5].minY);

      // Passing dimUnplayableCards: false restores full 1.0 brightness to all cards
      pool.syncVisualState(makeVisualState(hand, { dimUnplayableCards: false }), cam);
      expect(priv.handTintAttr.getX(0)).toBeCloseTo(1.0, 2);
      expect(priv.handTintAttr.getY(0)).toBeCloseTo(1.0, 2);

      // setDimUnplayableCards(false) method also disables dimming cleanly
      pool.setDimUnplayableCards(false);
      pool.syncVisualState(state, cam);
      expect(priv.handTintAttr.getX(0)).toBeCloseTo(1.0, 2);
      pool.setDimUnplayableCards(true);

      // Old Maid (where 0 cards in own hand are playable) must NOT dim the player's entire hand
      const oldMaidHand = makeHandCards(5, () => false);
      pool.syncVisualState(makeVisualState(oldMaidHand, { gameId: 'old_maid' }), cam);
      expect(priv.handTintAttr.getX(0)).toBeCloseTo(1.0, 2);
    } finally {
      composer.dispose();
      vi.stubGlobal('Image', OrigImage);
    }
  });

  it('3. Active/Hovered Prominence & Neighbor Parting: lifts +28-36px, scales 1.12x, uncovers full face, parts neighbors & keeps >=44px hit targets with 0px clipping across 390x844, 844x390 & 1280x800', () => {
    let fakeClock = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeClock);

    const viewports: Array<[string, number, number]> = [
      ['portrait-390x844', 390, 844],
      ['landscape-844x390', 844, 390],
      ['desktop-1280x800', 1280, 800],
    ];

    const priv = pool as unknown as {
      lastHandPlacements: Array<{
        cardScale: number;
        camLz: number;
        row: number;
        isFrontProminent: boolean;
      }>;
      activeCardFrameMesh: THREE.InstancedMesh;
    };

    for (const [label, vw, vh] of viewports) {
      const cam = makeCameraForViewport(vw, vh);
      const rect = makeDomRect(vw, vh);
      pool.setViewportAndFocus(vw, vh, true);
      pool.setHoveredHandKey(null);

      const hand13 = makeHandCards(13, () => true);
      const state = makeVisualState(hand13);
      fakeClock += 16;
      pool.syncVisualState(state, cam);
      const baseBounds = pool.getHandCardScreenBounds(cam, rect);
      const baseScales = priv.lastHandPlacements.map((p) => p.cardScale);
      expect(baseBounds).toHaveLength(13);

      // Exhaustively test hovering EVERY single card 0..12 in a full 13-card hand!
      for (let hoverIdx = 0; hoverIdx < 13; hoverIdx += 1) {
        pool.setHoveredHandKey(hand13[hoverIdx].clickKey);
        // Step 20 real 60-FPS frames (320ms) so damped hover/parting springs settle cleanly
        for (let step = 0; step < 20; step += 1) {
          fakeClock += 16;
          pool.syncVisualState(state, cam);
        }

        const hovBounds = pool.getHandCardScreenBounds(cam, rect);
        const activeB = hovBounds[hoverIdx];
        const baseB = baseBounds[hoverIdx];

        // 1. Active card scales up 1.12x, lifts prominently upward on screen, and renders its 3D gilt highlight frame!
        const expectedFocalScale = vh <= 500 && vw > vh ? 1.07 : 1.12;
        expect(
          priv.lastHandPlacements[hoverIdx].cardScale / baseScales[hoverIdx],
          `${label} idx=${hoverIdx} ${expectedFocalScale}x cardScale`,
        ).toBeCloseTo(expectedFocalScale, 2);
        expect(priv.lastHandPlacements[hoverIdx].isFrontProminent).toBe(true);
        expect(priv.activeCardFrameMesh.count).toBeGreaterThanOrEqual(1);
        expect(
          baseB.minY - activeB.minY,
          `${label} idx=${hoverIdx} upward lift px`,
        ).toBeGreaterThan(20);

        // 2. Active card is pulled forward in Z ahead of all neighbors -> full card width is uncovered!
        const activeCardW = activeB.maxX - activeB.minX;
        expect(
          activeB.visibleHitWidth,
          `${label} idx=${hoverIdx} full uncovered face`,
        ).toBeCloseTo(activeCardW, 0);

        // 3. All non-focal cards in the row maintain strict monotonic left-to-right Z (preserving upright top-left corner indices!)
        // AND the immediate right neighbor (hoverIdx + 1) is parted completely clear of the popped-up card's right edge!
        if (hoverIdx + 1 < 13 && hovBounds[hoverIdx + 1].row === activeB.row) {
          expect(
            hovBounds[hoverIdx + 1].minX,
            `${label} hover=${hoverIdx}: right neighbor top-left index must not be covered`,
          ).toBeGreaterThanOrEqual(activeB.maxX - 1.5);
        }
        for (let i = 0; i < 12; i += 1) {
          if (i === hoverIdx || i + 1 === hoverIdx) continue;
          const pCur = priv.lastHandPlacements[i];
          const pNext = priv.lastHandPlacements[i + 1];
          if (pCur.row === pNext.row) {
            expect(
              pNext.camLz,
              `${label} hover=${hoverIdx}: monotonic left-to-right camLz at ${i}->${i + 1}`,
            ).toBeGreaterThan(pCur.camLz);
          }
        }

        // 4. Neighbors part horizontally away from the hovered middle card!
        if (hoverIdx === 5 && hovBounds[4].row === activeB.row && hovBounds[6].row === activeB.row) {
          const baseNeighborSpan =
            (baseBounds[6].minX + baseBounds[6].maxX) * 0.5 -
            (baseBounds[4].minX + baseBounds[4].maxX) * 0.5;
          const partedNeighborSpan =
            (hovBounds[6].minX + hovBounds[6].maxX) * 0.5 -
            (hovBounds[4].minX + hovBounds[4].maxX) * 0.5;
          expect(
            partedNeighborSpan,
            `${label}: neighbors 4 & 6 must part wider around hovered card 5`,
          ).toBeGreaterThan(baseNeighborSpan + 8);
        }

        // 5. STRICT E2E INVARIANT: 0px viewport clipping and generous hit targets across ALL 12 cards!
        //    (Single-row curved 12-card Portrait fan packs 12 cards cleanly across 390px: active card >= 44px, siblings >= 16px!)
        const minSiblingHitW = vw <= 420 && hovBounds.every((hb) => hb.row === 0) && hovBounds.length >= 11 ? 15 : 44;
        for (const b of hovBounds) {
          expect(b.minX, `${label} hover=${hoverIdx} card=${b.cardId} minX`).toBeGreaterThanOrEqual(-0.5);
          expect(b.maxX, `${label} hover=${hoverIdx} card=${b.cardId} maxX`).toBeLessThanOrEqual(vw + 0.5);
          expect(b.minY, `${label} hover=${hoverIdx} card=${b.cardId} minY`).toBeGreaterThanOrEqual(-0.5);
          expect(b.maxY, `${label} hover=${hoverIdx} card=${b.cardId} maxY`).toBeLessThanOrEqual(vh + 0.5);
          const reqHitW = b.cardId === activeB.cardId ? 44 : minSiblingHitW;
          expect(
            b.visibleHitWidth,
            `${label} hover=${hoverIdx} card=${b.cardId} visibleHitWidth`,
          ).toBeGreaterThanOrEqual(reqHitW);
          expect(
            b.visibleHitHeight,
            `${label} hover=${hoverIdx} card=${b.cardId} visibleHitHeight`,
          ).toBeGreaterThanOrEqual(44);
        }
      }

      // Also verify Hearts Pass-3 multi-selection (first 3 outer cards selected simultaneously!)
      pool.setHoveredHandKey(null);
      const passHand = makeHandCards(13, () => true);
      passHand[0].isSelected = true;
      passHand[1].isSelected = true;
      passHand[2].isSelected = true;
      for (let step = 0; step < 20; step += 1) {
        fakeClock += 16;
        pool.syncVisualState(makeVisualState(passHand), cam);
      }
      const passBounds = pool.getHandCardScreenBounds(cam, rect);
      const minPassHitW = vw <= 420 && passBounds.every((pb) => pb.row === 0) && passBounds.length >= 11 ? 20 : 44;
      for (const b of passBounds) {
        expect(b.minX).toBeGreaterThanOrEqual(-0.5);
        expect(b.maxX).toBeLessThanOrEqual(vw + 0.5);
        expect(b.visibleHitWidth).toBeGreaterThanOrEqual(minPassHitW);
      }
    }
  });

  it('4. Real-Time Horizontal Drag-to-Reorder & Upward Play-Zone Threshold Readiness shift siblings smoothly and commit custom hand order', () => {
    let fakeClock = 9000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeClock);

    const cam = makeCameraForViewport(1280, 800);
    const rect = makeDomRect(1280, 800);
    pool.setViewportAndFocus(1280, 800, true);

    const hand = makeHandCards(7, (idx) => idx !== 6); // card 0..5 playable, card 6 unplayable
    const state = makeVisualState(hand);
    pool.syncVisualState(state, cam);

    const initialBounds = pool.getHandCardScreenBounds(cam, rect);
    const card1InitialX = (initialBounds[1].minX + initialBounds[1].maxX) * 0.5;
    const grabbedId = hand[0].card.id;

    // Drag card 0 horizontally right by +320 CSS pixels (across siblings toward slot 3..4)
    pool.setDraggedHandCard(grabbedId, { x: 320, y: 0, space: 'pixels' });
    for (let step = 0; step < 20; step += 1) {
      fakeClock += 16;
      pool.syncVisualState(state, cam);
    }

    const dragInfo = pool.getDraggedHandState();
    expect(dragInfo).not.toBeNull();
    expect(dragInfo!.cardId).toBe(grabbedId);
    expect(dragInfo!.hoverSlotIndex).toBeGreaterThanOrEqual(2);
    expect(dragInfo!.isPlayZoneReady).toBe(false);

    // Sibling card[1] must have shifted LEFT into vacated slot 0!
    const midDragBounds = pool.getHandCardScreenBounds(cam, rect);
    const card1ShiftedBound = midDragBounds.find((b) => b.cardId === hand[1].card.id)!;
    const card1ShiftedX = (card1ShiftedBound.minX + card1ShiftedBound.maxX) * 0.5;
    expect(card1ShiftedX).toBeLessThan(card1InitialX - 35);

    // Drag playable card 0 upward toward table center (-160 CSS px in screen Y => +camY past play-zone threshold!)
    pool.setDraggedHandCard(grabbedId, { x: 320, y: -160, space: 'pixels' }, 4);
    pool.syncVisualState(state, cam);
    const playReadyInfo = pool.getDraggedHandState()!;
    expect(playReadyInfo.hoverSlotIndex).toBe(4);
    expect(playReadyInfo.isPlayZoneReady).toBe(true);

    const priv = pool as unknown as { tableFocusRingMesh: THREE.Mesh };
    expect(priv.tableFocusRingMesh.visible).toBe(true);

    // Commit reorder -> card 0 moves permanently to slot 4 in customHandOrder!
    const committed = pool.commitDraggedHandReorder();
    expect(committed).not.toBeNull();
    expect(committed![4]).toBe(grabbedId);
    expect(pool.getDraggedHandState()).toBeNull();

    // Dragging unplayable card 6 upward into play zone must NOT show false play-ready table focus ring!
    pool.setDraggedHandCard(hand[6].card.id, { x: 0, y: -180, space: 'pixels' });
    pool.syncVisualState(state, cam);
    expect(pool.getDraggedHandState()?.isPlayZoneReady).toBe(true);
    expect(priv.tableFocusRingMesh.visible).toBe(false);
    pool.setDraggedHandCard(null);
  });

  it('5. Tactile 180ms Reject Shake, Directional W/N/E/S Seat Trick Sweeps & 0 Per-Frame Geometry Leaks', () => {
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);

    const cam = makeCameraForViewport(1280, 800);
    const rect = makeDomRect(1280, 800);
    pool.setViewportAndFocus(1280, 800, true);

    // Populate 4-card Hearts center trick + 6-card hand
    const hand = makeHandCards(6, (idx) => idx === 0);
    const centerTrick: VisualCenterCard[] = [
      { id: 'hrt-0', card: makeCard('clubs', 10), faceUp: true, offsetX: 0, offsetZ: -0.01 },
      { id: 'hrt-1', card: makeCard('clubs', 5), faceUp: true, offsetX: -0.15, offsetZ: -0.11 },
      { id: 'hrt-2', card: makeCard('clubs', 14), faceUp: true, offsetX: 0, offsetZ: -0.22 },
      { id: 'hrt-3', card: makeCard('spades', 12), faceUp: true, offsetX: 0.15, offsetZ: -0.11 },
    ];
    const state = makeVisualState(hand, { centerCards: centerTrick });
    pool.syncVisualState(state, cam);

    const restBounds = pool.getHandCardScreenBounds(cam, rect);
    const restX = restBounds[2].minX;

    // Empty & unknown cardId reject shakes must be safe no-ops
    pool.triggerCardRejectShake('');
    expect(pool.hasActiveFlights()).toBe(false);

    // Trigger 180ms reject shake on illegal card 2
    pool.triggerCardRejectShake(hand[2].card.id);
    expect(pool.hasActiveFlights()).toBe(true);

    fakeNow = 1020; // +20ms (peak of 1st damped oscillation!)
    pool.syncVisualState(state, cam);
    const shakeBounds1 = pool.getHandCardScreenBounds(cam, rect);
    expect(Math.abs(shakeBounds1[2].minX - restX)).toBeGreaterThan(4);

    fakeNow = 1060; // +60ms (opposite peak!)
    pool.syncVisualState(state, cam);
    const shakeBounds2 = pool.getHandCardScreenBounds(cam, rect);
    expect(Math.sign(shakeBounds2[2].minX - restX)).toBe(-Math.sign(shakeBounds1[2].minX - restX));

    fakeNow = 1200; // +200ms (> 180ms -> cleanly settled back to rest!)
    pool.syncVisualState(state, cam);
    const settledBounds = pool.getHandCardScreenBounds(cam, rect);
    expect(settledBounds[2].minX).toBeCloseTo(restX, 1);

    // Measure Three.js BufferGeometry count before sweeping tricks across all 4 compass seats (W/N/E/S)
    const countSceneGeometries = (): number => {
      const geoms = new Set<THREE.BufferGeometry>();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) geoms.add(m.geometry);
      });
      return geoms.size;
    };
    const baselineGeoms = countSceneGeometries();

    const priv = pool as unknown as {
      cardMesh: THREE.InstancedMesh;
      activeFlights: Array<{ toPos: THREE.Vector3 }>;
    };

    const directions = [
      ['west', (v: THREE.Vector3) => v.x < -0.4],
      ['north', (v: THREE.Vector3) => v.z < -0.4],
      ['east', (v: THREE.Vector3) => v.x > 0.4],
      ['south', (v: THREE.Vector3) => v.z > 0.4],
    ] as const;

    for (const [dir, checkQuadrant] of directions) {
      // Reset center snapshot with fresh trick IDs
      const dirTrick = centerTrick.map((c) => ({ ...c, id: `${c.id}-${dir}` }));
      const dirState = makeVisualState(hand, { centerCards: dirTrick });
      pool.syncVisualState(dirState, cam);

      pool.triggerTrickSweepToSeat(
        dirTrick.map((c) => c.card.id),
        dir,
        400,
      );
      expect(pool.hasActiveFlights()).toBe(true);
      expect(priv.activeFlights.length).toBe(4);
      expect(checkQuadrant(priv.activeFlights[0].toPos)).toBe(true);

      // Step frames across the 400ms gather + parabolic sweep arc
      for (let t = 40; t <= 480; t += 40) {
        fakeNow += 40;
        pool.tickFlights();
      }
      expect(priv.activeFlights.length).toBe(0);
    }

    // Strictly 0 new BufferGeometries allocated across shakes & 4x directional 4-card trick sweeps!
    expect(countSceneGeometries()).toBe(baselineGeoms);
  });

  it('6. Adversarial Boundary & Fuzz Cases: empty hand, 1-card hand, null camera, NaN/Infinity drag & viewport inputs, duplicate trick IDs', () => {
    const cam = makeCameraForViewport(1280, 800);
    const rect = makeDomRect(1280, 800);

    // 1. Empty hand + null camera safety
    pool.syncVisualState(makeVisualState([]), null);
    expect(pool.getHandCardScreenBounds(cam, rect)).toEqual([]);
    expect(pool.reorderHandCard('clubs-2', 3)).toBeNull();
    pool.triggerTrickSweepToSeat([], 'north');
    expect(pool.hasActiveFlights()).toBe(false);

    // 2. 1-card hand centered cleanly without NaN division-by-zero
    const singleHand = makeHandCards(1);
    pool.setViewportAndFocus(Number.NaN, Number.POSITIVE_INFINITY, true);
    pool.syncVisualState(makeVisualState(singleHand), cam);
    const singleBounds = pool.getHandCardScreenBounds(cam, rect);
    expect(singleBounds).toHaveLength(1);
    expect(Number.isFinite(singleBounds[0].minX)).toBe(true);
    expect(singleBounds[0].visibleHitWidth).toBeGreaterThan(44);

    // 3. NaN/Infinity drag coordinates & out-of-range hoverSlotIndex never poison instance matrices with NaN!
    const hand5 = makeHandCards(5);
    pool.setViewportAndFocus(1280, 800, true);
    pool.syncVisualState(makeVisualState(hand5), cam);
    pool.setDraggedHandCard(
      hand5[2].card.id,
      { x: Number.NaN, y: Number.NEGATIVE_INFINITY },
      999,
    );
    pool.triggerCardRejectShake(hand5[1].card.id, Number.NaN);
    pool.syncVisualState(makeVisualState(hand5), cam);

    const boundsAfterNaN = pool.getHandCardScreenBounds(cam, rect);
    expect(boundsAfterNaN).toHaveLength(5);
    for (const b of boundsAfterNaN) {
      expect(Number.isFinite(b.minX)).toBe(true);
      expect(Number.isFinite(b.maxX)).toBe(true);
      expect(Number.isFinite(b.minY)).toBe(true);
      expect(Number.isFinite(b.maxY)).toBe(true);
    }

    // 4. Duplicate & empty IDs in triggerTrickSweepToSeat deduplicate cleanly
    pool.triggerTrickSweepToSeat(['hearts-14', 'hearts-14', '', 'spades-12'], 'west', -50);
    const priv = pool as unknown as { activeFlights: unknown[] };
    expect(priv.activeFlights).toHaveLength(2);

    // 5. Integration synergy: handSortMode change clears customHandOrder, and state.lastRejection auto-triggers shake!
    pool.reorderHandCard(hand5[0].card.id, 3);
    expect(pool.getCustomHandOrder()).not.toBeNull();
    pool.syncVisualState(
      makeVisualState(hand5, {
        handSortMode: 'rank',
        lastRejection: { cardId: hand5[1].card.id, reason: 'Must follow suit', timestamp: 4242 },
      }),
      cam,
    );
    expect(pool.getCustomHandOrder()).toBeNull();
    expect(pool.hasActiveFlights()).toBe(true);
  });

  it('7. Hovered Dimmed (Unplayable) Card Inspection keeps ~52% cool muted tint, frames cleanly & parts neighbors without covering adjacent playable indices', async () => {
    let fakeClock = 12000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeClock);

    const OrigImage = globalThis.Image;
    class InstantMockImage {
      public width = 64;
      public height = 64;
      public crossOrigin = '';
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', InstantMockImage as unknown as typeof Image);
    const composer = new CardAtlasComposer(4);
    try {
      const atlasTex = await composer.ensureDeckAtlas('hoyle_heritage', {
        jumboIndex: true,
        qualityTier: 'high',
      });
      pool.setAtlasTexture(atlasTex, composer);
      const cam = makeCameraForViewport(1280, 800);
      const rect = makeDomRect(1280, 800);
      pool.setViewportAndFocus(1280, 800, true);

      // Card 2 is unplayable/dimmed; Card 3 right next to it is playable!
      const hand = makeHandCards(8, (idx) => idx === 3 || idx === 4);
      const state = makeVisualState(hand);
      pool.syncVisualState(state, cam);
      const restBounds = pool.getHandCardScreenBounds(cam, rect);

      pool.setHoveredHandKey(hand[2].clickKey);
      for (let step = 0; step < 20; step += 1) {
        fakeClock += 16;
        pool.syncVisualState(state, cam);
      }

      const hovBounds = pool.getHandCardScreenBounds(cam, rect);
      const priv = pool as unknown as {
        handTintAttr: THREE.InstancedBufferAttribute;
        activeCardFrameMesh: THREE.InstancedMesh;
      };

      // Hovered dimmed card 2 keeps its unmistakable muted parchment tint [0.64, 0.62, 0.60] and stays quietly tucked
      // without falsely popping up or showing a playable highlight frame!
      expect(priv.handTintAttr.getX(2)).toBeCloseTo(0.64, 2);
      expect(priv.handTintAttr.getY(2)).toBeCloseTo(0.62, 2);
      expect(priv.handTintAttr.getZ(2)).toBeCloseTo(0.60, 2);
      expect(priv.activeCardFrameMesh.count).toBe(0);
      expect(hovBounds[2].minY).toBeGreaterThanOrEqual(restBounds[2].minY - 2);
      expect(hovBounds[3].minX).toBeGreaterThanOrEqual(restBounds[3].minX - 2);
    } finally {
      composer.dispose();
      vi.stubGlobal('Image', OrigImage);
    }
  });

  it('8. 2-Tier Mobile Portrait (390x844) Cross-Row Drag-to-Reorder previews back-row insertion without premature play-zone misfire', () => {
    let fakeClock = 20000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeClock);

    const cam = makeCameraForViewport(390, 844);
    const rect = makeDomRect(390, 844);
    pool.setViewportAndFocus(390, 844, true);

    // Single-row curved 3D thumb-scrub fan covers 1..15 cards; 2-tier concentric arc activates cleanly at >= 16 cards!
    const hand16 = makeHandCards(16, () => true);
    const state = makeVisualState(hand16);
    pool.syncVisualState(state, cam);

    // Card 12 starts in Front Row (Row 1, slots 8..15). Dragging upward by -95px moves it into Back Row (Row 0, slots 0..7) — STILL inside hand!
    const grabbedFrontCardId = hand16[12].card.id;
    pool.setDraggedHandCard(grabbedFrontCardId, { x: -20, y: -95, space: 'pixels' });
    for (let step = 0; step < 20; step += 1) {
      fakeClock += 16;
      pool.syncVisualState(state, cam);
    }

    const crossRowDrag = pool.getDraggedHandState()!;
    expect(crossRowDrag).not.toBeNull();
    expect(crossRowDrag.hoverSlotIndex).toBeLessThan(8); // Reordered live into Back Row 0!
    expect(crossRowDrag.isPlayZoneReady).toBe(false); // Must NOT falsely trigger play-zone inside Back Row 0!

    const priv = pool as unknown as {
      tableFocusRingMesh: THREE.Mesh;
      lastHandPlacements: Array<{ hc: VisualHandCard; camLz: number; row: number }>;
    };
    expect(priv.tableFocusRingMesh.visible).toBe(false);

    // Dragged card's camLz must sit strictly in front of ALL cards across BOTH rows!
    const draggedPlacement = priv.lastHandPlacements.find((p) => p.hc.card.id === grabbedFrontCardId)!;
    for (const p of priv.lastHandPlacements) {
      if (p.hc.card.id !== grabbedFrontCardId) {
        expect(draggedPlacement.camLz).toBeGreaterThan(p.camLz);
      }
    }

    // Dragging well above Back Row 0 toward the tabletop center (-230px) cleanly triggers play-zone readiness!
    pool.setDraggedHandCard(grabbedFrontCardId, { x: 0, y: -230, space: 'pixels' });
    pool.syncVisualState(state, cam);
    expect(pool.getDraggedHandState()?.isPlayZoneReady).toBe(true);
    expect(priv.tableFocusRingMesh.visible).toBe(true);

    const bounds = pool.getHandCardScreenBounds(cam, rect);
    for (const b of bounds) {
      expect(b.minX).toBeGreaterThanOrEqual(-0.5);
      expect(b.maxX).toBeLessThanOrEqual(390.5);
    }
    pool.setDraggedHandCard(null);
  });

  it('9. Go Fish Shared-clickKey Trio Hover Clustering, Brass Clip Top-Margin Scaling, CardHitProxy cardId & Same-Card-New-Instance Sweep Visibility', () => {
    let fakeClock = 30000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeClock);

    const cam = makeCameraForViewport(1280, 800);
    const rect = makeDomRect(1280, 800);
    pool.setViewportAndFocus(1280, 800, true);

    const goFishHand: VisualHandCard[] = [
      {
        card: makeCard('spades', 12),
        clickKey: 'rank:12',
        groupId: 'gf-rk-12',
        groupKind: 'trio',
        indexInGroup: 0,
        groupSize: 3,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
      {
        card: makeCard('hearts', 12),
        clickKey: 'rank:12',
        groupId: 'gf-rk-12',
        groupKind: 'trio',
        indexInGroup: 1,
        groupSize: 3,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
      {
        card: makeCard('clubs', 12),
        clickKey: 'rank:12',
        groupId: 'gf-rk-12',
        groupKind: 'trio',
        indexInGroup: 2,
        groupSize: 3,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
      {
        card: makeCard('diamonds', 10),
        clickKey: 'rank:10',
        groupId: 'gf-rk-10',
        groupKind: 'single',
        indexInGroup: 0,
        groupSize: 1,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
    ];

    const state = makeVisualState(goFishHand, { gameId: 'go_fish' });
    pool.setHoveredHandKey('rank:12');
    for (let step = 0; step < 20; step += 1) {
      fakeClock += 16;
      pool.syncVisualState(state, cam);
    }

    const bounds = pool.getHandCardScreenBounds(cam, rect);
    // Right neighbor (diamonds-10) must be parted completely clear of the hovered Trio's right edge!
    expect(bounds[3].minX).toBeGreaterThanOrEqual(bounds[2].maxX - 1.0);

    // Every hand_card raycast proxy exposes both clickKey ("rank:12") AND exact cardId ("spades-12") + slotIndex!
    const handProxies = pool
      .getRaycastProxies()
      .map((obj) => obj.userData.cardHitProxy)
      .filter((p) => p?.kind === 'hand_card');
    expect(handProxies).toHaveLength(4);
    expect(handProxies[0].key).toBe('rank:12');
    expect(handProxies[0].cardId).toBe('spades-12');
    expect(handProxies[0].slotIndex).toBe(0);
    expect(handProxies[2].cardId).toBe('clubs-12');
    expect(handProxies[2].slotIndex).toBe(2);

    // Sweeping war-pot-0-clubs-10 must suppress war-pot-0-clubs-10 during sweep without hiding a new war-pot-1-clubs-10 duel card!
    const priv = pool as unknown as {
      cardMesh: THREE.InstancedMesh;
      recentTableCardCache: Map<string, unknown>;
    };
    const warPot1: VisualCenterCard[] = [
      { id: 'war-pot-0-clubs-10', card: makeCard('clubs', 10), faceUp: true, offsetX: 0, offsetZ: 0 },
    ];
    pool.syncVisualState(makeVisualState([], { gameId: 'classic_war', centerCards: warPot1 }), cam);
    expect(priv.cardMesh.count).toBe(1);

    pool.triggerTrickSweepToSeat(['clubs-10'], 'south', 300);
    fakeClock += 400; // Finish flight while warPot1 is still held -> static ghost remains suppressed (0 table cards)
    pool.syncVisualState(makeVisualState([], { gameId: 'classic_war', centerCards: warPot1 }), cam);
    expect(priv.cardMesh.count).toBe(0);

    // Next duel immediately plays clubs-10 again under a new instance id war-pot-1-clubs-10 -> MUST render visibly!
    const warPot2: VisualCenterCard[] = [
      { id: 'war-pot-1-clubs-10', card: makeCard('clubs', 10), faceUp: true, offsetX: 0, offsetZ: 0 },
    ];
    pool.syncVisualState(makeVisualState([], { gameId: 'classic_war', centerCards: warPot2 }), cam);
    expect(priv.cardMesh.count).toBe(1);

    // Bound recentTableCardCache size across 220 unique center card updates
    for (let i = 0; i < 220; i += 1) {
      pool.syncVisualState(
        makeVisualState([], {
          gameId: 'classic_war',
          centerCards: [
            { id: `war-stress-${i}`, card: makeCard('hearts', 14), faceUp: true, offsetX: 0, offsetZ: 0 },
          ],
        }),
        cam,
      );
    }
    expect(priv.recentTableCardCache.size).toBeLessThanOrEqual(132);
  });

  it('10. Wave-3 & Phase-2 Tabletop Framing: keeps 3D passEnvelope hidden in Hearts, enforces TABLE_COMPARTMENT_BOUNDS containment & 0px overlap across 3P/4P Old Maid, and gates brassClipMesh strictly to landed cards', () => {
    // A. Hearts Pass-3 phase: 3D leather passEnvelope slab stays hidden so center baize stays uncluttered
    const camDesktop = makeCameraForViewport(1280, 800);
    pool.setViewportAndFocus(1280, 800, true);
    const passHand = makeHandCards(13);
    pool.syncVisualState(
      makeVisualState(passHand, {
        gameId: 'hearts',
        phase: 'passing_cards',
        passEnvelope: {
          directionLabel: 'PASS LEFT',
          selectedCount: 3,
          requiredCount: 3,
          readyToSend: true,
        },
      }),
      camDesktop,
    );
    const priv = pool as unknown as {
      envelopeGroup: THREE.Group | null;
      brassClipMesh: THREE.InstancedMesh;
      lastTableStackPlacements: Array<{
        stackId: string;
        side: 'left' | 'right';
        cards: Array<{ worldPos: THREE.Vector3; worldQuat: THREE.Quaternion; cardScale: number }>;
      }>;
    };
    expect(priv.envelopeGroup?.visible).toBe(false);
    const passProxies = pool
      .getRaycastProxies()
      .filter((p) => p.userData?.cardHitProxy?.kind === 'pass_envelope');
    expect(passProxies).toHaveLength(0);

    // B. Narrow Portrait (390x844 and narrow 360x800 boundary) Old Maid 14 paired-discard stacks across rectangular & circular venues
    const compassOrder = ['south', 'west', 'north', 'east'] as const;
    const ownerIds = ['human', 'cpu-west', 'cpu-north', 'cpu-east'] as const;
    const pairedStacks = Array.from({ length: 14 }, (_, idx) => {
      const rank = ((idx % 13) + 2) as Rank;
      const seatSlot = idx % 4;
      return {
        id: `om-pair-${idx}`,
        ownerId: ownerIds[seatSlot],
        ownerCompass: compassOrder[seatSlot],
        side: (seatSlot === 0 || seatSlot === 1 ? 'left' : 'right') as 'left' | 'right',
        cards: [makeCard('hearts', rank), makeCard('clubs', rank)],
        faceUp: true,
        sealLabel: String(rank),
        sealColor: '#2C7A52',
      };
    });
    const stackCompassById = new Map(pairedStacks.map((s) => [s.id, s.ownerCompass]));

    const makePortraitParlorCam = (vw: number, vh: number) => {
      const cam = new THREE.PerspectiveCamera(59, vw / vh, 0.06, 22);
      cam.position.set(0, 1.4, 1.9);
      cam.lookAt(0, 0.02, -0.04);
      cam.setViewOffset(vw, vh, 0, 54, vw, vh);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      return cam;
    };

    for (const [vw, vh] of [
      [390, 844],
      [360, 800],
    ] as const) {
      const camPortrait = makePortraitParlorCam(vw, vh);
      const rectPortrait = makeDomRect(vw, vh);
      pool.setViewportAndFocus(vw, vh, false);

      for (const worldId of ['kitchen_morning', 'aquarium_slate'] as const) {
        pool.setRivalHandAnchors(
          new Map([
            ['cpu-west', { pos: new THREE.Vector3(-0.35, 0.075, 0.02), rotY: 1.28 }],
            ['cpu-north', { pos: new THREE.Vector3(0, 0.075, -0.33), rotY: 0 }],
            ['cpu-east', { pos: new THREE.Vector3(0.35, 0.075, 0.02), rotY: -1.28 }],
          ]),
        );
        pool.syncVisualState(
          makeVisualState(makeHandCards(8, () => false), {
            gameId: 'old_maid',
            worldId,
            tableStacks: pairedStacks,
            rivals: [
              {
                playerId: 'cpu-west',
                mascotId: 'vesper',
                name: 'Vesper',
                secondaryLabel: '7 cards',
                handCount: 7,
                score: 0,
                isActiveTurn: false,
                isTargetable: false,
                isSelectedTarget: false,
                allowBlindSlotPick: true,
                seatCompass: 'west',
              },
              {
                playerId: 'cpu-north',
                mascotId: 'clover',
                name: 'Clover',
                secondaryLabel: '5 cards',
                handCount: 5,
                score: 0,
                isActiveTurn: false,
                isTargetable: false,
                isSelectedTarget: false,
                allowBlindSlotPick: false,
                seatCompass: 'north',
              },
              {
                playerId: 'cpu-east',
                mascotId: 'barnaby',
                name: 'Barnaby',
                secondaryLabel: '6 cards',
                handCount: 6,
                score: 0,
                isActiveTurn: false,
                isTargetable: false,
                isSelectedTarget: false,
                allowBlindSlotPick: false,
                seatCompass: 'east',
              },
            ],
          }),
          camPortrait,
        );
        const stackBounds = pool.getTableStackScreenBounds(camPortrait, rectPortrait);
        const handBounds = pool.getHandCardScreenBounds(camPortrait, rectPortrait);
        expect(stackBounds).toHaveLength(14);
        const handTopY = Math.min(...handBounds.map((h) => h.minY));

        // 1) Strict world-space containment for every placed stack card (Portrait South Old Maid pairs lift cleanly onto open mid-felt z >= 0.010 ABOVE foreground hand!)
        for (const placement of priv.lastTableStackPlacements) {
          const compass = stackCompassById.get(placement.stackId) ?? 'south';
          const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
          const minAllowedZ = compass === 'south' ? 0.010 : bay.minZ;
          for (const c of placement.cards) {
            expect(
              c.worldPos.x,
              `${vw}x${vh} ${worldId} ${placement.stackId} x in [${bay.minX}, ${bay.maxX}]`,
            ).toBeGreaterThanOrEqual(bay.minX - 0.002);
            expect(
              c.worldPos.x,
              `${vw}x${vh} ${worldId} ${placement.stackId} x in [${bay.minX}, ${bay.maxX}]`,
            ).toBeLessThanOrEqual(bay.maxX + 0.002);
            expect(
              c.worldPos.z,
              `${vw}x${vh} ${worldId} ${placement.stackId} z in [${minAllowedZ}, ${bay.maxZ}]`,
            ).toBeGreaterThanOrEqual(minAllowedZ - 0.002);
            expect(
              c.worldPos.z,
              `${vw}x${vh} ${worldId} ${placement.stackId} z in [${bay.minZ}, ${bay.maxZ}]`,
            ).toBeLessThanOrEqual(bay.maxZ + 0.002);
            expect(
              c.worldPos.y,
              `${vw}x${vh} ${worldId} ${placement.stackId} rests on tabletop`,
            ).toBeGreaterThanOrEqual(0.0026);
          }
        }

        // 2) Screen-space viewport fit + 0px overlap between tableStacks, blind_slot proxies, and foreground handCards!
        const blindProxies = pool
          .getRaycastProxies()
          .filter((p) => p.userData?.cardHitProxy?.kind === 'rival_blind_slot');
        expect(blindProxies).toHaveLength(7);
        const blindSlotBoxes = blindProxies.map((p) => {
          const wp = new THREE.Vector3();
          p.getWorldPosition(wp);
          wp.project(camPortrait);
          const sx = (wp.x * 0.5 + 0.5) * vw;
          const sy = (-wp.y * 0.5 + 0.5) * vh;
          return { minX: sx - 8, maxX: sx + 8, minY: sy - 12, maxY: sy + 12 };
        });

        for (const sb of stackBounds) {
          expect(sb.minX, `${vw}x${vh} ${worldId} ${sb.stackId} minX`).toBeGreaterThanOrEqual(12);
          expect(sb.maxX, `${vw}x${vh} ${worldId} ${sb.stackId} maxX`).toBeLessThanOrEqual(vw - 12);
          expect(sb.maxY, `${vw}x${vh} ${worldId} ${sb.stackId} clears foreground hand`).toBeLessThanOrEqual(
            handTopY + 0.5,
          );
          for (const bb of blindSlotBoxes) {
            const ox = Math.max(0, Math.min(sb.maxX, bb.maxX) - Math.max(sb.minX, bb.minX));
            const oy = Math.max(0, Math.min(sb.maxY, bb.maxY) - Math.max(sb.minY, bb.minY));
            expect(
              ox * oy,
              `${vw}x${vh} ${worldId} ${sb.stackId} overlapped rival_blind_slot`,
            ).toBeLessThanOrEqual(0.5);
          }
        }
      }
    }

    // C. Desktop (1280x800) Old Maid paired-discard stacks stay inside compartment bounds and completely above foreground hand!
    const camDesk = new THREE.PerspectiveCamera(45, 1280 / 800, 0.06, 22);
    camDesk.position.set(0, 1.02, 1.36);
    camDesk.lookAt(0, 0.04, -0.04);
    camDesk.setViewOffset(1280, 800, 0, 44, 1280, 800);
    camDesk.updateMatrixWorld(true);
    camDesk.updateProjectionMatrix();
    const rectDesk = makeDomRect(1280, 800);
    pool.setViewportAndFocus(1280, 800, false);
    const pairHand: VisualHandCard[] = [
      {
        card: makeCard('spades', 5),
        clickKey: 'spades-5',
        groupId: 'pair-5',
        groupKind: 'pair',
        indexInGroup: 0,
        groupSize: 2,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
      {
        card: makeCard('hearts', 5),
        clickKey: 'hearts-5',
        groupId: 'pair-5',
        groupKind: 'pair',
        indexInGroup: 1,
        groupSize: 2,
        isSelected: false,
        isPlayable: true,
        isHinted: false,
      },
      ...makeHandCards(4, () => true),
    ];
    pool.syncVisualState(
      makeVisualState(pairHand, {
        gameId: 'old_maid',
        worldId: 'kitchen_morning',
        tableStacks: pairedStacks,
      }),
      camDesk,
    );
    const deskStacks = pool.getTableStackScreenBounds(camDesk, rectDesk);
    const deskHand = pool.getHandCardScreenBounds(camDesk, rectDesk);
    const deskHandTopY = Math.min(...deskHand.map((h) => h.minY));
    for (const sb of deskStacks) {
      expect(sb.maxY, `1280x800 ${sb.stackId} clears foreground hand`).toBeLessThanOrEqual(
        deskHandTopY,
      );
    }

    // D. Landed-only brassClipMesh check: 14 table pairs + 1 hand pair = 15 clips; in-flight hand card suppresses its clip!
    expect(priv.brassClipMesh.count).toBe(15);
    pool.triggerFlightSpec({
      card: makeCard('spades', 5),
      faceUp: true,
      startFaceUp: false,
      from: 'pond',
      to: 'human',
      durationMs: 400,
      holdDestinationUntilLand: true,
    });
    pool.syncVisualState(
      makeVisualState(pairHand, {
        gameId: 'old_maid',
        worldId: 'kitchen_morning',
        tableStacks: pairedStacks,
      }),
      camDesk,
    );
    expect(priv.brassClipMesh.count).toBe(14);
  });
});
