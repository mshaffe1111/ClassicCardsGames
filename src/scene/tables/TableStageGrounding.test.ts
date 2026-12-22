// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECKS_CATALOG } from '../../core/catalog';
import type { CanonicalWorldId } from '../../core/types';
import { QualityGovernor } from '../QualityGovernor';
import { SurfacePbrLibrary } from './SurfacePbrFactory';
import { TABLE_WORLD_SPECS, WorldTableStageController } from './TableRegistry';

const ROOT = path.resolve(__dirname, '../../..');

function installCanvas2dMock(): void {
  const proto = HTMLCanvasElement.prototype;
  vi.spyOn(proto, 'getContext').mockImplementation(function (this: HTMLCanvasElement, contextId: string) {
    if (contextId !== '2d') return null;
    const w = Math.max(1, this.width || 256);
    const h = Math.max(1, this.height || 256);
    const backing = new Uint8ClampedArray(w * h * 4);
    const gradStub = {
      addColorStop: () => {},
    };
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

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function parseGlbFromDisk(relPath: string): Promise<THREE.Group> {
  const fullPath = path.join(ROOT, relPath);
  const buf = fs.readFileSync(fullPath);
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  const ab = copy.buffer;
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(
      ab,
      '',
      (gltf) => resolve(gltf.scene),
      (err) => reject(err),
    );
  });
}

describe('Wave 1 — 3D Architectural Grounded Room Stage, >= 6:1 Card Contrast & Heirloom Tables', () => {
  beforeEach(() => {
    installCanvas2dMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Eliminates unlit MeshBasicMaterial bullseye floor saucer in favor of lit shadow-receiving PBR room floor + 3D architectural perimeter', () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    const pbr = new SurfacePbrLibrary(8);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 8);

    const stageRoot = scene.getObjectByName('WorldTableStageRoot')!;
    expect(stageRoot).toBeDefined();

    // Locate floor mesh at y = -0.74m and verify it is MeshStandardMaterial with receiveShadow = true (NOT MeshBasicMaterial!)
    const floorMeshes = stageRoot.children.filter(
      (c) => (c as THREE.Mesh).isMesh && Math.abs(c.position.y - -0.74) < 0.001,
    ) as THREE.Mesh[];
    expect(floorMeshes.length).toBe(1);
    const floor = floorMeshes[0];
    expect(floor.receiveShadow).toBe(true);
    expect(floor.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(floor.material).not.toBeInstanceOf(THREE.MeshBasicMaterial);
    floor.geometry.computeBoundingBox();
    expect(floor.geometry.boundingBox!.min.z).toBeGreaterThanOrEqual(-1.60);

    // Verify scenic backdrop proscenium writes depth (never overwritten by floorMesh!)
    const backdropMeshes = stageRoot.children.filter(
      (c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).material instanceof THREE.MeshBasicMaterial && (c as THREE.Mesh).position.y === 0 && c !== floor,
    ) as THREE.Mesh[];
    expect(backdropMeshes.length).toBeGreaterThanOrEqual(1);
    expect((backdropMeshes[0].material as THREE.MeshBasicMaterial).depthWrite).toBe(true);

    // Verify venue switches mount lit PBR floor maps, venue-appropriate rectangular rug visibility, and <= 2 draw-call 3D room wainscoting/balustrade
    const archGroup = stageRoot.getObjectByName('RoomArchitecturalPerimeter') as THREE.Group;
    expect(archGroup).toBeDefined();

    const worlds: CanonicalWorldId[] = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ];
    for (const wid of worlds) {
      ctrl.setFloorWorldOverride(wid);
      const fMat = floor.material as THREE.MeshStandardMaterial;
      expect(fMat.map, `${wid}: missing floor albedo map`).toBeTruthy();
      expect(fMat.normalMap, `${wid}: missing floor Sobel normalMap`).toBeTruthy();
      expect(fMat.roughnessMap, `${wid}: missing floor roughnessMap`).toBeTruthy();
      expect(archGroup.children.length, `${wid}: 3D architectural perimeter should compact to <= 2 meshes`).toBeGreaterThanOrEqual(1);
      expect(archGroup.children.length).toBeLessThanOrEqual(2);

      // Outdoor flagstones, aquarium terrazzo & wall-to-wall Pullman carpet must have zero circular/bullseye overlay rugs
      const hasIndoorRug = wid === 'kitchen_morning' || wid === 'conservatory_hearth' || wid === 'velvet_club';
      expect(pbr.getParlorRugTexture(wid) !== null).toBe(hasIndoorRug);
    }

    ctrl.dispose();
    pbr.dispose();
  }, 15_000);

  it('2. All 6 World Table GLBs + 2 Lobby GLBs plant legs/pedestals & chairs physically onto Y = -0.74m floor and achieve >= 6:1 contrast vs cream cards', async () => {
    const darkestCreamLum = Math.min(...DECKS_CATALOG.map((d) => hexToRelativeLuminance(d.stockHex)));

    const worlds: CanonicalWorldId[] = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ];

    for (const wid of worlds) {
      const spec = TABLE_WORLD_SPECS[wid];
      const model = await parseGlbFromDisk(path.join('public', spec.glbUrl));
      model.updateMatrixWorld(true);

      // A. Table structural chassis must reach floor Y = -0.74m (no legless floating tabletops!)
      const tableBox = new THREE.Box3().setFromObject(model);
      expect(tableBox.min.y, `${wid}: table legs/pedestal must reach floor y=-0.74m`).toBeLessThanOrEqual(-0.73);

      // B. All 3 seated rival chairs must exist and reach floor Y = -0.74m (no disembodied floating backrests!)
      for (const seatName of ['SeatBack_Center', 'SeatBack_Left', 'SeatBack_Right']) {
        const seatObj = model.getObjectByName(seatName);
        expect(seatObj, `${wid}: missing ${seatName}`).toBeDefined();
        const seatBox = new THREE.Box3().setFromObject(seatObj!);
        expect(seatBox.min.y, `${wid} ${seatName}: chair legs/plinth must reach floor y=-0.74m`).toBeLessThanOrEqual(-0.73);
      }

      // C. All heirloom diegetic control nodes & labeled UV plates exist, with ZERO bubblegum-pink eraser colors!
      for (const reqNode of [
        'DiegeticScorepadBody',
        'DiegeticScorepadPage',
        'DiegeticEraser',
        'DiegeticEraserTop',
        'DiegeticLoupe',
        'DiegeticLoupeTop',
        'DiegeticPondPebble',
        'DiegeticPondPebbleTop',
        'DiegeticHookCoin',
        'DiegeticHookCoinTop',
      ]) {
        expect(model.getObjectByName(reqNode), `${wid}: missing ${reqNode}`).toBeDefined();
      }

      // Scan entire world table GLB (including merged static tools) to verify ZERO bubblegum-pink eraser vertex colors!
      let totalDrawPrims = 0;
      model.traverse((node) => {
        const m = node as THREE.Mesh;
        if (!m.isMesh) return;
        totalDrawPrims += 1;
        const cAttr = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (!cAttr) return;
        for (let i = 0; i < cAttr.count; i += 1) {
          const r = cAttr.getX(i);
          const g = cAttr.getY(i);
          const b = cAttr.getZ(i);
          expect(
            r > 0.50 && g > 0.12 && b > 0.14 && r > g * 2.4 && Math.abs(g - b) < 0.04,
            `${wid}: pink eraser vertex color detected (${r},${g},${b})`,
          ).toBe(false);
        }
      });
      // Compacted GLB draw primitives must stay <= 30 (and active visible in-game draws <= 28 on 844x390 mobile!)
      expect(totalDrawPrims, `${wid}: GLB draw primitives ${totalDrawPrims} > 30`).toBeLessThanOrEqual(30);

      // D. Measure central playfield (MasterPlayfieldPBR upward-facing vertices within shrunk inner playfield Math.hypot(x,z)<=0.36) WCAG contrast >= 6.0:1!
      let playfieldLumSum = 0;
      let playfieldSamples = 0;
      model.traverse((node) => {
        const m = node as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (!mat || mat.name !== 'MasterPlayfieldPBR') return;
        const pAttr = m.geometry.getAttribute('position') as THREE.BufferAttribute;
        const nAttr = m.geometry.getAttribute('normal') as THREE.BufferAttribute;
        const cAttr = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (!pAttr || !nAttr || !cAttr) return;
        const vWorld = new THREE.Vector3();
        for (let i = 0; i < pAttr.count; i += 1) {
          if (nAttr.getY(i) < 0.85) continue;
          vWorld.set(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i)).applyMatrix4(m.matrixWorld);
          if (Math.hypot(vWorld.x, vWorld.z) <= 0.36 && vWorld.y >= -0.01) {
            const lr = cAttr.getX(i);
            const lg = cAttr.getY(i);
            const lb = cAttr.getZ(i);
            // Account for 0.88 neutral sRGB (~0.75 linear) PBR albedo map multiplier
            const lum = (0.2126 * lr + 0.7152 * lg + 0.0722 * lb) * 0.78;
            playfieldLumSum += lum;
            playfieldSamples += 1;
          }
        }
      });

      expect(playfieldSamples, `${wid}: found 0 central MasterPlayfieldPBR vertices`).toBeGreaterThan(0);
      const meanPlayfieldLum = playfieldLumSum / playfieldSamples;
      const contrastRatio = (darkestCreamLum + 0.05) / (meanPlayfieldLum + 0.05);
      expect(
        contrastRatio,
        `${wid}: playfield contrast ${contrastRatio.toFixed(2)}:1 < 6.0:1 against cream cards`,
      ).toBeGreaterThanOrEqual(6.0);
    }

    // Also verify both Lobby GLBs are physically grounded down to Y = -0.74m
    for (const lobbyGlb of ['public/models/lobby_oak_table.glb', 'public/models/lobby_hearth_tray.glb']) {
      const lobbyModel = await parseGlbFromDisk(lobbyGlb);
      const box = new THREE.Box3().setFromObject(lobbyModel);
      expect(box.min.y, `${lobbyGlb}: must reach floor y=-0.74m`).toBeLessThanOrEqual(-0.73);
    }
  });

  it('3. SurfacePbrLibrary loads curated 1K PBR sets online & from offline CacheStorage without cold-offline network failures, and QualityGovernor expands floor shadow frustum safely', async () => {
    const origOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    const origCaches = globalThis.caches;
    const createdSrcs: string[] = [];
    const cacheLookups: string[] = [];
    const OrigImage = globalThis.Image;

    class MockImage {
      public crossOrigin = '';
      public width = 64;
      public height = 64;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      private _src = '';
      get src(): string {
        return this._src;
      }
      set src(val: string) {
        this._src = val;
        createdSrcs.push(val);
        queueMicrotask(() => this.onload?.());
      }
    }

    try {
      vi.stubGlobal('Image', MockImage);

      // A. Cold-Offline with empty CacheStorage -> must check CacheStorage and fire ZERO raw network HTTP requests!
      Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
      vi.stubGlobal('caches', {
        match: vi.fn(async (req: string) => {
          cacheLookups.push(req);
          return undefined;
        }),
      });

      const coldOfflineLib = new SurfacePbrLibrary(4);
      expect(coldOfflineLib.getPair('wool_baize').map).toBeTruthy();
      await Promise.resolve();
      expect(
        cacheLookups.some(
          (u) => u.includes('velvet_baize_albedo.webp') || u.includes('felt_baize_neutral.jpg'),
        ),
      ).toBe(true);
      expect(createdSrcs.filter((s) => !s.startsWith('blob:'))).toEqual([]);
      coldOfflineLib.dispose();

      // B. Warm-Offline with CacheStorage hit -> decodes cached Blob via blob: URL offline!
      vi.stubGlobal('caches', {
        match: vi.fn(async () => ({
          ok: true,
          blob: async () => new Blob(['fake'], { type: 'image/jpeg' }),
        })),
      });
      const warmOfflineLib = new SurfacePbrLibrary(4);
      expect(warmOfflineLib.getPair('burled_wood').normalMap).toBeTruthy();
      await new Promise((r) => setTimeout(r, 15));
      expect(
        createdSrcs.some((s) => s.startsWith('blob:') || s.startsWith('data:image/')),
      ).toBe(true);
      warmOfflineLib.dispose();
    } finally {
      vi.stubGlobal('Image', OrigImage);
      vi.stubGlobal('caches', origCaches);
      delete (window.navigator as { onLine?: boolean }).onLine;
      if (origOnLine) {
        Object.defineProperty(Navigator.prototype, 'onLine', origOnLine);
      }
    }

    // Verify QualityGovernor expands tight directional light shadow frustum to cover table & chair legs on the floor
    const dirLight = new THREE.DirectionalLight('#FFE7B4', 2.2);
    dirLight.shadow.camera.left = -1.25;
    dirLight.shadow.camera.right = 1.25;
    dirLight.shadow.camera.top = 1.15;
    dirLight.shadow.camera.bottom = -1.15;
    dirLight.shadow.camera.far = 5.5;

    const fakeRenderer = {
      getPixelRatio: () => 1,
      setPixelRatio: () => {},
      shadowMap: { enabled: true },
    } as unknown as THREE.WebGLRenderer;

    const gov = new QualityGovernor('high');
    gov.applyToRenderer(fakeRenderer, dirLight);
    expect(dirLight.shadow.camera.bottom).toBeLessThanOrEqual(-1.50);
    expect(dirLight.shadow.camera.far).toBeGreaterThanOrEqual(6.0);
  });

  it('4. Edge cases: legacy WorldId aliases, empty/long prompts, boundary particle scales, governor spikes & zero-leak world switching', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
    const root = scene.getObjectByName('WorldTableStageRoot')!;

    // Switch through legacy WorldId aliases ('reef', 'catcafe', 'conservatory', 'diner') + canonical IDs
    for (const wid of ['park_bench', 'reef', 'catcafe', 'conservatory', 'diner', 'velvet_club'] as const) {
      const spec = await ctrl.setWorld(wid);
      expect(spec.id).toBeTruthy();
      const mountedTables = root.children.filter((c) => c.name.startsWith('WorldTable_'));
      expect(mountedTables.length, `Expected exactly 1 mounted table after switching to ${wid}`).toBe(1);
    }

    // Verify all 5 diegetic control raycast proxies are mounted and focusable
    const proxies = ctrl.getControlRaycastProxies();
    expect(proxies.length).toBe(5);
    ctrl.setKeyboardFocusedControl('eraser_undo');
    ctrl.setKeyboardFocusedControl('brass_loupe');
    ctrl.setKeyboardFocusedControl(null);

    // Boundary prompt inputs: empty strings, whitespace-only, FOCUS: prefix, and long wrapped hint
    ctrl.updateDiegeticCoachAndPrompt(null, '   ');
    ctrl.updateDiegeticCoachAndPrompt('FOCUS: Undo Last Card', 'Your Turn');
    ctrl.updateDiegeticCoachAndPrompt(
      'Ask Captain Barnaby for Queens because he revealed a Queen pair two turns ago and holds three cards.',
      '',
    );

    // Empty rows & >4 rows scorepad boundary values
    ctrl.updateScorepadTexture({
      gameTitle: 'Hearts',
      subtitle: 'Hand 1',
      rows: [],
      footerPrompt: '',
    });
    ctrl.updateScorepadTexture({
      gameTitle: 'Hearts',
      subtitle: 'Hand 2',
      rows: [
        { name: 'You', scoreText: '0', detailText: '0 tricks', isActive: true, isLeader: true },
        { name: 'Captain Barnaby', scoreText: '13', detailText: 'Q♠', isActive: false, isLeader: false },
        { name: 'Professor Pip', scoreText: '6', detailText: '6 hearts', isActive: false, isLeader: false },
        { name: 'Aldous', scoreText: '7', detailText: '7 hearts', isActive: false, isLeader: false },
        { name: 'ExtraIgnoredRow', scoreText: '99', detailText: 'overflow', isActive: false, isLeader: false },
      ],
      footerPrompt: 'Lead 2 of Clubs',
    });

    // Pebble & coin visibility toggles + particle boundary clamping
    ctrl.updatePebbleControl(false, '');
    ctrl.updatePebbleControl(true, '24');
    ctrl.updateCoinControl({ visible: true, enabled: true, armed: true, topLabel: 'HOOK', subLabel: 'x2' });
    ctrl.update(1.25, 0.016);

    ctrl.setParticleScale(-5);
    ctrl.setParticleScale(0);
    ctrl.setParticleScale(99);

    ctrl.setTableVisible(false);
    expect(ctrl.getControlRaycastProxies().length).toBe(0);
    ctrl.setTableVisible(true);
    expect(ctrl.getControlRaycastProxies().length).toBe(5);

    // QualityGovernor negative / tab-switch pause spikes (>220ms) must not drop tier, while sustained >32ms drops to battery
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    try {
      Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
      const desktopGov = new QualityGovernor('auto');
      expect(desktopGov.getEffectiveTier()).toBe('high');
      for (let i = 0; i < 40; i += 1) {
        desktopGov.recordFrame(-10, i * 100);
        desktopGov.recordFrame(450, i * 100 + 50);
      }
      expect(desktopGov.getEffectiveTier()).toBe('high');
      // Stage 7 [BUG-GFX-03]: Boot warmup (5500ms) + resetWarmup(nowMs, 3500) prevent false tier drops during asset decode!
      for (let i = 0; i < 30; i += 1) {
        desktopGov.recordFrame(28, 3000 + i * 30);
      }
      expect(desktopGov.getEffectiveTier()).toBe('high');
      // After 5500ms boot warmup settles, sustained >25ms frames drop high -> balanced
      for (let i = 0; i < 30; i += 1) {
        desktopGov.recordFrame(28, 6000 + i * 30);
      }
      expect(desktopGov.getEffectiveTier()).toBe('balanced');
      // Calling resetWarmup on venue/game switch shields the next 3500ms from false drops to battery!
      desktopGov.resetWarmup(9000, 3500);
      for (let i = 0; i < 30; i += 1) {
        desktopGov.recordFrame(42, 9200 + i * 42);
      }
      expect(desktopGov.getEffectiveTier()).toBe('balanced');
      // Once resetWarmup window expires (>12500ms), sustained >38ms frames drop balanced -> battery
      for (let i = 0; i < 30; i += 1) {
        desktopGov.recordFrame(42, 13000 + i * 42);
      }
      expect(desktopGov.getEffectiveTier()).toBe('battery');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origH, configurable: true });
    }

    ctrl.dispose();
    pbr.dispose();
  }, 15_000);

  it('5. True Compass Seating Chair Visibility: syncSeatBackVisibility shows SeatBack_Center for 2P/4P and SeatBack_Left/Right for 3P/4P indoors', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
    await ctrl.setWorld('velvet_club');

    const tableRoot = scene.getObjectByName('WorldTable_velvet_club')!;
    const center = tableRoot.getObjectByName('SeatBack_Center')!;
    const left = tableRoot.getObjectByName('SeatBack_Left')!;
    const right = tableRoot.getObjectByName('SeatBack_Right')!;

    // 0 rivals (Start Screen behind crest) -> all chairs hidden
    ctrl.syncSeatBackVisibility(0, true);
    expect(center.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    // 1 rival (2P match -> North occupied) -> ONLY SeatBack_Center visible
    ctrl.syncSeatBackVisibility(1, false);
    expect(center.visible).toBe(true);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    // 2 rivals (3P match -> West + East occupied) -> SeatBack_Left & SeatBack_Right visible, Center hidden
    ctrl.syncSeatBackVisibility(2, false);
    expect(center.visible).toBe(false);
    expect(left.visible).toBe(true);
    expect(right.visible).toBe(true);

    // 3 rivals (4P match -> West + North + East occupied) -> ALL 3 compass chairs visible
    ctrl.syncSeatBackVisibility(3, true);
    expect(center.visible).toBe(true);
    expect(left.visible).toBe(true);
    expect(right.visible).toBe(true);

    // Lobby override hides all chairs regardless of rivalCount
    ctrl.syncSeatBackVisibility(3, false, true);
    expect(center.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    // Out-of-range boundary values (-1, 4) handle safely
    ctrl.syncSeatBackVisibility(-1, true, false);
    expect(center.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    ctrl.syncSeatBackVisibility(4, false, false);
    expect(center.visible).toBe(true);
    expect(left.visible).toBe(true);
    expect(right.visible).toBe(true);

    ctrl.dispose();
    pbr.dispose();
  }, 15_000);

  it('6. Cold-offline non-precached venue switching uses cached hero GLB fallback without network fetches and replaces stale previous-venue backdrops', async () => {
    const origOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    const origCaches = globalThis.caches;

    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    const networkGlbSpy = vi.spyOn(loader, 'loadAsync').mockRejectedValue(new Error('ERR_INTERNET_DISCONNECTED'));

    const parkGlbBuf = fs.readFileSync(path.join(ROOT, 'public/models/park_bench_table.glb'));
    const parkCopy = new Uint8Array(parkGlbBuf.byteLength);
    parkCopy.set(parkGlbBuf);
    const parkArrayBuffer: ArrayBuffer = parkCopy.buffer;

    try {
      Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
      vi.stubGlobal('caches', {
        match: vi.fn(async (req: string, opts?: CacheQueryOptions) => {
          // Simulate Workbox precache hit ONLY for park_bench_table.glb via ignoreSearch
          if (opts?.ignoreSearch && req.includes('park_bench_table.glb')) {
            return {
              ok: true,
              arrayBuffer: async () => parkArrayBuffer,
              blob: async () => new Blob([parkArrayBuffer], { type: 'model/gltf-binary' }),
            };
          }
          return undefined;
        }),
      });

      const pbr = new SurfacePbrLibrary(4);
      const ctrl = new WorldTableStageController(scene, loader, pbr, 4);
      const root = scene.getObjectByName('WorldTableStageRoot')!;

      // Switch across precached park_bench -> uncached aquarium_slate -> uncached velvet_club while cold-offline!
      for (const wid of ['park_bench', 'aquarium_slate', 'velvet_club'] as const) {
        const spec = await ctrl.setWorld(wid);
        await new Promise((r) => setTimeout(r, 15));
        expect(spec.id).toBe(wid);

        // Zero raw network GLTF fetches fired while offline!
        expect(networkGlbSpy).not.toHaveBeenCalled();

        // 3D table remains mounted (never destroyed!) and renamed to active venue
        const mounted = root.children.filter((c) => c.name === `WorldTable_${wid}`);
        expect(mounted).toHaveLength(1);

        // Backdrop updates to active venue's procedural living world (park_bench) or atmospheric fallback without stale URL!
        const bd = ctrl.getBackdropState();
        const diag = ctrl.getLivingWorldDiagnostics();
        if (wid === 'park_bench') {
          expect(bd).toEqual({ url: 'procedural://park_bench', isFallback: false });
          expect(diag.isRealTimeLivingWorld).toBe(true);
          expect(diag.hasStaticPhotoBackdrop).toBe(false);
        } else {
          expect(bd.url).toBe(spec.backdropUrl);
          expect(bd.isFallback).toBe(true);
          expect(diag.isRealTimeLivingWorld).toBe(false);
          expect(diag.hasStaticPhotoBackdrop).toBe(true);
        }
      }

      ctrl.dispose();
      pbr.dispose();
    } finally {
      vi.stubGlobal('caches', origCaches);
      delete (window.navigator as { onLine?: boolean }).onLine;
      if (origOnLine) {
        Object.defineProperty(Navigator.prototype, 'onLine', origOnLine);
      }
    }
  });
});
