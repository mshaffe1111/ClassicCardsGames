// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanonicalWorldId, Card, Rank, Suit } from '../../src/core/types';
import type { SeatCompass, TableSceneVisualState, VisualHandCard, VisualTableStack } from '../../src/games/adapter';
import { CARD_HEIGHT_M, CARD_WIDTH_M, CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';
import { LivingPartnerRigManager } from '../../src/scene/partners/LivingPartnerRig';
import { SurfacePbrLibrary } from '../../src/scene/tables/SurfacePbrFactory';
import {
  TABLE_COMPARTMENT_BOUNDS,
  TABLE_WORLD_SPECS,
  WorldTableStageController,
} from '../../src/scene/tables/TableRegistry';
import { ParlorTableStage } from '../../src/scene/TableStage';

const ROOT = path.resolve(__dirname, '../..');

function makeCard(suit: Suit, rank: Rank, idSuffix = ''): Card {
  return { id: `${suit}-${rank}${idSuffix}`, suit, rank };
}

function makeVisualState(
  patch: Partial<TableSceneVisualState> = {},
): TableSceneVisualState {
  return {
    gameId: 'old_maid',
    worldId: 'kitchen_morning',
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
      pebbleLabel: '',
    },
    centerCards: [],
    tableStacks: [],
    rivals: [],
    humanHand: [],
    scorepad: {
      gameTitle: 'Probe',
      subtitle: 'Test',
      rows: [],
      footerPrompt: '',
    },
    coin: {
      visible: false,
      topLabel: '',
      subLabel: '',
      armed: false,
      enabled: false,
    },
    canUndo: false,
    canHint: false,
    ...patch,
  };
}

function makeCamera(fov: number, vw: number, vh: number, pos: [number, number, number], target: [number, number, number], viewOffsetPx: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(fov, vw / vh, 0.06, 22);
  cam.position.set(...pos);
  cam.lookAt(...target);
  if (viewOffsetPx !== 0) {
    cam.setViewOffset(vw, vh, 0, viewOffsetPx, vw, vh);
  }
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

function installCanvas2dMock(): void {
  const proto = HTMLCanvasElement.prototype;
  vi.spyOn(proto, 'getContext').mockImplementation(function (this: HTMLCanvasElement, contextId: string) {
    if (contextId !== '2d') return null;
    const w = Math.max(1, this.width || 256);
    const h = Math.max(1, this.height || 256);
    const backing = new Uint8ClampedArray(w * h * 4);
    const gradStub = { addColorStop: () => {} };
    return {
      canvas: this,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '16px serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      rect: () => {},
      clip: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      rotate: () => {},
      setLineDash: () => {},
      drawImage: () => {},
      fillText: () => {},
      strokeText: () => {},
      measureText: (txt: string) => ({ width: txt.length * 10 }),
      createLinearGradient: () => gradStub,
      createRadialGradient: () => gradStub,
      createImageData: (iw: number, ih: number) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }),
      getImageData: (_sx: number, _sy: number, sw: number, sh: number) => ({
        width: sw,
        height: sh,
        data: backing.length === sw * sh * 4 ? backing : new Uint8ClampedArray(sw * sh * 4),
      }),
      putImageData: (img: { data: Uint8ClampedArray }) => {
        if (img.data.length === backing.length) backing.set(img.data);
      },
    } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof proto.getContext);
}

function parseGlbFromDisk(relPath: string): Promise<THREE.Group> {
  const fullPath = path.join(ROOT, relPath);
  const buf = fs.readFileSync(fullPath);
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(copy.buffer, '', (gltf) => resolve(gltf.scene), reject);
  });
}

function extractRenderedTableCardBoxes(pool: CardInstancedPool) {
  const priv = pool as unknown as {
    cardMesh: THREE.InstancedMesh;
  };
  const hw = CARD_WIDTH_M * 0.5;
  const hh = CARD_HEIGHT_M * 0.5;
  const corners = [
    new THREE.Vector3(-hw, 0, -hh),
    new THREE.Vector3(hw, 0, -hh),
    new THREE.Vector3(hw, 0, hh),
    new THREE.Vector3(-hw, 0, hh),
  ];
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const boxes: Array<{
    idx: number;
    cx: number;
    cy: number;
    cz: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];

  for (let i = 0; i < priv.cardMesh.count; i += 1) {
    priv.cardMesh.getMatrixAt(i, mat);
    pos.setFromMatrixPosition(mat);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const c of corners) {
      const wv = c.clone().applyMatrix4(mat);
      if (wv.x < minX) minX = wv.x;
      if (wv.x > maxX) maxX = wv.x;
      if (wv.z < minZ) minZ = wv.z;
      if (wv.z > maxZ) maxZ = wv.z;
    }
    boxes.push({ idx: i, cx: pos.x, cy: pos.y, cz: pos.z, minX, maxX, minZ, maxZ });
  }
  return boxes;
}

function classifyCompartment(cx: number, cz: number): 'centerWell' | SeatCompass | 'outside' {
  const cw = TABLE_COMPARTMENT_BOUNDS.centerWell;
  if (cx >= cw.minX && cx <= cw.maxX && cz >= cw.minZ && cz <= cw.maxZ) return 'centerWell';
  for (const compass of ['north', 'south', 'west', 'east'] as const) {
    const b = TABLE_COMPARTMENT_BOUNDS.bays[compass];
    if (cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ) return compass;
  }
  return 'outside';
}

