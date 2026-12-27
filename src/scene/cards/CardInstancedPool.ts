import * as THREE from 'three';
import type { Card } from '../../core/types';
import type {
  CardFlightEndpoint,
  CardFlightSpec,
  MicroVictoryBeat,
  RivalThinkingGestureKind,
  SeatCompass,
  TableSceneVisualState,
  VisualHandCard,
  VisualTableStack,
  WarChoreographyState,
} from '../../games/adapter';
import { CardAtlasComposer, getCardBackUvRect, getCardUvRect } from './CardAtlasComposer';
import {
  normalizePokerSeatKey,
  type FeltGhostSlipSpec,
  type PokerBlackjackVisualState,
  type PokerSeatKey,
  type RivalThinkingPhase,
  type StageArrivalHighlightTone,
  type XRayTableSnapshot,
} from '../DirectorVisualContract';
import { withAssetVersion } from '../assetVersion';
import {
  BLACKJACK_DISCARD_MOUTH_WORLD,
  BLACKJACK_SHOE_MOUTH_WORLD,
  BLACKJACK_SHOE_YAW_RAD,
  PokerBlackjackPropsRig,
} from '../props/PokerBlackjackPropsRig';
import { DEFAULT_POKER_ANCHORS, TABLE_COMPARTMENT_BOUNDS } from '../tables/TableRegistry';

const HOLDEM_DEALER_ORIGIN = new THREE.Vector3(0.0, 0.036, -0.26);
const HOLDEM_MUCK_ORIGIN = new THREE.Vector3(-0.28, 0.004, -0.17);
const RIVAL_SHOWDOWN_FELT_SLOTS: Record<
  'west_near' | 'west_far' | 'north' | 'east_far' | 'east_near',
  { x: number; z: number; yaw: number }
> = {
  // Stage 5 C3 (`Exec Driver 08_poker_result_stage_l998` Gus All-In cards floating off Park wood edge FIX):
  // Keep all 5 Wide/Desktop Showdown hands 100% solidly grounded ON the table planks/baize & clear of 5-Up monitor bezels!
  // Stage 13 [BUG-TESTER-12 + step_442]: Keep revealed All-In/Showdown rival hole cards cleanly north & outboard of Flop card 0!
  west_near: { x: -0.276, z: 0.124, yaw: 0.20 },
  west_far: { x: -0.258, z: -0.262, yaw: 0.14 },
  north: { x: 0.0, z: -0.268, yaw: 0.0 },
  east_far: { x: 0.258, z: -0.262, yaw: -0.14 },
  east_near: { x: 0.276, z: 0.124, yaw: -0.20 },
};
// Stage 5 C4 (`Plate 13` + `[BUG-C3-P0-02]` `c3_07b` Showdown A♣ J♣ top pips chopped behind CLEO WINS banner FIX):
// Pull Portrait Showdown rival pairs +44mm south (north z=-0.242, far z=-0.232, near z=-0.194) cleanly below Result banner!
const PORTRAIT_RIVAL_SHOWDOWN_FELT_SLOTS: Record<
  'west_near' | 'west_far' | 'north' | 'east_far' | 'east_near',
  { x: number; z: number; yaw: number }
> = {
  west_near: { x: -0.128, z: -0.194, yaw: 0.10 },
  west_far: { x: -0.122, z: -0.232, yaw: 0.06 },
  north: { x: 0.0, z: -0.242, yaw: 0.0 },
  east_far: { x: 0.122, z: -0.232, yaw: -0.06 },
  east_near: { x: 0.128, z: -0.194, yaw: -0.10 },
};
const NON_WINNER_DIM_TINT: [number, number, number] = [0.88, 0.89, 0.91];
const LIVE_BEST_UNUSED_DIM_TINT: [number, number, number] = [0.92, 0.92, 0.94];
const INACTIVE_SPLIT_DIM_TINT: [number, number, number] = [0.90, 0.91, 0.93];
const RABBIT_HUNT_TINT: [number, number, number] = [0.84, 0.91, 1.08];
const RABBIT_HUNT_GLOW: [number, number, number] = [0.08, 0.16, 0.28];

export const CARD_WIDTH_M = 0.116;
export const CARD_HEIGHT_M = 0.162;
export const CARD_THICKNESS_M = 0.0014;
const BASE_CARD_Y = 0.0026;
const STACK_MAX_Y_OFFSET = 0.055;
const MAX_BRASS_CLIP_SPAN_M = 0.11;
const MAX_CARD_INSTANCES = 160;
const MAX_HAND_INSTANCES = 16;
const MAX_SHADOW_INSTANCES = 128;
const MAX_CLIP_INSTANCES = 36;
const MAX_SEAL_INSTANCES = 24;
const SEAL_ATLAS_GRID = 4; // 4x4 = 16 reusable seal cells in 1 single 512x512 atlas!

function buildUnifiedCardGeometry(): THREE.BufferGeometry {
  const hw = CARD_WIDTH_M * 0.5;
  const hh = CARD_HEIGHT_M * 0.5;
  const hy = CARD_THICKNESS_M * 0.5;
  const r = 0.0065;

  const ring: Array<[number, number]> = [];
  const corners: Array<[number, number, number]> = [
    [hw - r, -hh + r, -Math.PI * 0.5],
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, Math.PI * 0.5],
    [-hw + r, -hh + r, Math.PI],
  ];
  const cornerPts: Array<Array<[number, number]>> = [];
  const cSegs = 2; // 3 pts/corner + intermediate straight-edge hinge vertices -> true corner-only 3D curl & FEWER tris/card (448 vs 480)!
  for (const [cx, cz, startAng] of corners) {
    const arc: Array<[number, number]> = [];
    for (let s = 0; s <= cSegs; s += 1) {
      const a = startAng + (s / cSegs) * (Math.PI * 0.5);
      arc.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    cornerPts.push(arc);
  }
  // Stage 12 [S12-P0-GFX-01]: Trim card geometry from 448 -> 264 tris/card (saves -184 tris/card = -9,384 tris on 51-card Old Maid -> ~36.8k <= 42k tris!)
  // while preserving crisp rounded corners, 3-ring bow arch, and smooth corner-only 3D peel!
  const edgeSubs = [3, 2, 3, 2];
  for (let ci = 0; ci < 4; ci += 1) {
    const curArc = cornerPts[ci];
    const nextArc = cornerPts[(ci + 1) % 4];
    for (const pt of curArc) {
      ring.push(pt);
    }
    const p0 = curArc[curArc.length - 1];
    const p1 = nextArc[0];
    const subs = edgeSubs[ci];
    for (let k = 1; k <= subs; k += 1) {
      const t = k / (subs + 1);
      ring.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const nRing = ring.length;
  // 3 concentric interior rings paired with subdivided straight edges -> 264 tris/card & buttery 3D corner-only peel!
  const ringScales = [0.55, 0.84, 1.0];

  const BOW_ARCH_M = 0.00085;
  const frontCenter = 0;
  positions.push(0, hy + BOW_ARCH_M, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  const frontRingStarts: number[] = [];
  for (const sc of ringScales) {
    frontRingStarts.push(positions.length / 3);
    for (const [rx, rz] of ring) {
      const px = rx * sc;
      const pz = rz * sc;
      const xNorm = px / hw;
      const bowY = (1 - xNorm * xNorm) * BOW_ARCH_M;
      const bowNx = xNorm * 0.062;
      const bowLen = Math.hypot(bowNx, 1);
      positions.push(px, hy + bowY, pz);
      normals.push(bowNx / bowLen, 1 / bowLen, 0);
      const u = (px + hw) / CARD_WIDTH_M;
      const v = 1.0 - (pz + hh) / CARD_HEIGHT_M;
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < nRing; i += 1) {
    const ni = (i + 1) % nRing;
    indices.push(frontCenter, frontRingStarts[0] + ni, frontRingStarts[0] + i);
  }
  for (let rIdx = 0; rIdx < frontRingStarts.length - 1; rIdx += 1) {
    const inner = frontRingStarts[rIdx];
    const outer = frontRingStarts[rIdx + 1];
    for (let i = 0; i < nRing; i += 1) {
      const ni = (i + 1) % nRing;
      indices.push(inner + i, inner + ni, outer + ni, inner + i, outer + ni, outer + i);
    }
  }

  const backCenter = positions.length / 3;
  positions.push(0, -hy + BOW_ARCH_M, 0);
  normals.push(0, -1, 0);
  uvs.push(-10 + 0.5, 0.5);
  const backRingStarts: number[] = [];
  for (const sc of ringScales) {
    backRingStarts.push(positions.length / 3);
    for (const [rx, rz] of ring) {
      const px = rx * sc;
      const pz = rz * sc;
      const xNorm = px / hw;
      const bowY = (1 - xNorm * xNorm) * BOW_ARCH_M;
      const bowNx = -xNorm * 0.062;
      const bowLen = Math.hypot(bowNx, 1);
      positions.push(px, -hy + bowY, pz);
      normals.push(bowNx / bowLen, -1 / bowLen, 0);
      const u = 1.0 - (px + hw) / CARD_WIDTH_M;
      const v = 1.0 - (pz + hh) / CARD_HEIGHT_M;
      uvs.push(-10 + u, v);
    }
  }
  for (let i = 0; i < nRing; i += 1) {
    const ni = (i + 1) % nRing;
    indices.push(backCenter, backRingStarts[0] + i, backRingStarts[0] + ni);
  }
  for (let rIdx = 0; rIdx < backRingStarts.length - 1; rIdx += 1) {
    const inner = backRingStarts[rIdx];
    const outer = backRingStarts[rIdx + 1];
    for (let i = 0; i < nRing; i += 1) {
      const ni = (i + 1) % nRing;
      indices.push(inner + i, outer + ni, inner + ni, inner + i, outer + i, outer + ni);
    }
  }

  const sideBase = positions.length / 3;
  for (let i = 0; i < nRing; i += 1) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % nRing];
    const xNorm0 = x0 / hw;
    const xNorm1 = x1 / hw;
    const bowY0 = (1 - xNorm0 * xNorm0) * BOW_ARCH_M;
    const bowY1 = (1 - xNorm1 * xNorm1) * BOW_ARCH_M;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    const b = sideBase + i * 4;
    positions.push(
      x0,
      -hy + bowY0,
      z0,
      x1,
      -hy + bowY1,
      z1,
      x1,
      hy + bowY1,
      z1,
      x0,
      hy + bowY0,
      z0,
    );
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
  cellTexelStepRef: { value: THREE.Vector2 },
  keyPosRef: { value: THREE.Vector3 },
  keyColorRef: { value: THREE.Color },
  rimColorRef: { value: THREE.Color },
  deckMaterialRef: { value: THREE.Vector4 },
): void {
  mat.customProgramCacheKey = () => 'card_instanced_pbr_v9';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBackUvRect = backUvRef;
    shader.uniforms.uCardCellTexelStep = cellTexelStepRef;
    shader.uniforms.uCardKeyPos = keyPosRef;
    shader.uniforms.uCardKeyColor = keyColorRef;
    shader.uniforms.uCardRimColor = rimColorRef;
    shader.uniforms.uDeckMaterialParams = deckMaterialRef;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec4 aUvRect;
         attribute vec3 aGlow;
         attribute vec3 aTint;
         attribute float aCornerSqueeze;
         attribute vec2 aCardFlex;
         varying vec4 vCardUvRect;
         varying vec3 vCardGlow;
         varying vec3 vCardTint;
         varying vec2 vRawCardUv;
         varying vec3 vCardWorldPos;
         varying vec3 vCardWorldNormal;
         varying float vCardPeekBoost;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vCardUvRect = aUvRect;
         vCardGlow = aGlow;
         vCardTint = aTint;
         vRawCardUv = uv;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         float sqSignedN = clamp(aCornerSqueeze, -1.0, 1.0);
         float sqAmtN = abs(sqSignedN);
         if (sqAmtN > 0.001) {
           float cardUpYN = 1.0;
           #ifdef USE_INSTANCING
             cardUpYN = instanceMatrix[1].y;
           #endif
           float isFaceDownN = cardUpYN < 0.0 ? 1.0 : 0.0;
           // Face-down player hole peek (sqSignedN > 0): curl local (+X, +Z) = World South-Left = front Jumbo Bottom-Right index (u=1,v=0)!
           // Face-down dealer peek (sqSignedN < 0): curl local (-X, -Z) = World North-Right upward cleanly away from South camera!
           float isPlayerFaceDownPeekN = (isFaceDownN > 0.5 && sqSignedN > 0.0) ? 1.0 : 0.0;
           float cornerSignXN = isFaceDownN > 0.5 ? (isPlayerFaceDownPeekN > 0.5 ? 1.0 : -1.0) : 1.0;
           float cornerSignZN = sqSignedN < 0.0 ? -1.0 : 1.0;
           float liftSignYN = isFaceDownN > 0.5 ? -1.0 : 1.0;
           vec2 hDirN = normalize(vec2(cornerSignXN * 0.76, cornerSignZN * 0.65));
           float hingeOffsetN = isPlayerFaceDownPeekN > 0.5 ? 0.031 : 0.024;
           float sRawN = max(0.0, dot(position.xz, hDirN) - hingeOffsetN);
           if (sRawN > 0.0001) {
             float thetaN = 0.0;
             if (isPlayerFaceDownPeekN > 0.5) {
               // Exact derivative match to begin_vertex linear arc curl over [0, bendLenN] (2.38 rad = 136 deg reveals 100% of Jumbo rank+suit on ALL 10 decks!)
               float targetAngN = sqAmtN * 2.38;
               float bendLenN = 0.028;
               thetaN = min(sRawN, bendLenN) * (targetAngN / bendLenN);
             } else {
               float maxAngleN = sqAmtN * (isFaceDownN > 0.5 ? 0.96 : 1.18);
               float curvatureN = maxAngleN / 0.074;
               thetaN = clamp(sRawN * curvatureN, 0.0, isFaceDownN > 0.5 ? 0.92 : 1.24);
             }
             float nAlong = dot(objectNormal.xz, hDirN);
             vec2 nPerp = objectNormal.xz - hDirN * nAlong;
             float nY = objectNormal.y;
             float cTN = cos(thetaN);
             float sTN = sin(thetaN);
             float rotAlong = nAlong * cTN - (liftSignYN * nY) * sTN;
             float rotY = liftSignYN * (nAlong * sTN + (liftSignYN * nY) * cTN);
             objectNormal = normalize(vec3(nPerp.x + hDirN.x * rotAlong, rotY, nPerp.y + hDirN.y * rotAlong));
           }
         }
         // Tactile 3D cardstock drag-velocity twist & spine-arch normal tilt (sign-exact to begin_vertex archY = aCardFlex.y*(1-fz^2) - |aCardFlex.y|*fz^2!)
         if (abs(aCardFlex.x) > 0.001 || abs(aCardFlex.y) > 0.001) {
           float fxN = clamp(position.x / 0.058, -1.0, 1.0);
           float fzN = clamp(position.z / 0.081, -1.0, 1.0);
           float dFlexDx = aCardFlex.x * fzN * 0.24;
           float dFlexDz = aCardFlex.x * fxN * 0.16 - (aCardFlex.y * 0.22 + abs(aCardFlex.y) * 0.11) * fzN;
           objectNormal = normalize(objectNormal + vec3(-dFlexDx, 0.0, -dFlexDz));
         }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCardPeekBoost = 0.0;
         float sqSigned = clamp(aCornerSqueeze, -1.0, 1.0);
         float sqAmt = abs(sqSigned);
         if (sqAmt > 0.001) {
           float cardUpY = 1.0;
           #ifdef USE_INSTANCING
             cardUpY = instanceMatrix[1].y;
           #endif
           // Strictly lift UPWARD (+worldY) for BOTH face-up (cardUpY > 0) AND face-down (cardUpY < 0) cards!
           // Signed negative aCornerSqueeze curls the far/dealer-facing corner (Z < 0) upward so a North
           // Blackjack dealer peeking at a face-down hole card tilts the curled card back toward the South camera
           // with ZERO underground table clipping and ZERO back-face culling!
           float isFaceDown = cardUpY < 0.0 ? 1.0 : 0.0;
           // Player face-down hole squeeze (sqSigned > 0):
           // Smooth, non-self-intersecting corner curl over 0.028m bendLen -> ZERO sawtooth black polygon tear and ZERO rank spoiler on resting 0.22 cue!
           float isPlayerFaceDownPeek = (isFaceDown > 0.5 && sqSigned > 0.0) ? 1.0 : 0.0;
           float cornerSignX = isFaceDown > 0.5 ? (isPlayerFaceDownPeek > 0.5 ? 1.0 : -1.0) : 1.0;
           float cornerSignZ = sqSigned < 0.0 ? -1.0 : 1.0;
           float liftSignY = isFaceDown > 0.5 ? -1.0 : 1.0;
           vec2 hDir = normalize(vec2(cornerSignX * 0.76, cornerSignZ * 0.65));
           float hingeOffset = isPlayerFaceDownPeek > 0.5 ? 0.031 : 0.024;
           float sRaw = max(0.0, dot(transformed.xz, hDir) - hingeOffset);
           if (sRaw > 0.0001) {
             float theta = 0.0;
             float curledS = 0.0;
             float liftY = 0.0;
             if (isPlayerFaceDownPeek > 0.5) {
               // Deep ~30% corner peel on active drag, gentle ~28 deg lift on resting 0.22 cue (ZERO self-intersection!)
               float targetAng = sqAmt * 2.38;
               float bendLen = 0.028;
               float sBend = min(sRaw, bendLen);
               float sPast = max(0.0, sRaw - bendLen);
               float curvature = max(0.001, targetAng / bendLen);
               theta = sBend * curvature;
               float arcR = 1.0 / curvature;
               curledS = sin(theta) * arcR + sPast * cos(theta);
               liftY = (1.0 - cos(theta)) * arcR + sPast * sin(theta);
               vCardPeekBoost = smoothstep(0.002, 0.016, sRaw);
             } else {
               float maxAngle = sqAmt * (isFaceDown > 0.5 ? 0.96 : 1.18);
               float curvature = maxAngle / 0.074;
               theta = clamp(sRaw * curvature, 0.0, isFaceDown > 0.5 ? 0.92 : 1.24);
               float arcR = 1.0 / max(0.001, curvature);
               curledS = sin(theta) * arcR;
               liftY = (1.0 - cos(theta)) * arcR;
               if (isFaceDown > 0.5) {
                 vCardPeekBoost = smoothstep(0.002, 0.016, sRaw);
               }
             }
             // Rotate card thickness (position.y = +-hy) with the bending normal so curling past 90 deg
             // physically places the front face cleanly ON TOP facing the camera!
             float thickY = transformed.y;
             transformed.xz += hDir * (curledS - sRaw - liftSignY * thickY * sin(theta));
             transformed.y = liftSignY * liftY + thickY * cos(theta);
           }
         }
         // Tactile 3D cardstock drag-velocity twist (aCardFlex.x) & thumb-hold arch flex (aCardFlex.y)
         if (abs(aCardFlex.x) > 0.001 || abs(aCardFlex.y) > 0.001) {
           float fx = clamp(transformed.x / 0.058, -1.0, 1.0);
           float fz = clamp(transformed.z / 0.081, -1.0, 1.0);
           float twistY = aCardFlex.x * fx * fz * 0.0068;
           float archY = aCardFlex.y * (1.0 - fz * fz) * 0.0042 - abs(aCardFlex.y) * fz * fz * 0.0022;
           transformed.y += twistY + archY;
         }
         vec4 cInstPos = vec4(transformed, 1.0);
         vec3 cInstNorm = objectNormal;
         #ifdef USE_INSTANCING
           cInstPos = instanceMatrix * cInstPos;
           cInstNorm = mat3(instanceMatrix) * cInstNorm;
         #endif
         vCardWorldPos = (modelMatrix * cInstPos).xyz;
         vCardWorldNormal = normalize(mat3(modelMatrix) * cInstNorm);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec4 uBackUvRect;
         uniform vec2 uCardCellTexelStep;
         uniform vec3 uCardKeyPos;
         uniform vec3 uCardKeyColor;
         uniform vec3 uCardRimColor;
         uniform vec4 uDeckMaterialParams;
         varying vec4 vCardUvRect;
         varying vec3 vCardGlow;
         varying vec3 vCardTint;
         varying vec2 vRawCardUv;
         varying vec3 vCardWorldPos;
         varying vec3 vCardWorldNormal;
         varying float vCardPeekBoost;
         float gCardLinenMicro = 0.0;
         float gCardAirCushion = 0.0;
         float gCardRawPaperLuma = 0.5;
         vec3 gCardRawTexRgb = vec3(0.5);
         vec2 gCardFaceUvShared = vec2(0.5);

         float cardRoundedBoxSdf(vec2 uv01) {
           vec2 p = abs(uv01 - vec2(0.5));
           vec2 cornerR = vec2(0.056, 0.0401);
           vec2 q = p - (vec2(0.5) - cornerR);
           return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - min(cornerR.x, cornerR.y);
         }`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
           vec2 gCardLocalUv = vec2(0.5);
           if (vRawCardUv.x < -15.0) {
             // BUG-017: Crisp sunlit cream-ivory layered cotton cardstock edge thickness with individual sheet micro-striations + optional 24k gilt edge!
             float edgeLit = smoothstep(-0.35, 0.85, dot(normalize(vCardWorldNormal), normalize(vec3(0.55, 0.72, 0.42))));
             float sheetRib = 0.86 + 0.14 * sin(vCardWorldPos.y * 4200.0);
             vec3 ivoryEdge = mix(vec3(0.66, 0.61, 0.54), vec3(0.97, 0.94, 0.88), edgeLit) * sheetRib;
             vec3 giltEdge = mix(vec3(0.68, 0.50, 0.18), vec3(1.08, 0.88, 0.44), edgeLit) * (0.90 + 0.10 * sheetRib);
             diffuseColor *= vec4(mix(ivoryEdge, giltEdge, uDeckMaterialParams.w * 0.78), 1.0);
           } else if (vRawCardUv.x < -5.0) {
             vec2 localBackUv = clamp(vec2(vRawCardUv.x + 10.0, vRawCardUv.y), 0.0, 1.0);
             gCardLocalUv = localBackUv;
             vec2 backAtlasUv = uBackUvRect.xy + localBackUv * uBackUvRect.zw;
             // Stage 7 [BUG-GFX-01]: Gentle +0.14 anti-moire LOD bias kills shimmering lattice hash on high-HF woven backs
             diffuseColor *= texture2D(map, backAtlasUv, 0.14);
             float edgeDist = -cardRoundedBoxSdf(localBackUv);
             float edgeAa = max(0.012, fwidth(edgeDist) * 1.65);
             float outerKeyline = smoothstep(0.0, edgeAa, edgeDist);
             // Clean warm burgundy/paper edge instead of harsh black stairstep outline!
             diffuseColor.rgb = mix(vec3(0.28, 0.21, 0.18), diffuseColor.rgb, outerKeyline);
             // Crisp sunlit cardstock thickness micro-bevel just inside the cut edge
             float bevelRim = smoothstep(0.006, 0.018, edgeDist) * (1.0 - smoothstep(0.018, 0.036, edgeDist));
             float topRightBevel = smoothstep(0.12, 0.92, localBackUv.y * 0.72 + localBackUv.x * 0.28);
             float botLeftLip = smoothstep(0.12, 0.92, (1.0 - localBackUv.y) * 0.65 + (1.0 - localBackUv.x) * 0.35);
             diffuseColor.rgb += vec3(0.060, 0.054, 0.044) * bevelRim * topRightBevel;
             diffuseColor.rgb *= 1.0 - bevelRim * botLeftLip * 0.12;

             // Upright rival-held card-fan depth shading (harmonized neutrally across ALL 6 venues & 11 decks — zero flat orange wash!)
             float uprightHeld = 1.0 - smoothstep(0.52, 0.76, abs(vCardWorldNormal.y));
             if (uprightHeld > 0.01) {
               vec2 gripD = vec2((localBackUv.x - 0.50) / 0.50, (localBackUv.y - 0.10) / 0.44);
               float pawCupAo = exp(-dot(gripD, gripD) * 1.15) * (1.0 - smoothstep(0.04, 0.62, localBackUv.y));
               float overlapSoft = (1.0 - smoothstep(0.01, 0.22, localBackUv.x)) * 0.16;
               float overlapCrease = (1.0 - smoothstep(0.005, 0.052, localBackUv.x)) * 0.22;
               float fanSunWrap = mix(0.86, 1.00, localBackUv.x * 0.48 + localBackUv.y * 0.52);
               float heldShade = 1.0 - uprightHeld * clamp(pawCupAo * 0.38 + overlapSoft + overlapCrease, 0.0, 0.46);
               // Stage 7 [GFX-BUG-19]: Neutral-cool albedo parity matching flat tabletop deck across all 6 venues & 10 decks
               // (compensates front-facing Velvet/Park key+pool warmth so Cleo/Hector held backs match flat Stock directly below!)
               vec3 roomHeldTone = mix(vec3(1.0), vec3(0.60, 0.61, 0.64), uprightHeld);
               diffuseColor.rgb *= heldShade * fanSunWrap * roomHeldTone;
               diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.024, 0.023, 0.022) * uprightHeld);
               float topRimKiss = uprightHeld * smoothstep(0.90, 0.99, localBackUv.y) * outerKeyline;
               float topIvoryLip = uprightHeld * smoothstep(0.960, 0.994, localBackUv.y) * outerKeyline;
               float rightEdgeLip = uprightHeld * smoothstep(0.950, 0.992, localBackUv.x) * outerKeyline;
               vec3 neutralPaperLip = vec3(0.92, 0.89, 0.84);
               diffuseColor.rgb += neutralPaperLip * (0.022 * topRimKiss + 0.032 * topIvoryLip + 0.016 * rightEdgeLip);
             } else {
               // Harmonize flat tabletop deck exposure so crimson backs keep rich velvet saturation
               float flatTableBack = smoothstep(0.76, 0.94, abs(vCardWorldNormal.y));
               diffuseColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.71, 0.71), flatTableBack);
             }
             gCardLinenMicro = sin(localBackUv.x * 235.0) * sin(localBackUv.y * 330.0);
             gCardAirCushion = sin((localBackUv.x + localBackUv.y) * 280.0) * sin((localBackUv.x - localBackUv.y) * 280.0);
             gCardFaceUvShared = localBackUv;
           } else {
             vec2 localFaceUv = clamp(vRawCardUv, 0.0, 1.0);
             gCardLocalUv = localFaceUv;
             vec2 faceAtlasUv = vCardUvRect.xy + localFaceUv * vCardUvRect.zw;
             // Stage 10 Extension [S10E-GFX-03] OPERATION RAZOR-SHARP CARDS AT ALL SCALES:
             // 1) Crisp negative mip-LOD bias (-0.65) keeps mid-distance Landscape & tabletop cards on sharp Mip-0 typography
             //    instead of mushy trilinear Mip-1/Mip-2 blur!
             // 2) Ringing-free adaptive 4-tap optical micro-sharpen strictly clamped inside vCardUvRect AND clamped to local
             //    [minN * 0.90, maxN] so corner indices (2H, 4C, 7S, 10D, QS) snap razor-sharp with ZERO white halo!
             vec4 cCenter = texture2D(map, faceAtlasUv, -0.65);
             vec2 uvMinCell = vCardUvRect.xy + vCardUvRect.zw * 0.004;
             vec2 uvMaxCell = vCardUvRect.xy + vCardUvRect.zw * 0.996;
             vec2 pxStep = max(fwidth(faceAtlasUv) * 0.42, vCardUvRect.zw * vec2(0.0022, 0.0016));
             vec3 cN = texture2D(map, clamp(faceAtlasUv + vec2(0.0,  pxStep.y), uvMinCell, uvMaxCell), -0.65).rgb;
             vec3 cS = texture2D(map, clamp(faceAtlasUv - vec2(0.0,  pxStep.y), uvMinCell, uvMaxCell), -0.65).rgb;
             vec3 cE = texture2D(map, clamp(faceAtlasUv + vec2(pxStep.x, 0.0),  uvMinCell, uvMaxCell), -0.65).rgb;
             vec3 cW = texture2D(map, clamp(faceAtlasUv - vec2(pxStep.x, 0.0),  uvMinCell, uvMaxCell), -0.65).rgb;
             vec3 cBlur = (cN + cS + cE + cW) * 0.25;
             vec3 cLo = min(cCenter.rgb, min(min(cN, cS), min(cE, cW)));
             vec3 cHi = max(cCenter.rgb, max(max(cN, cS), max(cE, cW)));
             float minifyAmt = smoothstep(0.0014, 0.0052, length(fwidth(localFaceUv)));
             float sharpGain = mix(0.24, 0.44, minifyAmt);
             cCenter.rgb = clamp(cCenter.rgb + (cCenter.rgb - cBlur) * sharpGain, cLo * 0.90, cHi);
             diffuseColor *= cCenter;
             float edgeDist = -cardRoundedBoxSdf(localFaceUv);
             // Clean stock-matched anti-aliased edge (eliminates dirty brown perimeter speckling along rounded corners!)
             float isFgCard = 1.0 - smoothstep(0.58, 0.84, abs(vCardWorldNormal.y));
             float edgeAa = max(mix(0.010, 0.015, isFgCard), fwidth(edgeDist) * mix(1.55, 1.85, isFgCard));
             float outerKeyline = smoothstep(0.0, edgeAa, edgeDist);
             float faceStockLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             vec3 lightPaperEdge = mix(vec3(0.76, 0.73, 0.68), vec3(0.84, 0.81, 0.76), isFgCard);
             vec3 edgeKeyCol = mix(diffuseColor.rgb * 0.82, lightPaperEdge, smoothstep(0.18, 0.45, faceStockLuma));
             diffuseColor.rgb = mix(edgeKeyCol, diffuseColor.rgb, outerKeyline);
             // Subtle clean cardstock rim highlight without dark shadow banding
             float bevelRim = smoothstep(0.005, 0.018, edgeDist) * (1.0 - smoothstep(0.018, 0.038, edgeDist));
             float topRightBevel = smoothstep(0.12, 0.95, localFaceUv.y * 0.65 + localFaceUv.x * 0.35);
             float botLeftLip = smoothstep(0.12, 0.95, (1.0 - localFaceUv.y) * 0.65 + (1.0 - localFaceUv.x) * 0.35);
             diffuseColor.rgb += vec3(0.095, 0.088, 0.072) * bevelRim * topRightBevel;
             diffuseColor.rgb *= 1.0 - bevelRim * botLeftLip * 0.06;
             // Keep flat face-up discard/meld/Poker cards luminous ivory off dark wood and emerald baize
             float flatFace = smoothstep(0.76, 0.96, vCardWorldNormal.y);
             diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 1.01, 0.99), flatFace);
             // Crisp warm overhead pool-light lift on a peeled-up face-down Poker/River/Double-Down corner underside facing South camera
             float peeledPeek = max(
               vCardPeekBoost,
               smoothstep(0.010, 0.036, vCardWorldPos.y) * smoothstep(0.28, 0.72, vCardWorldNormal.z) * (1.0 - flatFace)
             );
             diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.24 + vec3(0.065, 0.052, 0.036)), peeledPeek * 0.84);
             gCardLinenMicro = sin(localFaceUv.x * 255.0) * sin(localFaceUv.y * 360.0);
             gCardAirCushion = sin((localFaceUv.x + localFaceUv.y) * 290.0) * sin((localFaceUv.x - localFaceUv.y) * 290.0);
             gCardFaceUvShared = localFaceUv;
           }
           // Ultra-subtle tactile linen paper shimmer (toned down 60% so ivory stock looks silky & print-clean, never noisy!)
           float rawPaperLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           gCardRawPaperLuma = rawPaperLuma;
           gCardRawTexRgb = diffuseColor.rgb;
           diffuseColor.rgb *= 1.0 + (gCardLinenMicro * 0.005 + gCardAirCushion * 0.004 * uDeckMaterialParams.z) * smoothstep(0.35, 0.85, rawPaperLuma);
           // Gentle palm grounding on foreground held cards (bright crisp ivory top-to-bottom — never greyed out!)
           float isForegroundUpright = (1.0 - smoothstep(0.58, 0.84, abs(vCardWorldNormal.y))) * step(-1.0, vRawCardUv.x);
           float palmShade = mix(0.94, 1.02, smoothstep(0.02, 0.30, gCardLocalUv.y));
           diffuseColor.rgb *= mix(1.0, palmShade, isForegroundUpright * 0.65);

           // Stage 13 [BUG-TESTER-74a + 95c]: Crisp cool-neutral ivory unplayable cardstock (0.885 — ZERO muddy wet-cardboard brown!)
           bool isUnplayableDim = (vCardTint.r < 0.96 && vCardTint.r > 0.55);
           if (isUnplayableDim) {
             float isLightStock = smoothstep(0.14, 0.30, rawPaperLuma);
             vec3 shadeTint = mix(vec3(0.875, 0.88, 0.89), vec3(0.895, 0.90, 0.91), isLightStock);
             diffuseColor.rgb *= shadeTint;
           } else {
             diffuseColor.rgb *= pow(clamp(vCardTint, 0.0, 1.5), vec3(2.15));
           }
         #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         // Adaptively matte dark stock (Shibuya 1989 black / Cyanotype 1958 Prussian indigo) & tabletop linen cards so envMap specular glare never washes them out!
         float darkStockMask = 1.0 - smoothstep(0.10, 0.26, gCardRawPaperLuma);
         float baseCardRough = clamp(roughnessFactor + gCardLinenMicro * 0.045, 0.24, 0.92);
         roughnessFactor = mix(baseCardRough, 0.90, darkStockMask);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         // Stage 7 [BUG-S7-CARD-04]: Restrict dark-back diffuse damping strictly to card BACKS so Shibuya 1989 & Blueprint FACES stay luminous!
         float darkSpecDamp = mix(0.18, 1.0, smoothstep(0.08, 0.26, gCardRawPaperLuma));
         float darkDiffDamp = mix(0.84, 1.0, smoothstep(0.08, 0.24, gCardRawPaperLuma));
         float isBackSurface = step(vRawCardUv.x, -5.0) * step(-15.0, vRawCardUv.x);
         float uprightBackMask = isBackSurface * (1.0 - smoothstep(0.52, 0.76, abs(vCardWorldNormal.y)));
         float flatDarkMask = isBackSurface * smoothstep(0.72, 0.95, abs(vCardWorldNormal.y)) * (1.0 - smoothstep(0.08, 0.26, gCardRawPaperLuma));
         // Stage 7 [GFX-BUG-01 + GFX-BUG-19]: Match upright rival held card backs to flat tabletop dark-back diffuse exposure
         // across all 10 decks (including Velvet Club front key light) so held fans never wash out or turn salmon-orange!
         float darkBackDiffuseMask = max(flatDarkMask, uprightBackMask * (1.0 - smoothstep(0.08, 0.30, gCardRawPaperLuma)));
         reflectedLight.directDiffuse *= mix(1.0, 0.54, darkBackDiffuseMask) * mix(1.0, 0.66, uprightBackMask);
         reflectedLight.directSpecular *= darkSpecDamp * mix(1.0, 0.22, uprightBackMask);
         reflectedLight.indirectSpecular *= darkSpecDamp * mix(1.0, 0.26, uprightBackMask);
         reflectedLight.indirectDiffuse *= darkDiffDamp * mix(1.0, 0.78, uprightBackMask);
         // Venue-synced grazing practical-lamp Air-Cushion dimple specular + per-deck 24k gilt foil & holographic iridescence!
         {
           float dimplePerturb = (gCardLinenMicro * 0.042 + gCardAirCushion * 0.052 * uDeckMaterialParams.z);
           vec3 cN = normalize(vCardWorldNormal + vec3(dimplePerturb, dimplePerturb * 0.82, 0.0));
           vec3 cV = normalize(cameraPosition - vCardWorldPos);
           // Foreground camera-space hand cards sit near the lens facing +Z (0.42..0.95m); project the venue lamp forward/overhead so lamp sheen & 24k gilt foil catch held cards authentically!
           float isHandCameraSpace = (1.0 - smoothstep(0.55, 0.82, abs(vCardWorldNormal.y))) * step(-1.0, vRawCardUv.x) * step(length(cameraPosition - vCardWorldPos), 1.15);
           vec3 effCardKeyPos = mix(
             uCardKeyPos,
             vec3(uCardKeyPos.x * 0.55, max(uCardKeyPos.y, vCardWorldPos.y + 0.38), max(uCardKeyPos.z, vCardWorldPos.z + 0.42)),
             isHandCameraSpace
           );
           // Crisp press-printed ink punch on light casino cardstock + unified warm-ivory color temperature across BOTH held & felt cards!
           float isLightFacePrint = smoothstep(0.16, 0.50, gCardRawPaperLuma) * step(-1.0, vRawCardUv.x);
           float isTableFlatCard = smoothstep(0.58, 0.88, abs(vCardWorldNormal.y));
           // Unify felt vs held-rival cardstock white balance (prevents held cards looking yellow-orange while felt cards look cool cyan-grey!)
           vec3 unifiedIvoryTint = mix(vec3(0.99, 0.99, 1.00), vec3(1.05, 1.02, 0.96), isTableFlatCard);
           reflectedLight.directDiffuse *= unifiedIvoryTint;
           reflectedLight.indirectDiffuse = max(
             reflectedLight.indirectDiffuse * unifiedIvoryTint,
             diffuseColor.rgb * unifiedIvoryTint * (0.30 + 0.14 * isHandCameraSpace) * isLightFacePrint
           );
           vec3 lampDir = normalize(effCardKeyPos - vCardWorldPos);
           vec3 halfL = normalize(lampDir + cV);
           float ndotvC = clamp(dot(cN, cV), 0.0, 1.0);
           float paperMask = smoothstep(0.16, 0.62, gCardRawPaperLuma);
           float dimpleGlint = 0.62 + 0.38 * abs(mix(gCardLinenMicro, gCardAirCushion, uDeckMaterialParams.z));
           float lampGlint = pow(max(dot(cN, halfL), 0.0), mix(18.0, 30.0, uDeckMaterialParams.z)) * dimpleGlint;
           float lampDistFade = 1.0 / (1.0 + 0.38 * length(effCardKeyPos - vCardWorldPos));
           float fresnelRim = pow(1.0 - ndotvC, 3.2);
           float rimSide = uCardKeyPos.x >= 0.0
             ? (1.0 - smoothstep(-0.22, 0.18, vCardWorldPos.x))
             : smoothstep(-0.18, 0.22, vCardWorldPos.x);
           float flatTableCardDamp = mix(1.0, 0.48, smoothstep(0.70, 0.94, abs(vCardWorldNormal.y)));
           float fgHandSheenDamp = mix(1.0, 0.34, isHandCameraSpace);
           float uprightBackSheenDamp = mix(1.0, 0.12, uprightBackMask);
           vec3 warmLampSheen = uCardKeyColor * lampGlint * lampDistFade * (0.36 + 0.14 * uDeckMaterialParams.z) * paperMask * flatTableCardDamp * fgHandSheenDamp * uprightBackSheenDamp;
           vec3 coolRimKiss = uCardRimColor * fresnelRim * rimSide * 0.13 * paperMask * mix(1.0, 0.25, uprightBackMask);

           // Burnished 24k gold-foil specular glint strictly on warm ochre/gold court accents & ornamental gilt borders!
           float goldHueMask = smoothstep(0.08, 0.26, gCardRawTexRgb.r - gCardRawTexRgb.b)
                             * smoothstep(0.02, 0.20, gCardRawTexRgb.g - gCardRawTexRgb.b * 0.92)
                             * smoothstep(0.16, 0.42, gCardRawPaperLuma)
                             * (1.0 - smoothstep(0.72, 0.90, gCardRawPaperLuma));
           float foilSpec = pow(max(dot(cN, halfL), 0.0), 42.0) * (0.55 + 0.45 * abs(gCardAirCushion));
           vec3 giltFoilAdd = vec3(1.38, 1.08, 0.44) * foilSpec * goldHueMask * uDeckMaterialParams.x * 0.85;

           // Thin-film view-angle holographic iridescence (Shibuya 1989 Synth-Arcade & subtle Mucha Art Nouveau pearl!)
           vec3 holoAdd = vec3(0.0);
           if (uDeckMaterialParams.y > 0.01) {
             float holoPhase = ndotvC * 1.65 + gCardFaceUvShared.x * 0.72 + gCardFaceUvShared.y * 0.48;
             vec3 rainbow = 0.52 + 0.48 * cos(6.28318 * (holoPhase + vec3(0.0, 0.33, 0.67)));
             float neonEdgeMask = smoothstep(0.10, 0.45, length(gCardRawTexRgb - vec3(gCardRawPaperLuma)));
             float holoSpec = (pow(max(dot(cN, halfL), 0.0), 14.0) * 0.55 + fresnelRim * 0.45) * (0.35 + 0.65 * neonEdgeMask);
             holoAdd = rainbow * holoSpec * uDeckMaterialParams.y * 0.42;
           }

           reflectedLight.directSpecular += warmLampSheen + coolRimKiss + giltFoilAdd + holoAdd;
         }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vCardGlow * mix(0.04, 1.0, smoothstep(0.16, 0.52, gCardRawPaperLuma));
         if (vRawCardUv.x >= -1.0 && vCardPeekBoost > 0.01) {
           // BUG-P2-CLIP-12 + BUG-P2-G2-03 FIX: Warm felt-bounced fill illuminating curled hole-card paper undersides into crisp creamy ivory (#f0e7d4, ZERO #050505 black triangles!)
           totalEmissiveRadiance += diffuseColor.rgb * (0.86 * vCardPeekBoost) + vec3(0.22, 0.19, 0.14) * vCardPeekBoost;
         }`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `{
          // [PROD-GREYSCALE-CAL] Matte cotton-linen paper highlight shoulder: keeps ALL 5 Hero hand cards & tabletop faces
          // crisp warm ivory (~195-212 BT.709 lum, 0% >225 solid-RED glare on A♣/J♥/Q♥/3♠!) while preserving deep ink & court contrast!
          float cardPostLum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          if (cardPostLum > 0.42) {
            float softPaperPeak = 0.42 + (cardPostLum - 0.42) / (1.0 + (cardPostLum - 0.42) * 1.45);
            gl_FragColor.rgb *= softPaperPeak / max(cardPostLum, 0.0001);
          }
        }
        #include <tonemapping_fragment>`,
      );
  };
}

function buildRoundedCardFrameGeometry(): THREE.BufferGeometry {
  const traceRoundedLoop = (
    target: THREE.Shape | THREE.Path,
    halfW: number,
    halfH: number,
    rad: number,
    clockwise: boolean,
  ) => {
    const r = Math.min(rad, halfW * 0.45, halfH * 0.45);
    if (!clockwise) {
      target.moveTo(-halfW + r, -halfH);
      target.lineTo(halfW - r, -halfH);
      target.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
      target.lineTo(halfW, halfH - r);
      target.quadraticCurveTo(halfW, halfH, halfW - r, halfH);
      target.lineTo(-halfW + r, halfH);
      target.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
      target.lineTo(-halfW, -halfH + r);
      target.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);
    } else {
      target.moveTo(-halfW + r, -halfH);
      target.quadraticCurveTo(-halfW, -halfH, -halfW, -halfH + r);
      target.lineTo(-halfW, halfH - r);
      target.quadraticCurveTo(-halfW, halfH, -halfW + r, halfH);
      target.lineTo(halfW - r, halfH);
      target.quadraticCurveTo(halfW, halfH, halfW, halfH - r);
      target.lineTo(halfW, -halfH + r);
      target.quadraticCurveTo(halfW, -halfH, halfW - r, -halfH);
      target.lineTo(-halfW + r, -halfH);
    }
    target.closePath();
  };

  // Stage 7 [BUG-S7-CARD-02]: Sleek refined 1.8mm metallic hairline bezel (replaces chunky 3.7mm neon highlighter slab!)
  const outerHalfW = (CARD_WIDTH_M + 0.0036) * 0.5;
  const outerHalfH = (CARD_HEIGHT_M + 0.0036) * 0.5;
  const innerHalfW = (CARD_WIDTH_M + 0.0002) * 0.5;
  const innerHalfH = (CARD_HEIGHT_M + 0.0002) * 0.5;

  const shape = new THREE.Shape();
  traceRoundedLoop(shape, outerHalfW, outerHalfH, 0.0084, false);
  const hole = new THREE.Path();
  traceRoundedLoop(hole, innerHalfW, innerHalfH, 0.0066, true);
  shape.holes.push(hole);

  const geom = new THREE.ShapeGeometry(shape, 8);
  geom.rotateX(-Math.PI * 0.5);
  geom.translate(0, CARD_THICKNESS_M * 0.5 + 0.0005, 0);
  return geom;
}

function makeSoftCardDropShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    // Two-stage studio-photographed cardstock shadow: wide soft ambient penumbra + razor-tight deep contact-occlusion rim!
    const traceRRect = (pad: number, rr: number) => {
      const rw = 128 - pad * 2;
      const rh = 128 - pad * 2;
      ctx.beginPath();
      ctx.moveTo(pad + rr, pad);
      ctx.lineTo(pad + rw - rr, pad);
      ctx.quadraticCurveTo(pad + rw, pad, pad + rw, pad + rr);
      ctx.lineTo(pad + rw, pad + rh - rr);
      ctx.quadraticCurveTo(pad + rw, pad + rh, pad + rw - rr, pad + rh);
      ctx.lineTo(pad + rr, pad + rh);
      ctx.quadraticCurveTo(pad, pad + rh, pad, pad + rh - rr);
      ctx.lineTo(pad, pad + rr);
      ctx.quadraticCurveTo(pad, pad, pad + rr, pad);
      ctx.closePath();
    };
    // Stage 1: Soft directional ambient penumbra
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.72)';
    ctx.shadowBlur = 15;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.54)';
    traceRRect(16, 13);
    ctx.fill();
    ctx.restore();
    // Stage 2: Tight crisp cardstock-to-felt contact occlusion core (gives every card unmistakable 330gsm physical weight!)
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.96)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    traceRRect(13, 11);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export type SeatCompassDirection = 'south' | 'west' | 'north' | 'east';

export type DraggedCardOffsetInput =
  | {
      x: number;
      y: number;
      z?: number;
      space?: 'camera' | 'world' | 'norm' | 'pixels';
      playZoneReady?: boolean;
    }
  | THREE.Vector2
  | THREE.Vector3
  | [number, number];

export interface ActiveDraggedHandState {
  cardId: string;
  hoverSlotIndex: number;
  isPlayZoneReady: boolean;
  offsetCamX: number;
  offsetCamY: number;
}

function buildBeveledTokenGeometry(radius = 0.044, height = 0.0062, segs = 28): THREE.BufferGeometry {
  // Real 3D beveled milled-brass & clay medallion cylinder (1 draw call for all War/Go Fish tokens, zero flat paper stickers!)
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const bevel = 0.0014;
  const rInner = radius - bevel;

  // 1. Top circular emblem face (y = height, uv in [0..1] mapped to waxSealAtlasTex!)
  const topCenterIdx = 0;
  positions.push(0, height, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i <= segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * rInner, height, sa * rInner);
    normals.push(0, 1, 0);
    uvs.push(0.5 + ca * 0.495, 0.5 - sa * 0.495);
  }
  for (let i = 0; i < segs; i += 1) {
    indices.push(topCenterIdx, 1 + i + 1, 1 + i);
  }

  // 2. Gleaming beveled & fluted metallic antique-brass outer rim + side wall (uv.x < -5.0 flags milled rim in shader!)
  const ringProfile: Array<[number, number, number, number]> = [
    [rInner, height, 0.45, 0.89],
    [radius, height - bevel, 0.89, 0.45],
    [radius, 0.0004, 1.0, 0.0],
    [rInner, 0.0, 0.65, -0.76],
  ];
  const baseSideIdx = positions.length / 3;
  for (let r = 0; r < ringProfile.length; r += 1) {
    const [rad, py, nr, ny] = ringProfile[r];
    for (let i = 0; i <= segs; i += 1) {
      const uFrac = i / segs;
      const a = uFrac * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * rad, py, sa * rad);
      normals.push(ca * nr, ny, sa * nr);
      uvs.push(-10.0 + uFrac, r / (ringProfile.length - 1));
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < ringProfile.length - 1; r += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a0 = baseSideIdx + r * stride + i;
      const a1 = a0 + 1;
      const b0 = a0 + stride;
      const b1 = b0 + 1;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }

  // 3. Stage 11 Round 2: Solid milled antique-brass reverse underside (y = 0, normal = -Y) so 360-deg Wild-8 coin flips never show hollow backface culling!
  const botCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
  normals.push(0, -1, 0);
  uvs.push(-10.0, 0.35);
  for (let i = 0; i <= segs; i += 1) {
    const uFrac = i / segs;
    const a = uFrac * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * rInner, 0, sa * rInner);
    normals.push(0, -1, 0);
    uvs.push(-10.0 + uFrac, 0.72);
  }
  for (let i = 0; i < segs; i += 1) {
    indices.push(botCenterIdx, botCenterIdx + 1 + i, botCenterIdx + 1 + i + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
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
  cardId?: string;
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

export interface TableStackScreenBound {
  stackId: string;
  side: 'left' | 'right';
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface ComputedRivalBlindSlotPlacement {
  rivalId: string;
  slotIndex: number;
  slotCount: number;
  key: string;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  cardScale: number;
  isHovered: boolean;
}

interface ActiveFlight {
  card: Card;
  faceUp: boolean;
  startFaceUp: boolean;
  fromPos: THREE.Vector3;
  gatherPos?: THREE.Vector3;
  toPos: THREE.Vector3;
  toScale?: number;
  startScale?: number;
  startTimeMs: number;
  delayMs: number;
  durationMs: number;
  arcHeight: number;
  startRotY: number;
  spinYaw: number;
  kind: 'deal_or_play' | 'trick_sweep';
  sweepSourceId?: string;
  sweepSeatDir?: SeatCompassDirection;
  fromEndpoint?: CardFlightEndpoint;
  toEndpoint?: CardFlightEndpoint;
  isDeckOrFanPeel?: boolean;
  isPondDraw?: boolean;
  isHeroPickupPeel?: boolean;
  peekPoise?: boolean;
  holdDestinationUntilLand?: boolean;
  // Stage 2 Grand-Slam Poker & Blackjack physical flight hooks (+0 draw calls!)
  settleBounce?: number;
  endTiltX?: number;
  endGlow?: [number, number, number];
  endTint?: [number, number, number];
  isBurnCard?: boolean;
  isBlackjackShoeDeal?: boolean;
  isDoubleDownSnap?: boolean;
  isDiscardSweep?: boolean;
  isRabbitHunt?: boolean;
  holdPbCardId?: string;
  dramaticImpact?: boolean;
  pbImpactFired?: boolean;
  // Stage 6 Readable Human-Feel Flights & Golden Arrival Highlight (+0 draw calls!)
  isMonitorRimFlight?: boolean;
  isGoFishTransfer?: boolean;
  lateralStaggerM?: number;
  arrivalTone?: StageArrivalHighlightTone;
  apexScaleBoost?: number;
  // Stage 9 Physical Storytelling: gold apex flash on Go Fish "fished your wish" Pond draws!
  isGoldApexFlash?: boolean;
  // Stage 10 Gin Rummy & Blackjack Physical Storytelling (+0 draws!)
  isGinDiscardSnatch?: boolean;
  isGinLayoffFlight?: boolean;
  isBjDealerFlip?: boolean;
  // Stage 11 Round 2: Graceful lateral bow on Hearts Pass-3 fan slides & Trick-Winner Monitor-Bezel sweeps!
  lateralArc?: number;
}

interface ComputedHandPlacement {
  hc: VisualHandCard;
  row: number;
  slotIndex: number;
  camLz: number;
  isFrontProminent: boolean;
  isPlayable: boolean;
  isElevated: boolean;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  cardScale: number;
}

export interface PulledTableCardInput {
  sourceKind: 'pond' | 'discard' | 'rival_blind_slot';
  pondSlot?: number;
  rivalId?: string;
  rivalSlotIndex?: number;
  faceUpCard?: Card | null;
  dxPx: number;
  dyPx: number;
  clientX: number;
  clientY: number;
  isTouch?: boolean;
}

interface HandCardSpringState {
  lx: number;
  ly: number;
  lz: number;
  roll: number;
  pitch: number;
  scale: number;
  vx: number;
  vy: number;
  row: number;
}

const REJECT_SHAKE_DEFAULT_MS = 180;
const PLAY_ZONE_CAM_THRESHOLD_Y = 0.068;
const UNPLAYABLE_DIM_TINT: [number, number, number] = [0.64, 0.62, 0.60];
const BRIGHT_LEGAL_TINT: [number, number, number] = [1.0, 1.0, 1.0];

function initTintArray(instanceCount: number): Float32Array {
  const arr = new Float32Array(instanceCount * 3);
  arr.fill(1.0);
  return arr;
}

function parseCardFromIdFallback(rawId: string): Card {
  const suits: Card['suit'][] = ['spades', 'hearts', 'diamonds', 'clubs'];
  for (const s of suits) {
    const match = rawId.match(new RegExp(`(${s})-(\\d+)`, 'i'));
    if (match) {
      const rk = Math.max(2, Math.min(14, Number(match[2]) || 14)) as Card['rank'];
      return { id: `${s}-${rk}`, suit: s, rank: rk };
    }
  }
  return { id: rawId, suit: 'spades', rank: 14 };
}

function isHandCardPlayableFlag(hc: VisualHandCard): boolean {
  return Boolean((hc as VisualHandCard & { playable?: boolean }).playable ?? hc.isPlayable);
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
  private readonly tintAttr: THREE.InstancedBufferAttribute;
  private readonly cornerSqueezeAttr: THREE.InstancedBufferAttribute;
  private readonly cardFlexAttr: THREE.InstancedBufferAttribute;
  private readonly backUvUniform = { value: new THREE.Vector4(...getCardBackUvRect()) };
  private readonly tableCellTexelStepUniform = { value: new THREE.Vector2(8.0 / 2560, 7.0 / 3136) };

  // 2. Foreground Human Hand Hi-DPI InstancedMesh (384x540 texels/card on DPR-2 Mobile & Desktop!)
  private readonly handCardMesh: THREE.InstancedMesh;
  private readonly handCardMaterial: THREE.MeshStandardMaterial;
  private readonly handUvRectAttr: THREE.InstancedBufferAttribute;
  private readonly handGlowAttr: THREE.InstancedBufferAttribute;
  private readonly handTintAttr: THREE.InstancedBufferAttribute;
  private readonly handCornerSqueezeAttr: THREE.InstancedBufferAttribute;
  private readonly handCardFlexAttr: THREE.InstancedBufferAttribute;
  private readonly handBackUvUniform = {
    value: new THREE.Vector4(...CardAtlasComposer.getHandAtlasUvRect(15)),
  };
  private readonly handCellTexelStepUniform = { value: new THREE.Vector2(4.0 / 1536, 4.0 / 2160) };
  private readonly cardKeyPosUniform = { value: new THREE.Vector3(0.36, 0.36, -0.24) };
  private readonly cardKeyColorUniform = { value: new THREE.Color(1.0, 0.82, 0.48) };
  private readonly cardRimColorUniform = { value: new THREE.Color(0.44, 0.72, 1.0) };
  // (foilSheen, holoIridescence, linenDimple, giltEdge) — synced live per equipped collector deck!
  private readonly deckMaterialParamsUniform = { value: new THREE.Vector4(0.28, 0.0, 1.0, 0.18) };
  private cardLinenNormalTex: THREE.Texture | null = null;
  private cardLinenRoughnessTex: THREE.Texture | null = null;
  private cardLinenTexturesRequested = false;
  private poolDisposed = false;
  private atlasComposerRef: CardAtlasComposer | null = null;
  private readonly holeCardSqueezes = new Map<string, number>();
  private readonly holeCardSqueezeSprings = new Map<
    string,
    { cur: number; vel: number; target: number }
  >();
  private lastSqueezeSpringTickMs = 0;
  private squeezeSpringsSettling = false;
  private activeMaxSqueeze01 = 0;
  private riffleShuffleAnim: { startMs: number; durationMs: number; origin: THREE.Vector3 } | null =
    null;
  // Stage 11 Round 2: Physical 3D flipping 4-Color Crazy Eights Antique-Brass & Jewel-Enamel Suit Medallion (+0 draws!)
  private wildCoinFlipAnim: {
    startMs: number;
    durationMs: number;
    fromSuit: Card['suit'];
    toSuit: Card['suit'];
  } | null = null;
  private lastTrackedCrazySuit: Card['suit'] | null = null;
  private readonly wildSuitFlipGlintUniform = { value: 0.0 };
  private pokerBlackjackState: PokerBlackjackVisualState | null = null;
  private lastPbMode: 'inactive' | 'poker' | 'blackjack' = 'inactive';
  private lastPbCommunityIds: string[] = [];
  private lastPbHoleIds: string[] = [];
  private lastPbRevealedRivalKeys = new Set<string>();
  private lastPbMuckedRivalKeys = new Set<string>();
  private lastPbFoldMuckSeq = -1;
  private lastPbRiverSweatFaceUp: boolean | null = null;
  private lastPbRabbitIds: string[] = [];
  private lastPbWinningKey = '';
  private pbShowdownLiftStartMs = 0;
  // Stage 9: Live unprojected Studio Monitor bezel felt anchors + Best-5 Hand-Ignition wave (`+0` draws!)
  private monitorWorldAnchors = new Map<string, { pos: THREE.Vector3; screenNormX: number }>();
  private pendingWishFlashSeatId: string | null = null;
  private handUpgradePulseIds = new Set<string>();
  private handUpgradePulseOrder = new Map<string, number>();
  private handUpgradePulseStartMs = 0;
  private handUpgradePulseDurationMs = 950;
  private lastLiveBestFiveKey = '';
  private lastLiveBestCommunityCount = 0;
  // Stage 5 (#15): Universal 8-Game Winning-Card Spotlight (`winningCardIds` warm-gold lift + subtle non-winner dim)
  private winningSpotlightCardIds = new Set<string>();
  private winningSpotlightDimOthers = true;
  private winningSpotlightStartMs = 0;
  private lastSeenLaydownBeatSeq = -1;
  private lastSeenWarFourthSeq = -1;
  private warFourthStartMs = 0;
  private readonly scratchDummy = new THREE.Object3D();
  private readonly scratchColor = new THREE.Color();
  private rabbitHuntOverride: { cards: Card[]; startMs: number; durationMs: number } | null = null;
  private lastBjTableCardSnapshots = new Map<
    string,
    { card: Card; pos: THREE.Vector3; rotY: number; faceUp: boolean; scale: number }
  >();
  private sweptBjCardIds = new Set<string>();
  private lastBjShoeNumber = -1;
  private lastBjShoeRemaining = -1;
  private onPokerBlackjackCardLanded: ((x: number, z: number, dramatic: boolean) => void) | null =
    null;
  // Stage 5 C4 Superstar Pillar 1 (Plate 21): Slow-Mo Deciding Card Hover (+26mm lift + golden rim + snap-down micro-jolt!)
  private slowMoCardFlip: {
    cardId: string;
    startMs: number;
    holdMs: number;
    snapped: boolean;
  } | null = null;
  private onSlowMoCardSnap: ((x: number, z: number) => void) | null = null;

  // 2b. Inter-Card Soft Drop-Shadow Underlay & Rounded Active-Card Gilt/Ivory Highlight Frames (1 instanced draw call each, 0 leaks!)
  private readonly handShadowTex: THREE.CanvasTexture;
  private readonly handShadowMesh: THREE.InstancedMesh;
  private readonly activeCardFrameMesh: THREE.InstancedMesh;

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
  private hoveredPondSlot: number | null = null;
  private activeFlights: ActiveFlight[] = [];
  private lastPondTopWorldPos = new THREE.Vector3(-0.072, BASE_CARD_Y + 0.015, 0.0);
  private lastPondSlotPositions: THREE.Vector3[] = [];
  private lastDiscardTopWorldPos = new THREE.Vector3(0.072, BASE_CARD_Y + 0.015, 0.0);
  private lastWarCpuDeckTopPos = new THREE.Vector3(0.11, BASE_CARD_Y + 0.015, -0.215);
  private lastRivalSlotPositions = new Map<string, THREE.Vector3>();
  private lastRivalBlindSlotPlacements: ComputedRivalBlindSlotPlacement[] = [];
  private activeSuppressedHandIds = new Set<string>();
  private suppressedStackCardIds = new Set<string>();
  private activeRejectShakes = new Map<string, { startMs: number; durationMs: number }>();
  private sweptCenterIds = new Set<string>();
  private recentTableCardCache = new Map<
    string,
    { card: Card; worldPos: THREE.Vector3; rotY: number; faceUp: boolean }
  >();
  private recentCenterSnapshot: Array<{
    id: string;
    card: Card;
    worldPos: THREE.Vector3;
    rotY: number;
    faceUp: boolean;
  }> = [];

  private dimUnplayableCards = true;
  private directorHideHumanHand = false;
  private directorAllowAllRivalFans = false;
  private directorIsolateRivalId: string | null = null;
  private studioFrontRivalOverride: {
    playerId: string;
    pos: THREE.Vector3;
    fanWidthScale: number;
  } | null = null;
  private xraySnapshotOverride: XRayTableSnapshot | null = null;
  private crazyEightsWildSuit: Card['suit'] | null = null;
  private fourColorSuits = false;
  private targetHandDipPx = 0;
  private currentHandDipPx = 0;
  private tableCamFlatten01 = 0;
  private splayedStackId: string | null = null;
  private rivalFidgetStates = new Map<
    string,
    {
      intensity: number;
      falsePull: boolean;
      elapsedSec: number;
      phase?: RivalThinkingPhase;
      candidateSlot?: number | null;
      isIdleStudyingHand?: boolean;
      gestureKind?: RivalThinkingGestureKind | null;
    }
  >();
  private warDominoAnim: {
    cards: Card[];
    stolenRoyalIds: Set<string>;
    startMs: number;
    durationMs: number;
    staggerMs: number;
  } | null = null;
  private readonly warCenterCardSpawnMs = new Map<string, number>();
  private warHadPrevCenterCards = false;
  private prevWarHumanWonCount = 0;
  private prevWarCpuWonCount = 0;
  private prevWarRecycledSig = '';
  private warRefillGlideAnims: Array<{
    side: 'south' | 'north';
    startMs: number;
    durationMs: number;
  }> = [];
  private activeMicroVictory: {
    beat: MicroVictoryBeat;
    startMs: number;
    durationMs: number;
  } | null = null;
  private lastSeenMicroVictoryId: string | null = null;
  private activeGinMeldGlint: {
    cardIds: Set<string>;
    startMs: number;
    durationMs: number;
  } | null = null;
  private lastGinMeldCardIds = new Set<string>();
  private lastGinLayoffSeq = -1;
  private activeWarChoreo: {
    stage: WarChoreographyState['stage'];
    stageKey: string;
    stageStartMs: number;
    state: WarChoreographyState;
  } | null = null;
  private feltGhostSlips: Array<{
    card?: Card;
    label: string;
    worldPos: THREE.Vector3;
    startMs: number;
    durationMs: number;
  }> = [];
  private dragInputState: {
    cardId: string;
    rawOffset: DraggedCardOffsetInput | null;
    explicitHoverSlot: number | null;
  } | null = null;
  private resolvedDragState: ActiveDraggedHandState | null = null;
  private pulledTableCard: PulledTableCardInput | null = null;
  private resolvedPulledInsertSlot: number | null = null;
  private pendingReleaseWorldPos = new Map<string, { pos: THREE.Vector3; expiresAtMs: number }>();
  private customHandOrder: string[] | null = null;
  private lastGameIdForOrder: string | null = null;
  private lastHandSortMode: string | undefined = undefined;
  private lastSeenRejectionTimestamp = 0;

  private handSprings = new Map<string, HandCardSpringState>();
  private handSpringsSettling = false;
  private lastLayoutSignature = '';
  private lastSyncTimeMs = 0;

  private lastVisualState: TableSceneVisualState | null = null;
  private lastHandPlacements: ComputedHandPlacement[] = [];
  private lastTableStackPlacements: Array<{
    stackId: string;
    side: 'left' | 'right';
    cards: Array<{ worldPos: THREE.Vector3; worldQuat: THREE.Quaternion; cardScale: number }>;
  }> = [];
  private viewportWidth = 1280;
  private viewportHeight = 800;
  private handFocused = false;

  private rivalHandAnchors = new Map<
    string,
    {
      pos: THREE.Vector3;
      rotY: number;
      isV3GripLocked?: boolean;
      fanWidthScale?: number;
      isTextureReady?: boolean;
    }
  >();
  private rivalFanModifiers = new Map<
    string,
    {
      shiftX: number;
      shiftY: number;
      shiftZ?: number;
      spreadMult: number;
      sagTiltRad?: number;
      hideFan?: boolean;
    }
  >();
  private directorHiddenRivalIds = new Set<string>();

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
    this.tintAttr = new THREE.InstancedBufferAttribute(
      initTintArray(MAX_CARD_INSTANCES),
      3,
    );
    this.cornerSqueezeAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CARD_INSTANCES),
      1,
    );
    this.cardFlexAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_CARD_INSTANCES * 2),
      2,
    );
    geom.setAttribute('aUvRect', this.uvRectAttr);
    geom.setAttribute('aGlow', this.glowAttr);
    geom.setAttribute('aTint', this.tintAttr);
    geom.setAttribute('aCornerSqueeze', this.cornerSqueezeAttr);
    geom.setAttribute('aCardFlex', this.cardFlexAttr);

    this.cardMaterial = new THREE.MeshStandardMaterial({
      // BT.709 Greyscale calibrated warm cotton-linen stock (keeps tabletop Q♥/3♠/Board crisp warm ivory ~195-212, ZERO >225 red clip!)
      color: '#EAE2D2',
      roughness: 0.64,
      metalness: 0.03,
      envMapIntensity: 0.28,
      normalScale: new THREE.Vector2(0.44, 0.44),
    });
    attachCardInstancedShader(
      this.cardMaterial,
      this.backUvUniform,
      this.tableCellTexelStepUniform,
      this.cardKeyPosUniform,
      this.cardKeyColorUniform,
      this.cardRimColorUniform,
      this.deckMaterialParamsUniform,
    );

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
    this.handTintAttr = new THREE.InstancedBufferAttribute(
      initTintArray(MAX_HAND_INSTANCES),
      3,
    );
    this.handCornerSqueezeAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_HAND_INSTANCES),
      1,
    );
    this.handCardFlexAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_HAND_INSTANCES * 2),
      2,
    );
    handGeom.setAttribute('aUvRect', this.handUvRectAttr);
    handGeom.setAttribute('aGlow', this.handGlowAttr);
    handGeom.setAttribute('aTint', this.handTintAttr);
    handGeom.setAttribute('aCornerSqueeze', this.handCornerSqueezeAttr);
    handGeom.setAttribute('aCardFlex', this.handCardFlexAttr);

    // Grounded, physically lit warm-ivory cotton-linen player hand (BT.709 Greyscale calibrated: matte cotton roughness 0.66 keeps A♣/J♥ crisp warm ivory ~195-212, ZERO >225 red glare!)
    this.handCardMaterial = new THREE.MeshStandardMaterial({
      color: '#EAE2D2',
      emissive: '#14110C',
      emissiveIntensity: 0.04,
      roughness: 0.62,
      metalness: 0.03,
      envMapIntensity: 0.38,
      normalScale: new THREE.Vector2(0.46, 0.46),
    });
    attachCardInstancedShader(
      this.handCardMaterial,
      this.handBackUvUniform,
      this.handCellTexelStepUniform,
      this.cardKeyPosUniform,
      this.cardKeyColorUniform,
      this.cardRimColorUniform,
      this.deckMaterialParamsUniform,
    );

    this.handCardMesh = new THREE.InstancedMesh(handGeom, this.handCardMaterial, MAX_HAND_INSTANCES);
    this.handCardMesh.count = 0;
    this.handCardMesh.visible = false;
    this.handCardMesh.castShadow = false;
    this.handCardMesh.receiveShadow = true;
    this.handCardMesh.frustumCulled = false;
    this.handCardMesh.renderOrder = 6;
    this.root.add(this.handCardMesh);

    // Stage 4 Deep Grounded 3mm Warm-Umber Contact Shadow beneath tabletop & held cards (real cardstock elevation without black triangles!)
    this.handShadowTex = makeSoftCardDropShadowTexture();
    const shadowGeom = new THREE.PlaneGeometry(CARD_WIDTH_M * 1.15, CARD_HEIGHT_M * 1.12);
    shadowGeom.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.handShadowTex,
      color: '#0D0703',
      transparent: true,
      opacity: 0.68,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.handShadowMesh = new THREE.InstancedMesh(shadowGeom, shadowMat, MAX_SHADOW_INSTANCES);
    this.handShadowMesh.count = 0;
    this.handShadowMesh.frustumCulled = false;
    this.handShadowMesh.renderOrder = 7;
    this.root.add(this.handShadowMesh);

    // Rounded Gilt/Ivory Active/Hovered/Selected/Dragged Hand Card Frames (1 instanced draw call, 0 leaks!)
    const activeFrameGeom = buildRoundedCardFrameGeometry();
    const activeFrameMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthTest: true,
      depthWrite: false,
      toneMapped: true,
      forceSinglePass: true,
    });
    this.activeCardFrameMesh = new THREE.InstancedMesh(
      activeFrameGeom,
      activeFrameMat,
      MAX_HAND_INSTANCES,
    );
    this.activeCardFrameMesh.count = 0;
    this.activeCardFrameMesh.frustumCulled = false;
    this.activeCardFrameMesh.renderOrder = 8;
    const defaultBrass = new THREE.Color('#FFE47A');
    for (let i = 0; i < MAX_HAND_INSTANCES; i += 1) {
      this.activeCardFrameMesh.setColorAt(i, defaultBrass);
    }
    if (this.activeCardFrameMesh.instanceColor) {
      this.activeCardFrameMesh.instanceColor.needsUpdate = true;
    }
    this.root.add(this.activeCardFrameMesh);

    // Antique Brass Paperclip / Trio Clasp InstancedMesh
    const clipGeom = new THREE.BoxGeometry(0.024, 0.004, 0.016);
    const clipMat = new THREE.MeshStandardMaterial({
      color: '#D4A847',
      roughness: 0.24,
      metalness: 0.9,
    });
    this.brassClipMesh = new THREE.InstancedMesh(clipGeom, clipMat, MAX_CLIP_INSTANCES);
    this.brassClipMesh.count = 0;
    // Retired visually (pair spacing + rounded gilt framing replace the raw BoxGeometry brick on A♠ / Old Maid pairs while preserving count telemetry!)
    this.brassClipMesh.visible = false;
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

    const sealGeom = buildBeveledTokenGeometry(0.044, 0.0062, 28);
    this.waxSealUvAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_SEAL_INSTANCES * 4),
      4,
    );
    sealGeom.setAttribute('aSealUvRect', this.waxSealUvAttr);

    const sealMat = new THREE.MeshStandardMaterial({
      map: this.waxSealAtlasTex,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.78,
      metalness: 0.08,
    });
    sealMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSealFlipGlint = this.wildSuitFlipGlintUniform;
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
          `#include <common>\nuniform float uSealFlipGlint;\nvarying vec4 vSealUvRect;\nvarying vec2 vRawSealUv;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             if (vRawSealUv.x < -5.0) {
               // Milled fluted antique-brass & clay outer casino token rim with 24 crisp coin reeds + warm flip glint!
               float reedU = vRawSealUv.x + 10.0;
               float reedFlute = 0.80 + 0.20 * cos(reedU * 150.796);
               float bevelShade = mix(0.62, 1.12, 1.0 - smoothstep(0.0, 0.88, vRawSealUv.y));
               vec3 brassRgb = vec3(0.84, 0.65, 0.28) * reedFlute * bevelShade;
               brassRgb += vec3(0.28, 0.22, 0.09) * uSealFlipGlint;
               diffuseColor *= vec4(brassRgb, 1.0);
             } else {
               vec2 sealUv = vSealUvRect.xy + clamp(vRawSealUv, 0.0, 1.0) * vSealUvRect.zw;
               vec4 sealSample = texture2D(map, sealUv, -0.35);
               // Stage 13 [BUG-TESTER-35 / 39c]: Tame pure-white dome glare on Crazy Eights Suit Puck so saturated 4-Color suit enamel & antique brass pop crisply!
               float domeWhite = smoothstep(0.62, 0.92, dot(sealSample.rgb, vec3(0.3333)));
               sealSample.rgb *= mix(vec3(0.96, 0.94, 0.90), vec3(0.66, 0.61, 0.52), domeWhite);
               diffuseColor *= sealSample;
               diffuseColor.rgb += vec3(0.09, 0.07, 0.025) * uSealFlipGlint;
             }
           #endif`,
        );
    };
    this.waxSealMesh = new THREE.InstancedMesh(sealGeom, sealMat, MAX_SEAL_INSTANCES);
    this.waxSealMesh.count = 0;
    this.waxSealMesh.castShadow = true;
    this.waxSealMesh.receiveShadow = true;
    this.waxSealMesh.frustumCulled = false;
    this.root.add(this.waxSealMesh);

    // Stage 4 C6 [10_hearts_live_pass_trick1_p448]: Refined inlaid hairline antique-brass focus ring (kills flat neon-yellow circle!)
    const focusRingGeom = new THREE.RingGeometry(0.086, 0.092, 48);
    focusRingGeom.rotateX(-Math.PI * 0.5);
    this.tableFocusRingMesh = new THREE.Mesh(
      focusRingGeom,
      new THREE.MeshBasicMaterial({
        color: '#C7A258',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        forceSinglePass: true,
      }),
    );
    this.tableFocusRingMesh.visible = false;
    this.tableFocusRingMesh.renderOrder = 15;
    this.root.add(this.tableFocusRingMesh);

    // 3D Burnished-Gilt Card Outline Frame for Sighted Keyboard Focus on Hand Cards & Rival Blind Slots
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

    const ctx = this.waxSealAtlasCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(ox, oy, cellPx, cellPx);
      const isSuitGlyph = label === '♣' || label === '♦' || label === '♥' || label === '♠';
      if (isSuitGlyph) {
        // Stage 11 Round 2: Sculpted Beveled Antique-Brass & Jewel-Enamel Wild-8 Suit Coin (4-Color Suit Ink + crisp mip-LOD!)
        const cx = ox + 64;
        const cy = oy + 64;
        // 1. Dark burnished bronze outer coin rim
        ctx.fillStyle = '#201408';
        ctx.beginPath();
        ctx.arc(cx, cy, 63, 0, Math.PI * 2);
        ctx.fill();
        // 2. Multi-stop directional brushed antique-brass beveled bezel
        const brassGrad = ctx.createRadialGradient(cx - 20, cy - 22, 6, cx, cy, 61);
        brassGrad.addColorStop(0, '#FFF5C4');
        brassGrad.addColorStop(0.45, '#DFB154');
        brassGrad.addColorStop(0.82, '#9A6C22');
        brassGrad.addColorStop(1, '#4C300C');
        ctx.fillStyle = brassGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 60, 0, Math.PI * 2);
        ctx.fill();
        // 3. 16 precision-milled coin bezel flutes
        ctx.strokeStyle = 'rgba(255, 246, 212, 0.56)';
        ctx.lineWidth = 2.4;
        for (let fi = 0; fi < 16; fi += 1) {
          const ang = (fi / 16) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 51, cy + Math.sin(ang) * 51);
          ctx.lineTo(cx + Math.cos(ang) * 58, cy + Math.sin(ang) * 58);
          ctx.stroke();
        }
        // 4. Deep recessed jewel-enamel bevel ring matching active suit color
        ctx.fillStyle = hexColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 50, 0, Math.PI * 2);
        ctx.fill();
        // 5. Satin pearl-ivory enamel dome with subtle top-left studio sheen & recessed bezel AO
        const enamelGrad = ctx.createRadialGradient(cx - 14, cy - 16, 4, cx, cy, 45);
        enamelGrad.addColorStop(0, '#FFFDF7');
        enamelGrad.addColorStop(0.68, '#F6ECD8');
        enamelGrad.addColorStop(1, '#DFCFAE');
        ctx.fillStyle = enamelGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 44, 0, Math.PI * 2);
        ctx.fill();
        // 6. Hairline inner brass filigree ring
        ctx.strokeStyle = 'rgba(180, 134, 52, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, 41, 0, Math.PI * 2);
        ctx.stroke();
        // 7. Crisp embossed suit emblem with subtle cast bevel & jewel top specular
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 66px "Segoe UI Symbol", "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = 'rgba(20, 12, 4, 0.24)';
        ctx.fillText(label, cx + 1.8, cy + 5.8, 82);
        ctx.fillStyle = hexColor;
        ctx.fillText(label, cx, cy + 4, 82);
        ctx.strokeStyle = 'rgba(255, 252, 240, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.strokeText(label, cx, cy + 3.5, 82);
      } else {
        // Hefty milled antique-brass & clay parlor count medallion with radial lighting, 8 Paulson rim ticks & recessed enamel inlay!
        const cx = ox + 64;
        const cy = oy + 64;
        const brassGrad = ctx.createRadialGradient(cx - 18, cy - 18, 6, cx, cy, 62);
        brassGrad.addColorStop(0, '#FFF1BD');
        brassGrad.addColorStop(0.55, '#CFA049');
        brassGrad.addColorStop(1, '#5A3C10');
        ctx.fillStyle = brassGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 62, 0, Math.PI * 2);
        ctx.fill();
        // 8 milled Paulson clay/brass outer rim spots
        ctx.strokeStyle = 'rgba(255, 244, 212, 0.72)';
        ctx.lineWidth = 4;
        for (let ti = 0; ti < 8; ti += 1) {
          const ang = (ti / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 51, cy + Math.sin(ang) * 51);
          ctx.lineTo(cx + Math.cos(ang) * 59, cy + Math.sin(ang) * 59);
          ctx.stroke();
        }
        // Recessed deep enamel center medallion with subtle top-left directional specular sheen
        ctx.fillStyle = hexColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 48, 0, Math.PI * 2);
        ctx.fill();
        const innerSheen = ctx.createRadialGradient(cx - 14, cy - 16, 4, cx, cy, 48);
        innerSheen.addColorStop(0, 'rgba(255, 246, 224, 0.30)');
        innerSheen.addColorStop(0.65, 'rgba(0, 0, 0, 0.0)');
        innerSheen.addColorStop(1, 'rgba(10, 5, 2, 0.45)');
        ctx.fillStyle = innerSheen;
        ctx.beginPath();
        ctx.arc(cx, cy, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(248, 224, 166, 0.88)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(cx, cy, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FFF9EC';
        ctx.strokeStyle = 'rgba(18, 11, 6, 0.88)';
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (label.includes('\n')) {
          const [subTag, mainNum] = label.split('\n');
          ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
          ctx.lineWidth = 3.5;
          ctx.strokeText(subTag, cx, cy - 23, 76);
          ctx.fillStyle = '#F7DF9C';
          ctx.fillText(subTag, cx, cy - 23, 76);
          ctx.font = mainNum.length >= 3 ? '900 38px Georgia, "Times New Roman", serif' : '900 46px Georgia, "Times New Roman", serif';
          ctx.lineWidth = 5;
          ctx.strokeText(mainNum, cx, cy + 12, 82);
          ctx.fillStyle = '#FFF9EC';
          ctx.fillText(mainNum, cx, cy + 12, 82);
        } else {
          ctx.font = label.length >= 3 ? '900 44px Georgia, "Times New Roman", serif' : '900 58px Georgia, "Times New Roman", serif';
          ctx.strokeText(label, cx, cy + 2, 86);
          ctx.fillText(label, cx, cy + 2, 86);
        }
      }
    }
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
        roughness: 0.78,
        metalness: 0.08,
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
    body.name = 'PassEnvelopeBody';
    body.position.y = 0.007;
    body.castShadow = false;
    env.add(body);

    const sealMat = new THREE.MeshStandardMaterial({
      color: '#9C1B22',
      roughness: 0.32,
      metalness: 0.1,
    });
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.008, 22), sealMat);
    wax.name = 'PassEnvelopeWax';
    wax.position.set(0, 0.015, 0.0);
    env.add(wax);

    const envLabelTex = this.makePassEnvelopeTexture('PASS 3 CARDS', '0 / 3 SELECTED');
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
    const ctx = c.getContext('2d');
    if (ctx) {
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
    const ctx = c.getContext('2d');
    if (ctx) {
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
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  private ensureCardLinenPbrMapsLoaded(): void {
    if (this.cardLinenTexturesRequested || this.poolDisposed) return;
    if (typeof window === 'undefined' || typeof Image === 'undefined') return;
    this.cardLinenTexturesRequested = true;
    const loader = new THREE.TextureLoader();
    const setupMap = (tex: THREE.Texture) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1.5, 2.0);
      tex.anisotropy = Math.min(this.maxAnisotropy, 16);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
    };
    loader.load(
      withAssetVersion('./textures/card_linen_normal.webp'),
      (tex) => {
        if (this.poolDisposed) {
          tex.dispose();
          return;
        }
        setupMap(tex);
        this.cardLinenNormalTex = tex;
        this.cardMaterial.normalMap = tex;
        this.cardMaterial.needsUpdate = true;
        this.handCardMaterial.normalMap = tex;
        this.handCardMaterial.needsUpdate = true;
      },
      undefined,
      () => {
        // Ignore in headless unit tests without static server
      },
    );
    loader.load(
      withAssetVersion('./textures/card_linen_roughness.webp'),
      (tex) => {
        if (this.poolDisposed) {
          tex.dispose();
          return;
        }
        setupMap(tex);
        this.cardLinenRoughnessTex = tex;
        this.cardMaterial.roughnessMap = tex;
        this.cardMaterial.needsUpdate = true;
        this.handCardMaterial.roughnessMap = tex;
        this.handCardMaterial.needsUpdate = true;
      },
      undefined,
      () => {
        // Ignore in headless unit tests without static server
      },
    );
  }

  private updateTexelStepUniform(
    tex: THREE.Texture | null | undefined,
    cols: number,
    rows: number,
    target: { value: THREE.Vector2 },
  ): void {
    if (!tex) return;
    tex.anisotropy = Math.min(Math.max(1, this.maxAnisotropy), 16);
    const img = tex.image as { width?: number; height?: number } | undefined;
    const texW = img?.width ?? 0;
    const texH = img?.height ?? 0;
    if (texW >= 64 && texH >= 64) {
      target.value.set(cols / texW, rows / texH);
    }
  }

  public setAtlasTexture(tex: THREE.CanvasTexture, composer?: CardAtlasComposer): void {
    this.ensureCardLinenPbrMapsLoaded();
    this.updateTexelStepUniform(tex, 8, 7, this.tableCellTexelStepUniform);
    this.cardMaterial.map = tex;
    this.cardMaterial.needsUpdate = true;
    if (composer) {
      this.atlasComposerRef = composer;
      const handTex = composer.getForegroundHandTexture();
      if (handTex) {
        this.updateTexelStepUniform(handTex, 4, 4, this.handCellTexelStepUniform);
        this.handCardMaterial.map = handTex;
        this.handCardMaterial.needsUpdate = true;
      }
    } else if (!this.handCardMaterial.map) {
      this.updateTexelStepUniform(tex, 8, 7, this.handCellTexelStepUniform);
      this.handCardMaterial.map = tex;
      this.handCardMaterial.needsUpdate = true;
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.tableFocusRingMesh.visible = false;
      this.cardFocusFrameMesh.visible = false;
      this.handShadowMesh.count = 0;
      this.activeCardFrameMesh.count = 0;
      this.brassClipMesh.count = 0;
      this.dragInputState = null;
      this.resolvedDragState = null;
      this.activeRejectShakes.clear();
      this.sweptCenterIds.clear();
      this.recentTableCardCache.clear();
      this.recentCenterSnapshot = [];
      this.handSprings.clear();
      this.handSpringsSettling = false;
    }
  }

  public setDimUnplayableCards(enabled: boolean): void {
    if (this.dimUnplayableCards !== enabled) {
      this.dimUnplayableCards = enabled;
      if (this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  /**
   * Hides or restores the South foreground human hand cards cleanly during TV broadcast
   * `close_up_rival` Director shots so camera-bottom anchored cards never slice through the tabletop.
   */
  public setDirectorHideHumanHand(hidden: boolean): void {
    const next = Boolean(hidden);
    if (this.directorHideHumanHand === next) return;
    this.directorHideHumanHand = next;
    if (next) {
      this.lastHandPlacements = [];
      this.resolvedDragState = null;
      this.handCardMesh.count = 0;
      this.handCardMesh.visible = false;
      this.handShadowMesh.count = 0;
      this.handCardMesh.instanceMatrix.needsUpdate = true;
      this.handShadowMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  private highlightedHeroCardIds = new Set<string>();
  // Stage 6 #1: Automatic + explicit decaying luminous golden arrival highlight rim (`1.1–1.4s`) on just-played/transferred/winning cards!
  private recentArrivalHighlights = new Map<
    string,
    {
      startMs: number;
      durationMs: number;
      colorHex: string;
      rgb: [number, number, number];
      liftM: number;
    }
  >();

  public highlightRecentCardIds(
    cardIds: readonly string[] | null,
    opts?: { durationMs?: number; tone?: StageArrivalHighlightTone },
  ): void {
    const now = performance.now();
    if (!cardIds || cardIds.length === 0) {
      this.recentArrivalHighlights.clear();
      return;
    }
    const dur = THREE.MathUtils.clamp(
      typeof opts?.durationMs === 'number' && Number.isFinite(opts.durationMs) ? opts.durationMs : 1320,
      450,
      3200,
    );
    const tone = opts?.tone ?? 'gold';
    const palette: { hex: string; rgb: [number, number, number]; liftM: number } =
      tone === 'crimson'
        ? { hex: '#FF5A78', rgb: [0.42, 0.08, 0.14], liftM: 0.015 }
        : tone === 'wild'
          ? { hex: '#7CE8FF', rgb: [0.16, 0.34, 0.42], liftM: 0.015 }
          : tone === 'cool'
            ? { hex: '#9EE8C8', rgb: [0.12, 0.32, 0.24], liftM: 0.011 }
            : { hex: '#FFE066', rgb: [0.36, 0.27, 0.06], liftM: 0.014 };
    for (const rawId of cardIds) {
      const id = (rawId ?? '').trim();
      if (!id) continue;
      this.recentArrivalHighlights.set(id, {
        startMs: now,
        durationMs: dur,
        colorHex: palette.hex,
        rgb: palette.rgb,
        liftM: palette.liftM,
      });
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getRecentArrivalHighlightIds(): string[] {
    const now = performance.now();
    const active: string[] = [];
    for (const [id, rec] of this.recentArrivalHighlights) {
      if (now - rec.startMs < rec.durationMs) {
        active.push(id);
      }
    }
    return active;
  }

  private sampleRecentArrivalHighlight(
    cardId: string,
    nowMs: number,
  ): { active: boolean; env: number; liftY: number; colorHex: string; glow: [number, number, number] } {
    const rec = this.recentArrivalHighlights.get(cardId);
    if (!rec) {
      return { active: false, env: 0, liftY: 0, colorHex: '#FFE066', glow: [0, 0, 0] };
    }
    const age = nowMs - rec.startMs;
    if (age < 0 || age >= rec.durationMs) {
      return { active: false, env: 0, liftY: 0, colorHex: rec.colorHex, glow: [0, 0, 0] };
    }
    const u = age / rec.durationMs;
    // Crisp hold for first 45% so the player's eye locks immediately onto the arrived card, then smooth cubic ease-out fade!
    const env = u < 0.45 ? 1.0 : Math.pow(1.0 - (u - 0.45) / 0.55, 1.85);
    // Tactile +14mm spring settle over the first 480ms so the card physically "lands & glows" on the felt!
    const liftT = THREE.MathUtils.clamp(age / 480, 0, 1);
    const liftY = rec.liftM * Math.pow(1.0 - liftT, 2.1);
    return {
      active: env > 0.04,
      env,
      liftY,
      colorHex: rec.colorHex,
      glow: [rec.rgb[0] * env, rec.rgb[1] * env, rec.rgb[2] * env],
    };
  }

  public setHighlightedHeroCardIds(cardIds: readonly string[] | null): void {
    this.highlightedHeroCardIds.clear();
    if (cardIds) {
      for (const id of cardIds) {
        if (id) this.highlightedHeroCardIds.add(id);
      }
    }
  }

  /**
   * Stage 5 (#15): Universal 3-Beat Result Stage On-Felt Winning-Card Spotlight across ALL 8 games.
   * Physically lifts + warm-gold-rims the exact deciding cards while subtly dimming non-winning cards.
   */
  public setWinningCardSpotlight(
    cardIds: readonly string[] | null,
    opts?: { dimOthers?: boolean },
  ): void {
    const nextIds = (cardIds ?? []).filter(Boolean);
    const prevKey = Array.from(this.winningSpotlightCardIds).join('|');
    const nextKey = nextIds.join('|');
    this.winningSpotlightCardIds.clear();
    for (const id of nextIds) {
      this.winningSpotlightCardIds.add(id);
    }
    this.winningSpotlightDimOthers = opts?.dimOthers !== false;
    if (nextKey && nextKey !== prevKey) {
      this.winningSpotlightStartMs = performance.now();
    } else if (!nextKey) {
      this.winningSpotlightStartMs = 0;
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setHighlightedWinningCardIds(cardIds: readonly string[] | null): void {
    this.setWinningCardSpotlight(cardIds, { dimOthers: true });
  }

  /** Stage 5 C4 Superstar Pillar 1 (Plate 21): Lift deciding River / War-4th / BJ-hole card +26mm w/ golden edge halo, then snap + micro-jolt! */
  public triggerSlowMoCardFlip(cardId: string, holdMs = 450): boolean {
    const cleanId = (cardId ?? '').trim();
    if (!cleanId) return false;
    this.slowMoCardFlip = {
      cardId: cleanId,
      startMs: performance.now(),
      holdMs: Math.max(180, Math.min(1800, holdMs)),
      snapped: false,
    };
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
    return true;
  }

  public setOnSlowMoCardSnap(cb: ((x: number, z: number) => void) | null): void {
    this.onSlowMoCardSnap = cb;
  }

  public hasActiveSlowMoFlip(): boolean {
    return this.slowMoCardFlip !== null;
  }

  public setXRayTableSnapshot(snapshot: XRayTableSnapshot | null): void {
    this.xraySnapshotOverride = snapshot ? { ...snapshot } : null;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public isDirectorHideHumanHand(): boolean {
    return this.directorHideHumanHand;
  }

  /**
   * During Dual-Viewport 3D Split-Screen (`split_screen_duel`), bypass narrow-viewport main-camera
   * horizontal culling for West/East rival card fans so `rival_vs_rival` panes render complete 3-Layer Paw fans!
   */
  public setDirectorAllowAllRivalFans(allow: boolean): void {
    const next = Boolean(allow);
    if (this.directorAllowAllRivalFans === next) return;
    this.directorAllowAllRivalFans = next;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setViewportAndFocus(width: number, height: number, handFocused: boolean): void {
    this.viewportWidth = Number.isFinite(width) ? Math.max(320, width) : 1280;
    this.viewportHeight = Number.isFinite(height) ? Math.max(240, height) : 800;
    this.handFocused = Boolean(handFocused);
  }

  public setRivalHandAnchors(
    anchors: Map<
      string,
      {
        pos: THREE.Vector3;
        rotY: number;
        isV3GripLocked?: boolean;
        fanWidthScale?: number;
        isTextureReady?: boolean;
      }
    >,
  ): void {
    this.rivalHandAnchors = anchors;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Immediately purges all ephemeral flights, trick sweeps, ghost slips, riffles, micro-victories,
   * War choreographies, pull-drags, hover/drag state, and hidden-seat filters on Lobby return or match reset
   * so ZERO stray red card backs ever linger over Gus on the Start Screen!
   */
  public setCrazyEightsWildSuit(suit: Card['suit'] | null, fourColorSuits?: boolean): void {
    this.crazyEightsWildSuit = suit;
    if (fourColorSuits !== undefined) {
      this.fourColorSuits = Boolean(fourColorSuits);
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setFourColorSuits(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.fourColorSuits === next) return;
    this.fourColorSuits = next;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public resetTransientAnimations(): void {
    this.activeFlights = [];
    this.sweptCenterIds.clear();
    this.feltGhostSlips = [];
    this.riffleShuffleAnim = null;
    this.wildCoinFlipAnim = null;
    this.lastTrackedCrazySuit = null;
    this.wildSuitFlipGlintUniform.value = 0.0;
    this.warDominoAnim = null;
    this.activeMicroVictory = null;
    this.lastSeenMicroVictoryId = null;
    this.activeGinMeldGlint = null;
    this.activeWarChoreo = null;
    this.pulledTableCard = null;
    this.resolvedPulledInsertSlot = null;
    this.activeSuppressedHandIds.clear();
    this.suppressedStackCardIds.clear();
    this.activeRejectShakes.clear();
    this.pendingReleaseWorldPos.clear();
    this.hoveredBlindSlot = null;
    this.hoveredPondSlot = null;
    this.hoveredHandKey = null;
    this.dragInputState = null;
    this.resolvedDragState = null;
    this.recentCenterSnapshot = [];
    this.recentTableCardCache.clear();
    this.directorHiddenRivalIds.clear();
    this.handSprings.clear();
    this.handSpringsSettling = false;
    this.currentHandDipPx = 0;
    this.targetHandDipPx = 0;
    this.crazyEightsWildSuit = null;
    this.lastHandPlacements = [];
    this.lastTableStackPlacements = [];
    this.lastRivalSlotPositions.clear();
    this.lastRivalBlindSlotPlacements = [];
    this.cardMesh.count = 0;
    this.handCardMesh.count = 0;
    this.handCardMesh.visible = false;
    this.handShadowMesh.count = 0;
    this.activeCardFrameMesh.count = 0;
    this.brassClipMesh.count = 0;
    this.waxSealMesh.count = 0;
    this.cardMesh.instanceMatrix.needsUpdate = true;
    this.handCardMesh.instanceMatrix.needsUpdate = true;
    this.handShadowMesh.instanceMatrix.needsUpdate = true;
    this.activeCardFrameMesh.instanceMatrix.needsUpdate = true;
    this.brassClipMesh.instanceMatrix.needsUpdate = true;
    this.waxSealMesh.instanceMatrix.needsUpdate = true;
  }

  public setRivalFanModifiers(
    modifiers: Map<
      string,
      {
        shiftX: number;
        shiftY: number;
        shiftZ?: number;
        spreadMult: number;
        sagTiltRad?: number;
        hideFan?: boolean;
      }
    >,
  ): void {
    this.rivalFanModifiers = modifiers;
  }

  public setDirectorHiddenRivalIds(hiddenIds: Set<string>): void {
    this.directorHiddenRivalIds = hiddenIds;
  }

  /**
   * BUG-VS2-06 / BUG-VS2-07 FIX: Immediately rebuilds the instanced card mesh for a single-rival
   * Split-Screen pane or Rival TV Monitor pass — rendering strictly that isolated rival's held
   * card fan with ZERO stray center tabletop cards, ZERO other-rival fans, and ZERO Hero hand!
   */
  public setDirectorPassIsolation(isolateRivalId: string | null): void {
    const next = isolateRivalId && isolateRivalId.trim() ? isolateRivalId.trim() : null;
    if (this.directorIsolateRivalId === next) return;
    this.directorIsolateRivalId = next;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Stage 3 Max-Push (`0°` Front-Facing Studio Rig): temporarily repositions a side-seat rival's Layer-2 3D card fan
   * dead-center `0°` (`rotY = 0`) cleanly inside their `north_grip_cap` paws during PiP/Monitor/Split/Iso passes!
   */
  public setStudioFrontRivalOverride(
    playerId: string | null,
    pos: [number, number, number] | null,
    fanWidthScale = 1.12,
  ): void {
    const nextId = playerId && pos ? playerId.trim().toLowerCase() : null;
    const same =
      (!this.studioFrontRivalOverride && !nextId) ||
      (Boolean(this.studioFrontRivalOverride && nextId && pos) &&
        this.studioFrontRivalOverride!.playerId === nextId &&
        Math.abs(this.studioFrontRivalOverride!.pos.x - pos![0]) < 0.001 &&
        Math.abs(this.studioFrontRivalOverride!.pos.y - pos![1]) < 0.001 &&
        Math.abs(this.studioFrontRivalOverride!.pos.z - pos![2]) < 0.001);
    if (same) return;
    this.studioFrontRivalOverride =
      nextId && pos
        ? { playerId: nextId, pos: new THREE.Vector3(pos[0], pos[1], pos[2]), fanWidthScale }
        : null;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setRivalFidgetStates(
    states: Map<
      string,
      {
        intensity: number;
        falsePull: boolean;
        elapsedSec: number;
        phase?: RivalThinkingPhase;
        candidateSlot?: number | null;
        isIdleStudyingHand?: boolean;
        gestureKind?: RivalThinkingGestureKind | null;
      }
    >,
  ): void {
    this.rivalFidgetStates = states;
  }

  /**
   * Direct tactile in-fan rival thinking state hook (`idle` | `scanning_hand` | `considering_card` | `committing`).
   * Drives half-pulled (+22-26%) candidate cards, `falsePull` decoy tucks, and organic fan-study tilts inside the 3-Layer Paw Sandwich!
   */
  public setRivalThinkingState(
    seatId: string,
    phase: RivalThinkingPhase,
    opts?: { falsePull?: boolean; candidateSlot?: number; elapsedSec?: number },
  ): void {
    if (phase === 'idle') {
      this.rivalFidgetStates.delete(seatId);
    } else {
      const existing = this.rivalFidgetStates.get(seatId);
      const nextIntensity = phase === 'scanning_hand' ? 0.68 : phase === 'considering_card' ? 0.96 : 1.0;
      this.rivalFidgetStates.set(seatId, {
        intensity: nextIntensity,
        falsePull: Boolean(opts?.falsePull) && phase === 'considering_card',
        elapsedSec: opts?.elapsedSec ?? (existing?.phase === phase ? existing.elapsedSec : 0),
        phase,
        candidateSlot: opts?.candidateSlot ?? existing?.candidateSlot ?? null,
        isIdleStudyingHand: false,
      });
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public setForegroundHandDipPx(px: number): void {
    const next = THREE.MathUtils.clamp(Number.isFinite(px) ? px : 0, -260, 80);
    if (Math.abs(this.targetHandDipPx - next) > 0.05) {
      this.targetHandDipPx = next;
      if (this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  public getForegroundHandDipTargetPx(): number {
    return this.targetHandDipPx;
  }

  public setTableCamOverheadFlatten(flatten01: number, skipSync = false): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(flatten01) ? flatten01 : 0, 0, 1);
    if (Math.abs(this.tableCamFlatten01 - clamped) > 0.005) {
      this.tableCamFlatten01 = clamped;
      if (!skipSync && this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  public setPileSplayInspect(stackId: string | null): void {
    const clean = stackId && stackId.trim().length > 0 ? stackId.trim() : null;
    if (this.splayedStackId !== clean) {
      this.splayedStackId = clean;
      if (this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  public getPileSplayInspect(): string | null {
    return this.splayedStackId;
  }

  /**
   * 340ms 1.35x tilted hero peel flying toward the camera lens before slotting cleanly into the player's hand!
   */
  public triggerHeroPickupPeel(
    card: Card,
    fromEndpoint: CardFlightEndpoint | [number, number, number] | string,
    durationMs = 340,
  ): void {
    let fromPos: THREE.Vector3;
    if (Array.isArray(fromEndpoint)) {
      fromPos = new THREE.Vector3(
        Number(fromEndpoint[0]) || 0,
        Number(fromEndpoint[1]) || BASE_CARD_Y + 0.02,
        Number(fromEndpoint[2]) || 0,
      );
    } else if (typeof fromEndpoint === 'string') {
      if (
        fromEndpoint === 'pond' ||
        fromEndpoint === 'discard' ||
        fromEndpoint === 'war_cpu_deck' ||
        fromEndpoint === 'meld_left' ||
        fromEndpoint === 'meld_right' ||
        fromEndpoint === 'human'
      ) {
        fromPos = this.resolveFlightEndpointPos(fromEndpoint, card.id).pos;
      } else if (this.rivalHandAnchors.has(fromEndpoint)) {
        fromPos = this.resolveFlightEndpointPos({ rivalId: fromEndpoint }, card.id).pos;
      } else {
        fromPos = this.resolveFlightEndpointPos({ tableStackId: fromEndpoint }, card.id).pos;
      }
    } else {
      fromPos = this.resolveFlightEndpointPos(fromEndpoint, card.id).pos;
    }

    const resolvedTo = this.resolveFlightEndpointPos('human', card.id);
    const safeDur = Math.max(160, Math.min(1200, Math.round(Number.isFinite(durationMs) ? durationMs : 340)));
    this.activeFlights.push({
      card,
      faceUp: true,
      startFaceUp: false,
      fromPos,
      toPos: resolvedTo.pos,
      startScale: 0.92,
      toScale: resolvedTo.scale,
      startTimeMs: performance.now(),
      delayMs: 0,
      durationMs: safeDur,
      arcHeight: 0.072,
      startRotY: 0,
      spinYaw: fromPos.x >= 0 ? -0.22 : 0.22,
      kind: 'deal_or_play',
      toEndpoint: 'human',
      isDeckOrFanPeel: true,
      isHeroPickupPeel: true,
      peekPoise: true,
      holdDestinationUntilLand: true,
    });
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Flips burned Classic War spoils in a 2x3 Portrait (or horizontal Landscape) domino cascade
   * (45ms stagger per card) with golden specular glow `[0.24, 0.18, 0.04]` on any card in `stolenRoyalIds`!
   */
  public triggerWarSpoilsDominoFlip(
    cards: Card[],
    stolenRoyalIds: string[],
    durationMs = 1100,
  ): void {
    if (!cards || cards.length === 0) {
      this.warDominoAnim = null;
      return;
    }
    const safeDur = Math.max(380, Math.min(3500, Math.round(Number.isFinite(durationMs) ? durationMs : 1100)));
    this.warDominoAnim = {
      cards: cards.slice(0, 12),
      stolenRoyalIds: new Set(stolenRoyalIds ?? []),
      startMs: performance.now(),
      durationMs: safeDur,
      staggerMs: 45,
    };
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public isWarDominoFlipActive(): boolean {
    if (!this.warDominoAnim) return false;
    return performance.now() - this.warDominoAnim.startMs < this.warDominoAnim.durationMs;
  }

  public getMicroVictoryDebugState(): {
    activeMicroKind: MicroVictoryBeat['kind'] | null;
    activeMicroCardCount: number;
    activeGinGlintCount: number;
    warChoreoStage: WarChoreographyState['stage'] | null;
    warSpoilsCount: number;
  } {
    const now = performance.now();
    const microAlive =
      this.activeMicroVictory !== null &&
      now - this.activeMicroVictory.startMs < this.activeMicroVictory.durationMs;
    const micro = microAlive ? this.activeMicroVictory!.beat : null;
    const microCount = !micro
      ? 0
      : micro.kind === 'wild_eight_slam'
        ? 1
        : 'cards' in micro
          ? micro.cards.length
          : 2;
    const glintAlive =
      this.activeGinMeldGlint !== null &&
      now - this.activeGinMeldGlint.startMs < this.activeGinMeldGlint.durationMs;
    const wc = this.activeWarChoreo;
    return {
      activeMicroKind: micro?.kind ?? null,
      activeMicroCardCount: microCount,
      activeGinGlintCount: glintAlive ? this.activeGinMeldGlint!.cardIds.size : 0,
      warChoreoStage: wc?.stage ?? null,
      warSpoilsCount: wc?.state.capturedCards?.length ?? 0,
    };
  }

  /**
   * Emits a subtle 1.4s fading wake cue inside the existing InstancedMesh pool (ZERO extra draw calls, ZERO leaks!).
   */
  public triggerFeltGhostSlip(spec: FeltGhostSlipSpec): void {
    const dur = Math.max(250, Math.min(3500, Math.round(Number.isFinite(spec.durationMs) ? spec.durationMs! : 1400)));
    const wp = spec.worldPos
      ? new THREE.Vector3(spec.worldPos[0], Math.max(BASE_CARD_Y + 0.002, spec.worldPos[1]), spec.worldPos[2])
      : this.lastDiscardTopWorldPos.clone();
    if (this.feltGhostSlips.length >= 8) {
      this.feltGhostSlips.shift();
    }
    this.feltGhostSlips.push({
      card: spec.card,
      label: spec.label,
      worldPos: wp,
      startMs: performance.now(),
      durationMs: dur,
    });
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getActiveFeltGhostSlipCount(): number {
    const now = performance.now();
    this.feltGhostSlips = this.feltGhostSlips.filter((g) => now - g.startMs < g.durationMs);
    return this.feltGhostSlips.length;
  }

  public setWorldLightRig(worldId: string): void {
    switch (worldId) {
      case 'velvet_club':
        this.cardKeyPosUniform.value.set(0.27, 0.26, -0.26);
        this.cardKeyColorUniform.value.setRGB(1.0, 0.78, 0.42);
        this.cardRimColorUniform.value.setRGB(0.44, 0.56, 0.96);
        break;
      case 'conservatory_hearth':
        this.cardKeyPosUniform.value.set(0.65, 0.88, -0.18);
        this.cardKeyColorUniform.value.setRGB(1.0, 0.90, 0.64);
        this.cardRimColorUniform.value.setRGB(1.0, 0.54, 0.20);
        break;
      case 'aquarium_slate':
        this.cardKeyPosUniform.value.set(0.32, 0.34, -0.26);
        this.cardKeyColorUniform.value.setRGB(1.0, 0.84, 0.56);
        this.cardRimColorUniform.value.setRGB(0.22, 0.88, 0.98);
        break;
      case 'kitchen_morning':
        this.cardKeyPosUniform.value.set(-0.85, 0.95, -0.28);
        this.cardKeyColorUniform.value.setRGB(0.96, 0.98, 1.00);
        this.cardRimColorUniform.value.setRGB(0.78, 0.90, 0.84);
        break;
      case 'park_bench':
        this.cardKeyPosUniform.value.set(0.85, 1.45, -0.75);
        this.cardKeyColorUniform.value.setRGB(1.0, 0.90, 0.66);
        this.cardRimColorUniform.value.setRGB(0.58, 0.80, 1.0);
        break;
      case 'pullman_express':
      default:
        this.cardKeyPosUniform.value.set(0.264, 0.28, -0.296);
        this.cardKeyColorUniform.value.setRGB(1.0, 0.80, 0.46);
        this.cardRimColorUniform.value.setRGB(0.42, 0.72, 1.0);
        break;
    }
  }

  /**
   * Syncs authentic physical print-stock finishes per equipped collector deck (0 extra draw calls):
   * - `foilSheen`: 24k burnished metallic gold-leaf glint on court accents & borders
   * - `holoIridescence`: thin-film view-angle prismatic sheen (Shibuya 1989 Synth-Arcade, Mucha pearl)
   * - `linenDimple`: Bicycle Air-Cushion 45-deg diamond micro-dimple normal specular
   * - `giltEdge`: gilded metallic cardstock stack edge highlight
   */
  public setDeckMaterialProfile(deckId: string): void {
    switch (deckId) {
      case 'woodland_heraldry':
        // House of Ten — Cast Edition: Heirloom 24k gilt linen stock
        this.deckMaterialParamsUniform.value.set(0.72, 0.0, 0.82, 0.78);
        break;
      case 'tudor_tournament':
        // Shibuya 1989 Synth-Arcade: Holographic thin-film neon iridescence + satin dark stock
        this.deckMaterialParamsUniform.value.set(0.55, 0.92, 0.35, 0.40);
        break;
      case 'mucha_nouveau_1898':
        // 1898 Mucha Art Nouveau: Burnished 24k Belle Epoque gold-leaf + subtle mother-of-pearl shimmer
        this.deckMaterialParamsUniform.value.set(0.88, 0.18, 0.68, 0.92);
        break;
      case 'reef_menagerie':
        // Edo Ukiyo-e Woodblock: Hand-laid Washi mulberry fiber + vermilion/gold-leaf hanko glint
        this.deckMaterialParamsUniform.value.set(0.45, 0.0, 0.65, 0.45);
        break;
      case 'pulp_comic_1962':
        // 1962 Golden-Age Pulp Comic: Authentic matte uncoated vintage newsprint
        this.deckMaterialParamsUniform.value.set(0.05, 0.0, 0.45, 0.0);
        break;
      case 'sailor_tattoo_flash':
        // 1950s Sailor Tattoo Flash: Heavy buff cotton-rag flash paper
        this.deckMaterialParamsUniform.value.set(0.18, 0.0, 0.70, 0.12);
        break;
      case 'oaxaca_loteria_folk':
        // Oaxaca Loteria Woodcut: Deep letterpress linen + warm gilt accent
        this.deckMaterialParamsUniform.value.set(0.35, 0.0, 0.82, 0.30);
        break;
      case 'cyanotype_blueprint_1958':
        // 1958 Cyanotype Blueprint: Crisp architectural drafting vellum (low-glare matte)
        this.deckMaterialParamsUniform.value.set(0.12, 0.0, 0.30, 0.05);
        break;
      case 'risograph_garden_1972':
        // 1972 Risograph Folk Garden: Uncoated tactile soy-ink screenprint stock
        this.deckMaterialParamsUniform.value.set(0.15, 0.0, 0.60, 0.10);
        break;
      case 'hoyle_heritage':
      default:
        // Vegas Strip Jumbo '74: Iconic Bicycle Air-Cushion 45-deg diamond-dimple casino finish!
        this.deckMaterialParamsUniform.value.set(0.28, 0.0, 1.0, 0.18);
        break;
    }
  }

  public getDeckMaterialProfile(): [number, number, number, number] {
    const v = this.deckMaterialParamsUniform.value;
    return [v.x, v.y, v.z, v.w];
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

  public setHoveredPondSlot(slotIndex: number | null): void {
    if (this.hoveredPondSlot !== slotIndex) {
      this.hoveredPondSlot = slotIndex;
      if (this.lastVisualState) this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Live pointer drag-to-reorder & drag-up-to-table controller for foreground hand cards.
   * Smoothly animates sibling cards into shifted preview slots and highlights upward play-zone readiness.
   */
  public snapshotDraggedCardRelease(): { cardId: string; worldPos: [number, number, number] } | null {
    const activeId = this.dragInputState?.cardId;
    if (!activeId) return null;
    const placement = this.lastHandPlacements.find((hp) => hp.hc.card.id === activeId);
    const cached = this.recentTableCardCache.get(activeId);
    const pos = placement?.worldPos ?? cached?.worldPos;
    if (!pos) return null;
    const cloned = pos.clone();
    this.pendingReleaseWorldPos.set(activeId, {
      pos: cloned,
      expiresAtMs: performance.now() + 320,
    });
    return {
      cardId: activeId,
      worldPos: [cloned.x, cloned.y, cloned.z],
    };
  }

  public triggerIllegalDropBounce(cardId: string, explicitFromWorld?: [number, number, number]): void {
    const handMatch = this.lastHandPlacements.find(
      (hp) => hp.hc.card.id === cardId || hp.hc.clickKey === cardId,
    );
    const card = handMatch?.hc.card ?? parseCardFromIdFallback(cardId);
    const pending = this.pendingReleaseWorldPos.get(card.id);
    this.pendingReleaseWorldPos.delete(card.id);
    const fromVec = explicitFromWorld
      ? new THREE.Vector3(...explicitFromWorld)
      : pending && pending.expiresAtMs >= performance.now()
        ? pending.pos.clone()
        : null;
    if (fromVec && handMatch) {
      this.activeFlights.push({
        card,
        faceUp: true,
        startFaceUp: true,
        fromPos: fromVec,
        toPos: handMatch.worldPos.clone(),
        startScale: 0.90,
        toScale: handMatch.cardScale,
        startTimeMs: performance.now(),
        delayMs: 0,
        durationMs: 265,
        arcHeight: 0.045,
        startRotY: 0,
        spinYaw: -0.14,
        kind: 'deal_or_play',
        toEndpoint: 'human',
        isDeckOrFanPeel: false,
        peekPoise: false,
        holdDestinationUntilLand: true,
      });
    }
    this.triggerCardRejectShake(card.id, 240);
  }

  public setPulledTableCard(input: PulledTableCardInput | null): void {
    const hadPull = this.pulledTableCard !== null;
    this.pulledTableCard = input ? { ...input } : null;
    if (!input) {
      this.resolvedPulledInsertSlot = null;
    }
    if ((hadPull || input) && this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getPulledTableInsertSlot(): number | null {
    return this.resolvedPulledInsertSlot;
  }

  public setDraggedHandCard(
    cardId: string | null,
    worldOrNormOffset?: DraggedCardOffsetInput | null,
    hoverSlotIndex?: number | null,
  ): void {
    if (!cardId) {
      const hadDrag = this.dragInputState !== null;
      this.dragInputState = null;
      this.resolvedDragState = null;
      if (hadDrag && this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
      return;
    }

    this.dragInputState = {
      cardId,
      rawOffset: worldOrNormOffset ?? null,
      explicitHoverSlot:
        typeof hoverSlotIndex === 'number' && Number.isFinite(hoverSlotIndex)
          ? Math.max(0, Math.round(hoverSlotIndex))
          : null,
    };
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getDraggedHandState(): ActiveDraggedHandState | null {
    return this.resolvedDragState ? { ...this.resolvedDragState } : null;
  }

  public setCustomHandOrder(orderedCardIds: string[] | null): void {
    this.customHandOrder = orderedCardIds ? [...orderedCardIds] : null;
    if (this.lastVisualState) {
      if (this.lastVisualState.hasCustomHandOrder !== undefined) {
        this.lastVisualState = {
          ...this.lastVisualState,
          hasCustomHandOrder: this.customHandOrder !== null,
          customHandOrder: this.customHandOrder ? [...this.customHandOrder] : undefined,
        };
      }
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getCustomHandOrder(): string[] | null {
    return this.customHandOrder ? [...this.customHandOrder] : null;
  }

  public reorderHandCard(cardId: string, targetSlotIndex: number): string[] | null {
    if (
      !cardId ||
      !Number.isFinite(targetSlotIndex) ||
      !this.lastVisualState ||
      this.lastVisualState.humanHand.length <= 1
    ) {
      return null;
    }
    const ordered = this.applyCustomOrderToHand(this.lastVisualState.humanHand);
    const fromIdx = ordered.findIndex((h) => h.card.id === cardId || h.clickKey === cardId);
    if (fromIdx < 0) return null;
    const clampedTo = Math.max(0, Math.min(ordered.length - 1, Math.round(targetSlotIndex)));
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(clampedTo, 0, moved);
    const nextOrder = ordered.map((h) => h.card.id);
    this.customHandOrder = nextOrder;
    if (this.lastVisualState.hasCustomHandOrder !== undefined) {
      this.lastVisualState = {
        ...this.lastVisualState,
        hasCustomHandOrder: true,
        customHandOrder: [...nextOrder],
      };
    }
    this.syncVisualState(this.lastVisualState, this.cameraRef);
    return [...nextOrder];
  }

  public commitDraggedHandReorder(): string[] | null {
    const active = this.resolvedDragState;
    this.dragInputState = null;
    this.resolvedDragState = null;
    if (!active) {
      if (this.lastVisualState) this.syncVisualState(this.lastVisualState, this.cameraRef);
      return this.getCustomHandOrder();
    }
    return this.reorderHandCard(active.cardId, active.hoverSlotIndex);
  }

  /**
   * Triggers a crisp 180ms damped horizontal rejection head-shake on an illegal/unplayable card tap.
   */
  public triggerCardRejectShake(cardId: string, durationMs = REJECT_SHAKE_DEFAULT_MS): void {
    if (!cardId) return;
    const safeDuration = Number.isFinite(durationMs)
      ? Math.max(60, durationMs)
      : REJECT_SHAKE_DEFAULT_MS;
    this.activeRejectShakes.set(cardId, {
      startMs: performance.now(),
      durationMs: safeDuration,
    });
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public triggerWildSuitCoinFlip(newSuit: Card['suit'], prevSuit?: Card['suit'] | null): void {
    const fromSuit = prevSuit ?? this.lastTrackedCrazySuit ?? newSuit;
    this.lastTrackedCrazySuit = newSuit;
    this.wildCoinFlipAnim = {
      startMs: performance.now(),
      durationMs: 560,
      fromSuit,
      toSuit: newSuit,
    };
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Stage 11 Round 2: Tactile 3D Hearts Pass-3 Card-Slide Exchange — fans 3 outgoing cards smoothly to the pass
   * neighbor's live Studio Monitor bezel while gliding 3 newly received cards smoothly into Hero's hand!
   */
  public triggerHeartsPassSlideExchange(opts: {
    outgoingCards: Card[];
    outgoingToSeatOrCompass: string;
    incomingCards: Card[];
    incomingFromSeatOrCompass: string;
  }): void {
    const now = performance.now();
    const resolvePassSeatPos = (seatKey: string, fallbackX: number): THREE.Vector3 => {
      const k = seatKey.trim().toLowerCase();
      const mon = this.monitorWorldAnchors.get(k);
      if (mon) {
        return new THREE.Vector3(
          THREE.MathUtils.clamp(mon.pos.x, -0.34, 0.34),
          BASE_CARD_Y + 0.014,
          THREE.MathUtils.clamp(mon.pos.z, -0.34, -0.14),
        );
      }
      if (k === 'west' || k.includes('west')) return new THREE.Vector3(-0.32, BASE_CARD_Y + 0.014, -0.16);
      if (k === 'east' || k.includes('east')) return new THREE.Vector3(0.32, BASE_CARD_Y + 0.014, -0.16);
      if (k === 'north' || k.includes('north')) return new THREE.Vector3(0.0, BASE_CARD_Y + 0.014, -0.30);
      return new THREE.Vector3(fallbackX, BASE_CARD_Y + 0.014, -0.22);
    };

    const outDst = resolvePassSeatPos(opts.outgoingToSeatOrCompass, -0.26);
    const inSrc = resolvePassSeatPos(opts.incomingFromSeatOrCompass, 0.26);

    // 1. Outgoing 3-card fan sliding low across open mid-felt before swooping up into pass neighbor monitor (zero banner collision `[S11R2-H-01]`!)
    opts.outgoingCards.slice(0, 3).forEach((card, idx) => {
      const centered = idx - (Math.min(3, opts.outgoingCards.length) - 1) * 0.5;
      const startInfo = this.resolveFlightEndpointPos('human', card.id);
      const startPos = startInfo.pos.clone();
      startPos.x += centered * 0.048;
      const fanTarget = outDst.clone().add(new THREE.Vector3(centered * 0.026, idx * 0.0022, 0.03));
      const sweepBow = outDst.x < -0.05 ? -0.052 : outDst.x > 0.05 ? 0.052 : centered * 0.028;
      this.activeFlights.push({
        card,
        faceUp: false,
        startFaceUp: true,
        fromPos: startPos,
        toPos: fanTarget,
        startTimeMs: now,
        delayMs: idx * 65,
        durationMs: 490,
        arcHeight: 0.022,
        startRotY: centered * -0.12,
        spinYaw: centered * 0.14,
        kind: 'deal_or_play',
        startScale: 0.70,
        toScale: 0.42,
        lateralArc: sweepBow + centered * 0.018,
        isDiscardSweep: true,
        arrivalTone: 'gold',
      });
    });

    // 2. Incoming 3-card glide arriving smoothly from donor monitor directly into Hero's hand slots!
    opts.incomingCards.slice(0, 3).forEach((card, idx) => {
      const centered = idx - (Math.min(3, opts.incomingCards.length) - 1) * 0.5;
      const fromPos = inSrc.clone().add(new THREE.Vector3(centered * 0.028, idx * 0.0025, 0));
      const dstInfo = this.resolveFlightEndpointPos('human', card.id);
      this.activeFlights.push({
        card,
        faceUp: true,
        startFaceUp: false,
        fromPos,
        toPos: dstInfo.pos.clone(),
        toEndpoint: 'human',
        startTimeMs: now,
        delayMs: 170 + idx * 75,
        durationMs: 520,
        arcHeight: 0.052,
        startRotY: 0,
        spinYaw: centered * 0.08,
        kind: 'deal_or_play',
        startScale: 0.46,
        toScale: dstInfo.scale,
        holdDestinationUntilLand: true,
        lateralArc: centered * 0.024,
        arrivalTone: 'gold',
        endGlow: [0.32, 0.24, 0.05],
      });
    });

    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Sweeps 1..N center trick or battle cards along a gathered, banked parabolic glide to the winning compass seat.
   */
  public triggerTrickSweepToSeat(
    cardIds: string[],
    seatDir: SeatCompassDirection,
    durationMs = 460,
    winnerSeatOrId?: string,
  ): void {
    // Law 3 Glitch (a)+(b) fix: ALWAYS sweep won tricks LOW along tabletop leather (Y <= 0.032m),
    // NEVER soaring up through Sunny's or any rival's held fan, and tucking South tricks cleanly off-frame below the bottom console!
    const targetPos = this.resolveTrickSweepTabletopTarget(seatDir, winnerSeatOrId);
    const now = performance.now();
    const cleanInputIds: string[] = [];
    const seenInput = new Set<string>();
    for (const id of cardIds) {
      if (typeof id === 'string' && id.trim().length > 0 && !seenInput.has(id)) {
        seenInput.add(id);
        cleanInputIds.push(id);
      }
    }
    const idsToSweep =
      cleanInputIds.length > 0
        ? [...cleanInputIds]
        : this.recentCenterSnapshot.map((entry) => entry.card.id);
    // Stage 11 (`step_51` lingering Hearts J♣ KILLER): in Hearts, EVERY trick sweeps ALL center cards simultaneously!
    if (this.lastVisualState?.gameId === 'hearts') {
      for (const snap of this.recentCenterSnapshot) {
        if (!idsToSweep.includes(snap.id) && !idsToSweep.includes(snap.card.id)) {
          idsToSweep.push(snap.card.id);
        }
      }
    }
    if (idsToSweep.length === 0) return;

    const resolvedEntries = idsToSweep.map((rawId, idx) => {
      const snapMatch = this.recentCenterSnapshot.find(
        (c) => c.id === rawId || c.card.id === rawId,
      );
      const cached = snapMatch ?? this.recentTableCardCache.get(rawId);
      if (cached) {
        return {
          rawId,
          suppressId: snapMatch ? snapMatch.id : rawId,
          card: cached.card,
          fromPos: cached.worldPos.clone(),
          rotY: cached.rotY,
          faceUp: cached.faceUp,
        };
      }
      // Fallback compass spread around table center when called headless before render
      const angle = (idx / Math.max(1, idsToSweep.length)) * Math.PI * 2;
      return {
        rawId,
        suppressId: rawId,
        card: parseCardFromIdFallback(rawId),
        fromPos: new THREE.Vector3(
          Math.cos(angle) * 0.08,
          BASE_CARD_Y + 0.002 + idx * 0.0016,
          Math.sin(angle) * 0.06,
        ),
        rotY: 0,
        faceUp: true,
      };
    });

    // Compute trick centroid strictly at tabletop height so 4 trick cards gather flat & skim below every rival's held fan!
    const centroid = new THREE.Vector3();
    for (const entry of resolvedEntries) {
      centroid.add(entry.fromPos);
    }
    centroid.multiplyScalar(1 / resolvedEntries.length);
    centroid.y = BASE_CARD_Y + 0.009;

    const safeDuration = Number.isFinite(durationMs) ? Math.max(160, durationMs) : 420;
    resolvedEntries.forEach((entry, idx) => {
      this.sweptCenterIds.add(entry.suppressId);
      if (entry.suppressId === entry.rawId || this.lastVisualState?.gameId === 'hearts') {
        this.sweptCenterIds.add(entry.rawId);
      }
      if (this.lastVisualState?.gameId === 'hearts') {
        this.sweptCenterIds.add(entry.card.id);
      }
      // Stage 7 [BUG-GFX-06]: Enforce >= 4.8mm (>2x CARD_THICKNESS_M) monotonic Y separation across War/trick gather & sweep
      // so sweeping cards NEVER stab corners through each other or Z-fight mid-table!
      const layerSepY = idx * 0.0048;
      const fromElevated = entry.fromPos.clone();
      fromElevated.y = Math.max(fromElevated.y, BASE_CARD_Y + 0.003 + idx * 0.0044);
      const stackGather = centroid
        .clone()
        .add(new THREE.Vector3((idx - (resolvedEntries.length - 1) * 0.5) * 0.005, layerSepY, 0));
      this.activeFlights.push({
        card: entry.card,
        faceUp: false,
        startFaceUp: entry.faceUp,
        fromPos: fromElevated,
        gatherPos: stackGather,
        toPos: targetPos.clone().add(new THREE.Vector3(0, layerSepY, 0)),
        startTimeMs: now,
        delayMs: idx * 18,
        durationMs: safeDuration,
        arcHeight: this.lastVisualState?.gameId === 'hearts' ? 0.018 : 0.006,
        startRotY: entry.rotY,
        spinYaw: seatDir === 'west' ? 0.36 : seatDir === 'east' ? -0.36 : 0.20,
        lateralArc:
          this.lastVisualState?.gameId === 'hearts'
            ? seatDir === 'west'
              ? -0.042
              : seatDir === 'east'
                ? 0.042
                : seatDir === 'north'
                  ? 0.024
                  : 0
            : 0,
        kind: 'trick_sweep',
        sweepSourceId: entry.rawId,
        sweepSeatDir: seatDir,
      });
    });

    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  private resolveTrickSweepTabletopTarget(
    seatDir: SeatCompassDirection,
    winnerSeatOrId?: string,
  ): THREE.Vector3 {
    if (this.lastVisualState?.gameId === 'classic_war') {
      // Classic War physical capture sweep: glide won cards directly onto the winner's 3D Won/Capture Stack on the felt!
      if (seatDir === 'south') {
        return new THREE.Vector3(0.132, BASE_CARD_Y + 0.014, 0.214);
      }
      if (seatDir === 'north') {
        return new THREE.Vector3(-0.132, BASE_CARD_Y + 0.014, -0.214);
      }
    }
    if (seatDir === 'south') {
      // Tuck smoothly below the bottom table apron / viewport edge so won player tricks NEVER poke out beneath the bottom console!
      return new THREE.Vector3(0.0, -0.14, 0.46);
    }
    // Stage 11 Round 2: In Hearts with live Studio Monitors, sweep gathered 4-card tricks directly to the winning monitor's bezel edge!
    if (this.lastVisualState?.gameId === 'hearts') {
      const candidates = [winnerSeatOrId, seatDir].filter((v): v is string => Boolean(v));
      for (const rawKey of candidates) {
        const mon = this.monitorWorldAnchors.get(rawKey.trim().toLowerCase());
        if (mon) {
          return new THREE.Vector3(
            THREE.MathUtils.clamp(mon.pos.x, -0.36, 0.36),
            BASE_CARD_Y + 0.012,
            THREE.MathUtils.clamp(mon.pos.z, -0.34, -0.14),
          );
        }
      }
    }
    if (seatDir === 'west') {
      return new THREE.Vector3(-0.44, BASE_CARD_Y + 0.008, 0.02);
    }
    if (seatDir === 'east') {
      return new THREE.Vector3(0.44, BASE_CARD_Y + 0.008, 0.02);
    }
    return new THREE.Vector3(0.0, BASE_CARD_Y + 0.008, -0.42);
  }

  public getRaycastProxies(): THREE.Object3D[] {
    return this.proxyGroup.children;
  }

  private resolveFlightEndpointPos(
    ep: CardFlightEndpoint,
    cardId?: string,
  ): { pos: THREE.Vector3; scale: number; isPeelSource: boolean } {
    if (ep === 'pond') {
      return { pos: this.lastPondTopWorldPos.clone(), scale: 1.0, isPeelSource: true };
    }
    if (typeof ep === 'object' && 'pondSlot' in ep) {
      const slots = this.lastPondSlotPositions;
      const picked =
        slots.length > 0
          ? slots[Math.max(0, Math.min(slots.length - 1, ep.pondSlot))]
          : undefined;
      return {
        pos: (picked ?? this.lastPondTopWorldPos).clone(),
        scale: 0.94,
        isPeelSource: true,
      };
    }
    if (ep === 'war_cpu_deck') {
      return { pos: this.lastWarCpuDeckTopPos.clone(), scale: 1.0, isPeelSource: true };
    }
    if (ep === 'discard') {
      if (cardId) {
        const snap = this.recentCenterSnapshot.find(
          (c) => c.card.id === cardId || c.id === cardId,
        );
        if (snap) {
          return { pos: snap.worldPos.clone(), scale: 1.0, isPeelSource: true };
        }
      }
      return { pos: this.lastDiscardTopWorldPos.clone(), scale: 1.0, isPeelSource: true };
    }
    if (typeof ep === 'object' && 'centerCardId' in ep) {
      const snap = this.recentCenterSnapshot.find(
        (c) => c.id === ep.centerCardId || (cardId && c.card.id === cardId),
      );
      if (snap) {
        return { pos: snap.worldPos.clone(), scale: 1.0, isPeelSource: false };
      }
      return { pos: this.lastDiscardTopWorldPos.clone(), scale: 1.0, isPeelSource: false };
    }
    if (typeof ep === 'object' && 'tableStackId' in ep) {
      const stack = this.lastTableStackPlacements.find((s) => s.stackId === ep.tableStackId);
      if (stack && stack.cards.length > 0) {
        const rawStack = this.lastVisualState?.tableStacks.find((s) => s.id === ep.tableStackId);
        const cIdx =
          cardId && rawStack ? rawStack.cards.findIndex((c) => c.id === cardId) : -1;
        const targetEntry =
          cIdx >= 0 && cIdx < stack.cards.length
            ? stack.cards[cIdx]
            : stack.cards[stack.cards.length - 1];
        return {
          pos: targetEntry.worldPos.clone(),
          scale: targetEntry.cardScale,
          isPeelSource: false,
        };
      }
      return { pos: new THREE.Vector3(-0.11, BASE_CARD_Y + 0.012, 0.215), scale: 0.72, isPeelSource: false };
    }
    if (ep === 'meld_left') {
      return { pos: new THREE.Vector3(-0.11, BASE_CARD_Y + 0.012, 0.215), scale: 0.72, isPeelSource: false };
    }
    if (ep === 'meld_right') {
      return { pos: new THREE.Vector3(0.11, BASE_CARD_Y + 0.012, -0.215), scale: 0.72, isPeelSource: false };
    }
    if (ep === 'human') {
      if (cardId) {
        const pending = this.pendingReleaseWorldPos.get(cardId);
        if (pending && pending.expiresAtMs >= performance.now()) {
          this.pendingReleaseWorldPos.delete(cardId);
          return {
            pos: pending.pos.clone(),
            scale: 0.90,
            isPeelSource: false,
          };
        }
        const handMatch = this.lastHandPlacements.find((hp) => hp.hc.card.id === cardId);
        if (handMatch) {
          return {
            pos: handMatch.worldPos.clone(),
            scale: handMatch.cardScale,
            isPeelSource: false,
          };
        }
        const cached = this.recentTableCardCache.get(cardId);
        if (cached && cached.worldPos.z > 0.22) {
          return { pos: cached.worldPos.clone(), scale: 0.36, isPeelSource: false };
        }
      }
      // Match foreground hand depth scale (~0.42x) so Frame-1 deals before lastHandPlacements settles NEVER balloon giant in front of lens!
      return { pos: new THREE.Vector3(0, 0.22, 0.56), scale: 0.34, isPeelSource: false };
    }
    if (typeof ep === 'object' && 'rivalId' in ep) {
      // Stage 9 Bezel-Break Physics: whenever live Studio Monitors are mounted, resolve `{ rivalId }`
      // straight to that rival's camera-unprojected Studio Monitor bottom-center bezel on the open felt!
      const liveMonitorAnchor = this.resolveMonitorWorldAnchor(ep.rivalId);
      if (liveMonitorAnchor) {
        return {
          pos: new THREE.Vector3(liveMonitorAnchor.pos.x, BASE_CARD_Y + 0.032, liveMonitorAnchor.pos.z),
          scale: 0.86,
          isPeelSource: true,
        };
      }
      // Stage 6 #1 ("in Go Fish show the cards going over"):
      // Fallback when monitors aren't unprojected yet (e.g. headless unit test / Overhead Felt).
      const isMonitoredRival =
        this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.has(ep.rivalId);
      if (isMonitoredRival) {
        const matchRival = this.lastVisualState?.rivals.find((r) => r.playerId === ep.rivalId);
        const anchor = this.rivalHandAnchors.get(ep.rivalId);
        const comp =
          matchRival?.seatCompass ??
          matchRival?.compass ??
          (anchor ? (Math.abs(anchor.rotY) < 0.25 ? 'north' : anchor.pos.x < 0 ? 'west' : 'east') : 'north');
        const isPortraitVp = this.viewportWidth < this.viewportHeight;
        const rimX =
          comp.startsWith('west')
            ? isPortraitVp
              ? -0.155
              : -0.205
            : comp.startsWith('east')
              ? isPortraitVp
                ? 0.155
                : 0.205
              : 0.0;
        const rimZ = comp === 'north' ? (isPortraitVp ? -0.165 : -0.185) : isPortraitVp ? -0.145 : -0.155;
        return { pos: new THREE.Vector3(rimX, BASE_CARD_Y + 0.036, rimZ), scale: 0.88, isPeelSource: true };
      }
      if (ep.slotIndex !== undefined) {
        const slotPos = this.lastRivalSlotPositions.get(`${ep.rivalId}:${ep.slotIndex}`);
        if (slotPos) {
          return { pos: slotPos.clone(), scale: 0.84, isPeelSource: true };
        }
      }
      const anchor = this.rivalHandAnchors.get(ep.rivalId);
      if (anchor) {
        return {
          pos: anchor.pos.clone().add(new THREE.Vector3(0, anchor.isV3GripLocked ? 0.028 : 0.068, 0)),
          scale: 0.80,
          isPeelSource: true,
        };
      }
      return { pos: new THREE.Vector3(0, 0.15, -0.33), scale: 0.78, isPeelSource: true };
    }
    return { pos: new THREE.Vector3(0, BASE_CARD_Y + 0.025, 0.0), scale: 1.0, isPeelSource: false };
  }

  /** Stage 9: Sets live camera-unprojected felt anchors right beneath each active Studio Monitor bezel (`+0` draws). */
  public setMonitorWorldAnchors(
    anchors: ReadonlyMap<string, { pos: THREE.Vector3; screenNormX: number }> | null,
  ): void {
    this.monitorWorldAnchors.clear();
    if (!anchors || anchors.size === 0) return;
    for (const [key, val] of anchors.entries()) {
      this.monitorWorldAnchors.set(key.trim().toLowerCase(), {
        pos: val.pos.clone(),
        screenNormX: val.screenNormX,
      });
    }
  }

  /** Stage 9: Arms a warm golden apex flash on the next Ocean Pond draw soaring into `seatOrId` ("MATCH! GO AGAIN"). */
  public triggerPondDrawWishFlash(seatOrId: string | null): void {
    this.pendingWishFlashSeatId = seatOrId ? seatOrId.trim().toLowerCase() : null;
  }

  /** Stage 9: Fires a 950ms staggered `+7mm` warm-gold Best-5 Hand-Ignition wave across upgraded board + hole cards (`+0` draws!). */
  public triggerHandUpgradePulse(cardIds: readonly string[], durationMs = 950): void {
    this.handUpgradePulseIds.clear();
    this.handUpgradePulseOrder.clear();
    if (!cardIds || cardIds.length === 0) {
      this.handUpgradePulseStartMs = 0;
      return;
    }
    cardIds.slice(0, 5).forEach((id, idx) => {
      if (!id) return;
      this.handUpgradePulseIds.add(id);
      this.handUpgradePulseOrder.set(id, idx);
    });
    this.handUpgradePulseStartMs = performance.now();
    this.handUpgradePulseDurationMs = THREE.MathUtils.clamp(
      Number.isFinite(durationMs) ? durationMs : 950,
      450,
      1600,
    );
  }

  private resolveMonitorWorldAnchor(
    keyOrId: string | null | undefined,
  ): { pos: THREE.Vector3; screenNormX: number } | null {
    if (!keyOrId || this.monitorWorldAnchors.size === 0) return null;
    const raw = keyOrId.trim().toLowerCase();
    if (!raw) return null;
    const direct = this.monitorWorldAnchors.get(raw);
    if (direct) return direct;
    const norm = normalizePokerSeatKey(raw as PokerSeatKey);
    if (norm) {
      const byNorm = this.monitorWorldAnchors.get(norm);
      if (byNorm) return byNorm;
    }
    const matchRival = this.lastVisualState?.rivals.find(
      (r) =>
        r.playerId.toLowerCase() === raw ||
        r.mascotId.toLowerCase() === raw ||
        r.seatCompass?.toLowerCase() === raw ||
        r.compass?.toLowerCase() === raw ||
        r.seatCompass6Max?.toLowerCase() === raw,
    );
    if (matchRival) {
      const aliasKeys = [
        matchRival.playerId,
        matchRival.mascotId,
        matchRival.seatCompass6Max,
        matchRival.seatCompass,
        matchRival.compass,
      ];
      for (const alias of aliasKeys) {
        if (!alias) continue;
        const hit = this.monitorWorldAnchors.get(alias.toLowerCase());
        if (hit) return hit;
      }
    }
    return null;
  }

  private sampleHandUpgradeWave(
    cardId: string,
    now: number,
  ): { active: boolean; liftY: number; scaleMul: number; glow: [number, number, number] } {
    if (this.handUpgradePulseStartMs <= 0 || !this.handUpgradePulseIds.has(cardId)) {
      return { active: false, liftY: 0, scaleMul: 1, glow: [0, 0, 0] };
    }
    const orderIdx = this.handUpgradePulseOrder.get(cardId) ?? 0;
    const staggerMs = orderIdx * 75;
    const elapsed = now - this.handUpgradePulseStartMs - staggerMs;
    if (elapsed < 0 || elapsed >= this.handUpgradePulseDurationMs) {
      return { active: false, liftY: 0, scaleMul: 1, glow: [0, 0, 0] };
    }
    const u = elapsed / this.handUpgradePulseDurationMs;
    // Crisp attack (first 26%) + resonant warm-gold sustain + silky settle (`+7mm` lift, `+2.8%` scale, zero extra draws!)
    const env = u < 0.26 ? Math.sin((u / 0.26) * Math.PI * 0.5) : Math.pow(Math.cos(((u - 0.26) / 0.74) * Math.PI * 0.5), 1.35);
    return {
      active: env > 0.01,
      liftY: 0.007 * env,
      scaleMul: 1.0 + 0.028 * env,
      glow: [0.28 * env, 0.21 * env, 0.055 * env],
    };
  }

  public triggerFlightSpec(spec: CardFlightSpec, durationScale = 1.0): void {
    const resolvedFrom = spec.fromWorldPos
      ? { pos: new THREE.Vector3(...spec.fromWorldPos), scale: 0.90, isPeelSource: false }
      : this.resolveFlightEndpointPos(spec.from, spec.card.id);
    const resolvedTo = this.resolveFlightEndpointPos(spec.to, spec.card.id);
    const safeDelay = Math.max(
      0,
      Math.round(((spec.delayMs ?? 0) || 0) * durationScale),
    );
    const fromIsRival = typeof spec.from === 'object' && 'rivalId' in spec.from;
    const toIsRival = typeof spec.to === 'object' && 'rivalId' in spec.to;
    const isPondDraw =
      spec.from === 'pond' || (typeof spec.from === 'object' && 'pondSlot' in spec.from);
    const isGoFishTransfer =
      this.lastVisualState?.gameId === 'go_fish' &&
      !isPondDraw &&
      ((fromIsRival && toIsRival) || (fromIsRival && spec.to === 'human') || (spec.from === 'human' && toIsRival));
    const isGoFishPondToRival =
      isPondDraw && toIsRival && this.lastVisualState?.gameId === 'go_fish';
    // Stage 10 Gin Rummy Physical Storytelling: unmistakably distinguish Greedy Discard Snatch (face-up, 640ms, high amber arc + poise)
    // vs quiet Blind Stock Pull (face-down, 500ms, low arc) vs Physical Knock/Showdown Layoff Flight (540ms, gold arc onto meld)!
    const isGinGame = this.lastVisualState?.gameId === 'gin_rummy';
    const fromIsDiscard =
      spec.from === 'discard' || (typeof spec.from === 'object' && 'centerCardId' in spec.from);
    const toIsMeldStack =
      spec.to === 'meld_left' ||
      spec.to === 'meld_right' ||
      (typeof spec.to === 'object' && 'tableStackId' in spec.to);
    const isGinDiscardSnatch = isGinGame && fromIsDiscard && (spec.to === 'human' || toIsRival);
    const isGinStockPull = isGinGame && isPondDraw && (spec.to === 'human' || toIsRival);
    const isGinLayoffFlight = isGinGame && toIsMeldStack;
    const specWishFlag = Boolean(
      (spec as CardFlightSpec & { fishedYourWish?: boolean; isGoldApexFlash?: boolean }).fishedYourWish ||
        (spec as CardFlightSpec & { isGoldApexFlash?: boolean }).isGoldApexFlash,
    );
    const toRivalIdNorm = toIsRival ? (spec.to as { rivalId: string }).rivalId.trim().toLowerCase() : '';
    const matchesPendingWish =
      Boolean(this.pendingWishFlashSeatId) &&
      ((toIsRival && this.pendingWishFlashSeatId === toRivalIdNorm) ||
        (spec.to === 'human' && this.pendingWishFlashSeatId === 'human'));
    const isGoldApexFlash = isPondDraw && (specWishFlag || matchesPendingWish || (isGoFishPondToRival && spec.faceUp));
    if (matchesPendingWish) {
      this.pendingWishFlashSeatId = null;
    }
    const isFastPace =
      this.lastVisualState?.tablePace === 'fast' || durationScale < 0.75;
    // Distinguish rapid multi-card opening deals (staggered delayMs > 0 & 4+ queued) from individual live-turn moves!
    const isOpeningDealCascade =
      safeDelay > 0 && !isGoFishTransfer && this.activeFlights.length >= 3;
    const baseSpecDur =
      typeof spec.durationMs === 'number' && Number.isFinite(spec.durationMs) ? spec.durationMs : 560;
    // Stage 9 Bezel-Break Readable Cadence:
    // - Go Fish bezel-to-bezel steals: 640-720ms across open felt
    // - Go Fish Ocean Pond -> live Monitor buoyant lift: >= 620ms so players unmistakably see WHO drew from Pond!
    const readableMinDur = isOpeningDealCascade
      ? 260
      : isFastPace
        ? 300
        : isGoFishTransfer
          ? 640
          : isGinDiscardSnatch
            ? 640
            : isGinLayoffFlight
              ? 540
              : isGinStockPull
                ? 500
                : isGoFishPondToRival
                  ? 620
                  : isPondDraw
                    ? 580
                    : 540;
    const readableMaxDur = isOpeningDealCascade ? 620 : isFastPace ? 520 : 740;
    const safeDuration = Math.max(
      readableMinDur,
      Math.min(readableMaxDur, Math.round(Math.max(baseSpecDur, readableMinDur) * durationScale)),
    );
    const fromHumanHand = spec.from === 'human' && spec.faceUp;
    const landsOnVisibleFelt =
      spec.to === 'discard' ||
      spec.to === 'meld_left' ||
      spec.to === 'meld_right' ||
      (typeof spec.to === 'object' && ('centerCardId' in spec.to || 'tableStackId' in spec.to));
    // Show face-up Go Fish transfers, Gin Discard Snatches, Gin Layoffs & face-up plays/discards clearly from takeoff!
    const startFaceUp =
      spec.startFaceUp !== undefined
        ? spec.startFaceUp
        : isGinDiscardSnatch || isGinLayoffFlight
          ? true
          : isGinStockPull
            ? false
            : fromHumanHand || (spec.faceUp && (isGoFishTransfer || landsOnVisibleFelt));
    const isMonitorRimFlight =
      this.monitorWorldAnchors.size > 0 ||
      this.tableCamFlatten01 >= 0.25 ||
      (fromIsRival && this.directorHiddenRivalIds.has((spec.from as { rivalId: string }).rivalId)) ||
      (toIsRival && this.directorHiddenRivalIds.has((spec.to as { rivalId: string }).rivalId));
    const dx = resolvedTo.pos.x - resolvedFrom.pos.x;
    const isQueenSpades = spec.card.suit === 'spades' && spec.card.rank === 12 && this.lastVisualState?.gameId === 'hearts';
    const isWildEight = spec.card.rank === 8 && this.lastVisualState?.gameId === 'crazy_eights';
    const arrivalTone: StageArrivalHighlightTone = isQueenSpades
      ? 'crimson'
      : isWildEight
        ? 'wild'
        : 'gold';

    // Stage 8/9: Stagger concurrent multi-card Go Fish steals into a crisp parallel ±2.8cm heist ribbon!
    const existingGoFishTransfers = isGoFishTransfer
      ? this.activeFlights.filter((af) => af.isGoFishTransfer).length
      : 0;
    const goFishRibbonSign = existingGoFishTransfers % 2 === 0 ? 1 : -1;
    const goFishRibbonBand = Math.floor((existingGoFishTransfers + 1) / 2);
    const lateralStaggerM = isGoFishTransfer
      ? (existingGoFishTransfers === 0 ? 0 : goFishRibbonSign * goFishRibbonBand * 0.028)
      : 0;

    // Stage 9 Bezel-Break: Distinguish CPU-vs-CPU horizontal bezel-to-bezel transfers (cleanly ABOVE Ocean Pond, never dipping into Hero's hand!)
    // from Hero-involved vertical steals!
    const isCpuToCpuGoFish = isGoFishTransfer && fromIsRival && toIsRival;
    this.activeFlights.push({
      card: spec.card,
      faceUp: spec.faceUp,
      startFaceUp,
      fromPos: resolvedFrom.pos,
      toPos: resolvedTo.pos,
      startScale: resolvedFrom.scale,
      toScale: resolvedTo.scale,
      startTimeMs: performance.now(),
      delayMs: safeDelay,
      durationMs: safeDuration,
      // Stage 9 readable bezel-break arcs: CPU-vs-CPU horizontal steals stay sleek (`6.2cm` lift, staying cleanly between monitors above Ocean Pond!),
      // Hero steals arc boldly (`11.2cm`), and Pond->Monitor draws rise buoyantly (`10.2cm`) straight into the drawing bezel!
      arcHeight: isOpeningDealCascade
        ? 0.052
        : isGinDiscardSnatch
          ? 0.118
          : isGinLayoffFlight
            ? 0.108
            : isGinStockPull
              ? 0.070
              : isCpuToCpuGoFish
                ? 0.062 + goFishRibbonBand * 0.008
                : isGoFishTransfer
                  ? 0.112 + goFishRibbonBand * 0.012
                  : isGoFishPondToRival
                    ? 0.102
                    : isPondDraw
                      ? 0.092
                      : fromHumanHand
                        ? 0.082
                        : landsOnVisibleFelt
                          ? 0.088
                          : 0.072,
      startRotY: 0,
      spinYaw: dx >= 0 ? 0.24 : -0.24,
      kind: 'deal_or_play',
      fromEndpoint: spec.from,
      toEndpoint: spec.to,
      isDeckOrFanPeel: resolvedFrom.isPeelSource && !(isMonitorRimFlight && isGoFishTransfer),
      isPondDraw,
      peekPoise: Boolean(spec.peekPoise) || isGinDiscardSnatch,
      holdDestinationUntilLand: spec.holdDestinationUntilLand !== false,
      settleBounce: isOpeningDealCascade ? 0 : isGoFishTransfer || isGinDiscardSnatch ? 0.011 : isGoFishPondToRival ? 0.010 : 0.0085,
      isMonitorRimFlight,
      isGoFishTransfer,
      isGoldApexFlash,
      isGinDiscardSnatch,
      isGinLayoffFlight,
      lateralStaggerM,
      arrivalTone,
      apexScaleBoost: isGoFishTransfer || isGinDiscardSnatch
        ? 0.16
        : isGinLayoffFlight
          ? 0.14
          : isGoFishPondToRival
            ? (isGoldApexFlash ? 0.19 : 0.14)
            : landsOnVisibleFelt
              ? 0.07
              : 0.0,
      endGlow: isGinDiscardSnatch
        ? [0.42, 0.31, 0.08]
        : isGinLayoffFlight
          ? [0.44, 0.33, 0.08]
          : isGoFishTransfer
            ? [0.38, 0.30, 0.08]
            : isGoldApexFlash
              ? [0.48, 0.36, 0.09]
              : isGoFishPondToRival
                ? [0.30, 0.23, 0.07]
                : isQueenSpades
                  ? [0.36, 0.07, 0.12]
                  : isWildEight
                    ? [0.16, 0.30, 0.36]
                    : landsOnVisibleFelt && spec.faceUp
                      ? [0.22, 0.17, 0.045]
                      : undefined,
    });
  }

  public triggerFlight(
    card: Card,
    faceUp: boolean,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    durationMs = 540,
    isPondDraw = false,
  ): void {
    // Cards played from human foreground hand start face-up with a natural wrist flick instead of barrel-rolling upside down!
    const fromHumanHand = fromPos.z > 0.32 && faceUp;
    const dx = toPos.x - fromPos.x;
    const isFastPace = this.lastVisualState?.tablePace === 'fast';
    const minDur = isFastPace ? 280 : 520;
    const safeFlightDuration = Number.isFinite(durationMs)
      ? Math.max(minDur, Math.min(720, durationMs))
      : 540;
    this.activeFlights.push({
      card,
      faceUp,
      startFaceUp: fromHumanHand || faceUp,
      fromPos: fromPos.clone(),
      toPos: toPos.clone(),
      startScale: 1.0,
      toScale: 1.0,
      startTimeMs: performance.now(),
      delayMs: 0,
      durationMs: safeFlightDuration,
      arcHeight: fromHumanHand ? 0.082 : isPondDraw ? 0.092 : 0.084,
      startRotY: 0,
      spinYaw: dx >= 0 ? 0.26 : -0.26,
      kind: 'deal_or_play',
      isDeckOrFanPeel: isPondDraw,
      isPondDraw,
      holdDestinationUntilLand: true,
      settleBounce: 0.008,
      arrivalTone: 'gold',
      apexScaleBoost: faceUp ? 0.07 : 0,
    });
  }

  public setHoleCardSqueeze(cardId: string, amount01: number): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(amount01) ? amount01 : 0, 0, 1);
    if (clamped <= 0.001) {
      this.holeCardSqueezes.delete(cardId);
    } else {
      this.holeCardSqueezes.set(cardId, clamped);
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public clearHoleCardSqueezes(): void {
    if (this.holeCardSqueezes.size === 0) return;
    this.holeCardSqueezes.clear();
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public getHoleCardSqueeze(cardId: string): number {
    return this.holeCardSqueezes.get(cardId) ?? 0;
  }

  public getActiveMaxSqueeze01(): number {
    return this.activeMaxSqueeze01;
  }

  public setOnPokerBlackjackCardLanded(
    cb: ((x: number, z: number, dramatic: boolean) => void) | null,
  ): void {
    this.onPokerBlackjackCardLanded = cb;
  }

  private sampleCornerSqueezeSpring(
    cardId: string,
    target01: number,
    dtSec: number,
  ): number {
    const clampedTarget = THREE.MathUtils.clamp(Number.isFinite(target01) ? target01 : 0, 0, 1);
    const existing = this.holeCardSqueezeSprings.get(cardId);
    if (!existing) {
      if (clampedTarget <= 0.001) return 0;
      // Snap immediately on first sight so deterministic unit tests & frame-0 reveals match exact target!
      this.holeCardSqueezeSprings.set(cardId, { cur: clampedTarget, vel: 0, target: clampedTarget });
      return clampedTarget;
    }
    existing.target = clampedTarget;
    if (dtSec <= 0.0001) {
      return THREE.MathUtils.clamp(existing.cur, 0, 1);
    }
    const isReleasing = clampedTarget < existing.cur - 0.002;
    // Critically-damped pull-up vs. crisp tactile ~160ms underdamped cardstock snap-back on release!
    const stiffness = isReleasing ? 310 : 230;
    const damping = isReleasing ? 21 : 28;
    const stepDt = Math.min(0.032, dtSec);
    const acc = (clampedTarget - existing.cur) * stiffness - existing.vel * damping;
    existing.vel += acc * stepDt;
    existing.cur += existing.vel * stepDt;
    if (existing.cur < 0) {
      existing.cur = 0;
      if (existing.vel < 0) existing.vel *= -0.18;
    } else if (existing.cur > 1) {
      existing.cur = 1;
      existing.vel = 0;
    }
    if (Math.abs(existing.cur - clampedTarget) < 0.003 && Math.abs(existing.vel) < 0.02) {
      existing.cur = clampedTarget;
      existing.vel = 0;
      if (clampedTarget <= 0.001) {
        this.holeCardSqueezeSprings.delete(cardId);
        return 0;
      }
    } else {
      this.squeezeSpringsSettling = true;
    }
    return THREE.MathUtils.clamp(existing.cur, 0, 1);
  }

  private computeCommunitySlotPos(
    ci: number,
    totalCount: number,
    isPortrait: boolean,
  ): { pos: THREE.Vector3; scale: number; tiltX: number } {
    const isShowdownSpread = Boolean(
      this.pokerBlackjackState?.mode === 'poker' &&
        ((this.pokerBlackjackState.winningFiveCardIds?.length ?? 0) > 0 ||
          (this.pokerBlackjackState.revealedRivalHoleCards &&
            Object.keys(this.pokerBlackjackState.revealedRivalHoleCards).length > 0)),
    );
    // Stage 9 `[S9-ALPHA-GFX-01]` Clean 5-Card Showdown Row Separation:
    // Keep 5-card Portrait Showdown boards 100% unclipped inside 390px/448px AND guarantee lifted +5% winning cards
    // (`0.116 * 0.65 * 1.05 = 0.0792m < 0.081m stepX`) NEVER overlap or tuck over adjacent flat non-winning River cards!
    const commScale = isPortrait
      ? isShowdownSpread
        ? 0.65
        : totalCount >= 5
          ? 0.74
          : totalCount === 4
            ? 0.90
            : 0.98
      : isShowdownSpread
        ? 0.94
        : 1.12;
    const commTiltX = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(12), 0.02, this.tableCamFlatten01);
    const commTiltLift = Math.sin(commTiltX) * CARD_HEIGHT_M * commScale * 0.50;
    // BUG-NS-CIRCLED-08 + [BUG-S3-C5-11] + Stage 5 [BUG-S5-BASE-02] FIX:
    // Lift Portrait non-Showdown Flop/Turn/River cleanly north (-0.072m) so Hero's face-down hole cards
    // NEVER touch or clip the bottom indices of Flop 9♦/4♣/2♣ on Portrait 3-Up / Overhead!
    const baseZ = isPortrait
      ? isShowdownSpread
        ? -0.056
        : -0.072
      : (DEFAULT_POKER_ANCHORS.communitySlots[0]?.[2] ?? -0.072);
    const baseY = DEFAULT_POKER_ANCHORS.communitySlots[0]?.[1] ?? BASE_CARD_Y;
    const stepX = isPortrait
      ? isShowdownSpread
        ? 0.081
        : totalCount >= 5
          ? 0.084
          : totalCount === 4
            ? 0.112
            : 0.130
      : 0.162;
    const slotPos = DEFAULT_POKER_ANCHORS.communitySlots[Math.min(ci, 4)];
    const cx =
      totalCount < 5 || isPortrait
        ? (ci - (Math.max(1, totalCount) - 1) * 0.5) * stepX
        : (slotPos?.[0] ?? (ci - 2) * stepX);
    return {
      pos: new THREE.Vector3(cx, baseY + 0.0016 + commTiltLift, baseZ),
      scale: commScale,
      tiltX: commTiltX,
    };
  }

  private computeBlackjackDealerCardPos(
    di: number,
    totalCount: number,
    faceUp: boolean,
  ): { pos: THREE.Vector3; scale: number; tiltX: number } {
    // Stage 10 Dealer 5-to-7 Card Clearance (`bj_1p_settled_h1` shoe/tray impalement KILLER)
    // + `[S10-CRITIC2-GFX-02]` Dealer Hole-Card Corner-Notch Z-Fight KILLER:
    // Keep ALL Dealer cards coplanar (`dealerTiltX` uniform on face-up & face-down!) with `3.2mm > 2.2mm` monotonic Y steps
    // so a flat hole card NEVER slices a rectangular notch into the tilted upcard's top-right corner!
    const dealerScale =
      totalCount >= 6
        ? 0.72
        : totalCount === 5
          ? 0.78
          : totalCount === 4
            ? 0.84
            : totalCount === 3
              ? 0.94
              : 1.04;
    const dealerTiltX = 0.042;
    const dealerTiltLift = Math.sin(dealerTiltX) * CARD_HEIGHT_M * dealerScale * 0.50;
    const stepX =
      totalCount >= 5
        ? Math.min(0.062, 0.240 / Math.max(1, totalCount - 1))
        : totalCount === 4
          ? 0.068
          : totalCount === 3
            ? 0.088
            : 0.106;
    const centered = di - (Math.max(1, totalCount) - 1) * 0.5;
    const dx = centered * stepX;
    const dz = -0.188;
    const dy = BASE_CARD_Y + 0.0018 + dealerTiltLift + di * 0.0032;
    void faceUp;
    return {
      pos: new THREE.Vector3(dx, dy, dz),
      scale: dealerScale,
      tiltX: dealerTiltX,
    };
  }

  private computeBlackjackSplitCardPos(
    handIndex: number,
    handCount: number,
    cardIndex: number,
    cardsInHand: number,
    isDoubleDown: boolean,
    isPortrait: boolean,
  ): { pos: THREE.Vector3; scale: number; yaw: number } {
    const isPortrait2x2 = isPortrait && handCount >= 3;
    const lanes = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(handCount, isPortrait);
    const laneIdx = Math.max(0, Math.min(lanes.length - 1, handIndex));
    const laneCenter = lanes[laneIdx] ?? [0, BASE_CARD_Y, 0.098];
    // Stage 7 [BUG-GFX-07]: Give Blackjack dealt Hero cards crisp generous fan spread (55-62% first card visible!)
    // so 8♠ NEVER buries 75% of J♥ while staying strictly inside Portrait 3P felt clear of Gus & Cleo!
    const bjScale = isPortrait2x2
      ? 0.74
      : handCount >= 3
        ? 0.78
        : isPortrait
          ? handCount === 1
            ? 1.04
            : 1.00
          : 1.00;
    const cardStepX = isPortrait2x2
      ? 0.028
      : handCount >= 3
        ? 0.036
        : handCount === 2
          ? isPortrait
            ? 0.048
            : 0.056
          : cardsInHand <= 2
            ? isPortrait
              ? 0.074
              : 0.082
            : cardsInHand === 3
              ? isPortrait
                ? 0.058
                : 0.066
              : isPortrait
                ? 0.046
                : 0.054;
    const cx =
      laneCenter[0] +
      (cardIndex - (Math.max(1, cardsInHand) - 1) * 0.5) * cardStepX +
      (isDoubleDown ? -0.012 : 0);
    const cy = BASE_CARD_Y + 0.0016 + cardIndex * 0.0038 + (isDoubleDown ? 0.0042 : 0);
    const cz =
      laneCenter[2] +
      (isPortrait2x2 ? (laneIdx < 2 ? 0.044 : 0.026) : 0.002) -
      cardIndex * (isPortrait2x2 ? 0.008 : 0.010) +
      (isDoubleDown ? (isPortrait2x2 ? 0.030 : 0.036) : 0);
    // Rotate sideways Double-Down by +90 deg so R_y(+PI/2) * R_z(PI) maps the universal Bottom-Right index (+X,+Z)
    // straight to World (+Z,+X) = South-Right facing directly toward the player on ALL 10 collector decks!
    const yaw = isDoubleDown ? Math.PI * 0.5 : (cardIndex - (Math.max(1, cardsInHand) - 1) * 0.5) * -0.05;
    return { pos: new THREE.Vector3(cx, cy, cz), scale: bjScale, yaw };
  }

  private computeBlackjackTablemateCardPos(
    compass: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far',
    cardIndex: number,
    cardsInHand: number,
    isPortrait: boolean,
    isSoloTablemate = false,
  ): { pos: THREE.Vector3; scale: number; yaw: number } {
    const isWest = compass === 'west' || compass === 'west_near' || compass === 'west_far';
    const isFar = compass === 'west_far' || compass === 'east_far';
    const sideSign = isWest ? -1 : 1;
    // Stage 11 (`step_62` BJ 2P 448x998 spacious 0.58x tablemate cards + zero left-edge clip):
    // When only 1 tablemate is seated on Portrait (`2P`), grant generous `scale=0.58` inboard at `(±0.146, -0.025)`!
    const useSpaciousSoloPortrait = isPortrait && isSoloTablemate;
    const defaultBaseX = sideSign * (useSpaciousSoloPortrait ? 0.146 : isPortrait ? (isFar ? 0.160 : 0.166) : (isFar ? 0.256 : 0.282));
    const baseX = defaultBaseX;
    const baseZ = useSpaciousSoloPortrait ? -0.025 : isPortrait ? (isFar ? -0.068 : 0.074) : (isFar ? -0.062 : 0.082);
    const scale = useSpaciousSoloPortrait ? 0.58 : isPortrait ? 0.47 : (isFar ? 0.58 : 0.60);
    const stepX = useSpaciousSoloPortrait
      ? (cardsInHand <= 2 ? 0.024 : 0.019)
      : isPortrait
        ? (cardsInHand <= 2 ? 0.018 : 0.014)
        : (cardsInHand <= 2 ? 0.028 : 0.022);
    const stepZ = isPortrait ? -0.004 : -0.005;
    const centered = cardIndex - (Math.max(1, cardsInHand) - 1) * 0.45;
    const cx = baseX + centered * stepX * (isWest ? 1 : -1);
    const cz = baseZ + cardIndex * stepZ;
    const cy = BASE_CARD_Y + 0.0016 + cardIndex * 0.0036;
    const yaw = sideSign * -0.18 + centered * -0.04;
    return { pos: new THREE.Vector3(cx, cy, cz), scale, yaw };
  }

  /** Returns true when live dealt Blackjack cards are currently present on the felt. */
  public hasLiveBlackjackTableCards(): boolean {
    const pb = this.pokerBlackjackState;
    if (!pb || pb.mode !== 'blackjack') return false;
    if ((pb.blackjackDealerCards?.length ?? 0) > 0) return true;
    if ((pb.blackjackSplitHands ?? []).some((h) => (h.cards?.length ?? 0) > 0)) return true;
    if ((pb.blackjackTablemateHands ?? []).some((tm) => (tm.cards?.length ?? 0) > 0)) return true;
    return false;
  }

  /**
   * Non-blocking 24ms-staggered physical sweep of all live Blackjack felt cards directly into the smoked acrylic discard tray!
   */
  public triggerBlackjackDiscardSweep(): void {
    // Stage 12 Producer Live P0 Guard (Blackjack 3rd-deal Rebet & Deal empty-table KILLER):
    // NEVER sweep freshly dealt live Blackjack cards or cards currently flying out of the 3D shoe into `sweptBjCardIds`!
    if (
      this.activeFlights.some((f) => f.isBlackjackShoeDeal) ||
      this.hasLiveBlackjackTableCards()
    ) {
      return;
    }
    const now = performance.now();
    const discardMouth = new THREE.Vector3(
      BLACKJACK_DISCARD_MOUTH_WORLD[0],
      BLACKJACK_DISCARD_MOUTH_WORLD[1],
      BLACKJACK_DISCARD_MOUTH_WORLD[2],
    );
    let idx = 0;
    for (const snap of this.lastBjTableCardSnapshots.values()) {
      this.sweptBjCardIds.add(snap.card.id);
      this.activeFlights.push({
        card: snap.card,
        faceUp: false,
        startFaceUp: snap.faceUp,
        fromPos: snap.pos.clone(),
        toPos: discardMouth.clone(),
        startScale: snap.scale,
        toScale: 0.72,
        startTimeMs: now,
        delayMs: idx * 24,
        durationMs: 155,
        arcHeight: 0.024,
        startRotY: snap.rotY,
        spinYaw: 0.24 - snap.rotY,
        kind: 'deal_or_play',
        isDiscardSweep: true,
        holdPbCardId: snap.card.id,
        holdDestinationUntilLand: true,
      });
      idx += 1;
    }
    this.lastBjTableCardSnapshots.clear();
    if (idx > 0 && this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * 1-Tap Rabbit Hunt: launches rapid 140ms-staggered ethereal silver-blue flips of un-dealt Turn/River board cards!
   */
  public triggerRabbitHunt(cards: Card[]): void {
    if (!cards || cards.length === 0) return;
    const now = performance.now();
    const isPortrait =
      (this.cameraRef ? this.cameraRef.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) <
      0.85;
    const existingCount = this.pokerBlackjackState?.communityCards?.length ?? 3;
    const slice = cards.slice(0, Math.max(1, 5 - existingCount));
    this.rabbitHuntOverride = { cards: slice, startMs: now, durationMs: 2200 };
    const totalShown = Math.min(5, existingCount + slice.length);
    slice.forEach((card, ri) => {
      const slot = this.computeCommunitySlotPos(existingCount + ri, totalShown, isPortrait);
      this.activeFlights.push({
        card,
        faceUp: true,
        startFaceUp: false,
        fromPos: HOLDEM_DEALER_ORIGIN.clone(),
        toPos: slot.pos.clone(),
        startScale: 0.85,
        toScale: slot.scale,
        startTimeMs: now,
        delayMs: ri * 140,
        durationMs: 220,
        arcHeight: 0.054,
        startRotY: 0,
        spinYaw: 0,
        endTiltX: slot.tiltX,
        endTint: RABBIT_HUNT_TINT,
        endGlow: RABBIT_HUNT_GLOW,
        kind: 'deal_or_play',
        isRabbitHunt: true,
        holdPbCardId: card.id,
        holdDestinationUntilLand: true,
      });
    });
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  /**
   * Physical South Hole-Card Fold Flick (165ms spin into muck) OR tactile 160ms rubbery bounce-back
   * when the freeCheckGuard catches an accidental fold flick!
   */
  public triggerHoleCardFoldFlick(bounceBackFreeCheck = false): void {
    const holeCards = this.pokerBlackjackState?.pokerHoleCards?.slice(0, 2) ?? [];
    if (holeCards.length === 0) return;
    const now = performance.now();
    if (bounceBackFreeCheck) {
      for (const c of holeCards) {
        this.activeRejectShakes.set(c.id, { startMs: now, durationMs: 160 });
      }
      if (this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
      return;
    }
    const isPortrait =
      (this.cameraRef ? this.cameraRef.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) <
      0.85;
    const spacing = isPortrait ? 0.172 : DEFAULT_POKER_ANCHORS.holeCardSpacingM * 1.38;
    const holeScale = isPortrait ? 1.30 : 1.24;
    holeCards.forEach((c, hi) => {
      const centered = holeCards.length > 1 ? hi - (holeCards.length - 1) * 0.5 : 0;
      const hx = centered * spacing;
      const hz = (isPortrait ? 0.228 : 0.190) + Math.abs(centered) * 0.004;
      this.activeFlights.push({
        card: c,
        faceUp: false,
        startFaceUp: c.faceUp !== false,
        fromPos: new THREE.Vector3(hx, BASE_CARD_Y + 0.008, hz),
        toPos: HOLDEM_MUCK_ORIGIN.clone(),
        startScale: holeScale,
        toScale: 0.74,
        startTimeMs: now,
        delayMs: hi * 35,
        durationMs: 165,
        arcHeight: 0.036,
        startRotY: -centered * 0.11,
        spinYaw: -0.52 + hi * 0.22,
        kind: 'deal_or_play',
        isDiscardSweep: true,
        holdPbCardId: c.id,
        holdDestinationUntilLand: true,
      });
    });
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public triggerRiffleShuffleCut(durationMs = 550): void {
    // BUG-079 FIX: Casino Blackjack deals from its 3D Acrylic Shoe — NEVER spawn a giant center-felt riffle tower over INSURANCE PAYS 2 TO 1!
    if (
      this.pokerBlackjackState?.mode === 'blackjack' ||
      this.lastVisualState?.gameId === 'blackjack'
    ) {
      return;
    }
    const safeDur = Math.max(240, Math.min(2000, Math.round(Number.isFinite(durationMs) ? durationMs : 550)));
    const origin = this.lastVisualState?.pond.visible
      ? new THREE.Vector3(this.lastPondTopWorldPos.x, BASE_CARD_Y, this.lastPondTopWorldPos.z)
      : new THREE.Vector3(0, BASE_CARD_Y, 0);
    this.riffleShuffleAnim = {
      startMs: performance.now(),
      durationMs: safeDur,
      origin,
    };
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public isRiffleShuffleActive(): boolean {
    if (!this.riffleShuffleAnim) return false;
    return performance.now() - this.riffleShuffleAnim.startMs < this.riffleShuffleAnim.durationMs;
  }

  public getDebugInstanceCounts(): { tableCards: number; handCards: number } {
    return {
      tableCards: this.cardMesh.count,
      handCards: this.handCardMesh.count,
    };
  }

  public syncPokerBlackjackVisuals(state: PokerBlackjackVisualState | null): void {
    const prevMode = this.lastPbMode;
    const nextMode = state?.mode ?? 'inactive';
    const now = performance.now();
    const isPortrait =
      (this.cameraRef ? this.cameraRef.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) <
      0.85;

    if (!state || nextMode === 'inactive') {
      this.pokerBlackjackState = null;
      this.lastPbMode = 'inactive';
      this.lastPbCommunityIds = [];
      this.lastPbHoleIds = [];
      this.lastPbRevealedRivalKeys.clear();
      this.lastPbMuckedRivalKeys.clear();
      this.lastPbRiverSweatFaceUp = null;
      this.lastPbRabbitIds = [];
      this.lastPbWinningKey = '';
      this.rabbitHuntOverride = null;
      this.lastBjTableCardSnapshots.clear();
      this.sweptBjCardIds.clear();
      this.lastBjShoeNumber = -1;
      this.lastBjShoeRemaining = -1;
      this.holeCardSqueezes.clear();
      this.holeCardSqueezeSprings.clear();
      this.activeMaxSqueeze01 = 0;
      if (this.lastVisualState) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
      return;
    }

    // Track Showdown winning-5 smooth +16mm elevation start timestamp
    const winKey = (state.winningFiveCardIds ?? []).join('|');
    if (winKey && winKey !== this.lastPbWinningKey) {
      this.pbShowdownLiftStartMs = now;
    }
    this.lastPbWinningKey = winKey;

    // Stage 11 (`step_147` Hold'em community 9♥ corner-curl KILLER):
    // Clear stale holeCardSqueezes whenever Hero's hole-card IDs change on a brand-new hand!
    if (nextMode === 'poker') {
      const nextHoleIdsNow = (state.pokerHoleCards ?? []).slice(0, 2).map((c) => c.id);
      if (
        nextHoleIdsNow.length > 0 &&
        this.lastPbHoleIds.length > 0 &&
        nextHoleIdsNow.join('|') !== this.lastPbHoleIds.join('|')
      ) {
        this.holeCardSqueezes.clear();
        this.holeCardSqueezeSprings.clear();
        this.activeMaxSqueeze01 = 0;
      }
    }

    // Launch ZERO-TELEPORT physical 3D flights ONLY on same-mode live transitions (keeps cold mounts synchronous for unit tests!)
    if (prevMode === nextMode) {
      if (nextMode === 'poker') {
        const nextComm = (state.communityCards ?? []).slice(0, 5);
        const prevCommSet = new Set(this.lastPbCommunityIds);
        const newCommEntries = nextComm
          .map((card, ci) => ({ card, ci }))
          .filter(({ card }) => !prevCommSet.has(card.id));

        if (newCommEntries.length > 0) {
          const isFlopDeal = this.lastPbCommunityIds.length === 0 && nextComm.length >= 3;
          const isTurnDeal = this.lastPbCommunityIds.length === 3 && nextComm.length === 4;
          const isRiverDeal = this.lastPbCommunityIds.length === 4 && nextComm.length === 5;
          // 120ms authentic WSOP face-down Dealer Burn-Card tuck left into muck right before Flop / Turn / River!
          if (isFlopDeal || isTurnDeal || isRiverDeal) {
            this.activeFlights.push({
              card: { id: `__burn_${now}`, suit: 'spades', rank: 2 },
              faceUp: false,
              startFaceUp: false,
              fromPos: HOLDEM_DEALER_ORIGIN.clone(),
              toPos: HOLDEM_MUCK_ORIGIN.clone(),
              startScale: 0.92,
              toScale: 0.88,
              startTimeMs: now,
              delayMs: 0,
              durationMs: 120,
              arcHeight: 0.022,
              startRotY: 0,
              spinYaw: -0.34,
              kind: 'deal_or_play',
              isBurnCard: true,
              holdDestinationUntilLand: false,
            });
          }
          newCommEntries.forEach(({ card, ci }, orderIdx) => {
            const slot = this.computeCommunitySlotPos(ci, nextComm.length, isPortrait);
            const delayMs = isFlopDeal
              ? 110 + orderIdx * 95
              : isRiverDeal
                ? 125
                : isTurnDeal
                  ? 115
                  : orderIdx * 85;
            const durationMs = isRiverDeal ? 235 : isTurnDeal ? 195 : 185;
            this.activeFlights.push({
              card,
              faceUp: true,
              startFaceUp: false,
              fromPos: HOLDEM_DEALER_ORIGIN.clone(),
              toPos: slot.pos.clone(),
              startScale: 0.88,
              toScale: slot.scale,
              startTimeMs: now,
              delayMs,
              durationMs,
              arcHeight: isRiverDeal ? 0.072 : isTurnDeal ? 0.056 : 0.048,
              startRotY: 0,
              spinYaw: 0,
              endTiltX: slot.tiltX,
              settleBounce: isRiverDeal ? 0.0055 : 0.0042,
              kind: 'deal_or_play',
              holdPbCardId: card.id,
              holdDestinationUntilLand: true,
              dramaticImpact: isRiverDeal || isTurnDeal || (isFlopDeal && orderIdx === newCommEntries.length - 1),
            });
          });
        }

        // South Hole Card sequential deal (0 -> 2)
        const nextHoles = (state.pokerHoleCards ?? []).slice(0, 2);
        const prevHoleSet = new Set(this.lastPbHoleIds);
        const newHoles = nextHoles
          .map((card, hi) => ({ card, hi }))
          .filter(({ card }) => !prevHoleSet.has(card.id));
        if (newHoles.length > 0 && this.lastPbHoleIds.length === 0) {
          const holeScale = isPortrait ? 1.30 : 1.24;
          const spacing = isPortrait ? 0.172 : DEFAULT_POKER_ANCHORS.holeCardSpacingM * 1.38;
          newHoles.forEach(({ card, hi }) => {
            const centered = nextHoles.length > 1 ? hi - (nextHoles.length - 1) * 0.5 : 0;
            const hx = centered * spacing;
            const hz = (isPortrait ? 0.228 : 0.190) + Math.abs(centered) * 0.004;
            this.activeFlights.push({
              card,
              faceUp: card.faceUp !== false,
              startFaceUp: false,
              fromPos: HOLDEM_DEALER_ORIGIN.clone(),
              toPos: new THREE.Vector3(hx, BASE_CARD_Y + 0.008, hz),
              startScale: 0.85,
              toScale: holeScale,
              startTimeMs: now,
              delayMs: hi * 85,
              durationMs: 185,
              arcHeight: 0.044,
              startRotY: 0,
              spinYaw: -centered * 0.11,
              settleBounce: 0.0032,
              kind: 'deal_or_play',
              holdPbCardId: card.id,
              holdDestinationUntilLand: true,
            });
          });
        }

        // Stage 9 Surviving Rival Showdown Hole-Card 1-by-1 460ms Staggered Bezel-to-Felt 180-deg Flips!
        let rivalFlipSeq = 0;
        const nextRevKeys = new Set<string>();
        if (state.revealedRivalHoleCards) {
          const showdownSlotTable = isPortrait ? PORTRAIT_RIVAL_SHOWDOWN_FELT_SLOTS : RIVAL_SHOWDOWN_FELT_SLOTS;
          const orderedEntries: Array<[PokerSeatKey, Array<Card & { faceUp?: boolean }> | undefined]> = [];
          const seenCanon = new Set<string>();
          if (Array.isArray(state.showdownRevealOrder) && state.showdownRevealOrder.length > 0) {
            for (const ordKey of state.showdownRevealOrder) {
              const rawOrd = String(ordKey ?? '').trim().toLowerCase();
              if (!rawOrd) continue;
              const rivalById = this.lastVisualState?.rivals.find(
                (r) => r.playerId.toLowerCase() === rawOrd || r.mascotId.toLowerCase() === rawOrd,
              );
              const resolvedOrdKey = (rivalById?.seatCompass6Max ?? rivalById?.seatCompass ?? rivalById?.compass ?? rawOrd) as PokerSeatKey;
              const ordCanon = normalizePokerSeatKey(resolvedOrdKey);
              if (ordCanon === 'south' || seenCanon.has(ordCanon)) continue;
              const matchEntry = (Object.entries(state.revealedRivalHoleCards) as Array<
                [PokerSeatKey, Array<Card & { faceUp?: boolean }> | undefined]
              >).find(([k]) => normalizePokerSeatKey(k) === ordCanon);
              if (matchEntry) {
                seenCanon.add(ordCanon);
                orderedEntries.push(matchEntry);
              }
            }
          }
          for (const entry of Object.entries(state.revealedRivalHoleCards) as Array<
            [PokerSeatKey, Array<Card & { faceUp?: boolean }> | undefined]
          >) {
            const canon = normalizePokerSeatKey(entry[0]);
            if (canon === 'south' || seenCanon.has(canon)) continue;
            seenCanon.add(canon);
            orderedEntries.push(entry);
          }

          for (const [seatKey, cards] of orderedEntries) {
            if (!cards || cards.length === 0) continue;
            const canon = normalizePokerSeatKey(seatKey);
            if (canon === 'south') continue;
            nextRevKeys.add(canon);
            if (!this.lastPbRevealedRivalKeys.has(canon)) {
              const slotDef = showdownSlotTable[canon];
              const rScale = isPortrait ? 0.66 : 0.80;
              const monAnchor =
                this.resolveMonitorWorldAnchor(seatKey) ?? this.resolveMonitorWorldAnchor(canon);
              cards.slice(0, 2).forEach((card, ci) => {
                const ox = (ci - 0.5) * (isPortrait ? 0.048 : 0.072);
                const toP = new THREE.Vector3(slotDef.x + ox, BASE_CARD_Y + 0.008, slotDef.z);
                const fromP = monAnchor
                  ? new THREE.Vector3(monAnchor.pos.x + (ci - 0.5) * 0.036, BASE_CARD_Y + 0.032, monAnchor.pos.z)
                  : toP.clone();
                this.activeFlights.push({
                  card,
                  faceUp: card.faceUp !== false,
                  startFaceUp: false,
                  fromPos: fromP,
                  toPos: toP,
                  startScale: monAnchor ? rScale * 0.94 : rScale,
                  toScale: rScale,
                  startTimeMs: now,
                  delayMs: rivalFlipSeq * 460 + ci * 85,
                  durationMs: 360,
                  arcHeight: monAnchor ? 0.068 : 0.048,
                  startRotY: slotDef.yaw,
                  spinYaw: 0,
                  settleBounce: 0.005,
                  kind: 'deal_or_play',
                  holdPbCardId: card.id,
                  holdDestinationUntilLand: true,
                  endGlow: [0.24, 0.18, 0.05],
                });
              });
              rivalFlipSeq += 1;
            }
          }
        }
        this.lastPbRevealedRivalKeys = nextRevKeys;

        // Stage 9 Folded/Mucked Rival 440ms Twin Face-Down Bezel-to-Muck Flicks!
        const spawnFoldMuckForSeat = (
          rawKey: string,
          canon: 'west_near' | 'west_far' | 'north' | 'east_far' | 'east_near',
        ): void => {
          const monAnchor =
            this.resolveMonitorWorldAnchor(rawKey) ?? this.resolveMonitorWorldAnchor(canon);
          const slotDef = RIVAL_SHOWDOWN_FELT_SLOTS[canon];
          const baseX = monAnchor ? monAnchor.pos.x : slotDef.x;
          const baseY = monAnchor ? BASE_CARD_Y + 0.030 : BASE_CARD_Y + 0.008;
          const baseZ = monAnchor ? monAnchor.pos.z : slotDef.z;
          for (let ci = 0; ci < 2; ci += 1) {
            this.activeFlights.push({
              card: { id: `__muck_${canon}_${ci}_${now}`, suit: 'clubs', rank: 2 },
              faceUp: false,
              startFaceUp: false,
              fromPos: new THREE.Vector3(baseX + (ci - 0.5) * 0.038, baseY, baseZ),
              toPos: HOLDEM_MUCK_ORIGIN.clone(),
              startScale: monAnchor ? 0.84 : 0.78,
              toScale: 0.70,
              startTimeMs: now,
              delayMs: ci * 55,
              durationMs: 440,
              arcHeight: 0.056,
              startRotY: slotDef.yaw,
              spinYaw: -0.68 + ci * 0.28,
              kind: 'deal_or_play',
              isDiscardSweep: true,
              isMonitorRimFlight: Boolean(monAnchor),
              holdDestinationUntilLand: false,
            });
          }
        };
        const firedMuckCanon = new Set<string>();
        const nextMuckKeys = new Set<string>();
        for (const seatKey of state.muckedRivalSeats ?? []) {
          const canon = normalizePokerSeatKey(seatKey);
          if (canon === 'south') continue;
          nextMuckKeys.add(canon);
          if (!this.lastPbMuckedRivalKeys.has(canon)) {
            firedMuckCanon.add(canon);
            spawnFoldMuckForSeat(seatKey, canon);
          }
        }
        if (state.lastFoldMuck && state.lastFoldMuck.seq !== this.lastPbFoldMuckSeq) {
          this.lastPbFoldMuckSeq = state.lastFoldMuck.seq;
          const evSeat = (state.lastFoldMuck.compass ?? state.lastFoldMuck.seatId) as PokerSeatKey;
          const evCanon = normalizePokerSeatKey(evSeat);
          if (evCanon !== 'south' && !firedMuckCanon.has(evCanon)) {
            nextMuckKeys.add(evCanon);
            spawnFoldMuckForSeat(state.lastFoldMuck.seatId || evCanon, evCanon);
          }
        }
        this.lastPbMuckedRivalKeys = nextMuckKeys;

        // Stage 9 Best-5 Hand-Ignition Wave (`950ms` staggered `+7mm` warm-gold wave whenever Flop/Turn/River upgrades Hero's hand!)
        const commLenNow = state.communityCards?.length ?? 0;
        const hasShowdownNow = Boolean(state.winningFiveCardIds && state.winningFiveCardIds.length > 0);
        if (commLenNow === 0 || hasShowdownNow) {
          this.lastLiveBestFiveKey = '';
          this.lastLiveBestCommunityCount = commLenNow;
        } else if (Array.isArray(state.liveBestFiveCardIds) && state.liveBestFiveCardIds.length >= 5) {
          const nextBestKey = state.liveBestFiveCardIds.slice(0, 5).join('|');
          const streetAdvanced = commLenNow > this.lastLiveBestCommunityCount && commLenNow >= 3;
          const shouldIgnite =
            nextBestKey !== this.lastLiveBestFiveKey &&
            (Boolean(state.handUpgradedThisStreet) || streetAdvanced);
          if (shouldIgnite) {
            this.triggerHandUpgradePulse(state.liveBestFiveCardIds, 950);
          }
          this.lastLiveBestFiveKey = nextBestKey;
          this.lastLiveBestCommunityCount = commLenNow;
        }

        // Interactive River Sweat flip trigger (false -> true)!
        if (state.riverSweatCard) {
          if (this.lastPbRiverSweatFaceUp === false && state.riverSweatCard.faceUp) {
            const slot = this.computeCommunitySlotPos(4, 5, isPortrait);
            this.activeFlights.push({
              card: state.riverSweatCard.card,
              faceUp: true,
              startFaceUp: false,
              fromPos: slot.pos.clone(),
              toPos: slot.pos.clone(),
              startScale: slot.scale * 1.06,
              toScale: slot.scale,
              startTimeMs: now,
              delayMs: 0,
              durationMs: 175,
              arcHeight: 0.052,
              startRotY: 0,
              spinYaw: 0,
              endTiltX: slot.tiltX,
              settleBounce: 0.0052,
              kind: 'deal_or_play',
              holdPbCardId: state.riverSweatCard.card.id,
              holdDestinationUntilLand: true,
              dramaticImpact: true,
            });
          }
          this.lastPbRiverSweatFaceUp = state.riverSweatCard.faceUp;
        } else {
          this.lastPbRiverSweatFaceUp = null;
        }

        // 1-Tap Rabbit Hunt board cards state diff!
        const nextRabbit = state.rabbitHuntCards ?? [];
        const prevRabbitSet = new Set(this.lastPbRabbitIds);
        const newRabbits = nextRabbit.filter((c) => !prevRabbitSet.has(c.id));
        if (newRabbits.length > 0) {
          const baseIdx = nextComm.length;
          const totalShown = Math.min(5, baseIdx + nextRabbit.length);
          newRabbits.forEach((card, ri) => {
            const slot = this.computeCommunitySlotPos(baseIdx + ri, totalShown, isPortrait);
            this.activeFlights.push({
              card,
              faceUp: true,
              startFaceUp: false,
              fromPos: HOLDEM_DEALER_ORIGIN.clone(),
              toPos: slot.pos.clone(),
              startScale: 0.85,
              toScale: slot.scale,
              startTimeMs: now,
              delayMs: ri * 140,
              durationMs: 220,
              arcHeight: 0.054,
              startRotY: 0,
              spinYaw: 0,
              endTiltX: slot.tiltX,
              endTint: RABBIT_HUNT_TINT,
              endGlow: RABBIT_HUNT_GLOW,
              kind: 'deal_or_play',
              isRabbitHunt: true,
              holdPbCardId: card.id,
              holdDestinationUntilLand: true,
            });
          });
        }
        this.lastPbRabbitIds = nextRabbit.map((c) => c.id);
        this.lastPbCommunityIds = nextComm.map((c) => c.id);
        this.lastPbHoleIds = nextHoles.map((c) => c.id);
      } else if (nextMode === 'blackjack') {
        const nextDealer = (state.blackjackDealerCards ?? []).slice(0, 8);
        const nextSplits = (state.blackjackSplitHands ?? []).slice(0, 4);
        const nextTablemates = (state.blackjackTablemateHands ?? []).slice(0, 4);
        const nextIds = new Set<string>();
        for (const d of nextDealer) nextIds.add(d.card.id);
        for (const h of nextSplits) {
          for (const c of h.cards) nextIds.add(c.id);
        }
        for (const tm of nextTablemates) {
          for (const c of tm.cards) nextIds.add(c.id);
        }
        // Stage 12 Producer Live P0 Defense-in-Depth (Blackjack Rebet & Deal shoe reshuffle empty-table KILLER):
        // 1) Whenever `shoeNumber` advances (fresh reshuffled shoe!), unconditionally clear BOTH `sweptBjCardIds`
        //    AND `lastBjTableCardSnapshots` BEFORE diffing flights so re-dealt Single/Double-Deck `d0-suit-rank` cards
        //    fly cleanly out of the acrylic shoe and NEVER inherit stale sweep suppression!
        // 2) Whenever `nextIds` is empty (betting phase) OR introduces any fresh card not in `sweptBjCardIds`
        //    (brand-new hand dealt!), unconditionally clear `sweptBjCardIds` so live dealt cards can NEVER stay hidden!
        const nextShoeNum = state.blackjackShoe?.shoeNumber ?? -1;
        const nextShoeRem = state.blackjackShoe?.remainingCards ?? -1;
        const shoeReshuffledNow =
          (nextShoeNum > 0 && this.lastBjShoeNumber > 0 && nextShoeNum !== this.lastBjShoeNumber) ||
          (nextShoeRem > 0 && this.lastBjShoeRemaining > 0 && nextShoeRem > this.lastBjShoeRemaining + 20);
        if (nextShoeNum > 0) {
          this.lastBjShoeNumber = nextShoeNum;
        }
        if (nextShoeRem >= 0) {
          this.lastBjShoeRemaining = nextShoeRem;
        }
        if (shoeReshuffledNow) {
          this.sweptBjCardIds.clear();
          this.lastBjTableCardSnapshots.clear();
          this.activeFlights = this.activeFlights.filter((f) => !f.isDiscardSweep);
        } else if (nextIds.size === 0) {
          this.sweptBjCardIds.clear();
        } else if (this.sweptBjCardIds.size > 0) {
          let hasFreshDealtCard = false;
          for (const nid of nextIds) {
            if (!this.sweptBjCardIds.has(nid)) {
              hasFreshDealtCard = true;
              break;
            }
          }
          if (hasFreshDealtCard) {
            this.sweptBjCardIds.clear();
          } else {
            for (const sweptId of Array.from(this.sweptBjCardIds)) {
              if (!nextIds.has(sweptId)) this.sweptBjCardIds.delete(sweptId);
            }
          }
        }

        // 1. Departing cards -> snappy 24ms-staggered sweep directly INTO the smoked acrylic discard tray mouth!
        const discardMouth = new THREE.Vector3(
          BLACKJACK_DISCARD_MOUTH_WORLD[0],
          BLACKJACK_DISCARD_MOUTH_WORLD[1],
          BLACKJACK_DISCARD_MOUTH_WORLD[2],
        );
        let sweepIdx = 0;
        for (const [prevId, snap] of this.lastBjTableCardSnapshots.entries()) {
          if (!nextIds.has(prevId)) {
            this.activeFlights.push({
              card: snap.card,
              faceUp: false,
              startFaceUp: snap.faceUp,
              fromPos: snap.pos.clone(),
              toPos: discardMouth.clone(),
              startScale: snap.scale,
              toScale: 0.72,
              startTimeMs: now,
              delayMs: sweepIdx * 24,
              durationMs: 155,
              arcHeight: 0.024,
              startRotY: snap.rotY,
              spinYaw: 0.24 - snap.rotY,
              kind: 'deal_or_play',
              isDiscardSweep: true,
              holdDestinationUntilLand: false,
            });
            sweepIdx += 1;
          }
        }

        // 2. Every newly dealt Dealer or Split-Hand card glides straight OUT of the 3D acrylic dealing shoe mouth!
        const shoeMouth = new THREE.Vector3(
          BLACKJACK_SHOE_MOUTH_WORLD[0],
          BLACKJACK_SHOE_MOUTH_WORLD[1],
          BLACKJACK_SHOE_MOUTH_WORLD[2],
        );
        let dealIdx = 0;
        nextDealer.forEach((entry, di) => {
          const prevSnap = this.lastBjTableCardSnapshots.get(entry.card.id);
          const target = this.computeBlackjackDealerCardPos(di, nextDealer.length, entry.faceUp);
          if (!prevSnap) {
            // Stage 10 Human-Readable 390ms Shoe-to-Box Flights (140ms stagger — unmistakable glide out of the 3D acrylic shoe!)
            this.activeFlights.push({
              card: entry.card,
              faceUp: entry.faceUp,
              startFaceUp: false,
              fromPos: shoeMouth.clone(),
              toPos: target.pos.clone(),
              startScale: 0.88,
              toScale: target.scale,
              startTimeMs: now,
              delayMs: dealIdx * 140,
              durationMs: 390,
              arcHeight: 0.036,
              startRotY: BLACKJACK_SHOE_YAW_RAD,
              spinYaw: -BLACKJACK_SHOE_YAW_RAD,
              endTiltX: target.tiltX,
              settleBounce: 0.0042,
              kind: 'deal_or_play',
              isBlackjackShoeDeal: true,
              holdPbCardId: entry.card.id,
              holdDestinationUntilLand: true,
            });
            dealIdx += 1;
          } else if (!prevSnap.faceUp && entry.faceUp) {
            // Stage 10 Physical 460ms 180-deg Dealer Hole-Card Flip with warm golden highlight & +5.2cm suspense lift!
            this.activeFlights.push({
              card: entry.card,
              faceUp: true,
              startFaceUp: false,
              fromPos: prevSnap.pos.clone(),
              toPos: target.pos.clone(),
              startScale: prevSnap.scale,
              toScale: target.scale,
              startTimeMs: now,
              delayMs: 0,
              durationMs: 460,
              arcHeight: 0.052,
              startRotY: prevSnap.rotY,
              spinYaw: -prevSnap.rotY,
              endTiltX: target.tiltX,
              settleBounce: 0.0055,
              apexScaleBoost: 0.14,
              endGlow: [0.44, 0.34, 0.08],
              kind: 'deal_or_play',
              isBjDealerFlip: true,
              holdPbCardId: entry.card.id,
              holdDestinationUntilLand: true,
              dramaticImpact: true,
            });
          }
        });
        nextSplits.forEach((hand, hIdx) => {
          hand.cards.forEach((card, ci) => {
            const isDoubleDown =
              Boolean(hand.doubleDownCardId && hand.doubleDownCardId === card.id) ||
              Boolean((card as Card & { isDoubleDownCard?: boolean }).isDoubleDownCard);
            const isDoubleSqueezeDown = Boolean(
              isDoubleDown &&
                state.blackjackDoubleSqueeze &&
                state.blackjackDoubleSqueeze.cardId === card.id &&
                state.blackjackDoubleSqueeze.progress01 < 0.99,
            );
            const target = this.computeBlackjackSplitCardPos(
              hand.handIndex ?? hIdx,
              nextSplits.length,
              ci,
              hand.cards.length,
              isDoubleDown,
              isPortrait,
            );
            const prevSnap = this.lastBjTableCardSnapshots.get(card.id);
            if (!prevSnap) {
              this.activeFlights.push({
                card,
                faceUp: !isDoubleSqueezeDown,
                startFaceUp: false,
                fromPos: shoeMouth.clone(),
                toPos: target.pos.clone(),
                startScale: 0.88,
                toScale: target.scale,
                startTimeMs: now,
                delayMs: dealIdx * 140,
                durationMs: isDoubleDown ? 420 : 390,
                arcHeight: isDoubleDown ? 0.048 : 0.036,
                startRotY: BLACKJACK_SHOE_YAW_RAD,
                spinYaw: target.yaw - BLACKJACK_SHOE_YAW_RAD,
                endTiltX: isDoubleSqueezeDown ? 0 : 0.055,
                settleBounce: isDoubleDown ? 0.0058 : 0.0042,
                apexScaleBoost: isDoubleDown ? 0.12 : 0.04,
                endGlow: isDoubleDown ? [0.40, 0.30, 0.08] : undefined,
                kind: 'deal_or_play',
                isBlackjackShoeDeal: true,
                isDoubleDownSnap: isDoubleDown,
                holdPbCardId: card.id,
                holdDestinationUntilLand: true,
                dramaticImpact: isDoubleDown,
              });
              dealIdx += 1;
            } else if (prevSnap.pos.distanceTo(target.pos) > 0.045) {
              // Stage 10 Smooth 340ms Split-Pair Physical Separation glide from single box -> dual split lanes!
              this.activeFlights.push({
                card,
                faceUp: !isDoubleSqueezeDown,
                startFaceUp: prevSnap.faceUp,
                fromPos: prevSnap.pos.clone(),
                toPos: target.pos.clone(),
                startScale: prevSnap.scale,
                toScale: target.scale,
                startTimeMs: now,
                delayMs: hIdx * 45,
                durationMs: 340,
                arcHeight: 0.042,
                startRotY: prevSnap.rotY,
                spinYaw: target.yaw - prevSnap.rotY,
                endTiltX: 0.055,
                settleBounce: 0.0045,
                endGlow: [0.30, 0.22, 0.06],
                kind: 'deal_or_play',
                holdPbCardId: card.id,
                holdDestinationUntilLand: true,
              });
            }
          });
        });
        nextTablemates.forEach((tm) => {
          tm.cards.forEach((card, ci) => {
            if (!this.lastBjTableCardSnapshots.has(card.id)) {
              const target = this.computeBlackjackTablemateCardPos(
                tm.compass,
                ci,
                tm.cards.length,
                isPortrait,
              );
              this.activeFlights.push({
                card,
                faceUp: card.faceUp !== false,
                startFaceUp: false,
                fromPos: shoeMouth.clone(),
                toPos: target.pos.clone(),
                startScale: 0.82,
                toScale: target.scale,
                startTimeMs: now,
                delayMs: dealIdx * 130,
                durationMs: 390,
                arcHeight: 0.036,
                startRotY: BLACKJACK_SHOE_YAW_RAD,
                spinYaw: target.yaw - BLACKJACK_SHOE_YAW_RAD,
                endTiltX: 0.05,
                settleBounce: 0.0038,
                kind: 'deal_or_play',
                isBlackjackShoeDeal: true,
                holdPbCardId: card.id,
                holdDestinationUntilLand: true,
              });
              dealIdx += 1;
            }
          });
        });
      }
    } else {
      // Cold mode entry: record baseline snapshots without launching spurious mount flights!
      this.lastPbCommunityIds = (state.communityCards ?? []).slice(0, 5).map((c) => c.id);
      this.lastPbHoleIds = (state.pokerHoleCards ?? []).slice(0, 2).map((c) => c.id);
      this.lastPbRevealedRivalKeys = new Set(
        Object.keys(state.revealedRivalHoleCards ?? {}).map((k) =>
          normalizePokerSeatKey(k as PokerSeatKey),
        ),
      );
      this.lastPbMuckedRivalKeys = new Set(
        (state.muckedRivalSeats ?? []).map((k) => normalizePokerSeatKey(k)),
      );
      this.lastPbRiverSweatFaceUp = state.riverSweatCard ? state.riverSweatCard.faceUp : null;
      this.lastPbRabbitIds = (state.rabbitHuntCards ?? []).map((c) => c.id);
    }

    // Update live Blackjack felt card snapshot map for next transition diff / discard sweep
    if (nextMode === 'blackjack') {
      const nextSnap = new Map<
        string,
        { card: Card; pos: THREE.Vector3; rotY: number; faceUp: boolean; scale: number }
      >();
      const nextDealer = (state.blackjackDealerCards ?? []).slice(0, 8);
      nextDealer.forEach((entry, di) => {
        const target = this.computeBlackjackDealerCardPos(di, nextDealer.length, entry.faceUp);
        nextSnap.set(entry.card.id, {
          card: entry.card,
          pos: target.pos,
          rotY: 0,
          faceUp: entry.faceUp,
          scale: target.scale,
        });
      });
      const nextSplits = (state.blackjackSplitHands ?? []).slice(0, 4);
      nextSplits.forEach((hand, hIdx) => {
        hand.cards.forEach((card, ci) => {
          const isDoubleDown =
            Boolean(hand.doubleDownCardId && hand.doubleDownCardId === card.id) ||
            Boolean((card as Card & { isDoubleDownCard?: boolean }).isDoubleDownCard);
          const target = this.computeBlackjackSplitCardPos(
            hand.handIndex ?? hIdx,
            nextSplits.length,
            ci,
            hand.cards.length,
            isDoubleDown,
            isPortrait,
          );
          nextSnap.set(card.id, {
            card,
            pos: target.pos,
            rotY: target.yaw,
            faceUp: true,
            scale: target.scale,
          });
        });
      });
      const nextTablemates = (state.blackjackTablemateHands ?? []).slice(0, 4);
      nextTablemates.forEach((tm) => {
        tm.cards.forEach((card, ci) => {
          const target = this.computeBlackjackTablemateCardPos(
            tm.compass,
            ci,
            tm.cards.length,
            isPortrait,
          );
          nextSnap.set(card.id, {
            card,
            pos: target.pos,
            rotY: target.yaw,
            faceUp: card.faceUp !== false,
            scale: target.scale,
          });
        });
      });
      this.lastBjTableCardSnapshots = nextSnap;
    } else {
      this.lastBjTableCardSnapshots.clear();
    }

    this.lastPbMode = nextMode;
    this.pokerBlackjackState = { ...state };
    if (nextMode === 'blackjack') {
      // Casino Blackjack deals strictly from the 3D Acrylic Shoe — kill any lobby/transition riffle tower immediately!
      this.riffleShuffleAnim = null;
      const dealerCount = state.blackjackDealerCards?.length ?? 0;
      const splitCardCount = (state.blackjackSplitHands ?? []).reduce((acc, h) => acc + (h.cards?.length ?? 0), 0);
      if (dealerCount === 0 && splitCardCount === 0) {
        // Pre-deal betting phase: purge any stale non-discard flights so ZERO floating cards hover over INSURANCE PAYS 2 TO 1!
        this.activeFlights = this.activeFlights.filter((f) => f.isDiscardSweep);
      }
    }
    if (state.holeCardSqueeze) {
      for (const [cardId, amt] of Object.entries(state.holeCardSqueeze)) {
        const clamped = THREE.MathUtils.clamp(Number.isFinite(amt) ? amt : 0, 0, 1);
        if (clamped <= 0.001) this.holeCardSqueezes.delete(cardId);
        else this.holeCardSqueezes.set(cardId, clamped);
      }
    }
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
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

  private sampleRejectShake(
    nowMs: number,
    ...keys: Array<string | undefined>
  ): { normWave: number; envelope: number } | null {
    for (const key of keys) {
      if (!key) continue;
      const entry = this.activeRejectShakes.get(key);
      if (!entry) continue;
      const elapsed = nowMs - entry.startMs;
      if (elapsed >= entry.durationMs) {
        this.activeRejectShakes.delete(key);
        continue;
      }
      const p = Math.max(0, Math.min(1, elapsed / entry.durationMs));
      const envelope = Math.pow(1 - p, 1.55);
      // 2.25 crisp damped horizontal head-shake oscillations across 180ms (anti-aliased at 30-60 FPS!)
      const normWave = Math.sin(p * Math.PI * 4.5) * envelope;
      return { normWave, envelope };
    }
    return null;
  }

  private applyCustomOrderToHand(hand: VisualHandCard[]): VisualHandCard[] {
    if (!this.customHandOrder || this.customHandOrder.length === 0 || hand.length <= 1) {
      return hand;
    }
    const byId = new Map<string, VisualHandCard>();
    for (const h of hand) {
      byId.set(h.card.id, h);
    }
    const ordered: VisualHandCard[] = [];
    const used = new Set<string>();
    for (const id of this.customHandOrder) {
      const found = byId.get(id);
      if (found && !used.has(found.card.id)) {
        ordered.push(found);
        used.add(found.card.id);
      }
    }
    if (ordered.length === 0) {
      // Brand-new hand / game deal with zero overlap -> reset stale custom order
      this.customHandOrder = null;
      return hand;
    }
    for (const h of hand) {
      if (!used.has(h.card.id)) {
        ordered.push(h);
      }
    }
    return ordered;
  }

  private resolveDragOffsetInCameraSpace(
    raw: DraggedCardOffsetInput | null,
    camera: THREE.PerspectiveCamera,
    halfVisW: number,
    halfVisH: number,
    baseCardCamPos: THREE.Vector3,
  ): { dx: number; dy: number; explicitPlayReady?: boolean } {
    if (!raw) return { dx: 0, dy: 0 };
    // Exact 1:1 cursor depth ratio: dragged cards pull forward closer to the camera than baseCardCamPos.z (-dist),
    // so scaling pixel displacement by the actual lifted Z depth eliminates parallax cursor drift!
    const baseDepth = Math.max(0.28, Math.abs(baseCardCamPos.z));
    const liftedDepth = Math.max(0.25, baseDepth - 0.032);
    const depthRatio = liftedDepth / baseDepth;
    const effHalfW = halfVisW * depthRatio;
    const effHalfH = halfVisH * depthRatio;

    if (Array.isArray(raw)) {
      const [rx, ry] = raw;
      if (Math.abs(rx) > 2.5 || Math.abs(ry) > 2.5) {
        return {
          dx: (rx / Math.max(1, this.viewportWidth)) * (2 * effHalfW),
          dy: (-ry / Math.max(1, this.viewportHeight)) * (2 * effHalfH),
        };
      }
      return { dx: rx * halfVisW * 1.15, dy: ry * halfVisH * 1.15 };
    }
    if (raw instanceof THREE.Vector3) {
      return { dx: raw.x, dy: raw.y };
    }
    if (raw instanceof THREE.Vector2) {
      if (Math.abs(raw.x) > 2.5 || Math.abs(raw.y) > 2.5) {
        return {
          dx: (raw.x / Math.max(1, this.viewportWidth)) * (2 * effHalfW),
          dy: (-raw.y / Math.max(1, this.viewportHeight)) * (2 * effHalfH),
        };
      }
      return { dx: raw.x, dy: raw.y };
    }

    const space = raw.space;
    if (space === 'pixels' || (!space && (Math.abs(raw.x) > 2.5 || Math.abs(raw.y) > 2.5))) {
      return {
        dx: (raw.x / Math.max(1, this.viewportWidth)) * (2 * effHalfW),
        dy: (-raw.y / Math.max(1, this.viewportHeight)) * (2 * effHalfH),
        explicitPlayReady: raw.playZoneReady,
      };
    }
    if (space === 'norm') {
      return {
        dx: raw.x * halfVisW,
        dy: raw.y * halfVisH,
        explicitPlayReady: raw.playZoneReady,
      };
    }
    if (space === 'world') {
      const invCam = camera.matrixWorld.clone().invert();
      const targetWorld = new THREE.Vector3(raw.x, raw.y, raw.z ?? 0);
      const targetCam = targetWorld.applyMatrix4(invCam);
      return {
        dx: targetCam.x - baseCardCamPos.x,
        dy: targetCam.y - baseCardCamPos.y,
        explicitPlayReady: raw.playZoneReady,
      };
    }
    return {
      dx: raw.x,
      dy: raw.y,
      explicitPlayReady: raw.playZoneReady,
    };
  }

  public syncVisualState(
    state: TableSceneVisualState,
    camera: THREE.PerspectiveCamera | null,
  ): void {
    const now = performance.now();
    const dtSec =
      this.lastSyncTimeMs > 0
        ? Math.min(0.06, Math.max(0.001, (now - this.lastSyncTimeMs) / 1000))
        : 0.016;
    this.lastSyncTimeMs = now;

    if (this.lastGameIdForOrder !== state.gameId) {
      const hadPrevGame = this.lastGameIdForOrder !== null;
      this.lastGameIdForOrder = state.gameId;
      this.lastHandSortMode = state.handSortMode;
      this.customHandOrder = null;
      this.sweptCenterIds.clear();
      this.recentTableCardCache.clear();
      this.recentCenterSnapshot = [];
      this.handSprings.clear();
      this.activeFlights = [];
      this.activeSuppressedHandIds.clear();
      this.suppressedStackCardIds.clear();
      this.activeRejectShakes.clear();
      this.pulledTableCard = null;
      this.resolvedPulledInsertSlot = null;
      this.warDominoAnim = null;
      if (hadPrevGame || state.gameId === 'old_maid') {
        this.riffleShuffleAnim = null;
      }
      this.feltGhostSlips = [];
      this.lastPondTopWorldPos.set(0, BASE_CARD_Y, 0);
      this.activeMicroVictory = null;
      this.lastSeenMicroVictoryId = null;
      this.activeGinMeldGlint = null;
      this.lastGinMeldCardIds.clear();
      this.lastGinLayoffSeq = -1;
      this.activeWarChoreo = null;
    } else if (state.handSortMode !== undefined && state.handSortMode !== this.lastHandSortMode) {
      this.lastHandSortMode = state.handSortMode;
      this.customHandOrder = null;
    }

    if (state.hasCustomHandOrder === false) {
      this.customHandOrder = null;
    } else if (
      state.hasCustomHandOrder === true &&
      Array.isArray(state.customHandOrder) &&
      state.customHandOrder.length > 0
    ) {
      this.customHandOrder = [...state.customHandOrder];
    }

    // Automatically honor structured RuleRejectionEvent shakes from TableSceneVisualState (idempotent with direct calls!)
    const syncNowMs = performance.now();
    if (state.microVictoryBeat && state.microVictoryBeat.id !== this.lastSeenMicroVictoryId) {
      const mv = state.microVictoryBeat;
      this.lastSeenMicroVictoryId = mv.id;
      if (mv.kind === 'gin_meld_formed') {
        this.activeGinMeldGlint = {
          cardIds: new Set(mv.cards.map((c) => c.id)),
          startMs: syncNowMs,
          durationMs: Math.max(920, Math.min(2200, mv.durationMs || 950)),
        };
      } else {
        const minDur =
          mv.kind === 'go_fish_book'
            ? 1250
            : mv.kind === 'old_maid_pair'
              ? 1080
              : 920;
        this.activeMicroVictory = {
          beat: mv,
          startMs: syncNowMs,
          durationMs: Math.max(minDur, Math.min(2800, mv.durationMs || minDur)),
        };
      }
    }
    if (this.activeMicroVictory && syncNowMs - this.activeMicroVictory.startMs >= this.activeMicroVictory.durationMs) {
      this.activeMicroVictory = null;
    }
    if (this.activeGinMeldGlint && syncNowMs - this.activeGinMeldGlint.startMs >= this.activeGinMeldGlint.durationMs) {
      this.activeGinMeldGlint = null;
    }

    // Stage 10 Gin Rummy Live Meld Ignition & Physical Layoff Flights (+0 draws!):
    // Auto-detect newly formed meld cards across `state.ginHud`, `pokerBlackjackState.ginMeldCardIds`, and `hc.groupKind`
    // so Hero's new set/run flashes immediately with a staggered warm-gold wave without waiting for manual triggers!
    if (state.gameId === 'gin_rummy') {
      const ginHudExt = (state as TableSceneVisualState & {
        ginHud?: {
          meldGroups?: Array<{ cardIds?: string[]; cards?: Card[] }>;
          newlyFormedMeldCardIds?: string[];
          meldJustCompleted?: boolean;
        };
      }).ginHud;
      const curMeldIds = new Set<string>();
      for (const hc of state.humanHand) {
        if (hc.groupKind === 'trio' || hc.groupKind === 'set' || hc.groupKind === 'run') {
          curMeldIds.add(hc.card.id);
        }
      }
      for (const mid of this.pokerBlackjackState?.ginMeldCardIds ?? []) {
        curMeldIds.add(mid);
      }
      for (const mg of ginHudExt?.meldGroups ?? []) {
        for (const id of mg.cardIds ?? []) curMeldIds.add(id);
        for (const c of mg.cards ?? []) if (c?.id) curMeldIds.add(c.id);
      }
      const newlyFormed = new Set<string>(ginHudExt?.newlyFormedMeldCardIds ?? []);
      if (this.lastVisualState?.gameId === 'gin_rummy' && curMeldIds.size > 0) {
        for (const id of curMeldIds) {
          if (!this.lastGinMeldCardIds.has(id)) newlyFormed.add(id);
        }
      }
      if (newlyFormed.size > 0 && (this.lastVisualState?.gameId === 'gin_rummy' || ginHudExt?.meldJustCompleted)) {
        this.activeGinMeldGlint = {
          cardIds: new Set([...newlyFormed, ...curMeldIds]),
          startMs: syncNowMs,
          durationMs: 1080,
        };
      }
      this.lastGinMeldCardIds = curMeldIds;

      // Consume explicit Gin Showdown Layoff flights (`pokerBlackjackState.ginLayoffFlights`)!
      const layoffFlights = this.pokerBlackjackState?.ginLayoffFlights;
      if (layoffFlights && layoffFlights.length > 0) {
        let maxSeq = this.lastGinLayoffSeq;
        layoffFlights.forEach((lf, idx) => {
          if (lf.seq <= this.lastGinLayoffSeq) return;
          maxSeq = Math.max(maxSeq, lf.seq);
          const fromEp: CardFlightEndpoint =
            lf.fromSeat === 'human' || lf.fromSeat === 'south'
              ? 'human'
              : { rivalId: lf.fromSeat };
          const toEp: CardFlightEndpoint =
            lf.targetMeldIndex % 2 === 0 ? 'meld_left' : 'meld_right';
          this.triggerFlightSpec({
            card: lf.card,
            faceUp: true,
            startFaceUp: true,
            from: fromEp,
            to: toEp,
            durationMs: 540,
            delayMs: idx * 95,
          });
        });
        this.lastGinLayoffSeq = maxSeq;
      }
    } else if (this.lastGinMeldCardIds.size > 0) {
      this.lastGinMeldCardIds.clear();
    }

    // Stage 5 (#12) + Stage 10: Honor additive `laydownRevealBeat` from Gameplay for Old Maid pairs, Go Fish books & Gin Knock/Melds!
    const laydownExt = (state as TableSceneVisualState & {
      laydownRevealBeat?: {
        seq?: number;
        kind?: string;
        actorSeatId?: string;
        cards?: Card[];
        dwellMs?: number;
      };
    }).laydownRevealBeat;
    if (
      laydownExt &&
      typeof laydownExt.seq === 'number' &&
      laydownExt.seq !== this.lastSeenLaydownBeatSeq &&
      Array.isArray(laydownExt.cards) &&
      laydownExt.cards.length > 0
    ) {
      this.lastSeenLaydownBeatSeq = laydownExt.seq;
      const laydownKind = String(laydownExt.kind ?? '');
      if (
        laydownKind === 'old_maid_pair' ||
        laydownKind === 'go_fish_book' ||
        laydownKind === 'gin_melds' ||
        laydownKind === 'gin_meld' ||
        laydownKind === 'gin_knock' ||
        laydownKind === 'gin_layoff'
      ) {
        const minDur = laydownKind === 'old_maid_pair' ? 1200 : 1450;
        this.activeMicroVictory = {
          beat: {
            id: `laydown-${laydownExt.seq}`,
            kind: laydownKind,
            winnerId: laydownExt.actorSeatId === 'human' ? 'human' : (laydownExt.actorSeatId ?? 'cpu-1'),
            cards: laydownExt.cards,
            durationMs: Math.max(minDur, Math.min(2800, laydownExt.dwellMs ?? minDur)),
          } as unknown as MicroVictoryBeat,
          startMs: syncNowMs,
          durationMs: Math.max(minDur, Math.min(2800, laydownExt.dwellMs ?? minDur)),
        };
      }
    }

    // Stage 5 (#13): Track Gameplay's explicit `warFourthCardReveal` timestamp for smooth staggered flip-in & hold!
    const warFourthExt = (state as TableSceneVisualState & {
      warFourthCardReveal?: {
        seq?: number;
        heroCard?: Card;
        rivalCard?: Card;
        spoilsCards?: Card[];
        spoilsCount?: number;
        winnerId?: string;
        awaitingSpoilsCollect?: boolean;
      };
    }).warFourthCardReveal;
    if (warFourthExt && warFourthExt.heroCard && warFourthExt.rivalCard) {
      const wfSeq = warFourthExt.seq ?? 0;
      if (wfSeq !== this.lastSeenWarFourthSeq) {
        this.lastSeenWarFourthSeq = wfSeq;
        this.warFourthStartMs = syncNowMs;
      }
    } else {
      this.lastSeenWarFourthSeq = -1;
    }

    if (state.warChoreography) {
      const wc = state.warChoreography;
      const stageKey = `${wc.stage}:${wc.burnTotal}:${wc.humanBurnCards?.length ?? 0}:${wc.cpuBurnCards?.length ?? 0}:${wc.winnerId ?? ''}:${(wc.capturedCards ?? []).map((c) => c.id).join(',')}`;
      if (!this.activeWarChoreo || this.activeWarChoreo.stageKey !== stageKey) {
        this.activeWarChoreo = {
          stage: wc.stage,
          stageKey,
          stageStartMs: syncNowMs,
          state: wc,
        };
      }
    } else if (this.activeWarChoreo) {
      const keepSpoils =
        this.activeWarChoreo.stage === 'spoils_reveal' &&
        syncNowMs - this.activeWarChoreo.stageStartMs <
          Math.max(1250, this.activeWarChoreo.state.revealDurationMs ?? 1550);
      if (!keepSpoils) {
        this.activeWarChoreo = null;
      }
    }

    if (
      state.lastRejection?.cardId &&
      state.lastRejection.timestamp !== this.lastSeenRejectionTimestamp
    ) {
      this.lastSeenRejectionTimestamp = state.lastRejection.timestamp;
      if (!this.activeRejectShakes.has(state.lastRejection.cardId)) {
        this.activeRejectShakes.set(state.lastRejection.cardId, {
          startMs: now,
          durationMs: REJECT_SHAKE_DEFAULT_MS,
        });
      }
    }

    // Prune expired reject shakes
    for (const [k, sh] of this.activeRejectShakes.entries()) {
      if (now - sh.startMs >= sh.durationMs) {
        this.activeRejectShakes.delete(k);
      }
    }

    this.lastVisualState = state;
    this.cameraRef = camera;
    this.proxyGroup.clear();
    this.tableFocusRingMesh.visible = false;
    this.cardFocusFrameMesh.visible = false;

    let cardIdx = 0;
    let handIdx = 0;
    let shadowIdx = 0;
    let frameIdx = 0;
    let clipIdx = 0;
    let sealIdx = 0;
    const dummy = this.scratchDummy;
    const tmpColor = this.scratchColor;
    const backUv = getCardBackUvRect();

    // Stage 5 C4 Superstar Pillar 1 (Plate 21): Compute active Slow-Mo Deciding Card Flip hover/snap envelope!
    const sampleSlowMoHover = (
      cid: string,
      worldX: number,
      worldZ: number,
    ): { active: boolean; liftY: number; scaleMul: number; tiltAddX: number; yawAdd: number; glowAdd: [number, number, number] } => {
      const sm = this.slowMoCardFlip;
      if (!sm || sm.cardId !== cid) {
        return { active: false, liftY: 0, scaleMul: 1, tiltAddX: 0, yawAdd: 0, glowAdd: [0, 0, 0] };
      }
      const el = now - sm.startMs;
      const snapDur = 90;
      const totalDur = sm.holdMs + snapDur;
      if (el >= totalDur) {
        if (!sm.snapped) {
          sm.snapped = true;
          this.onSlowMoCardSnap?.(worldX, worldZ);
        }
        this.slowMoCardFlip = null;
        return { active: false, liftY: 0, scaleMul: 1, tiltAddX: 0, yawAdd: 0, glowAdd: [0, 0, 0] };
      }
      if (el >= sm.holdMs && !sm.snapped) {
        sm.snapped = true;
        this.onSlowMoCardSnap?.(worldX, worldZ);
      }
      const riseT = THREE.MathUtils.clamp(el / 120, 0, 1);
      const riseEase = 1 - Math.pow(1 - riseT, 3);
      const dropT = el > sm.holdMs ? THREE.MathUtils.clamp((el - sm.holdMs) / snapDur, 0, 1) : 0;
      const dropEase = dropT * dropT;
      const hoverEnv = riseEase * (1 - dropEase);
      const breathe = Math.sin(el * 0.012) * 0.0022 * hoverEnv;
      return {
        active: hoverEnv > 0.02,
        liftY: 0.026 * hoverEnv + breathe,
        scaleMul: 1 + 0.075 * hoverEnv,
        tiltAddX: 0.16 * hoverEnv,
        yawAdd: 0.085 * hoverEnv,
        glowAdd: [0.42 * hoverEnv, 0.31 * hoverEnv, 0.08 * hoverEnv],
      };
    };

    // Stage 5 (#15): Assemble unified 8-game Winning-Card Spotlight set (explicit API + handOutcome + laydownRevealBeat)
    const activeWinSpotlightSet = new Set<string>(this.winningSpotlightCardIds);
    const outcomeExt = (state as TableSceneVisualState & {
      handOutcome?: { winningCardIds?: string[]; winningCards?: Card[] };
    }).handOutcome;
    if (outcomeExt?.winningCardIds) {
      for (const wid of outcomeExt.winningCardIds) if (wid) activeWinSpotlightSet.add(wid);
    }
    if (outcomeExt?.winningCards) {
      for (const wc of outcomeExt.winningCards) if (wc?.id) activeWinSpotlightSet.add(wc.id);
    }
    if (laydownExt?.cards && (laydownExt.kind === 'gin_melds' || laydownExt.kind === 'hearts_penalties' || laydownExt.kind === 'poker_winning_5' || laydownExt.kind === 'blackjack_21')) {
      for (const lc of laydownExt.cards) if (lc?.id) activeWinSpotlightSet.add(lc.id);
    }
    const hasGlobalWinSpotlight = activeWinSpotlightSet.size > 0;
    const globalSpotLiftEase = hasGlobalWinSpotlight
      ? this.winningSpotlightStartMs > 0
        ? 1 - Math.pow(1 - THREE.MathUtils.clamp((now - this.winningSpotlightStartMs) / 220, 0, 1), 3)
        : 1.0
      : 0.0;
    const spotlightDimTint: [number, number, number] = [0.79, 0.80, 0.83];

    // Apply optional live X-Ray scrub snapshot OR Showdown deadwood/layoff extensions before rendering center & stacks!
    const layoffCardIdSet = new Set<string>();
    const rawShowdownExt = state as TableSceneVisualState & {
      layoffCardIds?: string[];
      showdownCards?: {
        southMelds?: Card[][];
        northMelds?: Card[][];
        southDeadwood?: Card[];
        northDeadwood?: Card[];
        layoffCardIds?: string[];
      };
    };
    for (const lid of rawShowdownExt.layoffCardIds ?? []) layoffCardIdSet.add(lid);
    for (const lid of rawShowdownExt.showdownCards?.layoffCardIds ?? []) layoffCardIdSet.add(lid);
    for (const lo of state.ginShowdownSequence?.defenderLayoffs ?? []) {
      if (lo?.card?.id) layoffCardIdSet.add(lo.card.id);
    }
    for (const lf of state.ginLayoffFlights ?? []) {
      if (lf?.card?.id) layoffCardIdSet.add(lf.card.id);
    }
    if (this.xraySnapshotOverride) {
      const snap = this.xraySnapshotOverride;
      for (const lid of snap.layoffCardIds ?? []) layoffCardIdSet.add(lid);
      const nextCenter =
        snap.warClash && (snap.warClash.humanCard || snap.warClash.cpuCard)
          ? [
              ...(snap.warClash.burnedCards ?? []).slice(0, 6).map((bc, bi) => ({
                id: `xray-war-burn-${bi}-${bc.id}`,
                card: bc,
                faceUp: false,
                offsetX: (bi % 2 === 0 ? -0.105 : 0.105) + (bi - 2.5) * 0.008,
                offsetZ: bi % 2 === 0 ? 0.08 : -0.08,
                rotY: ((bi % 3) - 1) * 0.07,
              })),
              ...(snap.warClash.cpuCard
                ? [
                    {
                      id: `xray-war-cpu-${snap.warClash.cpuCard.id}`,
                      card: snap.warClash.cpuCard,
                      faceUp: true,
                      offsetX: 0,
                      offsetZ: -0.072,
                    },
                  ]
                : []),
              ...(snap.warClash.humanCard
                ? [
                    {
                      id: `xray-war-human-${snap.warClash.humanCard.id}`,
                      card: snap.warClash.humanCard,
                      faceUp: true,
                      offsetX: 0,
                      offsetZ: 0.072,
                    },
                  ]
                : []),
            ]
          : snap.discardTop !== undefined
            ? snap.discardTop
              ? [
                  {
                    id: `xray-discard-${snap.discardTop.id}`,
                    card: snap.discardTop,
                    faceUp: true,
                    offsetX: 0.078,
                    offsetZ: 0,
                  },
                ]
              : []
            : state.centerCards;
      const nextStacks: VisualTableStack[] = [];
      const parseCompassKey = (seatKey: string): SeatCompass => {
        const k = seatKey.toLowerCase();
        if (k === 'south' || k === 'human' || k === 'you') return 'south';
        if (k === 'west') return 'west';
        if (k === 'east') return 'east';
        return 'north';
      };
      if (snap.meldsBySeat) {
        for (const [seatKey, melds] of Object.entries(snap.meldsBySeat)) {
          const comp = parseCompassKey(seatKey);
          melds.forEach((cards, mIdx) => {
            if (cards.length > 0) {
              nextStacks.push({
                id: `xray-meld-${comp}-${mIdx}`,
                ownerId: seatKey,
                ownerCompass: comp,
                side: comp === 'south' ? 'left' : 'right',
                cards,
                faceUp: true,
              });
            }
          });
        }
      }
      if (snap.deadwoodBySeat) {
        for (const [seatKey, dw] of Object.entries(snap.deadwoodBySeat)) {
          const comp = parseCompassKey(seatKey);
          if (dw.length > 0) {
            nextStacks.push({
              id: `xray-deadwood-${comp}`,
              ownerId: seatKey,
              ownerCompass: comp,
              side: comp === 'south' ? 'left' : 'right',
              cards: dw,
              faceUp: true,
            });
          }
        }
      }
      state = {
        ...state,
        centerCards: nextCenter,
        tableStacks:
          (snap.meldsBySeat || snap.deadwoodBySeat) && nextStacks.length > 0
            ? nextStacks
            : state.tableStacks,
      };
    } else if (rawShowdownExt.showdownCards) {
      const sc = rawShowdownExt.showdownCards;
      const extraStacks: VisualTableStack[] = [...state.tableStacks];
      const existingCardIds = new Set<string>();
      for (const st of extraStacks) {
        for (const c of st.cards) existingCardIds.add(c.id);
      }
      const appendIfNew = (id: string, comp: SeatCompass, cards?: Card[]) => {
        if (!cards || cards.length === 0) return;
        const fresh = cards.filter((c) => !existingCardIds.has(c.id));
        if (fresh.length === 0) return;
        fresh.forEach((c) => existingCardIds.add(c.id));
        extraStacks.push({
          id,
          ownerId: comp === 'south' ? 'human' : 'cpu-1',
          ownerCompass: comp,
          side: comp === 'south' ? 'left' : 'right',
          cards: fresh,
          faceUp: true,
        });
      };
      sc.southMelds?.forEach((m, i) => appendIfNew(`showdown-south-meld-${i}`, 'south', m));
      sc.northMelds?.forEach((m, i) => appendIfNew(`showdown-north-meld-${i}`, 'north', m));
      appendIfNew('showdown-south-deadwood', 'south', sc.southDeadwood);
      appendIfNew('showdown-north-deadwood', 'north', sc.northDeadwood);
      if (extraStacks.length !== state.tableStacks.length) {
        state = { ...state, tableStacks: extraStacks };
      }
    }

    // BUG-040: Hearts Completed-Hand Showdown — fan each player's captured Hearts & Q♠ penalty cards
    // physically on the felt at Showdown (ZERO empty green felt!) with Q♠ placed prominently at the right end!
    const isHeartsShowdown =
      state.gameId === 'hearts' &&
      (state.phase === 'hand_over' || state.phase === 'match_over') &&
      !this.xraySnapshotOverride;
    if (
      isHeartsShowdown &&
      state.tableTracker?.seatGroups &&
      !state.tableStacks.some((s) => s.faceUp && s.cards.length > 0)
    ) {
      const heartsPenaltyStacks: VisualTableStack[] = [];
      for (const sg of state.tableTracker.seatGroups) {
        const rawPenaltyCards = sg.sets.flatMap((s) => s.cards);
        if (rawPenaltyCards.length === 0) continue;
        // Dedupe & sort: Hearts ascending -> J♦ bonus -> Q♠ (spades-12) prominently at the rightmost end!
        const seen = new Set<string>();
        const sortedPenalty = rawPenaltyCards
          .filter((c) => {
            if (seen.has(c.id)) return false;
            seen.add(c.id);
            return true;
          })
          .sort((a, b) => {
            const weight = (c: Card) =>
              c.id === 'spades-12' ? 300 : c.id === 'diamonds-11' ? 200 : c.rank;
            return weight(a) - weight(b);
          });
        heartsPenaltyStacks.push({
          id: `hearts-showdown-pen-${sg.seatId}`,
          ownerId: sg.seatId,
          ownerCompass: sg.compass,
          side: sg.compass === 'south' || sg.compass === 'west' ? 'left' : 'right',
          cards: sortedPenalty,
          faceUp: true,
        });
      }
      if (heartsPenaltyStacks.length > 0) {
        state = {
          ...state,
          centerCards: [],
          tableStacks: heartsPenaltyStacks,
        };
      }
    }

    let inRivalFanSection = false;
    const isIsolatedRivalPass = this.directorIsolateRivalId !== null;
    const pushTableCard = (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      uvRect: [number, number, number, number],
      glow: [number, number, number] = [0, 0, 0],
      scale = 1.0,
      tint: [number, number, number] = BRIGHT_LEGAL_TINT,
      cornerSqueeze = 0.0,
      flexTwist = 0.0,
      flexArch = 0.0,
      thickScaleY = 1.0,
    ) => {
      if (isIsolatedRivalPass && !inRivalFanSection) return;
      if (cardIdx >= MAX_CARD_INSTANCES) return;
      dummy.position.copy(pos);
      // Stage 13 [BUG-TESTER-70 — P0]: Card geometry is flat in XZ at euler.x=0! Only lift pitched/rolled cards (|sin(euler.x)| or |sin(euler.z)| > 0.08) so bottom edge never dips under 3D felt!
      if (!inRivalFanSection && Math.abs(pos.x) < 0.48 && pos.z > -0.44 && pos.z < 0.38) {
        const sinPitch = Math.abs(Math.sin(euler.x));
        const sinRoll = Math.abs(Math.sin(euler.z));
        if (sinPitch > 0.08 || sinRoll > 0.08) {
          const halfVertDrop = 0.148 * 0.51 * scale * sinPitch + 0.105 * 0.51 * scale * sinRoll;
          const minSafeFeltY = 0.0034 + halfVertDrop;
          if (dummy.position.y < minSafeFeltY) {
            dummy.position.y = minSafeFeltY;
          }
        }
      }
      dummy.rotation.copy(euler);
      dummy.scale.set(scale, scale * thickScaleY, scale);
      dummy.updateMatrix();
      this.cardMesh.setMatrixAt(cardIdx, dummy.matrix);
      this.uvRectAttr.setXYZW(cardIdx, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
      this.glowAttr.setXYZ(cardIdx, glow[0], glow[1], glow[2]);
      this.tintAttr.setXYZ(cardIdx, tint[0], tint[1], tint[2]);
      this.cornerSqueezeAttr.setX(cardIdx, cornerSqueeze);
      this.cardFlexAttr.setXY(cardIdx, flexTwist, flexArch);
      cardIdx += 1;
    };

    const isPortraitPokerView = Boolean(
      this.pokerBlackjackState?.mode === 'poker' &&
        (camera ? camera.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) < 0.85,
    );
    const hiDpiTargets: Card[] = state.humanHand.map((h) => h.card);
    // BUG-VS2-04 FIX: Promote Poker hole cards into 384x540 Hi-DPI slots on BOTH Portrait AND Landscape
    // so lifted/zoomed corner-peek cards read razor-sharp on 915x412 & 998x448!
    if (
      this.pokerBlackjackState?.mode === 'poker' &&
      this.pokerBlackjackState.pokerHoleCards &&
      this.pokerBlackjackState.pokerHoleCards.length > 0
    ) {
      for (const hc of this.pokerBlackjackState.pokerHoleCards.slice(0, 2)) {
        if (!hiDpiTargets.some((c) => c.id === hc.id)) {
          hiDpiTargets.push(hc);
        }
      }
    }
    // Stage 5 C2 AAA Sharpness Leap (+0 draws, +0 KB, 2.25x more pixels per tabletop card!):
    // Promote Poker community board (Flop/Turn/River), River Sweat card, Blackjack Dealer & Split Hands,
    // War 4th-card champions, and Laydown Reveal spotlight cards into unused 384x540 Hi-DPI slots!
    if (this.pokerBlackjackState?.mode === 'poker') {
      for (const cc of (this.pokerBlackjackState.communityCards ?? []).slice(0, 5)) {
        if (hiDpiTargets.length >= 15) break;
        if (!hiDpiTargets.some((c) => c.id === cc.id)) hiDpiTargets.push(cc);
      }
      if (this.pokerBlackjackState.riverSweatCard?.card && hiDpiTargets.length < 15) {
        const rc = this.pokerBlackjackState.riverSweatCard.card;
        if (!hiDpiTargets.some((c) => c.id === rc.id)) hiDpiTargets.push(rc);
      }
    } else if (this.pokerBlackjackState?.mode === 'blackjack') {
      for (const hand of (this.pokerBlackjackState.blackjackSplitHands ?? []).slice(0, 4)) {
        for (const bc of hand.cards) {
          if (hiDpiTargets.length >= 15) break;
          if (!hiDpiTargets.some((c) => c.id === bc.id)) hiDpiTargets.push(bc);
        }
      }
      for (const dc of (this.pokerBlackjackState.blackjackDealerCards ?? []).slice(0, 8)) {
        if (hiDpiTargets.length >= 15) break;
        if (dc.faceUp && !hiDpiTargets.some((c) => c.id === dc.card.id)) hiDpiTargets.push(dc.card);
      }
    }
    const warRevealHiDpi = (state as TableSceneVisualState & {
      warFourthCardReveal?: { heroCard?: Card | null; rivalCard?: Card | null };
    }).warFourthCardReveal;
    if (warRevealHiDpi && hiDpiTargets.length < 15) {
      for (const wc of [warRevealHiDpi.heroCard, warRevealHiDpi.rivalCard]) {
        if (wc && hiDpiTargets.length < 15 && !hiDpiTargets.some((c) => c.id === wc.id)) {
          hiDpiTargets.push(wc);
        }
      }
    }
    if (hiDpiTargets.length < 15 && state.centerCards.length > 0) {
      // Promote active face-up center cards (BOTH War clash cards, all 4 Hearts center trick cards, Crazy Eights/Gin discard!)
      // into remaining 384x540 Hi-DPI slots (prioritizing newest/top cards, deduplicated by card.id)!
      const faceUpCenter = state.centerCards.filter((c) => c.faceUp);
      for (let i = faceUpCenter.length - 1; i >= 0 && hiDpiTargets.length < 15; i -= 1) {
        const candidate = faceUpCenter[i].card;
        if (!hiDpiTargets.some((c) => c.id === candidate.id)) {
          hiDpiTargets.push(candidate);
        }
      }
    }
    const handHiDpiUvs =
      this.atlasComposerRef && hiDpiTargets.length > 0
        ? this.atlasComposerRef.syncForegroundHandCards(hiDpiTargets)
        : null;
    if (this.atlasComposerRef) {
      const handTex = this.atlasComposerRef.getForegroundHandTexture();
      if (handTex && this.handCardMaterial.map !== handTex) {
        this.updateTexelStepUniform(handTex, 4, 4, this.handCellTexelStepUniform);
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
      tint: [number, number, number],
      faceDown = false,
      cornerSqueezeOverride?: number,
      flexTwist = 0.0,
      flexArch = 0.0,
    ) => {
      const squeeze = cornerSqueezeOverride ?? (this.holeCardSqueezes.get(card.id) ?? 0);
      if (faceDown) {
        pushTableCard(pos, euler, backUv, glow, scale, tint, squeeze, flexTwist, flexArch);
        return;
      }
      const hiUv = handHiDpiUvs?.get(card.id);
      if (hiUv && handIdx < MAX_HAND_INSTANCES) {
        dummy.position.copy(pos);
        dummy.rotation.copy(euler);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        this.handCardMesh.setMatrixAt(handIdx, dummy.matrix);
        this.handUvRectAttr.setXYZW(handIdx, hiUv[0], hiUv[1], hiUv[2], hiUv[3]);
        this.handGlowAttr.setXYZ(handIdx, glow[0], glow[1], glow[2]);
        this.handTintAttr.setXYZ(handIdx, tint[0], tint[1], tint[2]);
        this.handCornerSqueezeAttr.setX(handIdx, squeeze);
        this.handCardFlexAttr.setXY(handIdx, flexTwist, flexArch);
        handIdx += 1;
      } else {
        pushTableCard(pos, euler, getCardUvRect(card), glow, scale, tint, squeeze, flexTwist, flexArch);
      }
    };

    const pushHandShadow = (
      cardWorldPos: THREE.Vector3,
      cardWorldQuat: THREE.Quaternion,
      localOffsetX: number,
      localOffsetY: number,
      localOffsetZ: number,
      scaleX: number,
      scaleZ: number,
    ) => {
      if (shadowIdx >= MAX_SHADOW_INSTANCES) return;
      const offsetWorld = new THREE.Vector3(localOffsetX, localOffsetY, localOffsetZ).applyQuaternion(
        cardWorldQuat,
      );
      dummy.position.copy(cardWorldPos).add(offsetWorld);
      dummy.quaternion.copy(cardWorldQuat);
      dummy.scale.set(scaleX, 1.0, scaleZ);
      dummy.updateMatrix();
      this.handShadowMesh.setMatrixAt(shadowIdx, dummy.matrix);
      shadowIdx += 1;
    };

    const keyLightPos = this.cardKeyPosUniform.value;
    const keyHorizLen = Math.max(0.25, Math.hypot(keyLightPos.x, keyLightPos.z));
    // Physically cast tabletop card & stack shadows AWAY from the active venue's practical lamp/window/sun!
    // (Kitchen Morning left window casts forward-right +X/+Z; Pullman/Velvet/Aquarium/Conservatory/Park right key casts forward-left -X/+Z!)
    const venueShadowDirX = -keyLightPos.x / keyHorizLen;
    const venueShadowDirZ = -keyLightPos.z / keyHorizLen;

    const pushTableCardShadow = (
      x: number,
      z: number,
      rotY: number,
      scale: number,
      stackHeightM = 0.004,
      singleLayerOnly = false,
    ) => {
      if (isIsolatedRivalPass && !inRivalFanSection) return;
      if (shadowIdx >= MAX_SHADOW_INSTANCES) return;
      const effStackH = singleLayerOnly ? Math.min(0.010, stackHeightM) : stackHeightM;
      // Dual-layer heavy contact-AO base + extended directional cast shadow ONLY for thick resting Stock/War stacks (>= 12mm tall)!
      // Single cards, curled hole cards & low-skimming deals strictly emit 1 soft shadow layer (kills jet-black box artifacts!).
      if (!singleLayerOnly && effStackH >= 0.012 && shadowIdx + 1 < MAX_SHADOW_INSTANCES) {
        dummy.position.set(x + venueShadowDirX * 0.0022, 0.0011, z + venueShadowDirZ * 0.0022);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(scale * 1.05, 1.0, scale * 1.05);
        dummy.updateMatrix();
        this.handShadowMesh.setMatrixAt(shadowIdx, dummy.matrix);
        shadowIdx += 1;
      }
      // Stage 13 [U1-GFX-08 / PROPOSAL-TESTER-02]: Tight 3.5mm resting-card contact AO shadow crease beneath cards on felt/wood!
      const castDist = 0.0036 + effStackH * 0.48;
      const offX = venueShadowDirX * castDist;
      const offZ = venueShadowDirZ * castDist;
      const spreadScale = scale * (1.038 + Math.min(0.055, effStackH * 1.25));
      dummy.position.set(x + offX, 0.0012, z + offZ);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(spreadScale, 1.0, spreadScale);
      dummy.updateMatrix();
      this.handShadowMesh.setMatrixAt(shadowIdx, dummy.matrix);
      shadowIdx += 1;
    };

    const pushActiveCardFrame = (
      cardWorldPos: THREE.Vector3,
      cardWorldQuat: THREE.Quaternion,
      scale: number,
      hexColor: string,
    ) => {
      if (isIsolatedRivalPass && !inRivalFanSection) return;
      if (frameIdx >= MAX_HAND_INSTANCES) return;
      dummy.position.copy(cardWorldPos);
      dummy.quaternion.copy(cardWorldQuat);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.activeCardFrameMesh.setMatrixAt(frameIdx, dummy.matrix);
      tmpColor.set(hexColor);
      this.activeCardFrameMesh.setColorAt(frameIdx, tmpColor);
      frameIdx += 1;
    };

    const pushWaxSeal = (
      pos: THREE.Vector3,
      label: string,
      colorHex: string,
      scale = 1.0,
      rotEuler?: THREE.Euler,
    ) => {
      if (isIsolatedRivalPass && !inRivalFanSection) return;
      if (sealIdx >= MAX_SEAL_INSTANCES) return;
      const rect = this.getOrBakeWaxSealUvRect(label, colorHex);
      dummy.position.copy(pos);
      if (rotEuler) {
        dummy.rotation.copy(rotEuler);
      } else {
        dummy.rotation.set(0, 0, 0);
      }
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.waxSealMesh.setMatrixAt(sealIdx, dummy.matrix);
      this.waxSealUvAttr.setXYZW(sealIdx, rect[0], rect[1], rect[2], rect[3]);
      sealIdx += 1;
    };

    // Prune expired Stage 6 golden arrival highlights upfront
    if (this.recentArrivalHighlights.size > 0) {
      for (const [hid, rec] of this.recentArrivalHighlights) {
        if (now - rec.startMs >= rec.durationMs) {
          this.recentArrivalHighlights.delete(hid);
        }
      }
    }

    // Prune completed flights upfront & compute active destination holds so cards NEVER pop in at t=0ms before landing!
    const keptFlights: ActiveFlight[] = [];
    for (const f of this.activeFlights) {
      const done = now - f.startTimeMs >= f.delayMs + f.durationMs;
      if (done) {
        if (f.holdPbCardId && !f.pbImpactFired && this.onPokerBlackjackCardLanded) {
          f.pbImpactFired = true;
          this.onPokerBlackjackCardLanded(f.toPos.x, f.toPos.z, Boolean(f.dramaticImpact));
        }
        // Stage 6 #1: Automatically stamp arriving face-up turn plays/transfers/flips with a 1.3s luminous golden arrival rim!
        if (f.kind === 'deal_or_play' && f.faceUp && !f.isBurnCard && !f.isDiscardSweep && f.card?.id) {
          const tone = f.arrivalTone ?? 'gold';
          const pal: { hex: string; rgb: [number, number, number]; liftM: number } =
            tone === 'crimson'
              ? { hex: '#FF5A78', rgb: [0.42, 0.08, 0.14], liftM: 0.015 }
              : tone === 'wild'
                ? { hex: '#7CE8FF', rgb: [0.16, 0.34, 0.42], liftM: 0.015 }
                : { hex: '#FFE066', rgb: [0.36, 0.27, 0.06], liftM: 0.014 };
          this.recentArrivalHighlights.set(f.card.id, {
            startMs: now,
            durationMs: 1320,
            colorHex: pal.hex,
            rgb: pal.rgb,
            liftM: pal.liftM,
          });
        }
      } else {
        keptFlights.push(f);
      }
    }
    this.activeFlights = keptFlights;
    const suppressedCenterIds = new Set<string>();
    const suppressedPbCardIds = new Set<string>();
    this.suppressedStackCardIds.clear();
    this.activeSuppressedHandIds.clear();
    const incomingRivalCounts = new Map<string, number>();

    for (const f of this.activeFlights) {
      if (f.holdPbCardId && f.holdDestinationUntilLand !== false) {
        suppressedPbCardIds.add(f.holdPbCardId);
      }
      if (f.kind !== 'deal_or_play' || f.holdDestinationUntilLand === false) continue;
      const ep = f.toEndpoint;
      if (ep === 'human' || (!ep && f.toPos.z > 0.35)) {
        this.activeSuppressedHandIds.add(f.card.id);
      } else if (ep === 'discard' || (typeof ep === 'object' && 'centerCardId' in ep)) {
        suppressedCenterIds.add(f.card.id);
        if (typeof ep === 'object' && 'centerCardId' in ep) {
          suppressedCenterIds.add(ep.centerCardId);
        }
      } else if (
        ep === 'meld_left' ||
        ep === 'meld_right' ||
        (typeof ep === 'object' && 'tableStackId' in ep)
      ) {
        this.suppressedStackCardIds.add(f.card.id);
      } else if (typeof ep === 'object' && 'rivalId' in ep) {
        incomingRivalCounts.set(ep.rivalId, (incomingRivalCounts.get(ep.rivalId) ?? 0) + 1);
      }
    }

    // Prune completed riffle shuffle animation
    if (
      this.riffleShuffleAnim &&
      now - this.riffleShuffleAnim.startMs >= this.riffleShuffleAnim.durationMs
    ) {
      this.riffleShuffleAnim = null;
    }
    const isRiffleActive = Boolean(this.riffleShuffleAnim);

    // Stage 13 [RC1-TESTER-P0-02]: Gate isPokerMode / isBlackjackMode on BOTH pokerBlackjackState AND state.gameId
    // so Texas Hold'em seats NEVER fall through to 5-card fans before setPokerBlackjackState syncs!
    const isPokerMode = this.pokerBlackjackState?.mode === 'poker' || state.gameId === 'poker_holdem';
    const isBlackjackMode = this.pokerBlackjackState?.mode === 'blackjack' || state.gameId === 'blackjack';
    const isGinShowdown =
      state.gameId === 'gin_rummy' &&
      (state.phase === 'hand_over' || state.phase === 'match_over');
    const isXRayShowingGinMelds = Boolean(
      this.xraySnapshotOverride &&
        (this.xraySnapshotOverride.meldsBySeat || this.xraySnapshotOverride.deadwoodBySeat),
    );
    const suppressClassicTablePiles = Boolean(isPokerMode || isBlackjackMode || isRiffleActive);
    // BUG-038: Keep Stock & Discard suppressed throughout Gin Showdown AND whenever X-RAY displays revealed melds/deadwood!
    const suppressCenterStockAndDiscard = Boolean(
      suppressClassicTablePiles ||
        isXRayShowingGinMelds ||
        (isGinShowdown && (!this.xraySnapshotOverride || isXRayShowingGinMelds)),
    );
    // BUG-038: Suppress foreground human hand immediately on Frame 0 of Gin Showdown (zero 1-beat Knock double-render!)
    const suppressClassicHumanHand = Boolean(
      isGinShowdown ||
        (isPokerMode &&
          this.pokerBlackjackState?.pokerHoleCards &&
          this.pokerBlackjackState.pokerHoleCards.length > 0) ||
        (isBlackjackMode &&
          this.pokerBlackjackState?.blackjackSplitHands &&
          this.pokerBlackjackState.blackjackSplitHands.length > 0),
    );

    const isWarFourthRevealActive = Boolean(
      state.gameId === 'classic_war' &&
        warFourthExt &&
        warFourthExt.heroCard &&
        warFourthExt.rivalCard &&
        warFourthExt.awaitingSpoilsCollect !== false,
    );
    const isWarSpoilsRevealFanActive =
      isWarFourthRevealActive ||
      (state.gameId === 'classic_war' &&
        this.activeWarChoreo !== null &&
        this.activeWarChoreo.stage === 'spoils_reveal' &&
        (this.activeWarChoreo.state.capturedCards?.length ?? 0) > 0 &&
        (Boolean((this.activeWarChoreo.state as WarChoreographyState & { awaitingSpoilsCollect?: boolean }).awaitingSpoilsCollect) ||
          now - this.activeWarChoreo.stageStartMs <
            Math.max(1250, this.activeWarChoreo.state.revealDurationMs ?? 1550)));

    // 1. Center Pond / Stock Stack (Center Well for Go Fish/Crazy 8s/Gin Rummy; South Bay for Classic War)
    //    Suppressed cleanly when Poker/Blackjack/Gin Showdown is active (ZERO classic pile overlap with Showdown melds!)
    this.lastPondSlotPositions = [];
    if (state.pond.visible && state.pond.count > 0 && !isRiffleActive && !suppressCenterStockAndDiscard) {
      const isFanned = state.pond.style === 'fanned_pond';
      // Stage 12 [S12-P0-GFX-03]: Proportional 1..26-slice Classic War deck tower height (48 vs 4 reads unmistakably!)
      const visibleSlices =
        state.gameId === 'classic_war'
          ? Math.max(1, Math.min(26, Math.round(state.pond.count * 0.50)))
          : Math.min(state.pond.count, isFanned ? 12 : 16);
      const isDualPileGame = state.gameId === 'gin_rummy' || state.gameId === 'crazy_eights';
      const isWildCompassOpen =
        state.gameId === 'crazy_eights' && state.phase === 'choosing_wild_suit';
      // Stage 12 Phase 1B [S12A-GFX-SELF-01]: Regular Classic War places 1 face-down card in humanHand (`length === 1`) —
      // strictly detect Tactical 3-Card Reserve War (`length >= 2 || any face-up`) so regular Classic War South stacks sit at z=+0.215/+0.152!
      const isThreeCardWarPiles =
        state.gameId === 'classic_war' &&
        (state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown));
      const isWarSpoilsShowcase =
        state.gameId === 'classic_war' && (isWarFourthRevealActive || isWarSpoilsRevealFanActive);
      const isPortraitCenterShift =
        this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
      const isShortLandCenterShift =
        this.viewportWidth / Math.max(1, this.viewportHeight) > 1.55 && this.viewportHeight < 520;
      // Stage 12 [S12-P0-GFX-03 / S12-WAR-04 / CRITIC-S12-GFX-02 / Broadcast p0_06b]:
      // - War spoils showcase: park flanking draw decks cleanly UP in the north corners (±0.162 Portrait / ±0.228 Landscape, z=-0.224/-0.196) -> 0px spoils overlap!
      // - Tactical War (3-card reserve hand): move Hero DRAW stack north & outboard (-0.158 Portrait / -0.228 Landscape, z=-0.018) -> 100% clear of reserve hand!
      // - Classic War 915x412 Landscape: lift South DRAW stack to z=0.152 so DRAW/WON medallions NEVER clip bottom edge!
      const pondX =
        state.gameId === 'classic_war'
          ? isWarSpoilsShowcase
            ? isPortraitCenterShift
              ? -0.158
              : -0.228
            : isThreeCardWarPiles
              ? isPortraitCenterShift
                ? -0.156
                : -0.228
              : isShortLandCenterShift
                ? -0.146
                : isPortraitCenterShift
                  ? -0.140
                  : -0.142
          : isWildCompassOpen
            ? -0.122
            : isDualPileGame
              ? -0.078
              : 0.0;
      const pondZ =
        state.gameId === 'classic_war'
          ? isWarSpoilsShowcase
            ? isPortraitCenterShift
              ? -0.224
              : -0.196
            : isThreeCardWarPiles
              ? -0.018
              : isShortLandCenterShift
                ? 0.152
                : 0.217
          : isPortraitCenterShift
            ? state.gameId === 'gin_rummy'
              ? state.humanHand.length >= 11
                ? -0.148
                : -0.128
              : state.gameId === 'crazy_eights'
                ? -0.122
                : isFanned || state.gameId === 'go_fish'
                  // Stage 8 + Stage 9 `[CRITIC-GFX-04]`: Keep Go Fish Ocean Pond cleanly centered (`-0.068` Portrait / `-0.048` Landscape),
                  // AND lift Pond northward (`-0.118` 2P / `-0.096` 3P) when Hero holds 8+ cards (2-row Portrait fan) so the Pond NEVER vanishes behind Hero's hand!
                  ? state.gameId !== 'go_fish' || state.humanHand.length < 8
                    ? -0.068
                    : state.rivals.length <= 1
                      ? -0.118
                      : -0.096
                  : -0.040
            : isShortLandCenterShift && (isFanned || state.gameId === 'go_fish')
              ? -0.048
              : state.gameId === 'gin_rummy'
                ? isShortLandCenterShift
                  ? -0.168
                  : -0.044
                : state.gameId === 'crazy_eights'
                  ? isShortLandCenterShift
                    ? state.rivals.length >= 2
                      ? -0.068
                      : -0.172
                    : -0.036
                  : state.gameId === 'go_fish'
                    ? 0.018
                    : 0.0;

      const isKbFocused =
        this.keyboardFocusTarget?.kind === 'pond' && this.keyboardFocusTarget.key === 'pond';

      if (isFanned) {
        // Stage 7 [BUG-GFX-04]: Tidy 12-card 2-arc crescent Go Fish ocean fan bounded strictly inside Center Well
        // (eliminates messy jagged 20-card mound while keeping every card crisp, clickable & 0px overlap with 13-book wings!)
        const pondSpanX = isPortraitCenterShift ? 0.198 : 0.202;
        const pondCardScale = isPortraitCenterShift ? 0.80 : 0.84;
        const pondMinZ = isPortraitCenterShift ? -0.112 : isShortLandCenterShift ? -0.088 : -0.066;
        const pondMaxZ = isPortraitCenterShift ? -0.024 : isShortLandCenterShift ? -0.004 : 0.034;
        for (let i = 0; i < visibleSlices; i += 1) {
          const t = visibleSlices > 1 ? i / (visibleSlices - 1) : 0.5;
          const jitterSeed = Math.sin((i + 1) * 12.9898 + state.pond.count * 0.37) * 43758.5453;
          const jitterFrac = jitterSeed - Math.floor(jitterSeed) - 0.5;
          const jitterSeed2 = Math.sin((i + 7) * 78.233 + state.pond.count * 0.71) * 43758.5453;
          const jitterFrac2 = jitterSeed2 - Math.floor(jitterSeed2) - 0.5;
          const crescentArcZ = Math.cos((t - 0.5) * Math.PI * 1.10) * 0.020 - 0.008;
          const rowBand = i % 2 === 0 ? -0.013 : 0.013;
          const fx = THREE.MathUtils.clamp(
            pondX + (t - 0.5) * pondSpanX + jitterFrac * 0.0045,
            -0.104,
            0.104,
          );
          const fz = THREE.MathUtils.clamp(
            pondZ + crescentArcZ + rowBand + jitterFrac2 * 0.005,
            pondMinZ,
            pondMaxZ,
          );
          const isHoveredPondCard =
            state.pond.isClickable &&
            (this.hoveredPondSlot === i ||
              (this.hoveredPondSlot === null && isKbFocused && i === visibleSlices - 1));
          const fy =
            BASE_CARD_Y +
            i * 0.00135 +
            (isHoveredPondCard ? 0.015 : state.pond.shimmer ? 0.004 : 0);
          const ry = (t - 0.5) * -0.44 + jitterFrac * 0.08;
          const glow: [number, number, number] = isHoveredPondCard
            ? [0.28, 0.21, 0.06]
            : state.pond.shimmer
              ? [0.15, 0.11, 0.03]
              : [0, 0, 0];
          const cardPos = new THREE.Vector3(fx, fy, fz);
          this.lastPondSlotPositions.push(cardPos.clone());
          if (i % 2 === 0 || i === visibleSlices - 1) {
            pushTableCardShadow(fx, fz, ry, pondCardScale, 0.006);
          }
          pushTableCard(cardPos, new THREE.Euler(0, ry, Math.PI), backUv, glow, pondCardScale);

          if (state.pond.isClickable) {
            this.acquireProxy(
              new THREE.Vector3(fx, fy + 0.022, fz),
              new THREE.Euler(0, ry, 0),
              [Math.max(0.052, pondSpanX / Math.max(3, visibleSlices) + 0.024), 0.06, 0.115],
              { kind: 'pond', key: 'pond', slotIndex: i },
            );
          }
        }
        const midSlot =
          this.lastPondSlotPositions[Math.floor(this.lastPondSlotPositions.length * 0.5)];
        this.lastPondTopWorldPos.copy(midSlot ?? new THREE.Vector3(pondX, BASE_CARD_Y + 0.018, pondZ));
      } else {
        const stockScale =
          state.gameId === 'classic_war'
            ? isWarSpoilsShowcase
              ? isPortraitCenterShift
                ? 0.58
                : 0.68
              : isThreeCardWarPiles
                ? 0.68
                : isShortLandCenterShift
                  ? 0.78
                  : 0.84
            : isWildCompassOpen
              ? 0.90
              : state.gameId === 'crazy_eights' || state.gameId === 'gin_rummy'
                ? 0.92
                : 0.90;
        const isTopStockHovered =
          state.pond.isClickable && (this.hoveredPondSlot !== null || isKbFocused);
        // Stage 11 Round 2 (`step_318_shot_1` Crazy Eights mid-deal dark Stock shadow block KILLER):
        // During deals/recycles (`isRiffleActive || activeFlights.length > 0`), strictly emit ONE single-layer shadow beneath Stock!
        if (visibleSlices > 0) {
          const singleLayerStockShadow = isRiffleActive || this.activeFlights.length > 0;
          const stockShadH = singleLayerStockShadow
            ? 0.008
            : Math.min(0.028, visibleSlices * 0.0016);
          pushTableCardShadow(pondX, pondZ, 0, stockScale, stockShadH, singleLayerStockShadow);
        }
        const isCrazy8NoMatchStock = Boolean(
          state.gameId === 'crazy_eights' &&
            state.isHumanTurn &&
            state.phase === 'playing' &&
            state.pond.isClickable &&
            !state.humanHand.some(isHandCardPlayableFlag),
        );
        const stockPulse01 = isCrazy8NoMatchStock ? 0.55 + 0.45 * Math.sin(now * 0.008) : 0;
        for (let i = 0; i < visibleSlices; i += 1) {
          const isTop = i === visibleSlices - 1;
          const peelLiftY =
            isTop && isTopStockHovered
              ? 0.009
              : isTop && isCrazy8NoMatchStock
                ? 0.006 + stockPulse01 * 0.004
                : isTop && state.pond.shimmer
                  ? 0.006
                  : 0;
          const peelSlideZ = isTop && isTopStockHovered ? 0.009 : 0;
          const fx = pondX + (i % 2) * 0.0005;
          const fz = pondZ + peelSlideZ;
          const fy = BASE_CARD_Y + i * (state.gameId === 'classic_war' ? 0.00110 : 0.00145) + peelLiftY;
          const ry = ((i % 3) - 1) * 0.008;
          const glow: [number, number, number] =
            isTop && (isTopStockHovered || state.pond.shimmer || isCrazy8NoMatchStock)
              ? isTopStockHovered
                ? [0.28, 0.21, 0.06]
                : isCrazy8NoMatchStock
                  ? [0.28 + 0.14 * stockPulse01, 0.21 + 0.10 * stockPulse01, 0.05 + 0.03 * stockPulse01]
                  : [0.22, 0.16, 0.04]
              : [0, 0, 0];
          const cardPos = new THREE.Vector3(fx, fy, fz);
          if (isTop) {
            this.lastPondTopWorldPos.copy(cardPos);
          }
          // BUG-017: Gap-free 2.95x paper-edge thickness on lower stack slices -> solid layered white/ivory paper deck walls!
          pushTableCard(cardPos, new THREE.Euler(0, ry, Math.PI), backUv, glow, stockScale, BRIGHT_LEGAL_TINT, 0, 0, 0, isTop ? 1.0 : 2.95);
          if (isTop && isCrazy8NoMatchStock) {
            pushActiveCardFrame(cardPos, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), stockScale, '#F5C968');
          }
        }

        const isWarTieStakesOnFelt =
          state.gameId === 'classic_war' && state.centerCards.length > 2;
        if (state.gameId === 'classic_war' && !isWarSpoilsRevealFanActive && !isWarFourthRevealActive && !isWarTieStakesOnFelt) {
          // Stage 12 [S12-WAR-04 / CRITIC-S12-GFX-02]:
          // - Tactical War (3-card reserve): place DRAW coin cleanly NORTH of Hero's outboard deck (z = pondZ - 0.088) so reserve cards NEVER cover it!
          // - Short Landscape 915x412 Classic War: place DRAW coin cleanly inboard/north (pondX + 0.112, pondZ - 0.036) so it NEVER clips bottom edge!
          const drawSealPos = isThreeCardWarPiles
            ? new THREE.Vector3(pondX, BASE_CARD_Y + 0.0082, pondZ - 0.088)
            : isShortLandCenterShift
              ? new THREE.Vector3(pondX + 0.112, BASE_CARD_Y + 0.0055, pondZ - 0.034)
              : new THREE.Vector3(pondX + 0.118, BASE_CARD_Y + 0.005, pondZ + 0.010);
          pushWaxSeal(drawSealPos, `DRAW\n${state.pond.count}`, '#11422B', isThreeCardWarPiles ? 0.74 : isShortLandCenterShift ? 0.78 : 0.86);
        }

        if (state.pond.isClickable) {
          this.acquireProxy(
            new THREE.Vector3(pondX, 0.025, pondZ),
            new THREE.Euler(0, 0, 0),
            state.gameId === 'classic_war' ? [0.18, 0.08, 0.17] : [0.15, 0.06, 0.19],
            { kind: 'pond', key: 'pond', slotIndex: 0 },
          );
          // Stage 7.5 [GFX-P0-05]: Generous lower-center War felt tap zone so Portrait thumb taps NEVER miss the left-side draw deck!
          if (state.gameId === 'classic_war' && !isThreeCardWarPiles) {
            this.acquireProxy(
              new THREE.Vector3(0.02, 0.022, 0.175),
              new THREE.Euler(0, 0, 0),
              [0.42, 0.06, 0.22],
              { kind: 'pond', key: 'pond', slotIndex: 0 },
            );
          }
        }
      }
    }

    // 2. Center Face-Up Cards (Crazy 8s / Gin Discard at (+0.072, 0), War Duel/Pot inside [-0.16,+0.16]x[-0.105,+0.105], Hearts 4-Card Trick Cross)
    const liveCenterIdSet = new Set<string>();
    for (const cc of state.centerCards) {
      liveCenterIdSet.add(cc.id);
      liveCenterIdSet.add(cc.card.id);
    }
    for (const sweptId of [...this.sweptCenterIds]) {
      if (!liveCenterIdSet.has(sweptId)) {
        this.sweptCenterIds.delete(sweptId);
      }
    }
    if (state.centerCards.length > 0) {
      this.recentCenterSnapshot = [];
    }

    const warHadPrevBeforeSync = this.warHadPrevCenterCards;
    if (state.gameId !== 'classic_war' || state.centerCards.length === 0) {
      this.warCenterCardSpawnMs.clear();
      this.warHadPrevCenterCards = false;
    } else {
      for (const id of [...this.warCenterCardSpawnMs.keys()]) {
        if (!liveCenterIdSet.has(id)) this.warCenterCardSpawnMs.delete(id);
      }
      this.warHadPrevCenterCards = true;
    }
    if (state.gameId === 'classic_war') {
      const hWonStack = state.tableStacks.find((s) => s.id === 'war-spoils-human');
      const cWonStack = state.tableStacks.find((s) => s.id === 'war-spoils-cpu');
      const hWon = hWonStack ? Number(hWonStack.sealLabel) || hWonStack.cards.length : 0;
      const cWon = cWonStack ? Number(cWonStack.sealLabel) || cWonStack.cards.length : 0;
      const wvs = (state as TableSceneVisualState & { warVisualState?: { recycledWonPilePlayerIds?: string[] } }).warVisualState;
      const recycled = wvs?.recycledWonPilePlayerIds ?? [];
      const recycledSig = recycled.join(',');
      const recycledRising = recycledSig !== '' && recycledSig !== this.prevWarRecycledSig;
      this.prevWarRecycledSig = recycledSig;
      const triggerSouthRefill =
        (recycledRising && recycled.includes('human')) ||
        (this.prevWarHumanWonCount >= 2 && hWon === 0 && state.pond.count > 0);
      const triggerNorthRefill =
        (recycledRising && recycled.some((id) => id !== 'human')) ||
        (this.prevWarCpuWonCount >= 2 && cWon === 0);
      if (triggerSouthRefill) {
        this.warRefillGlideAnims = this.warRefillGlideAnims.filter((a) => a.side !== 'south');
        this.warRefillGlideAnims.push({ side: 'south', startMs: now, durationMs: 340 });
      }
      if (triggerNorthRefill) {
        this.warRefillGlideAnims = this.warRefillGlideAnims.filter((a) => a.side !== 'north');
        this.warRefillGlideAnims.push({ side: 'north', startMs: now, durationMs: 340 });
      }
      this.prevWarHumanWonCount = hWon;
      this.prevWarCpuWonCount = cWon;
    } else {
      this.prevWarHumanWonCount = 0;
      this.prevWarCpuWonCount = 0;
      this.prevWarRecycledSig = '';
      this.warRefillGlideAnims = [];
    }

    const isChoosingWildSuit =
      state.gameId === 'crazy_eights' && state.phase === 'choosing_wild_suit';
    let warSouthFaceUpCursor = 0;
    let warSouthBurnCursor = 0;
    let warNorthFaceUpCursor = 0;
    let warNorthBurnCursor = 0;

    const activeMicroCenterCardIds = new Set<string>();
    const activeMicroBeatLive =
      this.activeMicroVictory &&
      now - this.activeMicroVictory.startMs < this.activeMicroVictory.durationMs
        ? this.activeMicroVictory.beat
        : null;
    const activeMicroKind = activeMicroBeatLive ? String(activeMicroBeatLive.kind) : '';
    if (
      activeMicroBeatLive &&
      (activeMicroKind === 'old_maid_pair' ||
        activeMicroKind === 'go_fish_book' ||
        activeMicroKind === 'gin_melds' ||
        activeMicroKind === 'gin_meld' ||
        activeMicroKind === 'gin_knock' ||
        activeMicroKind === 'gin_layoff') &&
      'cards' in activeMicroBeatLive &&
      Array.isArray(activeMicroBeatLive.cards)
    ) {
      for (const mc of activeMicroBeatLive.cards) {
        activeMicroCenterCardIds.add(mc.id);
      }
    }
    // Stage 5 C3 (Gameplay + Exec Driver `09_oldmaid` duplicate `5♦` & Auditor `[BUG-S5-GF-02]` duplicate `9♥` FIX):
    // Also suppress any cards owned by active `laydownRevealBeat` across `tableStacks` & `feltGhostSlips`!
    const liveLaydownExt = (state as TableSceneVisualState & {
      laydownRevealBeat?: { cards?: Card[] } | null;
    }).laydownRevealBeat;
    if (liveLaydownExt?.cards && liveLaydownExt.cards.length > 0 && activeMicroBeatLive) {
      for (const lc of liveLaydownExt.cards) {
        if (lc?.id) activeMicroCenterCardIds.add(lc.id);
      }
    }
    const activeHeartsDramaIds = new Set<string>();
    if (
      activeMicroBeatLive &&
      (activeMicroBeatLive.kind === 'hearts_qspade' || activeMicroBeatLive.kind === 'hearts_broken')
    ) {
      for (const mc of activeMicroBeatLive.cards) {
        activeHeartsDramaIds.add(mc.id);
      }
    }
    const activeWildEightId =
      activeMicroBeatLive && activeMicroBeatLive.kind === 'wild_eight_slam'
        ? activeMicroBeatLive.card.id
        : null;
    const activeWarClashBeat =
      activeMicroBeatLive &&
      (activeMicroBeatLive.kind === 'war_royal_clash' || activeMicroBeatLive.kind === 'war_near_miss')
        ? activeMicroBeatLive
        : null;
    const activeWarClashWinId = activeWarClashBeat
      ? activeWarClashBeat.winnerId === 'human'
        ? activeWarClashBeat.humanCard.id
        : activeWarClashBeat.cpuCard.id
      : null;

    // Stage 10 Extension `[S10E-GFX-10]` (Lead `step_70_shot_2` + `rc_02_gin2p_p448_after_discard_take.png`):
    // Never render a card on the Gin Rummy Discard Tray if that exact card.id is already in Hero's live hand!
    const humanHandIdSet =
      state.gameId === 'gin_rummy'
        ? new Set(state.humanHand.map((h) => h.card.id))
        : null;

    for (let ccIdx = 0; !suppressCenterStockAndDiscard && !isWarSpoilsRevealFanActive && ccIdx < state.centerCards.length; ccIdx += 1) {
      const cc = state.centerCards[ccIdx];
      if (humanHandIdSet && humanHandIdSet.has(cc.card.id)) {
        continue;
      }
      const isTopWildEight = isChoosingWildSuit && ccIdx === state.centerCards.length - 1;
      let adjX = cc.offsetX;
      let adjZ = cc.offsetZ;
      let centerScale = 1.0;
      let warCustomElevY = 0;
      let warBurnSkipNotYetDealt = false;
      let warChampGlowBoost = false;

      const isPortraitCenter =
        this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
      const isShortLandCenter =
        this.viewportWidth / Math.max(1, this.viewportHeight) > 1.55 && this.viewportHeight < 520;

      if (state.gameId === 'crazy_eights') {
        const crazyZ = isPortraitCenter ? -0.122 : isShortLandCenter ? (state.rivals.length >= 2 ? -0.068 : -0.172) : -0.036;
        if (isTopWildEight) {
          adjX = 0.0;
          adjZ = crazyZ;
          centerScale = 0.98;
        } else {
          adjX = 0.078 + (ccIdx - (state.centerCards.length - 1)) * 0.004;
          adjZ = crazyZ;
          centerScale = 0.96;
        }
        if (activeWildEightId && cc.card.id === activeWildEightId && this.activeMicroVictory) {
          const wt = THREE.MathUtils.clamp((now - this.activeMicroVictory.startMs) / 420, 0, 1);
          const thump = Math.sin(wt * Math.PI);
          centerScale *= 1.0 + 0.07 * thump;
          warCustomElevY += thump * 0.014;
        }
      } else if (state.gameId === 'gin_rummy') {
        adjX = 0.078 + (ccIdx - (state.centerCards.length - 1)) * 0.004;
        // Stage 10 + Stage 12 [S12-PRE-02] Gin Rummy Clearance: Portrait 11-card post-draw lifts to -0.148m (10-card -0.128m),
        // Short-Landscape 915x412 lifts cleanly north onto PullmanDiscardTray at -0.168m (0px hand overlap!), Desktop stays at -0.044m!
        adjZ = isPortraitCenter
          ? state.humanHand.length >= 11
            ? -0.148
            : -0.128
          : isShortLandCenter
            ? -0.168
            : -0.044;
        centerScale = 0.96;
        // Stage 10 Upcard Meld-Extender Glow: when top Gin Discard upcard extends a live Hero meld, lift +4mm w/ golden shimmer!
        const ginUpcardExtends = Boolean(
          ccIdx === state.centerCards.length - 1 &&
            (this.pokerBlackjackState?.ginUpcardExtendsMeld ||
              (state as TableSceneVisualState & { ginHud?: { upcardExtendsMeld?: boolean } }).ginHud?.upcardExtendsMeld),
        );
        if (ginUpcardExtends) {
          warCustomElevY += 0.0042 + 0.0014 * Math.sin(now * 0.0075);
          warChampGlowBoost = true;
        }
      } else if (state.gameId === 'classic_war') {
        const isNorthWar =
          cc.compass === 'north' ||
          (cc.compass === undefined && (cc.id.includes('-c-') || cc.id.includes('cpu')));
        if (state.centerCards.length <= 2) {
          // Stage 12 [S12-P0-GFX-03]: Unmistakable South (You) vs North (Rival) Classic War Clash strictly clear of outboard DRAW/WON decks!
          const isThreeCardWarHand =
            state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown);
          centerScale = isThreeCardWarHand ? 0.82 : 0.96;
          adjX = isNorthWar ? 0.058 : -0.058;
          adjZ = isThreeCardWarHand
            ? isNorthWar
              ? -0.098
              : -0.030
            : isNorthWar
              ? -0.030
              : 0.030;
          if (activeWarClashWinId && cc.card.id === activeWarClashWinId && this.activeMicroVictory) {
            const wt = THREE.MathUtils.clamp((now - this.activeMicroVictory.startMs) / 460, 0, 1);
            const thump = Math.sin(wt * Math.PI);
            centerScale *= 1.0 + 0.075 * thump;
            warCustomElevY += 0.007 + thump * 0.012;
            warChampGlowBoost = true;
          }
        } else if (!cc.faceUp) {
          // Stage 12 [S12-P0-GFX-03 / S12-WAR-03]: Unjumbled stepped 1-2-3 Military Burn Wings flanking each side!
          // Crisp 2.6cm horizontal cascade outboard on each side so all 3 burn cards read individually (ZERO tucking behind J♣/J♠!).
          const isThreeCardTie =
            state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown);
          const burnIdx = isNorthWar ? warNorthBurnCursor++ : warSouthBurnCursor++;
          const clampedBurn = Math.min(burnIdx, 3);
          centerScale = isThreeCardTie ? 0.56 : 0.62;
          const burnBaseX = isThreeCardTie ? 0.124 : 0.132;
          const burnStepX = isThreeCardTie ? 0.022 : 0.026;
          adjX = isNorthWar
            ? burnBaseX - clampedBurn * burnStepX
            : -burnBaseX + clampedBurn * burnStepX;
          adjZ = isThreeCardTie
            ? isNorthWar
              ? -0.088
              : -0.008
            : isNorthWar
              ? -0.062
              : 0.062;
          warCustomElevY = 0.0008 + clampedBurn * 0.0018;
          if (!this.warCenterCardSpawnMs.has(cc.id)) {
            this.warCenterCardSpawnMs.set(cc.id, warHadPrevBeforeSync ? now : now - 500);
          }
          const spawnAgeMs = now - (this.warCenterCardSpawnMs.get(cc.id) ?? now);
          if (this.activeWarChoreo?.stage === 'laying_stakes') {
            const stakeAgeMs = now - this.activeWarChoreo.stageStartMs - burnIdx * 220;
            if (stakeAgeMs < 0) {
              warBurnSkipNotYetDealt = true;
            } else if (stakeAgeMs < 220) {
              const dtNorm = stakeAgeMs / 220;
              const ease = 1 - Math.pow(1 - dtNorm, 3);
              const srcX = isNorthWar ? 0.144 : -0.144;
              const srcZ = isNorthWar ? -0.214 : 0.214;
              adjX = THREE.MathUtils.lerp(srcX, adjX, ease);
              adjZ = THREE.MathUtils.lerp(srcZ, adjZ, ease);
              warCustomElevY += Math.sin(dtNorm * Math.PI) * 0.032;
            }
          } else if (spawnAgeMs < 220) {
            // Interactive step-by-step War laying (1... 2... 3...): fly newly laid face-down card from draw stack onto center War row!
            const dtNorm = spawnAgeMs / 220;
            const ease = 1 - Math.pow(1 - dtNorm, 3);
            const srcX = isNorthWar ? 0.144 : -0.144;
            const srcZ = isNorthWar ? -0.214 : 0.214;
            adjX = THREE.MathUtils.lerp(srcX, adjX, ease);
            adjZ = THREE.MathUtils.lerp(srcZ, adjZ, ease);
            warCustomElevY += Math.sin(dtNorm * Math.PI) * 0.032;
          }
        } else {
          // Stage 12 [S12-P0-GFX-03 / S12-WAR-03]: Tying cards sit clearly beside the 1-2-3 burn row (±0.052, z=±0.090),
          // while deciding 4th War Champions command dead-center felt side-by-side (-0.064 Hero vs +0.064 Rival at z=0.002, 0.94x)!
          const isThreeCardTieFace =
            state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown);
          const faceIdx = isNorthWar ? warNorthFaceUpCursor++ : warSouthFaceUpCursor++;
          const clampedFace = Math.min(faceIdx, 2);
          const isChampionCard = faceIdx > 0 && (this.activeWarChoreo?.stage === 'champion_flip' || state.centerCards.length >= 6);
          centerScale = isThreeCardTieFace
            ? isChampionCard
              ? 0.84
              : 0.68
            : isChampionCard
              ? 0.92
              : 0.70;
          if (isChampionCard) {
            adjX = isNorthWar ? 0.064 : -0.064;
            adjZ = isThreeCardTieFace ? -0.048 : 0.0;
          } else {
            adjX = isNorthWar
              ? -0.056 + clampedFace * 0.016
              : 0.056 - clampedFace * 0.016;
            adjZ = isThreeCardTieFace
              ? isNorthWar
                ? -0.084
                : -0.008
              : isNorthWar
                ? -0.058
                : 0.058;
          }
          warCustomElevY = 0.0065 + clampedFace * 0.0040 + (isChampionCard ? 0.0085 : 0);
          warChampGlowBoost = isChampionCard;
          if (!this.warCenterCardSpawnMs.has(cc.id)) {
            this.warCenterCardSpawnMs.set(cc.id, warHadPrevBeforeSync ? now : now - 500);
          }
          const champAgeMs = now - (this.warCenterCardSpawnMs.get(cc.id) ?? now);
          if (faceIdx > 0 && champAgeMs < 240) {
            const dtNorm = champAgeMs / 240;
            const ease = 1 - Math.pow(1 - dtNorm, 3);
            const srcX = isNorthWar ? 0.144 : -0.144;
            const srcZ = isNorthWar ? -0.214 : 0.214;
            adjX = THREE.MathUtils.lerp(srcX, adjX, ease);
            adjZ = THREE.MathUtils.lerp(srcZ, adjZ, ease);
            warCustomElevY += Math.sin(dtNorm * Math.PI) * 0.042;
          }
        }
      } else if (state.gameId === 'hearts') {
        // Stage 11 (`step_34/48` unmistakable N/E/S/W Hearts Trick Compass Cross!):
        // Generous directional separation (23.6..29.0cm W-E, 16.6..18.6cm N-S) so you see in 0.2s who played every card!
        const isShortLandscapeHearts =
          !isPortraitCenter && this.viewportHeight <= 500 && this.viewportWidth > this.viewportHeight;
        centerScale = isPortraitCenter ? 0.78 : isShortLandscapeHearts ? 0.76 : 0.80;
        const heartsSideX = isPortraitCenter ? 0.118 : isShortLandscapeHearts ? 0.138 : 0.122;
        const inferredCompass =
          cc.compass ??
          (cc.id.includes('-1-')
            ? 'west'
            : cc.id.includes('-2-')
              ? 'north'
              : cc.id.includes('-3-')
                ? 'east'
                : 'south');
        if (inferredCompass === 'north') {
          adjX = 0.0;
          adjZ = isPortraitCenter ? -0.142 : isShortLandscapeHearts ? -0.128 : -0.052;
        } else if (inferredCompass === 'west') {
          adjX = -heartsSideX;
          adjZ = isPortraitCenter ? -0.074 : isShortLandscapeHearts ? -0.072 : 0.0;
        } else if (inferredCompass === 'east') {
          adjX = heartsSideX;
          adjZ = isPortraitCenter ? -0.074 : isShortLandscapeHearts ? -0.072 : 0.0;
        } else {
          adjX = 0.0;
          adjZ = isPortraitCenter ? 0.004 : isShortLandscapeHearts ? -0.016 : 0.052;
        }
        // Stage 13 [BUG-TESTER-31b]: Perspective-compensate N/E/S/W Hearts trick cards relative to camera distance so all 4 baize trick cards match within <= +-4% screen size!
        if (camera) {
          const refDist = Math.hypot(camera.position.y, camera.position.z - (-0.072));
          const cardDist = Math.hypot(camera.position.x - adjX, camera.position.y, camera.position.z - adjZ);
          if (refDist > 0.15 && cardDist > 0.15) {
            centerScale *= THREE.MathUtils.clamp(cardDist / refDist, 0.90, 1.10);
          }
        }
        const heartsHudExt = (state as TableSceneVisualState & {
          heartsHud?: { trickHighHolderSeatId?: string | null };
        }).heartsHud;
        const highSeatCompass = heartsHudExt?.trickHighHolderSeatId
          ? heartsHudExt.trickHighHolderSeatId === 'human'
            ? 'south'
            : state.rivals.find((r) => r.playerId === heartsHudExt.trickHighHolderSeatId)?.compass ??
              state.rivals.find((r) => r.playerId === heartsHudExt.trickHighHolderSeatId)?.seatCompass
          : null;
        if (highSeatCompass && inferredCompass === highSeatCompass && state.centerCards.length >= 2) {
          warCustomElevY += 0.0045;
          warChampGlowBoost = true;
        }
        if (activeHeartsDramaIds.has(cc.card.id) && this.activeMicroVictory) {
          const ht = THREE.MathUtils.clamp((now - this.activeMicroVictory.startMs) / 520, 0, 1);
          warCustomElevY += Math.sin(ht * Math.PI) * 0.015;
        }
      } else {
        const well = TABLE_COMPARTMENT_BOUNDS.centerWell;
        adjX = THREE.MathUtils.clamp(cc.offsetX, well.minX + 0.06, well.maxX - 0.06);
        adjZ = THREE.MathUtils.clamp(cc.offsetZ, well.minZ + 0.06, well.maxZ - 0.06);
      }
      if (warBurnSkipNotYetDealt) {
        continue;
      }

      // Camera-facing easel tilt on face-up table cards (14.5 deg on short Landscape to defeat grazing foreshortening,
      // 10 deg on Portrait/Desktop, flattening smoothly in overhead Table-Cam!)
      const isShortLandscapeCenter =
        !isPortraitCenter && this.viewportHeight <= 500 && this.viewportWidth > this.viewportHeight;
      const opticalLiftCenterX = THREE.MathUtils.lerp(
        THREE.MathUtils.degToRad(isShortLandscapeCenter ? 14.5 : 10),
        0.02,
        this.tableCamFlatten01,
      );
      const isCenterLastTrickSplay =
        (this.splayedStackId === 'last_trick' || this.splayedStackId === 'elbow_last_trick') &&
        state.centerCards.length > 1;
      if (isCenterLastTrickSplay) {
        const splayCentered = ccIdx - (state.centerCards.length - 1) * 0.5;
        adjX += splayCentered * 0.028;
        adjZ += Math.abs(splayCentered) * 0.008;
      }
      const defaultCenterTiltX = cc.faceUp
        ? state.gameId === 'classic_war' && state.centerCards.length <= 2
          ? THREE.MathUtils.lerp(THREE.MathUtils.degToRad(8.5), 0.03, this.tableCamFlatten01)
          : opticalLiftCenterX
        : 0;
      const effTiltX = cc.tiltX ?? defaultCenterTiltX;
      const tiltLiftCenterY =
        effTiltX > 0 ? Math.sin(effTiltX) * CARD_HEIGHT_M * centerScale * 0.50 : 0;
      const shake = this.sampleRejectShake(now, cc.id, cc.card.id, cc.clickActionId);
      const warApexElevY =
        state.gameId === 'classic_war' && state.centerCards.length > 2
          ? warCustomElevY
          : state.gameId === 'hearts'
            ? warCustomElevY + (cc.faceUp && cc.card.suit === 'spades' && cc.card.rank === 12 ? 0.0038 : 0)
            : 0;
      // Stage 7 [BUG-GFX-06]: Enforce >= 2.6mm (>2.2mm thickness) War clash card separation while respecting warApexElevY ceiling (y <= 0.0576m)!
      const warStaticSepY =
        state.gameId === 'classic_war'
          ? state.centerCards.length <= 4
            ? ccIdx * 0.0028
            : Math.min(0.014, ccIdx * 0.0024)
          : 0;
      const pos = new THREE.Vector3(
        adjX + (shake ? shake.normWave * 0.012 : 0),
        BASE_CARD_Y + tiltLiftCenterY + Math.max(cc.offsetY ?? 0, warStaticSepY) + warApexElevY + (isCenterLastTrickSplay ? 0.006 : 0),
        adjZ,
      );
      if (ccIdx === state.centerCards.length - 1) {
        this.lastDiscardTopWorldPos.copy(pos);
      }
      const cacheRecord = {
        card: cc.card,
        worldPos: pos.clone(),
        rotY: cc.rotY ?? 0,
        faceUp: cc.faceUp,
      };
      if (this.recentTableCardCache.size > 128) {
        const oldestKey = this.recentTableCardCache.keys().next().value;
        if (oldestKey !== undefined) this.recentTableCardCache.delete(oldestKey);
      }
      this.recentTableCardCache.set(cc.id, cacheRecord);
      this.recentTableCardCache.set(cc.card.id, cacheRecord);
      this.recentCenterSnapshot.push({ id: cc.id, ...cacheRecord });

      if (cc.isClickable) {
        this.acquireProxy(
          new THREE.Vector3(pos.x, pos.y + 0.02, pos.z),
          new THREE.Euler(0, cc.rotY ?? 0, 0),
          [Math.max(0.11, 0.16 * centerScale), 0.05, Math.max(0.12, 0.20 * centerScale)],
          { kind: 'center_card', key: cc.clickActionId ?? cc.id },
        );
      }

      // Suppress ghost center card once swept away OR while its incoming flight is still airborne!
      if (
        this.sweptCenterIds.has(cc.id) ||
        this.sweptCenterIds.has(cc.card.id) ||
        suppressedCenterIds.has(cc.id) ||
        suppressedCenterIds.has(cc.card.id)
      ) {
        continue;
      }

      // Deterministic natural human card-toss yaw variation (+-3.4..5.6 deg) so felt landings never look like a robotic 0.00 deg grid!
      let tossHash = 2166136261;
      const tossKey = `${cc.card.id}:${ccIdx}`;
      for (let hi = 0; hi < tossKey.length; hi += 1) {
        tossHash ^= tossKey.charCodeAt(hi);
        tossHash = Math.imul(tossHash, 16777619);
      }
      const humanTossNorm = (((tossHash >>> 0) % 1000) / 999) * 2 - 1;
      const signedMin = humanTossNorm >= 0 ? 0.056 : -0.056;
      const humanLandingJitterRad = signedMin + humanTossNorm * 0.042;
      const rawCenterYaw = cc.rotY ?? 0;
      const organicYaw =
        Math.abs(rawCenterYaw) < 0.012 ? humanLandingJitterRad : rawCenterYaw + humanTossNorm * 0.024;
      const baseYaw =
        state.gameId === 'hearts'
          ? THREE.MathUtils.clamp(organicYaw, -0.050, 0.050)
          : organicYaw;
      const isDoubleDownCenter = Boolean(
        (cc as typeof cc & { isDoubleDownCard?: boolean }).isDoubleDownCard,
      );
      const effYaw =
        baseYaw +
        (isDoubleDownCenter ? Math.PI * 0.5 : 0) +
        (shake ? shake.normWave * 0.08 : 0);
      const euler = new THREE.Euler(
        effTiltX,
        effYaw,
        cc.faceUp ? 0 : Math.PI,
        'YXZ',
      );
      const uv = cc.faceUp ? getCardUvRect(cc.card) : backUv;
      const isDealerHolePeek =
        Boolean(this.pokerBlackjackState?.blackjackShoe?.dealerPeekingHoleCard) &&
        !cc.faceUp &&
        (cc.compass === 'north' || adjZ < -0.02);
      const rawCenterSqueeze = isDealerHolePeek
        ? 0.48 + 0.08 * Math.sin(now * 0.007)
        : (this.holeCardSqueezes.get(cc.card.id) ?? 0);
      if (isDealerHolePeek || (!cc.faceUp && rawCenterSqueeze > 0.01)) {
        pos.y += 0.0045;
      }
      const isWarPlayerPeel =
        state.gameId === 'classic_war' && !cc.faceUp && cc.compass !== 'north' && rawCenterSqueeze > 0.001;
      const centerSqueeze =
        !cc.faceUp && rawCenterSqueeze > 0.001
          ? isWarPlayerPeel
            ? Math.abs(rawCenterSqueeze)
            : -Math.abs(rawCenterSqueeze)
          : rawCenterSqueeze;
      const isKbFocused =
        this.keyboardFocusTarget?.kind === 'center_card' &&
        this.keyboardFocusTarget.key === (cc.clickActionId ?? cc.id);
      const isHeartsDramaCard = activeHeartsDramaIds.has(cc.card.id);
      const isWildEightDramaCard = activeWildEightId === cc.card.id;
      const isSpotlightCenterWinner = hasGlobalWinSpotlight && activeWinSpotlightSet.has(cc.card.id);
      const isSpotlightCenterDim = hasGlobalWinSpotlight && this.winningSpotlightDimOthers && !isSpotlightCenterWinner;
      const smCenter = sampleSlowMoHover(cc.card.id, pos.x, pos.z);
      const arrCenter = this.sampleRecentArrivalHighlight(cc.card.id, now);
      if (isSpotlightCenterWinner) {
        pos.y += 0.012 * globalSpotLiftEase;
        centerScale *= 1.0 + 0.04 * globalSpotLiftEase;
      } else if (arrCenter.active) {
        pos.y += arrCenter.liftY;
        centerScale *= 1.0 + 0.032 * arrCenter.env;
      }
      if (smCenter.active) {
        pos.y += smCenter.liftY;
        centerScale *= state.gameId === 'hearts' ? Math.min(1.04, smCenter.scaleMul) : smCenter.scaleMul;
        euler.x += smCenter.tiltAddX;
        euler.y += smCenter.yawAdd;
      }
      const isQueenOfSpadesLiveTrick = Boolean(
        state.gameId === 'hearts' && cc.faceUp && cc.card.suit === 'spades' && cc.card.rank === 12,
      );
      const qsEmberPulse = isQueenOfSpadesLiveTrick ? 0.78 + 0.22 * Math.sin(now * 0.0072) : 0;
      const glow: [number, number, number] = smCenter.active
        ? smCenter.glowAdd
        : shake
          ? [0.22 * shake.envelope, 0.03 * shake.envelope, 0.02 * shake.envelope]
          : isQueenOfSpadesLiveTrick
            ? [0.50 * qsEmberPulse, 0.055 * qsEmberPulse, 0.085 * qsEmberPulse]
            : isSpotlightCenterWinner
              ? [0.38, 0.28, 0.07]
              : isHeartsDramaCard
                ? [0.32, 0.06, 0.14]
                : isWildEightDramaCard || warChampGlowBoost
                  ? [0.28, 0.21, 0.05]
                  : arrCenter.active
                    ? arrCenter.glow
                    : isKbFocused || cc.highlight === 'winner' || cc.highlight === 'selected'
                      ? [0.25, 0.19, 0.05]
                      : cc.highlight === 'playable'
                        ? [0.12, 0.09, 0.02]
                        : [0, 0, 0];
      const centerTint = isSpotlightCenterDim ? spotlightDimTint : BRIGHT_LEGAL_TINT;
      pushTableCardShadow(pos.x, pos.z, effYaw, centerScale, 0.004 + tiltLiftCenterY * 0.55);
      if (cc.faceUp && handHiDpiUvs?.has(cc.card.id) && centerSqueeze <= 0.001) {
        pushHandCard(pos, euler, cc.card, glow, centerScale, centerTint, false, centerSqueeze);
      } else {
        pushTableCard(pos, euler, uv, glow, centerScale, centerTint, centerSqueeze);
      }
      if (isQueenOfSpadesLiveTrick || isSpotlightCenterWinner || isHeartsDramaCard || isWildEightDramaCard || warChampGlowBoost) {
        const frameHex = isQueenOfSpadesLiveTrick
          ? '#E0314B'
          : isSpotlightCenterWinner
            ? '#FFE066'
            : isHeartsDramaCard
              ? '#FF6B8A'
              : activeWarClashBeat?.kind === 'war_near_miss' && cc.card.id === activeWarClashWinId
                ? '#FF9654'
                : '#FFE27A';
        pushActiveCardFrame(
          pos,
          new THREE.Quaternion().setFromEuler(euler),
          centerScale,
          frameHex,
        );
      }
    }

    // 2B. Poker Community Cards (1.28x Portrait / 1.07x Desktop) + 3D Felt Showdown Theater (winningFiveCardIds +16mm gold lift,
    //     revealedRivalHoleCards, Live Best-5 subtle gold rim, interactive River Sweat peel, 1-Tap Rabbit Hunt!)
    //     & Blackjack North Dealer Cards (upward corner peek!) + Multi-Hand South Split Lanes (-90 deg Double-Down squeeze & active contrast!)
    const squeezeSpringDtSec =
      this.lastSqueezeSpringTickMs > 0
        ? Math.min(0.05, Math.max(0, (now - this.lastSqueezeSpringTickMs) / 1000))
        : 0;
    this.lastSqueezeSpringTickMs = now;
    this.squeezeSpringsSettling = false;
    this.activeMaxSqueeze01 = 0;

    if (
      this.rabbitHuntOverride &&
      now - this.rabbitHuntOverride.startMs >= this.rabbitHuntOverride.durationMs
    ) {
      this.rabbitHuntOverride = null;
    }

    if (this.pokerBlackjackState && this.pokerBlackjackState.mode !== 'inactive') {
      const pb = this.pokerBlackjackState;
      if (pb.mode === 'poker') {
        const winningFiveSet = new Set(pb.winningFiveCardIds ?? []);
        if (hasGlobalWinSpotlight) {
          for (const wid of activeWinSpotlightSet) winningFiveSet.add(wid);
        }
        const hasShowdownWinners = winningFiveSet.size > 0;
        const showdownLiftT = hasShowdownWinners
          ? this.pbShowdownLiftStartMs > 0
            ? THREE.MathUtils.clamp((now - this.pbShowdownLiftStartMs) / 180, 0, 1)
            : 1.0
          : 0.0;
        const showdownLiftEase = 1 - Math.pow(1 - showdownLiftT, 3);
        const liveBestSet = !hasShowdownWinners ? new Set(pb.liveBestFiveCardIds ?? []) : new Set<string>();
        const hasLiveBestFive = !hasShowdownWinners && liveBestSet.size >= 5;

        const commCards = (pb.communityCards ?? []).slice(0, 5);
        const activeRabbitCards =
          pb.rabbitHuntCards && pb.rabbitHuntCards.length > 0
            ? pb.rabbitHuntCards
            : (this.rabbitHuntOverride?.cards ?? []);
        const totalBoardCards = Math.min(
          5,
          commCards.length + activeRabbitCards.length + (pb.riverSweatCard && commCards.length < 5 ? 1 : 0),
        );

        if (commCards.length > 0) {
          commCards.forEach((commCard, ci) => {
            if (suppressedPbCardIds.has(commCard.id)) return;
            const slot = this.computeCommunitySlotPos(ci, totalBoardCards, isPortraitPokerView);
            const isWinnerCard = hasShowdownWinners && winningFiveSet.has(commCard.id);
            const isDimmedLoser = hasShowdownWinners && !isWinnerCard;
            const isLiveBest = !hasShowdownWinners && liveBestSet.has(commCard.id);
            const isLiveBestUnused = hasLiveBestFive && !isLiveBest;
            // Stage 11 (`step_147`): Community board cards NEVER inherit hole-card corner curl (`sqTarget = 0` unconditionally)!
            const sqTarget = 0;
            const sq = this.sampleCornerSqueezeSpring(commCard.id, sqTarget, squeezeSpringDtSec);
            this.activeMaxSqueeze01 = Math.max(this.activeMaxSqueeze01, sq);
            const smComm = sampleSlowMoHover(commCard.id, slot.pos.x, slot.pos.z);
            const arrComm = this.sampleRecentArrivalHighlight(commCard.id, now);
            const upgComm = !hasShowdownWinners ? this.sampleHandUpgradeWave(commCard.id, now) : { active: false, liftY: 0, scaleMul: 1, glow: [0, 0, 0] as [number, number, number] };
            // Stage 8 Showdown 5-Card Golden Pedestal + Stage 9 Best-5 Hand-Ignition Wave (`+7mm` warm-gold wave, `+0` draws!)
            const winPulse = isWinnerCard ? 0.84 + 0.16 * Math.sin(now * 0.0085 + ci * 0.55) : 1.0;
            const liftY =
              (isWinnerCard ? 0.020 * showdownLiftEase : isLiveBest ? 0.0035 : 0) +
              upgComm.liftY +
              smComm.liftY;
            const totalCommLiftY = liftY + (arrComm.active && !isWinnerCard ? arrComm.liftY * 0.72 : 0);
            const cardScale =
              (isWinnerCard
                ? slot.scale * (1 + 0.05 * showdownLiftEase)
                : arrComm.active
                  ? slot.scale * (1 + 0.022 * arrComm.env)
                  : slot.scale) *
              upgComm.scaleMul *
              smComm.scaleMul;
            const pos = new THREE.Vector3(slot.pos.x, slot.pos.y + totalCommLiftY, slot.pos.z);
            const euler = new THREE.Euler(slot.tiltX + smComm.tiltAddX, smComm.yawAdd, 0, 'YXZ');
            // Stage 7 [BUG-S7-CARD-02 + CARD-03]: Keep passive Flop/Turn/River cards pure crisp heirloom ivory;
            // fire unmistakable golden Best-5 Ignition rim on upgrades & golden Showdown pedestal rim on win!
            const baseGlow: [number, number, number] = isWinnerCard
              ? [0.38 * winPulse, 0.28 * winPulse, 0.07 * winPulse]
              : upgComm.active
                ? [
                    Math.max(isLiveBest ? 0.085 : 0, upgComm.glow[0]),
                    Math.max(isLiveBest ? 0.062 : 0, upgComm.glow[1]),
                    Math.max(isLiveBest ? 0.015 : 0, upgComm.glow[2]),
                  ]
                : isLiveBest
                  ? [0.085, 0.062, 0.015]
                  : [0, 0, 0];
            const glow: [number, number, number] = smComm.active
              ? [
                  Math.max(baseGlow[0], smComm.glowAdd[0]),
                  Math.max(baseGlow[1], smComm.glowAdd[1]),
                  Math.max(baseGlow[2], smComm.glowAdd[2]),
                ]
              : baseGlow;
            const tint = isDimmedLoser
              ? NON_WINNER_DIM_TINT
              : isLiveBestUnused
                ? LIVE_BEST_UNUSED_DIM_TINT
                : BRIGHT_LEGAL_TINT;
            pushTableCardShadow(
              pos.x + (smComm.active ? 0.008 : 0),
              pos.z + (smComm.active ? 0.010 : 0),
              smComm.yawAdd,
              cardScale,
              0.0045 + liftY * 0.95 + sq * 0.020,
            );
            pushHandCard(pos, euler, commCard, glow, cardScale, tint, false, sq);
            if (isWinnerCard || smComm.active) {
              const framePos = pos.clone().add(new THREE.Vector3(0, 0.0024, 0));
              pushActiveCardFrame(
                framePos,
                new THREE.Quaternion().setFromEuler(euler),
                cardScale * 1.018,
                '#FFE27A',
              );
            }
          });
        }

        // Interactive Macro 3D "Sweat the River" Card (curls universal Bottom-Right index upward on ALL 10 collector decks!)
        if (pb.riverSweatCard && !suppressedPbCardIds.has(pb.riverSweatCard.card.id)) {
          const rs = pb.riverSweatCard;
          const sweatIdx = Math.min(4, commCards.length);
          const slot = this.computeCommunitySlotPos(sweatIdx, Math.max(5, totalBoardCards), isPortraitPokerView);
          const sweatScale = rs.faceUp ? slot.scale : slot.scale * 1.06;
          const sqTarget = rs.faceUp ? 0 : THREE.MathUtils.clamp(rs.squeezeProgress, 0, 1);
          const sq = this.sampleCornerSqueezeSpring(rs.card.id, sqTarget, squeezeSpringDtSec);
          this.activeMaxSqueeze01 = Math.max(this.activeMaxSqueeze01, sq);
          const isPeeling = !rs.faceUp && sq > 0.01;
          const pos = new THREE.Vector3(
            slot.pos.x,
            BASE_CARD_Y + 0.0022 + (rs.faceUp ? Math.sin(slot.tiltX) * CARD_HEIGHT_M * sweatScale * 0.50 : isPeeling ? 0.0045 : 0),
            slot.pos.z,
          );
          const euler = new THREE.Euler(rs.faceUp ? slot.tiltX : (isPeeling ? 0.07 : 0), 0, rs.faceUp ? 0 : Math.PI, 'YXZ');
          pushTableCardShadow(pos.x, pos.z, 0, sweatScale, 0.006 + sq * 0.022);
          pushHandCard(
            pos,
            euler,
            rs.card,
            isPeeling ? [0.22, 0.17, 0.06] : [0.09, 0.068, 0.02],
            sweatScale,
            BRIGHT_LEGAL_TINT,
            !rs.faceUp,
            sq,
          );
        }

        // 1-Tap Rabbit Hunt un-dealt Turn/River ethereal silver-blue board cards!
        if (activeRabbitCards.length > 0 && commCards.length < 5) {
          activeRabbitCards.slice(0, 5 - commCards.length).forEach((rCard, ri) => {
            if (suppressedPbCardIds.has(rCard.id)) return;
            const slot = this.computeCommunitySlotPos(commCards.length + ri, totalBoardCards, isPortraitPokerView);
            const euler = new THREE.Euler(slot.tiltX, 0, 0, 'YXZ');
            pushTableCardShadow(slot.pos.x, slot.pos.z, 0, slot.scale, 0.0045);
            pushTableCard(slot.pos, euler, getCardUvRect(rCard), RABBIT_HUNT_GLOW, slot.scale, RABBIT_HUNT_TINT, 0);
          });
        }

        // 3D Felt Showdown Theater: Surviving 6-Max Rival Hole Cards flipped neatly in front of their seats!
        const hasRevealedRivals = Boolean(
          pb.revealedRivalHoleCards &&
            Object.values(pb.revealedRivalHoleCards).some((cards) => Boolean(cards && cards.length > 0)),
        );
        const isPokerShowdownPhase =
          hasShowdownWinners || hasRevealedRivals || state.phase === 'hand_over' || state.phase === 'match_over';
        if (pb.revealedRivalHoleCards) {
          // Stage 5 C3 (`Plate 13` + Auditor `[BUG-C2-01]` Gus 50% chopped Showdown card FIX):
          // Compact 0.66x Portrait Showdown cards with snug 0.048m spacing keep ALL revealed rival pairs 100% unclipped inside 448px!
          // Stage 13 [BUG-TESTER-13]: Scale Portrait Showdown rival hole cards >= 0.80x so revealed pairs match community board legibility!
          const rScale = isPortraitPokerView ? 0.80 : 0.82;
          const slotTable = isPortraitPokerView ? PORTRAIT_RIVAL_SHOWDOWN_FELT_SLOTS : RIVAL_SHOWDOWN_FELT_SLOTS;
          for (const [seatKey, cards] of Object.entries(pb.revealedRivalHoleCards) as Array<
            [PokerSeatKey, Array<Card & { faceUp?: boolean }> | undefined]
          >) {
            if (!cards || cards.length === 0) continue;
            const canon = normalizePokerSeatKey(seatKey);
            if (canon === 'south') continue;
            const slotDef = slotTable[canon];
            cards.slice(0, 2).forEach((rCard, ci) => {
              if (suppressedPbCardIds.has(rCard.id)) return;
              const isFaceUp = rCard.faceUp !== false;
              const isWinnerCard = hasShowdownWinners && winningFiveSet.has(rCard.id);
              const isDimmedLoser = hasShowdownWinners && !isWinnerCard;
              const liftY = isWinnerCard ? 0.022 * showdownLiftEase : 0;
              const effRScale = isWinnerCard ? rScale * (1 + 0.045 * showdownLiftEase) : rScale;
              const ox = (ci - 0.5) * (isPortraitPokerView ? 0.048 : 0.072);
              const rx = slotDef.x + ox;
              const rz = slotDef.z;
              const tiltX = isFaceUp ? 0.20 : 0;
              const tiltLift = isFaceUp ? Math.sin(tiltX) * CARD_HEIGHT_M * effRScale * 0.50 : 0;
              const pos = new THREE.Vector3(rx, BASE_CARD_Y + 0.008 + tiltLift + liftY + ci * 0.0014, rz);
              const euler = new THREE.Euler(tiltX, slotDef.yaw + (ci - 0.5) * -0.07, isFaceUp ? 0 : Math.PI, 'YXZ');
              const glow: [number, number, number] = isWinnerCard ? [0.38, 0.28, 0.07] : [0.06, 0.045, 0.014];
              const tint = isDimmedLoser ? NON_WINNER_DIM_TINT : BRIGHT_LEGAL_TINT;
              pushTableCardShadow(rx, rz, euler.y, effRScale, 0.004 + liftY * 0.95);
              pushTableCard(pos, euler, isFaceUp ? getCardUvRect(rCard) : backUv, glow, effRScale, tint, 0);
              if (isWinnerCard) {
                const framePos = pos.clone().add(new THREE.Vector3(0, 0.0022, 0));
                pushActiveCardFrame(framePos, new THREE.Quaternion().setFromEuler(euler), effRScale * 1.015, '#FFE066');
              }
            });
          }
        }

        if (pb.pokerHoleCards && pb.pokerHoleCards.length > 0) {
          const holeCards = pb.pokerHoleCards.slice(0, 2);
          // BUG-NS-CIRCLED-08 + Producer Note #3 FIX:
          // - Strict Portrait Showdown south clearance (`hz = 0.214m`, >= 13cm clear of Community Board!)
          // - Maximized Landscape card scale (`1.28x`) + lifted/zoomed Poker hole-card corner peel toward camera
          //   so BOTH rank & suit are unmistakably crisp under a thumb on 915x412 & 998x448!
          // - Subtle 0.085 resting bottom-left corner curl affordance on Hero's left hole card (`02b`/`04b`!)
          {
            // Stage 5 [BUG-S5-BASE-02 FIX]: When Flop/Turn/River cards are on the Portrait board, tuck Hero's resting hole cards
            // cleanly south (hz=0.168, scale=1.06) so there is >= 9.5cm pure felt separation below 9♦/4♣/2♣!
            const hasPortraitBoardNow = isPortraitPokerView && !isPokerShowdownPhase && commCards.length > 0;
            const baseHoleScale = isPortraitPokerView
              ? isPokerShowdownPhase
                ? 0.90
                : hasPortraitBoardNow
                  ? 1.06
                  : 1.12
              : 1.28;
            const holeTiltX = isPortraitPokerView && isPokerShowdownPhase ? 0.13 : 0.115;
            // Stage 8 Live Alpha Polish (`s8_01`/`s8_03`/`s8_08`): Keep snug 01b/02b overlap on face-down cards,
            // and widen Portrait spacing +12mm when hole cards are face-up so the right card NEVER slices the left card's bottom-right index!
            const anyHoleFaceUp = holeCards.some((hc) => hc.faceUp !== false);
            const spacing = isPortraitPokerView
              ? isPokerShowdownPhase
                ? anyHoleFaceUp ? 0.126 : 0.120
                : hasPortraitBoardNow
                  ? anyHoleFaceUp ? 0.130 : 0.118
                  : anyHoleFaceUp ? 0.134 : 0.122
              : DEFAULT_POKER_ANCHORS.holeCardSpacingM * 1.32;
            holeCards.forEach((holeCard, hi) => {
              if (suppressedPbCardIds.has(holeCard.id)) return;
              const centered = holeCards.length > 1 ? hi - (holeCards.length - 1) * 0.5 : 0;
              const isFaceUp = holeCard.faceUp !== false;
              const isWinnerCard = hasShowdownWinners && winningFiveSet.has(holeCard.id);
              const isDimmedLoser = hasShowdownWinners && !isWinnerCard;
              const isLiveBest = !hasShowdownWinners && liveBestSet.has(holeCard.id);
              const isLiveBestUnused = hasLiveBestFive && !isLiveBest;
              const shake = this.sampleRejectShake(now, holeCard.id);
              const sqTarget = this.holeCardSqueezes.get(holeCard.id) ?? pb.holeCardSqueeze?.[holeCard.id] ?? 0;
              const sqSmooth = this.sampleCornerSqueezeSpring(holeCard.id, sqTarget, squeezeSpringDtSec);
              this.activeMaxSqueeze01 = Math.max(this.activeMaxSqueeze01, sqSmooth);
              const sqAbs = Math.abs(sqSmooth);
              const isPeelingDown = !isFaceUp && sqAbs > 0.01;
              // Stage 8 #1 Priority: Early-ramping silky lifted Poker Hole-Card Corner Peek!
              // Natural light thumb drags (0.35..0.55) immediately lift, zoom & angle BOTH rank and suit cleanly toward camera!
              const peelEase = isPeelingDown ? THREE.MathUtils.smoothstep(sqAbs, 0.04, 0.42) : 0;
              const flipEase = isPeelingDown ? THREE.MathUtils.smoothstep(sqAbs, 0.08, 0.24) : 0;
              const peelZoomBoost = isPeelingDown
                ? 1.0 + peelEase * (isPortraitPokerView ? 0.36 : 0.56)
                : 1.0;
              const upgHole = !hasShowdownWinners
                ? this.sampleHandUpgradeWave(holeCard.id, now)
                : { active: false, liftY: 0, scaleMul: 1, glow: [0, 0, 0] as [number, number, number] };
              const winScaleBoost = isWinnerCard ? 1.0 + 0.055 * showdownLiftEase : 1.0;
              const holeScale = baseHoleScale * peelZoomBoost * winScaleBoost * upgHole.scaleMul;
              const holeTiltLift = Math.sin(holeTiltX) * CARD_HEIGHT_M * holeScale * 0.50;
              const hx =
                centered * spacing * (isPeelingDown ? 1.0 + peelEase * (isPortraitPokerView ? 0.16 : 0.28) : 1.0) +
                (shake ? shake.normWave * 0.012 : 0);
              const hz =
                (isPortraitPokerView
                  ? isPokerShowdownPhase
                    ? 0.242
                    : hasPortraitBoardNow
                      ? 0.168
                      : 0.104
                  : this.viewportHeight < 520
                    ? 0.172
                    : 0.192) +
                (isPeelingDown ? peelEase * (isPortraitPokerView ? 0.030 : 0.044) : 0) +
                Math.abs(centered) * 0.004 -
                (shake ? Math.abs(shake.normWave) * 0.018 : 0);
              const liftY =
                (isWinnerCard ? 0.022 * showdownLiftEase : isLiveBest ? 0.0035 : 0) +
                upgHole.liftY;
              const peelLiftY = isPeelingDown ? peelEase * (isPortraitPokerView ? 0.076 : 0.112) : 0;
              const hy =
                BASE_CARD_Y +
                0.0020 +
                (isFaceUp ? holeTiltLift : 0) +
                peelLiftY +
                liftY +
                hi * 0.0016;
              const yaw = isPeelingDown ? centered * 0.055 : -centered * 0.145;
              // Stage 4 Candidate #2 Smooth Tactile 0.135 Resting Bottom-Left Ivory Corner Lift (kills crumpled-notch silhouette under steep Overhead!)
              const restingCueCurl = !isFaceUp && !isPeelingDown && hi === 0 && !isPokerShowdownPhase ? 0.135 : 0;
              const activeCurl = Math.min(0.46, sqAbs * 1.45);
              const sq = isPeelingDown ? THREE.MathUtils.lerp(activeCurl, 0.06, flipEase) : restingCueCurl;
              const pos = new THREE.Vector3(hx, hy, hz);
              const overheadFlatten = THREE.MathUtils.clamp(this.tableCamFlatten01, 0, 1);
              const seatedPeelPitch = 0.16 + peelEase * (isPortraitPokerView ? 0.58 : 0.66);
              const overheadPeelPitch = 0.12 + peelEase * 0.28;
              const peelPitchX = isPeelingDown
                ? THREE.MathUtils.lerp(seatedPeelPitch, overheadPeelPitch, overheadFlatten)
                : 0;
              const peelRotZ = isFaceUp ? 0 : Math.PI * (1 - flipEase);
              const euler = new THREE.Euler(isFaceUp ? holeTiltX : peelPitchX, yaw, peelRotZ, 'YXZ');
              const holeWinPulse = isWinnerCard ? 0.85 + 0.15 * Math.sin(now * 0.0085 + hi * 0.7) : 1.0;
              const glow: [number, number, number] = isWinnerCard
                ? [0.42 * holeWinPulse, 0.31 * holeWinPulse, 0.08 * holeWinPulse]
                : isPeelingDown
                  ? [0.26 * peelEase + 0.06, 0.20 * peelEase + 0.04, 0.075 * peelEase + 0.015]
                  : upgHole.active
                    ? [
                        Math.max(0.15, upgHole.glow[0]),
                        Math.max(0.11, upgHole.glow[1]),
                        Math.max(0.028, upgHole.glow[2]),
                      ]
                    : isLiveBest
                      ? [0.15, 0.11, 0.028]
                      : [0.075, 0.056, 0.016];
              const tint = isDimmedLoser
                ? NON_WINNER_DIM_TINT
                : isLiveBestUnused
                  ? LIVE_BEST_UNUSED_DIM_TINT
                  : BRIGHT_LEGAL_TINT;
              if (!isPeelingDown || flipEase < 0.22) {
                const isRestingCurlCard = !isPeelingDown && restingCueCurl > 0.05;
                const shadScale = holeScale * (isPeelingDown ? 1.0 - flipEase * 0.45 : isRestingCurlCard ? 0.92 : 1.0);
                // BUG-P2-G2-03 FIX: Pull curled left hole card's soft shadow slightly +right/-north away from the lifted bottom-left corner!
                pushTableCardShadow(
                  hx + (isRestingCurlCard ? 0.010 : 0),
                  hz - (isRestingCurlCard ? 0.008 : 0),
                  yaw,
                  shadScale,
                  0.0040 + holeTiltLift * 0.35 + liftY * 0.55,
                  true,
                );
              }
              if (isPeelingDown && flipEase >= 0.22) {
                pushHandCard(pos, euler, holeCard, glow, holeScale, tint, false, sq);
              } else {
                pushTableCard(
                  pos,
                  euler,
                  getCardUvRect(holeCard),
                  glow,
                  holeScale,
                  tint,
                  sq,
                );
              }
              if (isWinnerCard) {
                pushActiveCardFrame(
                  pos.clone().add(new THREE.Vector3(0, 0.0022, 0)),
                  new THREE.Quaternion().setFromEuler(euler),
                  holeScale * 1.02,
                  '#FFE27A',
                );
              }
            });
          }
        }
      }

      if (pb.mode === 'blackjack') {
        // Stage 13 [PROPOSAL-TESTER-02]: Zero-draw-call 3.5mm contact AO footprints beneath Blackjack Deal Shoe & Discard Tray via handShadowMesh (keeps Pullman BJ <= 20 draws!)
        pushTableCardShadow(0.246, -0.192, -0.16, 1.04, 0.016);
        pushTableCardShadow(-0.246, -0.192, 0.16, 0.98, 0.016);
        if (pb.blackjackDealerCards && pb.blackjackDealerCards.length > 0) {
          const dealerCards = pb.blackjackDealerCards.slice(0, 8);
          dealerCards.forEach((entry, di) => {
            if (suppressedPbCardIds.has(entry.card.id) || this.sweptBjCardIds.has(entry.card.id)) return;
            const slot = this.computeBlackjackDealerCardPos(di, dealerCards.length, entry.faceUp);
            const isHolePeek =
              !entry.faceUp && Boolean(pb.blackjackShoe?.dealerPeekingHoleCard);
            const rawSqTarget = isHolePeek
              ? 0.48 + 0.08 * Math.sin(now * 0.007)
              : (this.holeCardSqueezes.get(entry.card.id) ?? pb.holeCardSqueeze?.[entry.card.id] ?? 0);
            const rawSq = this.sampleCornerSqueezeSpring(entry.card.id, rawSqTarget, squeezeSpringDtSec);
            const isPeeking = isHolePeek || rawSq > 0.01;
            const isBjDealerWin = hasGlobalWinSpotlight && entry.faceUp && activeWinSpotlightSet.has(entry.card.id);
            const isBjDealerDim = hasGlobalWinSpotlight && this.winningSpotlightDimOthers && !isBjDealerWin;
            const smBj = sampleSlowMoHover(entry.card.id, slot.pos.x, slot.pos.z);
            const dy = slot.pos.y + (isPeeking ? 0.0045 : 0) + (isBjDealerWin ? 0.010 * globalSpotLiftEase : 0) + smBj.liftY;
            const sq = !entry.faceUp && rawSq > 0.001 ? -Math.abs(rawSq) : rawSq;
            const arrBj = entry.faceUp ? this.sampleRecentArrivalHighlight(entry.card.id, now) : { active: false, env: 0, liftY: 0, colorHex: '#FFE066', glow: [0, 0, 0] as [number, number, number] };
            const pos = new THREE.Vector3(slot.pos.x, dy + (arrBj.active ? arrBj.liftY * 0.65 : 0), slot.pos.z);
            const euler = new THREE.Euler(slot.tiltX + smBj.tiltAddX, smBj.yawAdd, entry.faceUp ? 0 : Math.PI, 'YXZ');
            const bjScale = slot.scale * (isBjDealerWin ? 1.03 : arrBj.active ? 1.0 + 0.025 * arrBj.env : 1.0) * smBj.scaleMul;
            pushTableCardShadow(
              pos.x + (smBj.active ? 0.008 : 0),
              pos.z + (smBj.active ? 0.010 : 0),
              smBj.yawAdd,
              bjScale,
              0.004 + di * 0.001 + Math.abs(sq) * 0.016 + smBj.liftY,
            );
            const bjGlow: [number, number, number] = smBj.active
              ? smBj.glowAdd
              : isBjDealerWin
                ? [0.36, 0.26, 0.06]
                : arrBj.active
                  ? arrBj.glow
                  : isHolePeek
                    ? [0.14, 0.10, 0.024]
                    : [0.04, 0.03, 0.008];
            pushHandCard(
              pos,
              euler,
              entry.card,
              bjGlow,
              bjScale,
              isBjDealerDim ? spotlightDimTint : BRIGHT_LEGAL_TINT,
              !entry.faceUp,
              sq,
            );
            if (isBjDealerWin || smBj.active || arrBj.active) {
              pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), bjScale, isBjDealerWin || smBj.active ? '#FFE066' : arrBj.colorHex);
            }
          });
        }

        if (pb.blackjackSplitHands && pb.blackjackSplitHands.length > 0) {
          const splitHands = pb.blackjackSplitHands.slice(0, 4);
          const isPortraitBj =
            (camera ? camera.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) < 0.85;
          const hasMultiSplit = splitHands.length >= 2;
          splitHands.forEach((hand, hIdx) => {
            const isActiveHand = Boolean(hand.isActive);
            const activeLiftY = hasMultiSplit && isActiveHand ? 0.0035 : 0;
            const handGlow: [number, number, number] = isActiveHand
              ? hasMultiSplit
                ? [0.24, 0.18, 0.05]
                : [0.16, 0.12, 0.03]
              : [0, 0, 0];
            const handTint = hasMultiSplit && !isActiveHand ? INACTIVE_SPLIT_DIM_TINT : BRIGHT_LEGAL_TINT;
            hand.cards.forEach((card, ci) => {
              if (suppressedPbCardIds.has(card.id) || this.sweptBjCardIds.has(card.id)) return;
              const isDoubleDown =
                Boolean(hand.doubleDownCardId && hand.doubleDownCardId === card.id) ||
                Boolean((card as Card & { isDoubleDownCard?: boolean }).isDoubleDownCard);
              const doubleSqueezeSpec =
                isDoubleDown &&
                pb.blackjackDoubleSqueeze &&
                pb.blackjackDoubleSqueeze.cardId === card.id &&
                pb.blackjackDoubleSqueeze.progress01 < 0.99
                  ? pb.blackjackDoubleSqueeze
                  : null;
              const isFaceDownDouble = Boolean(doubleSqueezeSpec);
              const slot = this.computeBlackjackSplitCardPos(
                hand.handIndex ?? hIdx,
                splitHands.length,
                ci,
                hand.cards.length,
                isDoubleDown,
                isPortraitBj,
              );
              const sqTarget = doubleSqueezeSpec
                ? THREE.MathUtils.clamp(doubleSqueezeSpec.progress01, 0, 1)
                : (this.holeCardSqueezes.get(card.id) ?? pb.holeCardSqueeze?.[card.id] ?? 0);
              const sq = this.sampleCornerSqueezeSpring(card.id, sqTarget, squeezeSpringDtSec);
              this.activeMaxSqueeze01 = Math.max(this.activeMaxSqueeze01, sq);
              // Stage 10 Tactile Double-Down Corner Peel (matching Stage 8 Poker lifted peel):
              // Lifts & enlarges the sideways face-down Double card toward the camera with warm golden edge rim!
              const doublePeelEase = isFaceDownDouble ? THREE.MathUtils.smoothstep(sq, 0.04, 0.42) : 0;
              const isBjHeroWin = hasGlobalWinSpotlight && !isFaceDownDouble && activeWinSpotlightSet.has(card.id);
              const isBjHeroDim = hasGlobalWinSpotlight && this.winningSpotlightDimOthers && !isBjHeroWin;
              const bjWinLift = isBjHeroWin ? 0.010 * globalSpotLiftEase : 0;
              const bjEffScale =
                slot.scale *
                (isBjHeroWin ? 1.035 : 1.0) *
                (1.0 + doublePeelEase * (isPortraitBj ? 0.26 : 0.34));
              const pos = new THREE.Vector3(
                slot.pos.x,
                slot.pos.y + activeLiftY + bjWinLift + doublePeelEase * 0.052 + (isFaceDownDouble && sq > 0.01 ? 0.0042 : 0),
                slot.pos.z,
              );
              const euler = new THREE.Euler(
                isFaceDownDouble ? (doublePeelEase > 0.01 ? 0.08 + doublePeelEase * 0.24 : sq > 0.01 ? 0.06 : 0) : 0.055,
                slot.yaw,
                isFaceDownDouble ? Math.PI : 0,
                'YXZ',
              );
              pushTableCardShadow(pos.x, pos.z, slot.yaw, bjEffScale, 0.004 + ci * 0.001 + activeLiftY + bjWinLift + sq * 0.020 + doublePeelEase * 0.032);
              pushHandCard(
                pos,
                euler,
                card,
                isBjHeroWin
                  ? [0.38, 0.28, 0.07]
                  : isFaceDownDouble && sq > 0.01
                    ? [0.34 * Math.max(0.65, doublePeelEase), 0.25 * Math.max(0.65, doublePeelEase), 0.07 * Math.max(0.65, doublePeelEase)]
                    : handGlow,
                bjEffScale,
                isBjHeroDim ? spotlightDimTint : handTint,
                isFaceDownDouble,
                sq,
              );
              if (isBjHeroWin || doublePeelEase > 0.18) {
                pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), bjEffScale * 1.015, '#FFE27A');
              }
            });
          });
        }

        // Stage 3 (#3) Render West/East Blackjack Tablemate Face-Up Felt Cards beside their chip wagers!
        // Reads `pb.blackjackTablemateHands` directly (and falls back to `state.blackjackBroadcastSnapshot?.tablemates` if bridged).
        const resolvedTablemates: Array<{
          compass: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far';
          cards: Array<Card & { faceUp?: boolean }>;
          isActive?: boolean;
        }> = [];
        if (pb.blackjackTablemateHands && pb.blackjackTablemateHands.length > 0) {
          for (const tm of pb.blackjackTablemateHands.slice(0, 4)) {
            if (tm.cards && tm.cards.length > 0) {
              resolvedTablemates.push(tm);
            }
          }
        } else if (state.blackjackBroadcastSnapshot?.tablemates?.length) {
          for (const tm of state.blackjackBroadcastSnapshot.tablemates.slice(0, 4)) {
            const tmCards = (tm as { cards?: Card[]; hand?: Card[] }).cards ?? (tm as { hand?: Card[] }).hand;
            if (tmCards && tmCards.length > 0) {
              const rawComp = (tm as { compass?: string; seatCompass?: string }).compass ?? (tm as { seatCompass?: string }).seatCompass ?? 'west';
              const safeComp: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far' =
                rawComp === 'east' || rawComp === 'east_near' || rawComp === 'east_far'
                  ? rawComp
                  : rawComp === 'west_near' || rawComp === 'west_far'
                    ? rawComp
                    : 'west';
              resolvedTablemates.push({
                compass: safeComp,
                cards: tmCards,
                isActive: Boolean((tm as { isActive?: boolean }).isActive),
              });
            }
          }
        } else if ((state.blackjackHud as { seatSnapshots?: Array<{ isHuman?: boolean; compass?: string; seatCompass?: string; cards?: Card[]; isActive?: boolean }> } | null | undefined)?.seatSnapshots?.length) {
          // Stage 13 [BUG-TESTER-09]: Fallback to blackjackHud.seatSnapshots so [Classic/Table] 4P Blackjack always renders AI tablemate cards on felt!
          const snaps = (state.blackjackHud as { seatSnapshots: Array<{ isHuman?: boolean; compass?: string; seatCompass?: string; cards?: Card[]; isActive?: boolean }> }).seatSnapshots;
          for (const tm of snaps.filter((s) => !s.isHuman).slice(0, 4)) {
            if (tm.cards && tm.cards.length > 0) {
              const rawComp = tm.compass ?? tm.seatCompass ?? 'west';
              const safeComp: 'west' | 'east' | 'west_near' | 'east_near' | 'west_far' | 'east_far' =
                rawComp === 'east' || rawComp === 'east_near' || rawComp === 'east_far'
                  ? rawComp
                  : rawComp === 'west_near' || rawComp === 'west_far'
                    ? rawComp
                    : 'west';
              resolvedTablemates.push({
                compass: safeComp,
                cards: tm.cards,
                isActive: Boolean(tm.isActive),
              });
            }
          }
        }
        if (resolvedTablemates.length > 0) {
          const isPortraitBjTm =
            (camera ? camera.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) < 0.85;
          // Stage 10 `[S10-ALPHA-GFX-01]` Hard Side-Seat Deduper: if two tablemates ever both report 'west'/'west_near'
          // (or both 'east'/'east_near'), auto-assign distinct far vs near slots so two tablemates NEVER stack!
          const usedTmSlots = new Set<string>();
          const dedupedTablemates = resolvedTablemates.map((tm) => {
            const isWestSide = tm.compass === 'west' || tm.compass === 'west_near' || tm.compass === 'west_far';
            let slotComp: 'west_far' | 'west_near' | 'east_far' | 'east_near' =
              tm.compass === 'west_far'
                ? 'west_far'
                : tm.compass === 'east_far'
                  ? 'east_far'
                  : isWestSide
                    ? 'west_near'
                    : 'east_near';
            if (usedTmSlots.has(slotComp)) {
              slotComp = isWestSide
                ? (slotComp === 'west_far' ? 'west_near' : 'west_far')
                : (slotComp === 'east_far' ? 'east_near' : 'east_far');
            }
            usedTmSlots.add(slotComp);
            return { ...tm, compass: slotComp };
          });
          dedupedTablemates.forEach((tm) => {
            // Stage 10 Auditor `[S10-BJ-03]` (Blackjack 2P Surrender): dim & turn surrendered tablemate cards face-down
            // so a surrendered seat (`HECTOR SURRENDERS`) reads unmistakably mucked/out on the emerald felt!
            const tmCompStr: string = tm.compass;
            const matchingRival =
              state.rivals.find(
                (r) => String(r.seatCompass ?? '') === tmCompStr || String(r.compass ?? '') === tmCompStr,
              ) ??
              state.rivals.find(
                (r) =>
                  (tmCompStr.startsWith('west') &&
                    (String(r.seatCompass ?? '').startsWith('west') || String(r.compass ?? '').startsWith('west'))) ||
                  (tmCompStr.startsWith('east') &&
                    (String(r.seatCompass ?? '').startsWith('east') || String(r.compass ?? '').startsWith('east'))),
              );
            const tmExt = tm as typeof tm & { isSurrendered?: boolean; outcome?: string; status?: string };
            const rivalExt = matchingRival as (typeof matchingRival & { statusTag?: string; actionBadge?: string }) | undefined;
            const isSurrenderedTm = Boolean(
              tmExt.isSurrendered ||
                /surrender/i.test(tmExt.outcome ?? '') ||
                /surrender/i.test(tmExt.status ?? '') ||
                matchingRival?.isFolded ||
                /surrender/i.test(rivalExt?.statusTag ?? '') ||
                /surrender/i.test(rivalExt?.actionBadge ?? ''),
            );
            const tmGlow: [number, number, number] = isSurrenderedTm
              ? [0, 0, 0]
              : tm.isActive
                ? [0.16, 0.12, 0.03]
                : [0.02, 0.02, 0.01];
            const tmTint = isSurrenderedTm ? NON_WINNER_DIM_TINT : BRIGHT_LEGAL_TINT;
            tm.cards.forEach((card, ci) => {
              if (suppressedPbCardIds.has(card.id) || this.sweptBjCardIds.has(card.id)) return;
              const slot = this.computeBlackjackTablemateCardPos(
                tm.compass,
                ci,
                tm.cards.length,
                isPortraitBjTm,
                dedupedTablemates.length === 1,
              );
              const faceUp = !isSurrenderedTm && card.faceUp !== false;
              const euler = new THREE.Euler(faceUp ? 0.05 : 0, slot.yaw, faceUp ? 0 : Math.PI, 'YXZ');
              pushTableCardShadow(slot.pos.x, slot.pos.z, slot.yaw, slot.scale, 0.004 + ci * 0.001);
              pushTableCard(
                slot.pos,
                euler,
                faceUp ? getCardUvRect(card) : backUv,
                tmGlow,
                slot.scale,
                tmTint,
                0,
              );
            });
          });
        }
      }
    }

    // 3. Special 3D Game Props (Frameless DOM 4-Point Radial Diamond Compass exclusively handles wild-suit selection;
    //    do NOT emit invisible 3D wild_suit proxy boxes that collide with Stock/center raycasts!)
    if (this.compassGroup) {
      this.compassGroup.visible = false;
    }

    if (this.envelopeGroup) {
      this.envelopeGroup.visible = false;
    }

    // 3B. Stage 11 Round 2: Sculpted 3D Flipping 4-Color Antique-Brass & Jewel-Enamel Crazy Eights Suit Medallion (+0 draws!)
    //     Aligned cleanly outboard beside Discard; physically flips 360 deg w/ warm glint whenever active suit changes!
    const activeCrazySuit =
      this.crazyEightsWildSuit ??
      (state as TableSceneVisualState & { crazyEightsHud?: { activeSuit?: Card['suit'] | null } }).crazyEightsHud?.activeSuit ??
      null;
    if (state.gameId !== 'crazy_eights') {
      this.wildCoinFlipAnim = null;
      this.lastTrackedCrazySuit = null;
      this.wildSuitFlipGlintUniform.value = 0.0;
    } else if (activeCrazySuit) {
      if (this.lastTrackedCrazySuit !== null && this.lastTrackedCrazySuit !== activeCrazySuit) {
        this.wildCoinFlipAnim = {
          startMs: now,
          durationMs: 560,
          fromSuit: this.lastTrackedCrazySuit,
          toSuit: activeCrazySuit,
        };
      }
      this.lastTrackedCrazySuit = activeCrazySuit;
    }
    if (
      state.gameId === 'crazy_eights' &&
      activeCrazySuit &&
      state.phase !== 'choosing_wild_suit' &&
      state.phase !== 'hand_over' &&
      state.phase !== 'match_over' &&
      !suppressClassicTablePiles
    ) {
      let displayedSuit: Card['suit'] = activeCrazySuit;
      let coinLiftY = 0;
      let coinScaleMul = 1.0;
      let coinEuler: THREE.Euler | undefined;
      if (this.wildCoinFlipAnim) {
        const fp = (now - this.wildCoinFlipAnim.startMs) / this.wildCoinFlipAnim.durationMs;
        if (fp >= 1.0) {
          this.wildCoinFlipAnim = null;
          this.wildSuitFlipGlintUniform.value = 0.0;
        } else {
          const pClamped = THREE.MathUtils.clamp(fp, 0, 1);
          // Swap face seamlessly at edge-on 90-deg apex (p=0.25) so player sees the coin physically flip into the new suit!
          displayedSuit = pClamped < 0.25 ? this.wildCoinFlipAnim.fromSuit : this.wildCoinFlipAnim.toSuit;
          const mainArc = pClamped < 0.84 ? Math.sin((pClamped / 0.84) * Math.PI) : 0;
          const settleHop = pClamped >= 0.84 ? Math.sin(((pClamped - 0.84) / 0.16) * Math.PI) * 0.0055 : 0;
          coinLiftY = mainArc * 0.068 + settleHop;
          coinScaleMul = 1.0 + mainArc * 0.12;
          const rotX = pClamped < 0.84 ? (pClamped / 0.84) * Math.PI * 2.0 : 0;
          const rotZ = mainArc * 0.22;
          const rotY = Math.sin(pClamped * Math.PI * 2.0) * 0.16;
          coinEuler = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
          this.wildSuitFlipGlintUniform.value = Math.sin(pClamped * Math.PI);
        }
      } else {
        this.wildSuitFlipGlintUniform.value = 0.0;
      }
      const suitGlyph =
        displayedSuit === 'clubs'
          ? '♣'
          : displayedSuit === 'diamonds'
            ? '♦'
            : displayedSuit === 'hearts'
              ? '♥'
              : '♠';
      const suitColorHex =
        displayedSuit === 'clubs'
          ? this.fourColorSuits
            ? '#117E43'
            : '#15171F'
          : displayedSuit === 'diamonds'
            ? this.fourColorSuits
              ? '#1659C8'
              : '#BE1D2D'
            : displayedSuit === 'hearts'
              ? '#BE1D2D'
              : '#15171F';
      const wildAspect = this.viewportWidth / Math.max(1, this.viewportHeight);
      const isPortraitWild = wildAspect < 0.85;
      const isShortLandWild = wildAspect > 1.55 && this.viewportHeight < 520;
      pushWaxSeal(
        new THREE.Vector3(
          isPortraitWild ? 0.168 : isShortLandWild ? 0.194 : 0.204,
          BASE_CARD_Y + 0.006 + coinLiftY,
          isPortraitWild ? -0.122 : isShortLandWild ? (state.rivals.length >= 2 ? -0.068 : -0.172) : -0.036,
        ),
        suitGlyph,
        suitColorHex,
        (isPortraitWild ? 0.78 : isShortLandWild ? 0.88 : 0.96) * coinScaleMul,
        coinEuler,
      );
    }

    // 4. Compartment-Bounded Stepped-Shingle Pairs / Trios / Books & Classic War Piles
    const aspectStacks = this.viewportWidth / Math.max(1, this.viewportHeight);
    const isPortraitStacks = aspectStacks < 0.85;
    const isShortLandscape = this.viewportHeight < 520;
    this.lastTableStackPlacements = [];

    const faceDownWarStacks = suppressClassicTablePiles ? [] : state.tableStacks.filter((s) => !s.faceUp);
    const faceUpMeldStacks = suppressClassicTablePiles ? [] : state.tableStacks.filter((s) => s.faceUp);

    // 4A. Face-Down Classic War Draw & Spoils Piles (Bottom-vs-Top symmetry; Plate `16` flanking draw decks during War spoils showcase!)
    const isWarSpoilsCenterClear =
      state.gameId === 'classic_war' && (isWarFourthRevealActive || isWarSpoilsRevealFanActive);
    for (const st of faceDownWarStacks) {
      const isWarCpuDrawStack = st.id === 'war-draw-cpu';
      const isWarWonPileEarly = st.id === 'war-spoils-human' || st.id === 'war-spoils-cpu';
      // Stage 5 C3 (`Plate 16` + Gameplay `s5c2_03` + Exec Driver `07_war` + Auditor `c2_10` FIX):
      // During War 4th-Card / Spoils Showcase, clear secondary won-piles out of the lower spoils zone and park
      // Hero's & Rival's draw decks neatly on the Left/Right flanks (±0.192, -0.082) exactly like Plate 16!
      if (isWarSpoilsCenterClear && isWarWonPileEarly) {
        continue;
      }
      let sx: number;
      let sz: number;
      let effScale: number;
      if (st.id === 'war-spoils-human') {
        // Stage 12 [S12-WAR-04 / S12A-GFX-SELF-01]: Keep Tactical War WON stack north & outboard clear of 3 reserve cards,
        // while Regular Classic War (1 face-down hand card) sits cleanly at South z=0.215 Portrait / 0.152 Short Landscape!
        const isThreeCardWarSpoils =
          state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown);
        sx = isThreeCardWarSpoils
          ? isPortraitStacks
            ? 0.156
            : 0.228
          : isShortLandscape
            ? 0.144
            : isPortraitStacks
              ? 0.136
              : 0.140;
        sz = isThreeCardWarSpoils ? -0.018 : isShortLandscape ? 0.152 : 0.215;
        effScale = isThreeCardWarSpoils ? 0.66 : isShortLandscape ? 0.74 : 0.78;
      } else if (isWarCpuDrawStack) {
        // Stage 12 [S12-P0-GFX-03 / Broadcast p0_06b]: Park CPU Draw Deck up in north-right corner during War spoils showcase -> 0px spoils overlap!
        sx = isWarSpoilsCenterClear
          ? isPortraitStacks
            ? 0.158
            : 0.228
          : isShortLandscape
            ? 0.146
            : isPortraitStacks
              ? 0.140
              : 0.142;
        sz = isWarSpoilsCenterClear
          ? isPortraitStacks
            ? -0.224
            : -0.196
          : -0.214;
        effScale = isWarSpoilsCenterClear ? (isPortraitStacks ? 0.58 : 0.68) : isShortLandscape ? 0.78 : 0.84;
      } else if (st.id === 'war-spoils-cpu') {
        // RIVAL'S won spoils sits cleanly in North-Left Bay clear of center clash & inside [-0.195..+0.195]
        sx = isShortLandscape ? -0.144 : isPortraitStacks ? -0.136 : -0.140;
        sz = -0.214;
        effScale = isShortLandscape ? 0.74 : 0.78;
      } else {
        const comp: SeatCompass =
          st.ownerCompass ?? (st.side === 'left' ? 'south' : 'north');
        const bay = TABLE_COMPARTMENT_BOUNDS.bays[comp];
        sx = (bay.minX + bay.maxX) * 0.5;
        sz = (bay.minZ + bay.maxZ) * 0.5;
        effScale = 0.80;
      }

      const isWarWonPile = st.id === 'war-spoils-human' || st.id === 'war-spoils-cpu';
      const rawWarPileCount = Math.max(1, Number(st.sealLabel) || st.cards.length);
      // Stage 12 [S12-P0-GFX-03]: Proportional 1..26-slice Classic War deck & won stack heights!
      const sliceCount =
        state.gameId === 'classic_war'
          ? Math.max(1, Math.min(isWarCpuDrawStack ? 26 : 20, Math.round(rawWarPileCount * 0.50)))
          : Math.min(rawWarPileCount, isWarCpuDrawStack ? 16 : isWarWonPile ? 14 : 8);
      const cardsToDraw = Array.from(
        { length: sliceCount },
        (_, i) => st.cards[i % Math.max(1, st.cards.length)],
      ).filter((c): c is Card => Boolean(c));

      const placedStackCards: Array<{
        worldPos: THREE.Vector3;
        worldQuat: THREE.Quaternion;
        cardScale: number;
      }> = [];

      cardsToDraw.forEach((_c, ci) => {
        const isTopSlice = ci === cardsToDraw.length - 1;
        const posY = BASE_CARD_Y + ci * (state.gameId === 'classic_war' ? 0.00110 : 0.00145);
        const pos = new THREE.Vector3(sx + (ci % 2) * 0.0005, posY, sz);
        // BUG-014: Distinct ~8 deg angled capture cant on Won/Capture Piles so players tell squared Draw Stack vs angled Won Pile in 0.1s!
        const wonPileCant = st.id === 'war-spoils-human' ? -0.14 : st.id === 'war-spoils-cpu' ? 0.14 : 0;
        const yaw = wonPileCant + ((ci % 3) - 1) * 0.008;
        const euler = new THREE.Euler(0, yaw, Math.PI);
        if (isWarCpuDrawStack && isTopSlice) {
          this.lastWarCpuDeckTopPos.copy(pos);
        }
        // BUG-017: Gap-free 2.95x paper-edge thickness on lower stack slices -> solid layered white/ivory paper deck walls!
        pushTableCard(pos, euler, backUv, [0, 0, 0], effScale, BRIGHT_LEGAL_TINT, 0, 0, 0, isTopSlice ? 1.0 : 2.95);
        placedStackCards.push({
          worldPos: pos.clone(),
          worldQuat: new THREE.Quaternion().setFromEuler(euler),
          cardScale: effScale,
        });
      });

      if (placedStackCards.length > 0) {
        pushTableCardShadow(sx, sz, 0, effScale, Math.min(0.026, cardsToDraw.length * 0.0016));
        this.lastTableStackPlacements.push({
          stackId: st.id,
          side: st.side,
          cards: placedStackCards,
        });
      }

      // Add a generous kind:'pond' raycast proxy onto YOUR war-spoils-human stack too so tapping anywhere on your War deck area ALWAYS flips!
      if (st.id === 'war-spoils-human' && state.gameId === 'classic_war' && state.pond.isClickable) {
        this.acquireProxy(
          new THREE.Vector3(sx, 0.025, sz),
          new THREE.Euler(0, 0, 0),
          [0.16, 0.08, 0.16],
          { kind: 'pond', key: 'pond', slotIndex: 0 },
        );
      }

      const isWarTieStakesHideSeals =
        state.gameId === 'classic_war' && state.centerCards.length > 2;
      if (st.sealLabel && !(state.gameId === 'classic_war' && (isWarSpoilsRevealFanActive || isWarFourthRevealActive || isWarTieStakesHideSeals))) {
        // BUG-014: Distinct 2-line DRAW vs WON embossed brass medallions tucked cleanly beside each War pile!
        const taggedSealLabel = isWarWonPile
          ? `WON\n${st.sealLabel}`
          : isWarCpuDrawStack
            ? `DRAW\n${st.sealLabel}`
            : st.sealLabel;
        const sealTint = isWarWonPile ? '#74480E' : (st.sealColor && st.sealColor !== '#9E1B22' ? st.sealColor : '#6E141C');
        // BUG-PLAY-09 FIX: Place North War DRAW & WON medallions cleanly in front of their own piles (x = +-0.145, z = -0.128 -> 29cm separation!)
        // so WON 2 NEVER Z-fights or stabs through DRAW 24 on Gus's side of the War table!
        const isSouthThreeCardWon =
          st.id === 'war-spoils-human' &&
          state.gameId === 'classic_war' &&
          (state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown));
        const isNorthWarPile = st.id === 'war-draw-cpu' || st.id === 'war-spoils-cpu';
        const isThreeCardNorthWon =
          st.id === 'war-spoils-cpu' &&
          state.gameId === 'classic_war' &&
          (state.humanHand.length >= 2 || state.humanHand.some((h) => !h.faceDown));
        const sealPos = isSouthThreeCardWon
          ? new THREE.Vector3(sx, BASE_CARD_Y + 0.0082, sz - 0.088)
          : isThreeCardNorthWon
            // Stage 12 Critic #3: In Tactical War, shift Hank's WON coin cleanly north-inboard so it stays >16cm clear of Hero's DRAW coin!
            ? new THREE.Vector3(sx + 0.096, BASE_CARD_Y + 0.0088, sz + 0.068)
          : st.id === 'war-draw-cpu'
            // Stage 7 [GFX-BUG-21B]: Clear CPU DRAW medallion cleanly left & north of K♦ War burn/clash cards onto open wood!
            ? new THREE.Vector3(sx - 0.148, BASE_CARD_Y + 0.0088, sz - 0.032)
            : isNorthWarPile
              // Stage 7 [BUG-GFX-06]: Clear WON brass medallion cleanly past the canted card footprint (+0.122m vs 0.072m card edge + 0.044m puck radius)
              ? new THREE.Vector3(sx, BASE_CARD_Y + 0.0088, sz + 0.122)
              : isShortLandscape
                ? new THREE.Vector3(sx - 0.102, BASE_CARD_Y + 0.0088, sz - 0.034)
                : new THREE.Vector3(sx, BASE_CARD_Y + 0.0088, sz - 0.122);
        pushWaxSeal(sealPos, taggedSealLabel, sealTint, isSouthThreeCardWon ? 0.74 : isShortLandscape ? 0.78 : 0.82);
      }
    }

    // 4A-2. Tactile Won-Pile -> Draw-Stack Refill Glide Burst when a Classic War player recycles their Won Pile into an empty Draw Stack!
    if (this.warRefillGlideAnims.length > 0) {
      this.warRefillGlideAnims = this.warRefillGlideAnims.filter(
        (anim) => now - anim.startMs < anim.durationMs,
      );
      for (const anim of this.warRefillGlideAnims) {
        const rfAge = now - anim.startMs;
        const isSouthRf = anim.side === 'south';
        const srcX = isSouthRf ? 0.132 : -0.132;
        const dstX = isSouthRf ? -0.132 : 0.132;
        const rfZ = isSouthRf ? 0.214 : -0.214;
        for (let ri = 0; ri < 5; ri += 1) {
          const tLocal = THREE.MathUtils.clamp((rfAge - ri * 28) / (anim.durationMs - 112), 0, 1);
          const ease = 1 - Math.pow(1 - tLocal, 3);
          const rx = THREE.MathUtils.lerp(srcX, dstX, ease);
          const ry = BASE_CARD_Y + 0.008 + ri * 0.0018 + Math.sin(tLocal * Math.PI) * 0.036;
          const rz = rfZ + Math.sin(tLocal * Math.PI) * (isSouthRf ? -0.022 : 0.022);
          pushTableCard(
            new THREE.Vector3(rx, ry, rz),
            new THREE.Euler(0, (1 - ease) * (isSouthRf ? -0.14 : 0.14), Math.PI),
            backUv,
            [0.08, 0.06, 0.02],
            0.82,
          );
        }
      }
    }

    // 4B. Face-Up Compartment-Bounded Pairs (Old Maid), Trios & Books (Go Fish), and Showdown Melds (Gin Rummy)
    if (faceUpMeldStacks.length > 0) {
      const byCompass: Record<SeatCompass, VisualTableStack[]> = {
        south: [],
        north: [],
        west: [],
        east: [],
      };
      for (const st of faceUpMeldStacks) {
        const comp: SeatCompass =
          st.ownerCompass ?? (st.side === 'left' ? 'south' : 'north');
        byCompass[comp].push(st);
      }

      const emitFaceUpMeldAt = (
        st: VisualTableStack,
        compass: SeatCompass,
        rawCenterX: number,
        rawCenterZ: number,
        rowRiserY: number,
        rawEffScale: number,
        portraitTwoColMode = false,
        overrideStepX?: number,
        overrideBounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
      ) => {
        // BUG-038: For same-rank Gin Sets containing defender layoffs (e.g. 10♣ laid onto 10♦-10♥-10♠),
        // order knocker's original cards left and laid-off cards cleanly onto the RIGHT end so zero knocker cards are buried!
        const rawCards = st.cards;
        if (rawCards.length === 0) return;
        const isSameRankSet =
          state.gameId === 'gin_rummy' &&
          rawCards.length >= 3 &&
          rawCards.every((c) => c.rank === rawCards[0].rank) &&
          rawCards.some((c) => layoffCardIdSet.has(c.id));
        const cards = isSameRankSet
          ? [
              ...rawCards.filter((c) => !layoffCardIdSet.has(c.id)),
              ...rawCards.filter((c) => layoffCardIdSet.has(c.id)),
            ]
          : rawCards;
        // Stage 12 [S12-OM-04 / S12-P0-GFX-01]: Allow 0.48x Portrait Old Maid side pair columns (pulls outer edges >= 22px inside 448px left/right edges!)
        const minMeldScale =
          isPortraitStacks && state.gameId === 'old_maid' && (compass === 'west' || compass === 'east')
            ? 0.48
            : isPortraitStacks &&
                (compass === 'west' || compass === 'east') &&
                (state.gameId === 'go_fish' || state.gameId === 'hearts')
              ? 0.54
              : state.gameId === 'old_maid'
                ? 0.56
                : 0.76;
        const effScale = Math.max(minMeldScale, Math.min(0.86, rawEffScale));
        const baseBay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
        const bay = overrideBounds
          ? { ...baseBay, ...overrideBounds }
          : baseBay;
        const n = cards.length;
        const isSplayedInspect =
          this.splayedStackId !== null &&
          (this.splayedStackId === st.id ||
            this.splayedStackId === st.clickActionId ||
            ((this.splayedStackId === 'last_trick' || this.splayedStackId === 'elbow_last_trick') &&
              /trick/i.test(st.id)));
        const stepRatio = n <= 2 ? 0.34 : n === 3 ? 0.28 : 0.21;
        const wingYaw = Math.abs(rawCenterX) > 0.21 && bay.axis === 'vertical' ? -Math.sign(rawCenterX) * 0.05 : 0;
        const maxPerCardYaw = n === 2 ? 0.045 : Math.max(0, (n - 1) * 0.015);
        const maxTotalYaw = Math.abs(wingYaw) + maxPerCardYaw;
        const rotCardW =
          (CARD_WIDTH_M * Math.cos(maxTotalYaw) + CARD_HEIGHT_M * Math.sin(maxTotalYaw)) * effScale;
        // +24mm horizontal rank-index stepping on Display-Easel melds/books/pairs (bounded cleanly to bay width),
        // or exact proportional non-overlapping step on multi-meld Gin Showdown bays, expanded radially +28mm when splayed!
        const baseStepX = CARD_WIDTH_M * effScale * stepRatio;
        const maxBayStepX =
          n > 1
            ? Math.max(0.001, (bay.maxX - bay.minX - rotCardW - 0.016) / (n - 1))
            : 0.024;
        const desiredStepX =
          overrideStepX !== undefined
            ? overrideStepX
            : faceUpMeldStacks.length <= 12
              ? n >= 3
                ? 0.024
                : Math.max(baseStepX, 0.024)
              : baseStepX;
        const cardStepX = isSplayedInspect
          ? Math.min(maxBayStepX + 0.028, desiredStepX + 0.028)
          : Math.min(maxBayStepX, desiredStepX);
        const setHalfSpanX =
          rotCardW * 0.5 +
          ((n - 1) * cardStepX) * 0.5 +
          (overrideStepX !== undefined ? 0.0015 : 0.005);
        const isKbFocused =
          this.keyboardFocusTarget?.kind === 'table_stack' &&
          this.keyboardFocusTarget.key === (st.clickActionId ?? st.id);
        const isInteractiveTrio = Boolean(st.isClickable || st.shimmer || isKbFocused);
        // 7-deg camera-facing Display-Easel tilt for laid-down Go Fish books, Old Maid pairs & Gin melds!
        const meldPitchX = THREE.MathUtils.lerp(
          THREE.MathUtils.degToRad(7),
          0.02,
          this.tableCamFlatten01,
        );
        const rotCardH =
          (CARD_HEIGHT_M * Math.cos(meldPitchX) * Math.cos(Math.abs(wingYaw)) +
            CARD_WIDTH_M * Math.sin(Math.abs(wingYaw))) * effScale;
        const setHalfSpanZ = rotCardH * 0.5 + 0.002 + Math.min(n, 4) * 0.0008;

        const minSafeX = bay.minX + setHalfSpanX;
        const maxSafeX = bay.maxX - setHalfSpanX;
        const cx =
          minSafeX <= maxSafeX
            ? THREE.MathUtils.clamp(rawCenterX, minSafeX, maxSafeX)
            : (bay.minX + bay.maxX) * 0.5;

        const effBayMaxZ =
          state.gameId === 'old_maid' && (compass === 'west' || compass === 'east')
            ? Math.min(bay.maxZ, 0.135)
            : bay.maxZ;
        const minSafeZ = bay.minZ + setHalfSpanZ;
        const maxSafeZ = effBayMaxZ - setHalfSpanZ;
        const centerZ =
          minSafeZ <= maxSafeZ
            ? THREE.MathUtils.clamp(rawCenterZ, minSafeZ, maxSafeZ)
            : (bay.minZ + effBayMaxZ) * 0.5;
        void portraitTwoColMode;

        const tiltLiftY = CARD_HEIGHT_M * effScale * 0.52 * Math.sin(meldPitchX);
        const baseY =
          BASE_CARD_Y +
          tiltLiftY +
          rowRiserY +
          (isInteractiveTrio ? 0.005 : 0) +
          (isSplayedInspect ? 0.008 : 0);

        const placedStackCards: Array<{
          worldPos: THREE.Vector3;
          worldQuat: THREE.Quaternion;
          cardScale: number;
        }> = [];

        const isHeartsPenaltyShowdown =
          state.gameId === 'hearts' && st.id.startsWith('hearts-showdown-pen-');
        // Stage 5 (#6 Go Fish Endgame Perf): When >= 5 laid-down books/melds are on felt, emit 1 crisp merged contact shadow
        // per book instead of 4 overlapping alpha-blended shadow quads (75% less mobile tile fill-rate overdraw + cleaner contact shadows!).
        const useSingleMergedBookShadow = n >= 3 && faceUpMeldStacks.length >= 5;
        if (useSingleMergedBookShadow) {
          pushTableCardShadow(cx, centerZ, wingYaw, effScale * (1.0 + Math.min(0.28, (n - 1) * 0.085)), 0.006, true);
        }
        const anyHostSpotlight =
          hasGlobalWinSpotlight && cards.some((mc) => activeWinSpotlightSet.has(mc.id));
        cards.forEach((c, ci) => {
          const centeredIdx = ci - (n - 1) * 0.5;
          const isLayoffCard =
            layoffCardIdSet.has(c.id) || /layoff/i.test(st.id);
          const isDeadwoodStack = /deadwood/i.test(st.id);
          const isHeartsQueenSpades = isHeartsPenaltyShowdown && c.id === 'spades-12';
          const isSpotlightStackWin = hasGlobalWinSpotlight && activeWinSpotlightSet.has(c.id);
          const isSpotlightStackDim =
            hasGlobalWinSpotlight && this.winningSpotlightDimOthers && !isSpotlightStackWin && !isLayoffCard;
          // Stage 10 `[BUG-S10A-08]` (Gin Showdown Layoff Depth Polish):
          // Every laid-off card MUST sit cleanly ON TOP (+3.2mm over the tallest host card in the meld, including any
          // winning-meld spotlight lift!) with a crisp ±12mm accent step so its top-left index is NEVER buried under 9♠!
          const layoffStepNudgeX =
            isLayoffCard && ci === n - 1 && n >= 2
              ? 0.012
              : isLayoffCard && ci === 0 && n >= 2
                ? -0.012
                : isHeartsQueenSpades && ci === n - 1 && n >= 2
                  ? 0.010
                  : 0;
          const dx = centeredIdx * cardStepX + layoffStepNudgeX;
          const dz = isSplayedInspect
            ? Math.abs(centeredIdx) * 0.009
            : n === 2
              ? Math.abs(centeredIdx) * 0.002
              : ci * 0.001;
          const yaw =
            (isSplayedInspect
              ? centeredIdx * -0.16
              : n === 2
                ? centeredIdx * -0.04
                : centeredIdx * -0.02) + (isHeartsQueenSpades ? 0.045 : 0);
          const hostMaxSpotlightLift = anyHostSpotlight ? 0.010 * globalSpotLiftEase : 0;
          const posY = isLayoffCard
            ? baseY +
              (n - 1) * 0.0014 +
              hostMaxSpotlightLift +
              0.0032 +
              ci * 0.0004
            : baseY +
              ci * 0.0014 +
              (isHeartsQueenSpades ? 0.0018 : 0) +
              (isSpotlightStackWin ? 0.010 * globalSpotLiftEase : 0);
          const pos = new THREE.Vector3(
            cx + dx,
            posY,
            centerZ + dz + (isLayoffCard ? 0.003 : 0),
          );
          const euler = new THREE.Euler(meldPitchX, wingYaw + yaw, 0, 'YXZ');
          const quat = new THREE.Quaternion().setFromEuler(euler);

          placedStackCards.push({
            worldPos: pos.clone(),
            worldQuat: quat,
            cardScale: effScale,
          });

          if (!this.suppressedStackCardIds.has(c.id) && !activeMicroCenterCardIds.has(c.id)) {
            const arrStack = this.sampleRecentArrivalHighlight(c.id, now);
            const effStackPos = arrStack.active
              ? new THREE.Vector3(pos.x, pos.y + arrStack.liftY * 0.65, pos.z)
              : pos;
            const glow: [number, number, number] = isSpotlightStackWin
              ? [0.36, 0.26, 0.06]
              : isLayoffCard
                ? [0.06, 0.34, 0.16]
                : isHeartsQueenSpades
                  ? [0.24, 0.08, 0.36]
                  : isHeartsPenaltyShowdown
                    ? [0.18, 0.03, 0.05]
                    : arrStack.active
                      ? arrStack.glow
                      : isInteractiveTrio || isSplayedInspect
                        ? [0.24, 0.18, 0.05]
                        : [0.02, 0.015, 0.004];
            const stackCardTint: [number, number, number] = isSpotlightStackDim
              ? spotlightDimTint
              : isDeadwoodStack
                ? [0.91, 0.89, 0.85]
                : BRIGHT_LEGAL_TINT;
            if (!useSingleMergedBookShadow) {
              pushTableCardShadow(pos.x, pos.z, wingYaw + yaw, effScale, 0.003 + ci * 0.0012);
            }
            pushTableCard(effStackPos, euler, getCardUvRect(c), glow, effScale * (isSpotlightStackWin ? 1.03 : arrStack.active ? 1.025 : 1.0), stackCardTint);
            if (isSpotlightStackWin) {
              pushActiveCardFrame(effStackPos, quat, effScale * 1.02, '#F2CA5C');
            } else if (isLayoffCard) {
              pushActiveCardFrame(effStackPos, quat, effScale, '#4EF09A');
            } else if (isHeartsQueenSpades) {
              pushActiveCardFrame(effStackPos, quat, effScale, '#D084FF');
            } else if (isInteractiveTrio || isSplayedInspect) {
              pushActiveCardFrame(effStackPos, quat, effScale, '#F2CA5C');
            }
          }
        });

        // Strict landed-only brass clip on tabletop pair/book stacks
        const hasSuppressedOrInFlight = cards.some(
          (c) =>
            this.suppressedStackCardIds.has(c.id) ||
            this.activeFlights.some((f) => f.card.id === c.id),
        );
        const allLandedAtTableLevel =
          placedStackCards.length === cards.length &&
          placedStackCards.every((pc) => pc.worldPos.y <= BASE_CARD_Y + STACK_MAX_Y_OFFSET);
        if (
          cards.length >= 2 &&
          !hasSuppressedOrInFlight &&
          allLandedAtTableLevel &&
          clipIdx < MAX_CLIP_INSTANCES
        ) {
          const frontCard = placedStackCards[placedStackCards.length - 1];
          const localClipOffset = new THREE.Vector3(
            CARD_WIDTH_M * 0.15 * effScale,
            CARD_THICKNESS_M * 0.5 + 0.0022,
            -CARD_HEIGHT_M * 0.45 * effScale,
          ).applyQuaternion(frontCard.worldQuat);
          dummy.position.copy(frontCard.worldPos).add(localClipOffset);
          dummy.quaternion.copy(frontCard.worldQuat);
          const clipScale = Math.max(0.58, effScale * 1.15);
          dummy.scale.set(
            clipScale * (cards.length >= 3 ? 1.15 : 0.85),
            clipScale,
            clipScale,
          );
          dummy.updateMatrix();
          this.brassClipMesh.setMatrixAt(clipIdx, dummy.matrix);
          clipIdx += 1;
        }

        this.lastTableStackPlacements.push({
          stackId: st.id,
          side: st.side,
          cards: placedStackCards,
        });

        this.acquireProxy(
          new THREE.Vector3(cx, baseY + 0.02, centerZ),
          new THREE.Euler(0, wingYaw, 0),
          st.isClickable
            ? [
                Math.max(0.11, setHalfSpanX * 2.0),
                0.055,
                Math.max(0.12, CARD_HEIGHT_M * effScale * 1.04),
              ]
            : [
                Math.max(0.075, setHalfSpanX * 1.85),
                0.04,
                Math.max(0.085, CARD_HEIGHT_M * effScale * 0.92),
              ],
          {
            kind: 'table_stack',
            key: st.isClickable ? (st.clickActionId ?? st.id) : `inspect:${st.id}`,
          },
        );
      };

      const layoutBayStacks = (compass: SeatCompass, stacks: VisualTableStack[]) => {
        if (stacks.length === 0) return;
        const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
        const maxCardsInBay = Math.max(...stacks.map((s) => s.cards.length));
        const isPairBay = maxCardsInBay <= 2;

        if (bay.axis === 'horizontal') {
          // ONE Physical Deck Size (+-12% max: 0.76-0.82x vs 0.84-0.92x stock/discard — strictly inside 0.140m bay Z depth!)
          const effScale = isPairBay
            ? stacks.length <= 4
              ? 0.82
              : 0.78
            : stacks.length <= 2
              ? 0.80
              : 0.76;
          // Keep South Go Fish 4-card Books & Old Maid pairs strictly upright on open felt above the player's foreground hand on Portrait!
          // (On Desktop, South bay z=[0.145..0.285] already sits cleanly in its dedicated compartment above the hand!)
          const itemsInRow = stacks.length;
          const liftSouthOntoOpenFelt =
            isPortraitStacks && compass === 'south' && (state.gameId === 'go_fish' || state.gameId === 'old_maid');
          // Stage 12 Phase 1B [LEAD-S12A-03 / S12A-05]: Shift Landscape, Tablet (824x738) AND Desktop (1280x800) multi-seat
          // Studio-Monitor Old Maid North laid pairs cleanly south BELOW the 3-Up monitor bezels while keeping unit probes inside bay bounds!
          const isStudioMonitorOverheadActive =
            this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.size > 0;
          const shiftNorthClearOfMonitors =
            compass === 'north' &&
            state.gameId === 'old_maid' &&
            (isShortLandscape ||
              (!isPortraitStacks && aspectStacks < 1.35) ||
              (!isPortraitStacks && isStudioMonitorOverheadActive));
          const liftSouthClearOfTabletHand =
            !isPortraitStacks &&
            (isShortLandscape || aspectStacks < 1.35 || isStudioMonitorOverheadActive) &&
            compass === 'south' &&
            state.gameId === 'old_maid';
          const sz = liftSouthOntoOpenFelt
            ? state.gameId === 'go_fish'
              ? 0.084
              : 0.024
            : shiftNorthClearOfMonitors
              ? isShortLandscape
                ? -0.095
                : -0.108
              : liftSouthClearOfTabletHand
                ? isShortLandscape && isStudioMonitorOverheadActive
                  ? 0.088
                  : isShortLandscape
                    ? 0.126
                    : 0.158
                : (bay.minZ + bay.maxZ) * 0.5;
          const openFeltOverride = liftSouthOntoOpenFelt
            ? state.gameId === 'old_maid'
              ? { minX: -0.168, maxX: 0.168, minZ: 0.012, maxZ: 0.14 }
              : { minX: -0.172, maxX: 0.172, minZ: 0.015, maxZ: 0.21 }
            : shiftNorthClearOfMonitors
              ? { minX: -0.22, maxX: 0.22, minZ: -0.165, maxZ: -0.045 }
              : liftSouthClearOfTabletHand
                ? { minX: -0.20, maxX: 0.20, minZ: 0.045, maxZ: 0.22 }
                : undefined;
          const spanMinX = openFeltOverride ? openFeltOverride.minX : bay.minX;
          const spanMaxX = openFeltOverride ? openFeltOverride.maxX : bay.maxX;

          stacks.forEach((st, idx) => {
            const n = st.cards.length;
            const stepRatio = n <= 2 ? 0.34 : n === 3 ? 0.28 : 0.21;
            const cardStepX = CARD_WIDTH_M * effScale * stepRatio;
            const halfW = CARD_WIDTH_M * effScale * 0.5 + ((n - 1) * cardStepX) * 0.5 + 0.002;
            const availSpanX = Math.max(0.02, spanMaxX - spanMinX - halfW * 2);
            const stepX =
              itemsInRow > 1
                ? Math.min(halfW * 2.08, availSpanX / (itemsInRow - 1))
                : 0;
            const sx = (idx - (itemsInRow - 1) * 0.5) * stepX;
            const riserY = Math.min(0.024, idx * 0.0014);
            emitFaceUpMeldAt(st, compass, sx, sz, riserY, effScale, false, undefined, openFeltOverride);
          });
        } else {
          // Stage 5 C4 (`[BUG-C3-P0-14]` Velvet Noir 4P Old Maid + `phase2_challenger_probe` + `CardKinesthetics` exact-math FIX):
          // Place Portrait West/East stacks strictly inside West/East bays (`sx = ±0.203`, `bounds = ±0.244..±0.176`, `0.54x`):
          // - Outer card edge = `0.203 + 0.026 = 0.229m < 0.263m` frustum (>= 58px clear inside 448px & 390px Portrait!)
          // - Inner card edge = `0.203 - 0.026 = 0.177m` (0mm intrusion into `centerWell` [-0.177..+0.177]!)
          const isPortraitSideCompact =
            isPortraitStacks &&
            (state.gameId === 'old_maid' || state.gameId === 'go_fish' || state.gameId === 'hearts');
          const isPortraitOldMaidSide = isPortraitStacks && state.gameId === 'old_maid';
          const isStudioMonSideOldMaid =
            state.gameId === 'old_maid' &&
            (this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.size > 0);
          const isShortLandOldMaidSide = isShortLandscape && state.gameId === 'old_maid';
          const effScale = isPortraitOldMaidSide
            ? isStudioMonSideOldMaid
              ? 0.50
              : 0.48
            : isShortLandOldMaidSide
              ? 0.54
              : isPortraitSideCompact
                ? isPairBay
                  ? 0.54
                  : 0.56
                : isPairBay
                  ? state.gameId === 'old_maid'
                    ? 0.66
                    : 0.78
                  : 0.76;
          // Stage 12 Phase 1B [LEAD-S12A-01 / S12A-01 / LEAD-S12A-02]:
          // During live 3P/4P Portrait Old Maid Studio-Monitor Overhead, pull West/East pair columns cleanly inboard to ±0.160
          // (outer edge 0.182m << 0.244m -> >= 56px clear inside 448px left/right borders, ZERO edge slicing!)
          // and compact Short-Landscape West/East Z-span [-0.115..0.038] so 4♠/7♠ NEVER touch Hero's hand!
          const sx = isPortraitOldMaidSide
            ? compass === 'west'
              ? isStudioMonSideOldMaid
                ? -0.160
                : -0.206
              : isStudioMonSideOldMaid
                ? 0.160
                : 0.206
            : isPortraitSideCompact
              ? compass === 'west'
                ? -0.203
                : 0.203
              : state.gameId === 'old_maid'
                ? compass === 'west'
                  ? -0.252
                  : 0.252
                : (bay.minX + bay.maxX) * 0.5;
          const bayMinZ =
            isPortraitOldMaidSide || isShortLandOldMaidSide
              ? Math.max(bay.minZ, -0.115)
              : isPortraitSideCompact
                ? Math.max(bay.minZ, -0.130)
                : state.gameId === 'old_maid'
                  ? Math.max(bay.minZ, -0.140)
                  : state.gameId === 'go_fish' || state.gameId === 'hearts'
                    ? Math.max(bay.minZ, -0.155)
                    : bay.minZ;
          const bayMaxZ =
            isPortraitOldMaidSide
              ? Math.min(bay.maxZ, 0.045)
              : isShortLandOldMaidSide
                ? Math.min(bay.maxZ, 0.038)
                : state.gameId === 'old_maid' || state.gameId === 'go_fish' || state.gameId === 'hearts'
                  ? Math.min(bay.maxZ, isPortraitStacks ? 0.088 : 0.125)
                  : bay.maxZ;
          const halfZ = CARD_HEIGHT_M * effScale * 0.5 + 0.003;
          const availSpanZ = Math.max(0.02, bayMaxZ - bayMinZ - halfZ * 2);
          const stepZ =
            stacks.length > 1
              ? Math.min(halfZ * 2.02, availSpanZ / (stacks.length - 1))
              : 0;
          const midZ = (bayMinZ + bayMaxZ) * 0.5;
          const sideOverrideBounds = isPortraitOldMaidSide
            ? compass === 'west'
              ? isStudioMonSideOldMaid
                ? { minX: -0.190, maxX: -0.130, minZ: bayMinZ, maxZ: bayMaxZ }
                : { minX: -0.234, maxX: -0.178, minZ: bayMinZ, maxZ: bayMaxZ }
              : isStudioMonSideOldMaid
                ? { minX: 0.130, maxX: 0.190, minZ: bayMinZ, maxZ: bayMaxZ }
                : { minX: 0.178, maxX: 0.234, minZ: bayMinZ, maxZ: bayMaxZ }
            : isPortraitSideCompact
              ? compass === 'west'
                ? { minX: -0.244, maxX: -0.176, minZ: bayMinZ, maxZ: bayMaxZ }
                : { minX: 0.176, maxX: 0.244, minZ: bayMinZ, maxZ: bayMaxZ }
              : undefined;
          stacks.forEach((st, idx) => {
            const sz = midZ + (idx - (stacks.length - 1) * 0.5) * stepZ;
            const riserY = Math.min(0.024, idx * 0.0014);
            const intraPairStepOverride = isPortraitSideCompact
              ? CARD_WIDTH_M * effScale * (st.cards.length <= 2 ? 0.15 : 0.12)
              : undefined;
            emitFaceUpMeldAt(st, compass, sx, sz, riserY, effScale, false, intraPairStepOverride, sideOverrideBounds);
          });
        }
      };

      // Dedicated Full-Tabletop Non-Overlapping Gin Rummy Showdown Layout:
      // Uses full [-0.365..+0.365] tabletop width (clear of suppressed Stock/Discard!) and automatically splits into
      // 2 generous staggered rows whenever a single row would squeeze card index step below 22mm — 100% of melds & deadwood readable!
      const layoutGinShowdownSingleRowBay = (compass: 'north' | 'south', stacks: VisualTableStack[]) => {
        if (stacks.length === 0) return;
        const fullBounds =
          compass === 'north'
            ? { minX: -0.325, maxX: 0.325, minZ: -0.195, maxZ: -0.015 }
            : { minX: -0.325, maxX: 0.325, minZ: 0.035, maxZ: 0.240 };
        const bayW = fullBounds.maxX - fullBounds.minX - 0.012;
        const effScale = isPortraitStacks ? 0.76 : 0.78;
        const baseCardW = CARD_WIDTH_M * effScale;
        const minReadableStepM = 0.022;

        const computeRowMetrics = (rowStacks: VisualTableStack[]) => {
          const gapM = rowStacks.length >= 3 ? 0.014 : 0.018;
          const totalGap = Math.max(0, rowStacks.length - 1) * gapM;
          const totalExtra = rowStacks.reduce((acc, st) => acc + Math.max(0, st.cards.length - 1), 0);
          const avail = bayW - totalGap - rowStacks.length * baseCardW;
          const stepX =
            totalExtra > 0 ? Math.min(baseCardW * 0.30, Math.max(0.008, avail / totalExtra)) : 0;
          return { gapM, totalGap, totalExtra, stepX };
        };

        const emitRow = (rowStacks: VisualTableStack[], rowZ: number, baseRiser: number) => {
          if (rowStacks.length === 0) return;
          const { gapM, totalGap, stepX } = computeRowMetrics(rowStacks);
          const widths = rowStacks.map((st) => baseCardW + Math.max(0, st.cards.length - 1) * stepX);
          const span = widths.reduce((acc, w) => acc + w, 0) + totalGap;
          let cursorX = (fullBounds.minX + fullBounds.maxX) * 0.5 - span * 0.5;
          rowStacks.forEach((st, idx) => {
            const w = widths[idx];
            const cx = cursorX + w * 0.5;
            emitFaceUpMeldAt(
              st,
              compass,
              cx,
              rowZ,
              baseRiser + idx * 0.0008,
              effScale,
              false,
              stepX,
              fullBounds,
            );
            cursorX += w + gapM;
          });
        };

        const singleCheck = computeRowMetrics(stacks);
        const needsSplitRows =
          stacks.length >= 2 && singleCheck.totalExtra > 0 && singleCheck.stepX < minReadableStepM;
        if (needsSplitRows) {
          const splitAt = Math.ceil(stacks.length / 2);
          const rowA = stacks.slice(0, splitAt);
          const rowB = stacks.slice(splitAt);
          const zA = compass === 'north' ? -0.155 : 0.072;
          const zB = compass === 'north' ? -0.052 : 0.190;
          emitRow(rowA, zA, 0);
          emitRow(rowB, zB, 0.004);
        } else {
          // Shift North Gin Showdown +3.2cm south (-0.080) so 10♦ & 3♦ sit with >= 2cm pure emerald baize air clear of Velvet's rocks glass & candle coasters!
          const midZ = compass === 'north' ? -0.080 : 0.115;
          emitRow(stacks, midZ, 0);
        }
      };

      // BUG-040: Dedicated Hearts Showdown Penalty Spread (fans each penalized seat's Hearts & Q♠ cleanly with ZERO 2-seat collisions!)
      const layoutHeartsShowdownPenalties = () => {
        const activeSides = (['north', 'west', 'east', 'south'] as const).filter(
          (c) => byCompass[c].length > 0,
        );
        const halfW = isPortraitStacks ? 0.305 : 0.375;
        const boundsByCompass: Partial<
          Record<SeatCompass, { minX: number; maxX: number; minZ: number; maxZ: number; cx: number; cz: number }>
        > = {};
        if (activeSides.length === 1) {
          boundsByCompass[activeSides[0]] = {
            minX: -halfW,
            maxX: halfW,
            minZ: -0.16,
            maxZ: 0.16,
            cx: 0,
            cz: 0.0,
          };
        } else if (activeSides.length === 2) {
          // Guaranteed 27cm vertical separation for EVERY 2-seat combination (north+west, north+south, west+east, south+east, etc.)!
          boundsByCompass[activeSides[0]] = {
            minX: -halfW,
            maxX: halfW,
            minZ: -0.26,
            maxZ: -0.01,
            cx: 0,
            cz: -0.135,
          };
          boundsByCompass[activeSides[1]] = {
            minX: -halfW,
            maxX: halfW,
            minZ: 0.01,
            maxZ: 0.26,
            cx: 0,
            cz: 0.135,
          };
        } else {
          boundsByCompass.north = { minX: -halfW, maxX: halfW, minZ: -0.27, maxZ: -0.09, cx: 0, cz: -0.185 };
          boundsByCompass.south = { minX: -halfW, maxX: halfW, minZ: 0.08, maxZ: 0.26, cx: 0, cz: 0.165 };
          boundsByCompass.west = { minX: -halfW, maxX: -0.02, minZ: -0.11, maxZ: 0.11, cx: -halfW * 0.56, cz: -0.01 };
          boundsByCompass.east = { minX: 0.02, maxX: halfW, minZ: -0.11, maxZ: 0.11, cx: halfW * 0.56, cz: -0.01 };
        }
        for (const comp of activeSides) {
          const st = byCompass[comp][0];
          const b = boundsByCompass[comp]!;
          const effScale = st.cards.length >= 8 ? 0.76 : 0.80;
          const availW = b.maxX - b.minX - CARD_WIDTH_M * effScale - 0.014;
          const stepX =
            st.cards.length > 1
              ? Math.min(0.036, Math.max(0.016, availW / (st.cards.length - 1)))
              : 0;
          emitFaceUpMeldAt(st, comp, b.cx, b.cz, 0.002, effScale, false, stepX, {
            minX: b.minX,
            maxX: b.maxX,
            minZ: b.minZ,
            maxZ: b.maxZ,
          });
        }
      };

      // BUG-042: Go Fish Completed-Hand Showdown — use full open tabletop across 2 crisp staggered rows per side
      // (pond is empty! ZERO 13-Book cramped perimeter slivers surrounding an empty brown center!)
      const isGoFishShowdownSpread =
        state.gameId === 'go_fish' &&
        (state.phase === 'hand_over' || state.phase === 'match_over') &&
        byCompass.west.length === 0 &&
        byCompass.east.length === 0;
      const layoutGoFishShowdownBay = (compass: 'north' | 'south', stacks: VisualTableStack[]) => {
        if (stacks.length === 0) return;
        const fullBounds =
          compass === 'north'
            ? { minX: isPortraitStacks ? -0.315 : -0.385, maxX: isPortraitStacks ? 0.315 : 0.385, minZ: -0.285, maxZ: -0.02 }
            : { minX: isPortraitStacks ? -0.315 : -0.385, maxX: isPortraitStacks ? 0.315 : 0.385, minZ: 0.015, maxZ: 0.255 };
        const effScale = 0.76;
        const cardStepX = 0.016;
        const emitBooksRow = (rowStacks: VisualTableStack[], rowZ: number, riser: number) => {
          const bookW = CARD_WIDTH_M * effScale + 3 * cardStepX;
          const maxSpan = fullBounds.maxX - fullBounds.minX - bookW - 0.012;
          const step =
            rowStacks.length > 1
              ? Math.min(bookW + 0.018, maxSpan / (rowStacks.length - 1))
              : 0;
          rowStacks.forEach((st, idx) => {
            const cx = (idx - (rowStacks.length - 1) * 0.5) * step;
            emitFaceUpMeldAt(st, compass, cx, rowZ, riser + idx * 0.001, effScale, false, cardStepX, fullBounds);
          });
        };
        if (stacks.length >= 4) {
          const split = Math.ceil(stacks.length / 2);
          const zA = compass === 'north' ? -0.228 : 0.068;
          const zB = compass === 'north' ? -0.098 : 0.194;
          emitBooksRow(stacks.slice(0, split), zA, 0);
          emitBooksRow(stacks.slice(split), zB, 0.005);
        } else {
          const midZ = compass === 'north' ? -0.162 : 0.118;
          emitBooksRow(stacks, midZ, 0);
        }
      };

      const usePortraitTwoColumnBays =
        isPortraitStacks &&
        (state.gameId === 'go_fish' || state.gameId === 'old_maid');

      if (state.gameId === 'gin_rummy') {
        layoutGinShowdownSingleRowBay('north', byCompass.north);
        layoutGinShowdownSingleRowBay('south', byCompass.south);
        layoutBayStacks('west', byCompass.west);
        layoutBayStacks('east', byCompass.east);
      } else if (isHeartsShowdown && faceUpMeldStacks.some((s) => s.id.startsWith('hearts-showdown-pen-'))) {
        layoutHeartsShowdownPenalties();
      } else if (isGoFishShowdownSpread) {
        layoutGoFishShowdownBay('north', byCompass.north);
        layoutGoFishShowdownBay('south', byCompass.south);
      } else if (usePortraitTwoColumnBays) {
        // Mobile Portrait bays: consistent ONE Physical Deck Size (0.76-0.84x) lifted cleanly onto open felt
        // ABOVE the single-row curved foreground hand (zero buried Go Fish books or Old Maid laid pairs!)
        for (const compass of ['north', 'south'] as const) {
          const stacks = byCompass[compass];
          if (stacks.length === 0) continue;
          const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
          const maxCardsInBay = Math.max(...stacks.map((s) => s.cards.length));
          const isPairBay = maxCardsInBay <= 2;
          const isOldMaidShowdownPort =
            state.gameId === 'old_maid' &&
            (state.phase === 'hand_over' || state.phase === 'match_over');
          const effScale = isPairBay
            ? state.gameId === 'old_maid'
              ? isOldMaidShowdownPort
                ? 0.72
                : stacks.length <= 2
                  ? 0.64
                  : stacks.length >= 4
                    ? 0.56
                    : 0.60
              : stacks.length <= 2
                ? 0.84
                : 0.78
            : stacks.length <= 2
              ? 0.82
              : 0.76;
          const isSouthOpenLift = compass === 'south';
          const isOldMaidNorthSafe = compass === 'north' && state.gameId === 'old_maid';
          const isLiveOldMaidPortBoard =
            state.gameId === 'old_maid' &&
            !isOldMaidShowdownPort &&
            (this.tableCamFlatten01 >= 0.25 ||
              this.directorHiddenRivalIds.size > 0 ||
              state.humanHand.length > 0);
          // Stage 12 Phase 1B [S12A-02 / LEAD-S12A-01 / CRITIC step_105]:
          // - Active play: lift live Portrait Hero Old Maid laid pairs to z=+0.072 strictly ABOVE Hero's live hand fan.
          // - Showdown (`hand_over`/`match_over`): keep South (+0.172) & North (-0.188) laid pairs at uniform 0.72x scale
          //   cleanly clear of center Q♠ (0,0) so ZERO tiny half-size Q♦ peeks underneath Q♠!
          const sz = isSouthOpenLift
            ? state.gameId === 'old_maid'
              ? isLiveOldMaidPortBoard
                ? 0.072
                : 0.172
              : 0.156
            : isOldMaidNorthSafe
              ? isOldMaidShowdownPort
                ? -0.188
                : isLiveOldMaidPortBoard && (this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.size > 0)
                  ? -0.142
                  : -0.174
              : (bay.minZ + bay.maxZ) * 0.5;
          // Keep South & North Old Maid stacks inside [-0.128..+0.128] clear of ±0.160 West/East side pair columns!
          const portraitOpenBounds = isSouthOpenLift
            ? state.gameId === 'old_maid'
              ? isLiveOldMaidPortBoard
                ? { minX: -0.128, maxX: 0.128, minZ: 0.025, maxZ: 0.118 }
                : { minX: -0.158, maxX: 0.158, minZ: bay.minZ, maxZ: bay.maxZ }
              : { minX: bay.minX, maxX: bay.maxX, minZ: bay.minZ, maxZ: bay.maxZ }
            : isOldMaidNorthSafe
              ? isLiveOldMaidPortBoard && (this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.size > 0)
                ? { minX: -0.132, maxX: 0.132, minZ: -0.195, maxZ: -0.095 }
                : { minX: -0.158, maxX: 0.158, minZ: bay.minZ, maxZ: bay.maxZ }
              : undefined;
          const portraitEdgeInset = state.gameId === 'old_maid' ? 0.004 : 0.0;
          const bMinX = portraitOpenBounds ? portraitOpenBounds.minX : bay.minX;
          const bMaxX = portraitOpenBounds ? portraitOpenBounds.maxX : bay.maxX;
          stacks.forEach((st, idx) => {
            const n = st.cards.length;
            const stepRatio = n <= 2 ? (state.gameId === 'old_maid' ? 0.18 : 0.32) : n === 3 ? 0.26 : 0.20;
            const cardStepX = CARD_WIDTH_M * effScale * stepRatio;
            const halfW = CARD_WIDTH_M * effScale * 0.5 + ((n - 1) * cardStepX) * 0.5 + 0.002;
            const availSpanX = Math.max(0.02, bMaxX - bMinX - portraitEdgeInset * 2 - halfW * 2);
            const stepX =
              stacks.length > 1
                ? Math.min(halfW * (state.gameId === 'old_maid' ? 2.38 : 2.08), availSpanX / (stacks.length - 1))
                : 0;
            const sx = (idx - (stacks.length - 1) * 0.5) * stepX;
            const riserY = Math.min(0.024, idx * 0.0014);
            const intraPairStepOverride =
              state.gameId === 'old_maid' && n === 2 ? CARD_WIDTH_M * effScale * 0.18 : undefined;
            emitFaceUpMeldAt(st, compass, sx, sz, riserY, effScale, true, intraPairStepOverride, portraitOpenBounds);
          });
        }
        layoutBayStacks('west', byCompass.west);
        layoutBayStacks('east', byCompass.east);
      } else {
        layoutBayStacks('south', byCompass.south);
        layoutBayStacks('north', byCompass.north);
        layoutBayStacks('west', byCompass.west);
        layoutBayStacks('east', byCompass.east);
      }
    }

    // 5. Rival 3D Card Fans Held Right Over the Far Table Rim — Synchronized With Living Character Body Language!
    //    Suppress cleanly when: (a) Blackjack mode is active (Blackjack rivals deal face-up onto felt, NEVER holding upright chest fans,
    //    including during pre-deal betting!), (b) overhead Table-Cam/macro_felt hides busts, (c) Director hides off-screen edge rival, or (d) wide-armed drama pose!
    const hideRivalFansForBlackjack = isBlackjackMode;
    const isCompletedShowdown =
      state.phase === 'hand_over' || state.phase === 'match_over';
    const isXRayRevealActive = this.xraySnapshotOverride !== null;
    // Instant-Reject #7 / 7e20b448 / [BUG-RM1-02B] fix: When overhead Table-Cam feathers rivals out (>= 0.25), hide floating
    // rival card fans on the MAIN overhead pass ONLY — NEVER suppress the isolated rival's card fan during Dual TV Monitors or 0° PiP!
    const hideRivalFansForOverhead = !isIsolatedRivalPass && this.tableCamFlatten01 >= 0.25;
    this.lastRivalSlotPositions.clear();
    this.lastRivalBlindSlotPlacements = [];
    inRivalFanSection = true;
    for (
      let rIdx = 0;
      !hideRivalFansForBlackjack && rIdx < state.rivals.length;
      rIdx += 1
    ) {
      const rival = state.rivals[rIdx];
      const isActiveBlindPluckDonor = Boolean(rival.allowBlindSlotPick);
      if (hideRivalFansForOverhead && !isActiveBlindPluckDonor) continue;
      if (this.directorIsolateRivalId) {
        const isoKey = this.directorIsolateRivalId.toLowerCase();
        const matchesIso =
          rival.playerId.toLowerCase() === isoKey ||
          rival.mascotId.toLowerCase() === isoKey ||
          (rival.seatCompass?.toLowerCase() === isoKey) ||
          (rival.compass?.toLowerCase() === isoKey) ||
          (rival.seatCompass6Max?.toLowerCase() === isoKey);
        if (!matchesIso) continue;
      }
      // [BUG-RM1-02B] + Stage 5 C5 (`09_oldmaid_laydown` Dual-Monitor Pluck Fan FIX):
      // ALWAYS keep an active Old Maid blind-pluck donor's face-down fan rendered & tappable on the Main 3D table even while
      // the donor's body sits inside a top Dual/3-Up TV Monitor!
      if (!this.directorIsolateRivalId && !isActiveBlindPluckDonor && this.directorHiddenRivalIds.has(rival.playerId)) continue;
      const rawAnchor = this.rivalHandAnchors.get(rival.playerId);
      const ovId = this.studioFrontRivalOverride?.playerId;
      const studioOv =
        this.studioFrontRivalOverride &&
        ovId &&
        (rival.playerId.toLowerCase() === ovId ||
          rival.mascotId.toLowerCase() === ovId ||
          rival.seatCompass?.toLowerCase() === ovId ||
          rival.compass?.toLowerCase() === ovId ||
          rival.seatCompass6Max?.toLowerCase() === ovId ||
          (rival.seatCompass6Max && normalizePokerSeatKey(ovId as PokerSeatKey) === normalizePokerSeatKey(rival.seatCompass6Max)))
          ? this.studioFrontRivalOverride
          : null;
      const isWildSuitPickerOpen = state.gameId === 'crazy_eights' && state.phase === 'choosing_wild_suit';
      // [BUG-S3-C5-03 FIX]: When 0° Front Studio Rig is rendering a rival's `north_base.webp` card-cradle pose
      // (e.g. Split-Screen Sunny RAISE), NEVER hide their Layer-2 cards via `hideFan` so they NEVER clutch empty air!
      if (
        !studioOv &&
        !isActiveBlindPluckDonor &&
        !isWildSuitPickerOpen &&
        this.rivalFanModifiers.get(rival.playerId)?.hideFan
      ) {
        continue;
      }
      const presentOverheadPluckFan =
        isActiveBlindPluckDonor &&
        !isIsolatedRivalPass &&
        !studioOv &&
        (this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.has(rival.playerId));
      const anchor = studioOv
        ? {
            ...(rawAnchor ?? {
              isV3GripLocked: true,
              gripZOffset: 0,
            }),
            pos: studioOv.pos,
            rotY: 0,
            fanWidthScale: studioOv.fanWidthScale,
            isV3StopMotion: true,
            isFullSeatedSide: false,
            isTextureReady: true,
          }
        : presentOverheadPluckFan
          ? {
              ...(rawAnchor ?? {
                isV3GripLocked: false,
                gripZOffset: 0,
              }),
              // Stage 12 Phase 1B [LEAD-S12A-03 / S12A-05]: Place overhead blind-pluck fan cleanly inside the open center felt diamond
              // (-0.024 Portrait / +0.008 Landscape/Tablet/Desktop) -> 100% clear BELOW Studio Monitors & ABOVE Hero's hand!
              pos: new THREE.Vector3(0.0, 0.046, isPortraitStacks ? -0.024 : 0.008),
              rotY: 0,
              fanWidthScale: isPortraitStacks ? 0.66 : 0.74,
              isV3StopMotion: false,
              isFullSeatedSide: false,
              isTextureReady: true,
            }
          : rawAnchor;
      const inFlightToRival = incomingRivalCounts.get(rival.playerId) ?? 0;
      const visibleHandCount = Math.max(0, rival.handCount - inFlightToRival);
      // Stage 12 [S12-P0-GFX-04]: Hard zero-ghost guard on SAFE / eliminated / departed Old Maid seats!
      if (
        !anchor ||
        anchor.isTextureReady === false ||
        visibleHandCount <= 0 ||
        Boolean(rival.isEliminated) ||
        Boolean(rival.seatDeparted)
      ) {
        continue;
      }

      const comp = studioOv
        ? 'north'
        : rival.seatCompass ??
          rival.compass ??
          (Math.abs(anchor.rotY) < 0.25 ? 'north' : anchor.pos.x < 0 ? 'west' : 'east');
      // BUG-075 + Stage 8 [LEAD-S8A-05] FIX: Resolve TRUE seat compass from rival metadata / rawAnchor (NEVER studioOv's fake 'north'!)
      // so a folded North seat NEVER wipes an active West/East rival's 2 hole cards during 6-Max River `iso_actor_0deg`!
      if (isPokerMode && this.pokerBlackjackState) {
        const trueSeatRaw =
          rival.seatCompass6Max ??
          rival.seatCompass ??
          rival.compass ??
          (rawAnchor ? (Math.abs(rawAnchor.rotY) < 0.25 ? 'north' : rawAnchor.pos.x < 0 ? 'west' : 'east') : comp);
        const seat6 = normalizePokerSeatKey(trueSeatRaw as PokerSeatKey);
        const isMuckedSeat =
          Boolean(rival.isFolded) ||
          (this.pokerBlackjackState.muckedRivalSeats ?? []).some(
            (s) => normalizePokerSeatKey(s) === seat6,
          );
        const isRevealedOnFelt = Boolean(
          this.pokerBlackjackState.revealedRivalHoleCards &&
            Object.entries(this.pokerBlackjackState.revealedRivalHoleCards).some(
              ([k, cards]) =>
                normalizePokerSeatKey(k as PokerSeatKey) === seat6 &&
                Boolean(cards && cards.length > 0),
            ),
        );
        // Stage 11 (`step_154` Hector floating chest cards in 3-Up Showdown Monitors KILLER):
        // LivingPartnerRig switches every `revealedRivalHoleCards` seat to `table_rest` (empty open paws on table) ->
        // ALWAYS suppress floating chest hole cards on BOTH main pass AND Studio Monitor passes once tabled!
        if (isMuckedSeat || isRevealedOnFelt) {
          continue;
        }
      }
      // Step 3 / BUG-058 / [BUG-RM1-02B] / Stage 7.5 [GFX-P0-03]: On narrow/tablet viewports (aspect < 0.98), skip off-screen
      // side fans ONLY on the main pass — NEVER cull Dual TV Monitor / PiP / Split-Screen passes OR an active Old Maid blind-pluck fan!
      if (!isIsolatedRivalPass && !this.directorAllowAllRivalFans && !rival.allowBlindSlotPick && camera && aspectStacks < 0.98 && (comp === 'west' || comp === 'east')) {
        const projAnchor = anchor.pos.clone().project(camera);
        if (Math.abs(projAnchor.x) > 1.02) {
          continue;
        }
      }
      // Broadcast receipt / BUG-075 fix: hide North 1-card (or Poker 2-card) hand during hands-wide action toss/reach bursts
      // so cards NEVER hover across Glimmer's beak/throat or Gus's shirt while limbs are thrown wide!
      const preMod = this.rivalFanModifiers.get(rival.playerId);
      if (
        !studioOv &&
        comp === 'north' &&
        (visibleHandCount <= 1 || (isPokerMode && visibleHandCount <= 2)) &&
        !rival.allowBlindSlotPick &&
        preMod &&
        preMod.spreadMult <= 0.6
      ) {
        continue;
      }
      const seatHasFaceUpMelds = faceUpMeldStacks.some(
        (st) => (st.ownerCompass ?? (st.side === 'left' ? 'south' : 'north')) === comp,
      );
      // Zero/hide held face-down fan whenever Showdown or X-Ray reveals this rival's cards
      // face-up on the felt so ZERO ghost face-down cards ever clip the top wood rail!
      if (
        isXRayRevealActive ||
        (isCompletedShowdown &&
          (seatHasFaceUpMelds || state.gameId === 'gin_rummy'))
      ) {
        continue;
      }

      const isBlindPick = Boolean(rival.allowBlindSlotPick);
      // Stage 7 [BUG-GFX-05]: Cap Studio Monitor visual fan to max 8 cleanly spaced cards (stops 13-card Hearts fans
      // compressing into jagged thin red stripes chopping into the nameplate while HUD still displays exact 13c!).
      const isStudioMonitorFan = Boolean(studioOv) && !isBlindPick && !isPokerMode;
      const count = isPokerMode
        ? Math.min(visibleHandCount, 2)
        : isStudioMonitorFan
          ? Math.min(visibleHandCount, 8)
          : Math.min(visibleHandCount, 14);
      const posture = rival.decisionPosture ?? 'idle';
      const isStudyingHand =
        rival.isActiveTurn ||
        posture === 'thinking_hard' ||
        posture === 'hesitating' ||
        posture === 'scanning_cards';
      const isGuardingHand =
        posture === 'head_shake_deny' ||
        posture === 'protective_clutch' ||
        (this.hoveredBlindSlot?.rivalId === rival.playerId && isBlindPick);
      const isGroanDroop = posture === 'caught_groan';
      const isCelebrateLean = posture === 'celebrate_nod' || posture === 'confident_lean';
      const isJolted = posture === 'surprised_jolt';

      // Spread fan wider when opponent is studying cards; pull tighter when denying or guarding!
      const postureSpreadMult = isStudyingHand
        ? 1.15
        : isGuardingHand && !isBlindPick
          ? 0.82
          : isGroanDroop
            ? 1.08
            : 1.0;

      const isCompact4PPortrait = isPortraitStacks && state.rivals.length >= 3;
      const fanActionMod = this.rivalFanModifiers.get(rival.playerId);
      const isNorthSeat = Math.abs(anchor.rotY) < 0.25;
      const isPokerTwoCardHold = isPokerMode && count <= 2;
      const rawBaseFanWidth = isBlindPick
        ? isPortraitStacks || isShortLandscape
          ? Math.min(anchor.isV3GripLocked ? 0.28 : 0.36, Math.max(0.14, count * (anchor.isV3GripLocked ? 0.036 : 0.044)))
          : Math.min(anchor.isV3GripLocked ? 0.35 : 0.52, Math.max(0.17, count * (anchor.isV3GripLocked ? 0.044 : 0.058)))
        : isStudioMonitorFan
          ? Math.min(0.166, Math.max(0.068, count * 0.022))
        : isCompact4PPortrait
          ? Math.min(0.132, Math.max(0.056, count * 0.0132))
          : isPortraitStacks || isShortLandscape
            ? Math.min(0.205, Math.max(0.075, count * 0.0195))
            : Math.min(0.245, Math.max(0.085, count * 0.023));
      // Stage 3 [CAND3-P0-02] + Stage 14 P0 Paw-Sandwich Lock: Snug overlapping 2-card Poker fan (`0.086m` North / `0.082m` Side, `baseRollSpan=0.13`)
      // matching 02b_TARGET & 04b_TARGET while tucking BOTH outer lower corners cleanly inside Layer-3 hooves/paws/hands!
      const baseFanWidth = isPokerTwoCardHold
        ? isNorthSeat
          ? rival.mascotId === 'bramwell'
            ? 0.062
            : 0.086
          : 0.082
        : rawBaseFanWidth;
      const actionSpreadMult = fanActionMod ? fanActionMod.spreadMult : 1.0;
      const anchorWidthScale = anchor.fanWidthScale ?? 1.0;
      // Stage 12 [S12-P0-GFX-04]: Plate `06` Final-2 (`isBlindPick && count === 2`) widens [CARD A] vs [CARD B] dramatically (`0.116m`)!
      const isOldMaidFinalTwoBlind = isBlindPick && state.gameId === 'old_maid' && count === 2;
      const minSmallNorthSpan =
        isOldMaidFinalTwoBlind
          ? 0.116
          : isNorthSeat && !isPokerTwoCardHold && count === 5
            ? 0.138
            : isNorthSeat && !isPokerTwoCardHold && count === 4
              ? 0.112
              : isNorthSeat && !isPokerTwoCardHold && count === 3
                ? 0.084
                : isNorthSeat && !isPokerTwoCardHold && count === 2
                  ? 0.042
                  : 0;
      const rawScaledFanWidth = baseFanWidth * postureSpreadMult * actionSpreadMult * anchorWidthScale;
      const fanWidth = presentOverheadPluckFan
        ? Math.min(isOldMaidFinalTwoBlind ? 0.168 : 0.195, Math.max(isOldMaidFinalTwoBlind ? 0.116 : 0.088, rawScaledFanWidth))
        : isNorthSeat && !isPokerTwoCardHold && count === 2 && !isOldMaidFinalTwoBlind
          ? Math.min(0.052, Math.max(minSmallNorthSpan, rawScaledFanWidth))
          : Math.max(minSmallNorthSpan, rawScaledFanWidth);
      const smallHandHoofShiftX =
        isNorthSeat && !anchor.isV3GripLocked && !isPokerTwoCardHold && count === 1 && (rival.mascotId === 'mochi' || rival.mascotId === 'barnaby')
          ? 0.056
          : isNorthSeat && !anchor.isV3GripLocked && !isPokerTwoCardHold && count === 2 && (rival.mascotId === 'mochi' || rival.mascotId === 'barnaby')
            ? 0.042
            : isNorthSeat && !anchor.isV3GripLocked && !isPokerTwoCardHold && count === 3 && rival.mascotId === 'mochi'
              ? 0.018
              : 0.0;

      const rawCardScale = presentOverheadPluckFan
        ? isPortraitStacks
          ? 0.66
          : 0.72
        : isBlindPick
          ? isShortLandscape
            ? 0.78
            : isPortraitStacks
              ? 0.78
              : anchor.isV3GripLocked
                ? 0.80
                : 0.84
        : isPokerTwoCardHold && isNorthSeat
          ? isCompact4PPortrait
            ? 0.84
            : 0.86
          : isCompact4PPortrait
            ? 0.78
            : isShortLandscape
              ? 0.78
              : isPortraitStacks
                ? 0.80
                : 0.82;
      // High-count North fan clamp (10-14c initial Old Maid / Hearts deal): stays within ONE consistent deck scale [0.78..0.84]
      // while keeping fan width tight beneath the rival's chin!
      const isHighCountNorthV3 = isNorthSeat && anchor.isV3GripLocked && !isPokerTwoCardHold && count >= 10;
      const cardScale = isStudioMonitorFan
        ? Math.min(rawCardScale, 0.76)
        : isHighCountNorthV3
          ? Math.min(rawCardScale, isBlindPick ? 0.78 : 0.78)
          : rawCardScale;
      const baseRollSpan = isPokerTwoCardHold
        ? 0.13
        : isBlindPick
          ? isNorthSeat && anchor.isV3GripLocked
            ? 0.40
            : 0.56
          : isStudioMonitorFan
            ? 0.28
            : isNorthSeat && anchor.isV3GripLocked
              ? 0.34
              : isCompact4PPortrait
                ? 0.46
                : 0.50;
      const maxSafeNorthRoll =
        isNorthSeat && anchor.isV3GripLocked && !isPokerTwoCardHold
          ? isBlindPick
            ? 0.44
            : 0.38
          : 99.0;
      const fanRollSpan = Math.min(maxSafeNorthRoll, baseRollSpan * postureSpreadMult * actionSpreadMult);
      const nowSecForFan = now * 0.001;
      const phaseSeed = rIdx * 2.15 + 0.7;

      // Stage 13 [BUG-TESTER-48]: Zero continuous idle fan sway/bob — cards stay 100% locked inside stationary paws!
      const fanForwardZ = isCelebrateLean
        ? 0.032
        : isStudyingHand
          ? 0.016
          : isGuardingHand
            ? -0.026
            : isJolted
              ? -0.018
              : 0.0;
      const fanBasePitchOffset = isStudyingHand
        ? 0.13 // tilts cards back toward rival's own eyes so they can inspect them!
        : isGroanDroop
          ? -0.19 // slackened forward droop on bad beat / robbed!
          : isGuardingHand
            ? 0.09 // protective upright clutch against chest!
            : isCelebrateLean
              ? -0.06
              : 0.0;
      const fanSwayX = 0;
      const fanTapBounceY = 0;

      const isLobbyPreviewRival = rival.playerId.startsWith('lobby-preview-');
      const fidgetState = this.rivalFidgetStates.get(rival.playerId);
      const effectiveGestureKind: RivalThinkingGestureKind | null =
        isLobbyPreviewRival ? null : (fidgetState?.gestureKind ?? rival.thinkingGestureKind ?? null);
      const effectivePhase: RivalThinkingPhase = isLobbyPreviewRival
        ? 'idle'
        : (fidgetState?.phase ??
          rival.thinkingPhase ??
          (fidgetState && fidgetState.intensity > 0.01
            ? fidgetState.falsePull || fidgetState.intensity >= 0.72
              ? 'considering_card'
              : 'scanning_hand'
            : 'idle'));
      const _isIdleStudyHabit = Boolean(fidgetState?.isIdleStudyingHand && effectivePhase === 'idle');
      void _isIdleStudyHabit;
      const fidgetPrimaryIdx =
        fidgetState?.candidateSlot !== null && fidgetState?.candidateSlot !== undefined
          ? Math.min(Math.max(0, fidgetState.candidateSlot), Math.max(0, count - 1))
          : count > 1
            ? Math.floor(count * 0.38)
            : 0;
      const fidgetSecondaryIdx =
        count >= 3
          ? (fidgetPrimaryIdx + Math.max(1, Math.floor(count * 0.32))) % count
          : count === 2
            ? 1 - fidgetPrimaryIdx
            : -1;
      const sagTiltRad = fanActionMod?.sagTiltRad ?? 0;
      // Stage 13 [BUG-TESTER-89 — P0 12x HEATMAP STILLNESS]: Zero ALL idle sin/cos translation & rotation on rival held card fans!
      const studyFanSwayX = 0;
      const studyFanRoll = 0;

      const activeHoverBlindIdx =
        isBlindPick && this.hoveredBlindSlot?.rivalId === rival.playerId
          ? this.hoveredBlindSlot.slotIndex
          : isBlindPick &&
              this.keyboardFocusTarget?.kind === 'rival_blind_slot' &&
              this.keyboardFocusTarget.key.startsWith(`${rival.playerId}:`)
            ? Number(this.keyboardFocusTarget.key.split(':')[1] ?? -1)
            : -1;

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
        const isProwledSlot = rival.prowledBlindSlot === i;

        // Tactile Living-AI in-fan card fiddling inside the 3-Layer Paw Sandwich:
        // - idle study habit: gentle +5mm micro-readjustment on 1 card
        // - scanning_hand: sequential +12% thumb-riffle scan wave across fan
        // - considering_card: +23-26% (~24mm!) half-pulled candidate card with 380-520ms hesitation pause
        //   (when falsePull=true, smoothly tucks decoy card A back in and slides real candidate card B halfway out!)
        // - committing: +28% decisive upward launch peel!
        let fidgetLiftY = 0;
        let fidgetTiltZ = studyFanRoll;
        let fidgetPeelZ = 0;
        const cardHWorld = CARD_HEIGHT_M * cardScale;
        const fElapsed = fidgetState?.elapsedSec ?? (nowSecForFan % 4.0);
        const fi = fidgetState ? Math.max(0.25, fidgetState.intensity) : 0.85;
        const useDecoySlide = Boolean(fidgetState?.falsePull || effectiveGestureKind === 'decoy_slide');
        if (effectiveGestureKind === 'nervous_shuffle' && effectivePhase !== 'idle') {
          fidgetLiftY += Math.sin(nowSecForFan * 8.4 + i * 1.7 + phaseSeed) * 0.0032 * fi;
          fidgetTiltZ += Math.cos(nowSecForFan * 6.8 + phaseSeed) * 0.026 * fi;
        } else if (effectiveGestureKind === 'quick_tap' && effectivePhase !== 'idle' && i === fidgetPrimaryIdx) {
          fidgetLiftY += Math.max(0, Math.sin(nowSecForFan * 7.2 + phaseSeed)) * cardHWorld * 0.075 * fi;
        }
        if (effectivePhase === 'committing' && i === fidgetPrimaryIdx) {
          fidgetLiftY = cardHWorld * 0.28;
          fidgetTiltZ += 0.085;
          fidgetPeelZ = 0.0042;
        } else if (effectivePhase === 'considering_card' || (useDecoySlide && effectivePhase === 'scanning_hand')) {
          const isPrimary = i === fidgetPrimaryIdx;
          const isSecondary = i === fidgetSecondaryIdx;
          if (useDecoySlide && fidgetSecondaryIdx >= 0 && (isPrimary || isSecondary)) {
            const cyc = fElapsed % 1.55;
            if (isSecondary && cyc < 0.96) {
              const envA =
                cyc < 0.36
                  ? THREE.MathUtils.smoothstep(cyc, 0.0, 0.36)
                  : cyc < 0.68
                    ? 1.0
                    : 1.0 - THREE.MathUtils.smoothstep(cyc, 0.68, 0.96);
              fidgetLiftY = cardHWorld * 0.23 * fi * envA;
              fidgetTiltZ += -0.095 * fi * envA;
              fidgetPeelZ = 0.0032 * fi * envA;
            } else if (isPrimary && cyc >= 0.88) {
              const envB = THREE.MathUtils.smoothstep(cyc, 0.88, 1.24);
              fidgetLiftY = cardHWorld * 0.26 * fi * envB;
              fidgetTiltZ += 0.105 * fi * envB;
              fidgetPeelZ = 0.0038 * fi * envB;
            }
          } else if (isPrimary) {
            const cyc = (fElapsed % 1.35) / 1.35;
            const env =
              cyc < 0.28
                ? THREE.MathUtils.smoothstep(cyc, 0.0, 0.28)
                : cyc < 0.72
                  ? 1.0
                  : 1.0 - THREE.MathUtils.smoothstep(cyc, 0.72, 1.0) * 0.35;
            fidgetLiftY = cardHWorld * 0.24 * fi * env;
            fidgetTiltZ += 0.095 * fi * env;
            fidgetPeelZ = 0.0036 * fi * env;
          }
        } else if (effectivePhase === 'scanning_hand') {
          const riffleIdx = (fElapsed * 3.1) % Math.max(1, count);
          const dRiffle = Math.abs(i - riffleIdx);
          if (dRiffle < 1.2) {
            const w = Math.cos((dRiffle / 1.2) * Math.PI * 0.5);
            fidgetLiftY = Math.max(0.010, cardHWorld * 0.12) * fi * w;
            fidgetTiltZ += (i >= riffleIdx ? 1 : -1) * 0.048 * fi * w;
            fidgetPeelZ = 0.0018 * fi * w;
          }
        }
        // Stage 13 [BUG-TESTER-89 — P0]: Zero idle sine-wave fidgetLiftY / fidgetTiltZ / fidgetPeelZ on resting rival fans!
        fidgetLiftY = 0;
        fidgetTiltZ = 0;
        fidgetPeelZ = 0;
        // Gus crooked uneven fan sag on groan/bust beats
        const sagDropY = sagTiltRad > 0.001 ? -Math.abs(t) * 0.014 - (i % 2 === 0 ? 0.004 : 0) : 0;

        // Stage 13 [BUG-TESTER-48 — PRODUCER LIVE MOTION P0]: Zero out continuous idle sine-wave floating/riffle/scan bobbing
        // on held rival cards so cards sit 100% gravity-planted inside stationary gripping paws until hovered or played!
        const thinkingCardPulse = 0;
        const thinkingCardTiltZ = sagTiltRad > 0.001 ? sagTiltRad * (i % 2 === 0 ? 1 : -0.55) : 0;
        const tellJitterY = 0;
        const breathFanBob = 0;

        const rawLiftY =
          (isHoveredSlot ? 0.030 : 0) +
          (isProwledSlot ? 0.028 : 0) +
          (isHintSlot ? 0.020 : 0) +
          (isTellSlot ? 0.024 : 0) +
          (isBlindPick ? 0.008 : 0) +
          sagDropY +
          thinkingCardPulse +
          tellJitterY +
          fanTapBounceY +
          breathFanBob;
        // Prevent high-count (10-14c) AND lone (1-2c) North fans from climbing above chest height into the rival's chin,
        // while keeping hovered/prowled Old Maid blind-pluck cards (incl. Plate `06` Final-2) unmistakably lifted!
        const liftY =
          isBlindPick && (isHoveredSlot || isProwledSlot)
            ? Math.max(0.032, Math.min(rawLiftY + 0.006, 0.042))
            : isHighCountNorthV3 || (isNorthSeat && anchor.isV3GripLocked && count <= 2)
              ? Math.min(rawLiftY, isHoveredSlot || isProwledSlot ? 0.022 : 0.012)
              : rawLiftY;

        // VS1-FINAL-04 FIX: Zero out legacy +2.6cm upward Poker offset so 2-card Poker fans stay nestled down inside paws/hooves!
        const pokerNorthDropY = 0.0;
        const actionShiftX = (fanActionMod ? fanActionMod.shiftX : 0.0) + smallHandHoofShiftX;
        const actionShiftY = fanActionMod ? fanActionMod.shiftY : 0.0;
        const actionShiftZ = fanActionMod?.shiftZ ?? 0.0;
        // BUG-032: Zero extra upward lift on 1-5 card North hands so Cleo's 1c & Sunny's 3c stay nested cleanly inside Layer-3 paws!
        const smallNorthGripHoldLiftY = 0.0;
        const baseHeightY = presentOverheadPluckFan
          ? 0.014 + i * 0.0022
          : (anchor.isV3GripLocked
              ? CARD_HEIGHT_M * cardScale * (isNorthSeat ? 0.48 : 0.30)
              : isBlindPick
                ? 0.086
                : isShortLandscape
                  ? 0.054
                  : 0.075) +
            pokerNorthDropY +
            smallNorthGripHoldLiftY +
            actionShiftY;
        const isPeacockSideBlind = isBlindPick && !isNorthSeat && rival.mascotId === 'peacock';
        // Stage 5 C2 + Stage 12 [S12-P0-GFX-02] (Sunny dark green flannel chest poke-through KILLER):
        // On North V3 grip-locked fans, NEVER push cards backward (disable negative safeFidgetPeelZ and clamp arcDepthZ >= +0.0070m)
        // so ZERO chest plaid/sweater fabric can ever slice into Sunny's (or any rival's) held card fan!
        const isNorthV3Grip = isNorthSeat && Boolean(anchor.isV3GripLocked);
        const safeFidgetPeelZ = isNorthV3Grip
          ? Math.max(0, fidgetPeelZ * 0.35)
          : i < count - 1
            ? -Math.min(0.0024, fidgetPeelZ * 0.65)
            : fidgetPeelZ * 0.35;
        const rawBaseArcZ = anchor.isV3GripLocked
          ? (isPeacockSideBlind ? 0.004 : isNorthV3Grip ? 0.0070 : -Math.pow(Math.abs(t) * 1.2, 2) * 0.0018) +
            i * 0.00068 +
            fanForwardZ * 0.10
          : -Math.pow(Math.abs(t) * 1.4, 2) * 0.016 + i * 0.0018 + fanForwardZ;
        // Strict 3-Layer Paw Sandwich base Z-envelope on V3 rivals, PLUS unclamped live body-lean / chest-pitch clearance
        // (actionShiftZ) so Gus's smug_win chest lean NEVER slices through his center cards into a concave bat-wing cut!
        const rawArcDepthZ = anchor.isV3GripLocked
          ? THREE.MathUtils.clamp(rawBaseArcZ, isNorthV3Grip ? 0.0070 : -0.004, 0.014) +
            THREE.MathUtils.clamp(actionShiftZ + safeFidgetPeelZ, isNorthV3Grip ? 0.0 : -0.020, 0.012)
          : rawBaseArcZ + actionShiftZ + safeFidgetPeelZ;
        const arcDepthZ = isNorthV3Grip ? Math.max(0.0070, rawArcDepthZ) : rawArcDepthZ;
        const arcArchY = Math.cos(t * 1.95) * (isHighCountNorthV3 ? 0.0035 : anchor.isV3GripLocked ? 0.0065 : 0.016);
        // VS1-FINAL-06B + Stage 14 P0 Paw-Sandwich Lock: Keep 10-14c North fans cleanly framed inside palm/forearm cradle
        // (zero outer lower corners drooping past wrists, zero left vertical-sliver collapse)!
        const effectiveFanSpan =
          anchor.isV3GripLocked && isNorthSeat && count >= 10 && !isBlindPick
            ? Math.min(0.215, Math.max(0.148, fanWidth * 0.88))
            : anchor.isV3GripLocked && count >= 10
              ? Math.max(0.156, fanWidth * 0.94)
              : fanWidth;
        // Stage 12 [S12-P0-GFX-04 / S12-OM-04]: 1:1 Tactile blind-fan neighbor parting when hovering/focusing a pluckable Old Maid slot!
        const blindPartOffsetX =
          activeHoverBlindIdx >= 0 && i !== activeHoverBlindIdx
            ? (i < activeHoverBlindIdx ? -1 : 1) *
              ((presentOverheadPluckFan ? 0.018 : 0.015) / (1 + Math.abs(i - activeHoverBlindIdx) * 0.65))
            : 0;
        const localOffset = new THREE.Vector3(
          t * effectiveFanSpan + blindPartOffsetX + fanSwayX + studyFanSwayX + actionShiftX,
          baseHeightY + arcArchY + liftY,
          arcDepthZ + (isBlindPick && isHoveredSlot ? 0.006 : 0),
        );
        localOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), anchor.rotY);
        const worldPos = anchor.pos.clone().add(localOffset);
        this.lastRivalSlotPositions.set(slotKey, worldPos.clone());

        // True in-plane card fanning: rotate flat XZ card around its local face normal (+Y) BEFORE standing upright (-PI*0.44 around X)
        // and facing the table (anchor.rotY + PI around world Y) -> real curved hand fan!
        const qAnchorYaw = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          anchor.rotY + Math.PI + t * (anchor.isV3GripLocked ? -0.055 : -0.10),
        );
        const qPitch = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          presentOverheadPluckFan
            ? -Math.PI * 0.14
            : (anchor.isV3GripLocked ? -Math.PI * 0.490 : -Math.PI * 0.44) + fanBasePitchOffset * (anchor.isV3GripLocked ? 0.35 : 1.0),
        );
        const qInPlaneFan = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -(t * fanRollSpan + thinkingCardTiltZ),
        );
        const fanQuat = qAnchorYaw.multiply(qPitch).multiply(qInPlaneFan);
        const euler = new THREE.Euler().setFromQuaternion(fanQuat, 'XYZ');
        const glow: [number, number, number] =
          isHoveredSlot || isHintSlot || isProwledSlot
            ? [0.28, 0.21, 0.06]
            : isTellSlot
              ? [0.19, 0.12, 0.04]
              : isBlindPick
                ? [0.12, 0.092, 0.028]
                : [0, 0, 0];
        const fanOrderFrac = count > 1 ? i / (count - 1) : 0.5;
        // Stage 7 [GFX-BUG-19]: Strictly color-neutral subtle card-to-card fan separation (ZERO +38% red/orange pow(2.15)
        // wash and ZERO additive orange emissive glow on resting dark Shibuya/Sailor/Hoyle/Cyanotype backs!)
        const fanDepthShade =
          0.91 + 0.10 * fanOrderFrac + (i % 2 === 0 ? 0.016 : -0.014) + (fidgetLiftY > 0.012 ? 0.04 : 0);
        const neutralShade = Math.min(1.03, fanDepthShade);
        const rivalCardTint: [number, number, number] = isBlindPick
          ? [Math.min(1.10, 1.04 * fanDepthShade), Math.min(1.08, 1.02 * fanDepthShade), Math.min(1.04, 0.98 * fanDepthShade)]
          : [neutralShade, neutralShade, neutralShade];
        const rivalRimGlow: [number, number, number] =
          glow[0] > 0 || glow[1] > 0 || glow[2] > 0
            ? glow
            : [0, 0, 0];
        pushTableCard(worldPos, euler, backUv, rivalRimGlow, cardScale, rivalCardTint);
        // Stage 12 [S12-P0-GFX-04]: Crisp golden hover/prowl frame on interactive Old Maid blind-pluck fan slots (+0 draws!)
        if (isBlindPick && (isHoveredSlot || isProwledSlot || isHintSlot || isTellSlot)) {
          pushActiveCardFrame(worldPos, fanQuat, cardScale * 1.02, isTellSlot && !isHoveredSlot ? '#F5C968' : '#FFE27A');
        }

        if (
          this.keyboardFocusTarget?.kind === 'rival_blind_slot' &&
          this.keyboardFocusTarget.key === slotKey
        ) {
          this.cardFocusFrameMesh.position.copy(worldPos);
          this.cardFocusFrameMesh.quaternion.setFromEuler(euler);
          this.cardFocusFrameMesh.scale.setScalar(cardScale);
          this.cardFocusFrameMesh.visible = true;
        }

        if (isBlindPick || (state.gameId === 'go_fish' && rival.isTargetable)) {
          this.lastRivalBlindSlotPlacements.push({
            rivalId: rival.playerId,
            slotIndex: i,
            slotCount: count,
            key: slotKey,
            worldPos: worldPos.clone(),
            worldQuat: fanQuat.clone(),
            cardScale,
            isHovered: isHoveredSlot,
          });
          this.acquireProxy(
            worldPos,
            euler,
            [CARD_WIDTH_M * cardScale, 0.008, CARD_HEIGHT_M * cardScale],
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

    inRivalFanSection = false;
    // 6. Foreground Human 3D Hand (Hi-DPI 384x540 + Drop Shadows + Legal Dimming + Prominence/Parting + Live Drag!)
    //    Tucked/hidden cleanly during Director `close_up_rival` broadcast close-ups so zero cards clip the tabletop!
    this.lastHandPlacements = [];
    this.handSpringsSettling = false;
    if (camera && state.humanHand.length > 0 && !this.directorHideHumanHand && !isIsolatedRivalPass && !suppressClassicHumanHand) {
      const stateDimFlag = (state as TableSceneVisualState & { dimUnplayableCards?: boolean })
        .dimUnplayableCards;
      const allowDim = this.dimUnplayableCards && stateDimFlag !== false;
      const playableCount = state.humanHand.filter(isHandCardPlayableFlag).length;
      const unplayableCount = state.humanHand.length - playableCount;
      const shouldDimUnplayable =
        allowDim &&
        ((playableCount > 0 && unplayableCount > 0) ||
          (state.gameId === 'crazy_eights' &&
            state.isHumanTurn &&
            state.phase === 'playing' &&
            unplayableCount > 0));

      clipIdx = this.layoutForegroundHumanHand(
        this.applyCustomOrderToHand(state.humanHand),
        camera,
        shouldDimUnplayable,
        now,
        dtSec,
        clipIdx,
        pushHandCard,
        pushHandShadow,
        pushActiveCardFrame,
        dummy,
      );
    } else {
      this.resolvedDragState = null;
      this.handSprings.clear();
    }

    // 7. 3-Phase Physical Card Flights (Vertical Unstick Peel -> Parabolic Arc & Flip -> Optional Peek-Poise & Tuck)
    // Stage 11 Round 2 (`step_318_shot_1` + `p0_01` dark Stock shadow block KILLER):
    // Never stack extra deal-flight shadows over the Stock footprint or during an active riffle cut, and cap concurrent deal shadows <= 2!
    let dealOriginShadowEmitted = false;
    let activeDealFlightShadows = 0;
    const stockShadowX = this.lastPondTopWorldPos.x;
    const stockShadowZ = this.lastPondTopWorldPos.z;
    for (const f of this.activeFlights) {
      if (f.kind === 'deal_or_play' && f.toEndpoint) {
        const liveTarget = this.resolveFlightEndpointPos(f.toEndpoint, f.card.id);
        f.toPos.copy(liveTarget.pos);
        f.toScale = liveTarget.scale;
      }

      const elapsed = now - f.startTimeMs - f.delayMs;
      if (elapsed < 0) {
        if (f.kind === 'trick_sweep') {
          pushTableCard(
            f.fromPos,
            new THREE.Euler(0, f.startRotY, f.startFaceUp ? 0 : Math.PI),
            f.startFaceUp ? getCardUvRect(f.card) : backUv,
            [0.10, 0.08, 0.02],
          );
        }
        continue;
      }

      const p = Math.min(1, Math.max(0, elapsed / f.durationMs));
      const pos = new THREE.Vector3();
      let travelDx = f.toPos.x - f.fromPos.x;
      let travelDz = f.toPos.z - f.fromPos.z;
      let bankEnv = Math.sin(p * Math.PI);
      const startSc = f.startScale ?? 1.0;
      const endSc = f.toScale ?? 1.0;
      let flightScale = THREE.MathUtils.lerp(startSc, endSc, p);

      if (f.kind === 'trick_sweep' && f.gatherPos) {
        if (p < 0.30) {
          const gp = p / 0.30;
          const gEase = 1 - Math.pow(1 - gp, 2.4);
          pos.lerpVectors(f.fromPos, f.gatherPos, gEase);
          travelDx = f.gatherPos.x - f.fromPos.x;
          travelDz = f.gatherPos.z - f.fromPos.z;
          bankEnv = Math.sin(gp * Math.PI) * 0.45;
        } else {
          const sp = (p - 0.30) / 0.70;
          const sEase = sp < 0.5 ? 2 * sp * sp : 1 - Math.pow(-2 * sp + 2, 2) / 2;
          pos.lerpVectors(f.gatherPos, f.toPos, sEase);
          if (f.lateralArc && Math.abs(f.lateralArc) > 0.0005) {
            pos.x += Math.sin(sp * Math.PI) * f.lateralArc;
          }
          // Keep North trick sweeps strictly flush on tabletop baize (never crossing Hank's chest/hooves at z=-0.43!)
          if (f.sweepSeatDir === 'north') {
            pos.z = Math.max(-0.31, pos.z);
          }
          // Stage 7 [BUG-GFX-06]: Preserve monotonic per-card Y separation throughout trick/War sweep
          // (previously Math.min(0.020, ...) flattened all sweeping cards onto the exact same Y=0.020 plane causing corner Z-fighting!)
          pos.y = pos.y + Math.sin(sp * Math.PI) * f.arcHeight;
          // Tuck cleanly beneath the tabletop rim for ALL 4 compass seats over sp=0.40..0.90 (zero floating pink-red strip!)
          if (sp > 0.40) {
            const tuckT = THREE.MathUtils.clamp((sp - 0.40) / 0.50, 0, 1);
            flightScale *= THREE.MathUtils.lerp(1.0, 0.02, tuckT);
          }
          travelDx = f.toPos.x - f.gatherPos.x;
          travelDz = f.toPos.z - f.gatherPos.z;
          bankEnv = 0;
        }
      } else if (f.isDeckOrFanPeel) {
        // Phase 1 (0..22% or 0..28% for Go Fish Pond draw): Vertical "Unstick Peel" off the top of Stock / Pond / Rival Fan!
        const peelFrac = f.isPondDraw ? 0.28 : 0.22;
        const peelLiftY = f.isPondDraw ? 0.062 : 0.032;
        const peelTopPos = f.fromPos.clone().add(new THREE.Vector3(0, peelLiftY, f.isPondDraw ? 0.018 : 0.012));
        if (p < peelFrac) {
          const pp = p / peelFrac;
          const pEase = 1 - Math.pow(1 - pp, 2.2);
          pos.lerpVectors(f.fromPos, peelTopPos, pEase);
          bankEnv = pp * (f.isPondDraw ? 0.55 : 0.35);
        } else {
          const ap = (p - peelFrac) / (1.0 - peelFrac);
          // Optional Peek-Poise deceleration near hand (0.64..0.86) so player reads the drawn card cleanly!
          const aEase = f.peekPoise
            ? ap < 0.72
              ? 1 - Math.pow(1 - ap / 0.72, 2.2) * 0.14 - 0.14
              : 0.86 + ((ap - 0.72) / 0.28) * 0.14
            : 1 - Math.pow(1 - ap, 2.8);
          const clampedEase = THREE.MathUtils.clamp(
            f.peekPoise ? 1 - Math.pow(1 - ap, 2.35) : aEase,
            0,
            1,
          );
          pos.lerpVectors(peelTopPos, f.toPos, clampedEase);
          pos.y += Math.sin(ap * Math.PI) * f.arcHeight;
          // Sync scale along the exact positional ease so cards approaching the near-lens human hand NEVER balloon giant!
          flightScale = THREE.MathUtils.lerp(startSc, endSc, clampedEase);
          if (f.peekPoise && ap > 0.45 && ap < 0.92) {
            const poiseEnv = Math.sin(((ap - 0.45) / 0.47) * Math.PI);
            pos.y += poiseEnv * 0.014;
            flightScale *= 1 + poiseEnv * 0.04;
          }
          bankEnv = Math.sin(ap * Math.PI);
        }
      } else if (f.isBlackjackShoeDeal) {
        // Authentic 2-stage Blackjack shoe exit: slides straight forward-left out of the angled chute lip (0..26%),
        // then glides swiftly across the baize into Dealer or Split-Hand slot with damped cardstock settle!
        const chuteExitPos = f.fromPos
          .clone()
          .add(new THREE.Vector3(Math.sin(BLACKJACK_SHOE_YAW_RAD) * 0.072, -0.006, Math.cos(BLACKJACK_SHOE_YAW_RAD) * 0.072));
        if (p < 0.26) {
          const cp = p / 0.26;
          pos.lerpVectors(f.fromPos, chuteExitPos, cp);
          bankEnv = cp * 0.35;
        } else {
          const gp = (p - 0.26) / 0.74;
          const gEase = 1 - Math.pow(1 - gp, 2.8);
          pos.lerpVectors(chuteExitPos, f.toPos, gEase);
          pos.y += Math.sin(gp * Math.PI) * f.arcHeight;
          flightScale = THREE.MathUtils.lerp(startSc, endSc, gEase);
          bankEnv = Math.sin(gp * Math.PI);
        }
      } else if (f.isDiscardSweep) {
        const sEase = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        pos.lerpVectors(f.fromPos, f.toPos, sEase);
        pos.y += Math.sin(p * Math.PI) * f.arcHeight;
        flightScale = THREE.MathUtils.lerp(startSc, endSc, sEase);
        if (p > 0.76) {
          // Tuck smoothly down inside the acrylic discard tray slot at the very end!
          flightScale *= THREE.MathUtils.lerp(1.0, 0.16, (p - 0.76) / 0.24);
        }
        bankEnv = Math.sin(p * Math.PI) * 0.45;
      } else {
        // Stage 4 Natural Curved Wrist-Flick Bezier Card Toss Arc (kills laser-straight robotic slide!)
        // Stage 6 #1: Go Fish monitor-to-monitor transfers bow clearly southward across open center felt so the player sees every passed card!
        const ease = 1 - Math.pow(1 - p, 2.85);
        pos.lerpVectors(f.fromPos, f.toPos, ease);
        const fDx = f.toPos.x - f.fromPos.x;
        const fDz = f.toPos.z - f.fromPos.z;
        const fLen = Math.hypot(fDx, fDz);
        if (f.isGoFishTransfer && f.isMonitorRimFlight) {
          // Stage 9 Auditor `gf3p_cpu_vs_cpu` fix: CPU-vs-CPU transfers bow a crisp +4.8cm between the two top monitors
          // strictly ABOVE the Ocean Pond (never dipping down into Hero's hand!), while Hero steals curve cleanly across open felt!
          const isCpuToCpu =
            typeof f.fromEndpoint === 'object' &&
            f.fromEndpoint !== null &&
            'rivalId' in f.fromEndpoint &&
            typeof f.toEndpoint === 'object' &&
            f.toEndpoint !== null &&
            'rivalId' in f.toEndpoint;
          const bowZ = isCpuToCpu ? 0.048 : 0.085;
          pos.z += Math.sin(p * Math.PI) * (bowZ + Math.abs(f.lateralStaggerM ?? 0) * 0.55);
          if (f.lateralStaggerM) {
            pos.x += Math.sin(p * Math.PI) * f.lateralStaggerM;
          }
        } else if (fLen > 0.08 && !(f.kind === 'deal_or_play' && (f.toEndpoint === 'human' || (!f.toEndpoint && f.toPos.z > 0.35)))) {
          const curveSign = fDx >= 0 ? 1 : -1;
          const lateralArc =
            (Math.min(0.044, fLen * 0.095) * curveSign + (f.lateralStaggerM ?? 0)) * Math.sin(ease * Math.PI);
          pos.x += (-fDz / fLen) * lateralArc;
          pos.z += (fDx / fLen) * lateralArc;
        }
        const arcPower = f.isPondDraw && f.isMonitorRimFlight ? 0.72 : 0.82;
        pos.y += Math.sin(Math.pow(p, arcPower) * Math.PI) * f.arcHeight;
        flightScale = THREE.MathUtils.lerp(startSc, endSc, ease);
        if (f.apexScaleBoost && f.apexScaleBoost > 0.001) {
          flightScale *= 1.0 + Math.sin(p * Math.PI) * f.apexScaleBoost;
        }
        bankEnv = Math.sin(ease * Math.PI) * 0.78;
      }
      if (f.settleBounce && p > 0.80) {
        const bp = (p - 0.80) / 0.20;
        pos.y += Math.sin(bp * Math.PI) * f.settleBounce;
      }

      const isTrickSweep = f.kind === 'trick_sweep';
      const aeroBankRoll = isTrickSweep ? 0 : THREE.MathUtils.clamp(-travelDx * 0.38, -0.22, 0.22) * bankEnv;
      const pondSpecTilt =
        f.isPondDraw && p < 0.34 ? -0.26 * Math.sin((p / 0.34) * Math.PI) : 0;
      const aeroGlidePitch = isTrickSweep
        ? 0
        : pondSpecTilt +
          (f.isDeckOrFanPeel && p < 0.22 ? -0.14 * (p / 0.22) : 0) +
          THREE.MathUtils.clamp(travelDz * 0.26, -0.16, 0.16) * bankEnv;
      const isHumanHandDeal =
        f.kind === 'deal_or_play' &&
        (f.toEndpoint === 'human' || (!f.toEndpoint && f.toPos.z > 0.35));
      // Keep face-down deals to the player strictly face-down across mid-table flight (only flipping face-up
      // as they settle into the player's hand at p > 0.62 -> kills brief mid-air 6♠ face-up flash on Old Maid deals!)
      const flipProgress =
        isHumanHandDeal && !f.startFaceUp && f.faceUp
          ? Math.max(0, (p - 0.62) / 0.34)
          : f.isDeckOrFanPeel
            ? Math.max(0, (p - 0.16) / 0.72)
            : p;
      const easeRot = f.isDoubleDownSnap
        ? p < 0.55
          ? 0.22 * (p / 0.55)
          : 0.22 + 0.78 * (1 - Math.pow(1 - (p - 0.55) / 0.45, 2.6))
        : 1 - Math.pow(1 - Math.min(1, flipProgress), 2.4);
      const yaw = f.startRotY + easeRot * f.spinYaw;

      let flipZ: number;
      if (!f.faceUp) {
        flipZ = Math.PI + aeroBankRoll;
      } else if (f.startFaceUp) {
        flipZ = aeroBankRoll;
      } else {
        flipZ = (1 - easeRot) * Math.PI + aeroBankRoll;
      }

      const finalPitch =
        f.endTiltX !== undefined
          ? THREE.MathUtils.lerp(aeroGlidePitch, f.endTiltX, THREE.MathUtils.smoothstep(p, 0.55, 1.0))
          : aeroGlidePitch;
      let flightEuler = new THREE.Euler(finalPitch, yaw, flipZ, 'YXZ');
      if (f.isHeroPickupPeel && camera) {
        // 340ms hero peel gliding smoothly toward your hand (capped perspective scale so it NEVER balloons giant into the lens!)
        const heroEnv = Math.sin(p * Math.PI);
        flightScale = Math.min(flightScale * (1.0 + 0.12 * heroEnv), Math.max(endSc * 1.18, 0.42));
        const camToward = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        pos.addScaledVector(camToward, 0.024 * heroEnv);
      }
      if (isHumanHandDeal && camera) {
        // Stage 7.5 [EMERG-P0-OM-05B]: Keep dealt cards strictly scale-matched to Hero's HAND_DEPTH_SCALE (0.42x)
        // as they approach the near-lens hand (kills giant A♥ / Q♠ clipping off the left edge on 25-card Old Maid deals!)
        const distToCam = pos.distanceTo(camera.position);
        const fastScaleEase = Math.pow(p, 0.42);
        flightScale = Math.min(flightScale, THREE.MathUtils.lerp(startSc, endSc, fastScaleEase));
        // Stage 12 Phase 1B [S12A-GFX-SELF-02] (`a01` giant 170% A♥/K♦ mid-air Old Maid deal cards KILLER):
        // Keep incoming human-hand deal flights strictly scale-locked <= endSc * 1.04 after p > 0.08!
        const maxPerspectiveScale =
          state.gameId === 'old_maid' && p > 0.08
            ? Math.min(endSc * 1.04, 0.44)
            : p > 0.35
              ? Math.min(endSc * 1.05, Math.max(endSc * 0.96, distToCam * 0.56))
              : THREE.MathUtils.clamp(distToCam * 0.64, endSc * 0.96, 0.92);
        flightScale = Math.min(flightScale, maxPerspectiveScale);
        const camForwardToViewer = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        pos.addScaledVector(camForwardToViewer, 0.008 * Math.sin(p * Math.PI));
        // Stage 11 (`p0_01` Hearts 6♣ left-edge deal flight clip KILLER): clamp incoming hand deal cards cleanly inside camera frustum X!
        if (p > 0.25) {
          const camLocalFlight = pos.clone().applyMatrix4(camera.matrixWorldInverse);
          const absFz = Math.max(0.28, -camLocalFlight.z);
          const visHalfHHere = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * absFz;
          const visHalfWHere = visHalfHHere * (this.viewportWidth / Math.max(1, this.viewportHeight));
          const cardHalfW = CARD_WIDTH_M * 0.52 * flightScale;
          const safeFlightLimX = Math.max(0.02, visHalfWHere - cardHalfW - visHalfWHere * 0.025);
          if (Math.abs(camLocalFlight.x) > safeFlightLimX) {
            camLocalFlight.x = THREE.MathUtils.clamp(camLocalFlight.x, -safeFlightLimX, safeFlightLimX);
            pos.copy(camLocalFlight.applyMatrix4(camera.matrixWorld));
          }
        }
        if (p > 0.55) {
          const matchSlot = this.lastHandPlacements.find((hp) => hp.hc.card.id === f.card.id);
          const targetQuat = matchSlot
            ? matchSlot.worldQuat
            : camera.quaternion
                .clone()
                .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5));
          const flightQuat = new THREE.Quaternion().setFromEuler(flightEuler);
          const settleT = THREE.MathUtils.smoothstep(p, 0.55, 1.0);
          flightQuat.slerp(targetQuat, settleT);
          flightEuler = new THREE.Euler().setFromQuaternion(flightQuat, 'YXZ');
        }
      }
      // Stage 5 C2 [Broadcast s5_04 Gus white crescent sliver FIX]:
      // Match rival-fan landing pitch EXACTLY (-PI * 0.490, 0.0° mismatch!), flatten aerodynamic bend (aeroArch/Flex)
      // to 0.0 by p = 0.62, and slide arriving rival-bound cards cleanly -0.012m BEHIND the rival's front cards along
      // their facing axis so a bowed landing card NEVER pierces forward through Gus's red card backs!
      const computeRivalFanFlightQuat = (rivalId: string): THREE.Quaternion | null => {
        const rivalAnchor = this.rivalHandAnchors.get(rivalId);
        if (!rivalAnchor) return null;
        const qYaw = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          rivalAnchor.rotY + Math.PI,
        );
        const qPitch = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          rivalAnchor.isV3GripLocked ? -Math.PI * 0.490 : -Math.PI * 0.44,
        );
        return qYaw.multiply(qPitch);
      };
      let rivalFanLandingBlend = 0;
      let rivalFanFlexFlatten = 0;
      let rivalFanDepartFlatten = 0;
      if (!f.isMonitorRimFlight && f.kind === 'deal_or_play' && typeof f.fromEndpoint === 'object' && 'rivalId' in f.fromEndpoint && p < 0.72) {
        // Stage 7.5 + Stage 12 Phase 1B [S12A-GFX-SELF-02] (`a01` Camille mid-fan shredded 6♣ triangle KILLER):
        // Peel departing Old Maid rival cards +11.8cm cleanly FORWARD ahead of the held fan, delay face-up flip until p >= 0.28
        // (zero edge-on propeller spin inside held cards!), flatten aero bend, and cap scale <= 0.78!
        const isOldMaidDepart = state.gameId === 'old_maid';
        const srcAnchor = this.rivalHandAnchors.get(f.fromEndpoint.rivalId);
        const srcQuat = computeRivalFanFlightQuat(f.fromEndpoint.rivalId);
        rivalFanDepartFlatten = isOldMaidDepart
          ? 1.0 - THREE.MathUtils.smoothstep(p, 0.48, 0.72)
          : 1.0 - THREE.MathUtils.smoothstep(p, 0.22, 0.52);
        if (srcAnchor) {
          const frontClear = isOldMaidDepart
            ? (1.0 - THREE.MathUtils.smoothstep(p, 0.45, 0.72)) * 0.118
            : (1.0 - THREE.MathUtils.smoothstep(p, 0.30, 0.55)) * 0.046;
          pos.x += Math.sin(srcAnchor.rotY) * frontClear;
          pos.z += Math.cos(srcAnchor.rotY) * frontClear;
        }
        if (isOldMaidDepart) {
          flightScale = Math.min(flightScale, 0.78);
          if (p < 0.28) {
            flightEuler = new THREE.Euler(finalPitch, yaw, Math.PI, 'YXZ');
          }
        }
        if (srcQuat && p < 0.30 && !isOldMaidDepart) {
          const peelOutT = 1.0 - THREE.MathUtils.smoothstep(p, 0.0, 0.30);
          const flightQuat = new THREE.Quaternion().setFromEuler(flightEuler);
          flightQuat.slerp(srcQuat, peelOutT);
          flightEuler = new THREE.Euler().setFromQuaternion(flightQuat, 'XYZ');
        }
      }
      if (!f.isMonitorRimFlight && f.kind === 'deal_or_play' && typeof f.toEndpoint === 'object' && 'rivalId' in f.toEndpoint && p > 0.30) {
        const dstAnchor = this.rivalHandAnchors.get(f.toEndpoint.rivalId);
        const dstQuat = computeRivalFanFlightQuat(f.toEndpoint.rivalId);
        if (dstQuat) {
          rivalFanLandingBlend = THREE.MathUtils.smoothstep(p, 0.34, 0.78);
          rivalFanFlexFlatten = THREE.MathUtils.smoothstep(p, 0.28, 0.60);
          const flightQuat = new THREE.Quaternion().setFromEuler(flightEuler);
          flightQuat.slerp(dstQuat, rivalFanLandingBlend);
          flightEuler = new THREE.Euler().setFromQuaternion(flightQuat, 'XYZ');
        }
        if (dstAnchor && p > 0.42) {
          const backTuck = THREE.MathUtils.smoothstep(p, 0.42, 0.85) * 0.012;
          pos.x -= Math.sin(dstAnchor.rotY) * backTuck;
          pos.z -= Math.cos(dstAnchor.rotY) * backTuck;
        }
      }

      const wishApexEnv =
        f.isGoldApexFlash
          ? Math.sin(THREE.MathUtils.clamp((p - 0.20) / 0.58, 0, 1) * Math.PI)
          : 0;
      const baseFlightGlow: [number, number, number] = f.endGlow
        ? f.endGlow
        : f.isPondDraw
          ? [0.26, 0.20, 0.065]
          : f.kind === 'trick_sweep'
            ? [0.16, 0.12, 0.04]
            : [0.15, 0.11, 0.035];
      const flightGlow: [number, number, number] =
        wishApexEnv > 0.02
          ? [
              Math.max(baseFlightGlow[0], 0.55 * wishApexEnv),
              Math.max(baseFlightGlow[1], 0.42 * wishApexEnv),
              Math.max(baseFlightGlow[2], 0.095 * wishApexEnv),
            ]
          : baseFlightGlow;
      const flightTint = f.endTint ?? BRIGHT_LEGAL_TINT;
      // Stage 11 Round 2 (`step_318_shot_1` + `d01_hearts` dark deal/Stock shadow block KILLER):
      // Emit AT MOST 1 soft shadow over Stock or deal-launch stack (`< 9.5cm`) & cap concurrent face-down deal flight shadows <= 2!
      if (!isRiffleActive && pos.z < 0.42 && pos.y <= 0.024 && flightScale > 0.12) {
        const isMassDealFlight =
          isHumanHandDeal || (f.kind === 'deal_or_play' && !f.faceUp && !f.startFaceUp);
        const nearStockOrigin = Math.hypot(pos.x - stockShadowX, pos.z - stockShadowZ) < 0.085;
        const nearLaunchOrigin =
          isMassDealFlight && Math.hypot(pos.x - f.fromPos.x, pos.z - f.fromPos.z) < 0.095;
        if (p <= 0.06 || nearLaunchOrigin) {
          if (!dealOriginShadowEmitted && !nearStockOrigin) {
            dealOriginShadowEmitted = true;
            pushTableCardShadow(pos.x, pos.z, yaw, flightScale, 0.008, true);
          }
        } else if (!nearStockOrigin && (!isMassDealFlight || activeDealFlightShadows < 2)) {
          if (isMassDealFlight) activeDealFlightShadows += 1;
          pushTableCardShadow(pos.x, pos.z, yaw, flightScale, Math.min(0.008, Math.max(0.004, pos.y)), true);
        }
      }
      const flexDamp = 1.0 - Math.max(rivalFanLandingBlend, rivalFanFlexFlatten, rivalFanDepartFlatten);
      const aeroCardFlex = isTrickSweep || isHumanHandDeal ? 0 : Math.sin(p * Math.PI) * 0.16 * flexDamp;
      const aeroTwist = isTrickSweep ? 0 : THREE.MathUtils.clamp(-travelDx * 0.95, -0.75, 0.75) * bankEnv * flexDamp;
      const aeroArch = isTrickSweep ? 0 : Math.sin(p * Math.PI) * 0.65 * flexDamp;
      pushTableCard(
        pos,
        flightEuler,
        f.kind === 'trick_sweep'
          ? p < 0.52 && f.startFaceUp
            ? getCardUvRect(f.card)
            : backUv
          : f.faceUp || f.startFaceUp
            ? getCardUvRect(f.card)
            : backUv,
        flightGlow,
        flightScale,
        flightTint,
        aeroCardFlex,
        aeroTwist,
        aeroArch,
      );
      // Stage 6/9: Luminous golden airborne flight rim on face-up Go Fish transfers, fishedYourWish apex bursts & high-impact face-up plays (+0 draw calls!)
      if (
        (f.isGoFishTransfer && (f.faceUp || f.startFaceUp)) ||
        wishApexEnv > 0.35 ||
        f.arrivalTone === 'crimson' ||
        f.arrivalTone === 'wild'
      ) {
        const airFrameHex =
          f.arrivalTone === 'crimson' ? '#FF5A78' : f.arrivalTone === 'wild' ? '#7CE8FF' : '#FFE27A';
        pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(flightEuler), flightScale * 1.016, airFrameHex);
      }
    }

    // 7B. Physical ~0.55s Hero Two-Packet 3D Bridged Riffle-Shuffle & Cut Animation (0 extra draw calls — reuses cardMesh pool!)
    if (this.riffleShuffleAnim) {
      const sh = this.riffleShuffleAnim;
      const p = THREE.MathUtils.clamp((now - sh.startMs) / sh.durationMs, 0, 1);
      const count = 22;
      const ox = 0.0;
      const oy = sh.origin.y + 0.004;
      const oz = 0.0;
      const splitOffsetX = 0.124;
      const cardStepY = 0.0018;
      const shScale = 1.12;

      // Stage 11 Round 2 (`step_318_shot_1` + `rc2_01` twin pitch-black riffle shadow rectangles KILLER):
      // Dynamic single-layer soft shadows track the actual split packet positions and collapse into 1 clean shadow on merge!
      const riffleSplitFrac =
        p < 0.25
          ? 1 - Math.pow(1 - p / 0.25, 2.4)
          : p < 0.72
            ? 1 - THREE.MathUtils.smoothstep(p, 0.34, 0.70)
            : 0;
      const shShadowScale = shScale * 0.94;
      if (riffleSplitFrac > 0.18) {
        const dynSplitX = splitOffsetX * riffleSplitFrac;
        pushTableCardShadow(ox - dynSplitX, oz, 0, shShadowScale, 0.008, true);
        pushTableCardShadow(ox + dynSplitX, oz, 0, shShadowScale, 0.008, true);
      } else {
        pushTableCardShadow(ox, oz, 0, shShadowScale, 0.009, true);
      }

      for (let i = 0; i < count; i += 1) {
        const isRightHalf = i % 2 === 1;
        const halfSign = isRightHalf ? 1 : -1;
        const packetRank = Math.floor(i / 2);

        let fx = ox;
        let fy = oy + i * cardStepY;
        let fz = oz;
        let rollZ = Math.PI;
        let pitchX = 0;
        let yawY = ((i % 3) - 1) * 0.018;

        if (p < 0.25) {
          const sp = p / 0.25;
          const sEase = 1 - Math.pow(1 - sp, 2.4);
          fx = ox + halfSign * splitOffsetX * sEase;
          fy = oy + packetRank * cardStepY + Math.sin(sp * Math.PI) * 0.016;
          rollZ = Math.PI - halfSign * 0.26 * sEase;
          yawY = halfSign * 0.08 * sEase;
        } else if (p < 0.72) {
          const rp = (p - 0.25) / 0.47;
          const cardStart = (i / count) * 0.52;
          const cardT = THREE.MathUtils.clamp((rp - cardStart) / 0.48, 0, 1);
          const easeT = 1 - Math.pow(1 - cardT, 2.1);
          const startX = ox + halfSign * splitOffsetX;
          const startY = oy + packetRank * cardStepY;
          const endY = oy + i * cardStepY;
          const arch = Math.sin(cardT * Math.PI);
          fx = THREE.MathUtils.lerp(startX, ox + halfSign * 0.012, easeT);
          fy = THREE.MathUtils.lerp(startY, endY, easeT) + arch * 0.088;
          fz = oz + Math.sin(i * 0.7) * 0.008 * arch;
          rollZ = Math.PI - halfSign * (0.28 * (1 - easeT) + 0.56 * arch);
          pitchX = arch * 0.14 * (isRightHalf ? 1 : -1);
          yawY = halfSign * 0.09 * (1 - easeT * 0.6);
        } else if (p < 0.84) {
          const qp = (p - 0.72) / 0.12;
          const settle = 1 - Math.pow(1 - qp, 2);
          fx = ox + halfSign * 0.012 * (1 - settle);
          fy = oy + i * cardStepY;
          yawY *= 1 - settle;
        } else {
          const cp = (p - 0.84) / 0.16;
          const isTopCutHalf = i >= count / 2;
          if (isTopCutHalf) {
            const cutArc = Math.sin(cp * Math.PI);
            const cutRank = i - count / 2;
            fx = ox + cutArc * 0.095;
            fy = THREE.MathUtils.lerp(oy + i * cardStepY, oy + cutRank * cardStepY, cp) + cutArc * 0.044;
            rollZ = Math.PI - cutArc * 0.16;
          } else {
            const liftT = THREE.MathUtils.smoothstep(cp, 0.20, 0.85);
            fy = THREE.MathUtils.lerp(oy + i * cardStepY, oy + (i + count / 2) * cardStepY, liftT);
          }
        }

        pushTableCard(
          new THREE.Vector3(fx, fy, fz),
          new THREE.Euler(pitchX, yawY, rollZ, 'YXZ'),
          backUv,
          [0.09, 0.068, 0.018],
          shScale,
        );
      }
    }

    // 7C. Classic War Spoils Domino Flip (suppressed whenever activeWarChoreo spoils_reveal fan is active -> ZERO dual-spoils Z-fight!)
    if (this.warDominoAnim && !isWarSpoilsRevealFanActive) {
      const wd = this.warDominoAnim;
      const elapsedWd = now - wd.startMs;
      if (elapsedWd >= wd.durationMs) {
        this.warDominoAnim = null;
      } else {
        const isPortraitDomino = this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
        const countWd = wd.cards.length;
        // BUG-061/062: Keep Portrait War Domino Spoils cleanly inside upper-mid arena (z <= +0.070) so J♣/J♠ NEVER cover South DRAW/WON chips!
        const dominoScale = isPortraitDomino ? 0.72 : 0.86;
        const flipDurMs = Math.max(220, Math.min(380, wd.durationMs * 0.42));
        for (let wi = 0; wi < countWd; wi += 1) {
          const card = wd.cards[wi];
          const cardAge = elapsedWd - wi * wd.staggerMs;
          const flipT = THREE.MathUtils.clamp(cardAge / flipDurMs, 0, 1);
          const easeT = flipT * flipT * (3 - 2 * flipT);
          let dx: number;
          let dz: number;
          if (isPortraitDomino) {
            // 2x3 Portrait domino grid shifted north (rows: -0.14m, -0.035m, +0.070m -> +9cm clear above South DRAW/WON medallions!)
            const col = wi % 2;
            const row = Math.floor(wi / 2) % 3;
            dx = (col === 0 ? -1 : 1) * 0.092;
            dz = (row - 1) * 0.105 - 0.035;
          } else {
            const stepX = Math.min(0.092, 0.52 / Math.max(1, countWd - 1));
            dx = (wi - (countWd - 1) * 0.5) * stepX;
            dz = 0.0;
          }
          const popY = Math.sin(flipT * Math.PI) * 0.048;
          const posY = BASE_CARD_Y + 0.008 + popY + wi * 0.0012;
          const rotZ = (1.0 - easeT) * Math.PI;
          const rotX = THREE.MathUtils.degToRad(10) * easeT;
          const isStolenRoyal = wd.stolenRoyalIds.has(card.id);
          const royalPulse = isStolenRoyal && flipT > 0.35
            ? 0.72 + 0.28 * Math.sin(now * 0.012 + wi)
            : 0;
          const glow: [number, number, number] = isStolenRoyal
            ? [0.24 * Math.max(0.65, royalPulse), 0.18 * Math.max(0.65, royalPulse), 0.04 * Math.max(0.65, royalPulse)]
            : [0.06 * easeT, 0.045 * easeT, 0.012 * easeT];
          const uv = flipT >= 0.48 ? getCardUvRect(card) : backUv;
          pushTableCardShadow(dx, dz, 0, dominoScale, 0.006 + popY * 0.5);
          pushTableCard(
            new THREE.Vector3(dx, posY, dz),
            new THREE.Euler(rotX, 0, rotZ, 'YXZ'),
            uv,
            glow,
            dominoScale,
          );
        }
      }
    }

    // 7D. Zero-Draw-Call Felt Ghost Slips (1.4s fading wake cue inside cardMesh pool — 0 extra draw calls, 0 leaks!)
    //     Stage 5 C3 + Stage 10 Extension `[S10E-GP-P0-01]` (`step_70_shot_2` duplicate 7♥ on Discard Tray KILLER):
    //     Skip any ghost slip card already showcased in `activeMicroCenterCardIds`, already inside `state.humanHand`,
    //     or currently mid-flight in `this.activeFlights` so a taken Gin Discard NEVER renders twice simultaneously!
    if (this.feltGhostSlips.length > 0) {
      this.feltGhostSlips = this.feltGhostSlips.filter((g) => now - g.startMs < g.durationMs);
      const ghostHumanHandIds = new Set(state.humanHand.map((h) => h.card.id));
      const ghostActiveFlightIds = new Set(this.activeFlights.map((f) => f.card.id));
      for (const g of this.feltGhostSlips) {
        if (
          g.card &&
          (activeMicroCenterCardIds.has(g.card.id) ||
            ghostHumanHandIds.has(g.card.id) ||
            ghostActiveFlightIds.has(g.card.id))
        ) {
          continue;
        }
        const gp = THREE.MathUtils.clamp((now - g.startMs) / g.durationMs, 0, 1);
        const fade = (1.0 - gp) * (1.0 - gp);
        const slipPos = new THREE.Vector3(
          g.worldPos.x,
          BASE_CARD_Y + 0.0014 + gp * 0.003,
          g.worldPos.z + gp * 0.016,
        );
        const ghostScale = 0.82 * (1.0 - gp * 0.18);
        const ghostTint: [number, number, number] = [
          0.78 + 0.18 * fade,
          0.84 + 0.12 * fade,
          0.80 + 0.14 * fade,
        ];
        const ghostGlow: [number, number, number] = [0.16 * fade, 0.13 * fade, 0.05 * fade];
        pushTableCard(
          slipPos,
          new THREE.Euler(0.02, gp * 0.08, g.card ? 0 : Math.PI, 'YXZ'),
          g.card ? getCardUvRect(g.card) : backUv,
          ghostGlow,
          ghostScale,
          ghostTint,
        );
      }
    }

    // 7E. PRODUCER DIRECTIVE — 3D "CARDS ARE THE STAR" MICRO-WIN SHOWCASES (+0 extra draw calls!)
    //     (1) Old Maid Pair Showcase (1.08x side-by-side dead-center proud hold w/ warm golden rim on YOUR pairs!)
    //     (2) Go Fish 4-Card Book Fan-Out (1.02x curved center-felt fan-out w/ gold sweep on YOUR Books!)
    //     (3) Classic War Captured Spoils Reveal Fan (ALL hidden burn spoils flipped face-up in a triumphant splayed arc w/ molten-gold Royals!)
    if (this.activeMicroVictory) {
      const amv = this.activeMicroVictory;
      const elMv = now - amv.startMs;
      if (elMv >= amv.durationMs) {
        this.activeMicroVictory = null;
      } else if (
        amv.beat.kind === 'old_maid_pair' ||
        amv.beat.kind === 'go_fish_book' ||
        String(amv.beat.kind) === 'gin_melds' ||
        String(amv.beat.kind) === 'gin_meld' ||
        String(amv.beat.kind) === 'gin_knock' ||
        String(amv.beat.kind) === 'gin_layoff'
      ) {
        const laydownBeat = amv.beat as unknown as {
          kind: string;
          winnerId: string;
          cards: Card[];
        };
        const isPair = laydownBeat.kind === 'old_maid_pair';
        // Stage 6 C2 [BUG-S6-C1-11]: Never render a lingering center old_maid_pair (`5♣ 5♦`) underneath an active Overhead blind-pluck fan!
        const suppressPairUnderOverheadPluck =
          isPair &&
          this.lastVisualState?.gameId === 'old_maid' &&
          this.lastVisualState.rivals.some(
            (r) =>
              Boolean(r.allowBlindSlotPick) &&
              (this.tableCamFlatten01 >= 0.25 || this.directorHiddenRivalIds.has(r.playerId)),
          );
        if (suppressPairUnderOverheadPluck) {
          this.activeMicroVictory = null;
        } else {
        const isHumanWin = laydownBeat.winnerId === 'human';
        const showcaseCards: Card[] = Array.isArray(laydownBeat.cards)
          ? laydownBeat.cards.slice(0, isPair ? 2 : 4)
          : [];
        const nShow = showcaseCards.length;
        const isPortMv = this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
        // Stage 9 Go Fish 4-Card Golden Book Slam: launch straight out of winner's live Monitor bezel (or Hero South hand)
        // into a crisp 55ms-staggered center slam + 6cm drop + damped bounce + #FFE27A gilt frames, then sweep back to winner!
        const winnerMonAnchor = isHumanWin ? null : this.resolveMonitorWorldAnchor(laydownBeat.winnerId);
        const originX = isHumanWin ? 0.0 : (winnerMonAnchor?.pos.x ?? 0.0);
        const originZ = isHumanWin ? 0.24 : (winnerMonAnchor?.pos.z ?? -0.21);
        const showScale = isPair ? 1.08 : 1.06;
        const popT = THREE.MathUtils.clamp(elMv / (isPair ? 180 : 210), 0, 1);
        const popEase = 1 - Math.pow(1 - popT, 3);
        const exitStart = amv.durationMs - (isPair ? 170 : 230);
        const exitT = elMv > exitStart ? THREE.MathUtils.clamp((elMv - exitStart) / (amv.durationMs - exitStart), 0, 1) : 0;
        const exitEase = exitT * exitT;
        const targetExitX = originX;
        const targetExitZ = originZ;
        const easelTilt = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(11), 0.03, this.tableCamFlatten01);
        const stepX = isPair ? (isPortMv ? 0.122 : 0.132) : (isPortMv ? 0.076 : 0.096);

        const airborneFlightIds = new Set<string>();
        for (const af of this.activeFlights) {
          const afElapsed = now - af.startTimeMs - af.delayMs;
          if (afElapsed >= 0 && afElapsed < af.durationMs) {
            airborneFlightIds.add(af.card.id);
          }
        }

        showcaseCards.forEach((sc, si) => {
          // Stage 5 C3 (Gameplay forensic root cause): never render showcase copy while an active flight carries the same card.id!
          if (airborneFlightIds.has(sc.id)) return;
          const centered = si - (nShow - 1) * 0.5;
          const cardPop = THREE.MathUtils.clamp((elMv - si * (isPair ? 32 : 55)) / (isPair ? 180 : 185), 0, 1);
          const cEase = 1 - Math.pow(1 - cardPop, 3);
          const slamDropY = !isPair ? (1 - cEase) * 0.062 : 0;
          const slamImpactBounce =
            !isPair && cardPop > 0.62 && cardPop < 1.0
              ? Math.sin(((cardPop - 0.62) / 0.38) * Math.PI) * 0.010
              : 0;
          const homeX = centered * stepX;
          const homeZ = (isPair ? -0.008 : -0.012) + centered * centered * (isPair ? 0.004 : 0.011);
          const enterX = isPair ? homeX * (0.70 + 0.30 * cEase) : THREE.MathUtils.lerp(originX + centered * 0.022, homeX, cEase);
          const enterZ = isPair ? homeZ : THREE.MathUtils.lerp(originZ, homeZ, cEase);
          const liveX = THREE.MathUtils.lerp(enterX, targetExitX + homeX * 0.25, exitEase);
          const liveZ = THREE.MathUtils.lerp(enterZ, targetExitZ, exitEase);
          const liveY =
            BASE_CARD_Y +
            Math.sin(easelTilt) * CARD_HEIGHT_M * showScale * 0.5 +
            (isPair ? 0.022 : 0.018) * popEase * (1 - exitEase) +
            (isPair ? Math.sin(cEase * Math.PI) * 0.018 : slamDropY + slamImpactBounce) +
            si * 0.0024;
          const liveScale = showScale * THREE.MathUtils.lerp(isPair ? 0.86 + 0.14 * cEase : 1.12 - 0.12 * cEase, 0.78, exitEase);
          const liveYaw = isPair
            ? (si === 0 ? 0.085 : -0.085) * (1 - exitEase)
            : -centered * 0.088 * (1 - exitEase);
          const sweepWave = 0.68 + 0.32 * Math.sin(now * 0.012 - si * 0.85);
          const mvGlow: [number, number, number] = isHumanWin
            ? [0.34 * sweepWave, 0.25 * sweepWave, 0.060 * sweepWave]
            : [0.18 * sweepWave, 0.13 * sweepWave, 0.036 * sweepWave];
          const euler = new THREE.Euler(easelTilt * (1 - exitEase * 0.5), liveYaw, 0, 'YXZ');
          const pos = new THREE.Vector3(liveX, liveY, liveZ);
          if (!isPair && exitEase < 0.25 && cEase > 0.7) {
            pushActiveCardFrame(
              pos.clone().add(new THREE.Vector3(0, 0.0022, 0)),
              new THREE.Quaternion().setFromEuler(euler),
              liveScale * 1.015,
              isHumanWin ? '#FFE27A' : '#E5B95C',
            );
          }
          pushTableCardShadow(liveX, liveZ, liveYaw, liveScale, 0.014 + si * 0.002);
          if (handHiDpiUvs?.has(sc.id)) {
            pushHandCard(pos, euler, sc, mvGlow, liveScale, BRIGHT_LEGAL_TINT, false, 0);
          } else {
            pushTableCard(pos, euler, getCardUvRect(sc), mvGlow, liveScale, BRIGHT_LEGAL_TINT);
          }
          if (isHumanWin && exitT < 0.45) {
            pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), liveScale, '#FFE27A');
          }
        });
        }
      }
    }

    // Stage 5 (#13): Dedicated War 4th-Card Champion Hero Split Reveal + Face-Up Spoils Hold (stays readable until tap-to-collect!)
    if (isWarFourthRevealActive && warFourthExt && warFourthExt.heroCard && warFourthExt.rivalCard) {
      const el4 = Math.max(0, now - this.warFourthStartMs);
      const isPort4 = this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
      const champPop = 1 - Math.pow(1 - THREE.MathUtils.clamp(el4 / 260, 0, 1), 3);
      const easelTilt4 = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(10), 0.02, this.tableCamFlatten01);
      const heroWon4 = warFourthExt.winnerId === 'human';
      const rivalWon4 = Boolean(warFourthExt.winnerId && warFourthExt.winnerId !== 'human');
      const champScaleBase = isPort4 ? 0.90 : 1.02;
      const champRowZ = isPort4 ? -0.082 : -0.078;
      const champSepX = isPort4 ? 0.064 : 0.098;

      const emitChampCard = (card: Card, xPos: number, isWinner: boolean, isLoser: boolean, yawSign: number) => {
        const smWar = sampleSlowMoHover(card.id, xPos, champRowZ);
        const sc = champScaleBase * (isWinner ? 1.05 : 0.96) * smWar.scaleMul;
        const yPos = BASE_CARD_Y + 0.018 + (isWinner ? 0.012 : 0) * champPop + Math.sin(easelTilt4) * CARD_HEIGHT_M * sc * 0.5 + smWar.liftY;
        const pos = new THREE.Vector3(xPos, yPos, champRowZ);
        const euler = new THREE.Euler(easelTilt4 + smWar.tiltAddX, yawSign * 0.045 + smWar.yawAdd, 0, 'YXZ');
        const glow: [number, number, number] = smWar.active ? smWar.glowAdd : isWinner ? [0.38, 0.28, 0.07] : [0.04, 0.03, 0.01];
        const tint = isLoser ? spotlightDimTint : BRIGHT_LEGAL_TINT;
        pushTableCardShadow(pos.x + (smWar.active ? 0.008 : 0), pos.z + (smWar.active ? 0.010 : 0), yawSign * 0.045 + smWar.yawAdd, sc, 0.016 + smWar.liftY, true);
        if (handHiDpiUvs?.has(card.id)) {
          pushHandCard(pos, euler, card, glow, sc, tint, false, 0);
        } else {
          pushTableCard(pos, euler, getCardUvRect(card), glow, sc, tint);
        }
        if (isWinner || smWar.active) {
          pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), sc * 1.02, '#FFE066');
        }
      };
      emitChampCard(warFourthExt.heroCard, -champSepX, heroWon4, rivalWon4, 1);
      emitChampCard(warFourthExt.rivalCard, champSepX, rivalWon4, heroWon4, -1);

      // Stage 5 C3 (`Plate 16` + Gameplay `s5c2_03` + Exec Driver `07_war` + Auditor `c2_10` 18-card Double War FIX):
      // Face-up fanned spoils cleanly centered BELOW the 4th-card duel (zero collision with flanking draw decks!),
      // automatically splitting > 6 spoils into 2 crisp unburied rows (up to 16 cards for Double War)!
      const rawSpoils = (warFourthExt.spoilsCards ?? []).filter(
        (c) => c && c.id !== warFourthExt.heroCard?.id && c.id !== warFourthExt.rivalCard?.id,
      ).slice(0, 16);
      if (rawSpoils.length > 0) {
        const twoRows4 = rawSpoils.length > 6;
        const row1Count = twoRows4 ? Math.ceil(rawSpoils.length / 2) : rawSpoils.length;
        const row2Count = twoRows4 ? rawSpoils.length - row1Count : 0;
        const spoilSc = isPort4
          ? twoRows4
            ? 0.56
            : rawSpoils.length > 4
              ? 0.64
              : 0.70
          : twoRows4
            ? 0.68
            : 0.78;
        // Stage 5 C4/C5 (`[BUG-C4-P2-01A]` Double War 18-card spoils outer-left `9♠`/`4♦` grazing x=0 FIX):
        // Pull 2-row Portrait spoils spread ~8% inward (`0.242` vs `0.280`) while keeping 1-row 6-card spoils spacious (`0.272`)!
        const maxSpan = isPort4 ? (twoRows4 ? 0.242 : 0.272) : 0.44;
        rawSpoils.forEach((scard, si) => {
          const inRow2 = twoRows4 && si >= row1Count;
          const rowIdx = inRow2 ? si - row1Count : si;
          const rowLen = inRow2 ? row2Count : row1Count;
          const stepX = Math.min(isPort4 ? (twoRows4 ? 0.048 : 0.056) : 0.078, maxSpan / Math.max(1, rowLen - 1));
          const centered = rowIdx - (rowLen - 1) * 0.5;
          const flipT = THREE.MathUtils.clamp((el4 - 100 - si * 34) / 220, 0, 1);
          const flipEase = flipT * flipT * (3 - 2 * flipT);
          const showFace = flipT >= 0.45;
          const sx = centered * stepX;
          const baseRowZ = twoRows4
            ? inRow2
              ? isPort4
                ? 0.132
                : 0.146
              : isPort4
                ? 0.052
                : 0.056
            : isPort4
              ? 0.074
              : 0.078;
          const sz = baseRowZ + centered * centered * 0.0022;
          // Stage 5 C5 (`[C4-GFX-02A]` `07_war_4thcard` A♦ royal Y-lift covering 8♦ top-left index FIX):
          // Keep spoils Y strictly monotonic left-to-right (`rowIdx * 0.0018`, ZERO royal Y-jump over right neighbor!) so ALL 6/6 corner indices read 100% crisp!
          const isRoyal = scard.rank >= 12;
          const sy = BASE_CARD_Y + 0.010 + (inRow2 ? 0.006 : 0) + Math.sin(flipT * Math.PI) * 0.028 + rowIdx * 0.0018;
          const syaw = -centered * 0.026;
          const euler = new THREE.Euler(THREE.MathUtils.degToRad(9) * flipEase, syaw, (1 - flipEase) * Math.PI, 'YXZ');
          const pos = new THREE.Vector3(sx, sy, sz);
          if (rowIdx === 0 || rowIdx === rowLen - 1 || rowIdx % 2 === 0) {
            pushTableCardShadow(sx, sz, syaw, spoilSc, 0.008, true);
          }
          const glow: [number, number, number] = isRoyal ? [0.24, 0.18, 0.04] : [0.06, 0.05, 0.014];
          pushTableCard(pos, euler, showFace ? getCardUvRect(scard) : backUv, glow, spoilSc, BRIGHT_LEGAL_TINT);
          if (isRoyal && showFace) {
            pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), spoilSc, '#FFE27A');
          }
        });
      }
      // Make the entire War 4th-card spoils mat directly tappable to collect!
      this.acquireProxy(
        new THREE.Vector3(0, 0.03, 0.0),
        new THREE.Euler(0, 0, 0),
        [0.34, 0.08, 0.28],
        { kind: 'pond', key: 'pond', slotIndex: 0 },
      );
    } else if (isWarSpoilsRevealFanActive && this.activeWarChoreo) {
      const wc = this.activeWarChoreo.state;
      const spoils = (wc.capturedCards ?? []).slice(0, 12);
      const royalIds = new Set((wc.highlightRoyals ?? []).map((c) => c.id));
      const totalDur = Math.max(1250, wc.revealDurationMs ?? 1550);
      const elW = now - this.activeWarChoreo.stageStartMs;
      const isPortW = this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
      const isHumanSpoils = wc.winnerId === 'human';
      const sweepStart = totalDur - 240;
      const sweepT = elW > sweepStart ? THREE.MathUtils.clamp((elW - sweepStart) / 240, 0, 1) : 0;
      const sweepEase = sweepT * sweepT;
      const destX = isHumanSpoils ? 0.132 : -0.132;
      const destZ = isHumanSpoils ? 0.214 : -0.214;
      const twoRowSpoils = isPortW && spoils.length > 4;
      const baseSc = isPortW ? (twoRowSpoils ? 0.58 : 0.70) : 0.88;
      const flipDur = 270;

      spoils.forEach((sc, wi) => {
        const flipT = THREE.MathUtils.clamp((elW - wi * 42) / flipDur, 0, 1);
        const flipEase = flipT * flipT * (3 - 2 * flipT);
        let fanX: number;
        let fanZ: number;
        let fanYaw: number;
        if (twoRowSpoils) {
          const topCount = Math.ceil(spoils.length / 2);
          const inTop = wi < topCount;
          const rowN = inTop ? topCount : spoils.length - topCount;
          const colIdx = inTop ? wi : wi - topCount;
          const centered = colIdx - (rowN - 1) * 0.5;
          // Stage 12 [S12-P0-GFX-03 / Broadcast p0_06b]: Center 2-row Portrait spoils cleanly in mid felt (-0.078 / +0.038, span <= 0.226m, maxZ <= 0.042)
          // strictly BELOW the north-corner flanking draw decks (z = -0.224) -> 0px deck collision & 0px inter-row overlap!
          const stepX = Math.min(0.058, 0.226 / Math.max(1, rowN - 1));
          fanX = centered * stepX;
          fanZ = (inTop ? -0.078 : 0.038) + centered * centered * 0.002;
          fanYaw = -centered * 0.026;
        } else {
          const centered = wi - (spoils.length - 1) * 0.5;
          const maxSpan = isPortW ? 0.24 : 0.50;
          const stepX = Math.min(isPortW ? 0.076 : 0.104, maxSpan / Math.max(1, spoils.length - 1));
          fanX = centered * stepX;
          fanZ = (isPortW ? 0.008 : 0.014) + centered * centered * 0.003;
          fanYaw = -centered * 0.030;
        }
        // Stage 5 C5 (`[C4-GFX-02A]`): Keep War spoils Y strictly monotonic left-to-right (zero royal Y-jump or 1.05x width overlap over right neighbor!)
        const isRoyal = royalIds.has(sc.id) || sc.rank >= 12;
        const royalLift = 0;
        const posX = THREE.MathUtils.lerp(fanX, destX, sweepEase);
        const posZ = THREE.MathUtils.lerp(fanZ, destZ, sweepEase);
        const popY = Math.sin(flipT * Math.PI) * 0.044;
        const posY = BASE_CARD_Y + 0.014 + popY + wi * 0.0018;
        const rotZ = (1 - flipEase) * Math.PI;
        const rotX = THREE.MathUtils.degToRad(11) * flipEase * (1 - sweepEase);
        const liveSc = THREE.MathUtils.lerp(baseSc, 0.78, sweepEase);
        const royalPulse = isRoyal ? 0.78 + 0.22 * Math.sin(now * 0.014 + wi) : 0;
        const glow: [number, number, number] = isRoyal
          ? [0.32 * royalPulse, 0.24 * royalPulse, 0.05 * royalPulse]
          : [0.09 * flipEase, 0.07 * flipEase, 0.018 * flipEase];
        const showFace = flipT >= 0.48;
        const euler = new THREE.Euler(rotX, fanYaw * (1 - sweepEase), rotZ, 'YXZ');
        const pos = new THREE.Vector3(posX, posY, posZ);
        pushTableCardShadow(posX, posZ, fanYaw, liveSc, 0.008 + popY * 0.5 + royalLift);
        if (showFace && handHiDpiUvs?.has(sc.id) && flipT >= 0.92) {
          pushHandCard(pos, euler, sc, glow, liveSc, BRIGHT_LEGAL_TINT, false, 0);
        } else {
          pushTableCard(pos, euler, showFace ? getCardUvRect(sc) : backUv, glow, liveSc, BRIGHT_LEGAL_TINT);
        }
        if (isRoyal && showFace && sweepT < 0.35) {
          pushActiveCardFrame(pos, new THREE.Quaternion().setFromEuler(euler), liveSc, '#FFE27A');
        }
      });
    }

    // 7. Live Bidirectional Table-to-Hand Pulled Card (Stock / Discard / Pond / Neighbor Fan -> Chosen Hand Slot!)
    if (this.pulledTableCard && camera) {
      const pull = this.pulledTableCard;
      let srcPos = this.lastPondTopWorldPos.clone();
      if (pull.sourceKind === 'discard') {
        srcPos = this.lastDiscardTopWorldPos.clone();
      } else if (pull.sourceKind === 'pond' && pull.pondSlot !== undefined) {
        srcPos = (this.lastPondSlotPositions[pull.pondSlot] ?? this.lastPondTopWorldPos).clone();
      } else if (
        pull.sourceKind === 'rival_blind_slot' &&
        pull.rivalId &&
        pull.rivalSlotIndex !== undefined
      ) {
        srcPos = (
          this.lastRivalSlotPositions.get(`${pull.rivalId}:${pull.rivalSlotIndex}`) ??
          new THREE.Vector3(0, 0.14, -0.46)
        ).clone();
      }

      const vw = Math.max(320, this.viewportWidth);
      const vh = Math.max(240, this.viewportHeight);
      const touchLiftPx = pull.isTouch ? 42 : 0;
      const ndcX = (pull.clientX / vw) * 2 - 1;
      const ndcY = -((pull.clientY - touchLiftPx) / vh) * 2 + 1;
      const nearDist = 0.78;
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const halfH = Math.tan(vFovRad * 0.5) * nearDist;
      const halfW = halfH * camera.aspect;
      const targetCamPos = new THREE.Vector3(ndcX * halfW, ndcY * halfH, -nearDist);
      const targetWorldPos = targetCamPos.clone().applyMatrix4(camera.matrixWorld);

      const pullDistPx = Math.hypot(pull.dxPx, pull.dyPx);
      const blend = THREE.MathUtils.clamp(pullDistPx / 95, 0.15, 1.0);
      const livePos = srcPos.clone().lerp(targetWorldPos, blend);
      livePos.y = Math.max(0.055, livePos.y);

      const pullRoll = THREE.MathUtils.clamp(-pull.dxPx * 0.0022, -0.22, 0.22);
      const pullPitch = THREE.MathUtils.clamp(pull.dyPx * 0.0018, -0.18, 0.22);
      const showFace = Boolean(pull.faceUpCard);

      // Compute hovered insertion slot 0..N in foreground hand whenever pulled into lower 48% of viewport
      if (pull.clientY >= vh * 0.50 && this.lastHandPlacements.length > 0) {
        const invCam = camera.matrixWorld.clone().invert();
        const slotXs = this.lastHandPlacements.map(
          (hp) => hp.worldPos.clone().applyMatrix4(invCam).x,
        );
        let ins = slotXs.length;
        for (let s = 0; s < slotXs.length; s += 1) {
          if (targetCamPos.x < slotXs[s]) {
            ins = s;
            break;
          }
        }
        this.resolvedPulledInsertSlot = ins;
      } else {
        this.resolvedPulledInsertSlot = null;
      }

      pushTableCard(
        livePos,
        new THREE.Euler(pullPitch, 0, showFace ? pullRoll : Math.PI + pullRoll, 'YXZ'),
        showFace && pull.faceUpCard ? getCardUvRect(pull.faceUpCard) : backUv,
        [0.20, 0.15, 0.05],
        THREE.MathUtils.lerp(0.84, 0.96, blend),
      );
    }

    this.cardMesh.count = cardIdx;
    this.cardMesh.visible = cardIdx > 0;
    this.cardMesh.instanceMatrix.needsUpdate = true;
    this.uvRectAttr.needsUpdate = true;
    this.glowAttr.needsUpdate = true;
    this.tintAttr.needsUpdate = true;
    this.cornerSqueezeAttr.needsUpdate = true;
    this.cardFlexAttr.needsUpdate = true;

    // [BUG-RM3-06] Hide off-frame foreground Hero hand, shadows, active frames & wax seals during Dual Monitor / PiP isolated rival passes (saves 4-6 draw calls!)
    this.handCardMesh.count = handIdx;
    this.handCardMesh.visible = handIdx > 0 && !isIsolatedRivalPass;
    this.handCardMesh.instanceMatrix.needsUpdate = true;
    this.handUvRectAttr.needsUpdate = true;
    this.handGlowAttr.needsUpdate = true;
    this.handTintAttr.needsUpdate = true;
    this.handCornerSqueezeAttr.needsUpdate = true;
    this.handCardFlexAttr.needsUpdate = true;

    this.handShadowMesh.count = shadowIdx;
    this.handShadowMesh.visible = shadowIdx > 0 && !isIsolatedRivalPass;
    this.handShadowMesh.instanceMatrix.needsUpdate = true;

    this.activeCardFrameMesh.count = frameIdx;
    this.activeCardFrameMesh.visible = frameIdx > 0 && !isIsolatedRivalPass;
    this.activeCardFrameMesh.instanceMatrix.needsUpdate = true;
    if (frameIdx > 0 && this.activeCardFrameMesh.instanceColor) {
      this.activeCardFrameMesh.instanceColor.needsUpdate = true;
    }

    this.brassClipMesh.count = clipIdx;
    this.brassClipMesh.instanceMatrix.needsUpdate = true;

    this.waxSealMesh.count = sealIdx;
    this.waxSealMesh.visible = sealIdx > 0 && !isIsolatedRivalPass;
    this.waxSealMesh.instanceMatrix.needsUpdate = true;
    this.waxSealUvAttr.needsUpdate = true;
  }

  private layoutForegroundHumanHand(
    hand: VisualHandCard[],
    camera: THREE.PerspectiveCamera,
    shouldDimUnplayable: boolean,
    nowMs: number,
    dtSec: number,
    startClipIdx: number,
    pushHandCard: (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      card: Card,
      glow: [number, number, number],
      scale: number,
      tint: [number, number, number],
      faceDown?: boolean,
      cornerSqueezeOverride?: number,
      flexTwist?: number,
      flexArch?: number,
    ) => void,
    pushHandShadow: (
      cardWorldPos: THREE.Vector3,
      cardWorldQuat: THREE.Quaternion,
      localOffsetX: number,
      localOffsetY: number,
      localOffsetZ: number,
      scaleX: number,
      scaleZ: number,
    ) => void,
    pushActiveCardFrame: (
      cardWorldPos: THREE.Vector3,
      cardWorldQuat: THREE.Quaternion,
      scale: number,
      hexColor: string,
    ) => void,
    dummy: THREE.Object3D,
  ): number {
    if (
      this.lastVisualState?.gameId === 'classic_war' &&
      hand.length <= 1 &&
      hand.every((h) => Boolean(h.faceDown))
    ) {
      // In authentic Face-Down Classic War, all 26 cards sit strictly in your 3D face-down table deck (pond) — zero floating mid-air hand cards!
      this.lastHandPlacements = [];
      return startClipIdx;
    }
    camera.updateMatrixWorld();
    const aspect = this.viewportWidth / Math.max(1, this.viewportHeight);
    const isPortrait = aspect < 0.85;
    const isShortLandscape = aspect > 1.55 && this.viewportHeight < 520;

    // Never hard-snap hand springs on FOV glides (smooth spring convergence across broadcast camera cuts!)
    const layoutSig = `${this.viewportWidth}x${this.viewportHeight}|${this.handFocused}`;
    const snapSpringsThisFrame = layoutSig !== this.lastLayoutSignature;
    this.lastLayoutSignature = layoutSig;

    // Smoothly damp foreground hand dip (-28px/-22px rival turn dip, -180px Table-Cam dive!)
    if (snapSpringsThisFrame) {
      this.currentHandDipPx = this.targetHandDipPx;
    } else {
      const dipDiff = this.targetHandDipPx - this.currentHandDipPx;
      if (Math.abs(dipDiff) > 0.35) {
        this.currentHandDipPx += dipDiff * (1 - Math.exp(-dtSec * 14));
        this.handSpringsSettling = true;
      } else {
        this.currentHandDipPx = this.targetHandDipPx;
      }
    }

    const isDesktopCenterPileGame =
      !isPortrait &&
      !isShortLandscape &&
      (this.lastVisualState?.gameId === 'gin_rummy' ||
        this.lastVisualState?.gameId === 'crazy_eights');
    const dist = isPortrait
      ? this.handFocused
        ? 0.88
        : 0.94
      : isShortLandscape
        ? 0.84
        : isDesktopCenterPileGame
          ? 0.88
          : this.handFocused
            ? 0.82
            : 0.88;
    const halfVisH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
    const halfVisW = halfVisH * aspect;

    // Prune spring cache entries for cards no longer in hand
    const liveCardIds = new Set(hand.map((h) => h.card.id));
    for (const cachedId of [...this.handSprings.keys()]) {
      if (!liveCardIds.has(cachedId)) {
        this.handSprings.delete(cachedId);
      }
    }

    // Single-Row Curved 3D Thumb-Scrub Fan on Portrait (Balatro / Marvel Snap feel):
    // - 1..15 cards (Go Fish 11c, Gin 11c draw, Old Maid 13c, Hearts 13c deal!): ONE smooth sweeping curved 3D arc
    //   grounded cleanly along the bottom edge so Go Fish Pond & Old Maid donor fans stay 100% unobstructed!
    // - >= 16 cards ONLY: concentric curved 2-tier arc fallback for huge late-game hands!
    const isEyesOverCardsPeekDip = isPortrait && this.currentHandDipPx <= -12 && this.currentHandDipPx > -24;
    const useTwoTier = isPortrait && hand.length >= 16;
    const zStep = isPortrait ? (hand.length >= 11 ? 0.0036 : 0.0042) : 0.0050;
    const isPortraitGinSingle =
      isPortrait && !useTwoTier && this.lastVisualState?.gameId === 'gin_rummy';
    const archDrop = isPortrait
      ? useTwoTier
        ? 0.028
        : hand.length <= 2
          ? 0.010
          : isPortraitGinSingle && hand.length >= 9
            ? 0.036
            : hand.length >= 11
              ? 0.044
              : 0.052
      : isShortLandscape
        ? this.lastVisualState?.gameId === 'gin_rummy'
          ? 0.016
          : 0.024
        : isDesktopCenterPileGame
          ? 0.020
          : hand.length >= 10
            ? 0.056
            : 0.036;
    const FRAME_PAD_M = 0.0074;

    const computeCardHalfExtents = (effScale: number, rollAbs: number, hasFrame = false) => {
      const w = CARD_WIDTH_M + (hasFrame ? FRAME_PAD_M : 0);
      const h = CARD_HEIGHT_M + (hasFrame ? FRAME_PAD_M : 0);
      return {
        hx: (w * 0.5 * Math.cos(rollAbs) + h * 0.5 * Math.sin(rollAbs)) * effScale,
        hy: (h * 0.5 * Math.cos(rollAbs) + w * 0.5 * Math.sin(rollAbs)) * effScale,
      };
    };

    const splitHandIntoTiers = (cards: VisualHandCard[]): [VisualHandCard[], VisualHandCard[]] => {
      if (!useTwoTier) return [[], cards];
      const maxPerRow = Math.ceil(cards.length / 2);
      return [cards.slice(0, maxPerRow), cards.slice(maxPerRow)];
    };

    let [baseBackCards, baseFrontCards] = splitHandIntoTiers(hand);
    const twoTierMaxLen = useTwoTier
      ? Math.max(baseBackCards.length, baseFrontCards.length)
      : hand.length;
    const baseRowScale = useTwoTier
      ? twoTierMaxLen >= 7
        ? 0.504
        : this.handFocused
          ? 0.64
          : 0.61
      : isShortLandscape
        ? this.lastVisualState?.gameId === 'gin_rummy' && hand.length >= 9
          ? 0.56
          : this.lastVisualState?.gameId === 'old_maid'
            ? hand.length >= 16
              ? 0.48
              : 0.56
            : hand.length >= 11
              ? 0.66
              : this.lastVisualState?.gameId === 'crazy_eights'
                ? 0.56
                : this.lastVisualState?.gameId === 'go_fish'
                  ? 0.78
                  : 0.78
        : isPortrait
          ? hand.length >= 13
            ? 0.535
            : hand.length >= 11
              ? 0.568
              : hand.length >= 9
                ? 0.60
                : hand.length >= 7
                  ? isEyesOverCardsPeekDip
                    ? 0.60
                    : 0.64
                  : hand.length >= 6
                    ? isEyesOverCardsPeekDip
                      ? 0.65
                      : 0.72
                    : this.lastVisualState?.gameId === 'crazy_eights'
                      ? hand.length <= 2
                        ? 0.65
                        : this.handFocused
                          ? 0.69
                          : 0.67
                      : hand.length <= 2
                        ? 0.74
                        : this.handFocused
                          ? 0.86
                          : 0.83
          : isDesktopCenterPileGame
            ? this.lastVisualState?.gameId === 'gin_rummy'
              ? 0.54
              : 0.60
            : this.lastVisualState?.gameId === 'old_maid' && hand.length >= 16
              ? 0.54
              : hand.length >= 11
                ? 0.665
                : this.handFocused
                  ? 0.90
                  : 0.87;

    // Concentric gently curved 2-Tier Portrait fanned arcs (NEVER flat straight spreadsheet rows!):
    // Stage 4 C4 `[BUG-S4-C2-02B]`: Lifted cleanly above 54px obsidian bottom bar + 24px OS safe-area (82px total -> maxY <= 912px!)
    const twoTierBackYFrac = 0.420;
    const twoTierFrontYFrac = 0.715;
    // Exact camera.view.offsetY compensation: when TableStage shifts the 3D table vertically with setViewOffset
    // (e.g. -65..-109px to dock tables under 2-Up/3-Up Studio Monitors), camera-space foreground hand cards MUST
    // counter-shift by -offsetY/fullHeight so Hero's hand stays locked above the bottom bar instead of plunging behind it!
    const camViewOffYNorm =
      camera.view && camera.view.enabled && camera.view.fullHeight > 0
        ? camera.view.offsetY / camera.view.fullHeight
        : 0;

    const computeRowBaselineSlots = (
      cardsInRow: VisualHandCard[],
      rowYFrac: number,
      zDepthOffset: number,
      cardScale: number,
    ) => {
      const n = cardsInRow.length;
      const maxRoll = isPortrait
        ? useTwoTier
          ? 0.132
          : n >= 11
            ? 0.185
            : n >= 7
              ? 0.235
              : 0.250
        : isShortLandscape
          ? 0.135
          : isDesktopCenterPileGame
            ? this.lastVisualState?.gameId === 'gin_rummy'
              ? 0.140
              : 0.155
            : n >= 10
              ? 0.255
              : 0.215;
      const closestLz = Math.max(0.35, dist - zDepthOffset - Math.max(1, n) * zStep - 0.032);
      const visHalfW = halfVisW * (closestLz / dist);
      const visHalfH = halfVisH * (closestLz / dist);
      const ext = computeCardHalfExtents(cardScale, maxRoll, false);
      // Stage 10 Extension [S10E-GFX-03]: Larger readable Landscape cards cleanly above the bottom dock while uncovering Stock/Discard/Ocean Pond!
      const isShortLandHearts = isShortLandscape && this.lastVisualState?.gameId === 'hearts';
      const isShortLandCrazy8 = isShortLandscape && this.lastVisualState?.gameId === 'crazy_eights';
      const isShortLandGoFish = isShortLandscape && this.lastVisualState?.gameId === 'go_fish';
      const isShortLandGin = isShortLandscape && this.lastVisualState?.gameId === 'gin_rummy';
      const isShortLandOldMaid = isShortLandscape && this.lastVisualState?.gameId === 'old_maid';
      const padLeft = visHalfW * (isPortrait ? (useTwoTier ? 0.008 : n >= 11 ? 0.024 : 0.030) : isShortLandGin ? 0.065 : isShortLandscape ? 0.115 : n >= 11 ? 0.165 : 0.045);
      const padRight = visHalfW * (isPortrait ? (useTwoTier ? 0.008 : n >= 11 ? 0.024 : 0.030) : isShortLandGin ? 0.065 : isShortLandscape ? 0.115 : n >= 11 ? 0.165 : 0.045);
      // Stage 12 Phase 1B (`S12-PRE-02` Gin 915x412 `0.088` + `[S12A-07]` Old Maid `0.172` lifting 3P/4P 915x412 hand cleanly above bottom rail!):
      const padY = visHalfH * (isShortLandHearts ? 0.195 : isShortLandCrazy8 ? 0.178 : isShortLandGoFish ? 0.145 : isShortLandGin ? 0.088 : isShortLandOldMaid ? 0.172 : isShortLandscape ? 0.155 : isPortrait ? (useTwoTier ? 0.145 : isPortraitGinSingle ? 0.112 : n >= 11 ? 0.142 : 0.148) : isDesktopCenterPileGame ? 0.135 : n >= 11 ? 0.098 : 0.065);
      const viewOffsetCompYSlot = -camViewOffYNorm * (2 * visHalfH);
      const maxDownY = Math.max(0.05, visHalfH - ext.hy - archDrop - padY);
      const centerY = -Math.min(halfVisH * rowYFrac, maxDownY) + viewOffsetCompYSlot;
      const hardSpan = Math.max(0.02, 2.0 * visHalfW - 2.0 * ext.hx - padLeft - padRight);
      // Stage 12 [CRITIC-S12-GFX-02 / step_36]: Keep 25-card Landscape/Desktop Old Maid hands cleanly bounded inside the green baize width!
      const desiredSpan = isPortrait
        ? hardSpan
        : isShortLandOldMaid && n >= 15
          ? hardSpan * 0.80
          : isShortLandscape
            ? hardSpan * 0.97
            : Math.min(hardSpan, halfVisW * (this.lastVisualState?.gameId === 'old_maid' && n >= 15 ? 1.16 : n >= 11 ? 1.24 : n >= 10 ? 1.56 : 1.48));
      const dense = n >= 6;
      const minStep = (isPortrait ? 0.084 : 0.086) * cardScale;
      let cursor = 0;
      const rawX: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (i > 0) {
          const sameGroup = cardsInRow[i].groupId === cardsInRow[i - 1].groupId;
          const nat = dense
            ? sameGroup
              ? minStep
              : minStep * 1.03
            : sameGroup
              ? Math.max(minStep, 0.072 * cardScale)
              : Math.max(minStep * 1.14, 0.098 * cardScale);
          cursor += nat;
        }
        rawX.push(cursor);
      }
      const total = cursor || 0.001;
      const compress = total > desiredSpan ? desiredSpan / total : 1.0;
      const slotLx = cardsInRow.map((_, i) => (rawX[i] - total * 0.5) * compress);
      return { centerY, zDepthOffset, slotLx };
    };

    // Resolve live pointer drag across BOTH rows (supports cross-row 2-tier preview & top-of-hand play-zone threshold!)
    let activeDragCardId: string | null = null;
    let activeDragGoalCam: { lx: number; ly: number; isPlayZoneReady: boolean } | null = null;
    let previewHand = hand;

    if (!this.dragInputState) {
      this.resolvedDragState = null;
    } else {
      const fullOrdered = useTwoTier ? [...baseBackCards, ...baseFrontCards] : hand;
      const grabbedGlobalIdx = fullOrdered.findIndex(
        (h) =>
          h.card.id === this.dragInputState!.cardId ||
          h.clickKey === this.dragInputState!.cardId,
      );
      if (grabbedGlobalIdx < 0) {
        this.resolvedDragState = null;
      } else {
        const grabbedHc = fullOrdered[grabbedGlobalIdx];
        activeDragCardId = grabbedHc.card.id;

        if (useTwoTier) {
          const backBase = computeRowBaselineSlots(baseBackCards, twoTierBackYFrac, -0.045, baseRowScale);
          const frontBase = computeRowBaselineSlots(
            baseFrontCards,
            twoTierFrontYFrac,
            0.018,
            baseRowScale,
          );
          const startedInBack = grabbedGlobalIdx < baseBackCards.length;
          const origLocalIdx = startedInBack
            ? grabbedGlobalIdx
            : grabbedGlobalIdx - baseBackCards.length;
          const origRowBase = startedInBack ? backBase : frontBase;
          const origAnchorCam = new THREE.Vector3(
            origRowBase.slotLx[origLocalIdx] ?? 0,
            origRowBase.centerY,
            -dist + origRowBase.zDepthOffset,
          );
          const resolved = this.resolveDragOffsetInCameraSpace(
            this.dragInputState.rawOffset,
            camera,
            halfVisW,
            halfVisH,
            origAnchorCam,
          );
          const safeDx = Number.isFinite(resolved.dx) ? resolved.dx : 0;
          const safeDy = Number.isFinite(resolved.dy) ? resolved.dy : 0;
          const liveLx = (origRowBase.slotLx[origLocalIdx] ?? 0) + safeDx;
          const liveLy = origRowBase.centerY + safeDy;

          // Play-zone threshold is evaluated above the TOP row of the hand so dragging Row 1 -> Row 0 never misfires!
          const isPlayReady =
            resolved.explicitPlayReady !== undefined
              ? resolved.explicitPlayReady
              : liveLy - backBase.centerY >= PLAY_ZONE_CAM_THRESHOLD_Y * 0.90;

          let hoverGlobalSlot = grabbedGlobalIdx;
          if (this.dragInputState.explicitHoverSlot !== null) {
            hoverGlobalSlot = Math.max(
              0,
              Math.min(fullOrdered.length - 1, this.dragInputState.explicitHoverSlot),
            );
          } else {
            const targetBackRow = liveLy > 0.5 * (backBase.centerY + frontBase.centerY);
            const targetSlots = targetBackRow ? backBase.slotLx : frontBase.slotLx;
            const rowOffset = targetBackRow ? 0 : baseBackCards.length;
            let bestLocal = 0;
            let bestDist = Infinity;
            for (let s = 0; s < targetSlots.length; s += 1) {
              const d = Math.abs(liveLx - targetSlots[s]);
              if (d < bestDist) {
                bestDist = d;
                bestLocal = s;
              }
            }
            hoverGlobalSlot = Math.max(
              0,
              Math.min(fullOrdered.length - 1, rowOffset + bestLocal),
            );
          }

          if (hoverGlobalSlot !== grabbedGlobalIdx) {
            const copy = [...fullOrdered];
            const [moved] = copy.splice(grabbedGlobalIdx, 1);
            copy.splice(hoverGlobalSlot, 0, moved);
            previewHand = copy;
          } else {
            previewHand = fullOrdered;
          }

          activeDragGoalCam = {
            lx: liveLx,
            ly: liveLy + 0.026,
            isPlayZoneReady: isPlayReady,
          };
          this.resolvedDragState = {
            cardId: grabbedHc.card.id,
            hoverSlotIndex: hoverGlobalSlot,
            isPlayZoneReady: isPlayReady,
            offsetCamX: safeDx,
            offsetCamY: safeDy,
          };
        } else {
          const singleYFrac = isShortLandscape ? 0.75 : isPortrait ? 0.74 : 0.78;
          const singleBase = computeRowBaselineSlots(fullOrdered, singleYFrac, 0.0, baseRowScale);
          const origAnchorCam = new THREE.Vector3(
            singleBase.slotLx[grabbedGlobalIdx] ?? 0,
            singleBase.centerY,
            -dist,
          );
          const resolved = this.resolveDragOffsetInCameraSpace(
            this.dragInputState.rawOffset,
            camera,
            halfVisW,
            halfVisH,
            origAnchorCam,
          );
          const safeDx = Number.isFinite(resolved.dx) ? resolved.dx : 0;
          const safeDy = Number.isFinite(resolved.dy) ? resolved.dy : 0;
          const liveLx = (singleBase.slotLx[grabbedGlobalIdx] ?? 0) + safeDx;
          const liveLy = singleBase.centerY + safeDy;
          const thresholdY = isShortLandscape
            ? PLAY_ZONE_CAM_THRESHOLD_Y * 0.82
            : PLAY_ZONE_CAM_THRESHOLD_Y;
          const isPlayReady =
            resolved.explicitPlayReady !== undefined
              ? resolved.explicitPlayReady
              : safeDy >= thresholdY;

          let hoverGlobalSlot = grabbedGlobalIdx;
          if (this.dragInputState.explicitHoverSlot !== null) {
            hoverGlobalSlot = Math.max(
              0,
              Math.min(fullOrdered.length - 1, this.dragInputState.explicitHoverSlot),
            );
          } else {
            let bestDist = Infinity;
            for (let s = 0; s < singleBase.slotLx.length; s += 1) {
              const d = Math.abs(liveLx - singleBase.slotLx[s]);
              if (d < bestDist) {
                bestDist = d;
                hoverGlobalSlot = s;
              }
            }
          }

          if (hoverGlobalSlot !== grabbedGlobalIdx) {
            const copy = [...fullOrdered];
            const [moved] = copy.splice(grabbedGlobalIdx, 1);
            copy.splice(hoverGlobalSlot, 0, moved);
            previewHand = copy;
          }

          activeDragGoalCam = {
            lx: liveLx,
            ly: liveLy + 0.026,
            isPlayZoneReady: isPlayReady,
          };
          this.resolvedDragState = {
            cardId: grabbedHc.card.id,
            hoverSlotIndex: hoverGlobalSlot,
            isPlayZoneReady: isPlayReady,
            offsetCamX: safeDx,
            offsetCamY: safeDy,
          };
        }
      }
    }

    let tierBackCards: VisualHandCard[] = [];
    let tierFrontCards: VisualHandCard[] = previewHand;
    if (useTwoTier) {
      // During staggered multi-card Hearts deals / 3-card passes, pack currently-landed cards evenly
      // so Row 0 NEVER shows a missing-tooth center chasm (`10♣ Q♣ [EMPTY HOLE] 10♦ K♦`)!
      const effectiveTwoTierSource =
        !activeDragCardId && this.activeSuppressedHandIds.size >= 2
          ? previewHand.filter((hc) => !this.activeSuppressedHandIds.has(hc.card.id))
          : previewHand;
      const splitSource = effectiveTwoTierSource.length >= 2 ? effectiveTwoTierSource : previewHand;
      if (activeDragCardId) {
        const splitAt = Math.ceil(previewHand.length / 2);
        tierBackCards = previewHand.slice(0, splitAt);
        tierFrontCards = previewHand.slice(splitAt);
      } else {
        [tierBackCards, tierFrontCards] = splitHandIntoTiers(splitSource);
      }
    }

    const matchesHoverOrFocus = (hc: VisualHandCard): boolean => {
      const kbMatch =
        this.keyboardFocusTarget?.kind === 'hand_card' &&
        (this.keyboardFocusTarget.key === hc.clickKey ||
          this.keyboardFocusTarget.key === hc.card.id);
      const hovMatch =
        this.hoveredHandKey !== null &&
        (this.hoveredHandKey === hc.clickKey || this.hoveredHandKey === hc.card.id);
      return kbMatch || hovMatch;
    };

    const anyHoveredInHand =
      activeDragCardId !== null || previewHand.some((hc) => matchesHoverOrFocus(hc));
    const frontMostHandRestingLz = useTwoTier
      ? -dist + 0.018 + Math.max(1, tierFrontCards.length) * zStep
      : -dist + Math.max(1, tierFrontCards.length) * zStep;

    let clipIdx = startClipIdx;

    const renderRow = (
      rowCards: VisualHandCard[],
      rowIndex: number,
      rowStartGlobalIdx: number,
      rowYFrac: number,
      zDepthOffset: number,
      cardScale: number,
    ) => {
      if (rowCards.length === 0) return;

      const nCards = rowCards.length;
      const maxRoll = isPortrait
        ? useTwoTier
          ? 0.132
          : nCards >= 11
            ? 0.185
            : nCards >= 7
              ? 0.235
              : 0.250
        : isShortLandscape
          ? 0.135
          : isDesktopCenterPileGame
            ? this.lastVisualState?.gameId === 'gin_rummy'
              ? 0.140
              : 0.155
            : nCards >= 10
              ? 0.255
              : 0.215;

      const baseClosestLz = Math.max(0.35, dist - zDepthOffset - nCards * zStep - 0.032);
      const baseVisHalfW = halfVisW * (baseClosestLz / dist);
      const baseVisHalfH = halfVisH * (baseClosestLz / dist);
      const baseExt = computeCardHalfExtents(cardScale, maxRoll, false);
      const isShortLandHeartsRow = isShortLandscape && this.lastVisualState?.gameId === 'hearts';
      const isShortLandCrazy8Row = isShortLandscape && this.lastVisualState?.gameId === 'crazy_eights';
      const isShortLandGoFishRow = isShortLandscape && this.lastVisualState?.gameId === 'go_fish';
      const isShortLandGinRow = isShortLandscape && this.lastVisualState?.gameId === 'gin_rummy';
      const isShortLandOldMaidRow = isShortLandscape && this.lastVisualState?.gameId === 'old_maid';
      const safePadLeft = baseVisHalfW * (isPortrait ? (useTwoTier ? 0.008 : nCards >= 11 ? 0.024 : 0.030) : isShortLandGinRow ? 0.065 : isShortLandOldMaidRow && nCards >= 15 ? 0.185 : isShortLandscape ? 0.115 : nCards >= 11 ? 0.165 : 0.045);
      const safePadRight = baseVisHalfW * (isPortrait ? (useTwoTier ? 0.008 : nCards >= 11 ? 0.024 : 0.030) : isShortLandGinRow ? 0.065 : isShortLandOldMaidRow && nCards >= 15 ? 0.185 : isShortLandscape ? 0.115 : nCards >= 11 ? 0.165 : 0.045);
      // Stage 12 Phase 1B (`S12-PRE-02` Gin 915x412 `0.088` + `[S12A-07]` & Critic `step_96` Old Maid `0.215` lifting 2P/3P/4P 915x412 hand cleanly above bottom rail!):
      const safePadY = baseVisHalfH * (isShortLandHeartsRow ? 0.195 : isShortLandCrazy8Row ? ((this.lastVisualState?.rivals.length ?? 0) >= 2 ? 0.178 : 0.095) : isShortLandGoFishRow ? 0.145 : isShortLandGinRow ? 0.088 : isShortLandOldMaidRow ? 0.215 : isShortLandscape ? 0.185 : isPortrait ? (useTwoTier ? 0.172 : isPortraitGinSingle ? 0.118 : nCards >= 11 ? 0.168 : 0.174) : isDesktopCenterPileGame ? 0.135 : nCards >= 11 ? 0.098 : 0.065);
      const viewOffsetCompY = -camViewOffYNorm * (2 * baseVisHalfH);

      const maxDownwardCenterY = Math.max(
        0.05,
        baseVisHalfH - baseExt.hy - archDrop - safePadY,
      );
      // Stage 4 C7 [13_crazy8s_kitchen_wide_l998 FIX]: Zero negative pondLandscapeTuckPx (safePadY=0.185 already clears bottom dock 100%!)
      const pondLandscapeTuckPx = 0;
      // Stage 12 Phase 1B [S12A-07 / CRITIC-S12-GFX-02]: Zero downward dip on Short-Landscape 915x412 Old Maid (keeps 100% of 6-card playable hand above bottom rail!)
      const isOldMaidBlindPluckActive = Boolean(
        this.lastVisualState?.gameId === 'old_maid' &&
          this.lastVisualState.rivals.some((r) => Boolean(r.allowBlindSlotPick)),
      );
      const oldMaidBlindDipPx = isOldMaidBlindPluckActive ? (isPortrait ? -8 : isShortLandscape ? 0 : -10) : 0;
      // BUG-055 + Stage 12 [S12A-GFX-SELF-01]: Strictly gate 3-card reserve dip on Tactical War (`length >= 2 || face-up`)!
      const war3CardHandDipPx =
        this.lastVisualState?.gameId === 'classic_war' &&
        (this.lastVisualState.humanHand.length >= 2 ||
          this.lastVisualState.humanHand.some((h) => !h.faceDown))
          ? isPortrait
            ? -68
            : -34
          : 0;
      // Stage 11 RC2 + Stage 12 [CRITIC-S12-GFX-02]: Never double-dip Old Maid Portrait or Short-Landscape hands off the bottom edge!
      const rivalTurnDipPx =
        !isOldMaidBlindPluckActive &&
        this.lastVisualState?.gameId !== 'old_maid' &&
        war3CardHandDipPx === 0 &&
        this.lastVisualState &&
        !this.lastVisualState.isHumanTurn &&
        this.lastVisualState.phase === 'playing' &&
        this.lastVisualState.rivals.length >= 2
          ? isShortLandscape
            ? 0
            : isPortrait
              ? -16
              : -24
          : 0;
      // [BUG-RM3-08] + Stage 7.5 [EMERG-P1-C8-04] + Stage 11 R2 Critic C8 #6: Dip single-row Portrait Crazy Eights hand cleanly
      // into lower felt band so Stock/Discard AND turn prompt above 1-2 remaining cards stay 100% unblocked!
      const crazyEightsPortraitDipPx =
        isPortrait &&
        !useTwoTier &&
        this.lastVisualState?.gameId === 'crazy_eights' &&
        this.lastVisualState.phase === 'playing'
          ? camViewOffYNorm > -0.01
            ? -48
            : nCards <= 2
              ? -24
              : 0
          : 0;
      const extraSituationalDipPx = oldMaidBlindDipPx + war3CardHandDipPx + rivalTurnDipPx + crazyEightsPortraitDipPx;
      const effectiveDipPx =
        this.currentHandDipPx < -120
          ? this.currentHandDipPx * (useTwoTier ? 2.35 : 1.55)
          : useTwoTier && rowIndex === 1
            ? Math.max(-6, this.currentHandDipPx * 0.25) + extraSituationalDipPx * 0.65
            : this.currentHandDipPx + pondLandscapeTuckPx + extraSituationalDipPx;
      const dipMeters =
        (effectiveDipPx / Math.max(240, this.viewportHeight)) * (2 * baseVisHalfH);
      const rawBaseCenterY = -Math.min(halfVisH * rowYFrac, maxDownwardCenterY) + dipMeters + viewOffsetCompY;
      const baseCenterY =
        useTwoTier && this.currentHandDipPx >= -120
          ? Math.max(-maxDownwardCenterY + viewOffsetCompY, rawBaseCenterY)
          : rawBaseCenterY;
      const denseRow = nCards >= 6;
      const minStepForHitTarget = (isPortrait ? 0.082 : 0.086) * cardScale;
      const isDragPlayZoneReady = Boolean(activeDragGoalCam?.isPlayZoneReady);

      const selectedIndices: number[] = [];
      for (let i = 0; i < nCards; i += 1) {
        if (rowCards[i].isSelected) selectedIndices.push(i);
      }
      const selectedCountInRow = selectedIndices.length;
      const activeGameId = this.lastVisualState?.gameId;
      const activePhase = this.lastVisualState?.phase;
      // Stage 7 [BUG-S7-HEARTS-02]: Keep ALL Hearts Pass-3 selections uniform (1, 2, or 3 cards, single-row OR 2-tier)
      // so tapping the 1st pass card NEVER inflates 1.8x or splits the 13-card fan in half!
      const isUniformPassMultiSelect =
        activePhase === 'passing_cards' &&
        !anyHoveredInHand;
      const singleSelectedIdx =
        !anyHoveredInHand && !isUniformPassMultiSelect && selectedCountInRow === 1
          ? selectedIndices[0]
          : -1;

      let focalSubCounter = 0;

      // Precompute per-card target scale, roll, and Z-depth!
      // Non-focal cards strictly maintain monotonic left-to-right Z (lz[0] < lz[1] < ...) so all upright top-left corner indices remain visible!
      const cardMeta = rowCards.map((hc, idx) => {
        const playable = isHandCardPlayableFlag(hc);
        const isIllegalActivePlay = shouldDimUnplayable && !playable && activePhase === 'playing';
        const isDimmed = (shouldDimUnplayable && !playable) || isIllegalActivePlay;
        const isDragged = activeDragCardId === hc.card.id;
        const isKbFocused =
          this.keyboardFocusTarget?.kind === 'hand_card' &&
          (this.keyboardFocusTarget.key === hc.clickKey ||
            this.keyboardFocusTarget.key === hc.card.id);
        const isHovered = !isDragged && (matchesHoverOrFocus(hc) || isKbFocused);
        // Stage 7 [BUG-GFX-02]: Keep Old Maid resting pair-mates crisp ivory with subtle warm-gold pair lift
        // (eliminates harsh flat mint-teal #52B788 border halo across all 10 cards in a 2-row Old Maid hand!).
        const isOldMaidRestingPairMate =
          activeGameId === 'old_maid' &&
          !hc.isSelected &&
          !isHovered &&
          !isDragged &&
          !isKbFocused &&
          Boolean(hc.hasPairMate);
        // Stage 13 [BUG-TESTER-37b]: Only Go Fish ready sets show resting pair-mate frame (never outline unformed 2-card deadwood pairs in Gin Rummy!)
        const isGoFishRestingPairMate =
          !hc.isSelected &&
          !isHovered &&
          !isDragged &&
          !isKbFocused &&
          activeGameId === 'go_fish' &&
          Boolean(hc.isGoFishSetReady || hc.isGoFishCapReady);
        const shakeActive = Boolean(this.sampleRejectShake(nowMs, hc.card.id, hc.clickKey));
        const isFrontFocal =
          isDragged ||
          (activeDragCardId === null && isHovered && !isDimmed && !shakeActive) ||
          (idx === singleSelectedIdx && !isIllegalActivePlay);
        const isFocalProminent = isDragged || (isHovered && !isDimmed && !isIllegalActivePlay);
        const isNorthStarHighlighted = this.highlightedHeroCardIds.has(hc.card.id);
        const hasFrame =
          isDragged ||
          (isHovered && !isDimmed) ||
          isKbFocused ||
          (hc.isSelected && !isDimmed) ||
          (hc.isHinted && !isDimmed) ||
          isNorthStarHighlighted ||
          Boolean(hc.isNewlyReceived && !isDimmed) ||
          Boolean(hc.isBaitJutted) ||
          Boolean(hc.isDangerHighlight) ||
          isGoFishRestingPairMate ||
          shakeActive;

        let scaleMult = 1.0;
        if (isDragged) {
          scaleMult = isDragPlayZoneReady && !isDimmed ? 0.94 : isShortLandscape ? 1.06 : 1.10;
        } else if (isFocalProminent) {
          scaleMult = activeGameId === 'go_fish' ? 1.06 : isShortLandscape ? 1.07 : 1.12;
        } else if (hc.isSelected && !isDimmed) {
          scaleMult = isUniformPassMultiSelect
            ? 1.04
            : selectedCountInRow > 1 || activeGameId === 'go_fish'
              ? 1.05
              : isShortLandscape
                ? 1.06
                : 1.08;
        } else if (hc.isHinted && !isDimmed) {
          scaleMult = 1.04;
        }

        const effScale = cardScale * scaleMult;
        const normT = nCards > 1 ? idx / (nCards - 1) - 0.5 : 0;
        const rawFanRoll = -normT * (maxRoll * 2.0);
        const targetRoll = isDragged
          ? rawFanRoll * 0.15
          : isFrontFocal
            ? rawFanRoll * 0.28
            : rawFanRoll;

        let targetLz: number;
        if (isFrontFocal) {
          if (isDragged) {
            // Dragged cards pull ahead of ALL rows for cross-row dragging
            const pullForward = isShortLandscape ? 0.018 : 0.032;
            targetLz = frontMostHandRestingLz + pullForward + focalSubCounter * zStep;
          } else {
            // Stage 13 [BUG-TESTER-28.1 + Auditor i13]: Selected/hovered card steps cleanly +2.4mm ahead of its immediate right neighbor
            // WITHOUT catapulting left-side cards +5.2cm toward the camera lens (kills 2.1x perspective balloon burying neighbor & Go Fish Pond!)
            const neighborFrontLz = -dist + zDepthOffset + Math.min(nCards - 1, idx + 1) * zStep;
            targetLz = neighborFrontLz + 0.0024 + focalSubCounter * 0.0008;
          }
          focalSubCounter += 1;
        } else {
          targetLz =
            -dist + zDepthOffset + idx * zStep + (hc.isSelected && !isDimmed ? 0.0011 : 0);
        }

        return {
          hc,
          playable,
          isIllegalActivePlay,
          isDimmed,
          isDragged,
          isKbFocused,
          isHovered,
          isGoFishRestingPairMate,
          isOldMaidRestingPairMate,
          isFrontFocal,
          isFocalProminent,
          hasFrame,
          effScale,
          normT,
          targetRoll,
          targetLz,
        };
      });

      // Exact perspective-correct left & right safe limits for outer cards 0 and N-1 at their exact Z, scale, and frame width!
      const firstMeta = cardMeta[0];
      const lastMeta = cardMeta[nCards - 1];
      const firstCornerAbsLz = Math.max(0.28, -firstMeta.targetLz - 0.006);
      const lastCornerAbsLz = Math.max(0.28, -lastMeta.targetLz - 0.006);
      const firstExt = computeCardHalfExtents(
        firstMeta.effScale,
        Math.abs(firstMeta.targetRoll),
        firstMeta.hasFrame,
      );
      const lastExt = computeCardHalfExtents(
        lastMeta.effScale,
        Math.abs(lastMeta.targetRoll),
        lastMeta.hasFrame,
      );

      const leftSafeLimit =
        -(halfVisW * (firstCornerAbsLz / dist)) + firstExt.hx + safePadLeft;
      const rightSafeLimit =
        halfVisW * (lastCornerAbsLz / dist) - lastExt.hx - safePadRight;
      const hardAvailableSpan = Math.max(0.01, rightSafeLimit - leftSafeLimit);
      const maxSpan = isPortrait
        ? hardAvailableSpan
        : isShortLandscape
          ? Math.min(hardAvailableSpan, hardAvailableSpan * 0.985)
          : Math.min(hardAvailableSpan, halfVisW * (nCards >= 11 ? 1.38 : nCards >= 10 ? 1.56 : 1.48));

      // Protected floor step evaluated at the furthest Z in this row guarantees >= 45 CSS px hit width on EVERY card!
      const furthestAbsLz = Math.max(
        baseClosestLz,
        ...cardMeta.map((cm) => -cm.targetLz + 0.005),
      );
      const visHalfWAtFurthest = halfVisW * (furthestAbsLz / dist);
      const pxToMetersAtFurthest = (2 * visHalfWAtFurthest) / Math.max(320, this.viewportWidth);
      const protectedHitStep = Math.min(
        nCards > 1 ? maxSpan / (nCards - 1) : maxSpan,
        47.6 * pxToMetersAtFurthest,
      );

      // Compute neighbor-parted intervals d[0 .. nCards-2] with per-interval occlusion floors!
      const hasActiveFocalInRow = cardMeta.some((cm) => cm.isFrontFocal);
      const intervals: number[] = [];
      const minFloors: number[] = [];
      const isPartedInterval: boolean[] = [];

      for (let i = 0; i < nCards - 1; i += 1) {
        const leftM = cardMeta[i];
        const rightM = cardMeta[i + 1];
        const isGinRow = activeGameId === 'gin_rummy';
        const isGinMeldCardCheck = (hcCheck: VisualHandCard): boolean =>
          hcCheck.groupKind === 'trio' ||
          hcCheck.groupKind === 'set' ||
          hcCheck.groupKind === 'run' ||
          this.lastGinMeldCardIds.has(hcCheck.card.id);
        const isGinMeldL = isGinRow && isGinMeldCardCheck(leftM.hc);
        const isGinMeldR = isGinRow && isGinMeldCardCheck(rightM.hc);
        const sameGroup = isGinRow
          ? leftM.hc.groupId === rightM.hc.groupId && isGinMeldL === isGinMeldR
          : leftM.hc.groupId === rightM.hc.groupId;
        const isGinGroupBoundary = isGinRow && !sameGroup;
        const sharedFocalCluster =
          leftM.isFrontFocal && rightM.isFrontFocal && leftM.hc.clickKey === rightM.hc.clickKey;

        // Stage 10 Gin Rummy Meld-vs-Deadwood Separation (`[S10-GFX-01]` + `[S10-GIN-04]`):
        // Protect a crisp 1.34x horizontal air-gap between completed melds (`10♣ 10♥ 10♦`) and deadwood
        // across BOTH `tv_broadcast` AND `classic_seated` Table View (tightening interior meld spacing to 0.84x floor so compression NEVER erases the gap!)
        const baseGap = isGinRow
          ? sameGroup
            ? minStepForHitTarget * 0.86
            : minStepForHitTarget * 1.34
          : denseRow
            ? sameGroup
              ? minStepForHitTarget
              : minStepForHitTarget * 1.03
            : sameGroup
              ? Math.max(minStepForHitTarget, 0.072 * cardScale)
              : Math.max(minStepForHitTarget * 1.14, 0.098 * cardScale);

        const leftRolledHalfW = computeCardHalfExtents(
          leftM.effScale,
          Math.abs(leftM.targetRoll),
          false,
        ).hx;
        const rightRolledHalfW = computeCardHalfExtents(
          rightM.effScale,
          Math.abs(rightM.targetRoll),
          false,
        ).hx;

        let floorStep = isGinRow
          ? isGinGroupBoundary
            ? protectedHitStep * 1.32
            : protectedHitStep * 0.84
          : protectedHitStep;
        let desiredStep = Math.max(floorStep, baseGap);
        let parted = isGinGroupBoundary;

        const estLx =
          nCards > 1 ? (i / (nCards - 1) - 0.5) * maxSpan : 0;
        // Account for exact grounded ~60-65 deg pitch forward-edge Z depth so right-neighbor top-left index stays 100% uncovered even far off-axis!
        const leftTiltDz = leftM.isFrontFocal
          ? Math.cos(Math.PI * 0.36) * CARD_HEIGHT_M * leftM.effScale * 0.5
          : 0;
        const rightTiltDz = rightM.isFrontFocal
          ? Math.cos(Math.PI * 0.36) * CARD_HEIGHT_M * rightM.effScale * 0.5
          : 0;
        const zL = Math.max(0.25, -leftM.targetLz - leftTiltDz);
        const zR = Math.max(0.25, -rightM.targetLz - rightTiltDz);

        if (!sharedFocalCluster && !isUniformPassMultiSelect) {
          if (leftM.isFrontFocal && !rightM.isFrontFocal) {
            // Exact closed-form perspective projection clearance so rightM's left edge & top-left index stay completely uncovered even at +/-52cm off-axis!
            // [V4] Add +4px extra right-neighbor clearance next to a lifted card in Row 0 on 2-tier mobile portrait (390x844)!
            const extraRow0PortraitPxM =
              useTwoTier && rowIndex === 0 ? 4.0 * pxToMetersAtFurthest : 0.0;
            const zrOverZl = zR / zL;
            const offAxisParallax = Math.max(0, estLx * (zrOverZl - 1.0)) * 1.12;
            floorStep =
              rightRolledHalfW +
              zrOverZl * leftRolledHalfW +
              offAxisParallax +
              (isPortrait && nCards >= 11 ? 0.0095 : 0.0035) * cardScale +
              extraRow0PortraitPxM;
            const desktopDensePartBoost = !isPortrait && !isShortLandscape && nCards >= 10 ? 0.014 : 0.034;
            desiredStep = Math.max(
              floorStep + 0.006 * cardScale,
              baseGap + desktopDensePartBoost * cardScale + extraRow0PortraitPxM,
            );
            parted = true;
          } else if (!leftM.isFrontFocal && rightM.isFrontFocal) {
            // Exact closed-form perspective projection floor so leftM keeps >= protectedHitStep visible hit width even at far-left off-axis!
            const zrOverZl = zR / zL;
            const offAxisParallax = Math.max(0, estLx * (zrOverZl - 1.0)) * 1.12;
            floorStep =
              rightRolledHalfW +
              zrOverZl * (protectedHitStep - leftRolledHalfW) +
              offAxisParallax +
              0.0035 * cardScale;
            const desktopDenseRightBoost = !isPortrait && !isShortLandscape && nCards >= 10 ? 0.014 : 0.024;
            desiredStep = Math.max(
              floorStep + 0.005 * cardScale,
              baseGap + (rightM.isDragged ? 0.030 : desktopDenseRightBoost) * cardScale,
            );
            parted = true;
          } else if (
            activePhase !== 'passing_cards' &&
            ((leftM.hc.isSelected && !leftM.isDimmed) ||
              (rightM.hc.isSelected && !rightM.isDimmed))
          ) {
            desiredStep = Math.max(protectedHitStep, baseGap + 0.014 * cardScale);
            parted = true;
          }
        }
        if (useTwoTier && parted) {
          // Keep 2-tier Portrait rows packed smoothly without opening a giant center chasm around a single focal card!
          desiredStep = Math.min(desiredStep, Math.max(floorStep, minStepForHitTarget * 1.42));
        } else if (isShortLandscape && parted && !leftM.isDragged && !rightM.isDragged) {
          // Short 844x390 Landscape: gentle breathing room around selected/hovered card (NEVER tear a broken canyon gap, while always honoring exact floorStep hit/index clearance!)
          desiredStep = Math.min(desiredStep, Math.max(floorStep, baseGap + 0.012 * cardScale));
        }

        minFloors.push(floorStep);
        intervals.push(desiredStep);
        isPartedInterval.push(parted);
      }

      const rawSpanSum = intervals.reduce((acc, v) => acc + v, 0);
      if (nCards > 1 && rawSpanSum > maxSpan) {
        // Step 1: Yield slack from non-parted intervals down toward their protected floors first!
        let overflow = rawSpanSum - maxSpan;
        if (hasActiveFocalInRow) {
          let nonPartedSlack = 0;
          for (let i = 0; i < intervals.length; i += 1) {
            if (!isPartedInterval[i]) {
              nonPartedSlack += Math.max(0, intervals[i] - minFloors[i]);
            }
          }
          if (nonPartedSlack > 1e-5) {
            const takeFrac = Math.min(1, overflow / nonPartedSlack);
            for (let i = 0; i < intervals.length; i += 1) {
              if (!isPartedInterval[i]) {
                const slack = Math.max(0, intervals[i] - minFloors[i]);
                intervals[i] -= slack * takeFrac;
              }
            }
            overflow = intervals.reduce((acc, v) => acc + v, 0) - maxSpan;
          }
        }
        // Step 2: Compress remaining excess above minFloors proportionally
        if (overflow > 1e-5) {
          const curSum = intervals.reduce((acc, v) => acc + v, 0);
          const minTotal = minFloors.reduce((acc, v) => acc + v, 0);
          if (minTotal <= maxSpan + 1e-5) {
            const excessTotal = curSum - minTotal;
            const availExcess = Math.max(0, maxSpan - minTotal);
            const excessScale = excessTotal > 1e-5 ? availExcess / excessTotal : 0;
            for (let i = 0; i < intervals.length; i += 1) {
              intervals[i] = minFloors[i] + (intervals[i] - minFloors[i]) * excessScale;
            }
          } else {
            // Preserve active parted focal intervals so hovered cards NEVER overlap their right neighbor's top-left index;
            // compress non-parted intervals cleanly to fit within maxSpan!
            let partedFloorSum = 0;
            let otherFloorSum = 0;
            for (let i = 0; i < intervals.length; i += 1) {
              if (isPartedInterval[i]) partedFloorSum += minFloors[i];
              else otherFloorSum += minFloors[i];
            }
            if (partedFloorSum > 0 && otherFloorSum > 1e-5 && partedFloorSum < maxSpan * 0.65) {
              const otherScale = Math.max(0.45, (maxSpan - partedFloorSum) / otherFloorSum);
              for (let i = 0; i < intervals.length; i += 1) {
                intervals[i] = isPartedInterval[i] ? minFloors[i] : minFloors[i] * otherScale;
              }
            } else {
              const fitRatio = maxSpan / Math.max(1e-5, minTotal);
              for (let i = 0; i < intervals.length; i += 1) {
                intervals[i] = minFloors[i] * fitRatio;
              }
            }
          }
        }
      }

      const finalSpan = intervals.reduce((acc, v) => acc + v, 0);
      const centerMid = 0.5 * (leftSafeLimit + rightSafeLimit);
      const startLx = THREE.MathUtils.clamp(
        -finalSpan * 0.5,
        leftSafeLimit,
        Math.max(leftSafeLimit, rightSafeLimit - finalSpan),
      ) + (Math.abs(centerMid) > 1e-4 ? centerMid * 0.5 : 0);
      const clampedStartLx = THREE.MathUtils.clamp(
        startLx,
        leftSafeLimit,
        Math.max(leftSafeLimit, rightSafeLimit - finalSpan),
      );

      const targetSlotLx: number[] = [clampedStartLx];
      for (let i = 0; i < intervals.length; i += 1) {
        targetSlotLx.push(targetSlotLx[i] + intervals[i]);
      }

      // Dynamic Hand-Fan Parting when pulling a new card from Stock / Discard / Pond / Neighbor Fan into slot k!
      if (this.resolvedPulledInsertSlot !== null && targetSlotLx.length > 0) {
        const partSlot = Math.max(0, Math.min(previewHand.length, this.resolvedPulledInsertSlot));
        const partShift = CARD_WIDTH_M * cardScale * 0.34;
        for (let i = 0; i < targetSlotLx.length; i += 1) {
          const localSlot = rowStartGlobalIdx + i;
          targetSlotLx[i] += localSlot < partSlot ? -partShift : partShift;
        }
      }

      const groupMembers = new Map<
        string,
        Array<{ slotIdx: number; rowIdx: number; lx: number; topY: number; lz: number }>
      >();

      // Advance per-card damped springs & emit meshes
      const placedCards: Array<{
        lx: number;
        ly: number;
        lz: number;
        effScale: number;
        roll: number;
        pitch: number;
        meta: (typeof cardMeta)[number];
      }> = [];

      cardMeta.forEach((m, idx) => {
        const {
          hc,
          playable,
          isDimmed,
          isDragged,
          isHovered,
          isFrontFocal,
          isFocalProminent,
          hasFrame,
          effScale,
          normT,
          targetRoll,
          targetLz,
        } = m;

        // [V2] In Go Fish, unselected pair-mates remain at resting height (0 groupLift) with a cool sage-emerald / silver-filigree pair marker!
        // Stage 10 Gin Rummy: Live formed melds (sets/runs) elevate cleanly (+0.016m) above deadwood for instant 0.2s glance clarity!
        const isGinFormedMeldCard =
          activeGameId === 'gin_rummy' &&
          (hc.groupKind === 'trio' ||
            hc.groupKind === 'set' ||
            hc.groupKind === 'run' ||
            this.lastGinMeldCardIds.has(hc.card.id));
        const isShortLandGinLift = isShortLandscape && activeGameId === 'gin_rummy';
        const groupLift =
          activeGameId === 'go_fish'
            ? 0
            : isGinFormedMeldCard
              ? isShortLandGinLift
                ? 0.008
                : 0.016
              : hc.groupKind === 'trio' || hc.groupKind === 'set' || hc.groupKind === 'run'
                ? isShortLandGinLift
                  ? 0.006
                  : 0.009
                : hc.groupKind === 'pair'
                  ? 0.004
                  : 0;

        // Prominent +28..36 CSS px equivalent vertical lift for the actively selected/hovered legal card; [G4] illegal cards never stay elevated ~30px!
        const shake = this.sampleRejectShake(nowMs, hc.card.id, hc.clickKey);
        const pxToMetersY = (2 * baseVisHalfH) / Math.max(240, this.viewportHeight);
        // BUG-PLAY-12 + Stage 11/12 (`S12-PRE-02` Gin 915x412 + Crazy Eights lift caps):
        // Cap selected/focal/playable lift on Portrait/Short-Landscape Crazy Eights & Short-Landscape Gin so raised cards never cover Stock/Discard!
        const isPortraitCrazy8 = isPortrait && activeGameId === 'crazy_eights';
        const isShortLandCrazy8Lift = isShortLandscape && activeGameId === 'crazy_eights';
        const focalLiftM = isPortraitCrazy8
          ? Math.min(0.024, Math.max(0.017, 18 * pxToMetersY))
          : isShortLandCrazy8Lift || isShortLandGinLift
            ? Math.min(0.016, Math.max(0.011, 12 * pxToMetersY))
            : isShortLandscape
              ? Math.min(0.058, Math.max(0.048, 36 * pxToMetersY))
              : isPortrait && nCards >= 11
                ? Math.min(0.072, Math.max(0.048, 40 * pxToMetersY))
                : Math.min(0.056, Math.max(0.033, 31 * pxToMetersY));
        const selectedLiftM = isPortraitCrazy8
          ? Math.min(0.021, Math.max(0.015, 16 * pxToMetersY))
          : isShortLandCrazy8Lift || isShortLandGinLift
            ? Math.min(0.012, Math.max(0.009, 10 * pxToMetersY))
            : isShortLandscape
              ? Math.min(0.032, Math.max(0.022, 18 * pxToMetersY))
              : Math.min(0.046, Math.max(0.027, 28 * pxToMetersY));
        const isProbedByCpu = this.lastVisualState?.humanProbedSlot === rowStartGlobalIdx + idx;
        let stateLift = 0;
        if (isDragged) {
          stateLift = focalLiftM;
        } else if (isFocalProminent) {
          stateLift = hc.isSelected ? focalLiftM + 0.004 : focalLiftM;
        } else if (isHovered && isDimmed) {
          // Illegal/dimmed cards stay quietly tucked on hover (in Gin Rummy, keep just-drawn Discard card aligned in-fan!)
          const maxTuckPx = activeGameId === 'gin_rummy' ? 2 : useTwoTier && rowIndex === 0 ? 6 : 14;
          stateLift = shake
            ? 0.0
            : activeGameId === 'gin_rummy'
              ? -0.002
              : -Math.min(maxTuckPx === 6 ? 0.009 : 0.020, Math.max(maxTuckPx === 6 ? 0.006 : 0.014, maxTuckPx * pxToMetersY));
        } else if (hc.isSelected && !isDimmed) {
          stateLift = selectedLiftM;
        } else if (isProbedByCpu) {
          stateLift = Math.max(0.024, 24 * pxToMetersY);
        } else if (hc.isBaitJutted) {
          stateLift = Math.max(0.022, 22 * pxToMetersY);
        } else if (shouldDimUnplayable && !playable) {
          // Stage 10 `[S10-CRITIC2-GFX-03b]` KILLER: In Gin Rummy, a newly-drawn Discard card is temporarily locked (`!playable`)
          // so you cannot discard the exact card you just took — NEVER shove it -20mm off the bottom of the hand fan!
          if (activeGameId === 'gin_rummy') {
            stateLift = -0.002;
          } else {
            // Clean vertical tuck-down on unplayable cards (gentler -6px on 2-tier Row 0 so Row 0 never hides behind Row 1!)
            const maxTuckPx = useTwoTier && rowIndex === 0 ? 6 : 14;
            stateLift = -Math.min(maxTuckPx === 6 ? 0.009 : 0.020, Math.max(maxTuckPx === 6 ? 0.006 : 0.014, maxTuckPx * pxToMetersY));
          }
        } else if (hc.isNewlyReceived && !isDimmed) {
          stateLift = activeGameId === 'gin_rummy' ? 0.004 : Math.max(0.011, 11 * pxToMetersY);
        } else if (hc.isHinted && !isDimmed) {
          stateLift = Math.max(0.016, 16 * pxToMetersY);
        } else if (playable && activeGameId !== 'go_fish') {
          stateLift =
            activeGameId === 'gin_rummy'
              ? 0.003
              : isShortLandCrazy8Lift
                ? shouldDimUnplayable
                  ? 0.008
                  : 0.004
                : shouldDimUnplayable
                  ? 0.015
                  : 0.005;
        }

        const ginGlintAgeMs =
          this.activeGinMeldGlint && this.activeGinMeldGlint.cardIds.has(hc.card.id)
            ? nowMs - this.activeGinMeldGlint.startMs
            : -1;
        const ginGlintWave =
          ginGlintAgeMs >= 0 &&
          this.activeGinMeldGlint &&
          ginGlintAgeMs < this.activeGinMeldGlint.durationMs
            ? Math.sin(
                THREE.MathUtils.clamp((ginGlintAgeMs - idx * 45) / (this.activeGinMeldGlint.durationMs * 0.72), 0, 1) *
                  Math.PI,
              )
            : 0;
        const handBreathY = 0;
        let goalLx = targetSlotLx[idx];
        let goalLy = baseCenterY - normT * normT * archDrop + groupLift + stateLift + ginGlintWave * 0.016 + handBreathY;
        // Tactile physical 3D tilt: resting cards lean gently into the brass lamp light (~72 deg),
        // and hovering/selecting tilts +6 deg forward toward the overhead lamp so warm silk sheen rolls across the linen face!
        const goalPitch = isDragged && isDragPlayZoneReady && !isDimmed
          ? Math.PI * 0.28
          : isFrontFocal
            ? Math.PI * 0.345
            : Math.PI * 0.405;

        if (isDragged && activeDragGoalCam) {
          goalLx = activeDragGoalCam.lx;
          goalLy = activeDragGoalCam.ly;
        }

        // Apply damped 180ms horizontal reject shake purely as an ephemeral offset (never polluting underlying slot spring!)
        const shakeDx = shake ? shake.normWave * 0.016 * cardScale : 0;
        const shakeRoll = shake ? -shake.normWave * 0.085 : 0;

        // Perspective-exact per-card frustum clamp (accounting for outer highlight frame!) so 0.0px ever clips off screen!
        const cornerAbsLz = Math.max(0.26, -targetLz - 0.006);
        const visWHere = halfVisW * (cornerAbsLz / dist);
        const visHHere = halfVisH * (cornerAbsLz / dist);
        const extBase = computeCardHalfExtents(effScale, Math.abs(targetRoll), hasFrame);
        const extShake = computeCardHalfExtents(
          effScale,
          Math.abs(targetRoll + shakeRoll),
          hasFrame,
        );
        const padLeftHere = safePadLeft * 0.85;
        const padRightHere = safePadRight * 0.85;
        const padYHere = safePadY * 0.85;

        const viewOffsetCompYHere = -camViewOffYNorm * (2 * visHHere);
        const minLxBase = -visWHere + extBase.hx + padLeftHere;
        const maxLxBase = visWHere - extBase.hx - padRightHere;
        const minLyHere = -visHHere + viewOffsetCompYHere + extBase.hy + padYHere + Math.min(0, dipMeters);
        const maxLyHere = visHHere + viewOffsetCompYHere - extBase.hy - padYHere;

        const clampedGoalLx = THREE.MathUtils.clamp(goalLx, minLxBase, maxLxBase);
        const clampedGoalLy = THREE.MathUtils.clamp(goalLy, minLyHere, maxLyHere);

        // Exact 3D coplanar Z-compensation for tilted & rolled non-focal cards (R_z(roll) * R_x(pitch)):
        // Lifting a card by dy while pitched at theta shifts its tilted plane forward by +dy*cos(roll)*cot(theta),
        // which would otherwise crush zStep and slice across the right neighbor's top-left corner index!
        // Combined with zStep = 5.5mm (exceeding max roll-edge swing <= 2.6mm), Z_{i+1}(X,Y) > Z_i(X,Y) is
        // mathematically guaranteed at EVERY pixel across ALL 13 cards!
        const solveCoplanarLz = (liveLy: number, livePitch: number, liveRoll: number): number => {
          if (isFrontFocal) return targetLz;
          const cotPitch = Math.cos(livePitch) / Math.max(0.25, Math.sin(livePitch));
          return targetLz - (liveLy - baseCenterY) * Math.cos(liveRoll) * cotPitch;
        };

        let sp = this.handSprings.get(hc.card.id);
        if (!sp || snapSpringsThisFrame || (sp.row !== rowIndex && !activeDragCardId)) {
          sp = {
            lx: clampedGoalLx,
            ly: clampedGoalLy,
            lz: solveCoplanarLz(clampedGoalLy, goalPitch, targetRoll),
            roll: targetRoll,
            pitch: goalPitch,
            scale: effScale,
            vx: 0,
            vy: 0,
            row: rowIndex,
          };
          this.handSprings.set(hc.card.id, sp);
        } else {
          // Dragged card tracks finger 1:1 tightly while 3-axis velocity gimbal (vx roll + vy pitch) & sibling parting springs feel tactile and weighty!
          const alpha = isDragged ? 1 - Math.exp(-dtSec * 64) : 1 - Math.exp(-dtSec * 24);
          const rotAlpha = isDragged ? 1 - Math.exp(-dtSec * 28) : alpha;
          const prevLx = sp.lx;
          const prevLy = sp.ly;
          sp.lx = THREE.MathUtils.clamp(
            THREE.MathUtils.lerp(sp.lx, clampedGoalLx, alpha),
            minLxBase,
            maxLxBase,
          );
          sp.ly = THREE.MathUtils.clamp(
            THREE.MathUtils.lerp(sp.ly, clampedGoalLy, alpha),
            minLyHere,
            maxLyHere,
          );
          sp.row = rowIndex;
          const rawVx = dtSec > 1e-4 ? (sp.lx - prevLx) / dtSec : 0;
          const rawVy = dtSec > 1e-4 ? (sp.ly - prevLy) / dtSec : 0;
          sp.vx = THREE.MathUtils.lerp(sp.vx, rawVx, 0.45);
          sp.vy = THREE.MathUtils.lerp(sp.vy, rawVy, 0.45);
          const velocityBank = isDragged
            ? THREE.MathUtils.clamp(-sp.vx * 0.17, -0.22, 0.22)
            : 0;
          const velocityPitch = isDragged
            ? THREE.MathUtils.clamp(-sp.vy * 0.16, -0.18, 0.18)
            : 0;
          const desiredRoll = targetRoll + velocityBank;
          const desiredPitch = goalPitch + velocityPitch;
          sp.roll = THREE.MathUtils.lerp(sp.roll, desiredRoll, rotAlpha);
          sp.pitch = THREE.MathUtils.lerp(sp.pitch, desiredPitch, rotAlpha);
          sp.scale = THREE.MathUtils.lerp(sp.scale, effScale, alpha);
          sp.lz = solveCoplanarLz(sp.ly, sp.pitch, sp.roll);

          if (
            Math.abs(sp.lx - clampedGoalLx) > 0.0004 ||
            Math.abs(sp.ly - clampedGoalLy) > 0.0004 ||
            Math.abs(sp.scale - effScale) > 0.001 ||
            Math.abs(sp.roll - desiredRoll) > 0.002 ||
            Math.abs(sp.pitch - desiredPitch) > 0.002
          ) {
            this.handSpringsSettling = true;
          } else {
            sp.lx = clampedGoalLx;
            sp.ly = clampedGoalLy;
            sp.roll = desiredRoll;
            sp.pitch = desiredPitch;
            sp.scale = effScale;
            sp.lz = solveCoplanarLz(clampedGoalLy, desiredPitch, desiredRoll);
          }
        }

        const minLxShake = -visWHere + extShake.hx + padLeftHere;
        const maxLxShake = visWHere - extShake.hx - padRightHere;
        const finalLx = THREE.MathUtils.clamp(sp.lx + shakeDx, minLxShake, maxLxShake);

        placedCards.push({
          lx: finalLx,
          ly: sp.ly,
          lz: sp.lz,
          effScale: sp.scale,
          roll: sp.roll + shakeRoll,
          pitch: sp.pitch,
          meta: m,
        });
      });

      // Emit card meshes, inter-card drop shadows, active gilt/ivory frames, and exact unoccluded hit proxies
      // Projective camera-space depth scale (0.42x): mathematically bit-identical screen projection & hit bounds
      // while physically keeping the foreground player hand at ~0.37m in front of the lens (strictly closer than
      // ANY table corner, prop, or chair even during tight East/West eyes_over_cards close-ups — ZERO table-edge clipping!).
      const HAND_DEPTH_SCALE = 0.42;
      placedCards.forEach((pc, idx) => {
        const { lx, ly, lz, effScale, roll, pitch, meta } = pc;
        const {
          hc,
          playable,
          isDimmed,
          isDragged,
          isKbFocused,
          isHovered,
          isFrontFocal,
          isFocalProminent,
        } = meta;

        const emitScale = effScale * HAND_DEPTH_SCALE;
        const camSpacePos = new THREE.Vector3(
          lx * HAND_DEPTH_SCALE,
          ly * HAND_DEPTH_SCALE,
          lz * HAND_DEPTH_SCALE,
        );
        const worldPos = camSpacePos.clone().applyMatrix4(camera.matrixWorld);

        // True 3D cylindrical inward hand-fan cup wrap (left cards angle slightly right, right cards angle slightly left!)
        const cupYaw = -meta.normT * (isDragged ? 0.04 : 0.17);
        const localQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(pitch, cupYaw, roll, 'ZYX'),
        );
        const worldQuat = camera.quaternion.clone().multiply(localQuat);
        const worldEuler = new THREE.Euler().setFromQuaternion(worldQuat);

        if (this.recentTableCardCache.size > 128) {
          const oldestKey = this.recentTableCardCache.keys().next().value;
          if (oldestKey !== undefined) this.recentTableCardCache.delete(oldestKey);
        }
        this.recentTableCardCache.set(hc.card.id, {
          card: hc.card,
          worldPos: worldPos.clone(),
          rotY: 0,
          faceUp: true,
        });

        const shake = this.sampleRejectShake(nowMs, hc.card.id, hc.clickKey);
        const tint: [number, number, number] =
          shouldDimUnplayable && !playable
            ? UNPLAYABLE_DIM_TINT
            : BRIGHT_LEGAL_TINT;

        // Subtle stock-luminance-gated sheen (preserves deep black & rich crimson ink contrast!)
        const isGinGlintCard =
          this.activeGinMeldGlint !== null &&
          this.activeGinMeldGlint.cardIds.has(hc.card.id) &&
          nowMs - this.activeGinMeldGlint.startMs < this.activeGinMeldGlint.durationMs;
        const ginGlintPulse = isGinGlintCard
          ? 0.72 + 0.28 * Math.sin(nowMs * 0.016 + idx * 0.9)
          : 0;
        const isGinRestingMeldCard =
          activeGameId === 'gin_rummy' &&
          (hc.groupKind === 'trio' ||
            hc.groupKind === 'set' ||
            hc.groupKind === 'run' ||
            this.lastGinMeldCardIds.has(hc.card.id));
        const arrHand = this.sampleRecentArrivalHighlight(hc.card.id, nowMs);
        // Stage 12 [S12-P0-GFX-04]: Unmistakable crimson-violet warning glow & rim on the Old Maid (Q♠) in Hero's hand!
        const isOldMaidQueenCard =
          activeGameId === 'old_maid' && hc.card.suit === 'spades' && hc.card.rank === 12;
        const oldMaidQueenPulse = isOldMaidQueenCard ? 0.72 + 0.28 * Math.sin(nowMs * 0.0085) : 0;
        const glow: [number, number, number] = shake
          ? [0.22 * shake.envelope, 0.03 * shake.envelope, 0.02 * shake.envelope]
          : isOldMaidQueenCard
            ? [0.30 * oldMaidQueenPulse, 0.04 * oldMaidQueenPulse, 0.14 * oldMaidQueenPulse]
            : isGinGlintCard
              ? [0.28 * ginGlintPulse, 0.21 * ginGlintPulse, 0.045 * ginGlintPulse]
              : arrHand.active && !isDimmed
                ? arrHand.glow
                : isDragged && isDragPlayZoneReady && !isDimmed
                  ? [0.14, 0.13, 0.05]
                  : (isKbFocused || isFocalProminent || (hc.isSelected && !isDimmed) || hc.isHinted) &&
                      !isDimmed
                    ? [0.09, 0.065, 0.015]
                    : isGinRestingMeldCard
                      ? [0.16, 0.115, 0.028]
                      : playable && !shouldDimUnplayable
                        ? meta.isOldMaidRestingPairMate
                          ? [0.052, 0.038, 0.008]
                          : [0.02, 0.015, 0.004]
                        : playable
                          ? meta.isOldMaidRestingPairMate
                            ? [0.058, 0.042, 0.010]
                            : [0.065, 0.050, 0.014]
                          : [0, 0, 0];

        const isIncomingInFlight = this.activeSuppressedHandIds.has(hc.card.id);
        const isInFlight =
          isIncomingInFlight || this.activeFlights.some((f) => f.card.id === hc.card.id);
        if (!isIncomingInFlight) {
          const liveSp = this.handSprings.get(hc.card.id);
          const dragTwist = isDragged && liveSp ? THREE.MathUtils.clamp(-liveSp.vx * 0.42, -0.85, 0.85) : 0;
          const holdArch = isDragged
            ? 0.72 + Math.min(0.35, Math.abs(liveSp?.vy ?? 0) * 0.25)
            : isFrontFocal || isHovered || (hc.isSelected && !isDimmed)
              ? 0.36
              : 0.08;
          pushHandCard(
            worldPos,
            worldEuler,
            hc.card,
            glow,
            emitScale,
            tint,
            Boolean(hc.faceDown),
            undefined,
            dragTwist,
            holdArch,
          );

          // Rich directional card-on-card physical drop shadow cast behind EVERY foreground card onto its neighbor & leather below!
          if (this.currentHandDipPx > -150) {
            const shadowLocalX = isFrontFocal ? -0.0024 * emitScale : -0.0072 * emitScale;
            const shadowLocalY = (isFrontFocal ? -0.0022 : -0.00105) * HAND_DEPTH_SCALE;
            const shadowLocalZ = (isFrontFocal ? 0.0085 : 0.0058) * emitScale;
            const shadowScaleX = emitScale * (isFrontFocal ? 1.10 : 1.05);
            const shadowScaleZ = emitScale * (isFrontFocal ? 1.10 : 1.05);
            pushHandShadow(
              worldPos,
              worldQuat,
              shadowLocalX,
              shadowLocalY,
              shadowLocalZ,
              shadowScaleX,
              shadowScaleZ,
            );
          }

          // Stage 7 [BUG-S7-CARD-02]: Clean refined hairline bezel strictly on actively focused/selected/hinted/danger cards
          // (kills chunky yellow-green highlighter rims wrapping all resting cards in Go Fish, Gin Rummy, Old Maid & all 10 decks!)
          const showHighlightFrame =
            isDragged ||
            (isHovered && !isDimmed) ||
            isKbFocused ||
            isOldMaidQueenCard ||
            isGinGlintCard ||
            (hc.isSelected && !isDimmed) ||
            (hc.isHinted && !isDimmed) ||
            Boolean(hc.isBaitJutted) ||
            Boolean(hc.isDangerHighlight) ||
            Boolean(shake);
          if (showHighlightFrame) {
            const frameHex = shake
              ? '#FF7A66'
              : isOldMaidQueenCard
                ? '#E84868'
                : isGinGlintCard
                  ? '#F2CA5C'
                  : isDragged && isDragPlayZoneReady
                    ? isDimmed
                      ? '#E07A5F'
                      : '#9CE8C4'
                    : hc.isDangerHighlight
                      ? '#FF6B6B'
                      : hc.isBaitJutted
                        ? '#FFB74D'
                        : isDimmed
                          ? '#C8B088'
                          : isDragged || isFocalProminent || isKbFocused
                            ? '#F5D678'
                            : '#E8BE52';
            pushActiveCardFrame(worldPos, worldQuat, emitScale, frameHex);

            // Stage 11 (`[S11-HRT-07]` + Critic `step_26/36` giant hollow yellow ring on Hearts bench KILLER):
            // Show tabletop drop-zone ring STRICTLY during an active upward card drag (`isDragged && isDragPlayZoneReady`),
            // NEVER as a hollow empty ring on tap-selected cards or Hearts Pass-3!
            if (isDragged && isDragPlayZoneReady && !isDimmed && activePhase !== 'passing_cards') {
              if (activeGameId === 'gin_rummy' || activeGameId === 'crazy_eights') {
                this.tableFocusRingMesh.position.set(
                  this.lastDiscardTopWorldPos.x,
                  0.014,
                  this.lastDiscardTopWorldPos.z,
                );
              } else if (activeGameId === 'hearts') {
                this.tableFocusRingMesh.position.set(0, 0.014, 0.035);
              } else {
                this.tableFocusRingMesh.position.set(0, 0.014, 0);
              }
              this.tableFocusRingMesh.visible = true;
            }
          }
        }

        if (isKbFocused) {
          this.cardFocusFrameMesh.position.copy(worldPos);
          this.cardFocusFrameMesh.quaternion.copy(worldQuat);
          this.cardFocusFrameMesh.scale.setScalar(emitScale);
          this.cardFocusFrameMesh.visible = true;
        }

        const isCardElevated =
          isFrontFocal ||
          (playable && shouldDimUnplayable) ||
          Boolean(hc.isSelected && !isDimmed) ||
          Boolean(hc.isHinted && !isDimmed);
        this.lastHandPlacements.push({
          hc,
          row: rowIndex,
          slotIndex: rowStartGlobalIdx + idx,
          camLz: lz * HAND_DEPTH_SCALE,
          isFrontProminent: isFrontFocal,
          isPlayable: playable && !isDimmed,
          isElevated: isCardElevated,
          worldPos,
          worldQuat,
          cardScale: emitScale,
        });

        if (
          hc.groupSize >= 2 &&
          hc.groupKind !== 'suit_group' &&
          !isInFlight &&
          !isDragged
        ) {
          const cardTopY = ly + CARD_HEIGHT_M * effScale * 0.472;
          const list = groupMembers.get(hc.groupId) ?? [];
          list.push({
            slotIdx: rowStartGlobalIdx + idx,
            rowIdx: rowIndex,
            lx,
            topY: cardTopY,
            lz,
          });
          groupMembers.set(hc.groupId, list);
        }

        // Exact unoccluded horizontal hit-proxy slice matching visual paint order (left-to-right monotonic stack + focal priority;
        // NEVER let a tucked recessed illegal neighbor slice a lifted legal card because of solveCoplanarLz tilt depth!)
        const curHalfW = CARD_WIDTH_M * effScale * 0.48;
        let leftEdge = lx - curHalfW;
        let rightEdge = lx + curHalfW;
        const curElevatedLegal = isFrontFocal || (playable && shouldDimUnplayable);

        if (idx > 0) {
          const prevPc = placedCards[idx - 1];
          const prevCoversCur = prevPc.meta.isFrontFocal && !isFrontFocal;
          if (prevCoversCur) {
            const prevRight = prevPc.lx + CARD_WIDTH_M * prevPc.effScale * 0.48;
            leftEdge = Math.min(rightEdge - 0.036, Math.max(leftEdge, prevRight));
          }
        }
        if (idx < placedCards.length - 1) {
          const nextPc = placedCards[idx + 1];
          const nextElevatedLegal = nextPc.meta.isFrontFocal || (nextPc.meta.playable && shouldDimUnplayable);
          const nextCoversCur =
            nextPc.meta.isFrontFocal ||
            (!isFrontFocal && (!curElevatedLegal || nextElevatedLegal));
          if (nextCoversCur) {
            const nextLeft = nextPc.lx - CARD_WIDTH_M * nextPc.effScale * 0.48;
            rightEdge = Math.max(leftEdge + 0.036, Math.min(rightEdge, nextLeft));
          }
        }

        // Suppress foreground hand hit proxies when deeply dipped out of view during Table-Cam (-180px dive)
        if (this.currentHandDipPx > -150) {
          const hitCenterLx = 0.5 * (leftEdge + rightEdge);
          const hitWidthM = Math.max(0.038, rightEdge - leftEdge);
          // Pull elevated legal / focal hit proxies slightly closer toward camera so raw 3D raycasts ALWAYS prefer them over recessed neighbors!
          const proxyZBias = isFrontFocal ? 0.016 : curElevatedLegal ? 0.011 : 0.004;
          const proxyCamPos = new THREE.Vector3(
            hitCenterLx * HAND_DEPTH_SCALE,
            ly * HAND_DEPTH_SCALE,
            (lz + proxyZBias) * HAND_DEPTH_SCALE,
          );
          const proxyWorldPos = proxyCamPos.applyMatrix4(camera.matrixWorld);
          const proxyEuler = new THREE.Euler().setFromQuaternion(worldQuat);
          this.acquireProxy(
            proxyWorldPos,
            proxyEuler,
            [hitWidthM * HAND_DEPTH_SCALE, CARD_HEIGHT_M * emitScale * 0.96, 0.024 * HAND_DEPTH_SCALE],
            {
              kind: 'hand_card',
              key: hc.clickKey,
              cardId: hc.card.id,
              slotIndex: rowStartGlobalIdx + idx,
            },
          );
        }
      });

      for (const members of groupMembers.values()) {
        if (members.length < 2) continue;
        const sorted = [...members].sort((a, b) => a.slotIdx - b.slotIdx || a.lx - b.lx);
        let runStart = 0;
        for (let i = 1; i <= sorted.length; i += 1) {
          const breakRun =
            i === sorted.length ||
            sorted[i].slotIdx - sorted[i - 1].slotIdx !== 1 ||
            sorted[i].rowIdx !== sorted[i - 1].rowIdx ||
            sorted[i].lx - sorted[i - 1].lx > MAX_BRASS_CLIP_SPAN_M;
          if (!breakRun) continue;
          const runLen = i - runStart;
          if (runLen >= 2 && clipIdx < MAX_CLIP_INSTANCES) {
            let maxTopY = -999;
            let maxLz = -999;
            for (let k = runStart; k < i; k += 1) {
              maxTopY = Math.max(maxTopY, sorted[k].topY);
              maxLz = Math.max(maxLz, sorted[k].lz);
            }
            // Position brass paperclip on the actual scaled top margin of the frontmost landed card in the contiguous cluster
            const cx = sorted[i - 1].lx + 0.012 * cardScale;
            const cy = maxTopY;
            const clipCamPos = new THREE.Vector3(
              cx * HAND_DEPTH_SCALE,
              cy * HAND_DEPTH_SCALE,
              (maxLz + 0.006) * HAND_DEPTH_SCALE,
            );
            dummy.position.copy(clipCamPos.applyMatrix4(camera.matrixWorld));
            dummy.quaternion.copy(camera.quaternion);
            dummy.scale.set(
              (runLen >= 3 ? 1.25 : 0.85) * HAND_DEPTH_SCALE,
              HAND_DEPTH_SCALE,
              HAND_DEPTH_SCALE,
            );
            dummy.updateMatrix();
            this.brassClipMesh.setMatrixAt(clipIdx, dummy.matrix);
            clipIdx += 1;
          }
          runStart = i;
        }
      }
    };

    if (useTwoTier) {
      renderRow(tierBackCards, 0, 0, twoTierBackYFrac, -0.045, baseRowScale);
      renderRow(tierFrontCards, 1, tierBackCards.length, twoTierFrontYFrac, 0.018, baseRowScale);
    } else if (isShortLandscape) {
      // Stage 10 `[S10-GFX-02]` Landscape 915x412 Gin Rummy Stock & Discard Clearance:
      // Lower Gin Rummy hand from 0.745 -> 0.838 (paired with Stock/Discard at -0.106m) -> 0px overlap over Stock & Discard!
      const landScale =
        this.lastVisualState?.gameId === 'classic_war' ? baseRowScale * 0.84 : baseRowScale;
      const landYFrac = this.lastVisualState?.gameId === 'gin_rummy' ? 0.838 : 0.815;
      renderRow(tierFrontCards, 0, 0, landYFrac, 0.0, landScale);
    } else {
      const isClassicWarReserve = this.lastVisualState?.gameId === 'classic_war';
      const portraitSingleYFrac =
        isClassicWarReserve
          ? 0.815
          : this.lastVisualState?.gameId === 'go_fish' && this.lastVisualState.pond?.isClickable
            ? 0.842
            : this.lastVisualState?.gameId === 'gin_rummy'
              ? 0.822
              : this.lastVisualState?.gameId === 'old_maid'
                ? 0.798
                : tierFrontCards.length >= 11
                  ? 0.775
                  : isEyesOverCardsPeekDip && !this.lastVisualState?.pond?.isClickable
                    ? 0.68
                    : 0.755;
      const singleRowScale = isClassicWarReserve
        ? baseRowScale * (isPortrait ? 0.78 : 0.86)
        : baseRowScale;
      const desktopYFrac = isDesktopCenterPileGame ? 0.865 : 0.805;
      renderRow(tierFrontCards, 0, 0, isPortrait ? portraitSingleYFrac : desktopYFrac, 0.0, singleRowScale);
    }

    return clipIdx;
  }

  /**
   * Exact WYSIWYG 2D projected-quad hand card picker honoring lifted Y/Z geometry & visual stacking order:
   * Strictly prioritizes Front Focal > Front Row (Row 1 over Row 0 in overlap) > Elevated Legal Playable > Right-to-Left monotonic fan order,
   * eliminating false "Must follow suit!" misfires when tapping an elevated legal card (`A♦`) adjacent to a recessed illegal card!
   */
  public pickHandCardAtScreenPoint(
    camera: THREE.PerspectiveCamera,
    rect: DOMRect,
    clientX: number,
    clientY: number,
  ): CardHitProxy | null {
    if (
      this.currentHandDipPx <= -150 ||
      this.lastHandPlacements.length === 0 ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return null;
    }
    camera.updateMatrixWorld(true);
    const hw = CARD_WIDTH_M * 0.5;
    const hh = CARD_HEIGHT_M * 0.5;
    const localCorners = [
      new THREE.Vector3(-hw, 0, -hh),
      new THREE.Vector3(hw, 0, -hh),
      new THREE.Vector3(hw, 0, hh),
      new THREE.Vector3(-hw, 0, hh),
    ];

    const pointInQuad = (
      px: number,
      py: number,
      pts: Array<[number, number]>,
      expandPx = 0,
    ): boolean => {
      let cx = 0;
      let cy = 0;
      for (const [x, y] of pts) {
        cx += x;
        cy += y;
      }
      cx *= 0.25;
      cy *= 0.25;
      const expanded: Array<[number, number]> =
        expandPx > 0
          ? pts.map(([x, y]) => {
              const dx = x - cx;
              const dy = y - cy;
              const len = Math.hypot(dx, dy) || 1;
              return [x + (dx / len) * expandPx, y + (dy / len) * expandPx];
            })
          : pts;
      let posSign = 0;
      let negSign = 0;
      for (let i = 0; i < 4; i += 1) {
        const [x1, y1] = expanded[i];
        const [x2, y2] = expanded[(i + 1) % 4];
        const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
        if (cross > 1e-4) posSign += 1;
        else if (cross < -1e-4) negSign += 1;
        if (posSign > 0 && negSign > 0) return false;
      }
      return true;
    };

    const candidates: Array<{
      placement: ComputedHandPlacement;
      listIdx: number;
      minY: number;
      exactHit: boolean;
    }> = [];

    for (let i = 0; i < this.lastHandPlacements.length; i += 1) {
      const p = this.lastHandPlacements[i];
      if (this.activeSuppressedHandIds.has(p.hc.card.id)) continue;
      const pts: Array<[number, number]> = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const lc of localCorners) {
        const v = lc
          .clone()
          .multiplyScalar(p.cardScale)
          .applyQuaternion(p.worldQuat)
          .add(p.worldPos);
        v.project(camera);
        const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        pts.push([sx, sy]);
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      // BUG-035: Never pad +4px upward into ANY clickable Stock Pile, Discard Pile, Pond, or Meld above the hand!
      const suppressTopPadForTablePiles = Boolean(
        this.lastVisualState?.pond?.isClickable ||
          this.lastVisualState?.centerCards?.some((c) => Boolean(c.isClickable)) ||
          this.lastVisualState?.tableStacks?.some((s) => Boolean(s.isClickable)),
      );
      const pad = suppressTopPadForTablePiles ? 0 : p.isPlayable || p.isElevated ? 4 : 0;
      if (
        clientX < minX - pad ||
        clientX > maxX + pad ||
        clientY < minY - pad ||
        clientY > maxY + pad
      ) {
        continue;
      }
      const exactHit = pointInQuad(clientX, clientY, pts, 0);
      if (exactHit || (pad > 0 && pointInQuad(clientX, clientY, pts, pad))) {
        candidates.push({ placement: p, listIdx: i, minY, exactHit });
      }
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      // 1. Active focal (dragged/hovered/staged) always wins
      if (a.placement.isFrontProminent !== b.placement.isFrontProminent) {
        return a.placement.isFrontProminent ? -1 : 1;
      }
      // 2. Front tier (Row 1) sits physically in front of Back tier (Row 0) inside their overlap region
      if (a.placement.row !== b.placement.row) {
        return b.placement.row - a.placement.row;
      }
      // 3. Elevated legal playable card strictly beats recessed tucked illegal neighbors in the overlap band!
      const aLegalLift = a.placement.isPlayable && a.placement.isElevated;
      const bLegalLift = b.placement.isPlayable && b.placement.isElevated;
      if (aLegalLift !== bLegalLift) {
        return aLegalLift ? -1 : 1;
      }
      // 4. Exact interior hit beats +4px generous halo hit
      if (a.exactHit !== b.exactHit) {
        return a.exactHit ? -1 : 1;
      }
      // 5. Higher card edge (more lifted on screen = smaller minY) when lifted > 6px above neighbor
      if (Math.abs(a.minY - b.minY) > 6) {
        return a.minY - b.minY;
      }
      // 6. Monotonic left-to-right fan layering (right card sits on top of left card)
      return b.listIdx - a.listIdx;
    });

    const winner = candidates[0].placement;
    return {
      kind: 'hand_card',
      key: winner.hc.clickKey,
      cardId: winner.hc.card.id,
      slotIndex: winner.slotIndex,
    };
  }

  /**
   * Exact WYSIWYG 2D projected-quad + 3D ray-plane depth picking for rival Old Maid & Go Fish fans
   * (North, West 3/4, and East 3/4 angled fans). Matches the GPU Z-buffer pixel-for-pixel so every
   * card 0..N-1 in an angled 3/4 side-seat fan hovers and lifts cleanly without front-box occlusion!
   */
  public pickRivalBlindSlotAtScreenPoint(
    camera: THREE.PerspectiveCamera,
    rect: DOMRect,
    clientX: number,
    clientY: number,
  ): CardHitProxy | null {
    if (
      this.lastRivalBlindSlotPlacements.length === 0 ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return null;
    }
    camera.updateMatrixWorld(true);
    const hw = CARD_WIDTH_M * 0.5;
    const hh = CARD_HEIGHT_M * 0.5;
    const localCorners = [
      new THREE.Vector3(-hw, 0, -hh),
      new THREE.Vector3(hw, 0, -hh),
      new THREE.Vector3(hw, 0, hh),
      new THREE.Vector3(-hw, 0, hh),
    ];

    const pointInQuad = (
      px: number,
      py: number,
      pts: Array<[number, number]>,
      expandPx = 0,
    ): boolean => {
      let cx = 0;
      let cy = 0;
      for (const [x, y] of pts) {
        cx += x;
        cy += y;
      }
      cx *= 0.25;
      cy *= 0.25;
      const expanded: Array<[number, number]> =
        expandPx > 0
          ? pts.map(([x, y]) => {
              const dx = x - cx;
              const dy = y - cy;
              const len = Math.hypot(dx, dy) || 1;
              return [x + (dx / len) * expandPx, y + (dy / len) * expandPx];
            })
          : pts;
      let posSign = 0;
      let negSign = 0;
      for (let i = 0; i < 4; i += 1) {
        const [x1, y1] = expanded[i];
        const [x2, y2] = expanded[(i + 1) % 4];
        const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
        if (cross > 1e-4) posSign += 1;
        else if (cross < -1e-4) negSign += 1;
        if (posSign > 0 && negSign > 0) return false;
      }
      return true;
    };

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const rayOrigin = raycaster.ray.origin;
    const rayDir = raycaster.ray.direction;

    const candidates: Array<{
      placement: ComputedRivalBlindSlotPlacement;
      exactHit: boolean;
      rayT: number;
      centerDistSq: number;
    }> = [];

    const planeNormal = new THREE.Vector3();
    const toCenter = new THREE.Vector3();
    const projCenter = new THREE.Vector3();

    for (const p of this.lastRivalBlindSlotPlacements) {
      const pts: Array<[number, number]> = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const lc of localCorners) {
        const v = lc
          .clone()
          .multiplyScalar(p.cardScale)
          .applyQuaternion(p.worldQuat)
          .add(p.worldPos);
        v.project(camera);
        const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        pts.push([sx, sy]);
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      const haloPad = 9;
      if (
        clientX < minX - haloPad ||
        clientX > maxX + haloPad ||
        clientY < minY - haloPad ||
        clientY > maxY + haloPad
      ) {
        continue;
      }
      const exactHit = pointInQuad(clientX, clientY, pts, 0);
      if (!exactHit && !pointInQuad(clientX, clientY, pts, haloPad)) {
        continue;
      }

      planeNormal.set(0, 1, 0).applyQuaternion(p.worldQuat).normalize();
      const denom = planeNormal.dot(rayDir);
      let rayT = rayOrigin.distanceTo(p.worldPos);
      if (Math.abs(denom) > 1e-4) {
        toCenter.subVectors(p.worldPos, rayOrigin);
        const planeT = toCenter.dot(planeNormal) / denom;
        if (planeT > 0.05) {
          rayT = planeT;
        }
      }
      projCenter.copy(p.worldPos).project(camera);
      const cx = rect.left + (projCenter.x * 0.5 + 0.5) * rect.width;
      const cy = rect.top + (-projCenter.y * 0.5 + 0.5) * rect.height;
      const centerDistSq = (clientX - cx) * (clientX - cx) + (clientY - cy) * (clientY - cy);

      candidates.push({ placement: p, exactHit, rayT, centerDistSq });
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      // 1. Exact interior card-quad hit strictly beats generous +9px halo hit
      if (a.exactHit !== b.exactHit) {
        return a.exactHit ? -1 : 1;
      }
      if (a.exactHit) {
        // 2. Match GPU Z-buffer pixel-for-pixel: front-most card along the camera ray wins!
        if (Math.abs(a.rayT - b.rayT) > 0.00015) {
          return a.rayT - b.rayT;
        }
        // 3. Monotonic fan overlap order (higher slot index renders in front via arcDepthZ)
        if (a.placement.slotIndex !== b.placement.slotIndex) {
          return b.placement.slotIndex - a.placement.slotIndex;
        }
      }
      // 4. Nearest projected card center
      return a.centerDistSq - b.centerDistSq;
    });

    const winner = candidates[0].placement;
    return {
      kind: 'rival_blind_slot',
      key: winner.key,
      rivalId: winner.rivalId,
      slotIndex: winner.slotIndex,
    };
  }

  /**
   * Projects guaranteed-unoccluded exposed hit coordinates for every clickable rival blind card slot
   * (`0..N-1`) across North, West 3/4, and East 3/4 fans so every slot round-trips cleanly through
   * `pickRivalBlindSlotAtScreenPoint` on hover and tap!
   */
  public getProjectedRivalBlindSlotTargets(
    camera: THREE.PerspectiveCamera,
    rect: DOMRect,
  ): Array<{ kind: string; id: string; x: number; y: number }> {
    if (
      this.lastRivalBlindSlotPlacements.length === 0 ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return [];
    }
    camera.updateMatrixWorld(true);
    const out: Array<{ kind: string; id: string; x: number; y: number }> = [];
    const sampleUVs: Array<[number, number]> = [
      [0.0, 0.14],
      [-0.24, 0.18],
      [0.24, 0.18],
      [-0.36, 0.24],
      [0.36, 0.24],
      [-0.36, 0.0],
      [0.36, 0.0],
      [0.0, 0.34],
      [-0.24, -0.14],
      [0.24, -0.14],
      [0.0, 0.0],
    ];
    const tmp = new THREE.Vector3();

    for (const p of this.lastRivalBlindSlotPlacements) {
      let chosenX: number | null = null;
      let chosenY: number | null = null;

      for (const [uFrac, vFrac] of sampleUVs) {
        tmp
          .set(uFrac * CARD_WIDTH_M * p.cardScale, 0, vFrac * CARD_HEIGHT_M * p.cardScale)
          .applyQuaternion(p.worldQuat)
          .add(p.worldPos)
          .project(camera);
        if (tmp.z < -1 || tmp.z > 1) continue;
        const sx = rect.left + (tmp.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-tmp.y * 0.5 + 0.5) * rect.height;
        if (sx < rect.left + 2 || sx > rect.right - 2 || sy < rect.top + 2 || sy > rect.bottom - 2) {
          continue;
        }
        const hit = this.pickRivalBlindSlotAtScreenPoint(camera, rect, sx, sy);
        if (hit && hit.rivalId === p.rivalId && hit.slotIndex === p.slotIndex) {
          chosenX = Math.round(sx);
          chosenY = Math.round(sy);
          break;
        }
      }

      if (chosenX === null || chosenY === null) {
        tmp.copy(p.worldPos).project(camera);
        if (tmp.z < -1 || tmp.z > 1) continue;
        chosenX = Math.round(rect.left + (tmp.x * 0.5 + 0.5) * rect.width);
        chosenY = Math.round(rect.top + (-tmp.y * 0.5 + 0.5) * rect.height);
      }

      out.push({
        kind: 'rival_blind_slot',
        id: p.key,
        x: chosenX,
        y: chosenY,
      });
    }

    return out;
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
      const curP = this.lastHandPlacements[idx];
      const prevP =
        idx > 0 && this.lastHandPlacements[idx - 1].row === box.row
          ? this.lastHandPlacements[idx - 1]
          : null;
      const nextP =
        idx + 1 < this.lastHandPlacements.length && this.lastHandPlacements[idx + 1].row === box.row
          ? this.lastHandPlacements[idx + 1]
          : null;

      const exposedLeft =
        prevP && prevP.camLz > curP.camLz + 0.001
          ? Math.max(box.minX, rawBoxes[idx - 1].maxX)
          : box.minX;
      const exposedRight =
        nextP && nextP.camLz > curP.camLz + 0.001
          ? Math.min(box.maxX, rawBoxes[idx + 1].minX)
          : box.maxX;

      const clampedMinX = Math.max(rect.left, exposedLeft);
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

  public getTableStackScreenBounds(
    camera: THREE.PerspectiveCamera,
    rect: DOMRect,
  ): TableStackScreenBound[] {
    if (this.lastTableStackPlacements.length === 0 || rect.width <= 0 || rect.height <= 0) {
      return [];
    }
    camera.updateMatrixWorld(true);
    const hw = CARD_WIDTH_M * 0.5;
    const hh = CARD_HEIGHT_M * 0.5;
    const localCorners = [
      new THREE.Vector3(-hw, 0, -hh),
      new THREE.Vector3(hw, 0, -hh),
      new THREE.Vector3(hw, 0, hh),
      new THREE.Vector3(-hw, 0, hh),
    ];

    return this.lastTableStackPlacements.map((st) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const c of st.cards) {
        for (const lc of localCorners) {
          const v = lc
            .clone()
            .multiplyScalar(c.cardScale)
            .applyQuaternion(c.worldQuat)
            .add(c.worldPos);
          v.project(camera);
          const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
          const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        }
      }
      return {
        stackId: st.stackId,
        side: st.side,
        minX,
        maxX,
        minY,
        maxY,
      };
    });
  }

  /** Stage 8 #1 Priority: Returns interpolated world (x, z) of the primary active card flight for live rival eye/head tracking! */
  public getPrimaryAirborneFlightWorldPos(): { x: number; z: number; isGoFish: boolean } | null {
    if (this.activeFlights.length === 0) return null;
    const now = performance.now();
    for (let i = this.activeFlights.length - 1; i >= 0; i -= 1) {
      const f = this.activeFlights[i];
      const elapsed = now - f.startTimeMs - f.delayMs;
      if (elapsed < 0 || elapsed >= f.durationMs) continue;
      const p = THREE.MathUtils.clamp(elapsed / Math.max(1, f.durationMs), 0, 1);
      const ease = 1 - Math.pow(1 - p, 2.85);
      const x = THREE.MathUtils.lerp(f.fromPos.x, f.toPos.x, ease);
      const z = THREE.MathUtils.lerp(f.fromPos.z, f.toPos.z, ease);
      return { x, z, isGoFish: Boolean(f.isGoFishTransfer || f.isPondDraw) };
    }
    return null;
  }

  public hasActiveFlights(): boolean {
    // Keep riffleShuffleAnim !== null & warDominoAnim !== null truthy until syncVisualState() prunes them
    // and immediately rebuilds all tabletop piles + pond raycast proxies upon animation completion!
    return (
      this.activeFlights.length > 0 ||
      this.recentArrivalHighlights.size > 0 ||
      this.activeRejectShakes.size > 0 ||
      this.handSpringsSettling ||
      this.squeezeSpringsSettling ||
      Math.abs(this.currentHandDipPx - this.targetHandDipPx) > 0.35 ||
      this.dragInputState !== null ||
      this.pulledTableCard !== null ||
      this.riffleShuffleAnim !== null ||
      this.wildCoinFlipAnim !== null ||
      this.rabbitHuntOverride !== null ||
      (this.pbShowdownLiftStartMs > 0 && performance.now() - this.pbShowdownLiftStartMs < 240) ||
      (this.handUpgradePulseStartMs > 0 &&
        performance.now() - this.handUpgradePulseStartMs < this.handUpgradePulseDurationMs + 420) ||
      (this.winningSpotlightStartMs > 0 && performance.now() - this.winningSpotlightStartMs < 260) ||
      (this.warFourthStartMs > 0 && this.lastSeenWarFourthSeq >= 0 && performance.now() - this.warFourthStartMs < 950) ||
      this.warDominoAnim !== null ||
      this.warRefillGlideAnims.length > 0 ||
      Array.from(this.warCenterCardSpawnMs.values()).some((t) => performance.now() - t < 260) ||
      this.activeMicroVictory !== null ||
      this.activeGinMeldGlint !== null ||
      this.activeWarChoreo !== null ||
      this.feltGhostSlips.length > 0 ||
      Boolean(this.pokerBlackjackState?.blackjackShoe?.dealerPeekingHoleCard)
    );
  }

  public tickFlights(): void {
    if (this.hasActiveFlights() && this.lastVisualState) {
      const riffleJustFinished =
        this.riffleShuffleAnim !== null && !this.isRiffleShuffleActive();
      const dominoJustFinished =
        this.warDominoAnim !== null && !this.isWarDominoFlipActive();
      // Always rebuild immediately on riffle/domino expiry (bypassing 2.5ms debounce) so War deck proxies NEVER stall!
      if (riffleJustFinished || dominoJustFinished || performance.now() - this.lastSyncTimeMs > 2.5) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  public dispose(): void {
    this.poolDisposed = true;
    this.cardLinenNormalTex?.dispose();
    this.cardLinenNormalTex = null;
    this.cardLinenRoughnessTex?.dispose();
    this.cardLinenRoughnessTex = null;
    this.cardMesh.geometry.dispose();
    this.cardMaterial.dispose();
    this.handCardMesh.geometry.dispose();
    this.handCardMaterial.dispose();
    this.handShadowMesh.geometry.dispose();
    (this.handShadowMesh.material as THREE.Material).dispose();
    this.handShadowTex.dispose();
    this.activeCardFrameMesh.geometry.dispose();
    (this.activeCardFrameMesh.material as THREE.Material).dispose();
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
