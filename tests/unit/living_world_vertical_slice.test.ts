// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECKS_CATALOG, WORLDS_CATALOG, resolveWorldId } from '../../src/core/catalog';
import type { CanonicalWorldId, WorldId } from '../../src/core/types';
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
      ellipse: () => {},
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

describe('Living-World Locations & Park Bench Vertical Slice (M4)', () => {
  beforeEach(() => {
    installCanvas2dMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. WORLDS_CATALOG contains the 6 active living-world venues, excludes catcafe/diner, and preserves legacy resolveWorldId() mappings', () => {
    const ids = WORLDS_CATALOG.map((w) => w.id);
    const expectedActive: CanonicalWorldId[] = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ];
    expect(ids).toEqual(expectedActive);
    expect(ids).not.toContain('catcafe');
    expect(ids).not.toContain('diner');
    expect(ids).not.toContain('reef');
    expect(ids).not.toContain('conservatory');

    const legacyMap: Array<[WorldId, CanonicalWorldId]> = [
      ['catcafe', 'kitchen_morning'],
      ['diner', 'pullman_express'],
      ['reef', 'aquarium_slate'],
      ['conservatory', 'conservatory_hearth'],
      ['park_bench', 'park_bench'],
      ['kitchen_morning', 'kitchen_morning'],
      ['aquarium_slate', 'aquarium_slate'],
      ['conservatory_hearth', 'conservatory_hearth'],
      ['pullman_express', 'pullman_express'],
      ['velvet_club', 'velvet_club'],
    ];
    for (const [input, expected] of legacyMap) {
      expect(resolveWorldId(input)).toBe(expected);
    }
  });

  it('2. park_bench_table.glb has zero casino brass/inlay grid nodes, <= 2 materials on ParkBenchStaticTable, 6-max leaf/wings, Y=-0.74m grounding, and >= 6.0:1 contrast', async () => {
    const model = await parseGlbFromDisk('public/models/park_bench_table.glb');
    model.updateMatrixWorld(true);

    // Zero inlay_dividers / casino brass grid nodes or BrassTrim material
    const forbiddenNodes: string[] = [];
    const forbiddenBrassMats: string[] = [];
    model.traverse((obj) => {
      if (/inlay_?divider|brass_?trim|betting_?box/i.test(obj.name)) {
        forbiddenNodes.push(obj.name);
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat && /brass_?trim/i.test(mat.name || '')) {
            forbiddenBrassMats.push(`${obj.name}:${mat.name}`);
          }
        }
      }
    });
    expect(forbiddenNodes, 'park_bench_table.glb must have zero casino inlay/betting-box nodes').toEqual([]);
    expect(forbiddenBrassMats, 'park_bench_table.glb must not use BrassTrim casino lines').toEqual([]);

    // Strictly <= 2 materials (and <= 2 primitives) on ParkBenchStaticTable
    const staticRoot = model.getObjectByName('ParkBenchStaticTable');
    expect(staticRoot, 'Missing ParkBenchStaticTable node').toBeDefined();
    const staticMaterials = new Set<string>();
    let staticMeshCount = 0;
    staticRoot!.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      staticMeshCount += 1;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        staticMaterials.add(mat?.name || 'unnamed');
      }
    });
    expect(staticMeshCount).toBeGreaterThanOrEqual(1);
    expect(staticMeshCount).toBeLessThanOrEqual(2);
    expect(staticMaterials.size).toBeLessThanOrEqual(2);
    expect(staticMaterials.has('MasterPlayfieldPBR')).toBe(true);

    // Modular 6-max nodes & classic chairs present
    const requiredNodes = [
      'TableLeaf_6Max',
      'SeatBack_6MaxWings',
      'SeatBack_Center',
      'SeatBack_Left',
      'SeatBack_Right',
    ];
    for (const nodeName of requiredNodes) {
      expect(model.getObjectByName(nodeName), `Missing ${nodeName} in park_bench_table.glb`).toBeDefined();
    }

    // Grounded to Y = -0.74m
    const overallBox = new THREE.Box3().setFromObject(model);
    expect(overallBox.min.y).toBeLessThanOrEqual(-0.73);
    expect(overallBox.min.y).toBeGreaterThanOrEqual(-0.78);

    for (const seatName of ['SeatBack_Center', 'SeatBack_Left', 'SeatBack_Right', 'SeatBack_6MaxWings']) {
      const seatObj = model.getObjectByName(seatName)!;
      const seatBox = new THREE.Box3().setFromObject(seatObj);
      expect(seatBox.min.y, `${seatName} must reach floor Y = -0.74m`).toBeLessThanOrEqual(-0.73);
      expect(seatBox.min.y, `${seatName} must not sink below floor`).toBeGreaterThanOrEqual(-0.78);
    }

    // TableLeaf_6Max expands table along X cleanly beyond classic_4 footprint (0.92m -> 1.16m)
    const leafBox = new THREE.Box3().setFromObject(model.getObjectByName('TableLeaf_6Max')!);
    expect(leafBox.min.x).toBeLessThan(-0.46);
    expect(leafBox.max.x).toBeGreaterThan(0.46);

    // Playfield WCAG contrast >= 6.0:1 against darkest cream card stock
    const darkestCreamLum = Math.min(...DECKS_CATALOG.map((d) => hexToRelativeLuminance(d.stockHex)));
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
          playfieldLumSum += (0.2126 * lr + 0.7152 * lg + 0.0722 * lb) * 0.78;
          playfieldSamples += 1;
        }
      }
    });
    expect(playfieldSamples).toBeGreaterThan(0);
    const meanPlayfieldLum = playfieldLumSum / playfieldSamples;
    const contrastRatio = (darkestCreamLum + 0.05) / (meanPlayfieldLum + 0.05);
    expect(contrastRatio, `Playfield contrast ${contrastRatio.toFixed(2)}:1 < 6.0:1`).toBeGreaterThanOrEqual(6.0);
  });

  it('3. TABLE_WORLD_SPECS defines seats[1..5] and pokerAnchors across all 6 specs, with full 6-max horseshoe & board anchors on park_bench', () => {
    const allWorlds: CanonicalWorldId[] = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
    ];
    for (const wid of allWorlds) {
      const spec = TABLE_WORLD_SPECS[wid];
      expect(spec.seats[1]).toHaveLength(1);
      expect(spec.seats[2]).toHaveLength(2);
      expect(spec.seats[3]).toHaveLength(3);
      expect(spec.seats[4]).toHaveLength(4);
      expect(spec.seats[5]).toHaveLength(5);

      expect(spec.pokerAnchors).toBeDefined();
      expect(spec.pokerAnchors.communitySlots).toHaveLength(5);
      expect(spec.pokerAnchors.sidePotPositions.length).toBeGreaterThanOrEqual(1);
      expect(spec.pokerAnchors.communityCardScale).toBeGreaterThan(0.4);
      expect(spec.pokerAnchors.holeCardSpacingM).toBeGreaterThan(0.02);
    }

    const park = TABLE_WORLD_SPECS.park_bench;
    const xs = park.pokerAnchors.communitySlots.map((p) => p[0]);
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
    expect(park.pokerAnchors.mainPotPos[2]).toBeGreaterThan(park.pokerAnchors.communitySlots[0][2]);

    const compasses = park.seats[5].map((s) => s.compass6Max);
    expect(compasses).toEqual(['west_near', 'west_far', 'north', 'east_far', 'east_near']);
    for (const seat of park.seats[5]) {
      expect(seat.betZonePos).toBeDefined();
      expect(seat.stackPos).toBeDefined();
      expect(seat.dealerPuckPos).toBeDefined();
    }
  });

  it('4. WorldTableStageController mounts park_bench as a procedural living world and enforces classic_4 vs poker_6max visibility contracts', async () => {
    const scene = new THREE.Scene();
    const loader = new GLTFLoader();
    vi.spyOn(loader, 'loadAsync').mockImplementation(async (url: string) => {
      const cleanRel = path.join('public', url.replace(/^\.\//, ''));
      const parsedScene = await parseGlbFromDisk(cleanRel);
      return { scene: parsedScene } as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
    });

    const pbr = new SurfacePbrLibrary(4);
    const ctrl = new WorldTableStageController(scene, loader, pbr, 4);

    await ctrl.setWorld('park_bench');
    expect(ctrl.isProceduralLivingWorld('park_bench')).toBe(true);
    expect(ctrl.getBackdropState()).toEqual({ url: 'procedural://park_bench', isFallback: false });

    const diag0 = ctrl.getLivingWorldDiagnostics();
    expect(diag0.worldId).toBe('park_bench');
    expect(diag0.isRealTimeLivingWorld).toBe(true);
    expect(diag0.hasStaticPhotoBackdrop).toBe(false);
    expect(diag0.activeLayoutMode).toBe('classic_4');

    ctrl.update(1.5, 0.016);
    expect(ctrl.getLivingWorldDiagnostics().animatedUniformTime).toBeGreaterThan(0);

    const tableRoot = scene.getObjectByName('WorldTable_park_bench')!;
    expect(tableRoot).toBeDefined();
    const leaf = tableRoot.getObjectByName('TableLeaf_6Max')!;
    const wings = tableRoot.getObjectByName('SeatBack_6MaxWings')!;
    const center = tableRoot.getObjectByName('SeatBack_Center')!;
    const left = tableRoot.getObjectByName('SeatBack_Left')!;
    const right = tableRoot.getObjectByName('SeatBack_Right')!;

    // classic_4 contract
    expect(ctrl.getTableLayoutMode()).toBe('classic_4');
    ctrl.syncSeatBackVisibility(3, false, false);
    expect(leaf.visible).toBe(false);
    expect(wings.visible).toBe(false);
    expect(center.visible).toBe(true);
    expect(left.visible).toBe(true);
    expect(right.visible).toBe(true);

    // Lobby hides all chairs in classic_4
    ctrl.syncSeatBackVisibility(3, false, true);
    expect(center.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    // poker_6max contract (table/showcase mode: isLobby = false)
    // Seamless 6-Max widening scales the main cedar table natively instead of bolting untextured side leaf flaps!
    ctrl.setTableLayoutMode('poker_6max');
    expect(ctrl.getTableLayoutMode()).toBe('poker_6max');
    expect(ctrl.getLivingWorldDiagnostics().activeLayoutMode).toBe('poker_6max');
    ctrl.syncSeatBackVisibility(5, false, false);
    expect(leaf.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);
    expect(center.visible).toBe(true);
    expect(wings.visible).toBe(true);

    // Lobby hides all chairs in poker_6max too while keeping leaf modularly toggled
    ctrl.syncSeatBackVisibility(5, false, true);
    expect(center.visible).toBe(false);
    expect(wings.visible).toBe(false);
    expect(left.visible).toBe(false);
    expect(right.visible).toBe(false);

    // Rapid 10x world switching keeps single mounted table and returns cleanly to park_bench living world
    for (let i = 0; i < 5; i += 1) {
      await ctrl.setWorld('velvet_club');
      await ctrl.setWorld('park_bench');
    }
    const stageRoot = scene.getObjectByName('WorldTableStageRoot')!;
    const mountedTables = stageRoot.children.filter((c) => c.name.startsWith('WorldTable_'));
    expect(mountedTables).toHaveLength(1);
    expect(ctrl.getLivingWorldDiagnostics().hasStaticPhotoBackdrop).toBe(false);

    ctrl.dispose();
    pbr.dispose();
  }, 15000);
});
