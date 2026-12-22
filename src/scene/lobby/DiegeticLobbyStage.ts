import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getDeckDef, resolveDeckId } from '../../core/catalog';
import type { CanonicalDeckId, DeckDef, DeckId, GameId, MascotId, WorldId } from '../../core/types';
import { loadOfflineSafeHtmlImage } from '../../pwa/offlineImages';
import { withAssetVersion } from '../assetVersion';
import type { SurfacePbrLibrary } from '../tables/SurfacePbrFactory';

export type LobbyUtilityId = 'worlds' | 'partners' | 'rules_daily' | 'audio';

export type LobbyHitAction =
  | { kind: 'game'; gameId: GameId }
  | { kind: 'box_deal'; gameId: GameId }
  | { kind: 'utility'; utilityId: LobbyUtilityId };

const DEAL_CARD_COUNT = 7;

export const TUCK_BOX_WIDTH_M = 0.072;
export const TUCK_BOX_HEIGHT_M = 0.022;
export const TUCK_BOX_DEPTH_M = 0.098;
export const TUCK_BOX_WORLD_POS: readonly [number, number, number] = [0.192, 0.013, 0.018];
export const TUCK_BOX_ROT_Y = -0.24;

const TUCK_BOX_REST_LOCAL_Y = 0.0108;
const TUCK_BOX_GROUP_Y = TUCK_BOX_WORLD_POS[1] - TUCK_BOX_REST_LOCAL_Y; // 0.0022m flush on tabletop
const TUCK_BOX_SHADOW_BASE_OPACITY = 0.50;
const TUCK_BOX_BOUNCE_DURATION_SEC = 0.26;

// UV layout inside our single 512x512 Collector Tuck Box CanvasTexture (flipY = true)
const COVER_U0 = 8 / 512;
const COVER_U1 = 356 / 512;
const COVER_V0 = 1 - 496 / 512;
const COVER_V1 = 1 - 16 / 512;
const SPINE_U0 = 376 / 512;
const SPINE_U1 = 500 / 512;
const SPINE_V0 = 0.04;
const SPINE_V1 = 0.96;

/**
 * Builds a lean, 1-draw-call beveled cardstock Collector Tuck Box (44 triangles) with
 * mathematically verified outward winding and dedicated cover vs. gilt-spine UV panels.
 */
