import * as THREE from 'three';
import { getMascotDef, getWorldDef } from '../../core/catalog';
import type { CanonicalWorldId, MascotId, TellKind } from '../../core/types';
import type { PartnerDecisionPosture, VisualRivalSeat } from '../../games/adapter';
import type { SeatPoseSpec } from '../tables/TableRegistry';

/**
 * High-subdivision volumetric 3D bas-relief bust shell (64x64 quads) used for compact book-perched Clover.
 */
function buildSculptedBustGeometry(width = 0.56, height = 0.56, wrapAngle = 0.58): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 64, 64);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const radius = width / Math.max(0.05, wrapAngle);
  const halfW = width * 0.5;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const theta = x / radius;
    const cx = Math.sin(theta) * radius;
    const cz = (Math.cos(theta) - 1.0) * radius;
    const vNorm = (y + height * 0.5) / height;

    const torsoMask = 1.0 - THREE.MathUtils.smoothstep(vNorm, 0.35, 0.54);
    const headMask =
      THREE.MathUtils.smoothstep(vNorm, 0.36, 0.56) *
      (1.0 - THREE.MathUtils.smoothstep(vNorm, 0.89, 1.0));
    const torsoT = Math.min(1.0, Math.max(0.0, vNorm / 0.52));
    const headT = Math.min(1.0, Math.max(0.0, (vNorm - 0.34) / 0.60));
    const torsoDome = Math.sin(torsoT * Math.PI) * 0.030 * Math.cos(theta * 1.25) * torsoMask;
    const headDome = Math.sin(headT * Math.PI) * 0.036 * Math.cos(theta * 1.48) * headMask;

    const edgeFrac = Math.min(1.0, Math.abs(x) / Math.max(0.01, halfW * 0.92));
    const silhouetteTuck = -Math.pow(edgeFrac, 2.5) * 0.028;

    pos.setXYZ(i, cx, y, cz + torsoDome + headDome + silhouetteTuck);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Full-Seated 2:3 Chair-Conforming Sculpted 3D Relief Shell (64x96 quads, 0.78m x 1.24m).
 * Anchored in chair space (bustPivot at seatPos + forward*0.11, y = -0.135m):
 *  - Upper head & torso (vNorm in [0.50..1.00]) sit upright in front of the 3D chair backrest (sCurveZ = -0.070m).
 *  - Seated hips & lap (vNorm in [0.30..0.50]) curve smoothly forward over the Y = -0.27m chair cushion to sCurveZ = +0.096m
 *    with gentle seated thigh foreshortening so hips rest flush ON TOP of the cushion and knees clear the front edge!
 *  - Lower shins & boots (vNorm in [0.00..0.30]) descend cleanly in front of the chair legs down to Y = -0.72m on the floor!
 */
function buildSculptedSeatedBodyGeometry(
  width = 0.78,
  height = 1.24,
  wrapAngle = 0.62,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 64, 96);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const radius = width / Math.max(0.05, wrapAngle);
  const halfW = width * 0.5;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const yRaw = pos.getY(i);
    const vNorm = (yRaw + height * 0.5) / height;

    const theta = x / radius;
    const upperWrapMask = THREE.MathUtils.smoothstep(vNorm, 0.36, 0.56);
    const cx = x + (Math.sin(theta) * radius - x) * upperWrapMask;
    const czWrap = (Math.cos(theta) - 1.0) * radius * 0.72 * upperWrapMask;

    const forwardLap = 1.0 - THREE.MathUtils.smoothstep(vNorm, 0.29, 0.52);
    const ankleTuck = 1.0 - THREE.MathUtils.smoothstep(vNorm, 0.04, 0.20);
    // Upper torso/back sits deep against the chair backrest (-0.135m -> lz_chair = -0.025m), curving forward +0.250m over the cushion front edge (+0.115m -> lz_chair = +0.225m) so coats & tails drape cleanly!
    const sCurveZ = -0.135 + forwardLap * 0.250 - ankleTuck * 0.008;

    const seatedShelfLift = THREE.MathUtils.smoothstep(vNorm, 0.28, 0.46) * 0.045;
    const cy = yRaw + seatedShelfLift;

    const headMask =
      THREE.MathUtils.smoothstep(vNorm, 0.68, 0.76) *
      (1.0 - THREE.MathUtils.smoothstep(vNorm, 0.93, 1.0));
    const torsoMask =
      THREE.MathUtils.smoothstep(vNorm, 0.36, 0.46) *
      (1.0 - THREE.MathUtils.smoothstep(vNorm, 0.68, 0.75));
    const legMask =
      THREE.MathUtils.smoothstep(vNorm, 0.04, 0.12) *
      (1.0 - THREE.MathUtils.smoothstep(vNorm, 0.40, 0.48));

    const headT = THREE.MathUtils.clamp((vNorm - 0.68) / 0.28, 0.0, 1.0);
    const torsoT = THREE.MathUtils.clamp((vNorm - 0.36) / 0.38, 0.0, 1.0);
    const headDome = Math.sin(headT * Math.PI) * 0.036 * Math.cos(theta * 1.55) * headMask;
    const torsoDome = Math.sin(torsoT * Math.PI) * 0.032 * Math.cos(theta * 1.30) * torsoMask;

    const lLegDist = (x + 0.095) / 0.105;
    const rLegDist = (x - 0.095) / 0.105;
    const twinLegCyl =
      (Math.exp(-lLegDist * lLegDist) + Math.exp(-rLegDist * rLegDist)) * 0.026 * legMask;

    const edgeFrac = Math.min(1.0, Math.abs(x) / Math.max(0.01, halfW * 0.90));
    const silhouetteTuck = -Math.pow(edgeFrac, 2.4) * 0.024 * upperWrapMask;

    pos.setXYZ(i, cx, cy, sCurveZ + czWrap + headDome + torsoDome + twinLegCyl + silhouetteTuck);
  }
  geom.computeVertexNormals();
  return geom;
}

interface MascotEyeRigSpec {
  leftEye: [number, number];
  rightEye: [number, number];
  leftRadius: [number, number];
  rightRadius: [number, number];
  furOffV: number;
  lidShadeMult: number;
  bottomOpaqueV: number;
  groundYOffset: number;
  reliefDepth: number;
}

function buildMergedBookStackGeometries(): {
  coversGeom: THREE.BufferGeometry;
  pagesGeom: THREE.BufferGeometry;
} {
  const stackSpecs: Array<[number, number, number]> = [
    [0.000, -0.05, 1.04],
    [0.036, 0.08, 0.98],
    [0.072, -0.09, 1.02],
    [0.108, 0.06, 0.96],
    [0.144, -0.04, 1.00],
    [0.180, 0.10, 0.95],
    [0.216, -0.03, 0.98],
  ];

  const mergeBoxes = (
    baseW: number,
    baseH: number,
    baseD: number,
    zLocalOff: number,
  ): THREE.BufferGeometry => {
    const posArr: number[] = [];
    const normArr: number[] = [];
    const uvArr: number[] = [];
    const idxArr: number[] = [];
    let vBase = 0;

    stackSpecs.forEach(([yOff, yawOff, sc], bIdx) => {
      const box = new THREE.BoxGeometry(baseW * sc, baseH, baseD * sc);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOff);
      const xShift = ((bIdx % 3) - 1) * 0.007;
      m4.compose(
        new THREE.Vector3(
          xShift + Math.sin(yawOff) * zLocalOff,
          yOff,
          -0.045 + Math.cos(yawOff) * zLocalOff,
        ),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      box.applyMatrix4(m4);
      const p = box.getAttribute('position') as THREE.BufferAttribute;
      const n = box.getAttribute('normal') as THREE.BufferAttribute;
      const u = box.getAttribute('uv') as THREE.BufferAttribute;
      const idx = box.getIndex()!;
      for (let i = 0; i < p.count; i += 1) {
        posArr.push(p.getX(i), p.getY(i), p.getZ(i));
        normArr.push(n.getX(i), n.getY(i), n.getZ(i));
        uvArr.push(u.getX(i), u.getY(i));
      }
      for (let i = 0; i < idx.count; i += 1) {
        idxArr.push(vBase + idx.getX(i));
      }
      vBase += p.count;
      box.dispose();
    });

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    out.setIndex(idxArr);
    return out;
  };

  return {
    coversGeom: mergeBoxes(0.38, 0.036, 0.25, 0.0),
    pagesGeom: mergeBoxes(0.364, 0.029, 0.236, 0.006),
  };
}
/**
 * NCC-calibrated per-character UV eye centers, per-eye iris radii (respecting monocles & spectacles!),
 * and 2D brow-fur patch vertical translation offsets across all 7 full-seated 2:3 renders + book-perched Clover.
 */
const MASCOT_EYE_RIGS: Readonly<Record<MascotId, MascotEyeRigSpec>> = {
  mochi: {
    leftEye: [0.4401, 0.8281],
    rightEye: [0.5586, 0.8281],
    leftRadius: [0.0258, 0.0167],
    rightRadius: [0.0258, 0.0167],
    furOffV: 0.0213,
    lidShadeMult: 0.95,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.058,
  },
  barnaby: {
    leftEye: [0.4349, 0.8299],
    rightEye: [0.5638, 0.8299],
    leftRadius: [0.0227, 0.0147],
    rightRadius: [0.0227, 0.0147],
    furOffV: 0.0121,
    lidShadeMult: 1.18,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.062,
  },
  vesper: {
    leftEye: [0.4375, 0.7865],
    rightEye: [0.5599, 0.7856],
    leftRadius: [0.0275, 0.0168],
    rightRadius: [0.0191, 0.0138],
    furOffV: 0.0449,
    lidShadeMult: 0.46,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.062,
  },
  pip: {
    leftEye: [0.4206, 0.8411],
    rightEye: [0.5781, 0.8411],
    leftRadius: [0.0314, 0.0178],
    rightRadius: [0.0314, 0.0178],
    furOffV: 0.0398,
    lidShadeMult: 0.94,
    bottomOpaqueV: 0.0,
    groundYOffset: -0.008,
    reliefDepth: 0.060,
  },
  aldous: {
    leftEye: [0.3984, 0.8498],
    rightEye: [0.6081, 0.8481],
    leftRadius: [0.0257, 0.0172],
    rightRadius: [0.0303, 0.0202],
    furOffV: 0.0227,
    lidShadeMult: 0.90,
    bottomOpaqueV: 0.0,
    groundYOffset: -0.014,
    reliefDepth: 0.062,
  },
  bramwell: {
    leftEye: [0.4388, 0.8542],
    rightEye: [0.5625, 0.8542],
    leftRadius: [0.0196, 0.0116],
    rightRadius: [0.0196, 0.0116],
    furOffV: 0.0176,
    lidShadeMult: 0.92,
    bottomOpaqueV: 0.0,
    groundYOffset: -0.004,
    reliefDepth: 0.062,
  },
  rocco: {
    leftEye: [0.4401, 0.8134],
    rightEye: [0.5599, 0.8142],
    leftRadius: [0.0238, 0.0148],
    rightRadius: [0.0238, 0.0148],
    furOffV: 0.0118,
    lidShadeMult: 0.84,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.060,
  },
  clover: {
    leftEye: [0.395, 0.658],
    rightEye: [0.604, 0.658],
    leftRadius: [0.040, 0.042],
    rightRadius: [0.040, 0.042],
    furOffV: 0.056,
    lidShadeMult: 0.92,
    bottomOpaqueV: 0.0,
    groundYOffset: -0.004,
    reliefDepth: 0.060,
  },
};

