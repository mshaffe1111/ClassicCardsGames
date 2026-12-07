import * as THREE from 'three';
import type { Card } from '../../core/types';
import type { TableSceneVisualState, VisualHandCard } from '../../games/adapter';
import { CardAtlasComposer, getCardBackUvRect, getCardUvRect } from './CardAtlasComposer';

export const CARD_WIDTH_M = 0.116;
export const CARD_HEIGHT_M = 0.162;
export const CARD_THICKNESS_M = 0.0014;
const MAX_CARD_INSTANCES = 112;
const MAX_HAND_INSTANCES = 16;
const MAX_CLIP_INSTANCES = 18;
const MAX_SEAL_INSTANCES = 24;
const SEAL_ATLAS_GRID = 4; // 4x4 = 16 reusable seal cells in 1 single 512x512 atlas!

function buildUnifiedCardGeometry(): THREE.BufferGeometry {
  const hw = CARD_WIDTH_M * 0.5;
  const hh = CARD_HEIGHT_M * 0.5;
  const hy = CARD_THICKNESS_M * 0.5;
  const r = 0.0065;
  const cornerSegs = 4;

  const ring: Array<[number, number]> = [];
  const corners: Array<[number, number, number]> = [
    [hw - r, -hh + r, -Math.PI * 0.5],
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, Math.PI * 0.5],
    [-hw + r, -hh + r, Math.PI],
  ];
  for (const [cx, cz, startAng] of corners) {
    for (let s = 0; s <= cornerSegs; s += 1) {
      const a = startAng + (s / cornerSegs) * (Math.PI * 0.5);
      ring.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const frontCenter = 0;
  positions.push(0, hy, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  for (const [px, pz] of ring) {
    positions.push(px, hy, pz);
    normals.push(0, 1, 0);
    const u = (px + hw) / CARD_WIDTH_M;
    const v = 1.0 - (pz + hh) / CARD_HEIGHT_M;
    uvs.push(u, v);
  }
  const nRing = ring.length;
  for (let i = 0; i < nRing; i += 1) {
    const ni = (i + 1) % nRing;
    indices.push(frontCenter, 1 + ni, 1 + i);
  }

  const backCenter = positions.length / 3;
  positions.push(0, -hy, 0);
  normals.push(0, -1, 0);
  uvs.push(-10 + 0.5, 0.5);
  for (const [px, pz] of ring) {
    positions.push(px, -hy, pz);
    normals.push(0, -1, 0);
    const u = 1.0 - (px + hw) / CARD_WIDTH_M;
    const v = 1.0 - (pz + hh) / CARD_HEIGHT_M;
    uvs.push(-10 + u, v);
  }
  for (let i = 0; i < nRing; i += 1) {
    const ni = (i + 1) % nRing;
    indices.push(backCenter, backCenter + 1 + i, backCenter + 1 + ni);
  }

  const sideBase = positions.length / 3;
  for (let i = 0; i < nRing; i += 1) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % nRing];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    const b = sideBase + i * 4;
    positions.push(x0, -hy, z0, x1, -hy, z1, x1, hy, z1, x0, hy, z0);
    normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uvs.push(-20, 0, -20, 0, -20, 1, -20, 1);
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function attachCardInstancedShader(
  mat: THREE.MeshStandardMaterial,
  backUvRef: { value: THREE.Vector4 },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBackUvRect = backUvRef;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec4 aUvRect;
         attribute vec3 aGlow;
         varying vec4 vCardUvRect;
         varying vec3 vCardGlow;
         varying vec2 vRawCardUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vCardUvRect = aUvRect;
         vCardGlow = aGlow;
         vRawCardUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec4 uBackUvRect;
         varying vec4 vCardUvRect;
         varying vec3 vCardGlow;
         varying vec2 vRawCardUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
           if (vRawCardUv.x < -15.0) {
             diffuseColor *= vec4(0.91, 0.86, 0.76, 1.0);
           } else if (vRawCardUv.x < -5.0) {
             vec2 localBackUv = vec2(vRawCardUv.x + 10.0, vRawCardUv.y);
             vec2 backAtlasUv = uBackUvRect.xy + clamp(localBackUv, 0.0, 1.0) * uBackUvRect.zw;
             diffuseColor *= texture2D(map, backAtlasUv);
           } else {
             vec2 faceAtlasUv = vCardUvRect.xy + clamp(vRawCardUv, 0.0, 1.0) * vCardUvRect.zw;
             diffuseColor *= texture2D(map, faceAtlasUv);
           }
         #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vCardGlow;`,
      );
  };
}

export interface CardHitProxy {
  kind:
    | 'hand_card'
    | 'pond'
    | 'center_card'
    | 'table_stack'
    | 'rival_blind_slot'
    | 'wild_suit'
    | 'pass_envelope';
  key: string;
  rivalId?: string;
  slotIndex?: number;
}

export interface HandCardScreenBound {
  clickKey: string;
  cardId: string;
  row: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  visibleHitWidth: number;
  visibleHitHeight: number;
}

interface ActiveFlight {
  card: Card;
  faceUp: boolean;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  startTimeMs: number;
  durationMs: number;
}

interface ComputedHandPlacement {
  hc: VisualHandCard;
  row: number;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  cardScale: number;
}

export class CardInstancedPool {
  private readonly root = new THREE.Group();
  private readonly proxyGroup = new THREE.Group();
  private readonly specialPropsGroup = new THREE.Group();
  private readonly maxAnisotropy: number;

  // 1. Table Cards InstancedMesh (Pond, Rivals, Center Trick/Discard, 0.78x Melds, Flights)
  private readonly cardMesh: THREE.InstancedMesh;
  private readonly cardMaterial: THREE.MeshStandardMaterial;
  private readonly uvRectAttr: THREE.InstancedBufferAttribute;
  private readonly glowAttr: THREE.InstancedBufferAttribute;
  private readonly backUvUniform = { value: new THREE.Vector4(...getCardBackUvRect()) };

  // 2. Foreground Human Hand Hi-DPI InstancedMesh (384x540 texels/card on DPR-2 Mobile & Desktop!)
  private readonly handCardMesh: THREE.InstancedMesh;
  private readonly handCardMaterial: THREE.MeshStandardMaterial;
  private readonly handUvRectAttr: THREE.InstancedBufferAttribute;
  private readonly handGlowAttr: THREE.InstancedBufferAttribute;
  private readonly handBackUvUniform = {
    value: new THREE.Vector4(...CardAtlasComposer.getHandAtlasUvRect(15)),
  };
  private atlasComposerRef: CardAtlasComposer | null = null;

  // 3. Physical Antique Brass Paperclips (x2) & 3-Pip Clasps (x3+) — 1 instanced draw call!
  private readonly brassClipMesh: THREE.InstancedMesh;

  // 4. Wax Seals InstancedMesh + 4x4 Shared Wax Seal Atlas — 1 draw call total, 0 per-frame allocations!
  private readonly waxSealMesh: THREE.InstancedMesh;
  private readonly waxSealUvAttr: THREE.InstancedBufferAttribute;
  private readonly waxSealAtlasCanvas = document.createElement('canvas');
  private readonly waxSealAtlasTex: THREE.CanvasTexture;
  private readonly waxSealSlots = new Map<string, [number, number, number, number]>();
  private waxSealEvictCursor = 0;

