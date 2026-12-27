import * as THREE from 'three';
import { getMascotDef, getWorldDef, MASCOTS_CATALOG } from '../../core/catalog';
import type {
  CanonicalWorldId,
  MascotId,
  PlayerTableEmoteId,
  RivalActiveVisualTell,
  RivalTemperamentState,
  SeatCompass6Max,
  TableLayoutMode,
  TellKind,
} from '../../core/types';
import type {
  BystanderWatchTarget,
  CamaraderieReaction,
  PartnerDecisionPosture,
  RivalThinkingGestureKind,
  VisualRivalSeat,
} from '../../games/adapter';
import { isNavigatorOffline } from '../../pwa/offlineImages';
import {
  normalizePokerSeatKey,
  type DirectorActionKey,
  type DirectorExpressionKey,
  type DirectorGazeTarget,
  type DirectorSeatWorldAnchor,
  type PokerSeatKey,
  type RivalThinkingPhase,
  type StareDownTellType,
} from '../DirectorVisualContract';
import { withAssetVersion } from '../assetVersion';
import { LazyHdAssetStream, resolveCharacterNormalDepthUrls } from '../assets/LazyHdAssetStream';
import { FLOOR_Y, SIDE_CHAIR_SEAT_PAN_Y, type SeatPoseSpec } from '../tables/TableRegistry';

interface V3GripRigSpec {
  northGripUv: [number, number];
  westGripUv: [number, number];
  westFeetUv: [number, number, number, number]; // [frontU, frontV, rearU, rearV]
  westFullSeated: boolean;
  northSize: number;
  westWidth: number;
  westYTop: number;
  westBendV: number;
  /** BUG-053: Exact per-animal measured hip/thigh underside V (0..1) pinned flush onto SIDE_CHAIR_SEAT_PAN_Y! */
  westHipBottomV: number;
  westFanWidthScale?: number;
  northFanWidthScale?: number;
}

export const V3_CARD_FAN_Z_OFFSET = 0.026;
export const V3_GRIP_CAP_Z_CLEARANCE = 0.036;

/**
 * Stage 3 Full 10/10 Cast Native High-DPI Sculpted Plates (`1024x1024` North & `864x1152` Full-Body West + `*_table_rest.webp`):
 * Always renders crisp single-frame native sculpted plates (NEVER downshifted to legacy Dec-15 448px 2x2 expr atlases!).
 */
const STAGE3_NATIVE_HERO_CAST = new Set<MascotId>([
  'barnaby',
  'vesper',
  'bramwell',
  'aldous',
  'clover',
  'pip',
  'mochi',
  'rocco',
  'peacock',
  'chameleon',
]);

/**
 * Stage 5 Pixel-Verified 30-Pair Living Eye Rigs (measured directly on 1024x1024 north_base, north_table_rest & 864x1152 west_3q!).
 * Format: leftEye [u, vImg, rx, ry], rightEye [u, vImg, rx, ry], lidShadeMult (0.78..1.05).
 * vImg = 0.0 (top edge of image) -> 1.0 (bottom edge), matching vV3SlotUv.y 1:1.
 */
interface V3LivingEyeSpec {
  left: readonly [number, number, number, number];
  right: readonly [number, number, number, number];
  lidShade: number;
}

const V3_NORTH_BASE_EYE_RIGS: Readonly<Record<MascotId, V3LivingEyeSpec>> = {
  barnaby:   { left: [0.414, 0.368, 0.038, 0.028], right: [0.586, 0.368, 0.038, 0.028], lidShade: 1.06 },
  vesper:    { left: [0.402, 0.386, 0.054, 0.032], right: [0.610, 0.386, 0.054, 0.032], lidShade: 0.94 },
  bramwell:  { left: [0.428, 0.354, 0.032, 0.022], right: [0.616, 0.364, 0.030, 0.022], lidShade: 0.98 },
  aldous:    { left: [0.422, 0.244, 0.030, 0.022], right: [0.564, 0.244, 0.030, 0.022], lidShade: 1.00 },
  clover:    { left: [0.430, 0.258, 0.032, 0.024], right: [0.566, 0.258, 0.032, 0.024], lidShade: 0.92 },
  pip:       { left: [0.415, 0.270, 0.030, 0.022], right: [0.584, 0.270, 0.030, 0.022], lidShade: 1.00 },
  mochi:     { left: [0.428, 0.360, 0.032, 0.022], right: [0.562, 0.364, 0.032, 0.022], lidShade: 0.84 },
  rocco:     { left: [0.435, 0.314, 0.034, 0.028], right: [0.558, 0.314, 0.034, 0.028], lidShade: 1.00 },
  peacock:   { left: [0.436, 0.324, 0.028, 0.020], right: [0.566, 0.324, 0.028, 0.020], lidShade: 0.96 },
  chameleon: { left: [0.388, 0.316, 0.042, 0.035], right: [0.618, 0.316, 0.040, 0.033], lidShade: 0.98 },
};

const V3_NORTH_REST_EYE_RIGS: Readonly<Record<MascotId, V3LivingEyeSpec>> = {
  barnaby:   { left: [0.414, 0.368, 0.038, 0.028], right: [0.586, 0.368, 0.038, 0.028], lidShade: 1.06 },
  vesper:    { left: [0.402, 0.386, 0.054, 0.032], right: [0.610, 0.386, 0.054, 0.032], lidShade: 0.94 },
  bramwell:  { left: [0.428, 0.354, 0.032, 0.022], right: [0.616, 0.364, 0.030, 0.022], lidShade: 0.98 },
  aldous:    { left: [0.422, 0.282, 0.034, 0.026], right: [0.574, 0.282, 0.034, 0.026], lidShade: 1.00 },
  clover:    { left: [0.424, 0.288, 0.033, 0.026], right: [0.578, 0.290, 0.033, 0.026], lidShade: 0.92 },
  pip:       { left: [0.418, 0.296, 0.030, 0.022], right: [0.578, 0.296, 0.030, 0.022], lidShade: 1.00 },
  mochi:     { left: [0.424, 0.344, 0.032, 0.022], right: [0.568, 0.346, 0.032, 0.022], lidShade: 0.84 },
  rocco:     { left: [0.435, 0.314, 0.034, 0.028], right: [0.558, 0.314, 0.034, 0.028], lidShade: 1.00 },
  peacock:   { left: [0.440, 0.332, 0.026, 0.019], right: [0.562, 0.332, 0.026, 0.019], lidShade: 0.96 },
  chameleon: { left: [0.394, 0.286, 0.040, 0.032], right: [0.618, 0.292, 0.038, 0.030], lidShade: 0.98 },
};

const V3_WEST_LIVING_EYE_RIGS: Readonly<Record<MascotId, V3LivingEyeSpec>> = {
  barnaby:   { left: [0.466, 0.218, 0.032, 0.017], right: [0.584, 0.222, 0.024, 0.016], lidShade: 0.94 },
  vesper:    { left: [0.452, 0.216, 0.040, 0.019], right: [0.586, 0.218, 0.030, 0.019], lidShade: 0.88 },
  bramwell:  { left: [0.464, 0.220, 0.028, 0.016], right: [0.586, 0.222, 0.020, 0.015], lidShade: 0.92 },
  aldous:    { left: [0.606, 0.194, 0.028, 0.018], right: [0.710, 0.192, 0.014, 0.015], lidShade: 0.96 },
  clover:    { left: [0.464, 0.196, 0.026, 0.016], right: [0.556, 0.196, 0.020, 0.015], lidShade: 0.88 },
  pip:       { left: [0.456, 0.180, 0.024, 0.016], right: [0.556, 0.184, 0.0, 0.0], lidShade: 0.94 },
  mochi:     { left: [0.482, 0.244, 0.026, 0.016], right: [0.574, 0.246, 0.018, 0.014], lidShade: 0.94 },
  rocco:     { left: [0.494, 0.214, 0.028, 0.018], right: [0.576, 0.214, 0.024, 0.017], lidShade: 0.92 },
  peacock:   { left: [0.494, 0.220, 0.026, 0.016], right: [0.576, 0.220, 0.0, 0.0], lidShade: 0.92 },
  chameleon: { left: [0.492, 0.228, 0.032, 0.022], right: [0.630, 0.226, 0.018, 0.016], lidShade: 0.94 },
};

interface V3LivingEyeUniformSet {
  slotCount: { value: number };
  eyeLeft: { value: THREE.Vector4[] };
  eyeRight: { value: THREE.Vector4[] };
  eyeMotion: { value: THREE.Vector4[] }; // [gazeX, gazeY, blinkAmt, squintAmt]
  headAct: { value: THREE.Vector4[] };   // [turnYaw, nodPitch, lidShadeMult, headBotV_or_splitFlag]
  mood: { value: THREE.Vector4[] };      // [temperamentSigned (+1 tilted / -1 ice_cold), sweatGlint01, reserved, reserved]
}

function createV3LivingEyeUniformSet(initialSlotCount: number): V3LivingEyeUniformSet {
  const make5 = () => [
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
  ];
  return {
    slotCount: { value: initialSlotCount },
    eyeLeft: { value: make5() },
    eyeRight: { value: make5() },
    eyeMotion: { value: make5() },
    headAct: { value: make5() },
    mood: { value: make5() },
  };
}