export interface PartnerHeadWorldBounds {
  playerId: string;
  mascotId: MascotId;
  compass: 'north' | 'west' | 'east';
  center: THREE.Vector3;
  min: THREE.Vector3;
  max: THREE.Vector3;
  corners: THREE.Vector3[];
}

interface MountedPartnerSlot {
  mascotId: MascotId;
  playerId: string;
  compass: 'north' | 'west' | 'east';
  isFullSeated: boolean;
  group: THREE.Group;
  bustPivot: THREE.Group;
  bustMesh: THREE.Mesh;
  bustMat: THREE.MeshStandardMaterial;
  turnCoasterMesh: THREE.Mesh;
  turnCoasterMat: THREE.MeshStandardMaterial;
  cookbookStackGroup: THREE.Group | null;
  activeTellKind?: TellKind;
  decisionPosture: PartnerDecisionPosture;
  lastReactionSeq: number;
  lastPostureForImpulse: PartnerDecisionPosture;
  impulseKind: PartnerDecisionPosture;
  impulseTriggeredAtSec: number;
  speechCadenceSeed: number;
  lastSpeechHeadline: string;
  socialLookTargetX: number | null;
  isDeliberatingHeavy: boolean;
  isActiveTurn: boolean;
  hasActiveSpeech: boolean;
  rimColorUniform: { value: THREE.Color };
  bounceColorUniform: { value: THREE.Color };
  depthMapUniform: { value: THREE.Texture };
  reliefDepthUniform: { value: number };
  neckPivotYUniform: { value: number };
  uvAspectUniform: { value: number };
  waistYawUniform: { value: number };
  headAnglesUniform: { value: THREE.Vector3 };
  bodyMotionUniform: { value: THREE.Vector3 };
  faceExprUniform: { value: THREE.Vector4 };
  blinkUniform: { value: number };
  squintUniform: { value: number };
  glintUniform: { value: number };
  gazeNormUniform: { value: THREE.Vector2 };
  leftEyeUniform: { value: THREE.Vector4 };
  rightEyeUniform: { value: THREE.Vector4 };
  lidSampleUniform: { value: THREE.Vector4 };
  bottomFeatherUniform: { value: number };
  // Smoothed physical pose state (split torso vs independent neck-hinged head + facial muscles!)
  curTorsoPitchX: number;
  curTorsoYawDelta: number;
  curTorsoRollZ: number;
  curHeadPitchX: number;
  curHeadYaw: number;
  curHeadRollZ: number;
  curShoulderShrug: number;
  curBrowLift: number;
  curJawOpen: number;
  curSmirk: number;
  curAsymSquint: number;
  curLiftY: number;
  curLeanZ: number;
  curSquint: number;
  curGazeX: number;
  curGazeY: number;
  breathPhaseOffset: number;
  nextBlinkSec: number;
  blinkStartSec: number;
  blinkDurationSec: number;
  pendingDoubleBlink: boolean;
  forcedBlinkOverride: number | null;
  forcedGazeOverride: [number, number] | null;
  basePose: SeatPoseSpec;
  portraitBustScale: number;
  landscapeYOffset: number;
}

export class LivingPartnerRigManager {
  private readonly root = new THREE.Group();
  private readonly proxyGroup = new THREE.Group();

