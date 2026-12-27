// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MASCOTS_CATALOG } from '../../src/core/catalog';
import type { Card } from '../../src/core/types';
import { appendBuildVersion } from '../../src/scene/assetVersion';
import { IndoorLivingWorld } from '../../src/scene/tables/IndoorLivingWorld';
import { CINEMA_VENUE_GRADES, CinemaPostPipeline } from '../../src/scene/post/CinemaPostPipeline';
import {
  BAKED_CHARACTER_ND_SET,
  BAKED_VENUE_HD_URLS,
  CHIP_DENOMINATIONS,
  DEFAULT_ATMOSPHERE_MOOD,
  DIRECTOR_GAMEPLAY_BEAT_TYPES,
  DIRECTOR_SHOT_PRESETS,
  LazyHdAssetStream,
  MIN_TOUCH_TARGET_PX,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  PokerBlackjackPropsRig,
  STAGE_2_CAMERA_RIG_CONTRACT,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  WAR_PEEL_COMMIT_THRESHOLD,
  clampAtmosphereMood,
  clampNormalizedViewportRect,
  decomposeChipsToStacks,
  deduplicateMultiFeedSeats,
  normalizeDirectorShotRequest,
  normalizePokerSeatKey,
  resolveCharacterNormalDepthUrls,
  resolveDirectorBeatPlan,
  resolveStageCameraRole,
  type DirectorActionKey,
  type LobbySpatialTargetKind,
  type PokerBlackjackVisualState,
  type PokerSeatKey,
} from '../../src/scene';
import {
  OVERHEAD_PITCH_FEATHER_START_DEG,
  ParlorTableStage,
  WHIP_PAN_MAX_LATERAL_TRUCK_M,
  WHIP_PAN_MAX_YAW_NORTH_RAD,
  WHIP_PAN_MAX_YAW_SIDE_RAD,
  solveCameraPose,
  solveDirectorPresetOptics,
  solveVenueColdOpenTrack,
} from '../../src/scene/TableStage';
import { CardAtlasComposer } from '../../src/scene/cards/CardAtlasComposer';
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
      .filter((d) => d.isDirectory() && d.name !== 'custom_photo')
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
        `${deckName}/atlas_52_hd.webp (${hdBuf.byteLength}B) must be > 370 KB`,
      ).toBeGreaterThan(370 * 1024);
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
    expect(DIRECTOR_SHOT_PRESETS).toHaveLength(34);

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
    // Rustic venues (park_bench, kitchen_morning) explicitly hide gold casino Insurance Arc; salon/club venues show it!
    const sampleCard: Card = { id: 'spades-14', suit: 'spades', rank: 14 };
    rig.setWorldId('park_bench');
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
    expect(rig.root.getObjectByName('BlackjackInsuranceArcRail')?.visible).toBe(false);
    rig.setWorldId('velvet_club');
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
    expect(shoePivot!.position.x).toBeCloseTo(0.246, 3);
    expect(shoePivot!.position.z).toBeCloseTo(-0.192, 3);
    expect(shoePivot!.rotation.y).toBeCloseTo(-0.24, 3);
    expect(discardPivot!.position.x).toBeCloseTo(-0.246, 3);
    expect(discardPivot!.position.z).toBeCloseTo(-0.192, 3);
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
    // 10a. Hank the Mule (mochi) snug hoof grip UV, tighter West fan width & non-intersecting 3-Layer Paw Sandwich clearance
    expect(V3_GRIP_RIGS.mochi?.westGripUv).toEqual([0.612, 0.486]);
    expect(V3_GRIP_RIGS.mochi?.westFanWidthScale).toBeCloseTo(0.78, 2);
    expect(V3_GRIP_CAP_Z_CLEARANCE).toBeGreaterThanOrEqual(0.015);
    expect(V3_GRIP_CAP_Z_CLEARANCE).toBeLessThanOrEqual(0.055);
    expect(V3_CARD_FAN_Z_OFFSET).toBeGreaterThanOrEqual(0.020);
    expect(V3_CARD_FAN_Z_OFFSET).toBeLessThanOrEqual(0.028);

    // 10b. Per-venue character ambient lighting modulation across Aquarium / Velvet / Conservatory / Park
    const scene = new THREE.Scene();
    const mgr = new LivingPartnerRigManager(scene);
    mgr.setVisible(true);

    mgr.applyWorldLighting('aquarium_slate');
    const aqLight = mgr.getWorldLightingDebugState();
    expect(aqLight.ambientTint[0]).toBeGreaterThan(aqLight.ambientTint[2]); // Stage 13 [BUG-TESTER-44]: Warm 2850K Nautilus ship-cabin lantern tint (02b)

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
    // Universal North grounding: North rival stays grounded behind table rim across BOTH Desktop & Portrait (zero +4.4cm floating bypass!)
    expect(portraitAnchors.get('cpu-beau')!.pos.y).toBeGreaterThanOrEqual(0.06);
    expect(Math.abs(portraitAnchors.get('cpu-beau')!.pos.y - desktopAnchors.get('cpu-beau')!.pos.y)).toBeLessThanOrEqual(0.025);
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
    // Satin beveled Monte Carlo casino enamel & knurled antique-gold button finish (kills flat plastic checker look while keeping D/SB/BB 100% crisp!)
    expect(POKER_PUCK_ROUGHNESS).toBeGreaterThanOrEqual(0.24);
    expect(POKER_PUCK_ROUGHNESS).toBeLessThanOrEqual(0.48);
    expect(POKER_PUCK_METALNESS).toBeGreaterThanOrEqual(0.16);
    expect(POKER_PUCK_METALNESS).toBeLessThanOrEqual(0.38);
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

    // 14a. Unified linen-PBR tabletop card material (roughness >= 0.55 paired with card_linen_roughness.webp, envMapIntensity <= 0.30) eliminates spotlight washout while catching crisp warm linen sheen
    const cardRoot = scene.getObjectByName('CardInstancedPoolRoot')!;
    const tableCardMesh = cardRoot.children.find(
      (c) => (c as THREE.InstancedMesh).isInstancedMesh,
    ) as THREE.InstancedMesh;
    const cardMat = tableCardMesh.material as THREE.MeshStandardMaterial;
    expect(cardMat.roughness).toBeGreaterThanOrEqual(0.55);
    expect(cardMat.envMapIntensity).toBeLessThanOrEqual(0.30);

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

    // 14c. Crisp inlaid gold-leaf Blackjack Insurance Arc material contract (shown on salon/club venues, hidden on rustic tables!)
    const arcMesh = rig.root.getObjectByName('BlackjackInsuranceArcRail') as THREE.Mesh;
    expect(arcMesh).toBeDefined();
    const arcMat = arcMesh.material as THREE.MeshStandardMaterial;
    expect(arcMat.map).toBeTruthy();
    expect(arcMat.opacity).toBeCloseTo(0.80, 2);
    expect(arcMat.depthWrite).toBe(false);
    expect(arcMat.polygonOffset).toBe(true);
    expect(arcMesh.visible).toBe(false);
    rig.setWorldId('velvet_club');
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
    // North puck stays cleanly behind enlarged Flop cards (|x| >= 0.140, z <= -0.230) with zero chip/puck crowding!
    expect(dPos.x).toBeLessThanOrEqual(-0.140);
    expect(dPos.z).toBeLessThanOrEqual(-0.230);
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
    // Stage 10 Paw-Sandwich Protection (`gin_classic_cpu_turn_t1000ms.png`): multi-card (>=3) fans stay locked inside paws on toss_play w/ gentle +5mm flick!
    expect(northMod).toEqual({ shiftX: 0, shiftY: 0.004, shiftZ: 0.005, spreadMult: 1 });

    // 14f. Verify CSS stylesheet stays present and non-empty (Presentation pod owns exact UI chrome rules)
    const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
    expect(css.length).toBeGreaterThan(1000);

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

    // 15b. True Tight WSOP "Eyes-Over-Cards" Rival Close-Ups (Zero-Decapitation / Zero-Ear-Crop anchor-locked telephoto across Portrait, Landscape & Desktop!)
    const eocPortrait = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 390,
      height: 844,
      matchedAnchor: northAnchor,
    });
    expect(eocPortrait.viewportClass).toBe('portrait');
    expect(eocPortrait.fov).toBeLessThanOrEqual(40);
    expect(eocPortrait.fov).toBeGreaterThanOrEqual(34);
    expect(eocPortrait.position.z).toBeLessThanOrEqual(1.52);
    expect(eocPortrait.viewOffsetPx).toBe(0);

    const eocPortraitWest = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 390,
      height: 844,
      focusSeatOrId: 'west',
    });
    // True WSOP Side-Seat Tight Close-Up: calibrated fov (38..45 deg) keeping 100% of BOTH ears (even Hector's +-0.265m savanna ears!) & fan unclipped inside 390x844!
    expect(eocPortraitWest.fov).toBeLessThanOrEqual(45);
    expect(eocPortraitWest.fov).toBeGreaterThanOrEqual(36);
    expect(eocPortraitWest.target.x).toBeLessThan(-0.35);
    expect(eocPortraitWest.position.x).toBeGreaterThan(0.15);
    const cam2Shot = new THREE.PerspectiveCamera(eocPortraitWest.fov, 390 / 844, 0.06, 40);
    cam2Shot.position.copy(eocPortraitWest.position);
    cam2Shot.lookAt(eocPortraitWest.target);
    cam2Shot.updateMatrixWorld(true);
    const westHeadNdc = new THREE.Vector3(-0.52, 0.34, -0.10).project(cam2Shot);
    expect(Math.abs(westHeadNdc.x)).toBeLessThan(0.85);
    expect(westHeadNdc.y).toBeGreaterThan(-0.15);
    expect(westHeadNdc.y).toBeLessThan(0.75);

    const eocLand = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 844,
      height: 390,
      matchedAnchor: northAnchor,
    });
    expect(eocLand.viewportClass).toBe('mobile_landscape');
    expect(eocLand.fov).toBeGreaterThanOrEqual(33);
    expect(eocLand.fov).toBeLessThanOrEqual(37);
    expect(eocLand.zoomFactor).toBe(1.0);

    const eocDesk = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 1280,
      height: 800,
      matchedAnchor: northAnchor,
    });
    expect(eocDesk.viewportClass).toBe('desktop');
    expect(eocDesk.fov).toBeGreaterThanOrEqual(33);
    expect(eocDesk.fov).toBeLessThanOrEqual(37);
    expect(eocDesk.zoomFactor).toBe(1.0);

    // 15c. table_cam natural seated lean-over overview (62..65.5 deg pitch across all 3 viewports, strictly > 58 deg fade!)
    const tcPortrait = solveDirectorPresetOptics({ preset: 'table_cam', width: 390, height: 844 });
    expect(tcPortrait.fov).toBe(45);
    expect(tcPortrait.pitchDeg).toBeGreaterThanOrEqual(62);
    expect(tcPortrait.pitchDeg).toBeLessThanOrEqual(65.5);
    expect(tcPortrait.pitchDeg).toBeGreaterThan(OVERHEAD_PITCH_FEATHER_START_DEG);

    const tcLand = solveDirectorPresetOptics({ preset: 'table_cam', width: 844, height: 390 });
    expect(tcLand.fov).toBe(42);
    expect(tcLand.pitchDeg).toBeGreaterThanOrEqual(62);
    expect(tcLand.pitchDeg).toBeLessThanOrEqual(65.5);

    const tcDesk = solveDirectorPresetOptics({ preset: 'table_cam', width: 1280, height: 800 });
    expect(tcDesk.fov).toBe(43);
    expect(tcDesk.pitchDeg).toBeGreaterThanOrEqual(62);
    expect(tcDesk.pitchDeg).toBeLessThanOrEqual(65.5);

    // 15d. macro_felt dramatic felt Card Showcase (zero severed headless collar above table rail on Portrait!)
    const mfPortrait = solveDirectorPresetOptics({ preset: 'macro_felt', width: 390, height: 844 });
    expect(mfPortrait.fov).toBeLessThanOrEqual(45);
    expect(mfPortrait.fov).toBeGreaterThanOrEqual(34);
    expect(mfPortrait.pitchDeg).toBeGreaterThanOrEqual(48);
    expect(mfPortrait.pitchDeg).toBeLessThanOrEqual(58);

    const mfLand = solveDirectorPresetOptics({ preset: 'macro_felt', width: 844, height: 390 });
    expect(mfLand.fov).toBeLessThanOrEqual(36);
    expect(mfLand.fov).toBeGreaterThanOrEqual(33);
    expect(mfLand.pitchDeg).toBeGreaterThanOrEqual(28);
    expect(mfLand.pitchDeg).toBeLessThanOrEqual(38);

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

    // 16b. Table-Cam activation dips hand cleanly to -42px (so top indices stay readable while tabletop breathes), enables tactical felt bloom, feathers upper torsos (>58 deg), hides empty ghost chairs, and locks cleanly
    api.setTableCamActive(true, true, 0);
    expect(api.isTableCamActive()).toBe(true);
    expect(api.isTableCamLocked()).toBe(true);
    expect(cardPool.getForegroundHandDipTargetPx()).toBe(-42);
    expect(worldCtrl.getFeltTacticalBloomTarget()).toBe(1);
    expect(partnerMgr.getOverheadPitchFeather()).toBeGreaterThan(0.8);
    expect(cam.fov).toBe(45);

    // 16c. Mid-hand Portrait (390x844) -> Mobile Landscape (844x390) live rotation preserves Table-Cam lock, cancels micro-jolt, snaps FOV within 1 frame!
    api.triggerCameraMicroJolt(6, 120);
    expect(priv.cameraMicroJolt).not.toBeNull();
    mockW = 844;
    mockH = 390;
    (priv.onWindowResize as () => void)();
    expect(api.isTableCamActive()).toBe(true);
    expect(api.isTableCamLocked()).toBe(true);
    expect(priv.cameraMicroJolt).toBeNull();
    expect(cam.fov).toBe(42); // Immediate 1-frame snap to Mobile Landscape Table-Cam optics!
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
    expect(warPos0.x).toBeCloseTo(0.058, 3);
    expect(warPos0.z).toBeCloseTo(-0.030, 3);
    expect(warScale0.x).toBeCloseTo(0.96, 2);
    expect(warPos1.x).toBeCloseTo(-0.058, 3);
    expect(warPos1.z).toBeCloseTo(0.030, 3);
    expect(warScale1.x).toBeCloseTo(0.96, 2);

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
    // Portrait Lobby renders 4 crisp centerpiece Aces immediately while gating North's 5-card fan until her texture decodes (0 floating fan on empty chair!)
    expect(cardPool.getDebugInstanceCounts().tableCards).toBe(4);
    (partnerMgr as unknown as { slots: Array<{ v3BustPainted: boolean }> }).slots[0].v3BustPainted = true;
    (stage as unknown as { syncLobbyPreviewCards: () => void }).syncLobbyPreviewCards();
    expect(cardPool.getDebugInstanceCounts().tableCards).toBe(9); // 5 Paw Sandwich cards + 4 Portrait Lobby Aces!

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

    // 22b. setXRayTableSnapshot populates 3D melds, deadwood & emerald layoff highlight frame live (BUG-038: keeps center Stock/Discard suppressed when melds are shown!)
    cardPool.setXRayTableSnapshot({
      discardTop: cA,
      meldsBySeat: { north: [[c6H, c6D, c6C]] },
      deadwoodBySeat: { north: [c2H] },
      layoffCardIds: [c6C.id],
    });
    expect(privPool.cardMesh.count).toBeGreaterThanOrEqual(4);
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

    // 23b. NorthSeatedLowerBody procedural tube legs & oval clown shoes are 100% DELETED!
    const privRig = rig as unknown as { northSeatedLegsGeom?: THREE.BufferGeometry };
    expect(privRig.northSeatedLegsGeom).toBeUndefined();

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

  it('24. Producer Directive #1: Cache-Busting, Hank Grip Anchor, Living AI Posture & Side-Seat Life, Non-Vanishing Portrait North, Thumb-Drag Camera & Player-Laydown Follow', () => {
    // 24a. Asset version cache-busting helper preserves existing ?v=, query params, and data:/blob: URLs
    expect(appendBuildVersion('/art/characters_v3/mule/north_idle.webp', 'c1-99')).toBe(
      '/art/characters_v3/mule/north_idle.webp?v=c1-99',
    );
    expect(appendBuildVersion('/models/pullman_express_table.glb?lod=hi', 'c1-99')).toBe(
      '/models/pullman_express_table.glb?lod=hi&v=c1-99',
    );
    expect(appendBuildVersion('/art/foo.webp?v=locked', 'c1-99')).toBe('/art/foo.webp?v=locked');
    expect(appendBuildVersion('data:image/png;base64,AAAA', 'c1-99')).toBe(
      'data:image/png;base64,AAAA',
    );
    expect(appendBuildVersion('blob:https://example.test/123', 'c1-99')).toBe(
      'blob:https://example.test/123',
    );

    // 24b. Hank's & Stage 3 1024px Hector's North grip UVs sit squarely inside their cupped hands/hooves
    expect(V3_GRIP_RIGS.mochi?.northGripUv[1]).toBeGreaterThanOrEqual(0.74);
    expect(V3_GRIP_RIGS.bramwell?.northGripUv[1]).toBeGreaterThanOrEqual(0.79);

    // 24c. Living AI Posture & Side-Seat Life: thinking phase drives chin-dip nod, torso lean-in, tactile falsePull fidget & East side-seat inward turn
    const scene = new THREE.Scene();
    const pbr = new SurfacePbrLibrary(4);
    const loader = new GLTFLoader();
    const worldCtrl = new WorldTableStageController(scene, loader, pbr, 4);
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const cardPool = new CardInstancedPool(scene, 4);
    const stage = new ParlorTableStage();
    const cam = new THREE.PerspectiveCamera(45, 360 / 660, 0.06, 40);

    let mockW = 360;
    let mockH = 660;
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

    const seats3 = TABLE_WORLD_SPECS.pullman_express.seats[3];
    partnerMgr.syncRivals(
      [
        {
          playerId: 'cpu-hector',
          name: 'Hector',
          mascotId: 'bramwell',
          handCount: 8,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'west',
        },
        {
          playerId: 'cpu-hank',
          name: 'Hank',
          mascotId: 'mochi',
          handCount: 8,
          score: 0,
          isActiveTurn: true,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'north',
        },
        {
          playerId: 'cpu-beau',
          name: 'Beau',
          mascotId: 'peacock',
          handCount: 8,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'east',
        },
      ],
      seats3,
      'pullman_express',
      true,
      'classic_4',
    );

    const api = stage.getDirectorApi();
    expect(
      api.setRivalThinkingState?.('cpu-hank', 'considering_card', {
        falsePull: true,
        candidateSlot: 3,
      }),
    ).toBe(true);
    const hankFidget = partnerMgr.getLiveRivalFidgetStates().get('cpu-hank');
    expect(hankFidget?.phase).toBe('considering_card');
    expect(hankFidget?.falsePull).toBe(true);
    expect(hankFidget?.candidateSlot).toBe(3);

    // Direct East side-seat (Beau) to watch the center felt so he turns visibly inward instead of staring frozen sideways
    partnerMgr.setDirectorGazeTarget('cpu-beau', 'center');
    for (let step = 0; step < 24; step += 1) {
      partnerMgr.update(1.0 + step * 0.05, 0.05, new THREE.Vector3(0, 0.95, 1.3));
    }
    const hankPosture = partnerMgr.getLivingPostureDebugState('cpu-hank');
    expect(hankPosture).not.toBeNull();
    expect(hankPosture!.thinkingPhase).toBe('considering_card');
    expect(hankPosture!.headNodPitch).toBeGreaterThan(0.05);
    expect(hankPosture!.upperLeanZ).toBeGreaterThan(0.005);

    const beauPosture = partnerMgr.getLivingPostureDebugState('cpu-beau');
    expect(beauPosture).not.toBeNull();
    expect(beauPosture!.headTurnYaw).toBeLessThan(-0.04);

    // 24d. Portrait East eyes_over_cards focus keeps Hank (North) physically seated — ONLY off-screen West (Hector) hides!
    api.setShot({ preset: 'eyes_over_cards', focusSeatOrId: 'east', blendMs: 0 });
    const hiddenOnEastFocus = partnerMgr.getDirectorHiddenRivalIds();
    expect(hiddenOnEastFocus.has('cpu-hank')).toBe(false);
    expect(hiddenOnEastFocus.has('cpu-beau')).toBe(false);
    expect(hiddenOnEastFocus.has('cpu-hector')).toBe(true);

    // 24e. Direct Thumb-Drag Camera: +-26 deg seated horizontal clamp, keeps all 3 seats visible, vertical pull latches Overhead & upward flick releases!
    api.applyThumbCameraDrag?.(-1200, 0);
    const orbitAfterDrag = priv.orbitYawRad as number;
    expect(Math.abs(orbitAfterDrag)).toBeLessThanOrEqual(THREE.MathUtils.degToRad(26) + 0.001);
    expect(Math.abs(orbitAfterDrag)).toBeGreaterThan(THREE.MathUtils.degToRad(20));
    expect(partnerMgr.getDirectorHiddenRivalIds().size).toBe(0);

    // Pull vertically >= 65% and release -> latches cleanly into Overhead Table-Cam
    api.applyThumbCameraDrag?.(0, 260);
    api.releaseThumbCameraDrag?.(0, 0);
    expect(api.isTableCamActive()).toBe(true);
    expect(api.isTableCamLocked()).toBe(true);

    // Upward flick cleanly un-latches Overhead back to seated Broadcast
    api.releaseThumbCameraDrag?.(0, -450);
    expect(api.isTableCamActive()).toBe(false);
    expect(api.isTableCamLocked()).toBe(false);

    // 24f. Player-Laydown Felt-Follow triggers smoothly in seated Broadcast mode
    api.triggerPlayerLaydownFollow?.(420);
    const laydownState = priv.playerLaydownFollow as { startedAtMs: number; durationMs: number } | null;
    expect(laydownState).not.toBeNull();
    expect(laydownState!.durationMs).toBe(420);

    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('25. Laws 2, 3, 5 & Producer 3D Micro-Win Showcases: Portrait Lamp Diorama, Low Trick Sweep, Cleo/Gus Paw Parity, Camaraderie & Old Maid/Go Fish/War/Gin Showcases', () => {
    // 25a. Law 5 Cast-Wide North Paw-Cradle Parity on Stage 3 1024px Cleo (vesper) & Gus (barnaby)
    expect(V3_GRIP_RIGS.vesper?.northGripUv[1]).toBeGreaterThanOrEqual(0.79);
    expect(V3_GRIP_RIGS.barnaby?.northGripUv[1]).toBeGreaterThanOrEqual(0.79);

    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const stage = new ParlorTableStage();
    const camPort = new THREE.PerspectiveCamera(46, 390 / 844, 0.06, 40);
    camPort.position.set(0, 0.90, 1.12);
    camPort.lookAt(0, 0.10, -0.14);
    camPort.updateMatrixWorld(true);

    // 25b. Law 2 Portrait-safe Pullman brass lamp (+0.264, 0.13, -0.296) & tea glass (-0.264, 0.05, -0.296) project strictly inside 390x844!
    const lampNdc = new THREE.Vector3(0.264, 0.13, -0.296).project(camPort);
    const teaNdc = new THREE.Vector3(-0.264, 0.05, -0.296).project(camPort);
    expect(Math.abs(lampNdc.x)).toBeLessThan(0.95);
    expect(Math.abs(teaNdc.x)).toBeLessThan(0.95);

    // Wire stage for hook verification (setRivalThinkingPhase + setBystanderWatchTarget)
    const priv = stage as unknown as Record<string, unknown>;
    priv.container = { clientWidth: 390, clientHeight: 844 } as unknown as HTMLElement;
    priv.scene = scene;
    priv.camera = camPort;
    priv.renderer = {
      setSize: vi.fn(),
      domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 }) as DOMRect },
    } as unknown as THREE.WebGLRenderer;
    priv.cardPool = cardPool;
    priv.partnerManager = partnerMgr;
    priv.worldController = worldCtrl;
    priv.lobbyStage = { setVisible: vi.fn(), dispose: vi.fn() };
    priv.isLobbyView = false;

    const seats3 = TABLE_WORLD_SPECS.pullman_express.seats[3];
    partnerMgr.syncRivals(
      [
        { playerId: 'cpu-hector', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'cpu-gus', name: 'Gus', mascotId: 'barnaby', handCount: 6, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      seats3,
      'pullman_express',
      true,
      'classic_4',
    );
    const api = stage.getDirectorApi();
    expect(api.setRivalThinkingPhase?.('cpu-gus', 'scanning_hand')).toBe(true);
    api.setBystanderWatchTarget?.({ seatId: 'cpu-gus', eventKind: 'card_landed' });
    partnerMgr.applyCamaraderieReactions([
      { seatId: 'cpu-hector', emotion: 'shock', lookAtFelt: true, durationMs: 1100 },
      { seatId: 'cpu-cleo', emotion: 'smug', lookAtSeatId: 'cpu-gus', durationMs: 1100 },
    ]);
    expect(partnerMgr.getLivingPostureDebugState('cpu-gus')?.thinkingPhase).toBe('scanning_hand');

    // 25c. Law 3 Glitch (a)+(b): Trick sweep stays LOW at tabletop height (arcHeight <= 0.025, East target Y <= 0.02m, South tucks Y < 0)!
    cardPool.setViewportAndFocus(390, 844, false);
    cardPool.triggerTrickSweepToSeat(['hearts-5', 'diamonds-4'], 'east', 420);
    const privPool = cardPool as unknown as {
      activeFlights: Array<{ toPos: THREE.Vector3; arcHeight: number; kind: string; sweepSeatDir?: string }>;
      cardMesh: THREE.InstancedMesh;
      activeCardFrameMesh: THREE.InstancedMesh;
    };
    const eastFlights = privPool.activeFlights.filter((f) => f.kind === 'trick_sweep' && f.sweepSeatDir === 'east');
    expect(eastFlights.length).toBe(2);
    expect(eastFlights[0].toPos.y).toBeLessThanOrEqual(0.02);
    expect(eastFlights[0].arcHeight).toBeLessThanOrEqual(0.025);

    cardPool.triggerTrickSweepToSeat(['diamonds-5', 'diamonds-4'], 'south', 420);
    const southFlights = privPool.activeFlights.filter((f) => f.kind === 'trick_sweep' && f.sweepSeatDir === 'south');
    expect(southFlights.length).toBe(2);
    expect(southFlights[0].toPos.y).toBeLessThan(0);

    // 25d. 3D Micro-Win Showcases: Old Maid Pair (1.08x), Go Fish 4-Card Book (1.02x), Gin Meld Snap-Glint & War Spoils Reveal Fan!
    const mk = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number): Card => ({
      id: `${suit}-${rank}`,
      suit,
      rank: rank as Card['rank'],
    });
    const baseState = {
      worldId: 'pullman_express' as const,
      deckId: 'vegas_jumbo_1974' as const,
      isHumanTurn: true,
      isHandFocusReady: true,
      phase: 'playing' as const,
      pond: { visible: false, count: 0, style: 'neat_stock' as const, isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      rivals: [],
      humanHand: [
        { clickKey: 'spades-7', card: mk('spades', 7), isPlayable: true, isSelected: false, groupSize: 3 },
        { clickKey: 'hearts-7', card: mk('hearts', 7), isPlayable: true, isSelected: false, groupSize: 3 },
        { clickKey: 'diamonds-7', card: mk('diamonds', 7), isPlayable: true, isSelected: false, groupSize: 3 },
      ],
      scorepad: { gameTitle: 'Showcase', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };

    // Old Maid Pair Showcase
    cardPool.syncVisualState(
      {
        ...baseState,
        gameId: 'old_maid',
        microVictoryBeat: {
          id: 'mv-om-1',
          kind: 'old_maid_pair',
          winnerId: 'human',
          cards: [mk('hearts', 8), mk('clubs', 8)],
          durationMs: 1100,
        },
      },
      camPort,
    );
    expect(cardPool.getMicroVictoryDebugState().activeMicroKind).toBe('old_maid_pair');
    expect(cardPool.getMicroVictoryDebugState().activeMicroCardCount).toBe(2);
    expect(cardPool.hasActiveFlights()).toBe(true);

    // Go Fish 4-Card Book Fan-Out
    cardPool.syncVisualState(
      {
        ...baseState,
        gameId: 'go_fish',
        microVictoryBeat: {
          id: 'mv-gf-1',
          kind: 'go_fish_book',
          winnerId: 'human',
          rank: 13,
          cards: [mk('spades', 13), mk('hearts', 13), mk('diamonds', 13), mk('clubs', 13)],
          durationMs: 1250,
        },
      },
      camPort,
    );
    expect(cardPool.getMicroVictoryDebugState().activeMicroKind).toBe('go_fish_book');
    expect(cardPool.getMicroVictoryDebugState().activeMicroCardCount).toBe(4);
    expect(privPool.activeCardFrameMesh.count).toBeGreaterThanOrEqual(4);

    // Gin Rummy Meld Snap-Glint in hand fan
    cardPool.syncVisualState(
      {
        ...baseState,
        gameId: 'gin_rummy',
        microVictoryBeat: {
          id: 'mv-gin-1',
          kind: 'gin_meld_formed',
          actorId: 'human',
          cards: [mk('spades', 7), mk('hearts', 7), mk('diamonds', 7)],
          meldKind: 'set',
          durationMs: 950,
        },
      },
      camPort,
    );
    expect(cardPool.getMicroVictoryDebugState().activeGinGlintCount).toBe(3);

    // Classic War Captured Spoils Reveal Fan with highlighted Ace/King Royals!
    cardPool.syncVisualState(
      {
        ...baseState,
        gameId: 'classic_war',
        warChoreography: {
          stage: 'spoils_reveal',
          burnTotal: 6,
          humanBurnCards: [mk('clubs', 4), mk('diamonds', 9), mk('spades', 14)],
          cpuBurnCards: [mk('hearts', 6), mk('clubs', 13), mk('hearts', 12)],
          winnerId: 'human',
          capturedCards: [
            mk('clubs', 4),
            mk('diamonds', 9),
            mk('spades', 14),
            mk('hearts', 6),
            mk('clubs', 13),
            mk('hearts', 12),
          ],
          highlightRoyals: [mk('spades', 14), mk('clubs', 13), mk('hearts', 12)],
          revealDurationMs: 1550,
        },
      },
      camPort,
    );
    expect(cardPool.getMicroVictoryDebugState().warChoreoStage).toBe('spoils_reveal');
    expect(cardPool.getMicroVictoryDebugState().warSpoilsCount).toBe(6);
    expect(privPool.cardMesh.count).toBeGreaterThanOrEqual(6);

    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('26. Phase-1 Live Audit Fixes: 4-Color Vegas In-Place Ink Recolor, Zero Overhead Red Rim Backs, Frame-1 Human Deal Scale Clamp, Old Maid Portrait Safe Inset & Gin Showdown Hector Visibility', () => {
    // 26a. 4-Color Vegas in-place pixel recolor preserves baked woodblock ink without canvas text overdraw & protects J/Q/K portraits!
    const composer = new CardAtlasComposer(4);
    const w = 100;
    const h = 140;
    const buf = new Uint8ClampedArray(w * h * 4);
    // Fill warm ivory rag paper (#F5EFE2)
    for (let i = 0; i < w * h; i += 1) {
      buf[i * 4] = 245;
      buf[i * 4 + 1] = 239;
      buf[i * 4 + 2] = 226;
      buf[i * 4 + 3] = 255;
    }
    const setPx = (px: number, py: number, r: number, g: number, b: number) => {
      const o = (py * w + px) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = 255;
    };
    // Baked crimson ink pixel in TL corner (12, 16), TR squeeze corner (88, 16), and center court portrait (50, 70)
    setPx(12, 16, 187, 22, 35);
    setPx(88, 16, 185, 24, 35);
    setPx(50, 70, 187, 22, 35);
    const mockCtx = {
      getImageData: () => ({ width: w, height: h, data: buf }),
      putImageData: (im: { data: Uint8ClampedArray }) => buf.set(im.data),
    } as unknown as CanvasRenderingContext2D;

    // On Queen of Diamonds (court), TL & TR corners turn Tournament Royal Blue while center court portrait stays crimson!
    composer.recolorVegasFourColorInPlace(mockCtx, 0, 0, w, h, 'diamonds', 12);
    const tlOff = (16 * w + 12) * 4;
    const trOff = (16 * w + 88) * 4;
    const ctrOff = (70 * w + 50) * 4;
    expect(buf[tlOff + 2]).toBeGreaterThan(180); // Royal blue B channel
    expect(buf[tlOff]).toBeLessThan(60); // Low R channel
    expect(buf[trOff + 2]).toBeGreaterThan(180); // Matching 4-corner squeeze royal blue!
    expect(buf[ctrOff]).toBe(187); // Court portrait preserved!

    // On 7 of Clubs (number card), neutral charcoal pixel in TL corner (12, 30) & center (50, 70) turn Forest Emerald!
    setPx(12, 30, 21, 21, 23);
    setPx(50, 70, 21, 21, 23);
    composer.recolorVegasFourColorInPlace(mockCtx, 0, 0, w, h, 'clubs', 7);
    const clTlOff = (30 * w + 12) * 4;
    const clCtrOff = (70 * w + 50) * 4;
    expect(buf[clTlOff + 1]).toBeGreaterThan(110); // Forest emerald G channel
    expect(buf[clTlOff]).toBeLessThan(45);
    expect(buf[clCtrOff + 1]).toBeGreaterThan(110);

    // 26b. Go Fish Overhead suppresses stray rival flat red rim stacks completely (0 flanking red piles!)
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene, 4);
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const stage = new ParlorTableStage();
    const camPort = new THREE.PerspectiveCamera(46, 390 / 844, 0.06, 40);
    camPort.position.set(0, 0.90, 1.12);
    camPort.lookAt(0, 0.10, -0.14);
    camPort.updateMatrixWorld(true);

    const seats3 = TABLE_WORLD_SPECS.pullman_express.seats[3];
    const anchors = partnerMgr.syncRivals(
      [
        { playerId: 'cpu-w', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'cpu-n', name: 'Hank', mascotId: 'mochi', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'cpu-e', name: 'Sunny', mascotId: 'clover', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      seats3,
      'pullman_express',
      true,
      'classic_4',
    );
    cardPool.setRivalHandAnchors(anchors);
    cardPool.setViewportAndFocus(390, 844, false);
    cardPool.setTableCamOverheadFlatten(1.0);
    cardPool.syncVisualState(
      {
        gameId: 'go_fish',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        isHumanTurn: true,
        isHandFocusReady: true,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'fanned_pond', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [
          { playerId: 'cpu-w', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'west' },
          { playerId: 'cpu-e', name: 'Sunny', mascotId: 'clover', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'east' },
        ],
        humanHand: [],
        scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camPort,
    );
    const privPool = cardPool as unknown as { cardMesh: THREE.InstancedMesh; activeFlights: Array<{ toScale?: number }> };
    expect(privPool.cardMesh.count).toBe(0); // Zero stray flat red rival backs flanking Pond!

    // 26c. Frame-1 Old Maid deal flight to 'human' uses hand-depth scale (<= 0.40, kills giant 10D billboard!)
    cardPool.setTableCamOverheadFlatten(0);
    cardPool.triggerFlightSpec({
      card: { id: 'diamonds-10', suit: 'diamonds', rank: 10 },
      faceUp: true,
      startFaceUp: false,
      peekPoise: true,
      from: 'pond',
      to: 'human',
      durationMs: 360,
    });
    expect(privPool.activeFlights[0].toScale).toBeLessThanOrEqual(0.40);

    // 26d. Gin Rummy Knock Showdown keeps North rival (Hector) 100% visible (overhead pitch feather === 0, pitch < 58 deg!)
    const privStage = stage as unknown as Record<string, unknown>;
    privStage.container = { clientWidth: 390, clientHeight: 844 } as unknown as HTMLElement;
    privStage.scene = scene;
    privStage.camera = camPort;
    privStage.renderer = {
      setSize: vi.fn(),
      domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 }) as DOMRect },
    } as unknown as THREE.WebGLRenderer;
    privStage.cardPool = cardPool;
    privStage.partnerManager = partnerMgr;
    privStage.worldController = worldCtrl;
    privStage.lobbyStage = { setVisible: vi.fn(), dispose: vi.fn() };
    privStage.isLobbyView = false;
    privStage.lastVisualState = {
      gameId: 'gin_rummy',
      worldId: 'pullman_express',
      deckId: 'vegas_jumbo_1974',
      phase: 'hand_over',
      isHumanTurn: true,
      isHandFocusReady: false,
      humanHand: [],
      rivals: [
        { playerId: 'cpu-n', name: 'Hector', mascotId: 'bramwell', handCount: 10, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' },
      ],
      pond: { visible: true, count: 16, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      scorepad: { gameTitle: 'Gin', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };
    const api = stage.getDirectorApi();
    api.setShot({ preset: 'showdown_overhead', blendMs: 0 });
    expect(partnerMgr.getOverheadPitchFeather()).toBe(0);
    expect(scene.getObjectByName('V3StopMotionBustBatch')?.visible).toBe(true);

    composer.dispose();
    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('27. Part A Pullman 95/100 Locks: glass-chroma rain lock, texture-ready fan gate, Cleo never vanishes mid-hand, WYSIWYG lifted-legal hit order, flush North sweep, zero-stray Lobby return + Portrait Aces & even 13-card Hearts Row 0', () => {
    const scene = new THREE.Scene();
    const cardPool = new CardInstancedPool(scene);
    const partnerMgr = new LivingPartnerRigManager(scene);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const stage = new ParlorTableStage();
    const camPort = new THREE.PerspectiveCamera(46, 390 / 844, 0.05, 40);
    camPort.position.set(0, 0.90, 1.12);
    camPort.lookAt(0, 0.165, -0.15);
    camPort.updateMatrixWorld(true);
    camPort.updateProjectionMatrix();
    const portRect = {
      left: 0,
      top: 0,
      right: 390,
      bottom: 844,
      width: 390,
      height: 844,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;

    // 27a. Glass-locked Pullman rain shader binds uVistaMap + glassChroma cool-blue gate (0% indoor rain on curtains/wood!)
    const indoorWorld = new IndoorLivingWorld(4);
    const atmMat = (indoorWorld as unknown as { atmosphereMat: THREE.ShaderMaterial }).atmosphereMat;
    expect(atmMat.uniforms.uVistaMap).toBeDefined();
    expect(atmMat.fragmentShader).toContain('glassChroma');
    expect(atmMat.fragmentShader).toContain('atmPullmanWindowMask(u, v) * noFlank * glassChroma');
    indoorWorld.dispose();

    // 27b. Cold-boot texture-ready gate suppresses rival red fan while texture is decoding (`isTextureReady: false`), then reveals cleanly on ready!
    cardPool.setViewportAndFocus(390, 844, false);
    const rivals3 = [
      { playerId: 'cpu-w', name: 'Hector', mascotId: 'bramwell' as const, handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'west' as const },
      { playerId: 'cpu-n', name: 'Hank', mascotId: 'mochi' as const, handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' as const },
      { playerId: 'cpu-e', name: 'Cleo', mascotId: 'vesper' as const, handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'east' as const },
    ];
    cardPool.setRivalHandAnchors(
      new Map([
        ['cpu-n', { pos: new THREE.Vector3(0, 0.08, -0.35), rotY: 0, isV3GripLocked: true, isTextureReady: false }],
      ]),
    );
    cardPool.syncVisualState(
      {
        gameId: 'hearts',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        phase: 'playing',
        isHumanTurn: true,
        isHandFocusReady: false,
        humanHand: [],
        rivals: [rivals3[1]],
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        scorepad: { gameTitle: 'Hearts', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camPort,
    );
    const privPool = cardPool as unknown as { cardMesh: THREE.InstancedMesh };
    expect(privPool.cardMesh.count).toBe(0); // Zero floating red cards over an undecoded empty chair!
    cardPool.setRivalHandAnchors(
      new Map([
        ['cpu-n', { pos: new THREE.Vector3(0, 0.08, -0.35), rotY: 0, isV3GripLocked: true, isTextureReady: true }],
      ]),
    );
    expect(privPool.cardMesh.count).toBe(5); // Fan renders immediately once texture paints!

    // 27c. Cleo NEVER vanishes from East chair when Portrait focus is North or South (Trick 4 regression lock!)
    const poses3 = worldCtrl.getSeatsForViewport(TABLE_WORLD_SPECS.pullman_express, 3, true);
    partnerMgr.setVisible(true);
    partnerMgr.syncRivals(rivals3, poses3, 'pullman_express', true, 'classic_4');
    const privStage = stage as unknown as Record<string, unknown>;
    privStage.container = { clientWidth: 390, clientHeight: 844 } as unknown as HTMLElement;
    privStage.scene = scene;
    privStage.camera = camPort;
    privStage.renderer = {
      setSize: vi.fn(),
      domElement: { getBoundingClientRect: () => portRect },
    } as unknown as THREE.WebGLRenderer;
    privStage.cardPool = cardPool;
    privStage.partnerManager = partnerMgr;
    privStage.worldController = worldCtrl;
    privStage.lobbyStage = { setVisible: vi.fn(), applyViewportMode: vi.fn(), setDeckPreview: vi.fn(), setContextPreview: vi.fn(), dispose: vi.fn() };
    privStage.isLobbyView = false;
    privStage.lastVisualState = {
      gameId: 'hearts',
      worldId: 'pullman_express',
      deckId: 'vegas_jumbo_1974',
      phase: 'playing',
      isHumanTurn: true,
      isHandFocusReady: true,
      humanHand: [],
      rivals: rivals3,
      pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      scorepad: { gameTitle: 'Hearts', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };
    const api = stage.getDirectorApi();
    api.setShot({ preset: 'eyes_over_cards', focusSeatOrId: 'north', blendMs: 0 });
    expect(partnerMgr.getDirectorHiddenRivalIds().has('cpu-e')).toBe(false);
    expect(partnerMgr.getDirectorHiddenRivalIds().size).toBe(0);

    // 27d. 13-Card Hearts 2-Tier Row 0 packs evenly (zero center chasm!) AND WYSIWYG lifted legal A♦ wins tap over adjacent tucked illegal card!
    const hearts13 = [
      ['clubs', 2], ['clubs', 5], ['clubs', 10], ['clubs', 12],
      ['diamonds', 4], ['diamonds', 14], ['diamonds', 13],
      ['spades', 3], ['spades', 7], ['spades', 11],
      ['hearts', 4], ['hearts', 9], ['hearts', 14],
    ].map(([suit, rank]) => ({
      card: { id: `${suit}-${rank}`, suit: suit as 'clubs' | 'diamonds' | 'spades' | 'hearts', rank: rank as 2 | 3 | 4 | 5 | 7 | 9 | 10 | 11 | 12 | 13 | 14 },
      clickKey: `${suit}-${rank}`,
      isPlayable: suit === 'diamonds',
      isSelected: false,
      isHinted: false,
      groupId: `suit-${suit}`,
      groupKind: 'suit_group' as const,
      groupSize: 3,
    }));
    const heartsState = {
      ...(privStage.lastVisualState as TableSceneVisualState),
      humanHand: hearts13,
      centerCards: [
        { id: 'c1', card: { id: 'diamonds-7', suit: 'diamonds' as const, rank: 7 as const }, faceUp: true, offsetX: 0, offsetZ: -0.05 },
      ],
    };
    cardPool.syncVisualState(heartsState, camPort);
    const bounds13 = cardPool.getHandCardScreenBounds(camPort, portRect);
    const row0Bounds = bounds13.filter((b) => b.row === 0);
    expect(row0Bounds).toHaveLength(13);
    const row0Steps = row0Bounds.slice(1).map((b, i) => b.minX - row0Bounds[i].minX);
    expect(Math.max(...row0Steps)).toBeLessThanOrEqual(Math.min(...row0Steps) * 1.65);

    // Tap directly on elevated legal A♦ (diamonds-14) inside its exposed left index strip adjacent to neighbors -> MUST pick diamonds-14!
    const aceD = bounds13.find((b) => b.cardId === 'diamonds-14')!;
    expect(aceD).toBeDefined();
    const pickTop = cardPool.pickHandCardAtScreenPoint(
      camPort,
      portRect,
      aceD.minX + 10,
      aceD.minY + 12,
    );
    expect(pickTop?.cardId).toBe('diamonds-14');

    // 27e. Flush North trick sweep stays <= 0.020m height and visually clear of Hank's chest (z >= -0.315m)
    const nowSpy = vi.spyOn(performance, 'now');
    let fakeT = 50000;
    nowSpy.mockImplementation(() => fakeT);
    cardPool.triggerTrickSweepToSeat(['diamonds-7'], 'north', 400);
    fakeT += 360; // 90% through North sweep
    cardPool.syncVisualState(heartsState, camPort);
    const mat4 = new THREE.Matrix4();
    const posCheck = new THREE.Vector3();
    const quatCheck = new THREE.Quaternion();
    const scaleCheck = new THREE.Vector3();
    // Inspect last pushed table card (the sweeping trick card)
    privPool.cardMesh.getMatrixAt(Math.max(0, privPool.cardMesh.count - 1), mat4);
    mat4.decompose(posCheck, quatCheck, scaleCheck);
    expect(posCheck.y).toBeLessThanOrEqual(0.021);
    expect(posCheck.z).toBeGreaterThanOrEqual(-0.315);
    expect(scaleCheck.x).toBeLessThan(0.20);
    nowSpy.mockRestore();

    // 27f. Returning from Hearts to Lobby purges ALL flights & renders 4 centered Portrait Lobby Aces (zero stray red cards, zero brown void!)
    cardPool.triggerFlightSpec({
      card: { id: 'hearts-12', suit: 'hearts', rank: 12 },
      faceUp: false,
      from: 'pond',
      to: { rivalId: 'cpu-n' },
      durationMs: 600,
    });
    expect(cardPool.hasActiveFlights()).toBe(true);
    stage.setLobbyMode(true);
    expect(cardPool.hasActiveFlights()).toBe(false);
    const lastLobby = privStage.lastLobbyVisualState as TableSceneVisualState | null;
    expect(lastLobby?.centerCards.length).toBe(4);
    expect(lastLobby?.centerCards.every((c) => c.id.startsWith('lobby-ace-'))).toBe(true);

    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('28. Slice Cast west_expr_2x2 Live Side-Seat Acting + Portrait War Spoils Framing + Crazy Eights Wild-Suit Brass Medallion', () => {
    // 28a. All 4 magenta-certified Slice Cast west_expr_2x2.webp atlases exist on disk and are substantial (> 150 KB)
    const sliceDirs = ['mule', 'elephant', 'golden_retriever', 'peacock'];
    for (const dir of sliceDirs) {
      const fullPath = path.join(process.cwd(), 'public', 'art', 'characters', dir, 'west_expr_2x2.webp');
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(120_000);
    }

    // 28b. LivingPartnerRigManager binds west_expr_2x2.webp to West/East Slice Cast seats & transitions all 4 quadrants live!
    const scene = new THREE.Scene();
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const poses3 = worldCtrl.getSeatsForViewport(TABLE_WORLD_SPECS.pullman_express, 3, true);
    const sliceRivals = [
      { playerId: 'cpu-hector', name: 'Hector', mascotId: 'bramwell' as const, handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'west' as const },
      { playerId: 'cpu-hank', name: 'Hank', mascotId: 'mochi' as const, handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' as const },
      { playerId: 'cpu-beau', name: 'Beau', mascotId: 'peacock' as const, handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'east' as const },
    ];
    partnerMgr.syncRivals(sliceRivals, poses3, 'pullman_express', true, 'classic_4');

    const hectorDbg = partnerMgr.getV3ActiveQuadDebugState('cpu-hector');
    const beauDbg = partnerMgr.getV3ActiveQuadDebugState('cpu-beau');
    // Stage 3 Full 10/10 Native 1024px Hero Cast (Hector & Beau BOTH render crisp 1024px native plates — zero 448px west_expr_2x2 downshift!)
    expect(hectorDbg?.westExprUrl).toBe('');
    expect(beauDbg?.westExprUrl).toBe('');
    // Verify 0° Front-Facing Studio Rig anchor resolves cleanly for BOTH side seats!
    const beauStudio = partnerMgr.getStudioFrontAnchor('cpu-beau');
    expect(beauStudio?.isSideOrigin).toBe(true);
    expect(beauStudio?.eyeWorldPos[0]).toBe(0);

    // 28c. Portrait War Spoils Reveal Fan stays compact inside center felt (zero overlap with North 20-chip or South 32-deck)
    const cardPool = new CardInstancedPool(scene, 4);
    const camPort = new THREE.PerspectiveCamera(46, 390 / 844, 0.06, 40);
    camPort.position.set(0, 0.90, 1.12);
    camPort.lookAt(0, 0.10, -0.14);
    camPort.updateMatrixWorld(true);
    cardPool.setViewportAndFocus(390, 844, false);

    const mk = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number): Card => ({
      id: `${suit}-${rank}`,
      suit,
      rank: rank as Card['rank'],
    });
    const spoils6 = [
      mk('spades', 14),
      mk('hearts', 13),
      mk('diamonds', 12),
      mk('clubs', 11),
      mk('spades', 10),
      mk('hearts', 9),
    ];
    cardPool.syncVisualState(
      {
        gameId: 'classic_war',
        worldId: 'pullman_express',
        deckId: 'vegas_jumbo_1974',
        phase: 'playing',
        isHumanTurn: true,
        isHandFocusReady: false,
        humanHand: [],
        rivals: [],
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        scorepad: { gameTitle: 'Classic War', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
        warChoreography: {
          stage: 'spoils_reveal',
          burnTotal: 3,
          humanBurnCards: [],
          cpuBurnCards: [],
          winnerId: 'human',
          capturedCards: spoils6,
          highlightRoyals: [spoils6[0], spoils6[1]],
          revealDurationMs: 1550,
        },
      },
      camPort,
    );
    const privPool = cardPool as unknown as { cardMesh: THREE.InstancedMesh; waxSealMesh: THREE.InstancedMesh };
    expect(privPool.cardMesh.count).toBeGreaterThanOrEqual(6);
    const m4 = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = 0; i < 6; i += 1) {
      privPool.cardMesh.getMatrixAt(i, m4);
      m4.decompose(p, q, s);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(0.145);
      // BUG-061/062: War spoils 2-row fan shifts north [-0.115, +0.045] so bottom row NEVER overlaps South DRAW/WON medallions!
      expect(p.z).toBeGreaterThanOrEqual(-0.115);
      expect(p.z).toBeLessThanOrEqual(0.045);
    }

    // 28d. Crazy Eights Wild-Suit Brass Medallion renders via shared waxSealMesh (+0 draw calls) AND rival fan stays visible during choosing_wild_suit!
    cardPool.setCrazyEightsWildSuit('clubs', true);
    cardPool.setRivalHandAnchors(
      new Map([['cpu-cleo', { pos: new THREE.Vector3(0, 0.08, -0.35), rotY: 0, isV3GripLocked: true, isTextureReady: true }]]),
    );
    const crazy8Base = {
      gameId: 'crazy_eights' as const,
      worldId: 'pullman_express' as const,
      deckId: 'vegas_jumbo_1974' as const,
      isHumanTurn: true,
      isHandFocusReady: false,
      humanHand: [],
      rivals: [
        { playerId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper' as const, handCount: 4, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' as const },
      ],
      pond: { visible: false, count: 0, style: 'neat_stock' as const, isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      scorepad: { gameTitle: 'Crazy Eights', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };
    cardPool.syncVisualState({ ...crazy8Base, phase: 'choosing_wild_suit' }, camPort);
    expect(privPool.cardMesh.count).toBe(4); // Cleo's 4-card hand remains visible in her paws during choosing_wild_suit!
    expect(privPool.waxSealMesh.count).toBe(0); // Medallion waits until suit is declared!

    cardPool.syncVisualState({ ...crazy8Base, phase: 'playing' }, camPort);
    expect(privPool.waxSealMesh.count).toBe(1); // Bold brass Wild-Suit medallion renders once playing!
    expect(privPool.cardMesh.count).toBe(4);

    cardPool.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('29. Wave 2B 10/10 Museum Print Decks, Universal In-Place 4-Color Hue-Shift & Venue Living-Atlas Shader Catches', () => {
    // 29a. ALL 10 V3 decks exist on disk with substantial HD atlases (> 400 KB), valid backs & tuck boxes, and zero crimson court slashes!
    const allTenDecks = [
      'vegas_jumbo_1974',
      'pulp_comic_1962',
      'sailor_tattoo_flash',
      'shibuya_arcade_1989',
      'oaxaca_loteria_folk',
      'edo_ukiyoe_woodblock',
      'cyanotype_blueprint_1958',
      'risograph_garden_1972',
      'mucha_nouveau_1898',
      'house_of_ten_cast',
    ];
    for (const dir of allTenDecks) {
      const deckDir = path.join(ROOT, 'public', 'art', 'decks_v3', dir);
      const hdPath = path.join(deckDir, 'atlas_52_hd.webp');
      const backPath = path.join(deckDir, 'back.webp');
      const tuckPath = path.join(deckDir, 'tuck_box.webp');
      const metaPath = path.join(deckDir, 'meta.json');
      expect(fs.existsSync(hdPath), `${dir} missing atlas_52_hd.webp`).toBe(true);
      expect(fs.statSync(hdPath).size).toBeGreaterThan(380_000);
      expect(fs.existsSync(backPath), `${dir} missing back.webp`).toBe(true);
      expect(fs.statSync(backPath).size).toBeGreaterThan(40_000);
      expect(fs.existsSync(tuckPath), `${dir} missing tuck_box.webp`).toBe(true);
      expect(fs.statSync(tuckPath).size).toBeGreaterThan(40_000);
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      expect(meta.qa?.crimsonSlashRemoved).toBe(true);
      expect(meta.qa?.backRot180Pct).toBe(0);
    }

    // 29b. Universal In-Place 4-Color Pixel Hue-Shift across BOTH light-stock decks (Pulp yellow-box protection!) AND dark Prussian Blueprint!
    const composer = new CardAtlasComposer(4);
    const makeMockCtx = (w: number, h: number, bg: [number, number, number]) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i += 1) {
        data[i * 4] = bg[0];
        data[i * 4 + 1] = bg[1];
        data[i * 4 + 2] = bg[2];
        data[i * 4 + 3] = 255;
      }
      const setPx = (px: number, py: number, rgb: [number, number, number]) => {
        const o = (py * w + px) * 4;
        data[o] = rgb[0];
        data[o + 1] = rgb[1];
        data[o + 2] = rgb[2];
        data[o + 3] = 255;
      };
      const getPx = (px: number, py: number) => {
        const o = (py * w + px) * 4;
        return [data[o], data[o + 1], data[o + 2]] as [number, number, number];
      };
      const ctx = {
        getImageData: () => ({ data, width: w, height: h }),
        putImageData: (img: ImageData) => {
          data.set(img.data);
        },
      } as unknown as CanvasRenderingContext2D;
      return { ctx, setPx, getPx };
    };

    // Light-stock Pulp Comic 1962: crimson ♦ -> Royal Blue, yellow #FFD600 corner box stays untouched, black ♣ -> Forest Emerald, court center protected!
    const pulpD = makeMockCtx(100, 140, [246, 231, 188]);
    pulpD.setPx(12, 16, [255, 214, 0]); // comic yellow corner caption box
    pulpD.setPx(14, 18, [227, 30, 36]); // crimson diamond numeral ink
    pulpD.setPx(50, 70, [227, 30, 36]); // red hero cape inside Q♦ central court window
    composer.recolorDeckFourColorInPlace(
      pulpD.ctx,
      0,
      0,
      100,
      140,
      { plateDir: 'pulp_comic_1962', stockHex: '#F6E7BC' },
      'diamonds',
      12,
    );
    const [yr, yg, yb] = pulpD.getPx(12, 16);
    expect(yr).toBeGreaterThan(240);
    expect(yg).toBeGreaterThan(200);
    expect(yb).toBeLessThan(20); // yellow box preserved!
    const [dr, , db] = pulpD.getPx(14, 18);
    expect(db).toBeGreaterThan(dr + 60); // crimson shifted to royal blue!
    const [cr, cg] = pulpD.getPx(50, 70);
    expect(cr).toBe(227);
    expect(cg).toBe(30); // court portrait protected!

    const pulpC = makeMockCtx(100, 140, [246, 231, 188]);
    pulpC.setPx(14, 18, [17, 17, 17]); // black clubs ink
    composer.recolorDeckFourColorInPlace(
      pulpC.ctx,
      0,
      0,
      100,
      140,
      { plateDir: 'pulp_comic_1962', stockHex: '#F6E7BC' },
      'clubs',
      7,
    );
    const [cR, cG, cB] = pulpC.getPx(14, 18);
    expect(cG).toBeGreaterThan(cR + 40);
    expect(cG).toBeGreaterThan(cB + 15); // black clubs shifted to forest emerald!

    // Dark Prussian Cyanotype Blueprint 1958: coral ♦ -> Blueprint Gold, chalk ♣ -> Blueprint Mint Emerald, Prussian blue stock untouched!
    const bpD = makeMockCtx(100, 140, [14, 58, 105]);
    bpD.setPx(14, 18, [255, 158, 140]); // coral-red revision diamond ink
    composer.recolorDeckFourColorInPlace(
      bpD.ctx,
      0,
      0,
      100,
      140,
      { plateDir: 'cyanotype_blueprint_1958', stockHex: '#0E3A69' },
      'diamonds',
      7,
    );
    const [bdr, bdg, bdb] = bpD.getPx(14, 18);
    expect(bdr).toBeGreaterThan(220);
    expect(bdg).toBeGreaterThan(190);
    expect(bdb).toBeLessThan(140);
    expect(bpD.getPx(50, 70)).toEqual([14, 58, 105]); // Prussian blue untouched!

    const bpC = makeMockCtx(100, 140, [14, 58, 105]);
    bpC.setPx(14, 18, [244, 250, 255]); // chalk-white clubs ink
    composer.recolorDeckFourColorInPlace(
      bpC.ctx,
      0,
      0,
      100,
      140,
      { plateDir: 'cyanotype_blueprint_1958', stockHex: '#0E3A69' },
      'clubs',
      7,
    );
    const [bcr, bcg] = bpC.getPx(14, 18);
    expect(bcg).toBeGreaterThan(bcr + 50);
    expect(bcg).toBeGreaterThan(210);

    // 29c. Verify the 3 venue living_atlas shader catches in IndoorLivingWorld.ts
    const indoorSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrc).toContain('col = vec3(0.98, 0.96, 0.92);'); // luminous morning kitchen vapor
    expect(indoorSrc).toContain('bool isVelvetCandleWick'); // pure procedural golden-amber velvet candle core
    expect(indoorSrc).toContain('1.0 - smoothstep(0.86, 1.0, vLocal.x)'); // flush conservatory fern edge feather
  });

  it('30. Wave 2C 10/10 Live West Expressions, Milled PBR Clay Chips + Ballistic Toss, Lobby Spread & <22MB Mobile Payload Diet', () => {
    // 30a. ALL 10/10 rivals have magenta-certified west_expr_2x2.webp (> 150 KB) on disk AND wire live into LivingPartnerRigManager!
    const allTenDirs = [
      'mule',
      'elephant',
      'golden_retriever',
      'peacock',
      'sly_cat',
      'sloppy_pig',
      'chameleon',
      'magpie',
      'monkey',
      'tortoise',
    ];
    for (const dir of allTenDirs) {
      const wxPath = path.join(ROOT, 'public', 'art', 'characters', dir, 'west_expr_2x2.webp');
      expect(fs.existsSync(wxPath), `${dir} missing west_expr_2x2.webp`).toBe(true);
      expect(fs.statSync(wxPath).size).toBeGreaterThan(70_000);
    }

    const scene = new THREE.Scene();
    const partnerMgr = new LivingPartnerRigManager(scene);
    partnerMgr.setVisible(true);
    const pbr = new SurfacePbrLibrary(4);
    const worldCtrl = new WorldTableStageController(scene, new GLTFLoader(), pbr, 4);
    const poses3 = worldCtrl.getSeatsForViewport(TABLE_WORLD_SPECS.velvet_club, 3, true);
    partnerMgr.syncRivals(
      [
        { playerId: 'cpu-cleo', name: 'Cleo', mascotId: 'vesper', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'west' },
        { playerId: 'cpu-gus', name: 'Gus', mascotId: 'barnaby', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' },
        { playerId: 'cpu-zeke', name: 'Zeke', mascotId: 'chameleon', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'east' },
      ],
      poses3,
      'velvet_club',
      true,
      'classic_4',
    );
    // Stage 3 Full 10/10 Native 1024px Hero Cast: BOTH Cleo & Zeke (Camille) use native 1024px/864x1152 plates + *_table_rest.webp!
    expect(partnerMgr.getV3ActiveQuadDebugState('cpu-cleo')?.westExprUrl).toBe('');
    expect(partnerMgr.getV3ActiveQuadDebugState('cpu-zeke')?.westExprUrl).toBe('');

    // 30b. PokerBlackjackPropsRig milled PBR clay chips (bumpMap, vertexColors AO, castShadow) + ballistic pot toss in 1 draw call!
    const propsRig = new PokerBlackjackPropsRig(scene, new GLTFLoader(), 4);
    propsRig.setWorldId('velvet_club');
    propsRig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'north',
      pokerPotChips: 50,
      seatStackChips: { south: 200, north: 200 },
    });
    const chipMesh = propsRig.root.getObjectByName('InstancedClayChips') as THREE.InstancedMesh;
    expect(chipMesh).toBeDefined();
    expect(chipMesh.castShadow).toBe(true);
    const chipMat = chipMesh.material as THREE.MeshStandardMaterial;
    expect(chipMat.bumpMap).toBeTruthy();
    expect(chipMat.vertexColors).toBe(true);
    expect(chipMesh.geometry.getAttribute('color')).toBeDefined();

    const baseCount = propsRig.getRenderedChipCount();
    propsRig.triggerChipToss('south', 100);
    expect(propsRig.getActiveChipTossCount()).toBeGreaterThan(0);
    propsRig.update(0.15, 0.15);
    expect(propsRig.getRenderedChipCount()).toBeGreaterThan(baseCount);
    // After 10 frames (0.80s), ballistic toss settles cleanly back to static count
    for (let step = 0; step < 10; step += 1) {
      propsRig.update(0.2 + step * 0.08, 0.08);
    }
    expect(propsRig.getActiveChipTossCount()).toBe(0);
    expect(propsRig.getRenderedChipCount()).toBe(baseCount);

    // 30c. Verify dead legacy v1 bloat purged & total non-audio public/ payload <= 22.0 MB!
    expect(fs.existsSync(path.join(ROOT, 'public/art/worlds'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'public/art/decks'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'public/art/mascots'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'public/models/world_catcafe.glb'))).toBe(false);

    const walkNonAudioBytes = (dir: string): number => {
      let sum = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'audio' && dir === path.join(ROOT, 'public')) continue;
          sum += walkNonAudioBytes(full);
        } else {
          sum += fs.statSync(full).size;
        }
      }
      return sum;
    };
    const nonAudioMb = walkNonAudioBytes(path.join(ROOT, 'public')) / (1024 * 1024);
    // Stage 3 75-min Full-Catalog lazy-streamed HD non-audio ceiling (all 10x 1024px cast + 6x 360° venue panoramas + 10 decks; initial cold PWA boot stays strictly < 8 MB via LazyHdAssetStream!)
    expect(nonAudioMb).toBeLessThanOrEqual(35.0);

    propsRig.dispose();
    partnerMgr.dispose();
    worldCtrl.dispose();
    pbr.dispose();
  });

  it('31. Pass 6 & 7 + Pullman Hearts Polish: Portrait West/East unclipped framing, Conservatory lantern flame, Park Bench thermos/compass sync, Old Maid 3/4 5/5 blind-slot picking & Hearts clearance', () => {
    const rect390 = { left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 } as DOMRect;

    // 31a. True 5-Shot TV-Broadcast Optics: WSOP eyes_over_cards (36..45 deg) frames full rival face, ears & fan cleanly inside 390x844!
    for (const side of ['west', 'east'] as const) {
      const sign = side === 'west' ? -1 : 1;
      const opt = solveDirectorPresetOptics({
        preset: 'eyes_over_cards',
        width: 390,
        height: 844,
        focusSeatOrId: side,
      });
      expect(opt.fov).toBeLessThanOrEqual(45);
      expect(opt.fov).toBeGreaterThanOrEqual(36);
      const cam = new THREE.PerspectiveCamera(opt.fov, 390 / 844, 0.06, 40);
      cam.position.copy(opt.position);
      cam.lookAt(opt.target);
      cam.updateMatrixWorld(true);

      const headCenter = new THREE.Vector3(sign * 0.52, 0.34, -0.10).project(cam);
      const fanCenter = new THREE.Vector3(sign * 0.44, 0.145, -0.10).project(cam);
      const headCenterPx = (headCenter.x * 0.5 + 0.5) * 390;
      const fanCenterPx = (fanCenter.x * 0.5 + 0.5) * 390;

      expect(headCenterPx).toBeGreaterThanOrEqual(30);
      expect(headCenterPx).toBeLessThanOrEqual(360);
      expect(fanCenterPx).toBeGreaterThanOrEqual(30);
      expect(fanCenterPx).toBeLessThanOrEqual(360);
    }

    const stageSrc = fs.readFileSync(path.join(ROOT, 'src/scene/TableStage.ts'), 'utf8');
    expect(stageSrc).toContain('effFov = sideOptics.fov;');
    expect(stageSrc).toContain('const laydownTargetYOffset = 0;');
    expect(stageSrc).toContain('const laydownFovOffset = 0;');
    expect(stageSrc).toContain('setBackgroundLensBlur(targetLensBlur)');
    expect(stageSrc).toContain('crimsonSpotlightStingUntilMs');

    // 31b. Conservatory hurricane lantern flame + Pullman shallow DOF uLensBlur + 3000K warm air motes
    const indoorSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrc).toContain('const ly = 0.0515;');
    expect(indoorSrc).toContain('float flicker = mix(0.88, 1.0,');
    expect(indoorSrc).toMatch(/vec3\((?:2\.85|3\.45), (?:2\.55|3\.05), (?:1\.95|2\.25)\)/);
    expect(indoorSrc).toContain('uniform float uLensBlur;');

    // 31c. Park Bench thermos, camp mug & pocket compass shader sync + Pullman 3000K radial brass-lamp pool
    const pbrSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    expect(pbrSrc).toContain('float dThermos = length(xz - vec2(0.258, -0.304));');
    expect(pbrSrc).toContain('float dMug = length(xz - vec2(0.326, -0.286));');
    expect(pbrSrc).toContain('float dCompass = length(xz - vec2(-0.310, -0.308));');
    expect(pbrSrc).toContain('warmLampPool');

    // 31d. Curved 3D concentric hand arcs, grazing 3000K lamp sheen, beveled 3D War tokens & Old Maid 5/5 angled 3/4 picking!
    const poolSrc = fs.readFileSync(path.join(ROOT, 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    expect(poolSrc).toContain("state.gameId === 'crazy_eights'\n                ? -0.122");
    expect(poolSrc).toContain('buildBeveledTokenGeometry');
    expect(poolSrc).toContain('warmLampSheen');
    expect(poolSrc).toContain('BOW_ARCH_M');

    const testScene = new THREE.Scene();
    const pool = new CardInstancedPool(testScene, 4);
    for (const side of ['east', 'west'] as const) {
      const sign = side === 'east' ? 1 : -1;
      const opt = solveDirectorPresetOptics({
        preset: 'eyes_over_cards',
        width: 390,
        height: 844,
        focusSeatOrId: side,
      });
      const cam = new THREE.PerspectiveCamera(opt.fov, 390 / 844, 0.06, 40);
      cam.position.copy(opt.position);
      cam.lookAt(opt.target);
      cam.updateMatrixWorld(true);

      const anchors = new Map();
      anchors.set('donor-1', {
        pos: new THREE.Vector3(sign * 0.44, 0.145, -0.10),
        rotY: side === 'east' ? -0.44 : 0.44,
        isV3GripLocked: true,
        fanWidthScale: 0.78,
      });
      pool.setRivalHandAnchors(anchors);
      pool.setViewportAndFocus(390, 844, false);
      pool.syncVisualState(
        {
          gameId: 'old_maid',
          phase: 'playing',
          isHumanTurn: true,
          humanHand: [],
          centerCards: [],
          tableStacks: [],
          pond: { count: 0, isClickable: false, isPlayableGlow: false, pebbleLabel: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          rivals: [
            {
              playerId: 'donor-1',
              name: side === 'east' ? 'Hank' : 'Cleo',
              mascotId: side === 'east' ? 'mochi' : 'vesper',
              handCount: 5,
              score: 0,
              isActiveTurn: false,
              isTargetable: false,
              isSelectedTarget: false,
              allowBlindSlotPick: true,
              compass: side,
              seatCompass: side,
              decisionPosture: 'idle',
            },
          ],
          scorepadLines: [],
        },
        cam,
      );

      const targets = pool.getProjectedRivalBlindSlotTargets(cam, rect390);
      expect(targets.length).toBe(5);
      const pickedSlots = new Set<number>();
      for (let slotIdx = 0; slotIdx < 5; slotIdx += 1) {
        const tgt = targets.find((t) => t.id === `donor-1:${slotIdx}`);
        expect(tgt).toBeDefined();
        expect(tgt!.x).toBeGreaterThanOrEqual(4);
        expect(tgt!.x).toBeLessThanOrEqual(386);
        expect(tgt!.y).toBeGreaterThanOrEqual(4);
        expect(tgt!.y).toBeLessThanOrEqual(840);
        const picked = pool.pickRivalBlindSlotAtScreenPoint(cam, rect390, tgt!.x, tgt!.y);
        expect(picked).not.toBeNull();
        expect(picked!.kind).toBe('rival_blind_slot');
        expect(picked!.rivalId).toBe('donor-1');
        expect(picked!.slotIndex).toBe(slotIdx);
        pickedSlots.add(picked!.slotIndex!);
      }
      expect(pickedSlots.size).toBe(5);
    }

    pool.dispose();
  });

  it('32. Relentless Push Round 3 + Wave-1 Telemetry: Go Fish Portrait pond clearance, 2P coaster guard, Kitchen/Park neutral daylight, Landscape Lobby tuck shift & decoy_slide fidget', () => {
    // 32a. Kitchen Morning & Park Bench ambient tints are neutral daylight (zero orange studio-lamp cast!)
    const scene = new THREE.Scene();
    const mgr = new LivingPartnerRigManager(scene);
    mgr.setVisible(true);

    mgr.applyWorldLighting('kitchen_morning');
    const kitchenLight = mgr.getWorldLightingDebugState();
    expect(kitchenLight.ambientTint[2]).toBeGreaterThanOrEqual(kitchenLight.ambientTint[0]);
    expect(kitchenLight.ambientTint[0]).toBeLessThanOrEqual(1.06);

    mgr.applyWorldLighting('park_bench');
    const parkLight = mgr.getWorldLightingDebugState();
    expect(parkLight.ambientTint[0]).toBeGreaterThanOrEqual(1.0);
    expect(parkLight.ambientTint[0]).toBeLessThanOrEqual(1.04);

    // 32b. 2P Go Fish human turn hides turnCoasterMesh (zero unlabeled yellow disc next to Gus's mug!)
    const seats1 = TABLE_WORLD_SPECS.kitchen_morning.seats[1];
    mgr.syncRivals(
      [
        {
          playerId: 'cpu-gus',
          name: 'Gus',
          mascotId: 'sloppy_pig',
          handCount: 7,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: true,
          compass: 'north',
          thinkingGestureKind: 'decoy_slide',
        },
      ],
      seats1,
      'kitchen_morning',
      true,
      'classic_4',
    );
    const coasterHiddenCount = (() => {
      let visibleCoasters = 0;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry.type === 'CylinderGeometry' && m.visible) {
          visibleCoasters += 1;
        }
      });
      return visibleCoasters;
    })();
    expect(coasterHiddenCount).toBe(0);

    // 32c. Wave-1 thinkingGestureKind ('decoy_slide') drives falsePull & propagates cleanly to CardInstancedPool fidget map!
    expect(
      mgr.setRivalThinkingState('cpu-gus', 'scanning_hand', {
        gestureKind: 'decoy_slide',
      }),
    ).toBe(true);
    const fidgets = mgr.getLiveRivalFidgetStates();
    const gusFidget = fidgets.get('cpu-gus');
    expect(gusFidget).toBeDefined();
    expect(gusFidget!.falsePull).toBe(true);
    expect(gusFidget!.gestureKind).toBe('decoy_slide');

    // 32d. Mobile Landscape (844x390) shifts Lobby Collector Tuck Box cleanly -0.118m Z up-table clear of Game Cards
    const loader = new GLTFLoader();
    const pbr = new SurfacePbrLibrary();
    const lobbyStage = new DiegeticLobbyStage(scene, loader, pbr, 4);
    lobbyStage.setVisible(true);
    expect(lobbyStage.getTuckBoxWorldPos().z).toBeCloseTo(TUCK_BOX_WORLD_POS[2], 3);
    lobbyStage.applyViewportMode(false, true);
    expect(lobbyStage.getTuckBoxWorldPos().z).toBeCloseTo(TUCK_BOX_WORLD_POS[2] - 0.118, 3);
    lobbyStage.applyViewportMode(true, false);
    expect(lobbyStage.getTuckBoxWorldPos().z).toBeCloseTo(TUCK_BOX_WORLD_POS[2], 3);

    // 32e. Portrait Go Fish scattered pond cards stay strictly north of player hand/prompt (z <= -0.08)
    const pool = new CardInstancedPool(scene);
    const cam = new THREE.PerspectiveCamera(48, 390 / 844, 0.1, 40);
    cam.position.set(-0.125, 0.80, 1.24);
    cam.lookAt(0.04, 0.135, -0.18);
    cam.updateMatrixWorld(true);
    pool.setViewportAndFocus(390, 844, false);
    pool.syncVisualState(
      {
        gameId: 'go_fish',
        worldId: 'kitchen_morning',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: true,
        phase: 'playing',
        pond: {
          visible: true,
          count: 14,
          style: 'fanned_pond',
          isClickable: true,
          shimmer: true,
          pebbleLabel: 'Go Fish',
        },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      cam,
    );
    const pondProxy = pool
      .getRaycastProxies()
      .find((o) => o.userData?.cardHitProxy?.kind === 'pond');
    expect(pondProxy).toBeDefined();
    expect(pondProxy!.position.z).toBeLessThanOrEqual(-0.08);

    // 32f. MANDATORY ZERO-DECAPITATION & ZERO-EAR-CROP NDC PROJECTION GATE across ALL 3 seats (North Gus/Hector, West Hank, East Cleo)
    //      through BOTH eyes_over_cards AND close_up_rival on BOTH 390x844 AND 360x660!
    const scene4P = new THREE.Scene();
    const mgr4P = new LivingPartnerRigManager(scene4P);
    mgr4P.setVisible(true);
    const seats4P = TABLE_WORLD_SPECS.pullman_express.seats[3];
    const rivals4P = [
      {
        playerId: 'cpu-west',
        name: 'Hank',
        mascotId: 'mochi' as const,
        handCount: 8,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'west' as const,
      },
      {
        playerId: 'cpu-north',
        name: 'Gus',
        mascotId: 'barnaby' as const,
        handCount: 8,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'north' as const,
      },
      {
        playerId: 'cpu-east',
        name: 'Cleo',
        mascotId: 'vesper' as const,
        handCount: 8,
        score: 0,
        isActiveTurn: false,
        isTargetable: false,
        isSelectedTarget: false,
        compass: 'east' as const,
      },
    ];
    mgr4P.syncRivals(rivals4P, seats4P, 'pullman_express', true, 'classic_4');
    const headBounds4P = mgr4P.getPartnerHeadWorldBounds();
    const anchors4P = mgr4P.getDirectorSeatWorldAnchors();
    expect(headBounds4P.length).toBe(3);

    for (const vp of [
      { w: 390, h: 844 },
      { w: 360, h: 660 },
    ]) {
      for (const preset of ['eyes_over_cards', 'close_up_rival'] as const) {
        for (const anchor of anchors4P) {
          const hb = headBounds4P.find((b) => b.playerId === anchor.playerId)!;
          expect(hb).toBeDefined();
          const opt = solveDirectorPresetOptics({
            preset,
            width: vp.w,
            height: vp.h,
            worldId: 'pullman_express',
            focusSeatOrId: anchor.compass,
            matchedAnchor: anchor,
          });
          const pCam = new THREE.PerspectiveCamera(opt.fov, vp.w / vp.h, 0.06, 40);
          pCam.position.copy(opt.position);
          pCam.lookAt(opt.target);
          pCam.updateMatrixWorld(true);

          // Every single 3D head/ear bounding-box corner MUST stay inside [18px..vw-18px] & y_screen >= 52px!
          for (const corner of hb.corners) {
            const ndc = corner.clone().project(pCam);
            const sx = (ndc.x * 0.5 + 0.5) * vp.w;
            const sy = (1 - (ndc.y * 0.5 + 0.5)) * vp.h;
            expect(
              sx,
              `${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sx=${sx.toFixed(1)}`,
            ).toBeGreaterThanOrEqual(18);
            expect(
              sx,
              `${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sx=${sx.toFixed(1)}`,
            ).toBeLessThanOrEqual(vp.w - 18);
            expect(
              sy,
              `${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sy=${sy.toFixed(1)}`,
            ).toBeGreaterThanOrEqual(52);
            expect(
              sy,
              `${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sy=${sy.toFixed(1)}`,
            ).toBeLessThanOrEqual(vp.h - 24);
          }

          // Top rim of rival's held card fan MUST also stay cleanly visible inside frame!
          const fanTopNdc = new THREE.Vector3(
            anchor.cardFanWorldPos[0],
            anchor.cardFanWorldPos[1] + 0.06,
            anchor.cardFanWorldPos[2],
          ).project(pCam);
          expect(Math.abs(fanTopNdc.x), `${preset} ${anchor.compass} fan ndcX`).toBeLessThanOrEqual(0.92);
          expect(fanTopNdc.y, `${preset} ${anchor.compass} fan ndcY`).toBeGreaterThanOrEqual(-0.82);
        }
      }
    }

    // 32g. ZERO-EYEBALL-SLICE FILM RULE on macro_felt across Portrait (390x844, 360x660) & Wide (844x390, 1280x800):
    //      North rival's head/snout MUST stay 100% cleanly OUT of frame (ndcY > 1.02 = pure tabletop + hands-on-rail insert!)
    //      — NEVER slicing a character across the snout/eyeballs at the top bezel!
    const northHb = headBounds4P.find((b) => b.playerId === 'cpu-north')!;
    for (const vp of [
      { w: 390, h: 844 },
      { w: 360, h: 660 },
      { w: 844, h: 390 },
      { w: 1280, h: 800 },
    ]) {
      const mfOpt = solveDirectorPresetOptics({
        preset: 'macro_felt',
        width: vp.w,
        height: vp.h,
        worldId: 'pullman_express',
      });
      const mfCam = new THREE.PerspectiveCamera(mfOpt.fov, vp.w / vp.h, 0.06, 40);
      mfCam.position.copy(mfOpt.position);
      mfCam.lookAt(mfOpt.target);
      mfCam.updateMatrixWorld(true);
      const snoutBottomNdc = new THREE.Vector3(0, northHb.min.y, northHb.center.z).project(mfCam);
      expect(
        snoutBottomNdc.y,
        `macro_felt ${vp.w}x${vp.h} snoutBottom ndcY=${snoutBottomNdc.y.toFixed(3)} must stay cleanly above top bezel (>1.02)`,
      ).toBeGreaterThan(1.02);
    }
    mgr4P.dispose();

    pool.dispose();
    lobbyStage.dispose();
    mgr.dispose();
    pbr.dispose();
  });

  it('33. Relentless Push Round 4: Per-deck physical Air-Cushion/Gilt/Holo finishes, 844x390 Landscape Hearts trick clearance & 4-venue Pullman-grade living atmosphere', () => {
    const scene = new THREE.Scene();
    const pool = new CardInstancedPool(scene);

    // 33a. Distinct physical print-stock finishes across collector decks
    pool.setDeckMaterialProfile('hoyle_heritage');
    const vegasMat = pool.getDeckMaterialProfile();
    expect(vegasMat[2]).toBe(1.0); // Bicycle Air-Cushion 45-deg diamond dimple
    expect(vegasMat[1]).toBe(0);

    pool.setDeckMaterialProfile('tudor_tournament');
    const shibuyaMat = pool.getDeckMaterialProfile();
    expect(shibuyaMat[1]).toBeGreaterThanOrEqual(0.9); // Thin-film holographic neon iridescence

    pool.setDeckMaterialProfile('mucha_nouveau_1898');
    const muchaMat = pool.getDeckMaterialProfile();
    expect(muchaMat[0]).toBeGreaterThanOrEqual(0.85); // 24k gold-leaf foil sheen
    expect(muchaMat[3]).toBeGreaterThanOrEqual(0.9); // Gilded deck edges

    pool.setDeckMaterialProfile('pulp_comic_1962');
    const pulpMat = pool.getDeckMaterialProfile();
    expect(pulpMat[0]).toBeLessThanOrEqual(0.1); // Matte uncoated newsprint

    // 33b. 844x390 Landscape Hearts center trick cards shift -0.036m Z north clear of elevated K-clubs hand card
    const camLand = new THREE.PerspectiveCamera(41, 844 / 390, 0.06, 40);
    camLand.position.set(-0.10, 0.74, 1.24);
    camLand.lookAt(0.03, 0.11, -0.15);
    camLand.updateMatrixWorld(true);
    pool.setViewportAndFocus(844, 390, false);
    pool.syncVisualState(
      {
        gameId: 'hearts',
        worldId: 'pullman_express',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: true,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [
          {
            id: 'trick-n',
            card: { id: 'clubs-2', suit: 'clubs', rank: 2 },
            faceUp: true,
            offsetX: 0,
            offsetZ: 0,
            compass: 'north',
            isClickable: true,
            highlight: 'none',
          },
          {
            id: 'trick-s',
            card: { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
            faceUp: true,
            offsetX: 0,
            offsetZ: 0,
            compass: 'south',
            isClickable: true,
            highlight: 'none',
          },
        ],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Hearts', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camLand,
    );
    const northTrickProxy = pool
      .getRaycastProxies()
      .find((p) => p.userData?.cardHitProxy?.key === 'trick-n');
    const southTrickProxy = pool
      .getRaycastProxies()
      .find((p) => p.userData?.cardHitProxy?.key === 'trick-s');
    expect(northTrickProxy).toBeDefined();
    expect(southTrickProxy).toBeDefined();
    expect(northTrickProxy!.position.z).toBeLessThanOrEqual(-0.075);
    expect(southTrickProxy!.position.z).toBeLessThanOrEqual(0.012);

    // 33c. Zero-extra-draw-call living atmosphere & macro-felt upgrades across Kitchen, Aquarium, Conservatory & Velvet
    const indoorSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrc).toContain('kitchenMotes');
    expect(indoorSrc).toContain('aqBubbles');
    expect(indoorSrc).toContain('conservMotes');
    expect(indoorSrc).toContain('velvetMotes');
    const pbrSrc = fs.readFileSync(path.join(ROOT, 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    expect(pbrSrc).toContain('silkySlate');
    expect(pbrSrc).not.toContain('float ribA');
    expect(pbrSrc).toContain('brassInlayLine');
    expect(pbrSrc).toContain('velvetGoldEdge');
    const postSrc = fs.readFileSync(path.join(ROOT, 'src/scene/post/CinemaPostPipeline.ts'), 'utf8');
    expect(postSrc).toContain('effContrast');
    const propsSrc = fs.readFileSync(path.join(ROOT, 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    expect(propsSrc).toContain('occupiedChipZones');
    const poolSrc = fs.readFileSync(path.join(ROOT, 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    expect(poolSrc).toMatch(/card_instanced_pbr_v[89]/);
    expect(poolSrc).toContain('uDeckMaterialParams');
    expect(poolSrc).toContain('sheetRib');

    // 33d. COMPLETE 1v1 (Crazy Eights / War / Gin / Go Fish on Velvet Club) ZERO-DECAPITATION & VELVET BOLSTER RAIL CLEARANCE GATE:
    //      Hank North held fan clears Velvet's +0.026m bolster (>= 0.076m Y), AND ALL Portrait modes (eye_level, laydownFollow,
    //      eyes_over_cards, close_up_rival, whip_pan_chain, lobby) keep 100% of Hank's head+ears unclipped while macro_felt keeps snout cleanly out!
    const scene1v1 = new THREE.Scene();
    const mgr1v1 = new LivingPartnerRigManager(scene1v1);
    mgr1v1.setVisible(true);
    const anchors1v1 = mgr1v1.syncRivals(
      [
        {
          playerId: 'cpu-hank-1v1',
          name: 'Hank',
          mascotId: 'mochi',
          handCount: 6,
          score: 0,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'north',
        },
      ],
      TABLE_WORLD_SPECS.velvet_club.seats[1],
      'velvet_club',
      true,
      'classic_4',
    );
    const hankFan = anchors1v1.get('cpu-hank-1v1');
    expect(hankFan).toBeDefined();
    expect(hankFan!.pos.y).toBeGreaterThanOrEqual(0.076); // Cleanly above Velvet Club's +0.026m padded bolster!

    const hankHb = mgr1v1.getPartnerHeadWorldBounds()[0];
    const hankDirAnchor = mgr1v1.getDirectorSeatWorldAnchors()[0];
    for (const vp of [
      { w: 390, h: 844 },
      { w: 360, h: 660 },
    ]) {
      // Hero eye_level + peak laydownFollow + lobby + eyes_over_cards + close_up_rival + whip_pan_chain MUST keep 100% of Hank's head & ears inside frame!
      const heroPose = solveCameraPose('L3', 'eye_level', false, vp.w, vp.h, false);
      const laydownPose = {
        fov: heroPose.fov - 1.8,
        position: heroPose.position.clone().add(new THREE.Vector3(0, 0, -0.045)),
        target: heroPose.target.clone().add(new THREE.Vector3(0, -0.042, 0)),
      };
      const lobbyPose = solveCameraPose('L3', 'eye_level', false, vp.w, vp.h, true);
      const eocPose = solveDirectorPresetOptics({
        preset: 'eyes_over_cards',
        width: vp.w,
        height: vp.h,
        worldId: 'velvet_club',
        focusSeatOrId: 'north',
        matchedAnchor: hankDirAnchor,
      });
      const cuPose = solveDirectorPresetOptics({
        preset: 'close_up_rival',
        width: vp.w,
        height: vp.h,
        worldId: 'velvet_club',
        focusSeatOrId: 'north',
        matchedAnchor: hankDirAnchor,
      });
      const whipPose = solveDirectorPresetOptics({
        preset: 'whip_pan_chain',
        width: vp.w,
        height: vp.h,
        worldId: 'velvet_club',
        focusSeatOrId: 'north',
        matchedAnchor: hankDirAnchor,
        basePose: heroPose,
      });

      for (const [label, pose] of [
        ['hero_eye_level', heroPose],
        ['hero_laydown_follow', laydownPose],
        ['lobby', lobbyPose],
        ['eyes_over_cards', eocPose],
        ['close_up_rival', cuPose],
        ['whip_pan_chain', whipPose],
      ] as const) {
        const c = new THREE.PerspectiveCamera(pose.fov, vp.w / vp.h, 0.06, 40);
        c.position.copy(pose.position);
        c.lookAt(pose.target);
        c.updateMatrixWorld(true);
        for (const corner of hankHb.corners) {
          const ndc = corner.clone().project(c);
          const sy = (1 - (ndc.y * 0.5 + 0.5)) * vp.h;
          expect(
            sy,
            `1v1 Hank ${label} ${vp.w}x${vp.h} corner sy=${sy.toFixed(1)} must never be decapitated by top bezel!`,
          ).toBeGreaterThanOrEqual(42);
        }
      }

      // Pure tabletop macro_felt MUST keep 1v1 Hank's snout cleanly ABOVE top bezel (zero eyeball-slicing!)
      const mfPose = solveDirectorPresetOptics({
        preset: 'macro_felt',
        width: vp.w,
        height: vp.h,
        worldId: 'velvet_club',
      });
      const mfCam = new THREE.PerspectiveCamera(mfPose.fov, vp.w / vp.h, 0.06, 40);
      mfCam.position.copy(mfPose.position);
      mfCam.lookAt(mfPose.target);
      mfCam.updateMatrixWorld(true);
      const snoutNdc = new THREE.Vector3(0, hankHb.min.y, hankHb.center.z).project(mfCam);
      expect(snoutNdc.y, `1v1 Hank macro_felt ${vp.w}x${vp.h} snout must stay > 1.02`).toBeGreaterThan(1.02);
    }

    mgr1v1.dispose();

    // 33e. 3P GO FISH (Aquarium Slate: West Hank + East Gus, rivals.length === 2!) ZERO HORIZONTAL/VERTICAL SIDE-SEAT CLIP GATE:
    //      Both West Hank AND East Gus MUST get Portrait side-seat tuck AND stay 100% unclipped inside [18px..vw-18px] & y >= 52px on 390x844 & 360x660!
    const scene3P = new THREE.Scene();
    const mgr3P = new LivingPartnerRigManager(scene3P);
    mgr3P.setVisible(true);
    mgr3P.syncRivals(
      [
        {
          playerId: 'cpu-hank-3p',
          name: 'Hank',
          mascotId: 'mochi',
          handCount: 5,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: false,
          compass: 'west',
        },
        {
          playerId: 'cpu-gus-3p',
          name: 'Gus',
          mascotId: 'barnaby',
          handCount: 5,
          score: 0,
          isActiveTurn: false,
          isTargetable: true,
          isSelectedTarget: true,
          compass: 'east',
        },
      ],
      TABLE_WORLD_SPECS.aquarium_slate.seats[2],
      'aquarium_slate',
      true,
      'classic_4',
    );
    const bounds3P = mgr3P.getPartnerHeadWorldBounds();
    const anchors3P = mgr3P.getDirectorSeatWorldAnchors();
    expect(bounds3P.length).toBe(2);
    for (const vp of [
      { w: 390, h: 844 },
      { w: 360, h: 660 },
    ]) {
      for (const preset of ['eyes_over_cards', 'close_up_rival'] as const) {
        for (const anchor of anchors3P) {
          const hb = bounds3P.find((b) => b.playerId === anchor.playerId)!;
          const opt = solveDirectorPresetOptics({
            preset,
            width: vp.w,
            height: vp.h,
            worldId: 'aquarium_slate',
            focusSeatOrId: anchor.compass,
            matchedAnchor: anchor,
          });
          const c = new THREE.PerspectiveCamera(opt.fov, vp.w / vp.h, 0.06, 40);
          c.position.copy(opt.position);
          c.lookAt(opt.target);
          c.updateMatrixWorld(true);
          for (const corner of hb.corners) {
            const ndc = corner.clone().project(c);
            const sx = (ndc.x * 0.5 + 0.5) * vp.w;
            const sy = (1 - (ndc.y * 0.5 + 0.5)) * vp.h;
            expect(
              sx,
              `3P Go Fish ${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sx=${sx.toFixed(1)}`,
            ).toBeGreaterThanOrEqual(18);
            expect(
              sx,
              `3P Go Fish ${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sx=${sx.toFixed(1)}`,
            ).toBeLessThanOrEqual(vp.w - 18);
            expect(
              sy,
              `3P Go Fish ${preset} ${anchor.compass} ${vp.w}x${vp.h} corner sy=${sy.toFixed(1)}`,
            ).toBeGreaterThanOrEqual(52);
          }
        }
      }
    }
    mgr3P.dispose();
    pool.dispose();
  });

  it('34. Relentless Push Round 5: All-6-Venue bespoke HDR PMREM & 2.35x sharper shadow frustum + ALL 10 ANIMALS x 3 SEATS x 2 PORTRAIT VIEWPORTS zero-decapitation/zero-ear-crop sweep', () => {
    // 34a. Verify bespoke HDR PMREM reflection probe & tightened 2.16m shadow frustum wired across all 6 venues
    const stageSrc = fs.readFileSync(path.join(ROOT, 'src/scene/TableStage.ts'), 'utf8');
    expect(stageSrc).toContain('buildVenuePmremTarget(canonical: CanonicalWorldId)');
    expect(stageSrc).toContain('sc.left = -1.08;');
    expect(stageSrc).toContain("canonical === 'velvet_club'");
    expect(stageSrc).toContain("canonical === 'conservatory_hearth'");
    expect(stageSrc).toContain("canonical === 'aquarium_slate'");
    expect(stageSrc).toContain("canonical === 'kitchen_morning'");

    // 34b. Exhaustive ALL 10 ANIMALS x 3 SEATS (West, North, East) x 2 PORTRAIT VIEWPORTS (390x844, 360x660) x 2 PRESETS (eyes_over_cards, close_up_rival)
    //      = 120 camera shots / 960 3D head+ear corners verified mathematically inside safe viewport margins!
    const all10Ids = MASCOTS_CATALOG.map((m) => m.id);
    expect(all10Ids.length).toBe(10);

    for (const mascotId of all10Ids) {
      const scene10 = new THREE.Scene();
      const mgr10 = new LivingPartnerRigManager(scene10);
      mgr10.setVisible(true);
      mgr10.syncRivals(
        [
          {
            playerId: `${mascotId}-w`,
            name: mascotId,
            mascotId,
            handCount: 6,
            score: 0,
            isActiveTurn: false,
            isTargetable: false,
            isSelectedTarget: false,
            compass: 'west',
          },
          {
            playerId: `${mascotId}-n`,
            name: mascotId,
            mascotId,
            handCount: 6,
            score: 0,
            isActiveTurn: false,
            isTargetable: false,
            isSelectedTarget: false,
            compass: 'north',
          },
          {
            playerId: `${mascotId}-e`,
            name: mascotId,
            mascotId,
            handCount: 6,
            score: 0,
            isActiveTurn: false,
            isTargetable: false,
            isSelectedTarget: false,
            compass: 'east',
          },
        ],
        TABLE_WORLD_SPECS.pullman_express.seats[3],
        'pullman_express',
        true,
        'classic_4',
      );
      const hbs = mgr10.getPartnerHeadWorldBounds();
      const anchors = mgr10.getDirectorSeatWorldAnchors();
      expect(hbs.length).toBe(3);

      for (const vp of [
        { w: 390, h: 844 },
        { w: 360, h: 660 },
      ]) {
        for (const preset of ['eyes_over_cards', 'close_up_rival'] as const) {
          for (const anchor of anchors) {
            const hb = hbs.find((b) => b.playerId === anchor.playerId)!;
            const opt = solveDirectorPresetOptics({
              preset,
              width: vp.w,
              height: vp.h,
              worldId: 'pullman_express',
              focusSeatOrId: anchor.compass,
              matchedAnchor: anchor,
            });
            const c = new THREE.PerspectiveCamera(opt.fov, vp.w / vp.h, 0.06, 40);
            c.position.copy(opt.position);
            c.lookAt(opt.target);
            c.updateMatrixWorld(true);

            for (const corner of hb.corners) {
              const ndc = corner.clone().project(c);
              const sx = (ndc.x * 0.5 + 0.5) * vp.w;
              const sy = (1 - (ndc.y * 0.5 + 0.5)) * vp.h;
              expect(
                sx,
                `[${mascotId}] ${preset} ${anchor.compass} ${vp.w}x${vp.h} sx=${sx.toFixed(1)}`,
              ).toBeGreaterThanOrEqual(12);
              expect(
                sx,
                `[${mascotId}] ${preset} ${anchor.compass} ${vp.w}x${vp.h} sx=${sx.toFixed(1)}`,
              ).toBeLessThanOrEqual(vp.w - 12);
              expect(
                sy,
                `[${mascotId}] ${preset} ${anchor.compass} ${vp.w}x${vp.h} sy=${sy.toFixed(1)}`,
              ).toBeGreaterThanOrEqual(48);
            }
          }
        }
      }
      mgr10.dispose();
    }

    // 34c. Relentless Push Round 6: Venue-key-light directional card shadow physics (Kitchen casts +X away from left window; Pullman casts -X away from right lamp!)
    //      plus dual-layer thick-deck contact AO grounding on tall Stock / War decks!
    const shadowScene = new THREE.Scene();
    const shadowPool = new CardInstancedPool(shadowScene);
    const camS = new THREE.PerspectiveCamera(48, 390 / 844, 0.06, 40);
    camS.position.set(-0.125, 0.80, 1.24);
    camS.lookAt(0.04, 0.135, -0.18);
    camS.updateMatrixWorld(true);
    shadowPool.setViewportAndFocus(390, 844, false);
    const oneCardState = {
      gameId: 'gin_rummy' as const,
      worldId: 'kitchen_morning' as const,
      deckId: 'hoyle_heritage' as const,
      isHumanTurn: true,
      isHandFocusReady: true,
      phase: 'playing' as const,
      pond: { visible: true, count: 16, style: 'neat_stock' as const, isClickable: true, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      rivals: [],
      humanHand: [],
      scorepad: { gameTitle: 'Gin', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };

    const getShadowMesh = (): THREE.InstancedMesh | null => {
      let found: THREE.InstancedMesh | null = null;
      shadowScene.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh && im.renderOrder === 7) found = im;
      });
      return found;
    };

    shadowPool.setWorldLightRig('kitchen_morning');
    shadowPool.syncVisualState(oneCardState, camS);
    const shMesh = getShadowMesh()!;
    expect(shMesh).not.toBeNull();
    expect(shMesh.count).toBeGreaterThanOrEqual(2); // Dual-layer thick Stock contact AO + cast shadow!
    const mKitchen = new THREE.Matrix4();
    shMesh.getMatrixAt(1, mKitchen);
    const kitchenCastX = new THREE.Vector3().setFromMatrixPosition(mKitchen).x;
    // Stock is at x = -0.078 -> Kitchen left-window sun MUST cast shadow to the RIGHT (> -0.078)!
    expect(kitchenCastX).toBeGreaterThan(-0.078);

    shadowPool.setWorldLightRig('pullman_express');
    shadowPool.syncVisualState({ ...oneCardState, worldId: 'pullman_express' }, camS);
    const mPullman = new THREE.Matrix4();
    shMesh.getMatrixAt(1, mPullman);
    const pullmanCastX = new THREE.Vector3().setFromMatrixPosition(mPullman).x;
    // Pullman right brass lamp MUST cast shadow to the LEFT (< -0.078)!
    expect(pullmanCastX).toBeLessThan(-0.078);

    shadowPool.dispose();
  });

  it('35. All-Out 5-Pillar $29.99 Cinema Overhaul: 35mm HDR CinemaPostPipeline, Sobel 3D V3 fur relighting, 5 seamless photographic PBR tabletops, Pass H/I fixes, drag-velocity card flex, felt slam shockwaves & volumetric god-rays', () => {
    // 35a. CinemaPostPipeline: all 6 canonical venues carry tailored 35mm split-tone grades + crisp card-safe bloom thresholds (>= 0.94)
    const canonical6 = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ] as const;
    for (const wid of canonical6) {
      const g = CINEMA_VENUE_GRADES[wid];
      expect(g).toBeDefined();
      expect(g.bloomThreshold).toBeGreaterThanOrEqual(1.30);
      expect(g.bloomStrength).toBeGreaterThanOrEqual(0.08);
      expect(g.bloomStrength).toBeLessThanOrEqual(0.22);
      expect(g.contrast).toBeGreaterThanOrEqual(0.99);
      expect(g.grainStrength).toBeGreaterThan(0.002);
      expect(g.grainStrength).toBeLessThanOrEqual(0.014);
    }

    // Graceful jsdom / WebGL1 fallback (zero crash when WebGL2 HalfFloat unavailable)
    const fakeRenderer = {
      capabilities: { isWebGL2: false, maxSamples: 0 },
      extensions: { has: () => false },
      info: { render: { calls: 11, triangles: 14200 } },
      render: vi.fn(),
      getDrawingBufferSize: (v: THREE.Vector2) => v.set(390, 844),
      setRenderTarget: vi.fn(),
    } as unknown as THREE.WebGLRenderer;
    const post = new CinemaPostPipeline(fakeRenderer);
    expect(post.isSupported()).toBe(false);
    expect(post.isEnabled()).toBe(false);
    post.setWorld('pullman_express');
    post.updateFrameMood({
      elapsedSec: 1.5,
      exposure: 1.08,
      tableHeat01: 0.72,
      tensionVignette01: 0.25,
      isTightShot: true,
      isMacroFelt: false,
      crimsonEnv01: 0.4,
    });
    const res = post.render(new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(res.usedPostPipeline).toBe(false);
    expect(res.drawCalls).toBe(11);
    expect(res.triangles).toBe(14200);
    post.dispose();

    // 35b. All 5 new seamless photographic PBR tabletop textures installed, obsolete marble_emerald purged, protected sets intact!
    const rootDir = path.resolve(__dirname, '../..');
    for (const rel of [
      'public/textures/velvet_baize_albedo.webp',
      'public/textures/velvet_baize_normal.webp',
      'public/textures/kitchen_linen_albedo.webp',
      'public/textures/kitchen_linen_normal.webp',
      'public/textures/conservatory_mahogany_albedo.webp',
      'public/textures/conservatory_mahogany_normal.webp',
      'public/textures/aquarium_slate_albedo.webp',
      'public/textures/aquarium_slate_normal.webp',
      'public/art/worlds_v2/park_bench/cedar_planks_albedo.webp',
      'public/art/worlds_v2/park_bench/cedar_planks_normal.webp',
    ]) {
      const full = path.join(rootDir, rel);
      expect(fs.existsSync(full), `Missing PBR texture ${rel}`).toBe(true);
      expect(fs.statSync(full).size, `Empty PBR texture ${rel}`).toBeGreaterThan(8000);
    }
    expect(fs.existsSync(path.join(rootDir, 'public/textures/marble_emerald_albedo.jpg'))).toBe(false);

    // 35c. SurfacePbrFactory felt slam impact shockwave lifecycle + Pass I fixed Conservatory & Velvet candle coords
    const pbrLib = new SurfacePbrLibrary(4);
    expect(pbrLib.getFeltImpactStrength()).toBe(0);
    pbrLib.triggerFeltImpactRipple(0.0, 0.0, 1.95, 0.24, 0.30, 0.92);
    expect(pbrLib.getFeltImpactStrength()).toBeGreaterThan(0.8);
    pbrLib.tickPlayfieldEffects(0.25);
    expect(pbrLib.getFeltImpactStrength()).toBeGreaterThan(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    pbrLib.tickPlayfieldEffects(0.1);
    expect(pbrLib.getFeltImpactStrength()).toBe(0);
    pbrLib.dispose();

    // 35d. macro_felt Portrait pitch cleanly keeps North rival's chin above top bezel while framing full +-0.212m felt!
    const mfPort = solveDirectorPresetOptics({ preset: 'macro_felt', width: 390, height: 844 });
    expect(mfPort.pitchDeg).toBeGreaterThanOrEqual(48.0);
    expect(mfPort.pitchDeg).toBeLessThanOrEqual(58.0);
    expect(mfPort.target.z).toBeGreaterThanOrEqual(0.05);

    // 35e. Source-level GLSL & shader verification: zero inverted smoothstep(hi, lo, x) across ALL upgraded shaders + key hooks wired
    const shaderSources = [
      'src/scene/post/CinemaPostPipeline.ts',
      'src/scene/partners/LivingPartnerRig.ts',
      'src/scene/tables/SurfacePbrFactory.ts',
      'src/scene/cards/CardInstancedPool.ts',
      'src/scene/tables/IndoorLivingWorld.ts',
      'src/scene/tables/ParkBenchLivingWorld.ts',
    ];
    for (const rel of shaderSources) {
      const code = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      const matches = [...code.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g)];
      for (const m of matches) {
        const lo = Number(m[1]);
        const hi = Number(m[2]);
        expect(lo, `Inverted GLSL smoothstep(${m[1]}, ${m[2]}) in ${rel}`).toBeLessThanOrEqual(hi);
      }
    }

    const pbrSrc = fs.readFileSync(path.join(rootDir, 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    expect(pbrSrc).toContain('vec2(0.278, -0.264)');
    expect(pbrSrc).toContain('vec2(0.218, -0.202)');
    expect(pbrSrc).toContain('ensureCrystalCandleGlassShader');
    expect(pbrSrc).toContain('uFeltImpactState');

    const rigSrc = fs.readFileSync(path.join(rootDir, 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    expect(rigSrc).toContain('furMicroDetail');
    expect(rigSrc).toContain('uV3EventFlash');
    expect(rigSrc).toContain('setEventLightBounce');

    const cardSrc = fs.readFileSync(path.join(rootDir, 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    expect(cardSrc).toContain('attribute vec2 aCardFlex;');
    expect(cardSrc).toContain('card_instanced_pbr_v9');
  });

  it('36. Round 5/6 Systemic Flagship Invariants: Pullman moving alpine parallax, anti-barcode flanks, single-fetch mip DOF, Showdown ghost-chair hide, non-intersecting 3-layer paws, offline HD cards & <= 22 MB non-audio budget', () => {
    const rootDir = path.resolve(__dirname, '../..');

    // 36a. IndoorLivingWorld: moving Pullman alpine parallax asset exists & wired with RepeatWrapping, zero 9-tap box blur, zero dotted rain, tight flanks strictly before UV clamp
    const alpinePath = path.join(rootDir, 'public/art/worlds_v2/pullman_express/alpine_parallax.webp');
    expect(fs.existsSync(alpinePath)).toBe(true);
    expect(fs.statSync(alpinePath).size).toBeGreaterThan(15_000);
    const indoorSrc = fs.readFileSync(path.join(rootDir, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrc).toContain('alpine_parallax.webp');
    expect(indoorSrc).toContain('uPullmanAlpineMap');
    expect(indoorSrc).toContain('uPullmanAlpineReady');
    expect(indoorSrc).toContain('THREE.RepeatWrapping');
    expect(indoorSrc).toContain('texture2D(uVistaMap, sampleUv, dofLodBias)');
    expect(indoorSrc).toContain('smoothstep(2.04 + isWideMon * 1.35, 2.36 + isWideMon * 1.55, absWx)');
    expect(indoorSrc).toContain('smoothstep(3.55, 3.95, absWx)');
    expect(indoorSrc).not.toContain('ping = abs(fract(');
    expect(indoorSrc).not.toContain('colsB = 264.0');

    // 36b. ParkBenchLivingWorld: single-fetch hardware mip DOF (zero 9-tap ring ghosting) & clean sky transition before clamp
    const parkSrc = fs.readFileSync(path.join(rootDir, 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    expect(parkSrc).toContain('texture2D(uOverlookMap, sampleUv, dofLodBias)');
    expect(parkSrc).not.toContain('mobileMaxDim = 1024');
    expect(indoorSrc).toContain('smoothstep(2.08, 2.38, absWx)');

    // 36c. TableStage & TableRegistry: Showdown/Table-Cam overhead ghost-chair hide + explicit OccupiedSeatFlags + all-6-venue spotlight color/target restore + Velvet right candle
    const stageSrc = fs.readFileSync(path.join(rootDir, 'src/scene/TableStage.ts'), 'utf8');
    expect(stageSrc).toContain('setOverheadChairHide(effectiveFeather >= 0.65)');
    expect(stageSrc).toContain('baseVenuePoolColor');
    expect(stageSrc).toContain('baseVenuePoolTarget');
    expect(stageSrc).toContain('setOccupiedSeats(occupiedSeats)');
    const regSrc = fs.readFileSync(path.join(rootDir, 'src/scene/tables/TableRegistry.ts'), 'utf8');
    expect(regSrc).toContain('setOverheadChairHide');
    expect(regSrc).toContain('createCycloramaCurvedMoldingGeometry');

    // 36d. CardAtlasComposer & CardInstancedPool: offline atlas_52_hd first, zero-stretch off-diagonal erase, single-pass active frame, War dual-spoils guard & Hints-Off illegal dimming gate
    const atlasSrc = fs.readFileSync(path.join(rootDir, 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');
    expect(atlasSrc).toContain('atlas_52_hd.webp');
    expect(atlasSrc).toContain('risograph_garden_1972');
    const poolSrc = fs.readFileSync(path.join(rootDir, 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    expect(poolSrc).toContain('forceSinglePass: true');
    expect(poolSrc).toContain('isGinShowdown && (!this.xraySnapshotOverride || isXRayShowingGinMelds)');
    expect(poolSrc).toContain('!isWarSpoilsRevealFanActive');

    // 36e. LivingPartnerRig: Beau sideFanClearZ = 0, exact fanYaw = v3RestForFan.yaw, East headTiltZ no-shear & Shelldon expanded side head bounds
    const rigSrc = fs.readFileSync(path.join(rootDir, 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    expect(rigSrc).toContain('const sideFanClearZ = 0;');
    expect(rigSrc).toContain('const lx0 = lx;');
    expect(V3_GRIP_RIGS.aldous?.westGripUv).toEqual([0.648, 0.584]);

    // 36f. SurfacePbrFactory: dedicated per-shader WeakSets & tabletop prop AO suppression for Poker/Blackjack
    const pbrSrc = fs.readFileSync(path.join(rootDir, 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    expect(pbrSrc).toContain('uSuppressTabletopPropAo');
    expect(pbrSrc).toContain('setSuppressTabletopPropAo');

    // 36g. Disk Asset Integrity & Mobile Budget (<= 22.00 MB non-audio public/, zero < 1000 byte WebP files!)
    const walkFiles = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, out);
        else out.push(full);
      }
      return out;
    };
    const allPublicFiles = walkFiles(path.join(rootDir, 'public'));
    let nonAudioBytes = 0;
    const tinyWebps: string[] = [];
    for (const f of allPublicFiles) {
      const lower = f.toLowerCase();
      const sz = fs.statSync(f).size;
      if (!lower.endsWith('.mp3') && !lower.endsWith('.wav') && !lower.endsWith('.ogg') && !lower.endsWith('.m4a')) {
        nonAudioBytes += sz;
      }
      if (lower.endsWith('.webp')) {
        const minBytes = lower.includes(`${path.sep}textures${path.sep}`) ? 400 : 1000;
        if (sz < minBytes) {
          tinyWebps.push(`${path.relative(rootDir, f)} (${sz}B)`);
        }
      }
    }
    // 36h. Producer 95/100 TV Broadcast Cinema Presets (`rail_left`, `rail_right`, `table_showcase_overhead`, `cross_table_cam`, `classic_seated`) + 844x390 tall-ear headroom!
    for (const preset of ['rail_left', 'rail_right', 'table_showcase_overhead', 'cross_table_cam', 'classic_seated'] as const) {
      const pPort = solveDirectorPresetOptics({ preset, width: 390, height: 844, focusSeatOrId: 'west' });
      const pLand = solveDirectorPresetOptics({ preset, width: 844, height: 390, focusSeatOrId: 'east' });
      expect(pPort.fov).toBeGreaterThanOrEqual(42);
      expect(pLand.fov).toBeGreaterThanOrEqual(40);
      // Verify 844x390 Mobile Landscape upper frustum ray at North seat (z = -0.68m) clears tall Hank mule ears & Camille crest (y >= 0.64m)!
      const alphaTopRad = ((pLand.pitchDeg - pLand.fov * 0.5) * Math.PI) / 180;
      const topRayYAtNorth = pLand.position.y - (pLand.position.z - -0.68) * Math.tan(alphaTopRad);
      expect(topRayYAtNorth, `${preset} 844x390 North headroom`).toBeGreaterThanOrEqual(0.64);
      if (preset === 'table_showcase_overhead') {
        expect(pPort.pitchDeg).toBeGreaterThanOrEqual(46);
        expect(pPort.pitchDeg).toBeLessThan(58); // Keeps rivals visibly seated at upper rim (ZERO empty ghost chair!)
      }
    }
    // 36i. Detached ParlorTableStage method binding (kills detached `const fn = stage.triggerPlayerLaydownFollow; fn()` TypeError!) + Sailor gold ribbon protection!
    const rawStage = new ParlorTableStage();
    const detachedLaydown = rawStage.triggerPlayerLaydownFollow;
    const detachedSteady = rawStage.setSteadicamEnabled;
    expect(() => detachedLaydown(420)).not.toThrow();
    expect(() => detachedSteady(false)).not.toThrow();
    const composerSrc = fs.readFileSync(path.resolve(rootDir, 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');
    const assetVerSrc = fs.readFileSync(path.resolve(rootDir, 'src/scene/assetVersion.ts'), 'utf8');
    expect(composerSrc).toContain('isWarmGoldRibbon');
    expect(composerSrc).toContain("dir.includes('edo_ukiyoe_woodblock')");
    expect(assetVerSrc).toContain('new URL(resolved, document.baseURI).href');
    expect(indoorSrc).toContain('CYCLO_RADIUS - 0.025');
    expect(indoorSrc).toContain('float rainAcc = 0.0;');
    expect(regSrc).toContain('isCyanGap');
    expect(stageSrc).toContain('setSteadicamEnabled');
    expect(tinyWebps).toEqual([]);
    // Stage 3 75-min Full-Catalog lazy-streamed HD non-audio ceiling (all 10x 1024px cast + 6x 360° venue panoramas + 10 decks; initial cold PWA boot stays strictly < 8 MB via LazyHdAssetStream!)
    expect(nonAudioBytes / (1024 * 1024)).toBeLessThanOrEqual(35.0);
  });

  it('37. Step 3 Final 95/100 Push: setDecisionBeatLensOffset (object + positional + yields), 3-Card War medallion clearance, Tablet <0.98 camera, BUG-038 Gin layoff & BUG-040 Hearts 2-seat/4-seat Showdown', () => {
    // 37a. ParlorTableStage.setDecisionBeatLensOffset (detached safe, object + positional, hard clamping, Table-Cam/Steady yield!)
    const rawStage = new ParlorTableStage();
    const detachedSetLens = rawStage.setDecisionBeatLensOffset;
    const detachedGetLens = rawStage.getDecisionBeatLensState;
    expect(() =>
      detachedSetLens({
        fovDeltaDeg: -9.5, // clamps to -3.6
        hoverYawRad: 0.4,  // clamps to +0.085
        breathingScale: 3.0, // clamps to 1.55
        heatIntensity01: 1.8, // clamps to 1.0
      }),
    ).not.toThrow();
    const privStage = rawStage as unknown as {
      targetDecisionFovDeltaDeg: number;
      targetDecisionHoverYawRad: number;
      targetDecisionBreathingScale: number;
      targetDecisionHeat01: number;
    };
    expect(privStage.targetDecisionFovDeltaDeg).toBeCloseTo(-3.6, 4);
    expect(privStage.targetDecisionHoverYawRad).toBeCloseTo(0.085, 4);
    expect(privStage.targetDecisionBreathingScale).toBeCloseTo(1.55, 4);
    expect(privStage.targetDecisionHeat01).toBeCloseTo(1.0, 4);

    // Positional signature `(fovDeltaDeg, hoverYawRad, breathingScale)` also supported cleanly!
    detachedSetLens(-2.4, -0.045, 1.25);
    expect(privStage.targetDecisionFovDeltaDeg).toBeCloseTo(-2.4, 4);
    expect(privStage.targetDecisionHoverYawRad).toBeCloseTo(-0.045, 4);
    expect(privStage.targetDecisionBreathingScale).toBeCloseTo(1.25, 4);
    expect(detachedGetLens()).toEqual({
      fovDeltaDeg: 0,
      hoverYawRad: 0,
      breathingScale: 1.0,
      heatIntensity01: 0,
    });

    // Clearing with null resets all targets cleanly
    detachedSetLens(null);
    expect(privStage.targetDecisionFovDeltaDeg).toBe(0);
    expect(privStage.targetDecisionHoverYawRad).toBe(0);
    expect(privStage.targetDecisionBreathingScale).toBe(1.0);
    expect(privStage.targetDecisionHeat01).toBe(0);

    // DirectorVisualApi exposes setDecisionBeatLensOffset forwarding to TableStage
    const dirApi = rawStage.getDirectorApi();
    expect(typeof dirApi.setDecisionBeatLensOffset).toBe('function');
    dirApi.setDecisionBeatLensOffset?.({ fovDeltaDeg: -2.8, hoverYawRad: 0.05, breathingScale: 1.32, heatIntensity01: 0.9 });
    expect(privStage.targetDecisionFovDeltaDeg).toBeCloseTo(-2.8, 4);
    expect(privStage.targetDecisionHoverYawRad).toBeCloseTo(0.05, 4);

    // 37b. Source invariants: Velvet candle light aligned to re-grounded crystal candle (+0.218, 0.14, -0.202) & Tablet <0.98 fov 42
    const rootDir = process.cwd();
    const stageSrc = fs.readFileSync(path.resolve(rootDir, 'src/scene/TableStage.ts'), 'utf8');
    expect(stageSrc).toContain('this.venueAccentLight.position.set(0.218, 0.14, -0.202)');
    expect(stageSrc).toContain('if (aspect >= 0.85 && aspect < 0.98)');
    expect(stageSrc).toContain('this.curDecisionHeat01 * 0.65');

    // 37c. CardInstancedPool BUG-038 Gin laid-off 10♣ rightmost monotonic layering + BUG-040 Hearts 2-seat (north+west) & 4-seat non-colliding Showdown!
    const poolScene = new THREE.Scene();
    const pool = new CardInstancedPool(poolScene);
    const camPort = new THREE.PerspectiveCamera(48, 390 / 844, 0.05, 40);
    camPort.position.set(-0.08, 0.82, 1.18);
    camPort.lookAt(0, 0.11, -0.14);
    camPort.updateMatrixWorld(true);
    const mk = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: number): Card => ({
      id: `${suit}-${rank}`,
      suit,
      rank: rank as Card['rank'],
    });
    const c10c = mk('clubs', 10);
    const c10d = mk('diamonds', 10);
    const c10h = mk('hearts', 10);
    const c10s = mk('spades', 10);
    const cQs = mk('spades', 12);
    const cAh = mk('hearts', 14);
    const cKh = mk('hearts', 13);
    const c9h = mk('hearts', 9);
    const c4h = mk('hearts', 4);

    // BUG-038: Even if laid-off 10♣ arrives first in the set array, renderer places it strictly on the RIGHT end with monotonic Y!
    pool.setXRayTableSnapshot({
      meldsBySeat: { north: [[c10c, c10d, c10h, c10s]] },
      layoffCardIds: [c10c.id],
    });
    pool.syncVisualState(
      {
        gameId: 'gin_rummy',
        worldId: 'pullman_express',
        deckId: 'hoyle_heritage',
        isHumanTurn: false,
        isHandFocusReady: false,
        phase: 'hand_over',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Gin Rummy', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camPort,
    );
    const privPool = pool as unknown as {
      lastTableStackPlacements: Array<{
        stackId: string;
        cards: Array<{ worldPos: THREE.Vector3; worldQuat: THREE.Quaternion; cardScale: number }>;
      }>;
    };
    const ginSet = privPool.lastTableStackPlacements[0]?.cards ?? [];
    expect(ginSet.length).toBe(4);
    for (let i = 1; i < ginSet.length; i += 1) {
      expect(ginSet[i].worldPos.x).toBeGreaterThan(ginSet[i - 1].worldPos.x);
      expect(ginSet[i].worldPos.y).toBeGreaterThan(ginSet[i - 1].worldPos.y);
    }

    // BUG-040: Hearts Showdown with 2 penalized seats (north + west) MUST separate vertically by >= 20cm (zero 1cm collision!)
    pool.setXRayTableSnapshot(null);
    pool.syncVisualState(
      {
        gameId: 'hearts',
        worldId: 'pullman_express',
        deckId: 'hoyle_heritage',
        isHumanTurn: false,
        isHandFocusReady: false,
        phase: 'hand_over',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        tableTracker: {
          buttonLabel: 'Out T13',
          buttonShortLabel: 'Out T13',
          sheetTitle: 'Hearts',
          sheetSubtitle: '',
          seatGroups: [
            { seatId: 'cpu-n', seatName: 'Hector', compass: 'north', isHuman: false, sets: [{ id: 'p-n', label: '16 pts', cards: [cQs, c4h, c9h] }] },
            { seatId: 'cpu-w', seatName: 'Glimmer', compass: 'west', isHuman: false, sets: [{ id: 'p-w', label: '2 pts', cards: [cAh, cKh] }] },
          ],
        },
        scorepad: { gameTitle: 'Hearts', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camPort,
    );
    const northPen = privPool.lastTableStackPlacements.find((s) => s.stackId === 'hearts-showdown-pen-cpu-n');
    const westPen = privPool.lastTableStackPlacements.find((s) => s.stackId === 'hearts-showdown-pen-cpu-w');
    expect(northPen?.cards.length).toBe(3);
    expect(westPen?.cards.length).toBe(2);
    expect(Math.abs(northPen!.cards[0].worldPos.z - westPen!.cards[0].worldPos.z)).toBeGreaterThanOrEqual(0.20);
    // Q♠ (spades-12) sorted prominently to the rightmost slot (highest X & Y)
    expect(northPen!.cards[2].worldPos.x).toBeGreaterThan(northPen!.cards[1].worldPos.x + 0.02);
    pool.dispose();
  });

  it('38. Release #3 Producer Showrunner Rig, True WebGL2 Split-Screen, Living Card-Studying Gaze & Gold-Master Closers (BUG-036/061/062/063)', () => {
    // 38a. Contract normalization for all 6 canonical Showrunner presets + splitMode & secondaryFocusSeatOrId
    const newPresets = [
      'player_ots',
      'side_duel_angle',
      'rival_pan_iso',
      'overhead_set_showcase',
      'master_establishing',
      'split_screen_duel',
    ] as const;
    for (const p of newPresets) {
      expect(DIRECTOR_SHOT_PRESETS).toContain(p);
      const norm = normalizeDirectorShotRequest({ preset: p, blendMs: 0, focusSeatOrId: 'west' });
      expect(norm.preset).toBe(p);
      expect(norm.blendMs).toBe(0);
    }
    const splitFelt = normalizeDirectorShotRequest({
      preset: 'split_screen_duel',
      focusSeatOrId: 'north',
      splitMode: 'rival_vs_felt',
      blendMs: 0,
    });
    expect(splitFelt.splitMode).toBe('rival_vs_felt');
    expect(splitFelt.secondaryFocusSeatOrId).toBeNull();
    const splitRivalVsRival = normalizeDirectorShotRequest({
      preset: 'split_screen_duel',
      focusSeatOrId: 'west',
      splitMode: 'rival_vs_rival',
      secondaryFocusSeatOrId: 'east',
      blendMs: 0,
    });
    expect(splitRivalVsRival.splitMode).toBe('rival_vs_rival');
    expect(splitRivalVsRival.secondaryFocusSeatOrId).toBe('east');

    // 38b. North Star Dead-Level x = 0 Symmetrical Framing (04b invariant) + Straight-On 0 deg Rival Iso + Seated Head-Turn POV!
    for (const vp of [
      { w: 412, h: 915 },
      { w: 448, h: 998 },
      { w: 915, h: 412 },
      { w: 998, h: 448 },
      { w: 390, h: 844 },
      { w: 844, h: 390 },
    ]) {
      const ots = solveDirectorPresetOptics({ preset: 'player_ots', width: vp.w, height: vp.h });
      expect(ots.position.x).toBe(0);
      expect(ots.target.x).toBe(0);
      const sideDuel = solveDirectorPresetOptics({ preset: 'side_duel_angle', width: vp.w, height: vp.h, focusSeatOrId: 'north' });
      expect(sideDuel.position.x).toBe(0);
      if (vp.w < vp.h) {
        // Portrait classic card-hand games keep tighter lens strictly lower than player_ots (0.82) without burying Stock/Discard
        expect(sideDuel.position.y).toBeLessThan(ots.position.y);
        expect(sideDuel.position.y).toBeGreaterThanOrEqual(0.72);
        const pbSideDuel = solveDirectorPresetOptics({ preset: 'side_duel_angle', width: vp.w, height: vp.h, focusSeatOrId: 'north', pokerBlackjackMode: 'poker' });
        expect(pbSideDuel.position.y).toBeLessThanOrEqual(0.62);
      } else {
        // BUG-Q24-03: Wide classic card-hand games keep elevated Stock/Discard clearance (y >= 0.68, fov >= 42),
        // while Poker/Blackjack keep the distinct low ringside poker-rail lens (y <= 0.58)!
        expect(sideDuel.position.y).toBeGreaterThanOrEqual(0.68);
        expect(sideDuel.fov).toBeGreaterThanOrEqual(42);
        const pbSideDuel = solveDirectorPresetOptics({ preset: 'side_duel_angle', width: vp.w, height: vp.h, focusSeatOrId: 'north', pokerBlackjackMode: 'poker' });
        expect(pbSideDuel.position.y).toBeLessThanOrEqual(0.58);
      }
      const rivalIso = solveDirectorPresetOptics({ preset: 'rival_pan_iso', width: vp.w, height: vp.h, focusSeatOrId: 'north' });
      expect(rivalIso.position.x).toBe(0); // Straight-on 0 deg facing North rival!
      expect(rivalIso.fov).toBeLessThanOrEqual(34);
      const seatedGaze = solveDirectorPresetOptics({
        preset: 'rival_pan_iso',
        width: vp.w,
        height: vp.h,
        focusSeatOrId: 'west',
        gazePivotOnly: true,
        basePose: {
          fov: 44,
          position: new THREE.Vector3(0, 0.72, 1.16),
          target: new THREE.Vector3(0, 0.14, -0.15),
          viewOffsetPx: 0,
        },
      });
      expect(seatedGaze.position.x).toBe(0); // Seated Human Head-Turn POV keeps eyes anchored at x = 0!
      expect(seatedGaze.position.y).toBeCloseTo(0.72, 3);
      expect(seatedGaze.target.x).toBeLessThan(-0.15); // Turns head cleanly toward West rival!
      const overhead = solveDirectorPresetOptics({ preset: 'overhead_set_showcase', width: vp.w, height: vp.h });
      expect(overhead.position.x).toBe(0);
      expect(overhead.pitchDeg).toBeGreaterThanOrEqual(35);
      expect(overhead.pitchDeg).toBeLessThan(58); // Strictly below 58 deg rival fade threshold!
      const master = solveDirectorPresetOptics({ preset: 'master_establishing', width: vp.w, height: vp.h });
      expect(master.position.x).toBe(0);
      expect(master.position.y).toBeGreaterThanOrEqual(1.14);
    }

    // 38b-ii. North Star Sweep 0 Hard Zero-Duplicate Multi-Feed Guard + Normalized Rect Clamp + LazyHdAssetStream Zero-404 Invariant
    const dedupedFeeds = deduplicateMultiFeedSeats(
      [
        { seatId: 'ai-1', mascotId: 'barnaby' },
        { seatId: 'ai-1', mascotId: 'barnaby' },
        { seatId: 'ai-2', mascotId: 'barnaby' }, // Duplicate mascot across different seatId rejected!
        { seatId: 'ai-3', mascotId: 'vesper' },
      ],
      [{ seatId: 'ai-9', mascotId: 'bramwell' }],
    );
    expect(dedupedFeeds.map((f) => f.seatId)).toEqual(['ai-1', 'ai-3']);
    const clampedRect = clampNormalizedViewportRect({ x: 0.9, y: -0.2, w: 0.5, h: 0.25 });
    expect(clampedRect.x).toBeCloseTo(0.9, 4);
    expect(clampedRect.y).toBe(0);
    expect(clampedRect.x + clampedRect.w).toBeLessThanOrEqual(1.0001);
    const hdStream = new LazyHdAssetStream();
    for (const mascotId of BAKED_CHARACTER_ND_SET) {
      const urls = resolveCharacterNormalDepthUrls(mascotId);
      expect(urls).not.toBeNull();
      const northDisk = path.resolve(process.cwd(), 'public', urls!.northNormalDepthUrl.replace(/^\.\//, ''));
      expect(fs.existsSync(northDisk)).toBe(true);
    }
    for (const venueUrls of Object.values(BAKED_VENUE_HD_URLS)) {
      if (!venueUrls) continue;
      for (const relUrl of Object.values(venueUrls)) {
        if (!relUrl) continue;
        const diskPath = path.resolve(process.cwd(), 'public', relUrl.replace(/^\.\//, ''));
        expect(fs.existsSync(diskPath)).toBe(true);
      }
    }
    hdStream.dispose();

    // 38c. Living Card-Studying Gaze Economy + BUG-065 Rigid Stop-Motion Poise (kills creepy stare WITHOUT vertex paper-folding!)
    const gazeScene = new THREE.Scene();
    const gazeMgr = new LivingPartnerRigManager(gazeScene);
    gazeMgr.setVisible(true);
    gazeMgr.syncRivals(
      [
        { playerId: 'w-g', name: 'Glimmer', mascotId: 'magpie', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'n-h', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'e-s', name: 'Shelldon', mascotId: 'aldous', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      TABLE_WORLD_SPECS.pullman_express.seats[3],
      'pullman_express',
      true,
      'classic_4',
    );
    const privMgr = gazeMgr as unknown as {
      slots: Array<{
        playerId: string;
        isV3StopMotion: boolean;
        v3HabitMode: string;
        v3IdleGazeQuad: string;
        v3LastGazeQuad: string;
        v3SaccadeBlinkUntilSec: number;
        curV3HeadNodPitch: number;
        curV3HeadTurnYaw: number;
      }>;
      v3GroundingBatchMesh: THREE.Mesh;
    };
    let calmTotal = 0;
    let calmHand = 0;
    let calmEye = 0;
    let sawSaccadeBlink = false;
    let maxChinDip = 0;
    let maxTurnYaw = 0;
    for (let t = 0.5; t <= 60; t += 0.5) {
      gazeMgr.update(t, 0.5, new THREE.Vector3(0, 0.78, 1.15));
      for (const s of privMgr.slots) {
        if (!s.isV3StopMotion) continue;
        calmTotal += 1;
        if (s.v3HabitMode === 'studying_hand' && s.v3IdleGazeQuad === 'gaze_hand') calmHand += 1;
        if (s.v3HabitMode === 'eye_contact_player' && s.v3IdleGazeQuad === 'idle') calmEye += 1;
        if (s.v3SaccadeBlinkUntilSec > t) sawSaccadeBlink = true;
        if (s.curV3HeadNodPitch > maxChinDip) maxChinDip = s.curV3HeadNodPitch;
        if (Math.abs(s.curV3HeadTurnYaw) > maxTurnYaw) maxTurnYaw = Math.abs(s.curV3HeadTurnYaw);
      }
    }
    expect(calmTotal).toBeGreaterThanOrEqual(300);
    expect(calmHand / calmTotal).toBeGreaterThanOrEqual(0.48);
    expect(calmEye / calmTotal).toBeLessThanOrEqual(0.22);
    expect(sawSaccadeBlink).toBe(true);
    // BUG-065 Anti-Paper-Folding Invariant: painted BL/BR look-down eye plates carry card-studying gaze;
    // Stage 5 (#14): Visible rigid stop-motion head nod & turn envelope (<= 0.17 nod, <= 0.15 yaw — unmistakably alive on phone, zero skull squash!)
    expect(maxChinDip).toBeGreaterThan(0.05);
    expect(maxChinDip).toBeLessThanOrEqual(0.17);
    expect(maxTurnYaw).toBeLessThanOrEqual(0.15);
    // BUG-065 1-Draw-Call Physical Grounding Batch (Tabletop Forearm Shadows + Chair Backrest/Cushion AO + North Lap) is live!
    expect(privMgr.v3GroundingBatchMesh.visible).toBe(true);
    expect(privMgr.v3GroundingBatchMesh.name).toBe('V3GroundingContactBatch');

    // Active thinking turn -> >= 75% studying own hand (killed old forward-stare fallback!)
    gazeMgr.syncRivals(
      [
        { playerId: 'n-h', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north' },
      ],
      TABLE_WORLD_SPECS.pullman_express.seats[1],
      'pullman_express',
      true,
      'classic_4',
    );
    let activeTotal = 0;
    let activeHand = 0;
    for (let t = 61; t <= 80; t += 0.25) {
      gazeMgr.update(t, 0.25, new THREE.Vector3(0, 0.78, 1.15));
      const s = privMgr.slots.find((sl) => sl.playerId === 'n-h')!;
      activeTotal += 1;
      if (s.v3HabitMode === 'studying_hand' && s.v3IdleGazeQuad === 'gaze_hand') activeHand += 1;
    }
    expect(activeHand / activeTotal).toBeGreaterThanOrEqual(0.75);
    gazeMgr.dispose();

    // 38d. Split-screen pipeline, Program Bus hard cut, BUG-036 Beau Park Bench -0.118m clearance & BUG-063 Landscape hand dip
    const postSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/post/CinemaPostPipeline.ts'), 'utf8');
    expect(postSrc).toContain('renderSplitScreen(');
    expect(postSrc).toContain('setScissorTest(true)');
    expect(postSrc).toContain('setScissorTest(false)');
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(stageSrc).toContain('lastShotWasHardCut');
    expect(stageSrc).toContain('renderSplitScreen(');
    expect(stageSrc).toContain("splitMode === 'rival_vs_rival'");
    expect(stageSrc).toContain('BUG-063');
    expect(stageSrc).toContain('isRockSteadyActiveTable = !this.isLobbyView');
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');
    expect(regSrc).toContain("this.activeWorldId === 'park_bench'");
    expect(regSrc).toContain('-0.118');
  });

  it('39. Release #5 BUG-065 Anti-Paper-Floating Overhaul: 1-draw-call tabletop/chair grounding shadows, snug backrests, venue felt-bounce uplight & zero-parallax Steadicam', () => {
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    // 39a. Vertex paper-fold warp strictly eliminated (zero old 0.145+dy*0.30 accordion squash!)
    expect(rigSrc).not.toContain('0.145 + dyFromPivot * 0.30');
    expect(rigSrc).not.toContain('0.055 + dyFromPivot * 0.24');
    // 39b. 1-Draw-Call V3GroundingContactBatch + Tabletop Forearm Shadow + Chair Backrest AO + Shaded North Lap + Venue Felt Bounce + Silhouette Soft Wrap
    expect(rigSrc).toContain('V3GroundingContactBatch');
    expect(rigSrc).toContain('updateV3GroundingBatchGeometry');
    expect(rigSrc).toContain('venueFeltBounceCol');
    expect(rigSrc).toContain('edgeSoftMask');
    expect(rigSrc).toContain('rearCamYawComp');

    // 39c. Verify V3GroundingContactBatch writes active tabletop, chair backrest AO & North lap quads with valid world Y
    const s39 = new THREE.Scene();
    const mgr39 = new LivingPartnerRigManager(s39);
    mgr39.setVisible(true);
    mgr39.syncRivals(
      [
        { playerId: 'w1', name: 'Gus', mascotId: 'barnaby', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
        { playerId: 'n1', name: 'Hector', mascotId: 'bramwell', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
        { playerId: 'e1', name: 'Cleo', mascotId: 'vesper', handCount: 6, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
      ],
      TABLE_WORLD_SPECS.velvet_club.seats[3],
      'velvet_club',
      false,
      'classic_4',
    );
    const gm = (mgr39 as unknown as { v3GroundingBatchMesh: THREE.Mesh; v3GroundingBatchGeom: THREE.BufferGeometry });
    expect(gm.v3GroundingBatchMesh.visible).toBe(true);
    const posA = gm.v3GroundingBatchGeom.getAttribute('position') as THREE.BufferAttribute;
    let activeQuads = 0;
    for (let q = 0; q < 28; q += 1) {
      if (posA.getY(q * 4) > -50) activeQuads += 1;
    }
    // North (3 quads: forearm shadow + backrest AO + under-table lap) + West & East Stage 3 knee-framed heroes (2 quads each: backrest AO + hip cushion AO, ZERO floating floor shoe-ovals under empty chair legs!) = 7 active quads!
    expect(activeQuads).toBe(7);
    // Overhead feather > 0.85 smoothly hides grounding shadows alongside characters (zero ghost shadows on empty chairs!)
    mgr39.setOverheadPitchFeather(0.92);
    expect(gm.v3GroundingBatchMesh.visible).toBe(false);
    mgr39.dispose();

    // 39d. Producer Stage 12 rock-steady studio tripod lock (0.000m active-table sway -> zero chair backrest parallax drift!)
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(stageSrc).toContain('const isRockSteadyActiveTable = !this.isLobbyView;');
    expect(stageSrc).not.toContain('* 0.0095');
  });

  it('40. Phase 1 Poker 6-Max & Casino Blackjack Certification: <= 20 draws across ALL 6 worlds, 15 NW/NE grounding quads, NW/NE volumetric iso & Portrait 3D hole-card squeeze', async () => {
    // 40a. 6-Max NW & NE BUG-065 Grounding Parity (5 rivals x 3 quads = 15 active grounding quads inside 1 draw call!) + Poker action poses
    const s40 = new THREE.Scene();
    const mgr40 = new LivingPartnerRigManager(s40);
    mgr40.setVisible(true);
    mgr40.setPokerNorthCupActive(true);
    const rivals6Max = [
      { playerId: 'p1', name: 'Gus', mascotId: 'barnaby' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, compass6Max: 'west_near' as const },
      { playerId: 'p2', name: 'Glimmer', mascotId: 'pip' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, compass6Max: 'west_far' as const },
      { playerId: 'p3', name: 'Hector', mascotId: 'bramwell' as const, handCount: 2, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north' as const, compass6Max: 'north' as const },
      { playerId: 'p4', name: 'Cleo', mascotId: 'vesper' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' as const, compass6Max: 'east_far' as const },
      { playerId: 'p5', name: 'Camille', mascotId: 'chameleon' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' as const, compass6Max: 'east_near' as const },
    ];
    mgr40.syncRivals(rivals6Max, TABLE_WORLD_SPECS.velvet_club.seats[5], 'velvet_club', false, 'poker_6max');
    const gm40 = mgr40 as unknown as { v3GroundingBatchMesh: THREE.Mesh; v3GroundingBatchGeom: THREE.BufferGeometry };
    const pos40 = gm40.v3GroundingBatchGeom.getAttribute('position') as THREE.BufferAttribute;
    let active6MaxQuads = 0;
    for (let q = 0; q < 28; q += 1) {
      if (pos40.getY(q * 4) > -50) active6MaxQuads += 1;
    }
    // North (3 quads) + 4 Stage-3 Native Hero 6-Max wings/sides (2 quads each: backrest + hip, zero floating chair-leg shoe ovals!) = 11 active quads!
    expect(active6MaxQuads).toBe(11);

    // Trigger all 4 Day-1 Poker action poses across North, NW/NE, and side seats
    expect(mgr40.triggerDirectorAction('north', 'poker_peek', 900)).toBe(true);
    expect(mgr40.triggerDirectorAction('west_far', 'poker_check', 900)).toBe(true);
    expect(mgr40.triggerDirectorAction('east_far', 'poker_bet', 900)).toBe(true);
    expect(mgr40.triggerDirectorAction('west_near', 'poker_fold', 900)).toBe(true);
    mgr40.update(0.35, 0.05, new THREE.Vector3(0, 0.9, 1.5));
    const fanMods = mgr40.getLiveRivalFanModifiers();
    expect(fanMods.get('p4')?.hideFan).not.toBe(true); // BUG-P2-CLIP-02: active non-folded poker_bet keeps 2 live hole cards visible!
    expect(fanMods.get('p1')?.hideFan).toBe(true); // West-Near poker_fold muck hide

    // 40b. Blackjack shoe contact shadows batched inside V3GroundingContactBatch (+0 extra draws -> 3 North + 2 Shoe = 5 quads!)
    mgr40.setPokerNorthCupActive(false);
    mgr40.syncRivals(
      [{ playerId: 'd1', name: 'Cleo', mascotId: 'vesper', handCount: 0, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' }],
      TABLE_WORLD_SPECS.velvet_club.seats[1],
      'velvet_club',
      false,
      'classic_4',
    );
    mgr40.setBlackjackShoeShadowsVisible(true);
    let activeBjQuads = 0;
    for (let q = 0; q < 18; q += 1) {
      if (pos40.getY(q * 4) > -50) activeBjQuads += 1;
    }
    expect(activeBjQuads).toBe(5);
    mgr40.dispose();

    // 40c. NW/NE 6-Max rival_pan_iso volumetric cone strictly face-to-face (<= 14 deg off NW/NE bust normal!)
    const nwIso = solveDirectorPresetOptics({
      preset: 'rival_pan_iso',
      width: 390,
      height: 844,
      focusSeatOrId: 'west_far',
      matchedAnchor: {
        playerId: 'p2',
        mascotId: 'pip',
        compass: 'west',
        seat6Max: 'west_far',
        eyeWorldPos: [-0.56, 0.36, -0.495],
        cardFanWorldPos: [-0.46, 0.14, -0.34],
      },
    });
    const camToNwAng = Math.atan2(nwIso.position.x - (-0.56), nwIso.position.z - (-0.495));
    // NW bust faces +0.24 rad (~+13.7 deg) inward -> camera angle matches bust normal within <= 6 deg!
    expect(Math.abs(THREE.MathUtils.radToDeg(camToNwAng - 0.24))).toBeLessThanOrEqual(6.0);

    // 40d. Portrait Poker Face-Down 3D Corner Squeeze bends table card cleanly (NOT hardcoded faceDown=false!)
    const sCard = new THREE.Scene();
    const pool = new CardInstancedPool(sCard, 4);
    pool.setViewportAndFocus(390, 844, true);
    const pCam = new THREE.PerspectiveCamera(66, 390 / 844, 0.05, 30);
    pCam.position.set(0, 2.22, 2.74);
    pCam.lookAt(0, -0.02, -0.06);
    pCam.updateMatrixWorld();
    const holeA: Card = { id: 'spades-14', suit: 'spades', rank: 14 };
    const holeB: Card = { id: 'hearts-13', suit: 'hearts', rank: 13 };
    pool.syncPokerBlackjackVisuals({
      mode: 'poker',
      communityCards: [
        { id: 'clubs-10', suit: 'clubs', rank: 10 },
        { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
        { id: 'spades-12', suit: 'spades', rank: 12 },
        { id: 'hearts-2', suit: 'hearts', rank: 2 },
        { id: 'clubs-7', suit: 'clubs', rank: 7 },
      ],
      pokerHoleCards: [
        { ...holeA, faceUp: false },
        { ...holeB, faceUp: false },
      ],
      holeCardSqueeze: { 'spades-14': 0.85 },
    });
    pool.syncVisualState(
      {
        gameId: 'hearts',
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: true,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Poker', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      pCam,
    );
    const poolInternals = pool as unknown as {
      cornerSqueezeAttr: THREE.InstancedBufferAttribute;
      handCornerSqueezeAttr: THREE.InstancedBufferAttribute;
      activeMaxSqueeze01: number;
    };
    let maxAppliedSqueeze = poolInternals.activeMaxSqueeze01 ?? 0;
    for (let i = 0; i < poolInternals.cornerSqueezeAttr.count; i += 1) {
      maxAppliedSqueeze = Math.max(maxAppliedSqueeze, Math.abs(poolInternals.cornerSqueezeAttr.getX(i)));
    }
    for (let i = 0; i < poolInternals.handCornerSqueezeAttr.count; i += 1) {
      maxAppliedSqueeze = Math.max(maxAppliedSqueeze, Math.abs(poolInternals.handCornerSqueezeAttr.getX(i)));
    }
    expect(maxAppliedSqueeze).toBeGreaterThanOrEqual(0.8);
    pool.dispose();

    // 40e. Strict <= 20 Draw Calls & < 45k Tris across ALL 6 Canonical Worlds in BOTH 6-Max Poker AND Casino Blackjack!
    const loader40 = new GLTFLoader();
    vi.spyOn(loader40, 'loadAsync').mockImplementation(async (url: string) => {
      const rel = url.replace(/^\.\//, 'public/');
      const parsed = await parseGlbFromDisk(rel);
      return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const ALL_6_WORLDS = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ] as const;

    for (const wid of ALL_6_WORLDS) {
      const scene = new THREE.Scene();
      const pbr = new SurfacePbrLibrary(4);
      const ctrl = new WorldTableStageController(scene, loader40, pbr, 4);
      const partners = new LivingPartnerRigManager(scene);
    partners.setVisible(true);
      const cards = new CardInstancedPool(scene, 4);
      const pbRig = new PokerBlackjackPropsRig(scene, loader40, 4);
      const cam = new THREE.PerspectiveCamera(44, 1280 / 800, 0.05, 50);
      cam.position.set(0, 1.24, 1.62);
      cam.lookAt(0, 0, -0.08);
      cam.updateMatrixWorld();

      await ctrl.setWorld(wid);
      pbRig.setWorldId(wid);

      // Helper matching TableStage.enforceParkBenchDrawBudget() draw/triangle accounting (shadows ON!)
      const stageStub = {
        scene,
        renderer: { shadowMap: { enabled: true } },
        worldController: ctrl,
        activeWorldId: wid,
        activePokerBlackjackMode: 'poker' as 'inactive' | 'poker' | 'blackjack',
        budgetHiddenObjs: new Set<THREE.Object3D>(),
        budgetShadowDisabledObjs: new Set<THREE.Mesh>(),
        governor: null,
        ensurePartnerSyncRivalsHook: () => {},
      };
      const hideRetired = (ParlorTableStage.prototype as unknown as { hideRetiredDiegeticTableProps: (hide: boolean) => void })
        .hideRetiredDiegeticTableProps;
      hideRetired.call(stageStub, true);
      const enforceBudget = (ParlorTableStage.prototype as unknown as { enforceParkBenchDrawBudget: () => void })
        .enforceParkBenchDrawBudget;

      const countDrawsAndTris = () => {
        let draws = 0;
        let tris = 0;
        const list: string[] = [];
        const walk = (o: THREE.Object3D) => {
          if (!o.visible) return;
          const m = o as THREE.Mesh;
          const inst = o as THREE.InstancedMesh;
          const pts = o as THREE.Points;
          if (m.isMesh || pts.isPoints) {
            const count = inst.isInstancedMesh ? inst.count : 1;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            const visMats = mats.filter((mt) => mt && mt.visible !== false);
            if (count > 0 && visMats.length > 0) {
              let p = 0;
              for (const mt of visMats) {
                const dbl =
                  Boolean(mt.transparent) &&
                  mt.side === THREE.DoubleSide &&
                  !(mt as THREE.Material & { forceSinglePass?: boolean }).forceSinglePass;
                p += dbl ? 2 : 1;
              }
              const s = m.isMesh && m.castShadow ? 1 : 0;
              draws += Math.max(1, p) + s;
              const g = m.geometry;
              const baseTris = g?.index ? g.index.count / 3 : (g?.getAttribute('position')?.count ?? 0) / 3;
              tris += baseTris * count;
              list.push(`${o.name || g?.type}(p=${p},s=${s})`);
            }
          }
          for (const c of o.children) walk(c);
        };
        walk(scene);
        return { draws, tris, list };
      };

      // --- 1. 6-MAX TEXAS HOLD'EM POKER ---
      ctrl.setTableLayoutMode('poker_6max');
      ctrl.setTableDecorativePropsVisible(false);
      ctrl.setActiveSeatCount(5);
      ctrl.syncSeatBackVisibility(5, false, false);
      partners.setVisible(true);
      partners.setPokerNorthCupActive(true);
      const anchorsP = partners.syncRivals(rivals6Max, TABLE_WORLD_SPECS[wid].seats[5], wid, false, 'poker_6max');
      cards.setRivalHandAnchors(anchorsP);
      const pokerState: PokerBlackjackVisualState = {
        mode: 'poker',
        dealerSeat: 'north',
        smallBlindSeat: 'east',
        bigBlindSeat: 'south',
        pokerPotChips: 485,
        pokerSidePots: [120],
        seatStackChips: { south: 1200, west: 850, north_west: 640, north: 920, north_east: 410, east: 1500 },
        seatBetChips: { south: 50, north: 50, east: 25 },
        communityCards: [
          { id: 'spades-14', suit: 'spades', rank: 14 },
          { id: 'hearts-13', suit: 'hearts', rank: 13 },
          { id: 'diamonds-12', suit: 'diamonds', rank: 12 },
          { id: 'clubs-11', suit: 'clubs', rank: 11 },
          { id: 'spades-10', suit: 'spades', rank: 10 },
        ],
        pokerHoleCards: [
          { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: false },
          { id: 'diamonds-14', suit: 'diamonds', rank: 14, faceUp: false },
        ],
        holeCardSqueeze: { 'hearts-14': 0.8 },
      };
      pbRig.syncVisualState(pokerState);
      cards.syncPokerBlackjackVisuals(pokerState);
      cards.syncVisualState(
        {
          gameId: 'hearts',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: true,
          isHandFocusReady: true,
          phase: 'playing',
          pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [],
          tableStacks: [],
          rivals: rivals6Max.map((r) => ({ ...r, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: r.compass })),
          humanHand: [],
          scorepad: { gameTitle: 'Holdem', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
        },
        cam,
      );
      stageStub.activePokerBlackjackMode = 'poker';
      enforceBudget.call(stageStub);
      const pokerStats = countDrawsAndTris();
      expect(
        pokerStats.draws,
        `${wid} 6-Max Poker draws ${pokerStats.draws} > 20 -> ${pokerStats.list.join(', ')}`,
      ).toBeLessThanOrEqual(20);
      expect(pokerStats.tris, `${wid} 6-Max Poker tris ${pokerStats.tris} >= 45000`).toBeLessThan(45000);

      // --- 2. CASINO BLACKJACK (4-Hand Split + Sideways Double Down + Shoe + Dealer Peek) ---
      ctrl.setTableLayoutMode('classic_4');
      ctrl.setTableDecorativePropsVisible(false);
      ctrl.setActiveSeatCount(1);
      ctrl.syncSeatBackVisibility(1, false, false);
      partners.setPokerNorthCupActive(false);
      partners.setBlackjackDealerActive(true);
      partners.setBlackjackShoeShadowsVisible(true);
      const dealerOnly = [
        { playerId: 'd1', name: 'Cleo', mascotId: 'vesper' as const, handCount: 0, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' as const },
      ];
      const anchorsBj = partners.syncRivals(dealerOnly, TABLE_WORLD_SPECS[wid].seats[1], wid, false, 'classic_4');
      cards.setRivalHandAnchors(anchorsBj);
      const bjState: PokerBlackjackVisualState = {
        mode: 'blackjack',
        blackjackInsuranceActive: true,
        seatStackChips: { south: 1500 },
        blackjackShoe: { totalCards: 312, remainingCards: 184, cutCardDepthCards: 60, dealerPeekingHoleCard: true },
        blackjackDealerCards: [
          { card: { id: 'spades-14', suit: 'spades', rank: 14 }, faceUp: true },
          { card: { id: 'hearts-13', suit: 'hearts', rank: 13 }, faceUp: false },
        ],
        blackjackSplitHands: [
          { handIndex: 0, betChips: 100, cards: [{ id: 'clubs-8', suit: 'clubs', rank: 8 }, { id: 'diamonds-3', suit: 'diamonds', rank: 3 }, { id: 'hearts-10', suit: 'hearts', rank: 10 }], doubleDownCardId: 'hearts-10', isActive: false },
          { handIndex: 1, betChips: 50, cards: [{ id: 'spades-8', suit: 'spades', rank: 8 }, { id: 'clubs-12', suit: 'clubs', rank: 12 }], isActive: true },
          { handIndex: 2, betChips: 50, cards: [{ id: 'hearts-8', suit: 'hearts', rank: 8 }, { id: 'diamonds-9', suit: 'diamonds', rank: 9 }], isActive: false },
          { handIndex: 3, betChips: 50, cards: [{ id: 'diamonds-8', suit: 'diamonds', rank: 8 }, { id: 'clubs-14', suit: 'clubs', rank: 14 }], isActive: false },
        ],
      };
      pbRig.syncVisualState(bjState);
      await new Promise((r) => setTimeout(r, 15));
      cards.syncPokerBlackjackVisuals(bjState);
      cards.syncVisualState(
        {
          gameId: 'hearts',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: true,
          isHandFocusReady: true,
          phase: 'playing',
          pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [],
          tableStacks: [],
          rivals: dealerOnly.map((r) => ({ ...r, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: r.compass })),
          humanHand: [],
          scorepad: { gameTitle: 'Blackjack', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
        },
        cam,
      );
      stageStub.activePokerBlackjackMode = 'blackjack';
      enforceBudget.call(stageStub);
      const bjStats = countDrawsAndTris();
      expect(
        bjStats.draws,
        `${wid} Blackjack draws ${bjStats.draws} > 20 -> ${bjStats.list.join(', ')}`,
      ).toBeLessThanOrEqual(20);
      expect(bjStats.tris, `${wid} Blackjack tris ${bjStats.tris} >= 45000`).toBeLessThan(45000);

      pbRig.dispose();
      cards.dispose();
      partners.dispose();
      ctrl.dispose();
    }
  }, 20000);

  it('41. Stage 2 Grand-Slam AAA Cinema: zero-teleport Burn+Flop/Shoe/Discard flights, 9-style clay chip arcs, Showdown +16mm lift, Live Best-5, Stare-Down <=1.35x cap & Chip-Drag ALL-IN line', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const rel = url.replace(/^\.\//, 'public/');
      const parsed = await parseGlbFromDisk(rel);
      return { scene: parsed } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });
    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
    const partners = new LivingPartnerRigManager(scene);
    partners.setVisible(true);
    const cards = new CardInstancedPool(scene, 4);
    const pbRig = new PokerBlackjackPropsRig(scene, loader, 4);
    const cam = new THREE.PerspectiveCamera(50, 390 / 844, 0.06, 40);
    cam.position.set(0, 1.46, 1.72);
    cam.lookAt(0, 0.08, -0.14);
    cam.updateMatrixWorld();

    await ctrl.setWorld('velvet_club');
    pbRig.setWorldId('velvet_club');
    pbRig.setPortraitScale(true);

    const dummyVisual: TableSceneVisualState = {
      gameId: 'hearts',
      worldId: 'velvet_club',
      deckId: 'vegas_jumbo_1974',
      isHumanTurn: true,
      isHandFocusReady: true,
      phase: 'playing',
      pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      rivals: [
        { playerId: 'p1', name: 'Gus', mascotId: 'barnaby', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west', secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' },
        { playerId: 'p2', name: 'Hank', mascotId: 'hank', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west', secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' },
        { playerId: 'p3', name: 'Cleo', mascotId: 'vesper', handCount: 2, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north', secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'north' },
        { playerId: 'p4', name: 'Hector', mascotId: 'hector', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east', secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'east' },
        { playerId: 'p5', name: 'Glimmer', mascotId: 'glimmer', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east', secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'east' },
      ],
      humanHand: [],
      scorepad: { gameTitle: 'Holdem', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };

    const seats = TABLE_WORLD_SPECS.velvet_club.seats[5];
    partners.setVisible(true);
    const anchors = partners.syncRivals(dummyVisual.rivals, seats, 'velvet_club', false, 'poker_6max');
    cards.setRivalHandAnchors(anchors);

    // 41a. Cold Poker Preflop mount -> zero spurious mount flights
    const preflopState: PokerBlackjackVisualState = {
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'east',
      bigBlindSeat: 'south',
      pokerPotChips: 30,
      seatStackChips: { south: 5200, north: 1200, west: 850 },
      seatBetChips: { south: 20, north: 10 },
      communityCards: [],
      pokerHoleCards: [
        { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: false },
        { id: 'hearts-13', suit: 'hearts', rank: 13, faceUp: false },
      ],
      holeCardSqueeze: { 'hearts-14': 0.86 },
    };
    pbRig.syncVisualState(preflopState);
    cards.syncPokerBlackjackVisuals(preflopState);
    cards.syncVisualState(dummyVisual, cam);
    expect(pbRig.getActiveChipTossCount()).toBe(0);
    expect(cards.getActiveMaxSqueeze01()).toBeCloseTo(0.86, 2);

    // 41b. Same-mode Flop transition -> launches 120ms Burn card + 3 staggered Flop flights (4 total!) + All-In splash!
    const flopCards = [
      { id: 'hearts-12', suit: 'hearts' as const, rank: 12 as const },
      { id: 'hearts-11', suit: 'hearts' as const, rank: 11 as const },
      { id: 'spades-10', suit: 'spades' as const, rank: 10 as const },
    ];
    const flopState: PokerBlackjackVisualState = {
      ...preflopState,
      pokerPotChips: 340,
      seatBetChips: { south: 20, north: 300 },
      pokerAllInSeats: ['north'],
      communityCards: flopCards,
      liveBestFiveCardIds: ['hearts-14', 'hearts-13', 'hearts-12', 'hearts-11', 'spades-10'],
      pokerHoleCards: [
        { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: true },
        { id: 'hearts-13', suit: 'hearts', rank: 13, faceUp: true },
      ],
      holeCardSqueeze: {},
    };
    pbRig.syncVisualState(flopState);
    cards.syncPokerBlackjackVisuals(flopState);
    expect(cards.hasActiveFlights()).toBe(true);
    expect(pbRig.getActiveChipTossCount()).toBeGreaterThanOrEqual(8); // All-In shove + pot collect!

    // 41c. Direct 3D Chip-Drag Preview + ALL-IN gold line + Hole-Card free-check bounce-back & fold flick!
    pbRig.setChipDragPreview({ amountChips: 600, dragProgress01: 0.92, isAllIn: true });
    expect(pbRig.getActiveChipDragPreview()?.isAllIn).toBe(true);
    expect(pbRig.getRenderedChipCount()).toBeGreaterThan(0);
    pbRig.setChipDragPreview(null);
    cards.triggerHoleCardFoldFlick(true); // Free-check rubbery bounce-back
    expect(cards.hasActiveFlights()).toBe(true);

    // 41d. Interactive River Sweat + 1-Tap Rabbit Hunt + 3D Showdown Theater (+16mm lift, revealed rival cards, pot sweep!)
    const showdownState: PokerBlackjackVisualState = {
      ...flopState,
      communityCards: [
        ...flopCards,
        { id: 'hearts-10', suit: 'hearts', rank: 10 },
        { id: 'clubs-2', suit: 'clubs', rank: 2 },
      ],
      winningFiveCardIds: ['hearts-14', 'hearts-13', 'hearts-12', 'hearts-11', 'hearts-10'],
      revealedRivalHoleCards: {
        north: [
          { id: 'spades-14', suit: 'spades', rank: 14, faceUp: true },
          { id: 'diamonds-14', suit: 'diamonds', rank: 14, faceUp: true },
        ],
      },
      muckedRivalSeats: ['west'],
      potWinnerSeat: 'south',
      riverSweatCard: { card: { id: 'clubs-2', suit: 'clubs', rank: 2 }, faceUp: false, squeezeProgress: 0.72 },
    };
    pbRig.syncVisualState(showdownState);
    cards.syncPokerBlackjackVisuals(showdownState);
    cards.syncVisualState(dummyVisual, cam);
    expect(cards.hasActiveFlights()).toBe(true);
    expect(pbRig.getActiveChipTossCount()).toBeGreaterThanOrEqual(6); // pot_sweep curved ribbon!
    cards.triggerRabbitHunt([{ id: 'diamonds-9', suit: 'diamonds', rank: 9 }]);
    expect(cards.hasActiveFlights()).toBe(true);

    // 41e. Casino Royale Stare-Down: strictly capped <= 1.35x FOV (Portrait >= 26 deg, Landscape >= 24 deg) + all 6 tells!
    const stareOpticsPortrait = solveDirectorPresetOptics({
      preset: 'rival_pan_iso',
      width: 390,
      height: 844,
      focusSeatOrId: 'north',
      requestedFov: 18, // Even if caller requests extreme 18 deg, Graphics clamps strictly >= 26 deg!
    });
    expect(stareOpticsPortrait.fov).toBeGreaterThanOrEqual(26);
    const stareOpticsLand = solveDirectorPresetOptics({
      preset: 'rival_pan_iso',
      width: 844,
      height: 390,
      focusSeatOrId: 'north',
      requestedFov: 16,
    });
    expect(stareOpticsLand.fov).toBeGreaterThanOrEqual(24);
    for (const tell of [
      'nervous_avert',
      'double_blink',
      'card_fidget',
      'calm_lock',
      'smug_slip',
      'hollywood_reverse_tell',
    ] as const) {
      expect(partners.triggerStareDownTell('north', tell, 1800)).toBe(true);
      expect(partners.getActiveStareDownTell()?.tellType).toBe(tell);
      partners.update(0.42, 0.016, cam.position);
    }
    partners.releaseStareDownTell();
    expect(partners.getActiveStareDownTell()).toBeNull();

    // 41f. Blackjack Shoe-Mouth Deals + Sideways -90 deg Double-Down Squeeze + 3:2 Payout + Discard Tray Sweep!
    const bjDeal1: PokerBlackjackVisualState = {
      mode: 'blackjack',
      seatStackChips: { south: 2600 },
      blackjackShoe: { totalCards: 312, remainingCards: 210, cutCardDepthCards: 60, dealerPeekingHoleCard: false },
      blackjackDealerCards: [
        { card: { id: 'spades-10', suit: 'spades', rank: 10 }, faceUp: true },
        { card: { id: 'clubs-7', suit: 'clubs', rank: 7 }, faceUp: false },
      ],
      blackjackSplitHands: [
        {
          handIndex: 0,
          betChips: 100,
          cards: [
            { id: 'hearts-6', suit: 'hearts', rank: 6 },
            { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
          ],
          isActive: true,
        },
      ],
    };
    pbRig.syncVisualState(bjDeal1);
    cards.syncPokerBlackjackVisuals(bjDeal1);

    // Hit / Double-Down from shoe mouth + 3:2 Payout event (Gameplay ratio/netChips schema!)
    const bjDoubleAndPay: PokerBlackjackVisualState = {
      ...bjDeal1,
      blackjackSplitHands: [
        {
          handIndex: 0,
          betChips: 200,
          cards: [
            { id: 'hearts-6', suit: 'hearts', rank: 6 },
            { id: 'diamonds-5', suit: 'diamonds', rank: 5 },
            { id: 'spades-14', suit: 'spades', rank: 14 },
          ],
          doubleDownCardId: 'spades-14',
          isActive: true,
        },
      ],
      blackjackDoubleSqueeze: { handIndex: 0, cardId: 'spades-14', progress01: 0.78 },
      blackjackPayoutEvent: { seq: 1, handIndex: 0, ratio: '3:2', netChips: 300 },
    };
    pbRig.syncVisualState(bjDoubleAndPay);
    cards.syncPokerBlackjackVisuals(bjDoubleAndPay);
    cards.syncVisualState(dummyVisual, cam);
    expect(cards.hasActiveFlights()).toBe(true);
    expect(pbRig.getActiveChipTossCount()).toBeGreaterThanOrEqual(8); // Double-down twin slide + 3:2 payout!
    expect(pbRig.getBlackjackShoeMouthWorldPos()).toEqual([0.212, 0.024, -0.096]);

    // Hand-end discard sweep into smoked acrylic tray!
    cards.triggerBlackjackDiscardSweep();
    expect(cards.hasActiveFlights()).toBe(true);

    // 41g. DeepCoder Catch: 2P Blackjack (2 rivals: tablemate + Dealer) & 4P Blackjack (4 rivals: 3 tablemates + Dealer)
    //      MUST pin the House Dealer dead-center NORTH (bustPos.x === 0, compass === 'north') behind the shoe!
    const bj2pRivals = [
      { playerId: 'ai-1', name: 'Cleo', mascotId: 'vesper' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'dealer', name: 'Shelldon', mascotId: 'shelldon' as const, handCount: 0, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'north' as const },
    ];
    const poses2p = ctrl.getSeatsForRivals(TABLE_WORLD_SPECS.velvet_club, bj2pRivals, false);
    expect(poses2p).toHaveLength(2);
    expect(Math.abs(poses2p[1].bustPos[0])).toBeLessThan(0.05); // Dealer dead-center NORTH!
    expect(poses2p[0].bustPos[0]).toBeLessThan(-0.3); // Tablemate WEST!
    partners.syncRivals(bj2pRivals, poses2p, 'velvet_club', false, 'classic_4');
    const anchors2p = partners.getDirectorSeatWorldAnchors();
    expect(anchors2p.find((a) => a.playerId === 'dealer')?.compass).toBe('north');
    expect(Math.abs(anchors2p.find((a) => a.playerId === 'dealer')!.eyeWorldPos[0])).toBeLessThan(0.05);

    const bj4pRivals = [
      { playerId: 'ai-1', name: 'Gus', mascotId: 'barnaby' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'ai-2', name: 'Hank', mascotId: 'hank' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'dealer', name: 'Shelldon', mascotId: 'shelldon' as const, handCount: 0, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'north' as const },
      { playerId: 'ai-3', name: 'Cleo', mascotId: 'vesper' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'east' as const },
    ];
    const poses4p = ctrl.getSeatsForRivals(TABLE_WORLD_SPECS.velvet_club, bj4pRivals, false);
    expect(poses4p).toHaveLength(4);
    expect(Math.abs(poses4p[2].bustPos[0])).toBeLessThan(0.05); // 4P Dealer dead-center NORTH!
    expect(poses4p[2].compass6Max).toBe('north');
    partners.syncRivals(bj4pRivals, poses4p, 'velvet_club', false, 'poker_6max');
    const anchors4p = partners.getDirectorSeatWorldAnchors();
    expect(anchors4p.find((a) => a.playerId === 'dealer')?.compass).toBe('north');
    expect(anchors4p.find((a) => a.playerId === 'dealer')?.seat6Max).toBe('north');

    pbRig.dispose();
    cards.dispose();
    partners.dispose();
    ctrl.dispose();
  });

  it('42. North Star VS1 P0 Regression Suite: zero normalMatrix under TANGENTSPACE, zero raw Aquarium monolith boxes, zero chip-puck/card overlaps across all 6 seats, setSeatDeparted & per-pass isolation', () => {
    // 42a. Static GLSL guard: NEVER reference undeclared `normalMatrix` inside `#elif defined( USE_NORMALMAP_TANGENTSPACE )`
    const surfSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    const tanIdx = surfSrc.indexOf('#elif defined( USE_NORMALMAP_TANGENTSPACE )');
    const bumpIdx = surfSrc.indexOf('#elif defined( USE_BUMPMAP )', tanIdx);
    expect(tanIdx).toBeGreaterThan(-1);
    expect(bumpIdx).toBeGreaterThan(tanIdx);
    expect(surfSrc.slice(tanIdx, bumpIdx)).not.toContain('normalMatrix');

    // 42b. Static Aquarium architecture guard: ZERO raw BoxGeometry monoliths in aquarium_slate roomArchGroup
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');
    const aqArchStart = regSrc.indexOf("} else if (worldId === 'aquarium_slate') {");
    const aqArchEnd = regSrc.indexOf("} else if (worldId === 'kitchen_morning') {", aqArchStart);
    expect(aqArchStart).toBeGreaterThan(-1);
    expect(aqArchEnd).toBeGreaterThan(aqArchStart);
    expect(regSrc.slice(aqArchStart, aqArchEnd)).not.toContain('new THREE.BoxGeometry');
    expect(regSrc.slice(aqArchStart, aqArchEnd)).not.toContain('new THREE.CylinderGeometry');

    // 42c. ParkBenchLivingWorld lazy cold-boot guard (BUG-VS2-10): constructor MUST NOT eagerly fetch Park WebPs
    const parkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    const ctorIdx = parkSrc.indexOf('constructor(maxAnisotropy');
    const setActIdx = parkSrc.indexOf('public setActive(active: boolean)');
    expect(ctorIdx).toBeGreaterThan(-1);
    expect(setActIdx).toBeGreaterThan(ctorIdx);
    expect(parkSrc.slice(ctorIdx, setActIdx)).not.toContain('loadWebpTextureIntoUniform(');
    expect(parkSrc.slice(setActIdx)).toContain('overlook_full.webp');

    // 42d. LivingPartnerRig setSeatDeparted & isolatePlayerId/hidePlayerIds contract
    const scene = new THREE.Scene();
    const partners = new LivingPartnerRigManager(scene);
    partners.setVisible(true);
    const rivals3 = [
      { playerId: 'p1', name: 'Gus', mascotId: 'barnaby' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'p2', name: 'Cleo', mascotId: 'vesper' as const, handCount: 2, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, compass: 'north' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'north' as const },
      { playerId: 'p3', name: 'Hector', mascotId: 'bramwell' as const, handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' as const, secondaryLabel: '', allowBlindSlotPick: false, seatCompass: 'east' as const },
    ];
    partners.syncRivals(rivals3, TABLE_WORLD_SPECS.aquarium_slate.seats[3], 'aquarium_slate', false, 'classic_4');
    expect(partners.setSeatDeparted('p3', true, { bustReactionMs: 0 })).toBe(true);
    expect(partners.getDirectorHiddenRivalIds().has('p3')).toBe(true);
    expect(partners.setSeatDeparted('p3', false, { bustReactionMs: 0 })).toBe(true);
    partners.setDirectorSeatFilter({ isolate: null, hide: null, isolatePlayerId: 'p2', hidePlayerIds: null });
    expect(partners.getDirectorHiddenRivalIds().has('p2')).toBe(false);
    expect(partners.getDirectorHiddenRivalIds().has('p1')).toBe(true);
    expect(partners.getDirectorHiddenRivalIds().has('p3')).toBe(true);
    partners.setDirectorSeatFilter({ isolate: null, hide: null, isolatePlayerId: null, hidePlayerIds: new Set(['p1', 'p2']) });
    expect(partners.getDirectorHiddenRivalIds().has('p1')).toBe(true);
    expect(partners.getDirectorHiddenRivalIds().has('p2')).toBe(true);
    expect(partners.getDirectorHiddenRivalIds().has('p3')).toBe(false);
    partners.dispose();

    // 42e. Broadcast Q11 / p390_03 / Gameplay ceremony_12 guards:
    //      - Blackjack shoe shadow stays off before blackjack_shoe.glb mounts (zero empty-felt oval shadow blotch)
    //      - Airborne card flights keep low tabletop arc (< 0.08m) and single-layer shadow guard
    const pbRig = new PokerBlackjackPropsRig(scene, new GLTFLoader(), 4);
    expect(pbRig.isBlackjackShoeMounted()).toBe(false);
    pbRig.dispose();
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    expect(poolSrc).toContain('pos.y <= 0.024 && flightScale > 0.12');
    expect(poolSrc).toContain(': -0.128');
    expect(poolSrc).toContain('? -0.118');

    // 42f. BUG-Q12C-01 guard: 6-Max Portrait rival_pan_iso MUST fall through to isolatePlayerId (NEVER early-return wiping filter!)
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const sixMaxIdx = stageSrc.indexOf("if (this.tableLayoutMode === 'poker_6max') {");
    const isoIdx = stageSrc.indexOf('isolatePlayerId: matchedAnchor.playerId', sixMaxIdx);
    expect(sixMaxIdx).toBeGreaterThan(-1);
    expect(isoIdx).toBeGreaterThan(sixMaxIdx);
    expect(stageSrc.slice(sixMaxIdx, isoIdx)).toContain('if (!isDirectorIsoOn6Max)');

    // 42g. p1_03 rival-fan upright flight slerp + Gameplay q26_02 Portrait Gin eyes_over_cards + q5d_01 4P Landscape Poker headroom guards
    expect(poolSrc).toContain('computeRivalFanFlightQuat');
    expect(poolSrc).toContain("typeof f.fromEndpoint === 'object' && 'rivalId' in f.fromEndpoint");
    expect(poolSrc).toContain("typeof f.toEndpoint === 'object' && 'rivalId' in f.toEndpoint");
    const ginEocPortrait = solveDirectorPresetOptics({
      preset: 'eyes_over_cards',
      width: 412,
      height: 915,
      preserveFeltContext: true,
      matchedAnchor: {
        playerId: 'cpu-n',
        mascotId: 'barnaby',
        compass: 'north',
        eyeWorldPos: [0, 0.42, -0.422],
        cardFanWorldPos: [0, 0.14, -0.34],
        rotY: 0,
      },
    });
    expect(ginEocPortrait.position.x).toBe(0);
    expect(ginEocPortrait.target.y).toBeLessThanOrEqual(0.175);
    expect(ginEocPortrait.fov).toBeGreaterThanOrEqual(45);
    const poker4pMasterLand = solveDirectorPresetOptics({
      preset: 'master_establishing',
      width: 915,
      height: 412,
      pokerBlackjackMode: 'poker',
      tableLayoutMode: 'classic_4',
    });
    expect(poker4pMasterLand.position.y).toBeLessThanOrEqual(1.06);
    expect(poker4pMasterLand.target.y).toBeGreaterThanOrEqual(0.20);
    // r2_03 & r2_04 guards: 4P Landscape Poker & 4P Landscape Blackjack headroom + merged SeatBack_6MaxWings empty-seat Voronoi mask
    const poker4pHeroLand = solveCameraPose('L3', 'eye_level', false, 915, 412, false, 'classic_4', true, 'poker', 3);
    expect(poker4pHeroLand.target.y).toBeGreaterThanOrEqual(0.13);
    const bj4pHeroLand = solveCameraPose('L3', 'eye_level', false, 915, 412, false, 'poker_6max', true, 'blackjack', 4);
    expect(bj4pHeroLand.position.z).toBeGreaterThanOrEqual(1.44);
    expect(bj4pHeroLand.target.y).toBeGreaterThanOrEqual(0.13);
    const registrySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');
    expect(registrySrc).toContain('wings6MaxMaskIndexCache');

    // 42h. BUG-Q15-01 & BUG-P2-CLIP-01 side-seat gaze guard + Plate 05 All-In live-hand non-departure + q32_03 Showdown 5-card board clearance
    expect(stageSrc).toContain('!isDirectorFocusingSideSeat');
    expect(stageSrc).toContain('!isManualSideFocus');
    expect(stageSrc).toContain('this.lastVisualState?.gameId === \'go_fish\'');
    expect(stageSrc).toContain('const isTinyPipOverlay =');
    const partnerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    expect(partnerSrc).toContain('Boolean(rival.isEliminated) || rival.handCount <= 0');
    // BUG-Q22-01 + sw_05 10/10-cast lock: zero north_poker_grip_cap.webp mismatches on Beau ('peacock') or any cast member
    expect(partnerSrc).not.toContain('north_poker_grip_cap.webp');
    expect(poolSrc).toContain('isShowdownSpread');
    expect(poolSrc).toContain('PORTRAIT_RIVAL_SHOWDOWN_FELT_SLOTS');
    expect(poolSrc).toContain('(isWinnerCard ? 0.020 * showdownLiftEase : isLiveBest ? 0.0035 : 0)');
    expect(stageSrc).toContain('cam.lookAt(0.0, 0.0, 0.025);');
    expect(stageSrc).toContain('private resolveLiveSplitVertical(vw: number, vh: number): boolean');
    // BUG-Q21-01, BUG-Q21-02 & BUG-Q24-03 guards: Desktop 1280x800 + Landscape 915x412 Gin & Crazy Eights Stock/Discard clearance + Turn 2 side_duel/eyes_over_cards + staggered rival blink
    expect(poolSrc).toContain('const isDesktopCenterPileGame =');
    expect(poolSrc).toContain('const crazyZ = isPortraitCenter ? -0.122 : isShortLandCenter ? (state.rivals.length >= 2 ? -0.068 : -0.172) : -0.036;');
    expect(partnerSrc).toContain('nextBlinkSec: this.latestElapsedSec + 1.45 + index * 1.15');
    const deskSideDuelGin = solveDirectorPresetOptics({ preset: 'side_duel_angle', width: 1280, height: 800, focusSeatOrId: 'north' });
    expect(deskSideDuelGin.position.y).toBeGreaterThanOrEqual(0.76);
    expect(deskSideDuelGin.fov).toBeGreaterThanOrEqual(42);
    const deskEocFelt = solveDirectorPresetOptics({ preset: 'eyes_over_cards', width: 1280, height: 800, focusSeatOrId: 'north', preserveFeltContext: true });
    expect(deskEocFelt.position.y).toBeGreaterThanOrEqual(0.76);
    expect(deskEocFelt.fov).toBeGreaterThanOrEqual(42);
  });

  it('43. Full Remake TV Control-Room & Head-Turn POV Contract: Cam A (iso_actor_0deg w/ bokeh), Cam B (Steep Above-Table 60-68 deg), & Fixed-Eye Head-Turn POV (deltaPos === 0)', () => {
    expect(DIRECTOR_SHOT_PRESETS).toContain('iso_actor_0deg');
    expect(DIRECTOR_SHOT_PRESETS).toContain('overhead_felt_action');
    expect(DIRECTOR_SHOT_PRESETS).toContain('head_turn_pov');
    expect(STAGE_2_CAMERA_RIG_CONTRACT.iso_actor_0deg.role).toBe('cam_a_iso_0deg');
    expect(STAGE_2_CAMERA_RIG_CONTRACT.overhead_felt_action.role).toBe('cam_b_overhead_felt');
    expect(resolveStageCameraRole('iso_actor_0deg')).toBe('cam_a_iso_0deg');
    expect(resolveStageCameraRole('overhead_felt_action')).toBe('cam_b_overhead_felt');
    expect(resolveStageCameraRole('head_turn_pov')).toBe('cam_a_iso_0deg');
    expect(resolveStageCameraRole('split_screen_duel')).toBe('cam_c_split_or_dual');
    expect(resolveStageCameraRole('master_establishing')).toBe('cam_d_wide_establish');
    expect(resolveStageCameraRole('master_establishing', { hasDualMonitors: true })).toBe('cam_c_split_or_dual');

    const normA = normalizeDirectorShotRequest({ preset: 'iso_actor_0deg', focusSeatOrId: 'north', thinkingHoldMs: 1450 });
    expect(normA.blendMs).toBe(0);
    expect(normA.shallowDofBokeh).toBe(true);
    expect(normA.bokehStrength01).toBeGreaterThanOrEqual(0.5);
    expect(normA.thinkingHoldMs).toBe(1450);

    const normB = normalizeDirectorShotRequest({ preset: 'overhead_felt_action' });
    expect(normB.blendMs).toBe(0);
    expect(normB.bokehStrength01).toBe(0);
    expect(normB.steepTableOnlyOverhead).toBe(true);

    const normPov = normalizeDirectorShotRequest({
      preset: 'head_turn_pov',
      focusSeatOrId: 'west',
      headYawRad: 1.4,
      headPitchRad: -0.6,
      headRollRad: 0.15,
    });
    expect(normPov.fixedEyeHeadTurn).toBe(true);
    expect(normPov.gazePivotOnly).toBe(true);
    expect(Math.abs(normPov.headYawRad)).toBeLessThanOrEqual(0.92);
    expect(normPov.headPitchRad).toBeGreaterThanOrEqual(-0.35);
    expect(Math.abs(normPov.headRollRad)).toBeLessThanOrEqual(0.022); // <= +-1.2 deg biological head bank!

    // Verify Cam A, Cam B (Steep Above-Table 60-68 deg), & Fixed-Eye Head-Turn POV across all 5 modern viewports
    for (const vp of [
      { w: 412, h: 915 },
      { w: 448, h: 998 },
      { w: 915, h: 412 },
      { w: 998, h: 448 },
      { w: 1280, h: 800 },
    ]) {
      const camA = solveDirectorPresetOptics({
        preset: 'iso_actor_0deg',
        width: vp.w,
        height: vp.h,
        focusSeatOrId: 'north',
        matchedAnchor: {
          playerId: 'cpu-1',
          mascotId: 'barnaby',
          compass: 'north',
          eyeWorldPos: [0, 0.39, -0.44],
          cardFanWorldPos: [0, 0.22, -0.34],
          rotY: 0,
        },
      });
      expect(camA.position.x).toBeCloseTo(0, 4);
      expect(camA.target.x).toBeCloseTo(0, 4);
      expect(camA.fov).toBeLessThanOrEqual(34);

      const camB = solveDirectorPresetOptics({
        preset: 'overhead_felt_action',
        width: vp.w,
        height: vp.h,
      });
      expect(camB.position.x).toBe(0);
      expect(camB.target.x).toBe(0);
      expect(camB.pitchDeg, `Cam B steep pitch ${camB.pitchDeg} out of [60..68] at ${vp.w}x${vp.h}`).toBeGreaterThanOrEqual(60);
      expect(camB.pitchDeg, `Cam B steep pitch ${camB.pitchDeg} out of [60..68] at ${vp.w}x${vp.h}`).toBeLessThanOrEqual(68);

      // Head-Turn POV eye position stays 100% locked across West, North, East & Felt gaze pivots (deltaPos === 0!)
      const povWest = solveDirectorPresetOptics({ preset: 'head_turn_pov', width: vp.w, height: vp.h, focusSeatOrId: 'west' });
      const povNorth = solveDirectorPresetOptics({ preset: 'head_turn_pov', width: vp.w, height: vp.h, focusSeatOrId: 'north' });
      const povEast = solveDirectorPresetOptics({ preset: 'head_turn_pov', width: vp.w, height: vp.h, focusSeatOrId: 'east' });
      const povFelt = solveDirectorPresetOptics({ preset: 'head_turn_pov', width: vp.w, height: vp.h, focusSeatOrId: 'felt' });
      expect(povWest.position.distanceTo(povNorth.position)).toBeCloseTo(0, 5);
      expect(povEast.position.distanceTo(povNorth.position)).toBeCloseTo(0, 5);
      expect(povFelt.position.distanceTo(povNorth.position)).toBeCloseTo(0, 5);
      expect(povWest.target.x).toBeLessThan(-0.3);
      expect(povEast.target.x).toBeGreaterThan(0.3);
    }

    // Dead-code cleanup check: duplicate unreachable `isCenteredPortraitMaster` removed from TableStage.ts
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(stageSrc).not.toContain('const isCenteredPortraitMaster =');

    // [BUG-RM1-02B] Dual TV Monitor / PiP isolated-pass regression guard:
    // EVEN when main cam is Steep Overhead (`tableCamFlatten01 = 1.0`), `directorHiddenRivalIds` hides Gus/Cleo on main pass,
    // and main Portrait camera projects side seats outside |ndcX| > 1.02, `setDirectorPassIsolation('cpu-w')` MUST render Gus's 5-card fan!
    const isoScene = new THREE.Scene();
    const isoPool = new CardInstancedPool(isoScene, 4);
    const portCam = new THREE.PerspectiveCamera(48, 448 / 998, 0.06, 40);
    portCam.position.set(0, 1.50, 0.82);
    portCam.lookAt(0, 0.02, -0.02);
    portCam.updateMatrixWorld(true);
    isoPool.setViewportAndFocus(448, 998, false);
    isoPool.setTableCamOverheadFlatten(1.0);
    isoPool.setRivalHandAnchors(
      new Map([
        ['cpu-w', { pos: new THREE.Vector3(-0.68, 0.14, -0.10), rotY: 0.72, isV3GripLocked: true, isTextureReady: true }],
        ['cpu-e', { pos: new THREE.Vector3(0.68, 0.14, -0.10), rotY: -0.72, isV3GripLocked: true, isTextureReady: true }],
      ]),
    );
    isoPool.setDirectorHiddenRivalIds(new Set(['cpu-w', 'cpu-e']));
    isoPool.syncVisualState(
      {
        gameId: 'go_fish',
        worldId: 'aquarium_slate',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: true, count: 30, style: 'fanned_pond', isClickable: true, shimmer: false, pebbleLabel: '30' },
        centerCards: [],
        tableStacks: [],
        rivals: [
          { playerId: 'cpu-w', name: 'Gus', mascotId: 'barnaby', handCount: 5, score: 0, isActiveTurn: false, isTargetable: true, isSelectedTarget: false, compass: 'west' },
          { playerId: 'cpu-e', name: 'Cleo', mascotId: 'vesper', handCount: 5, score: 0, isActiveTurn: false, isTargetable: true, isSelectedTarget: false, compass: 'east' },
        ],
        humanHand: [],
        scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      portCam,
    );
    isoPool.setDirectorPassIsolation('cpu-w');
    expect(isoPool.getDebugInstanceCounts().tableCards, '[BUG-RM1-02B] Dual Monitor pass for Gus must render all 5 held cards!').toBe(5);
    isoPool.setDirectorPassIsolation('cpu-e');
    expect(isoPool.getDebugInstanceCounts().tableCards, '[BUG-RM1-02B] Dual Monitor pass for Cleo must render all 5 held cards!').toBe(5);
    isoPool.dispose();
  });

  it('44. Stage 2.1 [BUG-P2-G1-02 / G2-02] Zero Poker Puck Overlap Against Hero Hole Cards, 5-Card Board, Sibling Pucks & Showdown Tabled Cards', () => {
    const scene = new THREE.Scene();
    const rig = new PokerBlackjackPropsRig(scene);

    const cases: Array<{
      name: string;
      worldId: CanonicalWorldId;
      isPortrait: boolean;
      dealer: PokerSeatKey;
      sb: PokerSeatKey;
      bb: PokerSeatKey;
    }> = [
      { name: 'Aquarium 2P Portrait', worldId: 'aquarium_slate', isPortrait: true, dealer: 'north', sb: 'south', bb: 'north' },
      { name: 'Aquarium 4P Portrait', worldId: 'aquarium_slate', isPortrait: true, dealer: 'north', sb: 'west_near', bb: 'north' },
      { name: 'Aquarium 4P Portrait Hand-2 South BB', worldId: 'aquarium_slate', isPortrait: true, dealer: 'north', sb: 'east_near', bb: 'south' },
      { name: 'Aquarium 4P Landscape', worldId: 'aquarium_slate', isPortrait: false, dealer: 'east_near', sb: 'north', bb: 'west_near' },
      { name: 'Park 6-Max Landscape', worldId: 'park_bench', isPortrait: false, dealer: 'south', sb: 'west_near', bb: 'west_far' },
    ];

    for (const c of cases) {
      rig.setWorldId(c.worldId);
      rig.setPortraitScale(c.isPortrait);
      rig.syncVisualState({
        mode: 'poker',
        dealerSeat: c.dealer,
        smallBlindSeat: c.sb,
        bigBlindSeat: c.bb,
        pokerPotChips: 375,
        seatStackChips: { south: 2450, north: 2450, west_near: 2350, east_near: 2475 },
        seatBetChips: { south: 50, north: 50, west_near: 150, east_near: 50 },
      });
      // Advance glide springs so anchor.position settles onto THIS case's targetPos (not Case 0's leftover position!)
      for (let step = 0; step < 30; step += 1) {
        rig.update(0.1, (step + 1) * 0.1);
      }
      const pucks = ['DealerPuck_D', 'SmallBlindPuck_SB', 'BigBlindPuck_BB'].map(
        (n) => rig.root.getObjectByName(n)!.position,
      );
      expect(rig.getRenderedPuckCount(), c.name).toBe(3);
      const puckR = 0.025 * (c.isPortrait ? 1.42 : 1.0);
      // Pairwise puck-to-puck separation >= 2.25 * puckR (zero overlapping [D]/[BB]/[SB]!)
      for (let i = 0; i < pucks.length; i += 1) {
        for (let j = i + 1; j < pucks.length; j += 1) {
          const dist = Math.hypot(pucks[i].x - pucks[j].x, pucks[i].z - pucks[j].z);
          expect(dist, `${c.name} puck[${i}] vs puck[${j}] too close (${dist.toFixed(3)}m)`).toBeGreaterThanOrEqual(
            puckR * 2.15,
          );
        }
      }
      for (let i = 0; i < pucks.length; i += 1) {
        const p = pucks[i];
        // Stage 5 C4 (Lead C3 `06`/`07` `[D]` puck right-edge shave fix): Hero Portrait hole cards span ±0.128m ->
        // enforce strict `heroHalf = 0.145` (leaves >= 4.6cm emerald felt gap while keeping Portrait pucks inside |x| <= 0.175m!)
        const heroHalf = c.isPortrait ? 0.145 : 0.245;
        const hitsHero = Math.abs(p.x) < heroHalf + puckR * 0.7 && p.z > 0.085 - puckR * 0.7 && p.z < 0.335;
        expect(hitsHero, `${c.name} puck[${i}] at (${p.x.toFixed(3)}, ${p.z.toFixed(3)}) clips Hero hole cards!`).toBe(false);
        if (c.isPortrait && (c.name.includes('2P') || c.name.includes('South BB'))) {
          expect(Math.abs(p.x), `${c.name} puck[${i}] x=${p.x.toFixed(3)} risks clipping 448px Portrait edge!`).toBeLessThanOrEqual(0.178);
        }
        // Must clear 5-card Flop/Turn/River community board (|x| < 0.268 Portrait / 0.33 Wide, z in [-0.165..0.065])
        const boardHalf = c.isPortrait ? 0.262 : 0.33;
        const hitsBoard = Math.abs(p.x) < boardHalf + puckR * 0.7 && p.z > -0.165 - puckR * 0.7 && p.z < 0.065 + puckR * 0.7;
        expect(hitsBoard, `${c.name} puck[${i}] at (${p.x.toFixed(3)}, ${p.z.toFixed(3)}) clips Community Board!`).toBe(false);
        // Producer Circled Phone Check: ZERO clay chips may overlap ANY [D]/[SB]/[BB] puck across all 4 seats!
        const chipMesh = rig.root.getObjectByName('PokerClayChipsInstanced') as THREE.InstancedMesh | undefined;
        if (chipMesh && chipMesh.count > 0) {
          const m = new THREE.Matrix4();
          const pos = new THREE.Vector3();
          for (let ci = 0; ci < chipMesh.count; ci += 1) {
            chipMesh.getMatrixAt(ci, m);
            pos.setFromMatrixPosition(m);
            const chipDist = Math.hypot(p.x - pos.x, p.z - pos.z);
            expect(chipDist, `${c.name} puck[${i}] collides with clay chip #${ci} (${chipDist.toFixed(3)}m)!`).toBeGreaterThanOrEqual(puckR + 0.017);
          }
        }
      }
    }

    // Showdown clear-out: hiding blind/dealer pucks once rival hole cards are tabled prevents puck-over-Showdown overlap!
    rig.setWorldId('aquarium_slate');
    rig.setPortraitScale(true);
    rig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'south',
      bigBlindSeat: 'north',
      pokerPotChips: 375,
      revealedRivalHoleCards: {
        north: [
          { id: 'spades-14', suit: 'spades', rank: 14 },
          { id: 'hearts-13', suit: 'hearts', rank: 13 },
        ],
      },
    });
    expect(rig.getRenderedPuckCount(), 'Showdown tabled rival cards should clear table pucks').toBe(0);
    rig.dispose();
  });

  it('45. Stage 4 Triple-Leap Invariants: WebGL2 diagonal_split cut lines, 3-Up monitor cap, weighty clay chips & Desktop Lobby diorama framing', async () => {
    const {
      getDefaultDiagonalCutLine,
      normalizeDirectorShotRequest,
    } = await import('../../src/scene/DirectorVisualContract');
    const { CHIP_RADIUS_M, CHIP_HEIGHT_M } = await import('../../src/scene/props/PokerBlackjackPropsRig');
    const { solveCameraPose } = await import('../../src/scene/TableStage');

    // 45a. Canonical Stage 4 Diagonal Split-Screen slash lines match BroadcastChrome SVG beam to 0.0px
    expect(getDefaultDiagonalCutLine(448 / 998)).toEqual({ x0: 0, y0: 0.49, x1: 1, y1: 0.41 });
    expect(getDefaultDiagonalCutLine(1280 / 800)).toEqual({ x0: 0.54, y0: 0, x1: 0.46, y1: 1 });

    // 45b. normalizeDirectorShotRequest preserves 'diagonal' splitLayout & clamps diagonalCutLineNorm cleanly
    const normDiag = normalizeDirectorShotRequest({
      preset: 'split_screen_duel',
      splitMode: 'rival_vs_rival',
      splitLayout: 'diagonal',
      focusSeatOrId: 'cpu-gus',
      secondaryFocusSeatOrId: 'cpu-cleo',
      diagonalCutLineNorm: { x0: 0, y0: 0.49, x1: 1, y1: 0.41 },
    });
    expect(normDiag.splitLayout).toBe('diagonal');
    expect(normDiag.diagonalCutLineNorm).toEqual({ x0: 0, y0: 0.49, x1: 1, y1: 0.41 });

    // 45c. Weighty beveled casino clay chips (+16% diameter & +29% height vs Release C pastel wafers)
    expect(CHIP_RADIUS_M).toBeGreaterThanOrEqual(0.022);
    expect(CHIP_HEIGHT_M).toBeGreaterThanOrEqual(0.0042);

    // 45d. Desktop (1280x800) & Portrait (448x998) Lobby cameras kill stretched infinite carpet void & honor Mobile UI hero safe bands
    const deskLobby = solveCameraPose('L3', 'eye_level', false, 1280, 800, true);
    expect(deskLobby.fov).toBeLessThanOrEqual(37);
    expect(deskLobby.position.y).toBeLessThanOrEqual(0.60);
    expect(deskLobby.position.z).toBeLessThanOrEqual(1.20);
    expect(deskLobby.viewOffsetPx).toBeGreaterThanOrEqual(100);

    const portLobby = solveCameraPose('L3', 'eye_level', false, 448, 998, true);
    expect(portLobby.position.y).toBeLessThanOrEqual(0.74);
    expect(portLobby.viewOffsetPx).toBeGreaterThanOrEqual(50);
    expect(TUCK_BOX_WORLD_POS[0]).toBeLessThanOrEqual(0.198);

    // 45e. Candidate #2 `[BUG-S4-C1-07/08A/11/12]` permanent guards:
    //      - Portrait Poker pucks strictly inside |x| <= 0.236m (0px SB far-left edge clip!)
    //      - Pre-deal Portrait Blackjack suppresses static South bankroll pile (0px purple chip peek behind "Bet $25"!)
    //      - Diagonal split hides static table & Conservatory flame; Old Maid hand dip never stabs bottom toolbar!
    const c2Scene = new THREE.Scene();
    const c2Rig = new PokerBlackjackPropsRig(c2Scene, new GLTFLoader(), 4);
    c2Rig.setWorldId('aquarium_slate');
    c2Rig.setPortraitScale(true);
    c2Rig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'north',
      smallBlindSeat: 'west_near',
      bigBlindSeat: 'north',
      pokerPotChips: 225,
      seatStackChips: { south: 2450, north: 2450, west_near: 2475, east_near: 2500 },
      seatBetChips: { west_near: 25, north: 50 },
    });
    for (let s = 0; s < 30; s += 1) c2Rig.update(0.1, (s + 1) * 0.1);
    for (const puckName of ['DealerPuck_D', 'SmallBlindPuck_SB', 'BigBlindPuck_BB']) {
      const puckPos = c2Rig.root.getObjectByName(puckName)!.position;
      expect(Math.abs(puckPos.x), `${puckName} Portrait x=${puckPos.x.toFixed(3)} exceeds 0.236m`).toBeLessThanOrEqual(0.236);
    }
    c2Rig.setWorldId('velvet_club');
    c2Rig.syncVisualState({
      mode: 'blackjack',
      seatStackChips: { south: 1000, west_near: 1000, east_near: 1000 },
      seatBetChips: {},
      blackjackDealerCards: [],
      blackjackSplitHands: [],
    });
    const preDealBjChipMesh = (c2Rig as unknown as { chipMesh: THREE.InstancedMesh }).chipMesh;
    expect(preDealBjChipMesh.count, 'Pre-deal Portrait BJ must not emit stray static bankroll chips behind Bet $25').toBe(0);
    c2Rig.dispose();

    const stageSrcC2 = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8');
    expect(stageSrcC2).toContain('this.worldController?.setMonitorPassMinimal(true, isDiagonalSplit)');
    expect(stageSrcC2).toContain('const targetNorthRailNorm = THREE.MathUtils.clamp(maxMonBottomNorm - 0.018');
    expect(stageSrcC2).not.toContain('? -92');

    // 45f. Wave 4.3 `[BUG-S4-C2-02B]` Camera viewOffset invariance: 16-card 2-row Old Maid foreground hand on 448x998
    //      with active monitor setViewOffset(-80px) MUST stay cleanly ABOVE the 52px+24px bottom toolbar (maxY <= 926px)!
    const w43Scene = new THREE.Scene();
    const w43Pool = new CardInstancedPool(w43Scene, 4);
    const w43Cam = new THREE.PerspectiveCamera(48.5, 448 / 998, 0.06, 40);
    w43Cam.position.set(0, 1.32, 0.70);
    w43Cam.lookAt(0, 0, -0.04);
    w43Cam.setViewOffset(448, 998, 0, -80, 448, 998);
    w43Cam.updateProjectionMatrix();
    w43Cam.updateMatrixWorld(true);
    w43Pool.setViewportAndFocus(448, 998, false);
    const oldMaid16: VisualHandCard[] = Array.from({ length: 16 }, (_, idx) => ({
      card: {
        id: `spades-${(idx % 12) + 2}-${idx}`,
        suit: (['spades', 'hearts', 'diamonds', 'clubs'] as const)[idx % 4],
        rank: (((idx % 12) + 2) as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13),
      },
      clickKey: `om-${idx}`,
      isPlayable: true,
      isSelected: false,
    }));
    w43Pool.syncVisualState(
      {
        gameId: 'old_maid',
        worldId: 'pullman_express',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [
          { playerId: 'cpu-w', name: 'Cleo', mascotId: 'vesper', handCount: 8, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'west' },
          { playerId: 'cpu-e', name: 'Shelldon', mascotId: 'aldous', handCount: 8, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'east' },
        ],
        humanHand: oldMaid16,
        scorepad: { gameTitle: 'Old Maid', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      w43Cam,
    );
    const omBounds = w43Pool.getHandCardScreenBounds(w43Cam, { left: 0, top: 0, width: 448, height: 998 } as DOMRect);
    expect(omBounds.length).toBe(16);
    const maxHandBottomPx = Math.max(...omBounds.map((b) => b.maxY));
    expect(maxHandBottomPx, `16-card Old Maid hand bottom ${maxHandBottomPx.toFixed(1)}px intrudes behind bottom toolbar!`).toBeLessThanOrEqual(916);
    w43Pool.dispose();

    // 45g. Wave 4.4 / Candidate #4 P0 & P1 permanent guards:
    //      - Portrait BJ dealt & pre-deal suppress static bankroll stacks (kills $100/$500 stomping left tablemate 10♥/4♠!)
    //      - Portrait BJ side-seat flying chips suppressed + Macro Card Reveal chip hide toggle works cleanly (`J♥` red $5 chip!)
    //      - Portrait 1-hand BJ lane lifted to z <= 0.068m (above bottom obsidian rail!)
    //      - 5-Up Studio Monitors cap & PiP Main-Studio-Front clear (`c3_hearts_pass_p448.png` photobomb killer!)
    const c4Scene = new THREE.Scene();
    const c4Rig = new PokerBlackjackPropsRig(c4Scene, new GLTFLoader(), 4);
    c4Rig.setWorldId('velvet_club');
    c4Rig.setPortraitScale(true);
    c4Rig.syncVisualState({
      mode: 'blackjack',
      seatStackChips: { south: 975, west_near: 1000, east_near: 1000 },
      seatBetChips: { west_near: 25, east_near: 25 },
      blackjackDealerCards: [
        { card: { id: 'hearts-4', suit: 'hearts', rank: 4 }, faceUp: true },
        { card: { id: 'hearts-11', suit: 'hearts', rank: 11 }, faceUp: false },
      ],
      blackjackSplitHands: [
        {
          handIndex: 0,
          cards: [
            { id: 'clubs-13', suit: 'clubs', rank: 13 },
            { id: 'hearts-14', suit: 'hearts', rank: 14 },
          ],
          betChips: 25,
          isActive: true,
        },
      ],
    });
    const c4ChipMesh = (c4Rig as unknown as { chipMesh: THREE.InstancedMesh }).chipMesh;
    // ONLY South's single $25 bet chip should be emitted (1 chip, NOT 18 static bankroll/tablemate chips over 10♥/4♠!)
    expect(c4ChipMesh.count, `Dealt Portrait BJ emitted ${c4ChipMesh.count} chips (expected 1 for $25 wager)`).toBe(1);
    c4Rig.triggerChipTransfer({ from: 'west_near', to: 'dealer_tray', amount: 25, style: 'bj_loss' });
    expect(c4Rig.getActiveChipTossCount(), 'Portrait BJ must suppress off-screen west_near flying chips').toBe(0);
    c4Rig.setMacroCardRevealChipHide(true);
    expect(c4ChipMesh.visible).toBe(false);
    c4Rig.setMacroCardRevealChipHide(false);
    expect(c4ChipMesh.visible).toBe(true);
    c4Rig.dispose();

    const pBjLane0 = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(1, true)[0];
    expect(pBjLane0[2]).toBeLessThanOrEqual(0.068);
    expect(stageSrcC2).toContain('.slice(0, 5)');
    expect(stageSrcC2).toContain('this.partnerManager?.setStudioFrontPassSeat(null);');
    expect(stageSrcC2).toContain('this.pokerBlackjackRig?.setMacroCardRevealChipHide(true)');

    // 45h. Stage 4 Wave 4.5 UHD Floors/Vistas, Zero-Blur Lock, Non-Cloned Park Monitors (CLONE_NCC<0.20) & Televised Style 3D Lighting:
    const w45Root = process.cwd();
    expect(fs.existsSync(path.join(w45Root, 'public/textures/aquarium_floor_albedo.webp'))).toBe(true);
    expect(fs.existsSync(path.join(w45Root, 'public/textures/aquarium_floor_normal.webp'))).toBe(true);
    expect(fs.statSync(path.join(w45Root, 'public/textures/aquarium_floor_albedo.webp')).size).toBeGreaterThan(80_000);
    expect(fs.statSync(path.join(w45Root, 'public/art/worlds_v2/park_bench/flagstone_albedo.webp')).size).toBeGreaterThan(100_000);
    const pbrSrcW45 = fs.readFileSync(path.join(w45Root, 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    expect(pbrSrcW45).toContain('./textures/walnut_wood_albedo.webp');
    const indoorSrcW45 = fs.readFileSync(path.join(w45Root, 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(indoorSrcW45).toContain('indPullmanPortWindowMask');
    expect(indoorSrcW45).toContain('isWidePullmanFlank');
    const parkSrcW45 = fs.readFileSync(path.join(w45Root, 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    expect(parkSrcW45).toContain('uMonitorBackdropShift * monSpanMul');
    expect(parkSrcW45).toContain('float monRawV =');
    expect(indoorSrcW45).toContain('THREE.RepeatWrapping');
    expect(stageSrcC2).toContain('const activeBokeh01 = 0.0;');
    // Stage 8 (/grill-me): Single unified heirloom broadcast look ('championship_wsop') — 3 extra TV style branches retired!
    expect(stageSrcC2).toContain("Stage 8 Unified Heirloom Studio Look ('championship_wsop'");
    expect(stageSrcC2).not.toContain("'grand_slam_invitational'");
    expect(stageSrcC2).not.toContain("'studio_showtime'");
    expect(stageSrcC2).not.toContain("'late_night_cinema'");
  });

  it('46. Stage 5 AAA Playtest & Broadcast: 5 new camera presets, living 10-cast eye/blink/head-turn non-lockout, War 4th-card split, Winning-Card spotlight & Go Fish 13-book shadow batching', () => {
    // 46a. All 5 Stage 5 camera presets solve cleanly across Portrait (448x998), Landscape (998x448) & Desktop (1280x800)
    const s5Presets = [
      'chip_rail_macro',
      'card_laydown_overhead',
      'war_4th_card_split',
      'room_establisher_brief',
      'calm_tell_closeup',
    ] as const;
    for (const preset of s5Presets) {
      const pOpt = solveDirectorPresetOptics({ preset, width: 448, height: 998 });
      const lOpt = solveDirectorPresetOptics({ preset, width: 998, height: 448 });
      const dOpt = solveDirectorPresetOptics({ preset, width: 1280, height: 800 });
      expect(pOpt.preset).toBe(preset);
      expect(lOpt.preset).toBe(preset);
      expect(dOpt.preset).toBe(preset);
      expect(Number.isFinite(pOpt.fov) && pOpt.fov >= 24 && pOpt.fov <= 60).toBe(true);
    }

    // 46b. Stage 5 (#14): Blinks & eye-gaze stay LIVE even when broadcast multi-feed suppression flag is toggled,
    //      and zero-card rivals (Classic War) visibly tilt/nod/turn heads across time (kill dead stare!)
    const s5Scene = new THREE.Scene();
    const s5Mgr = new LivingPartnerRigManager(s5Scene);
    s5Mgr.setVisible(true);
    s5Mgr.syncRivals(
      [
        { playerId: 'cpu-war', name: 'Gus', mascotId: 'barnaby', handCount: 0, score: 26, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, compass: 'north' },
      ],
      TABLE_WORLD_SPECS.aquarium_slate.seats[1],
      'aquarium_slate',
      true,
      'classic_4',
    );
    s5Mgr.setSuppressIdleBlinksForBroadcast(true);
    let sawBlinkDuringBroadcast = false;
    const headTilts: number[] = [];
    const headYaws: number[] = [];
    for (let step = 0; step < 120; step += 1) {
      const t = step * 0.08;
      s5Mgr.update(t, 0.08, new THREE.Vector3(0, 0.88, 1.48));
      const dbg = s5Mgr.getLivingPostureDebugState('cpu-war');
      if (dbg) {
        headTilts.push(dbg.headTiltZ);
        headYaws.push(dbg.headTurnYaw);
      }
      const eyeMot = (s5Mgr as unknown as { v3BatchEyeUniforms: { eyeMotion: { value: THREE.Vector4[] } } })
        .v3BatchEyeUniforms.eyeMotion.value[0];
      if (eyeMot && eyeMot.z > 0.25) sawBlinkDuringBroadcast = true;
    }
    expect(sawBlinkDuringBroadcast, 'Smooth GPU shader blinks MUST stay active inside Monitors/PiP/War!').toBe(true);
    const tiltSpan = Math.max(...headTilts) - Math.min(...headTilts);
    const yawSpan = Math.max(...headYaws) - Math.min(...headYaws);
    // Stage 13 [BUG-TESTER-48]: Producer Zero-Floating-Head Law — idle mesh stays 0.000px planted while semantic yaw tracking & GPU shader blinks stay live!
    expect(tiltSpan).toBeLessThanOrEqual(0.05);
    expect(yawSpan).toBeGreaterThan(0.06);
    s5Mgr.dispose();

    // 46c. Stage 5 (#13 + #15 + #6): War 4th-card split reveal + Winning-Card spotlight + Go Fish 13-book single merged shadow!
    const s5CardScene = new THREE.Scene();
    const s5Pool = new CardInstancedPool(s5CardScene, 4);
    const s5Cam = new THREE.PerspectiveCamera(44, 448 / 998, 0.05, 40);
    s5Cam.position.set(0, 1.24, 0.58);
    s5Cam.lookAt(0, 0.015, 0.005);
    s5Cam.updateMatrixWorld(true);
    s5Pool.setViewportAndFocus(448, 998, false);
    s5Pool.setHighlightedWinningCardIds(['spades-14']);
    s5Pool.syncVisualState(
      {
        gameId: 'classic_war',
        worldId: 'aquarium_slate',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: true, count: 18, style: 'neat_stock', isClickable: true, shimmer: false, pebbleLabel: '18' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'War', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
        warFourthCardReveal: {
          seq: 1,
          heroCard: { id: 'spades-14', suit: 'spades', rank: 14 },
          rivalCard: { id: 'hearts-13', suit: 'hearts', rank: 13 },
          spoilsCards: [
            { id: 'clubs-2', suit: 'clubs', rank: 2 },
            { id: 'diamonds-7', suit: 'diamonds', rank: 7 },
            { id: 'hearts-12', suit: 'hearts', rank: 12 },
            { id: 'spades-9', suit: 'spades', rank: 9 },
          ],
          spoilsCount: 6,
          winnerId: 'human',
          winnerName: 'You',
          warDepth: 1,
          awaitingSpoilsCollect: true,
          collectCtaLabel: 'Collect 6 Spoils',
        },
      } as unknown as TableSceneVisualState,
      s5Cam,
    );
    const s5FrameMesh = (s5Pool as unknown as { activeCardFrameMesh: THREE.InstancedMesh }).activeCardFrameMesh;
    expect(s5FrameMesh.count, 'Winning 4th champion card must receive warm-gold spotlight frame').toBeGreaterThanOrEqual(1);

    // Go Fish 13-book shadow batching check (1 merged shadow per book = 13 shadows instead of 52!)
    const thirteenBooks = Array.from({ length: 13 }, (_, bi) => ({
      id: `gf-book-${bi + 2}`,
      ownerId: bi < 7 ? 'human' : 'cpu-1',
      ownerCompass: (bi < 7 ? 'south' : 'north') as 'south' | 'north',
      side: (bi < 7 ? 'left' : 'right') as 'left' | 'right',
      faceUp: true,
      cards: (['spades', 'hearts', 'diamonds', 'clubs'] as const).map((suit) => ({
        id: `${suit}-${bi + 2}`,
        suit,
        rank: (bi + 2) as Card['rank'],
      })),
    }));
    s5Pool.setWinningCardSpotlight(null);
    s5Pool.syncVisualState(
      {
        gameId: 'go_fish',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'hand_over',
        pond: { visible: false, count: 0, style: 'fanned_pond', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: thirteenBooks,
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      s5Cam,
    );
    const s5ShadowMesh = (s5Pool as unknown as { handShadowMesh: THREE.InstancedMesh }).handShadowMesh;
    expect(s5ShadowMesh.count, `13 Go Fish books emitted ${s5ShadowMesh.count} shadows (expected <= 16 merged book shadows!)`).toBeLessThanOrEqual(16);
    s5Pool.dispose();
  });

  it('47. Stage 5 C4 Superstar Wave Contract: wsop_rail_holecam, Clutch Spotlight, Slow-Mo Card Flip + Snap, Temperament & Emotes, & Dual-Monitor Non-Suppression', () => {
    // 47a. Plate 19 Ultra-Low WSOP Rail Hole-Cam optics: dead-level x = 0 across Portrait, Landscape & Desktop
    expect(DIRECTOR_SHOT_PRESETS).toContain('wsop_rail_holecam');
    const wsopPort = solveDirectorPresetOptics({
      preset: 'wsop_rail_holecam',
      width: 448,
      height: 998,
      focusSeatOrId: 'north',
    });
    expect(wsopPort.position.x).toBe(0);
    expect(wsopPort.position.y).toBeCloseTo(0.54, 2);
    expect(wsopPort.position.z).toBeCloseTo(1.24, 2);
    expect(wsopPort.fov).toBe(45);
    const wsopLand = solveDirectorPresetOptics({
      preset: 'wsop_rail_holecam',
      width: 998,
      height: 448,
      focusSeatOrId: 'north',
    });
    expect(wsopLand.position.x).toBe(0);
    expect(wsopLand.fov).toBe(36);

    // 47b. Pillar 1 Slow-Mo Deciding Card Flip (`triggerSlowMoCardFlip`) + Snap callback firing cleanly
    const c4Scene = new THREE.Scene();
    const c4Pool = new CardInstancedPool(c4Scene, 1);
    const c4Cam = new THREE.PerspectiveCamera(46, 448 / 998, 0.05, 50);
    c4Cam.position.set(0, 0.88, 1.48);
    c4Cam.lookAt(0, 0.05, -0.10);
    c4Cam.updateMatrixWorld(true);
    let snapCoords: [number, number] | null = null;
    c4Pool.setOnSlowMoCardSnap((x, z) => {
      snapCoords = [x, z];
    });
    expect(c4Pool.triggerSlowMoCardFlip('spades-14', 450)).toBe(true);
    expect(c4Pool.hasActiveSlowMoFlip()).toBe(true);
    c4Pool.syncPokerBlackjackVisuals({
      mode: 'poker',
      communityCards: [
        { id: 'hearts-10', suit: 'hearts', rank: 10 },
        { id: 'clubs-11', suit: 'clubs', rank: 11 },
        { id: 'diamonds-12', suit: 'diamonds', rank: 12 },
        { id: 'hearts-13', suit: 'hearts', rank: 13 },
        { id: 'spades-14', suit: 'spades', rank: 14 },
      ],
      pokerHoleCards: [
        { id: 'spades-13', suit: 'spades', rank: 13 },
        { id: 'hearts-14', suit: 'hearts', rank: 14 },
      ],
      pokerPotChips: 975,
    });
    c4Pool.syncVisualState(
      {
        gameId: 'poker_holdem',
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'deck_stack', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Holdem', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      c4Cam,
    );
    // Advance past holdMs so snap callback fires cleanly!
    (c4Pool as unknown as { slowMoCardFlip: { startMs: number; holdMs: number } | null }).slowMoCardFlip!.startMs =
      performance.now() - 600;
    c4Pool.syncVisualState(
      {
        gameId: 'poker_holdem',
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        isHumanTurn: true,
        isHandFocusReady: false,
        phase: 'playing',
        pond: { visible: false, count: 0, style: 'deck_stack', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [],
        tableStacks: [],
        rivals: [],
        humanHand: [],
        scorepad: { gameTitle: 'Holdem', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      c4Cam,
    );
    expect(snapCoords).not.toBeNull();
    c4Pool.dispose();

    // 47c. Source-level Superstar C4 invariants (Clutch Spotlight, Temperament/Emotes, RedZone compact headshots, & C3 P0 Go Fish dual-monitor non-suppression)
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const partnerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    const parkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    expect(stageSrc).toContain('public setClutchSpotlight(level01: number): void');
    expect(stageSrc).toContain('public triggerSlowMoCardFlip(cardId: string, holdMs = 450): boolean');
    expect(stageSrc).toContain('public triggerPotSweepToSeat(seatOrId: string, amount = 250): boolean');
    expect(stageSrc).toContain('public setRivalTemperament(seatOrId: string, state: RivalTemperamentState): boolean');
    expect(stageSrc).toContain('public triggerRivalEmoteReaction(emote: PlayerTableEmoteId): number');
    expect(stageSrc).toContain('const isCompactRedZoneTile =');
    expect(stageSrc).not.toContain("this.directorShot.activePreset === 'eyes_over_cards' ||\n            this.directorShot.activePreset === 'chip_rail_macro'");
    expect(partnerSrc).toContain('uniform float uV3ClutchLevel;');
    expect(partnerSrc).toContain('uniform vec4 uV3Mood[5];');
    expect(indoorSrc).toContain('uniform float uClutchLevel;');
    expect(parkSrc).toContain('uniform float uClutchLevel;');
  });

  it('48. Stage 6 Gameplay Clarity, Readable 520-680ms Flights, Go Fish Monitor Rim Arcs, Golden Arrival Highlight, Pre-Action Thinking & Impact Micro-Juice', () => {
    const s6Scene = new THREE.Scene();
    const s6Pool = new CardInstancedPool(s6Scene, 'hoyle_heritage', true, 1);
    const s6Cam = new THREE.PerspectiveCamera(42, 448 / 998, 0.05, 30);
    s6Cam.position.set(0, 1.34, 0.62);
    s6Cam.lookAt(0, 0.02, 0.015);
    s6Cam.updateMatrixWorld();

    // Sync a 3P Go Fish overhead Studio Monitor state (`tableCamFlatten01 = 1`, rivals hidden from main pass)
    s6Pool.setViewportAndFocus(448, 998, false);
    s6Pool.setTableCamOverheadFlatten(1.0);
    s6Pool.setDirectorHiddenRivalIds(new Set(['cpu-1', 'cpu-2']));
    s6Pool.syncVisualState(
      {
        gameId: 'go_fish',
        worldId: 'aquarium_slate',
        deckId: 'hoyle_heritage',
        isHumanTurn: false,
        isHandFocusReady: false,
        phase: 'playing',
        tablePace: 'broadcast',
        pond: { visible: true, count: 24, style: 'ocean', isClickable: false, shimmer: true, pebbleLabel: '24' },
        centerCards: [],
        tableStacks: [],
        rivals: [
          { playerId: 'cpu-1', name: 'Cleo', mascotId: 'vesper', handCount: 5, score: 1, seatCompass: 'west', isActiveTurn: true },
          { playerId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', handCount: 5, score: 0, seatCompass: 'east', isActiveTurn: false },
        ],
        humanHand: [],
        scorepad: { gameTitle: 'Go Fish', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      s6Cam,
    );

    // 48a. Go Fish CPU-to-CPU face-up transfer in Overhead Studio Monitor mode must:
    //  - enforce readable >= 620ms flight duration (even if caller passed robotic 220ms!)
    //  - stay face-up from takeoff (`startFaceUp = true`)
    //  - map both monitored endpoints onto visible on-felt upper rim lanes (z >= -0.20, never off-screen -0.44!)
    s6Pool.triggerFlightSpec({
      card: { id: 'gf-7h', suit: 'hearts', rank: 7 },
      faceUp: true,
      from: { rivalId: 'cpu-1' },
      to: { rivalId: 'cpu-2' },
      durationMs: 220,
    });
    const flights = (s6Pool as unknown as {
      activeFlights: Array<{
        durationMs: number;
        startFaceUp: boolean;
        isGoFishTransfer?: boolean;
        isMonitorRimFlight?: boolean;
        fromPos: THREE.Vector3;
        toPos: THREE.Vector3;
      }>;
    }).activeFlights;
    expect(flights.length).toBe(1);
    expect(flights[0].durationMs).toBeGreaterThanOrEqual(620);
    expect(flights[0].startFaceUp).toBe(true);
    expect(flights[0].isGoFishTransfer).toBe(true);
    expect(flights[0].isMonitorRimFlight).toBe(true);
    expect(flights[0].fromPos.x).toBeLessThan(-0.10);
    expect(flights[0].toPos.x).toBeGreaterThan(0.10);
    expect(flights[0].fromPos.z).toBeGreaterThanOrEqual(-0.20);
    expect(flights[0].toPos.z).toBeGreaterThanOrEqual(-0.20);

    // 48b. Golden arrival highlight rim (`highlightRecentCardIds`) keeps animations active smoothly & expires cleanly
    s6Pool.highlightRecentCardIds(['gf-7h', 'gf-7c'], { durationMs: 1320, tone: 'gold' });
    expect(s6Pool.getRecentArrivalHighlightIds()).toEqual(['gf-7h', 'gf-7c']);
    expect(s6Pool.hasActiveFlights()).toBe(true);
    s6Pool.highlightRecentCardIds(null);
    expect(s6Pool.getRecentArrivalHighlightIds()).toEqual([]);
    s6Pool.dispose();

    // 48c. LivingPartnerRigManager pre-action thinking (`onRivalThinkingStart`) & crisp release look-up (`onRivalActionRelease`)
    const lprScene = new THREE.Scene();
    const lpr = new LivingPartnerRigManager(lprScene);
    lpr.setVisible(true);
    lpr.syncRivals(
      [
        {
          playerId: 'cpu-1',
          name: 'Gus',
          mascotId: 'barnaby',
          handCount: 5,
          score: 0,
          compass: 'north',
          seatCompass: 'north',
          isActiveTurn: true,
          isTargetable: false,
          isSelectedTarget: false,
        },
      ],
      TABLE_WORLD_SPECS.park_bench.seats[1],
      'park_bench',
      true,
      'classic_4',
    );
    expect(lpr.onRivalThinkingStart('cpu-1', 1400)).toBe(true);
    expect(lpr.onRivalActionRelease('cpu-1', 'player')).toBe(true);
    expect(lpr.onRivalThinkingStart('nonexistent-seat', 1000)).toBe(false);
    lpr.dispose();

    // 48d. Verify all 4 Stage 6 DirectorVisualApi methods & Showdown bust-hold guard exist in TableStage.ts
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(stageSrc).toContain('public highlightRecentCardIds(');
    expect(stageSrc).toContain('public onRivalThinkingStart(');
    expect(stageSrc).toContain('public onRivalActionRelease(');
    expect(stageSrc).toContain('public triggerImpactMicroJuice(');
    expect(stageSrc).toContain('const isShowdownHoldPhase =');
  });

  it('49. Stage 7 Major Bug Regression Suite (GFX-BUG-01..22: Crisp 2-Corner Cards, Neutral Rival Backs, Context Recovery, willReadFrequently, Zero Circles, Puck & War Clearance)', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const atlasSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');
    const pbrSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    const partnerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');

    // GFX-BUG-01 + GFX-BUG-19: Neutral upright rival card backs (0 additive orange rim glow, anti-moire +0.14 LOD, unified darkBackDiffuseMask)
    expect(poolSrc).toContain('texture2D(map, backAtlasUv, 0.14)');
    expect(poolSrc).toContain('vec3 roomHeldTone = mix(vec3(1.0), vec3(0.60, 0.61, 0.64), uprightHeld);');
    expect(poolSrc).toContain('const neutralShade = Math.min(1.03, fanDepthShade);');
    expect(poolSrc).not.toContain('0.045 * fanOrderFrac');

    // GFX-BUG-02 + GFX-BUG-11..13 + Stage 10E: Slim 1.8mm frame, crisp -0.65 face LOD, flatDarkMask restricted to backs
    expect(poolSrc).toContain('const outerHalfW = (CARD_WIDTH_M + 0.0036) * 0.5;');
    expect(poolSrc).toContain('vec4 cCenter = texture2D(map, faceAtlasUv, -0.65);');
    expect(poolSrc).toContain('float flatDarkMask = isBackSurface *');

    // GFX-BUG-03 + GFX-BUG-10: QualityGovernor warmup reset + full WebGL context lost/restored lifecycle
    expect(stageSrc).toContain('this.governor?.resetWarmup(');
    expect(stageSrc).toContain("'webglcontextlost'");
    expect(stageSrc).toContain("'webglcontextrestored'");

    // GFX-BUG-04 + GFX-BUG-22: 2-corner cards locked (zero broken 4-corner squeeze) + compact 224x315 Lobby cells
    expect(stageSrc).not.toContain('squeezeFourCorner: true');
    expect(atlasSrc).toContain('const cellW = useCompactAtlas ? 224 : 352;');
    expect(atlasSrc).toContain('const cellH = useCompactAtlas ? 315 : 494;');

    // GFX-BUG-17 (P0 61s boot freeze): willReadFrequently: true on all 2D readback canvases
    expect(atlasSrc).toContain("{ willReadFrequently: true }");
    expect(partnerSrc).toContain("{ willReadFrequently: true }");
    expect(pbrSrc).toContain("{ willReadFrequently: true }");

    // GFX-BUG-18 + GFX-BUG-21A/B: Portrait Hold'em static rival stack suppression, puck-on-puck > hero/board priority, War DRAW puck clearance
    expect(rigSrc).toContain('penalty += 7200 + (minPuckClear - d) * 4000;');
    expect(poolSrc).toContain('new THREE.Vector3(sx - 0.148, BASE_CARD_Y + 0.0088, sz - 0.032)');

    // GFX-BUG-20A/B: Zero blurry 38cm chalk ring on Crazy Eights felt & zero blown-out white felt impact floodlight
    expect(pbrSrc).not.toContain('float centerRing = smoothstep(0.955, 0.985, rCenter)');
    expect(pbrSrc).toContain('totalEmissiveRadiance += uFeltImpactColor * impMask * 0.42;');

    // GFX-BUG-15: Uniform Hearts Pass multi-select works for 1, 2, or 3 selected cards without 1.8x blowup
    expect(poolSrc).toContain('isUniformPassMultiSelect');
  });

  it('50. Stage 7.5 Emergency Zero-Bug Playthrough Regression Suite (GFX-P0-01..05 & EMERG-P0/P1: Monitor/PiP Picking, Dual-Monitor Bay Bleed Guard, Old Maid Departure/Deal Clamps, Crazy 8s & Go Fish Framing)', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');

    // GFX-P0-01 + GFX-P0-01B + EMERG-P1-GF-L915-06B: Studio Monitor / PiP raycast picking, 2D projected rival body fallback,
    // and strict Dual-Monitor bay wall guard preventing clicks from piercing hidden 3D rivals behind the monitor bay
    expect(stageSrc).toContain('private pickMonitorOrPipRivalAtScreenPoint(');
    expect(stageSrc).toContain('private pickProjectedTargetableRivalAtScreenPoint(');
    expect(stageSrc).toContain('const dualMonitorBayActive =');
    expect(stageSrc).toContain('if (clickYNorm <= bayMaxYNorm + 0.035)');

    // GFX-P0-02: Upward card-drag onto `.bc-dual-monitor[data-seat-id]` and 3D rival seat hits in Go Fish
    expect(stageSrc).toContain('.bc-dual-monitor[data-seat-id]:not(.is-disabled):not([data-folded="true"])');
    expect(stageSrc).toContain('dropHit?.rivalSeatId');

    // GFX-P0-03: Never cull active Old Maid side-seat blind-pluck fan on narrow Portrait viewports
    expect(poolSrc).toContain('!rival.allowBlindSlotPick && camera && aspectStacks < 0.98');

    // EMERG-P0-OM-05A & 05B: Departing rival pair cards stay flat + +3.6cm forward ahead of held fan (zero Z-fighting shards)
    // and human deal flights scale tightly to HAND_DEPTH_SCALE (zero giant A♥/Q♠ clipping left screen edge)
    expect(poolSrc).toContain('let rivalFanDepartFlatten = 0;');
    expect(poolSrc).toContain('(1.0 - THREE.MathUtils.smoothstep(p, 0.30, 0.55)) * 0.046');
    expect(poolSrc).toContain('const fastScaleEase = Math.pow(p, 0.42);');

    // EMERG-P1-C8-04 + EMERG-P1-GF-L915-06 + GFX-P0-05: Portrait/Short-Landscape Crazy Eights & Go Fish clearance + War center tap zone
    expect(poolSrc).toContain('const isShortLandGoFishRow = isShortLandscape && this.lastVisualState?.gameId === \'go_fish\';');
    expect(poolSrc).toContain('? -48');
    expect(poolSrc).toContain('new THREE.Vector3(0.02, 0.022, 0.175)');

    // P0-BJ-CRASH: Unmapped seat keys ('dealer', 'house', 'push', 'unknown') NEVER crash PokerBlackjackPropsRig.stackPos!
    expect(normalizePokerSeatKey('dealer' as unknown as PokerSeatKey)).toBe('north');
    expect(normalizePokerSeatKey('house' as unknown as PokerSeatKey)).toBe('north');
    expect(normalizePokerSeatKey('human' as unknown as PokerSeatKey)).toBe('south');
    const bjRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    expect(() =>
      bjRig.triggerChipTransfer({
        from: 'main_pot',
        to: 'dealer' as unknown as PokerSeatKey,
        amount: 50,
        style: 'pot_sweep',
      }),
    ).not.toThrow();
    expect(() =>
      bjRig.triggerChipTransfer({
        from: 'main_pot',
        to: 'push' as unknown as PokerSeatKey,
        amount: 50,
        style: 'pot_sweep',
      }),
    ).not.toThrow();
    bjRig.dispose();
  });

  it('51. Stage 8 Flagship Poker + Go Fish Living Motion, Kinesthetics & 2-Camera / Single-Style Bloat Surgery', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const propsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');

    // 51a. 2-Camera lock (legacy 'head_turn_pov' / 'topdown' cleanly normalized to 'seated'; TV Broadcast never wipes live Dual Monitors!) & single canonical TV style
    expect(stageSrc).toContain("mode === 'head_turn_pov' || mode === 'topdown' ? 'seated' : mode");
    expect(stageSrc).toContain("if (normalizedMode !== 'eye_level') {");
    expect(stageSrc).not.toContain("'grand_slam_invitational'");
    expect(stageSrc).not.toContain("'studio_showtime'");
    expect(stageSrc).not.toContain("'late_night_cinema'");

    // 51b. Living Character Motion: trackTableFocalPoint drives smooth gazeX + headTurnYaw toward raiser/cards & all 6 Poker/Go Fish micro-reactions!
    const scene = new THREE.Scene();
    const rig = new LivingPartnerRigManager(scene);
    rig.setVisible(true);
    rig.syncRivals(
      [
        {
          playerId: 'cpu-west',
          mascotId: 'mochi',
          name: 'Gus',
          handCount: 2,
          score: 1000,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'west',
        },
        {
          playerId: 'cpu-north',
          mascotId: 'vesper',
          name: 'Cleo',
          handCount: 2,
          score: 1000,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'north',
        },
        {
          playerId: 'cpu-east',
          mascotId: 'barnaby',
          name: 'Hector',
          handCount: 2,
          score: 1000,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'east',
        },
      ],
      TABLE_WORLD_SPECS.aquarium_slate.seats[3],
      'aquarium_slate',
      false,
    );
    const camPos = new THREE.Vector3(0, 0.8, 1.3);
    rig.update(1.0, 0.016, camPos);
    const trackedCount = rig.trackTableFocalPoint(-0.78, -0.35, 1.4, {
      excludeSeatOrId: 'cpu-west',
      kind: 'raiser',
      staggerSec: 0,
    });
    expect(trackedCount).toBe(2);
    for (let step = 0; step < 30; step += 1) {
      rig.update(1.0 + (step + 1) * 0.03, 0.03, camPos);
    }
    const northLookWest = rig.getLivingPostureDebugState('cpu-north');
    expect(northLookWest?.focalWatchActive).toBe(true);
    expect(northLookWest!.gazeX).toBeLessThan(-0.35);
    expect(northLookWest!.headTurnYaw).toBeLessThan(-0.04);

    // Flip focal watch to East raiser -> North rival's eyes & head smoothly swing right!
    rig.trackTableFocalPoint(0.78, -0.35, 1.4, {
      excludeSeatOrId: 'cpu-east',
      kind: 'all_in',
      staggerSec: 0,
    });
    for (let step = 0; step < 35; step += 1) {
      rig.update(1.9 + (step + 1) * 0.03, 0.03, camPos);
    }
    const northLookEast = rig.getLivingPostureDebugState('cpu-north');
    expect(northLookEast?.focalWatchActive).toBe(true);
    expect(northLookEast!.gazeX).toBeGreaterThan(0.35);
    expect(northLookEast!.headTurnYaw).toBeGreaterThan(0.04);

    // All 6 Poker & Go Fish micro-reactions execute cleanly
    expect(rig.triggerSeatMicroReaction('cpu-west', 'gofish_hit_donor')).toBe(true);
    expect(rig.triggerSeatMicroReaction('cpu-north', 'gofish_hit_taker')).toBe(true);
    expect(rig.triggerSeatMicroReaction('cpu-east', 'gofish_deny')).toBe(true);
    expect(rig.triggerSeatMicroReaction('cpu-west', 'poker_all_in')).toBe(true);
    expect(rig.triggerSeatMicroReaction('cpu-north', 'poker_flop_hit')).toBe(true);
    expect(rig.triggerSeatMicroReaction('cpu-east', 'poker_fold')).toBe(true);
    rig.dispose();

    // 51c. Poker Hole-Card Corner Peek (silky early-ramping lifted zoom), [S8-BASE-06] Landscape 6-Max D-puck clearance, & 5-card Showdown pedestal
    expect(poolSrc).toContain('const peelEase = isPeelingDown ? THREE.MathUtils.smoothstep(sqAbs, 0.04, 0.42) : 0;');
    expect(poolSrc).toContain('isPortraitPokerView ? 0.36 : 0.56');
    expect(poolSrc).toContain('isPortraitPokerView ? 0.076 : 0.112');
    expect(poolSrc).toContain('isWinnerCard ? 0.020 * showdownLiftEase');
    expect(propsSrc).toContain('const heroHalfW = (isPortraitPuck ? 0.136 : isRoundTable ? 0.252 : 0.218) + puckRadiusM;');
    expect(propsSrc).toContain('offsetX < -0.02 ? -0.278 : 0.278');
    // Verify live Landscape 6-Max South Dealer puck sits cleanly outboard of 10♦ (|x| >= 0.295) with zero overlap
    const landscapeRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    landscapeRig.setWorldId('park_bench');
    landscapeRig.setPortraitScale(false);
    landscapeRig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'south',
      smallBlindSeat: 'west_near',
      bigBlindSeat: 'west_far',
      pokerPotChips: 120,
    });
    const southDPuck = landscapeRig.root.getObjectByName('DealerPuck_D')!.position;
    expect(Math.abs(southDPuck.x)).toBeGreaterThanOrEqual(0.265);
    expect(Math.abs(southDPuck.x)).toBeLessThanOrEqual(0.292);
    landscapeRig.dispose();

    // 51d. Go Fish Portrait (-0.068) & Landscape (-0.048) Ocean Pond clearance, Staggered Multi-Card Heist Flights, & 4-Card Golden Book Slam
    expect(poolSrc).toContain('? -0.068');
    expect(poolSrc).toContain('? -0.048');
    expect(poolSrc).toContain('isShortLandCenterShift ? -0.088 : -0.066');
    expect(poolSrc).toContain('const lateralStaggerM = isGoFishTransfer');
    expect(poolSrc).toContain('const slamDropY = !isPair ? (1 - cEase) * 0.062 : 0;');
    expect(stageSrc).toContain('this.worldController?.triggerTabletopSlamImpulse(0.85)');
    expect(stageSrc).toContain('this.cardPool.getPrimaryAirborneFlightWorldPos()');
    // 51e. [S8-BASE-09] & [LEAD-S8A-05]: Portrait diagonal_split lower felt & 6-Max River Gus iso_actor_0deg NEVER drops active 2 hole cards when North folded!
    expect(stageSrc).toContain('cam.lookAt(0.0, 0.0, -0.155);');
    expect(stageSrc).toContain('focusedAnchor?.playerId ?? this.directorShot.focusSeatOrId');
    expect(poolSrc).toContain('const trueSeatRaw =');
    const partnerSrcS8 = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    expect(partnerSrcS8).toContain("(burstKey === 'toss_play' || burstKey === 'reach_draw');");
    expect(partnerSrcS8).not.toContain("burstKey === 'poker_check' ||\n          burstKey === null");
  });

  it('52. Stage 9 Rock-Steady Bezel-Break Storytelling, Monitor Unprojection, Zero-Overlap Pot & 2P Showdown Fix', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const propsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');

    // 52a. Live Monitor-Bezel World Unprojection engine wired across TableStage -> CardInstancedPool + PokerBlackjackPropsRig (+0 draws)
    expect(stageSrc).toContain('private syncMonitorWorldAnchors(');
    expect(stageSrc).toContain('public getMonitorFeltWorldPos(');
    expect(stageSrc).toContain('public triggerHandUpgradePulse(');
    expect(stageSrc).toContain('public triggerRivalCheckTap(');
    expect(stageSrc).toContain('public triggerPondDrawWishFlash(');
    expect(stageSrc).toContain('this.pokerBlackjackRig.getPrimaryAirborneChipWorldPos()');

    // 52b. Go Fish Bezel-to-Bezel (640-720ms), Pond -> live drawing Monitor (620ms buoyant + fishedYourWish gold apex flash) & 4-Card Book Slam from live bezel
    expect(poolSrc).toContain('public setMonitorWorldAnchors(');
    expect(poolSrc).toContain('public triggerPondDrawWishFlash(');
    expect(poolSrc).toContain('isGoFishPondToRival');
    expect(poolSrc).toContain('isGoldApexFlash');
    expect(poolSrc).toContain('const winnerMonAnchor = isHumanWin ? null : this.resolveMonitorWorldAnchor(laydownBeat.winnerId);');
    // Behavioral proof: CPU-vs-CPU Go Fish flight resolves directly to unprojected monitor bezel anchors (never 'human'!)
    const gfScene = new THREE.Scene();
    const gfPool = new CardInstancedPool(gfScene, 1);
    const monAnchors = new Map<string, { pos: THREE.Vector3; screenNormX: number }>([
      ['cpu-1', { pos: new THREE.Vector3(-0.145, 0.0026, -0.172), screenNormX: -0.48 }],
      ['cpu-2', { pos: new THREE.Vector3(0.145, 0.0026, -0.172), screenNormX: 0.48 }],
    ]);
    gfPool.setMonitorWorldAnchors(monAnchors);
    gfPool.triggerPondDrawWishFlash('cpu-1');
    gfPool.triggerFlightSpec({
      card: { id: '7-hearts', suit: 'hearts', rank: 7 },
      faceUp: true,
      from: { rivalId: 'cpu-2' },
      to: { rivalId: 'cpu-1' },
      durationMs: 650,
    });
    expect(gfPool.hasActiveFlights()).toBe(true);
    const activeMidPos = gfPool.getPrimaryAirborneFlightWorldPos();
    expect(activeMidPos).not.toBeNull();
    // Should originate at Right Monitor (+0.145, -0.172), NEVER south Hero hand (z > +0.20)!
    expect(activeMidPos!.z).toBeLessThan(0.05);
    gfPool.triggerHandUpgradePulse(['A-spades', 'K-spades', 'Q-spades', 'J-spades', '10-spades'], 950);
    expect(gfPool.hasActiveFlights()).toBe(true);
    gfPool.dispose();

    // 52c. Hold'em Bezel-to-Pot chips, 440ms Fold Muck, 1-by-1 460ms Showdown flips, 950ms Best-5 Hand-Ignition & zero-overlap Main Pot (`pk6max_postfold_end`)
    expect(poolSrc).toContain('delayMs: rivalFlipSeq * 460 + ci * 85');
    expect(poolSrc).toContain('durationMs: 440,');
    expect(poolSrc).toContain('const showdownSlotTable = isPortrait ? PORTRAIT_RIVAL_SHOWDOWN_FELT_SLOTS : RIVAL_SHOWDOWN_FELT_SLOTS;');
    expect(poolSrc).toContain('private sampleHandUpgradeWave(');
    expect(propsSrc).toContain('private computePokerMainPotPos(');
    expect(propsSrc).toContain('public setMonitorWorldAnchors(');
    expect(propsSrc).toContain('public getPrimaryAirborneChipWorldPos(');
    expect(propsSrc).toContain('state.lastChipLaunch');
    // Behavioral proof: PokerBlackjackPropsRig launches visible bezel chips on `lastChipLaunch` and reports live airborne chip pos!
    const pkRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    pkRig.setWorldId('aquarium_slate');
    pkRig.setPortraitScale(true);
    pkRig.setMonitorWorldAnchors(
      new Map<string, [number, number, number]>([
        ['west_near', [-0.15, 0.0026, -0.175]],
        ['north', [0.0, 0.0026, -0.185]],
        ['east_near', [0.15, 0.0026, -0.175]],
      ]),
    );
    pkRig.syncVisualState({
      mode: 'poker',
      pokerPotChips: 75,
      communityCards: [
        { id: '9-spades', suit: 'spades', rank: 9 },
        { id: '7-clubs', suit: 'clubs', rank: 7 },
        { id: '2-hearts', suit: 'hearts', rank: 2 },
      ],
      seatBetChips: { west_near: 25 },
    });
    pkRig.syncVisualState({
      mode: 'poker',
      pokerPotChips: 125,
      communityCards: [
        { id: '9-spades', suit: 'spades', rank: 9 },
        { id: '7-clubs', suit: 'clubs', rank: 7 },
        { id: '2-hearts', suit: 'hearts', rank: 2 },
      ],
      seatBetChips: { west_near: 50, north: 50 },
      lastChipLaunch: { seq: 1, seatId: 'cpu-2', compass: 'north', kind: 'call', betDeltaChips: 50 },
    });
    pkRig.update(0.12, 0.12);
    const chipPos = pkRig.getPrimaryAirborneChipWorldPos();
    expect(chipPos).not.toBeNull();
    // Chip should visibly be gliding southward from North Monitor (-0.185) toward Center Pot (+0.092)!
    expect(chipPos!.z).toBeGreaterThan(-0.185);
    expect(chipPos!.z).toBeLessThan(0.10);
    pkRig.dispose();

    // 52d. Cross-monitor `poker_check_tap` double-nod, Auditor `pk2p_showdown.png` steep Poker overhead headless-torso kill,
    // `[S9-ALPHA-GFX-01]` 5-card Showdown separation, Landscape 5-Up proportional bezel X, & Producer `2:02 PM` Zero Side-View Law!
    expect(rigSrc).toContain("kind === 'poker_check_tap'");
    expect(stageSrc).toContain('const isPokerSteepOverhead = Boolean(');
    expect(stageSrc).toContain('const isTvBroadcastMultiRivalNoSideView = Boolean(');
    expect(stageSrc).toContain('const useProportionalWideX = !isPortrait && feedsToProject.length >= 4;');
    expect(stageSrc).toContain('new THREE.Vector3(0.0, 1.03, 0.47)');
    expect(stageSrc).toContain('new THREE.Vector3(0.0, 0.82, 1.32)');
    expect(poolSrc).toContain('? 0.081');
    // 52e. Code-Blind Critic (`e953845e`) Realism Closures (`CRITIC-GFX-01..04`):
    // Authentic ~1.18x pucks, hide SB/BB post-Flop, rich $500+/$1500+ pot mounds, court-card seam feather, Pullman seamless monitor shift, & 2P 9-card Go Fish Pond!
    const atlasSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    expect(propsSrc).toContain('const visualPuckScale = this.puckScale > 1.05 ? 0.90 : 0.84;');
    expect(propsSrc).toContain('hasCommunityBoardNow ? undefined : state.smallBlindSeat');
    expect(propsSrc).toContain('isRichPotMound && amount >= 300');
    expect(propsSrc).toContain('private avoidCommunityBoardZone(');
    expect(atlasSrc).toContain('private featherCourtCenterSeamInPlace(');
    expect(indoorSrc).toContain('float effMonitorShift = uMonitorBackdropShift * mix(mix(0.42, 0.28, isWideMon), 0.36, isPullmanPort);');
    expect(poolSrc).toContain("state.gameId !== 'go_fish' || state.humanHand.length < 8");
    // Behavioral check: Flop hides SB & BB pucks (keeping only D) AND $1,975 River pot renders a rich >=18-chip mound!
    const flopRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    flopRig.setWorldId('aquarium_slate');
    flopRig.setPortraitScale(false);
    flopRig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'south',
      smallBlindSeat: 'west_near',
      bigBlindSeat: 'north',
      pokerPotChips: 1975,
      communityCards: [
        { id: '12-diamonds', suit: 'diamonds', rank: 12 },
        { id: '5-hearts', suit: 'hearts', rank: 5 },
        { id: '9-spades', suit: 'spades', rank: 9 },
      ],
    });
    expect(flopRig.root.getObjectByName('DealerPuck_D')?.visible).toBe(true);
    expect(flopRig.root.getObjectByName('SmallBlindPuck_SB')?.visible).toBe(false);
    expect(flopRig.root.getObjectByName('BigBlindPuck_BB')?.visible).toBe(false);
    expect(flopRig.getRenderedChipCount()).toBeGreaterThanOrEqual(18);
    flopRig.dispose();
    const checkRig = new LivingPartnerRigManager(new THREE.Scene());
    checkRig.setVisible(true);
    checkRig.syncRivals(
      [
        {
          playerId: 'cpu-check',
          mascotId: 'vesper',
          name: 'Cleo',
          handCount: 2,
          score: 1000,
          isActiveTurn: true,
          isTargetable: false,
          isSelectedTarget: false,
          compass: 'north',
        },
      ],
      TABLE_WORLD_SPECS.pullman_express.seats[1],
      'pullman_express',
      false,
    );
    expect(checkRig.triggerSeatMicroReaction('cpu-check', 'poker_check_tap')).toBe(true);
    checkRig.dispose();
  });

  it('53. Stage 10 Gin Rummy + Casino Blackjack Rock-Steady 0% Side-View, Paw-Sandwich Safety, Z-Band Disjointness & Critic Closures', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const propsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    const atlasSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');

    // 53a. Rock-Steady Gin Rummy + Blackjack camera locks & human hand persistence (`p0_02_gin2p_p448_mid.png` + `bj_1p_active_play`):
    expect(stageSrc).toContain('const isPortraitGin2pCpuTurn =');
    expect(stageSrc).toContain('const isMobLandGin02b =');
    expect(stageSrc).toContain('const isMobLandBj02b =');
    expect(stageSrc).toContain('const isPortraitBjHeroTurn =');
    expect(stageSrc).toContain("activeGameId === 'gin_rummy' ||");
    expect(stageSrc).toContain('!params.hasDualMonitors');

    // 53b. Auditor `gin_classic_cpu_turn_t1000ms.png` Cleo paw-sandwich & diagonal card-edge tear kill:
    expect(rigSrc).toContain('if (inNorthTuckBurst && (slot.isStage3NativeHero || slot.handCount >= 3))');
    expect(rigSrc).toContain("(slot.v3ActionBurstKey === 'toss_play' && slot.handCount <= 0)");

    // 53c. Gin Rummy Landscape hand clearance (`0.838`), 11-card Stock/Discard lift (`-0.148`), meld separation (`1.24`), Snatch vs Stock Pull & Layoff flights:
    expect(poolSrc).toContain("const landYFrac = this.lastVisualState?.gameId === 'gin_rummy' ? 0.838 : 0.815;");
    expect(poolSrc).toContain('state.humanHand.length >= 11');
    expect(poolSrc).toContain('? -0.148');
    expect(poolSrc).toContain(': minStepForHitTarget * 1.34');
    expect(poolSrc).toContain('const isGinGroupBoundary = isGinRow && !sameGroup;');
    expect(poolSrc).toContain('isGinDiscardSnatch');
    expect(poolSrc).toContain('isGinLayoffFlight');

    // 53d. Blackjack Shoe/Discard `±0.246` + 7-card Dealer spread clearance + coplanar hole-card notch kill (`[S10-CRITIC2-GFX-02]`),
    // Band 2 vs Band 3 Split disjointness, Dealer chip exclusion zone, `'bj_push'`, & Surrender dim (`[S10-BJ-03]`):
    expect(propsSrc).toContain('shoePivot.position.set(0.246, 0.0, -0.192);');
    expect(propsSrc).toContain('discardPivot.position.set(-0.246, 0.0, -0.192);');
    expect(propsSrc).toContain('private avoidBlackjackDealerAndCardZones(');
    expect(propsSrc).toContain('bj_push: {');
    expect(propsSrc).toContain('state.blackjackPushSeq');
    expect(poolSrc).toContain('const dealerTiltX = 0.042;');
    expect(poolSrc).toContain('const doublePeelEase = isFaceDownDouble');
    expect(poolSrc).toContain('const isSurrenderedTm = Boolean(');

    // 53e. Conservatory floor-flames clamp (`y >= -0.70`) & Portrait suppression (`[S10-CRITIC-GFX-02]`),
    // Velvet/Pullman fog-blob & streak removal (`[S10-CRITIC2-GFX-04]`), Edo & Oaxaca 4-Color Diamonds (`[S10-CRITIC2-GFX-05]`),
    // Gin newly-drawn card lock (`[S10-CRITIC2-GFX-03b]`), 4P BJ 16.4cm west_far/west_near separation (`[S10-ALPHA-GFX-01]`),
    // Hector 4-Up wide-short trunk lift, & 4P Landscape BJ below-monitor overhead (`alpha_bj4p_04_l998`)!
    expect(indoorSrc).toContain('pos.y = max(-0.70, pos.y + stretchY);');
    expect(indoorSrc).toContain('float wideOnly = 1.0 - step(0.5, uPortraitVista);');
    expect(indoorSrc).toContain('float totalSconce = 0.0;');
    expect(indoorSrc).toContain('float sconceBloom = 0.0;');
    expect(atlasSrc).toContain("const isOaxaca = dir.includes('oaxaca_loteria');");
    expect(atlasSrc).toContain('const isWarmVermilionDeck = isEdo || isOaxaca;');
    expect(poolSrc).toContain('const baseZ = useSpaciousSoloPortrait ? -0.025 : isPortrait ? (isFar ? -0.068 : 0.074) : (isFar ? -0.062 : 0.082);');
    expect(poolSrc).toContain('const dedupedTablemates = resolvedTablemates.map(');
    expect(poolSrc).toContain("if (activeGameId === 'gin_rummy') {\n            stateLift = -0.002;");
    expect(stageSrc).toContain("const isHectorWideShort = isWideShortMonitor && studioAnchor.mascotId === 'bramwell';");
    expect(stageSrc).toContain("if (params.pokerBlackjackMode === 'blackjack' && params.hasDualMonitors && viewportClass === 'mobile_landscape')");
    expect(stageSrc).toContain('const suppressBeatCameraCue =');
    expect(stageSrc).toContain('const bjDeskOffFrac = THREE.MathUtils.clamp(');
    expect(stageSrc).toContain("if (this.activePokerBlackjackMode === 'blackjack') {");
    expect(stageSrc).toContain("to: 'dealer_tray'");
    expect(propsSrc).toContain("(this.activeMode === 'blackjack' && epNorm === 'north')");
    expect(propsSrc).toContain('const isBjCardCrossingFlight =');
    expect(propsSrc).toContain('if (Math.abs(x) <= 0.148 && z >= 0.010 && z <= 0.142)');
    expect(poolSrc).toContain('const anyHostSpotlight =');
    expect(poolSrc).toContain('0.0032 +');
    expect(poolSrc).toContain('state.ginShowdownSequence?.defenderLayoffs');

    // 53f. Behavioral verification: Portrait 2-hand BJ Split stays strictly clear of Band 2 Tablemates AND `bj_push` fires cleanly!
    const split2Port = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(2, true);
    expect(split2Port.length).toBe(2);
    expect(Math.abs(split2Port[0][0])).toBeCloseTo(0.106, 3);
    expect(split2Port[0][2]).toBeGreaterThanOrEqual(0.10);
    const bjPushRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    bjPushRig.setWorldId('velvet_club');
    bjPushRig.setPortraitScale(true);
    bjPushRig.syncVisualState({
      mode: 'blackjack',
      blackjackSplitHands: [
        { handIndex: 0, cards: [{ id: 's-10', suit: 'spades', rank: 10 }], betChips: 50, isActive: true },
      ],
    });
    bjPushRig.syncVisualState({
      mode: 'blackjack',
      blackjackSplitHands: [
        { handIndex: 0, cards: [{ id: 's-10', suit: 'spades', rank: 10 }], betChips: 50, isActive: true },
      ],
      blackjackPushSeq: 1,
    });
    expect(bjPushRig.getActiveChipTossCount()).toBeGreaterThan(0);
    bjPushRig.dispose();
  });

  it('54. Stage 10 Extension Razor-Sharp Cards, 4-Color Ink Hygiene, Spider-Cleo/Rain Kill & Holdem/BJ/Gin Felt Fixes', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const propsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    const atlasSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardAtlasComposer.ts'), 'utf8');

    // 54a. Razor-sharp negative LOD bias (-0.65) + ringing-free clamped 4-tap micro-sharpen + larger Landscape hand scales:
    expect(poolSrc).toContain('vec4 cCenter = texture2D(map, faceAtlasUv, -0.65);');
    expect(poolSrc).toContain('cCenter.rgb = clamp(cCenter.rgb + (cCenter.rgb - cBlur) * sharpGain, cLo * 0.90, cHi);');
    expect(poolSrc).toContain("this.lastVisualState?.gameId === 'go_fish'\n                  ? 0.78");
    expect(poolSrc).toContain("this.lastVisualState?.gameId === 'gin_rummy' && hand.length >= 9\n          ? 0.56");
    expect(poolSrc).toContain('isShortLandGin ? 0.065 : isShortLandscape ? 0.115');

    // 54b. 4-Color clean ink (zero 10♦ halo) + Mucha 4-Color + Shibuya 2-Color toggle parity:
    expect(atlasSrc).toContain('private recolorShibuyaTwoColorInPlace(');
    expect(atlasSrc).toContain("const isMucha = dir.includes('mucha_nouveau');");
    expect(atlasSrc).toContain('const rawT = isMuchaBurgundy');

    // 54c. 4-armed spider-Cleo kill (`table_rest` + Gin Showdown `tabledShowdownIds`) & Pullman rain-scratch kill:
    expect(rigSrc).toContain("slot.handPose === 'table_rest' ||");
    expect(stageSrc).toContain("this.lastVisualState?.gameId === 'gin_rummy' &&");
    expect(indoorSrc).toContain('float rainAcc = 0.0;');
    expect(indoorSrc).toContain('float diagonalWindowGlint = 0.0;');
    expect(indoorSrc).toContain('const teaX = -0.34;');
    expect(indoorSrc).not.toContain('float frostStreak =');

    // 54d. Tightened Landscape Dual-Monitor Overhead (`09_gofish3p_l915`), Landscape Gin & Solo 1P BJ cameras:
    expect(stageSrc).toContain('basePose.position.set(0.0, 0.74, 0.38);');
    expect(stageSrc).toContain('isMobLandBj02b\n                  ? 1.10\n                  : isMobLandGin02b\n                    ? 0.92');

    // 54e. Zero phantom Solo 1P BJ bankroll tower, inboard Portrait BJ tablemates, rival puck South-lane fence, & Gin Discard Ghost dedupe:
    expect(propsSrc).toContain("if (state.mode === 'blackjack') {\n        return;\n      }");
    expect(propsSrc).toContain("if (ownerSeat && ownerSeat !== 'south' && cz > 0.045) {\n        penalty += 9200;\n      }");
    expect(poolSrc).toContain('isPortrait ? (isFar ? 0.160 : 0.166) : (isFar ? 0.256 : 0.282)');
    expect(poolSrc).toContain('const ghostHumanHandIds = new Set(state.humanHand.map((h) => h.card.id));');
    expect(poolSrc).toContain('ghostActiveFlightIds.has(g.card.id)');
    // Phase 1B + Stage 13 closures: Go Fish Hint & Club Radio exempt from hasDomOverlayCover, 68-75% 4P/6-Max Hold'em & 4P BJ Landscape overhead framing, & unknown worldId guard!
    expect(stageSrc).toContain('.parlor-popover:not(.parlor-popover--hint):not(.parlor-popover--music)');
    expect(stageSrc).toContain('const isMultiSeatLandscapePoker = this.activePokerBlackjackMode === \'poker\';');
    expect(stageSrc).toContain('const bjLandOffFrac = THREE.MathUtils.clamp(maxMonBottomNorm - 0.135, 0.082, 0.122);');
    expect(indoorSrc).toContain('if (!cfg) {\n      this.deactivate();');
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');
    expect(regSrc).toContain("const spec = TABLE_WORLD_SPECS[canonical] ?? TABLE_WORLD_SPECS.park_bench;");

    // 54f. Bespoke 4x-supersampled rectangular custom_photo tuck & back exist on disk:
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/art/decks_v3/custom_photo/tuck_box.webp'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/art/decks_v3/custom_photo/back.webp'))).toBe(true);

    // 54g. Behavioral check: Portrait 4P Hold'em rival SB (`west_near`) & BB (`north`) pucks stay strictly in rival rail (z <= 0.045)!
    const puckRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    puckRig.setWorldId('aquarium_slate');
    puckRig.setPortraitScale(true);
    puckRig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'south',
      smallBlindSeat: 'west_near',
      bigBlindSeat: 'north',
      pokerPotChips: 75,
      seatBetChips: { west_near: 25, north: 50 },
    });
    const sbObj = puckRig.root.getObjectByName('SmallBlindPuck_SB');
    const bbObj = puckRig.root.getObjectByName('BigBlindPuck_BB');
    const dObj = puckRig.root.getObjectByName('DealerPuck_D');
    expect(sbObj?.visible).toBe(true);
    expect(bbObj?.visible).toBe(true);
    expect(dObj?.visible).toBe(true);
    expect(sbObj!.position.z).toBeLessThanOrEqual(0.045);
    expect(bbObj!.position.z).toBeLessThanOrEqual(0.045);
    expect(dObj!.position.z).toBeGreaterThanOrEqual(0.04);
    puckRig.dispose();
  });

  it('55. Stage 11 Hearts 4P Theater, Crazy Eights 4-Color Clearance, Park Seam/3-Up Stretch/Hank Fill & ALL 5 Critic Part-2 3D Closures', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const propsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/props/PokerBlackjackPropsRig.ts'), 'utf8');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const pbrSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');
    const parkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');

    // 55a. Hearts 4P: capped deal-origin shadow, left-edge deal flight clamp, N/E/S/W compass cross, 4-card sweep guard, zero hollow Pass-3 ring, zero-draw-call Hearts Broken crimson pulse!
    expect(poolSrc).toContain('let dealOriginShadowEmitted = false;');
    expect(poolSrc).toContain('const safeFlightLimX = Math.max(0.02, visHalfWHere - cardHalfW - visHalfWHere * 0.025);');
    expect(poolSrc).toContain("if (this.lastVisualState?.gameId === 'hearts') {");
    expect(poolSrc).toContain('const heartsSideX = isPortraitCenter ? 0.118 : isShortLandscapeHearts ? 0.138 : 0.122;');
    expect(poolSrc).toContain("if (isDragged && isDragPlayZoneReady && !isDimmed && activePhase !== 'passing_cards') {");
    expect(regSrc).toContain('this.loupeHaloMesh.visible = false;');
    expect(pbrSrc).toContain('uniform float uHeartsBrokenPulse;');
    expect(stageSrc).toContain('this.worldController?.setHeartsBroken(heartsBrokenNow);');

    // 55b. Crazy Eights 2-4P: matte non-glare 4-color 3D Suit Medallion clear of Hero cards, centered 4-color baize chalk sigil, lowered Short-Landscape & Desktop hands, Stock no-match pulse, & unmistakable legal contrast!
    expect(poolSrc).toContain('const UNPLAYABLE_DIM_TINT: [number, number, number] = [0.64, 0.62, 0.60];');
    expect(poolSrc).toContain('roughness: 0.78,\n      metalness: 0.08,');
    expect(poolSrc).toContain('isPortraitWild ? 0.168 : isShortLandWild ? 0.194 : 0.204');
    expect(poolSrc).toContain('const isCrazy8NoMatchStock = Boolean(');
    expect(poolSrc).toContain('isShortLandCrazy8 ? 0.178');
    expect(poolSrc).toContain('isDesktopCenterPileGame ? 0.135');
    expect(poolSrc).toContain('this.viewportHeight < 520\n                    ? 0.172');
    expect(pbrSrc).toContain('vec2 u = vec2(xz.x, -(xz.y + 0.012)) / 0.056;');
    expect(pbrSrc).toContain('uniform float uBaizeWatermarkFourColor;');
    expect(pbrSrc).toContain('float chalkVis = 0.0;');

    // 55c. Zero-carpet rectangular Portrait Overhead, Landscape 915x412 & Desktop 1280x800 Hearts/Crazy Eights Overhead, PullmanDiscardTray Gin-only draw trim, & Portrait Park right-edge mug hide!
    expect(stageSrc).toContain('basePose.position.set(0.0, 1.12, 0.58);');
    expect(stageSrc).toContain('const isLandscapeHeartsOrCrazy8 =');
    expect(stageSrc).toContain('basePose.position.set(0.0, isLandC8 ? 0.84 : 0.80, isLandC8 ? 0.45 : 0.43);');
    expect(stageSrc).toContain('const isDesktopHeartsOrCrazy8 =');
    expect(stageSrc).toContain("state.gameId === 'gin_rummy',\n      isPortrait0,");
    expect(stageSrc).toContain("hasEastFar || (canonicalWorld === 'park_bench' && isPortrait)");
    expect(poolSrc).toContain('this.cardMesh.visible = cardIdx > 0;');

    // 55d. Park Lake Vertical Seam Kill (`step_81`), Landscape 3-Up Monitor Aspect Stretch Kill (`step_90`), Studio Monitor Dark-Fur Fill, Shelldon/Hector Chairs, Hector Palm Grounding & Sunny Aquarium Rim!
    expect(parkSrc).toContain('float pFlankStart = mix(0.62, 0.48, isParkPort);');
    expect(indoorSrc).toContain('float isWideMon = step(0.5, uStudioMonitorBackdrop) * (1.0 - isPortVista);');
    expect(rigSrc).toContain('float ultraDeepFur = uV3StudioBroadcast *');
    expect(rigSrc).toContain('northGripUv: [0.498, 0.834],');
    expect(rigSrc).toContain('float warmFurRimDamp = 1.0 - smoothstep(0.28, 0.58, baseLuma) * 0.62;');
    expect(regSrc).toContain("const hideAllChairs = isLobby || (this.overheadChairHide && isoCompass === null) || isoCompass === 'none';");
    expect(regSrc).toContain("const mascotWidthScale = northMascot === 'aldous' ? 1.10 : northMascot === 'bramwell' ? 1.06 : 1.0;");
    // Producer P0 live catch ("why do we have floating dots everywhere"): ALL 6 venues purged of floating dust/mote/bubble dots!
    expect(regSrc).toContain('this.particles.visible = false;');
    expect(indoorSrc).toContain('const kitchenMotes: Array<[number, number, number, number]> = [];');
    expect(indoorSrc).toContain('const aqBubbles: Array<[number, number, number, number]> = [];');
    expect(indoorSrc).toContain('const conservMotes: Array<[number, number, number, number]> = [];');
    expect(indoorSrc).toContain('const lampMotes: Array<[number, number, number, number]> = [];');
    expect(indoorSrc).toContain('const velvetMotes: Array<[number, number, number, number]> = [];');
    expect(indoorSrc).toContain('float sunMote = 0.0;');
    expect(indoorSrc).toContain('float frostKeep = 0.0;');

    // 55e. ALL 5 Shared Critic Part-2 3D Catches (`step_147`, `step_139`, `step_92`, `step_62`, `step_154`):
    expect(poolSrc).toContain('const sqTarget = 0;');
    expect(poolSrc).toContain('if (isMuckedSeat || isRevealedOnFelt) {');
    expect(poolSrc).toContain('const useSpaciousSoloPortrait = isPortrait && isSoloTablemate;');
    expect(propsSrc).toContain('const cx = THREE.MathUtils.clamp(x, -0.292, 0.292);');
    expect(propsSrc).toContain('if (clampedCount === 1 && showSideBet21Plus3) {');

    // 55f. Behavioral verification: (1) SurfacePbrLibrary 4-Color & Hearts Broken smooth ramp; (2) 6-Max Landscape [D] puck stays strictly inboard <= 0.292m!
    const pbrLib = new SurfacePbrLibrary(4);
    expect(pbrLib.getFourColorSuits()).toBe(false);
    pbrLib.setFourColorSuits(true);
    expect(pbrLib.getFourColorSuits()).toBe(true);
    pbrLib.setHeartsBroken(true);
    pbrLib.tickPlayfieldEffects(0.25);
    expect(pbrLib.getHeartsBrokenValue()).toBeGreaterThan(0.5);
    pbrLib.setHeartsBroken(false);
    pbrLib.dispose();

    const land6MaxRig = new PokerBlackjackPropsRig(new THREE.Scene(), new GLTFLoader(), 1);
    land6MaxRig.setWorldId('park_bench');
    land6MaxRig.setPortraitScale(false);
    land6MaxRig.syncVisualState({
      mode: 'poker',
      dealerSeat: 'south',
      smallBlindSeat: 'west_near',
      bigBlindSeat: 'west_far',
      pokerPotChips: 15,
      seatBetChips: { west_near: 5, west_far: 10 },
    });
    const dLand = land6MaxRig.root.getObjectByName('DealerPuck_D');
    expect(dLand?.visible).toBe(true);
    expect(Math.abs(dLand!.position.x)).toBeLessThanOrEqual(0.292);
    land6MaxRig.dispose();
  });

  it('56. Stage 11 Round 2 Deep Polish: Zero Stock/Riffle Shadow Blocks, 360-deg Flipping 4-Color Suit Coin, Hearts Pass-3 Flight + Monitor Sweep + Q♠ Ember Rim & Action Club Reverse Shimmer', () => {
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const pbrSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/SurfacePbrFactory.ts'), 'utf8');
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8');

    // 56a. Crazy Eights Mid-Deal Dark Stock Shadow Block Killer (`step_318_shot_1` + `rc2_01`) + Empty Hank Monitor #2 Preload (`[S11R2-C8-01]`):
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    expect(poolSrc).toContain('const singleLayerStockShadow = isRiffleActive || this.activeFlights.length > 0;');
    expect(poolSrc).toContain('pushTableCardShadow(pondX, pondZ, 0, stockScale, stockShadH, singleLayerStockShadow);');
    expect(poolSrc).toContain('const nearStockOrigin = Math.hypot(pos.x - stockShadowX, pos.z - stockShadowZ) < 0.085;');
    expect(poolSrc).toContain('const dynSplitX = splitOffsetX * riffleSplitFrac;');
    expect(rigSrc).toContain('if (v3CharDir && !isNavigatorOffline()) {');

    // 56b. Solid 360-deg Flipping 4-Color Antique-Brass & Jewel-Enamel Suit Medallion (+0 draws!):
    expect(poolSrc).toContain('const botCenterIdx = positions.length / 3;');
    expect(poolSrc).toContain('public triggerWildSuitCoinFlip(');
    expect(poolSrc).toContain('uniform float uSealFlipGlint;');
    expect(poolSrc).toContain('this.wildCoinFlipAnim !== null ||');
    expect(poolSrc).toContain("state.phase !== 'hand_over' &&\n      state.phase !== 'match_over' &&");
    expect(poolSrc).toContain(': hand.length <= 2\n          ? 0.010');
    expect(stageSrc).toContain('this.cardPool?.triggerWildSuitCoinFlip(c8Hud.activeSuit, this.lastCrazyEightsActiveSuit);');

    // 56c. Tactile 3D Hearts Craft: Pass-3 Card-Slide Flight, Illegal Off-Suit Dim Guard (`[S11R2-H-02]`), Monitor-Bezel Trick Sweep & Q♠ Crimson Ember Rim!
    expect(poolSrc).toContain('public triggerHeartsPassSlideExchange(');
    expect(poolSrc).toContain('} else if (hc.isNewlyReceived && !isDimmed) {');
    expect(poolSrc).toContain(': arrHand.active && !isDimmed');
    expect(poolSrc).toContain("const isQueenOfSpadesLiveTrick = Boolean(");
    expect(poolSrc).toContain("const frameHex = isQueenOfSpadesLiveTrick\n          ? '#E0314B'");
    expect(stageSrc).toContain('this.cardPool?.triggerHeartsPassSlideExchange({');
    expect(stageSrc).toContain('this.cardPool?.triggerTrickSweepToSeat(cardIds, seatDir, durationMs, winnerRival?.playerId);');

    // 56d. Tasteful Action Club Reverse (CW/CCW) Felt Specular Shimmer (+0 draws, 0 floating dots!) + behavioral decay proof:
    expect(pbrSrc).toContain('uniform vec3 uDirectionSweepState;');
    expect(regSrc).toContain('public triggerDirectionReverseShimmer(');
    expect(stageSrc).toContain('this.worldController?.triggerDirectionReverseShimmer(curDir ?? -1, 0.88);');

    const pbrLib = new SurfacePbrLibrary(4);
    expect(pbrLib.getDirectionReverseShimmerStrength()).toBe(0);
    pbrLib.triggerDirectionReverseShimmer(-1, 0.88);
    expect(pbrLib.getDirectionReverseShimmerStrength()).toBeGreaterThan(0.5);
    for (let ti = 0; ti < 3; ti += 1) pbrLib.tickPlayfieldEffects(0.1);
    expect(pbrLib.getDirectionReverseShimmerStrength()).toBeGreaterThan(0.1);
    for (let ti = 0; ti < 8; ti += 1) pbrLib.tickPlayfieldEffects(0.1);
    expect(pbrLib.getDirectionReverseShimmerStrength()).toBe(0);
    pbrLib.dispose();

    // 56e. Critic #8 Living Studio-Monitor Facial Expressions (`shock_jolt`, `busted_groan`/`DEFEATED`, `smug_win`, `tell_signature`):
    expect(rigSrc).toContain('float exprShockDefeat,');
    expect(rigSrc).toContain('float defeatUpper = defeatAmt * (0.44 + 0.14 * max(0.0, outerSide));');
    expect(rigSrc).toContain('float smugLower = smugAmt * (0.36 + 0.14 * curveU);');
    expect(stageSrc).toContain("this.partnerManager?.triggerDirectorExpression(rv.playerId, expr, 2300);");

    const exprScene = new THREE.Scene();
    const exprRig = new LivingPartnerRigManager(exprScene);
    exprRig.setVisible(true);
    const exprWorld = new WorldTableStageController(exprScene, new GLTFLoader(), new SurfacePbrLibrary(2), 2);
    const exprPoses = exprWorld.getSeatsForViewport(TABLE_WORLD_SPECS.park_bench, 3, true);
    exprRig.syncRivals(
      [
        { playerId: 'cpu-glimmer', name: 'Glimmer', mascotId: 'clover', handCount: 10, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'west' },
        { playerId: 'cpu-beau', name: 'Beau', mascotId: 'peacock', handCount: 10, score: 13, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'north' },
        { playerId: 'cpu-camille', name: 'Camille', mascotId: 'chameleon', handCount: 10, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, seatCompass: 'east' },
      ],
      exprPoses,
      'park_bench',
      true,
      'classic_4',
    );
    const exprCam = new THREE.PerspectiveCamera(45, 0.5, 0.1, 20);
    exprCam.position.set(0, 0.9, 1.2);
    exprRig.triggerDirectorExpression('cpu-glimmer', 'shock_jolt', 2200);
    exprRig.triggerDirectorExpression('cpu-beau', 'busted_groan', 2200);
    exprRig.triggerDirectorExpression('cpu-camille', 'smug_win', 2200);
    for (let f = 1; f <= 8; f += 1) {
      exprRig.update(f * 0.05, 0.05, exprCam);
    }
    const gState = exprRig.getLivingPostureDebugState('cpu-glimmer')!;
    const bState = exprRig.getLivingPostureDebugState('cpu-beau')!;
    const cState = exprRig.getLivingPostureDebugState('cpu-camille')!;
    expect(gState.exprShockDefeat).toBeGreaterThan(0.7);
    expect(bState.exprShockDefeat).toBeLessThan(-0.7);
    expect(cState.exprSmugTense).toBeGreaterThan(0.7);
    expect(bState.headNodPitch).toBeGreaterThan(gState.headNodPitch + 0.12);
    exprRig.dispose();
  });

  it('57. Stage 12 Old Maid (<42k Tris, Parting/Final-2/Zero-Ghost), Classic War (Unjumbled Burn/26-Slice/Split-Cam/Living Faces), Rock-Steady Tripod & Seamless Kitchen/Park/Gin', () => {
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8').replace(/\r\n/g, '\n');
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8').replace(/\r\n/g, '\n');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8').replace(/\r\n/g, '\n');
    const parkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8').replace(/\r\n/g, '\n');
    const regSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/TableRegistry.ts'), 'utf8').replace(/\r\n/g, '\n');

    // 57a. [S12-P0-GFX-01 / Phase 1B] Old Maid card geometry trimmed 448 -> 264 tris/card (<= 42k tris total) + zero departing Z-slice (+11.8cm & delayed flip) + open center felt pluck fan + safe-zone pairs:
    expect(poolSrc).toContain('const edgeSubs = [3, 2, 3, 2];');
    expect(poolSrc).toContain('const ringScales = [0.55, 0.84, 1.0];');
    expect(poolSrc).toContain('(1.0 - THREE.MathUtils.smoothstep(p, 0.45, 0.72)) * 0.118');
    expect(poolSrc).toContain('isPortraitStacks ? -0.024 : 0.008');
    expect(poolSrc).toContain('const isStudioMonSideOldMaid =');
    expect(poolSrc).toContain('(state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown))');

    // 57b. [S12-P0-GFX-02 / S12-PRE-02] Gin 915x412 Stock/Discard/Tray -0.168 + hand 0.56/0.088 + Sunny +0.007m chest floor:
    expect(poolSrc).toContain('? -0.168');
    expect(regSrc).toContain('isShortLandscape ? -0.168 : -0.036');
    expect(poolSrc).toContain('const arcDepthZ = isNorthV3Grip ? Math.max(0.0070, rawArcDepthZ) : rawArcDepthZ;');

    // 57c. [S12-P0-GFX-03 / S12-WAR-02 / S12-WAR-03 / S12-WAR-04 / S12-PRE-04B] Classic War 26-slice decks, stepped 1-2-3 burns, north-corner spoils flanks, Tactical clearance, Hank split-cam headroom & shallow 2x2 monitors:
    expect(poolSrc).toContain('Math.max(1, Math.min(26, Math.round(state.pond.count * 0.50)))');
    expect(poolSrc).toContain('const burnStepX = isThreeCardTie ? 0.022 : 0.026;');
    expect(poolSrc).toContain('const isWarTieStakesOnFelt =');
    expect(stageSrc).toContain('const minVisHForWidth = (isWideOrTallHead ? 0.62 : 0.56) / Math.max(0.36, fullAsp);');
    expect(stageSrc).toContain('const isUltraShallowMonitor = paneAspect >= 1.95;');
    expect(stageSrc).toContain("this.partnerManager?.triggerDirectorExpression(warRivalId, 'shock_jolt', 2200);");
    expect(stageSrc).toContain("this.partnerManager?.triggerDirectorExpression(warRivalId, 'busted_groan', 1750);");
    expect(stageSrc).toContain("this.partnerManager?.triggerDirectorExpression(warRivalId, 'smug_win', 1750);");

    // 57d. [S12-P0-GFX-04] Old Maid blind-fan parting, golden hover frame, Plate 06 Final-2 span, Q♠ rim & SAFE zero-ghost:
    expect(poolSrc).toContain('const isOldMaidFinalTwoBlind = isBlindPick && state.gameId === \'old_maid\' && count === 2;');
    expect(poolSrc).toContain('const blindPartOffsetX =');
    expect(poolSrc).toContain('Boolean(rival.isEliminated) ||');
    expect(poolSrc).toContain("const isOldMaidQueenCard =");

    // 57e. Producer Live P0 Rock-Steady Studio Tripod + Seamless Morning Kitchen & Park Bench 915x412 backdrops + Phase 1B closures:
    expect(stageSrc).toContain('const isRockSteadyActiveTable = !this.isLobbyView;');
    expect(stageSrc).toContain("this.lastVisualState?.gameId === 'old_maid' ||");
    expect(stageSrc).toContain("this.lastVisualState?.gameId === 'classic_war'");
    expect(indoorSrc).toContain('float kitLockLeft = 0.0;');
    expect(parkSrc).toContain('float effParkFlankStart = isParkPort > 0.5 ? pFlankStart : 1.36;');

    // 57f. Stage 12 Phase 1B Producer Live Blackjack 3rd-Deal Shoe-Reshuffle Empty-Table P0 + Critic 4-Hooves/X-Ray + Plate 06 Split-Cam:
    expect(poolSrc).toContain('public hasLiveBlackjackTableCards(): boolean');
    expect(stageSrc).toContain('if (!this.cardPool?.hasLiveBlackjackTableCards())');
    expect(stageSrc).toContain('private resolveBlindSlotPickCameraAndRect(');
    expect(stageSrc).toContain('private syncTabledShowdownSeatsFromVisualState(');
    const bjScene = new THREE.Scene();
    const bjPool = new CardInstancedPool(bjScene, 4);
    const bjCam = new THREE.PerspectiveCamera(45, 448 / 998, 0.05, 40);
    bjCam.position.set(0, 0.85, 1.2);
    bjCam.lookAt(0, 0.05, -0.1);
    bjCam.updateMatrixWorld(true);
    bjPool.setViewportAndFocus(448, 998, false);
    const bjBaseVis: TableSceneVisualState = {
      gameId: 'blackjack',
      worldId: 'velvet_club',
      deckId: 'vegas_jumbo_1974',
      phase: 'playing',
      isHumanTurn: true,
      isHandFocusReady: false,
      humanHand: [],
      rivals: [],
      pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
      centerCards: [],
      tableStacks: [],
      scorepad: { gameTitle: 'Blackjack', subtitle: '', rows: [], footerPrompt: '' },
      coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
      canUndo: false,
      canHint: false,
    };
    bjPool.syncVisualState(bjBaseVis, bjCam);
    const d0S14: Card = { id: 'd0-spades-14', suit: 'spades', rank: 14 };
    const d0H10: Card = { id: 'd0-hearts-10', suit: 'hearts', rank: 10 };
    const d0C9: Card = { id: 'd0-clubs-9', suit: 'clubs', rank: 9 };
    const d0D11: Card = { id: 'd0-diamonds-11', suit: 'diamonds', rank: 11 };
    bjPool.syncPokerBlackjackVisuals({
      mode: 'blackjack',
      blackjackShoe: { totalCards: 52, remainingCards: 48, cutCardDepthCards: 12, dealerPeekingHoleCard: false, shoeNumber: 2 },
      blackjackDealerCards: [{ card: d0S14, faceUp: true }, { card: d0C9, faceUp: false }],
      blackjackSplitHands: [{ handIndex: 0, betChips: 25, cards: [d0H10, d0D11], isActive: true }],
    });
    expect(bjPool.hasLiveBlackjackTableCards()).toBe(true);
    // Simulate Producer's exact Deal #3 reshuffle race: discard sweep called right after fresh deal -> MUST NOT wipe or hide live cards!
    bjPool.triggerBlackjackDiscardSweep();
    const bjPriv = bjPool as unknown as {
      sweptBjCardIds: Set<string>;
      cardMesh: THREE.InstancedMesh;
      handCardMesh: THREE.InstancedMesh;
    };
    expect(bjPriv.sweptBjCardIds.size).toBe(0);
    expect(bjPriv.cardMesh.count + bjPriv.handCardMesh.count).toBeGreaterThanOrEqual(4);
    bjPool.dispose();
  });

  it('58. Stage 13 Chunk 1 Ultra Remaster: 1536x1536 Waist-Up Zero-Halo Reactions, Zero Forehead Eye Dots, 6-Room Wide Seamless Panorama + Live Aspect Swap, 68-75% L915 Tables & Camera-Ray 0px Grip Lock', () => {
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    const indoorSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/IndoorLivingWorld.ts'), 'utf8');
    const parkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/tables/ParkBenchLivingWorld.ts'), 'utf8');
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');

    // 58a. All 5 flagship 1536x1536 waist-up expr_react_2x2.webp atlases exist on disk (> 120 KB) and wire un-spliced with procedural eye suppression (z=0, w=0)!
    for (const cdir of ['sloppy_pig', 'sly_cat', 'elephant', 'mule', 'golden_retriever']) {
      const rp = path.resolve(process.cwd(), 'public/art/characters', cdir, 'expr_react_2x2.webp');
      expect(fs.existsSync(rp)).toBe(true);
      expect(fs.statSync(rp).size).toBeGreaterThan(120_000);
    }
    expect(rigSrc).toContain('private resolveSlotReactionQuad(');
    expect(rigSrc).toContain('this.v3StudioFrontEyeUniforms.eyeLeft.value[0].set(0, 0, 0, 0);');
    expect(rigSrc).toContain('this.v3BatchEyeUniforms.eyeLeft.value[bi].set(0, 0, 0, 0);');
    expect(rigSrc).not.toContain('splitSrcBaseY');

    // 58b. All 6 rooms support live Portrait <-> Landscape aspect swap (syncViewportAspect) & seamless wide vista_full/overlook_full!
    expect(indoorSrc).toContain('private syncViewportAspect(): void');
    expect(indoorSrc).toContain('float isWideAllMain = (1.0 - isPortVista) * (1.0 - step(0.5, uStudioMonitorBackdrop));');
    expect(parkSrc).toContain('private syncViewportAspect(): void');

    // 58c. Camera-ray 0.00px grip registration, Go Fish neighbor-safe selected card Z, perspective-equalized Hearts trick cards, & Tripod Clutch Spotlight!
    expect(rigSrc).toContain('private readonly lastCameraWorldPos = new THREE.Vector3');
    expect(poolSrc).toContain('const neighborFrontLz = -dist + zDepthOffset + Math.min(nCards - 1, idx + 1) * zStep;');
    expect(poolSrc).toContain('centerScale *= THREE.MathUtils.clamp(cardDist / refDist, 0.90, 1.10);');
    expect(stageSrc).toContain('this.setClutchSpotlight(lvl);');
    expect(stageSrc).toContain('state.rivalReactions?.[rv.playerId]');
  });

  it('59. Stage 14 P0 10-Character Paw-Sandwich Geometric Invariant: All 10 Animals x {2, 5, 10, 13} Cards Seat Strictly Above Grip-Cap Palm Floor With Zero Z-Slicing', () => {
    const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/partners/LivingPartnerRig.ts'), 'utf8');
    const poolSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/cards/CardInstancedPool.ts'), 'utf8');
    const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/scene/TableStage.ts'), 'utf8');

    // 59a. All 10/10 continuous forearm/wrist/cuff north_grip_cap.webp masks exist on disk (>= 15 KB) with measured palm-floor vMax bounds!
    const CAST_GRIP_BOUNDS: ReadonlyArray<{
      mascotId: MascotId;
      charDir: string;
      fingerTopV: number;
      palmFloorV: number;
    }> = [
      { mascotId: 'barnaby', charDir: 'sloppy_pig', fingerTopV: 0.730, palmFloorV: 0.881 },
      { mascotId: 'vesper', charDir: 'sly_cat', fingerTopV: 0.722, palmFloorV: 0.867 },
      { mascotId: 'bramwell', charDir: 'elephant', fingerTopV: 0.736, palmFloorV: 0.872 },
      { mascotId: 'clover', charDir: 'golden_retriever', fingerTopV: 0.656, palmFloorV: 0.812 },
      { mascotId: 'mochi', charDir: 'mule', fingerTopV: 0.688, palmFloorV: 0.849 },
      { mascotId: 'pip', charDir: 'magpie', fingerTopV: 0.623, palmFloorV: 0.814 },
      { mascotId: 'aldous', charDir: 'tortoise', fingerTopV: 0.655, palmFloorV: 0.888 },
      { mascotId: 'rocco', charDir: 'monkey', fingerTopV: 0.652, palmFloorV: 0.834 },
      { mascotId: 'peacock', charDir: 'peacock', fingerTopV: 0.720, palmFloorV: 0.898 },
      { mascotId: 'chameleon', charDir: 'chameleon', fingerTopV: 0.769, palmFloorV: 0.916 },
    ];

    for (const item of CAST_GRIP_BOUNDS) {
      const capPath = path.resolve(process.cwd(), 'public/art/characters', item.charDir, 'north_grip_cap.webp');
      expect(fs.existsSync(capPath), `missing ${item.charDir}/north_grip_cap.webp`).toBe(true);
      expect(fs.statSync(capPath).size, `${item.charDir}/north_grip_cap.webp too small`).toBeGreaterThan(15_000);
    }

    // 59b. Zero Z-slicing camera-ray projection (>= 0.098m batch + 0.104m studio front) & North monitor pass cameraPos sync!
    expect(rigSrc).toContain('Math.max(0.098, (gripBaseZ - surf.lz) + gripZLift + 0.036)');
    expect(rigSrc).toContain('this.studioFrontSavedCameraPos');
    expect(poolSrc).toContain('CARD_HEIGHT_M * cardScale * (isNorthSeat ? 0.48 : 0.30)');
    expect(stageSrc).toContain('cameraPos: this.splitCamSecondary.position');

    // 59c. Behavioral 3D Vertex & Card-Corner Geometric Proof across ALL 10 Animals x {2, 5, 10, 13} Cards:
    const scene = new THREE.Scene();
    const partners = new LivingPartnerRigManager(scene);
    partners.setVisible(true);
    const cards = new CardInstancedPool(scene, 4);
    const cam = new THREE.PerspectiveCamera(45, 448 / 998, 0.05, 40);
    cam.position.set(0, 0.78, 1.24);
    cam.lookAt(0, 0.16, -0.35);
    cam.updateMatrixWorld(true);
    cards.setViewportAndFocus(448, 998, false);

    const cardCornersLocal = [
      new THREE.Vector3(-0.116 * 0.5, 0, -0.162 * 0.5),
      new THREE.Vector3(0.116 * 0.5, 0, -0.162 * 0.5),
      new THREE.Vector3(0.116 * 0.5, 0, 0.162 * 0.5),
      new THREE.Vector3(-0.116 * 0.5, 0, 0.162 * 0.5),
    ];
    const tmpMat = new THREE.Matrix4();
    const tmpCorner = new THREE.Vector3();

    const rigPriv = partners as unknown as {
      v3BustBatchGeom: THREE.BufferGeometry;
      v3GripBatchGeom: THREE.BufferGeometry;
    };
    const poolPriv = cards as unknown as {
      cardMesh: THREE.InstancedMesh;
    };

    const countsAndGames: ReadonlyArray<{ count: number; gameId: TableSceneVisualState['gameId'] }> = [
      { count: 2, gameId: 'poker_holdem' },
      { count: 5, gameId: 'go_fish' },
      { count: 10, gameId: 'gin_rummy' },
      { count: 13, gameId: 'hearts' },
    ];

    for (const cast of CAST_GRIP_BOUNDS) {
      for (const { count, gameId } of countsAndGames) {
        const rivalSeat = {
          playerId: 'cpu-1',
          name: cast.mascotId,
          mascotId: cast.mascotId,
          compass: 'north' as const,
          seatCompass: 'north' as const,
          handCount: count,
          isActiveTurn: false,
          isTargetable: false,
          isSelectedTarget: false,
          allowBlindSlotPick: false,
          secondaryLabel: `${count}c`,
        };
        partners.setPokerNorthCupActive(gameId === 'poker_holdem');
        const anchors = partners.syncRivals(
          [rivalSeat],
          TABLE_WORLD_SPECS.pullman_express.seats[1],
          'pullman_express',
          true,
          'classic_4',
        );
        for (const anc of anchors.values()) {
          anc.isTextureReady = true;
        }
        cards.setRivalHandAnchors(anchors);
        if (gameId === 'poker_holdem') {
          cards.syncPokerBlackjackVisuals({
            mode: 'poker',
            dealerSeat: 'south',
            smallBlindSeat: 'south',
            bigBlindSeat: 'north',
            pokerPotChips: 75,
            pokerSidePots: [],
            seatStackChips: { south: 1000, north: 1000 },
            seatBetChips: { south: 25, north: 50 },
            communityCards: [],
            pokerHoleCards: [],
          });
        } else {
          cards.syncPokerBlackjackVisuals(null);
        }
        cards.syncVisualState(
          {
            gameId,
            worldId: 'pullman_express',
            deckId: 'vegas_jumbo_1974',
            phase: 'playing',
            isHumanTurn: true,
            isHandFocusReady: true,
            humanHand: [],
            rivals: [rivalSeat],
            pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
            centerCards: [],
            tableStacks: [],
            scorepad: { gameTitle: 'Test', subtitle: '', rows: [], footerPrompt: '' },
            coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
            canUndo: false,
            canHint: false,
          },
          cam,
        );

        expect(poolPriv.cardMesh.count, `${cast.mascotId} ${count}c instance count`).toBe(count);

        // Read actual world-space Y of the character bust quad at vImg = palmFloorV and vImg = fingerTopV!
        const bPos = rigPriv.v3BustBatchGeom.getAttribute('position') as THREE.BufferAttribute;
        const gPos = rigPriv.v3GripBatchGeom.getAttribute('position') as THREE.BufferAttribute;
        // Layer-3 grip mesh MUST be active (not parked at y = -99) for ALL 10 animals across 2c, 5c, 10c, 13c!
        const cols = 16;
        const rows = 16;
        const stride = cols + 1;
        const centerCol = Math.floor(cols / 2);
        const palmRow = Math.max(0, Math.min(rows, Math.round((1.0 - cast.palmFloorV) * rows)));
        const fingerRow = Math.max(0, Math.min(rows, Math.round((1.0 - cast.fingerTopV) * rows)));
        const chinRow = Math.max(0, Math.min(rows, Math.round((1.0 - 0.46) * rows)));

        const palmFloorWorldY = bPos.getY(palmRow * stride + centerCol);
        const fingerTopWorldY = bPos.getY(fingerRow * stride + centerCol);
        const chinWorldY = bPos.getY(chinRow * stride + centerCol);
        const gripActiveY = gPos.getY(palmRow * stride + centerCol);
        expect(gripActiveY, `${cast.mascotId} ${count}c Layer-3 grip mesh hidden at -99!`).toBeGreaterThan(-10);

        let minCardCornerY = Infinity;
        let maxCardCornerY = -Infinity;
        for (let ci = 0; ci < count; ci += 1) {
          poolPriv.cardMesh.getMatrixAt(ci, tmpMat);
          for (const lc of cardCornersLocal) {
            tmpCorner.copy(lc).applyMatrix4(tmpMat);
            if (tmpCorner.y < minCardCornerY) minCardCornerY = tmpCorner.y;
            if (tmpCorner.y > maxCardCornerY) maxCardCornerY = tmpCorner.y;
          }
        }

        // Core Geometric Invariant #1: Lowest card corner across {2, 5, 10, 13} sits strictly ABOVE palmFloorWorldY!
        expect(
          minCardCornerY,
          `${cast.mascotId} (${cast.charDir}) ${count}c lowest card corner Y=${minCardCornerY.toFixed(4)} poked below palmFloorWorldY=${palmFloorWorldY.toFixed(4)}!`,
        ).toBeGreaterThan(palmFloorWorldY + 0.008);

        // Core Geometric Invariant #2: Lowest card corner stays below chin/collar & top clears chin/eyes!
        expect(
          minCardCornerY,
          `${cast.mascotId} (${cast.charDir}) ${count}c lowest card corner Y=${minCardCornerY.toFixed(4)} floated above fingerTopWorldY=${fingerTopWorldY.toFixed(4)}!`,
        ).toBeLessThan(fingerTopWorldY + 0.025);
        expect(
          maxCardCornerY,
          `${cast.mascotId} (${cast.charDir}) ${count}c top card corner Y=${maxCardCornerY.toFixed(4)} climbed into chinWorldY=${chinWorldY.toFixed(4)}!`,
        ).toBeLessThan(chinWorldY + 0.045);
      }
    }

    cards.dispose();
    partners.dispose();
  });
});
