// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MASCOTS_CATALOG } from '../../src/core/catalog';
import type { Card } from '../../src/core/types';
import {
  CHIP_DENOMINATIONS,
  DEFAULT_ATMOSPHERE_MOOD,
  DIRECTOR_GAMEPLAY_BEAT_TYPES,
  DIRECTOR_SHOT_PRESETS,
  PokerBlackjackPropsRig,
  clampAtmosphereMood,
  decomposeChipsToStacks,
  normalizeDirectorShotRequest,
  normalizePokerSeatKey,
  resolveDirectorBeatPlan,
  type PokerBlackjackVisualState,
} from '../../src/scene';
import { CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';
import {
  LivingPartnerRigManager,
  V3_CARD_FAN_Z_OFFSET,
  V3_GRIP_CAP_Z_CLEARANCE,
  V3_GRIP_RIGS,
} from '../../src/scene/partners/LivingPartnerRig';
import {
  POKER_CHIP_ELLIPSE_BOUNDS,
  POKER_PUCK_METALNESS,
  POKER_PUCK_ROUGHNESS,
} from '../../src/scene/props/PokerBlackjackPropsRig';
import { SurfacePbrLibrary } from '../../src/scene/tables/SurfacePbrFactory';
import {
  DEFAULT_POKER_ANCHORS,
  TABLE_WORLD_SPECS,
  WorldTableStageController,
} from '../../src/scene/tables/TableRegistry';

const ROOT = path.resolve(__dirname, '../..');

function installCanvas2dMock(): void {
  const proto = HTMLCanvasElement.prototype;
  vi.spyOn(proto, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    contextId: string,
  ) {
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
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      ellipse: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => {},
      setLineDash: () => {},
      clip: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      rotate: () => {},
      drawImage: () => {},
      fillText: () => {},
      strokeText: () => {},
      lineJoin: 'miter',
      measureText: (txt: string) => ({ width: txt.length * 10 }),
      createLinearGradient: () => gradStub,
      createRadialGradient: () => gradStub,
      createImageData: (iw: number, ih: number) => ({
        width: iw,
        height: ih,
        data: new Uint8ClampedArray(iw * ih * 4),
      }),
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
    loader.parse(
      copy.buffer,
      '',
      (gltf) => resolve(gltf.scene),
      (err) => reject(err),
    );
  });
}

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('Stage 5 — Living-World Cast/Decks Audit, Broadcast Director Contract & Poker/Blackjack Props Rig', () => {
  beforeEach(() => {
    installCanvas2dMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. All 10 MASCOTS_CATALOG entries enable V3 west seats & expression sheets with verified files on disk', () => {
    expect(MASCOTS_CATALOG).toHaveLength(10);
    const requiredFiles = [
      'west_3q.webp',
      'west_grip_cap.webp',
      'west_3q_blink_eyes.webp',
      'expr_core_2x2.webp',
      'expr_react_2x2.webp',
      'actions_core_2x2.webp',
      'meta.json',
    ];
    for (const mascot of MASCOTS_CATALOG) {
      expect(mascot.v3HasWestSeat, `${mascot.id} missing v3HasWestSeat`).toBe(true);
      expect(mascot.v3HasExprSheets, `${mascot.id} missing v3HasExprSheets`).toBe(true);
      expect(mascot.v3CharDir, `${mascot.id} missing v3CharDir`).toBeTruthy();
      const charDir = path.join(ROOT, 'public', mascot.v3CharDir!.replace(/^\.\//, ''));
      expect(fs.existsSync(charDir), `Missing dir for ${mascot.id}: ${charDir}`).toBe(true);
      for (const relFile of requiredFiles) {
        const full = path.join(charDir, relFile);
        expect(fs.existsSync(full), `Missing ${relFile} for ${mascot.id}`).toBe(true);
        expect(fs.statSync(full).size, `Empty file ${relFile} for ${mascot.id}`).toBeGreaterThan(64);
      }
    }
  });

  it('2. All 10 public/art/decks_v3/* decks contain 12/12 distinct court plates with non-zero byte differences across suits', () => {
    const decksRoot = path.join(ROOT, 'public/art/decks_v3');
    const deckDirs = fs
      .readdirSync(decksRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);

    expect(deckDirs).toHaveLength(10);
    const ranks = ['jack', 'queen', 'king'] as const;
    const suits = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

    for (const deckName of deckDirs) {
      const courtBuffers = new Map<string, Buffer>();
      for (const rk of ranks) {
        for (const st of suits) {
          const fname = `${rk}_${st}.webp`;
          const full = path.join(decksRoot, deckName, fname);
          expect(fs.existsSync(full), `Missing court plate ${deckName}/${fname}`).toBe(true);
          const buf = fs.readFileSync(full);
          expect(buf.byteLength, `Tiny court plate ${deckName}/${fname}`).toBeGreaterThan(1024);
          courtBuffers.set(fname, buf);
        }
      }
      expect(courtBuffers.size).toBe(12);

      // Verify all 4 Queens (and all 12 courts) are byte-distinct within each deck!
      const queenNames = suits.map((s) => `queen_${s}.webp`);
      for (let i = 0; i < queenNames.length; i += 1) {
        for (let j = i + 1; j < queenNames.length; j += 1) {
          const a = courtBuffers.get(queenNames[i])!;
          const b = courtBuffers.get(queenNames[j])!;
          expect(
            Buffer.compare(a, b) !== 0,
            `${deckName}: ${queenNames[i]} and ${queenNames[j]} are byte-identical!`,
          ).toBe(true);
        }
      }
      const allEntries = [...courtBuffers.entries()];
      for (let i = 0; i < allEntries.length; i += 1) {
        for (let j = i + 1; j < allEntries.length; j += 1) {
          expect(
            Buffer.compare(allEntries[i][1], allEntries[j][1]) !== 0,
            `${deckName}: ${allEntries[i][0]} and ${allEntries[j][0]} are byte-identical!`,
          ).toBe(true);
        }
      }
    }
  });

  it('3. public/models/blackjack_shoe.glb exists, is <= 85 KB, has <= 5 draw primitives, and contains all 5 named sub-meshes', async () => {
    const glbPath = path.join(ROOT, 'public/models/blackjack_shoe.glb');
    expect(fs.existsSync(glbPath), 'Missing public/models/blackjack_shoe.glb').toBe(true);
    const sizeBytes = fs.statSync(glbPath).size;
    expect(sizeBytes).toBeGreaterThan(2048);
    expect(sizeBytes).toBeLessThanOrEqual(85 * 1024);

    const scene = await parseGlbFromDisk('public/models/blackjack_shoe.glb');
    const expectedNodes = [
      'shoe_body',
      'shoe_card_wedge',
      'discard_tray',
      'discard_stack',
      'cut_card_marker',
    ];
    for (const nodeName of expectedNodes) {
      expect(scene.getObjectByName(nodeName), `Missing node ${nodeName} in blackjack_shoe.glb`).toBeDefined();
    }
    let meshPrimCount = 0;
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshPrimCount += 1;
      }
    });
    expect(meshPrimCount).toBeLessThanOrEqual(5);
  });

  it('4. DirectorVisualContract normalizes camera shots, clamps atmosphere moods, maps 6-max seats, and plans all 13 beats', () => {
    expect(DIRECTOR_GAMEPLAY_BEAT_TYPES).toHaveLength(13);
    expect(DIRECTOR_SHOT_PRESETS).toHaveLength(7);

    // Shot clamping & defaults
    const clampedShot = normalizeDirectorShotRequest({
      preset: 'close_up_rival',
      focusSeatOrId: 'north',
      yawOffsetRad: 9.9,
      pitchOffsetRad: -5.0,
      zoomFactor: 0.1,
      fov: 120,
      blendMs: -100,
      holdMs: 999999,
    });
    expect(clampedShot.yawOffsetRad).toBeLessThanOrEqual(0.72);
    expect(clampedShot.pitchOffsetRad).toBeGreaterThanOrEqual(-0.24);
    expect(clampedShot.zoomFactor).toBeGreaterThanOrEqual(0.62);
    expect(clampedShot.fov).toBe(72);
    expect(clampedShot.blendMs).toBe(0);
    expect(clampedShot.holdMs).toBe(15000);

    // Atmosphere mood clamping
    const neutral = clampAtmosphereMood(null);
    expect(neutral).toEqual(DEFAULT_ATMOSPHERE_MOOD);
    const extreme = clampAtmosphereMood({
      hearthFlare: 99,
      rainIntensity: -4,
      causticPulse: Number.NaN,
      spotlightFocus: 0.01,
      sunbeamWarmth: 50,
      tensionVignette: 3.5,
    });
    expect(extreme.hearthFlare).toBe(2.2);
    expect(extreme.rainIntensity).toBe(0.15);
    expect(extreme.causticPulse).toBe(1.0);
    expect(extreme.spotlightFocus).toBe(0.35);
    expect(extreme.sunbeamWarmth).toBe(2.0);
    expect(extreme.tensionVignette).toBe(1.0);

    // 6-Max seat alias mapping
    expect(normalizePokerSeatKey('west')).toBe('west_near');
    expect(normalizePokerSeatKey('north_west')).toBe('west_far');
    expect(normalizePokerSeatKey('north_east')).toBe('east_far');
    expect(normalizePokerSeatKey('east')).toBe('east_near');
    expect(normalizePokerSeatKey('south')).toBe('south');
    expect(normalizePokerSeatKey('north')).toBe('north');

    // All 13 beats resolve into meaningful plans
    for (const beatType of DIRECTOR_GAMEPLAY_BEAT_TYPES) {
      const plan = resolveDirectorBeatPlan({
        type: beatType,
        actorSeatOrId: 'north',
        isQueenCard: true,
        allowCameraCue: true,
      });
      const hasEffect = Boolean(
        plan.expression ||
          plan.action ||
          plan.gaze ||
          plan.triggerRiffleShuffle ||
          plan.mood ||
          plan.cameraCue,
      );
      expect(hasEffect, `Beat ${beatType} produced empty plan`).toBe(true);
    }
    expect(resolveDirectorBeatPlan({ type: 'hand_deal_shuffle' }).triggerRiffleShuffle).toBe(true);
    expect(
      resolveDirectorBeatPlan({ type: 'hand_showdown_start', allowCameraCue: true }).cameraCue?.preset,
    ).toBe('showdown_overhead');
  });

  it('5. Poker chip denomination breakdown (decomposeChipsToStacks) reconciles exact values across $500/$100/$25/$5/$1', () => {
    expect(CHIP_DENOMINATIONS.map((d) => d.value)).toEqual([1, 5, 25, 100, 500]);
    expect(decomposeChipsToStacks(0)).toEqual([]);
    expect(decomposeChipsToStacks(-50)).toEqual([]);

    const exact631 = decomposeChipsToStacks(631);
    const sum631 = exact631.reduce((acc, col) => acc + col.value * col.count, 0);
    expect(sum631).toBe(631);
    expect(exact631.map((c) => c.value)).toEqual([500, 100, 25, 5, 1]);

    // Large stack caps physical chip count cleanly while preserving column height <= 12
    const huge = decomposeChipsToStacks(50000, 24, 12);
    const totalPhysical = huge.reduce((acc, c) => acc + c.count, 0);
    expect(totalPhysical).toBeLessThanOrEqual(24);
    expect(huge.every((c) => c.count <= 12)).toBe(true);
  });

  it('6. PokerBlackjackPropsRig keeps 0 draw calls when inactive and drives chips, pucks, split lanes & shoe live when active', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      if (url.includes('blackjack_shoe.glb')) {
        const parsed = await parseGlbFromDisk('public/models/blackjack_shoe.glb');
        return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      }
      throw new Error('skip non-shoe in unit test');
    });

    const rig = new PokerBlackjackPropsRig(scene, loader, 4);
    expect(rig.isActive()).toBe(false);
    expect(rig.root.visible).toBe(false);
    expect(rig.getRenderedChipCount()).toBe(0);

    // Poker 6-Max sync
    const pokerState: PokerBlackjackVisualState = {
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'east',
      bigBlindSeat: 'south',
      pokerPotChips: 385,
      pokerSidePots: [125],
      seatStackChips: {
        south: 1200,
        west: 850,
        north_west: 640,
        north: 920,
        north_east: 410,
        east: 1500,
      },
      seatBetChips: { south: 50, north: 50, east: 25 },
    };
    rig.syncVisualState(pokerState);
    expect(rig.isActive()).toBe(true);
    expect(rig.root.visible).toBe(true);
    expect(rig.getRenderedChipCount()).toBeGreaterThan(15);
    expect(rig.getRenderedPuckCount()).toBe(3);

    // Verify 1-draw InstancedClayChips uses lean 14-seg procedural beveled chip (<= 100 tris/chip)
    const chipMesh = rig.root.getObjectByName('InstancedClayChips') as THREE.InstancedMesh;
    expect(chipMesh?.isInstancedMesh).toBe(true);
    const chipTris = (chipMesh.geometry.getIndex()?.count ?? 0) / 3;
    expect(chipTris).toBeGreaterThan(20);
    expect(chipTris).toBeLessThanOrEqual(100);
    expect(chipTris * rig.getRenderedChipCount()).toBeLessThanOrEqual(7500);

    // Verify ALL 3 pucks (D, SB, BB) render via 1 single InstancedMesh draw call (3x1 atlas!)
    const pucksMesh = rig.root.getObjectByName('PokerPucksInstanced') as THREE.InstancedMesh;
    expect(pucksMesh?.isInstancedMesh).toBe(true);
    expect(pucksMesh.visible).toBe(true);
    expect(pucksMesh.count).toBe(3);
    expect(rig.root.getObjectByName('DealerPuck_D')?.visible).toBe(true);
    expect(rig.root.getObjectByName('SmallBlindPuck_SB')?.visible).toBe(true);
    expect(rig.root.getObjectByName('BigBlindPuck_BB')?.visible).toBe(true);
    expect(rig.root.getObjectByName('BlackjackInsuranceArcRail')?.visible).toBe(false);

    // Blackjack mode with 4 split hands, insurance rail & shoe depletion + dealer peek
    const sampleCard: Card = { id: 'spades-14', suit: 'spades', rank: 14 };
    rig.syncVisualState({
      mode: 'blackjack',
      blackjackInsuranceActive: true,
      blackjackShoe: {
        totalCards: 312,
        remainingCards: 156,
        cutCardDepthCards: 60,
        dealerPeekingHoleCard: true,
      },
      blackjackSplitHands: [
        { handIndex: 0, betChips: 50, cards: [sampleCard], isActive: true },
        { handIndex: 1, betChips: 100, cards: [sampleCard], doubleDownCardId: sampleCard.id },
        { handIndex: 2, betChips: 25, cards: [sampleCard] },
        { handIndex: 3, betChips: 75, cards: [sampleCard] },
      ],
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(rig.isDealerPeekingHoleCard()).toBe(true);
    expect(rig.getRenderedPuckCount()).toBe(0);
    expect(rig.root.getObjectByName('BlackjackInsuranceArcRail')?.visible).toBe(true);
    const shoePivot = rig.root.getObjectByName('BlackjackShoePivot');
    const discardPivot = rig.root.getObjectByName('BlackjackDiscardPivot');
    expect(shoePivot).toBeDefined();
    expect(discardPivot).toBeDefined();
    expect(shoePivot!.position.x).toBeCloseTo(0.26, 3);
    expect(shoePivot!.position.z).toBeCloseTo(-0.20, 3);
    expect(shoePivot!.rotation.y).toBeCloseTo(-0.24, 3);
    expect(discardPivot!.position.x).toBeCloseTo(-0.26, 3);
    expect(discardPivot!.position.z).toBeCloseTo(-0.20, 3);
    expect(discardPivot!.rotation.y).toBeCloseTo(0.24, 3);
    const shoeWedge = rig.root.getObjectByName('shoe_card_wedge');
    const discardStack = rig.root.getObjectByName('discard_stack');
    expect(shoeWedge).toBeDefined();
    expect(discardStack).toBeDefined();
    expect(shoeWedge!.scale.z).toBeCloseTo(0.5, 1);
    expect(discardStack!.scale.y).toBeCloseTo(0.5, 1);

    // Deactivating returns cleanly to 0 draw calls
    rig.syncVisualState({ mode: 'inactive' });
    expect(rig.isActive()).toBe(false);
    expect(rig.root.visible).toBe(false);
    expect(rig.getRenderedChipCount()).toBe(0);

    rig.dispose();
  });

  it('7. CardInstancedPool corner-squeeze, riffle shuffle, Blackjack split lanes & 90-deg double-down + LivingPartnerRigManager Old Maid hover tells / Director hooks work cleanly', () => {
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.06, 40);
    cam.position.set(0, 1.0, 1.48);
    cam.lookAt(0, 0.08, -0.12);
    cam.updateMatrixWorld(true);

    const baseState = {
      gameId: 'go_fish' as const,
      worldId: 'park_bench' as const,
      deckId: 'hoyle_heritage' as const,
      isHumanTurn: true,
      isHandFocusReady: false,
      phase: 'playing' as const,
      pond: {
        visible: true,
        count: 20,
        style: 'neat_stock' as const,
        isClickable: true,
        shimmer: false,
        pebbleLabel: '20',
      },
      centerCards: [],
      tableStacks: [],
      rivals: [],
      humanHand: [],
      scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };

    // 7a. Verify physical riffle shuffle renders 16 cards in existing pool (0 extra meshes/draws!)
    cardPool.triggerRiffleShuffleCut(550);
    expect(cardPool.isRiffleShuffleActive()).toBe(true);
    expect(cardPool.hasActiveFlights()).toBe(true);
    cardPool.syncVisualState(baseState, cam);
    const cardMesh = scene.getObjectByName('CardInstancedPoolRoot')?.children.find(
      (c) => (c as THREE.InstancedMesh).isInstancedMesh,
    ) as THREE.InstancedMesh;
    expect(cardMesh).toBeDefined();
    expect(cardMesh.geometry.getAttribute('aCornerSqueeze')).toBeDefined();
    expect(cardMesh.count).toBe(22);

    // 7b. Verify Poker community cards + corner-squeeze attribute propagation
    const aceSpades: Card = { id: 'spades-14', suit: 'spades', rank: 14 };
    const kingHearts: Card = { id: 'hearts-13', suit: 'hearts', rank: 13 };
    const tenClubs: Card = { id: 'clubs-10', suit: 'clubs', rank: 10 };
    cardPool.setHoleCardSqueeze(aceSpades.id, 0.85);
    expect(cardPool.getHoleCardSqueeze(aceSpades.id)).toBeCloseTo(0.85, 3);
    cardPool.syncPokerBlackjackVisuals({
      mode: 'blackjack',
      communityCards: [aceSpades],
      holeCardSqueeze: { [aceSpades.id]: 0.72 },
      blackjackSplitHands: [
        { handIndex: 0, betChips: 50, cards: [kingHearts, tenClubs], doubleDownCardId: tenClubs.id, isActive: true },
        { handIndex: 1, betChips: 50, cards: [aceSpades] },
      ],
    });
    cardPool.syncVisualState({ ...baseState, pond: { ...baseState.pond, visible: false, count: 0 } }, cam);
    const squeezeAttr = cardMesh.geometry.getAttribute('aCornerSqueeze') as THREE.InstancedBufferAttribute;
    let maxSqueezeWritten = 0;
    for (let i = 0; i < cardMesh.count; i += 1) {
      maxSqueezeWritten = Math.max(maxSqueezeWritten, squeezeAttr.getX(i));
    }
    expect(maxSqueezeWritten).toBeCloseTo(0.72, 2);
    cardPool.clearHoleCardSqueezes();
    expect(cardPool.getHoleCardSqueeze(aceSpades.id)).toBe(0);

    // 7b-2. Verify Director close_up_rival human hand hide/restore cleanly suppresses South foreground hand
    const mockRect = { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 } as DOMRect;
    const stateWithHand = {
      ...baseState,
      pond: { ...baseState.pond, visible: false, count: 0 },
      humanHand: [
        { card: aceSpades, clickKey: 'c0', isPlayable: true, isSelected: false },
        { card: kingHearts, clickKey: 'c1', isPlayable: true, isSelected: false },
      ],
    };
    cardPool.syncPokerBlackjackVisuals(null);
    cardPool.syncVisualState(stateWithHand, cam);
    expect(cardPool.getHandCardScreenBounds(cam, mockRect).length).toBe(2);
    cardPool.setDirectorHideHumanHand(true);
    expect(cardPool.isDirectorHideHumanHand()).toBe(true);
    expect(cardPool.getHandCardScreenBounds(cam, mockRect).length).toBe(0);
    cardPool.setDirectorHideHumanHand(false);
    expect(cardPool.isDirectorHideHumanHand()).toBe(false);
    expect(cardPool.getHandCardScreenBounds(cam, mockRect).length).toBe(2);
    cardPool.dispose();

    // 7c. Verify LivingPartnerRigManager Old Maid hover tells (honest vs bluffer) & Director hooks
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const seats2 = TABLE_WORLD_SPECS.park_bench.seats[2];
    partnerMgr.syncRivals(
      [
        {
          playerId: 'cpu-gus',
          name: 'Gus',
          mascotId: 'barnaby',
          handCount: 5,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: false,
          compass: 'west',
        },
        {
          playerId: 'cpu-cleo',
          name: 'Cleo',
          mascotId: 'vesper',
          handCount: 5,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: false,
          compass: 'east',
        },
      ],
      seats2,
      'park_bench',
      false,
      'classic_4',
    );
    const anchors = partnerMgr.getDirectorSeatWorldAnchors();
    expect(anchors).toHaveLength(2);
    expect(anchors[0].mascotId).toBe('barnaby');
    expect(anchors[1].mascotId).toBe('vesper');
    expect(partnerMgr.triggerOldMaidHoverTell('cpu-gus', true, 1.0, 0.4)).toBe(true);
    expect(partnerMgr.triggerOldMaidHoverTell('cpu-cleo', true, 1.0, -0.3)).toBe(true);
    expect(partnerMgr.triggerDirectorExpression('cpu-gus', 'shock_jolt', 1000)).toBe(true);
    expect(partnerMgr.triggerDirectorAction('cpu-cleo', 'poker_peek', 600)).toBe(true);
    expect(partnerMgr.setDirectorGazeTarget('cpu-gus', 'pot')).toBe(true);
    partnerMgr.update(1.2, 0.016, new THREE.Vector3(0, 1.0, 1.5));
    partnerMgr.dispose();
  });

  it('8. Zero inverted GLSL smoothstep(hi, lo, x) calls across all src/scene/**/*.ts shaders', () => {
    const sceneDir = path.join(ROOT, 'src/scene');
    const files = walkTsFiles(sceneDir);
    expect(files.length).toBeGreaterThan(8);

    const invertedHits: string[] = [];
    // Matches GLSL smoothstep(numA, numB, ...) while ignoring THREE.MathUtils.smoothstep(x, min, max)
    const glslSmoothstepRe = /(?<![.\w])smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = glslSmoothstepRe.exec(src)) !== null) {
        const edge0 = Number(match[1]);
        const edge1 = Number(match[2]);
        if (Number.isFinite(edge0) && Number.isFinite(edge1) && edge0 >= edge1) {
          const lineNum = src.slice(0, match.index).split('\n').length;
          const rel = path.relative(ROOT, file);
          invertedHits.push(`${rel}:${lineNum} -> ${match[0]}`);
        }
      }
    }

    expect(
      invertedHits,
      `Found inverted GLSL smoothstep(hi, lo, x) calls:\n${invertedHits.join('\n')}`,
    ).toEqual([]);
  });

  it('9. WorldTableStageController.setTableDecorativePropsVisible hides Conservatory hurricane lantern & restores cleanly', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      if (url.includes('conservatory_hearth_table.glb')) {
        const parsed = await parseGlbFromDisk('public/models/conservatory_hearth_table.glb');
        return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      }
      throw new Error(`unexpected GLB load: ${url}`);
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
    await ctrl.setWorld('conservatory_hearth');

    const tableRoot = scene.getObjectByName('WorldTable_conservatory_hearth');
    expect(tableRoot).toBeDefined();

    const findByMat = (matName: string): THREE.Mesh | undefined => {
      let found: THREE.Mesh | undefined;
      tableRoot!.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && (m.material as THREE.MeshStandardMaterial)?.name === matName) {
          if (/StaticTable/i.test(`${o.parent?.name ?? ''}_${o.name}`)) {
            found = m;
          }
        }
      });
      return found;
    };

    const glassMesh = findByMat('MasterGlassPBR');
    const smoothMesh = findByMat('MasterSmoothPBR');
    const metalMesh = findByMat('MasterMetallicPBR');
    expect(glassMesh?.visible).toBe(true);
    expect(smoothMesh?.visible).toBe(true);
    const origMetalIdxCount = metalMesh!.geometry.getIndex()!.count;

    // Hide decorative props for Blackjack mode -> glass lantern chimney, beeswax candle/espresso & lantern brass hidden!
    ctrl.setTableDecorativePropsVisible(false);
    expect(glassMesh!.visible).toBe(false);
    expect(smoothMesh!.visible).toBe(false);
    const hiddenMetalIdxCount = metalMesh!.geometry.getIndex()!.count;
    expect(hiddenMetalIdxCount).toBeLessThan(origMetalIdxCount);

    // Restore for Classic / Poker -> 100% exact geometry & visibility restored!
    ctrl.setTableDecorativePropsVisible(true);
    expect(glassMesh!.visible).toBe(true);
    expect(smoothMesh!.visible).toBe(true);
    expect(metalMesh!.geometry.getIndex()!.count).toBe(origMetalIdxCount);

    ctrl.dispose();
    pbr.dispose();
  });

  it('10. Stage 6 fixes: Hank westGripUv, co-planar grip Z clearance, per-venue lighting, portrait clearance, alias beats & indoor UV anti-barcode clamping', () => {
    // 10a. Hank the Mule (mochi) snug hoof grip UV, tighter West fan width & co-planar grip cap clearance (<= 0.008m over card fan)
    expect(V3_GRIP_RIGS.mochi?.westGripUv).toEqual([0.598, 0.494]);
    expect(V3_GRIP_RIGS.mochi?.westFanWidthScale).toBeCloseTo(0.78, 2);
    expect(V3_GRIP_CAP_Z_CLEARANCE).toBeLessThanOrEqual(0.008);
    expect(V3_CARD_FAN_Z_OFFSET).toBeLessThanOrEqual(0.015);

    // 10b. Per-venue character ambient lighting modulation across Aquarium / Velvet / Conservatory / Park
    const scene = new THREE.Scene();
    const mgr = new LivingPartnerRigManager(scene);
    mgr.setVisible(true);

    mgr.applyWorldLighting('aquarium_slate');
    const aqLight = mgr.getWorldLightingDebugState();
    expect(aqLight.ambientTint[2]).toBeGreaterThan(aqLight.ambientTint[0]); // Cool pelagic cyan tint

    mgr.applyWorldLighting('velvet_club');
    const velvetLight = mgr.getWorldLightingDebugState();
    expect(velvetLight.ambientTint[0]).toBeGreaterThan(velvetLight.ambientTint[2]); // Warm golden-amber bounce

    mgr.applyWorldLighting('conservatory_hearth');
    const consLight = mgr.getWorldLightingDebugState();
    expect(consLight.ambientTint[0]).toBeGreaterThan(consLight.ambientTint[2]); // Warm golden-amber bounce

    mgr.applyWorldLighting('park_bench');
    const parkLight = mgr.getWorldLightingDebugState();
    expect(parkLight.ambientTint[0]).toBeGreaterThanOrEqual(1.0);

    // 10c. Portrait clearance lifts North rival and pulls West/East card fans outward & upward cleanly
    const seats3 = TABLE_WORLD_SPECS.park_bench.seats[3];
    const rivals3 = [
      {
        playerId: 'cpu-hank',
        name: 'Hank',
        mascotId: 'mochi' as const,
        handCount: 6,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'west' as const,
      },
      {
        playerId: 'cpu-beau',
        name: 'Beau',
        mascotId: 'peacock' as const,
        handCount: 6,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'north' as const,
      },
      {
        playerId: 'cpu-camille',
        name: 'Camille',
        mascotId: 'chameleon' as const,
        handCount: 6,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'east' as const,
      },
    ];
    const desktopAnchors = mgr.syncRivals(rivals3, seats3, 'park_bench', false, 'classic_4');
    const portraitAnchors = mgr.syncRivals(rivals3, seats3, 'park_bench', true, 'classic_4');
    expect(portraitAnchors.get('cpu-beau')!.pos.y).toBeGreaterThan(desktopAnchors.get('cpu-beau')!.pos.y + 0.03);
    expect(portraitAnchors.get('cpu-hank')!.pos.y).toBeGreaterThan(0.03);
    expect(portraitAnchors.get('cpu-camille')!.pos.y).toBeGreaterThan(0.03);

    // 10d. Legacy alias beat payload `{ beat: 'hearts_queen_drop', actorSeat: 'north' }` resolves cleanly!
    const aliasPlan = resolveDirectorBeatPlan({
      beat: 'hearts_queen_drop',
      actorSeat: 'north',
      allowCameraCue: true,
    });
    expect(aliasPlan.expression).toBe('shock_jolt');
    expect(aliasPlan.action).toBe('toss_play');
    expect(aliasPlan.cameraCue?.focusSeatOrId).toBe('north');

    // 10e. Conservatory & all 5 indoor worlds eliminate rawV < 0 CLAMP_TO_EDGE vertical barcode smear
    const indoorSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrc).toContain('CONSERVATORY_Y_BOT = -1.32');
    expect(indoorSrc).toContain('clamp(rawV, 0.005, 0.995)');
    expect(indoorSrc).toContain('if (rawV < 0.015)');

    mgr.dispose();
  });

  it('11. Stage 6 fixes: setActiveSeatCount hides unoccupied 6-Max wing chairs (NW/NE) when rivalCount < 4', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      if (url.includes('velvet_club_table.glb')) {
        const parsed = await parseGlbFromDisk('public/models/velvet_club_table.glb');
        return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      }
      throw new Error(`unexpected GLB load: ${url}`);
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
    await ctrl.setWorld('velvet_club');
    ctrl.setTableLayoutMode('poker_6max');

    const tableRoot = scene.getObjectByName('WorldTable_velvet_club')!;
    const wings = tableRoot.getObjectByName('SeatBack_6MaxWings');
    const left = tableRoot.getObjectByName('SeatBack_Left');
    const right = tableRoot.getObjectByName('SeatBack_Right');
    const center = tableRoot.getObjectByName('SeatBack_Center');

    // With only 3 seated rivals in Poker 6-Max, extra wing chairs MUST stay hidden (zero unoccupied colliding chairs!)
    ctrl.setActiveSeatCount(3);
    if (wings) expect(wings.visible).toBe(false);
    if (left) expect(left.visible).toBe(true);
    if (right) expect(right.visible).toBe(true);
    if (center) expect(center.visible).toBe(true);

    // With 5 seated rivals (full 6-Max), wings appear and standard side chairs swap out cleanly
    ctrl.setActiveSeatCount(5);
    if (wings) expect(wings.visible).toBe(true);
    if (left) expect(left.visible).toBe(false);
    if (right) expect(right.visible).toBe(false);
    if (center) expect(center.visible).toBe(true);

    ctrl.dispose();
    pbr.dispose();
  });

  it('12. Stage 6 fixes: Poker & Blackjack mode isolation (zero classic piles), 1.72x community cards, hole-card squeeze, inner-felt chips & matte pucks', () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    const rig = new PokerBlackjackPropsRig(scene, loader, 4);
    const cardPool = new CardInstancedPool(scene, 4);
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.06, 40);
    cam.position.set(0, 1.0, 1.48);
    cam.lookAt(0, 0.08, -0.12);
    cam.updateMatrixWorld(true);

    // 12a. Poker matte enamel puck roughness/metalness & 1.72x community card scale
    expect(POKER_PUCK_ROUGHNESS).toBeGreaterThanOrEqual(0.75);
    expect(POKER_PUCK_METALNESS).toBeLessThanOrEqual(0.12);
    expect(DEFAULT_POKER_ANCHORS.communityCardScale).toBeGreaterThanOrEqual(1.15);

    const cards: Card[] = [
      { id: 'spades-14', suit: 'spades', rank: 14 },
      { id: 'hearts-13', suit: 'hearts', rank: 13 },
      { id: 'diamonds-12', suit: 'diamonds', rank: 12 },
      { id: 'clubs-11', suit: 'clubs', rank: 11 },
      { id: 'spades-10', suit: 'spades', rank: 10 },
      { id: 'hearts-14', suit: 'hearts', rank: 14 },
      { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
    ];

    // 12b. ALL emitted 6-Max Poker clay chips stay strictly inside inner felt ellipse (|x| <= 0.34, z in [-0.24, +0.26])
    rig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'east',
      bigBlindSeat: 'south',
      pokerPotChips: 450,
      pokerSidePots: [125, 75],
      seatStackChips: {
        south: 1200,
        west: 900,
        north_west: 750,
        north: 1100,
        north_east: 650,
        east: 1400,
      },
      seatBetChips: {
        south: 100,
        west: 100,
        north_west: 50,
        north: 100,
        north_east: 50,
        east: 100,
      },
    });
    const chipMesh = rig.root.getObjectByName('InstancedClayChips') as THREE.InstancedMesh;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    expect(chipMesh.count).toBeGreaterThan(25);
    for (let i = 0; i < chipMesh.count; i += 1) {
      chipMesh.getMatrixAt(i, mat);
      pos.setFromMatrixPosition(mat);
      expect(Math.abs(pos.x)).toBeLessThanOrEqual(POKER_CHIP_ELLIPSE_BOUNDS.maxAbsX + 0.002);
      expect(pos.z).toBeGreaterThanOrEqual(POKER_CHIP_ELLIPSE_BOUNDS.minZ - 0.002);
      expect(pos.z).toBeLessThanOrEqual(POKER_CHIP_ELLIPSE_BOUNDS.maxZ + 0.002);
    }

    // 12c. Poker isolation suppresses classic stock/discard/center/tableStacks & classic humanHand when pokerHoleCards provided
    const contaminatedClassicState = {
      gameId: 'gin_rummy' as const,
      worldId: 'velvet_club' as const,
      deckId: 'hoyle_heritage' as const,
      isHumanTurn: true,
      isHandFocusReady: false,
      phase: 'playing' as const,
      pond: {
        visible: true,
        count: 24,
        style: 'neat_stock' as const,
        isClickable: true,
        shimmer: false,
        pebbleLabel: '24',
      },
      centerCards: [
        {
          id: 'classic-discard',
          card: cards[0],
          faceUp: true,
          offsetX: 0.08,
          offsetZ: 0,
          isClickable: true,
        },
      ],
      tableStacks: [
        {
          id: 'classic-meld',
          label: 'Meld',
          cards: [cards[1], cards[2], cards[3]],
          faceUp: true,
          ownerCompass: 'south' as const,
        },
      ],
      rivals: [],
      humanHand: cards.map((c, idx) => ({
        card: c,
        clickKey: `h-${idx}`,
        isPlayable: true,
        isSelected: false,
      })),
      scorepad: { gameTitle: 'Gin Rummy', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };

    cardPool.syncPokerBlackjackVisuals({
      mode: 'poker',
      communityCards: cards.slice(0, 5),
      pokerHoleCards: cards.slice(5, 7),
      holeCardSqueeze: { [cards[5].id]: 0.68 },
    });
    cardPool.syncVisualState(contaminatedClassicState, cam);
    // Strictly 5 community cards + 2 poker hole cards = 7 table cards & 0 classic human hand cards!
    expect(cardPool.getDebugInstanceCounts()).toEqual({ tableCards: 7, handCards: 0 });

    // 12d. Blackjack isolation renders dealer cards + split hands ONLY (0 classic stock/discard/humanHand!)
    cardPool.syncPokerBlackjackVisuals({
      mode: 'blackjack',
      blackjackShoe: {
        totalCards: 312,
        remainingCards: 210,
        cutCardDepthCards: 52,
        dealerPeekingHoleCard: true,
      },
      blackjackDealerCards: [
        { card: cards[0], faceUp: true },
        { card: cards[1], faceUp: false },
      ],
      blackjackSplitHands: [
        { handIndex: 0, betChips: 50, cards: [cards[2], cards[3], cards[4]], doubleDownCardId: cards[4].id, isActive: true },
        { handIndex: 1, betChips: 50, cards: [cards[5], cards[6]] },
      ],
    });
    cardPool.syncVisualState(contaminatedClassicState, cam);
    // Strictly 2 dealer cards + 3 split-hand-0 cards + 2 split-hand-1 cards = 7 table cards & 0 classic human hand cards!
    expect(cardPool.getDebugInstanceCounts()).toEqual({ tableCards: 7, handCards: 0 });

    cardPool.dispose();
    rig.dispose();
  });

  it('13. Stage 6 fixes: showdown_overhead calibrated high-3/4 broadcast defaults & CSS closeup/landscape/portrait safe rules', () => {
    const showdown = normalizeDirectorShotRequest({ preset: 'showdown_overhead' });
    expect(showdown.pitchOffsetRad).toBeLessThanOrEqual(0.20);
    expect(showdown.zoomFactor).toBeGreaterThanOrEqual(1.04);

    const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
    expect(css).toContain('body.director-cinematic-closeup .table-above-hand-stack');
    expect(css).toContain('body:has(.table-spotlight-reveal) .parlor-dialogue-stage');
    expect(css).toContain('max-width: min(330px, 42vw)');
    expect(css).toContain('max-width: min(340px, 44vw)');
    // Ensure we never double-colon speaker names since ParlorTableChrome.ts already appends ':'
    expect(css).not.toMatch(/\.parlor-dialogue-line__speaker::after\s*\{[^}]*content:\s*['"]:/);
  });

  it('14. Stage 6 Gold-Master polish: upward face-down dealer peek, matte tabletop cards, inlaid gold Insurance Arc, distinct Poker pucks, North action fan-tuck & crisp CSS', () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    const rig = new PokerBlackjackPropsRig(scene, loader, 4);
    const cardPool = new CardInstancedPool(scene, 4);
    const mgr = new LivingPartnerRigManager(scene);
    mgr.setVisible(true);

    // 14a. Matte tabletop card material (roughness >= 0.85, envMapIntensity <= 0.15) eliminates overhead spotlight washout
    const cardRoot = scene.getObjectByName('CardInstancedPoolRoot')!;
    const tableCardMesh = cardRoot.children.find(
      (c) => (c as THREE.InstancedMesh).isInstancedMesh,
    ) as THREE.InstancedMesh;
    const cardMat = tableCardMesh.material as THREE.MeshStandardMaterial;
    expect(cardMat.roughness).toBeGreaterThanOrEqual(0.85);
    expect(cardMat.envMapIntensity).toBeLessThanOrEqual(0.15);

    // 14b. Peeking face-down Blackjack dealer hole card lifts +0.0045m & passes signed negative aCornerSqueeze (upward +Y dealer-facing corner, ZERO underground clip!)
    const camDesktop = new THREE.PerspectiveCamera(45, 1440 / 900, 0.06, 40);
    camDesktop.position.set(0, 1.0, 1.48);
    camDesktop.lookAt(0, 0.08, -0.12);
    camDesktop.updateMatrixWorld(true);
    const bjCards: Card[] = [
      { id: 'spades-14', suit: 'spades', rank: 14 },
      { id: 'hearts-13', suit: 'hearts', rank: 13 },
    ];
    cardPool.syncPokerBlackjackVisuals({
      mode: 'blackjack',
      blackjackShoe: {
        totalCards: 312,
        remainingCards: 260,
        cutCardDepthCards: 52,
        dealerPeekingHoleCard: true,
      },
      blackjackDealerCards: [
        { card: bjCards[0], faceUp: true },
        { card: bjCards[1], faceUp: false },
      ],
    });
    cardPool.syncVisualState(
      {
        gameId: 'hearts',
        worldId: 'conservatory_hearth',
        deckId: 'vegas_1968',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Blackjack', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camDesktop,
    );
    const sqAttr = tableCardMesh.geometry.getAttribute('aCornerSqueeze') as THREE.InstancedBufferAttribute;
    expect(tableCardMesh.count).toBe(2);
    expect(sqAttr.getX(0)).toBeCloseTo(0, 3);
    expect(sqAttr.getX(1)).toBeLessThan(-0.35);
    const holeMat = new THREE.Matrix4();
    const holePos = new THREE.Vector3();
    tableCardMesh.getMatrixAt(1, holeMat);
    holePos.setFromMatrixPosition(holeMat);
    expect(holePos.y).toBeGreaterThanOrEqual(0.0085);

    // 14c. Crisp inlaid gold-leaf Blackjack Insurance Arc material contract
    const arcMesh = rig.root.getObjectByName('BlackjackInsuranceArcRail') as THREE.Mesh;
    expect(arcMesh).toBeDefined();
    const arcMat = arcMesh.material as THREE.MeshBasicMaterial;
    expect(arcMat.map).toBeTruthy();
    expect(arcMat.opacity).toBeCloseTo(0.78, 2);
    expect(arcMat.depthWrite).toBe(false);
    expect(arcMat.polygonOffset).toBe(true);
    expect(arcMesh.visible).toBe(false);
    rig.syncVisualState({ mode: 'blackjack', blackjackInsuranceActive: true });
    expect(arcMesh.visible).toBe(true);

    // 14d. Distinct consecutive Poker puck anchors (zero bunching!), unclamped North SB clearance & clean Community-to-Pot Z separation
    expect(DEFAULT_POKER_ANCHORS.communitySlots[0][2]).toBeCloseTo(-0.068, 3);
    expect(DEFAULT_POKER_ANCHORS.mainPotPos[2]).toBeCloseTo(0.058, 3);
    expect(DEFAULT_POKER_ANCHORS.mainPotPos[2] - DEFAULT_POKER_ANCHORS.communitySlots[0][2]).toBeGreaterThanOrEqual(0.12);
    expect(Math.abs(POKER_CHIP_ELLIPSE_BOUNDS.minZ)).toBeGreaterThanOrEqual(0.245);
    rig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'east',
      bigBlindSeat: 'south',
      pokerPotChips: 180,
    });
    const dPos = rig.root.getObjectByName('DealerPuck_D')!.position;
    const sbPos = rig.root.getObjectByName('SmallBlindPuck_SB')!.position;
    const bbPos = rig.root.getObjectByName('BigBlindPuck_BB')!.position;
    // North puck stays unclamped at [-0.145, -0.232] cleanly behind enlarged Flop cards!
    expect(dPos.x).toBeCloseTo(-0.145, 3);
    expect(dPos.z).toBeCloseTo(-0.232, 3);
    expect(dPos.distanceTo(sbPos)).toBeGreaterThanOrEqual(0.25);
    expect(sbPos.distanceTo(bbPos)).toBeGreaterThanOrEqual(0.12);
    expect(dPos.distanceTo(bbPos)).toBeGreaterThanOrEqual(0.25);

    // 14e. North arm-action burst ('toss_play') shifts held card fan forward (+0.068m Z) & right into supporting viewer-right hand (clears chest dome!)
    const seats3 = TABLE_WORLD_SPECS.park_bench.seats[3];
    mgr.syncRivals(
      [
        { playerId: 'r-w', name: 'Hank', mascotId: 'mochi', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'r-n', name: 'Beau', mascotId: 'peacock', handCount: 13, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'r-e', name: 'Camille', mascotId: 'chameleon', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      seats3,
      'park_bench',
      false,
      'classic_4',
    );
    expect(mgr.getLiveRivalFanModifiers().has('r-n')).toBe(false);
    mgr.triggerDirectorAction('north', 'toss_play', 650);
    const northMod = mgr.getLiveRivalFanModifiers().get('r-n');
    expect(northMod).toEqual({ shiftX: 0.092, shiftY: -0.008, shiftZ: 0.068, spreadMult: 0.54 });

    // 14f. Frameless feathered elliptical contrast scrim over bright sconces, quick-react close-up hide, >= 14px portrait margins & +14px desktop prompt lift
    const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
    expect(css).toContain('bottom: 350px;');
    expect(css).toContain('0 1px 2px rgba(0, 0, 0, 0.96)');
    expect(css).toContain('ellipse 46% 42% at 50% 50%');
    expect(css).toContain('body.director-cinematic-closeup .quick-react-toggle');
    expect(css).toContain('margin-left: -12px !important;');

    cardPool.dispose();
    rig.dispose();
    mgr.dispose();
  });
});