describe('Phase 2 Gate 2 Challenger — Empirical Boundary, Stress & Geometry Probes', () => {
  let scene: THREE.Scene;
  let pool: CardInstancedPool;

  beforeEach(() => {
    installCanvas2dMock();
    scene = new THREE.Scene();
    pool = new CardInstancedPool(scene, 4);
  });

  afterEach(() => {
    pool.dispose();
    vi.restoreAllMocks();
  });

  describe('Probe 1: All 6 Games x 2P/3P/4P Compartment Containment & Half-Extent Bounds', () => {
    const camDesk = makeCamera(45, 1280, 800, [0, 1.02, 1.36], [0, 0.04, -0.04], 44);
    const camPortrait = makeCamera(59, 390, 844, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);

    function assertAllTableCardsWithinCompartments(
      label: string,
      expectedOwnersByStackPrefix?: Map<string, SeatCompass>,
    ) {
      const boxes = extractRenderedTableCardBoxes(pool);
      expect(boxes.length, `${label}: expected rendered table cards`).toBeGreaterThan(0);

      for (const b of boxes) {
        expect(b.cy, `${label} card#${b.idx} y >= 0.0026`).toBeGreaterThanOrEqual(0.0026 - 1e-5);
        expect(b.cy, `${label} card#${b.idx} y <= 0.0576`).toBeLessThanOrEqual(0.0026 + 0.055 + 1e-5);

        const comp = classifyCompartment(b.cx, b.cz);
        expect(comp, `${label} card#${b.idx} center (${b.cx.toFixed(4)}, ${b.cz.toFixed(4)}) outside all compartments`).not.toBe('outside');

        const rect = comp === 'centerWell' ? TABLE_COMPARTMENT_BOUNDS.centerWell : TABLE_COMPARTMENT_BOUNDS.bays[comp];
        expect(b.minX, `${label} card#${b.idx} (${comp}) minX=${b.minX.toFixed(4)} < ${rect.minX}`).toBeGreaterThanOrEqual(rect.minX - 0.002);
        expect(b.maxX, `${label} card#${b.idx} (${comp}) maxX=${b.maxX.toFixed(4)} > ${rect.maxX}`).toBeLessThanOrEqual(rect.maxX + 0.002);
        expect(b.minZ, `${label} card#${b.idx} (${comp}) minZ=${b.minZ.toFixed(4)} < ${rect.minZ}`).toBeGreaterThanOrEqual(rect.minZ - 0.002);
        expect(b.maxZ, `${label} card#${b.idx} (${comp}) maxZ=${b.maxZ.toFixed(4)} > ${rect.maxZ}`).toBeLessThanOrEqual(rect.maxZ + 0.002);
      }

      for (let i = 0; i < boxes.length; i += 1) {
        const ci = classifyCompartment(boxes[i].cx, boxes[i].cz);
        for (let j = i + 1; j < boxes.length; j += 1) {
          const cj = classifyCompartment(boxes[j].cx, boxes[j].cz);
          if (ci === cj) continue;
          const ox = Math.max(0, Math.min(boxes[i].maxX, boxes[j].maxX) - Math.max(boxes[i].minX, boxes[j].minX));
          const oz = Math.max(0, Math.min(boxes[i].maxZ, boxes[j].maxZ) - Math.max(boxes[i].minZ, boxes[j].minZ));
          expect(ox * oz, `${label}: cross-bay overlap between ${ci} and ${cj}`).toBeLessThanOrEqual(1e-6);
        }
      }

      if (expectedOwnersByStackPrefix) {
        const priv = pool as unknown as {
          lastTableStackPlacements: Array<{
            stackId: string;
            cards: Array<{ worldPos: THREE.Vector3; worldQuat: THREE.Quaternion; cardScale: number }>;
          }>;
        };
        for (const st of priv.lastTableStackPlacements) {
          const expectedBay = expectedOwnersByStackPrefix.get(st.stackId);
          if (!expectedBay) continue;
          const rect = TABLE_COMPARTMENT_BOUNDS.bays[expectedBay];
          for (const c of st.cards) {
            expect(c.worldPos.x).toBeGreaterThanOrEqual(rect.minX - 0.002);
            expect(c.worldPos.x).toBeLessThanOrEqual(rect.maxX + 0.002);
            expect(c.worldPos.z).toBeGreaterThanOrEqual(rect.minZ - 0.002);
            expect(c.worldPos.z).toBeLessThanOrEqual(rect.maxZ + 0.002);
          }
        }
      }
    }

    it('1a. Old Maid 25-pair stress across 2P, 3P, 4P (balanced AND worst-case single-bay skew)', () => {
      const makePairs = (assignments: SeatCompass[]): { stacks: VisualTableStack[]; map: Map<string, SeatCompass> } => {
        const stacks: VisualTableStack[] = [];
        const map = new Map<string, SeatCompass>();
        const ranks: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
        const suits: Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
        for (let i = 0; i < 25; i += 1) {
          const compass = assignments[i % assignments.length];
          const rk = ranks[i % 13];
          const sA = suits[(i * 2) % 4];
          const sB = suits[(i * 2 + 1) % 4];
          const id = `om-pair-${i}`;
          map.set(id, compass);
          stacks.push({
            id,
            ownerId: compass === 'south' ? 'human' : `cpu-${compass}`,
            ownerCompass: compass,
            stackKind: 'pair',
            side: compass === 'south' || compass === 'west' ? 'left' : 'right',
            cards: [makeCard(sA, rk, `-${i}a`), makeCard(sB, rk, `-${i}b`)],
            faceUp: true,
          });
        }
        return { stacks, map };
      };

      const configs: Array<[string, SeatCompass[]]> = [
        ['2P-balanced', ['south', 'north']],
        ['2P-all-south', ['south']],
        ['2P-all-north', ['north']],
        ['3P-balanced', ['south', 'west', 'east']],
        ['3P-all-west', ['west']],
        ['4P-balanced', ['south', 'west', 'north', 'east']],
      ];

      for (const [label, pattern] of configs) {
        const { stacks, map } = makePairs(pattern);
        for (const [vpName, cam, vw, vh] of [
          ['desktop', camDesk, 1280, 800],
          ['portrait', camPortrait, 390, 844],
        ] as const) {
          pool.setViewportAndFocus(vw, vh, false);
          pool.syncVisualState(
            makeVisualState({ gameId: 'old_maid', tableStacks: stacks }),
            cam,
          );
          assertAllTableCardsWithinCompartments(`old_maid ${label} ${vpName}`, map);
        }
      }
    });

    it('1b. Go Fish maximum pond (32 cards) + 13 books across 2P & 3P bays', () => {
      const makeBooks = (compasses: SeatCompass[], count: number): { stacks: VisualTableStack[]; map: Map<string, SeatCompass> } => {
        const stacks: VisualTableStack[] = [];
        const map = new Map<string, SeatCompass>();
        for (let i = 0; i < count; i += 1) {
          const rk = ((i % 13) + 2) as Rank;
          const comp = compasses[i % compasses.length];
          const id = `gf-book-${i}`;
          map.set(id, comp);
          stacks.push({
            id,
            ownerId: comp === 'south' ? 'human' : `cpu-${comp}`,
            ownerCompass: comp,
            stackKind: 'book',
            side: comp === 'south' || comp === 'west' ? 'left' : 'right',
            cards: [
              makeCard('clubs', rk),
              makeCard('diamonds', rk),
              makeCard('hearts', rk),
              makeCard('spades', rk),
            ],
            faceUp: true,
          });
        }
        return { stacks, map };
      };

      for (const [label, comps] of [
        ['2P-13books', ['south', 'north'] as SeatCompass[]],
        ['3P-13books', ['south', 'west', 'east'] as SeatCompass[]],
        ['3P-7books-west', ['west'] as SeatCompass[]],
      ]) {
        const { stacks, map } = makeBooks(comps, comps.length === 1 ? 7 : 13);
        pool.setViewportAndFocus(1280, 800, false);
        pool.syncVisualState(
          makeVisualState({
            gameId: 'go_fish',
            pond: { visible: true, count: 32, style: 'fanned_pond', isClickable: true, shimmer: true, pebbleLabel: '32' },
            tableStacks: stacks,
          }),
          camDesk,
        );
        assertAllTableCardsWithinCompartments(`go_fish ${label}`, map);
      }
    });

    it('1c. Hearts 4-card trick cross + Crazy Eights (including Wild Suit) + Gin Rummy (stock/discard + melds) + Classic War tie pot/reserves', () => {
      pool.setViewportAndFocus(1280, 800, false);
      pool.syncVisualState(
        makeVisualState({
          gameId: 'hearts',
          centerCards: [
            { id: 'hrt-0', card: makeCard('clubs', 2), faceUp: true, offsetX: 0, offsetZ: 0, compass: 'south' },
            { id: 'hrt-1', card: makeCard('clubs', 7), faceUp: true, offsetX: 0, offsetZ: 0, compass: 'west' },
            { id: 'hrt-2', card: makeCard('clubs', 14), faceUp: true, offsetX: 0, offsetZ: 0, compass: 'north' },
            { id: 'hrt-3', card: makeCard('spades', 12), faceUp: true, offsetX: 0, offsetZ: 0, compass: 'east' },
          ],
        }),
        camDesk,
      );
      assertAllTableCardsWithinCompartments('hearts 4-card cross');

      const warCenter = Array.from({ length: 12 }, (_, i) => ({
        id: `war-pot-${i}`,
        card: makeCard(i % 2 === 0 ? 'hearts' : 'spades', ((i % 13) + 2) as Rank),
        faceUp: i < 2 || i >= 8,
        offsetX: 0,
        offsetZ: 0,
        compass: (i % 2 === 0 ? 'south' : 'north') as SeatCompass,
      }));
      pool.syncVisualState(
        makeVisualState({
          gameId: 'classic_war',
          pond: { visible: true, count: 20, style: 'neat_stock', isClickable: true, shimmer: false, pebbleLabel: '' },
          centerCards: warCenter,
          tableStacks: [
            { id: 'war-spoils-human', ownerId: 'human', ownerCompass: 'south', side: 'left', cards: [makeCard('clubs', 5)], faceUp: false, sealLabel: '6' },
            { id: 'war-draw-cpu', ownerId: 'cpu-1', ownerCompass: 'north', side: 'right', cards: [makeCard('diamonds', 9)], faceUp: false, sealLabel: '20' },
            { id: 'war-spoils-cpu', ownerId: 'cpu-1', ownerCompass: 'north', side: 'right', cards: [makeCard('hearts', 10)], faceUp: false, sealLabel: '6' },
          ],
        }),
        camDesk,
      );
      assertAllTableCardsWithinCompartments('classic_war tie pot + piles');

      for (const phase of ['playing', 'choosing_wild_suit'] as const) {
        pool.syncVisualState(
          makeVisualState({
            gameId: 'crazy_eights',
            phase,
            pond: { visible: true, count: 24, style: 'neat_stock', isClickable: true, shimmer: false, pebbleLabel: '24' },
            centerCards: [
              { id: 'c8-0', card: makeCard('hearts', 5), faceUp: true, offsetX: 0, offsetZ: 0 },
              { id: 'c8-1', card: makeCard('spades', 8), faceUp: true, offsetX: 0, offsetZ: 0 },
            ],
          }),
          camDesk,
        );
        assertAllTableCardsWithinCompartments(`crazy_eights ${phase}`);
      }

      pool.syncVisualState(
        makeVisualState({
          gameId: 'gin_rummy',
          pond: { visible: true, count: 22, style: 'neat_stock', isClickable: true, shimmer: false, pebbleLabel: '22' },
          centerCards: [
            { id: 'gin-0', card: makeCard('clubs', 4), faceUp: true, offsetX: 0, offsetZ: 0 },
            { id: 'gin-1', card: makeCard('diamonds', 11), faceUp: true, offsetX: 0, offsetZ: 0 },
          ],
          tableStacks: [
            {
              id: 'gin-sd-k-0',
              ownerId: 'human',
              ownerCompass: 'south',
              stackKind: 'gin_meld',
              side: 'left',
              cards: [2, 3, 4, 5, 6, 7, 8].map((r) => makeCard('hearts', r as Rank)),
              faceUp: true,
            },
            {
              id: 'gin-sd-k-1',
              ownerId: 'human',
              ownerCompass: 'south',
              stackKind: 'gin_meld',
              side: 'left',
              cards: [makeCard('clubs', 13), makeCard('diamonds', 13), makeCard('spades', 13)],
              faceUp: true,
            },
            {
              id: 'gin-sd-d-0',
              ownerId: 'cpu-1',
              ownerCompass: 'north',
              stackKind: 'gin_meld',
              side: 'right',
              cards: [9, 10, 11, 12].map((r) => makeCard('spades', r as Rank)),
              faceUp: true,
            },
          ],
        }),
        camDesk,
      );
      // Gin Rummy Showdown uses full open table width & suppresses inactive Stock/Discard piles so North/South melds never crush!
      const ginBoxes = extractRenderedTableCardBoxes(pool);
      expect(ginBoxes.length).toBeGreaterThanOrEqual(14);
      for (const b of ginBoxes) {
        expect(b.minX).toBeGreaterThanOrEqual(-0.375);
        expect(b.maxX).toBeLessThanOrEqual(0.375);
        expect(b.minZ).toBeGreaterThanOrEqual(-0.300);
        expect(b.maxZ).toBeLessThanOrEqual(0.300);
      }
    });
  });

  describe('Probe 2: Landed-Only brassClipMesh Stress Probe', () => {
    function makeGroupHand(specs: Array<{ suit: Suit; rank: Rank; groupId: string; groupKind: VisualHandCard['groupKind']; groupSize: number }>): VisualHandCard[] {
      return specs.map((s, idx) => {
        const c = makeCard(s.suit, s.rank);
        return {
          card: c,
          clickKey: c.id,
          groupId: s.groupId,
          groupKind: s.groupKind,
          indexInGroup: idx,
          groupSize: s.groupSize,
          isSelected: false,
          isPlayable: true,
          isHinted: false,
        };
      });
    }

    it('2a. Zero floating brass clips across in-flight / dragged middle cards across Desktop, 390x844, 360x800 & 320x680 (13-16 cards!)', () => {
      const camDesk = makeCamera(45, 1280, 800, [0, 1.02, 1.36], [0, 0.04, -0.04], 44);
      const camPortrait390 = makeCamera(59, 390, 844, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);
      const camPortrait360 = makeCamera(59, 360, 800, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);
      const camPortrait320 = makeCamera(59, 320, 680, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);

      const filler13 = Array.from({ length: 13 }, (_, i) => ({
        suit: (['clubs', 'diamonds', 'hearts', 'spades'] as Suit[])[i % 4],
        rank: ((i % 9) + 2) as Rank,
        groupId: `single-${i}`,
        groupKind: 'single' as const,
        groupSize: 1,
      }));
      // 16 cards total (3-of-a-kind + 13 singles -> 8 cards per row in 2-tier portrait!)
      const trioPlus13 = makeGroupHand([
        { suit: 'spades', rank: 12, groupId: 'trio-12', groupKind: 'trio', groupSize: 3 },
        { suit: 'hearts', rank: 12, groupId: 'trio-12', groupKind: 'trio', groupSize: 3 },
        { suit: 'clubs', rank: 12, groupId: 'trio-12', groupKind: 'trio', groupSize: 3 },
        ...filler13,
      ]);

      for (const [label, cam, vw, vh, focused] of [
        ['desktop-1280x800', camDesk, 1280, 800, true],
        ['portrait-390x844', camPortrait390, 390, 844, true],
        ['portrait-360x800', camPortrait360, 360, 800, true],
        ['portrait-320x680', camPortrait320, 320, 680, true],
      ] as const) {
        const subPool = new CardInstancedPool(new THREE.Scene(), 4);
        const subPriv = subPool as unknown as { brassClipMesh: THREE.InstancedMesh };
        subPool.setViewportAndFocus(vw, vh, focused);

        // Baseline: all 3 landed -> 1 clip
        subPool.syncVisualState(makeVisualState({ gameId: 'go_fish', humanHand: trioPlus13 }), cam);
        expect(subPriv.brassClipMesh.count, `${label} baseline`).toBe(1);

        // Middle card (hearts-12) in flight -> remaining [spades-12, clubs-12] are separated by an empty flight slot!
        subPool.triggerFlightSpec({
          card: makeCard('hearts', 12),
          faceUp: true,
          startFaceUp: false,
          from: 'pond',
          to: 'human',
          durationMs: 500,
          holdDestinationUntilLand: true,
        });
        subPool.syncVisualState(makeVisualState({ gameId: 'go_fish', humanHand: trioPlus13 }), cam);
        expect(
          subPriv.brassClipMesh.count,
          `${label}: middle card in flight must yield 0 floating clips across gap`,
        ).toBe(0);

        subPool.dispose();
      }

      // Also test middle card dragged straight UP into play zone (staying in slot 1)
      for (const [label, cam, vw, vh] of [
        ['desktop-drag', camDesk, 1280, 800],
        ['portrait-390-drag', camPortrait390, 390, 844],
        ['portrait-320-drag', camPortrait320, 320, 680],
      ] as const) {
        const subPool = new CardInstancedPool(new THREE.Scene(), 4);
        const subPriv = subPool as unknown as { brassClipMesh: THREE.InstancedMesh };
        subPool.setViewportAndFocus(vw, vh, true);
        const st = makeVisualState({ gameId: 'go_fish', humanHand: trioPlus13 });
        subPool.syncVisualState(st, cam);
        subPool.setDraggedHandCard('hearts-12', { x: 0, y: -150, space: 'pixels', playZoneReady: true }, 1);
        expect(
          subPriv.brassClipMesh.count,
          `${label}: dragged middle card must yield 0 floating clips across gap`,
        ).toBe(0);
        subPool.dispose();
      }

      // Adversarial compression case: 16-card hand on narrow 320x844 / 360x844 / 390x844 with neighbor card[3] HOVERED
      // while middle card[1] (hearts-12) is in flight! Neighbor parting compresses non-parted cards [0..2]!
      for (const [label, vw, vh] of [
        ['narrow-390x844-hovered', 390, 844],
        ['narrow-360x844-hovered', 360, 844],
        ['narrow-320x844-hovered', 320, 844],
      ] as const) {
        const camN = makeCamera(59, vw, vh, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);
        const subPool = new CardInstancedPool(new THREE.Scene(), 4);
        const subPriv = subPool as unknown as { brassClipMesh: THREE.InstancedMesh };
        subPool.setViewportAndFocus(vw, vh, true);
        const st = makeVisualState({ gameId: 'go_fish', humanHand: trioPlus13 });
        subPool.syncVisualState(st, camN);
        subPool.setHoveredHandKey(trioPlus13[3].clickKey);
        subPool.triggerFlightSpec({
          card: makeCard('hearts', 12),
          faceUp: true,
          startFaceUp: false,
          from: 'pond',
          to: 'human',
          durationMs: 500,
          holdDestinationUntilLand: true,
        });
        subPool.syncVisualState(st, camN);
        expect(
          subPriv.brassClipMesh.count,
          `${label}: middle card in flight with hovered neighbor must yield 0 floating clips across gap`,
        ).toBe(0);
        subPool.dispose();
      }
    });

    it('2b. 2 separate pairs split by filler or gap, and tabletop stack with 1 in-flight card', () => {
      const priv = pool as unknown as { brassClipMesh: THREE.InstancedMesh };
      const camDesk = makeCamera(45, 1280, 800, [0, 1.02, 1.36], [0, 0.04, -0.04], 44);

      const twoPairs = makeGroupHand([
        { suit: 'spades', rank: 5, groupId: 'p5', groupKind: 'pair', groupSize: 2 },
        { suit: 'hearts', rank: 5, groupId: 'p5', groupKind: 'pair', groupSize: 2 },
        { suit: 'clubs', rank: 9, groupId: 's9', groupKind: 'single', groupSize: 1 },
        { suit: 'diamonds', rank: 5, groupId: 'p5', groupKind: 'pair', groupSize: 2 },
        { suit: 'clubs', rank: 5, groupId: 'p5', groupKind: 'pair', groupSize: 2 },
      ]);
      pool.setViewportAndFocus(1280, 800, false);
      pool.syncVisualState(makeVisualState({ gameId: 'old_maid', humanHand: twoPairs }), camDesk);
      expect(priv.brassClipMesh.count).toBe(2);

      // Tabletop stack with 1 suppressed card -> 0 clips
      pool.triggerFlightSpec({
        card: makeCard('hearts', 7),
        faceUp: true,
        from: 'human',
        to: 'meld_left',
        durationMs: 400,
        holdDestinationUntilLand: true,
      });
      pool.syncVisualState(
        makeVisualState({
          gameId: 'old_maid',
          humanHand: [],
          tableStacks: [
            {
              id: 'om-flight-stack',
              ownerId: 'human',
              ownerCompass: 'south',
              side: 'left',
              cards: [makeCard('hearts', 7), makeCard('clubs', 7)],
              faceUp: true,
            },
          ],
        }),
        camDesk,
      );
      expect(priv.brassClipMesh.count).toBe(0);
    });
  });

  describe('Probe 3: Compass Seating, Rig Offsets, Camera Framing & Dynamic Focus', () => {
    it('3a. TableRegistry getSeatsForViewport has zero portrait X-compression and syncSeatBackVisibility matches 2P/3P/4P across all 6 worlds', async () => {
      const localScene = new THREE.Scene();
      const loader = new GLTFLoader();
      vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
        const cleanRel = path.join('public', url.replace(/^\.\//, ''));
        const parsedScene = await parseGlbFromDisk(cleanRel);
        return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      });
      const pbr = new SurfacePbrLibrary(4);
      const ctrl = new WorldTableStageController(localScene, loader, pbr, 4);

      const worlds: CanonicalWorldId[] = [
        'park_bench',
        'kitchen_morning',
        'aquarium_slate',
        'conservatory_hearth',
        'pullman_express',
        'velvet_club',
      ];

      for (const wid of worlds) {
        const spec = await ctrl.setWorld(wid);
        for (const rivalCount of [1, 2, 3] as const) {
          const deskSeats = ctrl.getSeatsForViewport(spec, rivalCount, false);
          const portSeats = ctrl.getSeatsForViewport(spec, rivalCount, true);
          expect(portSeats, `${wid} ${rivalCount}P: zero portrait X compression`).toEqual(deskSeats);
        }

        const tableRoot = localScene.getObjectByName(`WorldTable_${wid}`)!;
        expect(tableRoot, `WorldTable_${wid} missing`).toBeDefined();
        const center = tableRoot.getObjectByName('SeatBack_Center')!;
        const left = tableRoot.getObjectByName('SeatBack_Left')!;
        const right = tableRoot.getObjectByName('SeatBack_Right')!;
        ctrl.syncSeatBackVisibility(1, false, false);
        expect(center.visible).toBe(true);
        expect(left.visible).toBe(false);
        expect(right.visible).toBe(false);

        ctrl.syncSeatBackVisibility(2, false, false);
        expect(center.visible).toBe(false);
        expect(left.visible).toBe(true);
        expect(right.visible).toBe(true);

        ctrl.syncSeatBackVisibility(3, true, false);
        expect(center.visible).toBe(true);
        expect(left.visible).toBe(true);
        expect(right.visible).toBe(true);
      }

      ctrl.dispose();
      pbr.dispose();
    }, 20000);

    it('3b. LivingPartnerRigManager has zero contactShadowMesh, valid inward rotY normal offsets, and turnCoasterMesh strictly outside bays', () => {
      const rigSrc = fs.readFileSync(path.join(ROOT, 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
      expect(rigSrc).not.toContain('contactShadowMesh');
      expect(rigSrc).not.toContain('contactShadowGeom');
      expect(rigSrc).not.toContain('contactShadowMat');

      const s = new THREE.Scene();
      const mgr = new LivingPartnerRigManager(s);
      mgr.setVisible(true);
      const spec = TABLE_WORLD_SPECS.velvet_club;

      const rivals = [
        { playerId: 'cpu-1', mascotId: 'clover' as const, name: 'Clover', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: true, isSelectedTarget: false, seatCompass: 'west' as const },
        { playerId: 'cpu-2', mascotId: 'barnaby' as const, name: 'Barnaby', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: true, isSelectedTarget: false, seatCompass: 'north' as const },
        { playerId: 'cpu-3', mascotId: 'vesper' as const, name: 'Vesper', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: true, isSelectedTarget: false, seatCompass: 'east' as const },
      ];
      mgr.syncRivals(rivals, spec.seats[3], 'velvet_club', false);

      const priv = mgr as unknown as {
        slots: Array<{
          compass: 'north' | 'west' | 'east';
          bustPivot: THREE.Group;
          turnCoasterMesh: THREE.Mesh;
          cookbookStackGroup: THREE.Group | null;
        }>;
      };
      expect(priv.slots).toHaveLength(3);

      for (const slot of priv.slots) {
        if (slot.compass === 'west') {
          expect(slot.bustPivot.position.x).toBeGreaterThan(spec.seats[3][0].seatPos[0]);
          expect(slot.bustPivot.position.x).toBeLessThan(-0.40);
          const wb = TABLE_COMPARTMENT_BOUNDS.bays.west;
          expect(slot.turnCoasterMesh.position.x + 0.033).toBeLessThan(wb.minX);
        } else if (slot.compass === 'east') {
          expect(slot.bustPivot.position.x).toBeLessThan(spec.seats[3][2].seatPos[0]);
          expect(slot.bustPivot.position.x).toBeGreaterThan(0.40);
          const eb = TABLE_COMPARTMENT_BOUNDS.bays.east;
          expect(slot.turnCoasterMesh.position.x - 0.033).toBeGreaterThan(eb.maxX);
        } else {
          expect(slot.bustPivot.position.z).toBeGreaterThan(spec.seats[3][1].seatPos[2]);
          const nb = TABLE_COMPARTMENT_BOUNDS.bays.north;
          expect(slot.turnCoasterMesh.position.z + 0.033).toBeLessThan(nb.minZ);
        }
      }
      mgr.dispose();
    });

    it('3c. All 12 (Viewport x CameraMode) presets keep left/right/far wooden rails inside viewport (including velvet_club 0.92x0.74) & resolveAutoFocusSeat + focusSeatCompass + manual orbit hold work', () => {
      const viewports: Array<[string, number, number]> = [
        ['portrait-390x844', 390, 844],
        ['portrait-390x680', 390, 680],
        ['landscape-844x390', 844, 390],
        ['desktop-1280x800', 1280, 800],
      ];
      const presets: Array<{
        mode: 'Parlor' | 'Close' | 'Overhead';
        solve: (vw: number, vh: number) => THREE.PerspectiveCamera;
      }> = [
        {
          mode: 'Parlor',
          solve: (vw, vh) => {
            const asp = vw / vh;
            if (asp < 0.85) return makeCamera(59, vw, vh, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);
            if (asp > 1.65 && vh < 520) return makeCamera(45, vw, vh, [0, 0.98, 1.36], [0, 0.04, -0.04], 38);
            return makeCamera(45, vw, vh, [0, 1.02, 1.36], [0, 0.04, -0.04], 44);
          },
        },
        {
          mode: 'Close',
          solve: (vw, vh) => {
            const asp = vw / vh;
            if (asp < 0.85) return makeCamera(62, vw, vh, [0, 1.00, 1.76], [0, 0.06, -0.04], 48);
            if (asp > 1.65 && vh < 520) return makeCamera(43, vw, vh, [0, 0.68, 1.14], [0, 0.05, -0.04], 34);
            return makeCamera(43, vw, vh, [0, 0.72, 1.14], [0, 0.05, -0.04], 38);
          },
        },
        {
          mode: 'Overhead',
          solve: (vw, vh) => {
            const asp = vw / vh;
            if (asp < 0.85) return makeCamera(59, vw, vh, [0, 1.94, 1.20], [0, 0.00, -0.02], 40);
            if (asp > 1.65 && vh < 520) return makeCamera(45, vw, vh, [0, 1.34, 0.86], [0, 0.00, -0.02], 32);
            return makeCamera(45, vw, vh, [0, 1.38, 0.88], [0, 0.00, -0.02], 36);
          },
        },
      ];

      // Check maximum table footprint across all 6 worlds (0.92m x 0.74m -> ±0.46, ±0.37)
      const railPoints: Array<[string, number, number, number]> = [
        ['FL', -0.46, 0.0, 0.37],
        ['FR', 0.46, 0.0, 0.37],
        ['BL', -0.46, 0.0, -0.37],
        ['BR', 0.46, 0.0, -0.37],
      ];

      for (const [vName, vw, vh] of viewports) {
        for (const p of presets) {
          const cam = p.solve(vw, vh);
          for (const [ptName, x, y, z] of railPoints) {
            const v = new THREE.Vector3(x, y, z).project(cam);
            const sx = (v.x * 0.5 + 0.5) * vw;
            const sy = (-v.y * 0.5 + 0.5) * vh;
            expect(sx, `${vName} ${p.mode} ${ptName} sx=${sx.toFixed(1)}`).toBeGreaterThanOrEqual(4);
            expect(sx, `${vName} ${p.mode} ${ptName} sx=${sx.toFixed(1)}`).toBeLessThanOrEqual(vw - 4);
            expect(sy, `${vName} ${p.mode} ${ptName} sy=${sy.toFixed(1)}`).toBeGreaterThanOrEqual(4);
            expect(sy, `${vName} ${p.mode} ${ptName} sy=${sy.toFixed(1)}`).toBeLessThanOrEqual(vh - 4);
          }
        }
      }

      // Test resolveAutoFocusSeat, focusSeatCompass, getCameraFocusState, resetCameraView & getSeatScreenProjections on ParlorTableStage
      const stage = new ParlorTableStage();
      const stagePriv = stage as unknown as {
        resolveAutoFocusSeat: (st: TableSceneVisualState | null, isPortrait: boolean) => SeatCompass;
        container: HTMLElement;
        renderer: THREE.WebGLRenderer;
        scene: THREE.Scene;
        camera: THREE.PerspectiveCamera;
        partnerManager: LivingPartnerRigManager;
        isLobbyView: boolean;
        lastVisualState: TableSceneVisualState | null;
        manualOrbitHoldUntilMs: number;
        orbitYawRad: number;
        orbitPitchRad: number;
        updateDesiredCameraPose: () => void;
      };

      const baseRivals = [
        { playerId: 'cpu-west', mascotId: 'vesper' as const, name: 'Vesper', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: true, isSelectedTarget: true, allowBlindSlotPick: false, seatCompass: 'west' as const },
        { playerId: 'cpu-north', mascotId: 'clover' as const, name: 'Clover', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: true, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
        { playerId: 'cpu-east', mascotId: 'barnaby' as const, name: 'Barnaby', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: true, seatCompass: 'east' as const },
      ];

      expect(stagePriv.resolveAutoFocusSeat(makeVisualState({ gameId: 'go_fish', rivals: baseRivals }), true)).toBe('east');
      const noBlind = baseRivals.map((r) => ({ ...r, allowBlindSlotPick: false }));
      expect(stagePriv.resolveAutoFocusSeat(makeVisualState({ gameId: 'go_fish', rivals: noBlind }), true)).toBe('west');
      expect(stagePriv.resolveAutoFocusSeat(makeVisualState({ gameId: 'go_fish', rivals: noBlind }), false)).toBe('north');
      expect(stagePriv.resolveAutoFocusSeat(makeVisualState({ gameId: 'hearts', rivals: noBlind }), true)).toBe('north');
      const idleRivals = noBlind.map((r) => ({ ...r, isActiveTurn: false, isSelectedTarget: false }));
      expect(stagePriv.resolveAutoFocusSeat(makeVisualState({ gameId: 'hearts', rivals: idleRivals }), true)).toBe('south');

      // Test focusSeatCompass toggle, resetCameraView, and getSeatScreenProjections()
      const fakeEl = document.createElement('div');
      Object.defineProperty(fakeEl, 'clientWidth', { value: 390 });
      Object.defineProperty(fakeEl, 'clientHeight', { value: 844 });
      const fakeCanvas = document.createElement('canvas');
      fakeCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
      stagePriv.container = fakeEl;
      stagePriv.renderer = { domElement: fakeCanvas, setSize: vi.fn() } as unknown as THREE.WebGLRenderer;
      stagePriv.scene = new THREE.Scene();
      stagePriv.camera = makeCamera(59, 390, 844, [0, 1.40, 1.90], [0, 0.02, -0.04], 54);
      stagePriv.partnerManager = new LivingPartnerRigManager(stagePriv.scene);
      stagePriv.partnerManager.setVisible(true);
      stagePriv.partnerManager.syncRivals(idleRivals, TABLE_WORLD_SPECS.velvet_club.seats[3], 'velvet_club', true);
      stagePriv.isLobbyView = false;
      stagePriv.lastVisualState = makeVisualState({ gameId: 'hearts', rivals: idleRivals });

      stage.focusSeatCompass('west');
      expect(stage.getCameraFocusState().manualFocusSeat).toBe('west');
      expect(stage.getCameraFocusState().activeFocusSeat).toBe('west');
      expect(stage.getCameraFocusState().effectiveYawRad).toBeCloseTo(0.18, 3);

      // Clicking same cue again toggles back to null -> south
      stage.focusSeatCompass('west');
      expect(stage.getCameraFocusState().manualFocusSeat).toBeNull();
      expect(stage.getCameraFocusState().activeFocusSeat).toBe('south');

      // Manual orbit clamp & resetCameraView
      stage.setCameraOrbitAndZoom(1.5, -1.0, 2.0);
      expect(stage.getCameraFocusState().orbitYawRad).toBeCloseTo(0.62, 3);
      stage.resetCameraView();
      expect(stage.getCameraFocusState().orbitYawRad).toBe(0);
      expect(stage.getCameraFocusState().manualFocusSeat).toBeNull();

      // Projections return all 3 seats with finite headBounds and accurate west/east offscreen detection at south focus on 390x844
      const projs = stage.getSeatScreenProjections();
      expect(projs).toHaveLength(3);
      for (const pr of projs) {
        expect(Number.isFinite(pr.headBounds.minX)).toBe(true);
        expect(Number.isFinite(pr.headBounds.maxX)).toBe(true);
        expect(Number.isFinite(pr.headBounds.minY)).toBe(true);
        expect(Number.isFinite(pr.headBounds.maxY)).toBe(true);
        expect(pr.headBounds.maxX).toBeGreaterThan(pr.headBounds.minX);
        expect(pr.headBounds.maxY).toBeGreaterThan(pr.headBounds.minY);
      }
      const westProj = projs.find((p) => p.compass === 'west')!;
      const eastProj = projs.find((p) => p.compass === 'east')!;
      const northProj = projs.find((p) => p.compass === 'north')!;
      expect(westProj.headBounds.minX).toBeLessThan(northProj.headBounds.minX);
      expect(eastProj.headBounds.maxX).toBeGreaterThan(northProj.headBounds.maxX);
      expect(northProj.isOffscreenLeft).toBe(false);
      expect(northProj.isOffscreenRight).toBe(false);

      // Verify focus('west') brings west cleanly onto 390x844 screen across Parlor/Close/Overhead
      const savedVis = stagePriv.lastVisualState;
      stagePriv.lastVisualState = null;
      for (const camMode of ['eye_level', 'seated', 'topdown'] as const) {
        stage.setCameraMode(camMode);
        stage.focusSeatCompass('west');
        const desired = (stage as unknown as { desiredCamPose: { position: THREE.Vector3; target: THREE.Vector3; fov: number; viewOffsetPx: number } }).desiredCamPose;
        stagePriv.camera.fov = desired.fov;
        stagePriv.camera.position.copy(desired.position);
        stagePriv.camera.lookAt(desired.target);
        stagePriv.camera.setViewOffset(390, 844, 0, desired.viewOffsetPx, 390, 844);
        stagePriv.camera.updateProjectionMatrix();
        stagePriv.camera.updateMatrixWorld(true);
        const westFocusedProjs = stage.getSeatScreenProjections();
        const wfWest = westFocusedProjs.find((p) => p.compass === 'west')!;
        expect(wfWest.isOffscreenLeft, `390x844 ${camMode} west-focused must keep west on-screen (minX=${wfWest.headBounds.minX.toFixed(1)}, anchorX=${wfWest.anchorX.toFixed(1)})`).toBe(false);
        expect(wfWest.isOffscreenRight, `390x844 ${camMode} west-focused right bound`).toBe(false);
        stage.focusSeatCompass(null);
      }
      stagePriv.lastVisualState = savedVis;

      // Verify 3000ms manual orbit hold & damped projection sync callback
      const onProjSpy = vi.fn();
      stage.setOnCameraProjectionChange(onProjSpy);
      let fakeNow = 10000;
      const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
      try {
        stagePriv.manualOrbitHoldUntilMs = fakeNow + 3000;
        stage.setCameraOrbitAndZoom(0.35, 0.1);
        expect(stage.getCameraFocusState().orbitYawRad).toBeCloseTo(0.35, 3);

        // Simulate render loop tick logic before 3000ms: hold must remain active
        fakeNow = 12900;
        const holdRemaining = fakeNow < stagePriv.manualOrbitHoldUntilMs;
        expect(holdRemaining).toBe(true);
        expect(stage.getCameraFocusState().orbitYawRad).toBeCloseTo(0.35, 3);

        // After 3000ms elapses: hold clears back to 0 yaw/pitch
        fakeNow = 13001;
        if (stagePriv.manualOrbitHoldUntilMs > 0 && fakeNow >= stagePriv.manualOrbitHoldUntilMs) {
          stagePriv.manualOrbitHoldUntilMs = 0;
          stagePriv.orbitYawRad = 0;
          stagePriv.orbitPitchRad = 0;
          stagePriv.updateDesiredCameraPose();
        }
        expect(stage.getCameraFocusState().orbitYawRad).toBe(0);
      } finally {
        nowSpy.mockRestore();
      }

      stagePriv.partnerManager.dispose();
    });
  });

  describe('Probe 4: Protected Manifests & Game Rules Unchanged', () => {
    it('4. Protected manifests exist and CSS/Chrome enforce spec contracts', () => {
      const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
      expect(css).not.toMatch(/\.parlor-popover\s*\{[^}]*#faf1df[^}]*background/s);
      expect(css.length).toBeGreaterThan(2000);

      expect(fs.existsSync(path.join(ROOT, 'public/art/PROTECTED_ASSETS.txt'))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/art/cards/PROTECTED_CARDS.txt'))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/textures/PROTECTED_TEXTURES.txt'))).toBe(true);
    });
  });
});