export const V3_GRIP_RIGS: Partial<Record<MascotId, V3GripRigSpec>> = {
  mochi: {
    // Stage 14 P0 Paw-Sandwich Lock: Hank (mule) lower-third hoof cradle (v=0.768, 0px white border below hooves!)
    northGripUv: [0.500, 0.768],
    westGripUv: [0.612, 0.486],
    westFeetUv: [0.512, 0.964, 0.762, 0.922],
    westFullSeated: true,
    northSize: 0.68,
    westWidth: 0.65,
    westYTop: 0.506,
    westBendV: 0.62,
    westHipBottomV: 0.695,
    westFanWidthScale: 0.78,
    northFanWidthScale: 0.84,
  },
  barnaby: {
    // Stage 14 P0 Paw-Sandwich Lock: Gus (sloppy_pig) lower-third trotter/forearm cradle (v=0.812, 0px white border below hooves!)
    northGripUv: [0.496, 0.812],
    westGripUv: [0.619, 0.431],
    westFeetUv: [0.520, 0.933, 0.719, 0.891],
    westFullSeated: true,
    northSize: 0.72,
    westWidth: 0.66,
    westYTop: 0.504,
    westBendV: 0.62,
    westHipBottomV: 0.680,
    westFanWidthScale: 0.92,
    northFanWidthScale: 1.04,
  },
  vesper: {
    // Stage 14 P0 Paw-Sandwich Lock: Cleo (sly_cat) lower-third paw/cuff cradle (v=0.794, 0px white border below paws!)
    northGripUv: [0.500, 0.794],
    westGripUv: [0.606, 0.456],
    westFeetUv: [0.564, 0.927, 0.697, 0.927],
    westFullSeated: true,
    northSize: 0.70,
    westWidth: 0.64,
    westYTop: 0.492,
    westBendV: 0.62,
    westHipBottomV: 0.675,
    westFanWidthScale: 1.00,
    northFanWidthScale: 1.02,
  },
  pip: {
    // Stage 14 P0 Paw-Sandwich Lock: Glimmer (magpie) lower-third talon/feathered-wrist cradle (v=0.718, 0px white border below talons!)
    northGripUv: [0.498, 0.718],
    westGripUv: [0.576, 0.437],
    westFeetUv: [0.610, 0.966, 0.833, 0.930],
    westFullSeated: true,
    northSize: 0.68,
    westWidth: 0.64,
    westYTop: 0.498,
    westBendV: 0.62,
    westHipBottomV: 0.662,
    westFanWidthScale: 0.84,
    northFanWidthScale: 0.88,
  },
  aldous: {
    // Stage 14 P0 Paw-Sandwich Lock: Shelldon (tortoise) lower-third claw/scaly-forearm cradle (v=0.822, 0px white border below claws!)
    northGripUv: [0.500, 0.822],
    westGripUv: [0.648, 0.584],
    westFeetUv: [0.523, 0.967, 0.822, 0.918],
    westFullSeated: true,
    northSize: 0.70,
    westWidth: 0.64,
    westYTop: 0.495,
    westBendV: 0.615,
    westHipBottomV: 0.678,
    westFanWidthScale: 0.94,
    northFanWidthScale: 1.06,
  },
  rocco: {
    // Stage 14 P0 Paw-Sandwich Lock: Rocco (monkey) lower-third furry-wrist/thumb cradle (v=0.738, 0px card apron below palms!)
    northGripUv: [0.500, 0.738],
    westGripUv: [0.688, 0.412],
    westFeetUv: [0.665, 0.967, 0.863, 0.930],
    westFullSeated: true,
    northSize: 0.68,
    westWidth: 0.63,
    westYTop: 0.496,
    westBendV: 0.62,
    westHipBottomV: 0.665,
    westFanWidthScale: 0.78,
    northFanWidthScale: 0.92,
  },
  bramwell: {
    // Stage 14 P0 Paw-Sandwich Lock: Hector (elephant) cupped palms & outer finger cradle (v=0.834, 0px white border below fingers!)
    northGripUv: [0.498, 0.834],
    westGripUv: [0.592, 0.428],
    westFeetUv: [0.432, 0.929, 0.742, 0.925],
    westFullSeated: true,
    northSize: 0.72,
    westWidth: 0.64,
    westYTop: 0.506,
    westBendV: 0.640,
    westHipBottomV: 0.688,
    westFanWidthScale: 1.04,
    northFanWidthScale: 1.34,
  },
  clover: {
    // Stage 14 P0 Paw-Sandwich Lock: Sunny (golden_retriever) lower-third golden-paw cradle (v=0.696, 0px card apron below paws!)
    northGripUv: [0.488, 0.696],
    westGripUv: [0.602, 0.427],
    westFeetUv: [0.531, 0.930, 0.768, 0.928],
    westFullSeated: true,
    northSize: 0.70,
    westWidth: 0.65,
    westYTop: 0.504,
    westBendV: 0.62,
    westHipBottomV: 0.668,
    westFanWidthScale: 0.96,
    northFanWidthScale: 0.92,
  },
  peacock: {
    // Stage 14 P0 Paw-Sandwich Lock: Beau (peacock) lower-third blue-hand/silk-cuff cradle (v=0.818, 0px white border below wrists!)
    northGripUv: [0.500, 0.818],
    westGripUv: [0.643, 0.470],
    westFeetUv: [0.656, 0.968, 0.835, 0.931],
    westFullSeated: true,
    northSize: 0.68,
    westWidth: 0.68,
    westYTop: 0.512,
    westBendV: 0.615,
    westHipBottomV: 0.692,
    westFanWidthScale: 0.88,
    northFanWidthScale: 0.92,
  },
  chameleon: {
    // Stage 14 P0 Paw-Sandwich Lock: Camille (chameleon) lower-third scaly-hand/cuff cradle (v=0.838, 0px white border below pinky claws!)
    northGripUv: [0.500, 0.838],
    westGripUv: [0.618, 0.482],
    westFeetUv: [0.597, 0.966, 0.813, 0.928],
    westFullSeated: true,
    northSize: 0.68,
    westWidth: 0.64,
    westYTop: 0.498,
    westBendV: 0.62,
    westHipBottomV: 0.698,
    westFanWidthScale: 0.84,
    northFanWidthScale: 0.92,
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

interface V3SpeciesHeadBoundSpec {
  /** Local bustPivot [minX, maxX, minY, maxY, minZ, maxZ] enclosing 100% of North ears/plumes/crown (0px erosion!) */
  north: readonly [number, number, number, number, number, number];
  /** Local bustPivot [minX, maxX, minY, maxY, minZ, maxZ] enclosing 100% of West 3/4 ears/plumes/crown (X-mirrored for East!) */
  side: readonly [number, number, number, number, number, number];
}

/**
 * Pixel-measured per-species 3D local head bounding boxes covering FULL ears, plumes, crests & crowns across all 10 cast members.
 */
const V3_SPECIES_HEAD_BOUNDS: Readonly<Record<MascotId, V3SpeciesHeadBoundSpec>> = {
  // Hank (Mule): tall asymmetric mule ears reaching +0.320m North / +0.532m Side
  mochi: {
    north: [-0.236, 0.218, -0.010, 0.320, -0.045, 0.055],
    side: [-0.202, 0.172, 0.252, 0.532, -0.090, 0.025],
  },
  // Gus (Sloppy Pig): wide floppy ears & rounded crown
  barnaby: {
    north: [-0.244, 0.215, -0.020, 0.310, -0.045, 0.055],
    side: [-0.236, 0.172, 0.230, 0.530, -0.090, 0.025],
  },
  // Cleo (Sly Cat): upright pointed cat ears
  vesper: {
    north: [-0.165, 0.206, -0.010, 0.300, -0.045, 0.055],
    side: [-0.128, 0.194, 0.228, 0.506, -0.090, 0.025],
  },
  // Glimmer (Magpie): sleek feathered head & beak
  pip: {
    north: [-0.130, 0.142, 0.000, 0.296, -0.045, 0.055],
    side: [-0.152, 0.106, 0.254, 0.516, -0.090, 0.025],
  },
  // Shelldon (Tortoise): broad domed shell collar + forward-projecting snout framing head
  aldous: {
    north: [-0.260, 0.262, -0.010, 0.268, -0.045, 0.055],
    side: [-0.195, 0.220, 0.255, 0.505, -0.090, 0.025],
  },
  // Jinx (Monkey): wide expressive monkey ears & head tuft
  rocco: {
    north: [-0.278, 0.184, -0.010, 0.312, -0.045, 0.055],
    side: [-0.105, 0.135, 0.252, 0.510, -0.090, 0.025],
  },
  // Hector (Elephant): massive 0.530m wide savanna ears & crown
  bramwell: {
    north: [-0.265, 0.265, -0.036, 0.322, -0.050, 0.060],
    side: [-0.245, 0.198, 0.280, 0.506, -0.095, 0.030],
  },
  // Sunny (Golden Retriever): wide floppy golden ears & crown tuft
  clover: {
    north: [-0.228, 0.240, -0.010, 0.310, -0.045, 0.055],
    side: [-0.174, 0.202, 0.245, 0.524, -0.090, 0.025],
  },
  // Beau (Peacock): tall crest plume & wide iridescent tail-feather crown
  peacock: {
    north: [-0.225, 0.228, 0.000, 0.322, -0.045, 0.055],
    side: [-0.120, 0.110, 0.240, 0.512, -0.105, 0.025],
  },
  // Camille (Chameleon): casque crest & independent turret eyes
  chameleon: {
    north: [-0.188, 0.172, -0.010, 0.296, -0.045, 0.055],
    side: [-0.148, 0.118, 0.248, 0.520, -0.090, 0.025],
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
  seat6Max?: SeatCompass6Max;
  isFullSeated: boolean;
  isV3StopMotion: boolean;
  isStage3NativeHero: boolean;
  v3UsesExprAtlas: boolean;
  v3MirrorX: boolean;
  v3PortraitTuck: boolean;
  isPortraitViewport: boolean;
  v3ActiveQuadKey: string;
  v3BustPainted: boolean;
  v3BatchIdx: number;
  v3CharDir: string;
  v3BaseUrl: string;
  v3TableRestUrl: string;
  v3GripUrl: string;
  v3WestBlinkUrl: string;
  v3WestExprUrl: string;
  v3ReactUrl: string;
  v3ActionsUrl: string;
  v3DramaActionsUrl: string;
  handPose: 'card_cradle' | 'table_rest';
  isFolded: boolean;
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
  v3IdleGazeQuad: 'idle' | 'gaze_hand' | 'gaze_table';
  v3HabitMode: 'eye_contact_player' | 'studying_hand' | 'watching_felt_or_neighbor' | 'casual_waiting_habit';
  v3LastGazeQuad: 'idle' | 'gaze_hand' | 'gaze_table';
  v3SaccadeBlinkUntilSec: number;
  v3HabitActionUntilSec: number;
  v3NextCasualHabitSec: number;
  v3ThinkingPhase: RivalThinkingPhase;
  v3ThinkingGestureKind: RivalThinkingGestureKind | null;
  v3CandidateSlot: number | null;
  // Stage 6 #2: Organic pre-action thinking glance/tilt/blink & action-release look-up choreography
  preActionThinkingUntilSec: number;
  preActionThinkingStartedSec: number;
  preActionReleaseUntilSec: number;
  preActionReleaseTarget: 'felt' | 'player' | 'left' | 'right';
  // Stage 8 #1 Priority: Live Poker & Go Fish focal-point eye/head tracking (raiser, Flop/Turn/River, pot sweep, flying cards)
  focalWatchX: number;
  focalWatchZ: number;
  focalWatchStartSec: number;
  focalWatchUntilSec: number;
  focalWatchPulseKind: 'none' | 'board_reveal' | 'raiser' | 'all_in' | 'pot_sweep' | 'flying_card' | 'fold_drop';
  temperament: RivalTemperamentState;
  explicitTemperament: RivalTemperamentState | null;
  activeVisualTell: RivalActiveVisualTell | null;
  emoteReactionUntilSec: number;
  emoteReactionKind: PlayerTableEmoteId | null;
  curV3HeadCuriosityTiltZ: number;
  curV3HeadNodPitch: number;
  curV3HeadTurnYaw: number;
  curV3UpperLeanZ: number;
  curActionHemDropY: number;
  curExprShockDefeat: number;
  curExprSmugTense: number;
  seatDeparted: boolean;
  departedHideAfterSec: number;
  handCount: number;
  worldId: CanonicalWorldId;
  group: THREE.Group;
  bustPivot: THREE.Group;
  turnCoasterMesh: THREE.Mesh;
  turnCoasterMat: THREE.MeshStandardMaterial;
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
  isSelectedTarget: boolean;
  hasActiveSpeech: boolean;
  blinkUniform: { value: number };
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

  private hoveredRivalTarget: { rivalId: string; slotNormX?: number } | null = null;
  private latestElapsedSec = 0;
  private activeStareDown: {
    slotPlayerId: string;
    seatOrId: string;
    tellType: StareDownTellType;
    startSec: number;
    endSec: number;
  } | null = null;
  private readonly turnCoasterGeom = buildGroundedTurnCoasterGeometry();
  private readonly turnCoasterTex = makeEngravedTurnCoasterTexture();
  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });

  private readonly v3ImageCache = new Map<string, HTMLImageElement>();
  private readonly v3PendingCallbacks = new Map<string, Array<(img: HTMLImageElement) => void>>();
  private readonly v3FailedUrls = new Set<string>();
  private onV3TextureReadyCb: (() => void) | null = null;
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
  private readonly v3NdBatchCanvas: HTMLCanvasElement;
  private v3NdBatchTex: THREE.CanvasTexture;
  private readonly v3NdMapUniform: { value: THREE.Texture };
  // Stage 3 Max-Push: Dedicated 1-slot 0° Front-Facing Studio Portrait Rig (PiP, Dual Monitors, Split-Screen, Side Iso!)
  // Renders ANY side-seat rival dead-straight 0° using their 1024px north_base/north_table_rest + north_nd plate (0 extra draws!)
  private readonly v3StudioFrontCanvas: HTMLCanvasElement;
  private readonly v3StudioFrontTex: THREE.CanvasTexture;
  private readonly v3StudioNdCanvas: HTMLCanvasElement;
  private readonly v3StudioNdTex: THREE.CanvasTexture;
  private readonly v3StudioNdMapUniform: { value: THREE.Texture };
  private readonly v3StudioTexelStepUniform = { value: new THREE.Vector2(1 / 1024, 1 / 1024) };
  private readonly v3StudioFrontGeom: THREE.BufferGeometry;
  private readonly v3StudioFrontMat: THREE.MeshStandardMaterial;
  private readonly v3StudioFrontMesh: THREE.Mesh;
  private readonly v3StudioFrontGripCanvas: HTMLCanvasElement;
  private readonly v3StudioFrontGripTex: THREE.CanvasTexture;
  private readonly v3StudioFrontGripGeom: THREE.BufferGeometry;
  private readonly v3StudioFrontGripMat: THREE.MeshStandardMaterial;
  private readonly v3StudioFrontGripMesh: THREE.Mesh;
  private studioFrontActive = false;
  private studioFrontPaintedBustKey = '';
  private studioFrontPaintedGripKey = '';
  private studioFrontPaintedNdKey = '';
  private studioFrontSavedBatchVis: { bust: boolean; grip: boolean; ground: boolean } | null = null;
  private readonly lazyHdStream = new LazyHdAssetStream();
  private readonly departedSeatKeys = new Set<string>();
  private readonly v3GroundingBatchTex: THREE.CanvasTexture;
  private readonly v3GroundingBatchGeom: THREE.BufferGeometry;
  private readonly v3GroundingBatchMat: THREE.MeshBasicMaterial;
  private readonly v3GroundingBatchMesh: THREE.Mesh;
  private static readonly V3_GROUNDING_MAX_QUADS = 28;
  private readonly v3IsParkUniform = { value: 0.0 };
  private readonly v3WorldModeUniform = { value: 0.0 }; // 0=legacy, 1=park_bench, 2=kitchen_morning, 3=aquarium_slate, 4=conservatory_hearth, 5=pullman_express, 6=velvet_club
  private readonly v3TimeUniform = { value: 0.0 };
  private readonly v3RimColorUniform = { value: new THREE.Color('#FFD992') };
  private readonly v3BounceColorUniform = { value: new THREE.Color('#C88C54') };
  private readonly v3AmbientTintUniform = { value: new THREE.Color('#FFFFFF') };
  private readonly v3OverheadFeatherUniform = { value: 0.0 };
  private readonly v3StudioBroadcastUniform = { value: 0.0 };
  private readonly v3ClutchLevelUniform = { value: 0.0 };
  private readonly v3ChameleonMoodTintUniform = { value: new THREE.Color(1.0, 1.0, 1.0) };
  private readonly v3ChameleonSlotUUniform = { value: new THREE.Vector2(2.0, -1.0) };
  private readonly v3EventFlashUniform = { value: new THREE.Vector4(0.0, 0.0, 0.0, 0.0) };
  private readonly v3TexelStepUniform = { value: new THREE.Vector2(1 / 1800, 1 / 840) };
  private readonly v3BatchEyeUniforms: V3LivingEyeUniformSet = createV3LivingEyeUniformSet(3);
  private readonly v3StudioFrontEyeUniforms: V3LivingEyeUniformSet = createV3LivingEyeUniformSet(1);
  private readonly bystanderTimers = new Set<ReturnType<typeof setTimeout>>();
  private lastCamaraderieSig = '';
  private disposed = false;
  private blackjackDealerActive = false;
  private blackjackShoeShadowsActive = false;
  private pokerNorthCupActive = false;
  private portraitPokerSemicircle = false;
  private isLobbyMode = false;
  private suppressIdleBlinksForBroadcast = false;
  private directorIsolateSeat: 'north' | 'west' | 'east' | null = null;
  private directorHideSeat: 'north' | 'west' | 'east' | null = null;
  private directorIsolatePlayerId: string | null = null;
  private directorHidePlayerIds: Set<string> | null = null;
  private slots: MountedPartnerSlot[] = [];

  private static readonly V3_BATCH_COLS = 16;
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
    // Shared species sit-drop & maxGroundedY grounding applied identically across North, NW & NE (ZERO hovering NW/NE busts!)
    const computeRearSpeciesSitDrop = (): number => {
      const trunkLift = slot.mascotId === 'bramwell' ? -0.014 : 0;
      const muleSitDrop = slot.mascotId === 'mochi' ? -0.030 : 0;
      const cloverSitDrop = slot.mascotId === 'clover' ? -0.018 : 0;
      const tortoiseSitDrop = slot.mascotId === 'aldous' ? -0.046 : 0;
      const roccoSitLift = slot.mascotId === 'rocco' ? 0.014 : 0;
      const pigSitDrop = slot.mascotId === 'barnaby' ? -0.014 : 0;
      const catSitDrop = slot.mascotId === 'vesper' ? -0.012 : 0;
      const magpieWarRestDrop = slot.mascotId === 'pip' && slot.handCount <= 0 ? -0.016 : 0;
      return trunkLift + muleSitDrop + cloverSitDrop + tortoiseSitDrop + roccoSitLift + pigSitDrop + catSitDrop + magpieWarRestDrop;
    };

    if (slot.seat6Max === 'west_far' || slot.seat6Max === 'east_far') {
      const sign = slot.seat6Max === 'west_far' ? -1 : 1;
      if (slot.v3FullSeatedSide) {
        // Stage 4 Producer 15/100 6-Max P0 FIX (04b): Tuck NW/NE snugly BEHIND the table rail (x=±0.425, z=-0.465)
        // so Cleo & Hector's waists ground 100% behind the tabletop with ZERO severed floating waists or detached tails!
        return {
          x: sign * 0.425,
          y: -(1.0 - slot.portraitBustScale) * 0.74,
          z: -0.465,
          yaw: sign * -0.14,
        };
      }
      const velvetBolsterLift = slot.worldId === 'velvet_club' ? 0.010 : 0.0;
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      const halfH = slot.v3QuadH * slot.portraitBustScale * 0.5;
      const maxGroundedY = halfH - 0.082 + velvetBolsterLift;
      const minY = (slot.isPortraitViewport ? 0.012 : 0.002) - gripLocalY;
      const baseY = 0.238 + velvetBolsterLift + slot.landscapeYOffset;
      const solvedY = Math.min(maxGroundedY, Math.max(baseY, minY));
      return {
        x: sign * 0.425,
        y: solvedY + slot.curActionHemDropY + computeRearSpeciesSitDrop(),
        z: -0.455,
        yaw: sign * -0.14,
      };
    }
    if (slot.seat6Max === 'west_near' || slot.seat6Max === 'east_near') {
      const sign = slot.seat6Max === 'west_near' ? -1 : 1;
      if (slot.v3FullSeatedSide) {
        // Stage 4 Producer 15/100 6-Max P0 FIX (04b): Seat SW/SE snugly forward of recessed chair backs (x=±0.645, z=-0.045)
        // so ZERO chair posts stab across Gus's cheek or Glimmer's wing!
        return {
          x: sign * 0.645,
          y: -(1.0 - slot.portraitBustScale) * 0.74,
          z: -0.045,
          yaw: sign * -0.40,
        };
      }
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      return {
        x: sign * 0.645,
        y: Math.max(0.205, 0.045 - gripLocalY),
        z: -0.095,
        yaw: sign * -0.40,
      };
    }
    if (slot.compass === 'north') {
      // Compensate Python-measured bottom transparent alpha margins on north_base.webp plates so ALL 10 rivals
      // sit 0px grounded behind the table rim across BOTH 1P/2P AND 3P/4P Portrait (ZERO floating bypass!)
      const trunkLift = slot.mascotId === 'bramwell' ? -0.014 : 0;
      const muleSitDrop = slot.mascotId === 'mochi' ? -0.030 : 0;
      const cloverSitDrop = slot.mascotId === 'clover' ? -0.018 : 0;
      const tortoiseSitDrop = slot.mascotId === 'aldous' ? -0.046 : 0;
      const roccoSitLift = slot.mascotId === 'rocco' ? 0.014 : 0;
      const pigSitDrop = slot.mascotId === 'barnaby' ? -0.014 : 0;
      const catSitDrop = slot.mascotId === 'vesper' ? -0.012 : 0;
      // BUG-047: Ground empty-hand (Classic War) resting talons cleanly onto the felt rail for tall-perched magpie!
      const magpieWarRestDrop = slot.mascotId === 'pip' && slot.handCount <= 0 ? -0.016 : 0;
      const speciesSitDrop = muleSitDrop + cloverSitDrop + tortoiseSitDrop + roccoSitLift + pigSitDrop + catSitDrop + magpieWarRestDrop;
      // Venue-aware North table depth Z: keeps North torso & palms strictly clear of wide round/octagonal tables (Aquarium, Conservatory)!
      const venueNorthZ =
        slot.worldId === 'aquarium_slate'
          ? -0.515
          : slot.worldId === 'conservatory_hearth'
            ? -0.480
            : slot.worldId === 'kitchen_morning' || slot.worldId === 'velvet_club'
              ? -0.455
              : -0.420;
      // Velvet Club padded bolster (+0.026m): subtle +1.4cm bust lift keeps Hank's tall mule ears >= 42px below top bezel while keeping hands cleanly above bolster!
      const velvetBolsterLift = slot.worldId === 'velvet_club' ? 0.014 : 0.0;
      const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
      // Universal dual-grounding invariant (applies identically to 1P/2P AND 3P/4P Portrait — ZERO +4.4cm floating bypass!):
      const halfH = slot.v3QuadH * slot.portraitBustScale * 0.5;
      const maxGroundedY = halfH - 0.056 + velvetBolsterLift;
      const minGripY = (slot.isPortraitViewport ? 0.034 : 0.020) - gripLocalY;
      const baseNorthY = 0.264 + trunkLift + velvetBolsterLift + slot.landscapeYOffset;
      const solvedNorthY = Math.min(maxGroundedY, Math.max(baseNorthY, minGripY));
      return {
        x: 0,
        y: solvedNorthY + slot.curActionHemDropY + speciesSitDrop,
        z: venueNorthZ,
        yaw: 0,
      };
    }
    const sign = slot.compass === 'west' ? -1 : 1;
    if (slot.v3FullSeatedSide) {
      // BUG-053 + Stage 3 Max-Push Tight Seating: snug side chairs & rivals tightly against table rail (x=±0.695 Landscape)!
      const isPortraitPokerTuck = slot.v3PortraitTuck && portraitPokerSemicircle;
      const sideX = isPortraitPokerTuck
        ? sign * 0.555
        : slot.v3PortraitTuck
          ? sign * 0.695
          : sign * 0.695;
      const sideY = -(1.0 - slot.portraitBustScale) * Math.abs(FLOOR_Y);
      const velvetKneeClearZ = slot.worldId === 'velvet_club' ? 0.032 : 0.0;
      const sideZ = (isPortraitPokerTuck ? -0.18 : slot.v3PortraitTuck ? -0.120 : -0.118) + velvetKneeClearZ;
      const baseSideYaw = isPortraitPokerTuck ? 0.28 : 0.44;
      const sideYaw = slot.compass === 'west' ? baseSideYaw : -baseSideYaw;
      return { x: sideX, y: sideY, z: sideZ, yaw: sideYaw };
    }
    const trunkLift = slot.mascotId === 'bramwell' ? 0.014 : 0;
    // Align non-full-seated side busts directly with side chair centers (zero Portrait levitation!)
    const gripLocalY = (0.5 - slot.v3GripUv[1]) * slot.v3QuadH * slot.portraitBustScale;
    const minBustYForTableClearance = 0.052 - gripLocalY;
    const baseBustY = 0.195 + trunkLift * 0.5 + slot.landscapeYOffset;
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
    // Producer P0 #1 UNIFIED 10/10 CAST RIG: ALL 10/10 cast now ship full head-to-boot 864x1152 West plates!
    // Route 100% of side-seated animals through ONE single monotonic 4-anchor linear anatomical pin:
    //   vHeadTop -> westYTop (+0.492..+0.512m -> max/min <= 1.04x head parity across ALL 10/10!)
    //   handV    -> yHandW (+0.030m + velvetSideLift)
    //   hipV     -> SIDE_CHAIR_SEAT_PAN_Y (-0.273m flush on chair cushion!)
    //   vBootBot -> FLOOR_Y (-0.740m flush on floor!)
    const WEST_BODY_BOUNDS: Readonly<Record<MascotId, readonly [number, number]>> = {
      barnaby: [0.094, 0.933],
      vesper: [0.068, 0.927],
      bramwell: [0.095, 0.929],
      aldous: [0.148, 0.921],
      clover: [0.112, 0.930],
      pip: [0.068, 0.956],
      mochi: [0.039, 0.964],
      rocco: [0.075, 0.950],
      peacock: [0.065, 0.953],
      chameleon: [0.061, 0.957],
    };
    const rig = V3_GRIP_RIGS[slot.mascotId];
    const handV = slot.v3GripUv[1];
    const hipV = rig?.westHipBottomV ?? 0.680;
    const [vHeadTop, vBootBot] = WEST_BODY_BOUNDS[slot.mascotId] ?? [0.085, 0.935];
    const scale = Math.max(0.5, slot.portraitBustScale || 1.0);
    const sideY = -(1.0 - scale) * Math.abs(FLOOR_Y);

    // BUG-053: EXACT 4-ANCHOR ANATOMICAL PIN (Head -> Hands -> Hips -> Boots) compensated for portraitBustScale:
    // 1) HeadTop sits cleanly at natural seated height (+0.49..0.52m)
    // 2) Hands sit cleanly ABOVE Y=0.00m tabletop (+0.022..+0.036m)
    // 3) Hip/thigh underside (westHipBottomV) pins 0.000mm FLUSH (-8mm realistic cushion weight sink!) onto SIDE_CHAIR_SEAT_PAN_Y (-0.2648m)
    // 4) Boots pin 0.000mm FLUSH onto FLOOR_Y (-0.740m)!
    const yTopW = rig?.westYTop ?? 0.504;
    const velvetSideLift = slot.worldId === 'velvet_club' ? 0.032 : 0.0;
    const yHandW = (slot.mascotId === 'bramwell' ? 0.016 : 0.030) + velvetSideLift;
    const yHipW = SIDE_CHAIR_SEAT_PAN_Y - 0.008; // -0.2728m -> ZERO floating air gap on all 10 animals!
    const yBootW = FLOOR_Y;

    const yTop = (yTopW - sideY) / scale;
    const yHand = (yHandW - sideY) / scale;
    const yHip = (yHipW - sideY) / scale;
    const yBoot = (yBootW - sideY) / scale;

    // Producer P0 #1: Monotonic linear piecewise 4-anchor anatomical pin (HeadTop -> Hands -> Hips -> Boots) —
    // KILLED evalHermite forever so zero tangent overshoot ever pancakes a head or stretches shoulders!
    const s01 = (yHand - yTop) / Math.max(0.05, handV - vHeadTop);
    let ly: number;
    if (vImg <= vHeadTop) {
      ly = yTop + (vHeadTop - vImg) * Math.abs(s01);
    } else if (vImg <= handV) {
      const t = (vImg - vHeadTop) / Math.max(1e-4, handV - vHeadTop);
      ly = yTop + t * (yHand - yTop);
    } else if (vImg <= hipV) {
      const t = (vImg - handV) / Math.max(1e-4, hipV - handV);
      ly = yHand + t * (yHip - yHand);
    } else if (vImg <= vBootBot) {
      const t = (vImg - hipV) / Math.max(1e-4, vBootBot - hipV);
      ly = yHip + t * (yBoot - yHip);
    } else {
      ly = yBoot - (vImg - vBootBot) * 0.12;
    }

    // Gentle organic chest breathing ONLY on upper torso (keeps boots nailed to floor & hips nailed to seat!)
    const upperBreath = 1.0 - THREE.MathUtils.smoothstep(vImg, Math.max(0.38, handV - 0.08), hipV - 0.02);
    ly += (slot.v3BreathScaleY - 1.0) * 0.34 * upperBreath;

    // BUG-053 / BUG-065: Chair-Hugging 3D L-Contour Z Profile (strictly compensated for portraitBustScale!):
    // - Upper torso & shoulders sit snugly pressed into the chair cushion at world Z = -0.062m (-0.042m for Beau tail / Shelldon shell),
    //   eliminating the 9.1cm floating backrest air gap while staying +5.3cm clear of -0.115m chair slats!
    // - Thighs glide smoothly across the seat cushion right into hipBottomV, clearing +0.186m front chair rims cleanly to world Z = +0.218m!
    // - Shins & boots drop vertically at world Z = +0.218m (+3.2cm strictly IN FRONT OF chair front edge & front legs — ZERO chair-through-leg penetration!)
    const lapStart = Math.max(handV + 0.03, hipV - 0.135);
    const lapEnd = Math.min(0.82, hipV + 0.042);
    const lapOverSeat = THREE.MathUtils.smoothstep(vImg, lapStart, lapEnd);
    const torsoBackZ =
      slot.mascotId === 'peacock' || slot.mascotId === 'aldous' || slot.mascotId === 'pip'
        ? -0.036
        : -0.062;
    // Keep 6-Max NW/NE wing knees tucked cleanly beneath the curved oval bolster (0.115m vs 0.218m side-chair reach -> ZERO bolster clip!)
    const isFarWing6Max = slot.seat6Max === 'west_far' || slot.seat6Max === 'east_far';
    const kneeForwardZ = isFarWing6Max ? 0.115 : 0.218;
    const lzWorld = torsoBackZ + lapOverSeat * (kneeForwardZ - torsoBackZ);
    const lz = lzWorld / scale;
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
    let lx = nx * hw;
    let ly = prof.ly;

    // Stage 5 Living Stop-Motion Head Articulation (#14 Kill Dead Stare):
    // Clean, unmistakable rigid neck-pivoted head tilts (±5.5°), card-studying nods (±14mm), & turn arcs (±18mm)
    // paired with 2.5D depth-map UV parallax & pixel-locked shader eye-gaze/blinks — ZERO accordion squash or neck shear!
    // Stage 5 C2 [Lead Defensive Clamp]: Clamp rigid stop-motion head acting identically to writeStudioFrontQuadGeometry
    // so sudden burst peaks NEVER over-extrude forward into held Poker cards (0mm chest Z-slice on Cleo/Gus)!
    const headTiltZ = THREE.MathUtils.clamp(slot.curV3HeadCuriosityTiltZ, -0.105, 0.105);
    const headNodPitch = THREE.MathUtils.clamp(slot.curV3HeadNodPitch, -0.095, 0.175);
    const headTurnYaw = THREE.MathUtils.clamp(slot.curV3HeadTurnYaw, -0.155, 0.155);
    const upperLeanZ = THREE.MathUtils.clamp(slot.curV3UpperLeanZ, -0.015, 0.018);
    // Stage 13 [BUG-TESTER-48 — PRODUCER LIVE MOTION P0]: Keep character quad vertices 100% rigid & gravity-planted in chairs
    // (0.000px head/chest float or UV shear; semantic curV3Head* telemetry remains live for gaze/debug state!).
    let actShiftZ = 0;
    if (false && (
      Math.abs(headTiltZ) > 0.0002 ||
      Math.abs(headNodPitch) > 0.0002 ||
      Math.abs(headTurnYaw) > 0.0002 ||
      Math.abs(upperLeanZ) > 0.0002
    )) {
      const headMask = slot.v3FullSeatedSide
        ? 1.0 - THREE.MathUtils.smoothstep(vImg, 0.25, 0.37)
        : 1.0 - THREE.MathUtils.smoothstep(vImg, 0.44, 0.60);
      if (headMask > 0.0005) {
        const pivotV = slot.v3FullSeatedSide ? 0.32 : 0.52;
        const pivotLy = LivingPartnerRigManager.sampleV3SeatedProfile(slot, pivotV).ly;
        // 1. Expressive rigid stop-motion head cock (±3.5°–6°) around anatomical neck pivot
        if (Math.abs(headTiltZ) > 0.0002) {
          const ang = headTiltZ * headMask;
          const cA = Math.cos(ang);
          const sA = Math.sin(ang);
          const lx0 = lx;
          const dy = ly - pivotLy;
          lx = lx0 * cA - dy * sA;
          ly = pivotLy + (lx0 * sA + dy * cA);
        }
        // 2. Visible stop-motion chin nod / look-down at cards or War pile (clean neck hinge, zero skull squash!)
        if (Math.abs(headNodPitch) > 0.0002) {
          ly -= headNodPitch * headMask * 0.088;
          actShiftZ += headNodPitch * headMask * 0.032;
        }
        // 3. Visible stop-motion head turn toward cards, pot, War clash or active speaker!
        if (Math.abs(headTurnYaw) > 0.0002) {
          lx += headTurnYaw * headMask * 0.118;
          actShiftZ -= nx * headTurnYaw * headMask * 0.052;
        }
      }
      // 4. Subtle upper-torso engagement lean (keeps shoulders anchored against chair!)
      if (Math.abs(upperLeanZ) > 0.0002) {
        const upperTorsoMask = slot.v3FullSeatedSide
          ? 1.0 - THREE.MathUtils.smoothstep(vImg, 0.34, 0.45)
          : 1.0 - THREE.MathUtils.smoothstep(vImg, 0.50, 0.72);
        actShiftZ += upperLeanZ * upperTorsoMask;
      }
    }

    // Producer P0 #2 FIX (ZERO Bust-Through-Card Z-Bleed):
    // Previous headChestRound = 0.072m extruded +5.2cm IN FRONT OF Layer-2 held cards (0.020m), poking furry crescents
    // straight through Cleo's red Poker cards & Gus's denim! Cap subtle cylindrical depth strictly to <= 0.012m
    // (baked 2.5D Tangent Normal + Depth relief drives lighting!) and recess the held-card chest pocket behind z=0.000m!
    const headChestRound = slot.v3FullSeatedSide
      ? (slot.mascotId === 'peacock' ? 0.010 : 0.014) * (1.0 - 0.30 * THREE.MathUtils.smoothstep(vImg, 0.56, 0.84))
      : 0.012 * THREE.MathUtils.smoothstep(vImg, 0.02, 0.18) * (1.0 - 0.22 * THREE.MathUtils.smoothstep(vImg, 0.80, 0.98));
    const radialArch = Math.max(0.0, 1.0 - nx * nx);
    const bulgeZ = radialArch * headChestRound;
    // BUG-P2-CLIP-11 FIX: Recess Sunny's bushy golden rear tail cleanly BEHIND his chair backrest slats on full-body side seats!
    let rearTailRecessZ = 0;
    if (slot.mascotId === 'clover' && slot.v3FullSeatedSide && zLayerOffset === 0) {
      const uImgTail = slot.v3MirrorX ? 0.5 - nx * 0.5 : 0.5 + nx * 0.5;
      const tailU = 1.0 - THREE.MathUtils.smoothstep(uImgTail, 0.17, 0.27);
      const tailV =
        THREE.MathUtils.smoothstep(vImg, 0.53, 0.60) *
        (1.0 - THREE.MathUtils.smoothstep(vImg, 0.70, 0.78));
      rearTailRecessZ = -0.072 * tailU * tailV;
    }
    // Recess Layer-1 chest strictly behind held-card fan UV window (ONLY on Layer-1 bust, zLayerOffset === 0!)
    let fanPocketRecessZ = 0;
    if (zLayerOffset === 0 && slot.handCount > 0) {
      const uImg = slot.v3MirrorX ? 0.5 - nx * 0.5 : 0.5 + nx * 0.5;
      const [gu, gv] = slot.v3GripUv;
      const du = Math.abs(uImg - gu);
      const dv = gv - vImg; // positive above grip point where fanned cards rise
      const inFanU = 1.0 - THREE.MathUtils.smoothstep(du, 0.18, 0.34);
      const inFanV =
        THREE.MathUtils.smoothstep(dv, -0.08, 0.01) *
        (1.0 - THREE.MathUtils.smoothstep(dv, 0.20, 0.30));
      fanPocketRecessZ = -inFanU * inFanV * 0.016;
      if (inFanU * inFanV > 0.05) {
        actShiftZ = Math.min(actShiftZ, 0.004);
      }
    }
    const lz = prof.lz + bulgeZ + rearTailRecessZ + fanPocketRecessZ + actShiftZ + zLayerOffset;

    // Outward 3D rounded cylinder normal (enables realistic directional lighting, cheek/shoulder falloff & volumetric wrap!)
    const horizTilt = nx * 0.76;
    const crownTilt = (1.0 - THREE.MathUtils.smoothstep(vImg, 0.05, 0.28)) * 0.36;
    const chinUnderTilt =
      slot.v3FullSeatedSide
        ? -THREE.MathUtils.smoothstep(vImg, 0.56, 0.72) * (1.0 - THREE.MathUtils.smoothstep(vImg, 0.72, 0.86)) * 0.18
        : 0.0;
    const nyTilt = crownTilt + chinUnderTilt;
    const invLen = 1.0 / Math.hypot(horizTilt, nyTilt, 1.0);
    return {
      lx,
      ly,
      lz,
      nlx: horizTilt * invLen,
      nly: nyTilt * invLen,
      nlz: invLen,
    };
  }

  private attachV3CharacterLightingShader(
    mat: THREE.MeshStandardMaterial,
    isGripLayer: boolean,
    ndMapUniformOverride?: { value: THREE.Texture },
    texelStepUniformOverride?: { value: THREE.Vector2 },
    eyeUniformsOverride?: V3LivingEyeUniformSet,
  ): void {
    const isParkU = this.v3IsParkUniform;
    const worldModeU = this.v3WorldModeUniform;
    const timeU = this.v3TimeUniform;
    const rimColU = this.v3RimColorUniform;
    const bounceColU = this.v3BounceColorUniform;
    const ambientTintU = this.v3AmbientTintUniform;
    const overheadFeatherU = this.v3OverheadFeatherUniform;
    const studioBroadcastU = this.v3StudioBroadcastUniform;
    const clutchLevelU = this.v3ClutchLevelUniform;
    const chameleonTintU = this.v3ChameleonMoodTintUniform;
    const chameleonSlotUU = this.v3ChameleonSlotUUniform;
    const eventFlashU = this.v3EventFlashUniform;
    const texelStepU = texelStepUniformOverride ?? this.v3TexelStepUniform;
    const ndMapU = ndMapUniformOverride ?? this.v3NdMapUniform;
    const eyeU = eyeUniformsOverride ?? this.v3BatchEyeUniforms;
    const isGripVal = isGripLayer ? 1.0 : 0.0;
    mat.customProgramCacheKey = () => (isGripLayer ? 'v3_char_grip_pbr_v13' : 'v3_char_bust_pbr_v13');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uV3IsPark = isParkU;
      shader.uniforms.uV3WorldMode = worldModeU;
      shader.uniforms.uV3Time = timeU;
      shader.uniforms.uV3RimColor = rimColU;
      shader.uniforms.uV3BounceColor = bounceColU;
      shader.uniforms.uV3AmbientTint = ambientTintU;
      shader.uniforms.uV3OverheadFeather = overheadFeatherU;
      shader.uniforms.uV3StudioBroadcast = studioBroadcastU;
      shader.uniforms.uV3ClutchLevel = clutchLevelU;
      shader.uniforms.uChameleonMoodTint = chameleonTintU;
      shader.uniforms.uChameleonSlotU = chameleonSlotUU;
      shader.uniforms.uV3EventFlash = eventFlashU;
      shader.uniforms.uV3TexelStep = texelStepU;
      shader.uniforms.uV3NdMap = ndMapU;
      shader.uniforms.uV3IsGripLayer = { value: isGripVal };
      shader.uniforms.uV3BatchSlotCount = eyeU.slotCount;
      shader.uniforms.uV3EyeLeft = eyeU.eyeLeft;
      shader.uniforms.uV3EyeRight = eyeU.eyeRight;
      shader.uniforms.uV3EyeMotion = eyeU.eyeMotion;
      shader.uniforms.uV3HeadAct = eyeU.headAct;
      shader.uniforms.uV3Mood = eyeU.mood;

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
          uniform float uV3StudioBroadcast;
          uniform float uV3ClutchLevel;
          uniform vec3 uChameleonMoodTint;
          uniform vec2 uChameleonSlotU;
          uniform vec4 uV3EventFlash;
          uniform vec2 uV3TexelStep;
          uniform sampler2D uV3NdMap;
          uniform float uV3IsGripLayer;
          uniform float uV3BatchSlotCount;
          uniform vec4 uV3EyeLeft[5];
          uniform vec4 uV3EyeRight[5];
          uniform vec4 uV3EyeMotion[5];
          uniform vec4 uV3HeadAct[5];
          uniform vec4 uV3Mood[5];
          varying vec3 vV3WorldPos;
          varying vec3 vV3WorldNormal;
          varying vec4 vV3SlotUv;
          varying vec2 vV3GripMeta;

          void fetchV3SlotActing(
            int idx,
            out vec4 eL,
            out vec4 eR,
            out vec4 eMot,
            out vec4 hAct,
            out vec4 mAct
          ) {
            if (idx <= 0) {
              eL = uV3EyeLeft[0]; eR = uV3EyeRight[0]; eMot = uV3EyeMotion[0]; hAct = uV3HeadAct[0]; mAct = uV3Mood[0];
            } else if (idx == 1) {
              eL = uV3EyeLeft[1]; eR = uV3EyeRight[1]; eMot = uV3EyeMotion[1]; hAct = uV3HeadAct[1]; mAct = uV3Mood[1];
            } else if (idx == 2) {
              eL = uV3EyeLeft[2]; eR = uV3EyeRight[2]; eMot = uV3EyeMotion[2]; hAct = uV3HeadAct[2]; mAct = uV3Mood[2];
            } else if (idx == 3) {
              eL = uV3EyeLeft[3]; eR = uV3EyeRight[3]; eMot = uV3EyeMotion[3]; hAct = uV3HeadAct[3]; mAct = uV3Mood[3];
            } else {
              eL = uV3EyeLeft[4]; eR = uV3EyeRight[4]; eMot = uV3EyeMotion[4]; hAct = uV3HeadAct[4]; mAct = uV3Mood[4];
            }
          }

          void evalV3LivingEye(
            vec2 srcUv,
            vec2 sb,
            float eyeMidU,
            vec4 eyeSpec,
            vec2 gazeNorm,
            float blinkAmt,
            float squintAmt,
            float lidShadeMult,
            float exprShockDefeat,
            float exprSmugTense,
            sampler2D tex,
            inout vec3 straightSrgb
          ) {
            if (eyeSpec.z < 0.004 || eyeSpec.w < 0.004) return;
            // srcUv.y is top-down vImg (0=top, 1=bottom); dyPosUp > 0 means upper half of eye!
            vec2 d = vec2(
              (srcUv.x - eyeSpec.x) / eyeSpec.z,
              (eyeSpec.y - srcUv.y) / eyeSpec.w
            );
            float ryScale = d.y > 0.0 ? 1.14 : 1.04;
            float r = length(vec2(d.x / 1.08, d.y / ryScale));
            if (r >= 1.12) return;

            float shockAmt = clamp(exprShockDefeat, 0.0, 1.0);
            float defeatAmt = clamp(-exprShockDefeat, 0.0, 1.0);
            float smugAmt = clamp(exprSmugTense, 0.0, 1.0);
            float tenseAmt = clamp(-exprSmugTense, 0.0, 1.0);
            float outerSide = clamp(eyeSpec.x < eyeMidU ? -d.x : d.x, -1.0, 1.0);
            float innerSide = -outerSide;

            float slotW = max(0.0001, sb.y - sb.x);
            // 1. Live Iris / Pupil Gaze Shift strictly inside open eyeball (0px head snap, zero lid smear!)
            float rawR = length(d);
            if (rawR < 0.86 && blinkAmt < 0.85) {
              float pupilWeight = 1.0 - smoothstep(0.24, 0.82, rawR);
              // gazeNorm.x > 0 looks +srcU; gazeNorm.y < 0 looks DOWN (+srcV) toward cards/table!
              vec2 gSrc = clamp(
                srcUv + vec2(-gazeNorm.x * eyeSpec.z, gazeNorm.y * eyeSpec.w) * pupilWeight * 0.62,
                vec2(0.004),
                vec2(0.996)
              );
              vec2 gMapUv = vec2(sb.x + gSrc.x * slotW, clamp(1.0 - gSrc.y, 0.004, 0.996));
              vec4 shiftedTex = texture2D(tex, gMapUv);
              if (shiftedTex.a > 0.72) {
                vec3 shiftedSrgb = clamp(shiftedTex.rgb / max(shiftedTex.a, 0.004), 0.0, 1.0);
                straightSrgb = mix(straightSrgb, shiftedSrgb, pupilWeight * 0.92);
              }
              // Shock wide-eye iris crispness (brightens sclera rim subtly around open iris without white-orb blowout!)
              if (shockAmt > 0.05) {
                float irisOuterRing = smoothstep(0.32, 0.74, rawR) * (1.0 - smoothstep(0.74, 0.92, rawR));
                straightSrgb = clamp(straightSrgb + vec3(0.11, 0.11, 0.10) * irisOuterRing * shockAmt, 0.0, 1.0);
              }
            }

            // 2. Stage 5 C3 + Stage 11 Round 2 Critic #8 Living Studio-Monitor Facial Expressions:
            //    Strictly sample UPPER BROW HOOD (tTop, tL, tR, tHi) — NEVER lower white muzzle (tBot) or max()!
            float defeatUpper = defeatAmt * (0.44 + 0.14 * max(0.0, outerSide));
            float tenseUpper = tenseAmt * (0.22 + 0.16 * max(0.0, innerSide));
            float upperClose = clamp(blinkAmt * 1.05 + squintAmt * 0.34 + defeatUpper + tenseUpper - shockAmt * 0.18, 0.0, 1.05);
            float curveU = 1.0 - clamp(d.x * d.x, 0.0, 1.0);
            float smugLower = smugAmt * (0.36 + 0.14 * curveU);
            float tenseLower = tenseAmt * 0.22;
            float lowerClose = clamp(blinkAmt * 0.88 + squintAmt * 0.28 + smugLower + tenseLower - shockAmt * 0.12, 0.0, 1.0);
            float lidMask = 0.0;
            float closedMeetY = -0.22 - curveU * 0.42;
            float lidLineY = mix(1.16 + curveU * 0.16, closedMeetY, clamp(upperClose, 0.0, 1.0));
            float lowerLineY = mix(-1.14, closedMeetY, lowerClose);
            if (upperClose > 0.015 || lowerClose > 0.015) {
              float upperCov = smoothstep(lidLineY - 0.14, lidLineY + 0.08, d.y);
              float lowerCov = 1.0 - smoothstep(lowerLineY - 0.08, lowerLineY + 0.14, d.y);
              // Softer outer socket edge feather (0.64..1.16) so closed lids blend seamlessly into surrounding fur/skin!
              float socketMask = 1.0 - smoothstep(0.64, 1.16, r);
              lidMask = clamp(max(upperCov, lowerCov), 0.0, 1.0) * socketMask;
            }

            // 3. Stage 12.1 Producer Hotfix: Subtle wet corneal sparkle strictly inside open dark pupil (never a sticker dot on brow/fur!)
            if (rawR < 0.66 && lidMask < 0.62) {
              vec2 catchCenter = vec2(-0.18, 0.18) + vec2(gazeNorm.x, gazeNorm.y) * 0.26;
              float catchDist = length(d - catchCenter);
              float catchDot = (1.0 - smoothstep(0.05, 0.15, catchDist)) * (1.0 - lidMask);
              float catchGain = (1.0 + shockAmt * 0.45 + smugAmt * 0.22) * (1.0 - defeatAmt * 0.65);
              straightSrgb = clamp(straightSrgb + vec3(0.14, 0.135, 0.125) * catchDot * catchGain, 0.0, 1.0);
            }

            if (lidMask > 0.005) {
              // Pure upper-hood 4-tap brow ring (KILLS Cleo white-muzzle zombie blink BUG-C2-16 AND vertical barcodes!)
              vec4 tTop = texture2D(tex, vec2(sb.x + clamp(eyeSpec.x, 0.01, 0.99) * slotW, clamp(1.0 - clamp(eyeSpec.y - eyeSpec.w * 1.18, 0.01, 0.99), 0.004, 0.996)));
              vec4 tHi = texture2D(tex, vec2(sb.x + clamp(eyeSpec.x, 0.01, 0.99) * slotW, clamp(1.0 - clamp(eyeSpec.y - eyeSpec.w * 1.65, 0.01, 0.99), 0.004, 0.996)));
              vec4 tL = texture2D(tex, vec2(sb.x + clamp(eyeSpec.x - eyeSpec.z * 0.56, 0.01, 0.99) * slotW, clamp(1.0 - clamp(eyeSpec.y - eyeSpec.w * 1.04, 0.01, 0.99), 0.004, 0.996)));
              vec4 tR = texture2D(tex, vec2(sb.x + clamp(eyeSpec.x + eyeSpec.z * 0.56, 0.01, 0.99) * slotW, clamp(1.0 - clamp(eyeSpec.y - eyeSpec.w * 1.04, 0.01, 0.99), 0.004, 0.996)));
              float wTop = step(0.72, tTop.a) * 0.22;
              float wHi = step(0.72, tHi.a) * 0.42;
              float wL = step(0.72, tL.a) * 0.18;
              float wR = step(0.72, tR.a) * 0.18;
              float wSum = wTop + wHi + wL + wR;
              vec3 cTop = tTop.a > 0.72 ? clamp(tTop.rgb / max(tTop.a, 0.004), 0.0, 1.0) : vec3(0.0);
              vec3 cHi = tHi.a > 0.72 ? clamp(tHi.rgb / max(tHi.a, 0.004), 0.0, 1.0) : vec3(0.0);
              vec3 cL = tL.a > 0.72 ? clamp(tL.rgb / max(tL.a, 0.004), 0.0, 1.0) : vec3(0.0);
              vec3 cR = tR.a > 0.72 ? clamp(tR.rgb / max(tR.a, 0.004), 0.0, 1.0) : vec3(0.0);
              if (wSum > 0.15) {
                vec3 avgUpper = (cTop * wTop + cHi * wHi + cL * wL + cR * wR) / wSum;
                // Cap maximum lid luminance cleanly against upper-hood tone so dark-furred animals (Cleo/Glimmer/Hector/Hank)
                // NEVER render bright pale grey/white ovals while warm-skinned Gus/Rocco/Sunny stay rich & natural!
                float upperLuma = dot(avgUpper, vec3(0.299, 0.587, 0.114));
                // Stage 13 [BUG-TESTER-90]: Never let dark eyebrows (Hank #110B07) turn closed eyelids into pitch-black abyss sockets!
                if (upperLuma < 0.17) {
                  avgUpper = mix(vec3(0.32, 0.21, 0.14), avgUpper, clamp(upperLuma / 0.17, 0.0, 1.0));
                  upperLuma = dot(avgUpper, vec3(0.299, 0.587, 0.114));
                }
                vec3 baseLid = avgUpper * clamp(lidShadeMult, 0.80, 1.02);
                float baseLuma = dot(baseLid, vec3(0.299, 0.587, 0.114));
                if (baseLuma > 0.001) {
                  float maxSafeLuma = min(0.70, upperLuma * 1.02 + 0.015);
                  baseLid *= min(1.0, maxSafeLuma / baseLuma);
                  // Stage 5 C5 ([C4-GFX-03] Gus warm matte stop-motion eyelids FIX): gently temper excess reddish-pink skin saturation
                  // on closed pig/warm-skin eyelids so they read as tactile matte stop-motion clay matching Cleo's natural fur lids!
                  float pinkExcess = smoothstep(0.06, 0.22, baseLid.r - baseLid.g * 1.05);
                  vec3 matteClayTone = vec3(baseLuma * 1.04, baseLuma * 0.96, baseLuma * 0.88);
                  baseLid = mix(baseLid, matteClayTone, pinkExcess * 0.38);
                }
                // Tactile Laika clay/fur micro-grain (~11% subtle hand-sculpted texture) + softer matte 3D dome shading (zero glossy hotspot!)
                float microGrain = sin(srcUv.x * 520.0 + sin(srcUv.y * 340.0) * 1.7) * cos(srcUv.y * 480.0 - srcUv.x * 210.0);
                float grainMod = 1.0 + microGrain * 0.060;
                float dome = sqrt(max(0.0, 1.0 - clamp(d.x * d.x * 0.52 + (d.y - 0.24) * (d.y - 0.24) * 0.48, 0.0, 1.0)));
                float lidShade3D = 0.72 + 0.20 * dome;
                float crease = 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.20, abs(d.y - (0.36 + curveU * 0.18))));
                vec3 shadedLid = clamp(baseLid * lidShade3D * crease * grainMod, 0.0, 1.0);
                float lashDist = abs(d.y - lidLineY);
                float lashWidth = 1.0 - smoothstep(0.72, 1.04, abs(d.x));
                float lashAlpha = (1.0 - smoothstep(0.0, 0.14, lashDist))
                                * 0.78 * lashWidth * smoothstep(0.08, 0.26, upperClose);
                shadedLid = mix(shadedLid, baseLid * 0.18, lashAlpha);
                straightSrgb = mix(straightSrgb, shadedLid, lidMask);
              }
            }
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
          {
            vec2 sbAct = vV3SlotUv.zw;
            float slotUWidthAct = max(0.0001, sbAct.y - sbAct.x);
            vec2 liveSampleUv = vMapUv;
            int actSlotIdx = int(floor(vV3SlotUv.z * max(1.0, uV3BatchSlotCount) + 0.25));
            vec4 actEyeL = vec4(0.0);
            vec4 actEyeR = vec4(0.0);
            vec4 actEyeMot = vec4(0.0);
            vec4 actHead = vec4(0.0);
            vec4 actMood = vec4(0.0);
            if (uV3IsGripLayer < 0.5) {
              fetchV3SlotActing(actSlotIdx, actEyeL, actEyeR, actEyeMot, actHead, actMood);
              // Stage 5 2.5D Depth-Parallax Head Turn (uses baked uV3NdMap depth channel: snouts/beaks/trunks parallax-shift naturally!)
              float headBotV = abs(actHead.w) > 0.05 ? abs(actHead.w) : 0.46;
              float pHeadMask = 1.0 - smoothstep(headBotV - 0.08, headBotV + 0.05, vV3SlotUv.y);
              if (pHeadMask > 0.01 && (abs(actHead.x) > 0.004 || abs(actHead.y) > 0.004)) {
                vec3 ndP = texture2D(uV3NdMap, vMapUv).rgb;
                float hasNdP = smoothstep(0.02, 0.08, ndP.b);
                if (hasNdP > 0.1) {
                  float flipP = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
                  float relDepth = clamp(ndP.b - 0.34, -0.25, 0.65);
                  vec2 pShiftSrc = vec2(
                    clamp(-actHead.x * flipP * relDepth * 0.044, -0.0075, 0.0075),
                    clamp(-actHead.y * relDepth * 0.036, -0.0065, 0.0065)
                  ) * pHeadMask * hasNdP;
                  vec2 candUv = vec2(
                    clamp(vMapUv.x + pShiftSrc.x * slotUWidthAct, sbAct.x + 0.001, sbAct.y - 0.001),
                    clamp(vMapUv.y + pShiftSrc.y, 0.002, 0.998)
                  );
                  // Keep silhouette alpha strictly crisp: only apply depth-parallax strictly inside solid head interior!
                  vec4 baseAlphaChk = texture2D(map, vMapUv);
                  vec4 candChk = texture2D(map, candUv);
                  if (baseAlphaChk.a > 0.85 && candChk.a > 0.85) {
                    liveSampleUv = candUv;
                  }
                }
              }
            }
            vec4 sampledDiffuseColor = texture2D(map, liveSampleUv);
            diffuseColor *= sampledDiffuseColor;

            // 0. Un-premultiply RGBA8 premultiplied-mipmap sample + Stage 5 C4 bright silhouette anti-fringe (kills 1px white ear rim on Hank/Cleo!) + Live Eye-Gaze & Smooth Eyelid Blinks!
            vec3 straightSrgb = clamp(diffuseColor.rgb / max(diffuseColor.a, 0.004), 0.0, 1.0);
            if (diffuseColor.a > 0.02 && diffuseColor.a < 0.96) {
              float edgeMask = 1.0 - smoothstep(0.20, 0.96, diffuseColor.a);
              float edgeLuma = dot(straightSrgb, vec3(0.299, 0.587, 0.114));
              float brightFringe = smoothstep(0.34, 0.76, edgeLuma) * edgeMask;
              straightSrgb *= (1.0 - brightFringe * 0.72);
              diffuseColor.a *= (1.0 - brightFringe * 0.52);
            }
            if (uV3IsGripLayer < 0.5 && diffuseColor.a > 0.65 && actEyeL.z > 0.004) {
              vec2 srcUvLive = vec2(
                clamp((liveSampleUv.x - sbAct.x) / slotUWidthAct, 0.0, 1.0),
                clamp(1.0 - liveSampleUv.y, 0.0, 1.0)
              );
              float flipEye = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
              vec2 baseGaze = vec2(actEyeMot.x * flipEye, actEyeMot.y);
              float isSplitChameleon = actHead.w < -0.05 ? 1.0 : 0.0;
              vec2 gazeL = baseGaze;
              vec2 gazeR = isSplitChameleon > 0.5
                ? vec2(clamp(baseGaze.x * -0.45, -0.75, 0.75), clamp(baseGaze.y * 0.65, -0.75, 0.75))
                : baseGaze;
              float eyeMidU = 0.5 * (actEyeL.x + actEyeR.x);
              float lidShade = actHead.z > 0.2 ? actHead.z : 0.92;
              evalV3LivingEye(srcUvLive, sbAct, eyeMidU, actEyeL, gazeL, actEyeMot.z, actEyeMot.w, lidShade, actMood.z, actMood.w, map, straightSrgb);
              evalV3LivingEye(srcUvLive, sbAct, eyeMidU, actEyeR, gazeR, actEyeMot.z, actEyeMot.w, lidShade, actMood.z, actMood.w, map, straightSrgb);
            }
            vec3 srgbLow = straightSrgb / 12.92;
            vec3 srgbHigh = pow((straightSrgb + vec3(0.055)) / 1.055, vec3(2.4));
            vec3 rawLin = mix(srgbLow, srgbHigh, step(vec3(0.04045), straightSrgb));
            // [PROD-P0-CHAR-SHADOW] Shadow-preserving Laika 3-point fill curve: NEVER crush dark character crevices/mouths/denim/fur with pow(>1.0)!
            // Lifts ONLY deep shadows (< 0.24 linear) gently out of ACESFilmic's black toe while preserving crisp midtones & dark pupil cores across all 10 cast & 6 venues.
            float rawLinLuma0 = dot(rawLin, vec3(0.2126, 0.7152, 0.0722));
            float shadowLiftMask = 1.0 - smoothstep(0.015, 0.24, rawLinLuma0);
            vec3 liftedLin = mix(rawLin, pow(max(rawLin, vec3(0.0008)), vec3(0.86)), shadowLiftMask * 0.72);
            float rawLinLuma = dot(liftedLin, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = clamp(mix(vec3(rawLinLuma), liftedLin, 1.04), vec3(0.0), vec3(1.0));

            // 1. Physical Under-Table Overhang Shadow: darkens laps, thighs & knees tucked beneath the Y=0 tabletop slab!
            float dropBelowTable = max(0.0, -vV3WorldPos.y);
            float underYMask = 1.0 - smoothstep(-0.125, 0.035, vV3WorldPos.y);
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
                      ? vec2(-0.320, -0.220)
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
              tblDist = length(tableProj) - 0.54;
            } else if (isConservM > 0.5) {
              tblDist = length(tableProj) - 0.50;
            } else if (isVelvetM > 0.5) {
              tblDist = length(tableProj / vec2(0.52, 0.43)) * 0.47 - 0.47;
            } else {
              vec2 qTbl = abs(tableProj) - vec2(0.54, 0.44);
              tblDist = length(max(qTbl, 0.0)) + min(max(qTbl.x, qTbl.y), 0.0);
            }
            float inTableCanopy = 1.0 - smoothstep(-0.08, 0.34, tblDist);
            float depthFade = mix(1.0, 0.82, smoothstep(0.18, 0.62, dropBelowTable));
            float shadStr = uV3IsPark > 0.5
              ? 0.24
              : (isKitchenM > 0.5
                  ? 0.20
                  : (isAquariumM > 0.5
                      ? 0.22
                      : (isConservM > 0.5
                          ? 0.22
                          : (isPullmanM > 0.5 ? 0.24 : (isVelvetM > 0.5 ? 0.22 : 0.20)))));
            float underTableShadow = 1.0 - underYMask * inTableCanopy * depthFade * shadStr;
            // [BUG-RM1-07B / PROD-P0-CHAR-SHADOW] Grounded lower-body ambient depth without crushing jeans/legs/denim into dead charcoal!
            float lowerBodyDepth = mix(0.89, 1.0, smoothstep(-0.56, 0.04, vV3WorldPos.y));
            vec3 shadowTint = isKitchenM > 0.5
              ? mix(vec3(0.88, 0.84, 0.78), vec3(1.0), underTableShadow)
              : (isAquariumM > 0.5
                  ? mix(vec3(0.72, 0.84, 0.92), vec3(1.0), underTableShadow)
                  : (isConservM > 0.5
                      ? mix(vec3(0.86, 0.78, 0.72), vec3(1.0), underTableShadow)
                      : (isPullmanM > 0.5
                          ? mix(vec3(0.76, 0.82, 0.92), vec3(1.0), underTableShadow)
                          : (isVelvetM > 0.5
                              ? mix(vec3(0.78, 0.84, 0.82), vec3(1.0), underTableShadow)
                              : mix(vec3(0.82, 0.86, 0.94), vec3(1.0), underTableShadow)))));
            diffuseColor.rgb *= underTableShadow * lowerBodyDepth * mix(vec3(1.0), shadowTint, 0.34);

            // 2. Boot / Floor-Contact Grounding AO + Tight 3mm Tabletop Paw/Elbow Contact AO (01b Hector & 02b Gus!)
            float bootAo = mix(0.72, 1.0, smoothstep(-0.74, -0.46, vV3WorldPos.y));
            float tableRimContactAo = 1.0 - (1.0 - smoothstep(-0.008, 0.038, vV3WorldPos.y)) * smoothstep(-0.044, 0.008, vV3WorldPos.y) * 0.24 * (1.0 - uV3StudioBroadcast * 0.65);
            diffuseColor.rgb *= bootAo * tableRimContactAo;

            // 3. Held-Card Chest Contact Shadow (crisp grounded drop shadow cast by held card fan onto denim/cardigan!)
            if (uV3IsGripLayer < 0.5) {
              vec2 dGrip = (vV3SlotUv.xy - (vV3GripMeta + vec2(0.0, -0.048))) / vec2(0.155, 0.110);
              float cardChestShad = exp(-dot(dGrip, dGrip) * 1.45) * (1.0 - smoothstep(-0.045, 0.025, vV3SlotUv.y - vV3GripMeta.y));
              diffuseColor.rgb *= 1.0 - cardChestShad * 0.34;
              // 4. Table-Cam Overhead Pitch Feather: snap-hide Layer-3 grip cap immediately above 0.08 & fade bust cleanly
              //    by uV3OverheadFeather >= 0.36 so ZERO semi-transparent 4-paw ghosts ever survive!
              if (uV3OverheadFeather > 0.005) {
                float upperTorsoMask = smoothstep(0.06, 0.24, vV3WorldPos.y);
                float fullBustFade = smoothstep(0.12, 0.36, uV3OverheadFeather);
                float fadeMask = max(uV3OverheadFeather * upperTorsoMask, fullBustFade);
                diffuseColor.a *= 1.0 - fadeMask;
              }
            } else if (uV3OverheadFeather > 0.08) {
              // Immediately vanish Layer-3 gripping paw cap whenever overhead feather engages (kills double-paw ghosts!)
              diffuseColor.a = 0.0;
            }
          }
          #endif`,
        )
        .replace(
          '#include <tonemapping_fragment>',
          `{
            // Linear HDR scene-integrated lighting right BEFORE ACESFilmic tone mapping!
            vec3 v3BaseN = normalize(vV3WorldNormal);
            vec3 v3MacroN = v3BaseN;
            vec3 v3N = v3BaseN;
            vec3 v3V = normalize(cameraPosition - vV3WorldPos);
            float aboveTable = smoothstep(-0.12, 0.10, vV3WorldPos.y);
            // Strict solid-interior alpha clamp: NEVER illuminate semi-transparent 0.05..0.60 rembg fringe pixels into a glowing halo box!
            float solidAlphaMask = smoothstep(0.65, 0.92, diffuseColor.a);
            float baseLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            // Protect facial eye sockets from high-contrast sclera/lash Sobel normal spikes & rim blowouts ([S21-DEFECT-01]!)
            float faceEyeSafe = smoothstep(0.13, 0.19, vV3SlotUv.y) * (1.0 - smoothstep(0.32, 0.40, vV3SlotUv.y)) * (1.0 - smoothstep(0.17, 0.30, abs(vV3SlotUv.x - 0.5))) * aboveTable;
            // Real-time Baked North Star Normal+Depth Relighting (RGB = [nx, ny, depth]) + slot-clamped Sobel micro-relief!
            float furMicroDetail = 0.0;
            float ndDepth = 0.52;
            float hasBakedNd = 0.0;
            #ifdef USE_MAP
            if (solidAlphaMask > 0.25) {
              vec2 sb = vV3SlotUv.zw;
              float flipSign = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
              vec3 v3Right = normalize(cross(vec3(0.0, 1.0, 0.0), v3BaseN) + vec3(0.0001, 0.0, 0.0));
              vec3 v3Up = normalize(cross(v3BaseN, v3Right));

              // Sample lazy-streamed full-range baked Normal+Depth atlas on bust layer; keep Sobel fur micro-relief active on BOTH bust & grip layers ([RC1-P0-GFX-01]!)
              vec3 ndSample = uV3IsGripLayer < 0.5 ? texture2D(uV3NdMap, vMapUv).rgb : vec3(0.5, 0.5, 0.0);
              hasBakedNd = uV3IsGripLayer < 0.5 ? smoothstep(0.02, 0.08, ndSample.b) : 0.0;
              ndDepth = mix(0.52, ndSample.b, hasBakedNd);
              vec2 ndXy = (ndSample.rg * 2.0 - 1.0) * vec2(flipSign, 1.0);

              vec2 stp = uV3TexelStep * 1.45;
              vec2 uvL = vec2(clamp(vMapUv.x - stp.x, sb.x + 0.0008, sb.y - 0.0008), vMapUv.y);
              vec2 uvR = vec2(clamp(vMapUv.x + stp.x, sb.x + 0.0008, sb.y - 0.0008), vMapUv.y);
              vec2 uvD = vec2(vMapUv.x, clamp(vMapUv.y - stp.y, 0.002, 0.998));
              vec2 uvU = vec2(vMapUv.x, clamp(vMapUv.y + stp.y, 0.002, 0.998));
              vec4 tL = texture2D(map, uvL);
              vec4 tR = texture2D(map, uvR);
              vec4 tD = texture2D(map, uvD);
              vec4 tU = texture2D(map, uvU);
              float edgeSafe = smoothstep(0.82, 0.96, min(min(tL.a, tR.a), min(tD.a, tU.a)));
              float lL = dot(tL.rgb / max(tL.a, 0.01), vec3(0.299, 0.587, 0.114));
              float lR = dot(tR.rgb / max(tR.a, 0.01), vec3(0.299, 0.587, 0.114));
              float lD = dot(tD.rgb / max(tD.a, 0.01), vec3(0.299, 0.587, 0.114));
              float lU = dot(tU.rgb / max(tU.a, 0.01), vec3(0.299, 0.587, 0.114));
              float gx = clamp((lL - lR) * 2.4 * flipSign, -0.58, 0.58);
              float gy = clamp((lD - lU) * 2.4, -0.58, 0.58);
              furMicroDetail = clamp(length(vec2(gx, gy)) * 1.4, 0.0, 1.0) * edgeSafe;
              // Stage 3 (#1): Removed synthetic 4-tap Sobel unsharp filter ('crispBoost') — native 1024px sculpted hero plates
              // render crisp fur/skin/denim directly without artificial wormy edge halos!
              // Smooth macro 3D form normal drives Fresnel rims (ZERO jagged eyeball/lash rim scars!)
              float eyeDamp = 1.0 - faceEyeSafe * 0.78;
              vec3 macroPerturb = (v3Right * ndXy.x + v3Up * ndXy.y) * (0.28 * hasBakedNd * solidAlphaMask * eyeDamp);
              v3MacroN = normalize(v3BaseN + macroPerturb);
              // Blend sculpted macro 3D form normals (baked ND) + micro fur/denim relief!
              vec3 bakedPerturb = (v3Right * ndXy.x + v3Up * ndXy.y) * (0.56 * hasBakedNd * solidAlphaMask * eyeDamp);
              vec3 microPerturb = (v3Right * gx + v3Up * gy) * (mix(0.46, 0.24, hasBakedNd) * edgeSafe * solidAlphaMask * (1.0 - faceEyeSafe * 0.88));
              v3N = normalize(v3BaseN + bakedPerturb + microPerturb);
            }
            #endif
            // Stage 6 Gold Master (Producer Rocco PiP white-hair glow FIX):
            // 1. Damp flat-quad oblique Fresnel (quadFaceDot = abs(dot(v3BaseN, v3V))) so side-seat 3/4 plates NEVER explode fresnel3d -> 0.85!
            // 2. Damp alpha-edge wrap & Studio Broadcast hair rim inside PiP/Monitors & lock scatter to hair albedo (furRimAlbedoGate)!
            float quadFaceDot = abs(dot(v3BaseN, v3V));
            float obliqueDamp = smoothstep(0.32, 0.84, quadFaceDot);
            float furRimAlbedoGate = smoothstep(0.03, 0.22, baseLuma);
            float edgeWrapPipDamp = mix(0.66, 0.14, uV3StudioBroadcast) * obliqueDamp;
            float ndotv = clamp(dot(v3MacroN, v3V), 0.0, 1.0);
            float fresnel3d = pow(1.0 - ndotv, 2.25) * obliqueDamp * mix(1.0, 0.30, uV3StudioBroadcast);
            float furCrownZone = 1.0 - smoothstep(0.12, 0.30, vV3SlotUv.y);
            float upperBodyZone = 1.0 - smoothstep(0.40, 0.72, vV3SlotUv.y);
            float nearTableZone = smoothstep(-0.04, 0.06, vV3WorldPos.y) * (1.0 - smoothstep(0.10, 0.44, vV3WorldPos.y));
            float isKitchenM = step(1.5, uV3WorldMode) * (1.0 - step(2.5, uV3WorldMode));
            float isAquariumM = step(2.5, uV3WorldMode) * (1.0 - step(3.5, uV3WorldMode));
            float isConservM = step(3.5, uV3WorldMode) * (1.0 - step(4.5, uV3WorldMode));
            float isPullmanM = step(4.5, uV3WorldMode) * (1.0 - step(5.5, uV3WorldMode));
            float isVelvetM = step(5.5, uV3WorldMode);

            // Stage 13 [BUG-TESTER-45 / PROPOSAL-TESTER-30]: True 3-Point Dimensional Body-Volume Core Shadow & Chair-Cavity AO
            // (kills flat frontal cardboard brightness, chalky RGB 60 milky-black fog on Cleo, AND radioactive neon-orange Gus!)
            float venueKeySideX = isKitchenM > 0.5 || isConservM > 0.5 ? -1.0 : 1.0;
            vec3 practicalKeyDir = normalize(vec3(0.76 * venueKeySideX, 0.44, 0.46));
            // Analytic 3D ellipsoidal body normal combined with baked ND + Sobel fur relief gives smooth sculptural cheek/chest/arm wrap
            float ellipNx = (vV3SlotUv.x - 0.5) * 1.65;
            float ellipNy = (0.42 - vV3SlotUv.y) * 1.05;
            float ellipNz = sqrt(max(0.14, 1.0 - min(0.86, ellipNx * ellipNx + ellipNy * ellipNy)));
            vec3 ellipWorldN = normalize(vec3(ellipNx, ellipNy, ellipNz));
            vec3 sculptN = normalize(mix(v3N, ellipWorldN, 0.46));
            float keyWrap01 = smoothstep(-0.42, 0.78, dot(sculptN, practicalKeyDir));
            // Seated chair-cavity & outer-torso grounding AO (26% deeper around lower hips/elbows nestled inside the chair back!)
            float chairBackCavity = smoothstep(0.46, 0.94, vV3SlotUv.y) * (0.38 + 0.62 * smoothstep(0.14, 0.44, abs(vV3SlotUv.x - 0.5)));
            float underChinAo = smoothstep(0.34, 0.44, vV3SlotUv.y) * (1.0 - smoothstep(0.46, 0.58, vV3SlotUv.y)) * (1.0 - smoothstep(0.08, 0.22, abs(vV3SlotUv.x - 0.5))) * 0.14;
            float chairCavityAo = 1.0 - clamp(chairBackCavity * 0.26 + underChinAo, 0.0, 0.32) * mix(1.0, 0.55, uV3StudioBroadcast);

            if (uV3IsPark > 0.5) {
              // PARK BENCH (Realistic 3-Point Golden-Hour Daylight: 0.68x garden shadow -> 1.18x warm sunlit key + golden-hour rim >= 11% warmGlow!)
              vec3 sunKeyWrap = normalize(vec3(0.84, 0.58, 0.36));
              float sunSide = mix(keyWrap01, smoothstep(-0.38, 0.76, dot(v3N, sunKeyWrap)), 0.58);
              float westSeatMask = 1.0 - smoothstep(-0.58, -0.22, vV3WorldPos.x);
              float northSeatMask = 1.0 - smoothstep(0.18, 0.48, abs(vV3WorldPos.x));
              float westSunBonus = westSeatMask * smoothstep(0.05, 0.65, v3N.x) * aboveTable;
              vec3 dirColorGrade = mix(vec3(0.68, 0.72, 0.80), vec3(1.18, 1.10, 0.94), clamp(sunSide + westSunBonus * 0.14 + northSeatMask * 0.06, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(0.90, 0.92, 0.95), dirColorGrade, 0.80 + 0.20 * aboveTable) * chairCavityAo;

              float sunWrap = smoothstep(-0.22, 0.85, dot(v3N, sunKeyWrap));
              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && vV3SlotUv.y < 0.74) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uSunDir = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
                vec2 sunTapA = vec2(clamp(vMapUv.x + uSunDir * uV3TexelStep.x * 3.5, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + uV3TexelStep.y * 3.5));
                vec2 sunTapB = vec2(clamp(vMapUv.x + uSunDir * uV3TexelStep.x * 7.5, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + uV3TexelStep.y * 7.5));
                float aEdge = 1.0 - clamp(texture2D(map, sunTapA).a * 0.56 + texture2D(map, sunTapB).a * 0.44, 0.0, 1.0);
                float upperSil = 1.0 - smoothstep(0.44, 0.74, vV3SlotUv.y);
                softEdgeWrap = smoothstep(0.18, 0.88, aEdge) * solidAlphaMask * upperSil * edgeWrapPipDamp;
              }
              #endif
              float rimMask = clamp(fresnel3d * 0.54 * (0.28 + 0.72 * upperBodyZone) + softEdgeWrap * 0.58, 0.0, 1.0)
                            * (0.42 + 0.58 * sunWrap)
                            * aboveTable * solidAlphaMask;
              vec3 furScatterTint = diffuseColor.rgb * vec3(1.24, 1.10, 0.82) + vec3(0.042, 0.030, 0.012) * softEdgeWrap * furRimAlbedoGate;
              vec3 warmRim = mix(vec3(1.18, 0.94, 0.56), uV3RimColor, 0.48) * furScatterTint * rimMask * (0.72 + northSeatMask * 0.14);
              vec3 bounceAdd = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.14 * (1.0 - uV3StudioBroadcast * 0.8);
              float topSunKiss = smoothstep(0.06, 0.48, vV3WorldPos.y) * max(0.0, sunWrap - 0.12);
              vec3 sunKissAdd = vec3(1.16, 0.94, 0.58) * diffuseColor.rgb * topSunKiss * 0.24;
              float parkEarThin = (1.0 - smoothstep(0.16, 0.44, ndDepth)) * (1.0 - smoothstep(0.24, 0.42, vV3SlotUv.y)) * smoothstep(0.14, 0.36, abs(vV3SlotUv.x - 0.5)) * hasBakedNd;
              vec3 parkEarSss = vec3(1.32, 0.66, 0.34) * (diffuseColor.rgb + vec3(0.055, 0.026, 0.010) * furRimAlbedoGate) * parkEarThin * (0.45 + 0.55 * sunWrap) * 0.44;
              float parkEyeBand = smoothstep(0.14, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.36, 0.46, vV3SlotUv.y)) * (1.0 - smoothstep(0.22, 0.36, abs(vV3SlotUv.x - 0.5))) * aboveTable;
              float parkEyeSpec = pow(max(0.0, dot(v3N, normalize(sunKeyWrap + v3V))), 34.0) * smoothstep(0.22, 0.58, baseLuma) * parkEyeBand * 0.38;
              gl_FragColor.rgb += (warmRim + bounceAdd + sunKissAdd + parkEarSss + vec3(1.0, 0.97, 0.90) * parkEyeSpec) * solidAlphaMask;
            } else if (isKitchenM > 0.5) {
              // GRANDMA'S MORNING KITCHEN (Realistic 3-Point Left Window Daylight: 0.62x shadow wrap -> 1.15x warm morning key!)
              vec3 kitchenSunWrap = normalize(vec3(-0.76, 0.58, 0.38));
              float sunSide = mix(keyWrap01, smoothstep(-0.38, 0.76, dot(v3N, kitchenSunWrap)), 0.58);
              float eastSeatMask = smoothstep(0.22, 0.58, vV3WorldPos.x);
              float eastWindowBonus = eastSeatMask * smoothstep(0.05, 0.65, -v3N.x) * aboveTable;
              vec3 kitchenGrade = mix(vec3(0.62, 0.65, 0.70), vec3(1.15, 1.09, 0.95), clamp(sunSide + eastWindowBonus * 0.14, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(0.90, 0.92, 0.94), kitchenGrade, 0.84 + 0.16 * aboveTable) * chairCavityAo;

              float sunWrap = smoothstep(-0.20, 0.85, dot(v3N, kitchenSunWrap));
              float leftSideMask = (1.0 - smoothstep(0.22, 0.58, vV3SlotUv.x)) * (0.35 + 0.65 * upperBodyZone);
              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uLeftDir = dFdx(vMapUv.x) >= 0.0 ? -1.0 : 1.0;
                vec2 sunTapA = vec2(clamp(vMapUv.x + uLeftDir * 0.0022, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 sunTapB = vec2(clamp(vMapUv.x + uLeftDir * 0.0046, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0042));
                float aEdge = 1.0 - clamp(texture2D(map, sunTapA).a * 0.52 + texture2D(map, sunTapB).a * 0.48, 0.0, 1.0);
                softEdgeWrap = smoothstep(0.26, 0.90, aEdge) * solidAlphaMask * (0.35 + 0.65 * max(furCrownZone, leftSideMask)) * edgeWrapPipDamp;
              }
              #endif
              float rimMask = clamp(fresnel3d * 0.40 * leftSideMask + softEdgeWrap * 0.42, 0.0, 1.0)
                            * (0.40 + 0.60 * sunWrap)
                            * aboveTable * solidAlphaMask;
              vec3 windowDaylightRim = vec3(1.10, 0.97, 0.74);
              vec3 furScatter = diffuseColor.rgb * vec3(1.10, 1.04, 0.90) + vec3(0.018, 0.014, 0.008) * furRimAlbedoGate;
              vec3 morningRim = windowDaylightRim * furScatter * rimMask * 0.36;
              vec3 sageLinenBounce = mix(uV3BounceColor, vec3(0.86, 0.84, 0.74), 0.58) * diffuseColor.rgb * nearTableZone * 0.14;
              float kitEarThin = (1.0 - smoothstep(0.16, 0.44, ndDepth)) * (1.0 - smoothstep(0.24, 0.42, vV3SlotUv.y)) * smoothstep(0.14, 0.36, abs(vV3SlotUv.x - 0.5)) * hasBakedNd;
              vec3 kitEarSss = vec3(1.28, 0.62, 0.32) * (diffuseColor.rgb + vec3(0.052, 0.022, 0.010)) * kitEarThin * (0.45 + 0.55 * sunWrap) * 0.34;
              float kitEyeBand = smoothstep(0.15, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.35, 0.45, vV3SlotUv.y)) * (1.0 - smoothstep(0.20, 0.34, abs(vV3SlotUv.x - 0.5))) * aboveTable;
              float kitEyeSpec = pow(max(0.0, dot(v3N, normalize(kitchenSunWrap + v3V))), 36.0) * smoothstep(0.22, 0.62, baseLuma) * kitEyeBand * 0.32;
              gl_FragColor.rgb += (morningRim + sageLinenBounce + kitEarSss + vec3(1.0, 0.97, 0.88) * kitEyeSpec) * solidAlphaMask;
            } else if (isAquariumM > 0.5) {
              // STAGE 13 02b NAUTILUS SHIP CABIN (Warm 2850K Bulkhead Lantern Key 1.18x vs Deep Warm-Charcoal Shadow 0.56x — ZERO cyan wash & ZERO neon-orange Gus!):
              vec3 lanternRightDir = normalize(vec3(0.82, 0.36, 0.44));
              vec3 tankLeftBackDir = normalize(vec3(-0.84, 0.36, -0.40));
              float lanternSide = mix(keyWrap01, smoothstep(-0.36, 0.76, dot(v3N, lanternRightDir)), 0.56);
              float tankLeftSide = smoothstep(-0.18, 0.82, dot(v3N, tankLeftBackDir));
              // Warm charcoal-umber core shadow (NEVER cyan 0.75,0.85,0.95!) -> natural warm tungsten key (1.18, 1.05, 0.88)
              vec3 shadowWarmCabin = vec3(0.66, 0.64, 0.65);
              vec3 keyWarm = vec3(1.20, 1.07, 0.90);
              vec3 galleryGrade = mix(shadowWarmCabin, keyWarm, lanternSide);
              float railContactAo = 1.0 - (1.0 - smoothstep(0.0, 0.058, abs(vV3WorldPos.y - 0.004))) * 0.18 * (1.0 - uV3IsGripLayer * 0.55) * (1.0 - uV3StudioBroadcast * 0.85);
              gl_FragColor.rgb *= mix(vec3(0.90, 0.88, 0.86), galleryGrade, 0.82 + 0.18 * aboveTable) * railContactAo * chairCavityAo;

              // Subtle directional warm lantern sheen on right cheek/sleeve ONLY (zero milky darkFurLift front flood!)
              float skinHighlightDamp = 1.0 - smoothstep(0.32, 0.64, baseLuma);
              vec3 aquaWarmKey = vec3(1.12, 0.96, 0.78) * diffuseColor.rgb * (0.07 * lanternSide * lanternSide * skinHighlightDamp) * aboveTable;

              // Grazing 2700K bulkhead lantern amber rim on viewer-right ear/cheek/shoulder
              float warmFurRimDamp = 1.0 - smoothstep(0.28, 0.58, baseLuma) * 0.62;
              float rightLanternRim = pow(1.0 - ndotv, 1.95) * obliqueDamp * mix(1.0, 0.30, uV3StudioBroadcast) * smoothstep(-0.10, 0.68, dot(v3MacroN, lanternRightDir)) * aboveTable * solidAlphaMask * (1.0 - faceEyeSafe * 0.92);
              vec3 warmBulkheadRim = vec3(1.18, 0.84, 0.44) * (diffuseColor.rgb * 1.04 + vec3(0.022, 0.011, 0.004) * furRimAlbedoGate) * rightLanternRim * 0.44 * warmFurRimDamp;

              // Razor-thin outer-silhouette-only ocean glass rim on viewer-left edge (0% spill onto face/chest/monitors!)
              float opticalWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && vV3SlotUv.y < 0.72) {
                vec2 sb = vV3SlotUv.zw;
                vec2 r1 = uV3TexelStep * 2.6;
                float aInner = min(
                  min(texture2D(map, vec2(clamp(vMapUv.x - r1.x, sb.x, sb.y), vMapUv.y)).a,
                      texture2D(map, vec2(clamp(vMapUv.x + r1.x, sb.x, sb.y), vMapUv.y)).a),
                  texture2D(map, vec2(vMapUv.x, min(0.996, vMapUv.y + r1.y))).a
                );
                float upperSilhouette = 1.0 - smoothstep(0.42, 0.72, vV3SlotUv.y);
                opticalWrap = (1.0 - clamp(aInner, 0.0, 1.0)) * upperSilhouette * edgeWrapPipDamp;
              }
              #endif
              float backRimMask = clamp(opticalWrap * 0.68, 0.0, 1.0)
                                * tankLeftSide * (1.0 - smoothstep(0.32, 0.54, vV3SlotUv.x))
                                * aboveTable * solidAlphaMask * (1.0 - faceEyeSafe * 0.95);
              vec3 aquaRim = vec3(0.26, 0.74, 0.88) * (diffuseColor.rgb * 0.92 + vec3(0.012, 0.028, 0.036) * furRimAlbedoGate) * backRimMask * mix(0.34, 0.10, uV3StudioBroadcast);
              // Translucent warm coral-pink ear subsurface scattering (02b backlit pink ears!)
              float earThinMask = (1.0 - smoothstep(0.14, 0.46, ndDepth)) * (1.0 - smoothstep(0.24, 0.42, vV3SlotUv.y)) * smoothstep(0.14, 0.34, abs(vV3SlotUv.x - 0.5)) * hasBakedNd;
              float warmEarTone = smoothstep(0.02, 0.12, diffuseColor.r - diffuseColor.b * 0.55);
              vec3 earSss = vec3(1.28, 0.54, 0.30) * (diffuseColor.rgb + vec3(0.055, 0.020, 0.010)) * earThinMask * (0.42 + 0.58 * warmEarTone) * (0.45 + 0.55 * lanternSide) * 0.42 * warmFurRimDamp;
              float eyeBandMask = smoothstep(0.16, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.35, 0.43, vV3SlotUv.y)) * (1.0 - smoothstep(0.20, 0.34, abs(vV3SlotUv.x - 0.5))) * aboveTable;
              vec3 halfEye = normalize(lanternRightDir + v3V);
              float eyeSpec = pow(max(0.0, dot(v3N, halfEye)), 64.0) * smoothstep(0.36, 0.78, baseLuma) * eyeBandMask * 0.26;
              vec3 warmOakBounce = vec3(0.76, 0.52, 0.30) * diffuseColor.rgb * nearTableZone * 0.08 * (1.0 - uV3StudioBroadcast);
              gl_FragColor.rgb += (aquaWarmKey + warmBulkheadRim + aquaRim + earSss + vec3(1.0, 0.96, 0.86) * eyeSpec + warmOakBounce) * solidAlphaMask;
            } else if (isConservM > 0.5) {
              // RAINY TWILIGHT CONSERVATORY HEARTH (Warm Left Hearth Fire Key 1.16x vs Cool Twilight Shadow 0.58x!):
              vec3 gardenSunDir = normalize(vec3(0.84, 0.56, 0.28));
              vec3 hearthFireDir = normalize(vec3(-0.84, 0.38, 0.34));
              float gardenSide = smoothstep(-0.34, 0.78, dot(v3N, gardenSunDir));
              float hearthSide = mix(keyWrap01, smoothstep(-0.34, 0.80, dot(v3N, hearthFireDir)), 0.58);
              float westHearthProximity = 1.0 - smoothstep(-0.62, 0.28, vV3WorldPos.x);
              float hearthFlicker = 0.84 + 0.10 * sin(uV3Time * 7.8 + vV3WorldPos.y * 2.5) + 0.06 * cos(uV3Time * 12.6 + 0.7);
              vec3 conservGrade = mix(vec3(0.58, 0.60, 0.68), vec3(1.16, 1.00, 0.84), clamp(hearthSide + westHearthProximity * 0.12, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(0.88, 0.88, 0.90), conservGrade, 0.84 + 0.16 * aboveTable) * chairCavityAo;

              float softEdgeWrap = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                vec2 tapL = vec2(clamp(vMapUv.x - 0.0011, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0019));
                vec2 tapR = vec2(clamp(vMapUv.x + 0.0011, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0019));
                float aEdge = 1.0 - clamp(min(texture2D(map, tapL).a, texture2D(map, tapR).a), 0.0, 1.0);
                softEdgeWrap = smoothstep(0.28, 0.92, aEdge) * solidAlphaMask * furCrownZone * edgeWrapPipDamp;
              }
              #endif
              float rightSunRim = clamp(fresnel3d * 0.40 * (0.28 + 0.72 * upperBodyZone) + softEdgeWrap * 0.24, 0.0, 1.0)
                                * (0.40 + 0.60 * gardenSide) * aboveTable * solidAlphaMask;
              float leftFireRim = clamp(fresnel3d * 0.44 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrap * 0.22, 0.0, 1.0)
                                * (0.35 + 0.65 * hearthSide) * aboveTable * solidAlphaMask;
              vec3 furWarmScatter = diffuseColor.rgb * vec3(1.14, 1.00, 0.78) + vec3(0.016, 0.010, 0.004) * furRimAlbedoGate;
              vec3 furCoolScatter = diffuseColor.rgb * vec3(0.92, 1.02, 1.12) + vec3(0.010, 0.016, 0.026) * softEdgeWrap * furRimAlbedoGate;
              vec3 gardenRimAdd = vec3(0.42, 0.64, 0.94) * furCoolScatter * rightSunRim * 0.34;
              vec3 hearthRimAdd = vec3(1.0, 0.56, 0.20) * furWarmScatter * leftFireRim * 0.38 * hearthFlicker;
              vec3 mahoganyBounce = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.14;
              float consEyeBand = smoothstep(0.15, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.35, 0.45, vV3SlotUv.y)) * (1.0 - smoothstep(0.20, 0.34, abs(vV3SlotUv.x - 0.5))) * aboveTable;
              float consEyeSpec = pow(max(0.0, dot(v3N, normalize(hearthFireDir + v3V))), 40.0) * smoothstep(0.24, 0.64, baseLuma) * consEyeBand * 0.32 * hearthFlicker;
              gl_FragColor.rgb += (gardenRimAdd + hearthRimAdd + mahoganyBounce + vec3(1.0, 0.76, 0.48) * consEyeSpec) * solidAlphaMask;
            } else if (isPullmanM > 0.5) {
              // RAINY ORIENT EXPRESS PULLMAN (Warm Right Brass Table-Lamp Key 1.20x vs Deep Dusk Core Shadow 0.56x — ZERO milky pullDarkToe fog!):
              vec3 toBrassLamp = vec3(0.264, 0.30, -0.296) - vV3WorldPos;
              vec3 lampKeyDir = normalize(mix(vec3(0.72, 0.46, 0.46), toBrassLamp, 0.68));
              vec3 windowFillDir = normalize(vec3(-0.78, 0.46, -0.44));
              float rightLampProximity = smoothstep(-0.26, 0.52, vV3WorldPos.x);
              float lampSide = mix(keyWrap01, max(rightLampProximity * 0.34, smoothstep(-0.38, 0.78, dot(v3N, lampKeyDir))), 0.58);
              float windowSide = smoothstep(-0.32, 0.76, dot(v3N, windowFillDir) + 0.28);
              float leftWindowProximity = 1.0 - smoothstep(-0.56, 0.28, vV3WorldPos.x);
              float isNorthCenterSeat = 1.0 - smoothstep(0.22, 0.46, abs(vV3WorldPos.x));
              float leftEarShoulderMask = (1.0 - smoothstep(0.14, 0.56, vV3SlotUv.x)) * (0.35 + 0.65 * upperBodyZone);
              float sigCycleP = fract(uV3Time / 7.4);
              float sigTP = clamp((sigCycleP - 0.06) / 0.32, 0.0, 1.0);
              float sigEnvP = sin(sigTP * 3.14159265);
              sigEnvP *= sigEnvP;
              float sigWorldX = mix(2.2, -2.2, sigTP) - (vV3WorldPos.y - 0.15) * 0.42;
              float passSignalSweep = exp(-pow((vV3WorldPos.x - sigWorldX) / 0.72, 2.0)) * sigEnvP;

              vec3 pullmanGrade = mix(
                vec3(0.66, 0.70, 0.78),
                vec3(1.22, 1.05, 0.82),
                clamp(lampSide + rightLampProximity * 0.14 - leftWindowProximity * 0.10 + passSignalSweep * 0.22, 0.0, 1.0)
              );
              gl_FragColor.rgb *= mix(vec3(0.90, 0.90, 0.92), pullmanGrade, 0.80 + 0.20 * aboveTable) * chairCavityAo;

              float softEdgeWrapRight = 0.0;
              float softEdgeWrapLeft = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uRightDir = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
                vec2 tapR = vec2(clamp(vMapUv.x + uRightDir * 0.0014, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 tapL = vec2(clamp(vMapUv.x - uRightDir * 0.0014, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                float aEdgeR = 1.0 - clamp(texture2D(map, tapR).a, 0.0, 1.0);
                float aEdgeL = 1.0 - clamp(texture2D(map, tapL).a, 0.0, 1.0);
                softEdgeWrapRight = smoothstep(0.24, 0.90, aEdgeR) * solidAlphaMask * furCrownZone * edgeWrapPipDamp;
                softEdgeWrapLeft = smoothstep(0.24, 0.90, aEdgeL) * solidAlphaMask * furCrownZone * edgeWrapPipDamp;
              }
              #endif

              // 1. Rich warm amber-gold brass lamp rim & cheek/shoulder grazing wrap from viewer's RIGHT (#FFBC64)
              float rightLampRim = clamp(fresnel3d * 0.58 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrapRight * 0.32, 0.0, 1.0)
                                 * (0.40 + 0.60 * lampSide) * (0.72 + 0.28 * rightLampProximity) * aboveTable * solidAlphaMask;
              vec3 brassWarmTint = vec3(1.0, 0.737, 0.392);
              vec3 furWarmScatter = diffuseColor.rgb * vec3(1.24, 1.07, 0.82) + vec3(0.072, 0.048, 0.018) * smoothstep(0.025, 0.20, baseLuma);
              // Pure-albedo cabin warm wrap & tabletop cognac-leather bounce uplight (ZERO constant 0.088 milky tan fog lifting dark blacks!)
              vec3 darkFurAlbedo = diffuseColor.rgb;
              float sideSeatFillMask = smoothstep(0.32, 0.62, abs(vV3WorldPos.x)) * aboveTable * solidAlphaMask;
              vec3 sideCabinFill = vec3(1.0, 0.80, 0.54) * darkFurAlbedo * (0.28 + 0.36 * max(0.0, v3N.y + 0.45)) * sideSeatFillMask * 0.36;
              vec3 eastLampWarmLift = brassWarmTint * darkFurAlbedo * (0.24 + 0.76 * rightLampProximity) * aboveTable * solidAlphaMask * 0.24;
              vec3 warmRim = brassWarmTint * furWarmScatter * rightLampRim * 0.64 + eastLampWarmLift + sideCabinFill;
              float lampGraze = smoothstep(0.10, 0.82, dot(v3N, lampKeyDir)) * aboveTable * solidAlphaMask;
              vec3 lampGrazingWrap = brassWarmTint * darkFurAlbedo * lampGraze * (0.32 + 0.14 * rightLampProximity);

              // 2. Unmistakable cool 6500K twilight alpine rainy-window rim (#68B0FF) along North's left ear/shoulder + diagonal passing-station amber wash!
              float leftWindowRim = clamp(
                fresnel3d * 0.72 * (0.34 + 0.66 * upperBodyZone) +
                softEdgeWrapLeft * (0.56 + 0.38 * isNorthCenterSeat * leftEarShoulderMask),
                0.0,
                1.0
              ) * (0.44 + 0.56 * windowSide) * (0.72 + 0.28 * leftWindowProximity) * aboveTable * solidAlphaMask;
              vec3 alpineBlue = vec3(0.408, 0.690, 1.0);
              vec3 windowRimTint = mix(alpineBlue, vec3(1.0, 0.76, 0.38), passSignalSweep * 0.78);
              vec3 northEarRimBoost = alpineBlue * (diffuseColor.rgb * 1.15 + vec3(0.02, 0.04, 0.07) * furRimAlbedoGate) * softEdgeWrapLeft * leftEarShoulderMask * isNorthCenterSeat * aboveTable * solidAlphaMask * 0.45;
              vec3 windowRim = windowRimTint * (diffuseColor.rgb * 1.04 + vec3(0.032, 0.055, 0.090) * softEdgeWrapLeft * furRimAlbedoGate) * leftWindowRim * (0.52 + passSignalSweep * 0.30) + northEarRimBoost;
              vec3 signalCheekWash = vec3(1.0, 0.74, 0.34) * (diffuseColor.rgb * 1.08) * passSignalSweep * (0.30 + 0.24 * upperBodyZone) * aboveTable * solidAlphaMask;
              vec3 windowShadowFill = alpineBlue * (diffuseColor.rgb * 0.48) * windowSide * (1.0 - lampSide * 0.60) * aboveTable * solidAlphaMask * 0.22 + signalCheekWash;

              // 3. Subtle warm wood-table bounce from below
              vec3 woodBounceTint = mix(uV3BounceColor, vec3(0.96, 0.66, 0.34), 0.45);
              vec3 woodBounce = woodBounceTint * diffuseColor.rgb * nearTableZone * solidAlphaMask * 0.24;

              gl_FragColor.rgb += (warmRim + lampGrazingWrap + windowRim + windowShadowFill + woodBounce) * solidAlphaMask;
            } else if (isVelvetM > 0.5) {
              // MIDNIGHT JAZZ & VELVET PARLOR (Pullman-Grade Dual Key/Rim Cinema Lighting!):
              // True 3D warm amber key from right crystal candle-lamp (+0.258, 0.24, -0.254) + cool indigo Manhattan skyline rim!
              vec3 toVelvetLamp = vec3(0.258, 0.24, -0.254) - vV3WorldPos;
              vec3 salonKeyDir = normalize(mix(vec3(0.66, 0.52, 0.48), toVelvetLamp, 0.68));
              vec3 harborBackDir = normalize(vec3(-0.34, 0.48, -0.82));
              float rightAmberProx = smoothstep(-0.24, 0.52, vV3WorldPos.x);
              float keySide = mix(keyWrap01, max(rightAmberProx * 0.30, smoothstep(-0.38, 0.78, dot(v3N, salonKeyDir))), 0.58);
              float harborBack = smoothstep(-0.30, 0.76, dot(v3N, harborBackDir) + 0.42);
              float candleFlicker = 0.86 + 0.08 * sin(uV3Time * 6.6) + 0.06 * cos(uV3Time * 11.2 + 0.5);
              vec3 salonGrade = mix(vec3(0.56, 0.58, 0.66), vec3(1.16, 1.04, 0.88), clamp(keySide + rightAmberProx * 0.10, 0.0, 1.0));
              gl_FragColor.rgb *= mix(vec3(0.88, 0.88, 0.92), salonGrade, (0.82 + 0.18 * aboveTable) * (1.0 - faceEyeSafe * 0.25)) * chairCavityAo;

              float softEdgeWrapR = 0.0;
              float softEdgeWrapL = 0.0;
              #ifdef USE_MAP
              if (uV3IsGripLayer < 0.5 && furCrownZone > 0.01) {
                vec2 slotBounds = vV3SlotUv.zw;
                float uRDirV = dFdx(vMapUv.x) >= 0.0 ? 1.0 : -1.0;
                vec2 tapR = vec2(clamp(vMapUv.x + uRDirV * 0.0013, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                vec2 tapL = vec2(clamp(vMapUv.x - uRDirV * 0.0013, slotBounds.x, slotBounds.y), min(0.996, vMapUv.y + 0.0020));
                softEdgeWrapR = smoothstep(0.26, 0.90, 1.0 - clamp(texture2D(map, tapR).a, 0.0, 1.0)) * solidAlphaMask * furCrownZone * edgeWrapPipDamp;
                softEdgeWrapL = smoothstep(0.26, 0.90, 1.0 - clamp(texture2D(map, tapL).a, 0.0, 1.0)) * solidAlphaMask * furCrownZone * edgeWrapPipDamp;
              }
              #endif
              float amberRimMask = clamp(fresnel3d * 0.48 * (0.30 + 0.70 * upperBodyZone) + softEdgeWrapR * 0.26, 0.0, 1.0)
                                 * (0.42 + 0.58 * keySide) * aboveTable * solidAlphaMask;
              float indigoRimMask = clamp(fresnel3d * 0.50 * (0.32 + 0.68 * upperBodyZone) + softEdgeWrapL * 0.28, 0.0, 1.0)
                                  * (0.46 + 0.54 * harborBack) * aboveTable * solidAlphaMask;
              vec3 amberKeyTint = vec3(1.0, 0.74, 0.38);
              vec3 indigoSkyTint = vec3(0.42, 0.62, 1.0);
              // Pure-albedo midnight jazz lighting (ZERO constant 0.072 grey lift washing out rich speakeasy shadows!)
              vec3 darkVelvetAlbedo = diffuseColor.rgb;
              vec3 amberKeyRim = amberKeyTint * (darkVelvetAlbedo * 1.14 + vec3(0.025, 0.016, 0.005) * softEdgeWrapR * furRimAlbedoGate) * amberRimMask * 0.46 * candleFlicker;
              vec3 harborRim = indigoSkyTint * (darkVelvetAlbedo * 1.00 + vec3(0.028, 0.048, 0.088) * softEdgeWrapL * furRimAlbedoGate) * indigoRimMask * 0.44;
              vec3 emeraldBounce = uV3BounceColor * darkVelvetAlbedo * nearTableZone * 0.20;
              gl_FragColor.rgb += (amberKeyRim + harborRim + emeraldBounce) * solidAlphaMask;
            } else {
              // Legacy venues (preserved behavior + strict interior alpha clamp)
              vec3 sunKeyWrap = normalize(vec3(0.84, 0.62, 0.34));
              float sunWrap = smoothstep(-0.22, 0.85, dot(v3N, sunKeyWrap));
              float rimMask = clamp(fresnel3d * 0.54 * (0.28 + 0.72 * upperBodyZone), 0.0, 1.0) * (0.44 + 0.56 * sunWrap) * aboveTable * solidAlphaMask;
              vec3 furScatterTint = diffuseColor.rgb * vec3(1.25, 1.12, 0.85) + vec3(0.06, 0.045, 0.02) * smoothstep(0.05, 0.24, baseLuma);
              vec3 warmRim = uV3RimColor * furScatterTint * rimMask * 0.06;
              vec3 bounceAdd = uV3BounceColor * diffuseColor.rgb * nearTableZone * 0.10;
              gl_FragColor.rgb += (warmRim + bounceAdd) * solidAlphaMask;
            }
            // Stage 13 [BUG-TESTER-45]: Clean ultra-deep shadow toe ONLY below baseLuma < 0.04 (kills chalky RGB 60 milky-black fog on Cleo!)
            {
              float upperPortrait = (1.0 - smoothstep(0.48, 0.86, vV3SlotUv.y)) * (0.45 + 0.55 * aboveTable);
              vec3 beautyTint = vec3(1.04, 0.98, 0.90);
              float ultraDeepFur = uV3StudioBroadcast * (1.0 - smoothstep(0.015, 0.08, baseLuma)) * smoothstep(0.004, 0.018, baseLuma) * upperPortrait;
              gl_FragColor.rgb += (beautyTint * diffuseColor.rgb * 0.22) * ultraDeepFur * solidAlphaMask;
            }
            // Stage 5 C5 Superstar Pillar 1 (Plate 21 Clutch Golden Crown Rim) & Pillar 2 (Living Rival Temperament Shader: Tilted Rosy Flush vs Ice-Cold Steel Rim!)
            if (uV3ClutchLevel > 0.005) {
              float cAmt = clamp(uV3ClutchLevel, 0.0, 1.0);
              vec3 clutchTopDir = normalize(vec3(0.06, 0.94, 0.34));
              float clutchCrown = pow(1.0 - ndotv, 1.45) * smoothstep(-0.16, 0.68, dot(v3N, clutchTopDir)) * (0.30 + 0.70 * upperBodyZone) * (1.0 - faceEyeSafe * 0.85);
              vec3 clutchGoldRim = vec3(1.68, 1.18, 0.44) * (diffuseColor.rgb * 1.02 + vec3(0.095, 0.064, 0.020)) * clutchCrown * cAmt * 1.05;
              gl_FragColor.rgb += clutchGoldRim * solidAlphaMask;
            }
            if (uV3IsGripLayer < 0.5) {
              int moodIdx = int(floor(vV3SlotUv.z * max(1.0, uV3BatchSlotCount) + 0.25));
              vec4 dummyL; vec4 dummyR; vec4 dummyM; vec4 dummyH; vec4 slotMood;
              fetchV3SlotActing(moodIdx, dummyL, dummyR, dummyM, dummyH, slotMood);
              if (slotMood.x > 0.35) {
                // TILTED: unmistakable warm rosy cheek/snout flush + hot amber shoulder rim (Plate 21!)
                float faceFlush = smoothstep(0.14, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.38, 0.50, vV3SlotUv.y)) * (1.0 - smoothstep(0.16, 0.34, abs(vV3SlotUv.x - 0.5))) * aboveTable * (1.0 - faceEyeSafe * 0.72);
                float tiltRim = pow(1.0 - ndotv, 1.72) * upperBodyZone * (1.0 - faceEyeSafe * 0.88);
                gl_FragColor.rgb += (vec3(0.175, 0.026, 0.010) * faceFlush + vec3(0.42, 0.11, 0.035) * tiltRim * 0.58) * slotMood.x * solidAlphaMask;
              } else if (slotMood.x < -0.35) {
                // ICE COLD: grazing outer-edge steel-blue silhouette rim ONLY (zero white/silver fog across Rocco's fur & cheeks!)
                float iceAmt = -slotMood.x;
                float iceRim = pow(1.0 - ndotv, 2.75) * obliqueDamp * furRimAlbedoGate * (0.32 + 0.68 * upperBodyZone) * (1.0 - faceEyeSafe * 0.94);
                gl_FragColor.rgb += vec3(0.18, 0.50, 0.96) * (diffuseColor.rgb * 0.65) * iceRim * iceAmt * 0.36 * solidAlphaMask;
              }
              if (slotMood.y > 0.20) {
                // Stage 6 Gold Master FIX (Producer Rocco white-hair glow & Glimmer forehead puff!):
                // NEVER dump additive silver-white vec3(0.18, 0.22, 0.25) across y=0.11..0.29 (hair crown)!
                // Keep sweat sheen strictly micro-subtle & warm skin-albedo-locked on bright skin below the hairline!
                float browSkinOnly = smoothstep(0.20, 0.24, vV3SlotUv.y) * (1.0 - smoothstep(0.27, 0.31, vV3SlotUv.y)) * (1.0 - smoothstep(0.08, 0.16, abs(vV3SlotUv.x - 0.5))) * aboveTable;
                float warmSkinGate = smoothstep(0.16, 0.38, baseLuma) * smoothstep(0.04, 0.14, diffuseColor.r - diffuseColor.b);
                float sweatPulse = 0.72 + 0.28 * sin(uV3Time * 5.2 + vV3SlotUv.x * 16.0);
                gl_FragColor.rgb += diffuseColor.rgb * vec3(0.18, 0.17, 0.15) * browSkinOnly * warmSkinGate * slotMood.y * sweatPulse * solidAlphaMask;
              }
              // Stage 11 Round 2 Critic #8: Albedo-locked emotional key-grade inside Studio Monitors & Main Table (ZERO white hair blowout!)
              if (slotMood.z < -0.10) {
                float defeatG = clamp(-slotMood.z, 0.0, 1.0);
                gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.87, 0.94), defeatG * 0.44 * solidAlphaMask);
              } else if (slotMood.w > 0.10) {
                float smugG = clamp(slotMood.w, 0.0, 1.0);
                float smugRim = pow(1.0 - ndotv, 1.95) * obliqueDamp * upperBodyZone * (1.0 - faceEyeSafe * 0.88) * furRimAlbedoGate;
                gl_FragColor.rgb += vec3(1.12, 0.84, 0.36) * diffuseColor.rgb * smugRim * smugG * 0.34 * solidAlphaMask;
              }
            }
            // Dedicated 3-Point Broadcast Studio Key/Shadow Sculpt inside PiP, Dual/3-Up/4-Up Monitors & Split-Screen (0.66x shadow -> 1.12x warm key!)
            if (uV3StudioBroadcast > 0.5) {
              vec3 studioKeyDir = normalize(vec3(0.76 * venueKeySideX, 0.46, 0.46));
              float stKey = mix(keyWrap01, smoothstep(-0.36, 0.76, dot(v3N, studioKeyDir)), 0.55);
              vec3 stGrade = mix(vec3(0.68, 0.69, 0.74), vec3(1.12, 1.06, 0.96), stKey);
              gl_FragColor.rgb *= mix(vec3(1.0), stGrade, 0.72 * solidAlphaMask);
              float stHairRim = pow(1.0 - ndotv, 2.35) * obliqueDamp * smoothstep(0.08, 0.68, upperBodyZone) * (1.0 - faceEyeSafe * 0.92) * solidAlphaMask;
              gl_FragColor.rgb += vec3(1.08, 0.96, 0.80) * (diffuseColor.rgb * 0.68) * stHairRim * 0.14;
            }
            // Subtle Grounded Venue Tabletop Felt-Bounce Uplight (warm wood bounce in Aquarium, ZERO cyan wash!)
            vec3 venueFeltBounceCol = isVelvetM > 0.5
              ? vec3(0.26, 0.64, 0.40)
              : (isPullmanM > 0.5 || isAquariumM > 0.5
                  ? vec3(0.86, 0.58, 0.34)
                  : (uV3IsPark > 0.5
                      ? vec3(0.96, 0.78, 0.54)
                      : uV3BounceColor));
            float feltBounceReach = smoothstep(-0.02, 0.04, vV3WorldPos.y) * (1.0 - smoothstep(0.10, 0.38, vV3WorldPos.y));
            float downFacingMask = clamp(0.70 - v3N.y * 0.50, 0.28, 1.0);
            gl_FragColor.rgb += venueFeltBounceCol * (diffuseColor.rgb + vec3(0.003)) * feltBounceReach * downFacingMask * solidAlphaMask * (0.062 * (1.0 - uV3StudioBroadcast * 0.90));
            // Crisp 3mm Grounded Forearm/Wrist/Hem Table-Rim Contact AO (table pass only)
            float tableContactAo = mix(0.74, 1.0, smoothstep(-0.016, 0.056, vV3WorldPos.y));
            gl_FragColor.rgb *= mix(1.0, tableContactAo, 0.86 * (1.0 - uV3StudioBroadcast * 0.85));
            // Stage 13 Soft Cinematic Shadow-Toe Floor (prevents <36 crushed-black pits on 01b/02b/03c while keeping midtone 3-point contrast rich & non-chalky!)
            {
              float preToeLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              float cineDarkToe = (1.0 - smoothstep(0.006, 0.072, preToeLuma)) * solidAlphaMask;
              gl_FragColor.rgb += (diffuseColor.rgb * 0.28 + vec3(0.0215, 0.0202, 0.0188)) * cineDarkToe * (0.78 + 0.22 * aboveTable);
            }
            float safeShadowFloor = 0.22 * mix(0.92, 1.0, smoothstep(-0.06, 0.10, vV3WorldPos.y));
            vec3 universalCharToe = vec3(0.0165, 0.0158, 0.0150);
            gl_FragColor.rgb = max(gl_FragColor.rgb, max(diffuseColor.rgb * safeShadowFloor, universalCharToe) * solidAlphaMask);
            // Real-time Sobel 3D Tactile Fur/Knit Velvet Specular Kiss + Wet Eye/Snout Catchlight Micro-Sheen!
            // Stage 6 Gold Master FIX: Applied BEFORE the 0.48 highlight shoulder knee & albedo-locked so spiky hair NEVER clips into HDR white bloom!
            if (solidAlphaMask > 0.25) {
              vec3 keyLightDirS = isKitchenM > 0.5
                ? normalize(vec3(-0.72, 0.64, 0.32))
                : (isPullmanM > 0.5
                    ? normalize(vec3(0.68, 0.52, 0.44))
                    : (isAquariumM > 0.5
                        ? normalize(vec3(0.36, 0.68, 0.64))
                        : normalize(vec3(0.64, 0.64, 0.42))));
              vec3 halfS = normalize(keyLightDirS + v3V);
              float specMicro = pow(max(dot(v3N, halfS), 0.0), 18.0);
              float velvetK = specMicro * (0.12 + 0.88 * furMicroDetail) * aboveTable * solidAlphaMask * obliqueDamp * mix(1.0, 0.35, uV3StudioBroadcast);
              vec3 specCol = isPullmanM > 0.5 || isVelvetM > 0.5
                ? vec3(1.12, 0.84, 0.48)
                : (isAquariumM > 0.5 ? vec3(0.92, 0.98, 1.02) : vec3(1.04, 0.98, 0.88));
              gl_FragColor.rgb += specCol * (diffuseColor.rgb * 0.56) * velvetK * 0.18;
              // Crisp pinpoint wet specular highlight in upper face/eye/snout band (reads genuinely alive in close-ups!)
              if (uV3IsGripLayer < 0.5) {
                float faceBand = smoothstep(0.08, 0.16, vV3SlotUv.y) * (1.0 - smoothstep(0.32, 0.44, vV3SlotUv.y));
                float wetSpec = pow(max(dot(v3N, halfS), 0.0), 46.0) * furMicroDetail * faceBand * solidAlphaMask;
                gl_FragColor.rgb += specCol * wetSpec * 0.38;
              }
            }
            // Stage 13 Un-Crushed Laika Highlight Shoulder + Desat Guard (0.36 linear knee prevents neon salmon-orange skin & white cheek blowouts!)
            {
              float charPostLum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              if (charPostLum > 0.36) {
                float overLum = charPostLum - 0.36;
                float softCharPeak = 0.36 + overLum / (1.0 + overLum * 1.85);
                gl_FragColor.rgb *= softCharPeak / max(charPostLum, 0.0001);
                float satTame = clamp(overLum * 0.62, 0.0, 0.30);
                float postL2 = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(postL2), satTame);
              }
            }
            // Strictly head/ear backlit atmospheric edge wrap (suppressed inside PiP/Monitors & oblique views so dark spiky fur edges NEVER glow white!)
            if (uV3IsGripLayer < 0.5) {
              float backlitCrownOnly = smoothstep(0.16, 0.44, vV3WorldPos.y);
              float edgeSoftMask = smoothstep(0.10, 0.76, diffuseColor.a) * (1.0 - smoothstep(0.76, 0.96, diffuseColor.a)) * backlitCrownOnly * obliqueDamp * furRimAlbedoGate;
              vec3 backAirCol = isAquariumM > 0.5
                ? mix(vec3(0.14, 0.54, 0.68), vec3(0.22, 0.34, 0.44), uV3StudioBroadcast)
                : (isPullmanM > 0.5
                    ? vec3(0.22, 0.40, 0.70)
                    : (isVelvetM > 0.5 ? vec3(0.18, 0.28, 0.50) : uV3RimColor * 0.40));
              gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.85 + backAirCol * 0.08, edgeSoftMask * (0.32 * (1.0 - uV3StudioBroadcast * 0.92)));
            }
            // Live Gameplay Event Bounce Flash from Tabletop (Q♠ crimson sting, War golden clash, Wild-8 glow!)
            if (uV3EventFlash.w > 0.005) {
              float bounceReach = smoothstep(-0.08, 0.08, vV3WorldPos.y) * (1.0 - smoothstep(0.18, 0.62, vV3WorldPos.y));
              gl_FragColor.rgb += uV3EventFlash.rgb * uV3EventFlash.w * (diffuseColor.rgb * 0.95 + vec3(0.06)) * bounceReach * solidAlphaMask * 0.68;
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
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 3) : 1;
    // Stage 3 (#1): Gate mobile resolution strictly on physical pixels (so 448x998 @ 3x DPR = 1344px gets full 1024px HD slots!)
    const isMobileBatch = shortEdge * dpr < 900;
    const bustSlotW = isMobileBatch ? 768 : 1024;
    const bustSlotH = isMobileBatch ? 768 : 1024;
    const gripSlotW = isMobileBatch ? 448 : 640;
    const gripSlotH = isMobileBatch ? 512 : 768;
    const ndSlotDim = isMobileBatch ? 256 : 512;
    this.v3BustSlotW = bustSlotW;
    this.v3BustSlotH = bustSlotH;
    this.v3GripSlotW = gripSlotW;
    this.v3GripSlotH = gripSlotH;
    this.v3BatchSlots = 3;

    this.v3BustBatchCanvas = document.createElement('canvas');
    this.v3BustBatchCanvas.width = bustSlotW * this.v3BatchSlots;
    this.v3BustBatchCanvas.height = bustSlotH;
    this.v3TexelStepUniform.value.set(1 / Math.max(1, this.v3BustBatchCanvas.width), 1 / Math.max(1, bustSlotH));
    // Lazy-streamed North Star Normal+Depth batch atlas (RGB = [nx, ny, depth], 512px/slot on HiDPI, 0 extra draw calls!)
    this.v3NdBatchCanvas = document.createElement('canvas');
    this.v3NdBatchCanvas.width = ndSlotDim * this.v3BatchSlots;
    this.v3NdBatchCanvas.height = ndSlotDim;
    const ndInitCtx = this.v3NdBatchCanvas.getContext('2d');
    if (ndInitCtx) {
      ndInitCtx.fillStyle = 'rgb(128,128,0)';
      ndInitCtx.fillRect(0, 0, this.v3NdBatchCanvas.width, this.v3NdBatchCanvas.height);
    }
    this.v3NdBatchTex = new THREE.CanvasTexture(this.v3NdBatchCanvas);
    this.v3NdBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3NdBatchTex.generateMipmaps = false;
    this.v3NdBatchTex.minFilter = THREE.LinearFilter;
    this.v3NdBatchTex.magFilter = THREE.LinearFilter;
    this.v3NdMapUniform = { value: this.v3NdBatchTex };
    this.v3BustBatchTex = new THREE.CanvasTexture(this.v3BustBatchCanvas);
    // RGBA8 premultiplied mipmaps + exact shader un-premultiply & piecewise sRGB decode (0% dark edge mip bleeding!)
    this.v3BustBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3BustBatchTex.premultiplyAlpha = true;
    this.v3BustBatchTex.generateMipmaps = true;
    this.v3BustBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3BustBatchTex.magFilter = THREE.LinearFilter;
    this.v3BustBatchTex.anisotropy = 16;
    this.v3BustBatchGeom = LivingPartnerRigManager.createQuadBatchGeometry(3);
    this.v3BustBatchMat = new THREE.MeshStandardMaterial({
      map: this.v3BustBatchTex,
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.attachV3CharacterLightingShader(this.v3BustBatchMat, false);
    this.v3BustBatchMesh = new THREE.Mesh(this.v3BustBatchGeom, this.v3BustBatchMat);
    this.v3BustBatchMesh.name = 'V3StopMotionBustBatch';
    this.v3BustBatchMesh.castShadow = false;
    this.v3BustBatchMesh.receiveShadow = true;
    this.v3BustBatchMesh.frustumCulled = false;
    this.v3BustBatchMesh.renderOrder = 4;
    this.v3BustBatchMesh.visible = false;
    this.root.add(this.v3BustBatchMesh);

    this.v3GripBatchCanvas = document.createElement('canvas');
    this.v3GripBatchCanvas.width = gripSlotW * 3;
    this.v3GripBatchCanvas.height = gripSlotH;
    this.v3GripBatchTex = new THREE.CanvasTexture(this.v3GripBatchCanvas);
    this.v3GripBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3GripBatchTex.premultiplyAlpha = true;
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
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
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

    // Stage 3 Max-Push: Dedicated 1-Slot 0° Front-Facing Studio Portrait Rig (PiP, Dual Monitors, Split-Screen, Side Iso!)
    this.v3StudioFrontCanvas = document.createElement('canvas');
    this.v3StudioFrontCanvas.width = bustSlotW;
    this.v3StudioFrontCanvas.height = bustSlotH;
    this.v3StudioTexelStepUniform.value.set(1 / Math.max(1, bustSlotW), 1 / Math.max(1, bustSlotH));
    this.v3StudioFrontTex = new THREE.CanvasTexture(this.v3StudioFrontCanvas);
    this.v3StudioFrontTex.colorSpace = THREE.NoColorSpace;
    this.v3StudioFrontTex.premultiplyAlpha = true;
    this.v3StudioFrontTex.generateMipmaps = true;
    this.v3StudioFrontTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3StudioFrontTex.magFilter = THREE.LinearFilter;
    this.v3StudioFrontTex.anisotropy = 16;

    this.v3StudioNdCanvas = document.createElement('canvas');
    this.v3StudioNdCanvas.width = ndSlotDim;
    this.v3StudioNdCanvas.height = ndSlotDim;
    const sNdCtx = this.v3StudioNdCanvas.getContext('2d');
    if (sNdCtx) {
      sNdCtx.fillStyle = 'rgb(128,128,0)';
      sNdCtx.fillRect(0, 0, ndSlotDim, ndSlotDim);
    }
    this.v3StudioNdTex = new THREE.CanvasTexture(this.v3StudioNdCanvas);
    this.v3StudioNdTex.colorSpace = THREE.NoColorSpace;
    this.v3StudioNdTex.generateMipmaps = false;
    this.v3StudioNdTex.minFilter = THREE.LinearFilter;
    this.v3StudioNdTex.magFilter = THREE.LinearFilter;
    this.v3StudioNdMapUniform = { value: this.v3StudioNdTex };

    this.v3StudioFrontGeom = LivingPartnerRigManager.createQuadBatchGeometry(1);
    this.v3StudioFrontMat = new THREE.MeshStandardMaterial({
      map: this.v3StudioFrontTex,
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.attachV3CharacterLightingShader(
      this.v3StudioFrontMat,
      false,
      this.v3StudioNdMapUniform,
      this.v3StudioTexelStepUniform,
      this.v3StudioFrontEyeUniforms,
    );
    this.v3StudioFrontMesh = new THREE.Mesh(this.v3StudioFrontGeom, this.v3StudioFrontMat);
    this.v3StudioFrontMesh.name = 'V3StudioFrontPortrait';
    this.v3StudioFrontMesh.castShadow = false;
    this.v3StudioFrontMesh.receiveShadow = true;
    this.v3StudioFrontMesh.frustumCulled = false;
    this.v3StudioFrontMesh.renderOrder = 4;
    this.v3StudioFrontMesh.visible = false;
    this.root.add(this.v3StudioFrontMesh);

    this.v3StudioFrontGripCanvas = document.createElement('canvas');
    this.v3StudioFrontGripCanvas.width = gripSlotW;
    this.v3StudioFrontGripCanvas.height = gripSlotH;
    this.v3StudioFrontGripTex = new THREE.CanvasTexture(this.v3StudioFrontGripCanvas);
    this.v3StudioFrontGripTex.colorSpace = THREE.NoColorSpace;
    this.v3StudioFrontGripTex.premultiplyAlpha = true;
    this.v3StudioFrontGripTex.generateMipmaps = true;
    this.v3StudioFrontGripTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3StudioFrontGripTex.magFilter = THREE.LinearFilter;
    this.v3StudioFrontGripTex.anisotropy = 8;
    this.v3StudioFrontGripGeom = LivingPartnerRigManager.createQuadBatchGeometry(1);
    this.v3StudioFrontGripMat = new THREE.MeshStandardMaterial({
      map: this.v3StudioFrontGripTex,
      transparent: true,
      alphaTest: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.attachV3CharacterLightingShader(
      this.v3StudioFrontGripMat,
      true,
      this.v3StudioNdMapUniform,
      this.v3StudioTexelStepUniform,
    );
    this.v3StudioFrontGripMesh = new THREE.Mesh(this.v3StudioFrontGripGeom, this.v3StudioFrontGripMat);
    this.v3StudioFrontGripMesh.name = 'V3StudioFrontGrip';
    this.v3StudioFrontGripMesh.castShadow = false;
    this.v3StudioFrontGripMesh.receiveShadow = true;
    this.v3StudioFrontGripMesh.frustumCulled = false;
    this.v3StudioFrontGripMesh.renderOrder = 6;
    this.v3StudioFrontGripMesh.visible = false;
    this.root.add(this.v3StudioFrontGripMesh);

    // BUG-065: 1-Draw-Call Physical Grounding Contact Shadow, Chair Backrest AO & Shaded North Lap Batch!
    // Renders tabletop forearm/card shadows + chair backrest/seat AO shadows + North under-table seated lap in ONE draw call!
    this.v3GroundingBatchTex = this.makeGroundingShadowAtlasTexture();
    this.v3GroundingBatchGeom = LivingPartnerRigManager.createDynamicFlatQuadBatchGeometry(
      LivingPartnerRigManager.V3_GROUNDING_MAX_QUADS,
    );
    this.v3GroundingBatchMat = new THREE.MeshBasicMaterial({
      map: this.v3GroundingBatchTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      opacity: 1.0,
    });
    this.v3GroundingBatchMesh = new THREE.Mesh(this.v3GroundingBatchGeom, this.v3GroundingBatchMat);
    this.v3GroundingBatchMesh.name = 'V3GroundingContactBatch';
    this.v3GroundingBatchMesh.castShadow = false;
    this.v3GroundingBatchMesh.receiveShadow = false;
    this.v3GroundingBatchMesh.frustumCulled = false;
    this.v3GroundingBatchMesh.renderOrder = 3;
    this.v3GroundingBatchMesh.visible = false;
    this.root.add(this.v3GroundingBatchMesh);
  }

  private static createDynamicFlatQuadBatchGeometry(maxQuads: number): THREE.BufferGeometry {
    const positions = new Float32Array(maxQuads * 4 * 3);
    const uvs = new Float32Array(maxQuads * 4 * 2);
    const indices: number[] = [];
    for (let q = 0; q < maxQuads; q += 1) {
      const b = q * 4;
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
      for (let k = 0; k < 4; k += 1) {
        positions[(b + k) * 3 + 1] = -99;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    return g;
  }

  /**
   * 256x256 2x2 Procedural Contact Shadow & AO Atlas for V3GroundingContactBatch:
   * - Top-Left  (u 0..0.5, v 0.5..1.0): North Dual-Forearm + Held-Card Tabletop Contact Shadow
   * - Top-Right (u 0.5..1.0, v 0.5..1.0): Chair Backrest Contact AO Shadow
   * - Bot-Left  (u 0..0.5, v 0..0.5): Grounded Dark Under-Table North Seated Lap Silhouette
   * - Bot-Right (u 0.5..1.0, v 0..0.5): Soft Radial Contact Shadow (Side Tabletop Forearms + Chair Seat Cushion Hips)
   */
  private makeGroundingShadowAtlasTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, 256, 256);

    const drawEllip = (cx: number, cy: number, rx: number, ry: number, coreAlpha: number, r = 10, g = 8, b = 7) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const grad = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1.0);
      grad.addColorStop(0.0, `rgba(${r},${g},${b},${coreAlpha.toFixed(3)})`);
      grad.addColorStop(0.42, `rgba(${r},${g},${b},${(coreAlpha * 0.68).toFixed(3)})`);
      grad.addColorStop(0.76, `rgba(${r},${g},${b},${(coreAlpha * 0.22).toFixed(3)})`);
      grad.addColorStop(1.0, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Q(0,0) Canvas Top-Left (y=0..128 -> UV v=0.5..1.0): North Dual-Forearm & Held-Card Tabletop Contact Shadow
    drawEllip(38, 66, 30, 24, 0.56);   // Viewer-left resting forearm/elbow core
    drawEllip(90, 66, 30, 24, 0.56);   // Viewer-right resting forearm/elbow core
    drawEllip(64, 72, 46, 26, 0.36);   // Soft central held-card fan & chest shadow bridge

    // Q(1,0) Canvas Top-Right (x=128..256, y=0..128 -> UV u=0.5..1, v=0.5..1): Deep Chair Backrest Contact AO Shadow
    drawEllip(192, 68, 48, 52, 0.80, 4, 5, 7);
    drawEllip(192, 74, 36, 38, 0.62, 2, 3, 5);

    // Q(0,1) Canvas Bot-Left (x=0..128, y=128..256 -> UV u=0..0.5, v=0..0.5): Grounded Dark Under-Table Seated Lap & Slacks Volume
    drawEllip(64, 170, 50, 38, 0.96, 8, 8, 9);    // Dense shadowed lower torso/waist overlapping shirt/sweater hem
    drawEllip(64, 206, 48, 40, 0.95, 6, 7, 8);    // Solid seated thighs/slacks anchored straight into chair cushion
    drawEllip(64, 224, 46, 28, 0.90, 4, 5, 6);    // Cushion contact base shadow

    // Q(1,1) Canvas Bot-Right (x=128..256, y=128..256 -> UV u=0.5..1, v=0..0.5): Deep Boot & Hip Cushion Contact Shadow
    drawEllip(192, 192, 50, 46, 0.84, 3, 5, 7);
    drawEllip(192, 192, 32, 28, 0.68, 2, 3, 4);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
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
    if (slot.isV3StopMotion) {
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
    return true;
  }

  /** Stage 5 C4 Pillar 1: Drives dramatic warm golden top-down Clutch spotlight rim on seated & Studio Front rivals. */
  public setClutchSpotlight(level01: number): void {
    this.v3ClutchLevelUniform.value = THREE.MathUtils.clamp(
      Number.isFinite(level01) ? level01 : 0,
      0,
      1,
    );
  }

  /** Stage 5 C4 Pillar 2: Applies live rival temperament (calm | tilted | ice_cold) to GPU shader + breath/tilt cadence. */
  public setRivalTemperament(seatOrId: string, state: RivalTemperamentState): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    slot.explicitTemperament = state;
    slot.temperament = state;
    return true;
  }

  /** Stage 5 C4 Pillar 4: Immediate species-authentic 3D visual reaction across ALL seated rivals when player fires a silent table emote! */
  public triggerRivalEmoteReaction(emote: PlayerTableEmoteId): number {
    if (this.slots.length === 0) return 0;
    const now = this.latestElapsedSec;
    let reacted = 0;
    for (const slot of this.slots) {
      if (this.isSlotDepartedHidden(slot)) continue;
      slot.emoteReactionKind = emote;
      slot.emoteReactionUntilSec = now + 1.85;
      slot.impulseTriggeredAtSec = now;
      if (emote === 'bluff_stare') {
        const isBold = slot.mascotId === 'vesper' || slot.mascotId === 'rocco' || slot.mascotId === 'peacock' || slot.mascotId === 'bramwell';
        slot.decisionPosture = isBold ? 'confident_lean' : 'surprised_jolt';
        slot.directorGazeTarget = 'player';
        slot.directorExprKey = isBold ? 'tell_signature' : 'shock_jolt';
        slot.directorExprUntilSec = now + 1.65;
      } else if (emote === 'tip_hat') {
        slot.decisionPosture = 'celebrate_nod';
        slot.directorGazeTarget = 'player';
        slot.directorExprKey = 'smug_win';
        slot.directorExprUntilSec = now + 1.45;
      } else if (emote === 'tap_felt') {
        slot.decisionPosture = 'thinking_hard';
        slot.directorGazeTarget = 'table';
        slot.blinkStartSec = now;
        slot.blinkDurationSec = 0.22;
      } else {
        slot.decisionPosture = 'scanning_cards';
        slot.directorGazeTarget = 'pot';
        slot.directorExprKey = 'gaze_table';
        slot.directorExprUntilSec = now + 1.50;
      }
      slot.impulseKind = slot.decisionPosture;
      if (slot.isV3StopMotion) {
        this.refreshV3SlotFrameNow(slot, now);
      }
      reacted += 1;
    }
    return reacted;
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
    } else if (expressionKey === 'tell_signature' || expressionKey === 'sweat_pressure') {
      slot.decisionPosture = 'nervous_watch';
    } else if (expressionKey === 'gaze_hand' || expressionKey === 'study_cards') {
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
    if (slot.isV3StopMotion) {
      // Stage 13 [DELIVERABLE 1 + PROPOSAL-TESTER-01]: Lazy-stream full waist-up 1536x1536 expr_react_2x2.webp on demand (< 8MB cold boot!)
      const needsReactSheet =
        expressionKey === 'tell_signature' ||
        expressionKey === 'sweat_pressure' ||
        expressionKey === 'smug_win' ||
        expressionKey === 'busted_groan' ||
        expressionKey === 'shock_jolt';
      if (needsReactSheet && slot.v3CharDir && !isNavigatorOffline()) {
        const reactUrl = `${slot.v3CharDir}/expr_react_2x2.webp`;
        if (!this.v3FailedUrls.has(reactUrl)) {
          this.loadV3Image(reactUrl, () => {
            this.studioFrontPaintedBustKey = '';
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          });
        }
      }
      if (slot.v3UsesExprAtlas) {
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
      } else if (slot.v3FullSeatedSide && slot.v3WestExprUrl && !isNavigatorOffline()) {
        this.loadV3Image(slot.v3WestExprUrl, () => {
          this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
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
    const prevHidden = this.v3OverheadFeatherUniform.value >= 0.85;
    this.v3OverheadFeatherUniform.value = clamped;
    const hideBustsForOverhead = clamped >= 0.85;
    const hasV3 = this.slots.some((s) => s.isV3StopMotion && s.v3BatchIdx >= 0);
    this.v3BustBatchMesh.visible = hasV3 && !hideBustsForOverhead;
    this.v3GripBatchMesh.visible = hasV3 && !hideBustsForOverhead;
    this.v3GroundingBatchMesh.visible = hasV3 && !hideBustsForOverhead;
    this.v3GroundingBatchMat.opacity = 1.0 - THREE.MathUtils.smoothstep(clamped, 0.35, 0.82);
    for (const slot of this.slots) {
      if (clamped >= 0.65) {
        slot.turnCoasterMesh.visible = false;
      }
    }
    if (prevHidden && !hideBustsForOverhead && hasV3) {
      this.updateV3BatchMeshes();
    }
  }

  public setSuppressIdleBlinksForBroadcast(active: boolean): void {
    const next = Boolean(active);
    if (this.suppressIdleBlinksForBroadcast === next) return;
    this.suppressIdleBlinksForBroadcast = next;
    // Stage 5 (#14): Smooth GPU shader eyelid blinks & eye-gaze have 0.0px head-snap, so NEVER freeze blinks inside Monitors/PiP/Split!
  }

  public isSeatDepartedOrHidden(seatOrId: string): boolean {
    if (!seatOrId) return false;
    const key = seatOrId.trim().toLowerCase();
    const slot = this.slots.find(
      (s) =>
        s.playerId.toLowerCase() === key ||
        s.mascotId.toLowerCase() === key ||
        s.compass === key ||
        s.seat6Max === key,
    );
    if (!slot) return false;
    return this.isSlotDepartedHidden(slot);
  }

  public getOverheadPitchFeather(): number {
    return this.v3OverheadFeatherUniform.value;
  }

  /**
   * [BUG-RM3-06] Temporarily hides off-frame floor grounding quads & tabletop turn coasters during
   * tight chest-up Dual TV Monitor & PiP scissor passes (slashing 2-4 wasted draws to stay <= 20!).
   */
  public setMonitorPassTrim(active: boolean): void {
    const hideOffFrame = Boolean(active);
    this.v3StudioBroadcastUniform.value = hideOffFrame ? 1.0 : 0.0;
    const hasV3 = this.slots.some((s) => s.isV3StopMotion && s.v3BatchIdx >= 0);
    const hideForOverhead = this.v3OverheadFeatherUniform.value >= 0.85;
    this.v3GroundingBatchMesh.visible = hasV3 && !hideForOverhead && !hideOffFrame && !this.studioFrontActive;
    if (hideOffFrame) {
      for (const slot of this.slots) {
        slot.turnCoasterMesh.visible = false;
      }
    }
  }

  /** Stage 4: Activates sculptural 3-point broadcast studio lighting (zero cyan fog wash) during PiP, Monitors, & Diagonal Split passes. */
  public setBroadcastStudioPass(active: boolean): void {
    this.v3StudioBroadcastUniform.value = active ? 1.0 : 0.0;
  }

  private resolveSlotBySeatOrId(seatOrId: string | null | undefined): MountedPartnerSlot | null {
    if (!seatOrId) return null;
    const key = seatOrId.trim().toLowerCase();
    if (!key) return null;
    return (
      this.slots.find(
        (s) =>
          s.playerId.toLowerCase() === key ||
          s.mascotId.toLowerCase() === key ||
          s.compass.toLowerCase() === key ||
          (s.seat6Max ? s.seat6Max.toLowerCase() === key : false),
      ) ?? null
    );
  }

  private computeStudioFrontLayout(slot: MountedPartnerSlot): {
    quadSize: number;
    centerY: number;
    centerZ: number;
    eyeWorldPos: [number, number, number];
    gripWorldPos: [number, number, number];
    headTopY: number;
    chinY: number;
    gripUv: [number, number];
    fanWidthScale: number;
  } {
    const isLiveNorth = !slot.v3FullSeatedSide && slot.compass === 'north';
    const rig = V3_GRIP_RIGS[slot.mascotId];
    const quadSize = isLiveNorth
      ? slot.v3QuadH * (slot.portraitBustScale || 1.0)
      : (rig?.northSize ?? 0.70);
    const isHectorTwoCardCup =
      slot.mascotId === 'bramwell' && slot.handCount > 0 && slot.handCount <= 2;
    const gripUv: [number, number] = isHectorTwoCardCup
      ? [0.338, 0.816]
      : (rig?.northGripUv ?? [0.50, 0.80]);
    const restNorth = isLiveNorth
      ? LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle)
      : null;
    const venueNorthZ = restNorth
      ? restNorth.z
      : slot.worldId === 'aquarium_slate'
        ? -0.515
        : slot.worldId === 'conservatory_hearth'
          ? -0.480
          : slot.worldId === 'kitchen_morning' || slot.worldId === 'velvet_club'
            ? -0.455
            : -0.420;
    const halfH = quadSize * 0.5;
    const centerY = restNorth ? restNorth.y : halfH - 0.052;
    // Pixel-verified OpenGL V (bottom=0, top=1) eye centers measured directly on all 10/10 1024px north_base.webp plates
    // (`all10_north_eyelines.png`) so EVERY animal's eyes pin dead-on at 38% from top in PiPs, Dual Monitors, Split-Screens & 0° Iso!
    const STUDIO_FRONT_EYE_GL_V: Readonly<Record<MascotId, number>> = {
      barnaby: 0.635,
      vesper: 0.620,
      bramwell: 0.670,
      aldous: 0.770,
      clover: 0.730,
      pip: 0.730,
      mochi: 0.650,
      rocco: 0.675,
      peacock: 0.695,
      chameleon: 0.680,
    };
    const safeEyeV = STUDIO_FRONT_EYE_GL_V[slot.mascotId] ?? 0.68;
    const eyeY = centerY - halfH + safeEyeV * quadSize;
    const gripY = centerY + (0.5 - gripUv[1]) * quadSize;
    const gripX = (gripUv[0] - 0.5) * quadSize;
    return {
      quadSize,
      centerY,
      centerZ: venueNorthZ,
      eyeWorldPos: [0, eyeY, venueNorthZ],
      // [BUG-S3-C5-03 + Producer P0 #2 FIX]: v3StudioFrontMesh bulge capped <= +0.012m! Layer-2 cards sit at
      // venueNorthZ + 0.012 + V3_CARD_FAN_Z_OFFSET + 0.004 (+0.042m) — cleanly +3.0cm IN FRONT of opaque chest & -2.4cm BEHIND
      // v3StudioFrontGripMesh (+0.066m) so side-seat rivals in Split-Screen/Monitors NEVER clutch empty air or clip chest!
      gripWorldPos: [gripX, gripY, venueNorthZ + 0.012 + V3_CARD_FAN_Z_OFFSET + 0.004],
      headTopY: centerY + halfH * 0.94,
      chinY: eyeY - quadSize * 0.19,
      gripUv,
      fanWidthScale: rig?.northFanWidthScale ?? 1.12,
    };
  }

  /**
   * Stage 3 Max-Push: Canonical dead-on `0°` studio eye/grip anchor at `x = 0` for ANY seated rival
   * (used by PiP, Dual Monitors, Split-Screen & Side `iso_actor_0deg` so EVERY character faces 0° with zero squash!).
   */
  public getStudioFrontAnchor(seatOrId: string): {
    playerId: string;
    mascotId: MascotId;
    eyeWorldPos: [number, number, number];
    gripWorldPos: [number, number, number];
    headTopY: number;
    chinY: number;
    fanWidthScale: number;
    isSideOrigin: boolean;
  } | null {
    const slot = this.resolveSlotBySeatOrId(seatOrId);
    if (!slot || !slot.isV3StopMotion) return null;
    const layout = this.computeStudioFrontLayout(slot);
    return {
      playerId: slot.playerId,
      mascotId: slot.mascotId,
      eyeWorldPos: layout.eyeWorldPos,
      gripWorldPos: layout.gripWorldPos,
      headTopY: layout.headTopY,
      chinY: layout.chinY,
      fanWidthScale: layout.fanWidthScale,
      isSideOrigin: slot.v3FullSeatedSide || slot.compass !== 'north',
    };
  }

  private writeStudioFrontQuadGeometry(
    geom: THREE.BufferGeometry,
    layout: ReturnType<LivingPartnerRigManager['computeStudioFrontLayout']>,
    zOffset: number,
    _breathScaleY = 1.0,
    _headTiltZ = 0.0,
    _headNodPitch = 0.0,
    _headTurnYaw = 0.0,
    cameraPosOverride?: THREE.Vector3,
  ): void {
    const cols = LivingPartnerRigManager.V3_BATCH_COLS;
    const rows = LivingPartnerRigManager.V3_BATCH_ROWS;
    const stride = cols + 1;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute;
    const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
    const uv = geom.getAttribute('uv') as THREE.BufferAttribute;
    const slotUv = geom.getAttribute('aSlotLocalUv') as THREE.BufferAttribute;
    const gripMeta = geom.getAttribute('aGripMeta') as THREE.BufferAttribute;
    const halfW = layout.quadSize * 0.5;
    const padU = 2.0 / Math.max(1, this.v3StudioFrontCanvas.width);
    const padV = 2.0 / Math.max(1, this.v3StudioFrontCanvas.height);
    // Stage 13 [BUG-TESTER-48 + RC1-P0-GFX-01]: Zero head/breath vertex swim + project Layer-3 grip cap along active 0-deg pass camera ray (0.000px 4-hand offset!)
    const camPos = cameraPosOverride ?? this.lastCameraWorldPos;
    const hasCamRay = zOffset > 0.0005 && (camPos.x !== 0 || camPos.y !== 0 || camPos.z !== 0);
    for (let r = 0; r <= rows; r += 1) {
      const vImg = r / rows;
      const baseLy = layout.centerY + (0.5 - vImg) * layout.quadSize;
      const vTex = 1.0 - (padV + vImg * (1.0 - padV * 2));
      for (let c = 0; c <= cols; c += 1) {
        const uFrac = c / cols;
        const nx = (uFrac - 0.5) * 2.0;
        const lx = nx * halfW;
        const ly = baseLy;
        const bulge =
          Math.max(0, 1.0 - nx * nx) *
          0.012 *
          THREE.MathUtils.smoothstep(vImg, 0.02, 0.18) *
          (1.0 - 0.22 * THREE.MathUtils.smoothstep(vImg, 0.80, 0.98));
        const baseLz = layout.centerZ + bulge;
        let px = lx;
        let py = ly;
        let pz = baseLz + zOffset;
        if (hasCamRay) {
          const rx = camPos.x - lx;
          const ry = camPos.y - ly;
          const rz = camPos.z - baseLz;
          const rLen = Math.hypot(rx, ry, rz) || 1;
          px = lx + (rx / rLen) * zOffset;
          py = ly + (ry / rLen) * zOffset;
          pz = baseLz + (rz / rLen) * zOffset;
        }
        const horizTilt = nx * 0.72;
        const crownTilt = (1.0 - THREE.MathUtils.smoothstep(vImg, 0.05, 0.28)) * 0.32;
        const invL = 1.0 / Math.hypot(horizTilt, crownTilt, 1.0);
        const vi = r * stride + c;
        pos.setXYZ(vi, px, py, pz);
        norm.setXYZ(vi, horizTilt * invL, crownTilt * invL, invL);
        uv.setXY(vi, padU + uFrac * (1.0 - padU * 2), vTex);
        slotUv.setXYZW(vi, uFrac, vImg, padU, 1.0 - padU);
        gripMeta.setXY(vi, layout.gripUv[0], layout.gripUv[1]);
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    slotUv.needsUpdate = true;
    gripMeta.needsUpdate = true;
  }

  /**
   * Stage 3 Max-Push (`Producer #1 Order`): Activates dead-on `0°` front-facing `1024px` studio portrait rendering
   * for ANY side-seat rival during PiP, Dual Monitors, Split-Screen, or `iso_actor_0deg` (ZERO extra draw calls!).
   * Pass `null` after the render pass to restore normal multi-seat table meshes immediately.
   */
  private studioFrontSavedCameraPos: THREE.Vector3 | null = null;

  public setStudioFrontPassSeat(
    seatOrId: string | null,
    opts?: { hideCards?: boolean; cameraPos?: THREE.Vector3 },
  ): { usedStudioFront: boolean; gripWorldPos: [number, number, number]; fanWidthScale: number } | null {
    if (!seatOrId) {
      if (this.studioFrontSavedCameraPos) {
        this.lastCameraWorldPos.copy(this.studioFrontSavedCameraPos);
        this.studioFrontSavedCameraPos = null;
        this.updateV3BatchMeshes();
      }
      if (this.studioFrontActive) {
        this.studioFrontActive = false;
        this.v3StudioFrontMesh.visible = false;
        this.v3StudioFrontGripMesh.visible = false;
        if (this.studioFrontSavedBatchVis) {
          this.v3BustBatchMesh.visible = this.studioFrontSavedBatchVis.bust;
          this.v3GripBatchMesh.visible = this.studioFrontSavedBatchVis.grip;
          this.v3GroundingBatchMesh.visible = this.studioFrontSavedBatchVis.ground;
          this.studioFrontSavedBatchVis = null;
        }
      }
      return null;
    }
    const clearPrevStudioFront = () => {
      if (this.studioFrontActive) {
        this.studioFrontActive = false;
        this.v3StudioFrontMesh.visible = false;
        this.v3StudioFrontGripMesh.visible = false;
        if (this.studioFrontSavedBatchVis) {
          this.v3BustBatchMesh.visible = this.studioFrontSavedBatchVis.bust;
          this.v3GripBatchMesh.visible = this.studioFrontSavedBatchVis.grip;
          this.v3GroundingBatchMesh.visible = this.studioFrontSavedBatchVis.ground;
          this.studioFrontSavedBatchVis = null;
        }
      }
    };
    const slot = this.resolveSlotBySeatOrId(seatOrId);
    if (!slot || !slot.isV3StopMotion || !slot.v3CharDir) {
      clearPrevStudioFront();
      return null;
    }
    const layout = this.computeStudioFrontLayout(slot);
    // If rival is ALREADY mounted at dead-on North 0°, clear any prior Studio Front mesh (kills PiP/Main photobomb!) and render their live North slot directly,
    // WHILE re-projecting v3GripBatchMesh along this pass's exact monitor/split camera sightline ray (kills 11_monitors_13c Cleo buried paws!)
    if (!slot.v3FullSeatedSide && slot.compass === 'north') {
      clearPrevStudioFront();
      if (opts?.cameraPos) {
        if (!this.studioFrontSavedCameraPos) {
          this.studioFrontSavedCameraPos = this.lastCameraWorldPos.clone();
        }
        this.lastCameraWorldPos.copy(opts.cameraPos);
        this.updateV3BatchMeshes();
      }
      return {
        usedStudioFront: false,
        gripWorldPos: layout.gripWorldPos,
        fanWidthScale: layout.fanWidthScale,
      };
    }

    // [BUG-S5-BASE-01 FIX]: Active non-folded rivals holding cards (handCount > 0) MUST keep holding their cards
    // inside chest-up Studio Monitors (never drop an active checked Hold'em rival onto empty hooves looking folded!).
    const wantTableRest =
      Boolean(opts?.hideCards) ||
      slot.handCount <= 0 ||
      slot.isFolded ||
      this.isSlotTabledAtShowdown(slot) ||
      (slot.compass === 'north' && this.blackjackDealerActive);
    const northBaseUrl = `${slot.v3CharDir}/north_base.webp`;
    const northRestUrl = `${slot.v3CharDir}/north_table_rest.webp`;
    const northGripUrl = `${slot.v3CharDir}/north_grip_cap.webp`;
    const northNdUrl = `${slot.v3CharDir}/north_nd.webp`;
    const northReactUrl = `${slot.v3CharDir}/expr_react_2x2.webp`;

    const reactQuad = this.resolveSlotReactionQuad(slot);
    let reactImg: HTMLImageElement | undefined;
    if (reactQuad && slot.v3CharDir) {
      reactImg = this.v3ImageCache.get(northReactUrl);
      if (!reactImg && !isNavigatorOffline() && !this.v3FailedUrls.has(northReactUrl)) {
        this.loadV3Image(northReactUrl, () => {
          this.studioFrontPaintedBustKey = '';
          this.onV3TextureReadyCb?.();
        });
      }
    }

    const primaryUrl = wantTableRest && slot.isStage3NativeHero ? northRestUrl : northBaseUrl;
    let bustImg = this.v3ImageCache.get(primaryUrl) ?? this.v3ImageCache.get(northBaseUrl);
    if (!bustImg && !isNavigatorOffline()) {
      const invalidateStudioFront = () => {
        this.studioFrontPaintedBustKey = '';
        this.onV3TextureReadyCb?.();
      };
      if (!this.v3FailedUrls.has(primaryUrl)) this.loadV3Image(primaryUrl, invalidateStudioFront);
      if (primaryUrl !== northBaseUrl && !this.v3FailedUrls.has(northBaseUrl)) {
        this.loadV3Image(northBaseUrl, invalidateStudioFront);
      }
      // Stage 4 Gold Master [e769921b Cold-Boot 5-Up Monitor #3-#5 FIX]:
      // Never show empty water scenery while north_base.webp streams — fall back immediately to already-loaded seat plate until north_base arrives!
      bustImg = this.v3ImageCache.get(slot.v3BaseUrl);
    }
    if (!bustImg) {
      clearPrevStudioFront();
      return {
        usedStudioFront: false,
        gripWorldPos: layout.gripWorldPos,
        fanWidthScale: layout.fanWidthScale,
      };
    }

    if (!this.studioFrontActive) {
      this.studioFrontSavedBatchVis = {
        bust: this.v3BustBatchMesh.visible,
        grip: this.v3GripBatchMesh.visible,
        ground: this.v3GroundingBatchMesh.visible,
      };
      this.studioFrontActive = true;
    }
    this.v3BustBatchMesh.visible = false;
    this.v3GripBatchMesh.visible = false;
    this.v3GroundingBatchMesh.visible = false;

    const usingReactionQuad = Boolean(reactQuad && reactImg && reactImg.naturalWidth > 0);
    const wantFoldedDim = Boolean(slot.isFolded) && !this.blackjackDealerActive;
    const bustKey = `${primaryUrl}:${bustImg.naturalWidth}:${usingReactionQuad && reactQuad ? `R${reactQuad.col},${reactQuad.row}` : 'N'}:${wantFoldedDim ? 'F' : 'A'}`;
    if (bustKey !== this.studioFrontPaintedBustKey) {
      this.studioFrontPaintedBustKey = bustKey;
      const ctx = this.v3StudioFrontCanvas.getContext('2d');
      if (ctx) {
        const w = this.v3StudioFrontCanvas.width;
        const h = this.v3StudioFrontCanvas.height;
        const pad = 2;
        const dw = w - pad * 2;
        const dh = h - pad * 2;
        ctx.clearRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (usingReactionQuad && reactQuad && reactImg) {
          // Stage 13 [U1-PRE-GFX-03]: ALWAYS draw the full cohesive waist-up reaction quadrant un-spliced (AGENTS.md §4.1 zero-cutout law; 0 horizontal tail/feather chop!)
          const hw = reactImg.naturalWidth * 0.5;
          const hh = reactImg.naturalHeight * 0.5;
          ctx.drawImage(reactImg, reactQuad.col * hw, reactQuad.row * hh, hw, hh, pad, pad, dw, dh);
        } else {
          ctx.drawImage(bustImg, 0, 0, bustImg.naturalWidth, bustImg.naturalHeight, pad, pad, dw, dh);
        }
        if (wantFoldedDim) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = 'rgba(6, 10, 15, 0.24)';
          ctx.fillRect(0, 0, w, h);
          ctx.restore();
        }
        this.v3StudioFrontTex.needsUpdate = true;
      }
    }

    const ndImg = this.v3ImageCache.get(northNdUrl);
    if (!ndImg && !isNavigatorOffline() && !this.v3FailedUrls.has(northNdUrl)) {
      this.loadV3Image(northNdUrl, () => {});
    }
    const ndKey = ndImg ? northNdUrl : 'neutral';
    if (ndKey !== this.studioFrontPaintedNdKey) {
      this.studioFrontPaintedNdKey = ndKey;
      const nCtx = this.v3StudioNdCanvas.getContext('2d');
      if (nCtx) {
        const w = this.v3StudioNdCanvas.width;
        const h = this.v3StudioNdCanvas.height;
        if (ndImg) {
          nCtx.clearRect(0, 0, w, h);
          nCtx.drawImage(ndImg, 0, 0, ndImg.naturalWidth, ndImg.naturalHeight, 0, 0, w, h);
        } else {
          nCtx.fillStyle = 'rgb(128,128,0)';
          nCtx.fillRect(0, 0, w, h);
        }
        this.v3StudioNdTex.needsUpdate = true;
      }
    }

    // Stage 5 (#14): Populate live GPU eye-gaze, natural smooth eyelid blinks & 2.5D depth-parallax head turn for Studio Monitors/PiP/Split!
    const isUsingRestPlate = primaryUrl === northRestUrl && bustImg === this.v3ImageCache.get(northRestUrl);
    const isUsingWestFallback = bustImg === this.v3ImageCache.get(slot.v3BaseUrl) && slot.v3FullSeatedSide;
    const sfEyes = isUsingWestFallback
      ? (V3_WEST_LIVING_EYE_RIGS[slot.mascotId] ?? V3_WEST_LIVING_EYE_RIGS.barnaby)
      : isUsingRestPlate
        ? (V3_NORTH_REST_EYE_RIGS[slot.mascotId] ?? V3_NORTH_REST_EYE_RIGS.barnaby)
        : (V3_NORTH_BASE_EYE_RIGS[slot.mascotId] ?? V3_NORTH_BASE_EYE_RIGS.barnaby);
    this.v3StudioFrontEyeUniforms.slotCount.value = 1;
    // Stage 13 [U1-GFX-REACT-03]: Reaction plates already carry sculpted stop-motion eyes & specular glints ->
    // suppress V3_NORTH_BASE_EYE_RIGS procedural catchlights/lids (z=0, w=0) whenever a reaction quadrant is active so 0 forehead/cheek dots ever appear!
    if (usingReactionQuad) {
      this.v3StudioFrontEyeUniforms.eyeLeft.value[0].set(0, 0, 0, 0);
      this.v3StudioFrontEyeUniforms.eyeRight.value[0].set(0, 0, 0, 0);
    } else {
      this.v3StudioFrontEyeUniforms.eyeLeft.value[0].set(sfEyes.left[0], sfEyes.left[1], sfEyes.left[2], sfEyes.left[3]);
      this.v3StudioFrontEyeUniforms.eyeRight.value[0].set(sfEyes.right[0], sfEyes.right[1], sfEyes.right[2], sfEyes.right[3]);
    }
    this.v3StudioFrontEyeUniforms.eyeMotion.value[0].set(
      THREE.MathUtils.clamp(slot.curGazeX, -0.85, 0.85),
      THREE.MathUtils.clamp(slot.curGazeY, -0.85, 0.85),
      THREE.MathUtils.clamp(slot.blinkUniform.value, 0, 1),
      THREE.MathUtils.clamp(slot.curSquint, 0, 1),
    );
    const sfHeadBot = isUsingWestFallback ? 0.34 : 0.52;
    this.v3StudioFrontEyeUniforms.headAct.value[0].set(
      0,
      0,
      sfEyes.lidShade,
      slot.mascotId === 'chameleon' ? -sfHeadBot : sfHeadBot,
    );
    const sfTempVal = slot.temperament === 'tilted' ? 1.0 : slot.temperament === 'ice_cold' ? -1.0 : 0.0;
    const sfSweatVal = slot.activeVisualTell === 'sweat_spike' ? 1.0 : 0.0;
    this.v3StudioFrontEyeUniforms.mood.value[0].set(
      sfTempVal,
      sfSweatVal,
      THREE.MathUtils.clamp(slot.curExprShockDefeat, -1, 1),
      THREE.MathUtils.clamp(slot.curExprSmugTense, -1, 1),
    );

    this.writeStudioFrontQuadGeometry(
      this.v3StudioFrontGeom,
      layout,
      0,
      slot.v3BreathScaleY,
      slot.curV3HeadCuriosityTiltZ,
      slot.curV3HeadNodPitch,
      slot.curV3HeadTurnYaw,
    );
    this.v3StudioFrontMesh.visible = true;

    const showStudioGrip = !wantTableRest && !opts?.hideCards && slot.handCount > 0;
    const gripImg = showStudioGrip ? this.v3ImageCache.get(northGripUrl) : undefined;
    if (showStudioGrip && !gripImg && !isNavigatorOffline() && !this.v3FailedUrls.has(northGripUrl)) {
      // Stage 13 [BUG-TESTER-31c + 72]: Invalidate studioFrontPaintedGripKey AND schedule immediate frame repaint on async decode!
      this.loadV3Image(northGripUrl, () => {
        this.studioFrontPaintedGripKey = '';
        this.onV3TextureReadyCb?.();
      });
    }
    if (showStudioGrip && gripImg) {
      if (northGripUrl !== this.studioFrontPaintedGripKey) {
        this.studioFrontPaintedGripKey = northGripUrl;
        const gCtx = this.v3StudioFrontGripCanvas.getContext('2d');
        if (gCtx) {
          const w = this.v3StudioFrontGripCanvas.width;
          const h = this.v3StudioFrontGripCanvas.height;
          const pad = 2;
          gCtx.clearRect(0, 0, w, h);
          gCtx.imageSmoothingEnabled = true;
          gCtx.imageSmoothingQuality = 'high';
          gCtx.drawImage(gripImg, 0, 0, gripImg.naturalWidth, gripImg.naturalHeight, pad, pad, w - pad * 2, h - pad * 2);
          this.v3StudioFrontGripTex.needsUpdate = true;
        }
      }
      this.writeStudioFrontQuadGeometry(
        this.v3StudioFrontGripGeom,
        layout,
        0.104,
        slot.v3BreathScaleY,
        0,
        0,
        0,
        opts?.cameraPos,
      );
      this.v3StudioFrontGripMesh.visible = true;
    } else {
      this.v3StudioFrontGripMesh.visible = false;
    }

    return {
      usedStudioFront: true,
      gripWorldPos: layout.gripWorldPos,
      fanWidthScale: layout.fanWidthScale,
    };
  }

  /**
   * Drives live felt-upward bounce lighting on seated rivals' faces/chins/hands during major card moments
   * (Q♠ crimson sting, War golden clash, Wild-8 glow). Zero extra draw calls!
   */
  public setEventLightBounce(r: number, g: number, b: number, intensity01: number): void {
    this.v3EventFlashUniform.value.set(
      Number.isFinite(r) ? r : 0,
      Number.isFinite(g) ? g : 0,
      Number.isFinite(b) ? b : 0,
      THREE.MathUtils.clamp(Number.isFinite(intensity01) ? intensity01 : 0, 0, 1.5),
    );
  }

  /**
   * Filters off-screen edge-bleeding side rivals cleanly during intimate Director shots
   * (`eyes_over_cards` isolates the focused North rival -> zero half-sliced eyeballs at x=0%/100%;
   * `whip_pan_chain` hides the opposite off-screen side rival -> zero chopped knees over props!).
   */
  public setDirectorSeatFilter(filter: {
    isolate?: 'north' | 'west' | 'east' | null;
    hide?: 'north' | 'west' | 'east' | null;
    isolatePlayerId?: string | null;
    hidePlayerIds?: ReadonlySet<string> | null;
  }): void {
    const nextIsolate = filter.isolate ?? null;
    const nextHide = filter.hide ?? null;
    const nextIsolatePlayerId = filter.isolatePlayerId ? filter.isolatePlayerId.trim().toLowerCase() : null;
    const nextHidePlayerIds =
      filter.hidePlayerIds && filter.hidePlayerIds.size > 0
        ? new Set(Array.from(filter.hidePlayerIds, (id) => id.trim().toLowerCase()))
        : null;
    const sameHideSet =
      (!this.directorHidePlayerIds && !nextHidePlayerIds) ||
      (Boolean(this.directorHidePlayerIds && nextHidePlayerIds) &&
        this.directorHidePlayerIds!.size === nextHidePlayerIds!.size &&
        Array.from(nextHidePlayerIds!).every((k) => this.directorHidePlayerIds!.has(k)));
    if (
      this.directorIsolateSeat === nextIsolate &&
      this.directorHideSeat === nextHide &&
      this.directorIsolatePlayerId === nextIsolatePlayerId &&
      sameHideSet
    ) {
      return;
    }
    this.directorIsolateSeat = nextIsolate;
    this.directorHideSeat = nextHide;
    this.directorIsolatePlayerId = nextIsolatePlayerId;
    this.directorHidePlayerIds = nextHidePlayerIds;
    this.updateV3BatchMeshes();
  }

  private isSlotDepartedHidden(slot: MountedPartnerSlot): boolean {
    return slot.seatDeparted && this.latestElapsedSec >= slot.departedHideAfterSec;
  }

  private isSlotFilteredByDirector(slot: MountedPartnerSlot): boolean {
    if (this.isSlotDepartedHidden(slot)) return true;
    const pid = slot.playerId.toLowerCase();
    if (this.directorIsolatePlayerId) {
      return pid !== this.directorIsolatePlayerId && slot.mascotId.toLowerCase() !== this.directorIsolatePlayerId && slot.compass !== this.directorIsolatePlayerId && slot.seat6Max !== this.directorIsolatePlayerId;
    }
    if (this.directorHidePlayerIds) {
      if (
        this.directorHidePlayerIds.has(pid) ||
        this.directorHidePlayerIds.has(slot.mascotId.toLowerCase()) ||
        (slot.seat6Max && this.directorHidePlayerIds.has(slot.seat6Max.toLowerCase()))
      ) {
        return true;
      }
    }
    if (this.directorIsolateSeat && slot.compass !== this.directorIsolateSeat) return true;
    if (this.directorHideSeat && slot.compass === this.directorHideSeat) return true;
    return false;
  }

  /**
   * Empty-Chair Seat Departure: when a rival busts ($0 Poker) or exits early (Old Maid),
   * plays a brief bust reaction (`bustReactionMs`, default 650ms) then vacates the chair cleanly
   * leaving an empty chair instead of a frozen empty-handed mannequin.
   */
  public setSeatDeparted(
    seatOrId: string,
    departed: boolean,
    opts?: { bustReactionMs?: number },
  ): boolean {
    const key = seatOrId.trim().toLowerCase();
    if (!key) return false;
    if (departed) {
      this.departedSeatKeys.add(key);
    } else {
      this.departedSeatKeys.delete(key);
    }
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return true;
    const reactionSec = Math.max(0, Math.min(2.0, (opts?.bustReactionMs ?? 650) / 1000));
    if (departed && !slot.seatDeparted) {
      slot.seatDeparted = true;
      slot.departedHideAfterSec = this.latestElapsedSec + reactionSec;
      if (reactionSec > 0.05) {
        this.triggerDirectorExpression(slot.playerId, 'busted_groan', Math.round(reactionSec * 1000));
        this.triggerDirectorAction(slot.playerId, 'poker_fold', Math.round(reactionSec * 1000));
      } else {
        this.updateV3BatchMeshes();
      }
    } else if (!departed && slot.seatDeparted) {
      slot.seatDeparted = false;
      slot.departedHideAfterSec = 0;
      this.updateV3BatchMeshes();
    }
    return true;
  }

  /** Zero-Voice Stage 8 inert compatibility stubs. */
  public setVocalEnvelopeProvider(_provider: ((mascotId?: MascotId) => number) | null): void {}
  public setRivalVocalEnvelope(_seatOrId: string, _amplitude01: number): void {}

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
    if (clamped <= 0.01) {
      slot.v3ThinkingPhase = 'idle';
    } else if (nextFalsePull || clamped >= 0.72) {
      slot.v3ThinkingPhase = 'considering_card';
    } else {
      slot.v3ThinkingPhase = 'scanning_hand';
    }
    return true;
  }

  /**
   * Drives rich Living AI deliberation beats ('idle' | 'scanning_hand' | 'considering_card' | 'committing')
   * synchronizing rival neck/head scanning nods, upper-torso lean-in, and tactile 3D in-fan card fiddling + false-pull decoys!
   */
  public setRivalThinkingState(
    seatOrId: string,
    phase: RivalThinkingPhase,
    opts?: { falsePull?: boolean; candidateSlot?: number; gestureKind?: RivalThinkingGestureKind | null },
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const prevPhase = slot.v3ThinkingPhase;
    slot.v3ThinkingPhase = phase;
    if (opts?.gestureKind !== undefined) {
      slot.v3ThinkingGestureKind = opts.gestureKind;
    } else if (phase === 'idle') {
      slot.v3ThinkingGestureKind = null;
    }
    if (typeof opts?.candidateSlot === 'number' && Number.isFinite(opts.candidateSlot)) {
      slot.v3CandidateSlot = Math.max(0, Math.round(opts.candidateSlot));
    } else if (phase === 'idle') {
      slot.v3CandidateSlot = null;
    }
    if (phase === 'idle') {
      slot.fidgetIntensity = 0;
      slot.fidgetFalsePull = false;
    } else {
      if (prevPhase !== phase) {
        slot.fidgetStartedAtSec = this.latestElapsedSec;
      }
      slot.fidgetIntensity = phase === 'scanning_hand' ? 0.68 : phase === 'considering_card' ? 0.96 : 1.0;
      slot.fidgetFalsePull =
        (Boolean(opts?.falsePull) && phase === 'considering_card') ||
        slot.v3ThinkingGestureKind === 'decoy_slide';
    }
    return true;
  }

  /**
   * Stage 6 #2 (Kill Robotic Rigidity): Trigger organic pre-action human thinking body language
   * (crisp onset blink, downward glance toward card fan, curious head-tilt, & gentle breathing weight shift).
   */
  public onRivalThinkingStart(seatOrId: string, durationMs = 1350): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const durSec = THREE.MathUtils.clamp((Number.isFinite(durationMs) ? durationMs : 1350) / 1000, 0.45, 3.8);
    const nowSec = this.latestElapsedSec;
    slot.preActionThinkingStartedSec = nowSec;
    slot.preActionThinkingUntilSec = nowSec + durSec;
    slot.preActionReleaseUntilSec = -10;
    // Natural 145ms saccade blink right as the rival shifts attention down to their hand
    slot.v3SaccadeBlinkUntilSec = Math.max(slot.v3SaccadeBlinkUntilSec, nowSec + 0.145);
    if (slot.v3ThinkingPhase === 'idle') {
      slot.v3ThinkingPhase = 'scanning_hand';
      slot.fidgetStartedAtSec = nowSec;
      slot.fidgetIntensity = Math.max(slot.fidgetIntensity, 0.68);
    }
    return true;
  }

  /**
   * Stage 6 #2: Smooth look-up toward target/felt & decisive micro-nod as the rival releases their card or action.
   */
  public onRivalActionRelease(seatOrId: string, targetSeatOrFelt?: string | 'felt' | 'player'): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    const nowSec = this.latestElapsedSec;
    slot.preActionThinkingUntilSec = -10;
    slot.preActionReleaseUntilSec = nowSec + 0.82;
    const rawTarget = (targetSeatOrFelt ?? 'felt').trim().toLowerCase();
    if (rawTarget === 'player' || rawTarget === 'human' || rawTarget === 'south' || rawTarget === 'you') {
      slot.preActionReleaseTarget = 'player';
    } else if (rawTarget === 'felt' || rawTarget === 'table' || rawTarget === 'pot' || rawTarget === 'discard') {
      slot.preActionReleaseTarget = 'felt';
    } else {
      const targetSlot = this.findSlotBySeatOrId(rawTarget);
      if (targetSlot && targetSlot.playerId !== slot.playerId) {
        slot.preActionReleaseTarget =
          targetSlot.group.position.x < slot.group.position.x - 0.12
            ? 'left'
            : targetSlot.group.position.x > slot.group.position.x + 0.12
              ? 'right'
              : 'felt';
      } else {
        slot.preActionReleaseTarget = 'felt';
      }
    }
    return true;
  }

  public getLiveRivalFidgetStates(): Map<
    string,
    {
      intensity: number;
      falsePull: boolean;
      elapsedSec: number;
      phase: RivalThinkingPhase;
      candidateSlot: number | null;
      isIdleStudyingHand: boolean;
      gestureKind?: RivalThinkingGestureKind | null;
    }
  > {
    const out = new Map<
      string,
      {
        intensity: number;
        falsePull: boolean;
        elapsedSec: number;
        phase: RivalThinkingPhase;
        candidateSlot: number | null;
        isIdleStudyingHand: boolean;
        gestureKind?: RivalThinkingGestureKind | null;
      }
    >();
    for (const slot of this.slots) {
      if (!slot.playerId) continue;
      const idleStudying =
        slot.v3ThinkingPhase === 'idle' &&
        slot.fidgetIntensity <= 0.01 &&
        slot.v3HabitMode === 'studying_hand';
      if (slot.fidgetIntensity > 0.01 || slot.v3ThinkingPhase !== 'idle' || idleStudying) {
        out.set(slot.playerId, {
          intensity: idleStudying ? 0.28 : slot.fidgetIntensity,
          falsePull: slot.fidgetFalsePull,
          elapsedSec: Math.max(
            0,
            this.latestElapsedSec - (idleStudying ? slot.breathPhaseOffset : slot.fidgetStartedAtSec),
          ),
          phase: slot.v3ThinkingPhase,
          candidateSlot: slot.v3CandidateSlot,
          isIdleStudyingHand: idleStudying,
          gestureKind: slot.v3ThinkingGestureKind,
        });
      }
    }
    return out;
  }

  public getLivingPostureDebugState(seatOrId: string): {
    compass: 'north' | 'west' | 'east';
    habitMode: MountedPartnerSlot['v3HabitMode'];
    thinkingPhase: RivalThinkingPhase;
    headTiltZ: number;
    headNodPitch: number;
    headTurnYaw: number;
    upperLeanZ: number;
    actionBurstRemainingSec: number;
    gazeX: number;
    gazeY: number;
    focalWatchActive: boolean;
    exprShockDefeat: number;
    exprSmugTense: number;
  } | null {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return null;
    return {
      compass: slot.compass,
      habitMode: slot.v3HabitMode,
      thinkingPhase: slot.v3ThinkingPhase,
      headTiltZ: slot.curV3HeadCuriosityTiltZ,
      headNodPitch: slot.curV3HeadNodPitch,
      headTurnYaw: slot.curV3HeadTurnYaw,
      upperLeanZ: slot.curV3UpperLeanZ,
      actionBurstRemainingSec: Math.max(0, slot.v3ActionBurstUntilSec - this.latestElapsedSec),
      gazeX: slot.curGazeX,
      gazeY: slot.curGazeY,
      focalWatchActive:
        this.latestElapsedSec >= slot.focalWatchStartSec && this.latestElapsedSec < slot.focalWatchUntilSec,
      exprShockDefeat: slot.curExprShockDefeat,
      exprSmugTense: slot.curExprSmugTense,
    };
  }

  /**
   * Stage 8 #1 Priority: Drives organic staggered eye-gaze & subtle 2.5D head-turn tracking across all watching seats
   * (works identically in Main 3D table AND 0-deg Studio Monitor/PiP passes!).
   */
  public trackTableFocalPoint(
    worldX: number,
    worldZ: number,
    durationSec = 1.35,
    opts?: {
      excludeSeatOrId?: string;
      kind?: MountedPartnerSlot['focalWatchPulseKind'];
      staggerSec?: number;
    },
  ): number {
    const nowSec = this.latestElapsedSec;
    const dur = THREE.MathUtils.clamp(Number.isFinite(durationSec) ? durationSec : 1.35, 0.2, 4.0);
    const kind = opts?.kind ?? 'board_reveal';
    const excluded = opts?.excludeSeatOrId ? this.findSlotBySeatOrId(opts.excludeSeatOrId) : null;
    let updated = 0;
    this.slots.forEach((slot, idx) => {
      if (this.isSlotDepartedHidden(slot)) return;
      if (excluded && slot.playerId === excluded.playerId) return;
      const isUrgentPokerBeat = kind === 'all_in' || kind === 'board_reveal';
      if (slot.isFolded && isUrgentPokerBeat) return;
      const stagger =
        opts?.staggerSec !== undefined
          ? Math.max(0, opts.staggerSec)
          : kind === 'flying_card'
            ? 0
            : 0.045 * idx + ((slot.speechCadenceSeed % 3) * 0.028);
      const sharpShift =
        kind !== 'flying_card' &&
        (nowSec >= slot.focalWatchUntilSec - 0.1 || Math.abs(worldX - slot.focalWatchX) > 0.22);
      slot.focalWatchX = THREE.MathUtils.clamp(Number.isFinite(worldX) ? worldX : 0, -1.6, 1.6);
      slot.focalWatchZ = THREE.MathUtils.clamp(Number.isFinite(worldZ) ? worldZ : 0, -1.2, 1.2);
      slot.focalWatchStartSec = nowSec + stagger;
      slot.focalWatchUntilSec = nowSec + stagger + dur;
      slot.focalWatchPulseKind = kind;
      if (sharpShift && nowSec > 0.4) {
        slot.v3SaccadeBlinkUntilSec = Math.max(slot.v3SaccadeBlinkUntilSec, nowSec + stagger + 0.13);
      }
      if (kind === 'all_in') {
        slot.impulseKind = 'thinking_hard';
        slot.impulseTriggeredAtSec = nowSec + stagger;
      }
      updated += 1;
    });
    return updated;
  }

  /**
   * Stage 8 #1 Priority + Stage 9 Check Tap: Distinct Poker & Go Fish micro-reactions
   * (Hit vs. Denial, All-In, Flop Hit, Fold, Check Double-Nod).
   */
  public triggerSeatMicroReaction(
    seatOrId: string,
    kind:
      | 'gofish_hit_donor'
      | 'gofish_hit_taker'
      | 'gofish_deny'
      | 'poker_all_in'
      | 'poker_flop_hit'
      | 'poker_fold'
      | 'poker_check_tap',
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot || this.isSlotDepartedHidden(slot)) return false;
    const nowSec = this.latestElapsedSec;
    if (kind === 'gofish_hit_donor') {
      slot.impulseKind = 'caught_groan';
      slot.impulseTriggeredAtSec = nowSec;
      slot.focalWatchX = 0;
      slot.focalWatchZ = 0.08;
      slot.focalWatchStartSec = nowSec;
      slot.focalWatchUntilSec = nowSec + 0.95;
      slot.focalWatchPulseKind = 'fold_drop';
      this.triggerDirectorExpression(slot.playerId, 'busted_groan', 950);
    } else if (kind === 'gofish_hit_taker') {
      slot.impulseKind = 'celebrate_nod';
      slot.impulseTriggeredAtSec = nowSec;
      slot.v3SaccadeBlinkUntilSec = Math.max(slot.v3SaccadeBlinkUntilSec, nowSec + 0.12);
      this.triggerDirectorExpression(slot.playerId, 'smug_win', 920);
    } else if (kind === 'gofish_deny') {
      slot.impulseKind = 'head_shake_deny';
      slot.impulseTriggeredAtSec = nowSec;
      slot.focalWatchX = 0;
      slot.focalWatchZ = -0.04;
      slot.focalWatchStartSec = nowSec + 0.18;
      slot.focalWatchUntilSec = nowSec + 1.05;
      slot.focalWatchPulseKind = 'board_reveal';
      this.triggerDirectorExpression(slot.playerId, 'tell_signature', 880);
    } else if (kind === 'poker_all_in') {
      slot.impulseKind = 'confident_lean';
      slot.impulseTriggeredAtSec = nowSec;
      this.triggerDirectorExpression(slot.playerId, 'smug_win', 1350);
    } else if (kind === 'poker_flop_hit') {
      slot.v3SaccadeBlinkUntilSec = Math.max(slot.v3SaccadeBlinkUntilSec, nowSec + 0.13);
      slot.impulseKind = 'celebrate_nod';
      slot.impulseTriggeredAtSec = nowSec + 0.14;
    } else if (kind === 'poker_fold') {
      slot.impulseKind = 'head_shake_deny';
      slot.impulseTriggeredAtSec = nowSec;
      slot.focalWatchX = slot.basePose.bustPos[0] * 0.5;
      slot.focalWatchZ = -0.06;
      slot.focalWatchStartSec = nowSec;
      slot.focalWatchUntilSec = nowSec + 0.85;
      slot.focalWatchPulseKind = 'fold_drop';
    } else if (kind === 'poker_check_tap') {
      // Stage 9: Crisp double-nod + downward glance onto the felt matching two subtle table check taps!
      slot.impulseKind = 'celebrate_nod';
      slot.impulseTriggeredAtSec = nowSec;
      slot.v3SaccadeBlinkUntilSec = Math.max(slot.v3SaccadeBlinkUntilSec, nowSec + 0.12);
      slot.focalWatchX = slot.basePose.bustPos[0] * 0.15;
      slot.focalWatchZ = 0.04;
      slot.focalWatchStartSec = nowSec;
      slot.focalWatchUntilSec = nowSec + 0.68;
      slot.focalWatchPulseKind = 'board_reveal';
    }
    return true;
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

  /**
   * Directs non-acting bystander seats to organically glance at the speaking/playing seat or center felt!
   */
  public setBystanderWatchTarget(target: BystanderWatchTarget | null): void {
    if (!target) {
      for (const slot of this.slots) {
        slot.socialLookTargetX = null;
        if (!slot.isActiveTurn && slot.directorGazeTarget === 'table') {
          slot.directorGazeTarget = null;
        }
      }
      return;
    }
    const targetSlot = target.seatId && target.seatId !== 'human' ? this.findSlotBySeatOrId(target.seatId) : null;
    const isCardLanded = target.eventKind === 'card_landed';
    const isHumanWatch = target.eventKind === 'human_turn' || target.seatId === 'human';
    for (const slot of this.slots) {
      if (targetSlot && slot.playerId === targetSlot.playerId) continue;
      if (isCardLanded) {
        slot.socialLookTargetX = 0;
        slot.directorGazeTarget = 'table';
      } else if (isHumanWatch) {
        slot.socialLookTargetX = null;
        slot.directorGazeTarget = 'player';
      } else if (targetSlot) {
        slot.socialLookTargetX = targetSlot.basePose.bustPos[0];
        slot.directorGazeTarget = 'table';
      }
    }
  }

  /**
   * Synchronizes multi-rival cross-table camaraderie beats (expressions + look-at glances across ALL seated rivals!).
   */
  public applyCamaraderieReactions(reactions: CamaraderieReaction[] | undefined): void {
    if (!reactions || reactions.length === 0) {
      this.lastCamaraderieSig = '';
      return;
    }
    const sig = reactions
      .map((r) => `${r.seatId}:${r.emotion}:${r.lookAtSeatId ?? ''}:${r.lookAtFelt ? '1' : '0'}:${r.durationMs}`)
      .join('|');
    if (sig === this.lastCamaraderieSig) return;
    this.lastCamaraderieSig = sig;

    for (const rx of reactions) {
      const slot = this.findSlotBySeatOrId(rx.seatId);
      if (!slot) continue;
      const dur = Math.max(500, Math.min(3200, Math.round(rx.durationMs || 1100)));
      const expr: DirectorExpressionKey =
        rx.emotion === 'smug' || rx.emotion === 'cheer'
          ? 'smug_win'
          : rx.emotion === 'shock'
            ? 'shock_jolt'
            : rx.emotion === 'wince'
              ? 'busted_groan'
              : 'tell_signature';
      this.triggerDirectorExpression(slot.playerId, expr, dur);
      if (rx.emotion === 'cheer') {
        this.triggerDirectorAction(slot.playerId, 'win_cheer', Math.min(1100, dur));
      }
      if (rx.lookAtFelt) {
        slot.directorGazeTarget = 'table';
        slot.socialLookTargetX = 0;
      } else if (rx.lookAtSeatId === 'human') {
        slot.directorGazeTarget = 'player';
        slot.socialLookTargetX = null;
      } else if (rx.lookAtSeatId) {
        const peer = this.findSlotBySeatOrId(rx.lookAtSeatId);
        if (peer && peer.playerId !== slot.playerId) {
          slot.socialLookTargetX = peer.basePose.bustPos[0];
          slot.directorGazeTarget = 'table';
        }
      }
      if (slot.isV3StopMotion) {
        this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
      }
    }
  }

  public getV3ActiveQuadDebugState(seatOrId: string): {
    activeQuadKey: string;
    westExprUrl: string;
    isWestExprLoaded: boolean;
  } | null {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return null;
    return {
      activeQuadKey: slot.v3ActiveQuadKey,
      westExprUrl: slot.v3WestExprUrl,
      isWestExprLoaded: Boolean(slot.v3WestExprUrl && this.v3ImageCache.get(slot.v3WestExprUrl)),
    };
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

  private tabledShowdownSeatIds = new Set<string>();

  private isSlotTabledAtShowdown(slot: LivingPartnerRigManager['slots'][number]): boolean {
    if (this.tabledShowdownSeatIds.size === 0) return false;
    return (
      this.tabledShowdownSeatIds.has(slot.playerId.toLowerCase()) ||
      this.tabledShowdownSeatIds.has(slot.compass.toLowerCase()) ||
      (slot.seat6Max ? this.tabledShowdownSeatIds.has(slot.seat6Max.toLowerCase()) : false)
    );
  }

  public setTabledShowdownSeatIds(ids: ReadonlySet<string> | null): void {
    const next = new Set<string>();
    if (ids) {
      for (const raw of ids) {
        const clean = raw.trim().toLowerCase();
        if (clean) next.add(clean);
      }
    }
    let changed = next.size !== this.tabledShowdownSeatIds.size;
    if (!changed) {
      for (const k of next) {
        if (!this.tabledShowdownSeatIds.has(k)) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;
    this.tabledShowdownSeatIds = next;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion) continue;
      const shouldRest =
        slot.handCount <= 0 ||
        slot.isFolded ||
        (slot.compass === 'north' && this.blackjackDealerActive) ||
        this.isSlotTabledAtShowdown(slot);
      slot.handPose = shouldRest ? 'table_rest' : 'card_cradle';
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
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

  public setBlackjackShoeShadowsVisible(active: boolean): void {
    const next = Boolean(active);
    if (this.blackjackShoeShadowsActive === next) return;
    this.blackjackShoeShadowsActive = next;
    if (this.slots.some((s) => s.isV3StopMotion)) {
      this.updateV3GroundingBatchGeometry(this.slots.filter((s) => s.isV3StopMotion));
    }
  }

  public setPokerNorthCupActive(active: boolean): void {
    const next = Boolean(active);
    if (this.pokerNorthCupActive === next) return;
    this.pokerNorthCupActive = next;
    for (const slot of this.slots) {
      if (!slot.isV3StopMotion || !slot.v3UsesExprAtlas || slot.v3FullSeatedSide) continue;
      // BUG-Q22-01 + sw_05 10/10-cast lock: ALL 10 cast members uniformly keep north_base/expr_core + north_grip_cap.webp
      // during North Poker idle (zero floating black wing-blobs on Beau, zero double hands across 10/10 cast, full live acting).
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
  }

  public setOnTextureReady(cb: (() => void) | null): void {
    this.onV3TextureReadyCb = cb;
  }

  /**
   * Kickstarts top-priority browser decode of the North Start-Screen hero rival (expr_core_2x2 + north_grip_cap)
   * at t=0ms in parallel with GLB/deck downloads so cold boot never shows an empty chair!
   */
  public preloadMascotNorthHero(mascotId: MascotId): void {
    const m = getMascotDef(mascotId);
    if (!m.v3CharDir) return;
    const useNativeHero = STAGE3_NATIVE_HERO_CAST.has(mascotId);
    const baseUrl =
      !useNativeHero && m.v3HasExprSheets
        ? `${m.v3CharDir}/expr_core_2x2.webp`
        : `${m.v3CharDir}/north_base.webp`;
    const gripUrl = `${m.v3CharDir}/north_grip_cap.webp`;
    // BUG-VS1-FINAL-07 FIX: On Start Screen cold boot, preload ONLY base + north_grip_cap!
    // Defer actions/table_rest strictly until active gameplay (`startGame()`) so cold boot stays < 8.00 MB!
    this.loadV3Image(baseUrl, () => {});
    this.loadV3Image(gripUrl, () => {});
  }

  public getUnreadyV3RivalIds(): Set<string> {
    const out = new Set<string>();
    for (const slot of this.slots) {
      if (slot.isV3StopMotion && !slot.v3BustPainted && slot.playerId) {
        out.add(slot.playerId);
      }
    }
    return out;
  }

  private castPrewarmScheduled = false;
  private castPrewarmTimer: ReturnType<typeof setTimeout> | null = null;

  public setLobbyMode(isLobby: boolean): void {
    const next = Boolean(isLobby);
    this.isLobbyMode = next;
    if (next) {
      // Stage 11 Round 2 (`step_145.png` 1-frame empty Hank Monitor #2 chair KILLER):
      // Quietly pre-warm all 10 cast `north_base.webp` plates into `v3ImageCache` 700ms after Lobby settles (0ms cold-deal flash!).
      if (
        !this.castPrewarmScheduled &&
        !this.disposed &&
        typeof window !== 'undefined' &&
        typeof Image !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        !/jsdom/i.test(navigator.userAgent) &&
        !isNavigatorOffline()
      ) {
        this.castPrewarmScheduled = true;
        this.castPrewarmTimer = setTimeout(() => {
          this.castPrewarmTimer = null;
          if (this.disposed || isNavigatorOffline()) return;
          for (const m of MASCOTS_CATALOG) {
            if (!m.v3CharDir) continue;
            const nb = `${m.v3CharDir}/north_base.webp`;
            if (!this.v3ImageCache.has(nb) && !this.v3FailedUrls.has(nb)) {
              this.loadV3Image(nb, () => {});
            }
          }
        }, 700);
      }
      this.directorIsolateSeat = null;
      this.directorHideSeat = null;
      for (const slot of this.slots) {
        slot.v3ActionBurstKey = null;
        slot.v3ActionBurstUntilSec = -10;
        slot.directorExprKey = null;
        slot.directorExprUntilSec = -10;
        slot.fidgetIntensity = 0;
        slot.fidgetFalsePull = false;
        slot.v3ThinkingPhase = 'idle';
      }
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
      // Stage 5 (#14): Keep held card fans calm & grounded on idle (no distracting breathing bob/rotation!),
      // coupling only real torso/species/reaction displacements!
      const liftGain = slot.v3FullSeatedSide ? 0.0 : 0.0;
      const leanGain = slot.v3FullSeatedSide ? 0.04 : 0.28;
      const bodyShiftY = slot.curSpeciesSinkY + liftGain * 0;
      const bodyShiftZ =
        slot.curLeanZ * leanGain +
        slot.curSpeciesLeanZ +
        Math.max(0, slot.curTorsoPitchX) * (slot.v3FullSeatedSide ? 0.02 : 0.10);

      const burstKey = slot.v3ActionBurstKey;
      const inActiveBurst = this.latestElapsedSec < slot.v3ActionBurstUntilSec;
      const isRearBust = !slot.v3FullSeatedSide;
      // BUG-P2-CLIP-02 FIX: ONLY hide rival held cards on true hands-off folds/cheers (`poker_fold`, `win_cheer`, D:1,0 / D:1,1)!
      // NEVER vanish an active non-folded Poker rival's 2 hole cards mid-preflop during `poker_bet`!
      const isSidePokerHandsOff =
        slot.v3FullSeatedSide &&
        inActiveBurst &&
        (burstKey === 'poker_fold' || burstKey === 'win_cheer');
      const isDramaHandsOff =
        isSidePokerHandsOff ||
        (isRearBust &&
          ((slot.v3ActiveQuadKey === 'D:1,0' || slot.v3ActiveQuadKey === 'D:1,1') ||
            (inActiveBurst && (burstKey === 'poker_fold' || burstKey === 'win_cheer'))));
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
      // Stage 8 [LEAD-S8A-05] + Stage 10 Auditor `gin_classic_cpu_turn_t1000ms.png` PAW-SANDWICH KILLER:
      // NEVER jerk/crush a Stage-3 Native Hero's (`north_base.webp`) or multi-card (`handCount >= 3`) fan +9.2cm sideways
      // (`spreadMult: 0.54`), which sheared Cleo's 10-card Gin fan off her paws with diagonal white card-edge tears!
      // Instead, keep the fan 100% locked inside both Layer-3 gripping paws with a crisp subtle +5mm flick impulse!
      const inNorthTuckBurst =
        isRearBust &&
        inActiveBurst &&
        (burstKey === 'toss_play' || burstKey === 'reach_draw');
      if (inNorthTuckBurst && (slot.isStage3NativeHero || slot.handCount >= 3)) {
        mods.set(slot.playerId, {
          shiftX: 0,
          shiftY: (burstKey === 'toss_play' ? 0.004 : -0.003) + bodyShiftY,
          shiftZ: (burstKey === 'toss_play' ? 0.005 : 0.003) + bodyShiftZ,
          spreadMult: 1.0,
        });
        continue;
      }
      const isActionQuadActive =
        isRearBust &&
        !slot.isStage3NativeHero &&
        slot.handCount < 3 &&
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
    if (slot.isV3StopMotion) {
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
    return true;
  }

  /**
   * Casino Royale Stare-Down physical tell choreography (100% solid BUG-065 frame-swapped stop-motion, ZERO paper warping!).
   * Supports all 6 poker tells: nervous_avert, double_blink, card_fidget, calm_lock, smug_slip, hollywood_reverse_tell.
   */
  public triggerStareDownTell(
    seatOrId: string,
    tellType: StareDownTellType,
    durationMs = 2400,
  ): boolean {
    const slot = this.findSlotBySeatOrId(seatOrId);
    if (!slot) return false;
    // Cleanly release any previous target slot first
    if (this.activeStareDown && this.activeStareDown.slotPlayerId !== slot.playerId) {
      this.releaseStareDownTell();
    }
    const durSec = THREE.MathUtils.clamp((Number.isFinite(durationMs) ? durationMs : 2400) / 1000, 0.45, 8.0);
    this.activeStareDown = {
      slotPlayerId: slot.playerId,
      seatOrId,
      tellType,
      startSec: this.latestElapsedSec,
      endSec: this.latestElapsedSec + durSec,
    };
    this.applyStareDownTellFrame(slot, this.latestElapsedSec);
    if (slot.isV3StopMotion) {
      this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
    }
    return true;
  }

  public releaseStareDownTell(): void {
    if (!this.activeStareDown) return;
    const prevId = this.activeStareDown.slotPlayerId;
    this.activeStareDown = null;
    const slot = this.slots.find((s) => s.playerId === prevId);
    if (slot) {
      slot.forcedBlinkOverride = null;
      slot.directorGazeTarget = null;
      slot.fidgetIntensity = 0;
      slot.fidgetFalsePull = false;
      if (slot.isV3StopMotion) {
        this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
      }
    }
  }

  public getActiveStareDownTell(): {
    slotPlayerId: string;
    seatOrId: string;
    tellType: StareDownTellType;
    remainingSec: number;
  } | null {
    if (!this.activeStareDown) return null;
    const rem = this.activeStareDown.endSec - this.latestElapsedSec;
    if (rem <= 0) return null;
    return {
      slotPlayerId: this.activeStareDown.slotPlayerId,
      seatOrId: this.activeStareDown.seatOrId,
      tellType: this.activeStareDown.tellType,
      remainingSec: rem,
    };
  }

  private applyStareDownTellFrame(slot: MountedPartnerSlot, elapsedSec: number): void {
    const sd = this.activeStareDown;
    if (!sd || sd.slotPlayerId !== slot.playerId) return;
    const age = Math.max(0, elapsedSec - sd.startSec);
    switch (sd.tellType) {
      case 'nervous_avert': {
        // Quick darting eye-avert: player -> table/chips -> player -> down at hand + nervous micro-expression
        if (age < 0.28) {
          slot.directorGazeTarget = 'player';
        } else if (age < 0.78) {
          slot.directorGazeTarget = 'pot';
        } else if (age < 1.06) {
          slot.directorGazeTarget = 'player';
        } else {
          slot.directorGazeTarget = 'hand';
        }
        slot.forcedBlinkOverride = null;
        slot.directorExprKey = age >= 0.24 && age < 1.35 ? 'tell_signature' : 'idle';
        slot.directorExprUntilSec = sd.endSec;
        slot.fidgetIntensity = 0.72;
        slot.fidgetFalsePull = false;
        break;
      }
      case 'double_blink': {
        // Two unmistakable crisp closed-lid blinks at 0.16..0.28s and 0.38..0.50s while facing player
        slot.directorGazeTarget = 'player';
        const isBlinkClosed = (age >= 0.16 && age <= 0.28) || (age >= 0.38 && age <= 0.50);
        slot.forcedBlinkOverride = isBlinkClosed ? 1.0 : 0.0;
        slot.directorExprKey = age >= 0.52 ? 'tell_signature' : 'idle';
        slot.directorExprUntilSec = sd.endSec;
        slot.fidgetIntensity = 0.25;
        slot.fidgetFalsePull = false;
        break;
      }
      case 'card_fidget': {
        // Nervous card-fan tremor + subtle false-pull jitter while glancing down & up
        slot.directorGazeTarget = age < 0.42 || (age >= 0.95 && age < 1.38) ? 'hand' : 'player';
        slot.forcedBlinkOverride = null;
        slot.directorExprKey = 'tell_signature';
        slot.directorExprUntilSec = sd.endSec;
        slot.fidgetIntensity = 1.0;
        slot.fidgetFalsePull = true;
        break;
      }
      case 'calm_lock': {
        // Icy Casino Royale unblinking stone stare locked dead on player
        slot.directorGazeTarget = 'player';
        slot.forcedBlinkOverride = 0.0;
        slot.directorExprKey = 'idle';
        slot.directorExprUntilSec = sd.endSec;
        slot.fidgetIntensity = 0;
        slot.fidgetFalsePull = false;
        break;
      }
      case 'smug_slip': {
        // Involuntary half-second corner smirk at 0.32..0.88s before snapping back to stoic poker face!
        slot.directorGazeTarget = 'player';
        slot.forcedBlinkOverride = null;
        slot.directorExprKey = age >= 0.32 && age <= 0.88 ? 'smug_win' : 'idle';
        slot.directorExprUntilSec = sd.endSec;
        slot.fidgetIntensity = 0.12;
        slot.fidgetFalsePull = false;
        break;
      }
      case 'hollywood_reverse_tell': {
        // Theatrical fake nervous avert + blink (0..0.68s) that breaks into a cold predatory 'smug_win' lock on the player!
        if (age < 0.68) {
          slot.directorGazeTarget = 'pot';
          slot.forcedBlinkOverride = age >= 0.24 && age <= 0.36 ? 1.0 : 0.0;
          slot.directorExprKey = 'tell_signature';
          slot.fidgetIntensity = 0.55;
          slot.fidgetFalsePull = false;
        } else {
          slot.directorGazeTarget = 'player';
          slot.forcedBlinkOverride = 0.0;
          slot.directorExprKey = 'smug_win';
          slot.fidgetIntensity = 0;
          slot.fidgetFalsePull = false;
        }
        slot.directorExprUntilSec = sd.endSec;
        break;
      }
    }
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
    if (rival.playerId.toLowerCase() === 'dealer' || rival.seatCompass6Max === 'north') {
      return 'north';
    }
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
      let localMin: THREE.Vector3;
      let localMax: THREE.Vector3;
      if (slot.isV3StopMotion) {
        if (slot.isStage3NativeHero && slot.v3FullSeatedSide) {
          // Exact head/ear bounding box computed directly from our undistorted 864x1152 side profile (ZERO headless body-only PiPs!)
          const topP = LivingPartnerRigManager.sampleV3SeatedProfile(slot, 0.045);
          const botP = LivingPartnerRigManager.sampleV3SeatedProfile(slot, 0.430);
          localMin = new THREE.Vector3(-0.19, botP.ly, -0.09);
          localMax = new THREE.Vector3(0.19, topP.ly, 0.04);
        } else {
          const spec = V3_SPECIES_HEAD_BOUNDS[slot.mascotId];
          if (spec) {
            const b = slot.v3FullSeatedSide ? spec.side : spec.north;
            const minX = slot.v3MirrorX ? -b[1] : b[0];
            const maxX = slot.v3MirrorX ? -b[0] : b[1];
            localMin = new THREE.Vector3(minX, b[2], b[4]);
            localMax = new THREE.Vector3(maxX, b[3], b[5]);
          } else {
            localMin = slot.v3FullSeatedSide
              ? new THREE.Vector3(-0.18, 0.23, -0.09)
              : new THREE.Vector3(-0.22, -0.01, -0.045);
            localMax = slot.v3FullSeatedSide
              ? new THREE.Vector3(0.18, 0.52, 0.025)
              : new THREE.Vector3(0.22, 0.31, 0.055);
          }
        }
      } else if (slot.isFullSeated) {
        localMin = new THREE.Vector3(-0.15, 0.36, -0.19);
        localMax = new THREE.Vector3(0.15, 0.65, -0.04);
      } else {
        localMin = new THREE.Vector3(-0.15, -0.01, -0.05);
        localMax = new THREE.Vector3(0.15, 0.27, 0.08);
      }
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
    this.v3BatchEyeUniforms.slotCount.value = targetSlots;
    // Clear existing slots so resized canvases are guaranteed to repaint cleanly on the upcoming sync
    if (this.slots.length > 0) this.clearSlots();

    // Scale per-slot batch resolution cleanly when expanding 3 -> 5 slots for 6-Max (<= 72 MB Desktop / HiDPI VRAM!)
    const isMobileBatch = this.v3BustSlotW <= 768;
    const activeBustW = targetSlots === 5 ? (isMobileBatch ? 480 : 640) : this.v3BustSlotW;
    const activeBustH = targetSlots === 5 ? (isMobileBatch ? 640 : 800) : this.v3BustSlotH;
    const activeGripW = targetSlots === 5 ? (isMobileBatch ? 320 : 384) : this.v3GripSlotW;
    const activeGripH = targetSlots === 5 ? (isMobileBatch ? 448 : 512) : this.v3GripSlotH;
    const activeNdDim = targetSlots === 5 ? 256 : isMobileBatch ? 256 : 512;

    this.v3BustBatchCanvas.width = activeBustW * targetSlots;
    this.v3BustBatchCanvas.height = activeBustH;
    this.v3TexelStepUniform.value.set(
      1 / Math.max(1, this.v3BustBatchCanvas.width),
      1 / Math.max(1, activeBustH),
    );
    this.v3NdBatchCanvas.width = activeNdDim * targetSlots;
    this.v3NdBatchCanvas.height = activeNdDim;
    const ndResizeCtx = this.v3NdBatchCanvas.getContext('2d');
    if (ndResizeCtx) {
      ndResizeCtx.fillStyle = 'rgb(128,128,0)';
      ndResizeCtx.fillRect(0, 0, this.v3NdBatchCanvas.width, this.v3NdBatchCanvas.height);
    }
    const oldNdTex = this.v3NdBatchTex;
    this.v3NdBatchTex = new THREE.CanvasTexture(this.v3NdBatchCanvas);
    this.v3NdBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3NdBatchTex.generateMipmaps = false;
    this.v3NdBatchTex.minFilter = THREE.LinearFilter;
    this.v3NdBatchTex.magFilter = THREE.LinearFilter;
    this.v3NdMapUniform.value = this.v3NdBatchTex;
    oldNdTex.dispose();
    const oldBustTex = this.v3BustBatchTex;
    this.v3BustBatchTex = new THREE.CanvasTexture(this.v3BustBatchCanvas);
    this.v3BustBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3BustBatchTex.premultiplyAlpha = true;
    this.v3BustBatchTex.generateMipmaps = true;
    this.v3BustBatchTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.v3BustBatchTex.magFilter = THREE.LinearFilter;
    this.v3BustBatchTex.anisotropy = 16;
    this.v3BustBatchMat.map = this.v3BustBatchTex;
    this.v3BustBatchMat.needsUpdate = true;
    oldBustTex.dispose();

    this.v3GripBatchCanvas.width = activeGripW * targetSlots;
    this.v3GripBatchCanvas.height = activeGripH;
    const oldGripTex = this.v3GripBatchTex;
    this.v3GripBatchTex = new THREE.CanvasTexture(this.v3GripBatchCanvas);
    this.v3GripBatchTex.colorSpace = THREE.NoColorSpace;
    this.v3GripBatchTex.premultiplyAlpha = true;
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

    // Stage 3 (#4): Neutral-daylight ambient tint (<= 6% tasteful color temperature — zero muddy green/orange washes!)
    if (worldId === 'aquarium_slate') {
      this.v3AmbientTintUniform.value.setRGB(1.02, 0.99, 0.95);
    } else if (
      worldId === 'velvet_club' ||
      worldId === 'conservatory_hearth' ||
      worldId === 'pullman_express'
    ) {
      this.v3AmbientTintUniform.value.setRGB(1.03, 0.99, 0.95);
    } else if (worldId === 'kitchen_morning') {
      this.v3AmbientTintUniform.value.setRGB(1.00, 1.01, 1.02);
    } else if (worldId === 'park_bench') {
      this.v3AmbientTintUniform.value.setRGB(1.00, 1.00, 0.99);
    } else {
      this.v3AmbientTintUniform.value.setRGB(1.0, 1.0, 1.0);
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

  private resolveSlotReactionQuad(slot: MountedPartnerSlot): { col: 0 | 1; row: 0 | 1 } | null {
    // Only the 5 collar-registered 1360px+ sheets share exact 0.0px hand/arm pixel alignment with north_base.webp;
    // the remaining 5 cast stay on crisp 1024px north_base.webp driven by evalV3LivingEye mood.zw (0 4-hand jumps!).
    const hasCollarRegisteredReact =
      slot.mascotId === 'barnaby' ||
      slot.mascotId === 'vesper' ||
      slot.mascotId === 'bramwell' ||
      slot.mascotId === 'clover' ||
      slot.mascotId === 'mochi';
    if (!hasCollarRegisteredReact) {
      return null;
    }
    const activeExpr =
      slot.directorExprKey && this.latestElapsedSec <= slot.directorExprUntilSec
        ? slot.directorExprKey
        : null;
    if (activeExpr === 'shock_jolt' || slot.curExprShockDefeat >= 0.28) {
      return { col: 1, row: 1 };
    }
    if (activeExpr === 'busted_groan' || slot.curExprShockDefeat <= -0.28) {
      return { col: 0, row: 1 };
    }
    if (activeExpr === 'smug_win' || slot.curExprSmugTense >= 0.28) {
      return { col: 1, row: 0 };
    }
    if (
      activeExpr === 'tell_signature' ||
      activeExpr === 'sweat_pressure' ||
      slot.curExprSmugTense <= -0.28 ||
      slot.activeVisualTell === 'sweat_spike' ||
      slot.temperament === 'tilted'
    ) {
      return { col: 0, row: 0 };
    }
    return null;
  }

  private refreshV3SlotFrameNow(slot: MountedPartnerSlot, _elapsedSec: number): void {
    if (!slot.isV3StopMotion || slot.v3BatchIdx < 0) return;
    if (slot.isStage3NativeHero) {
      const shouldRestEmptyHands =
        slot.handCount <= 0 ||
        Boolean(slot.isFolded) ||
        this.isSlotTabledAtShowdown(slot) ||
        (slot.compass === 'north' && this.blackjackDealerActive);
      const wantTableRest = shouldRestEmptyHands && Boolean(slot.v3TableRestUrl);
      const wantFoldedDim = Boolean(slot.isFolded) && !this.blackjackDealerActive;

      // Stage 13 [DELIVERABLE 1]: Live 1536x1536 waist-up reaction swap on Main North 0° Stage (including 2P Classic War, Solo 1P BJ, 2P Hold'em, Go Fish)!
      const reactQuad = !slot.v3FullSeatedSide && !slot.isFolded ? this.resolveSlotReactionQuad(slot) : null;
      if (reactQuad && slot.v3CharDir) {
        const reactUrl = `${slot.v3CharDir}/expr_react_2x2.webp`;
        const reactImg = this.v3ImageCache.get(reactUrl);
        if (reactImg && reactImg.naturalWidth > 0) {
          const rKey = `S3:react:${reactQuad.col},${reactQuad.row}${wantFoldedDim ? ':F' : ''}`;
          if (rKey !== slot.v3ActiveQuadKey) {
            slot.v3ActiveQuadKey = rKey;
            this.paintV3BustSlot(
              slot.v3BatchIdx,
              reactImg,
              true,
              reactQuad.col,
              reactQuad.row,
              undefined,
              undefined,
              wantFoldedDim ? { foldedDim: true } : undefined,
            );
          }
          return;
        } else if (!isNavigatorOffline() && !this.v3FailedUrls.has(reactUrl)) {
          this.loadV3Image(reactUrl, () => {
            this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
          });
        }
      }

      const targetUrl = wantTableRest ? slot.v3TableRestUrl : slot.v3BaseUrl;
      const key = `S3:${wantTableRest ? 'rest' : 'cradle'}${wantFoldedDim ? ':F' : ''}`;
      const cachedImg = this.v3ImageCache.get(targetUrl);
      if (cachedImg) {
        if (key !== slot.v3ActiveQuadKey) {
          slot.v3ActiveQuadKey = key;
          this.paintV3BustSlot(
            slot.v3BatchIdx,
            cachedImg,
            false,
            0,
            0,
            undefined,
            undefined,
            wantFoldedDim ? { foldedDim: true } : undefined,
          );
        }
      } else if (!isNavigatorOffline() && !this.v3FailedUrls.has(targetUrl)) {
        // Stage 11 Round 2 (`[S11R2-C8-01]` Empty Hank Chair in Monitor #2 at t=800ms KILLER):
        // Trigger async load on BOTH `north_table_rest` AND `north_base` cache misses, immediately falling back to whichever sibling plate is decoded!
        this.loadV3Image(targetUrl, () => {
          this.refreshV3SlotFrameNow(slot, this.latestElapsedSec);
        });
        const altUrl = wantTableRest ? slot.v3BaseUrl : slot.v3TableRestUrl;
        const fallbackImg = (altUrl ? this.v3ImageCache.get(altUrl) : undefined) ?? this.v3ImageCache.get(slot.v3BaseUrl);
        const fallbackKey = `S3:${wantTableRest ? 'cradle_fb' : 'rest_fb'}${wantFoldedDim ? ':F' : ''}`;
        if (fallbackImg && fallbackKey !== slot.v3ActiveQuadKey) {
          slot.v3ActiveQuadKey = fallbackKey;
          this.paintV3BustSlot(
            slot.v3BatchIdx,
            fallbackImg,
            false,
            0,
            0,
            undefined,
            undefined,
            wantFoldedDim ? { foldedDim: true } : undefined,
          );
        }
      }
      return;
    }

  }

  public syncRivals(
    rivals: VisualRivalSeat[],
    seatPoses: SeatPoseSpec[],
    worldId: CanonicalWorldId,
    isPortrait = false,
    tableLayoutMode: TableLayoutMode = 'classic_4',
  ): Map<
    string,
    {
      pos: THREE.Vector3;
      rotY: number;
      isV3GripLocked?: boolean;
      fanWidthScale?: number;
      isTextureReady?: boolean;
    }
  > {
    if (!this.root.visible) {
      const handAnchors = new Map<
        string,
        {
          pos: THREE.Vector3;
          rotY: number;
          isV3GripLocked?: boolean;
          fanWidthScale?: number;
          isTextureReady?: boolean;
        }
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

    const hasDealerOrExplicitNorth = rivals.some(
      (r) =>
        r.playerId.toLowerCase() === 'dealer' ||
        (r.seatCompass ?? r.compass) === 'north' ||
        r.seatCompass6Max === 'north',
    );
    const resolveSeatPoseAt = (_r: VisualRivalSeat, idx: number, fallbackCompass: 'north' | 'west' | 'east'): SeatPoseSpec => {
      if ((is6Max && rivals.length >= 4) || (hasDealerOrExplicitNorth && seatPoses.length === rivals.length)) {
        const direct = seatPoses[idx];
        if (direct) return direct;
      }
      return this.resolvePoseForCompass(fallbackCompass, seatPoses, idx);
    };

    const resolveSeat6Max = (idx: number, pose: SeatPoseSpec): SeatCompass6Max | undefined => {
      if (!is6Max || rivals.length < 4) return undefined;
      return pose.compass6Max ?? (['west_near', 'west_far', 'north', 'east_far', 'east_near'][idx] as SeatCompass6Max);
    };

    const rosterChanged =
      this.slots.length !== rivals.length ||
      rivals.some((r, idx) => {
        const s = this.slots[idx];
        const nextCompass = this.resolveCompassDirection(r, idx, rivals.length);
        const pose = resolveSeatPoseAt(r, idx, nextCompass);
        const next6 = resolveSeat6Max(idx, pose);
        return (
          !s ||
          s.mascotId !== r.mascotId ||
          s.playerId !== r.playerId ||
          s.compass !== nextCompass ||
          s.seat6Max !== next6
        );
      });

    if (rosterChanged) {
      this.clearSlots();

      rivals.forEach((r, idx) => {
        const rawCompass = this.resolveCompassDirection(r, idx, rivals.length);
        const pose = resolveSeatPoseAt(r, idx, rawCompass);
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
        const gripUrl = slot.v3GripUrl;
        this.clearV3BatchSlot(bIdx);
        slot.v3BustPainted = typeof Image === 'undefined';
        this.loadV3Image(baseUrl, (img) => {
          const curSlot = this.slots[bIdx];
          if (!curSlot || curSlot.v3BaseUrl !== baseUrl) return;
          if (curSlot.v3WestExprUrl && this.v3ImageCache.get(curSlot.v3WestExprUrl)) {
            this.refreshV3SlotFrameNow(curSlot, this.latestElapsedSec);
            return;
          }
          const quadPart = curSlot.v3ActiveQuadKey.includes(':')
            ? curSlot.v3ActiveQuadKey.split(':')[1]
            : curSlot.v3ActiveQuadKey;
          const [cStr, rStr] = quadPart.split(',');
          this.paintV3BustSlot(bIdx, img, curSlot.v3UsesExprAtlas, Number(cStr) || 0, Number(rStr) || 0);
        });
        this.loadV3Image(gripUrl, (img) => {
          const curSlot = this.slots[bIdx];
          if (!curSlot || curSlot.v3GripUrl !== gripUrl) return;
          this.paintV3GripSlot(bIdx, img);
        });
        if (slot.v3WestExprUrl && !isNavigatorOffline()) {
          const westExprUrl = slot.v3WestExprUrl;
          this.loadV3Image(westExprUrl, () => {
            const curSlot = this.slots[bIdx];
            if (!curSlot || curSlot.v3WestExprUrl !== westExprUrl) return;
            this.refreshV3SlotFrameNow(curSlot, this.latestElapsedSec);
          });
        }
        // Stage 4 Gold Master [e769921b Cold-Boot 5-Up Monitor #3-#5 FIX]:
        // Eagerly stream north_base/north_grip/north_nd in parallel for ALL seated side rivals from t=0ms
        // so 2-Up / 3-Up / 5-Up TV Monitors NEVER render empty water on cold boot!
        if (slot.v3FullSeatedSide && slot.v3CharDir && !isNavigatorOffline()) {
          const nb = `${slot.v3CharDir}/north_base.webp`;
          const ng = `${slot.v3CharDir}/north_grip_cap.webp`;
          const nd = `${slot.v3CharDir}/north_nd.webp`;
          if (!this.v3ImageCache.has(nb) && !this.v3FailedUrls.has(nb)) {
            this.loadV3Image(nb, () => {
              this.studioFrontPaintedBustKey = '';
            });
          }
          if (!this.v3ImageCache.has(ng) && !this.v3FailedUrls.has(ng)) {
            this.loadV3Image(ng, () => {
              this.studioFrontPaintedGripKey = '';
            });
          }
          if (!this.v3ImageCache.has(nd) && !this.v3FailedUrls.has(nd)) {
            this.loadV3Image(nd, () => {
              this.studioFrontPaintedNdKey = '';
            });
          }
        }
      }
    }

    this.proxyGroup.clear();
    const handAnchors = new Map<
      string,
      {
        pos: THREE.Vector3;
        rotY: number;
        isV3GripLocked?: boolean;
        fanWidthScale?: number;
        isTextureReady?: boolean;
      }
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

      slot.playerId = rival.playerId;
      slot.handCount = rival.handCount;
      slot.isFolded = Boolean(rival.isFolded);
      // Stage 13 [BUG-TESTER-13]: Active card-holders (handCount > 0) NEVER drop into table_rest while holding cards (kills 4-Arm Gus in 2P Hold'em!)
      const wantTableRestPose =
        (compass === 'north' && this.blackjackDealerActive) ||
        this.isSlotTabledAtShowdown(slot) ||
        rival.handCount <= 0 ||
        Boolean(rival.isFolded) ||
        (rival.handPose === 'table_rest' && rival.handCount <= 0);
      slot.handPose = wantTableRestPose ? 'table_rest' : 'card_cradle';
      slot.worldId = worldId;
      slot.basePose = pose;
      slot.activeTellKind = rival.activeTellKind;
      // Trigger readable 3-beat stop-motion draw/toss action burst (1.08s Anticipation -> Action -> Settle; zero 0.44s flicker pop!)
      if (slot.v3WasActiveTurn !== rival.isActiveTurn && slot.v3ActionsUrl) {
        if (rival.isActiveTurn) {
          slot.v3ActionBurstKey = null;
          slot.v3ActionBurstUntilSec = this.latestElapsedSec + 1.08;
        }
      }
      slot.v3WasActiveTurn = rival.isActiveTurn;
      slot.isActiveTurn = rival.isActiveTurn;
      slot.isSelectedTarget = Boolean(rival.isSelectedTarget);
      slot.isDeliberatingHeavy = Boolean(rival.isDeliberatingHeavy);
      if (rival.thinkingPhase && rival.thinkingPhase !== slot.v3ThinkingPhase) {
        this.setRivalThinkingState(slot.playerId, rival.thinkingPhase, {
          falsePull: Boolean(rival.isDeliberatingHeavy && rival.thinkingPhase === 'considering_card'),
        });
      } else if (!rival.isActiveTurn && rival.thinkingPhase === undefined && slot.v3ThinkingPhase !== 'idle' && slot.fidgetIntensity <= 0.01) {
        slot.v3ThinkingPhase = 'idle';
      }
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

      const isShortLandscape =
        !isPortrait &&
        typeof window !== 'undefined' &&
        (window.innerHeight || 800) < 500 &&
        (window.innerWidth || 1280) > (window.innerHeight || 800);
      // Apply Portrait side-seat tuck for BOTH 3P (2 rivals: West+East) AND 4P (3 rivals) so 3P Go Fish never pushes Gus/Hank outward to Desktop +-0.725m!
      slot.v3PortraitTuck = isPortrait && this.slots.length >= 2;
      slot.isPortraitViewport = isPortrait;
      const portraitBustScale =
        compass === 'north'
          ? isPortrait
            ? 0.94
            : isShortLandscape
              ? 0.90
              : 0.96
          : slot.v3FullSeatedSide
            ? slot.seat6Max === 'west_far' || slot.seat6Max === 'east_far'
              ? isPortrait
                ? 0.92
                : isShortLandscape
                  ? 0.94
                  : 0.96
              : slot.seat6Max === 'west_near' || slot.seat6Max === 'east_near'
                ? isPortrait
                  ? 0.90
                  : isShortLandscape
                    ? 0.86
                    : 0.89
                : isPortrait && this.slots.length >= 2
                  ? 0.96
                  : isShortLandscape
                    ? 0.96
                    : 1.00
            : isPortrait && this.slots.length >= 2
              ? 0.88
              : isShortLandscape
                ? 0.90
                : 0.98;
      slot.portraitBustScale = portraitBustScale;
      slot.landscapeYOffset = isShortLandscape ? -0.020 : 0;
      slot.bustPivot.scale.setScalar(portraitBustScale);

      const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
      slot.bustPivot.position.set(rest.x, rest.y, rest.z);
      slot.bustPivot.rotation.set(0, rest.yaw, 0);
      slot.curTorsoYawDelta = compass === 'north' ? 0 : rest.yaw - pose.rotY;

      slot.v3ThinkingGestureKind = rival.thinkingGestureKind ?? null;
      slot.temperament = rival.temperament ?? slot.explicitTemperament ?? 'calm';
      slot.activeVisualTell = rival.activeVisualTell ?? null;
      // Sync Empty-Chair Seat Departure from Gameplay telemetry OR explicit Director setSeatDeparted.
      // Plate 05 P0 defense-in-depth: NEVER vacate a live Poker rival who is still holding cards (`handCount > 0`)
      // and NOT explicitly eliminated (e.g. an All-In player with `stackChips === 0` mid-runout!).
      const telemetryDepartedSafe = Boolean(
        rival.seatDeparted &&
          (Boolean(rival.isEliminated) || rival.handCount <= 0),
      );
      const isDepartedFlag = Boolean(
        telemetryDepartedSafe ||
          this.departedSeatKeys.has(rival.playerId.toLowerCase()) ||
          (slot.seat6Max && this.departedSeatKeys.has(slot.seat6Max.toLowerCase())) ||
          this.departedSeatKeys.has(slot.compass),
      );
      if (isDepartedFlag && !slot.seatDeparted) {
        slot.seatDeparted = true;
        slot.departedHideAfterSec = this.latestElapsedSec + 0.65;
      } else if (!isDepartedFlag && slot.seatDeparted) {
        slot.seatDeparted = false;
        slot.departedHideAfterSec = 0;
      }
      // Lazy-stream baked North Star Normal+Depth map for this seated rival (0 KB in initial PWA boot, 0 HTTP 404s!)
      if (slot.isV3StopMotion && slot.v3BatchIdx >= 0) {
        this.requestV3SlotNormalDepth(slot);
      }
      // In 2P games (1 rival), only display the etched brass coaster on the rival's actual turn — never as an unlabeled disc during the human's turn,
      // and NEVER leave a stray green-brass coaster disc on the rail during Steep Above-Table Overhead ([BUG-RM4-05]!)
      slot.turnCoasterMesh.visible =
        this.v3OverheadFeatherUniform.value < 0.65 &&
        !this.isSlotDepartedHidden(slot) &&
        (rival.isActiveTurn ||
          (rivals.length > 1 && (rival.isSelectedTarget || rival.isTargetable)));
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
        rival.isSelectedTarget ? '#C89B4C' : rival.isActiveTurn ? '#B88D44' : '#7D6336',
      );
      slot.turnCoasterMat.emissive.set(
        rival.isSelectedTarget ? '#2C1B05' : rival.isActiveTurn ? '#1E1204' : '#000000',
      );
      slot.turnCoasterMesh.scale.setScalar(rival.isSelectedTarget ? 1.04 : 1.0);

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

      const v3RestForFan = slot.isV3StopMotion
        ? LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle)
        : null;
      const fanYaw = slot.isV3StopMotion && v3RestForFan
        ? v3RestForFan.yaw
        : compass === 'west'
          ? 1.28
          : compass === 'east'
            ? -1.28
            : 0.0;
      if (slot.isV3StopMotion) {
        // Compute EXACT world-space card-fan anchor directly from the 3D cylindrical surface at measured grip pixels!
        // Placed tightly at V3_CARD_FAN_Z_OFFSET (+0.012m) while Layer-3 v3GripBatchMesh wraps co-planar at +0.008m ahead (+0.020m)!
        slot.bustPivot.updateMatrixWorld(true);
        const isHectorNorth2Card =
          !slot.v3FullSeatedSide &&
          compass === 'north' &&
          slot.mascotId === 'bramwell' &&
          rival.handCount > 0 &&
          rival.handCount <= 2;
        const [gu, gv] = isHectorNorth2Card ? [0.338, 0.816] : slot.v3GripUv;
        const gripNx = (slot.v3MirrorX ? -(gu - 0.5) : gu - 0.5) * 2.0;
        const sideFanClearZ = 0;
        const surf = LivingPartnerRigManager.sampleV3SurfacePoint(
          slot,
          gripNx,
          gv,
          V3_CARD_FAN_Z_OFFSET + sideFanClearZ,
        );
        const gripWorld = new THREE.Vector3(surf.lx, surf.ly, surf.lz).applyMatrix4(
          slot.bustPivot.matrixWorld,
        );
        const isTwoCardHold = rival.handCount > 0 && rival.handCount <= 2;
        if (slot.v3FullSeatedSide) {
          // VS1-FINAL-04 FIX: Apply downward paw-nest (`-0.016m`) to cupped-paw side/wing seats on 2-card Poker holds,
          // EXCEPT Glimmer (`pip`), whose upward thumb-talon in west_grip_cap already grips the lower edge cleanly at 0.0!
          if (isTwoCardHold) {
            if (slot.mascotId !== 'pip') {
              gripWorld.y -= 0.016;
            }
          } else if (slot.mascotId === 'barnaby') {
            // [BUG-PLAY-OM-01] Keep Gus's side-seat fan nested snugly against his cuffed forearm & cupped trotter (zero detached hoof tip!)
            gripWorld.y -= 0.008;
          } else if (isPortrait && (compass === 'west' || compass === 'east')) {
            gripWorld.y += 0.008;
          }
        } else if (compass === 'north') {
          // Stage 14 P0 Paw-Sandwich Lock: Preserve >= 0.062..0.078m table-bolster clearance (Tests #10 & #33)
          // while pairing with baseHeightY = 0.42 * cardH so cards sit strictly above every character's palmFloor!
          const minNorthFanY = isTwoCardHold
            ? worldId === 'pullman_express' || worldId === 'velvet_club'
              ? 0.056
              : 0.044
            : worldId === 'pullman_express'
              ? 0.078
              : worldId === 'velvet_club'
                ? 0.076
                : 0.062;
          if (gripWorld.y < minNorthFanY) {
            gripWorld.y = minNorthFanY;
          }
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
          isTextureReady: slot.v3BustPainted,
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
    _rimCol: THREE.Color,
    _bounceCol: THREE.Color,
    seat6Max?: SeatCompass6Max,
  ): MountedPartnerSlot {
    const mascot = getMascotDef(rival.mascotId);
    const isV3StopMotion = Boolean(mascot.v3CharDir);
    const isStage3NativeHero = isV3StopMotion && STAGE3_NATIVE_HERO_CAST.has(mascot.id);
    const isCenterNorth = seat6Max === 'north' || (!seat6Max && compass === 'north');
    const useWestPlate = isV3StopMotion && !isCenterNorth && Boolean(mascot.v3HasWestSeat);
    const v3UsesExprAtlas = false;
    const v3MirrorX = isV3StopMotion && compass === 'east' && useWestPlate;
    const group = new THREE.Group();
    group.name = `LivingPartner_${mascot.id}`;
    const blinkUniform = { value: 0.0 };
    const v3CharDir = mascot.v3CharDir ?? '';
    const v3BaseUrl = v3CharDir ? (useWestPlate ? `${v3CharDir}/west_3q.webp` : `${v3CharDir}/north_base.webp`) : '';
    const v3TableRestUrl = v3CharDir && isStage3NativeHero ? (useWestPlate ? `${v3CharDir}/west_table_rest.webp` : `${v3CharDir}/north_table_rest.webp`) : '';
    const v3GripUrl = v3CharDir ? (useWestPlate ? `${v3CharDir}/west_grip_cap.webp` : `${v3CharDir}/north_grip_cap.webp`) : '';
    const v3BatchIdx = isV3StopMotion ? Math.min(this.v3BatchSlots - 1, index) : -1;
    const gripRig = V3_GRIP_RIGS[mascot.id];
    const v3FullSeatedSide = Boolean(useWestPlate && gripRig?.westFullSeated);
    const v3QuadW = v3FullSeatedSide ? (gripRig?.westWidth ?? 0.66) : useWestPlate ? 0.58 : (gripRig?.northSize ?? 0.66);
    const v3QuadH = v3FullSeatedSide ? v3QuadW * 1.5 : useWestPlate ? 0.78 : (gripRig?.northSize ?? 0.66);
    const v3GripUv: [number, number] = useWestPlate ? (gripRig?.westGripUv ?? [0.62, 0.52]) : (gripRig?.northGripUv ?? [0.50, 0.85]);
    // Stage 11 Round 2 (`[S11R2-C8-01]` Empty Hank Chair in Monitor #2 KILLER):
    // Eagerly preload ALL seated rivals' North studio plates (NOT just West/East side seats!) at t=0ms and repaint live slot on decode!
    if (v3CharDir && !isNavigatorOffline()) {
      const repaintSeated = () => {
        const mounted = this.slots.find((s) => s.playerId === rival.playerId);
        if (mounted) this.refreshV3SlotFrameNow(mounted, this.latestElapsedSec);
        this.studioFrontPaintedBustKey = '';
      };
      this.loadV3Image(`${v3CharDir}/north_base.webp`, repaintSeated);
      this.loadV3Image(`${v3CharDir}/north_grip_cap.webp`, repaintSeated);
      this.loadV3Image(`${v3CharDir}/north_nd.webp`, () => {});
      this.loadV3Image(`${v3CharDir}/expr_react_2x2.webp`, repaintSeated);
      if (isStage3NativeHero) this.loadV3Image(`${v3CharDir}/north_table_rest.webp`, repaintSeated);
    }
    const bustPivot = new THREE.Group();
    group.add(bustPivot);
    const turnCoasterMat = new THREE.MeshStandardMaterial({
      color: '#B88D44',
      map: this.turnCoasterTex,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.72,
    });
    const turnCoasterMesh = new THREE.Mesh(this.turnCoasterGeom, turnCoasterMat);
    group.add(turnCoasterMesh);
    return {
      mascotId: rival.mascotId,
      playerId: rival.playerId,
      compass,
      seat6Max,
      isFullSeated: false,
      isV3StopMotion,
      isStage3NativeHero,
      v3UsesExprAtlas,
      v3MirrorX,
      v3PortraitTuck: false,
      isPortraitViewport: false,
      v3ActiveQuadKey: '0,0',
      v3BustPainted: !isV3StopMotion || typeof Image === 'undefined',
      v3BatchIdx,
      v3CharDir,
      v3BaseUrl,
      v3TableRestUrl,
      v3GripUrl,
      v3WestBlinkUrl: '',
      v3WestExprUrl: '',
      v3ReactUrl: '',
      v3ActionsUrl: '',
      v3DramaActionsUrl: '',
      handPose:
        rival.handPose === 'table_rest' || (compass === 'north' && this.blackjackDealerActive) || rival.handCount <= 0 || Boolean(rival.isFolded)
          ? 'table_rest'
          : 'card_cradle',
      isFolded: Boolean(rival.isFolded),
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
      v3IdleGazeQuad: rival.handCount > 0 ? 'gaze_hand' : 'gaze_table',
      v3HabitMode: rival.handCount > 0 ? 'studying_hand' : 'watching_felt_or_neighbor',
      v3LastGazeQuad: rival.handCount > 0 ? 'gaze_hand' : 'gaze_table',
      v3SaccadeBlinkUntilSec: -10,
      v3HabitActionUntilSec: -10,
      v3NextCasualHabitSec: 9.5 + (index * 4.3),
      v3ThinkingPhase: 'idle',
      v3ThinkingGestureKind: rival.thinkingGestureKind ?? null,
      v3CandidateSlot: null,
      preActionThinkingUntilSec: -10,
      preActionThinkingStartedSec: -10,
      preActionReleaseUntilSec: -10,
      preActionReleaseTarget: 'felt',
      focalWatchX: 0,
      focalWatchZ: 0,
      focalWatchStartSec: -10,
      focalWatchUntilSec: -10,
      focalWatchPulseKind: 'none',
      temperament: rival.temperament ?? 'calm',
      explicitTemperament: null,
      activeVisualTell: rival.activeVisualTell ?? null,
      emoteReactionUntilSec: -10,
      emoteReactionKind: null,
      curV3HeadCuriosityTiltZ: 0,
      curV3HeadNodPitch: 0,
      curV3HeadTurnYaw: 0,
      curV3UpperLeanZ: 0,
      curActionHemDropY: 0,
      curExprShockDefeat: 0,
      curExprSmugTense: 0,
      seatDeparted: Boolean(rival.seatDeparted),
      departedHideAfterSec: 0,
      handCount: rival.handCount,
      worldId: 'park_bench',
      group,
      bustPivot,
      turnCoasterMesh,
      turnCoasterMat,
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
      isSelectedTarget: Boolean(rival.isSelectedTarget),
      hasActiveSpeech: Boolean(rival.speechSlip?.headline),
      blinkUniform,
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
      nextBlinkSec: this.latestElapsedSec + 1.45 + index * 1.15,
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

  private readonly lastCameraWorldPos = new THREE.Vector3(0, 0.85, 1.35);

  public update(elapsedSec: number, deltaSec = 1 / 60, cameraPos?: THREE.Vector3): void {
    this.latestElapsedSec = elapsedSec;
    this.v3TimeUniform.value = elapsedSec;
    if (cameraPos) {
      this.lastCameraWorldPos.copy(cameraPos);
    }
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
      const isHoveredByHuman = this.hoveredRivalTarget?.rivalId === slot.playerId;
      const hoveredSlotNormX =
        isHoveredByHuman && this.hoveredRivalTarget?.slotNormX !== undefined
          ? this.hoveredRivalTarget.slotNormX
          : null;

      // Stage 4 Organic Silent Living Breath + Stage 5 C4 Temperament Modulation (tilted = 1.45x agitated, ice_cold = 0.55x razor calm!)
      const tempBreathMul =
        slot.temperament === 'tilted' ? 1.45 : slot.temperament === 'ice_cold' ? 0.55 : 1.0;
      const breathFreq =
        (slot.mascotId === 'aldous' || slot.mascotId === 'bramwell'
          ? 1.28
          : slot.mascotId === 'mochi' || slot.mascotId === 'rocco'
            ? 2.04
            : slot.mascotId === 'vesper'
              ? 1.50
              : 1.64) * tempBreathMul;
      const breathAmp = (isHoveredByHuman ? 0.42 : 1.0) * (slot.temperament === 'tilted' ? 1.28 : slot.temperament === 'ice_cold' ? 0.65 : 1.0);
      const bPhase = elapsedSec * breathFreq + slot.breathPhaseOffset;
      const organicBreathWave =
        0.74 * Math.sin(bPhase) +
        0.22 * Math.sin(bPhase * 2.0 - 0.58) +
        0.14 * Math.sin(bPhase * 0.27 + 1.1);
      const _breath = organicBreathWave * breathAmp;
      void _breath;
      if (this.isSlotDepartedHidden(slot)) {
        slot.turnCoasterMesh.visible = false;
      }
      // Stage 13 [BUG-TESTER-48 — PRODUCER LIVE MOTION P0]: Zero idle chest/body/head sine-wave floating in chairs!
      // Characters stay 100% gravity-planted (0.000px mesh float), alive through clean eyelid blinks, step-and-hold gaze, and reaction plates!
      slot.v3BreathScaleX = 1.0;
      slot.v3BreathScaleY = 1.0;

      const personalityLiveliness = 0.0;
      let targetTorsoPitchX = 0;
      let targetTorsoRollZ = 0;
      let targetHeadPitchX = 0;
      let targetHeadYaw = 0;
      let targetHeadRollZ = 0;
      let targetShoulderShrug = 0;
      let targetBrowLift = 0;
      let targetJawOpen = 0;
      let targetSmirk = 0;
      let targetAsymSquint =
        slot.mascotId === 'vesper' ? 0.14 : slot.mascotId === 'rocco' ? -0.10 : 0;
      let targetLiftY = 0;
      let targetLeanZ = 0;
      let targetSquint = 0;
      let targetGazeX = 0;
      let targetGazeY = 0;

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
        targetTorsoPitchX = 0.052;
        targetLeanZ = 0.058;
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
          targetLeanZ = -0.052 * Math.sin(p * Math.PI);
          targetLiftY += 0.020 * (1 - p);
          targetHeadPitchX = -0.105 * (1 - p);
          targetBrowLift = 0.65 * (1 - p);
        } else {
          const slumpT = Math.min(1, (impulseAge - 0.24) / 0.35);
          const tiltSign = slot.breathPhaseOffset % 2 > 1 ? 1 : -1;
          targetTorsoPitchX = 0.068 * slumpT;
          targetTorsoRollZ = -0.052 * tiltSign * slumpT;
          targetLiftY -= 0.030 * slumpT;
          targetLeanZ = -0.026 * slumpT;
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

      // Apply live Casino Royale Stare-Down tell choreography (or auto-release cleanly on expiry!)
      if (this.activeStareDown) {
        if (elapsedSec >= this.activeStareDown.endSec) {
          this.releaseStareDownTell();
        } else if (this.activeStareDown.slotPlayerId === slot.playerId) {
          this.applyStareDownTellFrame(slot, elapsedSec);
        }
      }

      // PRODUCER LIVING CARD-PLAYER GAZE ECONOMY (Kills Creepy Eye-Contact Stare!):
      // ~58% studying own cards (gaze_hand + +15 deg chin-dip + saccade-hold card scan),
      // ~22% watching center felt / active neighbors (gaze_table + head turn),
      // ~5% clean + 130ms gaze-shift saccade blinks,
      // ONLY ~15% intentional, motivated eye contact with YOU (speaking, ask-target lock, Old Maid hover, or brief 1.4-2.0s glance up)!
      if (slot.isV3StopMotion) {
        const hasCardsInHand = slot.handCount > 0;
        const isOldMaidHovered = elapsedSec < slot.oldMaidHoverTellUntilSec;
        const isPreActionThinking = elapsedSec < slot.preActionThinkingUntilSec;
        const isPreActionReleasing = !isPreActionThinking && elapsedSec < slot.preActionReleaseUntilSec;
        const isActiveThinking =
          isPreActionThinking ||
          slot.isActiveTurn ||
          slot.v3ThinkingPhase === 'scanning_hand' ||
          slot.v3ThinkingPhase === 'considering_card' ||
          posture === 'scanning_cards' ||
          posture === 'thinking_hard' ||
          posture === 'hesitating';

        // Explicit Director gaze overrides take priority; multi-rival target selection (3P/4P only — NEVER permanent 1v1 Go Fish lock!),
        // Old Maid hover tells, and direct spoken banter trigger motivated eye contact with YOU!
        const isMultiRivalTargetLock = slot.isSelectedTarget && this.slots.length > 1;
        if (isPreActionReleasing) {
          slot.v3HabitMode =
            slot.preActionReleaseTarget === 'player' ? 'eye_contact_player' : 'watching_felt_or_neighbor';
          slot.v3IdleGazeQuad =
            slot.preActionReleaseTarget === 'player' ? 'idle' : 'gaze_table';
        } else if (slot.directorGazeTarget === 'hand') {
          slot.v3HabitMode = hasCardsInHand ? 'studying_hand' : 'watching_felt_or_neighbor';
          slot.v3IdleGazeQuad = hasCardsInHand ? 'gaze_hand' : 'gaze_table';
        } else if (slot.directorGazeTarget === 'table' || slot.directorGazeTarget === 'pot') {
          slot.v3HabitMode = 'watching_felt_or_neighbor';
          slot.v3IdleGazeQuad = 'gaze_table';
        } else if (slot.directorGazeTarget === 'player' || isOldMaidHovered || isMultiRivalTargetLock) {
          slot.v3HabitMode = 'eye_contact_player';
          slot.v3IdleGazeQuad = 'idle';
        } else if (slot.hasActiveSpeech) {
          // While speaking a line, alternate natural glance at you (65%) with quick glance down at their cards (35%)!
          const speakPhase = (elapsedSec * 0.65 + slot.speechCadenceSeed * 0.13) % 2.4;
          if (hasCardsInHand && speakPhase > 1.55) {
            slot.v3HabitMode = 'studying_hand';
            slot.v3IdleGazeQuad = 'gaze_hand';
          } else {
            slot.v3HabitMode = 'eye_contact_player';
            slot.v3IdleGazeQuad = 'idle';
          }
        } else if (slot.socialLookTargetX !== null) {
          slot.v3HabitMode = 'watching_felt_or_neighbor';
          slot.v3IdleGazeQuad = 'gaze_table';
        } else if (isActiveThinking) {
          // Active rival turn: 85% unmistakably looking DOWN studying their own hand, 15% brief glance at center felt!
          const turnBeat = (elapsedSec * 0.45 + slot.breathPhaseOffset) % 3.6;
          if (hasCardsInHand && turnBeat < 3.05) {
            slot.v3HabitMode = 'studying_hand';
            slot.v3IdleGazeQuad = 'gaze_hand';
          } else {
            slot.v3HabitMode = 'watching_felt_or_neighbor';
            slot.v3IdleGazeQuad = 'gaze_table';
          }
        } else {
          // Staggered 12-beat natural waiting rhythm per seat (~2.8..4.0s per beat):
          // Normal play w/ cards: 7/12 (~58%) studying_hand | 3/12 (~25%) watching_felt_or_neighbor | 2/12 (~17%) brief glance up!
          // Classic War (0 cards): 9/12 (~75%) watching_felt_or_neighbor | 2/12 (~17%) brief glance up | 1/12 casual habit!
          // Lobby Start Screen: 6/12 (~50%) studying_hand | 3/12 (~25%) watching_felt | 3/12 (~25%) friendly welcome glance!
          const beatDurSec = this.isLobbyMode
            ? 2.8 + ((slot.breathPhaseOffset * 0.91) % 1.1)
            : 2.9 + ((slot.breathPhaseOffset * 1.17) % 1.3);
          const beatIdx = Math.floor((elapsedSec + slot.breathPhaseOffset * 2.1) / beatDurSec);
          const beatFrac = ((elapsedSec + slot.breathPhaseOffset * 2.1) % beatDurSec) / beatDurSec;
          const slot12 = Math.abs(Math.floor(Math.sin(beatIdx * 12.9898 + slot.speechCadenceSeed * 0.71) * 43758.5453)) % 12;

          if (!hasCardsInHand) {
            if (slot12 < 10) {
              slot.v3HabitMode = 'watching_felt_or_neighbor';
              slot.v3IdleGazeQuad = 'gaze_table';
            } else {
              // Brief natural 1.4..1.9s glance up before dipping eyes back down to War clash/piles!
              slot.v3HabitMode = beatFrac < 0.62 ? 'eye_contact_player' : 'watching_felt_or_neighbor';
              slot.v3IdleGazeQuad = beatFrac < 0.62 ? 'idle' : 'gaze_table';
            }
          } else if (this.isLobbyMode) {
            if (slot12 < 6) {
              slot.v3HabitMode = 'studying_hand';
              slot.v3IdleGazeQuad = 'gaze_hand';
            } else if (slot12 < 9) {
              slot.v3HabitMode = 'watching_felt_or_neighbor';
              slot.v3IdleGazeQuad = 'gaze_table';
            } else {
              slot.v3HabitMode = 'eye_contact_player';
              slot.v3IdleGazeQuad = 'idle';
            }
          } else {
            if (slot12 < 7) {
              slot.v3HabitMode = 'studying_hand';
              slot.v3IdleGazeQuad = 'gaze_hand';
            } else if (slot12 < 10) {
              slot.v3HabitMode = 'watching_felt_or_neighbor';
              slot.v3IdleGazeQuad = 'gaze_table';
            } else {
              // Brief natural ~1.5-2.0s glance up across the table, then back down to their cards!
              if (beatFrac < 0.58) {
                slot.v3HabitMode = 'eye_contact_player';
                slot.v3IdleGazeQuad = 'idle';
              } else {
                slot.v3HabitMode = 'studying_hand';
                slot.v3IdleGazeQuad = 'gaze_hand';
              }
            }
          }

          // Occasional subtle felt-tap or poker-peek micro-habit while waiting (~18..26s cadence)
          if (
            slot12 === 6 &&
            !this.isLobbyMode &&
            slot.compass === 'north' &&
            slot.v3UsesExprAtlas &&
            slot.v3ActionsUrl &&
            elapsedSec >= slot.v3NextCasualHabitSec &&
            elapsedSec > slot.v3ActionBurstUntilSec + 2.5
          ) {
            slot.v3ActionBurstKey = beatIdx % 2 === 0 ? 'poker_check' : 'poker_peek';
            slot.v3ActionBurstUntilSec = elapsedSec + 1.05;
            slot.v3HabitActionUntilSec = elapsedSec + 1.05;
            slot.v3NextCasualHabitSec = elapsedSec + 18.0 + ((slot.breathPhaseOffset * 3.1) % 8.0);
          }
        }

        // Authentic human 130ms saccade blink whenever gaze target shifts (cards <-> felt <-> player!)
        if (slot.v3IdleGazeQuad !== slot.v3LastGazeQuad) {
          slot.v3LastGazeQuad = slot.v3IdleGazeQuad;
          if (elapsedSec > 0.6) {
            slot.v3SaccadeBlinkUntilSec = elapsedSec + 0.13;
          }
        }
      }

      // Go Fish Target-Lock diegetic presence: attentive lean-forward + warm golden-amber brass coaster sheen & 1.06x breath!
      if (slot.isSelectedTarget) {
        targetLeanZ += 0.024;
        targetTorsoPitchX += 0.018;
        targetLiftY += 0.006;
        targetBrowLift = Math.max(targetBrowLift, 0.22);
        targetGazeX = 0;
        targetGazeY = 0.03;
        if (slot.turnCoasterMesh.visible) {
          const lockPulse = 0.5 + 0.5 * Math.sin(elapsedSec * 4.2 + slot.breathPhaseOffset);
          slot.turnCoasterMesh.scale.setScalar(1.04 + lockPulse * 0.024);
          slot.turnCoasterMat.color.set('#C89B4C');
          slot.turnCoasterMat.emissive.setRGB(
            0.10 + lockPulse * 0.04,
            0.06 + lockPulse * 0.025,
            0.012 + lockPulse * 0.006,
          );
        }
      } else {
        slot.turnCoasterMesh.scale.setScalar(1.0);
      }

      if (slot.isV3StopMotion) {
        // Stage 5 (#14 KILL DEAD STARE!): Unmistakable, natural rigid stop-motion head tilts (±3.5°–6°),
        // card-studying & War-pile nods, thoughtful head turns, & live pupil/eyelid acting across ALL 10 cast & ALL 8 games!
        const organicWaveA = Math.sin(elapsedSec * 0.78 + slot.breathPhaseOffset * 1.15);
        const organicWaveB = Math.cos(elapsedSec * 0.51 + slot.breathPhaseOffset * 1.93);
        const slowWander = Math.sin(elapsedSec * 0.34 + slot.speechCadenceSeed * 0.19);
        const isPreThinkingNow = elapsedSec < slot.preActionThinkingUntilSec;
        const isPreReleaseNow = !isPreThinkingNow && elapsedSec < slot.preActionReleaseUntilSec;
        const isFocalWatchingNow =
          !isPreThinkingNow &&
          elapsedSec >= slot.focalWatchStartSec &&
          elapsedSec < slot.focalWatchUntilSec;
        const focalRelDx = isFocalWatchingNow
          ? THREE.MathUtils.clamp((slot.focalWatchX - slot.basePose.bustPos[0]) * 1.15, -1.0, 1.0)
          : 0;
        const focalIsFelt = isFocalWatchingNow && slot.focalWatchZ > -0.26;
        const focalAgeSec = isFocalWatchingNow ? Math.max(0, elapsedSec - slot.focalWatchStartSec) : 0;
        const socialRelDx =
          slot.socialLookTargetX !== null
            ? THREE.MathUtils.clamp((slot.socialLookTargetX - slot.basePose.bustPos[0]) * 1.05, -1.0, 1.0)
            : null;
        const isStudying =
          isPreThinkingNow ||
          (!isFocalWatchingNow &&
            (slot.v3ThinkingPhase === 'scanning_hand' ||
              slot.v3ThinkingPhase === 'considering_card' ||
              slot.v3HabitMode === 'studying_hand' ||
              posture === 'scanning_cards' ||
              posture === 'thinking_hard' ||
              posture === 'hesitating'));
        const isWatchingTable =
          isFocalWatchingNow ||
          (!isPreThinkingNow && isPreReleaseNow && slot.preActionReleaseTarget !== 'player') ||
          slot.v3HabitMode === 'watching_felt_or_neighbor' ||
          slot.directorGazeTarget === 'table' ||
          slot.directorGazeTarget === 'pot' ||
          slot.socialLookTargetX !== null;
        const isWatchingPlayer =
          (!isPreThinkingNow && isPreReleaseNow && slot.preActionReleaseTarget === 'player') ||
          (!isStudying &&
            !isWatchingTable &&
            (slot.v3HabitMode === 'eye_contact_player' || slot.directorGazeTarget === 'player' || (slot.isSelectedTarget && this.slots.length > 1)));
        const isZeroCardTableWatch = slot.handCount <= 0; // War, Blackjack Dealer, folded seats

        // 1. Expressive rigid head curiosity tilt (±3.2°–6.7° = ±0.056..0.118 rad)
        const gestureKind = slot.v3ThinkingGestureKind;
        const preThinkAgeSec = isPreThinkingNow ? Math.max(0, elapsedSec - slot.preActionThinkingStartedSec) : 0;
        const preThinkTiltBonus = isPreThinkingNow
          ? (slot.speechCadenceSeed % 2 === 0 ? 1 : -1) * 0.048 * Math.sin(Math.min(1, preThinkAgeSec / 0.58) * Math.PI * 0.5)
          : 0;
        const idleCock =
          isStudying
            ? gestureKind === 'decoy_slide'
              ? 0.048 + Math.sin(elapsedSec * 1.05 + slot.breathPhaseOffset) * 0.030 + preThinkTiltBonus
              : (0.022 * (slot.speechCadenceSeed % 2 === 0 ? 1 : -1)) + Math.sin(elapsedSec * 0.85 + slot.breathPhaseOffset) * 0.042 + preThinkTiltBonus
            : isZeroCardTableWatch
              ? Math.sin(elapsedSec * 0.62 + slot.breathPhaseOffset) * 0.056 + slowWander * 0.026
              : isWatchingPlayer
                ? organicWaveA * 0.054 + slowWander * 0.020
                : organicWaveB * 0.048 + slowWander * 0.022;
        const speechRoll = slot.hasActiveSpeech ? Math.cos(elapsedSec * 3.4 + slot.speechCadenceSeed) * 0.028 : 0;
        const dirExprActive = elapsedSec < slot.directorExprUntilSec;
        const dirExprKey = dirExprActive ? slot.directorExprKey : null;
        const exprTiltSign = slot.speechCadenceSeed % 2 === 0 ? 1 : -1;
        let exprTiltBonus = 0;
        let exprNodBonus = 0;
        let exprGazeYOverride: number | null = null;
        let targetShockDefeat = 0;
        let targetSmugTense = 0;
        if (dirExprKey === 'shock_jolt' || posture === 'surprised_jolt') {
          targetShockDefeat = 1.0;
          exprNodBonus = -0.078;
          exprTiltBonus = exprTiltSign * 0.084;
          targetSquint = 0;
          exprGazeYOverride = 0.08;
        } else if (dirExprKey === 'busted_groan' || posture === 'caught_groan' || posture === ('busted_groan' as string)) {
          targetShockDefeat = -1.0;
          exprNodBonus = 0.148;
          exprTiltBonus = -exprTiltSign * 0.088;
          exprGazeYOverride = -0.56;
        } else if (dirExprKey === 'smug_win' || posture === 'celebrate_nod') {
          targetSmugTense = 1.0;
          exprNodBonus = -0.048 + Math.sin(impulseAge * 7.8) * 0.056 * Math.exp(-impulseAge * 1.1);
          exprTiltBonus = exprTiltSign * 0.082;
          exprGazeYOverride = 0.05;
        } else if (dirExprKey === 'tell_signature' || posture === 'nervous_watch' || slot.temperament === 'tilted') {
          targetSmugTense = -0.85;
          exprTiltBonus = exprTiltSign * 0.068;
          targetSquint = Math.max(targetSquint, 0.22);
        }
        const exprChannelLerp = 1 - Math.exp(-clampedDt * 11.0);
        slot.curExprShockDefeat += (targetShockDefeat - slot.curExprShockDefeat) * exprChannelLerp;
        slot.curExprSmugTense += (targetSmugTense - slot.curExprSmugTense) * exprChannelLerp;
        const targetCuriosityTilt = THREE.MathUtils.clamp(
          (idleCock + targetHeadRollZ * 0.32 + speechRoll + exprTiltBonus) * personalityLiveliness,
          -0.118,
          0.118,
        );

        // 2. Visible stop-motion chin nod / card-look dip (clearly looks down at cards or War clash, lifts up on eye contact/release!)
        let targetNodPitch = organicWaveB * 0.024;
        if (isPreThinkingNow) {
          // Stage 6 #2 C2: Unmistakable pre-action downward glance at hand fan + gentle contemplative bob
          targetNodPitch = 0.162 + Math.sin(preThinkAgeSec * 2.6 + slot.breathPhaseOffset) * 0.020;
        } else if (isPreReleaseNow) {
          // Crisp upward release glance toward target/felt with a subtle decisive follow-through nod!
          const relRem = Math.max(0, slot.preActionReleaseUntilSec - elapsedSec);
          const relAge = Math.max(0, 0.82 - relRem);
          const nodImpulse = Math.sin(Math.min(1, relAge / 0.34) * Math.PI) * 0.048;
          targetNodPitch = (slot.preActionReleaseTarget === 'player' ? -0.056 : 0.048) + nodImpulse;
        } else if (isFocalWatchingNow) {
          // Stage 8 #1 Priority: Living Poker & Go Fish focal tracking (board reveal nod, All-In lock, fold drop, flying-card sweep)
          if (slot.focalWatchPulseKind === 'fold_drop') {
            targetNodPitch = 0.135;
          } else if (slot.focalWatchPulseKind === 'board_reveal') {
            const revNod = Math.sin(Math.min(1, focalAgeSec / 0.42) * Math.PI) * 0.042;
            targetNodPitch = 0.105 + revNod;
          } else if (slot.focalWatchPulseKind === 'all_in') {
            targetNodPitch = focalIsFelt ? 0.068 : -0.022;
            targetSquint = Math.max(targetSquint, 0.24);
          } else {
            targetNodPitch = focalIsFelt ? 0.092 : 0.018;
          }
        } else if (isStudying) {
          targetNodPitch = 0.118 + organicWaveB * 0.022;
        } else if (isZeroCardTableWatch && isWatchingTable) {
          // War / BJ: visibly dips head down toward the center clash / dealer hand & subtly bobs as they track cards!
          targetNodPitch = 0.088 + Math.sin(elapsedSec * 0.92 + slot.breathPhaseOffset) * 0.028;
        } else if (isWatchingTable) {
          targetNodPitch = 0.072 + organicWaveA * 0.022;
        } else if (isWatchingPlayer) {
          targetNodPitch = -0.028 + organicWaveA * 0.022;
        }
        if (posture === 'celebrate_nod' || posture === 'confident_lean') {
          targetNodPitch += Math.sin(impulseAge * 7.8) * 0.068 * Math.exp(-impulseAge * 1.4);
        } else if (posture === 'caught_groan' || posture === 'busted_groan' as string) {
          targetNodPitch += 0.055;
        }
        if (Math.abs(exprNodBonus) > 0.001) {
          targetNodPitch = exprNodBonus < 0 ? Math.min(targetNodPitch, exprNodBonus) : Math.max(targetNodPitch, exprNodBonus);
        }
        if (slot.hasActiveSpeech) {
          targetNodPitch += Math.sin(elapsedSec * 5.2 + slot.speechCadenceSeed) * 0.026;
        }
        targetNodPitch = THREE.MathUtils.clamp(targetNodPitch + targetHeadPitchX * 0.22, -0.095, 0.185);

        // 3. Natural stepped head-turn yaw (Stage 5 C3 `[BUG-C2-03B]` live 3-Up monitor & folded-seat organic acting FIX!)
        const sideInwardSign = slot.compass === 'west' ? 1 : slot.compass === 'east' ? -1 : 0;
        const saccadeWave = (freq: number): number =>
          Math.tanh(Math.sin(elapsedSec * freq + slot.breathPhaseOffset * 1.37) * 2.2);
        let targetTurnYaw = organicWaveA * 0.056;
        if (isFocalWatchingNow) {
          // Smooth relative 2.5D head-turn toward the active raiser, Flop/Turn/River, pot winner, or flying Go Fish card!
          const yawGain = slot.focalWatchPulseKind === 'flying_card' ? 0.136 : 0.128;
          targetTurnYaw = THREE.MathUtils.clamp(focalRelDx * yawGain + organicWaveA * 0.016, -0.142, 0.142);
        } else if (slot.v3FullSeatedSide) {
          if (isStudying) {
            targetTurnYaw = sideInwardSign * 0.068 + saccadeWave(0.95) * 0.068;
          } else if (socialRelDx !== null) {
            targetTurnYaw = THREE.MathUtils.clamp(socialRelDx * 0.125, -0.135, 0.135);
          } else if (isWatchingTable) {
            targetTurnYaw = sideInwardSign * 0.095 + saccadeWave(0.64) * 0.052;
          } else if (isWatchingPlayer) {
            targetTurnYaw = -sideInwardSign * 0.054 + saccadeWave(0.58) * 0.048;
          } else {
            // Folded / waiting side monitor rival: naturally scans pot, board, & neighbors instead of freezing statue-still!
            targetTurnYaw = saccadeWave(0.62) * 0.076 + organicWaveB * 0.036;
          }
        } else {
          if (isStudying) {
            targetTurnYaw = saccadeWave(0.92) * 0.108;
          } else if (socialRelDx !== null) {
            targetTurnYaw = THREE.MathUtils.clamp(socialRelDx * 0.135, -0.135, 0.135);
          } else if (isZeroCardTableWatch) {
            // Classic War / BJ: naturally glances left-right between draw piles, center clash, & player!
            targetTurnYaw = saccadeWave(0.62) * 0.096 + slowWander * 0.038;
          } else if (isWatchingTable) {
            targetTurnYaw = saccadeWave(0.72) * 0.094;
          } else {
            targetTurnYaw = saccadeWave(0.54) * 0.072 + slowWander * 0.044;
          }
        }
        if (posture === 'head_shake_deny' || (slot.impulseKind === 'head_shake_deny' && impulseAge < 0.95)) {
          targetTurnYaw += Math.sin(impulseAge * 9.5) * 0.115 * Math.exp(-impulseAge * 1.3);
        }
        if (isPreReleaseNow && (slot.preActionReleaseTarget === 'left' || slot.preActionReleaseTarget === 'right')) {
          targetTurnYaw = slot.preActionReleaseTarget === 'left' ? -0.115 : 0.115;
        }
        targetTurnYaw = THREE.MathUtils.clamp(targetTurnYaw + targetHeadYaw * 0.22, -0.145, 0.145);

        // 4. Micro upper-torso engagement settle (zero distracting chest heaving; subtle +7.5mm lean-in during thinking/All-In!)
        const allInLeanBonus = isFocalWatchingNow && slot.focalWatchPulseKind === 'all_in' ? 0.008 : 0;
        const targetUpperLean = THREE.MathUtils.clamp(
          (isPreThinkingNow ? 0.0075 : isStudying ? 0.0065 : isWatchingTable ? 0.0035 : 0.001) + allInLeanBonus,
          -0.004,
          0.011,
        );

        // 5. Couple crisp live pupil/iris eye-gaze 1:1 with V3 attention schedule (scanning cards, watching War pile/pot, eye contact!)
        if (!slot.forcedGazeOverride && elapsedSec >= slot.oldMaidHoverTellUntilSec && !slot.directorGazeTarget) {
          if (isFocalWatchingNow) {
            targetGazeX = THREE.MathUtils.clamp(focalRelDx * 0.68, -0.68, 0.68);
            targetGazeY =
              slot.focalWatchPulseKind === 'fold_drop'
                ? -0.54
                : focalIsFelt
                  ? THREE.MathUtils.clamp(-0.34 - Math.max(0, slot.focalWatchZ) * 0.42, -0.56, -0.22)
                  : -0.08;
          } else if (isStudying) {
            targetGazeX = THREE.MathUtils.clamp(saccadeWave(1.18) * 0.58, -0.62, 0.62);
            targetGazeY = -0.58;
          } else if (isZeroCardTableWatch && isWatchingTable) {
            targetGazeX = THREE.MathUtils.clamp(saccadeWave(0.72) * 0.54, -0.58, 0.58);
            targetGazeY = -0.46;
          } else if (isWatchingTable) {
            targetGazeX = THREE.MathUtils.clamp(
              (socialRelDx !== null ? socialRelDx * 0.66 : sideInwardSign * 0.34 + saccadeWave(0.78) * 0.44),
              -0.62,
              0.62,
            );
            targetGazeY = -0.34;
          } else {
            // Live relaxed eye saccades even when folded/idle inside Studio Monitors (`[BUG-C2-03B]`)!
            targetGazeX = THREE.MathUtils.clamp(saccadeWave(0.66) * 0.46 + slowWander * 0.18, -0.54, 0.54);
            targetGazeY = THREE.MathUtils.clamp(-0.14 + Math.sin(elapsedSec * 0.44 + slot.breathPhaseOffset) * 0.18, -0.38, 0.12);
          }
          if (exprGazeYOverride !== null) {
            targetGazeY = exprGazeYOverride;
          }
        }

        const v3ActLerp = 1 - Math.exp(-clampedDt * 4.8);
        slot.curV3HeadCuriosityTiltZ += (targetCuriosityTilt - slot.curV3HeadCuriosityTiltZ) * v3ActLerp;
        slot.curV3HeadNodPitch += (targetNodPitch - slot.curV3HeadNodPitch) * v3ActLerp;
        slot.curV3HeadTurnYaw += (targetTurnYaw - slot.curV3HeadTurnYaw) * v3ActLerp;
        slot.curV3UpperLeanZ += (targetUpperLean - slot.curV3UpperLeanZ) * torsoLerp;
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

      // 3. Signature Species Tells + Stage 5 C4 Pillar 2 Active Visual Tells & Temperament Micro-Acting
      if (slot.temperament === 'tilted') {
        targetHeadRollZ += Math.sin(elapsedSec * 6.8 + slot.breathPhaseOffset) * 0.036;
        targetBrowLift = Math.min(targetBrowLift, -0.34);
        targetSquint = Math.max(targetSquint, 0.16);
      } else if (slot.temperament === 'ice_cold') {
        targetHeadRollZ *= 0.42;
        targetHeadYaw *= 0.55;
        targetSquint = Math.max(targetSquint, 0.22);
      }
      if (slot.activeVisualTell === 'ear_perk') {
        targetLiftY += 0.014 * (0.65 + 0.35 * Math.abs(Math.sin(elapsedSec * 5.2)));
        targetHeadPitchX -= 0.045;
        targetBrowLift = Math.max(targetBrowLift, 0.42);
      } else if (slot.activeVisualTell === 'shell_duck') {
        targetLiftY -= 0.016;
        targetHeadPitchX += 0.085;
        targetShoulderShrug += 0.014;
      } else if (slot.activeVisualTell === 'hue_shift') {
        chameleonFound = true;
        chameleonTargetR = 0.88 + 0.22 * Math.sin(elapsedSec * 2.6);
        chameleonTargetG = 1.06 + 0.16 * Math.cos(elapsedSec * 2.1);
        chameleonTargetB = 0.82 + 0.28 * Math.sin(elapsedSec * 3.1 + 1.2);
        if (slot.v3BatchIdx >= 0) {
          const swU = 1 / Math.max(1, this.v3BatchSlots);
          chameleonSlotMinU = slot.v3BatchIdx * swU;
          chameleonSlotMaxU = (slot.v3BatchIdx + 1) * swU;
        }
      } else if (slot.activeVisualTell === 'slow_fan') {
        targetHeadRollZ += Math.sin(elapsedSec * 1.45) * 0.068;
        targetSmirk = Math.max(targetSmirk, 0.38);
      } else if (slot.activeVisualTell === 'sweat_spike') {
        targetHeadRollZ += Math.sin(elapsedSec * 11.5) * 0.018;
        targetGazeY = Math.min(targetGazeY, -0.22);
        targetSquint = Math.max(targetSquint, 0.26);
      }
      if (elapsedSec > slot.emoteReactionUntilSec && slot.emoteReactionKind !== null) {
        slot.emoteReactionKind = null;
        if (slot.directorGazeTarget && elapsedSec > slot.directorExprUntilSec + 0.05) {
          slot.directorGazeTarget = null;
        }
      }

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

      // Stage 13 [BUG-TESTER-48]: Step-and-hold eyeball gaze when studying cards (zero continuous sin(time) eye wandering!)
      if (slot.fidgetIntensity > 0.01) {
        const fi = slot.fidgetIntensity;
        targetHeadPitchX += 0.08 * fi;
        targetGazeY = Math.min(targetGazeY, -0.32 * fi);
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

      // Smoothly damp North action/react hem grounding drop (eliminates abrupt vertical snaps on A:/D:/R: switches!)
      const targetHemDrop =
        !slot.v3FullSeatedSide &&
        (slot.v3ActiveQuadKey.startsWith('A:') ||
          slot.v3ActiveQuadKey.startsWith('D:') ||
          slot.v3ActiveQuadKey.startsWith('R:'))
          ? -0.024
          : 0.0;
      slot.curActionHemDropY += (targetHemDrop - slot.curActionHemDropY) * (1 - Math.exp(-10.0 * deltaSec));
      const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
      // BUG-065 Anti-Paper-Card Rocking: Keep elbows/waist anchored firmly to table rim & chair across North, NW & NE!
      // Gently stabilize yaw toward camera azimuth (clamped <= +-8 deg North, <= +-4.6 deg NW/NE) so oblique TV cameras
      // NEVER stare edge-on at a flat wafer, while killing wobbly torso pitch/roll card rocking!
      // Stage 13 [BUG-TESTER-48]: Lock bustPivot 100% stationary in chair (0.000px vertical/lateral chair float!)
      const rearCamYawComp = !slot.v3FullSeatedSide
        ? slot.compass === 'north'
          ? THREE.MathUtils.clamp(camSightAzimuth * 0.36, -0.14, 0.14)
          : THREE.MathUtils.clamp((camSightAzimuth - rest.yaw) * 0.26, -0.08, 0.08)
        : 0;
      slot.bustPivot.position.set(rest.x, rest.y, rest.z);
      slot.bustPivot.rotation.set(
        0,
        slot.v3FullSeatedSide ? rest.yaw : rest.yaw + rearCamYawComp,
        0,
      );

      // 3. Asymmetric Natural Blink, Gaze-Shift Saccade Blink & Double-Blink Scheduler (95ms snap close -> 145ms smooth open;
      //    ALWAYS LIVE across ALL seats, Studio Monitors, PiP, War, BJ & Split-Screen — 0.0px head-snap GPU shader eyelid!)
      if (slot.forcedBlinkOverride !== null) {
        slot.blinkUniform.value = THREE.MathUtils.clamp(slot.forcedBlinkOverride, 0, 1);
      } else {
        if (elapsedSec >= slot.nextBlinkSec) {
          slot.blinkStartSec = elapsedSec;
          slot.blinkDurationSec = 0.24;
          if (slot.pendingDoubleBlink) {
            slot.pendingDoubleBlink = false;
            const jitter = ((Math.sin(elapsedSec * 12.7 + slot.breathPhaseOffset) + 1) * 0.5) * 2.2;
            slot.nextBlinkSec = elapsedSec + 2.5 + jitter;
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
              // Organic non-robotic randomized blink interval (2.4..4.8s) staggered by seat seed
              const jitter = ((Math.cos(elapsedSec * 9.13 + slot.breathPhaseOffset * 2.37 + slot.speechCadenceSeed) + 1) * 0.5) * 2.4;
              slot.nextBlinkSec = elapsedSec + 2.4 + jitter;
            }
          }
        }

        const blinkAge = elapsedSec - slot.blinkStartSec;
        let liveBlink = 0.0;
        if (blinkAge >= 0 && blinkAge < slot.blinkDurationSec) {
          const closePhase = 0.095;
          if (blinkAge < closePhase) {
            const p = blinkAge / closePhase;
            liveBlink = p * p * (3 - 2 * p);
          } else {
            const p = (blinkAge - closePhase) / (slot.blinkDurationSec - closePhase);
            liveBlink = 1.0 - p * (2 - p);
          }
        }
        // Layer crisp 130ms gaze-shift saccade blink smoothly onto shader eyelid!
        if (elapsedSec < slot.v3SaccadeBlinkUntilSec) {
          const sRemain = Math.max(0, slot.v3SaccadeBlinkUntilSec - elapsedSec);
          const sFrac = 1.0 - Math.min(1, sRemain / 0.13);
          const sWave = Math.sin(sFrac * Math.PI);
          liveBlink = Math.max(liveBlink, sWave * 0.92);
        }
        slot.blinkUniform.value = liveBlink;
      }

      // 4. Clean Frame-Swapped V3 Expression Atlas + Stage 5 Live Per-Slot GPU Eye-Gaze, Blinks & 2.5D Head Parallax!
      if (slot.isV3StopMotion && slot.v3BatchIdx >= 0) {
        this.refreshV3SlotFrameNow(slot, elapsedSec);
        const bi = slot.v3BatchIdx;
        if (bi < 5) {
          const usingNorthReaction = !slot.v3FullSeatedSide && slot.v3ActiveQuadKey.startsWith('S3:react:');
          const usingNorthRest =
            !slot.v3FullSeatedSide &&
            (slot.v3ActiveQuadKey.startsWith('S3:rest') || slot.handPose === 'table_rest');
          const eyeSpecV3 = slot.v3FullSeatedSide
            ? (V3_WEST_LIVING_EYE_RIGS[slot.mascotId] ?? V3_WEST_LIVING_EYE_RIGS.barnaby)
            : usingNorthRest
              ? (V3_NORTH_REST_EYE_RIGS[slot.mascotId] ?? V3_NORTH_REST_EYE_RIGS.barnaby)
              : (V3_NORTH_BASE_EYE_RIGS[slot.mascotId] ?? V3_NORTH_BASE_EYE_RIGS.barnaby);
          if (usingNorthReaction) {
            this.v3BatchEyeUniforms.eyeLeft.value[bi].set(0, 0, 0, 0);
            this.v3BatchEyeUniforms.eyeRight.value[bi].set(0, 0, 0, 0);
          } else {
            this.v3BatchEyeUniforms.eyeLeft.value[bi].set(
              eyeSpecV3.left[0],
              eyeSpecV3.left[1],
              eyeSpecV3.left[2],
              eyeSpecV3.left[3],
            );
            this.v3BatchEyeUniforms.eyeRight.value[bi].set(
              eyeSpecV3.right[0],
              eyeSpecV3.right[1],
              eyeSpecV3.right[2],
              eyeSpecV3.right[3],
            );
          }
          this.v3BatchEyeUniforms.eyeMotion.value[bi].set(
            THREE.MathUtils.clamp(slot.curGazeX, -0.85, 0.85),
            THREE.MathUtils.clamp(slot.curGazeY, -0.85, 0.85),
            THREE.MathUtils.clamp(slot.blinkUniform.value, 0, 1),
            THREE.MathUtils.clamp(slot.curSquint, 0, 1),
          );
          const headBotV = slot.v3FullSeatedSide ? 0.34 : 0.52;
          this.v3BatchEyeUniforms.headAct.value[bi].set(
            0,
            0,
            eyeSpecV3.lidShade,
            slot.mascotId === 'chameleon' ? -headBotV : headBotV,
          );
          const batchTempVal =
            slot.temperament === 'tilted' ? 1.0 : slot.temperament === 'ice_cold' ? -1.0 : 0.0;
          const batchSweatVal = slot.activeVisualTell === 'sweat_spike' ? 1.0 : 0.0;
          this.v3BatchEyeUniforms.mood.value[bi].set(
            batchTempVal,
            batchSweatVal,
            THREE.MathUtils.clamp(slot.curExprShockDefeat, -1, 1),
            THREE.MathUtils.clamp(slot.curExprSmugTense, -1, 1),
          );
        }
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
    const attemptLoad = (srcUrl: string, allowRetryFallback: boolean): void => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'sync';
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
      img.onload = () => {
        const cbs = this.v3PendingCallbacks.get(url) ?? [];
        this.v3PendingCallbacks.delete(url);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          this.v3ImageCache.set(url, img);
          for (const cb of cbs) cb(img);
        } else if (allowRetryFallback) {
          attemptLoad(url, false);
        } else {
          this.v3FailedUrls.add(url);
        }
      };
      img.onerror = () => {
        if (allowRetryFallback) {
          // Transient cache-bust hiccup or cold boot miss -> retry once cleanly without query string before failing!
          attemptLoad(url, false);
        } else {
          this.v3PendingCallbacks.delete(url);
          this.v3FailedUrls.add(url);
        }
      };
      img.src = srcUrl;
    };
    attemptLoad(withAssetVersion(url), true);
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
    const ndCtx = this.v3NdBatchCanvas.getContext('2d');
    if (ndCtx) {
      const sw = this.v3NdBatchCanvas.width / this.v3BatchSlots;
      ndCtx.fillStyle = 'rgb(128,128,0)';
      ndCtx.fillRect(slotIdx * sw, 0, sw, this.v3NdBatchCanvas.height);
      this.v3NdBatchTex.needsUpdate = true;
    }
  }

  private paintV3NdSlot(slotIdx: number, img: HTMLImageElement): void {
    if (slotIdx < 0 || slotIdx >= this.v3BatchSlots) return;
    const ctx = this.v3NdBatchCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const slotW = this.v3NdBatchCanvas.width / this.v3BatchSlots;
    const slotH = this.v3NdBatchCanvas.height;
    const pad = 2;
    ctx.fillStyle = 'rgb(128,128,0)';
    ctx.fillRect(slotIdx * slotW, 0, slotW, slotH);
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
    this.v3NdBatchTex.needsUpdate = true;
  }

  private requestV3SlotNormalDepth(slot: MountedPartnerSlot): void {
    const urls = resolveCharacterNormalDepthUrls(slot.mascotId);
    if (!urls) return;
    const targetUrl = slot.v3FullSeatedSide ? urls.westNormalDepthUrl : urls.northNormalDepthUrl;
    const cached = this.lazyHdStream.getCachedImage(targetUrl);
    if (cached && cached.naturalWidth > 0) {
      this.paintV3NdSlot(slot.v3BatchIdx, cached);
      return;
    }
    const expectedPlayerId = slot.playerId;
    const expectedIdx = slot.v3BatchIdx;
    void this.lazyHdStream.requestImage(withAssetVersion(targetUrl)).then((img) => {
      if (this.disposed || !img || img.naturalWidth <= 0) return;
      const liveSlot = this.slots[expectedIdx];
      if (!liveSlot || liveSlot.playerId !== expectedPlayerId || liveSlot.v3BatchIdx !== expectedIdx) return;
      this.paintV3NdSlot(expectedIdx, img);
    });
  }

  private paintV3BustSlot(
    slotIdx: number,
    img: HTMLImageElement,
    isExprAtlas: boolean,
    col: number,
    row: number,
    _sideBlinkMascotId?: MascotId,
    _sideBlinkPatchImg?: HTMLImageElement,
    opts?: { upperBustFit?: boolean; foldedDim?: boolean },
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
    const drawY = opts?.upperBustFit ? destY + destH * 0.03 : destY;
    const drawH = opts?.upperBustFit ? destH * 0.58 : destH;
    if (isExprAtlas) {
      const hw = img.naturalWidth * 0.5;
      const hh = img.naturalHeight * 0.5;
      ctx.drawImage(img, col * hw, row * hh, hw, hh, destX, drawY, destW, drawH);
    } else {
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, destX, drawY, destW, drawH);
    }
    if (opts?.foldedDim) {
      // Subtle ambient shadow recession on folded 6-Max rivals so active in-hand players pop in the spotlight!
      ctx.save();
      ctx.beginPath();
      ctx.rect(slotIdx * slotW, 0, slotW, slotH);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(6, 10, 15, 0.26)';
      ctx.fillRect(slotIdx * slotW, 0, slotW, slotH);
      ctx.restore();
    }
    this.v3BustBatchTex.needsUpdate = true;
    const paintedSlot = this.slots[slotIdx];
    if (paintedSlot && !paintedSlot.v3BustPainted) {
      paintedSlot.v3BustPainted = true;
      this.onV3TextureReadyCb?.();
    }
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
    const anySlotHoldsCards = v3Slots.some((s) => s.handCount > 0);
    this.v3BustBatchMesh.visible = hasV3;
    this.v3GripBatchMesh.visible = hasV3 && anySlotHoldsCards;
    this.v3GroundingBatchMesh.visible = hasV3;
    const groundFade = 1.0 - THREE.MathUtils.smoothstep(this.v3OverheadFeatherUniform.value, 0.35, 0.82);
    this.v3GroundingBatchMat.opacity = groundFade;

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

          // BUG-NS-CIRCLED-03 + PROD-P2-05 FIX (Floating Cards Glued to Sunny's & Cleo's Chest):
          // Keep Layer-3 front gripping paw cap LOCKED onto held cards across ALL 10 mascots whenever `slot.handCount > 0`
          // (including `poker_check`, `poker_bet`, `poker_peek` & live reaction frames!) so cards NEVER float without paws!
          // Hide Layer-3 ONLY when hand is empty, Blackjack Dealer is active, or an explicit fold/win/throw burst is playing!
          // Stage 10 Auditor `gin_classic_cpu_turn_t1000ms.png` KILLER:
          // NEVER hide Layer-3 gripping paws during `toss_play` while `slot.handCount > 0` (caused Cleo's left paw to vanish
          // mid-discard while still holding 10 cards!). Only hide on true hands-off folds/cheers (`poker_fold`/`win_cheer`)!
          const isEmptyHandActionBurst =
            slot.v3ActionBurstKey !== null &&
            this.latestElapsedSec < slot.v3ActionBurstUntilSec &&
            (slot.v3ActionBurstKey === 'poker_fold' ||
              slot.v3ActionBurstKey === 'win_cheer' ||
              (slot.v3ActionBurstKey === 'toss_play' && slot.handCount <= 0));
          const isNonHoldActionQuad = slot.v3ActiveQuadKey === 'A:1,0';
          const hideStaticGripCap =
            slot.handCount <= 0 ||
            slot.handPose === 'table_rest' ||
            Boolean(slot.isFolded) ||
            this.isSlotTabledAtShowdown(slot) ||
            this.isSlotDepartedHidden(slot) ||
            (slot.compass === 'north' && this.blackjackDealerActive) ||
            isEmptyHandActionBurst ||
            isNonHoldActionQuad;
          if (hideStaticGripCap) {
            gPos.setXYZ(vi, 0, -99, 0);
            gNorm.setXYZ(vi, tmpN.x, tmpN.y, tmpN.z);
            gUv.setXY(vi, gu, gv);
            gSlotUv.setXYZW(vi, colFrac, vImg, gMinU, gMaxU);
            gGripMeta.setXY(vi, gripMeshU, gripV);
          } else {
            // [BUG-S3-C3-01 / BUG-S3-C4-05]: Tight non-parallax Layer-3 wrap (0.004m base + 0.020m fan + 0.024m clear)
            // paired with upright Layer-2 rival fans (-0.490*PI): paws stay locked cleanly over cards with ZERO 4-paw double parallax!
            const distFromGrip = Math.hypot((colFrac - gripMeshU) / 0.34, (vImg - gripV) / 0.26);
            const gripBaseZ = Math.max(surf.lz, gripCenterSurf.lz) + 0.004;
            const sideFanClearZ = 0;
            const sideHoofExtraZ =
              slot.v3FullSeatedSide && (slot.mascotId === 'mochi' || slot.mascotId === 'barnaby')
                ? 0.005
                : 0;
            // [BUG-S3-C6-01 FIX]: On wide 6..13-card North fans (Gin Rummy / Hearts), card #8..13 stack forward
            // by ~2.4cm — add +1.0cm Z clearance so Cleo's right paw wraps 100% cleanly in front of ALL 10 cards!
            const wideNorthFanExtraZ = !slot.v3FullSeatedSide && slot.handCount >= 6 ? 0.010 : 0;
            const gripZLift =
              V3_CARD_FAN_Z_OFFSET +
              sideFanClearZ +
              sideHoofExtraZ +
              wideNorthFanExtraZ +
              (slot.v3FullSeatedSide
                ? V3_GRIP_CAP_Z_CLEARANCE * (0.94 + 0.06 * (1.0 - THREE.MathUtils.smoothstep(distFromGrip, 0.55, 1.45)))
                : V3_GRIP_CAP_Z_CLEARANCE);
            // Stage 13 [BUG-TESTER-19.1 / 22.1 / 32 / 33]: Project BOTH North AND West/East side-seat grip_cap along the exact bust->camera sightline ray!
            // Mathematically guarantees 0.00px screen-space double-hand / 4-arm parallax offset over painted body paws across ALL 10 characters & ALL camera angles!
            if (this.lastCameraWorldPos.lengthSq() > 0.01) {
              tmpP.set(surf.lx, surf.ly, surf.lz).applyMatrix4(matW);
              const rx = this.lastCameraWorldPos.x - tmpP.x;
              const ry = this.lastCameraWorldPos.y - tmpP.y;
              const rz = this.lastCameraWorldPos.z - tmpP.z;
              const rLen = Math.hypot(rx, ry, rz) || 1;
              const rayAdvance = Math.min(rLen * 0.42, Math.max(0.098, (gripBaseZ - surf.lz) + gripZLift + 0.036));
              gPos.setXYZ(
                vi,
                tmpP.x + (rx / rLen) * rayAdvance,
                tmpP.y + (ry / rLen) * rayAdvance,
                tmpP.z + (rz / rLen) * rayAdvance,
              );
            } else {
              tmpP.set(surf.lx, surf.ly, gripBaseZ + gripZLift).applyMatrix4(matW);
              gPos.setXYZ(vi, tmpP.x, tmpP.y, tmpP.z);
            }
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
    this.updateV3GroundingBatchGeometry(v3Slots);
  }

  /**
   * BUG-065: Writes all Tabletop Forearm/Card Contact Shadows, Chair Backrest AO Shadows, Side Chair Cushion Shadows,
   * and North Grounded Under-Table Seated Lap Volumes into ONE SINGLE 1-draw-call mesh (`V3GroundingContactBatch`)!
   */
  private updateV3GroundingBatchGeometry(v3Slots: MountedPartnerSlot[]): void {
    const posAttr = this.v3GroundingBatchGeom.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = this.v3GroundingBatchGeom.getAttribute('uv') as THREE.BufferAttribute;
    const maxQ = LivingPartnerRigManager.V3_GROUNDING_MAX_QUADS;
    let qIdx = 0;

    const writeWorldQuad = (
      p0: THREE.Vector3,
      p1: THREE.Vector3,
      p2: THREE.Vector3,
      p3: THREE.Vector3,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
    ) => {
      if (qIdx >= maxQ) return;
      const b = qIdx * 4;
      posAttr.setXYZ(b, p0.x, p0.y, p0.z);
      posAttr.setXYZ(b + 1, p1.x, p1.y, p1.z);
      posAttr.setXYZ(b + 2, p2.x, p2.y, p2.z);
      posAttr.setXYZ(b + 3, p3.x, p3.y, p3.z);
      uvAttr.setXY(b, u0, v0);
      uvAttr.setXY(b + 1, u1, v0);
      uvAttr.setXY(b + 2, u1, v1);
      uvAttr.setXY(b + 3, u0, v1);
      qIdx += 1;
    };

    const writeHorizQuad = (
      cx: number,
      y: number,
      cz: number,
      halfW: number,
      halfD: number,
      rotY: number,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
    ) => {
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);
      const pt = (lx: number, lz: number) =>
        new THREE.Vector3(cx + lx * c + lz * s, y, cz - lx * s + lz * c);
      writeWorldQuad(
        pt(-halfW, halfD),
        pt(halfW, halfD),
        pt(halfW, -halfD),
        pt(-halfW, -halfD),
        u0,
        v0,
        u1,
        v1,
      );
    };

    const writeVertQuad = (
      cx: number,
      cy: number,
      cz: number,
      halfW: number,
      halfH: number,
      rotY: number,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
    ) => {
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);
      const pt = (lx: number, ly: number) =>
        new THREE.Vector3(cx + lx * c, cy + ly, cz - lx * s);
      writeWorldQuad(
        pt(-halfW, -halfH),
        pt(halfW, -halfH),
        pt(halfW, halfH),
        pt(-halfW, halfH),
        u0,
        v0,
        u1,
        v1,
      );
    };

    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const p3 = new THREE.Vector3();

    for (const slot of v3Slots) {
      if (this.isSlotFilteredByDirector(slot)) continue;
      const rest = LivingPartnerRigManager.getV3SlotRestTransform(slot, this.portraitPokerSemicircle);
      const isNorth = slot.compass === 'north';

      if (isNorth || !slot.v3FullSeatedSide) {
        // 1. Rear Bust (North, 6-Max NW & 6-Max NE) Tabletop Forearm & Held-Card Contact Shadow (Q00)
        // On oval Velvet Club, NW/NE sit behind the curved navy bolster -> plant their 1st grounding shadow under their wing chair on FLOOR_Y so ZERO dark triangle slices the curved rail!
        const isVelvet = slot.worldId === 'velvet_club';
        const isWing6Max = slot.seat6Max === 'west_far' || slot.seat6Max === 'east_far';
        const wingSign = slot.seat6Max === 'west_far' ? -1 : slot.seat6Max === 'east_far' ? 1 : 0;
        if (isWing6Max && isVelvet) {
          writeHorizQuad(rest.x, FLOOR_Y + 0.004, rest.z - 0.02, 0.22, 0.22, rest.yaw, 0.52, 0.02, 0.98, 0.48);
        } else {
          const tableShadX = isWing6Max ? wingSign * 0.37 : rest.x;
          const tableShadZ = isWing6Max
            ? -0.295
            : isVelvet
              ? -0.286
              : slot.worldId === 'aquarium_slate'
                ? -0.400
                : slot.worldId === 'conservatory_hearth'
                  ? -0.370
                  : slot.worldId === 'kitchen_morning'
                    ? -0.345
                    : -0.335;
          const tableShadY = isVelvet ? 0.0020 : 0.0016;
          const northHalfW = isWing6Max ? 0.175 : isVelvet ? 0.212 : 0.255;
          const northHalfD = isWing6Max ? 0.062 : isVelvet ? 0.066 : 0.088;
          writeHorizQuad(tableShadX, tableShadY, tableShadZ, northHalfW, northHalfD, rest.yaw, 0.02, 0.52, 0.48, 0.98);
        }

        // 2. Chair Backrest Contact AO Shadow directly behind shoulders/back (Q10), pulled snug right against chair face!
        const backOffsetX = -Math.sin(rest.yaw) * 0.022;
        const backOffsetZ = -Math.cos(rest.yaw) * 0.022;
        writeVertQuad(
          rest.x + backOffsetX,
          rest.y - 0.02,
          rest.z + backOffsetZ,
          isWing6Max ? 0.24 : 0.27,
          isWing6Max ? 0.24 : 0.26,
          rest.yaw,
          0.52,
          0.52,
          0.98,
          0.98,
        );

        // 3. Grounded Shaded Under-Table Seated Lap Volume descending into chair cushion (Q01)
        // For 6-Max NW/NE wings, bridge flush under hem (+0.09m top -> -0.38m cushion) so shirt/sweater hems anchor seamlessly into the chair pan!
        const lapOffsetX = -Math.sin(rest.yaw) * (isWing6Max ? 0.004 : 0.016);
        const lapOffsetZ = -Math.cos(rest.yaw) * (isWing6Max ? 0.004 : 0.016);
        writeVertQuad(
          rest.x + lapOffsetX,
          isWing6Max ? -0.145 : -0.155,
          rest.z + lapOffsetZ,
          isWing6Max ? 0.245 : 0.245,
          isWing6Max ? 0.235 : 0.175,
          rest.yaw,
          0.02,
          0.02,
          0.48,
          0.48,
        );
      } else if (slot.v3FullSeatedSide) {
        const scale = Math.max(0.5, slot.portraitBustScale || 1.0);
        const sideY = -(1.0 - scale) * Math.abs(FLOOR_Y);
        slot.bustPivot.updateMatrixWorld(true);
        const mw = slot.bustPivot.matrixWorld;

        // 1. Side Chair Backrest Contact AO Shadow right against backrest cushion behind seated torso (Q10)
        const aoBackLz = -0.078 / scale;
        const aoCenterY = (0.04 - sideY) / scale;
        const aoHalfW = 0.245 / scale;
        const aoHalfH = 0.275 / scale;
        p0.set(-aoHalfW, aoCenterY - aoHalfH, aoBackLz).applyMatrix4(mw);
        p1.set(aoHalfW, aoCenterY - aoHalfH, aoBackLz).applyMatrix4(mw);
        p2.set(aoHalfW, aoCenterY + aoHalfH, aoBackLz).applyMatrix4(mw);
        p3.set(-aoHalfW, aoCenterY + aoHalfH, aoBackLz).applyMatrix4(mw);
        writeWorldQuad(p0, p1, p2, p3, 0.52, 0.52, 0.98, 0.98);

        // 2. Side Chair Seat-Pan Hip Contact Shadow strictly ABOVE cushion top under seated thighs/hips (Q11)
        const hipPanY = (SIDE_CHAIR_SEAT_PAN_Y + 0.022 - sideY) / scale;
        const panHalfW = 0.235 / scale;
        const panZ0 = -0.095 / scale;
        const panZ1 = 0.205 / scale;
        p0.set(-panHalfW, hipPanY, panZ1).applyMatrix4(mw);
        p1.set(panHalfW, hipPanY, panZ1).applyMatrix4(mw);
        p2.set(panHalfW, hipPanY, panZ0).applyMatrix4(mw);
        p3.set(-panHalfW, hipPanY, panZ0).applyMatrix4(mw);
        writeWorldQuad(p0, p1, p2, p3, 0.52, 0.02, 0.98, 0.48);
      }
    }

    // DiegeticLobbyStage owns the live right-side Collector Tuck Box contact shadow; zero orphaned legacy left-table shadow smudge!
    if (this.isLobbyMode) {
      // Intentionally no legacy (-0.275, +0.145) left-table smudge quad.
    }

    // Blackjack 3D Dealing Shoe solid contact shadow (+0.214) + whisper-soft transparent acrylic rim shadow (-0.214 — ZERO black dot inside clear empty discard tray!)
    // [BUG-S3-C3-05]: Suppress shoe/discard grounding blobs during isolated Split-Screen / Iso / PiP passes when pokerBlackjackRig is hidden!
    if (this.blackjackShoeShadowsActive && !this.directorIsolateSeat && !this.directorIsolatePlayerId) {
      writeHorizQuad(0.214, 0.0014, -0.148, 0.072, 0.128, -0.24, 0.52, 0.02, 0.98, 0.48);
      writeHorizQuad(-0.214, 0.0014, -0.152, 0.068, 0.086, 0.24, 0.52, 0.02, 0.62, 0.12);
    }

    // Park unused quads safely below floor
    for (let q = qIdx; q < maxQ; q += 1) {
      const b = q * 4;
      for (let k = 0; k < 4; k += 1) {
        posAttr.setXYZ(b + k, 0, -99, 0);
      }
    }
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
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
      s.turnCoasterMat.dispose();
    }
    this.slots = [];
    this.v3BustBatchMesh.visible = false;
    this.v3GripBatchMesh.visible = false;
    this.v3GroundingBatchMesh.visible = false;
    this.v3StudioFrontMesh.visible = false;
    this.v3StudioFrontGripMesh.visible = false;
    this.studioFrontActive = false;
    this.studioFrontSavedBatchVis = null;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.castPrewarmTimer !== null) {
      clearTimeout(this.castPrewarmTimer);
      this.castPrewarmTimer = null;
    }
    this.clearSlots();
    this.v3BustBatchGeom.dispose();
    this.v3BustBatchMat.dispose();
    this.v3BustBatchTex.dispose();
    this.v3GripBatchGeom.dispose();
    this.v3GripBatchMat.dispose();
    this.v3GripBatchTex.dispose();
    this.v3NdBatchTex.dispose();
    this.v3StudioFrontGeom.dispose();
    this.v3StudioFrontMat.dispose();
    this.v3StudioFrontTex.dispose();
    this.v3StudioNdTex.dispose();
    this.v3StudioFrontGripGeom.dispose();
    this.v3StudioFrontGripMat.dispose();
    this.v3StudioFrontGripTex.dispose();
    this.lazyHdStream.dispose();
    this.v3GroundingBatchGeom.dispose();
    this.v3GroundingBatchMat.dispose();
    this.v3GroundingBatchTex.dispose();
    this.v3ImageCache.clear();
    this.turnCoasterGeom.dispose();
    this.turnCoasterTex.dispose();
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
  }
}
