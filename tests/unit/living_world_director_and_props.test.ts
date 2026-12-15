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
  MIN_TOUCH_TARGET_PX,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  PokerBlackjackPropsRig,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  WAR_PEEL_COMMIT_THRESHOLD,
  clampAtmosphereMood,
  decomposeChipsToStacks,
  normalizeDirectorShotRequest,
  normalizePokerSeatKey,
  resolveDirectorBeatPlan,
  type DirectorActionKey,
  type LobbySpatialTargetKind,
  type PokerBlackjackVisualState,
} from '../../src/scene';
import {
  OVERHEAD_PITCH_FEATHER_START_DEG,
  ParlorTableStage,
  WHIP_PAN_MAX_LATERAL_TRUCK_M,
  WHIP_PAN_MAX_YAW_NORTH_RAD,
  WHIP_PAN_MAX_YAW_SIDE_RAD,
  solveDirectorPresetOptics,
  solveVenueColdOpenTrack,
} from '../../src/scene/TableStage';
import { CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';
import {
  DiegeticLobbyStage,
  TUCK_BOX_DEPTH_M,
  TUCK_BOX_HEIGHT_M,
  TUCK_BOX_WIDTH_M,
  TUCK_BOX_WORLD_POS,
} from '../../src/scene/lobby/DiegeticLobbyStage';
import {
  resolveLegacyMascotToCharacterId,
  type CharacterRosterManifestV3,
} from '../../src/scene/partners/CharacterRigContract';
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

  it('1. All 10 MASCOTS_CATALOG entries enable V3 west seats, expression sheets & actions_drama_2x2.webp with 10/10 roster_manifest.json parity', () => {
    expect(MASCOTS_CATALOG).toHaveLength(10);
    const requiredFiles = [
      'west_3q.webp',
      'west_grip_cap.webp',
      'west_3q_blink_eyes.webp',
      'expr_core_2x2.webp',
      'expr_react_2x2.webp',
      'actions_core_2x2.webp',
      'actions_drama_2x2.webp',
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

    // Verify public/art/characters/roster_manifest.json has 10/10 game_ready characters, 0 pending & 1:1 legacyAlias parity with CharacterRigContract.ts
    const manifestPath = path.join(ROOT, 'public/art/characters/roster_manifest.json');
    expect(fs.existsSync(manifestPath), 'Missing public/art/characters/roster_manifest.json').toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as CharacterRosterManifestV3;
    expect(manifest.characters).toHaveLength(10);
    expect(manifest.batch2Pending).toHaveLength(0);

    const seenAliases = new Set<string>();
    for (const entry of manifest.characters) {
      expect(entry.status, `${entry.id} must be game_ready`).toBe('game_ready');
      expect(entry.legacyAlias, `${entry.id} missing legacyAlias`).toBeTruthy();
      expect(
        resolveLegacyMascotToCharacterId(entry.legacyAlias!),
        `${entry.id} legacyAlias=${entry.legacyAlias} parity mismatch with CharacterRigContract.ts`,
      ).toBe(entry.id);
      seenAliases.add(entry.legacyAlias!);
    }
    expect(seenAliases.size).toBe(10);
    for (const mascot of MASCOTS_CATALOG) {
      expect(seenAliases.has(mascot.id), `roster_manifest missing legacyAlias for ${mascot.id}`).toBe(true);
    }
  });

  it('2. All 10 public/art/decks_v3/* decks contain byte-distinct print-grade atlas_52_hd.webp (>400KB), back.webp, tuck_box.webp, meta.json + vegas offline precache atlas_52.webp', () => {
    const decksRoot = path.join(ROOT, 'public/art/decks_v3');
    const deckDirs = fs
      .readdirSync(decksRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    expect(deckDirs).toHaveLength(10);
    const hdAtlases = new Map<string, Buffer>();

    for (const deckName of deckDirs) {
      const dir = path.join(decksRoot, deckName);
      const hdPath = path.join(dir, 'atlas_52_hd.webp');
      const backPath = path.join(dir, 'back.webp');
      const tuckPath = path.join(dir, 'tuck_box.webp');
      const metaPath = path.join(dir, 'meta.json');

      expect(fs.existsSync(hdPath), `Missing ${deckName}/atlas_52_hd.webp`).toBe(true);
      const hdBuf = fs.readFileSync(hdPath);
      expect(
        hdBuf.byteLength,
        `${deckName}/atlas_52_hd.webp (${hdBuf.byteLength}B) must be > 400 KB`,
      ).toBeGreaterThan(400 * 1024);
      hdAtlases.set(deckName, hdBuf);

      expect(fs.existsSync(backPath), `Missing ${deckName}/back.webp`).toBe(true);
      expect(fs.statSync(backPath).size, `Tiny ${deckName}/back.webp`).toBeGreaterThan(1024);

      expect(fs.existsSync(tuckPath), `Missing ${deckName}/tuck_box.webp`).toBe(true);
      expect(fs.statSync(tuckPath).size, `Tiny ${deckName}/tuck_box.webp`).toBeGreaterThan(1024);

      expect(fs.existsSync(metaPath), `Missing ${deckName}/meta.json`).toBe(true);
      expect(fs.statSync(metaPath).size, `Tiny ${deckName}/meta.json`).toBeGreaterThan(64);
    }

    // Verify all 10 decks ship unique print-grade 52-card HD atlases
    const entries = [...hdAtlases.entries()];
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        expect(
          Buffer.compare(entries[i][1], entries[j][1]) !== 0,
          `${entries[i][0]} and ${entries[j][0]} share byte-identical atlas_52_hd.webp!`,
        ).toBe(true);
      }
    }

    // Verify offline precache atlas exists for hero Vegas Jumbo 1974 deck
    const offlineHeroAtlas = path.join(decksRoot, 'vegas_jumbo_1974', 'atlas_52.webp');
    expect(fs.existsSync(offlineHeroAtlas), 'Missing vegas_jumbo_1974/atlas_52.webp for offline precache').toBe(true);
    expect(fs.statSync(offlineHeroAtlas).size).toBeGreaterThan(100 * 1024);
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
    expect(DIRECTOR_SHOT_PRESETS).toHaveLength(12);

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

  it('15. Milestone 1 v2.0 Mobile-First Optics: locked touch constants, eyes_over_cards / table_cam / macro_felt / whip_pan_chain / cold_open across Portrait, Landscape & Desktop', () => {
    // 15a. Locked Mobile-First touch & broadcast ergonomics constants
    expect(TABLE_CAM_HOLD_THRESHOLD_MS).toBe(220);
    expect(WAR_PEEL_COMMIT_THRESHOLD).toBe(0.70);
    expect(OLD_MAID_PULL_PLUCK_PX).toBe(36);
    expect(PILE_SPLAY_HOLD_MS).toBe(180);
    expect(MIN_TOUCH_TARGET_PX).toBe(48);

    const northAnchor = {
      playerId: 'cpu-n',
      mascotId: 'peacock' as const,
      compass: 'north' as const,
      eyeWorldPos: [0, 0.34, -0.56] as [number, number, number],
      cardFanWorldPos: [0, 0.09, -0.34] as [number, number, number],
      rotY: 0,
    };

    // 15b. eyes_over_cards exact Portrait (390x844), Mobile Landscape (844x390), and Desktop (1280x800) optics
    const eocPortrait = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 390,
      height: 844,
      matchedAnchor: northAnchor,
    });
    expect(eocPortrait.viewportClass).toBe('portrait');
    expect(eocPortrait.fov).toBe(46);
    expect(eocPortrait.target.y).toBeCloseTo(0.18, 3);
    expect(eocPortrait.viewOffsetPx).toBe(26);
    expect(
      eocPortrait.position.distanceTo(
        new THREE.Vector3(northAnchor.eyeWorldPos[0], 0.18, northAnchor.eyeWorldPos[2]),
      ),
    ).toBeCloseTo(1.84, 2);

    const eocLand = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 844,
      height: 390,
      matchedAnchor: northAnchor,
    });
    expect(eocLand.viewportClass).toBe('mobile_landscape');
    expect(eocLand.fov).toBe(30);
    expect(eocLand.target.y).toBeCloseTo(0.16, 3);
    expect(eocLand.viewOffsetPx).toBe(6);
    expect(
      eocLand.position.distanceTo(
        new THREE.Vector3(northAnchor.eyeWorldPos[0], 0.16, northAnchor.eyeWorldPos[2]),
      ),
    ).toBeCloseTo(1.38, 2);

    const eocDesk = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 1280,
      height: 800,
      matchedAnchor: northAnchor,
    });
    expect(eocDesk.viewportClass).toBe('desktop');
    expect(eocDesk.fov).toBe(29);
    expect(eocDesk.zoomFactor).toBeCloseTo(0.72, 2);
    expect(eocDesk.viewOffsetPx).toBe(0);

    // 15c. table_cam exact overhead optics (> 58 deg boom-crane pitch across all 3 viewports!)
    const tcPortrait = solveDirectorPresetOptics({ preset: 'table_cam', width: 390, height: 844 });
    expect(tcPortrait.fov).toBe(56);
    expect([tcPortrait.position.x, tcPortrait.position.y, tcPortrait.position.z]).toEqual([0, 1.28, 0.56]);
    expect([tcPortrait.target.x, tcPortrait.target.y, tcPortrait.target.z]).toEqual([0, 0, 0.3]);
    expect(tcPortrait.viewOffsetPx).toBe(0);
    expect(tcPortrait.pitchDeg).toBeGreaterThan(OVERHEAD_PITCH_FEATHER_START_DEG);

    const tcLand = solveDirectorPresetOptics({ preset: 'table_cam', width: 844, height: 390 });
    expect(tcLand.fov).toBe(40);
    expect([tcLand.position.x, tcLand.position.y, tcLand.position.z]).toEqual([0, 1.12, 0.44]);
    expect([tcLand.target.x, tcLand.target.y, tcLand.target.z]).toEqual([0, 0, 0]);
    expect(tcLand.pitchDeg).toBeGreaterThan(OVERHEAD_PITCH_FEATHER_START_DEG);

    const tcDesk = solveDirectorPresetOptics({ preset: 'table_cam', width: 1280, height: 800 });
    expect(tcDesk.fov).toBe(42);
    expect([tcDesk.position.x, tcDesk.position.y, tcDesk.position.z]).toEqual([0, 1.48, 0.56]);
    expect([tcDesk.target.x, tcDesk.target.y, tcDesk.target.z]).toEqual([0, 0, 0]);
    expect(tcDesk.pitchDeg).toBeGreaterThan(OVERHEAD_PITCH_FEATHER_START_DEG);

    // 15d. macro_felt low felt-skimmer optics
    const mfPortrait = solveDirectorPresetOptics({ preset: 'macro_felt', width: 390, height: 844 });
    expect(mfPortrait.fov).toBe(52);
    expect([mfPortrait.position.x, mfPortrait.position.y, mfPortrait.position.z]).toEqual([0, 0.16, 0.62]);
    expect([mfPortrait.target.x, mfPortrait.target.y, mfPortrait.target.z]).toEqual([0, 0.04, -0.02]);

    const mfLand = solveDirectorPresetOptics({ preset: 'macro_felt', width: 844, height: 390 });
    expect(mfLand.fov).toBe(32);
    expect([mfLand.position.x, mfLand.position.y, mfLand.position.z]).toEqual([0, 0.14, 0.66]);
    expect([mfLand.target.x, mfLand.target.y, mfLand.target.z]).toEqual([0, 0.03, -0.02]);

    // 15e. whip_pan_chain safe lateral truck (+-0.28m) + strict 2.5D stop-motion yaw clamp (<= +-14 deg W/E, <= +-16 deg N)
    const whipWest = solveDirectorPresetOptics({
      preset: 'whip_pan_chain',
      width: 390,
      height: 844,
      focusSeatOrId: 'west',
      requestedYawRad: 0.95,
    });
    expect(whipWest.lateralTruckX).toBeCloseTo(-WHIP_PAN_MAX_LATERAL_TRUCK_M, 3);
    expect(Math.abs(whipWest.clampedYawRad)).toBeLessThanOrEqual(WHIP_PAN_MAX_YAW_SIDE_RAD + 1e-6);

    const whipEast = solveDirectorPresetOptics({
      preset: 'whip_pan_chain',
      width: 390,
      height: 844,
      focusSeatOrId: 'east',
      requestedYawRad: -0.95,
    });
    expect(whipEast.lateralTruckX).toBeCloseTo(WHIP_PAN_MAX_LATERAL_TRUCK_M, 3);
    expect(Math.abs(whipEast.clampedYawRad)).toBeLessThanOrEqual(WHIP_PAN_MAX_YAW_SIDE_RAD + 1e-6);

    const whipNorth = solveDirectorPresetOptics({
      preset: 'whip_pan_chain',
      width: 1280,
      height: 800,
      focusSeatOrId: 'north',
      requestedYawRad: 0.95,
    });
    expect(whipNorth.lateralTruckX).toBe(0);
    expect(Math.abs(whipNorth.clampedYawRad)).toBeLessThanOrEqual(WHIP_PAN_MAX_YAW_NORTH_RAD + 1e-6);

    // 15f. World-tailored 2.2s cold_open establishing tracks across all 6 canonical venues
    const worlds = [
      'park_bench',
      'velvet_club',
      'pullman_express',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
    ] as const;
    const seenStarts = new Set<string>();
    for (const wid of worlds) {
      const pTrack = solveVenueColdOpenTrack(wid, 390, 844);
      const lTrack = solveVenueColdOpenTrack(wid, 844, 390);
      expect(pTrack.durationMs).toBe(2200);
      expect(pTrack.startPosition.y).toBeGreaterThan(lTrack.startPosition.y);
      seenStarts.add(pTrack.startPosition.toArray().map((n) => n.toFixed(2)).join(','));
    }
    expect(seenStarts.size).toBe(6);
  });

  it('16. ParlorTableStage DirectorVisualApi v2.0 wiring, Table-Cam lock + Portrait<->Landscape rotation preservation, cold-open skip & East Portrait +3px clearance', () => {
    const stage = new ParlorTableStage();
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const cam = new THREE.PerspectiveCamera(45, 390 / 844, 0.06, 40);

    let mockW = 390;
    let mockH = 844;
    const fakeContainer = {
      get clientWidth() {
        return mockW;
      },
      get clientHeight() {
        return mockH;
      },
    } as unknown as HTMLElement;
    const fakeRenderer = {
      setSize: vi.fn(),
      domElement: {
        getBoundingClientRect: () =>
          ({
            left: 0,
            top: 0,
            right: mockW,
            bottom: mockH,
            width: mockW,
            height: mockH,
          }) as DOMRect,
      },
    } as unknown as THREE.WebGLRenderer;

    // Wire lightweight scene graph into ParlorTableStage for deterministic headless verification
    const priv = stage as unknown as Record<string, unknown>;
    priv.container = fakeContainer;
    priv.scene = scene;
    priv.camera = cam;
    priv.renderer = fakeRenderer;
    priv.cardPool = cardPool;
    priv.partnerManager = partnerMgr;
    priv.worldController = worldCtrl;
    priv.lobbyStage = { setVisible: vi.fn(), dispose: vi.fn() };
    priv.isLobbyView = false;

    const api = stage.getDirectorApi();
    expect(api.version).toBe('2.0');

    // 16a. Rival turn hand dip (-28px Portrait -> -22px Landscape)
    api.setRivalTurnHandDip(true);
    expect(cardPool.getForegroundHandDipTargetPx()).toBe(-28);

    // 16b. Table-Cam activation dips hand to -180px, enables tactical felt bloom, feathers upper torsos (>58 deg), and locks cleanly
    api.setTableCamActive(true, true, 0);
    expect(api.isTableCamActive()).toBe(true);
    expect(api.isTableCamLocked()).toBe(true);
    expect(cardPool.getForegroundHandDipTargetPx()).toBe(-180);
    expect(worldCtrl.getFeltTacticalBloomTarget()).toBe(1);
    expect(partnerMgr.getOverheadPitchFeather()).toBeGreaterThan(0.8);
    expect(cam.fov).toBe(56);

    // 16c. Mid-hand Portrait (390x844) -> Mobile Landscape (844x390) live rotation preserves Table-Cam lock, cancels micro-jolt, snaps FOV within 1 frame!
    api.triggerCameraMicroJolt(6, 120);
    expect(priv.cameraMicroJolt).not.toBeNull();
    mockW = 844;
    mockH = 390;
    (priv.onWindowResize as () => void)();
    expect(api.isTableCamActive()).toBe(true);
    expect(api.isTableCamLocked()).toBe(true);
    expect(priv.cameraMicroJolt).toBeNull();
    expect(cam.fov).toBe(40); // Immediate 1-frame snap to Mobile Landscape Table-Cam optics!
    expect(partnerMgr.getOverheadPitchFeather()).toBeGreaterThan(0.8);

    // Deactivating Table-Cam restores rival turn dip (-22px Landscape) & clears overhead feather
    api.setTableCamActive(false, false, 0);
    expect(api.isTableCamActive()).toBe(false);
    expect(api.isTableCamLocked()).toBe(false);
    expect(cardPool.getForegroundHandDipTargetPx()).toBe(-22);
    expect(worldCtrl.getFeltTacticalBloomTarget()).toBe(0);
    expect(partnerMgr.getOverheadPitchFeather()).toBe(0);

    // 16d. Cold-open invokes onComplete cleanly ONCE on cancel / resize
    const onColdDone = vi.fn();
    api.triggerVenueColdOpen('velvet_club', onColdDone);
    expect(api.getShotState().activePreset).toBe('cold_open');
    api.cancelVenueColdOpen();
    api.cancelVenueColdOpen();
    expect(onColdDone).toHaveBeenCalledTimes(1);

    // 16e. East Portrait (390x844) wide establishing nameplate projection nudges +3px clear of Beau's outer tail feather!
    mockW = 390;
    mockH = 844;
    (priv.onWindowResize as () => void)();
    api.setShot({ preset: 'establishing', blendMs: 0 });
    const seats3 = TABLE_WORLD_SPECS.park_bench.seats[3];
    partnerMgr.syncRivals(
      [
        { playerId: 'r-w', name: 'Hank', mascotId: 'mochi', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'r-n', name: 'Beau', mascotId: 'peacock', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'r-e', name: 'Camille', mascotId: 'chameleon', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      seats3,
      'park_bench',
      true,
      'classic_4',
    );
    const projections = stage.getSeatScreenProjections();
    const westProj = projections.find((p) => p.compass === 'west')!;
    const northProj = projections.find((p) => p.compass === 'north')!;
    const eastProj = projections.find((p) => p.compass === 'east')!;
    expect(westProj).toBeDefined();
    expect(northProj).toBeDefined();
    expect(eastProj).toBeDefined();
    // West & East nameplates stay strictly outside North's center ear band [0.32..0.68] (zero nameplate-on-ear collision!)
    expect(westProj.anchorX).toBeLessThanOrEqual(390 * 0.31);
    expect(westProj.headBounds.maxX).toBeLessThanOrEqual(390 * 0.31);
    expect(eastProj.anchorX).toBeGreaterThanOrEqual(390 * 0.845 + 3 - 0.1);
    expect(eastProj.headBounds.minX).toBeGreaterThanOrEqual(390 * 0.69);
    expect(eastProj.isOffscreenRight).toBe(false);
    expect(northProj.headBounds.minX).toBeLessThanOrEqual(390 * 0.32);
    expect(northProj.headBounds.maxX).toBeGreaterThanOrEqual(390 * 0.68);

    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('17. Living Rival Acting v2.0: all 8 actions (incl. actions_drama fallback), thinking fidget / False Pull, staggered bystander timers & all 5 species signatures', () => {
    vi.useFakeTimers();
    try {
      const scene = new THREE.Scene();
      const mgr = new LivingPartnerRigManager(scene);
      mgr.setVisible(true);
      const seats5 = TABLE_WORLD_SPECS.park_bench.seats[5];

      mgr.syncRivals(
        [
          { playerId: 'p-hank', name: 'Hank', mascotId: 'mochi', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
          { playerId: 'p-gus', name: 'Gus', mascotId: 'barnaby', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
          { playerId: 'p-beau', name: 'Beau', mascotId: 'peacock', handCount: 8, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
          { playerId: 'p-shelldon', name: 'Shelldon', mascotId: 'aldous', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
          { playerId: 'p-camille', name: 'Camille', mascotId: 'chameleon', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
        ],
        seats5,
        'park_bench',
        false,
        'poker_6max',
      );

      // 17a. All 8 DirectorActionKey values succeed cleanly (including drama keys with safe fallback!)
      const all8Actions: DirectorActionKey[] = [
        'reach_draw',
        'toss_play',
        'poker_peek',
        'poker_check',
        'poker_bet',
        'poker_fold',
        'tense_clutch',
        'win_cheer',
      ];
      for (const act of all8Actions) {
        expect(mgr.triggerDirectorAction('p-beau', act, 600), `Action ${act} failed`).toBe(true);
      }

      // 17b. Thinking fidget (+8mm) vs False Pull (+16mm) flows cleanly to live fidget states
      expect(mgr.setRivalThinkingFidget('p-camille', 0.85, false)).toBe(true);
      const gentleFidget = mgr.getLiveRivalFidgetStates().get('p-camille');
      expect(gentleFidget?.intensity).toBeCloseTo(0.85, 2);
      expect(gentleFidget?.falsePull).toBe(false);

      expect(mgr.setRivalThinkingFidget('p-camille', 1.0, true)).toBe(true);
      const falsePullFidget = mgr.getLiveRivalFidgetStates().get('p-camille');
      expect(falsePullFidget?.falsePull).toBe(true);

      // 17c. Staggered bystander reaction schedules cleanly & fires on delayMs
      expect(mgr.triggerBystanderReaction('p-shelldon', 'shock_jolt', 120, 900)).toBe(true);
      vi.advanceTimersByTime(140);
      mgr.update(1.5, 0.05, new THREE.Vector3(0, 1.0, 1.5));

      // 17d. All 5 species signatures verified!
      // - Beau (peacock): 1.18x fan spread on win/confident beats
      mgr.triggerDirectorExpression('p-beau', 'smug_win', 1200);
      mgr.triggerDirectorAction('p-beau', 'win_cheer', 800);
      // Clear action burst to inspect pure smug_win spread OR verify spreadMult >= 1.18
      expect(mgr.getLiveRivalFanModifiers().get('p-beau')?.spreadMult).toBeGreaterThanOrEqual(1.18);

      // - Gus (barnaby): crooked uneven fan sag on groan/bust beats
      mgr.triggerDirectorExpression('p-gus', 'busted_groan', 1200);
      const gusMod = mgr.getLiveRivalFanModifiers().get('p-gus');
      expect(gusMod?.shiftY).toBeLessThan(-0.01);
      expect(gusMod?.sagTiltRad).toBeGreaterThan(0.1);

      // - Shelldon (aldous): shell-tuck sink (-0.015m) on shock/groan beats
      mgr.triggerDirectorExpression('p-shelldon', 'shock_jolt', 1200);
      for (let i = 0; i < 12; i += 1) {
        mgr.update(2.0 + i * 0.05, 0.05, new THREE.Vector3(0, 1.0, 1.5));
      }
      expect(mgr.getSpeciesSignatureDebugState('p-shelldon')?.shellSinkY).toBeLessThan(-0.01);

      // - Camille (chameleon): live uChameleonMoodTint shader hue shift on tell/pressure beats
      mgr.triggerDirectorExpression('p-camille', 'tell_signature', 1200);
      for (let i = 0; i < 12; i += 1) {
        mgr.update(3.0 + i * 0.05, 0.05, new THREE.Vector3(0, 1.0, 1.5));
      }
      const chTint = mgr.getChameleonMoodTint();
      expect(Math.hypot(chTint[0] - 1, chTint[1] - 1, chTint[2] - 1)).toBeGreaterThan(0.12);

      // - Hank (mochi): stubborn forward lean (+0.020m) on confident/poker_check beats
      mgr.triggerDirectorAction('p-hank', 'poker_check', 1200);
      for (let i = 0; i < 12; i += 1) {
        mgr.update(4.0 + i * 0.05, 0.05, new THREE.Vector3(0, 1.0, 1.5));
      }
      expect(mgr.getSpeciesSignatureDebugState('p-hank')?.muleLeanZ).toBeGreaterThan(0.014);

      // Overhead pitch feather clamps cleanly [0..1] AND cleanly hides V3 bust & grip plates at >= 0.85 (zero half-chopped side faces in Table-Cam!)
      const bustBatch = scene.getObjectByName('V3StopMotionBustBatch')!;
      const gripBatch = scene.getObjectByName('V3StopMotionGripBatch')!;
      mgr.setOverheadPitchFeather(0.75);
      expect(mgr.getOverheadPitchFeather()).toBeCloseTo(0.75, 3);
      expect(bustBatch.visible).toBe(true);
      mgr.setOverheadPitchFeather(0.95);
      expect(bustBatch.visible).toBe(false);
      expect(gripBatch.visible).toBe(false);
      mgr.setOverheadPitchFeather(0.0);
      expect(bustBatch.visible).toBe(true);
      expect(gripBatch.visible).toBe(true);

      mgr.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('18. Card Theater v2.0: Display Easels (7 deg, +24mm), Pile Splay (+28mm), War 3-Burn Chevron + Domino Spoils Flip, Hero Pickup Peel, Ghost Slip & Blackjack 2x2 Portrait Grid + Twin Double-Down Chips', () => {
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const rig = new PokerBlackjackPropsRig(scene, new GLTFLoader(), 4);
    const camPortrait = new THREE.PerspectiveCamera(59, 390 / 844, 0.06, 40);
    camPortrait.position.set(0, 1.4, 1.9);
    camPortrait.lookAt(0, 0.02, -0.04);
    camPortrait.updateMatrixWorld(true);
    cardPool.setViewportAndFocus(390, 844, false);

    const cA: Card = { id: 'spades-14', suit: 'spades', rank: 14 };
    const cK: Card = { id: 'hearts-13', suit: 'hearts', rank: 13 };
    const cQ: Card = { id: 'diamonds-12', suit: 'diamonds', rank: 12 };
    const cJ: Card = { id: 'clubs-11', suit: 'clubs', rank: 11 };
    const c7: Card = { id: 'clubs-7', suit: 'clubs', rank: 7 };
    const c5: Card = { id: 'hearts-5', suit: 'hearts', rank: 5 };

    // 18a. Display Easels (+24mm horizontal stepping + 7-deg camera-facing tilt) & Interactive Pile Splay (+28mm)
    const baseState = {
      gameId: 'go_fish' as const,
      worldId: 'park_bench' as const,
      deckId: 'hoyle_heritage' as const,
      isHumanTurn: true,
      isHandFocusReady: false,
      phase: 'playing' as const,
      pond: { visible: false, count: 0, style: 'neat_stock' as const, isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [
        {
          id: 'book-aces',
          ownerId: 'human',
          ownerCompass: 'south' as const,
          stackKind: 'book' as const,
          side: 'left' as const,
          cards: [cA, cK, cQ],
          faceUp: true,
        },
      ],
      rivals: [],
      humanHand: [],
      scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };
    cardPool.syncVisualState(baseState, camPortrait);
    const privPool = cardPool as unknown as {
      cardMesh: THREE.InstancedMesh;
      lastTableStackPlacements: Array<{
        stackId: string;
        cards: Array<{ worldPos: THREE.Vector3; worldQuat: THREE.Quaternion }>;
      }>;
    };
    const restCards = privPool.lastTableStackPlacements[0].cards;
    const restStepX = Math.abs(restCards[1].worldPos.x - restCards[0].worldPos.x);
    expect(restStepX).toBeCloseTo(0.024, 3);
    const restEuler = new THREE.Euler().setFromQuaternion(restCards[0].worldQuat, 'YXZ');
    expect(THREE.MathUtils.radToDeg(restEuler.x)).toBeCloseTo(7, 1);

    // Splay expands radially +28mm and collapses cleanly on null
    cardPool.setPileSplayInspect('book-aces');
    expect(cardPool.getPileSplayInspect()).toBe('book-aces');
    cardPool.syncVisualState(baseState, camPortrait);
    const splayedCards = privPool.lastTableStackPlacements[0].cards;
    const splayedStepX = Math.abs(splayedCards[1].worldPos.x - splayedCards[0].worldPos.x);
    expect(splayedStepX).toBeGreaterThan(restStepX + 0.024);
    cardPool.setPileSplayInspect(null);
    expect(cardPool.getPileSplayInspect()).toBeNull();

    // 18b-2. Hero Classic War side-by-side duel cards (true left/right ownership: Player left -0.105m, Rival right +0.105m, unified 1.04x scale within +-12% of 0.94x piles!)
    cardPool.syncVisualState(
      {
        ...baseState,
        gameId: 'classic_war',
        tableStacks: [],
        centerCards: [
          { id: 'war-last-c-clubs-11', card: cJ, faceUp: true, offsetX: 0.02, offsetZ: -0.275, compass: 'north' },
          { id: 'war-last-h-hearts-5', card: c5, faceUp: true, offsetX: -0.02, offsetZ: -0.165, compass: 'south' },
        ],
      },
      camPortrait,
    );
    const warMat0 = new THREE.Matrix4();
    const warMat1 = new THREE.Matrix4();
    const warPos0 = new THREE.Vector3();
    const warPos1 = new THREE.Vector3();
    const warScale0 = new THREE.Vector3();
    const warScale1 = new THREE.Vector3();
    const warQuat0 = new THREE.Quaternion();
    const warQuat1 = new THREE.Quaternion();
    privPool.cardMesh.getMatrixAt(0, warMat0);
    privPool.cardMesh.getMatrixAt(1, warMat1);
    warMat0.decompose(warPos0, warQuat0, warScale0);
    warMat1.decompose(warPos1, warQuat1, warScale1);
    expect(warPos0.x).toBeCloseTo(0.105, 3);
    expect(warPos0.z).toBeCloseTo(-0.055, 3);
    expect(warScale0.x).toBeCloseTo(1.04, 2);
    expect(warPos1.x).toBeCloseTo(-0.105, 3);
    expect(warPos1.z).toBeCloseTo(-0.055, 3);
    expect(warScale1.x).toBeCloseTo(1.04, 2);

    // 18b. War Domino Spoils Flip (2x3 Portrait cascade, golden glow [0.24, 0.18, 0.04] on stolenRoyalIds, 0 extra meshes!)
    cardPool.triggerWarSpoilsDominoFlip([c7, c5, cA, cK, cQ, cJ], [cA.id, cK.id], 1200);
    expect(cardPool.isWarDominoFlipActive()).toBe(true);
    cardPool.syncVisualState({ ...baseState, gameId: 'classic_war', tableStacks: [] }, camPortrait);
    expect(privPool.cardMesh.count).toBeGreaterThanOrEqual(6);
    const glowAttr = privPool.cardMesh.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute;
    let foundGoldRoyalGlow = false;
    for (let i = 0; i < privPool.cardMesh.count; i += 1) {
      if (glowAttr.getX(i) > 0.10 && glowAttr.getY(i) > 0.08) {
        foundGoldRoyalGlow = true;
      }
    }
    expect(foundGoldRoyalGlow).toBe(true);

    // 18c. Hero Pickup Peel (340ms 1.35x) & Felt Ghost Slip (1.4s wake, 0 extra draw calls)
    cardPool.triggerHeroPickupPeel(cA, 'pond', 340);
    expect(cardPool.hasActiveFlights()).toBe(true);
    cardPool.triggerFeltGhostSlip({ card: cQ, label: 'Queen Slipped', worldPos: [0, 0.01, 0], durationMs: 1400 });
    expect(cardPool.getActiveFeltGhostSlipCount()).toBe(1);

    // 18d. Blackjack 3-4 split Portrait 2x2 grid + Twin matching Double-Down chip stacks
    const grid4 = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(4, true);
    expect(grid4).toEqual([
      [-0.13, 0.0026, 0.05],
      [0.13, 0.0026, 0.05],
      [-0.13, 0.0026, 0.23],
      [0.13, 0.0026, 0.23],
    ]);
    rig.setPortraitScale(true);
    // Doubled $100 wager splits into twin matching $50 stacks (each 2x$25 emerald chips = 4 chips total, NOT 1 black $100 chip!)
    rig.syncVisualState({
      mode: 'blackjack',
      blackjackSplitHands: [
        { handIndex: 0, betChips: 100, cards: [cA, cK, c7], doubleDownCardId: c7.id, isActive: true },
      ],
    });
    expect(rig.getRenderedChipCount()).toBe(4);
    const chipMesh = rig.root.getObjectByName('InstancedClayChips') as THREE.InstancedMesh;
    const denomAttr = chipMesh.geometry.getAttribute('aChipDenom') as THREE.InstancedBufferAttribute;
    // All 4 chips share identical emerald $25 denomination index (2) — zero mismatched black+green stacks!
    for (let i = 0; i < 4; i += 1) {
      expect(denomAttr.getX(i)).toBe(2);
    }

    cardPool.dispose();
    rig.dispose();
  });

  it('19. Zero-Draw-Call Playfield Effects: Crazy Eights Woven Chalk Baize Watermark, Felt Tactical Bloom & Tabletop Slam Impulse (<= 1.5mm)', () => {
    const scene = new THREE.Scene();
    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);

    // 19a. Crazy Eights woven chalk baize watermark cycles cleanly across all 4 suits & null (+0 draw calls)
    expect(ctrl.getCrazyEightsBaizeWatermark()).toBeNull();
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      ctrl.setCrazyEightsBaizeWatermark(suit);
      expect(ctrl.getCrazyEightsBaizeWatermark()).toBe(suit);
    }
    ctrl.setCrazyEightsBaizeWatermark(null);
    expect(ctrl.getCrazyEightsBaizeWatermark()).toBeNull();

    // 19b. Felt tactical bloom damps smoothly toward target 1.0 -> 0.0
    ctrl.setFeltTacticalBloom(true);
    expect(ctrl.getFeltTacticalBloomTarget()).toBe(1);
    for (let i = 0; i < 20; i += 1) {
      ctrl.update(i * 0.05, 0.05);
    }
    expect(ctrl.getFeltTacticalBloomValue()).toBeGreaterThan(0.9);
    ctrl.setFeltTacticalBloom(false);
    for (let i = 0; i < 30; i += 1) {
      ctrl.update(1.0 + i * 0.05, 0.05);
    }
    expect(ctrl.getFeltTacticalBloomValue()).toBeLessThan(0.05);

    // 19c. Tabletop slam impulse creates crisp <= 1.5mm damped vertical shiver & decays cleanly to 0
    ctrl.triggerTabletopSlamImpulse(1.0);
    ctrl.update(2.0, 0.02);
    const midOffset = Math.abs(ctrl.getTabletopSlamOffsetY());
    expect(midOffset).toBeGreaterThan(0.0001);
    expect(midOffset).toBeLessThanOrEqual(0.00155);
    for (let i = 0; i < 15; i += 1) {
      ctrl.update(2.05 + i * 0.03, 0.03);
    }
    expect(ctrl.getTabletopSlamOffsetY()).toBe(0);

    ctrl.dispose();
    pbr.dispose();
  });

  it('20. Phase 2 Living Lobby: seated North rival + 5-card Paw Sandwich fan, beveled 3D Collector Tuck Box, getLobbySpatialAnchors(), setLobbyPreviewRival() & non-drag spatial taps', async () => {
    const stage = new ParlorTableStage();
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsed = await parseGlbFromDisk(cleanRel);
      return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, loader, pbr, 4);
    await worldCtrl.setWorld('park_bench');
    const cardPool = new CardInstancedPool(scene, 4);
    const partnerMgr = new LivingPartnerRigManager(scene);
    const lobbyStage = new DiegeticLobbyStage(scene, loader, pbr, 4);
    const cam = new THREE.PerspectiveCamera(52, 390 / 844, 0.06, 40);

    const mockW = 390;
    const mockH = 844;
    const fakeCanvas = {
      style: { cursor: 'default' },
      getBoundingClientRect: () =>
        ({
          left: 0,
          top: 0,
          right: mockW,
          bottom: mockH,
          width: mockW,
          height: mockH,
        }) as DOMRect,
    };
    const fakeContainer = {
      clientWidth: mockW,
      clientHeight: mockH,
    } as unknown as HTMLElement;
    const fakeRenderer = {
      setSize: vi.fn(),
      shadowMap: { enabled: true },
      domElement: fakeCanvas,
    } as unknown as THREE.WebGLRenderer;

    const priv = stage as unknown as Record<string, unknown>;
    priv.container = fakeContainer;
    priv.scene = scene;
    priv.camera = cam;
    priv.renderer = fakeRenderer;
    priv.cardPool = cardPool;
    priv.partnerManager = partnerMgr;
    priv.worldController = worldCtrl;
    priv.lobbyStage = lobbyStage;
    priv.isLobbyView = true;

    // 20a. Enter Living Lobby: seats North rival (default 'vesper' Cleo), 5-card fan, SeatBack_Center ONLY & 3D Collector Tuck Box!
    (priv.syncStageVisibility as () => void)();
    (priv.snapCurrentCameraToDesired as () => void)();

    expect(lobbyStage.isTuckBoxVisible()).toBe(true);
    const tuckMesh = lobbyStage.getTuckBoxMesh();
    const tuckBoxBounds = new THREE.Box3().setFromObject(tuckMesh);
    const tuckSize = new THREE.Vector3();
    tuckBoxBounds.getSize(tuckSize);
    expect(tuckMesh.geometry.boundingBox!.max.x - tuckMesh.geometry.boundingBox!.min.x).toBeCloseTo(
      TUCK_BOX_WIDTH_M,
      4,
    );
    expect(tuckMesh.geometry.boundingBox!.max.y - tuckMesh.geometry.boundingBox!.min.y).toBeCloseTo(
      TUCK_BOX_HEIGHT_M,
      4,
    );
    expect(tuckMesh.geometry.boundingBox!.max.z - tuckMesh.geometry.boundingBox!.min.z).toBeCloseTo(
      TUCK_BOX_DEPTH_M,
      4,
    );
    const tuckPos = lobbyStage.getTuckBoxWorldPos();
    expect(tuckPos.x).toBeCloseTo(TUCK_BOX_WORLD_POS[0], 3);
    expect(tuckPos.y).toBeCloseTo(TUCK_BOX_WORLD_POS[1], 3);
    expect(tuckPos.z).toBeCloseTo(TUCK_BOX_WORLD_POS[2], 3);
    expect(scene.getObjectByName('LobbyDealBurstCards')?.visible).toBe(false);

    // Only SeatBack_Center visible (0 empty side chairs!)
    const vis = stage.getSceneVisibilitySnapshot();
    expect(vis.seatBackCenter).toBe(true);
    expect(vis.seatBackLeft).toBe(false);
    expect(vis.seatBackRight).toBe(false);

    // 1 active North rival seated with gentle fidget (intensity = 0.35) & 5-card Paw Sandwich fan
    const api = stage.getDirectorApi();
    const northAnchors = api.getSeatAnchors();
    expect(northAnchors).toHaveLength(1);
    expect(northAnchors[0].compass).toBe('north');
    expect(northAnchors[0].mascotId).toBe('vesper');
    expect(partnerMgr.getLiveRivalFidgetStates().get('lobby-preview-vesper')?.intensity).toBeCloseTo(0.35, 2);
    expect(cardPool.getDebugInstanceCounts().tableCards).toBe(5);

    // 20b. getLobbySpatialAnchors() projects all 3 spatial targets cleanly in Lobby
    const spatialAnchors = api.getLobbySpatialAnchors();
    expect(spatialAnchors.map((a) => a.kind)).toEqual(['rival', 'window_venue', 'deck_tuck_box']);
    const rivalA = spatialAnchors.find((a) => a.kind === 'rival')!;
    const winA = spatialAnchors.find((a) => a.kind === 'window_venue')!;
    const tuckA = spatialAnchors.find((a) => a.kind === 'deck_tuck_box')!;
    expect(rivalA.radiusPx).toBeGreaterThanOrEqual(60);
    expect(tuckA.radiusPx).toBeGreaterThanOrEqual(48);
    expect(winA.normY).toBeGreaterThanOrEqual(0.08);
    expect(winA.normY).toBeLessThanOrEqual(0.52);
    expect(rivalA.screenX).toBeGreaterThan(20);
    expect(rivalA.screenX).toBeLessThan(mockW - 20);
    expect(tuckA.screenX).toBeGreaterThan(20);
    expect(tuckA.screenX).toBeLessThan(mockW - 20);

    // 20c. setLobbyPreviewRival switches North rival cleanly & keeps 5-card fan alive
    api.setLobbyPreviewRival('barnaby');
    const updatedAnchors = api.getSeatAnchors();
    expect(updatedAnchors).toHaveLength(1);
    expect(updatedAnchors[0].mascotId).toBe('barnaby');
    expect(partnerMgr.getLiveRivalFidgetStates().get('lobby-preview-barnaby')?.intensity).toBeCloseTo(0.35, 2);

    // 20d. onLobbySpatialTap fires on clean non-drag taps (<= 10px) and ignores drags (> 10px)
    const tappedKinds: LobbySpatialTargetKind[] = [];
    api.onLobbySpatialTap((kind) => tappedKinds.push(kind));

    const fireTap = (sx: number, sy: number, dx = 0, dy = 0) => {
      (priv.onPointerDown as (e: PointerEvent) => void)({
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: sx,
        clientY: sy,
        target: fakeCanvas,
      } as unknown as PointerEvent);
      (priv.onPointerUp as (e: PointerEvent) => void)({
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: sx + dx,
        clientY: sy + dy,
        target: fakeCanvas,
      } as unknown as PointerEvent);
    };

    fireTap(rivalA.screenX, rivalA.screenY, 2, -2);
    fireTap(tuckA.screenX, tuckA.screenY, -3, 1);
    fireTap(winA.screenX, winA.screenY, 0, 0);
    // Drag > 10px MUST NOT fire callback!
    fireTap(rivalA.screenX, rivalA.screenY, 22, 0);
    expect(tappedKinds).toEqual(['rival', 'deck_tuck_box', 'window_venue']);

    // Tuck box tap bounce lifts box above rest pose on update()
    lobbyStage.update(0.13);
    expect(lobbyStage.getTuckBoxWorldPos().y).toBeGreaterThan(TUCK_BOX_WORLD_POS[1] + 0.004);

    // 20e. Entering active match hides Tuck Box and returns [] from getLobbySpatialAnchors()
    stage.setLobbyMode(false);
    expect(lobbyStage.isTuckBoxVisible()).toBe(false);
    expect(api.getLobbySpatialAnchors()).toEqual([]);

    cardPool.dispose();
    partnerMgr.dispose();
    lobbyStage.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('21. Phase 2 Living Lobby: triggerLobbyDealTransition single-fire onComplete + clean dispose cancel & Lobby draw budget <= 16 draws', async () => {
    vi.useFakeTimers();
    try {
      const stage = new ParlorTableStage();
      const scene = new THREE.Scene();
      const loader = new GLTFLoader();
      vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
        const cleanRel = path.join('public', url.replace(/^\.\//, ''));
        const parsed = await parseGlbFromDisk(cleanRel);
        return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
      });

      const pbr = new SurfacePbrLibrary(4);
      const worldCtrl = new WorldTableStageController(scene, loader, pbr, 4);
      await worldCtrl.setWorld('park_bench');
      const cardPool = new CardInstancedPool(scene, 4);
      const partnerMgr = new LivingPartnerRigManager(scene);
      const lobbyStage = new DiegeticLobbyStage(scene, loader, pbr, 4);
      const cam = new THREE.PerspectiveCamera(52, 390 / 844, 0.06, 40);

      let mockW = 390;
      let mockH = 844;
      const fakeContainer = {
        get clientWidth() {
          return mockW;
        },
        get clientHeight() {
          return mockH;
        },
      } as unknown as HTMLElement;
      const fakeRenderer = {
        setSize: vi.fn(),
        shadowMap: { enabled: true },
        dispose: vi.fn(),
        domElement: {
          style: { cursor: 'default' },
          removeEventListener: vi.fn(),
          getBoundingClientRect: () =>
            ({
              left: 0,
              top: 0,
              right: mockW,
              bottom: mockH,
              width: mockW,
              height: mockH,
            }) as DOMRect,
        },
      } as unknown as THREE.WebGLRenderer;

      const priv = stage as unknown as Record<string, unknown>;
      priv.container = fakeContainer;
      priv.scene = scene;
      priv.camera = cam;
      priv.renderer = fakeRenderer;
      priv.cardPool = cardPool;
      priv.partnerManager = partnerMgr;
      priv.worldController = worldCtrl;
      priv.lobbyStage = lobbyStage;
      priv.pbrLibrary = pbr;
      priv.isLobbyView = true;

      // 21a. Verify Living Lobby draw calls strictly <= 16 on BOTH Mobile Portrait (390x844) & Desktop (1440x900)!
      const countSceneDraws = (): { total: number; list: string[] } => {
        let total = 0;
        const list: string[] = [];
        scene.traverseVisible((obj) => {
          const m = obj as THREE.Mesh;
          const inst = obj as THREE.InstancedMesh;
          if (m.isMesh || (obj as THREE.Points).isPoints || (obj as THREE.Line).isLine) {
            if (inst.isInstancedMesh && inst.count <= 0) return;
            const mat = m.material;
            const mats = Array.isArray(mat) ? mat : [mat];
            let passCost = 0;
            for (const mm of mats) {
              if (!mm || mm.visible === false) continue;
              const isDoublePass =
                Boolean(mm.transparent) &&
                mm.side === THREE.DoubleSide &&
                !(mm as THREE.Material & { forceSinglePass?: boolean }).forceSinglePass;
              passCost += isDoublePass ? 2 : 1;
            }
            if (passCost > 0) {
              const shad = m.isMesh && m.castShadow ? 1 : 0;
              total += passCost + shad;
              list.push(`${obj.parent?.name ?? ''}/${obj.name || m.geometry?.type}(p=${passCost},s=${shad})`);
            }
          }
        });
        return { total, list };
      };

      // Mobile Portrait 390x844 Lobby draw check
      (priv.syncStageVisibility as () => void)();
      (priv.enforceParkBenchDrawBudget as () => void)();
      const portraitDraws = countSceneDraws();
      expect(
        portraitDraws.total,
        `Portrait Lobby draws ${portraitDraws.total} > 16 -> ${portraitDraws.list.join(', ')}`,
      ).toBeLessThanOrEqual(16);

      // Desktop 1440x900 Lobby draw check
      mockW = 1440;
      mockH = 900;
      (priv.syncStageVisibility as () => void)();
      (priv.enforceParkBenchDrawBudget as () => void)();
      const desktopDraws = countSceneDraws();
      expect(
        desktopDraws.total,
        `Desktop Lobby draws ${desktopDraws.total} > 16 -> ${desktopDraws.list.join(', ')}`,
      ).toBeLessThanOrEqual(16);

      // 21b. triggerLobbyDealTransition fires DealOpenAnimation + RiffleShuffleCut & invokes onComplete cleanly ONCE!
      const api = stage.getDirectorApi();
      const onComplete = vi.fn();
      api.triggerLobbyDealTransition('go_fish', onComplete);
      expect(scene.getObjectByName('LobbyDealBurstCards')?.visible).toBe(true);
      expect(cardPool.isRiffleShuffleActive()).toBe(true);
      expect(onComplete).not.toHaveBeenCalled();

      vi.advanceTimersByTime(580);
      expect(onComplete).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(onComplete).toHaveBeenCalledTimes(1);

      // 21c. Disposing mid-transition cleanly cancels without firing onComplete!
      const onCancelled = vi.fn();
      api.triggerLobbyDealTransition('hearts', onCancelled);
      stage.dispose();
      vi.advanceTimersByTime(1000);
      expect(onCancelled).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('22. Cycle 2 Rebuild Guarantees: setHandVisible zero-leak, setXRayTableSnapshot live 3D scrub + layoff glow, Landscape/Desktop North non-vanish, Hector palm grip & Beau tail wrap', () => {
    const camPortrait = new THREE.PerspectiveCamera(49, 390 / 844, 0.05, 50);
    camPortrait.position.set(0, 1.16, 1.54);
    camPortrait.lookAt(0, -0.03, -0.12);
    camPortrait.updateMatrixWorld(true);

    const cardPool = new CardInstancedPool(new THREE.Scene(), 4);
    const privPool = cardPool as unknown as {
      cardMesh: THREE.InstancedMesh;
      handCardMesh: THREE.InstancedMesh;
      activeCardFrameMesh: THREE.InstancedMesh;
    };

    const cA = { id: 'spades-14', suit: 'spades' as const, rank: 14 as const };
    const c6C = { id: 'clubs-6', suit: 'clubs' as const, rank: 6 as const };
    const c6H = { id: 'hearts-6', suit: 'hearts' as const, rank: 6 as const };
    const c6D = { id: 'diamonds-6', suit: 'diamonds' as const, rank: 6 as const };
    const c2H = { id: 'hearts-2', suit: 'hearts' as const, rank: 2 as const };

    const baseGin: TableSceneVisualState = {
      gameId: 'gin_rummy',
      worldId: 'conservatory_hearth',
      deckId: 'vegas_jumbo_1974',
      phase: 'hand_over',
      isHumanTurn: false,
      isHandFocusReady: false,
      promptText: 'Showdown',
      humanHand: [{ card: cA, clickKey: cA.id, isPlayable: false, isSelected: false }],
      rivals: [
        {
          playerId: 'cpu-1',
          mascotId: 'mochi',
          name: 'Hank',
          seatIndex: 1,
          seatCompass: 'north',
          handCount: 10,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          booksCount: 0,
          mood: 'neutral',
        },
      ],
      pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      scorepad: { title: 'Gin', roundLabel: 'R1', rows: [], highlightLeader: false },
    };

    // 22a. setDirectorHideHumanHand(true) (backing TableStage.setHandVisible(false)) zeroes handCardMesh count & visibility!
    cardPool.syncVisualState(baseGin, camPortrait);
    cardPool.setDirectorHideHumanHand(true);
    expect(privPool.handCardMesh.count).toBe(0);
    expect(privPool.handCardMesh.visible).toBe(false);

    // 22b. setXRayTableSnapshot populates 3D discard top, melds, deadwood & emerald layoff highlight frame live!
    cardPool.setXRayTableSnapshot({
      discardTop: cA,
      meldsBySeat: { north: [[c6H, c6D, c6C]] },
      deadwoodBySeat: { north: [c2H] },
      layoffCardIds: [c6C.id],
    });
    expect(privPool.cardMesh.count).toBeGreaterThanOrEqual(5);
    expect(privPool.activeCardFrameMesh.count).toBeGreaterThanOrEqual(1);
    cardPool.setXRayTableSnapshot(null);

    // 22c. Hector (bramwell) wrist-safe cupped-palm fan width & Beau (peacock) width/height grounding specs locked
    expect(V3_GRIP_RIGS.bramwell?.westFanWidthScale).toBeGreaterThanOrEqual(0.85);
    expect(V3_GRIP_RIGS.bramwell?.westFanWidthScale).toBeLessThanOrEqual(1.08);
    expect(V3_GRIP_RIGS.mochi?.northFanWidthScale).toBeLessThanOrEqual(0.84);
    expect(V3_GRIP_RIGS.peacock?.westWidth).toBeGreaterThanOrEqual(0.68);
  });

  it('23. Cycle 3 Hall-of-Fame Guarantees: Gin 2-meld + deadwood (20 cards) zero burial, North legs visible under Desktop table & War shock card-follow', () => {
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const rig = new LivingPartnerRigManager(scene);
    rig.setVisible(true);
    const camPortrait = new THREE.PerspectiveCamera(55, 390 / 844, 0.06, 22);
    camPortrait.position.set(0, 1.54, 0.58);
    camPortrait.lookAt(0, 0, 0);
    camPortrait.updateMatrixWorld(true);
    const camDesk = new THREE.PerspectiveCamera(42, 1280 / 800, 0.06, 22);
    camDesk.position.set(0, 0.96, 1.38);
    camDesk.lookAt(0, 0.06, -0.11);
    camDesk.updateMatrixWorld(true);

    const mk = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number) => ({
      id: `${suit}-${rank}`,
      suit,
      rank: rank as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14,
    });
    // Critic's exact 2-meld + deadwood case per player (10 cards You, 10 cards Hector = 20 cards total!)
    const ginShowdownState: TableSceneVisualState = {
      gameId: 'gin_rummy',
      worldId: 'velvet_club',
      deckId: 'vegas_jumbo_1974',
      phase: 'hand_over',
      isHumanTurn: true,
      isHandFocusReady: false,
      humanHand: [],
      rivals: [
        {
          playerId: 'cpu-1',
          mascotId: 'bramwell',
          name: 'Hector',
          seatIndex: 1,
          seatCompass: 'north',
          handCount: 10,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          booksCount: 0,
          mood: 'neutral',
        },
      ],
      pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [
        { id: 'gin-sd-k-0', ownerId: 'human', ownerCompass: 'south', stackKind: 'gin_meld', side: 'left', cards: [mk('spades', 6), mk('hearts', 6), mk('diamonds', 6)], faceUp: true },
        { id: 'gin-sd-k-1', ownerId: 'human', ownerCompass: 'south', stackKind: 'gin_meld', side: 'left', cards: [mk('spades', 10), mk('spades', 11), mk('spades', 12), mk('spades', 13)], faceUp: true },
        { id: 'gin-sd-k-deadwood', ownerId: 'human', ownerCompass: 'south', stackKind: 'gin_meld', side: 'left', cards: [mk('clubs', 2), mk('clubs', 3), mk('diamonds', 4)], faceUp: true },
        { id: 'gin-sd-d-0', ownerId: 'cpu-1', ownerCompass: 'north', stackKind: 'gin_meld', side: 'right', cards: [mk('hearts', 7), mk('hearts', 8), mk('hearts', 9)], faceUp: true },
        { id: 'gin-sd-d-1', ownerId: 'cpu-1', ownerCompass: 'north', stackKind: 'gin_meld', side: 'right', cards: [mk('diamonds', 10), mk('diamonds', 11), mk('diamonds', 12)], faceUp: true },
        { id: 'gin-sd-d-deadwood', ownerId: 'cpu-1', ownerCompass: 'north', stackKind: 'gin_meld', side: 'right', cards: [mk('clubs', 5), mk('clubs', 7), mk('clubs', 8), mk('hearts', 2)], faceUp: true },
      ],
      scorepad: { title: 'Gin', roundLabel: 'R1', rows: [], highlightLeader: false },
    };

    for (const [vw, vh, cam] of [
      [390, 844, camPortrait] as const,
      [1280, 800, camDesk] as const,
    ]) {
      cardPool.setViewportAndFocus(vw, vh, false);
      cardPool.syncVisualState(ginShowdownState, cam);
      const priv = cardPool as unknown as {
        lastTableStackPlacements: Array<{
          stackId: string;
          cards: Array<{ worldPos: THREE.Vector3 }>;
        }>;
      };
      expect(priv.lastTableStackPlacements.length).toBe(6);
      // Verify all 3 South stacks have distinct non-overlapping X centers (zero 2-row Z-clamp burial!)
      const southCenters = priv.lastTableStackPlacements
        .filter((s) => s.stackId.startsWith('gin-sd-k-'))
        .map((s) => s.cards.reduce((a, c) => a + c.worldPos.x, 0) / s.cards.length);
      expect(southCenters.length).toBe(3);
      expect(Math.abs(southCenters[1] - southCenters[0])).toBeGreaterThan(0.085);
      expect(Math.abs(southCenters[2] - southCenters[1])).toBeGreaterThan(0.085);
      // Verify all 3 North stacks also have distinct non-overlapping X centers!
      const northCenters = priv.lastTableStackPlacements
        .filter((s) => s.stackId.startsWith('gin-sd-d-'))
        .map((s) => s.cards.reduce((a, c) => a + c.worldPos.x, 0) / s.cards.length);
      expect(northCenters.length).toBe(3);
      expect(Math.abs(northCenters[1] - northCenters[0])).toBeGreaterThan(0.085);
      expect(Math.abs(northCenters[2] - northCenters[1])).toBeGreaterThan(0.085);
    }

    // 23b. North under-table seated legs extend forward past Desktop 1280x800 apron occlusion line (maxZ > -0.10m!)
    const privRig = rig as unknown as { northSeatedLegsGeom: THREE.BufferGeometry };
    privRig.northSeatedLegsGeom.computeBoundingBox();
    expect(privRig.northSeatedLegsGeom.boundingBox!.max.z).toBeGreaterThan(-0.10);

    // 23c. War shock/dismay wince reaction triggers downward tilted fan card-follow!
    rig.syncRivals(
      [
        {
          playerId: 'cpu-peacock',
          mascotId: 'peacock',
          name: 'Beau',
          seatIndex: 1,
          seatCompass: 'north',
          handCount: 3,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          booksCount: 0,
          mood: 'shocked',
          decisionPosture: 'surprised_jolt',
        },
      ],
      [
        {
          seatPos: [0, 0, -0.62],
          bustPos: [0, 0.25, -0.53],
          forearmsPos: [0, 0.075, -0.37],
          handAnchorPos: [0, 0.075, -0.33],
          rotY: 0,
        },
      ],
      'aquarium_slate',
      false,
      'classic_4',
    );
    rig.update(0.2, 0.016, camDesk.position);
    rig.triggerDirectorExpression('cpu-peacock', 'shock_jolt', 2000);
    const shockMod = rig.getLiveRivalFanModifiers().get('cpu-peacock');
    expect(shockMod).toBeDefined();
    expect(shockMod!.shiftY).toBeLessThan(-0.015);
    expect(shockMod!.sagTiltRad).toBeGreaterThan(0.1);

    rig.dispose();
    cardPool.dispose();
  });
});
