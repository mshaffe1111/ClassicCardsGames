import * as THREE from 'three';
import { getMascotDef, getWorldDef } from '../../core/catalog';
import type { CanonicalWorldId, MascotId, SeatCompass6Max, TableLayoutMode, TellKind } from '../../core/types';
import type { PartnerDecisionPosture, VisualRivalSeat } from '../../games/adapter';
import { isNavigatorOffline } from '../../pwa/offlineImages';
import {
  normalizePokerSeatKey,
  type DirectorActionKey,
  type DirectorExpressionKey,
  type DirectorGazeTarget,
  type DirectorSeatWorldAnchor,
  type PokerSeatKey,
} from '../DirectorVisualContract';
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
 * Full-Seated 2:3 Chair-Conforming Sculpted 3D Relief Shell (16x24 quads, 0.78m x 1.24m).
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
  const geom = new THREE.PlaneGeometry(width, height, 16, 24);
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
  peacock: {
    leftEye: [0.456, 0.722],
    rightEye: [0.580, 0.722],
    leftRadius: [0.024, 0.016],
    rightRadius: [0.018, 0.014],
    furOffV: 0.022,
    lidShadeMult: 0.92,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.060,
  },
  chameleon: {
    leftEye: [0.402, 0.700],
    rightEye: [0.650, 0.668],
    leftRadius: [0.032, 0.026],
    rightRadius: [0.028, 0.022],
    furOffV: 0.024,
    lidShadeMult: 0.90,
    bottomOpaqueV: 0.0,
    groundYOffset: 0.0,
    reliefDepth: 0.060,
  },
};

interface V3GripRigSpec {
  northGripUv: [number, number];
  westGripUv: [number, number];
  westFeetUv: [number, number, number, number]; // [frontU, frontV, rearU, rearV]
  westFullSeated: boolean;
  northSize: number;
  westWidth: number;
  westYTop: number;
  westBendV: number;
  westFanWidthScale?: number;
  northFanWidthScale?: number;
}

export const V3_CARD_FAN_Z_OFFSET = 0.012;
export const V3_GRIP_CAP_Z_CLEARANCE = 0.008;

export const V3_GRIP_RIGS: Partial<Record<MascotId, V3GripRigSpec>> = {
  mochi: {
    // Lifted & tightened cleanly inside Hank's curved front hooves (0 cards poking past outer wrists or below hooves!)
    northGripUv: [0.500, 0.822],
    // Shifted cleanly left & up inside Hank's viewer-left [0.54, 0.54] and viewer-right [0.75, 0.50] hooves
    // with 0.78x fan width scale so the rightmost card of a 13-card fan terminates squarely INSIDE his cupped right hoof!
    westGripUv: [0.598, 0.494],
    westFeetUv: [0.512, 0.964, 0.762, 0.922],
    westFullSeated: true,
    northSize: 0.66,
    westWidth: 0.66,
    westYTop: 0.525,
    westBendV: 0.62,
    westFanWidthScale: 0.78,
    northFanWidthScale: 0.78,
  },
  barnaby: {
    northGripUv: [0.504, 0.824],
    westGripUv: [0.675, 0.464],
    westFeetUv: [0.466, 0.969, 0.724, 0.961],
    westFullSeated: true,
    northSize: 0.67,
    westWidth: 0.68,
    westYTop: 0.522,
    westBendV: 0.62,
    westFanWidthScale: 0.82,
    northFanWidthScale: 0.80,
  },
  vesper: {
    northGripUv: [0.492, 0.820],
    // Seated cleanly in Cleo's lower cupped paw with her pinching right claw gripping the right edge (0 cards past cuff!)
    westGripUv: [0.560, 0.486],
    westFeetUv: [0.564, 0.969, 0.697, 0.969],
    westFullSeated: true,
    northSize: 0.63,
    westWidth: 0.63,
    westYTop: 0.496,
    westBendV: 0.62,
    westFanWidthScale: 0.78,
    northFanWidthScale: 0.80,
  },
  pip: {
    northGripUv: [0.495, 0.822],
    westGripUv: [0.675, 0.438],
    westFeetUv: [0.610, 0.966, 0.833, 0.930],
    westFullSeated: true,
    northSize: 0.65,
    westWidth: 0.64,
    westYTop: 0.510,
    westBendV: 0.62,
    westFanWidthScale: 0.84,
    northFanWidthScale: 0.80,
  },
  aldous: {
    northGripUv: [0.502, 0.828],
    westGripUv: [0.742, 0.426],
    westFeetUv: [0.523, 0.967, 0.822, 0.918],
    westFullSeated: true,
    northSize: 0.66,
    westWidth: 0.555,
    westYTop: 0.456,
    westBendV: 0.61,
    westFanWidthScale: 0.86,
    northFanWidthScale: 0.82,
  },
  rocco: {
    northGripUv: [0.500, 0.845],
    // Tightened cleanly inside Rocco's two cupped hands (zero cards poking behind his left wrist on West/East!)
    westGripUv: [0.746, 0.418],
    westFeetUv: [0.665, 0.967, 0.863, 0.930],
    westFullSeated: true,
    northSize: 0.65,
    westWidth: 0.63,
    westYTop: 0.504,
    westBendV: 0.62,
    westFanWidthScale: 0.72,
    northFanWidthScale: 0.84,
  },
  bramwell: {
    northGripUv: [0.508, 0.855],
    // Seated snugly BETWEEN Hector's two cupped palms (bottom edge inside his lower curled fingertips, wristwatch & open palm 100% BEHIND the cards!)
    westGripUv: [0.680, 0.562],
    westFeetUv: [0.432, 0.972, 0.742, 0.930],
    westFullSeated: true,
    northSize: 0.70,
    westWidth: 0.64,
    westYTop: 0.576,
    westBendV: 0.645,
    westFanWidthScale: 0.98,
    northFanWidthScale: 0.82,
  },
  clover: {
    northGripUv: [0.500, 0.848],
    // Red woven bracelet & open paw pad stay 100% BEHIND the cards; lower curled toes & front left paw cradle cleanly!
    westGripUv: [0.715, 0.464],
    westFeetUv: [0.531, 0.969, 0.768, 0.964],
    westFullSeated: true,
    northSize: 0.66,
    westWidth: 0.66,
    westYTop: 0.518,
    westBendV: 0.62,
    westFanWidthScale: 0.86,
    northFanWidthScale: 0.84,
  },
  peacock: {
    northGripUv: [0.505, 0.840],
    westGripUv: [0.704, 0.436],
    westFeetUv: [0.656, 0.968, 0.835, 0.931],
    westFullSeated: true,
    northSize: 0.66,
    westWidth: 0.69,
    westYTop: 0.532,
    westBendV: 0.615,
    westFanWidthScale: 0.88,
    northFanWidthScale: 0.84,
  },
  chameleon: {
    northGripUv: [0.500, 0.835],
    westGripUv: [0.658, 0.440],
    westFeetUv: [0.597, 0.966, 0.813, 0.928],
    westFullSeated: true,
    northSize: 0.65,
    westWidth: 0.64,
    westYTop: 0.512,
    westBendV: 0.62,
    westFanWidthScale: 0.82,
    northFanWidthScale: 0.84,
  },
};

interface V3WestSingleEye {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  tilt: number;
  sxSpan: number; // fraction of rx sampled from real upper-eyelid fur/skin strip
  sv0: number; // source upper-eyelid V top (0..1)
  sv1: number; // source upper-eyelid V bottom (0..1)
}

interface V3WestEyeSpec {
  eyes: readonly [V3WestSingleEye, V3WestSingleEye];
  creaseColor: string;
}

interface V3WestBlinkPatchSpec {
  /** Normalized [x, y, w, h] of the stop-motion closed-eyelid patch inside west_3q.webp */
  rect: readonly [number, number, number, number];
}

const V3_WEST_BLINK_PATCHES: Partial<Record<MascotId, V3WestBlinkPatchSpec>> = {
  vesper: { rect: [0.375, 0.18403, 0.32812, 0.10764] },
  bramwell: { rect: [0.42969, 0.17882, 0.28125, 0.08333] },
  clover: { rect: [0.4375, 0.15451, 0.26042, 0.08854] },
  barnaby: { rect: [0.41146, 0.16667, 0.24479, 0.07812] },
  mochi: { rect: [0.41016, 0.1849, 0.25391, 0.07292] },
  aldous: { rect: [0.54688, 0.09028, 0.25391, 0.07726] },
  pip: { rect: [0.40885, 0.15104, 0.22396, 0.07726] },
  rocco: { rect: [0.4362, 0.15885, 0.22005, 0.07726] },
  peacock: { rect: [0.4349, 0.15538, 0.19792, 0.06424] },
  chameleon: { rect: [0.40755, 0.15017, 0.29297, 0.08767] },
};

const V3_WEST_EYE_RIGS: Partial<Record<MascotId, V3WestEyeSpec>> = {
  barnaby: {
    eyes: [
      { cx: 0.469, cy: 0.199, rx: 0.037, ry: 0.017, tilt: 0.06, sxSpan: 1.05, sv0: 0.170, sv1: 0.183 },
      { cx: 0.605, cy: 0.214, rx: 0.024, ry: 0.016, tilt: -0.06, sxSpan: 1.05, sv0: 0.186, sv1: 0.199 },
    ],
    creaseColor: '#38160E',
  },
  vesper: {
    eyes: [
      { cx: 0.466, cy: 0.235, rx: 0.048, ry: 0.028, tilt: 0.22, sxSpan: 0.42, sv0: 0.196, sv1: 0.207 },
      { cx: 0.625, cy: 0.256, rx: 0.046, ry: 0.025, tilt: -0.10, sxSpan: 0.40, sv0: 0.232, sv1: 0.240 },
    ],
    creaseColor: '#141216',
  },
  bramwell: {
    eyes: [
      { cx: 0.499, cy: 0.215, rx: 0.034, ry: 0.015, tilt: -0.04, sxSpan: 1.05, sv0: 0.189, sv1: 0.200 },
      { cx: 0.651, cy: 0.227, rx: 0.024, ry: 0.015, tilt: 0.04, sxSpan: 1.05, sv0: 0.201, sv1: 0.212 },
    ],
    creaseColor: '#241C18',
  },
  clover: {
    eyes: [
      { cx: 0.506, cy: 0.196, rx: 0.034, ry: 0.021, tilt: -0.04, sxSpan: 1.00, sv0: 0.158, sv1: 0.173 },
      { cx: 0.636, cy: 0.203, rx: 0.026, ry: 0.020, tilt: 0.05, sxSpan: 1.00, sv0: 0.166, sv1: 0.181 },
    ],
    creaseColor: '#2E1A0C',
  },
  mochi: {
    eyes: [
      { cx: 0.475, cy: 0.219, rx: 0.044, ry: 0.019, tilt: 0.06, sxSpan: 0.95, sv0: 0.188, sv1: 0.200 },
      { cx: 0.609, cy: 0.226, rx: 0.034, ry: 0.018, tilt: -0.06, sxSpan: 0.95, sv0: 0.196, sv1: 0.208 },
    ],
    creaseColor: '#2B160C',
  },
  aldous: {
    eyes: [
      { cx: 0.609, cy: 0.129, rx: 0.041, ry: 0.023, tilt: 0.04, sxSpan: 0.95, sv0: 0.095, sv1: 0.106 },
      { cx: 0.750, cy: 0.132, rx: 0.030, ry: 0.021, tilt: -0.04, sxSpan: 0.95, sv0: 0.098, sv1: 0.109 },
    ],
    creaseColor: '#2A2F1C',
  },
  pip: {
    eyes: [
      { cx: 0.468, cy: 0.188, rx: 0.038, ry: 0.021, tilt: 0.05, sxSpan: 0.90, sv0: 0.156, sv1: 0.168 },
      { cx: 0.583, cy: 0.194, rx: 0.029, ry: 0.019, tilt: -0.05, sxSpan: 0.90, sv0: 0.164, sv1: 0.175 },
    ],
    creaseColor: '#121822',
  },
  rocco: {
    eyes: [
      { cx: 0.497, cy: 0.194, rx: 0.040, ry: 0.022, tilt: 0.05, sxSpan: 0.95, sv0: 0.162, sv1: 0.173 },
      { cx: 0.599, cy: 0.201, rx: 0.036, ry: 0.021, tilt: -0.05, sxSpan: 0.95, sv0: 0.169, sv1: 0.180 },
    ],
    creaseColor: '#3B2214',
  },
  peacock: {
    eyes: [
      { cx: 0.490, cy: 0.188, rx: 0.035, ry: 0.018, tilt: 0.06, sxSpan: 0.85, sv0: 0.158, sv1: 0.168 },
      { cx: 0.589, cy: 0.189, rx: 0.024, ry: 0.016, tilt: -0.06, sxSpan: 0.85, sv0: 0.160, sv1: 0.170 },
    ],
    creaseColor: '#142030',
  },
  chameleon: {
    eyes: [
      { cx: 0.474, cy: 0.194, rx: 0.044, ry: 0.028, tilt: 0.05, sxSpan: 0.90, sv0: 0.156, sv1: 0.168 },
      { cx: 0.650, cy: 0.199, rx: 0.029, ry: 0.021, tilt: -0.05, sxSpan: 0.90, sv0: 0.166, sv1: 0.178 },
    ],
    creaseColor: '#1E3A2F',
  },
};

function makeEngravedTurnCoasterTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Brushed turned antique-brass radial gradient base
  const grad = ctx.createRadialGradient(cx - 18, cy - 18, 8, cx, cy, 128);
  grad.addColorStop(0.0, '#F5DB96');
  grad.addColorStop(0.45, '#D7A94E');
  grad.addColorStop(0.82, '#B68534');
  grad.addColorStop(1.0, '#6E4B18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric lathe-turned micro-grooves
  for (let r = 14; r < 122; r += 4) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(255, 240, 190, 0.14)' : 'rgba(62, 38, 10, 0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Engraved recessed double brass bezel ring + milled knurling ticks
  ctx.beginPath();
  ctx.arc(cx, cy, 106, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 36, 8, 0.68)';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 236, 178, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(65, 40, 10, 0.52)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Milled compass notches between outer & inner engraved rings
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const isMajor = i % 9 === 0;
    const r0 = isMajor ? 88 : 92;
    const r1 = 100;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = isMajor ? 'rgba(54, 32, 8, 0.72)' : 'rgba(62, 38, 10, 0.42)';
    ctx.lineWidth = isMajor ? 2.6 : 1.4;
    ctx.stroke();
  }

  // Delicate engraved 4-point parlor compass star medallion in center
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
    const rr = i % 2 === 0 ? 54 : 16;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(72, 44, 12, 0.34)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 34, 8, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#E8C068';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 34, 8, 0.76)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function buildGroundedTurnCoasterGeometry(): THREE.CylinderGeometry {
  // Beveled antique-brass turn medallion CylinderGeometry with dark recessed lower contact-AO bevel (0 extra draw calls!)
  const geom = new THREE.CylinderGeometry(0.029, 0.0355, 0.0058, 24, 2);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    let shade = 1.0;
    if (y < -0.0018) {
      // Bottom rim flares slightly into a dark cast-shadow collar on the tabletop
      shade = r > 0.030 ? 0.14 : 0.24;
    } else if (y < 0.0015) {
      shade = 0.62;
    } else if (r > 0.025) {
      shade = 1.08; // Crisp sunlit upper bevel rim
    } else {
      shade = 0.92;
    }
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geom;
}

const NORTH_TROUSER_TINTS: Readonly<Record<MascotId, string>> = {
  barnaby: '#28364A',   // Gus: dark indigo denim
  vesper: '#25242B',    // Cleo: charcoal slacks
  bramwell: '#243044',  // Bramwell: navy wool trousers
  clover: '#2C3D52',    // Sunny: classic denim jeans
  pip: '#20232B',       // Glimmer: dark charcoal jeans
  rocco: '#2B3A4D',     // Jinx: slate denim
  mochi: '#4A3A2B',     // Hank: worn canvas work pants
  peacock: '#1E243B',   // Beau: midnight velvet trousers
  chameleon: '#364230', // Camille: olive field chinos
  aldous: '#383B30',    // Shelldon: deep olive-slate trousers
};

/**
 * 1-draw-call sculpted North Under-Table Seated Lower Body (waist/lap bridge + seated thighs + bent knees/shins + grounded leather boots on FLOOR_Y = -0.74m).
 * Eliminates the "cardboard floating torso over empty chair" illusion when peering between table legs!
 */