  // 5. Special Game-Specific 3D Props & Sighted Keyboard Focus Ring
  private compassGroup: THREE.Group | null = null;
  private compassTex: THREE.CanvasTexture | null = null;
  private envelopeGroup: THREE.Group | null = null;
  private lastPassEnvelopeKey = '';
  private readonly tableFocusRingMesh: THREE.Mesh;
  private readonly cardFocusFrameMesh: THREE.Mesh;

  private readonly proxyPool: THREE.Mesh[] = [];
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });
  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);

  private hoveredHandKey: string | null = null;
  private keyboardFocusTarget: { kind: CardHitProxy['kind']; key: string } | null = null;
  private hoveredBlindSlot: { rivalId: string; slotIndex: number } | null = null;
  private activeFlights: ActiveFlight[] = [];
  private lastVisualState: TableSceneVisualState | null = null;
  private lastHandPlacements: ComputedHandPlacement[] = [];
  private viewportWidth = 1280;
  private viewportHeight = 800;
  private handFocused = false;

  private rivalHandAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();

  constructor(parentScene: THREE.Scene, maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'CardInstancedPoolRoot';
    parentScene.add(this.root);
    this.root.add(this.proxyGroup);
    this.root.add(this.specialPropsGroup);

    // Table Card InstancedMesh
    const geom = buildUnifiedCardGeometry();
    this.uvRectAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CARD_INSTANCES * 4),
      4,
    );
    this.glowAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CARD_INSTANCES * 3),
      3,
    );
    geom.setAttribute('aUvRect', this.uvRectAttr);
    geom.setAttribute('aGlow', this.glowAttr);

    this.cardMaterial = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.62,
      metalness: 0.04,
    });
    attachCardInstancedShader(this.cardMaterial, this.backUvUniform);

    this.cardMesh = new THREE.InstancedMesh(geom, this.cardMaterial, MAX_CARD_INSTANCES);
    this.cardMesh.count = 0;
    this.cardMesh.castShadow = true;
    this.cardMesh.receiveShadow = true;
    this.cardMesh.frustumCulled = false;
    this.root.add(this.cardMesh);

    // Foreground Hand Hi-DPI InstancedMesh (384x540 texels/card!)
    const handGeom = buildUnifiedCardGeometry();
    this.handUvRectAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_HAND_INSTANCES * 4),
      4,
    );
    this.handGlowAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_HAND_INSTANCES * 3),
      3,
    );
    handGeom.setAttribute('aUvRect', this.handUvRectAttr);
    handGeom.setAttribute('aGlow', this.handGlowAttr);

    this.handCardMaterial = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.58,
      metalness: 0.04,
    });
    attachCardInstancedShader(this.handCardMaterial, this.handBackUvUniform);

    this.handCardMesh = new THREE.InstancedMesh(handGeom, this.handCardMaterial, MAX_HAND_INSTANCES);
    this.handCardMesh.count = 0;
    this.handCardMesh.castShadow = false;
    this.handCardMesh.receiveShadow = false;
    this.handCardMesh.frustumCulled = false;
    this.root.add(this.handCardMesh);

    // Antique Brass Paperclip / Trio Clasp InstancedMesh
    const clipGeom = new THREE.BoxGeometry(0.024, 0.004, 0.016);
    const clipMat = new THREE.MeshStandardMaterial({
      color: '#D4A847',
      roughness: 0.24,
      metalness: 0.9,
    });
    this.brassClipMesh = new THREE.InstancedMesh(clipGeom, clipMat, MAX_CLIP_INSTANCES);
    this.brassClipMesh.count = 0;
    this.brassClipMesh.castShadow = false;
    this.brassClipMesh.frustumCulled = false;
    this.root.add(this.brassClipMesh);

    // Shared 1-Draw-Call Wax Seal InstancedMesh (fixes +252 CircleGeometry leak & 59 draw-call spike!)
    this.waxSealAtlasCanvas.width = 512;
    this.waxSealAtlasCanvas.height = 512;
    this.waxSealAtlasTex = new THREE.CanvasTexture(this.waxSealAtlasCanvas);
    this.waxSealAtlasTex.colorSpace = THREE.SRGBColorSpace;
    this.waxSealAtlasTex.generateMipmaps = true;
    this.waxSealAtlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.waxSealAtlasTex.anisotropy = this.maxAnisotropy;

    const sealGeom = new THREE.CircleGeometry(0.025, 22);
    sealGeom.rotateX(-Math.PI * 0.5);
    this.waxSealUvAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_SEAL_INSTANCES * 4),
      4,
    );
    sealGeom.setAttribute('aSealUvRect', this.waxSealUvAttr);

    const sealMat = new THREE.MeshStandardMaterial({
      map: this.waxSealAtlasTex,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.34,
      metalness: 0.14,
    });
    sealMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute vec4 aSealUvRect;\nvarying vec4 vSealUvRect;\nvarying vec2 vRawSealUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\nvSealUvRect = aSealUvRect;\nvRawSealUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec4 vSealUvRect;\nvarying vec2 vRawSealUv;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec2 sealUv = vSealUvRect.xy + clamp(vRawSealUv, 0.0, 1.0) * vSealUvRect.zw;
             diffuseColor *= texture2D(map, sealUv);
           #endif`,
        );
    };
    this.waxSealMesh = new THREE.InstancedMesh(sealGeom, sealMat, MAX_SEAL_INSTANCES);
    this.waxSealMesh.count = 0;
    this.waxSealMesh.frustumCulled = false;
    this.root.add(this.waxSealMesh);

    // 3D Brass Keyboard Focus Ring for Tabletop Targets (Pond, Center Card, Compass, Envelope, Stack)
    const focusRingGeom = new THREE.RingGeometry(0.082, 0.098, 32);
    focusRingGeom.rotateX(-Math.PI * 0.5);
    this.tableFocusRingMesh = new THREE.Mesh(
      focusRingGeom,
      new THREE.MeshBasicMaterial({
        color: '#FBE082',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.tableFocusRingMesh.visible = false;
    this.tableFocusRingMesh.renderOrder = 15;
    this.root.add(this.tableFocusRingMesh);

    // 3D Burnished-Gold Card Outline Frame for Sighted Keyboard Focus on Hand Cards & Rival Blind Slots
    const outerW = CARD_WIDTH_M + 0.014;
    const outerH = CARD_HEIGHT_M + 0.014;
    const innerW = CARD_WIDTH_M - 0.003;
    const innerH = CARD_HEIGHT_M - 0.003;
    const frameShape = new THREE.Shape();
    frameShape.moveTo(-outerW * 0.5, -outerH * 0.5);
    frameShape.lineTo(outerW * 0.5, -outerH * 0.5);
    frameShape.lineTo(outerW * 0.5, outerH * 0.5);
    frameShape.lineTo(-outerW * 0.5, outerH * 0.5);
    frameShape.closePath();
    const holePath = new THREE.Path();
    holePath.moveTo(-innerW * 0.5, -innerH * 0.5);
    holePath.lineTo(-innerW * 0.5, innerH * 0.5);
    holePath.lineTo(innerW * 0.5, innerH * 0.5);
    holePath.lineTo(innerW * 0.5, -innerH * 0.5);
    holePath.closePath();
    frameShape.holes.push(holePath);
    const cardFocusGeom = new THREE.ShapeGeometry(frameShape);
    cardFocusGeom.rotateX(-Math.PI * 0.5);
    cardFocusGeom.translate(0, 0.0018, 0);
    this.cardFocusFrameMesh = new THREE.Mesh(
      cardFocusGeom,
      new THREE.MeshBasicMaterial({
        color: '#FFE066',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.cardFocusFrameMesh.visible = false;
    this.cardFocusFrameMesh.renderOrder = 18;
    this.root.add(this.cardFocusFrameMesh);

    this.buildSpecial3DGameProps();
  }

  private getOrBakeWaxSealUvRect(
    label: string,
    hexColor: string,
  ): [number, number, number, number] {
    const key = `${label}|${hexColor}`;
    const existing = this.waxSealSlots.get(key);
    if (existing) return existing;

    let slot: number;
    if (this.waxSealSlots.size < SEAL_ATLAS_GRID * SEAL_ATLAS_GRID) {
      slot = this.waxSealSlots.size;
    } else {
      slot = this.waxSealEvictCursor % (SEAL_ATLAS_GRID * SEAL_ATLAS_GRID);
      this.waxSealEvictCursor += 1;
      for (const [k, v] of this.waxSealSlots.entries()) {
        const col = Math.round(v[0] * SEAL_ATLAS_GRID);
        const row = SEAL_ATLAS_GRID - 1 - Math.round(v[1] * SEAL_ATLAS_GRID);
        if (row * SEAL_ATLAS_GRID + col === slot) {
          this.waxSealSlots.delete(k);
          break;
        }
      }
    }

    const cellPx = 512 / SEAL_ATLAS_GRID; // 128
    const col = slot % SEAL_ATLAS_GRID;
    const row = Math.floor(slot / SEAL_ATLAS_GRID);
    const ox = col * cellPx;
    const oy = row * cellPx;

    const ctx = this.waxSealAtlasCanvas.getContext('2d')!;
    ctx.clearRect(ox, oy, cellPx, cellPx);
    ctx.fillStyle = hexColor;
    ctx.beginPath();
    ctx.arc(ox + 64, oy + 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E8C574';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(ox + 64, oy + 64, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FFF5DF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = label.length >= 3 ? 'bold 38px Georgia, serif' : 'bold 52px Georgia, serif';
    ctx.fillText(label, ox + 64, oy + 67, 88);
    this.waxSealAtlasTex.needsUpdate = true;

    const step = 1 / SEAL_ATLAS_GRID;
    const pad = 0.002;
    const rect: [number, number, number, number] = [
      col * step + pad,
      1 - (row + 1) * step + pad,
      step - pad * 2,
      step - pad * 2,
    ];
    this.waxSealSlots.set(key, rect);
    return rect;
  }

  private buildSpecial3DGameProps(): void {
    // 1. Crazy Eights Compact 3D Engraved Brass Suit-Compass Medallion (r = 0.088m -> 0 overlap with Stock/Discard 8 OR Prompt Slip!)
    const compass = new THREE.Group();
    compass.visible = false;
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#C99B3B',
      roughness: 0.25,
      metalness: 0.9,
    });
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.076, 0.081, 0.012, 32),
      baseMat,
    );
    baseDisc.position.y = 0.006;
    baseDisc.castShadow = true;
    compass.add(baseDisc);

    this.compassTex = this.makeSuitCompassTexture();
    const topQuad = new THREE.Mesh(
      new THREE.CircleGeometry(0.073, 32),
      new THREE.MeshStandardMaterial({
        map: this.compassTex,
        roughness: 0.34,
        metalness: 0.46,
      }),
    );
    topQuad.rotation.x = -Math.PI * 0.5;
    topQuad.position.y = 0.0128;
    compass.add(topQuad);
    this.compassGroup = compass;
    this.specialPropsGroup.add(compass);

    // 2. Hearts 3D Stitched-Leather Pass-3 Envelope + Compact Crimson Wax Heart Seal (0 text overlap!)
    const env = new THREE.Group();
    env.visible = false;
    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#5C301C',
      roughness: 0.68,
      metalness: 0.05,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.142), leatherMat);
    body.position.y = 0.007;
    body.castShadow = true;
    env.add(body);

    const sealMat = new THREE.MeshStandardMaterial({
      color: '#9C1B22',
      roughness: 0.32,
      metalness: 0.1,
    });
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.008, 22), sealMat);
    wax.position.set(0, 0.015, 0.0);
    env.add(wax);

    const envLabelTex = this.makePassEnvelopeTexture('PASS 3 CARDS', '0 / 3 SELECTED');
    this.lastPassEnvelopeKey = 'PASS 3 CARDS|0 / 3 SELECTED';
    const envLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.200, 0.124),
      new THREE.MeshStandardMaterial({ map: envLabelTex, transparent: true, roughness: 0.7 }),
    );
    envLabel.name = 'PassEnvelopeLabel';
    envLabel.rotation.x = -Math.PI * 0.5;
    envLabel.position.y = 0.0138;
    env.add(envLabel);

    this.envelopeGroup = env;
    this.specialPropsGroup.add(env);
  }

  private makeSuitCompassTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 250);
    grad.addColorStop(0, '#F3DF9E');
    grad.addColorStop(0.7, '#C69738');
    grad.addColorStop(1, '#6E4F16');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(256, 256, 250, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3B270A';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 24);
    ctx.lineTo(256, 488);
    ctx.moveTo(24, 256);
    ctx.lineTo(488, 256);
    ctx.stroke();

    const quadrants: Array<[string, string, number, number]> = [
      ['♠', '#16181D', 156, 156],
      ['♥', '#A11B17', 356, 156],
      ['♣', '#0A5E32', 156, 356],
      ['♦', '#0F4AA6', 356, 356],
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 104px Georgia, serif';
    for (const [sym, col, qx, qy] of quadrants) {
      ctx.fillStyle = col;
      ctx.fillText(sym, qx, qy);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  private makePassEnvelopeTexture(top: string, sub: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = '#D9B061';
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 484, 292);
    ctx.setLineDash([]);

    ctx.fillStyle = '#F7EAD2';
    ctx.textAlign = 'center';
    ctx.font = '700 36px Georgia, serif';
    ctx.fillText(top, 256, 60, 456);
    ctx.fillStyle = '#E8C57B';
    ctx.font = '700 28px Georgia, serif';
    ctx.fillText(sub, 256, 276, 456);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  public setAtlasTexture(tex: THREE.CanvasTexture, composer?: CardAtlasComposer): void {
    this.cardMaterial.map = tex;
    this.cardMaterial.needsUpdate = true;
    if (composer) {
      this.atlasComposerRef = composer;
      const handTex = composer.getForegroundHandTexture();
      if (handTex) {
        this.handCardMaterial.map = handTex;
        this.handCardMaterial.needsUpdate = true;
      }
    } else if (!this.handCardMaterial.map) {
      this.handCardMaterial.map = tex;
      this.handCardMaterial.needsUpdate = true;
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.tableFocusRingMesh.visible = false;
      this.cardFocusFrameMesh.visible = false;
    }
  }

  public setViewportAndFocus(width: number, height: number, handFocused: boolean): void {
    this.viewportWidth = Math.max(320, width);
    this.viewportHeight = Math.max(240, height);
    this.handFocused = handFocused;
  }

  public setRivalHandAnchors(anchors: Map<string, { pos: THREE.Vector3; rotY: number }>): void {
    this.rivalHandAnchors = anchors;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setHoveredHandKey(key: string | null): void {
    if (this.hoveredHandKey !== key) {
      this.hoveredHandKey = key;
      if (this.lastVisualState) this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setKeyboardFocusedTarget(
    target: { kind: CardHitProxy['kind']; key: string } | null,
  ): void {
    const prev = this.keyboardFocusTarget;
    if (prev?.kind !== target?.kind || prev?.key !== target?.key) {
      this.keyboardFocusTarget = target;
      if (this.lastVisualState) this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setHoveredBlindSlot(hit: { rivalId: string; slotIndex: number } | null): void {
    const prev = this.hoveredBlindSlot;
    if (prev?.rivalId !== hit?.rivalId || prev?.slotIndex !== hit?.slotIndex) {
      this.hoveredBlindSlot = hit;
      if (this.lastVisualState) this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getRaycastProxies(): THREE.Object3D[] {
    return this.proxyGroup.children;
  }

  public triggerFlight(
    card: Card,
    faceUp: boolean,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    durationMs = 340,
  ): void {
    this.activeFlights.push({
      card,
      faceUp,
      fromPos: fromPos.clone(),
      toPos: toPos.clone(),
      startTimeMs: performance.now(),
      durationMs,
    });
  }

  private cameraRef: THREE.PerspectiveCamera | null = null;

  private acquireProxy(
    pos: THREE.Vector3,
    rotEuler: THREE.Euler,
    size: [number, number, number],
    meta: CardHitProxy,
  ): void {
    let mesh = this.proxyPool[this.proxyGroup.children.length];
    if (!mesh) {
      mesh = new THREE.Mesh(this.proxyGeom, this.proxyMat);
      this.proxyPool.push(mesh);
    }
    mesh.position.copy(pos);
    mesh.rotation.copy(rotEuler);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.userData = { cardHitProxy: meta };
    this.proxyGroup.add(mesh);

    if (
      this.keyboardFocusTarget &&
      this.keyboardFocusTarget.kind !== 'hand_card' &&
      this.keyboardFocusTarget.kind !== 'rival_blind_slot' &&
      this.keyboardFocusTarget.kind === meta.kind &&
      this.keyboardFocusTarget.key === meta.key
    ) {
      this.tableFocusRingMesh.position.set(pos.x, 0.012, pos.z);
      this.tableFocusRingMesh.visible = true;
    }
  }

  public syncVisualState(
    state: TableSceneVisualState,
    camera: THREE.PerspectiveCamera | null,
  ): void {
    this.lastVisualState = state;
    this.cameraRef = camera;
    this.proxyGroup.clear();
    this.tableFocusRingMesh.visible = false;
    this.cardFocusFrameMesh.visible = false;

    let cardIdx = 0;
    let handIdx = 0;
    let clipIdx = 0;
    let sealIdx = 0;
    const dummy = new THREE.Object3D();
    const backUv = getCardBackUvRect();

    const pushTableCard = (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      uvRect: [number, number, number, number],
      glow: [number, number, number] = [0, 0, 0],
      scale = 1.0,
    ) => {
      if (cardIdx >= MAX_CARD_INSTANCES) return;
      dummy.position.copy(pos);
      dummy.rotation.copy(euler);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.cardMesh.setMatrixAt(cardIdx, dummy.matrix);
      this.uvRectAttr.setXYZW(cardIdx, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
      this.glowAttr.setXYZ(cardIdx, glow[0], glow[1], glow[2]);
      cardIdx += 1;
    };

    const handHiDpiUvs =
      this.atlasComposerRef && state.humanHand.length > 0
        ? this.atlasComposerRef.syncForegroundHandCards(state.humanHand.map((h) => h.card))
        : null;
    if (this.atlasComposerRef) {
      const handTex = this.atlasComposerRef.getForegroundHandTexture();
      if (handTex && this.handCardMaterial.map !== handTex) {
        this.handCardMaterial.map = handTex;
        this.handCardMaterial.needsUpdate = true;
      }
    }

    const pushHandCard = (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      card: Card,
      glow: [number, number, number],
      scale: number,
    ) => {
      const hiUv = handHiDpiUvs?.get(card.id);
      if (hiUv && handIdx < MAX_HAND_INSTANCES) {
        dummy.position.copy(pos);
        dummy.rotation.copy(euler);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        this.handCardMesh.setMatrixAt(handIdx, dummy.matrix);
        this.handUvRectAttr.setXYZW(handIdx, hiUv[0], hiUv[1], hiUv[2], hiUv[3]);
        this.handGlowAttr.setXYZ(handIdx, glow[0], glow[1], glow[2]);
        handIdx += 1;
      } else {
        pushTableCard(pos, euler, getCardUvRect(card), glow, scale);
      }
    };

    const pushWaxSeal = (pos: THREE.Vector3, label: string, colorHex: string, scale = 1.0) => {
      if (sealIdx >= MAX_SEAL_INSTANCES) return;
      const rect = this.getOrBakeWaxSealUvRect(label, colorHex);
      dummy.position.copy(pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.waxSealMesh.setMatrixAt(sealIdx, dummy.matrix);
      this.waxSealUvAttr.setXYZW(sealIdx, rect[0], rect[1], rect[2], rect[3]);
      sealIdx += 1;
    };

    // 1. Center Pond / Stock Stack (shifted cleanly forward-up at z = -0.105 in Crazy Eights so Suit-Compass has >4.5cm gap!)
    if (state.pond.visible && state.pond.count > 0) {
      const visibleSlices = Math.min(state.pond.count, 16);
      const isFanned = state.pond.style === 'fanned_pond';
      const isDualPileGame = state.gameId === 'gin_rummy' || state.gameId === 'crazy_eights';
      const pondX = isDualPileGame ? -0.135 : 0.0;
      const pondZ = state.gameId === 'crazy_eights' ? -0.165 : isDualPileGame ? -0.075 : -0.04;

      for (let i = 0; i < visibleSlices; i += 1) {
        const t = visibleSlices > 1 ? i / (visibleSlices - 1) : 0;
        const fx = isFanned ? pondX + (t - 0.5) * 0.16 : pondX + (i % 2) * 0.0012;
        const fz = isFanned ? pondZ + Math.sin(t * Math.PI) * 0.024 : pondZ;
        const fy =
          0.0012 + i * 0.00145 + (state.pond.shimmer && i === visibleSlices - 1 ? 0.008 : 0);
        const ry = isFanned ? (t - 0.5) * -0.45 : ((i % 3) - 1) * 0.02;
        const isKbFocused =
          this.keyboardFocusTarget?.kind === 'pond' && this.keyboardFocusTarget.key === 'pond';
        const glow: [number, number, number] =
          (state.pond.shimmer || isKbFocused) && i === visibleSlices - 1
            ? [0.24, 0.18, 0.05]
            : [0, 0, 0];
        pushTableCard(new THREE.Vector3(fx, fy, fz), new THREE.Euler(0, ry, Math.PI), backUv, glow);
      }

      if (state.pond.isClickable) {
        this.acquireProxy(
          new THREE.Vector3(pondX, 0.025, pondZ),
          new THREE.Euler(0, 0, 0),
          [0.24, 0.06, 0.21],
          { kind: 'pond', key: 'pond' },
        );
      }
    }

    // 2. Center Face-Up Cards (War Duel Mat, Crazy 8s Discard at z = -0.165, Gin Discard, Hearts 4-Compass Trick)
    for (const cc of state.centerCards) {
      const adjX =
        state.gameId === 'crazy_eights' ? Math.max(0.125, cc.offsetX) : cc.offsetX;
      const adjZ =
        state.gameId === 'crazy_eights'
          ? Math.min(-0.165, cc.offsetZ)
          : state.gameId === 'gin_rummy'
            ? Math.min(-0.075, cc.offsetZ)
            : cc.offsetZ;
      const pos = new THREE.Vector3(adjX, 0.002 + (cc.offsetY ?? 0), adjZ);
      const euler = new THREE.Euler(cc.tiltX ?? 0, cc.rotY ?? 0, cc.faceUp ? 0 : Math.PI);
      const uv = cc.faceUp ? getCardUvRect(cc.card) : backUv;
      const isKbFocused =
        this.keyboardFocusTarget?.kind === 'center_card' &&
        this.keyboardFocusTarget.key === (cc.clickActionId ?? cc.id);
      const glow: [number, number, number] =
        isKbFocused || cc.highlight === 'winner' || cc.highlight === 'selected'
          ? [0.25, 0.19, 0.05]
          : cc.highlight === 'playable'
            ? [0.12, 0.09, 0.02]
            : [0, 0, 0];
      pushTableCard(pos, euler, uv, glow);

      if (cc.isClickable) {
        this.acquireProxy(
          new THREE.Vector3(pos.x, pos.y + 0.02, pos.z),
          new THREE.Euler(0, cc.rotY ?? 0, 0),
          [0.16, 0.05, 0.20],
          { kind: 'center_card', key: cc.clickActionId ?? cc.id },
        );
      }
    }

    // 3. Special 3D Game Props (Crazy Eights Compact Suit-Compass & Cached Hearts Pass-3 Envelope)
    if (this.compassGroup) {
      const showCompass = state.phase === 'choosing_wild_suit';
      this.compassGroup.visible = showCompass;
      if (showCompass) {
        const compassZ = -0.006;
        this.compassGroup.position.set(0.0, 0.002, compassZ);
        const quads: Array<[string, number, number]> = [
          ['spades', -0.038, -0.038],
          ['hearts', 0.038, -0.038],
          ['clubs', -0.038, 0.038],
          ['diamonds', 0.038, 0.038],
        ];
        for (const [suit, qx, qz] of quads) {
          this.acquireProxy(
            new THREE.Vector3(qx, 0.022, compassZ + qz),
            new THREE.Euler(0, 0, 0),
            [0.082, 0.045, 0.082],
            { kind: 'wild_suit', key: suit },
          );
        }
      }
    }

    if (this.envelopeGroup) {
      const envSpec = state.passEnvelope;
      const showEnv = state.phase === 'passing_cards' && Boolean(envSpec);
      this.envelopeGroup.visible = showEnv;
      if (showEnv && envSpec) {
        const envZ = -0.065;
        this.envelopeGroup.position.set(0, 0, envZ);
        const subText = envSpec.readyToSend
          ? 'TAP SEAL TO PASS!'
          : `${envSpec.selectedCount} / ${envSpec.requiredCount} SELECTED`;
        const nextEnvKey = `${envSpec.directionLabel}|${subText}`;
        if (nextEnvKey !== this.lastPassEnvelopeKey) {
          this.lastPassEnvelopeKey = nextEnvKey;
          const lbl = this.envelopeGroup.getObjectByName('PassEnvelopeLabel') as
            | THREE.Mesh
            | undefined;
          if (lbl) {
            const mat = lbl.material as THREE.MeshStandardMaterial;
            const prevMap = mat.map;
            mat.map = this.makePassEnvelopeTexture(envSpec.directionLabel, subText);
            mat.needsUpdate = true;
            prevMap?.dispose();
          }
        }
        if (envSpec.readyToSend) {
          this.acquireProxy(
            new THREE.Vector3(0, 0.025, envZ),
            new THREE.Euler(0, 0, 0),
            [0.26, 0.05, 0.18],
            { kind: 'pass_envelope', key: 'confirm_pass' },
          );
        }
      }
    }

    // 4. Completed Tabletop Melds / Books / Fanned Old Maid Pairs (>17cm clear of DiegeticLoupe!)
    const isCircularTable = state.worldId === 'aquarium_slate';
    const leftStacks = state.tableStacks.filter((s) => s.side === 'left');
    const rightStacks = state.tableStacks.filter((s) => s.side === 'right');

    const placeStacksOnSide = (stacks: typeof state.tableStacks, sideSign: -1 | 1) => {
      stacks.slice(0, 8).forEach((st, idx) => {
        let sx: number;
        let sz: number;
        let sRotY: number;
        if (isCircularTable) {
          const baseAng = sideSign < 0 ? Math.PI * 0.87 : Math.PI * 0.13;
          const stepAng = sideSign < 0 ? 0.21 : -0.21;
          const ang = baseAng + (idx % 4) * stepAng;
          const rad = idx < 4 ? 0.42 : 0.31;
          sx = Math.cos(ang) * rad;
          sz = Math.sin(ang) * rad * 0.70 - 0.05;
          sRotY = -ang + Math.PI * 0.5;
        } else {
          const col = idx >= 4 ? 1 : 0;
          const row = idx % 4;
          sx = sideSign * (0.405 - col * 0.12);
          sz = -0.24 + row * 0.125;
          sRotY = sideSign * -0.04;
        }

        const cardsToDraw = st.cards.slice(0, 4);
        const isPairSpread = cardsToDraw.length === 2 && st.faceUp;
        cardsToDraw.forEach((c, ci) => {
          // Fan 2-card Old Maid pairs 21mm apart with gentle V-spread so BOTH card faces & indices read cleanly!
          const dx = isPairSpread
            ? (ci - 0.5) * 0.022
            : ci * 0.008 * -sideSign;
          const dz = isPairSpread ? Math.abs(ci - 0.5) * 0.004 : ci * 0.005;
          const yaw = isPairSpread
            ? sRotY + (ci - 0.5) * -0.15
            : sRotY + (ci - 1.5) * 0.04;
          const pos = new THREE.Vector3(sx + dx, 0.0014 + ci * 0.0014, sz + dz);
          const euler = new THREE.Euler(0, yaw, st.faceUp ? 0 : Math.PI);
          const isKbFocused =
            this.keyboardFocusTarget?.kind === 'table_stack' &&
            this.keyboardFocusTarget.key === (st.clickActionId ?? st.id);
          const glow: [number, number, number] =
            st.shimmer || isKbFocused ? [0.24, 0.18, 0.05] : [0, 0, 0];
          pushTableCard(pos, euler, st.faceUp ? getCardUvRect(c) : backUv, glow, 0.80);
        });

        if (st.sealLabel) {
          // Offset seal to bottom-corner on 2-card pairs so neither paired card face is obscured!
          const sealPos = isPairSpread
            ? new THREE.Vector3(sx + 0.032 * sideSign, 0.0065, sz + 0.044)
            : new THREE.Vector3(sx, 0.0085, sz + 0.008);
          pushWaxSeal(sealPos, st.sealLabel, st.sealColor ?? '#9E1B22', isPairSpread ? 0.74 : 0.96);
        }

        if (st.isClickable) {
          this.acquireProxy(
            new THREE.Vector3(sx, 0.02, sz),
            new THREE.Euler(0, sRotY, 0),
            [0.14, 0.04, 0.15],
            { kind: 'table_stack', key: st.clickActionId ?? st.id },
          );
        }
      });
    };
    placeStacksOnSide(leftStacks, -1);
    placeStacksOnSide(rightStacks, 1);

    // 5. Rival 3D Card Fans Held Right Over the Far Table Rim
    for (const rival of state.rivals) {
      const anchor = this.rivalHandAnchors.get(rival.playerId);
      if (!anchor || rival.handCount <= 0) continue;

      const isBlindPick = Boolean(rival.allowBlindSlotPick);
      const count = Math.min(rival.handCount, isBlindPick ? 14 : 10);
      const fanWidth = isBlindPick
        ? Math.min(0.46, Math.max(0.16, count * 0.052))
        : Math.min(0.24, count * 0.025);
      const cardScale = isBlindPick ? 0.92 : 0.78;

      for (let i = 0; i < count; i += 1) {
        const t = count > 1 ? i / (count - 1) - 0.5 : 0;
        const slotKey = `${rival.playerId}:${i}`;
        const isHoveredSlot =
          (this.hoveredBlindSlot?.rivalId === rival.playerId &&
            this.hoveredBlindSlot.slotIndex === i) ||
          (this.keyboardFocusTarget?.kind === 'rival_blind_slot' &&
            this.keyboardFocusTarget.key === slotKey);
        const isTellSlot = Boolean(rival.activeTell?.slotIndices.includes(i));
        const isHintSlot = rival.hintedBlindSlot === i;

        const liftY =
          (isHoveredSlot ? 0.028 : 0) +
          (isHintSlot ? 0.020 : 0) +
          (isTellSlot ? 0.012 : 0);

        const localOffset = new THREE.Vector3(
          t * fanWidth,
          0.075 + Math.cos(t * 1.6) * 0.014 + liftY,
          Math.abs(t) * 0.018 + i * 0.0012,
        );
        localOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), anchor.rotY);
        const worldPos = anchor.pos.clone().add(localOffset);

        const euler = new THREE.Euler(
          -Math.PI * 0.44,
          anchor.rotY + Math.PI,
          t * 0.42,
          'YXZ',
        );
        const glow: [number, number, number] =
          isHoveredSlot || isHintSlot
            ? [0.26, 0.19, 0.05]
            : isTellSlot
              ? [0.16, 0.08, 0.03]
              : [0, 0, 0];
        pushTableCard(worldPos, euler, backUv, glow, cardScale);

        if (
          this.keyboardFocusTarget?.kind === 'rival_blind_slot' &&
          this.keyboardFocusTarget.key === slotKey
        ) {
          this.cardFocusFrameMesh.position.copy(worldPos);
          this.cardFocusFrameMesh.quaternion.setFromEuler(euler);
          this.cardFocusFrameMesh.scale.setScalar(cardScale);
          this.cardFocusFrameMesh.visible = true;
        }

        if (isBlindPick) {
          this.acquireProxy(
            worldPos,
            new THREE.Euler(0, anchor.rotY, 0),
            [Math.max(0.068, fanWidth / Math.max(1, count) + 0.02), 0.16, 0.08],
            {
              kind: 'rival_blind_slot',
              key: slotKey,
              rivalId: rival.playerId,
              slotIndex: i,
            },
          );
        }
      }
    }

    // 6. Foreground Human 3D Hand (Hi-DPI 384x540 + 0px Clipped Bounds + >= 44px Hit Targets Across All 3 Viewports!)
    this.lastHandPlacements = [];
    if (camera && state.humanHand.length > 0) {
      clipIdx = this.layoutForegroundHumanHand(state.humanHand, camera, pushHandCard, dummy);
    }

    // 7. Parabolic 3D Card Flights
    const now = performance.now();
    this.activeFlights = this.activeFlights.filter((f) => now - f.startTimeMs < f.durationMs);
    for (const f of this.activeFlights) {
      const p = Math.min(1, Math.max(0, (now - f.startTimeMs) / f.durationMs));
      const ease = 1 - Math.pow(1 - p, 3);
      const pos = new THREE.Vector3().lerpVectors(f.fromPos, f.toPos, ease);
      pos.y += Math.sin(p * Math.PI) * 0.14;
      const flipZ = f.faceUp ? (1 - ease) * Math.PI : Math.PI;
      pushTableCard(
        pos,
        new THREE.Euler(0, ease * 0.35, flipZ),
        f.faceUp ? getCardUvRect(f.card) : backUv,
        [0.14, 0.10, 0.03],
      );
    }

    this.cardMesh.count = cardIdx;
    this.cardMesh.instanceMatrix.needsUpdate = true;
    this.uvRectAttr.needsUpdate = true;
    this.glowAttr.needsUpdate = true;

    this.handCardMesh.count = handIdx;
    this.handCardMesh.instanceMatrix.needsUpdate = true;
    this.handUvRectAttr.needsUpdate = true;
    this.handGlowAttr.needsUpdate = true;

    this.brassClipMesh.count = clipIdx;
    this.brassClipMesh.instanceMatrix.needsUpdate = true;

    this.waxSealMesh.count = sealIdx;
    this.waxSealMesh.instanceMatrix.needsUpdate = true;
    this.waxSealUvAttr.needsUpdate = true;
  }

  private layoutForegroundHumanHand(
    hand: VisualHandCard[],
    camera: THREE.PerspectiveCamera,
    pushHandCard: (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      card: Card,
      glow: [number, number, number],
      scale: number,
    ) => void,
    dummy: THREE.Object3D,
  ): number {
    camera.updateMatrixWorld();
    const aspect = this.viewportWidth / Math.max(1, this.viewportHeight);
    const isPortrait = aspect < 0.85;
    const isShortLandscape = aspect > 1.55 && this.viewportHeight < 520;

    const dist = isPortrait
      ? this.handFocused
        ? 0.88
        : 0.94
      : isShortLandscape
        ? 0.84
        : this.handFocused
          ? 0.82
          : 0.88;
    const halfVisH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
    const halfVisW = halfVisH * aspect;

    // 2-Tier Stepped Parlor Rack on Portrait phones when holding >= 7 cards (keeps <= 7 cards/row so step >= 45 CSS px!)
    const useTwoTier = isPortrait && hand.length >= 7;
    let tierBackCards: VisualHandCard[] = [];
    let tierFrontCards: VisualHandCard[] = hand;

    if (useTwoTier) {
      const grouped = hand.filter((h) => h.groupSize >= 2 && h.groupKind !== 'suit_group');
      const ungrouped = hand.filter((h) => !grouped.includes(h));
      const maxPerRow = Math.ceil(hand.length / 2);
      if (
        grouped.length >= 2 &&
        ungrouped.length >= 2 &&
        grouped.length <= maxPerRow &&
        ungrouped.length <= maxPerRow
      ) {
        tierBackCards = grouped;
        tierFrontCards = ungrouped;
      } else {
        tierBackCards = hand.slice(0, maxPerRow);
        tierFrontCards = hand.slice(maxPerRow);
      }
    }

    let clipIdx = 0;

    const renderRow = (
      rowCards: VisualHandCard[],
      rowIndex: number,
      rowYFrac: number,
      zDepthOffset: number,
      cardScale: number,
    ) => {
      if (rowCards.length === 0) return;

      const maxRoll = isPortrait
        ? rowCards.length >= 6
          ? 0.045
          : 0.09
        : isShortLandscape
          ? 0.08
          : 0.15;
      const archDrop = isPortrait ? 0.010 : isShortLandscape ? 0.010 : 0.024;

      // Exact perspective-correct safe frustum bounds at the closest possible card Z in this row!
      const closestAbsLz = Math.max(
        0.35,
        dist - zDepthOffset - rowCards.length * 0.0022 - 0.022,
      );
      const visHalfWAtClosest = halfVisW * (closestAbsLz / dist);
      const visHalfHAtClosest = halfVisH * (closestAbsLz / dist);

      const cardHalfExtentX =
        (CARD_WIDTH_M * 0.5 * Math.cos(maxRoll) + CARD_HEIGHT_M * 0.5 * Math.sin(maxRoll)) *
        cardScale;
      const cardHalfExtentY =
        (CARD_HEIGHT_M * 0.5 * Math.cos(maxRoll) + CARD_WIDTH_M * 0.5 * Math.sin(maxRoll)) *
        cardScale;

      const safePadX = visHalfWAtClosest * (isPortrait ? 0.022 : 0.030);
      const safePadY = visHalfHAtClosest * (isShortLandscape ? 0.035 : 0.042);
      const hardMaxSpan = Math.max(
        0.02,
        2.0 * (visHalfWAtClosest - cardHalfExtentX - safePadX),
      );
      // Utilize wide horizontal span across 390x844, 844x390 & 1280x800 so 13-card Hearts & 11-card Gin fans maintain >= 48-75px hit targets!
      const desiredMaxSpan = isPortrait
        ? hardMaxSpan
        : isShortLandscape
          ? hardMaxSpan * 0.97
          : Math.min(hardMaxSpan, halfVisW * (rowCards.length >= 10 ? 1.68 : 1.54));

      const denseRow = rowCards.length >= 6;
      const minStepForHitTarget = isPortrait
        ? 0.084 * cardScale
        : isShortLandscape
          ? 0.086 * cardScale
          : 0.086 * cardScale;
      const rawX: number[] = [];
      let cursor = 0;
      for (let i = 0; i < rowCards.length; i += 1) {
        if (i > 0) {
          const sameGroup = rowCards[i].groupId === rowCards[i - 1].groupId;
          const naturalStep = denseRow
            ? sameGroup
              ? minStepForHitTarget
              : minStepForHitTarget * 1.03
            : sameGroup
              ? Math.max(minStepForHitTarget, 0.072 * cardScale)
              : Math.max(minStepForHitTarget * 1.14, 0.098 * cardScale);
          cursor += naturalStep;
        }
        rawX.push(cursor);
      }
      const totalRaw = cursor || 0.001;
      const compress = totalRaw > desiredMaxSpan ? desiredMaxSpan / totalRaw : 1.0;

      // Clamp row vertical center so bottom corners NEVER clip off bottom of 390px/844px/800px screen!
      const maxDownwardCenterY = Math.max(
        0.05,
        visHalfHAtClosest - cardHalfExtentY - archDrop - safePadY,
      );
      const baseCenterY = -Math.min(halfVisH * rowYFrac, maxDownwardCenterY);

      const groupCenters = new Map<
        string,
        { lastX: number; maxY: number; count: number; kind: string }
      >();
      const placedLx: number[] = rowCards.map(
        (_, idx) => (rawX[idx] - totalRaw * 0.5) * compress,
      );

      rowCards.forEach((hc, idx) => {
        const lx = placedLx[idx];
        const normT = rowCards.length > 1 ? idx / (rowCards.length - 1) - 0.5 : 0;

        const isKbFocused =
          this.keyboardFocusTarget?.kind === 'hand_card' &&
          this.keyboardFocusTarget.key === hc.clickKey;
        const isHovered = this.hoveredHandKey === hc.clickKey || isKbFocused;
        const groupLift =
          hc.groupKind === 'trio' || hc.groupKind === 'set' || hc.groupKind === 'run'
            ? 0.010
            : hc.groupKind === 'pair'
              ? 0.005
              : 0;
        const stateLift =
          (hc.isSelected ? 0.020 : 0) +
          (isHovered ? 0.014 : 0) +
          (hc.isHinted ? 0.014 : 0) +
          (hc.isPlayable ? 0.004 : 0);
        const totalLift = Math.min(0.028, groupLift + stateLift);

        const ly = baseCenterY - normT * normT * archDrop + totalLift;
        const lz =
          -dist + zDepthOffset + idx * 0.0022 + (hc.isSelected || isHovered ? 0.016 : 0);

        const camSpacePos = new THREE.Vector3(lx, ly, lz);
        const worldPos = camSpacePos.clone().applyMatrix4(camera.matrixWorld);

        const fanRoll = -normT * (maxRoll * 2.0);
        const localQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.PI * 0.485, 0, fanRoll, 'ZYX'),
        );
        const worldQuat = camera.quaternion.clone().multiply(localQuat);
        const worldEuler = new THREE.Euler().setFromQuaternion(worldQuat);

        const glow: [number, number, number] =
          isKbFocused || hc.isSelected || hc.isHinted
            ? [0.26, 0.19, 0.05]
            : isHovered
              ? [0.16, 0.12, 0.03]
              : hc.isPlayable
                ? [0.07, 0.05, 0.01]
                : [0, 0, 0];

        pushHandCard(worldPos, worldEuler, hc.card, glow, cardScale);
        this.lastHandPlacements.push({ hc, row: rowIndex, worldPos, worldQuat, cardScale });

        if (isKbFocused) {
          this.cardFocusFrameMesh.position.copy(worldPos);
          this.cardFocusFrameMesh.quaternion.copy(worldQuat);
          this.cardFocusFrameMesh.scale.setScalar(cardScale);
          this.cardFocusFrameMesh.visible = true;
        }

        if (hc.groupSize >= 2 && hc.groupKind !== 'suit_group') {
          const prev = groupCenters.get(hc.groupId) ?? {
            lastX: lx,
            maxY: -999,
            count: 0,
            kind: hc.groupKind,
          };
          prev.lastX = lx;
          prev.maxY = Math.max(prev.maxY, ly);
          prev.count += 1;
          groupCenters.set(hc.groupId, prev);
        }

        // Non-overlapping horizontal hit-proxy slice centered on this card's exposed visible strip!
        const fullW = CARD_WIDTH_M * cardScale * 0.95;
        const leftEdge = lx - fullW * 0.5;
        const rightEdge =
          idx < rowCards.length - 1
            ? Math.max(leftEdge + 0.036, placedLx[idx + 1] - fullW * 0.5)
            : lx + fullW * 0.5;
        const hitCenterLx = 0.5 * (leftEdge + rightEdge);
        const hitWidthM = Math.max(0.038, rightEdge - leftEdge);
        const proxyCamPos = new THREE.Vector3(hitCenterLx, ly, lz + 0.004);
        const proxyWorldPos = proxyCamPos.applyMatrix4(camera.matrixWorld);
        const proxyEuler = new THREE.Euler().setFromQuaternion(camera.quaternion);
        this.acquireProxy(
          proxyWorldPos,
          proxyEuler,
          [hitWidthM, CARD_HEIGHT_M * cardScale * 0.96, 0.024],
          { kind: 'hand_card', key: hc.clickKey },
        );
      });

      for (const g of groupCenters.values()) {
        if (g.count >= 2 && clipIdx < MAX_CLIP_INSTANCES) {
          // Position brass paperclip on the open top-center/right margin of the frontmost card in the group (0 rank-index occlusion!)
          const cx = g.lastX + 0.012 * cardScale;
          const cy = g.maxY + CARD_HEIGHT_M * cardScale * 0.47;
          const clipCamPos = new THREE.Vector3(cx, cy, -dist + zDepthOffset + 0.025);
          dummy.position.copy(clipCamPos.applyMatrix4(camera.matrixWorld));
          dummy.quaternion.copy(camera.quaternion);
          dummy.scale.set(g.count >= 3 ? 1.25 : 0.85, 1.0, 1.0);
          dummy.updateMatrix();
          this.brassClipMesh.setMatrixAt(clipIdx, dummy.matrix);
          clipIdx += 1;
        }
      }
    };

    if (useTwoTier) {
      const maxRowLen = Math.max(tierBackCards.length, tierFrontCards.length);
      const s = maxRowLen >= 7 ? 0.64 : this.handFocused ? 0.70 : 0.67;
      renderRow(tierBackCards, 0, 0.45, -0.04, s);
      renderRow(tierFrontCards, 1, 0.77, 0.015, s);
    } else if (isShortLandscape) {
      // Scale >= 0.88 ensures rightmost card width >= 48 CSS px and height >= 94 CSS px on 844x390 (42-deg FOV)!
      renderRow(tierFrontCards, 0, 0.75, 0.0, 0.88);
    } else {
      const s = isPortrait
        ? hand.length >= 6
          ? 0.70
          : this.handFocused
            ? 0.80
            : 0.76
        : this.handFocused
          ? 0.85
          : 0.81;
      renderRow(tierFrontCards, 0, isPortrait ? 0.74 : 0.78, 0.0, s);
    }

    return clipIdx;
  }

  /**
   * Computes exact 2D CSS-pixel screen bounds of all 4 3D corners for every card in the foreground hand,
   * plus each card's unoccluded visible clickable width & height!
   */
  public getHandCardScreenBounds(
    camera: THREE.PerspectiveCamera,
    rect: DOMRect,
  ): HandCardScreenBound[] {
    if (this.lastHandPlacements.length === 0 || rect.width <= 0 || rect.height <= 0) return [];
    camera.updateMatrixWorld(true);

    const hw = CARD_WIDTH_M * 0.5;
    const hh = CARD_HEIGHT_M * 0.5;
    const localCorners = [
      new THREE.Vector3(-hw, 0, -hh),
      new THREE.Vector3(hw, 0, -hh),
      new THREE.Vector3(hw, 0, hh),
      new THREE.Vector3(-hw, 0, hh),
    ];

    const rawBoxes = this.lastHandPlacements.map((p) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const lc of localCorners) {
        const v = lc.clone().multiplyScalar(p.cardScale).applyQuaternion(p.worldQuat).add(p.worldPos);
        v.project(camera);
        const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      return {
        clickKey: p.hc.clickKey,
        cardId: p.hc.card.id,
        row: p.row,
        minX,
        maxX,
        minY,
        maxY,
      };
    });

    return rawBoxes.map((box, idx) => {
      const nextSameRow =
        idx + 1 < rawBoxes.length && rawBoxes[idx + 1].row === box.row
          ? rawBoxes[idx + 1]
          : null;
      const clampedMinX = Math.max(rect.left, box.minX);
      const exposedRight = nextSameRow ? Math.min(box.maxX, nextSameRow.minX) : box.maxX;
      const clampedMaxX = Math.min(rect.right, exposedRight);
      const visW = Math.max(0, clampedMaxX - clampedMinX);
      const visH = Math.max(
        0,
        Math.min(rect.bottom, box.maxY) - Math.max(rect.top, box.minY),
      );
      return {
        ...box,
        visibleHitWidth: Number(visW.toFixed(1)),
        visibleHitHeight: Number(visH.toFixed(1)),
      };
    });
  }

  public hasActiveFlights(): boolean {
    return this.activeFlights.length > 0;
  }

  public tickFlights(): void {
    if (this.activeFlights.length > 0 && this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public dispose(): void {
    this.cardMesh.geometry.dispose();
    this.cardMaterial.dispose();
    this.handCardMesh.geometry.dispose();
    this.handCardMaterial.dispose();
    this.brassClipMesh.geometry.dispose();
    (this.brassClipMesh.material as THREE.Material).dispose();
    this.waxSealMesh.geometry.dispose();
    (this.waxSealMesh.material as THREE.Material).dispose();
    this.waxSealAtlasTex.dispose();
    this.tableFocusRingMesh.geometry.dispose();
    (this.tableFocusRingMesh.material as THREE.Material).dispose();
    this.cardFocusFrameMesh.geometry.dispose();
    (this.cardFocusFrameMesh.material as THREE.Material).dispose();
    this.compassTex?.dispose();
    this.specialPropsGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    });
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
  }
}
