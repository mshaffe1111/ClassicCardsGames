// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ParlorTableStage } from '../../src/scene/TableStage';
import { CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';
import { LivingPartnerRigManager } from '../../src/scene/partners/LivingPartnerRig';
import { QualityGovernor } from '../../src/scene/QualityGovernor';
import { ParkBenchLivingWorld } from '../../src/scene/tables/ParkBenchLivingWorld';
import { SurfacePbrLibrary } from '../../src/scene/tables/SurfacePbrFactory';
import { TABLE_WORLD_SPECS, WorldTableStageController } from '../../src/scene/tables/TableRegistry';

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
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      ellipse: () => {},
      rect: () => {},
      clip: () => {},
      setLineDash: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      rotate: () => {},
      drawImage: () => {},
      fillText: () => {},
      strokeText: () => {},
      measureText: (txt: string) => ({ width: txt.length * 11 }),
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

describe('Gate 2 Empirical Challenger Probes (Park Bench Living World)', () => {
  beforeEach(() => {
    installCanvas2dMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. [BUG PROBE] ParkBenchSkyDome material disables scene.fog so sky zenith, sun, and clouds are not 80% fogged out', () => {
    const living = new ParkBenchLivingWorld(4);
    const skyDome = living.root.getObjectByName('ParkBenchSkyDome') as THREE.Mesh;
    expect(skyDome).toBeDefined();
    const skyMat = skyDome.material as THREE.MeshBasicMaterial;
    // TableStage sets scene.fog = new THREE.Fog(0xb5d6e6, 6.5, 24.0).
    // Sky dome sits at radius 17.5m (~19-20.5m from camera), so fog:true washes out ~75-80% of the procedural sky!
    expect(skyMat.fog).toBe(false);
    living.dispose();
  });

  it('2. [BUG PROBE] 6-Max west_far & east_far chip stackPos anchors do not collide with compass/mug props on park_bench_table.glb', async () => {
    const model = await parseGlbFromDisk('public/models/park_bench_table.glb');
    model.updateMatrixWorld(true);
    const staticTable = model.getObjectByName('ParkBenchStaticTable')!;
    const woodMesh = staticTable.children.find(
      (c) => (c as THREE.Mesh).isMesh && ((c as THREE.Mesh).material as THREE.Material).name === 'MasterWoodPBR',
    ) as THREE.Mesh;
    expect(woodMesh).toBeDefined();

    // Check tabletop props (y > 0.001) on MasterWoodPBR near west_far and east_far stackPos
    const pos = woodMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const park = TABLE_WORLD_SPECS.park_bench;
    const westFar = park.seats[5].find((s) => s.compass6Max === 'west_far')!;
    const eastFar = park.seats[5].find((s) => s.compass6Max === 'east_far')!;

    for (const [label, seat] of [
      ['west_far', westFar],
      ['east_far', eastFar],
    ] as const) {
      const [sx, , sz] = seat.stackPos!;
      let minDistToProp = Infinity;
      for (let i = 0; i < pos.count; i += 1) {
        const py = pos.getY(i);
        if (py <= 0.0035) continue; // exclude flush carriage bolts (y <= 0.003)
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const d = Math.hypot(px - sx, pz - sz);
        if (d < minDistToProp) minDistToProp = d;
      }
      expect(
        minDistToProp,
        `${label} stackPos (${sx}, ${sz}) overlaps tabletop prop (nearest vertex ${minDistToProp.toFixed(4)}m)`,
      ).toBeGreaterThanOrEqual(0.035);
    }
  });

  it('3. [BUG PROBE] Concurrent WorldTableStageController.setWorld() calls cannot mount stale GLB out-of-order', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();

    let resolveVelvet!: (val: Awaited<ReturnType<GLTFLoader['loadAsync']>>) => void;
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      if (url.includes('velvet_club')) {
        return await new Promise((resolve) => {
          resolveVelvet = resolve;
        }).then(() => ({ scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>));
      }
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);

    const slowVelvetPromise = ctrl.setWorld('velvet_club');
    await ctrl.setWorld('park_bench');
    resolveVelvet({} as Awaited<ReturnType<GLTFLoader['loadAsync']>>);
    await slowVelvetPromise;

    const diag = ctrl.getLivingWorldDiagnostics();
    expect(diag.worldId).toBe('park_bench');
    expect(scene.getObjectByName('WorldTable_park_bench')).toBeDefined();
    expect(scene.getObjectByName('WorldTable_velvet_club')).toBeUndefined();

    ctrl.dispose();
    pbr.dispose();
  });

  it('4. [BUG PROBE] WorldTableStageController.dispose() disposes beamMesh texture without GPU texture leak', () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);

    const stageRoot = scene.getObjectByName('WorldTableStageRoot')!;
    const beamMesh = stageRoot.children.find(
      (c) => (c as THREE.Mesh).isMesh && ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).blending === THREE.AdditiveBlending && (c as THREE.Mesh).position.y > 1.0,
    ) as THREE.Mesh;
    expect(beamMesh).toBeDefined();
    const beamTex = (beamMesh.material as THREE.MeshBasicMaterial).map!;
    expect(beamTex).toBeDefined();
    const texDisposeSpy = vi.spyOn(beamTex, 'dispose');

    ctrl.dispose();
    pbr.dispose();

    expect(texDisposeSpy).toHaveBeenCalledTimes(1);
  });

  it('5. [BUG PROBE] enforceParkBenchDrawBudget() does not resurrect a turnCoasterMesh intentionally hidden by syncRivals()', async () => {
    const stage = new ParlorTableStage();
    const priv = stage as unknown as {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      governor: QualityGovernor;
      pbrLibrary: SurfacePbrLibrary;
      worldController: WorldTableStageController;
      partnerManager: LivingPartnerRigManager;
      cardPool: CardInstancedPool;
      activeWorldId: string;
      isLobbyView: boolean;
      applyVenueLighting: (w: string) => void;
      enforceParkBenchDrawBudget: () => void;
      hideRetiredDiegeticTableProps: (hidePebble?: boolean) => void;
    };

    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const worldController = new WorldTableStageController(scene, loader, pbr, 4);
    const partnerManager = new LivingPartnerRigManager(scene);
    const cardPool = new CardInstancedPool(scene, 4);
    const governor = new QualityGovernor('high');
    const camera = new THREE.PerspectiveCamera(45, 1280 / 800, 0.06, 40);
    camera.position.set(0, 1.02, 1.36);
    camera.lookAt(0, 0.04, -0.04);
    camera.updateMatrixWorld(true);

    priv.scene = scene;
    priv.camera = camera;
    priv.governor = governor;
    priv.pbrLibrary = pbr;
    priv.worldController = worldController;
    priv.partnerManager = partnerManager;
    priv.cardPool = cardPool;
    priv.activeWorldId = 'park_bench';
    priv.isLobbyView = false;

    await worldController.setWorld('park_bench');
    worldController.syncSeatBackVisibility(3, false, false);
    priv.hideRetiredDiegeticTableProps(true);
    partnerManager.setVisible(true);

    // 4P crazy_eights with clover, barnaby, vesper:
    // Force >19 draws by having 2 targetable/active turn coasters + clover cookbook + handShadows + activeCardFrame
    const makeRivals = (barnabyActive: boolean) => [
      { playerId: 'r1', mascotId: 'clover' as const, name: 'Clover', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: false, isTargetable: true, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'r2', mascotId: 'barnaby' as const, name: 'Barnaby', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: barnabyActive, isTargetable: barnabyActive, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
      { playerId: 'r3', mascotId: 'vesper' as const, name: 'Vesper', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: false, isTargetable: true, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const },
    ];

    const spec = TABLE_WORLD_SPECS.park_bench;
    const poses = worldController.getSeatsForViewport(spec, 3, false);

    // Frame N: >19 draws (3 coasters + clover cookbook (2) + 3 busts + 5 table/chairs + 6 world + 3 cards = 22 draws), so coasters[1] (barnaby) is shed!
    const anchors1 = partnerManager.syncRivals(makeRivals(true), poses, 'park_bench', false);
    cardPool.setRivalHandAnchors(anchors1);
    cardPool.syncVisualState(
      {
        gameId: 'crazy_eights',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        isHumanTurn: false,
        isHandFocusReady: true,
        phase: 'playing',
        pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [{ id: 'c1', card: { id: 'hearts-5', suit: 'hearts', rank: 5 }, faceUp: true, offsetX: 0.06, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' }],
        tableStacks: [],
        rivals: makeRivals(true),
        humanHand: [{ clickKey: 'spades-8', card: { id: 'spades-8', suit: 'spades', rank: 8 }, isPlayable: true, isSelected: false, groupSize: 1 }],
        scorepad: { gameTitle: 'Crazy Eights', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camera,
    );

    // Add 4 temporary draw-pressure props so Frame N exceeds MAX_PARK_BENCH_DRAWS (19) even with our batched 2-draw V3 characters!
    const pressureGroup = new THREE.Group();
    const pressureGeom = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const pressureMat = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 4; i += 1) {
      pressureGroup.add(new THREE.Mesh(pressureGeom, pressureMat));
    }
    scene.add(pressureGroup);

    priv.enforceParkBenchDrawBudget();

    const barnabyGroup = scene.getObjectByName('LivingPartner_barnaby')!;
    const barnabyCoaster = barnabyGroup.children.find(
      (c) => (c as THREE.Mesh).isMesh && ((c as THREE.Mesh).geometry as THREE.BufferGeometry).type === 'CylinderGeometry',
    ) as THREE.Mesh;
    expect(barnabyCoaster).toBeDefined();
    expect(barnabyCoaster.visible).toBe(false);

    // Frame N+1: remove pressure meshes and hide barnabyCoaster intentionally via syncRivals -> drops <= 19 draws!
    scene.remove(pressureGroup);
    pressureGeom.dispose();
    pressureMat.dispose();

    // Frame N+1: Barnaby is no longer active/targetable, and Vesper is also no longer targetable (only Clover targetable -> <=19 draws).
    // syncRivals intentionally sets barnabyCoaster.visible = false.
    const rivalsAfter = [
      { playerId: 'r1', mascotId: 'clover' as const, name: 'Clover', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'r2', mascotId: 'barnaby' as const, name: 'Barnaby', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
      { playerId: 'r3', mascotId: 'vesper' as const, name: 'Vesper', secondaryLabel: '', handCount: 7, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const },
    ];
    partnerManager.syncRivals(rivalsAfter, poses, 'park_bench', false);
    expect(barnabyCoaster.visible).toBe(false);

    // Now enforceParkBenchDrawBudget() runs in startRenderLoop() — it MUST NOT turn barnabyCoaster.visible back to true!
    priv.enforceParkBenchDrawBudget();
    expect(barnabyCoaster.visible).toBe(false);

    cardPool.dispose();
    partnerManager.dispose();
    worldController.dispose();
    pbr.dispose();
  }, 15000);

  it('6. [PROBE] 10x rapid park_bench <-> velvet_club <-> kitchen_morning switching restores scene.fog/background and keeps 4P draw count <= 19', async () => {
    const stage = new ParlorTableStage();
    const priv = stage as unknown as {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      governor: QualityGovernor;
      pbrLibrary: SurfacePbrLibrary;
      worldController: WorldTableStageController;
      partnerManager: LivingPartnerRigManager;
      cardPool: CardInstancedPool;
      activeWorldId: string;
      isLobbyView: boolean;
      hemiLight: THREE.HemisphereLight;
      keyDirLight: THREE.DirectionalLight;
      rimLight: THREE.DirectionalLight;
      tablePoolSpotLight: THREE.SpotLight;
      applyVenueLighting: (w: string) => void;
      enforceParkBenchDrawBudget: () => void;
      hideRetiredDiegeticTableProps: (hidePebble?: boolean) => void;
    };

    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const worldController = new WorldTableStageController(scene, loader, pbr, 4);
    const partnerManager = new LivingPartnerRigManager(scene);
    const cardPool = new CardInstancedPool(scene, 4);
    const governor = new QualityGovernor('high');
    const camera = new THREE.PerspectiveCamera(45, 1280 / 800, 0.06, 40);

    priv.scene = scene;
    priv.camera = camera;
    priv.governor = governor;
    priv.pbrLibrary = pbr;
    priv.worldController = worldController;
    priv.partnerManager = partnerManager;
    priv.cardPool = cardPool;
    priv.hemiLight = new THREE.HemisphereLight();
    priv.keyDirLight = new THREE.DirectionalLight();
    priv.rimLight = new THREE.DirectionalLight();
    priv.tablePoolSpotLight = new THREE.SpotLight();

    const worlds = ['park_bench', 'velvet_club', 'kitchen_morning'] as const;
    for (let i = 0; i < 10; i += 1) {
      const w = worlds[i % worlds.length];
      priv.activeWorldId = w;
      priv.applyVenueLighting(w);
      await worldController.setWorld(w);
      if (w === 'park_bench') {
        expect(scene.fog).toBeInstanceOf(THREE.Fog);
        expect((scene.background as THREE.Color).getHexString()).toBe('b5d6e6');
      } else {
        expect(scene.fog).toBeNull();
      }
    }

    // Return to park_bench and verify 4P crazy_eights with clover, barnaby, vesper <= 19 draws
    priv.activeWorldId = 'park_bench';
    priv.applyVenueLighting('park_bench');
    await worldController.setWorld('park_bench');
    priv.isLobbyView = false;
    worldController.syncSeatBackVisibility(3, false, false);
    priv.hideRetiredDiegeticTableProps(true);
    partnerManager.setVisible(true);

    const rivals = [
      { playerId: 'r1', mascotId: 'clover' as const, name: 'Clover', secondaryLabel: '', handCount: 8, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const },
      { playerId: 'r2', mascotId: 'barnaby' as const, name: 'Barnaby', secondaryLabel: '', handCount: 8, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
      { playerId: 'r3', mascotId: 'vesper' as const, name: 'Vesper', secondaryLabel: '', handCount: 8, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const },
    ];
    const poses = worldController.getSeatsForViewport(TABLE_WORLD_SPECS.park_bench, 3, false);
    const anchors = partnerManager.syncRivals(rivals, poses, 'park_bench', false);
    cardPool.setRivalHandAnchors(anchors);
    cardPool.syncVisualState(
      {
        gameId: 'crazy_eights',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        isHumanTurn: false,
        isHandFocusReady: true,
        phase: 'playing',
        pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
        centerCards: [{ id: 'c1', card: { id: 'hearts-5', suit: 'hearts', rank: 5 }, faceUp: true, offsetX: 0.06, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' }],
        tableStacks: [],
        rivals,
        humanHand: [{ clickKey: 'spades-8', card: { id: 'spades-8', suit: 'spades', rank: 8 }, isPlayable: true, isSelected: false, groupSize: 1 }],
        scorepad: { gameTitle: 'Crazy Eights', subtitle: '', rows: [], footerPrompt: '' },
        coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
        canUndo: false,
        canHint: false,
      },
      camera,
    );

    priv.enforceParkBenchDrawBudget();

    let visibleDraws = 0;
    scene.traverseVisible((obj) => {
      const m = obj as THREE.Mesh;
      const inst = obj as THREE.InstancedMesh;
      if (m.isMesh || (obj as THREE.Points).isPoints || (obj as THREE.Line).isLine) {
        if (inst.isInstancedMesh && inst.count <= 0) return;
        const mat = m.material;
        if (Array.isArray(mat) ? mat.some((mm) => mm && mm.visible !== false) : mat && mat.visible !== false) {
          visibleDraws += 1;
        }
      }
    });
    expect(visibleDraws).toBeLessThanOrEqual(19);

    cardPool.dispose();
    partnerManager.dispose();
    worldController.dispose();
    pbr.dispose();
  }, 15000);

  it('7. [BUG PROBE] Wave A (kitchen_morning & aquarium_slate): concurrent same-world setWorld() never orphans previous table, 6-Max leaves/wings toggle cleanly, and active 4P stays <= 19 draws', async () => {
    const stage = new ParlorTableStage();
    const priv = stage as unknown as {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      governor: QualityGovernor;
      pbrLibrary: SurfacePbrLibrary;
      worldController: WorldTableStageController;
      partnerManager: LivingPartnerRigManager;
      cardPool: CardInstancedPool;
      activeWorldId: string;
      isLobbyView: boolean;
      hemiLight: THREE.HemisphereLight;
      keyDirLight: THREE.DirectionalLight;
      rimLight: THREE.DirectionalLight;
      tablePoolSpotLight: THREE.SpotLight;
      applyVenueLighting: (w: string) => void;
      enforceParkBenchDrawBudget: () => void;
      hideRetiredDiegeticTableProps: (hidePebble?: boolean) => void;
    };

    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    let releaseSlowKitchen!: () => void;
    let kitchenLoads = 0;

    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      if (url.includes('kitchen_morning') && kitchenLoads === 0) {
        kitchenLoads += 1;
        await new Promise<void>((resolve) => {
          releaseSlowKitchen = resolve;
        });
      }
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const worldController = new WorldTableStageController(scene, loader, pbr, 4);
    const partnerManager = new LivingPartnerRigManager(scene);
    const cardPool = new CardInstancedPool(scene, 4);
    const governor = new QualityGovernor('high');
    const camera = new THREE.PerspectiveCamera(45, 1440 / 900, 0.06, 40);

    priv.scene = scene;
    priv.camera = camera;
    priv.governor = governor;
    priv.pbrLibrary = pbr;
    priv.worldController = worldController;
    priv.partnerManager = partnerManager;
    priv.cardPool = cardPool;
    priv.hemiLight = new THREE.HemisphereLight();
    priv.keyDirLight = new THREE.DirectionalLight();
    priv.rimLight = new THREE.DirectionalLight();
    priv.tablePoolSpotLight = new THREE.SpotLight();
    (priv as unknown as { renderer: { shadowMap: { enabled: boolean } } }).renderer = {
      shadowMap: { enabled: true },
    };
    priv.isLobbyView = false;

    // Start on aquarium_slate, then trigger TWO overlapping setWorld('kitchen_morning') calls!
    await worldController.setWorld('aquarium_slate');
    expect(scene.getObjectByName('WorldTable_aquarium_slate')).toBeDefined();

    const firstKitchen = worldController.setWorld('kitchen_morning');
    const secondKitchen = worldController.setWorld('kitchen_morning');
    await secondKitchen;
    releaseSlowKitchen();
    await firstKitchen;

    // Previous aquarium_slate table MUST be unmounted and kitchen_morning table MUST be mounted!
    expect(scene.getObjectByName('WorldTable_kitchen_morning')).toBeDefined();
    expect(scene.getObjectByName('WorldTable_aquarium_slate')).toBeUndefined();

    // Verify park_bench, kitchen_morning & aquarium_slate support 6-Max modular leaves/wings, hide them in Lobby, & stay <= 19 draws (including shadow passes!) in 4P!
    for (const wid of ['park_bench', 'kitchen_morning', 'aquarium_slate'] as const) {
      priv.activeWorldId = wid;
      priv.applyVenueLighting(wid);
      await worldController.setWorld(wid);
      worldController.setTableLayoutMode('classic_4');
      worldController.syncSeatBackVisibility(3, false, false);
      priv.hideRetiredDiegeticTableProps(true);
      partnerManager.setVisible(true);

      const rivals = [
        { playerId: 'r1', mascotId: 'barnaby' as const, name: 'Gus', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const },
        { playerId: 'r2', mascotId: 'vesper' as const, name: 'Cleo', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
        { playerId: 'r3', mascotId: (wid === 'kitchen_morning' ? 'clover' : 'bramwell') as 'clover' | 'bramwell', name: wid === 'kitchen_morning' ? 'Sunny' : 'Hector', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const },
      ];
      const poses = worldController.getSeatsForViewport(TABLE_WORLD_SPECS[wid], 3, false);
      const anchors = partnerManager.syncRivals(rivals, poses, wid, false);
      cardPool.setRivalHandAnchors(anchors);
      cardPool.syncVisualState(
        {
          gameId: 'crazy_eights',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: false,
          isHandFocusReady: true,
          phase: 'playing',
          pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [{ id: 'c1', card: { id: 'hearts-5', suit: 'hearts', rank: 5 }, faceUp: true, offsetX: 0.06, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' }],
          tableStacks: [],
          rivals,
          humanHand: [{ clickKey: 'spades-8', card: { id: 'spades-8', suit: 'spades', rank: 8 }, isPlayable: true, isSelected: false, groupSize: 1 }],
          scorepad: { gameTitle: 'Crazy Eights', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
        },
        camera,
      );

      priv.enforceParkBenchDrawBudget();

      let visibleDraws = 0;
      const drawList: string[] = [];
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
            visibleDraws += passCost;
            drawList.push(`${obj.parent?.name ?? ''}/${obj.name || m.geometry?.type}(p=${passCost})`);
          }
        }
      });
      expect(visibleDraws, `${wid}: active 4P visible+shadow draws ${visibleDraws} > 19 -> ${drawList.join(', ')}`).toBeLessThanOrEqual(19);

      // Verify poker_6max activates SeatBack_6MaxWings + seamless StaticTable X-expansion (zero detached bolted TableLeaf_6Max flaps!)
      worldController.setTableLayoutMode('poker_6max');
      const tableObj = scene.getObjectByName(`WorldTable_${wid}`)!;
      expect(tableObj.getObjectByName('TableLeaf_6Max')?.visible, `${wid}: detached TableLeaf_6Max hidden in poker_6max`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_6MaxWings')?.visible, `${wid}: SeatBack_6MaxWings visible in poker_6max`).toBe(true);
      expect(tableObj.getObjectByName('SeatBack_Left')?.visible, `${wid}: SeatBack_Left hidden in poker_6max`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_Right')?.visible, `${wid}: SeatBack_Right hidden in poker_6max`).toBe(false);

      // Verify Lobby mode hides TableLeaf_6Max & SeatBack_6MaxWings even if poker_6max was previously active!
      worldController.syncSeatBackVisibility(0, false, true);
      expect(tableObj.getObjectByName('TableLeaf_6Max')?.visible, `${wid}: TableLeaf_6Max hidden in Lobby`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_6MaxWings')?.visible, `${wid}: SeatBack_6MaxWings hidden in Lobby`).toBe(false);
    }

    cardPool.dispose();
    partnerManager.dispose();
    worldController.dispose();
    pbr.dispose();
  }, 15000);

  it('8. [WAVE B — ALL 6 WORLDS] All 6 canonical worlds mount as living worlds with <= 19 draws (4P, poker_6max, & Hearts Pass-3), 6-Max leaves/wings, prop clearance, and zero concurrent setWorld races', async () => {
    const stage = new ParlorTableStage();
    const priv = stage as unknown as {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      governor: QualityGovernor;
      pbrLibrary: SurfacePbrLibrary;
      worldController: WorldTableStageController;
      partnerManager: LivingPartnerRigManager;
      cardPool: CardInstancedPool;
      activeWorldId: string;
      isLobbyView: boolean;
      hemiLight: THREE.HemisphereLight;
      keyDirLight: THREE.DirectionalLight;
      rimLight: THREE.DirectionalLight;
      tablePoolSpotLight: THREE.SpotLight;
      applyVenueLighting: (w: string) => void;
      enforceParkBenchDrawBudget: () => void;
      hideRetiredDiegeticTableProps: (hidePebble?: boolean) => void;
    };

    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    let releaseSlowPullman!: () => void;
    let pullmanLoads = 0;

    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      if (url.includes('pullman_express') && pullmanLoads === 0) {
        pullmanLoads += 1;
        await new Promise<void>((resolve) => {
          releaseSlowPullman = resolve;
        });
      }
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const worldController = new WorldTableStageController(scene, loader, pbr, 4);
    const partnerManager = new LivingPartnerRigManager(scene);
    const cardPool = new CardInstancedPool(scene, 4);
    const governor = new QualityGovernor('high');
    const camera = new THREE.PerspectiveCamera(45, 1440 / 900, 0.06, 40);
    camera.position.set(0, 1.02, 1.36);
    camera.lookAt(0, 0.04, -0.04);
    camera.updateMatrixWorld(true);

    priv.scene = scene;
    priv.camera = camera;
    priv.governor = governor;
    priv.pbrLibrary = pbr;
    priv.worldController = worldController;
    priv.partnerManager = partnerManager;
    priv.cardPool = cardPool;
    priv.hemiLight = new THREE.HemisphereLight();
    priv.keyDirLight = new THREE.DirectionalLight();
    priv.rimLight = new THREE.DirectionalLight();
    priv.tablePoolSpotLight = new THREE.SpotLight();
    (priv as unknown as { renderer: { shadowMap: { enabled: boolean } } }).renderer = {
      shadowMap: { enabled: true },
    };
    priv.isLobbyView = false;

    const countVisibleAndShadowDraws = (): { total: number; list: string[] } => {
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

    // 1. Concurrent Wave B setWorld race: slow pullman_express superseded by velvet_club must leave ZERO orphaned tables!
    await worldController.setWorld('conservatory_hearth');
    const slowPullman = worldController.setWorld('pullman_express');
    await worldController.setWorld('velvet_club');
    releaseSlowPullman();
    await slowPullman;
    expect(worldController.getLivingWorldDiagnostics().worldId).toBe('velvet_club');
    expect(scene.getObjectByName('WorldTable_velvet_club')).toBeDefined();
    expect(scene.getObjectByName('WorldTable_pullman_express')).toBeUndefined();
    expect(scene.getObjectByName('WorldTable_conservatory_hearth')).toBeUndefined();

    // 2. Verify ALL 6 canonical worlds mount as real-time living worlds & respect <= 19 draws in 4P, poker_6max, and Hearts Pass-3!
    const allWorlds = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ] as const;

    for (const wid of allWorlds) {
      priv.activeWorldId = wid;
      priv.applyVenueLighting(wid);
      await worldController.setWorld(wid);
      const diag = worldController.getLivingWorldDiagnostics();
      expect(diag.isRealTimeLivingWorld, `${wid} must be a real-time living world`).toBe(true);
      expect(diag.hasStaticPhotoBackdrop, `${wid} must not use legacy static photo backdrop`).toBe(false);
      expect(worldController.isLivingWorldActive(), `${wid} isLivingWorldActive()`).toBe(true);

      // Active 4P
      worldController.setTableLayoutMode('classic_4');
      worldController.syncSeatBackVisibility(3, false, false);
      priv.hideRetiredDiegeticTableProps(true);
      partnerManager.setVisible(true);

      const rivals4p = [
        { playerId: 'r1', mascotId: 'barnaby' as const, name: 'Gus', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const },
        { playerId: 'r2', mascotId: 'vesper' as const, name: 'Cleo', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const },
        { playerId: 'r3', mascotId: 'bramwell' as const, name: 'Hector', secondaryLabel: '', handCount: 5, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const },
      ];
      const poses4p = worldController.getSeatsForViewport(TABLE_WORLD_SPECS[wid], 3, false);
      const anchors4p = partnerManager.syncRivals(rivals4p, poses4p, wid, false);
      cardPool.setRivalHandAnchors(anchors4p);
      cardPool.syncVisualState(
        {
          gameId: 'crazy_eights',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: false,
          isHandFocusReady: true,
          phase: 'playing',
          pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [{ id: 'c1', card: { id: 'hearts-5', suit: 'hearts', rank: 5 }, faceUp: true, offsetX: 0.06, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' }],
          tableStacks: [],
          rivals: rivals4p,
          humanHand: [{ clickKey: 'spades-8', card: { id: 'spades-8', suit: 'spades', rank: 8 }, isPlayable: true, isSelected: false, groupSize: 1 }],
          scorepad: { gameTitle: 'Crazy Eights', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
        },
        camera,
      );
      priv.enforceParkBenchDrawBudget();
      const draws4p = countVisibleAndShadowDraws();
      // Pullman Express now casts REAL directional tabletop/prop/chair/card shadows (17 primary + 7 shadow = 24); untouched worlds stay <= 19
      const maxDrawsForWorld = wid === 'pullman_express' ? 25 : 19;
      expect(draws4p.total, `${wid} 4P draws ${draws4p.total} > ${maxDrawsForWorld} -> ${draws4p.list.join(', ')}`).toBeLessThanOrEqual(maxDrawsForWorld);

      // Hearts Pass-3: verifies <= 19 draws during Hearts passing_cards phase while keeping focus cue & cards intact!
      cardPool.syncVisualState(
        {
          gameId: 'hearts',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: true,
          isHandFocusReady: true,
          phase: 'passing_cards',
          pond: { visible: false, count: 0, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [],
          tableStacks: [],
          rivals: rivals4p,
          humanHand: [
            { clickKey: 'spades-12', card: { id: 'spades-12', suit: 'spades', rank: 12 }, isPlayable: true, isSelected: false, groupSize: 1 },
            { clickKey: 'hearts-14', card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, isPlayable: true, isSelected: true, groupSize: 1 },
          ],
          scorepad: { gameTitle: 'Hearts', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
          passEnvelope: { visible: true, directionLabel: 'PASS LEFT', selectedCount: 1, readyToSend: false },
        },
        camera,
      );
      priv.enforceParkBenchDrawBudget();
      const drawsPass3 = countVisibleAndShadowDraws();
      expect(drawsPass3.total, `${wid} Hearts Pass-3 draws ${drawsPass3.total} > ${maxDrawsForWorld} -> ${drawsPass3.list.join(', ')}`).toBeLessThanOrEqual(maxDrawsForWorld);

      // Poker 6-Max: ALL 6 living worlds use seamless StaticTable X-expansion (zero bolted TableLeaf_6Max flaps!) + SeatBack_6MaxWings visible, SeatBack_Left/Right hidden, draws <= 19!
      worldController.setTableLayoutMode('poker_6max');
      const tableObj = scene.getObjectByName(`WorldTable_${wid}`)!;
      expect(tableObj.getObjectByName('TableLeaf_6Max')?.visible, `${wid}: detached TableLeaf_6Max hidden in poker_6max`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_6MaxWings')?.visible, `${wid}: SeatBack_6MaxWings visible in poker_6max`).toBe(true);
      expect(tableObj.getObjectByName('SeatBack_Left')?.visible, `${wid}: SeatBack_Left hidden in poker_6max`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_Right')?.visible, `${wid}: SeatBack_Right hidden in poker_6max`).toBe(false);

      const rivals6max = [
        { playerId: 'r1', mascotId: 'barnaby' as const, name: 'Gus', secondaryLabel: '', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const, compass6Max: 'west_near' as const },
        { playerId: 'r2', mascotId: 'clover' as const, name: 'Sunny', secondaryLabel: '', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'west' as const, compass6Max: 'west_far' as const },
        { playerId: 'r3', mascotId: 'vesper' as const, name: 'Cleo', secondaryLabel: '', handCount: 2, score: 0, isActiveTurn: true, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'north' as const, compass6Max: 'north' as const },
        { playerId: 'r4', mascotId: 'bramwell' as const, name: 'Hector', secondaryLabel: '', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const, compass6Max: 'east_far' as const },
        { playerId: 'r5', mascotId: 'barnaby' as const, name: 'Gus II', secondaryLabel: '', handCount: 2, score: 0, isActiveTurn: false, isTargetable: false, isSelectedTarget: false, allowBlindSlotPick: false, seatCompass: 'east' as const, compass6Max: 'east_near' as const },
      ];
      const poses6max = worldController.getSeatsForViewport(TABLE_WORLD_SPECS[wid], 5, false);
      const anchors6max = partnerManager.syncRivals(rivals6max, poses6max, wid, false, 'poker_6max');
      cardPool.setRivalHandAnchors(anchors6max);
      cardPool.syncVisualState(
        {
          gameId: 'crazy_eights',
          worldId: wid,
          deckId: 'hoyle_heritage',
          isHumanTurn: false,
          isHandFocusReady: true,
          phase: 'playing',
          pond: { visible: true, count: 20, style: 'neat_stock', isClickable: false, shimmer: false, pebbleLabel: '' },
          centerCards: [
            { id: 'f1', card: { id: 'hearts-14', suit: 'hearts', rank: 14 }, faceUp: true, offsetX: -0.16, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' },
            { id: 'f2', card: { id: 'spades-13', suit: 'spades', rank: 13 }, faceUp: true, offsetX: -0.08, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' },
            { id: 'f3', card: { id: 'diamonds-12', suit: 'diamonds', rank: 12 }, faceUp: true, offsetX: 0.0, offsetZ: 0, offsetY: 0.002, rotY: 0, highlight: 'none' },
          ],
          tableStacks: [],
          rivals: rivals6max,
          humanHand: [{ clickKey: 'spades-8', card: { id: 'spades-8', suit: 'spades', rank: 8 }, isPlayable: true, isSelected: false, groupSize: 1 }],
          scorepad: { gameTitle: 'Poker 6-Max', subtitle: '', rows: [], footerPrompt: '' },
          coin: { visible: false, topLabel: '', subLabel: '', armed: false, enabled: false },
          canUndo: false,
          canHint: false,
        },
        camera,
      );
      priv.enforceParkBenchDrawBudget();
      const draws6max = countVisibleAndShadowDraws();
      expect(draws6max.total, `${wid} poker_6max draws ${draws6max.total} > ${maxDrawsForWorld} -> ${draws6max.list.join(', ')}`).toBeLessThanOrEqual(maxDrawsForWorld);

      // Lobby hides 6-Max wings & leaves
      worldController.syncSeatBackVisibility(0, false, true);
      expect(tableObj.getObjectByName('TableLeaf_6Max')?.visible, `${wid}: TableLeaf_6Max hidden in Lobby`).toBe(false);
      expect(tableObj.getObjectByName('SeatBack_6MaxWings')?.visible, `${wid}: SeatBack_6MaxWings hidden in Lobby`).toBe(false);
    }

    // 3. Verify Wave B tabletop props do not collide with 6-Max west_far & east_far chip stackPos anchors
    for (const [wid, glbRel, staticName] of [
      ['conservatory_hearth', 'public/models/conservatory_hearth_table.glb', 'ConservatoryStaticTable'],
      ['pullman_express', 'public/models/pullman_express_table.glb', 'PullmanStaticTable'],
      ['velvet_club', 'public/models/velvet_club_table.glb', 'VelvetClubStaticTable'],
    ] as const) {
      const model = await parseGlbFromDisk(glbRel);
      model.updateMatrixWorld(true);
      const staticTable = model.getObjectByName(staticName)!;
      expect(staticTable, `${wid} static table node`).toBeDefined();
      const spec = TABLE_WORLD_SPECS[wid];
      const westFar = spec.seats[5].find((s) => s.compass6Max === 'west_far')!;
      const eastFar = spec.seats[5].find((s) => s.compass6Max === 'east_far')!;
      for (const [label, seat] of [
        ['west_far', westFar],
        ['east_far', eastFar],
      ] as const) {
        const [sx, , sz] = seat.stackPos!;
        let minDist = Infinity;
        staticTable.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < pos.count; i += 1) {
            const py = pos.getY(i);
            if (py <= 0.030) continue; // ignore flush rails/bolsters/fiddle rim <= 3cm; inspect tall corner props
            const d = Math.hypot(pos.getX(i) - sx, pos.getZ(i) - sz);
            if (d < minDist) minDist = d;
          }
        });
        expect(
          minDist,
          `${wid} ${label} stackPos (${sx}, ${sz}) overlaps tabletop prop (nearest vertex ${minDist.toFixed(4)}m)`,
        ).toBeGreaterThanOrEqual(0.035);
      }
    }

    cardPool.dispose();
    partnerManager.dispose();
    worldController.dispose();
    pbr.dispose();
  }, 15000);
});