  // Shared high-relief sculpted geometries & static materials across all partner switches -> 0 geometry leaks!
  private readonly bustGeom = buildSculptedBustGeometry(0.56, 0.56, 0.58);
  private readonly seatedBodyGeom = buildSculptedSeatedBodyGeometry(0.78, 1.24, 0.62);
  private hoveredRivalTarget: { rivalId: string; slotNormX?: number } | null = null;
  private latestElapsedSec = 0;
  private readonly turnCoasterGeom = new THREE.CylinderGeometry(0.030, 0.033, 0.006, 24);
  private readonly mergedBookStack = buildMergedBookStackGeometries();
  private readonly bookCoverGeomA = new THREE.BoxGeometry(0.45, 0.038, 0.25);
  private readonly bookPagesGeom = new THREE.BoxGeometry(0.43, 0.030, 0.234);
  private readonly bookCoverGeomB = new THREE.BoxGeometry(0.41, 0.034, 0.225);
  private readonly bookCoverMatA: THREE.MeshStandardMaterial;
  private readonly bookPagesMat: THREE.MeshStandardMaterial;
  private readonly bookCoverMatB: THREE.MeshStandardMaterial;
  private readonly bookCoverTex: THREE.CanvasTexture;
  private readonly neutralDepthTex: THREE.DataTexture;
  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });

  private readonly textureCache = new Map<string, THREE.Texture>();
  private slots: MountedPartnerSlot[] = [];

  constructor(parentScene: THREE.Scene) {
    this.root.name = 'LivingPartnerRigsRoot';
    this.root.visible = false;
    parentScene.add(this.root);
    this.root.add(this.proxyGroup);

    const zeroDepth = new Uint8Array([0, 0, 0, 255]);
    this.neutralDepthTex = new THREE.DataTexture(zeroDepth, 1, 1, THREE.RGBAFormat);
    this.neutralDepthTex.needsUpdate = true;

    this.bookCoverTex = this.makeVintageCookbookTexture();
    this.bookCoverMatA = new THREE.MeshStandardMaterial({
      map: this.bookCoverTex,
      color: '#8E332B',
      roughness: 0.66,
      metalness: 0.08,
    });
    this.bookPagesMat = new THREE.MeshStandardMaterial({
      color: '#EFE1C2',
      roughness: 0.86,
      metalness: 0.01,
    });
    this.bookCoverMatB = new THREE.MeshStandardMaterial({
      map: this.bookCoverTex,
      color: '#2B5B44',
      roughness: 0.66,
      metalness: 0.08,
    });
  }

  private makeVintageCookbookTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#D8C7A8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#F5D47E';
    ctx.lineWidth = 5;
    ctx.strokeRect(16, 16, 224, 224);
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, 204, 204);
    for (const sy of [54, 104, 154, 204]) {
      ctx.fillStyle = 'rgba(245, 212, 126, 0.45)';
      ctx.fillRect(14, sy, 228, 4);
    }
    ctx.fillStyle = '#FFF2C6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('PARLOR', 128, 114);
    ctx.fillText('COOKERY', 128, 144);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  }

  /**
   * Strips exterior faint border alpha halo pixels at runtime without shifting UVs,
   * preserving exact 1:1 pixel alignment between diffuse, normal, depth, and calibrated eye UVs.
   */
  private stripOuterBorderAlphaHalo(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const visited = new Uint8Array(w * h);
    const stack: number[] = [];

    const isExteriorHalo = (idx: number): boolean => {
      const o = idx * 4;
      const a = d[o + 3];
      if (a <= 58) return true;
      const minRgb = Math.min(d[o], d[o + 1], d[o + 2]);
      const maxRgb = Math.max(d[o], d[o + 1], d[o + 2]);
      return a < 215 && minRgb > 228 && maxRgb - minRgb < 22;
    };

    const pushIfHalo = (x: number, y: number) => {
      const idx = y * w + x;
      if (!visited[idx] && isExteriorHalo(idx)) {
        visited[idx] = 1;
        stack.push(idx);
      }
    };

    for (let x = 0; x < w; x += 1) {
      pushIfHalo(x, 0);
      pushIfHalo(x, h - 1);
    }
    for (let y = 0; y < h; y += 1) {
      pushIfHalo(0, y);
      pushIfHalo(w - 1, y);
    }

    while (stack.length > 0) {
      const cur = stack.pop()!;
      d[cur * 4 + 3] = 0;
      const cx = cur % w;
      const cy = (cur - cx) / w;
      if (cy > 0) pushIfHalo(cx, cy - 1);
      if (cy + 1 < h) pushIfHalo(cx, cy + 1);
      if (cx > 0) pushIfHalo(cx - 1, cy);
      if (cx + 1 < w) pushIfHalo(cx + 1, cy);
    }

    // Strictly zero all 4 outer 4px borders (Zero-Halo compliance!)
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < w; x += 1) {
        d[(y * w + x) * 4 + 3] = 0;
        d[((h - 1 - y) * w + x) * 4 + 3] = 0;
      }
    }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        d[(y * w + x) * 4 + 3] = 0;
        d[(y * w + (w - 1 - x)) * 4 + 3] = 0;
      }
    }

    // 3-pass opaque fur color bleed + outer dark cutout-ring decontamination:
    // Strips baked dark-matte outline pixels on the outermost 2px silhouette ring against bright sunlit doors!
    const srcCopy = new Uint8ClampedArray(d);
    for (let pass = 0; pass < 3; pass += 1) {
      for (let y = 2; y < h - 2; y += 1) {
        for (let x = 2; x < w - 2; x += 1) {
          const o = (y * w + x) * 4;
          const a = srcCopy[o + 3];
          if (a === 0) continue;
          let touchesTransparent = false;
          for (let dy = -2; dy <= 2 && !touchesTransparent; dy += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
              if (srcCopy[((y + dy) * w + (x + dx)) * 4 + 3] < 90) {
                touchesTransparent = true;
                break;
              }
            }
          }
          if (!touchesTransparent && a >= 232) continue;

          // Sample clean interior fur pixels (alpha >= 245 and not touching outer transparency)
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let maxLum = 0;
          let cnt = 0;
          for (let dy = -2; dy <= 2; dy += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
              if (dx === 0 && dy === 0) continue;
              const no = ((y + dy) * w + (x + dx)) * 4;
              if (srcCopy[no + 3] >= 242) {
                const lum = srcCopy[no] + srcCopy[no + 1] + srcCopy[no + 2];
                if (lum > 75) {
                  sumR += srcCopy[no];
                  sumG += srcCopy[no + 1];
                  sumB += srcCopy[no + 2];
                  if (lum > maxLum) maxLum = lum;
                  cnt += 1;
                }
              }
            }
          }
          const selfLum = srcCopy[o] + srcCopy[o + 1] + srcCopy[o + 2];
          if (cnt > 0 && (a < 232 || selfLum < maxLum * 0.55)) {
            d[o] = Math.round(sumR / cnt);
            d[o + 1] = Math.round(sumG / cnt);
            d[o + 2] = Math.round(sumB / cnt);
            if (a < 135) {
              d[o + 3] = Math.round(a * 0.35);
            }
          }
        }
      }
      srcCopy.set(d);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  private loadCachedTexture(
    url: string,
    kind: 'diffuse' | 'normal' | 'depth',
    onSwap?: (newTex: THREE.Texture) => void,
  ): THREE.Texture {
    const cacheKey = `${url}#${kind}`;
    const existing = this.textureCache.get(cacheKey);
    if (existing && (existing.image as { width?: number } | undefined)?.width !== 2) {
      return existing;
    }

    let placeholderTex = existing;
    if (!placeholderTex) {
      const placeholder = document.createElement('canvas');
      placeholder.width = 2;
      placeholder.height = 2;
      const pCtx = placeholder.getContext('2d')!;
      if (kind === 'depth') {
        pCtx.fillStyle = '#000000';
        pCtx.fillRect(0, 0, 2, 2);
      } else if (kind === 'normal') {
        pCtx.fillStyle = '#8080FF';
        pCtx.fillRect(0, 0, 2, 2);
      }
      placeholderTex = new THREE.CanvasTexture(placeholder);
      placeholderTex.colorSpace = kind === 'diffuse' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      placeholderTex.generateMipmaps = false;
      placeholderTex.minFilter = THREE.LinearFilter;
      this.textureCache.set(cacheKey, placeholderTex);
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const cur = this.textureCache.get(cacheKey);
      if (!cur) return;
      const shortEdge =
        typeof window !== 'undefined'
          ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
          : 800;
      const isPrecleanedSeated = url.includes('full_seated/');
      const maxDim =
        kind === 'diffuse'
          ? isPrecleanedSeated
            ? shortEdge < 500
              ? 864
              : 1152
            : shortEdge < 500
              ? 640
              : 768
          : kind === 'normal'
            ? shortEdge < 500
              ? 384
              : 768
            : 384;
      const longest = Math.max(img.width, img.height);
      const scale = longest > maxDim ? maxDim / longest : 1.0;
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round(img.width * scale));
      c.height = Math.max(8, Math.round(img.height * scale));
      const ctx = c.getContext('2d')!;
      if (kind === 'depth') {
        // Gentle 2px blur on depth map ensures silky-smooth sculptural 3D relief with zero pixel stair-stepping
        ctx.filter = 'blur(1.5px)';
      }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      ctx.filter = 'none';

      if (kind === 'diffuse' && c.height >= 32 && !isPrecleanedSeated) {
        this.stripOuterBorderAlphaHalo(ctx, c.width, c.height);
      }

      const freshTex = new THREE.CanvasTexture(c);
      freshTex.colorSpace = kind === 'diffuse' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      freshTex.generateMipmaps = kind === 'diffuse';
      freshTex.minFilter =
        kind === 'diffuse' ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      this.textureCache.set(cacheKey, freshTex);
      onSwap?.(freshTex);
      if (cur !== freshTex && (cur.image as { width?: number } | undefined)?.width === 2) {
        cur.dispose();
      }
    };
    img.src = url;
    return placeholderTex;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible && this.slots.length > 0) {
      this.clearSlots();
      this.proxyGroup.clear();
    }
  }

  /**
   * Optional inspection/prototype hook for verifying exact blink, gaze, and decision postures deterministically.
   */
  public setPartnerDebugExpression(
    playerIdOrIndex: string | number,
    opts: {
      blink?: number | null;
      gaze?: [number, number] | null;
      posture?: PartnerDecisionPosture;
    },
  ): void {
    const slot =
      typeof playerIdOrIndex === 'number'
        ? this.slots[playerIdOrIndex]
        : this.slots.find((s) => s.playerId === playerIdOrIndex || s.mascotId === playerIdOrIndex);
    if (!slot) return;
    if (opts.blink !== undefined) slot.forcedBlinkOverride = opts.blink;
    if (opts.gaze !== undefined) slot.forcedGazeOverride = opts.gaze;
    if (opts.posture !== undefined) {
      slot.decisionPosture = opts.posture;
      slot.impulseKind = opts.posture;
      slot.impulseTriggeredAtSec = this.latestElapsedSec;
    }
  }

  /**
   * Live interactive cursor/touch tracking: when the player hovers across an opponent's held cards (e.g. Old Maid)
   * or targets an opponent seat (e.g. Go Fish), that character's eyes & head track the hovered card in real time!
   */
  public setHoveredRivalTarget(
    target: { rivalId: string; slotNormX?: number } | null,
  ): void {
    this.hoveredRivalTarget = target ? { ...target } : null;
  }

  private resolveCompassDirection(
    rival: VisualRivalSeat,
    idx: number,
    totalRivals: number,
  ): 'north' | 'west' | 'east' {
    const raw = rival.seatCompass ?? rival.compass;
    if (raw === 'north' || raw === 'west' || raw === 'east') return raw;
    if (totalRivals <= 1) return 'north';
    if (totalRivals === 2) return idx === 0 ? 'west' : 'east';
    return idx === 0 ? 'west' : idx === 1 ? 'north' : 'east';
  }

  private resolvePoseForCompass(
    compass: 'north' | 'west' | 'east',
    seatPoses: SeatPoseSpec[],
    idx: number,
  ): SeatPoseSpec {
    const matched = seatPoses.find((p) => {
      if (compass === 'west') return p.bustPos[0] < -0.2;
      if (compass === 'east') return p.bustPos[0] > 0.2;
      return Math.abs(p.bustPos[0]) <= 0.2;
    });
    if (matched) return matched;
    const fallback = seatPoses[Math.min(idx, Math.max(0, seatPoses.length - 1))];
    if (fallback) return fallback;
    if (compass === 'west') {
      return {
        seatPos: [-0.63, 0, -0.09],
        bustPos: [-0.56, 0.25, -0.03],
        forearmsPos: [-0.41, 0.075, 0.01],
        handAnchorPos: [-0.35, 0.075, 0.02],
        rotY: 0.78,
      };
    }
    if (compass === 'east') {
      return {
        seatPos: [0.63, 0, -0.09],
        bustPos: [0.56, 0.25, -0.03],
        forearmsPos: [0.41, 0.075, 0.01],
        handAnchorPos: [0.35, 0.075, 0.02],
        rotY: -0.78,
      };
    }
    return {
      seatPos: [0, 0, -0.60],
      bustPos: [0, 0.25, -0.52],
      forearmsPos: [0, 0.075, -0.37],
      handAnchorPos: [0, 0.075, -0.33],
      rotY: 0,
    };
  }

  private resolveCompassHandAnchor(
    rival: VisualRivalSeat,
    fallbackPose: SeatPoseSpec | undefined,
    _worldId: CanonicalWorldId,
    _isPortrait: boolean,
  ): { pos: THREE.Vector3; rotY: number } {
    const compass = rival.seatCompass ?? rival.compass ?? 'north';
    if (compass === 'west') {
      const p = fallbackPose?.handAnchorPos ?? [-0.35, 0.075, 0.02];
      return { pos: new THREE.Vector3(p[0], p[1], p[2]), rotY: 1.28 };
    }
    if (compass === 'east') {
      const p = fallbackPose?.handAnchorPos ?? [0.35, 0.075, 0.02];
      return { pos: new THREE.Vector3(p[0], p[1], p[2]), rotY: -1.28 };
    }
    const p = fallbackPose?.handAnchorPos ?? [0.0, 0.075, -0.33];
    return { pos: new THREE.Vector3(p[0], p[1], p[2]), rotY: 0 };
  }

  public getRaycastProxies(): THREE.Object3D[] {
    return this.root.visible ? this.proxyGroup.children : [];
  }

  public getPartnerHeadWorldBounds(): PartnerHeadWorldBounds[] {
    if (!this.root.visible || this.slots.length === 0) return [];
    const out: PartnerHeadWorldBounds[] = [];

    for (const slot of this.slots) {
      const localMin = slot.isFullSeated
        ? new THREE.Vector3(-0.15, 0.36, -0.19)
        : new THREE.Vector3(-0.15, -0.01, -0.05);
      const localMax = slot.isFullSeated
        ? new THREE.Vector3(0.15, 0.65, -0.04)
        : new THREE.Vector3(0.15, 0.27, 0.08);
      const cornerOffsets: Array<[number, number, number]> = [
        [localMin.x, localMin.y, localMin.z],
        [localMax.x, localMin.y, localMin.z],
        [localMin.x, localMax.y, localMin.z],
        [localMax.x, localMax.y, localMin.z],
        [localMin.x, localMin.y, localMax.z],
        [localMax.x, localMin.y, localMax.z],
        [localMin.x, localMax.y, localMax.z],
        [localMax.x, localMax.y, localMax.z],
      ];
      slot.bustPivot.updateMatrixWorld(true);
      const corners: THREE.Vector3[] = [];
      const min = new THREE.Vector3(Infinity, Infinity, Infinity);
      const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      for (const [cx, cy, cz] of cornerOffsets) {
        const wv = new THREE.Vector3(cx, cy, cz).applyMatrix4(slot.bustPivot.matrixWorld);
        corners.push(wv);
        min.min(wv);
        max.max(wv);
      }
      const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
      out.push({
        playerId: slot.playerId,
        mascotId: slot.mascotId,
        compass: slot.compass,
        center,
        min,
        max,
        corners,
      });
    }
    return out;
  }

  public syncRivals(
    rivals: VisualRivalSeat[],
    seatPoses: SeatPoseSpec[],
    worldId: CanonicalWorldId,
    isPortrait = false,
  ): Map<string, { pos: THREE.Vector3; rotY: number }> {
    if (!this.root.visible) {
      const handAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();
      rivals.forEach((rival, idx) => {
        const fallbackPose = seatPoses[Math.min(idx, Math.max(0, seatPoses.length - 1))];
        handAnchors.set(
          rival.playerId,
          this.resolveCompassHandAnchor(rival, fallbackPose, worldId, isPortrait),
        );
      });
      return handAnchors;
    }

    const worldDef = getWorldDef(worldId);
    const rimCol = new THREE.Color(worldDef.accentLightHex).lerp(
      new THREE.Color(worldDef.keyLightHex),
      0.48,
    );
    const bounceCol = new THREE.Color(worldDef.bounceHex);

    const rosterChanged =
      this.slots.length !== rivals.length ||
      rivals.some((r, idx) => this.slots[idx]?.mascotId !== r.mascotId);

    if (rosterChanged) {
      this.clearSlots();
      const neededUrls = new Set<string>();
      rivals.forEach((r) => {
        const m = getMascotDef(r.mascotId);
        const diffUrl = m.seatedBodyPath ?? m.bustPath;
        const normUrl = m.seatedNormalPath ?? m.normalPath;
        const depUrl = m.seatedDepthPath ?? m.depthPath;
        neededUrls.add(`${diffUrl}#diffuse`);
        if (normUrl) neededUrls.add(`${normUrl}#normal`);
        if (depUrl) neededUrls.add(`${depUrl}#depth`);
      });
      for (const [url, tex] of this.textureCache.entries()) {
        if (!neededUrls.has(url)) {
          tex.dispose();
          this.textureCache.delete(url);
        }
      }

      rivals.forEach((r, idx) => {
        const compass = this.resolveCompassDirection(r, idx, rivals.length);
        const pose = this.resolvePoseForCompass(compass, seatPoses, idx);
        const slot = this.createPartnerSlot(r, pose, compass, idx, rimCol, bounceCol);
        this.slots.push(slot);
        this.root.add(slot.group);
      });
    }

    this.proxyGroup.clear();
    const handAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();

    // Identify active table focal seat X (speaker or active turn) so idle rivals in 3P/4P naturally watch the action!
    let focalSeatX: number | null = null;
    rivals.forEach((rv, rIdx) => {
      if (rv.isActiveTurn || Boolean(rv.speechSlip?.headline)) {
        const rc = this.resolveCompassDirection(rv, rIdx, rivals.length);
        const fp = this.resolvePoseForCompass(rc, seatPoses, rIdx);
        focalSeatX = fp.bustPos[0];
      }
    });

    rivals.forEach((rival, idx) => {
      const slot = this.slots[idx];
      if (!slot) return;

      const compass = this.resolveCompassDirection(rival, idx, rivals.length);
      const pose = this.resolvePoseForCompass(compass, seatPoses, idx);
      slot.compass = compass;

      const eyeSpec = MASCOT_EYE_RIGS[rival.mascotId];
      slot.playerId = rival.playerId;
      slot.basePose = pose;
      slot.activeTellKind = rival.activeTellKind;
      slot.isActiveTurn = rival.isActiveTurn;
      slot.isDeliberatingHeavy = Boolean(rival.isDeliberatingHeavy);
      const speechHeadline = rival.speechSlip?.headline ?? '';
      slot.hasActiveSpeech = speechHeadline.length > 0;
      if (speechHeadline && speechHeadline !== slot.lastSpeechHeadline) {
        slot.lastSpeechHeadline = speechHeadline;
        let h = 2166136261;
        for (let ci = 0; ci < speechHeadline.length; ci += 1) {
          h ^= speechHeadline.charCodeAt(ci);
          h = Math.imul(h, 16777619);
        }
        slot.speechCadenceSeed = (h >>> 0) % 997;
      } else if (!speechHeadline) {
        slot.lastSpeechHeadline = '';
      }

      const resolvedPosture: PartnerDecisionPosture =
        rival.decisionPosture ??
        (rival.isActiveTurn
          ? rival.isDeliberatingHeavy
            ? 'thinking_hard'
            : 'scanning_cards'
          : slot.hasActiveSpeech
            ? 'speaking'
            : 'idle');

      const incomingSeq = rival.reactionSeq ?? 0;
      const isImpulsePosture =
        resolvedPosture === 'head_shake_deny' ||
        resolvedPosture === 'celebrate_nod' ||
        resolvedPosture === 'caught_groan' ||
        resolvedPosture === 'surprised_jolt' ||
        resolvedPosture === 'confident_lean' ||
        resolvedPosture === 'protective_clutch';
      if (
        isImpulsePosture &&
        (incomingSeq !== slot.lastReactionSeq || resolvedPosture !== slot.lastPostureForImpulse)
      ) {
        slot.impulseKind = resolvedPosture;
        slot.impulseTriggeredAtSec = this.latestElapsedSec;
      }
      slot.lastReactionSeq = incomingSeq;
      slot.lastPostureForImpulse = resolvedPosture;
      slot.decisionPosture = resolvedPosture;
      slot.socialLookTargetX =
        focalSeatX !== null && Math.abs(focalSeatX - pose.bustPos[0]) > 0.14 ? focalSeatX : null;

      slot.rimColorUniform.value.copy(rimCol);
      slot.bounceColorUniform.value.copy(bounceCol);

      const isClover = rival.mascotId === 'clover';
      const chairAnchorX = pose.seatPos[0] + Math.sin(pose.rotY) * 0.11;
      const chairAnchorZ = pose.seatPos[2] + Math.cos(pose.rotY) * 0.11;
      if (slot.cookbookStackGroup) {
        // Clover perches on a 7-volume heirloom parlor cookbook stack resting directly ON HER CHAIR CUSHION (Y = -0.27m -> -0.025m) across all seats!
        slot.cookbookStackGroup.visible = isClover;
        slot.cookbookStackGroup.scale.setScalar(0.84);
        slot.cookbookStackGroup.position.set(chairAnchorX, -0.252, chairAnchorZ);
        slot.cookbookStackGroup.rotation.y = pose.rotY;
      }

      const isShortLandscape =
        !isPortrait &&
        typeof window !== 'undefined' &&
        (window.innerHeight || 800) < 500 &&
        (window.innerWidth || 1280) > (window.innerHeight || 800);
      const portraitBustScale = slot.isFullSeated
        ? 1.0
        : isPortrait && this.slots.length >= 3
          ? 0.90
          : 0.98;
      const landscapeYOffset = slot.isFullSeated ? 0 : isShortLandscape ? -0.016 : 0;
      slot.portraitBustScale = portraitBustScale;
      slot.landscapeYOffset = landscapeYOffset;
      slot.bottomFeatherUniform.value = 0.0;
      slot.bustPivot.scale.setScalar(portraitBustScale);

      if (slot.isFullSeated) {
        slot.bustPivot.position.set(
          chairAnchorX,
          -0.135 + eyeSpec.groundYOffset,
          chairAnchorZ,
        );
        slot.curTorsoYawDelta = 0;
        slot.bustPivot.rotation.y = pose.rotY;
      } else {
        slot.bustPivot.position.set(
          chairAnchorX,
          0.215 + eyeSpec.groundYOffset + landscapeYOffset,
          chairAnchorZ,
        );
        const initialBustYaw =
          compass === 'west' ? 0.44 : compass === 'east' ? -0.44 : pose.rotY;
        slot.curTorsoYawDelta = initialBustYaw - pose.rotY;
        slot.bustPivot.rotation.y = initialBustYaw;
      }

      slot.turnCoasterMesh.visible =
        rival.isActiveTurn || rival.isSelectedTarget || rival.isTargetable;
      if (compass === 'west') {
        slot.turnCoasterMesh.position.set(-0.405, 0.0032, -0.11);
      } else if (compass === 'east') {
        slot.turnCoasterMesh.position.set(0.405, 0.0032, -0.11);
      } else {
        slot.turnCoasterMesh.position.set(0.18, 0.0032, -0.325);
      }
      slot.turnCoasterMat.color.set(
        rival.isActiveTurn ? '#F5C85B' : rival.isSelectedTarget ? '#E89B3C' : '#A68344',
      );
      slot.turnCoasterMat.emissive.set(
        rival.isActiveTurn || rival.isSelectedTarget ? '#5C3C08' : '#000000',
      );

      // Generous 3D click/tap hit proxy on targetable seated characters (e.g. Go Fish direct opponent targeting!)
      if (rival.isTargetable && !rival.allowBlindSlotPick) {
        const proxy = new THREE.Mesh(this.proxyGeom, this.proxyMat);
        proxy.position.set(
          pose.bustPos[0] + Math.sin(pose.rotY) * 0.08,
          0.25,
          pose.bustPos[2] + Math.cos(pose.rotY) * 0.08,
        );
        proxy.rotation.y = pose.rotY;
        proxy.scale.set(0.56, 0.58, 0.36);
        proxy.userData = { rivalSeatHitId: rival.playerId };
        this.proxyGroup.add(proxy);
      }

      const fanYaw = compass === 'west' ? 1.28 : compass === 'east' ? -1.28 : 0.0;
      handAnchors.set(rival.playerId, {
        pos: new THREE.Vector3(
          pose.handAnchorPos[0],
          pose.handAnchorPos[1],
          pose.handAnchorPos[2],
        ),
        rotY: fanYaw,
      });
    });

    return handAnchors;
  }

  private createPartnerSlot(
    rival: VisualRivalSeat,
    pose: SeatPoseSpec,
    compass: 'north' | 'west' | 'east',
    index: number,
    rimCol: THREE.Color,
    bounceCol: THREE.Color,
  ): MountedPartnerSlot {
    const mascot = getMascotDef(rival.mascotId);
    const isFullSeated = Boolean(mascot.seatedBodyPath);
    const eyeSpec = MASCOT_EYE_RIGS[mascot.id];
    const group = new THREE.Group();
    group.name = `LivingPartner_${mascot.id}`;

    const rimColorUniform = { value: rimCol.clone() };
    const bounceColorUniform = { value: bounceCol.clone() };
    const depthMapUniform = { value: this.neutralDepthTex as THREE.Texture };
    const reliefDepthUniform = { value: eyeSpec.reliefDepth * 1.28 };
    const eyeMidY0 = 0.5 * (eyeSpec.leftEye[1] + eyeSpec.rightEye[1]);
    const neckPivotYUniform = {
      value: isFullSeated
        ? Math.max(0.62, eyeMidY0 - 0.118)
        : Math.max(0.32, eyeMidY0 - 0.235),
    };
    const uvAspectUniform = { value: isFullSeated ? 768.0 / 1152.0 : 1.0 };
    const waistYawUniform = { value: 0.0 };
    const headAnglesUniform = { value: new THREE.Vector3(0, 0, 0) };
    const bodyMotionUniform = { value: new THREE.Vector3(0, 0, 0) };
    const faceExprUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
    const blinkUniform = { value: 0.0 };
    const squintUniform = { value: 0.0 };
    const glintUniform = { value: 0.0 };
    const gazeNormUniform = { value: new THREE.Vector2(0, 0) };
    const leftEyeUniform = {
      value: new THREE.Vector4(
        eyeSpec.leftEye[0],
        eyeSpec.leftEye[1],
        eyeSpec.leftRadius[0],
        eyeSpec.leftRadius[1],
      ),
    };
    const rightEyeUniform = {
      value: new THREE.Vector4(
        eyeSpec.rightEye[0],
        eyeSpec.rightEye[1],
        eyeSpec.rightRadius[0],
        eyeSpec.rightRadius[1],
      ),
    };
    const lidSampleUniform = {
      value: new THREE.Vector4(eyeSpec.furOffV, eyeSpec.lidShadeMult, 0, 0),
    };
    const bottomFeatherUniform = { value: eyeSpec.bottomOpaqueV };

    const bustMat = new THREE.MeshStandardMaterial({
      transparent: true,
      alphaTest: 0.16,
      roughness: 0.65,
      metalness: 0.04,
      normalScale: new THREE.Vector2(0.68, 0.68),
    });

    const diffusePath = mascot.seatedBodyPath ?? mascot.bustPath;
    const normalPath = mascot.seatedNormalPath ?? mascot.normalPath;
    const depthPath = mascot.seatedDepthPath ?? mascot.depthPath;

    bustMat.map = this.loadCachedTexture(diffusePath, 'diffuse', (fresh) => {
      bustMat.map = fresh;
      bustMat.needsUpdate = true;
    });
    if (normalPath) {
      bustMat.normalMap = this.loadCachedTexture(normalPath, 'normal', (fresh) => {
        bustMat.normalMap = fresh;
        bustMat.needsUpdate = true;
      });
    }
    if (depthPath) {
      depthMapUniform.value = this.loadCachedTexture(depthPath, 'depth', (fresh) => {
        depthMapUniform.value = fresh;
      });
    }

    // Volumetric 2.5D/3D Rig: Chair-Locked Lap/Legs + Waist-Twisted Upper Torso + Neck-Hinged Head + Facial Muscle Deformers!
    bustMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWorldRimColor = rimColorUniform;
      shader.uniforms.uTableBounceColor = bounceColorUniform;
      shader.uniforms.uDepthMap = depthMapUniform;
      shader.uniforms.uReliefDepth = reliefDepthUniform;
      shader.uniforms.uNeckPivotY = neckPivotYUniform;
      shader.uniforms.uUvAspect = uvAspectUniform;
      shader.uniforms.uWaistYaw = waistYawUniform;
      shader.uniforms.uHeadAngles = headAnglesUniform;
      shader.uniforms.uBodyMotion = bodyMotionUniform;
      shader.uniforms.uFaceExpr = faceExprUniform;
      shader.uniforms.uBlink = blinkUniform;
      shader.uniforms.uSquint = squintUniform;
      shader.uniforms.uGlint = glintUniform;
      shader.uniforms.uGazeNorm = gazeNormUniform;
      shader.uniforms.uLeftEye = leftEyeUniform;
      shader.uniforms.uRightEye = rightEyeUniform;
      shader.uniforms.uLidSample = lidSampleUniform;
      shader.uniforms.uBottomFeatherV = bottomFeatherUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uDepthMap;
           uniform float uReliefDepth;
           uniform float uNeckPivotY;
           uniform float uUvAspect;
           uniform float uWaistYaw;
           uniform vec3 uHeadAngles;
           uniform vec3 uBodyMotion;
           varying vec2 vPartnerUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vPartnerUv = uv;`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
           float headBandN = uUvAspect < 0.85 ? 0.032 : 0.045;
           float headSpanN = uUvAspect < 0.85 ? 0.078 : 0.115;
           float headWeightN = smoothstep(uNeckPivotY - headBandN, uNeckPivotY + headSpanN, uv.y);
           vec3 haN = uHeadAngles * headWeightN;
           float cR = cos(haN.z); float sR = sin(haN.z);
           objectNormal.xy = mat2(cR, -sR, sR, cR) * objectNormal.xy;
           float cP = cos(haN.x); float sP = sin(haN.x);
           objectNormal.yz = mat2(cP, -sP, sP, cP) * objectNormal.yz;
           float waistWeightN = uUvAspect < 0.85 ? smoothstep(0.36, 0.56, uv.y) : 0.0;
           float totalYawN = haN.y + uWaistYaw * waistWeightN;
           // Note: GLSL mat2 is column-major! Right-handed Three.js +Y rotation (x' = c*x + s*z, z' = -s*x + c*z) is mat2(c, -s, s, c)!
           float cY = cos(totalYawN); float sY = sin(totalYawN);
           objectNormal.xz = mat2(cY, -sY, sY, cY) * objectNormal.xz;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float reliefSample = texture2D(uDepthMap, uv).r;
           float edgeTaper = smoothstep(0.015, 0.10, uv.x)
                           * smoothstep(0.985, 0.90, uv.x)
                           * smoothstep(0.015, 0.07, uv.y)
                           * smoothstep(0.985, 0.92, uv.y);
           transformed.z += reliefSample * edgeTaper * uReliefDepth;

           // 1. Seated Ribcage Breathing, Hip-Anchored Excitement Lift & Expressive Shoulder Shrug (boots stay planted on floor!)
           float isSeatedFull = uUvAspect < 0.85 ? 1.0 : 0.0;
           float chestLo = mix(0.03, 0.42, isSeatedFull);
           float shLo = mix(0.14, 0.55, isSeatedFull);
           float shHi = mix(0.34, 0.69, isSeatedFull);
           float headBand = mix(0.045, 0.032, isSeatedFull);
           float headSpan = mix(0.115, 0.078, isSeatedFull);
           float chestZone = smoothstep(chestLo, chestLo + 0.16, uv.y) * (1.0 - smoothstep(uNeckPivotY - 0.02, uNeckPivotY + headSpan, uv.y));
           float shoulderZone = smoothstep(shLo, shHi, uv.y)
                              * (1.0 - smoothstep(uNeckPivotY + 0.01, uNeckPivotY + headSpan + 0.02, uv.y))
                              * smoothstep(0.05, 0.24, abs(uv.x - 0.5)) * edgeTaper;
           float hipPerkWeight = mix(1.0, smoothstep(0.32, 0.54, uv.y), isSeatedFull);
           transformed.z += uBodyMotion.x * 0.014 * chestZone;
           transformed.y += uBodyMotion.x * 0.007 * chestZone + uBodyMotion.y * shoulderZone + uBodyMotion.z * hipPerkWeight;

           // 2. Independent Neck-Hinged Head Articulation around anatomical cervical spine
           float headWeight = smoothstep(uNeckPivotY - headBand, uNeckPivotY + headSpan, uv.y);
           float meshH = mix(0.56, 1.24, isSeatedFull);
           float neckLocalY = (uNeckPivotY - 0.5) * meshH + mix(0.0, 0.045, isSeatedFull);
           vec3 neckPivot = vec3(0.0, neckLocalY, mix(-0.165, -0.255, isSeatedFull));
           vec3 relP = transformed - neckPivot;
           vec3 ha = uHeadAngles * headWeight;

           float cr = cos(ha.z); float sr = sin(ha.z);
           relP.xy = mat2(cr, sr, -sr, cr) * relP.xy;
           float cp = cos(ha.x); float sp = sin(ha.x);
           relP.yz = mat2(cp, sp, -sp, cp) * relP.yz;
           float cy = cos(ha.y); float sy = sin(ha.y);
           relP.xz = mat2(cy, -sy, sy, cy) * relP.xz;

           transformed = neckPivot + relP;
           transformed.x += sin(uHeadAngles.y) * reliefSample * 0.042 * headWeight * edgeTaper;
           transformed.y -= sin(uHeadAngles.x) * reliefSample * 0.026 * headWeight * edgeTaper;

           // 3. Natural Seated Lumbar/Waist Turn: upper body turns toward camera/table while hips, lap, and boots stay locked in the chair!
           //    (GLSL column-major mat2(cwy, -swy, swy, cwy) matches Three.js right-handed Object3D.rotation.y!)
           float waistWeight = isSeatedFull * smoothstep(0.36, 0.56, uv.y);
           float wy = uWaistYaw * waistWeight;
           if (abs(wy) > 0.0001) {
             vec3 waistPivot = vec3(0.0, -0.06, -0.135);
             vec3 wRel = transformed - waistPivot;
             float cwy = cos(wy); float swy = sin(wy);
             wRel.xz = mat2(cwy, -swy, swy, cwy) * wRel.xz;
             transformed = waistPivot + wRel;
           }`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uWorldRimColor;
           uniform vec3 uTableBounceColor;
           uniform float uNeckPivotY;
           uniform float uUvAspect;
           uniform vec4 uFaceExpr;
           uniform float uBlink;
           uniform float uSquint;
           uniform float uGlint;
           uniform vec2 uGazeNorm;
           uniform vec4 uLeftEye;
           uniform vec4 uRightEye;
           uniform vec4 uLidSample;
           uniform float uBottomFeatherV;
           varying vec2 vPartnerUv;
           float gActiveLidMask = 0.0;
           vec2 gActiveFurPatchUv = vec2(0.5);

           void evalPartnerEye(
             vec2 uv,
             vec4 eyeSpec,
             float furOffV,
             float lidShadeMult,
             float blinkAmt,
             float squintAmt,
             vec2 gazeNorm,
             sampler2D tex,
             inout vec4 baseCol
           ) {
             vec2 d = (uv - eyeSpec.xy) / max(eyeSpec.zw, vec2(0.004));
             float ryScale = d.y > 0.0 ? 1.18 : 1.06;
             float r = length(vec2(d.x / 1.12, d.y / ryScale));
             if (r < 1.12) {
               // 1. Live Iris / Pupil Gaze Shift inside open eyeball
               float rawR = length(d);
               if (rawR < 0.88) {
                 float pupilWeight = 1.0 - smoothstep(0.28, 0.86, rawR);
                 vec2 gazeUv = uv - gazeNorm * eyeSpec.zw * pupilWeight * 1.14;
                 vec4 shifted = texture2D(tex, gazeUv);
                 baseCol.rgb = mix(baseCol.rgb, shifted.rgb, pupilWeight * 0.94);
               }

               // 2. True 2D Fur-Patch Eyelid Translation + Curved Eyelash Crease
               float arch = (1.0 - clamp(d.x * d.x, 0.0, 1.0)) * 0.25;
               float upperClose = clamp(blinkAmt * 1.04 + squintAmt * 0.52, 0.0, 1.04);
               float lidLineY = mix(1.14 + arch, -0.62 - arch * 0.22, upperClose);

               float lowerClose = clamp(blinkAmt * 0.34 + squintAmt * 0.46, 0.0, 0.70);
               float lowerLineY = -1.08 + lowerClose * 0.76;

               float upperCov = smoothstep(lidLineY - 0.14, lidLineY + 0.06, d.y);
               float lowerCov = 1.0 - smoothstep(lowerLineY - 0.06, lowerLineY + 0.14, d.y);
               float socketMask = 1.0 - smoothstep(0.74, 1.08, r);
               float lidMask = clamp(max(upperCov, lowerCov), 0.0, 1.0) * socketMask;

               // Living wet corneal specular catchlight inside open eye aperture
               if (rawR < 0.82 && lidMask < 0.75) {
                 vec2 catchCenter = vec2(-0.24, 0.28) + gazeNorm * 0.34;
                 float catchDist = length(d - catchCenter);
                 float catchDot = (1.0 - smoothstep(0.055, 0.175, catchDist)) * (1.0 - lidMask);
                 baseCol.rgb += vec3(1.0, 0.98, 0.91) * catchDot * 0.32;
               }

               if (lidMask > 0.005) {
                 vec2 furPatchUv = vec2(
                   uv.x,
                   clamp(eyeSpec.y + furOffV + (d.y - lidLineY) * eyeSpec.w * 0.42, 0.0, 1.0)
                 );
                 vec3 furRgb = texture2D(tex, furPatchUv).rgb * lidShadeMult;
                 float lidContour = 0.88 + 0.18 * smoothstep(-0.6, 0.8, d.y);
                 vec3 shadedLid = furRgb * lidContour;

                 float lashDist = abs(d.y - lidLineY);
                 float lashWidth = 1.0 - smoothstep(0.72, 1.04, abs(d.x));
                 float lashAlpha = (1.0 - smoothstep(0.0, 0.19, lashDist))
                                 * 0.88 * lashWidth * smoothstep(0.05, 0.25, upperClose);
                 shadedLid = mix(shadedLid, vec3(0.012, 0.005, 0.003), lashAlpha);
                 baseCol.rgb = mix(baseCol.rgb, shadedLid, lidMask);
                 if (lidMask > gActiveLidMask) {
                   gActiveLidMask = lidMask;
                   gActiveFurPatchUv = furPatchUv;
                 }
               }
             }
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             // 2.5D Facial Muscle UV Deformer (aspect-compensated for 2:3 full-seated textures, strictly bounded above collar!)
             vec2 faceUv = vPartnerUv;
             vec2 eyeMid = 0.5 * (uLeftEye.xy + uRightEye.xy);
             float eyeSpanU = max(0.09, abs(uRightEye.x - uLeftEye.x));
             float eyeSpanV = eyeSpanU * uUvAspect;
             float interiorGuard = smoothstep(0.08, 0.20, vPartnerUv.x)
                                 * smoothstep(0.92, 0.80, vPartnerUv.x)
                                 * smoothstep(0.08, 0.18, vPartnerUv.y)
                                 * smoothstep(0.96, 0.88, vPartnerUv.y);
             float collarPad = 0.026 * uUvAspect;
             float collarSpan = 0.085 * uUvAspect;
             float aboveCollar = smoothstep(uNeckPivotY + collarPad, uNeckPivotY + collarSpan, vPartnerUv.y)
                               * (1.0 - smoothstep(eyeMid.y - eyeSpanV * 0.22, eyeMid.y - eyeSpanV * 0.06, vPartnerUv.y))
                               * interiorGuard;

             // Brow arch / furrow
             vec2 lBrowD = (vPartnerUv - (uLeftEye.xy + vec2(0.0, uLeftEye.w * 1.75))) / max(vec2(0.008), vec2(uLeftEye.z * 1.85, uLeftEye.w * 1.25));
             vec2 rBrowD = (vPartnerUv - (uRightEye.xy + vec2(0.0, uRightEye.w * 1.75))) / max(vec2(0.008), vec2(uRightEye.z * 1.85, uRightEye.w * 1.25));
             float lBrowM = exp(-dot(lBrowD, lBrowD)) * interiorGuard;
             float rBrowM = exp(-dot(rBrowD, rBrowD)) * interiorGuard;
             float lBrowLift = uFaceExpr.x - uFaceExpr.w * 0.42;
             float rBrowLift = uFaceExpr.x + uFaceExpr.w * 0.42;
             faceUv.y -= (lBrowM * lBrowLift + rBrowM * rBrowLift) * 0.0135 * uUvAspect;
             float furrowIn = max(0.0, -uFaceExpr.x);
             faceUv.x += sign(vPartnerUv.x - eyeMid.x) * furrowIn * (lBrowM + rBrowM) * 0.0045;

             // Syllabic Jaw / Lower-Muzzle Speech Articulation
             vec2 jawC = vec2(eyeMid.x, eyeMid.y - eyeSpanV * 0.78);
             vec2 jawD = (vPartnerUv - jawC) / vec2(eyeSpanU * 0.62, eyeSpanV * 0.44);
             float jawM = exp(-dot(jawD, jawD)) * aboveCollar;
             faceUv.y -= uFaceExpr.y * jawM * 0.0165 * uUvAspect;
             faceUv.x += (vPartnerUv.x - eyeMid.x) * uFaceExpr.y * jawM * 0.048;

             // Cheek / Whisker-Pad Smirk or Frown
             vec2 lCheekD = (vPartnerUv - vec2(uLeftEye.x - uLeftEye.z * 0.52, eyeMid.y - eyeSpanV * 0.48)) / vec2(eyeSpanU * 0.42, eyeSpanV * 0.34);
             vec2 rCheekD = (vPartnerUv - vec2(uRightEye.x + uRightEye.z * 0.52, eyeMid.y - eyeSpanV * 0.48)) / vec2(eyeSpanU * 0.42, eyeSpanV * 0.34);
             float cheekM = (exp(-dot(lCheekD, lCheekD)) + exp(-dot(rCheekD, rCheekD))) * aboveCollar;
             faceUv.y -= uFaceExpr.z * cheekM * 0.011 * uUvAspect;

             vec4 sampledDiffuseColor = texture2D(map, faceUv);

             // Subtle furrow crease & muzzle syllable shadow for lifelike depth
             vec2 bridgeD = (vPartnerUv - vec2(eyeMid.x, eyeMid.y + eyeSpanV * 0.18)) / vec2(eyeSpanU * 0.24, eyeSpanV * 0.20);
             float bridgeShade = exp(-dot(bridgeD, bridgeD)) * furrowIn * 0.11;
             vec2 lipD = (vPartnerUv - vec2(eyeMid.x, eyeMid.y - eyeSpanV * 0.62)) / vec2(eyeSpanU * 0.36, eyeSpanV * 0.12);
             float lipShade = exp(-dot(lipD, lipD)) * uFaceExpr.y * aboveCollar * 0.14;
             sampledDiffuseColor.rgb *= (1.0 - bridgeShade - lipShade);

             float lSq = clamp(uSquint + max(0.0, uFaceExpr.w * 0.48), 0.0, 0.90);
             float rSq = clamp(uSquint + max(0.0, -uFaceExpr.w * 0.48), 0.0, 0.90);
             evalPartnerEye(faceUv, uLeftEye, uLidSample.x, uLidSample.y, uBlink, lSq, uGazeNorm, map, sampledDiffuseColor);
             evalPartnerEye(faceUv, uRightEye, uLidSample.x, uLidSample.y, uBlink, rSq, uGazeNorm, map, sampledDiffuseColor);

             if (uBottomFeatherV > 0.002) {
               float waistFade = smoothstep(uBottomFeatherV - 0.004, uBottomFeatherV + 0.022, vPartnerUv.y);
               sampledDiffuseColor.a *= waistFade;
             }
             diffuseColor *= sampledDiffuseColor;
           #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           #ifdef USE_NORMALMAP_TANGENTSPACE
             if (gActiveLidMask > 0.01) {
               vec3 lidMapN = texture2D(normalMap, gActiveFurPatchUv).xyz * 2.0 - 1.0;
               lidMapN.xy *= normalScale * 0.35;
               vec3 flatFurNormal = normalize(tbn * lidMapN);
               normal = normalize(mix(normal, flatFurNormal, gActiveLidMask));
             }
           #endif`,
        )
        .replace(
          '#include <dithering_fragment>',
          `float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.3);
           vec3 rimGlow = uWorldRimColor * fresnel * 0.46;
           vec3 bounceLift = uTableBounceColor * smoothstep(0.56, 0.0, vPartnerUv.y) * 0.16;
           float eyeBandY = 0.5 * (uLeftEye.y + uRightEye.y);
           float bandOuter = 0.055 * uUvAspect;
           float bandInner = 0.015 * uUvAspect;
           float eyeBand = smoothstep(eyeBandY - bandOuter, eyeBandY - bandInner, vPartnerUv.y)
                         * (1.0 - smoothstep(eyeBandY + bandInner, eyeBandY + bandOuter, vPartnerUv.y))
                         * smoothstep(0.28, 0.36, vPartnerUv.x)
                         * (1.0 - smoothstep(0.64, 0.72, vPartnerUv.x));
           float diag = abs((vPartnerUv.x - 0.33) + (vPartnerUv.y - eyeBandY) * 0.65 - uGlint * 0.44);
           float glintSweep = step(0.01, uGlint) * (1.0 - smoothstep(0.0, 0.042, diag)) * eyeBand;
           gl_FragColor.rgb += rimGlow + bounceLift + vec3(1.0, 0.94, 0.74) * glintSweep * 0.52;
           #include <dithering_fragment>`,
        );
    };

    const bustPivot = new THREE.Group();
    const bustMesh = new THREE.Mesh(
      isFullSeated ? this.seatedBodyGeom : this.bustGeom,
      bustMat,
    );
    bustMesh.castShadow = true;
    bustMesh.receiveShadow = true;
    bustPivot.add(bustMesh);
    group.add(bustPivot);

    const turnCoasterMat = new THREE.MeshStandardMaterial({
      color: '#D4A847',
      roughness: 0.28,
      metalness: 0.86,
    });
    const turnCoasterMesh = new THREE.Mesh(this.turnCoasterGeom, turnCoasterMat);
    group.add(turnCoasterMesh);

    let cookbookStackGroup: THREE.Group | null = null;
    if (mascot.id === 'clover') {
      // Merged into 2 static draw calls (1 covers mesh + 1 pages mesh) to keep 4P mobile well below <= 42 draw calls!
      cookbookStackGroup = new THREE.Group();
      const coversMesh = new THREE.Mesh(this.mergedBookStack.coversGeom, this.bookCoverMatA);
      const pagesMesh = new THREE.Mesh(this.mergedBookStack.pagesGeom, this.bookPagesMat);
      cookbookStackGroup.add(coversMesh, pagesMesh);
      group.add(cookbookStackGroup);
    }

    return {
      mascotId: rival.mascotId,
      playerId: rival.playerId,
      compass,
      isFullSeated,
      group,
      bustPivot,
      bustMesh,
      bustMat,
      turnCoasterMesh,
      turnCoasterMat,
      cookbookStackGroup,
      activeTellKind: rival.activeTellKind,
      decisionPosture: rival.decisionPosture ?? 'idle',
      lastReactionSeq: rival.reactionSeq ?? 0,
      lastPostureForImpulse: rival.decisionPosture ?? 'idle',
      impulseKind: 'idle',
      impulseTriggeredAtSec: -10,
      speechCadenceSeed: index * 131 + 17,
      lastSpeechHeadline: rival.speechSlip?.headline ?? '',
      socialLookTargetX: null,
      isDeliberatingHeavy: Boolean(rival.isDeliberatingHeavy),
      isActiveTurn: rival.isActiveTurn,
      hasActiveSpeech: Boolean(rival.speechSlip?.headline),
      rimColorUniform,
      bounceColorUniform,
      depthMapUniform,
      reliefDepthUniform,
      neckPivotYUniform,
      uvAspectUniform,
      waistYawUniform,
      headAnglesUniform,
      bodyMotionUniform,
      faceExprUniform,
      blinkUniform,
      squintUniform,
      glintUniform,
      gazeNormUniform,
      leftEyeUniform,
      rightEyeUniform,
      lidSampleUniform,
      bottomFeatherUniform,
      curTorsoPitchX: 0,
      curTorsoYawDelta: 0,
      curTorsoRollZ: 0,
      curHeadPitchX: 0,
      curHeadYaw: 0,
      curHeadRollZ: 0,
      curShoulderShrug: 0,
      curBrowLift: 0,
      curJawOpen: 0,
      curSmirk: 0,
      curAsymSquint: 0,
      curLiftY: 0,
      curLeanZ: 0,
      curSquint: 0,
      curGazeX: 0,
      curGazeY: 0,
      breathPhaseOffset: index * 2.15 + 0.7,
      nextBlinkSec: 1.8 + index * 1.15,
      blinkStartSec: -10,
      blinkDurationSec: 0.22,
      pendingDoubleBlink: false,
      forcedBlinkOverride: null,
      forcedGazeOverride: null,
      basePose: pose,
      portraitBustScale: 1.0,
      landscapeYOffset: 0,
    };
  }

  public update(elapsedSec: number, deltaSec = 1 / 60, cameraPos?: THREE.Vector3): void {
    this.latestElapsedSec = elapsedSec;
    if (!this.root.visible || this.slots.length === 0) return;
    const clampedDt = Math.min(0.1, Math.max(0.001, deltaSec));
    const torsoLerp = 1 - Math.exp(-clampedDt * 8.2);
    const headLerp = 1 - Math.exp(-clampedDt * 22.0);
    const exprLerp = 1 - Math.exp(-clampedDt * 18.0);

    for (const slot of this.slots) {
      const eyeSpec = MASCOT_EYE_RIGS[slot.mascotId];
      const isHoveredByHuman = this.hoveredRivalTarget?.rivalId === slot.playerId;
      const hoveredSlotNormX =
        isHoveredByHuman && this.hoveredRivalTarget?.slotNormX !== undefined
          ? this.hoveredRivalTarget.slotNormX
          : null;

      // Personality-varied respiratory rhythm (freezes slightly when human hovers over their blind cards!)
      const breathFreq =
        slot.mascotId === 'aldous' || slot.mascotId === 'bramwell'
          ? 1.32
          : slot.mascotId === 'mochi' || slot.mascotId === 'rocco'
            ? 2.05
            : 1.68;
      const breathAmp = isHoveredByHuman ? 0.45 : 1.0;
      const breath = Math.sin(elapsedSec * breathFreq + slot.breathPhaseOffset) * breathAmp;
      if (slot.isFullSeated) {
        slot.bustMesh.scale.set(1.0 + breath * 0.006, 1.0, 1.0);
      } else {
        slot.bustMesh.scale.set(1.0 + breath * 0.011, 1.0 + breath * 0.015, 1.0);
      }

      // Base organic seated torso vs independent head motion
      let targetTorsoPitchX = Math.cos(elapsedSec * 0.48 + slot.breathPhaseOffset) * 0.012;
      let targetTorsoRollZ = Math.sin(elapsedSec * 0.56 + slot.breathPhaseOffset) * 0.016;
      let targetHeadPitchX = Math.cos(elapsedSec * 0.72 + slot.breathPhaseOffset + 0.6) * 0.022;
      let targetHeadYaw = Math.sin(elapsedSec * 0.52 + slot.breathPhaseOffset) * 0.032;
      let targetHeadRollZ = Math.sin(elapsedSec * 0.66 + slot.breathPhaseOffset + 1.1) * 0.026;
      let targetShoulderShrug = Math.max(0, breath) * 0.004;
      let targetBrowLift = 0;
      let targetJawOpen = 0;
      let targetSmirk = 0;
      let targetAsymSquint =
        slot.mascotId === 'vesper' ? 0.14 : slot.mascotId === 'rocco' ? -0.10 : 0;
      let targetLiftY = breath * 0.0055;
      let targetLeanZ = 0;
      let targetSquint = 0;
      let targetGazeX = 0;
      let targetGazeY = 0;
      let glint = 0;

      // Camera-Aware 3/4 Parlor Presence: keep 2.5D bas-relief busts strictly within ±15° (±0.26 rad) of the live camera sight ray
      // so West & East side seats angle naturally toward the table without EVER flattening into 75° edge-on paper cutouts!
      let camSightAzimuth =
        slot.compass === 'west' ? 0.38 : slot.compass === 'east' ? -0.38 : slot.basePose.rotY;
      if (cameraPos) {
        const dxCam = cameraPos.x - slot.basePose.bustPos[0];
        const dzCam = Math.max(0.45, cameraPos.z - slot.basePose.bustPos[2]);
        camSightAzimuth = Math.atan2(dxCam, dzCam);
      }
      const rawCamDelta = camSightAzimuth - slot.basePose.rotY;
      const desiredTorsoYaw =
        camSightAzimuth - THREE.MathUtils.clamp(rawCamDelta * 0.20, -0.26, 0.26);
      const seatedTorsoCameraDelta = desiredTorsoYaw - slot.basePose.rotY;
      const headToCameraCompensation = THREE.MathUtils.clamp(
        (camSightAzimuth - desiredTorsoYaw) * 0.55,
        -0.22,
        0.22,
      );
      targetHeadYaw += headToCameraCompensation;

      // 1. Live Interactive Cursor / Finger Tracking (Old Maid card-pluck suspense & Go Fish direct targeting!)
      const posture = isHoveredByHuman && hoveredSlotNormX !== null ? 'nervous_watch' : slot.decisionPosture;
      const impulseAge = Math.max(0, elapsedSec - slot.impulseTriggeredAtSec);

      if (posture === 'nervous_watch') {
        const normX = hoveredSlotNormX ?? 0;
        const isCrafty = slot.mascotId === 'vesper' || slot.mascotId === 'rocco';
        targetTorsoPitchX = -0.025;
        targetLeanZ = -0.022;
        targetShoulderShrug = 0.012;
        targetHeadPitchX = 0.11;
        targetHeadYaw += normX * 0.19;
        targetHeadRollZ += normX * -0.075;
        targetGazeX = THREE.MathUtils.clamp(normX * 0.56, -0.44, 0.44);
        targetGazeY = -0.34;
        targetBrowLift = isCrafty ? 0.25 : -0.35;
        targetSmirk = isCrafty ? 0.45 : -0.25;
        targetSquint = isCrafty ? 0.24 : 0.12;
        targetAsymSquint = isCrafty ? 0.42 : 0.0;
      } else if (posture === 'thinking_hard' || posture === 'hesitating') {
        // Multi-beat human deliberation cycle: tilt head down & sweep across cards -> glance UP sharply at player/table!
        const cycle = (elapsedSec * 0.72 + slot.breathPhaseOffset) % 3.0;
        const glancingUp = cycle > 2.15 && cycle < 2.78;
        const scanWave = Math.sin(elapsedSec * 2.4 + slot.breathPhaseOffset);
        targetTorsoPitchX = 0.035;
        targetLeanZ = 0.038;
        targetHeadPitchX = glancingUp ? -0.015 : 0.175;
        targetHeadYaw += glancingUp ? 0.0 : scanWave * 0.135;
        targetHeadRollZ = Math.sin(elapsedSec * 1.25 + slot.breathPhaseOffset) * 0.095;
        targetBrowLift = glancingUp ? 0.22 : -0.58;
        targetSquint = glancingUp ? 0.14 : 0.36;
        targetAsymSquint += glancingUp ? 0.28 : 0.12;
        targetGazeX = glancingUp ? 0.0 : scanWave * 0.38;
        targetGazeY = glancingUp ? 0.04 : -0.38;
      } else if (posture === 'scanning_cards') {
        const scanWave = Math.sin(elapsedSec * 2.85 + slot.breathPhaseOffset);
        targetTorsoPitchX = 0.022;
        targetLeanZ = 0.024;
        targetHeadPitchX = 0.135;
        targetHeadYaw += scanWave * 0.115;
        targetHeadRollZ = scanWave * -0.055;
        targetBrowLift = -0.32;
        targetSquint = 0.18;
        targetGazeX = scanWave * 0.34;
        targetGazeY = -0.34;
      } else if (posture === 'head_shake_deny') {
        // Unmistakable 3-beat side-to-side "Nope — Go Fish!" head shake + protective lean-back & wry smirk!
        const env = impulseAge < 1.55 ? Math.exp(-impulseAge * 1.35) : 0.12;
        const shakeWave = Math.sin(impulseAge * 9.8);
        targetLeanZ = -0.028 * env;
        targetShoulderShrug = 0.018 * Math.sin(Math.min(1, impulseAge / 0.55) * Math.PI);
        targetHeadYaw += shakeWave * 0.255 * env;
        targetHeadRollZ += shakeWave * 0.075 * env;
        targetHeadPitchX = -0.025;
        targetBrowLift = 0.32;
        targetSmirk = 0.68;
        targetAsymSquint += 0.40;
        targetSquint = 0.18;
        targetGazeX = -shakeWave * 0.22 * env;
        targetGazeY = 0.02;
      } else if (posture === 'celebrate_nod' || posture === 'confident_lean') {
        // Energetic forward table lean + crisp double-nod + proud smirk!
        const nodEnv = impulseAge < 1.45 ? Math.exp(-impulseAge * 1.55) : 0.0;
        const nodBounce = Math.abs(Math.sin(impulseAge * 8.4)) * nodEnv;
        targetTorsoPitchX = 0.048;
        targetLeanZ = 0.056;
        targetLiftY += 0.022 + nodBounce * 0.018;
        targetHeadPitchX = -0.055 + Math.sin(impulseAge * 8.8) * 0.145 * nodEnv;
        targetHeadRollZ += Math.sin(elapsedSec * 2.8 + slot.breathPhaseOffset) * 0.065;
        targetBrowLift = 0.58;
        targetSmirk = 0.84;
        targetSquint = 0.14;
        targetGazeX = 0;
        targetGazeY = 0.03;
      } else if (posture === 'surprised_jolt') {
        // Sharp upright perk + wide eyes + raised brows!
        const joltEnv = impulseAge < 1.25 ? Math.exp(-impulseAge * 2.2) : 0.15;
        targetLiftY += 0.028 * joltEnv;
        targetLeanZ = -0.026 * joltEnv;
        targetShoulderShrug = 0.014 * joltEnv;
        targetHeadPitchX = -0.095 * joltEnv;
        targetBrowLift = 0.88;
        targetSmirk = -0.22;
        targetSquint = 0.0;
        targetGazeX = 0;
        targetGazeY = 0.06;
      } else if (posture === 'caught_groan') {
        // Two-phase physical reaction: 0..0.24s sharp recoil jolt -> 0.24s+ heavy shoulder slump, head drop & brow furrow!
        if (impulseAge < 0.24) {
          const p = impulseAge / 0.24;
          targetLeanZ = -0.034 * Math.sin(p * Math.PI);
          targetLiftY += 0.016 * (1 - p);
          targetHeadPitchX = -0.08 * (1 - p);
          targetBrowLift = 0.55 * (1 - p);
        } else {
          const slumpT = Math.min(1, (impulseAge - 0.24) / 0.35);
          const tiltSign = slot.breathPhaseOffset % 2 > 1 ? 1 : -1;
          targetTorsoPitchX = 0.055 * slumpT;
          targetTorsoRollZ = -0.042 * tiltSign * slumpT;
          targetLiftY -= 0.026 * slumpT;
          targetLeanZ = -0.012 * slumpT;
          targetShoulderShrug = -0.010 * slumpT;
          targetHeadPitchX = 0.195 * slumpT;
          targetHeadRollZ = -0.115 * tiltSign * slumpT;
          targetHeadYaw += Math.sin(impulseAge * 7.5) * 0.075 * Math.exp(-(impulseAge - 0.24) * 1.9);
          targetBrowLift = -0.78 * slumpT;
          targetSmirk = -0.68 * slumpT;
          targetSquint = 0.34 * slumpT;
          targetGazeY = -0.34 * slumpT;
        }
      } else if (posture === 'protective_clutch') {
        targetLeanZ = -0.028;
        targetShoulderShrug = 0.010;
        targetHeadPitchX = 0.065;
        targetBrowLift = -0.38;
        targetSquint = 0.28;
        targetAsymSquint += 0.25;
        targetGazeY = -0.10;
      } else if (posture === 'speaking') {
        targetTorsoPitchX = 0.022;
        targetLeanZ = 0.032;
        targetLiftY += 0.008;
        targetHeadPitchX = -0.032 + Math.sin(elapsedSec * 5.8 + slot.speechCadenceSeed) * 0.058;
        targetHeadYaw += Math.sin(elapsedSec * 3.1 + slot.speechCadenceSeed) * 0.072;
        targetHeadRollZ += Math.cos(elapsedSec * 3.6 + slot.speechCadenceSeed) * 0.052;
        targetBrowLift = 0.28 + Math.sin(elapsedSec * 4.4) * 0.18;
        targetSmirk = 0.36;
        targetGazeX = 0;
        targetGazeY = 0.02;
      } else {
        // Natural human idle attention + 3P/4P Cross-Table Social Gaze:
        // When another opponent across the table is actively playing or speaking, watch THEM!
        if (slot.socialLookTargetX !== null) {
          const dxPeer = THREE.MathUtils.clamp(
            slot.socialLookTargetX - slot.basePose.bustPos[0],
            -0.9,
            0.9,
          );
          targetHeadYaw += dxPeer * 0.24;
          targetHeadPitchX += 0.02;
          targetGazeX = THREE.MathUtils.clamp(dxPeer * 0.42, -0.36, 0.36);
          targetGazeY = -0.04;
          targetBrowLift = 0.10;
        } else {
          const attentionBeat = (elapsedSec * 0.42 + slot.breathPhaseOffset * 1.3) % 4.4;
          if (attentionBeat < 1.8) {
            // Making direct eye contact with YOU across the felt
            targetGazeX = 0;
            targetGazeY = 0.02;
            targetBrowLift = 0.08;
          } else if (attentionBeat < 3.15) {
            // Checking their own held card fan & center baize
            targetHeadPitchX += 0.095;
            targetHeadRollZ += 0.038;
            targetGazeX = Math.sin(elapsedSec * 1.35 + slot.breathPhaseOffset) * 0.20;
            targetGazeY = -0.28;
          } else {
            // Subtle parlor glance across the table rail
            const lookSide =
              slot.basePose.bustPos[0] < -0.1
                ? 0.26
                : slot.basePose.bustPos[0] > 0.1
                  ? -0.26
                  : Math.sin(elapsedSec * 0.85 + slot.breathPhaseOffset) * 0.22;
            targetGazeX = lookSide;
            targetGazeY = -0.06;
            targetHeadYaw += lookSide * 0.18;
          }
        }
      }

      // 2. Syllabic Jaw / Muzzle Articulation whenever this character has an active spoken line!
      if (slot.hasActiveSpeech) {
        const sPhase = elapsedSec * 9.4 + slot.speechCadenceSeed * 0.17;
        const wordGate = Math.max(0, Math.sin(elapsedSec * 2.9 + slot.speechCadenceSeed * 0.07) + 0.35);
        const syllabic =
          Math.pow(Math.max(0, Math.sin(sPhase) * 0.65 + Math.sin(sPhase * 1.73) * 0.35), 1.25) *
          Math.min(1.0, wordGate);
        targetJawOpen = THREE.MathUtils.clamp(syllabic * 0.92, 0, 1);
        // Layer natural conversational head cadence even if posture is a reaction impulse
        if (posture !== 'speaking') {
          targetHeadPitchX += Math.sin(sPhase * 0.6) * 0.032;
        }
      }

      // 3. Signature Species Tells layered cleanly over posture
      if (slot.activeTellKind === 'pair_bounce') {
        targetLiftY += Math.abs(Math.sin(elapsedSec * 6.4)) * 0.022;
        targetHeadRollZ += Math.sin(elapsedSec * 6.4) * 0.078;
        targetBrowLift = Math.max(targetBrowLift, 0.38);
        targetSmirk = Math.max(targetSmirk, 0.45);
      } else if (slot.activeTellKind === 'tilt_peek') {
        targetHeadPitchX += 0.11;
        targetHeadRollZ += 0.088;
        targetGazeY = -0.36;
      } else if (slot.activeTellKind === 'nervous_jitter') {
        targetTorsoRollZ += 0.06;
        targetHeadRollZ = 0.15 + Math.sin(elapsedSec * 9.2) * 0.032;
        targetShoulderShrug += 0.012;
        targetSquint = Math.max(targetSquint, 0.28);
        targetBrowLift = Math.min(targetBrowLift, -0.35);
      } else if (slot.activeTellKind === 'glint_pulse') {
        glint = (elapsedSec * 0.85) % 1.0;
        targetHeadPitchX -= 0.038;
        targetAsymSquint += 0.35;
        targetSmirk = Math.max(targetSmirk, 0.48);
      } else if (slot.activeTellKind === 'decoy_shift') {
        targetHeadYaw += Math.sin(elapsedSec * 3.2) * 0.11;
        targetHeadRollZ -= 0.065;
        targetGazeX = Math.sin(elapsedSec * 3.2) * 0.32;
        targetSmirk = Math.max(targetSmirk, 0.32);
      }

      if (slot.forcedGazeOverride) {
        targetGazeX = slot.forcedGazeOverride[0];
        targetGazeY = slot.forcedGazeOverride[1];
      }

      targetHeadPitchX = THREE.MathUtils.clamp(targetHeadPitchX, -0.24, 0.26);
      targetHeadYaw = THREE.MathUtils.clamp(targetHeadYaw, -0.34, 0.34);
      targetHeadRollZ = THREE.MathUtils.clamp(targetHeadRollZ, -0.22, 0.22);

      // Smoothly damp torso, head, and facial muscles at realistic anatomical speeds
      slot.curTorsoPitchX += (targetTorsoPitchX - slot.curTorsoPitchX) * torsoLerp;
      slot.curTorsoYawDelta += (seatedTorsoCameraDelta - slot.curTorsoYawDelta) * torsoLerp;
      slot.curTorsoRollZ += (targetTorsoRollZ - slot.curTorsoRollZ) * torsoLerp;
      slot.curHeadPitchX += (targetHeadPitchX - slot.curHeadPitchX) * headLerp;
      slot.curHeadYaw += (targetHeadYaw - slot.curHeadYaw) * headLerp;
      slot.curHeadRollZ += (targetHeadRollZ - slot.curHeadRollZ) * headLerp;
      slot.curShoulderShrug += (targetShoulderShrug - slot.curShoulderShrug) * headLerp;
      slot.curBrowLift += (targetBrowLift - slot.curBrowLift) * exprLerp;
      slot.curJawOpen += (targetJawOpen - slot.curJawOpen) * (1 - Math.exp(-clampedDt * 22.0));
      slot.curSmirk += (targetSmirk - slot.curSmirk) * exprLerp;
      slot.curAsymSquint += (targetAsymSquint - slot.curAsymSquint) * exprLerp;
      slot.curLiftY += (targetLiftY - slot.curLiftY) * torsoLerp;
      slot.curLeanZ += (targetLeanZ - slot.curLeanZ) * torsoLerp;
      slot.curSquint += (targetSquint - slot.curSquint) * exprLerp;
      slot.curGazeX += (targetGazeX - slot.curGazeX) * (1 - Math.exp(-clampedDt * 14.0));
      slot.curGazeY += (targetGazeY - slot.curGazeY) * (1 - Math.exp(-clampedDt * 14.0));

      const liveTorsoYaw = slot.isFullSeated
        ? slot.basePose.rotY
        : slot.basePose.rotY + slot.curTorsoYawDelta;
      const effectiveUpperYaw = slot.basePose.rotY + slot.curTorsoYawDelta;
      const offAxisRad = Math.abs(effectiveUpperYaw + slot.curHeadYaw * 0.5 - camSightAzimuth);
      slot.reliefDepthUniform.value =
        eyeSpec.reliefDepth * 1.28 * Math.max(0.74, Math.cos(Math.min(0.62, offAxisRad * 1.45)));

      slot.waistYawUniform.value = slot.isFullSeated
        ? THREE.MathUtils.clamp(slot.curTorsoYawDelta, -0.68, 0.68)
        : 0.0;
      slot.headAnglesUniform.value.set(slot.curHeadPitchX, slot.curHeadYaw, slot.curHeadRollZ);
      slot.bodyMotionUniform.value.set(
        breath,
        slot.curShoulderShrug,
        slot.isFullSeated ? slot.curLiftY : 0,
      );
      slot.faceExprUniform.value.set(
        slot.curBrowLift,
        slot.curJawOpen,
        slot.curSmirk,
        slot.curAsymSquint,
      );

      const chairBaseX = slot.basePose.seatPos[0];
      const chairBaseZ = slot.basePose.seatPos[2];
      const forwardLean = 0.11 + slot.curLeanZ * (slot.isFullSeated ? 0.55 : 1.0);
      if (slot.isFullSeated) {
        slot.bustPivot.position.set(
          chairBaseX + Math.sin(slot.basePose.rotY) * forwardLean,
          -0.135 + eyeSpec.groundYOffset,
          chairBaseZ + Math.cos(slot.basePose.rotY) * forwardLean,
        );
        slot.bustPivot.rotation.set(
          slot.curTorsoPitchX * 0.65,
          liveTorsoYaw,
          slot.curTorsoRollZ * 0.65,
        );
      } else {
        slot.bustPivot.position.set(
          chairBaseX + Math.sin(slot.basePose.rotY) * forwardLean,
          0.215 + eyeSpec.groundYOffset + slot.landscapeYOffset + slot.curLiftY,
          chairBaseZ + Math.cos(slot.basePose.rotY) * forwardLean,
        );
        slot.bustPivot.rotation.set(
          slot.curTorsoPitchX,
          liveTorsoYaw,
          slot.curTorsoRollZ,
        );
      }
      slot.glintUniform.value = glint;
      slot.squintUniform.value = slot.curSquint;
      slot.gazeNormUniform.value.set(slot.curGazeX, slot.curGazeY);

      // 3. Asymmetric Natural Blink & Double-Blink Scheduler (95ms snap close -> 145ms smooth open)
      if (slot.forcedBlinkOverride !== null) {
        slot.blinkUniform.value = THREE.MathUtils.clamp(slot.forcedBlinkOverride, 0, 1);
      } else {
        if (elapsedSec >= slot.nextBlinkSec) {
          slot.blinkStartSec = elapsedSec;
          slot.blinkDurationSec = 0.24;
          if (slot.pendingDoubleBlink) {
            slot.pendingDoubleBlink = false;
            const jitter = ((Math.sin(elapsedSec * 12.7 + slot.breathPhaseOffset) + 1) * 0.5) * 2.4;
            slot.nextBlinkSec = elapsedSec + 2.8 + jitter;
          } else {
            const wantDouble =
              posture === 'thinking_hard' ||
              posture === 'hesitating' ||
              posture === 'surprised_jolt' ||
              Math.sin(elapsedSec * 7.3 + slot.breathPhaseOffset) > 0.62;
            if (wantDouble) {
              slot.pendingDoubleBlink = true;
              slot.nextBlinkSec = elapsedSec + 0.30;
            } else {
              const jitter = ((Math.cos(elapsedSec * 9.1 + slot.breathPhaseOffset) + 1) * 0.5) * 2.6;
              slot.nextBlinkSec = elapsedSec + 2.7 + jitter;
            }
          }
        }

        const blinkAge = elapsedSec - slot.blinkStartSec;
        if (blinkAge >= 0 && blinkAge < slot.blinkDurationSec) {
          const closePhase = 0.095;
          if (blinkAge < closePhase) {
            const p = blinkAge / closePhase;
            slot.blinkUniform.value = p * p * (3 - 2 * p);
          } else {
            const p = (blinkAge - closePhase) / (slot.blinkDurationSec - closePhase);
            slot.blinkUniform.value = 1.0 - p * (2 - p);
          }
        } else {
          slot.blinkUniform.value = 0.0;
        }
      }
    }
  }

  private clearSlots(): void {
    for (const s of this.slots) {
      this.root.remove(s.group);
      s.bustMat.dispose();
      s.turnCoasterMat.dispose();
    }
    this.slots = [];
  }

  public dispose(): void {
    this.clearSlots();
    this.bustGeom.dispose();
    this.seatedBodyGeom.dispose();
    this.mergedBookStack.coversGeom.dispose();
    this.mergedBookStack.pagesGeom.dispose();
    this.turnCoasterGeom.dispose();
    this.bookCoverGeomA.dispose();
    this.bookPagesGeom.dispose();
    this.bookCoverGeomB.dispose();
    this.bookCoverMatA.dispose();
    this.bookPagesMat.dispose();
    this.bookCoverMatB.dispose();
    this.bookCoverTex.dispose();
    this.neutralDepthTex.dispose();
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
    for (const t of this.textureCache.values()) t.dispose();
    this.textureCache.clear();
  }
}