function buildNorthUnderTableSeatedLegsGeometry(): THREE.BufferGeometry {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];
  let vBase = 0;

  const appendGeomPart = (
    geom: THREE.BufferGeometry,
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    topTint: [number, number, number],
    botTint: [number, number, number],
  ) => {
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, cy, cz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    geom.applyMatrix4(m4);
    const p = geom.getAttribute('position') as THREE.BufferAttribute;
    const n = geom.getAttribute('normal') as THREE.BufferAttribute;
    const idx = geom.getIndex()!;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < p.count; i += 1) {
      const y = p.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanY = Math.max(0.001, maxY - minY);
    for (let i = 0; i < p.count; i += 1) {
      const y = p.getY(i);
      const t = (y - minY) / spanY;
      // Warm, readable under-table AO shadow gradient so seated trousers, knees & boots read clearly
      // beneath the tabletop across Portrait, Landscape, AND Desktop 1280x800 (zero floating-torso daylight!)
      const ao = 0.58 + 0.30 * (1.0 - Math.abs(t - 0.36));
      posArr.push(p.getX(i), y, p.getZ(i));
      normArr.push(n.getX(i), n.getY(i), n.getZ(i));
      colArr.push(
        (botTint[0] + (topTint[0] - botTint[0]) * t) * ao,
        (botTint[1] + (topTint[1] - botTint[1]) * t) * ao,
        (botTint[2] + (topTint[2] - botTint[2]) * t) * ao,
      );
    }
    for (let i = 0; i < idx.count; i += 1) {
      idxArr.push(vBase + idx.getX(i));
    }
    vBase += p.count;
    geom.dispose();
  };

  const pantsTop: [number, number, number] = [0.86, 0.86, 0.88];
  const pantsBot: [number, number, number] = [0.64, 0.64, 0.68];
  const bootTop: [number, number, number] = [0.58, 0.42, 0.30];
  const bootBot: [number, number, number] = [0.36, 0.25, 0.17];

  // 1. Sculpted seated waist, hips & lap bridge sealing solidly from North's shirt hem down onto the chair cushion
  appendGeomPart(
    new THREE.CylinderGeometry(0.175, 0.195, 0.31, 12, 1),
    0.0,
    -0.165,
    -0.460,
    0.10,
    0.0,
    [0.54, 0.54, 0.56],
    pantsBot,
  );
  const shadowTint: [number, number, number] = [0.08, 0.08, 0.09];
  for (const s of [-1, 1] as const) {
    // 2. Full sculpted seated thighs extending forward across Y=-0.285m chair seat cushion under the table apron
    appendGeomPart(
      new THREE.CylinderGeometry(0.082, 0.072, 0.33, 10, 1),
      s * 0.102,
      -0.285,
      -0.375,
      Math.PI * 0.5 + 0.06,
      s * 0.07,
      pantsTop,
      pantsBot,
    );
    // 2b. Rounded knee caps closing the bend cleanly forward of the table apron occlusion line
    appendGeomPart(
      new THREE.SphereGeometry(0.075, 10, 8),
      s * 0.118,
      -0.302,
      -0.245,
      0.0,
      0.0,
      pantsTop,
      pantsBot,
    );
    // 3. Full tapered trouser shins angled naturally forward under the table (z = -0.245 -> -0.165) so Desktop 1280x800,
    //    Landscape 844x390 & Portrait 390x844 sightlines see grounded dark legs instead of empty flagstones straight through!
    appendGeomPart(
      new THREE.CylinderGeometry(0.070, 0.056, 0.42, 10, 1),
      s * 0.128,
      -0.495,
      -0.205,
      0.19,
      s * 0.06,
      pantsTop,
      pantsBot,
    );
    // 4. Grounded rounded-toe leather boots planted solidly on FLOOR_Y = -0.74m cleanly visible beneath open-bottom tables!
    const bootGeom = new THREE.SphereGeometry(0.056, 10, 8);
    bootGeom.scale(0.96, 0.78, 2.02);
    appendGeomPart(
      bootGeom,
      s * 0.136,
      -0.702,
      -0.125,
      0.0,
      s * 0.16,
      bootTop,
      bootBot,
    );
    // 5. Baked soft contact-shadow sole grounding pad on FLOOR_Y = -0.737m (+0 draw calls, +0 VRAM!)
    const padGeom = new THREE.CylinderGeometry(0.082, 0.092, 0.004, 12, 1);
    padGeom.scale(0.92, 1.0, 1.55);
    appendGeomPart(
      padGeom,
      s * 0.136,
      -0.737,
      -0.132,
      0.0,
      s * 0.16,
      shadowTint,
      shadowTint,
    );
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  out.setIndex(idxArr);
  return out;
}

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
  seat6Max?: SeatCompass6Max;
  isFullSeated: boolean;
  isV3StopMotion: boolean;
  v3UsesExprAtlas: boolean;
  v3MirrorX: boolean;
  v3PortraitTuck: boolean;
  isPortraitViewport: boolean;
  v3ActiveQuadKey: string;
  v3BatchIdx: number;
  v3CharDir: string;
  v3BaseUrl: string;
  v3GripUrl: string;
  v3WestBlinkUrl: string;
  v3ReactUrl: string;
  v3ActionsUrl: string;
  v3DramaActionsUrl: string;
  v3ActionBurstUntilSec: number;
  v3ActionBurstKey: DirectorActionKey | null;
  v3WasActiveTurn: boolean;
  directorExprKey: DirectorExpressionKey | null;
  directorExprUntilSec: number;
  directorGazeTarget: DirectorGazeTarget | null;
  fidgetIntensity: number;
  fidgetFalsePull: boolean;
  fidgetStartedAtSec: number;
  curSpeciesSinkY: number;
  curSpeciesLeanZ: number;
  oldMaidHoverTellUntilSec: number;
  oldMaidHoverIsQueen: boolean;
  oldMaidHoverIntensity: number;
  oldMaidHoverSlotNormX: number;
  lastCardFanWorldPos: THREE.Vector3;
  lastCardFanRotY: number;
  v3QuadW: number;
  v3QuadH: number;
  v3FullSeatedSide: boolean;
  v3GripUv: [number, number];
  v3BreathScaleX: number;
  v3BreathScaleY: number;
  group: THREE.Group;
  bustPivot: THREE.Group;
  bustMesh: THREE.Mesh;
  bustMat: THREE.MeshStandardMaterial;
  gripCapMesh: THREE.Mesh | null;
  gripCapMat: THREE.MeshStandardMaterial | null;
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
  private readonly v3NorthGeom = new THREE.PlaneGeometry(0.74, 0.74, 1, 1);
  private readonly v3SideGeom = new THREE.PlaneGeometry(0.58, 0.78, 1, 1);
  private hoveredRivalTarget: { rivalId: string; slotNormX?: number } | null = null;
  private latestElapsedSec = 0;
  private readonly turnCoasterGeom = buildGroundedTurnCoasterGeometry();
  private readonly turnCoasterTex = makeEngravedTurnCoasterTexture();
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
  private readonly v3ImageCache = new Map<string, HTMLImageElement>();
  private readonly v3PendingCallbacks = new Map<string, Array<(img: HTMLImageElement) => void>>();
  private readonly v3FailedUrls = new Set<string>();
  private readonly v3BustSlotW: number;
  private readonly v3BustSlotH: number;
  private readonly v3GripSlotW: number;
  private readonly v3GripSlotH: number;
  private v3BatchSlots = 3;
  private readonly v3BustBatchCanvas: HTMLCanvasElement;
  private v3BustBatchTex: THREE.CanvasTexture;
  private v3BustBatchGeom: THREE.BufferGeometry;
  private readonly v3BustBatchMat: THREE.MeshStandardMaterial;
  private readonly v3BustBatchMesh: THREE.Mesh;
  private readonly v3GripBatchCanvas: HTMLCanvasElement;
  private v3GripBatchTex: THREE.CanvasTexture;
  private v3GripBatchGeom: THREE.BufferGeometry;
  private readonly v3GripBatchMat: THREE.MeshStandardMaterial;
  private readonly v3GripBatchMesh: THREE.Mesh;
  private readonly northSeatedLegsGeom: THREE.BufferGeometry;
  private readonly northSeatedLegsMat: THREE.MeshStandardMaterial;
  private readonly northSeatedLegsMesh: THREE.Mesh;
  private readonly v3IsParkUniform = { value: 0.0 };
  private readonly v3WorldModeUniform = { value: 0.0 }; // 0=legacy, 1=park_bench, 2=kitchen_morning, 3=aquarium_slate, 4=conservatory_hearth, 5=pullman_express, 6=velvet_club
  private readonly v3TimeUniform = { value: 0.0 };
  private readonly v3RimColorUniform = { value: new THREE.Color('#FFD992') };
  private readonly v3BounceColorUniform = { value: new THREE.Color('#C88C54') };
  private readonly v3AmbientTintUniform = { value: new THREE.Color('#FFFFFF') };
  private readonly v3OverheadFeatherUniform = { value: 0.0 };
  private readonly v3ChameleonMoodTintUniform = { value: new THREE.Color(1.0, 1.0, 1.0) };
  private readonly v3ChameleonSlotUUniform = { value: new THREE.Vector2(2.0, -1.0) };
  private readonly bystanderTimers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private blackjackDealerActive = false;
  private pokerNorthCupActive = false;
  private portraitPokerSemicircle = false;
  private isLobbyMode = false;
  private directorIsolateSeat: 'north' | 'west' | 'east' | null = null;
  private directorHideSeat: 'north' | 'west' | 'east' | null = null;
  private slots: MountedPartnerSlot[] = [];

  private static readonly V3_BATCH_COLS = 8;
  private static readonly V3_BATCH_ROWS = 16;

  private static createQuadBatchGeometry(maxSlots: number): THREE.BufferGeometry {
    const cols = LivingPartnerRigManager.V3_BATCH_COLS;
    const rows = LivingPartnerRigManager.V3_BATCH_ROWS;
    const stride = cols + 1;
    const vertsPerSlot = (rows + 1) * stride;
    const positions = new Float32Array(maxSlots * vertsPerSlot * 3);
    const normals = new Float32Array(maxSlots * vertsPerSlot * 3);
    const uvs = new Float32Array(maxSlots * vertsPerSlot * 2);
    const slotLocalUvs = new Float32Array(maxSlots * vertsPerSlot * 4);
    const gripMeta = new Float32Array(maxSlots * vertsPerSlot * 2);
    const indices: number[] = [];
    for (let s = 0; s < maxSlots; s += 1) {
      const b = s * vertsPerSlot;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const v00 = b + r * stride + c;
          const v10 = v00 + 1;
          const v01 = v00 + stride;
          const v11 = v01 + 1;
          indices.push(v00, v10, v11, v00, v11, v01);
        }
      }
      for (let k = 0; k < vertsPerSlot; k += 1) {
        normals[(b + k) * 3 + 2] = 1;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('aSlotLocalUv', new THREE.BufferAttribute(slotLocalUvs, 4));
    g.setAttribute('aGripMeta', new THREE.BufferAttribute(gripMeta, 2));
    g.setIndex(indices);
    return g;
  }

  /**
   * 3D Chair-Conforming Seated Profile for Full-Body V3 Stop-Motion Side Characters:
   *  - Head & upper torso sit upright cleanly IN FRONT OF the cedar chair backrest (z = -0.06m).
   *  - Hands rest naturally ABOVE the Y = 0.0m cedar tabletop (+0.072m).
   *  - Seated hips & thighs glide smoothly forward ON TOP OF the Y = -0.325m slatted cedar seat pan (ZERO chair guillotine!).
   *  - Knees, jeans/corduroy shins & leather boots/elephant feet hang down IN FRONT OF the front chair apron (z = +0.21m)
   *    all the way to Y = -0.738m planted solidly on the FLOOR_Y = -0.74m flagstones!
   */
  /**
   * Single canonical rest transform for V3 stop-motion characters shared by BOTH syncRivals() (handAnchor computation)
   * AND update() (live animation), guaranteeing 0.00mm split-brain drift between body, cards & front grip caps!
   */
  private static getV3SlotRestTransform(
    slot: MountedPartnerSlot,
    portraitPokerSemicircle = false,
  ): {
    x: number;
    y: number;
    z: number;
    yaw: number;
  } {
    // Dedicated 6-Max wing seating (west_far / east_far / west_near / east_near / north)
    if (slot.seat6Max === 'west_far' || slot.seat6Max === 'east_far') {
      const sign = slot.seat6Max === 'west_far' ? -1 : 1;
      const trunkLift = slot.mascotId === 'bramwell' ? 0.014 : 0;
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      const minY = 0.042 - gripLocalY;
      const baseY = 0.270 + trunkLift + slot.landscapeYOffset;
      return {
        x: sign * 0.56,
        y: Math.max(baseY, minY),
        z: -0.495,
        yaw: sign * -0.24,
      };
    }
    if (slot.seat6Max === 'west_near' || slot.seat6Max === 'east_near') {
      const sign = slot.seat6Max === 'west_near' ? -1 : 1;
      if (slot.v3FullSeatedSide) {
        if (portraitPokerSemicircle) {
          // Mobile Portrait (390x844) Poker: seat West/East rivals squarely on the visible wooden side chairs
          // tucked cleanly inside 390px horizontal bounds so 100% of Hank & Camille's faces, ears & shoulders stay unclipped!
          return {
            x: sign * 0.56,
            y: -(1.0 - slot.portraitBustScale) * 0.74 + 0.068,
            z: -0.15,
            yaw: sign * -0.34,
          };
        }
        return {
          x: sign * 0.80,
          y: -(1.0 - slot.portraitBustScale) * 0.74,
          z: 0.08,
          yaw: sign * -0.68,
        };
      }
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      return {
        x: sign * 0.76,
        y: Math.max(0.205, 0.045 - gripLocalY),
        z: 0.08,
        yaw: sign * -0.58,
      };
    }
    if (slot.compass === 'north') {
      const trunkLift = slot.mascotId === 'bramwell' ? 0.014 : 0;
      const muleSitDrop = slot.mascotId === 'mochi' ? -0.022 : 0;
      // actions_core_2x2 / actions_drama_2x2 frames crop the lower shirt hem slightly higher than north_idle; drop -0.028m
      // so the shirt hem stays 100% flush behind the tabletop edge with ZERO dark waist gap above the chair!
      const actionHemDropY =
        slot.v3ActiveQuadKey.startsWith('A:') || slot.v3ActiveQuadKey.startsWith('D:') ? -0.028 : 0;
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      if (slot.v3PortraitTuck) {
        // 3P/4P Portrait (elevated pull-back camera): 1.15x bust scale + z=-0.422 seats North flush behind the tabletop rim
        // with ZERO daylight waist gap while keeping hands cleanly lifted above tabletop!
        const portraitNorthLift = 0.044;
        const minNorthY = 0.036 + portraitNorthLift - gripLocalY;
        const baseNorthY = 0.270 + trunkLift + portraitNorthLift + slot.landscapeYOffset;
        return {
          x: 0,
          y: Math.max(baseNorthY, minNorthY) + actionHemDropY + muleSitDrop,
          z: -0.422,
          yaw: 0,
        };
      }
      // 1P/2P Portrait (Living Lobby, War, Blackjack, Eyes-Over-Cards) & Desktop/Landscape:
      // Dual-grounding invariant guarantees torso hem stays cleanly BEHIND table rim (<= -0.072m Portrait / <= -0.056m Desktop)
      // with ZERO daylight sliver through slatted chairs, while paws stay cleanly above tabletop!
      const halfH = slot.v3QuadH * slot.portraitBustScale * 0.5;
      const rimDepth = slot.isPortraitViewport ? 0.074 : 0.056;
      const maxGroundedY = halfH - rimDepth;
      const minGripY = (slot.isPortraitViewport ? 0.014 : 0.020) - gripLocalY;
      const baseNorthY = 0.268 + trunkLift + slot.landscapeYOffset;
      const solvedNorthY = Math.min(maxGroundedY, Math.max(baseNorthY, minGripY));
      return {
        x: 0,
        y: solvedNorthY + actionHemDropY + muleSitDrop,
        z: -0.425,
        yaw: 0,
      };
    }
    const sign = slot.compass === 'west' ? -1 : 1;
    if (slot.v3FullSeatedSide) {
      // Unified chair/body seating:
      // - Portrait Poker Semicircle (390x844): tucked inward to +-0.495 / z=-0.24 so 100% of Hank & Camille's faces, ears & shoulders sit unclipped inside 390px!
      // - Portrait Classic 4P: pulled +0.035m outward (+-0.677) & lifted +0.088m so hooves/paws & fans sit cleanly ABOVE Y=0 table edges!
      // - Desktop / Landscape: shifted ~3.7cm outward to +-0.725 matching SeatBack_Left/Right so Sunny's front sneaker cleanly clears the front-right table leg!
      const isPortraitPokerTuck = slot.v3PortraitTuck && portraitPokerSemicircle;
      // Peacock (Beau) has a wide fanned tail occupying the rear 40% of the quad; +0.028m outward & -0.010m back
      // seats Beau's hips & thighs squarely across the CENTER of the cedar chair planks (closing empty rear seat!)
      // while keeping his penny loafer grounded on flagstones and 100% of his plumes behind both cedar slats!
      const isPeacockSide = slot.mascotId === 'peacock';
      const peacockInwardX = isPeacockSide ? sign * 0.028 : 0;
      const peacockFwdZ = isPeacockSide ? -0.010 : 0;
      const sideX =
        (isPortraitPokerTuck ? sign * 0.555 : slot.v3PortraitTuck ? sign * 0.677 : sign * 0.725) +
        peacockInwardX;
      const sideY =
        -(1.0 - slot.portraitBustScale) * 0.74 +
        (isPortraitPokerTuck ? 0.072 : slot.v3PortraitTuck ? 0.088 : 0);
      const sideZ =
        (isPortraitPokerTuck ? -0.18 : slot.v3PortraitTuck ? -0.112 : -0.128) + peacockFwdZ;
      const sideYaw =
        slot.compass === 'west'
          ? isPortraitPokerTuck
            ? 0.28
            : slot.v3PortraitTuck
              ? 0.38
              : 0.44
          : isPortraitPokerTuck
            ? -0.28
            : slot.v3PortraitTuck
              ? -0.38
              : -0.44;
      return { x: sideX, y: sideY, z: sideZ, yaw: sideYaw };
    }
    const trunkLift = slot.mascotId === 'bramwell' ? 0.014 : 0;
    const portraitSideLift = slot.v3PortraitTuck ? 0.045 : 0;
    // Align non-full-seated side busts (Glimmer, Jinx, Shelldon, Hank) directly with side chair centers (zero floating over thermos/mug!)
    const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
    const minBustYForTableClearance = 0.052 + portraitSideLift - gripLocalY;
    const baseBustY = (slot.v3PortraitTuck ? 0.225 : 0.195) + portraitSideLift + trunkLift * 0.5 + slot.landscapeYOffset;
    const sideBustY = Math.max(baseBustY, minBustYForTableClearance);
    return {
      x: slot.v3PortraitTuck ? sign * 0.635 : sign * 0.68,
      y: sideBustY,
      z: -0.14,
      yaw:
        slot.compass === 'west'
          ? slot.v3PortraitTuck
            ? 0.28
            : 0.34
          : slot.v3PortraitTuck
            ? -0.28
            : -0.34,
    };
  }

  private static sampleV3SeatedProfile(
    slot: MountedPartnerSlot,
    vImg: number,
  ): { ly: number; lz: number } {
    if (!slot.v3FullSeatedSide) {
      return {
        ly: (0.5 - vImg) * slot.v3QuadH * slot.v3BreathScaleY,
        lz: 0.0,
      };
    }
    const rig = V3_GRIP_RIGS[slot.mascotId];
    const handV = slot.v3GripUv[1];
    const yTop = rig?.westYTop ?? 0.52;
    const bendV = rig?.westBendV ?? 0.62;
    const vHeadTop = 0.058;
    const vBootBot = 0.970;
    const yBootBot = -0.738;
    // Exact 1:1 true-aspect-ratio (1.500 height/width for 768x1152 plates) across head, face, shoulders, torso & arms — zero vertical chest squash!
    const upperSlope = 1.50 * slot.v3QuadW;
    const yAtBend = yTop - (bendV - vHeadTop) * upperSlope;

    let ly: number;
    if (vImg <= bendV) {
      ly = yTop - (vImg - vHeadTop) * upperSlope;
    } else if (vImg <= vBootBot) {
      // C1-continuous cubic Hermite descent from waist bend onto Y=-0.325 cedar seat pan and down to Y=-0.738 flagstones
      const span = Math.max(1e-4, vBootBot - bendV);
      const t = (vImg - bendV) / span;
      const t2 = t * t;
      const t3 = t2 * t;
      const m0 = -upperSlope * span;
      const m1 = -1.65 * span;
      ly =
        (2 * t3 - 3 * t2 + 1) * yAtBend +
        (t3 - 2 * t2 + t) * m0 +
        (-2 * t3 + 3 * t2) * yBootBot +
        (t3 - t2) * m1;
    } else {
      ly = yBootBot - (vImg - vBootBot) * 0.12;
    }

    // Gentle organic chest breathing ONLY on upper torso (keeps boots nailed to floor & hips nailed to seat!)
    const upperBreath = 1.0 - THREE.MathUtils.smoothstep(vImg, 0.42, 0.70);
    ly += (slot.v3BreathScaleY - 1.0) * 0.38 * upperBreath;

    // 3D L-contoured chair-hugging Z curve:
    // Keep torso upright (-0.048m) strictly past the gripping hands so chests/trunks NEVER swallow cards,
    // THEN smoothly curve thighs forward ON TOP of the cedar seat (+0.232m) BEFORE ly crosses -0.310m so knees & boots clear the +0.170m seat apron cleanly!
    const lapStart = Math.max(0.59, Math.min(0.635, handV + 0.055));
    const lapEnd = Math.min(0.755, lapStart + 0.125);
    const lapOverSeat = THREE.MathUtils.smoothstep(vImg, lapStart, lapEnd);
    const lz = -0.048 + lapOverSeat * 0.280; // -0.048 (torso & hands) -> +0.232 (knees & boots well clear of +0.170 seat edge!)
    return { ly, lz };
  }

  /**
   * True 3D cylindrical torso/head volume + analytic outward 3D vertex normals shared identically across
   * Layer-1 Bust Batch, Layer-2 Held Card Anchor, and Layer-3 Grip Cap Batch (0.00mm alignment drift!).
   */
  private static sampleV3SurfacePoint(
    slot: MountedPartnerSlot,
    nx: number,
    vImg: number,
    zLayerOffset: number,
  ): { lx: number; ly: number; lz: number; nlx: number; nly: number; nlz: number } {
    const prof = LivingPartnerRigManager.sampleV3SeatedProfile(slot, vImg);
    const hw = slot.v3QuadW * 0.5 * slot.v3BreathScaleX;
    const lx = nx * hw;

    // Sculpted cylindrical body volume: fullest across head/muzzle/chest, smoothly tapering toward edges & lower ankles
    // (For Beau's East/West side seat, keep chest/neck relief gentler so wide 8-13c Old Maid blind-pick fans NEVER clip his blue neck!)
    const headChestRound = slot.v3FullSeatedSide
      ? (slot.mascotId === 'peacock' ? 0.024 : 0.048) * (1.0 - 0.34 * THREE.MathUtils.smoothstep(vImg, 0.56, 0.84))
      : 0.058 * THREE.MathUtils.smoothstep(vImg, 0.02, 0.18) * (1.0 - 0.22 * THREE.MathUtils.smoothstep(vImg, 0.80, 0.98));
    const radialArch = Math.max(0.0, 1.0 - nx * nx);
    const bulgeZ = radialArch * headChestRound;
    // Sculpt Beau's (peacock) rear fanned tail feathers (uImg < 0.40, upper half) smoothly BEHIND the solid wooden
    // chair backrest posts in real 3D Z-buffer so 100% of tail plumes layer behind the cedar slats while 100% of
    // his red back shoulder sleeve stays cleanly IN FRONT of the top slat!
    let peacockTailBackZ = 0;
    if (slot.mascotId === 'peacock' && slot.v3FullSeatedSide) {
      const uImg = slot.v3MirrorX ? 0.5 - nx * 0.5 : 0.5 + nx * 0.5;
      const tailZone =
        (1.0 - THREE.MathUtils.smoothstep(uImg, 0.30, 0.39)) *
        (1.0 - THREE.MathUtils.smoothstep(vImg, 0.55, 0.68));
      peacockTailBackZ = -tailZone * 0.38;
    }
    const lz = prof.lz + bulgeZ + peacockTailBackZ + zLayerOffset;

    // Outward 3D rounded cylinder normal (enables realistic directional sun modeling, cheek/shoulder falloff & golden rim!)
    const horizTilt = nx * 0.68;
    const crownTilt = (1.0 - THREE.MathUtils.smoothstep(vImg, 0.05, 0.28)) * 0.36;
    const chinUnderTilt =
      slot.v3FullSeatedSide
        ? -THREE.MathUtils.smoothstep(vImg, 0.56, 0.72) * (1.0 - THREE.MathUtils.smoothstep(vImg, 0.72, 0.86)) * 0.18
        : 0.0;
    const nyTilt = crownTilt + chinUnderTilt;
    const invLen = 1.0 / Math.hypot(horizTilt, nyTilt, 1.0);
    return {
      lx,
      ly: prof.ly,
      lz,
      nlx: horizTilt * invLen,
      nly: nyTilt * invLen,
      nlz: invLen,
    };
  }

  private attachV3CharacterLightingShader(
    mat: THREE.MeshStandardMaterial,
    isGripLayer: boolean,
  ): void {
    const isParkU = this.v3IsParkUniform;
    const worldModeU = this.v3WorldModeUniform;
    const timeU = this.v3TimeUniform;
    const rimColU = this.v3RimColorUniform;
    const bounceColU = this.v3BounceColorUniform;
    const ambientTintU = this.v3AmbientTintUniform;
    const overheadFeatherU = this.v3OverheadFeatherUniform;
    const chameleonTintU = this.v3ChameleonMoodTintUniform;
    const chameleonSlotUU = this.v3ChameleonSlotUUniform;
    const isGripVal = isGripLayer ? 1.0 : 0.0;
    mat.customProgramCacheKey = () => (isGripLayer ? 'v3_char_grip_pbr_v7' : 'v3_char_bust_pbr_v7');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uV3IsPark = isParkU;
      shader.uniforms.uV3WorldMode = worldModeU;
      shader.uniforms.uV3Time = timeU;
      shader.uniforms.uV3RimColor = rimColU;
      shader.uniforms.uV3BounceColor = bounceColU;
      shader.uniforms.uV3AmbientTint = ambientTintU;
      shader.uniforms.uV3OverheadFeather = overheadFeatherU;
      shader.uniforms.uChameleonMoodTint = chameleonTintU;
      shader.uniforms.uChameleonSlotU = chameleonSlotUU;
      shader.uniforms.uV3IsGripLayer = { value: isGripVal };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aSlotLocalUv;
          attribute vec2 aGripMeta;
          varying vec3 vV3WorldPos;
          varying vec3 vV3WorldNormal;
          varying vec4 vV3SlotUv;
          varying vec2 vV3GripMeta;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vV3SlotUv = aSlotLocalUv;
          vV3GripMeta = aGripMeta;
          vec4 v3Wp = modelMatrix * vec4(transformed, 1.0);
          vV3WorldPos = v3Wp.xyz;
          vV3WorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uV3IsPark;
          uniform float uV3WorldMode;
          uniform float uV3Time;
          uniform vec3 uV3RimColor;
          uniform vec3 uV3BounceColor;
          uniform vec3 uV3AmbientTint;
          uniform float uV3OverheadFeather;
          uniform vec3 uChameleonMoodTint;
          uniform vec2 uChameleonSlotU;
          uniform float uV3IsGripLayer;
          varying vec3 vV3WorldPos;
          varying vec3 vV3WorldNormal;
          varying vec4 vV3SlotUv;
          varying vec2 vV3GripMeta;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef USE_MAP
          {
            // 1. Physical Under-Table Overhang Shadow: darkens laps, thighs & knees tucked beneath the Y=0 tabletop slab!
            float dropBelowTable = max(0.0, -vV3WorldPos.y);
            float underYMask = 1.0 - smoothstep(-0.145, 0.025, vV3WorldPos.y);
            float isKitchenM = step(1.5, uV3WorldMode) * (1.0 - step(2.5, uV3WorldMode));
            float isAquariumM = step(2.5, uV3WorldMode) * (1.0 - step(3.5, uV3WorldMode));
            float isConservM = step(3.5, uV3WorldMode) * (1.0 - step(4.5, uV3WorldMode));
            float isPullmanM = step(4.5, uV3WorldMode) * (1.0 - step(5.5, uV3WorldMode));
            float isVelvetM = step(5.5, uV3WorldMode);
            vec2 rayProjDir = uV3IsPark > 0.5
              ? vec2(-0.474, 0.368)
              : (isKitchenM > 0.5
                  ? vec2(0.647, 0.255)
                  : (isAquariumM > 0.5
                      ? vec2(-0.451, -0.294)
                      : (isConservM > 0.5
                          ? vec2(-0.520, -0.240)
                          : (isPullmanM > 0.5
                              ? vec2(-0.420, -0.280)
                              : (isVelvetM > 0.5 ? vec2(-0.240, -0.240) : vec2(-0.24, 0.22))))));
            float rayWeight = (uV3IsPark > 0.5 || isKitchenM > 0.5 || isAquariumM > 0.5)
              ? 0.92
              : (uV3WorldMode > 3.5 ? 0.86 : 0.45);
            vec2 tableProj = vV3WorldPos.xz - rayProjDir * dropBelowTable * rayWeight;
            float tblDist = 0.0;
            if (isAquariumM > 0.5) {
              tblDist = length(tableProj) - 0.48;
            } else if (isConservM > 0.5) {
              tblDist = length(tableProj) - 0.47;
            } else if (isVelvetM > 0.5) {
              tblDist = length(tableProj / vec2(0.50, 0.41)) * 0.45 - 0.45;
            } else {
              vec2 qTbl = abs(tableProj) - vec2(0.52, 0.42);
              tblDist = length(max(qTbl, 0.0)) + min(max(qTbl.x, qTbl.y), 0.0);
            }
            float inTableCanopy = 1.0 - smoothstep(-0.08, 0.24, tblDist);
            float depthFade = mix(1.0, 0.72, smoothstep(0.18, 0.62, dropBelowTable));
            float shadStr = uV3IsPark > 0.5
              ? 0.56
              : (isKitchenM > 0.5
                  ? 0.48
                  : (isAquariumM > 0.5
                      ? 0.50
                      : (isConservM > 0.5
                          ? 0.48
                          : (isPullmanM > 0.5 ? 0.50 : (isVelvetM > 0.5 ? 0.46 : 0.32)))));
            float underTableShadow = 1.0 - underYMask * inTableCanopy * depthFade * shadStr;
            vec3 shadowTint = isKitchenM > 0.5
              ? mix(vec3(0.84, 0.78, 0.72), vec3(1.0), underTableShadow)
              : (isAquariumM > 0.5
                  ? mix(vec3(0.66, 0.84, 0.92), vec3(1.0), underTableShadow)
                  : (isConservM > 0.5
                      ? mix(vec3(0.84, 0.74, 0.68), vec3(1.0), underTableShadow)
                      : (isPullmanM > 0.5
                          ? mix(vec3(0.74, 0.78, 0.88), vec3(1.0), underTableShadow)
                          : (isVelvetM > 0.5
                              ? mix(vec3(0.74, 0.80, 0.76), vec3(1.0), underTableShadow)
                              : mix(vec3(0.76, 0.82, 0.94), vec3(1.0), underTableShadow)))));
            diffuseColor.rgb *= underTableShadow * mix(vec3(1.0), shadowTint, 0.48);

            // 2. Boot / Floor-Contact Grounding AO (lowest 18cm melts cleanly into rug/floorboard contact shadow!)
            float bootAo = mix(0.46, 1.0, smoothstep(-0.74, -0.56, vV3WorldPos.y));
            diffuseColor.rgb *= bootAo;

            // 3. Held-Card Chest Contact Shadow (bust layer only, strictly behind upper cards so wrist transition stays 100% seamless!)
            if (uV3IsGripLayer < 0.5) {
              vec2 dGrip = (vV3SlotUv.xy - (vV3GripMeta + vec2(0.0, -0.055))) / vec2(0.145, 0.095);
              float cardChestShad = exp(-dot(dGrip, dGrip) * 1.65) * (1.0 - smoothstep(-0.04, 0.02, vV3SlotUv.y - vV3GripMeta.y));
              diffuseColor.rgb *= 1.0 - cardChestShad * 0.28;
              // 4. Table-Cam Overhead Pitch Feather (>58 deg): smoothly fades upper torsos first, then cleanly fades
              //    the entire bust plate to 0.0 by uV3OverheadFeather >= 0.85 so ZERO half-chopped side faces/ears poke into edges!
              if (uV3OverheadFeather > 0.005) {
                float upperTorsoMask = smoothstep(0.06, 0.24, vV3WorldPos.y);
                float fullBustFade = smoothstep(0.55, 0.85, uV3OverheadFeather);
                float fadeMask = max(uV3OverheadFeather * upperTorsoMask, fullBustFade);
                diffuseColor.a *= 1.0 - fadeMask;
              }
            } else if (uV3OverheadFeather > 0.55) {
              // Fade Layer-3 gripping paw cap cleanly alongside bust plate at deep overhead pitch (live Layer-2 card fans stay crisp!)
              diffuseColor.a *= 1.0 - smoothstep(0.55, 0.85, uV3OverheadFeather);
            }
          }
          #endif`,
        )
        .replace(
          '#include <tonemapping_fragment>',
          `{
            // Linear HDR scene-integrated lighting right BEFORE ACESFilmic tone mapping!
            vec3 v3N = normalize(vV3WorldNormal);
            vec3 v3V = normalize(cameraPosition - vV3WorldPos);
            float aboveTable = smoothstep(-0.12, 0.10, vV3WorldPos.y);
            float baseLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float ndotv = clamp(dot(v3N, v3V), 0.0, 1.0);
            float fresnel3d = pow(1.0 - ndotv, 1.90);
            float furCrownZone = 1.0 - smoothstep(0.12, 0.30, vV3SlotUv.y);
            float upperBodyZone = 1.0 - smoothstep(0.40, 0.72, vV3SlotUv.y);
            float nearTableZone = smoothstep(-0.04, 0.06, vV3WorldPos.y) * (1.0 - smoothstep(0.10, 0.44, vV3WorldPos.y));
            float isKitchenM = step(1.5, uV3WorldMode) * (1.0 - step(2.5, uV3WorldMode));
            float isAquariumM = step(2.5, uV3WorldMode) * (1.0 - step(3.5, uV3WorldMode));
            float isConservM = step(3.5, uV3WorldMode) * (1.0 - step(4.5, uV3WorldMode));
            float isPullmanM = step(4.5, uV3WorldMode) * (1.0 - step(5.5, uV3WorldMode));
            float isVelvetM = step(5.5, uV3WorldMode);

            if (uV3IsPark > 0.5) {
              // PARK BENCH (100% preserved golden-hour sunlight model!)
              vec3 sunKeyWrap = normalize(vec3(0.84, 0.62, 0.34));
              float sunSide = smoothstep(-0.42, 0.78, dot(v3N, sunKeyWrap));
              float westSeatMask = 1.0 - smoothstep(-0.58, -0.22, vV3WorldPos.x);
              float northSeatMask = 1.0 - smoothstep(0.18, 0.48, abs(vV3WorldPos.x));
              float westSunBonus = westSeatMask * smoothstep(0.05, 0.65, v3N.x) * aboveTable;
              vec3 dirColorGrade = mix(vec3(0.86, 0.90, 0.97), vec3(1.14, 1.08, 0.95), clamp(sunSide + westSunBonus * 0.28 + northSeatMask * 0.12, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(1.0), dirColorGrade, 0.45 + 0.55 * aboveTable);

              float knitBand = smoothstep(0.012, 0.040, baseLuma) * (1.0 - smoothstep(0.065, 0.16, baseLuma));
              gl_FragColor.rgb *= 1.0 + vec3(0.14, 0.16, 0.20) * knitBand * aboveTable;

              float sunWrap = smoothstep(-0.22, 0.85, dot(v3N, sunKeyWrap));
              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uSunDir = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
                vec2 sunTapA = vec2(clamp(vMapUv.x + uSunDir * 0.0009, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0018));
                vec2 sunTapB = vec2(clamp(vMapUv.x + uSunDir * 0.0020, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0038));
                float aEdge = 1.0 - clamp(texture2D(map, sunTapA).a * 0.54 + texture2D(map, sunTapB).a * 0.46, 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float rimMask = clamp(fresnel3d * 0.54 * (0.28 + 0.72 * upperBodyZone) + softEdgeWrap * 0.26, 0.0, 1.0)
                            * (0.44 + 0.56 * sunWrap)
                            * aboveTable;
              vec3 furScatterTint = diffuseColor.rgb * vec3(1.25, 1.12, 0.85) + vec3(0.06, 0.045, 0.02) * smoothstep(0.05, 0.24, baseLuma);
              vec3 warmRim = uV3RimColor * furScatterTint * rimMask * (0.28 + northSeatMask * 0.12);
              vec3 bounceAdd = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.26;
              float topSunKiss = smoothstep(0.08, 0.50, vV3WorldPos.y) * (sunWrap + westSunBonus * 0.35 + northSeatMask * 0.22);
              vec3 sunKissAdd = vec3(1.0, 0.87, 0.58) * diffuseColor.rgb * topSunKiss * 0.28;
              gl_FragColor.rgb += warmRim + bounceAdd + sunKissAdd;
            } else if (isKitchenM > 0.5) {
              // GRANDMA'S MORNING KITCHEN: Warm 8:30 AM golden window sunlight from upper-left + honey-cream bounce fill!
              vec3 kitchenSunWrap = normalize(vec3(-0.82, 0.64, 0.36));
              float sunSide = smoothstep(-0.42, 0.78, dot(v3N, kitchenSunWrap));
              float eastSeatMask = smoothstep(0.22, 0.58, vV3WorldPos.x);
              float northSeatMask = 1.0 - smoothstep(0.18, 0.48, abs(vV3WorldPos.x));
              float eastWindowBonus = eastSeatMask * smoothstep(0.05, 0.65, -v3N.x) * aboveTable;
              vec3 kitchenGrade = mix(vec3(0.90, 0.86, 0.84), vec3(1.14, 1.07, 0.94), clamp(sunSide + eastWindowBonus * 0.26 + northSeatMask * 0.14, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(1.0), kitchenGrade, 0.42 + 0.58 * aboveTable);

              float sunWrap = smoothstep(-0.22, 0.85, dot(v3N, kitchenSunWrap));
              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uLeftDir = dFdx(vMapUv.x) >= 0.0 ? -1.0 : 1.0;
                vec2 sunTapA = vec2(clamp(vMapUv.x + uLeftDir * 0.0009, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0018));
                vec2 sunTapB = vec2(clamp(vMapUv.x + uLeftDir * 0.0020, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0038));
                float aEdge = 1.0 - clamp(texture2D(map, sunTapA).a * 0.54 + texture2D(map, sunTapB).a * 0.46, 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float rimMask = clamp(fresnel3d * 0.50 * (0.28 + 0.72 * upperBodyZone) + softEdgeWrap * 0.28, 0.0, 1.0)
                            * (0.42 + 0.58 * sunWrap)
                            * aboveTable;
              vec3 furScatter = diffuseColor.rgb * vec3(1.24, 1.12, 0.86) + vec3(0.055, 0.042, 0.018) * smoothstep(0.05, 0.24, baseLuma);
              vec3 morningRim = uV3RimColor * furScatter * rimMask * (0.26 + northSeatMask * 0.12);
              vec3 honeyBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.22;
              float crownKiss = smoothstep(0.10, 0.50, vV3WorldPos.y) * (sunWrap + eastWindowBonus * 0.30 + northSeatMask * 0.18);
              vec3 morningKiss = vec3(1.0, 0.89, 0.64) * diffuseColor.rgb * crownKiss * 0.22;
              gl_FragColor.rgb += morningRim + honeyBounce + morningKiss;
            } else if (isAquariumM > 0.5) {
              // ABYSSAL AQUARIUM GALLERY: Warm 3000K gallery overhead/front key + luminous cyan-teal underwater backlight rim & caustic kiss!
              vec3 galleryKeyWrap = normalize(vec3(0.55, 0.68, 0.48));
              vec3 tankBackDir = normalize(vec3(0.0, 0.45, -0.89));
              float keySide = smoothstep(-0.38, 0.78, dot(v3N, galleryKeyWrap));
              vec3 galleryGrade = mix(vec3(0.84, 0.92, 0.98), vec3(1.12, 1.06, 0.96), keySide);
              gl_FragColor.rgb *= mix(vec3(1.0), galleryGrade, 0.42 + 0.58 * aboveTable);

              // Subtle animated cyan-turquoise underwater rim & caustic edge shimmer kissing outer shoulders/ears!
              float causticPulse = 0.68 + 0.32 * sin(vV3WorldPos.x * 7.5 + vV3WorldPos.y * 9.0 + uV3Time * 1.45);
              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                vec2 tapL = vec2(clamp(vMapUv.x - 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 tapR = vec2(clamp(vMapUv.x + 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                float aEdge = 1.0 - clamp(min(texture2D(map, tapL).a, texture2D(map, tapR).a), 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float backRimMask = clamp(fresnel3d * 0.56 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrap * 0.30, 0.0, 1.0)
                                * (0.55 + 0.45 * smoothstep(-0.30, 0.70, dot(v3N, tankBackDir) + 0.55))
                                * aboveTable;
              vec3 aquaRimTint = mix(vec3(0.26, 0.84, 0.96), uV3RimColor, 0.30);
              vec3 aquaRim = aquaRimTint * (diffuseColor.rgb * 0.90 + vec3(0.08, 0.14, 0.16) * smoothstep(0.04, 0.24, baseLuma)) * backRimMask * 0.30 * causticPulse;
              vec3 slateBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.18;
              gl_FragColor.rgb += aquaRim + slateBounce;
            } else if (isConservM > 0.5) {
              // SUNLIT GLASS CONSERVATORY: Dual-temperature flickering orange-amber hearth firelight (left) vs crisp golden afternoon garden sun (right)!
              vec3 gardenSunDir = normalize(vec3(0.84, 0.60, 0.32));
              vec3 hearthFireDir = normalize(vec3(-0.88, 0.34, -0.22));
              float gardenSide = smoothstep(-0.38, 0.78, dot(v3N, gardenSunDir));
              float hearthSide = smoothstep(-0.28, 0.82, dot(v3N, hearthFireDir));
              float westHearthProximity = 1.0 - smoothstep(-0.62, 0.28, vV3WorldPos.x);
              float eastGardenProximity = smoothstep(-0.18, 0.62, vV3WorldPos.x);
              float hearthFlicker = 0.78 + 0.14 * sin(uV3Time * 7.8 + vV3WorldPos.y * 2.5) + 0.08 * cos(uV3Time * 12.6 + 0.7);
              vec3 conservGrade = mix(vec3(0.94, 0.85, 0.78), vec3(1.13, 1.07, 0.94), clamp(gardenSide + eastGardenProximity * 0.18, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(1.0), conservGrade, 0.40 + 0.60 * aboveTable);

              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                vec2 tapL = vec2(clamp(vMapUv.x - 0.0011, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0019));
                vec2 tapR = vec2(clamp(vMapUv.x + 0.0011, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0019));
                float aEdge = 1.0 - clamp(min(texture2D(map, tapL).a, texture2D(map, tapR).a), 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float rightSunRim = clamp(fresnel3d * 0.48 * (0.28 + 0.72 * upperBodyZone) + softEdgeWrap * 0.24, 0.0, 1.0)
                                * (0.40 + 0.60 * gardenSide) * aboveTable;
              float leftFireRim = clamp(fresnel3d * 0.52 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrap * 0.22, 0.0, 1.0)
                                * (0.35 + 0.65 * hearthSide) * (0.45 + 0.55 * westHearthProximity) * aboveTable;
              vec3 furWarmScatter = diffuseColor.rgb * vec3(1.22, 1.08, 0.84) + vec3(0.05, 0.036, 0.016) * smoothstep(0.05, 0.24, baseLuma);
              vec3 gardenRimAdd = vec3(1.0, 0.91, 0.68) * furWarmScatter * rightSunRim * 0.25;
              vec3 hearthRimAdd = vec3(1.0, 0.56, 0.22) * furWarmScatter * leftFireRim * 0.34 * hearthFlicker;
              vec3 mahoganyBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.20;
              gl_FragColor.rgb += gardenRimAdd + hearthRimAdd + mahoganyBounce;
            } else if (isPullmanM > 0.5) {
              // RAINY ORIENT EXPRESS PULLMAN: Warm brass table-lamp & sconce interior key vs cool twilight-blue alpine window moonlight rim!
              vec3 lampKeyDir = normalize(vec3(0.56, 0.68, 0.48));
              vec3 alpineMoonDir = normalize(vec3(0.14, 0.40, -0.90));
              float keySide = smoothstep(-0.38, 0.78, dot(v3N, lampKeyDir));
              float moonBack = smoothstep(-0.28, 0.76, dot(v3N, alpineMoonDir) + 0.48);
              float passStationPulse = pow(max(0.0, sin(uV3Time * 0.55)), 6.0);
              vec3 pullmanGrade = mix(vec3(0.84, 0.87, 0.95), vec3(1.13, 1.04, 0.90), keySide);
              gl_FragColor.rgb *= mix(vec3(1.0), pullmanGrade, 0.42 + 0.58 * aboveTable);

              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                vec2 tapL = vec2(clamp(vMapUv.x - 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 tapR = vec2(clamp(vMapUv.x + 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                float aEdge = 1.0 - clamp(min(texture2D(map, tapL).a, texture2D(map, tapR).a), 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float backRimMask = clamp(fresnel3d * 0.54 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrap * 0.28, 0.0, 1.0)
                                * (0.50 + 0.50 * moonBack) * aboveTable;
              vec3 moonTint = mix(vec3(0.46, 0.68, 0.96), vec3(1.0, 0.78, 0.44), passStationPulse * 0.58);
              vec3 windowRim = moonTint * (diffuseColor.rgb * 0.92 + vec3(0.06, 0.09, 0.14) * smoothstep(0.04, 0.24, baseLuma)) * backRimMask * (0.28 + passStationPulse * 0.14);
              vec3 leatherBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.20;
              gl_FragColor.rgb += windowRim + leatherBounce;
            } else if (isVelvetM > 0.5) {
              // MIDNIGHT JAZZ & VELVET PARLOR: Warm 2850K Art-Deco alabaster/chandelier salon key + votive candle kiss + cool twilight harbor backlight rim!
              vec3 salonKeyDir = normalize(vec3(0.32, 0.78, 0.54));
              vec3 harborBackDir = normalize(vec3(0.0, 0.44, -0.90));
              vec3 candleSideDir = normalize(vec3(-0.76, 0.26, 0.58));
              float keySide = smoothstep(-0.38, 0.78, dot(v3N, salonKeyDir));
              float harborBack = smoothstep(-0.28, 0.76, dot(v3N, harborBackDir) + 0.46);
              float candleSide = smoothstep(-0.24, 0.80, dot(v3N, candleSideDir));
              float candleFlicker = 0.80 + 0.12 * sin(uV3Time * 6.6) + 0.08 * cos(uV3Time * 11.2 + 0.5);
              vec3 salonGrade = mix(vec3(0.86, 0.88, 0.95), vec3(1.13, 1.06, 0.93), keySide);
              gl_FragColor.rgb *= mix(vec3(1.0), salonGrade, 0.40 + 0.60 * aboveTable);

              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                vec2 tapL = vec2(clamp(vMapUv.x - 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 tapR = vec2(clamp(vMapUv.x + 0.0012, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                float aEdge = 1.0 - clamp(min(texture2D(map, tapL).a, texture2D(map, tapR).a), 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * smoothstep(0.45, 0.96, diffuseColor.a) * furCrownZone;
              }
              #endif
              float backRimMask = clamp(fresnel3d * 0.52 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrap * 0.28, 0.0, 1.0)
                                * (0.50 + 0.50 * harborBack) * aboveTable;
              vec3 harborRim = vec3(0.52, 0.64, 0.94) * (diffuseColor.rgb * 0.90 + vec3(0.06, 0.08, 0.13) * smoothstep(0.04, 0.24, baseLuma)) * backRimMask * 0.25;
              vec3 candleKiss = vec3(1.0, 0.72, 0.34) * diffuseColor.rgb * candleSide * nearTableZone * 0.18 * candleFlicker;
              vec3 emeraldBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.18;
              gl_FragColor.rgb += harborRim + candleKiss + emeraldBounce;
            } else {
              // Legacy venues (preserved behavior)
              vec3 sunKeyWrap = normalize(vec3(0.84, 0.62, 0.34));
              float sunWrap = smoothstep(-0.22, 0.85, dot(v3N, sunKeyWrap));
              float rimMask = clamp(fresnel3d * 0.54 * (0.28 + 0.72 * upperBodyZone), 0.0, 1.0) * (0.44 + 0.56 * sunWrap) * aboveTable;
              vec3 furScatterTint = diffuseColor.rgb * vec3(1.25, 1.12, 0.85) + vec3(0.06, 0.045, 0.02) * smoothstep(0.05, 0.24, baseLuma);
              vec3 warmRim = uV3RimColor * furScatterTint * rimMask * 0.06;
              vec3 bounceAdd = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.10;
              gl_FragColor.rgb += warmRim + bounceAdd;
            }
            // Subtle per-venue ambient color modulation (10-14% pelagic cyan / warm golden-amber / crisp daylight)
            gl_FragColor.rgb *= mix(vec3(1.0), uV3AmbientTint, 0.55 + 0.45 * aboveTable);
            // Camille the Chameleon live species shader hue-shift under pressure / tell beats
            if (uChameleonSlotU.x <= uChameleonSlotU.y && vV3SlotUv.z >= uChameleonSlotU.x - 0.005 && vV3SlotUv.w <= uChameleonSlotU.y + 0.005) {
              gl_FragColor.rgb *= mix(vec3(1.0), uChameleonMoodTint, 0.72 + 0.28 * aboveTable);
            }
          }
          #include <tonemapping_fragment>`,
        );
    };
  }

  constructor(parentScene: THREE.Scene) {
    this.root.name = 'LivingPartnerRigsRoot';
    this.root.visible = false;
    parentScene.add(this.root);
    this.root.add(this.proxyGroup);

    const shortEdge =
      typeof window !== 'undefined'
        ? Math.min(window.innerWidth || 1280, window.innerHeight || 800)
        : 800;
    const isMobileBatch = shortEdge < 500;
    // Ultra-HD character batch resolution: 512x720 per rival on Mobile (2.57x sharper!) and 600x840 on Desktop (1.88x sharper with comfortable <= 70MB VRAM headroom!)
    const bustSlotW = isMobileBatch ? 512 : 600;
    const bustSlotH = isMobileBatch ? 720 : 840;
    const gripSlotW = isMobileBatch ? 384 : 420;
    const gripSlotH = isMobileBatch ? 512 : 560;
    this.v3BustSlotW = bustSlotW;
    this.v3BustSlotH = bustSlotH;
    this.v3GripSlotW = gripSlotW;
    this.v3GripSlotH = gripSlotH;
    this.v3BatchSlots = 3;

    this.v3BustBatchCanvas = document.createElement('canvas');
    this.v3BustBatchCanvas.width = bustSlotW * this.v3BatchSlots;
    this.v3BustBatchCanvas.height = bustSlotH;
    this.v3BustBatchTex = new THREE.CanvasTexture(this.v3BustBatchCanvas);
    this.v3BustBatchTex.colorSpace = THREE.SRGBColorSpace;
    this.v3BustBatchTex.generateMipmaps = true;
    this.v3BustBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3BustBatchTex.magFilter = THREE.LinearFilter;
    this.v3BustBatchTex.anisotropy = 8;
    this.v3BustBatchGeom = LivingPartnerRigManager.createQuadBatchGeometry(3);
    this.v3BustBatchMat = new THREE.MeshStandardMaterial({
      map: this.v3BustBatchTex,
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.attachV3CharacterLightingShader(this.v3BustBatchMat, false);
    this.v3BustBatchMesh = new THREE.Mesh(this.v3BustBatchGeom, this.v3BustBatchMat);
    this.v3BustBatchMesh.name = 'V3StopMotionBustBatch';
    this.v3BustBatchMesh.castShadow = false;
    this.v3BustBatchMesh.receiveShadow = true;
    this.v3BustBatchMesh.frustumCulled = false;
    this.v3BustBatchMesh.visible = false;
    this.root.add(this.v3BustBatchMesh);

    this.v3GripBatchCanvas = document.createElement('canvas');
    this.v3GripBatchCanvas.width = gripSlotW * 3;
    this.v3GripBatchCanvas.height = gripSlotH;
    this.v3GripBatchTex = new THREE.CanvasTexture(this.v3GripBatchCanvas);
    this.v3GripBatchTex.colorSpace = THREE.SRGBColorSpace;
    this.v3GripBatchTex.generateMipmaps = true;
    this.v3GripBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3GripBatchTex.magFilter = THREE.LinearFilter;
    this.v3GripBatchTex.anisotropy = 8;
    this.v3GripBatchGeom = LivingPartnerRigManager.createQuadBatchGeometry(3);
    this.v3GripBatchMat = new THREE.MeshStandardMaterial({
      map: this.v3GripBatchTex,
      transparent: true,
      alphaTest: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.attachV3CharacterLightingShader(this.v3GripBatchMat, true);
    this.v3GripBatchMesh = new THREE.Mesh(this.v3GripBatchGeom, this.v3GripBatchMat);
    this.v3GripBatchMesh.name = 'V3StopMotionGripBatch';
    this.v3GripBatchMesh.castShadow = false;
    this.v3GripBatchMesh.receiveShadow = true;
    this.v3GripBatchMesh.frustumCulled = false;
    this.v3GripBatchMesh.renderOrder = 6;
    this.v3GripBatchMesh.visible = false;
    this.root.add(this.v3GripBatchMesh);

    // 1-draw-call sculpted North Under-Table Seated Legs/Trousers + Boots planted solidly on FLOOR_Y = -0.74m
    this.northSeatedLegsGeom = buildNorthUnderTableSeatedLegsGeometry();
    this.northSeatedLegsMat = new THREE.MeshStandardMaterial({
      color: '#28364A',
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.northSeatedLegsMesh = new THREE.Mesh(this.northSeatedLegsGeom, this.northSeatedLegsMat);
    this.northSeatedLegsMesh.name = 'NorthSeatedLowerBody';
    this.northSeatedLegsMesh.castShadow = false;
    this.northSeatedLegsMesh.receiveShadow = true;
    this.northSeatedLegsMesh.visible = false;
    this.root.add(this.northSeatedLegsMesh);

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
      const isPrecleanedSeated =
        url.includes('full_seated/') || url.includes('art/characters/');
      const isV3Char = url.includes('art/characters/');
      const isGripCap = url.includes('_grip_cap');
      const isExprSheet = url.includes('expr_core_2x2') || url.includes('expr_react_2x2');
      const maxDim =
        kind === 'diffuse'
          ? isGripCap
            ? shortEdge < 500
              ? 384
              : 640
            : isExprSheet
              ? shortEdge < 500
                ? 768
                : 1280
              : isV3Char
                ? shortEdge < 500
                  ? 512
                  : 896
                : isPrecleanedSeated
                  ? shortEdge < 500
                    ? 640
                    : 1024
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
        : this.findSlotBySeatOrId(playerIdOrIndex);
    if (!slot) return;
    if (opts.blink !== undefined) {
      slot.forcedBlinkOverride = opts.blink;
      if (opts.blink !== null) {
        slot.blinkUniform.value = THREE.MathUtils.clamp(opts.blink, 0, 1);
      }
      if (slot.isV3StopMotion) {
        if (!slot.v3UsesExprAtlas && slot.v3FullSeatedSide && slot.v3WestBlinkUrl && !isNavigatorOffline()) {
          this.loadV3Image(slot.v3WestBlinkUrl, () => {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          });
        }
        this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
      }
    }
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

  private findSlotBySeatOrId(seatOrId: string): MountedPartnerSlot | undefined {
    const clean = seatOrId.trim().toLowerCase();
    if (!clean) return this.slots[0];
    const direct = this.slots.find(
      (s) =>
        s.playerId.toLowerCase() === clean ||
        s.mascotId.toLowerCase() === clean ||
        s.compass === clean ||
        s.seat6Max === clean,
    );
    if (direct) return direct;
    const normalized6 = normalizePokerSeatKey(clean as PokerSeatKey);
    const byNorm = this.slots.find((s) => s.seat6Max === normalized6);
    if (byNorm) return byNorm;
    if (normalized6 === 'west_near' || normalized6 === 'west_far') {
      return this.slots.find((s) => s.compass === 'west');
    }
    if (normalized6 === 'east_near' || normalized6 === 'east_far') {
      return this.slots.find((s) => s.compass === 'east');
    }
    if (normalized6 === 'north') {
      return this.slots.find((s) => s.compass === 'north');
    }
    return undefined;
  }

  /**
   * Old Maid Live Hover Tells: drives real-time eye-dart gaze toward the hovered card slot +
   * micro body tense/ear-perk (or sly fake-out decoy tell for canBluffAtMaster rivals!)
   */
  public triggerOldMaidHoverTell(
    playerIdOrMascot: string,
    isQueenCard: boolean,
    intensity = 1.0,
    slotNormX?: number,
  ): boolean {
    const slot = this.findSlotBySeatOrId(playerIdOrMascot);
    if (!slot) return false;
    const clampedIntensity = THREE.MathUtils.clamp(Number.isFinite(intensity) ? intensity : 1.0, 0.1, 1.5);
    const mascotDef = getMascotDef(slot.mascotId);
    const isBluffer = Boolean(mascotDef.canBluffAtMaster);

    slot.oldMaidHoverTellUntilSec = this.latestElapsedSec + 0.78;
    slot.oldMaidHoverIsQueen = isQueenCard;
    slot.oldMaidHoverIntensity = clampedIntensity;
    slot.oldMaidHoverSlotNormX = THREE.MathUtils.clamp(
      slotNormX ?? this.hoveredRivalTarget?.slotNormX ?? 0,
      -1,
      1,
    );

    if (isQueenCard) {
      if (isBluffer) {
        // Master bluffers run a cool decoy look-away / sly smirk when you hover their Queen!
        slot.directorExprKey = 'smug_win';
        slot.directorExprUntilSec = this.latestElapsedSec + 0.72;
        slot.decisionPosture = 'confident_lean';
      } else {
        // Honest rivals perk ears, tense shoulders, and dart eyes right at the Queen slot!
        slot.directorExprKey = 'tell_signature';
        slot.directorExprUntilSec = this.latestElapsedSec + 0.78;
        slot.decisionPosture = 'nervous_watch';
      }
      slot.impulseKind = slot.decisionPosture;
      slot.impulseTriggeredAtSec = this.latestElapsedSec;
    } else if (isBluffer && clampedIntensity >= 0.45) {
      // Sly fake-out decoy twitch on a safe card to bait the player!
      slot.directorExprKey = 'tell_signature';
      slot.directorExprUntilSec = this.latestElapsedSec + 0.56;
      slot.decisionPosture = 'nervous_watch';
      slot.impulseKind = 'nervous_watch';
      slot.impulseTriggeredAtSec = this.latestElapsedSec;
    } else {
      slot.directorExprKey = 'gaze_hand';
      slot.directorExprUntilSec = this.latestElapsedSec + 0.52;
    }
    return true;
  }

  public triggerDirectorExpression(
    seatOrId: string,
    expressionKey: DirectorExpressionKey,
    durationMs = 1200,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const durSec = Math.max(0.18, Math.min(8.0, (Number.isFinite(durationMs) ? durationMs : 1200) / 1000));
    slot.directorExprKey = expressionKey;
    slot.directorExprUntilSec = this.latestElapsedSec + durSec;

    // Pair atlas frame with synchronized anatomical head/body acting (so 3/4 side seats act vividly too!)
    if (expressionKey === 'smug_win') {
      slot.decisionPosture = 'celebrate_nod';
    } else if (expressionKey === 'busted_groan') {
      slot.decisionPosture = 'caught_groan';
    } else if (expressionKey === 'shock_jolt') {
      slot.decisionPosture = 'surprised_jolt';
    } else if (expressionKey === 'tell_signature') {
      slot.decisionPosture = 'nervous_watch';
    } else if (expressionKey === 'gaze_hand') {
      slot.decisionPosture = 'scanning_cards';
    } else if (expressionKey === 'gaze_table') {
      slot.decisionPosture = 'thinking_hard';
    } else if (expressionKey === 'blink') {
      slot.blinkStartSec = this.latestElapsedSec;
      slot.blinkDurationSec = Math.min(0.32, durSec);
    } else {
      slot.decisionPosture = 'idle';
    }
    slot.impulseKind = slot.decisionPosture;
    slot.impulseTriggeredAtSec = this.latestElapsedSec;
    if (slot.isV3StopMotion && slot.v3UsesExprAtlas) {
      const needsReactSheet =
        expressionKey === 'tell_signature' ||
        expressionKey === 'smug_win' ||
        expressionKey === 'busted_groan' ||
        expressionKey === 'shock_jolt';
      if (needsReactSheet && slot.v3ReactUrl && !isNavigatorOffline()) {
        this.loadV3Image(slot.v3ReactUrl, () => {
          if (slot.directorExprKey === expressionKey && this.latestElapsedSec <= slot.directorExprUntilSec + 0.05) {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          }
        });
      }
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
    return true;
  }

  public triggerDirectorAction(
    seatOrId: string,
    actionKey: DirectorActionKey,
    durationMs = 520,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const durSec = Math.max(0.18, Math.min(4.0, (Number.isFinite(durationMs) ? durationMs : 520) / 1000));
    slot.v3ActionBurstKey = actionKey;
    slot.v3ActionBurstUntilSec = this.latestElapsedSec + durSec;

    if (actionKey === 'reach_draw') {
      slot.decisionPosture = 'confident_lean';
    } else if (actionKey === 'toss_play') {
      slot.decisionPosture = 'celebrate_nod';
    } else if (actionKey === 'poker_peek') {
      slot.decisionPosture = 'scanning_cards';
    } else if (actionKey === 'poker_check') {
      slot.decisionPosture = 'celebrate_nod';
    } else if (actionKey === 'poker_bet') {
      slot.decisionPosture = 'confident_lean';
    } else if (actionKey === 'poker_fold') {
      slot.decisionPosture = 'head_shake_deny';
    } else if (actionKey === 'tense_clutch') {
      slot.decisionPosture = 'protective_clutch';
    } else if (actionKey === 'win_cheer') {
      slot.decisionPosture = 'celebrate_nod';
    }
    slot.impulseKind = slot.decisionPosture;
    slot.impulseTriggeredAtSec = this.latestElapsedSec;
    if (slot.isV3StopMotion && slot.v3UsesExprAtlas && !isNavigatorOffline()) {
      const isDramaAction =
        actionKey === 'poker_bet' ||
        actionKey === 'poker_fold' ||
        actionKey === 'tense_clutch' ||
        actionKey === 'win_cheer';
      if (isDramaAction && slot.v3DramaActionsUrl) {
        this.loadV3Image(slot.v3DramaActionsUrl, () => {
          if (slot.v3ActionBurstKey === actionKey && this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          }
        });
        if (slot.v3ReactUrl) {
          this.loadV3Image(slot.v3ReactUrl, () => {
            if (slot.v3ActionBurstKey === actionKey && this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
              this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
            }
          });
        }
      } else if (slot.v3ActionsUrl) {
        this.loadV3Image(slot.v3ActionsUrl, () => {
          if (slot.v3ActionBurstKey === actionKey && this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          }
        });
      }
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
    return true;
  }

  /**
   * Smoothly feathers upper rival torsos above the chair rail when `table_cam` overhead pitch exceeds 58 deg
   * while preserving live 3D card fans & Layer-3 gripping paws around the felt!
   */
  public setOverheadPitchFeather(amount01: number): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(amount01) ? amount01 : 0, 0, 1);
    this.v3OverheadFeatherUniform.value = clamped;
    const hideBustsForOverhead = clamped >= 0.85;
    const hasV3 = this.slots.some((s) => s.isV3StopMotion && s.v3BatchIdx >= 0);
    this.v3BustBatchMesh.visible = hasV3 && !hideBustsForOverhead;
    this.v3GripBatchMesh.visible = hasV3 && !hideBustsForOverhead;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion) {
        slot.bustMat.opacity = hideBustsForOverhead ? 0.0 : 1.0 - clamped;
        slot.bustMesh.visible = !hideBustsForOverhead;
      }
    }
  }

  public getOverheadPitchFeather(): number {
    return this.v3OverheadFeatherUniform.value;
  }

  /**
   * Filters off-screen edge-bleeding side rivals cleanly during intimate Director shots
   * (`eyes_over_cards` isolates the focused North rival -> zero half-sliced eyeballs at x=0%/100%;
   * `whip_pan_chain` hides the opposite off-screen side rival -> zero chopped knees over props!).
   */
  public setDirectorSeatFilter(filter: {
    isolate?: 'north' | 'west' | 'east' | null;
    hide?: 'north' | 'west' | 'east' | null;
  }): void {
    const nextIsolate = filter.isolate ?? null;
    const nextHide = filter.hide ?? null;
    if (this.directorIsolateSeat === nextIsolate && this.directorHideSeat === nextHide) return;
    this.directorIsolateSeat = nextIsolate;
    this.directorHideSeat = nextHide;
    this.updateV3BatchMeshes();
  }

  private isSlotFilteredByDirector(slot: MountedPartnerSlot): boolean {
    if (this.directorIsolateSeat && slot.compass !== this.directorIsolateSeat) return true;
    if (this.directorHideSeat && slot.compass === this.directorHideSeat) return true;
    return false;
  }

  public getDirectorHiddenRivalIds(): Set<string> {
    const out = new Set<string>();
    for (const slot of this.slots) {
      if (slot.playerId && this.isSlotFilteredByDirector(slot)) {
        out.add(slot.playerId);
      }
    }
    return out;
  }

  /**
   * Drives live per-card thinking fidget (gentle +8mm lift, or +16mm hold-and-tuck "False Pull" when `falsePull = true`)
   * inside the rival's Layer-2 Paw Sandwich synchronized with subtle head & gaze micro-shifts!
   */
  public setRivalThinkingFidget(
    seatOrId: string,
    intensity01: number,
    falsePull = false,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const clamped = THREE.MathUtils.clamp(Number.isFinite(intensity01) ? intensity01 : 0, 0, 1);
    const nextFalsePull = Boolean(falsePull) && clamped > 0.01;
    if ((slot.fidgetIntensity <= 0.01 && clamped > 0.01) || (nextFalsePull && !slot.fidgetFalsePull)) {
      slot.fidgetStartedAtSec = this.latestElapsedSec;
    }
    slot.fidgetIntensity = clamped;
    slot.fidgetFalsePull = nextFalsePull;
    return true;
  }

  public getLiveRivalFidgetStates(): Map<
    string,
    { intensity: number; falsePull: boolean; elapsedSec: number }
  > {
    const out = new Map<string, { intensity: number; falsePull: boolean; elapsedSec: number }>();
    for (const slot of this.slots) {
      if (slot.playerId && slot.fidgetIntensity > 0.01) {
        out.set(slot.playerId, {
          intensity: slot.fidgetIntensity,
          falsePull: slot.fidgetFalsePull,
          elapsedSec: Math.max(0, this.latestElapsedSec - slot.fidgetStartedAtSec),
        });
      }
    }
    return out;
  }

  /**
   * Schedules a delayed staggered reaction on any rival seat (tracking timers cleanly for zero-leak disposal).
   */
  public triggerBystanderReaction(
    seatOrId: string,
    expr: DirectorExpressionKey,
    delayMs = 0,
    durationMs = 1200,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const safeDelay = Math.max(0, Math.min(6000, Math.round(Number.isFinite(delayMs) ? delayMs : 0)));
    if (safeDelay <= 0) {
      return this.triggerDirectorExpression(slot.playerId, expr, durationMs);
    }
    const targetPlayerId = slot.playerId;
    const timer = setTimeout(() => {
      this.bystanderTimers.delete(timer);
      if (this.disposed) return;
      this.triggerDirectorExpression(targetPlayerId, expr, durationMs);
    }, safeDelay);
    this.bystanderTimers.add(timer);
    return true;
  }

  public getChameleonMoodTint(): [number, number, number] {
    const c = this.v3ChameleonMoodTintUniform.value;
    return [c.r, c.g, c.b];
  }

  public getSpeciesSignatureDebugState(seatOrId: string): {
    mascotId: MascotId;
    fanSpreadMult: number;
    fanSagRad: number;
    shellSinkY: number;
    muleLeanZ: number;
    chameleonTint: [number, number, number];
  } | null {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return null;
    const fanMod = this.getLiveRivalFanModifiers().get(slot.playerId);
    return {
      mascotId: slot.mascotId,
      fanSpreadMult: fanMod?.spreadMult ?? 1.0,
      fanSagRad: fanMod?.sagTiltRad ?? 0.0,
      shellSinkY: slot.curSpeciesSinkY,
      muleLeanZ: slot.curSpeciesLeanZ,
      chameleonTint: this.getChameleonMoodTint(),
    };
  }

  public setBlackjackDealerActive(active: boolean): void {
    const next = Boolean(active);
    if (this.blackjackDealerActive === next) return;
    this.blackjackDealerActive = next;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion || !slot.v3UsesExprAtlas || slot.compass !== 'north') continue;
      if (next && slot.v3ActionsUrl && !isNavigatorOffline()) {
        this.loadV3Image(slot.v3ActionsUrl, () => {
          if (this.blackjackDealerActive) {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          }
        });
      }
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
  }

  public setPokerNorthCupActive(active: boolean): void {
    const next = Boolean(active);
    if (this.pokerNorthCupActive === next) return;
    this.pokerNorthCupActive = next;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion || !slot.v3UsesExprAtlas || slot.compass !== 'north') continue;
      if (next && slot.v3ActionsUrl && !isNavigatorOffline()) {
        this.loadV3Image(slot.v3ActionsUrl, () => {
          if (this.pokerNorthCupActive) {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          }
        });
      }
      if (slot.mascotId === 'peacock' && slot.v3BatchIdx >= 0 && !isNavigatorOffline()) {
        const targetGripUrl = next
          ? './art/characters/peacock/north_poker_grip_cap.webp'
          : slot.v3GripUrl;
        const bIdx = slot.v3BatchIdx;
        this.loadV3Image(targetGripUrl, (img) => {
          if (this.pokerNorthCupActive !== next) return;
          const curSlot = this.slots[bIdx];
          if (!curSlot || curSlot.mascotId !== 'peacock') return;
          this.paintV3GripSlot(bIdx, img);
        });
      }
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
  }

  public setLobbyMode(isLobby: boolean): void {
    this.isLobbyMode = Boolean(isLobby);
    if (this.isLobbyMode) {
      this.northSeatedLegsMesh.visible = false;
    }
  }

  public setPortraitPokerSemicircle(active: boolean): void {
    const next = Boolean(active);
    if (this.portraitPokerSemicircle === next) return;
    this.portraitPokerSemicircle = next;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion || !slot.v3FullSeatedSide) continue;
      const base = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
      slot.bustPivot.position.set(base.x, base.y, base.z);
      slot.bustPivot.rotation.y = base.yaw;
      slot.bustPivot.updateMatrixWorld(true);
    }
  }

  public hasActiveActionBurst(): boolean {
    for (const slot of this.slots) {
      if (slot.fidgetIntensity > 0.01) return true;
      if (
        slot.isV3StopMotion &&
        (slot.v3ActiveQuadKey.startsWith('A:') ||
          slot.v3ActiveQuadKey.startsWith('D:') ||
          (slot.v3ActionBurstKey !== null && this.latestElapsedSec < slot.v3ActionBurstUntilSec))
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Live held-card fan tuck & species-signature modifiers:
   * - North arm-action bursts (`toss_play`/`reach_draw`/`poker_check`/`poker_fold`/`poker_bet`):
   *   shifts held fan forward & right into supporting viewer-right hand (+0.092m X, -0.008m Y, +0.068m Z, 0.54x spread)
   *   so EVERY tucked card clears bustPivot's forward chest dome (+0.058m) by >= 67mm with ZERO torso slicing!
   * - Beau (`peacock`) confident/win beats: 1.18x showboat wide fan spread!
   * - Gus (`barnaby` / sloppy_pig) groan/bust beats: crooked uneven fan sag (`shiftY: -0.016, sagTiltRad: 0.16`)!
   */
  public getLiveRivalFanModifiers(): Map<
    string,
    {
      shiftX: number;
      shiftY: number;
      shiftZ: number;
      spreadMult: number;
      sagTiltRad?: number;
      hideFan?: boolean;
    }
  > {
    const mods = new Map<
      string,
      {
        shiftX: number;
        shiftY: number;
        shiftZ: number;
        spreadMult: number;
        sagTiltRad?: number;
        hideFan?: boolean;
      }
    >();
    for (const slot of this.slots) {
      if (!slot.playerId || !slot.isV3StopMotion) continue;
      // Couple every Layer-2 3D card fan 1:1 with the bust's live forward lean & vertical lift/sink
      // so NO rival chest (e.g. Lobby smug_win lean, Hank forward lean, Shelldon shell tuck) can EVER slice through their own cards!
      const liftGain = slot.v3FullSeatedSide ? 0.14 : 0.35;
      const leanGain = slot.v3FullSeatedSide ? 0.08 : 0.45;
      const bodyShiftY = slot.curLiftY * liftGain + slot.curSpeciesSinkY;
      const bodyShiftZ = slot.curLeanZ * leanGain + slot.curSpeciesLeanZ;

      const burstKey = slot.v3ActionBurstKey;
      const inActiveBurst = this.latestElapsedSec < slot.v3ActionBurstUntilSec;
      // Wide-armed / hands-off-cards actions_drama poses (`poker_bet`, `poker_fold`, `tense_clutch`, `win_cheer`):
      // cleanly fold/hide the rival's held 3D card fan so cards NEVER float telekinetically on an empty stomach!
      const isDramaHandsOff =
        slot.compass === 'north' &&
        (slot.v3ActiveQuadKey.startsWith('D:') ||
          (inActiveBurst &&
            (burstKey === 'poker_bet' ||
              burstKey === 'poker_fold' ||
              burstKey === 'tense_clutch' ||
              burstKey === 'win_cheer')));
      if (isDramaHandsOff) {
        const isBeauShowboat =
          slot.mascotId === 'peacock' &&
          (burstKey === 'win_cheer' ||
            (this.latestElapsedSec < slot.directorExprUntilSec && slot.directorExprKey === 'smug_win'));
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: bodyShiftY,
          shiftZ: bodyShiftZ,
          spreadMult: isBeauShowboat ? 1.18 : 1.0,
          hideFan: true,
        });
        continue;
      }
      const inNorthTuckBurst =
        slot.compass === 'north' &&
        inActiveBurst &&
        (burstKey === 'toss_play' ||
          burstKey === 'reach_draw' ||
          burstKey === 'poker_check' ||
          burstKey === null);
      const isActionQuadActive =
        slot.compass === 'north' &&
        slot.v3ActiveQuadKey.startsWith('A:') &&
        !this.blackjackDealerActive &&
        !(this.pokerNorthCupActive && slot.v3ActiveQuadKey === 'A:0,1') &&
        burstKey !== 'poker_peek';
      if (inNorthTuckBurst || isActionQuadActive) {
        mods.set(slot.playerId, {
          shiftX: 0.092,
          shiftY: -0.008 + bodyShiftY,
          shiftZ: 0.068 + bodyShiftZ,
          spreadMult: 0.54,
        });
        continue;
      }

      const exprActive = this.latestElapsedSec < slot.directorExprUntilSec;
      // Species signature: Beau (peacock) wide 1.18x fan spread on confident/win beats
      if (
        slot.mascotId === 'peacock' &&
        ((exprActive && slot.directorExprKey === 'smug_win') ||
          (inActiveBurst && burstKey === 'win_cheer') ||
          slot.decisionPosture === 'celebrate_nod' ||
          slot.decisionPosture === 'confident_lean')
      ) {
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: bodyShiftY,
          shiftZ: bodyShiftZ,
          spreadMult: 1.18,
        });
        continue;
      }

      // Species signature: Gus (barnaby / sloppy_pig) crooked uneven fan sag on groan/bust beats
      if (
        slot.mascotId === 'barnaby' &&
        ((exprActive && slot.directorExprKey === 'busted_groan') ||
          (inActiveBurst && burstKey === 'poker_fold') ||
          slot.decisionPosture === 'caught_groan')
      ) {
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: -0.016 + bodyShiftY,
          shiftZ: bodyShiftZ,
          spreadMult: 1.08,
          sagTiltRad: 0.16,
        });
        continue;
      }

      // Universal War / trick shock & dismay wince card-follow:
      // Gently lower, tighten & tilt any rival's held fan in sync with their recoiling/shocked hands
      // so cards NEVER hang stiffly rigid on the rail below raised wince palms!
      const isShockOrWince =
        (exprActive && (slot.directorExprKey === 'shock_jolt' || slot.directorExprKey === 'busted_groan')) ||
        slot.v3ActiveQuadKey === 'R:1,1' ||
        slot.v3ActiveQuadKey === 'R:0,1' ||
        slot.decisionPosture === 'surprised_jolt' ||
        slot.decisionPosture === 'caught_groan';
      if (isShockOrWince) {
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: -0.024 + bodyShiftY,
          shiftZ: -0.014 + bodyShiftZ,
          spreadMult: 0.88,
          sagTiltRad: 0.15,
        });
        continue;
      }

      if (Math.abs(bodyShiftY) > 0.0004 || Math.abs(bodyShiftZ) > 0.0004) {
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: bodyShiftY,
          shiftZ: bodyShiftZ,
          spreadMult: 1.0,
        });
      }
    }
    return mods;
  }

  public setDirectorGazeTarget(
    seatOrId: string,
    target: DirectorGazeTarget | null,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    slot.directorGazeTarget = target;
    return true;
  }

  public getDirectorSeatWorldAnchors(): DirectorSeatWorldAnchor[] {
    if (!this.root.visible || this.slots.length === 0) return [];
    const bounds = this.getPartnerHeadWorldBounds();
    const boundsByPlayer = new Map(bounds.map((b) => [b.playerId, b]));
    return this.slots.map((slot) => {
      const hb = boundsByPlayer.get(slot.playerId);
      const eyePos: [number, number, number] = hb
        ? [
            Number(hb.center.x.toFixed(4)),
            Number((hb.min.y + (hb.max.y - hb.min.y) * 0.56).toFixed(4)),
            Number(hb.center.z.toFixed(4)),
          ]
        : [slot.basePose.bustPos[0], slot.basePose.bustPos[1] + 0.14, slot.basePose.bustPos[2]];
      return {
        playerId: slot.playerId,
        mascotId: slot.mascotId,
        compass: slot.compass,
        seat6Max: slot.seat6Max,
        eyeWorldPos: eyePos,
        cardFanWorldPos: [
          Number(slot.lastCardFanWorldPos.x.toFixed(4)),
          Number(slot.lastCardFanWorldPos.y.toFixed(4)),
          Number(slot.lastCardFanWorldPos.z.toFixed(4)),
        ],
        rotY: Number(slot.lastCardFanRotY.toFixed(4)),
      };
    });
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

  public getPartnerHeadWorldBounds(includeHidden = false): PartnerHeadWorldBounds[] {
    if ((!includeHidden && !this.root.visible) || this.slots.length === 0) return [];
    const out: PartnerHeadWorldBounds[] = [];

    for (const slot of this.slots) {
      const localMin = slot.isV3StopMotion
        ? slot.v3FullSeatedSide
          ? new THREE.Vector3(-0.14, 0.18, -0.09)
          : new THREE.Vector3(-0.132, 0.03, -0.04)
        : slot.isFullSeated
          ? new THREE.Vector3(-0.15, 0.36, -0.19)
          : new THREE.Vector3(-0.15, -0.01, -0.05);
      const localMax = slot.isV3StopMotion
        ? slot.v3FullSeatedSide
          ? new THREE.Vector3(0.14, 0.47, 0.02)
          : new THREE.Vector3(0.132, 0.285, 0.05)
        : slot.isFullSeated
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

  private ensureV3BatchCapacity(neededSlots: number): void {
    const targetSlots = neededSlots > 3 ? 5 : 3;
    if (targetSlots === this.v3BatchSlots) return;
    this.v3BatchSlots = targetSlots;
    // Clear existing slots so resized canvases are guaranteed to repaint cleanly on the upcoming sync
    if (this.slots.length > 0) this.clearSlots();

    // Scale per-slot batch resolution slightly when expanding 3 -> 5 slots for 6-Max so 5 simultaneous rivals stay strictly <= 72 MB Desktop & <= 42 MB Mobile VRAM!
    const isMobileBatch = this.v3BustSlotW <= 512;
    const activeBustW = targetSlots === 5 ? (isMobileBatch ? 400 : 512) : this.v3BustSlotW;
    const activeBustH = targetSlots === 5 ? (isMobileBatch ? 560 : 712) : this.v3BustSlotH;
    const activeGripW = targetSlots === 5 ? (isMobileBatch ? 272 : 320) : this.v3GripSlotW;
    const activeGripH = targetSlots === 5 ? (isMobileBatch ? 368 : 448) : this.v3GripSlotH;

    this.v3BustBatchCanvas.width = activeBustW * targetSlots;
    this.v3BustBatchCanvas.height = activeBustH;
    const oldBustTex = this.v3BustBatchTex;
    this.v3BustBatchTex = new THREE.CanvasTexture(this.v3BustBatchCanvas);
    this.v3BustBatchTex.colorSpace = THREE.SRGBColorSpace;
    this.v3BustBatchTex.generateMipmaps = true;
    this.v3BustBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3BustBatchTex.magFilter = THREE.LinearFilter;
    this.v3BustBatchTex.anisotropy = 8;
    this.v3BustBatchMat.map = this.v3BustBatchTex;
    this.v3BustBatchMat.needsUpdate = true;
    oldBustTex.dispose();

    this.v3GripBatchCanvas.width = activeGripW * targetSlots;
    this.v3GripBatchCanvas.height = activeGripH;
    const oldGripTex = this.v3GripBatchTex;
    this.v3GripBatchTex = new THREE.CanvasTexture(this.v3GripBatchCanvas);
    this.v3GripBatchTex.colorSpace = THREE.SRGBColorSpace;
    this.v3GripBatchTex.generateMipmaps = true;
    this.v3GripBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3GripBatchTex.magFilter = THREE.LinearFilter;
    this.v3GripBatchTex.anisotropy = 8;
    this.v3GripBatchMat.map = this.v3GripBatchTex;
    this.v3GripBatchMat.needsUpdate = true;
    oldGripTex.dispose();

    const oldBustGeom = this.v3BustBatchGeom;
    this.v3BustBatchGeom = LivingPartnerRigManager.createQuadBatchGeometry(targetSlots);
    this.v3BustBatchMesh.geometry = this.v3BustBatchGeom;
    oldBustGeom.dispose();

    const oldGripGeom = this.v3GripBatchGeom;
    this.v3GripBatchGeom = LivingPartnerRigManager.createQuadBatchGeometry(targetSlots);
    this.v3GripBatchMesh.geometry = this.v3GripBatchGeom;
    oldGripGeom.dispose();
  }

  /**
   * Synchronizes per-venue ambient tint, rim light, and tabletop bounce color across all V3 rival characters
   * so rivals feel physically bathed in each room's light (10-14% cool pelagic cyan in Aquarium, warm golden-amber
   * in Velvet/Conservatory/Pullman, crisp sunlit daylight in Park/Kitchen).
   */
  public applyWorldLighting(worldId: CanonicalWorldId): { rimCol: THREE.Color; bounceCol: THREE.Color } {
    const worldDef = getWorldDef(worldId);
    const rimCol = new THREE.Color(worldDef.accentLightHex).lerp(
      new THREE.Color(worldDef.keyLightHex),
      0.48,
    );
    const bounceCol = new THREE.Color(worldDef.bounceHex);
    this.v3IsParkUniform.value = worldId === 'park_bench' ? 1.0 : 0.0;
    this.v3WorldModeUniform.value =
      worldId === 'park_bench'
        ? 1.0
        : worldId === 'kitchen_morning'
          ? 2.0
          : worldId === 'aquarium_slate'
            ? 3.0
            : worldId === 'conservatory_hearth'
              ? 4.0
              : worldId === 'pullman_express'
                ? 5.0
                : worldId === 'velvet_club'
                  ? 6.0
                  : 0.0;
    this.v3RimColorUniform.value.copy(rimCol);
    this.v3BounceColorUniform.value.copy(bounceCol);

    if (worldId === 'aquarium_slate') {
      // ~14% cool pelagic cyan ambient modulation
      this.v3AmbientTintUniform.value.setRGB(0.86, 0.99, 1.08);
    } else if (
      worldId === 'velvet_club' ||
      worldId === 'conservatory_hearth' ||
      worldId === 'pullman_express'
    ) {
      // ~12% warm golden-amber interior bounce modulation
      this.v3AmbientTintUniform.value.setRGB(1.09, 0.98, 0.87);
    } else if (worldId === 'park_bench' || worldId === 'kitchen_morning') {
      // Crisp sunlit daylight modulation
      this.v3AmbientTintUniform.value.setRGB(1.04, 1.02, 0.96);
    } else {
      this.v3AmbientTintUniform.value.setRGB(1.0, 1.0, 1.0);
    }

    for (const slot of this.slots) {
      slot.rimColorUniform.value.copy(rimCol);
      slot.bounceColorUniform.value.copy(bounceCol);
    }
    return { rimCol, bounceCol };
  }

  public getWorldLightingDebugState(): {
    worldMode: number;
    ambientTint: [number, number, number];
  } {
    const c = this.v3AmbientTintUniform.value;
    return {
      worldMode: this.v3WorldModeUniform.value,
      ambientTint: [c.r, c.g, c.b],
    };
  }

  private refreshV3SlotFrameNow(slot: MountedPartnerSlot, elapsedSec: number): void {
    if (!slot.isV3StopMotion || slot.v3BatchIdx < 0) return;
    const posture = slot.decisionPosture;
    const forcedBlinkClosed =
      slot.forcedBlinkOverride !== null && slot.forcedBlinkOverride > 0.45;

    if (slot.v3UsesExprAtlas) {
      let targetUrl = slot.v3BaseUrl;
      let col = 0;
      let row = 0;

      const hasDirectorAction =
        elapsedSec < slot.v3ActionBurstUntilSec &&
        Boolean(slot.v3ActionsUrl) &&
        !isNavigatorOffline();
      const hasDirectorExpr =
        elapsedSec < slot.directorExprUntilSec && slot.directorExprKey !== null;

      const isReactPosture =
        posture === 'celebrate_nod' ||
        posture === 'confident_lean' ||
        posture === 'protective_clutch' ||
        posture === 'caught_groan' ||
        posture === 'head_shake_deny' ||
        posture === 'surprised_jolt';

      let resolvedFromAction = false;
      if (!forcedBlinkClosed && hasDirectorAction) {
        const ak = slot.v3ActionBurstKey;
        const isDramaAction =
          ak === 'poker_bet' ||
          ak === 'poker_fold' ||
          ak === 'tense_clutch' ||
          ak === 'win_cheer';
        if (isDramaAction) {
          // actions_drama_2x2.webp quadrants: poker_bet (0,0), poker_fold (1,0), tense_clutch (0,1), win_cheer (1,1)
          const dCol = ak === 'poker_fold' || ak === 'win_cheer' ? 1 : 0;
          const dRow = ak === 'tense_clutch' || ak === 'win_cheer' ? 1 : 0;
          const cachedDrama = slot.v3DramaActionsUrl
            ? this.v3ImageCache.get(slot.v3DramaActionsUrl)
            : undefined;
          if (cachedDrama) {
            targetUrl = slot.v3DramaActionsUrl;
            col = dCol;
            row = dRow;
            resolvedFromAction = true;
          } else {
            if (slot.v3DramaActionsUrl && !this.v3FailedUrls.has(slot.v3DramaActionsUrl)) {
              this.loadV3Image(slot.v3DramaActionsUrl, () => {
                if (this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
                  this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
                }
              });
            }
            // Graceful fallback to expr_react_2x2 while actions_drama_2x2 loads or on species without drama sheet
            const cachedReact = slot.v3ReactUrl ? this.v3ImageCache.get(slot.v3ReactUrl) : undefined;
            if (cachedReact) {
              targetUrl = slot.v3ReactUrl;
              col = ak === 'poker_bet' || ak === 'win_cheer' ? 1 : 0;
              row = ak === 'poker_fold' ? 1 : 0;
              resolvedFromAction = true;
            } else if (slot.v3ReactUrl) {
              this.loadV3Image(slot.v3ReactUrl, () => {
                if (this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
                  this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
                }
              });
            }
          }
        } else {
          let aCol = 0;
          let aRow = 0;
          if (ak === 'reach_draw') {
            aCol = 0;
            aRow = 0;
          } else if (ak === 'toss_play') {
            aCol = 1;
            aRow = 0;
          } else if (ak === 'poker_peek') {
            aCol = 0;
            aRow = 1;
          } else if (ak === 'poker_check') {
            aCol = 1;
            aRow = 1;
          } else {
            const burstAge = Math.max(0, 0.44 - (slot.v3ActionBurstUntilSec - elapsedSec));
            aCol = burstAge >= 0.22 ? 1 : 0;
            aRow = 0;
          }
          const cachedAct = this.v3ImageCache.get(slot.v3ActionsUrl);
          if (cachedAct) {
            targetUrl = slot.v3ActionsUrl;
            col = aCol;
            row = aRow;
            resolvedFromAction = true;
          } else {
            this.loadV3Image(slot.v3ActionsUrl, () => {
              if (this.latestElapsedSec <= slot.v3ActionBurstUntilSec + 0.05) {
                this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
              }
            });
          }
        }
      } else if (
        !forcedBlinkClosed &&
        !hasDirectorAction &&
        slot.compass === 'north' &&
        this.blackjackDealerActive &&
        Boolean(slot.v3ActionsUrl) &&
        !isNavigatorOffline()
      ) {
        // Blackjack Dealer calm resting stance: hands resting cleanly on table edge (actions_core poker_check quadrant)
        // with north_grip_cap hidden — zero imaginary empty-fan hands floating midair!
        const cachedAct = this.v3ImageCache.get(slot.v3ActionsUrl);
        if (cachedAct) {
          targetUrl = slot.v3ActionsUrl;
          col = 1;
          row = 1;
          resolvedFromAction = true;
        } else {
          this.loadV3Image(slot.v3ActionsUrl, () => {
            if (this.blackjackDealerActive) {
              this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
            }
          });
        }
      } else if (
        !forcedBlinkClosed &&
        !hasDirectorAction &&
        slot.compass === 'north' &&
        this.pokerNorthCupActive &&
        Boolean(slot.v3ActionsUrl) &&
        !isNavigatorOffline()
      ) {
        // North Poker cohesive center-cupped hand pose (actions_core poker_peek quadrant: both hands brought together
        // at center chest cupping the 2 tightly overlapped Poker hole cards with ZERO wide-arm chest gap!)
        const cachedAct = this.v3ImageCache.get(slot.v3ActionsUrl);
        if (cachedAct) {
          targetUrl = slot.v3ActionsUrl;
          col = 0;
          row = 1;
          resolvedFromAction = true;
        } else {
          this.loadV3Image(slot.v3ActionsUrl, () => {
            if (this.pokerNorthCupActive) {
              this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
            }
          });
        }
      }

      if (!forcedBlinkClosed && !resolvedFromAction && hasDirectorExpr && slot.directorExprKey) {
        const dk = slot.directorExprKey;
        if (
          dk === 'tell_signature' ||
          dk === 'smug_win' ||
          dk === 'busted_groan' ||
          dk === 'shock_jolt'
        ) {
          if (slot.v3ReactUrl && !isNavigatorOffline()) {
            const cachedReact = this.v3ImageCache.get(slot.v3ReactUrl);
            if (cachedReact) {
              targetUrl = slot.v3ReactUrl;
              col = dk === 'smug_win' || dk === 'shock_jolt' ? 1 : 0;
              row = dk === 'busted_groan' || dk === 'shock_jolt' ? 1 : 0;
            } else {
              this.loadV3Image(slot.v3ReactUrl, () => {
                if (this.latestElapsedSec <= slot.directorExprUntilSec + 0.05) {
                  this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
                }
              });
            }
          }
        } else {
          col = dk === 'blink' || dk === 'gaze_table' ? 1 : 0;
          row = dk === 'gaze_hand' || dk === 'gaze_table' ? 1 : 0;
        }
      } else if (!forcedBlinkClosed && !resolvedFromAction && isReactPosture && slot.v3ReactUrl && !isNavigatorOffline()) {
        const rCol = posture === 'celebrate_nod' || posture === 'surprised_jolt' ? 1 : 0;
        const rRow = posture === 'caught_groan' || posture === 'head_shake_deny' || posture === 'surprised_jolt' ? 1 : 0;
        const cachedReact = this.v3ImageCache.get(slot.v3ReactUrl);
        if (cachedReact) {
          targetUrl = slot.v3ReactUrl;
          col = rCol;
          row = rRow;
        } else {
          this.loadV3Image(slot.v3ReactUrl, () => {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          });
        }
      }

      if (forcedBlinkClosed) {
        targetUrl = slot.v3BaseUrl;
        col = 1;
        row = 0;
      } else if (targetUrl === slot.v3BaseUrl && !hasDirectorExpr) {
        if (slot.blinkUniform.value > 0.45) {
          col = 1;
          row = 0;
        } else if (slot.directorGazeTarget === 'hand') {
          col = 0;
          row = 1;
        } else if (slot.directorGazeTarget === 'table' || slot.directorGazeTarget === 'pot') {
          col = 1;
          row = 1;
        } else if (slot.directorGazeTarget === 'player') {
          col = 0;
          row = 0;
        } else if (slot.isActiveTurn || posture === 'scanning_cards') {
          col = 0;
          row = 1;
        } else if (slot.isDeliberatingHeavy || posture === 'thinking_hard' || slot.socialLookTargetX !== null) {
          col = 1;
          row = 1;
        }
      }

      const sheetTag =
        targetUrl === slot.v3DramaActionsUrl
          ? 'D'
          : targetUrl === slot.v3ReactUrl
            ? 'R'
            : targetUrl === slot.v3ActionsUrl
              ? 'A'
              : 'C';
      const key = `${sheetTag}:${col},${row}`;
      if (key !== slot.v3ActiveQuadKey) {
        const cachedImg = this.v3ImageCache.get(targetUrl);
        if (cachedImg) {
          const prevWasAction =
            slot.v3ActiveQuadKey.startsWith('A:') || slot.v3ActiveQuadKey.startsWith('D:');
          slot.v3ActiveQuadKey = key;
          this.paintV3BustSlot(slot.v3BatchIdx, cachedImg, true, col, row);
          if (prevWasAction !== (key.startsWith('A:') || key.startsWith('D:'))) {
            const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
            slot.bustPivot.position.set(rest.x, rest.y, rest.z);
            this.updateV3BatchMeshes();
          }
        }
      }
      return;
    }

    if (
      !slot.v3UsesExprAtlas &&
      slot.v3FullSeatedSide &&
      (V3_WEST_BLINK_PATCHES[slot.mascotId] || V3_WEST_EYE_RIGS[slot.mascotId])
    ) {
      const blinkClosed = forcedBlinkClosed || slot.blinkUniform.value > 0.45;
      if (blinkClosed && slot.v3WestBlinkUrl && !this.v3ImageCache.get(slot.v3WestBlinkUrl) && !isNavigatorOffline()) {
        this.loadV3Image(slot.v3WestBlinkUrl, () => {
          this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
        });
      }
      const patchLoaded = Boolean(slot.v3WestBlinkUrl && this.v3ImageCache.get(slot.v3WestBlinkUrl));
      const key = blinkClosed ? (patchLoaded ? 'side_blink_patch' : 'side_blink') : '0,0';
      if (key !== slot.v3ActiveQuadKey) {
        const cachedImg = this.v3ImageCache.get(slot.v3BaseUrl);
        if (cachedImg) {
          slot.v3ActiveQuadKey = key;
          this.paintV3BustSlot(
            slot.v3BatchIdx,
            cachedImg,
            false,
            0,
            0,
            blinkClosed ? slot.mascotId : undefined,
            blinkClosed && slot.v3WestBlinkUrl ? this.v3ImageCache.get(slot.v3WestBlinkUrl) : undefined,
          );
        }
      }
    }
  }

  public syncRivals(
    rivals: VisualRivalSeat[],
    seatPoses: SeatPoseSpec[],
    worldId: CanonicalWorldId,
    isPortrait = false,
    tableLayoutMode: TableLayoutMode = 'classic_4',
  ): Map<string, { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }> {
    if (!this.root.visible) {
      const handAnchors = new Map<
        string,
        { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }
      >();
      rivals.forEach((rival, idx) => {
        const fallbackPose = seatPoses[Math.min(idx, Math.max(0, seatPoses.length - 1))];
        handAnchors.set(
          rival.playerId,
          this.resolveCompassHandAnchor(rival, fallbackPose, worldId, isPortrait),
        );
      });
      return handAnchors;
    }

    const is6Max = tableLayoutMode === 'poker_6max' || rivals.length >= 4;
    this.ensureV3BatchCapacity(is6Max ? Math.min(5, Math.max(3, rivals.length)) : 3);

    const { rimCol, bounceCol } = this.applyWorldLighting(worldId);

    const resolveSeat6Max = (idx: number, pose: SeatPoseSpec): SeatCompass6Max | undefined => {
      if (!is6Max || rivals.length < 4) return undefined;
      return pose.compass6Max ?? (['west_near', 'west_far', 'north', 'east_far', 'east_near'][idx] as SeatCompass6Max);
    };

    const rosterChanged =
      this.slots.length !== rivals.length ||
      rivals.some((r, idx) => {
        const s = this.slots[idx];
        const pose = seatPoses[Math.min(idx, Math.max(0, seatPoses.length - 1))];
        const next6 = resolveSeat6Max(idx, pose);
        return !s || s.mascotId !== r.mascotId || s.seat6Max !== next6;
      });

    if (rosterChanged) {
      this.clearSlots();
      const neededUrls = new Set<string>();
      rivals.forEach((r, rIdx) => {
        const m = getMascotDef(r.mascotId);
        if (m.v3CharDir) {
          const rc = this.resolveCompassDirection(r, rIdx, rivals.length);
          const pose = is6Max && rivals.length >= 4
            ? (seatPoses[rIdx] ?? this.resolvePoseForCompass(rc, seatPoses, rIdx))
            : this.resolvePoseForCompass(rc, seatPoses, rIdx);
          const s6 = resolveSeat6Max(rIdx, pose);
          const isRear6Max = s6 === 'west_far' || s6 === 'east_far' || s6 === 'north';
          const useWest = !isRear6Max && rc !== 'north' && Boolean(m.v3HasWestSeat);
          const useExpr = !useWest && Boolean(m.v3HasExprSheets);
          const diffUrl = useWest
            ? `${m.v3CharDir}/west_3q.webp`
            : useExpr
              ? `${m.v3CharDir}/expr_core_2x2.webp`
              : `${m.v3CharDir}/north_base.webp`;
          const gripUrl = useWest
            ? `${m.v3CharDir}/west_grip_cap.webp`
            : `${m.v3CharDir}/north_grip_cap.webp`;
          neededUrls.add(`${diffUrl}#diffuse`);
          neededUrls.add(`${gripUrl}#diffuse`);
        } else {
          const diffUrl = m.seatedBodyPath ?? m.bustPath;
          const normUrl = m.seatedNormalPath ?? m.normalPath;
          const depUrl = m.seatedDepthPath ?? m.depthPath;
          neededUrls.add(`${diffUrl}#diffuse`);
          if (normUrl) neededUrls.add(`${normUrl}#normal`);
          if (depUrl) neededUrls.add(`${depUrl}#depth`);
        }
      });
      for (const [url, tex] of this.textureCache.entries()) {
        if (!neededUrls.has(url)) {
          tex.dispose();
          this.textureCache.delete(url);
        }
      }

      rivals.forEach((r, idx) => {
        const rawCompass = this.resolveCompassDirection(r, idx, rivals.length);
        const pose = is6Max && rivals.length >= 4
          ? (seatPoses[idx] ?? this.resolvePoseForCompass(rawCompass, seatPoses, idx))
          : this.resolvePoseForCompass(rawCompass, seatPoses, idx);
        const s6 = resolveSeat6Max(idx, pose);
        const compass: 'north' | 'west' | 'east' =
          s6 === 'west_near' || s6 === 'west_far'
            ? 'west'
            : s6 === 'east_near' || s6 === 'east_far'
              ? 'east'
              : s6 === 'north'
                ? 'north'
                : rawCompass;
        const slot = this.createPartnerSlot(r, pose, compass, idx, rimCol, bounceCol, s6);
        this.slots.push(slot);
        this.root.add(slot.group);
      });
      // Hydrate batched V3 textures AFTER this.slots is populated so synchronous cache hits always paint cleanly!
      for (const slot of this.slots) {
        if (!slot.isV3StopMotion || slot.v3BatchIdx < 0) continue;
        const bIdx = slot.v3BatchIdx;
        const baseUrl = slot.v3BaseUrl;
        const usePeacockPokerGrip =
          this.pokerNorthCupActive &&
          slot.compass === 'north' &&
          slot.mascotId === 'peacock' &&
          !isNavigatorOffline();
        const gripUrl = usePeacockPokerGrip
          ? './art/characters/peacock/north_poker_grip_cap.webp'
          : slot.v3GripUrl;
        this.clearV3BatchSlot(bIdx);
        this.loadV3Image(baseUrl, (img) => {
          const curSlot = this.slots[bIdx];
          if (!curSlot || curSlot.v3BaseUrl !== baseUrl) return;
          const quadPart = curSlot.v3ActiveQuadKey.includes(':')
            ? curSlot.v3ActiveQuadKey.split(':')[1]
            : curSlot.v3ActiveQuadKey;
          const [cStr, rStr] = quadPart.split(',');
          this.paintV3BustSlot(bIdx, img, curSlot.v3UsesExprAtlas, Number(cStr) || 0, Number(rStr) || 0);
        });
        this.loadV3Image(gripUrl, (img) => {
          const curSlot = this.slots[bIdx];
          if (!curSlot) return;
          const expectedGrip =
            this.pokerNorthCupActive && curSlot.compass === 'north' && curSlot.mascotId === 'peacock'
              ? './art/characters/peacock/north_poker_grip_cap.webp'
              : curSlot.v3GripUrl;
          if (expectedGrip !== gripUrl) return;
          this.paintV3GripSlot(bIdx, img);
        });
        if (slot.v3WestBlinkUrl) {
          const blinkUrl = slot.v3WestBlinkUrl;
          // Preload tiny 3 KB stop-motion side blink patch (precached for Hero pig/cat; skip non-precached if offline)
          const isPrecachedBlink = blinkUrl.includes('sloppy_pig/') || blinkUrl.includes('sly_cat/');
          if (!isNavigatorOffline() || isPrecachedBlink) {
            this.loadV3Image(blinkUrl, () => {});
          }
        }
      }
    }

    this.proxyGroup.clear();
    const handAnchors = new Map<
      string,
      { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }
    >();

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

      const rawCompass = this.resolveCompassDirection(rival, idx, rivals.length);
      const pose = is6Max && rivals.length >= 4
        ? (seatPoses[idx] ?? this.resolvePoseForCompass(rawCompass, seatPoses, idx))
        : this.resolvePoseForCompass(rawCompass, seatPoses, idx);
      const compass: 'north' | 'west' | 'east' =
        slot.seat6Max === 'west_near' || slot.seat6Max === 'west_far'
          ? 'west'
          : slot.seat6Max === 'east_near' || slot.seat6Max === 'east_far'
            ? 'east'
            : slot.seat6Max === 'north'
              ? 'north'
              : rawCompass;
      slot.compass = compass;

      const eyeSpec = MASCOT_EYE_RIGS[rival.mascotId] ?? MASCOT_EYE_RIGS.barnaby;
      slot.playerId = rival.playerId;
      slot.basePose = pose;
      slot.activeTellKind = rival.activeTellKind;
      // Trigger brief 2-beat stop-motion draw/toss action burst when a rival kicks off an active turn!
      if (slot.v3WasActiveTurn !== rival.isActiveTurn && slot.v3ActionsUrl) {
        if (rival.isActiveTurn) {
          slot.v3ActionBurstKey = null;
          slot.v3ActionBurstUntilSec = this.latestElapsedSec + 0.44;
        }
      }
      slot.v3WasActiveTurn = rival.isActiveTurn;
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

      const isClover = rival.mascotId === 'clover' && !slot.isV3StopMotion;
      const chairAnchorX = pose.seatPos[0] + Math.sin(pose.rotY) * 0.11;
      const chairAnchorZ = pose.seatPos[2] + Math.cos(pose.rotY) * 0.11;
      if (slot.cookbookStackGroup) {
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
      slot.v3PortraitTuck = isPortrait && this.slots.length >= 3;
      slot.isPortraitViewport = isPortrait;
      const portraitBustScale = slot.isV3StopMotion
        ? compass === 'north'
          ? isPortrait
            ? slot.v3PortraitTuck
              ? 1.15
              : 1.08
            : isShortLandscape
              ? 0.90
              : 0.96
          : slot.v3FullSeatedSide
            ? isPortrait && this.slots.length >= 3
              ? 0.84
              : isShortLandscape
                ? 0.92
                : 1.00
            : isPortrait && this.slots.length >= 3
              ? 0.88
              : isShortLandscape
                ? 0.90
                : 0.98
        : slot.isFullSeated
          ? 1.0
          : isPortrait && this.slots.length >= 3
            ? 0.90
            : 0.98;
      const landscapeYOffset = slot.isFullSeated ? 0 : isShortLandscape ? -0.020 : 0;
      slot.portraitBustScale = portraitBustScale;
      slot.landscapeYOffset = landscapeYOffset;
      slot.bottomFeatherUniform.value = 0.0;
      slot.bustPivot.scale.setScalar(portraitBustScale);

      if (slot.isV3StopMotion) {
        const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
        slot.bustPivot.position.set(rest.x, rest.y, rest.z);
        slot.bustPivot.rotation.set(0, rest.yaw, 0);
        slot.curTorsoYawDelta = compass === 'north' ? 0 : rest.yaw - pose.rotY;
      } else if (slot.isFullSeated) {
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
      if (slot.seat6Max === 'west_near') {
        slot.turnCoasterMesh.position.set(-0.44, 0.0032, 0.08);
      } else if (slot.seat6Max === 'west_far') {
        slot.turnCoasterMesh.position.set(-0.34, 0.0032, -0.27);
      } else if (slot.seat6Max === 'east_far') {
        slot.turnCoasterMesh.position.set(0.34, 0.0032, -0.27);
      } else if (slot.seat6Max === 'east_near') {
        slot.turnCoasterMesh.position.set(0.44, 0.0032, 0.08);
      } else if (compass === 'west') {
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

      const sideYawForFan = slot.v3PortraitTuck ? 0.36 : 0.44;
      const fanYaw = slot.isV3StopMotion
        ? slot.seat6Max === 'west_far'
          ? 0.24
          : slot.seat6Max === 'east_far'
            ? -0.24
            : slot.seat6Max === 'west_near'
              ? 0.68
              : slot.seat6Max === 'east_near'
                ? -0.68
                : compass === 'west'
                  ? sideYawForFan
                  : compass === 'east'
                    ? -sideYawForFan
                    : 0.0
        : compass === 'west'
          ? 1.28
          : compass === 'east'
            ? -1.28
            : 0.0;
      if (slot.isV3StopMotion) {
        // Compute EXACT world-space card-fan anchor directly from the 3D cylindrical surface at measured grip pixels!
        // Placed tightly at V3_CARD_FAN_Z_OFFSET (+0.012m) while Layer-3 v3GripBatchMesh wraps co-planar at +0.008m ahead (+0.020m)!
        slot.bustPivot.updateMatrixWorld(true);
        const [gu, gv] = slot.v3GripUv;
        const gripNx = (slot.v3MirrorX ? -(gu - 0.5) : gu - 0.5) * 2.0;
        const sideFanClearZ = slot.v3FullSeatedSide && slot.mascotId === 'peacock' ? 0.046 : 0;
        const surf = LivingPartnerRigManager.sampleV3SurfacePoint(
          slot,
          gripNx,
          gv,
          V3_CARD_FAN_Z_OFFSET + sideFanClearZ,
        );
        const gripWorld = new THREE.Vector3(surf.lx, surf.ly, surf.lz).applyMatrix4(
          slot.bustPivot.matrixWorld,
        );
        if (isPortrait && (compass === 'west' || compass === 'east') && slot.v3FullSeatedSide) {
          // Combined with +0.088m portrait sideY lift and +0.035m outward sideX shift -> all side card fans sit cleanly >= +0.040m above table planks!
          gripWorld.y += 0.012;
        }
        slot.lastCardFanWorldPos.copy(gripWorld);
        slot.lastCardFanRotY = fanYaw;
        const gripRigSpec = V3_GRIP_RIGS[slot.mascotId];
        handAnchors.set(rival.playerId, {
          pos: gripWorld,
          rotY: fanYaw,
          isV3GripLocked: true,
          fanWidthScale: slot.v3FullSeatedSide
            ? gripRigSpec?.westFanWidthScale
            : gripRigSpec?.northFanWidthScale,
        });
      } else {
        const anchorVec = new THREE.Vector3(
          pose.handAnchorPos[0],
          pose.handAnchorPos[1],
          pose.handAnchorPos[2],
        );
        slot.lastCardFanWorldPos.copy(anchorVec);
        slot.lastCardFanRotY = fanYaw;
        handAnchors.set(rival.playerId, {
          pos: anchorVec,
          rotY: fanYaw,
        });
      }
    });

    this.updateV3BatchMeshes();
    return handAnchors;
  }

  private createPartnerSlot(
    rival: VisualRivalSeat,
    pose: SeatPoseSpec,
    compass: 'north' | 'west' | 'east',
    index: number,
    rimCol: THREE.Color,
    bounceCol: THREE.Color,
    seat6Max?: SeatCompass6Max,
  ): MountedPartnerSlot {
    const mascot = getMascotDef(rival.mascotId);
    const isV3StopMotion = Boolean(mascot.v3CharDir);
    const isFullSeated = !isV3StopMotion && Boolean(mascot.seatedBodyPath);
    const isRear6Max = seat6Max === 'west_far' || seat6Max === 'east_far' || seat6Max === 'north';
    const useWestPlate = isV3StopMotion && !isRear6Max && compass !== 'north' && Boolean(mascot.v3HasWestSeat);
    const v3UsesExprAtlas = isV3StopMotion && !useWestPlate && Boolean(mascot.v3HasExprSheets);
    const v3MirrorX = isV3StopMotion && compass === 'east' && useWestPlate;
    const eyeSpec = MASCOT_EYE_RIGS[mascot.id] ?? MASCOT_EYE_RIGS.barnaby;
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
      alphaTest: isV3StopMotion ? 0.06 : 0.16,
      roughness: isV3StopMotion ? 0.72 : 0.65,
      metalness: 0.02,
      side: THREE.DoubleSide,
      normalScale: new THREE.Vector2(0.68, 0.68),
    });

    let gripCapMesh: THREE.Mesh | null = null;
    let gripCapMat: THREE.MeshStandardMaterial | null = null;
    const v3CharDir = mascot.v3CharDir ?? '';
    let v3BaseUrl = '';
    let v3GripUrl = '';
    let v3WestBlinkUrl = '';
    let v3ReactUrl = '';
    let v3ActionsUrl = '';
    let v3DramaActionsUrl = '';
    const v3BatchIdx = isV3StopMotion ? Math.min(this.v3BatchSlots - 1, index) : -1;
    const gripRig = V3_GRIP_RIGS[mascot.id];
    const v3FullSeatedSide = Boolean(useWestPlate && gripRig?.westFullSeated);
    const v3QuadW = v3FullSeatedSide
      ? (gripRig?.westWidth ?? 0.66)
      : useWestPlate
        ? 0.58
        : (gripRig?.northSize ?? 0.66);
    const v3QuadH = v3FullSeatedSide
      ? v3QuadW * 1.5
      : useWestPlate
        ? 0.78
        : (gripRig?.northSize ?? 0.66);
    const v3GripUv: [number, number] = useWestPlate
      ? (gripRig?.westGripUv ?? [0.62, 0.52])
      : (gripRig?.northGripUv ?? [0.50, 0.85]);

    if (isV3StopMotion && mascot.v3CharDir) {
      v3BaseUrl = useWestPlate
        ? `${mascot.v3CharDir}/west_3q.webp`
        : v3UsesExprAtlas
          ? `${mascot.v3CharDir}/expr_core_2x2.webp`
          : `${mascot.v3CharDir}/north_base.webp`;
      v3GripUrl = useWestPlate
        ? `${mascot.v3CharDir}/west_grip_cap.webp`
        : `${mascot.v3CharDir}/north_grip_cap.webp`;
      if (v3FullSeatedSide && V3_WEST_BLINK_PATCHES[mascot.id]) {
        v3WestBlinkUrl = `${mascot.v3CharDir}/west_3q_blink_eyes.webp`;
      }
      if (v3UsesExprAtlas) {
        v3ReactUrl = `${mascot.v3CharDir}/expr_react_2x2.webp`;
        v3ActionsUrl = `${mascot.v3CharDir}/actions_core_2x2.webp`;
        v3DramaActionsUrl = `${mascot.v3CharDir}/actions_drama_2x2.webp`;
      }
    } else {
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
    }

    // Legacy Volumetric 2.5D/3D Rig (skipped for crisp un-stitched V3 stop-motion studio characters — zero UV eyeball smearing!)
    if (!isV3StopMotion) {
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
                           * (1.0 - smoothstep(0.90, 0.985, uv.x))
                           * smoothstep(0.015, 0.07, uv.y)
                           * (1.0 - smoothstep(0.92, 0.985, uv.y));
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
                                 * (1.0 - smoothstep(0.80, 0.92, vPartnerUv.x))
                                 * smoothstep(0.08, 0.18, vPartnerUv.y)
                                 * (1.0 - smoothstep(0.88, 0.96, vPartnerUv.y));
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
           vec3 bounceLift = uTableBounceColor * (1.0 - smoothstep(0.0, 0.56, vPartnerUv.y)) * 0.16;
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
    }

    const bustPivot = new THREE.Group();
    const plateGeom = isV3StopMotion
      ? useWestPlate
        ? this.v3SideGeom
        : this.v3NorthGeom
      : isFullSeated
        ? this.seatedBodyGeom
        : this.bustGeom;
    const bustMesh = new THREE.Mesh(plateGeom, bustMat);
    bustMesh.castShadow = !isV3StopMotion;
    bustMesh.receiveShadow = true;
    // V3 stop-motion characters render via the 2-draw-call batched V3StopMotionBustBatch + V3StopMotionGripBatch!
    bustMesh.visible = !isV3StopMotion;
    if (v3MirrorX) {
      bustMesh.scale.x = -1;
    }
    bustPivot.add(bustMesh);
    group.add(bustPivot);

    const turnCoasterMat = new THREE.MeshStandardMaterial({
      color: '#E5BD60',
      map: this.turnCoasterTex,
      vertexColors: true,
      roughness: 0.30,
      metalness: 0.78,
    });
    const turnCoasterMesh = new THREE.Mesh(this.turnCoasterGeom, turnCoasterMat);
    group.add(turnCoasterMesh);

    let cookbookStackGroup: THREE.Group | null = null;
    if (mascot.id === 'clover' && !isV3StopMotion) {
      cookbookStackGroup = new THREE.Group();
      cookbookStackGroup.name = 'CookbookStack';
      const coversMesh = new THREE.Mesh(this.mergedBookStack.coversGeom, this.bookCoverMatA);
      const pagesMesh = new THREE.Mesh(this.mergedBookStack.pagesGeom, this.bookPagesMat);
      cookbookStackGroup.add(coversMesh, pagesMesh);
      group.add(cookbookStackGroup);
    }

    return {
      mascotId: rival.mascotId,
      playerId: rival.playerId,
      compass,
      seat6Max,
      isFullSeated,
      isV3StopMotion,
      v3UsesExprAtlas,
      v3MirrorX,
      v3PortraitTuck: false,
      isPortraitViewport: false,
      v3ActiveQuadKey: '0,0',
      v3BatchIdx,
      v3CharDir,
      v3BaseUrl,
      v3GripUrl,
      v3WestBlinkUrl,
      v3ReactUrl,
      v3ActionsUrl,
      v3DramaActionsUrl,
      v3ActionBurstUntilSec: -10,
      v3ActionBurstKey: null,
      v3WasActiveTurn: rival.isActiveTurn,
      directorExprKey: null,
      directorExprUntilSec: -10,
      directorGazeTarget: null,
      fidgetIntensity: 0,
      fidgetFalsePull: false,
      fidgetStartedAtSec: -10,
      curSpeciesSinkY: 0,
      curSpeciesLeanZ: 0,
      oldMaidHoverTellUntilSec: -10,
      oldMaidHoverIsQueen: false,
      oldMaidHoverIntensity: 0,
      oldMaidHoverSlotNormX: 0,
      lastCardFanWorldPos: new THREE.Vector3(...pose.handAnchorPos),
      lastCardFanRotY: pose.rotY,
      v3QuadW,
      v3QuadH,
      v3FullSeatedSide,
      v3GripUv,
      v3BreathScaleX: 1.0,
      v3BreathScaleY: 1.0,
      group,
      bustPivot,
      bustMesh,
      bustMat,
      gripCapMesh,
      gripCapMat,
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
    this.v3TimeUniform.value = elapsedSec;
    if (!this.root.visible || this.slots.length === 0) return;
    const clampedDt = Math.min(0.1, Math.max(0.001, deltaSec));
    const torsoLerp = 1 - Math.exp(-clampedDt * 8.2);
    const headLerp = 1 - Math.exp(-clampedDt * 22.0);
    const exprLerp = 1 - Math.exp(-clampedDt * 18.0);
    let chameleonFound = false;
    let chameleonTargetR = 1.0;
    let chameleonTargetG = 1.0;
    let chameleonTargetB = 1.0;
    let chameleonSlotMinU = 2.0;
    let chameleonSlotMaxU = -1.0;

    for (const slot of this.slots) {
      const eyeSpec = MASCOT_EYE_RIGS[slot.mascotId] ?? MASCOT_EYE_RIGS.barnaby;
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
      if (slot.isV3StopMotion) {
        slot.v3BreathScaleX = 1.0 + breath * 0.008;
        slot.v3BreathScaleY = 1.0 + breath * 0.011;
      } else if (slot.isFullSeated) {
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
      } else if (elapsedSec < slot.oldMaidHoverTellUntilSec) {
        const isBluffer = Boolean(getMascotDef(slot.mascotId).canBluffAtMaster);
        const inten = slot.oldMaidHoverIntensity;
        const sNorm = slot.oldMaidHoverSlotNormX;
        if (slot.oldMaidHoverIsQueen && !isBluffer) {
          // Honest tell: unmistakable eye-dart right onto the Queen slot + micro ear/shoulder tense!
          targetGazeX = THREE.MathUtils.clamp(sNorm * 0.62, -0.52, 0.52);
          targetGazeY = -0.38;
          targetShoulderShrug += 0.016 * inten;
          targetLiftY += 0.012 * inten;
          targetHeadYaw += sNorm * 0.22 * inten;
          targetHeadRollZ -= sNorm * 0.09 * inten;
          targetBrowLift = -0.52 * inten;
        } else if (slot.oldMaidHoverIsQueen && isBluffer) {
          // Master bluffer decoy: coolly glances away from the Queen with a sly half-smirk!
          targetGazeX = THREE.MathUtils.clamp(-sNorm * 0.44 + 0.16, -0.46, 0.46);
          targetGazeY = 0.04;
          targetSmirk = 0.68 * inten;
          targetAsymSquint += 0.45 * inten;
          targetHeadRollZ += 0.06 * inten;
        } else if (!slot.oldMaidHoverIsQueen && isBluffer) {
          // Sly fake-out decoy twitch on a safe card!
          targetGazeX = THREE.MathUtils.clamp(sNorm * 0.52, -0.46, 0.46);
          targetGazeY = -0.30;
          targetShoulderShrug += 0.010 * inten;
          targetBrowLift = 0.34 * inten;
        }
      } else if (slot.directorGazeTarget) {
        if (slot.directorGazeTarget === 'player') {
          targetGazeX = 0;
          targetGazeY = 0.04;
          targetHeadPitchX = -0.02;
        } else if (slot.directorGazeTarget === 'hand') {
          targetGazeX = 0;
          targetGazeY = -0.36;
          targetHeadPitchX += 0.13;
        } else if (slot.directorGazeTarget === 'pot') {
          targetGazeX = slot.compass === 'west' ? 0.30 : slot.compass === 'east' ? -0.30 : 0.08;
          targetGazeY = -0.22;
          targetHeadPitchX += 0.08;
        } else {
          // 'table'
          targetGazeX = slot.compass === 'west' ? 0.24 : slot.compass === 'east' ? -0.24 : 0.18;
          targetGazeY = -0.18;
          targetHeadPitchX += 0.06;
        }
      }

      // Live thinking fidget head/gaze micro-shifts synced with Layer-2 Paw Sandwich card lift & False Pull!
      if (slot.fidgetIntensity > 0.01) {
        const fAge = Math.max(0, elapsedSec - slot.fidgetStartedAtSec);
        const fi = slot.fidgetIntensity;
        const scanShift = Math.sin(fAge * 3.4 + slot.breathPhaseOffset) * 0.095 * fi;
        targetHeadYaw += scanShift;
        targetHeadPitchX += 0.08 * fi;
        targetGazeX = THREE.MathUtils.clamp(targetGazeX + scanShift * 2.2, -0.45, 0.45);
        targetGazeY = Math.min(targetGazeY, -0.32 * fi);
        if (slot.fidgetFalsePull) {
          const fpWave = Math.sin((fAge % 1.4) * (Math.PI / 1.4));
          targetBrowLift += 0.32 * fpWave * fi;
          targetLeanZ += 0.014 * fpWave * fi;
        }
      }

      // Species-specific physical & shader signatures (Shelldon shell-tuck sink, Hank stubborn lean, Camille mood hue shift)
      const exprActiveNow = elapsedSec < slot.directorExprUntilSec;
      const burstActiveNow = elapsedSec < slot.v3ActionBurstUntilSec;
      let targetSpeciesSinkY = 0;
      let targetSpeciesLeanZ = 0;
      if (slot.mascotId === 'aldous') {
        const inDangerOrShock =
          (exprActiveNow &&
            (slot.directorExprKey === 'shock_jolt' ||
              slot.directorExprKey === 'busted_groan' ||
              slot.directorExprKey === 'tell_signature')) ||
          (burstActiveNow && slot.v3ActionBurstKey === 'tense_clutch') ||
          posture === 'caught_groan' ||
          posture === 'surprised_jolt' ||
          posture === 'protective_clutch' ||
          (elapsedSec < slot.oldMaidHoverTellUntilSec && slot.oldMaidHoverIsQueen);
        if (inDangerOrShock) {
          targetSpeciesSinkY = -0.015;
        }
      } else if (slot.mascotId === 'mochi') {
        const inConfidentOrCheck =
          (burstActiveNow &&
            (slot.v3ActionBurstKey === 'poker_check' || slot.v3ActionBurstKey === 'poker_bet')) ||
          (exprActiveNow && slot.directorExprKey === 'smug_win') ||
          posture === 'confident_lean' ||
          posture === 'celebrate_nod';
        if (inConfidentOrCheck) {
          targetSpeciesLeanZ = 0.020;
        }
      } else if (slot.mascotId === 'chameleon') {
        chameleonFound = true;
        if (slot.v3BatchIdx >= 0) {
          chameleonSlotMinU = slot.v3BatchIdx / this.v3BatchSlots;
          chameleonSlotMaxU = (slot.v3BatchIdx + 1) / this.v3BatchSlots;
        }
        const isShockOrGroan =
          (exprActiveNow &&
            (slot.directorExprKey === 'shock_jolt' || slot.directorExprKey === 'busted_groan')) ||
          posture === 'caught_groan' ||
          posture === 'surprised_jolt';
        const isPressureOrTell =
          (exprActiveNow && slot.directorExprKey === 'tell_signature') ||
          (burstActiveNow && slot.v3ActionBurstKey === 'tense_clutch') ||
          elapsedSec < slot.oldMaidHoverTellUntilSec ||
          posture === 'nervous_watch' ||
          posture === 'protective_clutch';
        const isSmug =
          (exprActiveNow && slot.directorExprKey === 'smug_win') ||
          (burstActiveNow && slot.v3ActionBurstKey === 'win_cheer') ||
          posture === 'celebrate_nod';
        if (isShockOrGroan) {
          chameleonTargetR = 1.14;
          chameleonTargetG = 0.86;
          chameleonTargetB = 0.90;
        } else if (isPressureOrTell) {
          chameleonTargetR = 0.84;
          chameleonTargetG = 1.10;
          chameleonTargetB = 1.16;
        } else if (isSmug) {
          chameleonTargetR = 1.08;
          chameleonTargetG = 1.10;
          chameleonTargetB = 0.86;
        }
      }
      slot.curSpeciesSinkY += (targetSpeciesSinkY - slot.curSpeciesSinkY) * torsoLerp;
      slot.curSpeciesLeanZ += (targetSpeciesLeanZ - slot.curSpeciesLeanZ) * torsoLerp;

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
      if (slot.isV3StopMotion) {
        const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
        // Keep full-seated boots anchored cleanly to FLOOR_Y (subtle micro-sway only; never lift boots off flagstones!)
        const liftGain = slot.v3FullSeatedSide ? 0.0 : 0.85;
        const leanGain = slot.v3FullSeatedSide ? 0.08 : 0.45;
        const leanFwdX = Math.sin(rest.yaw) * slot.curSpeciesLeanZ;
        const leanFwdZ = Math.cos(rest.yaw) * slot.curSpeciesLeanZ;
        slot.bustPivot.position.set(
          rest.x + leanFwdX,
          rest.y + slot.curLiftY * liftGain + slot.curSpeciesSinkY,
          rest.z + slot.curLeanZ * leanGain + leanFwdZ,
        );
        slot.bustPivot.rotation.set(
          slot.curTorsoPitchX * (slot.v3FullSeatedSide ? 0.22 : 0.55),
          rest.yaw + slot.curHeadYaw * (slot.v3FullSeatedSide ? 0.06 : 0.25),
          slot.curTorsoRollZ * (slot.v3FullSeatedSide ? 0.22 : 0.65),
        );
      } else if (slot.isFullSeated) {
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

      // 4. Clean Frame-Swapped V3 Expression Atlas (Core + Lazy React + 11 FPS Action Bursts on North) + Stop-Motion Side Blinks!
      if (slot.isV3StopMotion && slot.v3BatchIdx >= 0) {
        this.refreshV3SlotFrameNow(slot, elapsedSec);
      }
    }
    if (chameleonFound) {
      this.v3ChameleonSlotUUniform.value.set(chameleonSlotMinU, chameleonSlotMaxU);
      const curTint = this.v3ChameleonMoodTintUniform.value;
      curTint.r += (chameleonTargetR - curTint.r) * exprLerp;
      curTint.g += (chameleonTargetG - curTint.g) * exprLerp;
      curTint.b += (chameleonTargetB - curTint.b) * exprLerp;
    } else {
      this.v3ChameleonSlotUUniform.value.set(2.0, -1.0);
      this.v3ChameleonMoodTintUniform.value.setRGB(1.0, 1.0, 1.0);
    }
    this.updateV3BatchMeshes();
  }

  private loadV3Image(url: string, onReady: (img: HTMLImageElement) => void): void {
    const cached = this.v3ImageCache.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      onReady(cached);
      return;
    }
    if (typeof Image === 'undefined' || this.v3FailedUrls.has(url)) return;
    const queued = this.v3PendingCallbacks.get(url);
    if (queued) {
      queued.push(onReady);
      return;
    }
    this.v3PendingCallbacks.set(url, [onReady]);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const cbs = this.v3PendingCallbacks.get(url) ?? [];
      this.v3PendingCallbacks.delete(url);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        this.v3ImageCache.set(url, img);
        for (const cb of cbs) cb(img);
      } else {
        this.v3FailedUrls.add(url);
      }
    };
    img.onerror = () => {
      this.v3PendingCallbacks.delete(url);
      this.v3FailedUrls.add(url);
    };
    img.src = url;
  }

  private clearV3BatchSlot(slotIdx: number): void {
    if (slotIdx < 0 || slotIdx >= this.v3BatchSlots) return;
    const bCtx = this.v3BustBatchCanvas.getContext('2d');
    if (bCtx) {
      const sw = this.v3BustBatchCanvas.width / this.v3BatchSlots;
      bCtx.clearRect(slotIdx * sw, 0, sw, this.v3BustBatchCanvas.height);
      this.v3BustBatchTex.needsUpdate = true;
    }
    const gCtx = this.v3GripBatchCanvas.getContext('2d');
    if (gCtx) {
      const sw = this.v3GripBatchCanvas.width / this.v3BatchSlots;
      gCtx.clearRect(slotIdx * sw, 0, sw, this.v3GripBatchCanvas.height);
      this.v3GripBatchTex.needsUpdate = true;
    }
  }

  private paintV3BustSlot(
    slotIdx: number,
    img: HTMLImageElement,
    isExprAtlas: boolean,
    col: number,
    row: number,
    sideBlinkMascotId?: MascotId,
    sideBlinkPatchImg?: HTMLImageElement,
  ): void {
    if (slotIdx < 0 || slotIdx >= this.v3BatchSlots) return;
    const ctx = this.v3BustBatchCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const slotW = this.v3BustBatchCanvas.width / this.v3BatchSlots;
    const slotH = this.v3BustBatchCanvas.height;
    const pad = 2;
    ctx.clearRect(slotIdx * slotW, 0, slotW, slotH);
    const destX = slotIdx * slotW + pad;
    const destY = pad;
    const destW = slotW - pad * 2;
    const destH = slotH - pad * 2;
    if (isExprAtlas) {
      const hw = img.naturalWidth * 0.5;
      const hh = img.naturalHeight * 0.5;
      ctx.drawImage(img, col * hw, row * hh, hw, hh, destX, destY, destW, destH);
    } else {
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, destX, destY, destW, destH);
      const patchSpec = sideBlinkMascotId ? V3_WEST_BLINK_PATCHES[sideBlinkMascotId] : undefined;
      if (patchSpec && sideBlinkPatchImg && sideBlinkPatchImg.naturalWidth > 0) {
        // Authentic stop-motion closed-eyelid patch (extracted from character's own sculpted expr_core blink — ZERO procedural stripes/hollow sockets!)
        const [rx, ry, rw, rh] = patchSpec.rect;
        ctx.drawImage(
          sideBlinkPatchImg,
          0,
          0,
          sideBlinkPatchImg.naturalWidth,
          sideBlinkPatchImg.naturalHeight,
          destX + rx * destW,
          destY + ry * destH,
          rw * destW,
          rh * destH,
        );
      } else {
        const eyeRig = sideBlinkMascotId ? V3_WEST_EYE_RIGS[sideBlinkMascotId] : undefined;
        if (eyeRig) {
          // Offline fallback only when blink patch is not cached
          const nw = img.naturalWidth;
          const nh = img.naturalHeight;
          for (const eye of eyeRig.eyes) {
            const cx = destX + eye.cx * destW;
            const cy = destY + eye.cy * destH;
            const rx = eye.rx * destW;
            const ry = eye.ry * destH;
            const srcX = Math.max(0, (eye.cx - eye.rx * eye.sxSpan) * nw);
            const srcW = Math.max(2, Math.min(nw - srcX, eye.rx * eye.sxSpan * 2 * nw));
            const srcY = Math.max(0, eye.sv0 * nh);
            const srcH = Math.max(2, Math.min(nh - srcY, (eye.sv1 - eye.sv0) * nh));
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(eye.tilt);
            ctx.beginPath();
            ctx.ellipse(0, 0, rx * 1.05, ry * 1.07, 0, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(img, srcX, srcY, srcW, srcH, -rx * 1.12, -ry * 1.12, rx * 2.24, ry * 2.24);
            ctx.strokeStyle = eyeRig.creaseColor;
            ctx.globalAlpha = 0.84;
            ctx.lineWidth = Math.max(1.6, ry * 0.22);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-rx * 0.82, ry * 0.16);
            ctx.quadraticCurveTo(0, ry * 0.56, rx * 0.82, ry * 0.14);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }
    this.v3BustBatchTex.needsUpdate = true;
  }

  private paintV3GripSlot(slotIdx: number, img: HTMLImageElement): void {
    if (slotIdx < 0 || slotIdx >= this.v3BatchSlots) return;
    const ctx = this.v3GripBatchCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const slotW = this.v3GripBatchCanvas.width / this.v3BatchSlots;
    const slotH = this.v3GripBatchCanvas.height;
    const pad = 2;
    ctx.clearRect(slotIdx * slotW, 0, slotW, slotH);
    ctx.drawImage(
      img,
      0,
      0,
      img.naturalWidth,
      img.naturalHeight,
      slotIdx * slotW + pad,
      pad,
      slotW - pad * 2,
      slotH - pad * 2,
    );
    this.v3GripBatchTex.needsUpdate = true;
  }

  private updateV3BatchMeshes(): void {
    const v3Slots = this.slots.filter((s) => s.isV3StopMotion && s.v3BatchIdx >= 0);
    const hasV3 = v3Slots.length > 0 && this.v3OverheadFeatherUniform.value < 0.85;
    this.v3BustBatchMesh.visible = hasV3;
    this.v3GripBatchMesh.visible = hasV3;

    // Grounded North Under-Table Seated Legs/Trousers: visible whenever North stop-motion rival is seated & upright in active gameplay (hidden in Lobby & overhead Table-Cam!)
    const activeNorthSlot = v3Slots.find(
      (s) => s.compass === 'north' && !this.isSlotFilteredByDirector(s),
    );
    const showNorthLegs =
      !this.isLobbyMode &&
      Boolean(activeNorthSlot) &&
      this.v3OverheadFeatherUniform.value < 0.35;
    this.northSeatedLegsMesh.visible = showNorthLegs;
    if (showNorthLegs && activeNorthSlot) {
      const tintHex = NORTH_TROUSER_TINTS[activeNorthSlot.mascotId] ?? '#28364A';
      this.northSeatedLegsMat.color.set(tintHex);
    }

    if (!hasV3) return;

    const bPos = this.v3BustBatchGeom.getAttribute('position') as THREE.BufferAttribute;
    const bNorm = this.v3BustBatchGeom.getAttribute('normal') as THREE.BufferAttribute;
    const bUv = this.v3BustBatchGeom.getAttribute('uv') as THREE.BufferAttribute;
    const bSlotUv = this.v3BustBatchGeom.getAttribute('aSlotLocalUv') as THREE.BufferAttribute;
    const bGripMeta = this.v3BustBatchGeom.getAttribute('aGripMeta') as THREE.BufferAttribute;
    const gPos = this.v3GripBatchGeom.getAttribute('position') as THREE.BufferAttribute;
    const gNorm = this.v3GripBatchGeom.getAttribute('normal') as THREE.BufferAttribute;
    const gUv = this.v3GripBatchGeom.getAttribute('uv') as THREE.BufferAttribute;
    const gSlotUv = this.v3GripBatchGeom.getAttribute('aSlotLocalUv') as THREE.BufferAttribute;
    const gGripMeta = this.v3GripBatchGeom.getAttribute('aGripMeta') as THREE.BufferAttribute;

    const tmpP = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const normalMat = new THREE.Matrix3();
    const bPadU = 2.5 / this.v3BustBatchCanvas.width;
    const bPadV = 2.5 / this.v3BustBatchCanvas.height;
    const gPadU = 2.5 / this.v3GripBatchCanvas.width;
    const gPadV = 2.5 / this.v3GripBatchCanvas.height;

    const cols = LivingPartnerRigManager.V3_BATCH_COLS;
    const rows = LivingPartnerRigManager.V3_BATCH_ROWS;
    const stride = cols + 1;
    const vertsPerSlot = (rows + 1) * stride;
    const slotCount = this.v3BatchSlots;
    for (let idx = 0; idx < slotCount; idx += 1) {
      const slot = v3Slots.find((s) => s.v3BatchIdx === idx);
      const vBase = idx * vertsPerSlot;
      if (!slot || this.isSlotFilteredByDirector(slot)) {
        for (let k = 0; k < vertsPerSlot; k += 1) {
          bPos.setXYZ(vBase + k, 0, -99, 0);
          gPos.setXYZ(vBase + k, 0, -99, 0);
        }
        continue;
      }

      slot.bustPivot.updateMatrixWorld(true);
      const matW = slot.bustPivot.matrixWorld;
      normalMat.getNormalMatrix(matW);

      const u0Raw = idx / slotCount;
      const u1Raw = (idx + 1) / slotCount;
      const bMinU = u0Raw + bPadU;
      const bMaxU = u1Raw - bPadU;
      const gMinU = u0Raw + gPadU;
      const gMaxU = u1Raw - gPadU;
      const buL = slot.v3MirrorX ? bMaxU : bMinU;
      const buR = slot.v3MirrorX ? bMinU : bMaxU;
      const guL = slot.v3MirrorX ? gMaxU : gMinU;
      const guR = slot.v3MirrorX ? gMinU : gMaxU;
      const [gripU, gripV] = slot.v3GripUv;
      const gripMeshU = slot.v3MirrorX ? 1.0 - gripU : gripU;
      const gripCenterNx = gripMeshU * 2.0 - 1.0;
      const gripCenterSurf = LivingPartnerRigManager.sampleV3SurfacePoint(slot, gripCenterNx, gripV, 0.0);

      for (let r = 0; r <= rows; r += 1) {
        const vTex = r / rows; // 0 = bottom (boot soles), 1 = top (head)
        const vImg = 1.0 - vTex; // 0 = top of image, 1 = bottom of image
        const bv = bPadV + vTex * (1.0 - bPadV * 2);
        const gv = gPadV + vTex * (1.0 - gPadV * 2);

        for (let c = 0; c <= cols; c += 1) {
          const colFrac = c / cols;
          const nx = colFrac * 2.0 - 1.0;
          const vi = vBase + r * stride + c;
          const bu = buL + colFrac * (buR - buL);
          const gu = guL + colFrac * (guR - guL);

          const surf = LivingPartnerRigManager.sampleV3SurfacePoint(slot, nx, vImg, 0.0);
          tmpN.set(surf.nlx, surf.nly, surf.nlz).applyMatrix3(normalMat).normalize();

          tmpP.set(surf.lx, surf.ly, surf.lz).applyMatrix4(matW);
          bPos.setXYZ(vi, tmpP.x, tmpP.y, tmpP.z);
          bNorm.setXYZ(vi, tmpN.x, tmpN.y, tmpN.z);
          bUv.setXY(vi, bu, bv);
          bSlotUv.setXYZW(vi, colFrac, vImg, bMinU, bMaxU);
          bGripMeta.setXY(vi, gripMeshU, gripV);

          // 3-Layer Paw Sandwich Strict Z-Clearance (ZERO Z-slicing on BOTH Side & North 13-card fans!):
          // During toss_play arm bursts ('A:1,0'), hide ONLY the raised viewer-left throwing hand (colFrac < 0.46)
          // while keeping the resting viewer-right gripping claw/thumb cleanly wrapped IN FRONT of the tucked fan (+0.076m Z)!
          // During Blackjack Dealer mode or two-handed bursts ('A:0,0'/'A:0,1'/'A:1,1'), hide the static grip cap cleanly.
          const isPokerCupHold =
            slot.compass === 'north' &&
            slot.mascotId === 'peacock' &&
            this.pokerNorthCupActive &&
            !this.blackjackDealerActive &&
            slot.v3ActiveQuadKey === 'A:0,1';
          const isTossPlayOneHandHold =
            slot.compass === 'north' &&
            !this.blackjackDealerActive &&
            (slot.v3ActiveQuadKey === 'A:1,0' ||
              (slot.v3ActionBurstKey === 'toss_play' &&
                this.latestElapsedSec < slot.v3ActionBurstUntilSec));
          const hideStaticGripCap =
            (slot.compass === 'north' && this.blackjackDealerActive) ||
            (isPokerCupHold
              ? false
              : isTossPlayOneHandHold
                ? colFrac < 0.46
                : slot.v3ActiveQuadKey.startsWith('A:') ||
                  slot.v3ActiveQuadKey.startsWith('D:') ||
                  slot.v3ActiveQuadKey.startsWith('R:') ||
                  (slot.compass === 'north' &&
                    slot.v3ActionBurstKey !== null &&
                    this.latestElapsedSec < slot.v3ActionBurstUntilSec));
          if (hideStaticGripCap) {
            gPos.setXYZ(vi, 0, -99, 0);
            gNorm.setXYZ(vi, tmpN.x, tmpN.y, tmpN.z);
            gUv.setXY(vi, gu, gv);
            gSlotUv.setXYZW(vi, colFrac, vImg, gMinU, gMaxU);
            gGripMeta.setXY(vi, gripMeshU, gripV);
          } else {
            // Co-planar Layer-3 grip lock: sits ONLY +0.008m ahead of the Layer-2 card fan (+0.012m) with polygonOffset + renderOrder=6!
            // Eliminates overhead downward paw detachment onto chair cushions while preserving clean card occlusion!
            const distFromGrip = Math.hypot((colFrac - gripMeshU) / 0.34, (vImg - gripV) / 0.26);
            const gripBaseZ = slot.v3FullSeatedSide
              ? Math.max(surf.lz, gripCenterSurf.lz - 0.002)
              : Math.max(surf.lz, gripCenterSurf.lz);
            const sideFanClearZ = slot.v3FullSeatedSide && slot.mascotId === 'peacock' ? 0.046 : 0;
            const gripZLift =
              V3_CARD_FAN_Z_OFFSET +
              sideFanClearZ +
              (isTossPlayOneHandHold
                ? 0.068 + V3_GRIP_CAP_Z_CLEARANCE
                : slot.v3FullSeatedSide
                  ? V3_GRIP_CAP_Z_CLEARANCE * (0.82 + 0.18 * (1.0 - THREE.MathUtils.smoothstep(distFromGrip, 0.55, 1.45)))
                  : V3_GRIP_CAP_Z_CLEARANCE);
            const tossShiftX = isTossPlayOneHandHold ? 0.024 : 0;
            const tossShiftY = isTossPlayOneHandHold ? -0.012 : 0;
            tmpP.set(surf.lx + tossShiftX, surf.ly + tossShiftY, gripBaseZ + gripZLift).applyMatrix4(matW);
            gPos.setXYZ(vi, tmpP.x, tmpP.y, tmpP.z);
            gNorm.setXYZ(vi, tmpN.x, tmpN.y, tmpN.z);
            gUv.setXY(vi, gu, gv);
            gSlotUv.setXYZW(vi, colFrac, vImg, gMinU, gMaxU);
            gGripMeta.setXY(vi, gripMeshU, gripV);
          }
        }
      }
    }

    bPos.needsUpdate = true;
    bNorm.needsUpdate = true;
    bUv.needsUpdate = true;
    bSlotUv.needsUpdate = true;
    bGripMeta.needsUpdate = true;
    gPos.needsUpdate = true;
    gNorm.needsUpdate = true;
    gUv.needsUpdate = true;
    gSlotUv.needsUpdate = true;
    gGripMeta.needsUpdate = true;
  }

  /**
   * Computes exact live world-space XZ foot sole anchors for occupied West & East full-seated V3 characters
   * so flagstone boot/elephant-foot/sneaker contact shadows stay millimeter-locked across every species & viewport!
   */
  public getParkFloorFootShadows(): {
    westFeet: [number, number, number, number] | null;
    eastFeet: [number, number, number, number] | null;
  } {
    let westFeet: [number, number, number, number] | null = null;
    let eastFeet: [number, number, number, number] | null = null;
    if (!this.root.visible) return { westFeet, eastFeet };

    const tmp = new THREE.Vector3();
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion || !slot.v3FullSeatedSide) continue;
      if (slot.compass !== 'west' && slot.compass !== 'east') continue;
      const rig = V3_GRIP_RIGS[slot.mascotId];
      if (!rig) continue;
      slot.bustPivot.updateMatrixWorld(true);
      const [u1, v1, u2, v2] = rig.westFeetUv;
      const nx1 = (slot.v3MirrorX ? -(u1 - 0.5) : u1 - 0.5) * 2.0;
      const nx2 = (slot.v3MirrorX ? -(u2 - 0.5) : u2 - 0.5) * 2.0;
      const p1 = LivingPartnerRigManager.sampleV3SurfacePoint(slot, nx1, v1, 0.0);
      tmp.set(p1.lx, p1.ly, p1.lz).applyMatrix4(slot.bustPivot.matrixWorld);
      const fx1 = tmp.x;
      const fz1 = tmp.z;
      const p2 = LivingPartnerRigManager.sampleV3SurfacePoint(slot, nx2, v2, 0.0);
      tmp.set(p2.lx, p2.ly, p2.lz).applyMatrix4(slot.bustPivot.matrixWorld);
      const fx2 = tmp.x;
      const fz2 = tmp.z;
      if (slot.compass === 'west') {
        westFeet = [fx1, fz1, fx2, fz2];
      } else {
        eastFeet = [fx1, fz1, fx2, fz2];
      }
    }
    return { westFeet, eastFeet };
  }

  private clearSlots(): void {
    for (const timer of this.bystanderTimers) {
      clearTimeout(timer);
    }
    this.bystanderTimers.clear();
    for (const s of this.slots) {
      this.root.remove(s.group);
      s.bustMat.dispose();
      s.gripCapMat?.dispose();
      s.turnCoasterMat.dispose();
    }
    this.slots = [];
    this.v3BustBatchMesh.visible = false;
    this.v3GripBatchMesh.visible = false;
    this.northSeatedLegsMesh.visible = false;
  }

  public dispose(): void {
    this.disposed = true;
    this.clearSlots();
    this.northSeatedLegsGeom.dispose();
    this.northSeatedLegsMat.dispose();
    this.bustGeom.dispose();
    this.seatedBodyGeom.dispose();
    this.v3NorthGeom.dispose();
    this.v3SideGeom.dispose();
    this.v3BustBatchGeom.dispose();
    this.v3BustBatchMat.dispose();
    this.v3BustBatchTex.dispose();
    this.v3GripBatchGeom.dispose();
    this.v3GripBatchMat.dispose();
    this.v3GripBatchTex.dispose();
    this.v3ImageCache.clear();
    this.mergedBookStack.coversGeom.dispose();
    this.mergedBookStack.pagesGeom.dispose();
    this.turnCoasterGeom.dispose();
    this.turnCoasterTex.dispose();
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