function buildBeveledTuckBoxGeometry(
  width = TUCK_BOX_WIDTH_M,
  height = TUCK_BOX_HEIGHT_M,
  depth = TUCK_BOX_DEPTH_M,
  bevel = 0.0022,
): THREE.BufferGeometry {
  const hx = width * 0.5;
  const hy = height * 0.5;
  const hz = depth * 0.5;
  const b = Math.min(bevel, hx * 0.3, hy * 0.35, hz * 0.3);
  const ix = hx - b;
  const iy = hy - b;
  const iz = hz - b;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const a = new THREE.Vector3();
  const bVec = new THREE.Vector3();
  const cVec = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  type Pt3 = readonly [number, number, number];
  type Pt2 = readonly [number, number];

  const pushTri = (
    p0: Pt3,
    p1: Pt3,
    p2: Pt3,
    uv0: Pt2,
    uv1: Pt2,
    uv2: Pt2,
    expectedNormal: Pt3,
  ): void => {
    a.set(p0[0], p0[1], p0[2]);
    bVec.set(p1[0], p1[1], p1[2]);
    cVec.set(p2[0], p2[1], p2[2]);
    ab.subVectors(bVec, a);
    ac.subVectors(cVec, a);
    cross.crossVectors(ab, ac);
    nTmp.set(expectedNormal[0], expectedNormal[1], expectedNormal[2]).normalize();
    const flip = cross.dot(nTmp) < 0;

    const base = positions.length / 3;
    const verts = flip ? [p0, p2, p1] : [p0, p1, p2];
    const tcs = flip ? [uv0, uv2, uv1] : [uv0, uv1, uv2];
    for (let i = 0; i < 3; i += 1) {
      positions.push(verts[i][0], verts[i][1], verts[i][2]);
      normals.push(nTmp.x, nTmp.y, nTmp.z);
      uvs.push(tcs[i][0], tcs[i][1]);
    }
    indices.push(base, base + 1, base + 2);
  };

  const pushQuad = (
    p0: Pt3,
    p1: Pt3,
    p2: Pt3,
    p3: Pt3,
    uv0: Pt2,
    uv1: Pt2,
    uv2: Pt2,
    uv3: Pt2,
    expectedNormal: Pt3,
  ): void => {
    pushTri(p0, p1, p2, uv0, uv1, uv2, expectedNormal);
    pushTri(p0, p2, p3, uv0, uv2, uv3, expectedNormal);
  };

  // Cover top inner quad (right-reading upright facing South player camera!)
  const tNW: Pt3 = [-ix, hy, -iz];
  const tNE: Pt3 = [ix, hy, -iz];
  const tSE: Pt3 = [ix, hy, iz];
  const tSW: Pt3 = [-ix, hy, iz];

  // Upper shoulder octagon (y = +iy)
  const uN_W: Pt3 = [-ix, iy, -hz];
  const uN_E: Pt3 = [ix, iy, -hz];
  const uE_N: Pt3 = [hx, iy, -iz];
  const uE_S: Pt3 = [hx, iy, iz];
  const uS_E: Pt3 = [ix, iy, hz];
  const uS_W: Pt3 = [-ix, iy, hz];
  const uW_S: Pt3 = [-hx, iy, iz];
  const uW_N: Pt3 = [-hx, iy, -iz];

  // Lower shoulder octagon (y = -iy)
  const lN_W: Pt3 = [-ix, -iy, -hz];
  const lN_E: Pt3 = [ix, -iy, -hz];
  const lE_N: Pt3 = [hx, -iy, -iz];
  const lE_S: Pt3 = [hx, -iy, iz];
  const lS_E: Pt3 = [ix, -iy, hz];
  const lS_W: Pt3 = [-ix, -iy, hz];
  const lW_S: Pt3 = [-hx, -iy, iz];
  const lW_N: Pt3 = [-hx, -iy, -iz];

  // Bottom inner quad (y = -hy)
  const bNW: Pt3 = [-ix, -hy, -iz];
  const bNE: Pt3 = [ix, -hy, -iz];
  const bSE: Pt3 = [ix, -hy, iz];
  const bSW: Pt3 = [-ix, -hy, iz];

  // 1. Top cover face
  const cPadU = 0.008;
  const cPadV = 0.008;
  pushQuad(
    tNW,
    tSW,
    tSE,
    tNE,
    [COVER_U0 + cPadU, COVER_V1 - cPadV],
    [COVER_U0 + cPadU, COVER_V0 + cPadV],
    [COVER_U1 - cPadU, COVER_V0 + cPadV],
    [COVER_U1 - cPadU, COVER_V1 - cPadV],
    [0, 1, 0],
  );

  // 2. Top chamfer bevel collars (blends outer cardstock border seamlessly)
  pushQuad(
    tNW,
    tNE,
    uN_E,
    uN_W,
    [COVER_U0 + cPadU, COVER_V1 - cPadV],
    [COVER_U1 - cPadU, COVER_V1 - cPadV],
    [COVER_U1, COVER_V1],
    [COVER_U0, COVER_V1],
    [0, 1, -1],
  );
  pushQuad(
    tNE,
    tSE,
    uE_S,
    uE_N,
    [COVER_U1 - cPadU, COVER_V1 - cPadV],
    [COVER_U1 - cPadU, COVER_V0 + cPadV],
    [COVER_U1, COVER_V0],
    [COVER_U1, COVER_V1],
    [1, 1, 0],
  );
  pushQuad(
    tSE,
    tSW,
    uS_W,
    uS_E,
    [COVER_U1 - cPadU, COVER_V0 + cPadV],
    [COVER_U0 + cPadU, COVER_V0 + cPadV],
    [COVER_U0, COVER_V0],
    [COVER_U1, COVER_V0],
    [0, 1, 1],
  );
  pushQuad(
    tSW,
    tNW,
    uW_N,
    uW_S,
    [COVER_U0 + cPadU, COVER_V0 + cPadV],
    [COVER_U0 + cPadU, COVER_V1 - cPadV],
    [COVER_U0, COVER_V1],
    [COVER_U0, COVER_V0],
    [-1, 1, 0],
  );

  // 3. Top 4 corner bevel tris
  pushTri(tNW, uN_W, uW_N, [COVER_U0 + cPadU, COVER_V1 - cPadV], [COVER_U0, COVER_V1], [COVER_U0, COVER_V1], [-1, 1, -1]);
  pushTri(tNE, uE_N, uN_E, [COVER_U1 - cPadU, COVER_V1 - cPadV], [COVER_U1, COVER_V1], [COVER_U1, COVER_V1], [1, 1, -1]);
  pushTri(tSE, uS_E, uE_S, [COVER_U1 - cPadU, COVER_V0 + cPadV], [COVER_U1, COVER_V0], [COVER_U1, COVER_V0], [1, 1, 1]);
  pushTri(tSW, uW_S, uS_W, [COVER_U0 + cPadU, COVER_V0 + cPadV], [COVER_U0, COVER_V0], [COVER_U0, COVER_V0], [-1, 1, 1]);

  // 4. Four cardstock side walls (mapped to gilt spine strip)
  const sUV00: Pt2 = [SPINE_U0, SPINE_V0];
  const sUV10: Pt2 = [SPINE_U1, SPINE_V0];
  const sUV11: Pt2 = [SPINE_U1, SPINE_V1];
  const sUV01: Pt2 = [SPINE_U0, SPINE_V1];
  pushQuad(uN_W, uN_E, lN_E, lN_W, sUV01, sUV11, sUV10, sUV00, [0, 0, -1]);
  pushQuad(uE_N, uE_S, lE_S, lE_N, sUV01, sUV11, sUV10, sUV00, [1, 0, 0]);
  pushQuad(uS_E, uS_W, lS_W, lS_E, sUV01, sUV11, sUV10, sUV00, [0, 0, 1]);
  pushQuad(uW_S, uW_N, lW_N, lW_S, sUV01, sUV11, sUV10, sUV00, [-1, 0, 0]);

  // 5. Four vertical corner bevel strips
  pushQuad(uW_N, uN_W, lN_W, lW_N, sUV01, sUV01, sUV00, sUV00, [-1, 0, -1]);
  pushQuad(uN_E, uE_N, lE_N, lN_E, sUV11, sUV11, sUV10, sUV10, [1, 0, -1]);
  pushQuad(uE_S, uS_E, lS_E, lE_S, sUV11, sUV11, sUV10, sUV10, [1, 0, 1]);
  pushQuad(uS_W, uW_S, lW_S, lS_W, sUV01, sUV01, sUV00, sUV00, [-1, 0, 1]);

  // 6. Bottom chamfer bevel collars + bottom 4 corner tris + bottom face
  pushQuad(lN_W, lN_E, bNE, bNW, sUV00, sUV10, sUV10, sUV00, [0, -1, -1]);
  pushQuad(lE_N, lE_S, bSE, bNE, sUV00, sUV10, sUV10, sUV00, [1, -1, 0]);
  pushQuad(lS_E, lS_W, bSW, bSE, sUV00, sUV10, sUV10, sUV00, [0, -1, 1]);
  pushQuad(lW_S, lW_N, bNW, bSW, sUV00, sUV10, sUV10, sUV00, [-1, -1, 0]);

  pushTri(bNW, lW_N, lN_W, sUV00, sUV00, sUV00, [-1, -1, -1]);
  pushTri(bNE, lN_E, lE_N, sUV10, sUV10, sUV10, [1, -1, -1]);
  pushTri(bSE, lE_S, lS_E, sUV10, sUV10, sUV10, [1, -1, 1]);
  pushTri(bSW, lS_W, lW_S, sUV00, sUV00, sUV00, [-1, -1, 1]);

  pushQuad(bNW, bNE, bSE, bSW, sUV01, sUV11, sUV10, sUV00, [0, -1, 0]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Second-0 Living Lobby 3D stage:
 * - Crisp 1-draw-call beveled 3D Collector Tuck Box resting on the lit tabletop with
 *   dynamic deck cover art (`tuck_box.webp` + graceful procedural fallback) & soft contact shadow.
 * - Lightweight 7-card parabolic deal-burst InstancedMesh revealed exclusively during
 *   `triggerDealOpenAnimation()` for silky Lobby -> Match transitions.
 */
export class DiegeticLobbyStage {
  private readonly parentScene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly maxAnisotropy: number;
  private isPortraitLayout = false;
  private disposed = false;

  private dealBurstActive = false;
  private dealBurstElapsedSec = 0;
  private dealBurstDurationSec = 0.65;
  private readonly dealBurstOrigin = new THREE.Vector3(0, 0.06, -0.02);

  private readonly dealCardsMesh: THREE.InstancedMesh;
  private readonly dealCardTex: THREE.CanvasTexture;
  private readonly dummy = new THREE.Object3D();

  // 3D Collector Tuck Box + grounded soft tabletop contact shadow
  private readonly tuckBoxGroup = new THREE.Group();
  private readonly tuckBoxMesh: THREE.Mesh;
  private readonly tuckBoxShadowMesh: THREE.Mesh;
  private readonly tuckBoxCanvas: HTMLCanvasElement;
  private readonly tuckBoxTexSize: number;
  private readonly tuckBoxTex: THREE.CanvasTexture;
  private readonly tuckBoxShadowTex: THREE.CanvasTexture;
  private activeDeckId: CanonicalDeckId = 'hoyle_heritage';
  private deckPreviewSeq = 0;
  private tuckBoxBounceActive = false;
  private tuckBoxBounceElapsedSec = 0;

  constructor(
    parentScene: THREE.Scene,
    _loader: GLTFLoader,
    _pbrLibrary: SurfacePbrLibrary,
    maxAnisotropy = 4,
  ) {
    this.parentScene = parentScene;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'DiegeticLobbyStageRoot';
    this.root.visible = false;
    parentScene.add(this.root);

    // 1. Parabolic 7-card deal-open burst (hidden until triggerDealOpenAnimation runs -> 0 draws at rest!)
    this.dealCardTex = this.makeFlyingDealCardTexture();
    const dealGeom = new THREE.BoxGeometry(0.105, 0.0024, 0.148);
    const dealMat = new THREE.MeshStandardMaterial({
      map: this.dealCardTex,
      roughness: 0.55,
      metalness: 0.08,
    });
    this.dealCardsMesh = new THREE.InstancedMesh(dealGeom, dealMat, DEAL_CARD_COUNT);
    this.dealCardsMesh.name = 'LobbyDealBurstCards';
    this.dealCardsMesh.visible = false;
    this.dealCardsMesh.castShadow = true;
    this.dealCardsMesh.frustumCulled = false;
    this.root.add(this.dealCardsMesh);

    // 2. Crisp 1-draw-call beveled 3D Collector Tuck Box + soft grounded contact shadow
    // Ultra-crisp 1024x1024 mipmapped collector tuck box (696x960 cover plate -> razor typography at close-up Lobby framing!)
    this.tuckBoxTexSize = 1024;
    this.tuckBoxCanvas = document.createElement('canvas');
    this.tuckBoxCanvas.width = this.tuckBoxTexSize;
    this.tuckBoxCanvas.height = this.tuckBoxTexSize;
    this.paintTuckBoxFallback(getDeckDef(this.activeDeckId));

    this.tuckBoxTex = new THREE.CanvasTexture(this.tuckBoxCanvas);
    this.tuckBoxTex.colorSpace = THREE.SRGBColorSpace;
    this.tuckBoxTex.flipY = true;
    this.tuckBoxTex.generateMipmaps = true;
    this.tuckBoxTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tuckBoxTex.magFilter = THREE.LinearFilter;
    this.tuckBoxTex.anisotropy = this.maxAnisotropy;

    const tuckGeom = buildBeveledTuckBoxGeometry();
    const tuckMat = new THREE.MeshStandardMaterial({
      map: this.tuckBoxTex,
      roughness: 0.68,
      metalness: 0.08,
      envMapIntensity: 0.26,
    });
    this.tuckBoxMesh = new THREE.Mesh(tuckGeom, tuckMat);
    this.tuckBoxMesh.name = 'LobbyCollectorTuckBox';
    this.tuckBoxMesh.position.set(0, TUCK_BOX_REST_LOCAL_Y, 0);
    // Grounded via shared 1-draw-call V3GroundingContactBatch shadow quad (keeps Lobby strictly <= 16 draws with full hero grounding!)
    this.tuckBoxMesh.castShadow = false;
    this.tuckBoxMesh.receiveShadow = true;
    this.tuckBoxMesh.userData.lobbySpatialTarget = 'deck_tuck_box';

    this.tuckBoxShadowTex = this.makeTuckBoxContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.tuckBoxShadowTex,
      transparent: true,
      opacity: TUCK_BOX_SHADOW_BASE_OPACITY,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.tuckBoxShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(TUCK_BOX_WIDTH_M + 0.032, TUCK_BOX_DEPTH_M + 0.032),
      shadowMat,
    );
    // Real 3D directional castShadow on tuckBoxMesh now grounds the Collector Tuck Box cleanly (saves 1 Lobby draw call -> <= 16 draws!)
    this.tuckBoxShadowMesh.visible = false;
    this.tuckBoxShadowMesh.name = 'LobbyCollectorTuckBoxShadow';
    this.tuckBoxShadowMesh.rotation.x = -Math.PI * 0.5;
    this.tuckBoxShadowMesh.position.set(0.002, 0.0002, 0.003);
    this.tuckBoxShadowMesh.castShadow = false;
    this.tuckBoxShadowMesh.receiveShadow = false;

    this.tuckBoxGroup.name = 'LobbyCollectorTuckBoxGroup';
    this.tuckBoxGroup.position.set(TUCK_BOX_WORLD_POS[0], TUCK_BOX_GROUP_Y, TUCK_BOX_WORLD_POS[2]);
    this.tuckBoxGroup.rotation.y = TUCK_BOX_ROT_Y;
    this.tuckBoxGroup.add(this.tuckBoxShadowMesh);
    this.tuckBoxGroup.add(this.tuckBoxMesh);
    this.root.add(this.tuckBoxGroup);
  }

  private makeFlyingDealCardTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 360;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#F3E8D0';
      ctx.fillRect(0, 0, 256, 360);
      ctx.fillStyle = '#7C1921';
      ctx.fillRect(16, 16, 224, 328);
      ctx.strokeStyle = '#E6BD64';
      ctx.lineWidth = 6;
      ctx.strokeRect(26, 26, 204, 308);
      ctx.fillStyle = '#F7DBA0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 30px Georgia, serif';
      ctx.fillText('THE CLASSICS', 128, 180);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  private makeTuckBoxContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 32, 32);
      const grad = ctx.createRadialGradient(16, 16, 5, 16, 16, 15.5);
      grad.addColorStop(0.0, 'rgba(12, 8, 5, 0.88)');
      grad.addColorStop(0.58, 'rgba(12, 8, 5, 0.56)');
      grad.addColorStop(0.84, 'rgba(12, 8, 5, 0.18)');
      grad.addColorStop(1.0, 'rgba(12, 8, 5, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  private paintTuckBoxSpine(ctx: CanvasRenderingContext2D, deck: DeckDef): void {
    // Rich deck-colored cardstock spine + antique gilt double rule (UV panel x = 364..512)
    ctx.fillStyle = deck.primaryColor;
    ctx.fillRect(364, 0, 148, 512);
    ctx.fillStyle = deck.stockEdgeHex;
    ctx.fillRect(368, 8, 140, 496);
    ctx.fillStyle = deck.primaryColor;
    ctx.fillRect(374, 14, 128, 484);

    // Double gilt spine pinstripes & center tuck-flap notch highlight
    ctx.strokeStyle = deck.trimColor || deck.foilHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(386, 28, 104, 456);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(394, 38, 88, 436);

    ctx.fillStyle = deck.foilHex;
    ctx.beginPath();
    ctx.arc(438, 256, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  private paintTuckBoxFallback(deck: DeckDef): void {
    const ctx = this.tuckBoxCanvas.getContext('2d');
    if (!ctx) return;
    const sc = this.tuckBoxTexSize / 512;
    ctx.save();
    ctx.scale(sc, sc);
    ctx.fillStyle = deck.primaryColor;
    ctx.fillRect(0, 0, 512, 512);

    // Cover cardstock panel (x = 8..356, y = 16..496)
    ctx.fillStyle = deck.stockHex;
    ctx.fillRect(8, 16, 348, 480);
    ctx.fillStyle = deck.primaryColor;
    ctx.fillRect(20, 28, 324, 456);

    // Gilt heirloom double frame
    ctx.strokeStyle = deck.trimColor || deck.foilHex;
    ctx.lineWidth = 5;
    ctx.strokeRect(34, 42, 296, 428);
    ctx.lineWidth = 2;
    ctx.strokeRect(46, 54, 272, 404);

    // Center crest medallion & deck title
    ctx.fillStyle = deck.stockHex;
    ctx.beginPath();
    ctx.arc(182, 210, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = deck.foilHex;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = deck.primaryColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 52px Georgia, serif';
    ctx.fillText('♠', 182, 212);

    ctx.fillStyle = deck.stockHex;
    ctx.font = 'bold 20px Georgia, serif';
    const shortTitle = deck.name.length > 22 ? `${deck.name.slice(0, 21)}…` : deck.name;
    ctx.fillText(shortTitle, 182, 336);

    ctx.fillStyle = deck.foilHex;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('COLLECTOR EDITION', 182, 374);

    this.paintTuckBoxSpine(ctx, deck);
    ctx.restore();
  }

  public setDeckPreview(deckId: DeckId): void {
    if (this.disposed) return;
    const canonical = resolveDeckId(deckId);
    const deck = getDeckDef(canonical);
    this.activeDeckId = canonical;
    const seq = ++this.deckPreviewSeq;

    // Paint instant offline-safe procedural cover while high-res tuck_box.webp loads
    this.paintTuckBoxFallback(deck);
    this.tuckBoxTex.needsUpdate = true;

    const plateDir = deck.plateDir;
    if (!plateDir) return;
    const tuckUrl = withAssetVersion(`${plateDir}/tuck_box.webp`);
    void loadOfflineSafeHtmlImage(tuckUrl).then((img) => {
      if (this.disposed || seq !== this.deckPreviewSeq || !img) return;
      const ctx = this.tuckBoxCanvas.getContext('2d');
      if (!ctx) return;
      const sc = this.tuckBoxTexSize / 512;
      ctx.save();
      ctx.scale(sc, sc);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = deck.primaryColor;
      ctx.fillRect(0, 0, 364, 512);
      // Draw crisp deck tuck_box.webp cover into exact aspect-matched cover UV panel (348x480)
      ctx.drawImage(img, 8, 16, 348, 480);
      this.paintTuckBoxSpine(ctx, deck);
      ctx.restore();
      this.tuckBoxTex.needsUpdate = true;
    });
    // Sync flying deal-burst card backs 100% with the active equipped deck's real back.webp!
    const backUrl = withAssetVersion(`${plateDir}/back.webp`);
    void loadOfflineSafeHtmlImage(backUrl).then((backImg) => {
      if (this.disposed || seq !== this.deckPreviewSeq || !backImg) return;
      const canvas = this.dealCardTex.image as HTMLCanvasElement | undefined;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(backImg, 0, 0, canvas.width, canvas.height);
      this.dealCardTex.needsUpdate = true;
    });
  }

  public triggerTuckBoxTapBounce(): void {
    this.tuckBoxBounceActive = true;
    this.tuckBoxBounceElapsedSec = 0;
  }

  public getTuckBoxMesh(): THREE.Mesh {
    return this.tuckBoxMesh;
  }

  public getTuckBoxWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.tuckBoxMesh.getWorldPosition(out);
    return out;
  }

  public async loadModels(): Promise<void> {
    // Beveled Collector Tuck Box & deal burst are constructed synchronously with 0 GLB blocking.
  }

  public setContextPreview(_partnerId: MascotId, _worldId: WorldId): void {
    // Live active venue & seated North rival are rendered by WorldTableStageController + LivingPartnerRigManager
  }

  public applyViewportMode(isPortrait: boolean, isMobileLandscape = false): void {
    this.isPortraitLayout = isPortrait;
    const zPos = !isPortrait && isMobileLandscape ? TUCK_BOX_WORLD_POS[2] - 0.118 : TUCK_BOX_WORLD_POS[2];
    this.tuckBoxGroup.position.set(TUCK_BOX_WORLD_POS[0], TUCK_BOX_GROUP_Y, zPos);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    this.tuckBoxGroup.visible = visible;
    this.tuckBoxMesh.visible = visible;
    if (!visible) {
      this.dealBurstActive = false;
      this.dealCardsMesh.visible = false;
      this.tuckBoxBounceActive = false;
      this.resetTuckBoxRestPose();
    } else if (!this.tuckBoxBounceActive) {
      this.resetTuckBoxRestPose();
    }
  }

  public isTuckBoxVisible(): boolean {
    return this.root.visible && this.tuckBoxGroup.visible && this.tuckBoxMesh.visible;
  }

  private resetTuckBoxRestPose(): void {
    this.tuckBoxMesh.position.set(0, TUCK_BOX_REST_LOCAL_Y, 0);
    this.tuckBoxMesh.rotation.set(0, 0, 0);
    this.tuckBoxShadowMesh.scale.set(1, 1, 1);
    (this.tuckBoxShadowMesh.material as THREE.MeshBasicMaterial).opacity =
      TUCK_BOX_SHADOW_BASE_OPACITY;
  }

  public setHoveredAction(_action: LobbyHitAction | null): void {}

  public setKeyboardFocusedAction(_action: LobbyHitAction | null): void {}

  public triggerDealOpenAnimation(_gameId: GameId = 'go_fish', durationMs = 380): void {
    this.dealBurstActive = true;
    this.dealBurstElapsedSec = 0;
    this.dealBurstDurationSec = Math.max(0.2, durationMs / 1000);
    this.dealCardsMesh.visible = this.root.visible;
    if (this.root.visible) {
      this.updateDealBurstCards(0.02);
    }
  }

  private updateDealBurstCards(progress01: number): void {
    const p = Math.max(0, Math.min(1, progress01));
    const targets: Array<[number, number, number]> = [
      [-0.28, 0.14, 0.56],
      [-0.14, 0.15, 0.58],
      [0.0, 0.16, 0.60],
      [0.14, 0.15, 0.58],
      [0.28, 0.14, 0.56],
      [-0.22, 0.08, -0.44],
      [0.22, 0.08, -0.44],
    ];
    for (let i = 0; i < DEAL_CARD_COUNT; i += 1) {
      const stagger = i * 0.075;
      const localT = Math.max(0, Math.min(1, (p - stagger) / Math.max(0.25, 1 - stagger)));
      const ease = 1 - Math.pow(1 - localT, 2.4);
      const [tx, ty, tz] = targets[i];
      const x = this.dealBurstOrigin.x + (tx - this.dealBurstOrigin.x) * ease;
      const z = this.dealBurstOrigin.z + (tz - this.dealBurstOrigin.z) * ease;
      const arcLift = Math.sin(ease * Math.PI) * (0.22 + (i % 3) * 0.03);
      const y = this.dealBurstOrigin.y + (ty - this.dealBurstOrigin.y) * ease + arcLift;

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(
        -0.25 * ease,
        (i - 3) * 0.14 * ease + (1 - ease) * Math.PI * 0.85,
        Math.sin(ease * Math.PI) * 0.18 * (i % 2 === 0 ? 1 : -1),
      );
      const sc = localT <= 0.001 ? 0.001 : this.isPortraitLayout ? 0.84 : 1.0;
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.dealCardsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dealCardsMesh.instanceMatrix.needsUpdate = true;
  }

  public getRaycastProxies(): THREE.Object3D[] {
    if (!this.isTuckBoxVisible()) return [];
    return [this.tuckBoxMesh];
  }

  public update(deltaSec: number): void {
    if (!this.root.visible) return;
    const dt = Math.max(0, Math.min(0.1, deltaSec));

    if (this.tuckBoxBounceActive) {
      this.tuckBoxBounceElapsedSec += dt;
      const u = Math.min(1, this.tuckBoxBounceElapsedSec / TUCK_BOX_BOUNCE_DURATION_SEC);
      if (u >= 1) {
        this.tuckBoxBounceActive = false;
        this.resetTuckBoxRestPose();
      } else {
        const lift = Math.sin(u * Math.PI) * 0.015;
        const roll = Math.sin(u * Math.PI * 2) * (1 - u) * 0.065;
        const pitch = -Math.sin(u * Math.PI) * 0.045;
        this.tuckBoxMesh.position.set(0, TUCK_BOX_REST_LOCAL_Y + lift, 0);
        this.tuckBoxMesh.rotation.set(pitch, 0, roll);
        const sScale = 1 + lift * 8.5;
        this.tuckBoxShadowMesh.scale.set(sScale, sScale, 1);
        (this.tuckBoxShadowMesh.material as THREE.MeshBasicMaterial).opacity =
          TUCK_BOX_SHADOW_BASE_OPACITY * (1 - lift * 24);
      }
    }

    if (this.dealBurstActive) {
      this.dealBurstElapsedSec += dt;
      const t01 = Math.min(1, this.dealBurstElapsedSec / this.dealBurstDurationSec);
      this.updateDealBurstCards(t01);
      if (t01 >= 1) {
        this.dealBurstActive = false;
        this.dealCardsMesh.visible = false;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.dealCardsMesh.geometry.dispose();
    (this.dealCardsMesh.material as THREE.Material).dispose();
    this.dealCardTex.dispose();

    this.tuckBoxMesh.geometry.dispose();
    (this.tuckBoxMesh.material as THREE.Material).dispose();
    this.tuckBoxTex.dispose();

    this.tuckBoxShadowMesh.geometry.dispose();
    (this.tuckBoxShadowMesh.material as THREE.Material).dispose();
    this.tuckBoxShadowTex.dispose();

    this.parentScene.remove(this.root);
  }
}
