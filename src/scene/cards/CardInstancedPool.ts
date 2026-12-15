import * as THREE from 'three';
import type { Card } from '../../core/types';
import type {
  CardFlightEndpoint,
  CardFlightSpec,
  SeatCompass,
  TableSceneVisualState,
  VisualHandCard,
  VisualTableStack,
} from '../../games/adapter';
import { CardAtlasComposer, getCardBackUvRect, getCardUvRect } from './CardAtlasComposer';
import type {
  FeltGhostSlipSpec,
  PokerBlackjackVisualState,
  XRayTableSnapshot,
} from '../DirectorVisualContract';
import { PokerBlackjackPropsRig } from '../props/PokerBlackjackPropsRig';
import { DEFAULT_POKER_ANCHORS, TABLE_COMPARTMENT_BOUNDS } from '../tables/TableRegistry';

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
  // Subdivide each straight perimeter edge (5 pts on long vertical edges, 3 pts on short horizontal edges)
  // so 3D corner squeeze bends strictly along real hinge vertices instead of dragging full card edges into triangles!
  const edgeSubs = [5, 3, 5, 3];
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
  // 4 concentric interior rings paired with subdivided straight edges -> 448 tris/card (saves 32 tris/card!) & buttery 3D corner-only peel!
  const ringScales = [0.45, 0.72, 0.88, 1.0];

  const frontCenter = 0;
  positions.push(0, hy, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  const frontRingStarts: number[] = [];
  for (const sc of ringScales) {
    frontRingStarts.push(positions.length / 3);
    for (const [rx, rz] of ring) {
      const px = rx * sc;
      const pz = rz * sc;
      positions.push(px, hy, pz);
      normals.push(0, 1, 0);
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
  positions.push(0, -hy, 0);
  normals.push(0, -1, 0);
  uvs.push(-10 + 0.5, 0.5);
  const backRingStarts: number[] = [];
  for (const sc of ringScales) {
    backRingStarts.push(positions.length / 3);
    for (const [rx, rz] of ring) {
      const px = rx * sc;
      const pz = rz * sc;
      positions.push(px, -hy, pz);
      normals.push(0, -1, 0);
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
  mat.customProgramCacheKey = () => 'card_instanced_pbr_v5';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBackUvRect = backUvRef;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec4 aUvRect;
         attribute vec3 aGlow;
         attribute vec3 aTint;
         attribute float aCornerSqueeze;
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
           float hingeOffsetN = isPlayerFaceDownPeekN > 0.5 ? 0.044 : 0.024;
           float sRawN = max(0.0, dot(position.xz, hDirN) - hingeOffsetN);
           if (sRawN > 0.0001) {
             float thetaN = 0.0;
             if (isPlayerFaceDownPeekN > 0.5) {
               // True ~24% corner peel on subdivided 0.116m x 0.162m card: ~84% rectangular card stays FLAT on green felt!
               float targetAngN = sqAmtN * 2.12;
               float bendLenN = 0.026;
               thetaN = smoothstep(0.0, bendLenN, sRawN) * targetAngN;
             } else {
               float maxAngleN = sqAmtN * (isFaceDownN > 0.5 ? 0.96 : 1.18);
               float curvatureN = maxAngleN / 0.074;
               thetaN = clamp(sRawN * curvatureN * 0.50, 0.0, 0.62);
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
           // Player face-down hole squeeze (sqSigned > 0): curls ONLY the outer ~22% South-Left corner (local +X, +Z)
           // of our 0.116m x 0.162m card upward toward the camera so ~88% of the rectangular card lies flat on the felt
           // while the Jumbo Bottom-Right rank & suit index (u=1,v=0) reads unmistakably in 0.15s!
           float isPlayerFaceDownPeek = (isFaceDown > 0.5 && sqSigned > 0.0) ? 1.0 : 0.0;
           float cornerSignX = isFaceDown > 0.5 ? (isPlayerFaceDownPeek > 0.5 ? 1.0 : -1.0) : 1.0;
           float cornerSignZ = sqSigned < 0.0 ? -1.0 : 1.0;
           float liftSignY = isFaceDown > 0.5 ? -1.0 : 1.0;
           vec2 hDir = normalize(vec2(cornerSignX * 0.76, cornerSignZ * 0.65));
           float hingeOffset = isPlayerFaceDownPeek > 0.5 ? 0.044 : 0.024;
           float sRaw = max(0.0, dot(transformed.xz, hDir) - hingeOffset);
           if (sRaw > 0.0001) {
             float theta = 0.0;
             float curledS = 0.0;
             float liftY = 0.0;
             if (isPlayerFaceDownPeek > 0.5) {
               // True ~24% corner peel on subdivided 0.116m x 0.162m card: keeps ~84% rectangular card flat on felt
               // while curling ONLY the corner smoothly up to ~120 deg so full Jumbo K + suit pip read effortlessly!
               float targetAng = sqAmt * 2.12;
               float bendLen = 0.026;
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
             }
             // Rotate card thickness (position.y = +-hy) with the bending normal so curling past 90 deg
             // physically places the front face cleanly ON TOP facing the camera!
             float thickY = transformed.y;
             transformed.xz += hDir * (curledS - sRaw - liftSignY * thickY * sin(theta));
             transformed.y = liftSignY * liftY + thickY * cos(theta);
           }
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
         varying vec4 vCardUvRect;
         varying vec3 vCardGlow;
         varying vec3 vCardTint;
         varying vec2 vRawCardUv;
         varying vec3 vCardWorldPos;
         varying vec3 vCardWorldNormal;
         varying float vCardPeekBoost;
         float gCardLinenMicro = 0.0;
         float gCardRawPaperLuma = 0.5;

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
             // Crisp walnut-charcoal die-cut cardstock thickness edge for unmistakable stack & overlap separation
             diffuseColor *= vec4(0.28, 0.22, 0.17, 1.0);
           } else if (vRawCardUv.x < -5.0) {
             vec2 localBackUv = clamp(vec2(vRawCardUv.x + 10.0, vRawCardUv.y), 0.0, 1.0);
             gCardLocalUv = localBackUv;
             vec2 backAtlasUv = uBackUvRect.xy + localBackUv * uBackUvRect.zw;
             diffuseColor *= texture2D(map, backAtlasUv, -0.65);
             float edgeDist = -cardRoundedBoxSdf(localBackUv);
             float outerKeyline = smoothstep(0.0, 0.011, edgeDist);
             diffuseColor.rgb = mix(vec3(0.11, 0.08, 0.06), diffuseColor.rgb, outerKeyline);
             // Crisp sunlit cardstock micro-bevel just inside the dark cut edge
             float bevelRim = smoothstep(0.008, 0.018, edgeDist) * (1.0 - smoothstep(0.018, 0.034, edgeDist));
             float topRightBevel = smoothstep(0.15, 0.92, localBackUv.y * 0.72 + localBackUv.x * 0.28);
             diffuseColor.rgb += vec3(0.055, 0.046, 0.032) * bevelRim * topRightBevel;

             // Upright rival-held card-fan depth shading (deep paw/trunk grip-cup AO + crisp card-to-card overlap crease + directional fan wrap!)
             float uprightHeld = 1.0 - smoothstep(0.52, 0.76, abs(vCardWorldNormal.y));
             if (uprightHeld > 0.01) {
               vec2 gripD = vec2((localBackUv.x - 0.50) / 0.48, (localBackUv.y - 0.14) / 0.40);
               float pawCupAo = exp(-dot(gripD, gripD) * 1.15) * (1.0 - smoothstep(0.04, 0.64, localBackUv.y));
               float overlapSoft = (1.0 - smoothstep(0.01, 0.24, localBackUv.x)) * 0.30;
               float overlapCrease = (1.0 - smoothstep(0.005, 0.060, localBackUv.x)) * 0.24;
               float fanSunWrap = mix(0.84, 1.06, localBackUv.x * 0.50 + localBackUv.y * 0.50);
               float heldShade = 1.0 - uprightHeld * clamp(pawCupAo * 0.62 + overlapSoft + overlapCrease, 0.0, 0.72);
               diffuseColor.rgb *= mix(vec3(0.84, 0.80, 0.82), vec3(1.0), heldShade) * heldShade * fanSunWrap;
               float topRimKiss = uprightHeld * smoothstep(0.84, 0.985, localBackUv.y) * outerKeyline;
               diffuseColor.rgb += vec3(0.072, 0.056, 0.028) * topRimKiss;
             } else {
               // Balance horizontal table deck exposure so crimson/ornate backs on sunlit wood keep rich velvet saturation (zero washed-out coral!)
               float flatTableBack = smoothstep(0.76, 0.94, abs(vCardWorldNormal.y));
               diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.80, 0.79), flatTableBack);
             }
             gCardLinenMicro = sin(localBackUv.x * 235.0) * sin(localBackUv.y * 330.0);
           } else {
             vec2 localFaceUv = clamp(vRawCardUv, 0.0, 1.0);
             gCardLocalUv = localFaceUv;
             vec2 faceAtlasUv = vCardUvRect.xy + localFaceUv * vCardUvRect.zw;
             // -0.85 negative LOD bias + clamped 4-tap unsharp mask keeps every rank, suit pip & copperplate engraving razor-sharp on Mobile & Desktop!
             vec4 cCenter = texture2D(map, faceAtlasUv, -0.85);
             vec2 uvMinB = vCardUvRect.xy + vec2(0.0006);
             vec2 uvMaxB = vCardUvRect.xy + vCardUvRect.zw - vec2(0.0006);
             vec2 sharpStep = vCardUvRect.zw * vec2(1.0 / 380.0, 1.0 / 530.0);
             vec3 cBlur = 0.25 * (
               texture2D(map, clamp(faceAtlasUv + vec2(sharpStep.x, 0.0), uvMinB, uvMaxB), -0.85).rgb +
               texture2D(map, clamp(faceAtlasUv - vec2(sharpStep.x, 0.0), uvMinB, uvMaxB), -0.85).rgb +
               texture2D(map, clamp(faceAtlasUv + vec2(0.0, sharpStep.y), uvMinB, uvMaxB), -0.85).rgb +
               texture2D(map, clamp(faceAtlasUv - vec2(0.0, sharpStep.y), uvMinB, uvMaxB), -0.85).rgb
             );
             cCenter.rgb = clamp(cCenter.rgb + (cCenter.rgb - cBlur) * 0.30, 0.0, 1.0);
             diffuseColor *= cCenter;
             float edgeDist = -cardRoundedBoxSdf(localFaceUv);
             float outerKeyline = smoothstep(0.0, 0.011, edgeDist);
             diffuseColor.rgb = mix(vec3(0.11, 0.08, 0.06), diffuseColor.rgb, outerKeyline);
             // Delicate embossed cotton-rag bevel catchlight along sunlit top-right edge
             float bevelRim = smoothstep(0.008, 0.018, edgeDist) * (1.0 - smoothstep(0.018, 0.032, edgeDist));
             float topRightBevel = smoothstep(0.20, 0.95, localFaceUv.y * 0.65 + localFaceUv.x * 0.35);
             diffuseColor.rgb += vec3(0.064, 0.056, 0.042) * bevelRim * topRightBevel;
             // Keep flat face-up discard/meld cards crisp & luminous off dark wood and emerald baize
             float flatFace = smoothstep(0.76, 0.96, vCardWorldNormal.y);
             diffuseColor.rgb *= mix(vec3(1.0), vec3(0.98, 0.97, 0.95), flatFace);
             // Crisp sunlit lift on a peeled-up face-down Poker corner underside facing South camera so the revealed rank/suit pops clearly!
             float peeledPeek = max(
               vCardPeekBoost,
               smoothstep(0.010, 0.036, vCardWorldPos.y) * smoothstep(0.28, 0.72, vCardWorldNormal.z) * (1.0 - flatFace)
             );
             diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.20 + vec3(0.05, 0.045, 0.038)), peeledPeek * 0.78);
             gCardLinenMicro = sin(localFaceUv.x * 255.0) * sin(localFaceUv.y * 360.0);
           }
           // Subtle air-cushion linen cardstock texture micro-variation on bright cream paper stock
           float rawPaperLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           gCardRawPaperLuma = rawPaperLuma;
           diffuseColor.rgb *= 1.0 + gCardLinenMicro * 0.012 * smoothstep(0.30, 0.85, rawPaperLuma);

           // Clean luxury unplayable cardstock shading: preserve crisp warm ivory (>= 0.90 sRGB luma — zero muddy brown-gray!)
           // relying primarily on physical -16px tuck-down + sunlit elevation on legal cards!
           bool isUnplayableDim = (vCardTint.r < 0.62 && vCardTint.b > vCardTint.r + 0.03);
           if (isUnplayableDim) {
             float isLightStock = smoothstep(0.14, 0.30, rawPaperLuma);
             vec3 softlyMuted = mix(diffuseColor.rgb, vec3(rawPaperLuma), mix(0.05, 0.06, isLightStock));
             vec3 shadeTint = mix(vec3(0.76, 0.78, 0.84), vec3(0.84, 0.83, 0.81), isLightStock);
             diffuseColor.rgb = softlyMuted * shadeTint;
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
         float darkSpecDamp = mix(0.18, 1.0, smoothstep(0.08, 0.26, gCardRawPaperLuma));
         float darkDiffDamp = mix(0.72, 1.0, smoothstep(0.08, 0.24, gCardRawPaperLuma));
         float flatDarkMask = smoothstep(0.72, 0.95, abs(vCardWorldNormal.y)) * (1.0 - smoothstep(0.08, 0.26, gCardRawPaperLuma));
         reflectedLight.directDiffuse *= mix(1.0, 0.56, flatDarkMask);
         reflectedLight.directSpecular *= darkSpecDamp;
         reflectedLight.indirectSpecular *= darkSpecDamp;
         reflectedLight.indirectDiffuse *= darkDiffDamp;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vCardGlow * mix(0.04, 1.0, smoothstep(0.16, 0.52, gCardRawPaperLuma));
         if (vRawCardUv.x >= -1.0 && vCardPeekBoost > 0.01) {
           totalEmissiveRadiance += diffuseColor.rgb * (0.28 * vCardPeekBoost);
         }`,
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

  // Sit cleanly outside the card's dark walnut die-cut keyline so active framing NEVER erases the dark card border!
  const outerHalfW = (CARD_WIDTH_M + 0.0074) * 0.5;
  const outerHalfH = (CARD_HEIGHT_M + 0.0074) * 0.5;
  const innerHalfW = (CARD_WIDTH_M + 0.0002) * 0.5;
  const innerHalfH = (CARD_HEIGHT_M + 0.0002) * 0.5;

  const shape = new THREE.Shape();
  traceRoundedLoop(shape, outerHalfW, outerHalfH, 0.0102, false);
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
    // Multi-pass feathered rounded-card warm-umber ambient occlusion & drop shadow reaching the outer quad perimeter (64 KB VRAM!)
    const layers: Array<[number, number, number, string]> = [
      [1, 18, 0.12, 'rgba(12, 7, 4, 0.14)'],
      [4, 16, 0.13, 'rgba(12, 7, 4, 0.25)'],
      [7, 14, 0.14, 'rgba(10, 6, 3, 0.37)'],
      [10, 12, 0.15, 'rgba(9, 5, 3, 0.48)'],
      [14, 10, 0.16, 'rgba(8, 4, 2, 0.58)'],
      [18, 8, 0.17, 'rgba(6, 3, 2, 0.66)'],
    ];
    for (const [pad, rad, cornerFrac, fill] of layers) {
      const w = 128 - pad * 2;
      const h = 128 - pad * 2;
      const r = Math.min(rad, w * cornerFrac);
      ctx.beginPath();
      ctx.moveTo(pad + r, pad);
      ctx.lineTo(pad + w - r, pad);
      ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
      ctx.lineTo(pad + w, pad + h - r);
      ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
      ctx.lineTo(pad + r, pad + h);
      ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
      ctx.lineTo(pad, pad + r);
      ctx.quadraticCurveTo(pad, pad, pad + r, pad);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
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
  toEndpoint?: CardFlightEndpoint;
  isDeckOrFanPeel?: boolean;
  isPondDraw?: boolean;
  isHeroPickupPeel?: boolean;
  peekPoise?: boolean;
  holdDestinationUntilLand?: boolean;
}

interface ComputedHandPlacement {
  hc: VisualHandCard;
  row: number;
  camLz: number;
  isFrontProminent: boolean;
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
const UNPLAYABLE_DIM_TINT: [number, number, number] = [0.49, 0.52, 0.57];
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
  private readonly backUvUniform = { value: new THREE.Vector4(...getCardBackUvRect()) };

  // 2. Foreground Human Hand Hi-DPI InstancedMesh (384x540 texels/card on DPR-2 Mobile & Desktop!)
  private readonly handCardMesh: THREE.InstancedMesh;
  private readonly handCardMaterial: THREE.MeshStandardMaterial;
  private readonly handUvRectAttr: THREE.InstancedBufferAttribute;
  private readonly handGlowAttr: THREE.InstancedBufferAttribute;
  private readonly handTintAttr: THREE.InstancedBufferAttribute;
  private readonly handCornerSqueezeAttr: THREE.InstancedBufferAttribute;
  private readonly handBackUvUniform = {
    value: new THREE.Vector4(...CardAtlasComposer.getHandAtlasUvRect(15)),
  };
  private atlasComposerRef: CardAtlasComposer | null = null;
  private readonly holeCardSqueezes = new Map<string, number>();
  private riffleShuffleAnim: { startMs: number; durationMs: number; origin: THREE.Vector3 } | null =
    null;
  private pokerBlackjackState: PokerBlackjackVisualState | null = null;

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
  private xraySnapshotOverride: XRayTableSnapshot | null = null;
  private targetHandDipPx = 0;
  private currentHandDipPx = 0;
  private tableCamFlatten01 = 0;
  private splayedStackId: string | null = null;
  private rivalFidgetStates = new Map<
    string,
    { intensity: number; falsePull: boolean; elapsedSec: number }
  >();
  private warDominoAnim: {
    cards: Card[];
    stolenRoyalIds: Set<string>;
    startMs: number;
    durationMs: number;
    staggerMs: number;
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
    { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }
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
    geom.setAttribute('aUvRect', this.uvRectAttr);
    geom.setAttribute('aGlow', this.glowAttr);
    geom.setAttribute('aTint', this.tintAttr);
    geom.setAttribute('aCornerSqueeze', this.cornerSqueezeAttr);

    this.cardMaterial = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.85,
      metalness: 0.02,
      envMapIntensity: 0.14,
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
    this.handTintAttr = new THREE.InstancedBufferAttribute(
      initTintArray(MAX_HAND_INSTANCES),
      3,
    );
    this.handCornerSqueezeAttr = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_HAND_INSTANCES),
      1,
    );
    handGeom.setAttribute('aUvRect', this.handUvRectAttr);
    handGeom.setAttribute('aGlow', this.handGlowAttr);
    handGeom.setAttribute('aTint', this.handTintAttr);
    handGeom.setAttribute('aCornerSqueeze', this.handCornerSqueezeAttr);

    this.handCardMaterial = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#141310',
      emissiveIntensity: 0.72,
      roughness: 0.36,
      metalness: 0.03,
    });
    attachCardInstancedShader(this.handCardMaterial, this.handBackUvUniform);

    this.handCardMesh = new THREE.InstancedMesh(handGeom, this.handCardMaterial, MAX_HAND_INSTANCES);
    this.handCardMesh.count = 0;
    this.handCardMesh.visible = false;
    this.handCardMesh.castShadow = false;
    this.handCardMesh.receiveShadow = false;
    this.handCardMesh.frustumCulled = false;
    this.handCardMesh.renderOrder = 6;
    this.root.add(this.handCardMesh);

    // Inter-Card Soft Drop-Shadow Underlay (1 instanced draw call, 64 KB VRAM -> separates overlapping fanned cards cleanly!)
    this.handShadowTex = makeSoftCardDropShadowTexture();
    const shadowGeom = new THREE.PlaneGeometry(CARD_WIDTH_M * 1.16, CARD_HEIGHT_M * 1.12);
    shadowGeom.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.handShadowTex,
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.94,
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
      opacity: 0.96,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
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

    const sealGeom = new THREE.CircleGeometry(0.044, 28);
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
      // Crisp antique-brass & ivory tabletop count medallion (effortlessly legible >= 20px on 390x844 Portrait!)
      ctx.fillStyle = '#1D140C';
      ctx.beginPath();
      ctx.arc(ox + 64, oy + 64, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E8C574';
      ctx.beginPath();
      ctx.arc(ox + 64, oy + 64, 57, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hexColor;
      ctx.beginPath();
      ctx.arc(ox + 64, oy + 64, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 245, 223, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(ox + 64, oy + 64, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#FFF9EC';
      ctx.strokeStyle = 'rgba(18, 11, 6, 0.82)';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = label.length >= 3 ? '900 46px "Segoe UI", Arial, sans-serif' : '900 62px "Segoe UI", Arial, sans-serif';
      ctx.strokeText(label, ox + 64, oy + 66, 92);
      ctx.fillText(label, ox + 64, oy + 66, 92);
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

  public getDimUnplayableCards(): boolean {
    return this.dimUnplayableCards;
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

  public setXRayTableSnapshot(snapshot: XRayTableSnapshot | null): void {
    this.xraySnapshotOverride = snapshot ? { ...snapshot } : null;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  public isDirectorHideHumanHand(): boolean {
    return this.directorHideHumanHand;
  }

  public setViewportAndFocus(width: number, height: number, handFocused: boolean): void {
    this.viewportWidth = Number.isFinite(width) ? Math.max(320, width) : 1280;
    this.viewportHeight = Number.isFinite(height) ? Math.max(240, height) : 800;
    this.handFocused = Boolean(handFocused);
  }

  public setRivalHandAnchors(
    anchors: Map<
      string,
      { pos: THREE.Vector3; rotY: number; isV3GripLocked?: boolean; fanWidthScale?: number }
    >,
  ): void {
    this.rivalHandAnchors = anchors;
    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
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

  public setRivalFidgetStates(
    states: Map<string, { intensity: number; falsePull: boolean; elapsedSec: number }>,
  ): void {
    this.rivalFidgetStates = states;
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

  public getForegroundHandDipPx(): number {
    return this.currentHandDipPx;
  }

  public getForegroundHandDipTargetPx(): number {
    return this.targetHandDipPx;
  }

  public setTableCamOverheadFlatten(flatten01: number): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(flatten01) ? flatten01 : 0, 0, 1);
    if (Math.abs(this.tableCamFlatten01 - clamped) > 0.005) {
      this.tableCamFlatten01 = clamped;
      if (this.lastVisualState) {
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
      arcHeight: 0.165,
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

  /**
   * Sweeps 1..N center trick or battle cards along a gathered, banked parabolic glide to the winning compass seat.
   */
  public triggerTrickSweepToSeat(
    cardIds: string[],
    seatDir: SeatCompassDirection,
    durationMs = 420,
  ): void {
    const targetPos = this.resolveCompassSeatEndpoint(seatDir);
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
        ? cleanInputIds
        : this.recentCenterSnapshot.map((entry) => entry.card.id);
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

    // Compute trick centroid so all 4 trick cards crisply gather together before sweeping to winner's seat!
    const centroid = new THREE.Vector3();
    for (const entry of resolvedEntries) {
      centroid.add(entry.fromPos);
    }
    centroid.multiplyScalar(1 / resolvedEntries.length);
    centroid.y = Math.max(0.018, centroid.y + 0.014);

    const safeDuration = Number.isFinite(durationMs) ? Math.max(160, durationMs) : 420;
    resolvedEntries.forEach((entry, idx) => {
      this.sweptCenterIds.add(entry.suppressId);
      if (entry.suppressId === entry.rawId) {
        this.sweptCenterIds.add(entry.rawId);
      }
      const stackGather = centroid
        .clone()
        .add(new THREE.Vector3((idx - (resolvedEntries.length - 1) * 0.5) * 0.006, idx * 0.0018, 0));
      this.activeFlights.push({
        card: entry.card,
        faceUp: entry.faceUp,
        startFaceUp: entry.faceUp,
        fromPos: entry.fromPos,
        gatherPos: stackGather,
        toPos: targetPos.clone().add(new THREE.Vector3(0, idx * 0.0015, 0)),
        startTimeMs: now,
        delayMs: idx * 18,
        durationMs: safeDuration,
        arcHeight: 0.068,
        startRotY: entry.rotY,
        spinYaw: seatDir === 'west' ? 0.42 : seatDir === 'east' ? -0.42 : 0.24,
        kind: 'trick_sweep',
        sweepSourceId: entry.rawId,
      });
    });

    if (this.lastVisualState) {
      this.syncVisualState(this.lastVisualState, this.cameraRef);
    }
  }

  private resolveCompassSeatEndpoint(seatDir: SeatCompassDirection): THREE.Vector3 {
    if (seatDir === 'south') {
      return new THREE.Vector3(0.0, 0.075, 0.56);
    }
    // Prefer exact rival compass metadata from TableSceneVisualState when present!
    if (this.lastVisualState) {
      const matchedRival = this.lastVisualState.rivals.find(
        (r) => (r.seatCompass ?? r.compass) === seatDir,
      );
      if (matchedRival) {
        const directAnchor = this.rivalHandAnchors.get(matchedRival.playerId);
        if (directAnchor) {
          return directAnchor.pos.clone().add(new THREE.Vector3(0, 0.045, 0));
        }
      }
    }
    // Fallback: match live seated mascot anchors geometrically (West: x < -0.18, East: x > +0.18, North: far z < -0.18)
    let bestAnchor: THREE.Vector3 | null = null;
    let bestScore = -Infinity;
    for (const { pos } of this.rivalHandAnchors.values()) {
      const score =
        seatDir === 'west'
          ? -pos.x - Math.abs(pos.z) * 0.25
          : seatDir === 'east'
            ? pos.x - Math.abs(pos.z) * 0.25
            : -pos.z - Math.abs(pos.x) * 0.65;
      const matchesQuadrant =
        (seatDir === 'west' && pos.x < -0.18) ||
        (seatDir === 'east' && pos.x > 0.18) ||
        (seatDir === 'north' && pos.z < -0.18 && Math.abs(pos.x) < 0.36);
      if (matchesQuadrant && score > bestScore) {
        bestScore = score;
        bestAnchor = pos;
      }
    }
    if (bestAnchor) {
      return bestAnchor.clone().add(new THREE.Vector3(0, 0.045, 0));
    }
    if (seatDir === 'west') return new THREE.Vector3(-0.52, 0.095, 0.0);
    if (seatDir === 'east') return new THREE.Vector3(0.52, 0.095, 0.0);
    return new THREE.Vector3(0.0, 0.095, -0.46);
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
          return { pos: cached.worldPos.clone(), scale: 0.86, isPeelSource: false };
        }
      }
      return { pos: new THREE.Vector3(0, 0.24, 0.56), scale: 0.86, isPeelSource: false };
    }
    if (typeof ep === 'object' && 'rivalId' in ep) {
      if (ep.slotIndex !== undefined) {
        const slotPos = this.lastRivalSlotPositions.get(`${ep.rivalId}:${ep.slotIndex}`);
        if (slotPos) {
          return { pos: slotPos.clone(), scale: 0.84, isPeelSource: true };
        }
      }
      const anchor = this.rivalHandAnchors.get(ep.rivalId);
      if (anchor) {
        return {
          pos: anchor.pos.clone().add(new THREE.Vector3(0, 0.072, 0)),
          scale: 0.80,
          isPeelSource: true,
        };
      }
      return { pos: new THREE.Vector3(0, 0.15, -0.33), scale: 0.78, isPeelSource: true };
    }
    return { pos: new THREE.Vector3(0, BASE_CARD_Y + 0.025, 0.0), scale: 1.0, isPeelSource: false };
  }

  public triggerFlightSpec(spec: CardFlightSpec, durationScale = 1.0): void {
    const resolvedFrom = spec.fromWorldPos
      ? { pos: new THREE.Vector3(...spec.fromWorldPos), scale: 0.90, isPeelSource: false }
      : this.resolveFlightEndpointPos(spec.from, spec.card.id);
    const resolvedTo = this.resolveFlightEndpointPos(spec.to, spec.card.id);
    const rawDuration = spec.durationMs ?? 460;
    const safeDuration = Math.max(
      150,
      Math.round((Number.isFinite(rawDuration) ? rawDuration : 460) * durationScale),
    );
    const safeDelay = Math.max(
      0,
      Math.round(((spec.delayMs ?? 0) || 0) * durationScale),
    );
    const fromHumanHand = spec.from === 'human' && spec.faceUp;
    const isPondDraw =
      spec.from === 'pond' || (typeof spec.from === 'object' && 'pondSlot' in spec.from);
    const startFaceUp =
      spec.startFaceUp !== undefined ? spec.startFaceUp : fromHumanHand;
    const dx = resolvedTo.pos.x - resolvedFrom.pos.x;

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
      arcHeight: fromHumanHand
        ? 0.095
        : isPondDraw
          ? 0.148
          : resolvedFrom.isPeelSource
            ? 0.125
            : 0.115,
      startRotY: 0,
      spinYaw: dx >= 0 ? 0.24 : -0.24,
      kind: 'deal_or_play',
      toEndpoint: spec.to,
      isDeckOrFanPeel: resolvedFrom.isPeelSource,
      isPondDraw,
      peekPoise: Boolean(spec.peekPoise),
      holdDestinationUntilLand: spec.holdDestinationUntilLand !== false,
    });
  }

  public triggerFlight(
    card: Card,
    faceUp: boolean,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    durationMs = 340,
    isPondDraw = false,
  ): void {
    // Cards played from human foreground hand start face-up with a natural wrist flick instead of barrel-rolling upside down!
    const fromHumanHand = fromPos.z > 0.32 && faceUp;
    const dx = toPos.x - fromPos.x;
    const safeFlightDuration = Number.isFinite(durationMs) ? Math.max(100, durationMs) : 340;
    this.activeFlights.push({
      card,
      faceUp,
      startFaceUp: fromHumanHand,
      fromPos: fromPos.clone(),
      toPos: toPos.clone(),
      startScale: 1.0,
      toScale: 1.0,
      startTimeMs: performance.now(),
      delayMs: 0,
      durationMs: safeFlightDuration,
      arcHeight: fromHumanHand ? 0.105 : isPondDraw ? 0.155 : 0.135,
      startRotY: 0,
      spinYaw: dx >= 0 ? 0.28 : -0.28,
      kind: 'deal_or_play',
      isDeckOrFanPeel: isPondDraw,
      isPondDraw,
      holdDestinationUntilLand: true,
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

  public triggerRiffleShuffleCut(durationMs = 550): void {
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
    this.pokerBlackjackState = state && state.mode !== 'inactive' ? { ...state } : null;
    if (state?.holeCardSqueeze) {
      for (const [cardId, amt] of Object.entries(state.holeCardSqueeze)) {
        const clamped = THREE.MathUtils.clamp(Number.isFinite(amt) ? amt : 0, 0, 1);
        if (clamped <= 0.001) this.holeCardSqueezes.delete(cardId);
        else this.holeCardSqueezes.set(cardId, clamped);
      }
    } else if (!state || state.mode === 'inactive') {
      this.holeCardSqueezes.clear();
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
      this.lastGameIdForOrder = state.gameId;
      this.lastHandSortMode = state.handSortMode;
      this.customHandOrder = null;
      this.sweptCenterIds.clear();
      this.recentTableCardCache.clear();
      this.recentCenterSnapshot = [];
      this.handSprings.clear();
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
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const backUv = getCardBackUvRect();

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
    if (this.xraySnapshotOverride) {
      const snap = this.xraySnapshotOverride;
      for (const lid of snap.layoffCardIds ?? []) layoffCardIdSet.add(lid);
      const nextCenter =
        snap.discardTop !== undefined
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
        tableStacks: snap.meldsBySeat || snap.deadwoodBySeat ? nextStacks : state.tableStacks,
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

    const pushTableCard = (
      pos: THREE.Vector3,
      euler: THREE.Euler,
      uvRect: [number, number, number, number],
      glow: [number, number, number] = [0, 0, 0],
      scale = 1.0,
      tint: [number, number, number] = BRIGHT_LEGAL_TINT,
      cornerSqueeze = 0.0,
    ) => {
      if (cardIdx >= MAX_CARD_INSTANCES) return;
      dummy.position.copy(pos);
      dummy.rotation.copy(euler);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.cardMesh.setMatrixAt(cardIdx, dummy.matrix);
      this.uvRectAttr.setXYZW(cardIdx, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
      this.glowAttr.setXYZ(cardIdx, glow[0], glow[1], glow[2]);
      this.tintAttr.setXYZ(cardIdx, tint[0], tint[1], tint[2]);
      this.cornerSqueezeAttr.setX(cardIdx, cornerSqueeze);
      cardIdx += 1;
    };

    const isPortraitPokerView = Boolean(
      this.pokerBlackjackState?.mode === 'poker' &&
        (camera ? camera.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) < 0.85,
    );
    const hiDpiTargets: Card[] = state.humanHand.map((h) => h.card);
    if (
      isPortraitPokerView &&
      this.pokerBlackjackState?.pokerHoleCards &&
      this.pokerBlackjackState.pokerHoleCards.length > 0
    ) {
      for (const hc of this.pokerBlackjackState.pokerHoleCards.slice(0, 2)) {
        if (!hiDpiTargets.some((c) => c.id === hc.id)) {
          hiDpiTargets.push(hc);
        }
      }
    }
    if (hiDpiTargets.length <= 13 && state.centerCards.length > 0) {
      const faceUpCenter = state.centerCards.filter((c) => c.faceUp);
      const topCenter = faceUpCenter[faceUpCenter.length - 1];
      if (topCenter) hiDpiTargets.push(topCenter.card);
    }
    const handHiDpiUvs =
      this.atlasComposerRef && hiDpiTargets.length > 0
        ? this.atlasComposerRef.syncForegroundHandCards(hiDpiTargets)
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
      tint: [number, number, number],
      faceDown = false,
      cornerSqueezeOverride?: number,
    ) => {
      const squeeze = cornerSqueezeOverride ?? (this.holeCardSqueezes.get(card.id) ?? 0);
      if (faceDown) {
        pushTableCard(pos, euler, backUv, glow, scale, tint, squeeze);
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
        handIdx += 1;
      } else {
        pushTableCard(pos, euler, getCardUvRect(card), glow, scale, tint, squeeze);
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

    const pushTableCardShadow = (
      x: number,
      z: number,
      rotY: number,
      scale: number,
      stackHeightM = 0.004,
    ) => {
      if (shadowIdx >= MAX_SHADOW_INSTANCES) return;
      // Directional golden-hour table drop shadow (-0.474, +0.368) resting flush at y=0.0012 below cards (0 extra draw calls!)
      const offX = -0.0045 - stackHeightM * 0.44;
      const offZ = 0.0038 + stackHeightM * 0.34;
      dummy.position.set(x + offX, 0.0012, z + offZ);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(scale * 1.06, 1.0, scale * 1.06);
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

    // Prune completed flights upfront & compute active destination holds so cards NEVER pop in at t=0ms before landing!
    this.activeFlights = this.activeFlights.filter(
      (f) => now - f.startTimeMs < f.delayMs + f.durationMs,
    );
    const suppressedCenterIds = new Set<string>();
    this.suppressedStackCardIds.clear();
    this.activeSuppressedHandIds.clear();
    const incomingRivalCounts = new Map<string, number>();

    for (const f of this.activeFlights) {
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

    const isPokerMode = this.pokerBlackjackState?.mode === 'poker';
    const isBlackjackMode = this.pokerBlackjackState?.mode === 'blackjack';
    const suppressClassicTablePiles = Boolean(isPokerMode || isBlackjackMode || isRiffleActive);
    const suppressClassicHumanHand = Boolean(
      (isPokerMode &&
        this.pokerBlackjackState?.pokerHoleCards &&
        this.pokerBlackjackState.pokerHoleCards.length > 0) ||
        (isBlackjackMode &&
          this.pokerBlackjackState?.blackjackSplitHands &&
          this.pokerBlackjackState.blackjackSplitHands.length > 0),
    );

    // 1. Center Pond / Stock Stack (Center Well for Go Fish/Crazy 8s/Gin Rummy; South Bay for Classic War)
    //    Suppressed cleanly when Poker or Blackjack mode is active (ZERO classic pile contamination!)
    this.lastPondSlotPositions = [];
    if (state.pond.visible && state.pond.count > 0 && !isRiffleActive && !suppressClassicTablePiles) {
      const isFanned = state.pond.style === 'fanned_pond';
      const visibleSlices = Math.min(state.pond.count, isFanned ? 20 : 16);
      const isDualPileGame = state.gameId === 'gin_rummy' || state.gameId === 'crazy_eights';
      const isWildCompassOpen =
        state.gameId === 'crazy_eights' && state.phase === 'choosing_wild_suit';
      const pondX =
        state.gameId === 'classic_war'
          ? -0.255
          : isWildCompassOpen
            ? -0.122
            : isDualPileGame
              ? -0.078
              : 0.0;
      const pondZ = state.gameId === 'classic_war' ? 0.072 : 0.0;

      const isKbFocused =
        this.keyboardFocusTarget?.kind === 'pond' && this.keyboardFocusTarget.key === 'pond';

      if (isFanned) {
        // Scattered parlor pond wash bounded strictly inside [-0.16, +0.16] x [-0.105, +0.105] within Center Well
        const pondSpanX = 0.22;
        const pondCardScale = 0.84;
        for (let i = 0; i < visibleSlices; i += 1) {
          const t = visibleSlices > 1 ? i / (visibleSlices - 1) : 0.5;
          const jitterSeed = Math.sin((i + 1) * 12.9898 + state.pond.count * 0.37) * 43758.5453;
          const jitterFrac = jitterSeed - Math.floor(jitterSeed) - 0.5;
          const rowBand = i % 2 === 0 ? -0.012 : 0.014;
          const fx = THREE.MathUtils.clamp(
            pondX + (t - 0.5) * pondSpanX + jitterFrac * 0.012,
            -0.115,
            0.115,
          );
          const fz = THREE.MathUtils.clamp(
            pondZ + Math.sin(t * Math.PI) * 0.018 - 0.009 + rowBand + jitterFrac * 0.008,
            -0.048,
            0.048,
          );
          const isHoveredPondCard =
            state.pond.isClickable &&
            (this.hoveredPondSlot === i ||
              (this.hoveredPondSlot === null && isKbFocused && i === visibleSlices - 1));
          const fy =
            BASE_CARD_Y +
            i * 0.00115 +
            (isHoveredPondCard ? 0.015 : state.pond.shimmer ? 0.004 : 0);
          const ry = (t - 0.5) * -0.45 + jitterFrac * 0.24;
          const glow: [number, number, number] = isHoveredPondCard
            ? [0.28, 0.21, 0.06]
            : state.pond.shimmer
              ? [0.15, 0.11, 0.03]
              : [0, 0, 0];
          const cardPos = new THREE.Vector3(fx, fy, fz);
          this.lastPondSlotPositions.push(cardPos.clone());
          if (i % 3 === 0 || i === visibleSlices - 1) {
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
            ? 0.90
            : isWildCompassOpen
              ? 0.84
              : state.gameId === 'crazy_eights' || state.gameId === 'gin_rummy'
                ? 0.96
                : 0.92;
        const isTopStockHovered =
          state.pond.isClickable && (this.hoveredPondSlot !== null || isKbFocused);
        if (visibleSlices > 0) {
          pushTableCardShadow(pondX, pondZ, 0, stockScale, Math.min(0.028, visibleSlices * 0.0016));
        }
        for (let i = 0; i < visibleSlices; i += 1) {
          const isTop = i === visibleSlices - 1;
          const peelLiftY = isTop && isTopStockHovered ? 0.009 : isTop && state.pond.shimmer ? 0.006 : 0;
          const peelSlideZ = isTop && isTopStockHovered ? 0.009 : 0;
          const fx = pondX + (i % 2) * 0.0012;
          const fz = pondZ + peelSlideZ;
          const fy = BASE_CARD_Y + i * 0.00145 + peelLiftY;
          const ry = ((i % 3) - 1) * 0.02;
          const glow: [number, number, number] =
            isTop && (isTopStockHovered || state.pond.shimmer)
              ? isTopStockHovered
                ? [0.28, 0.21, 0.06]
                : [0.22, 0.16, 0.04]
              : [0, 0, 0];
          const cardPos = new THREE.Vector3(fx, fy, fz);
          if (isTop) {
            this.lastPondTopWorldPos.copy(cardPos);
          }
          pushTableCard(cardPos, new THREE.Euler(0, ry, Math.PI), backUv, glow, stockScale);
        }

        if (state.gameId === 'classic_war') {
          // Legible antique-brass count medallion centered directly beneath Player's Left War draw pile
          // (0mm overlap with red draw cards, 150mm outward from center clash cards, & ~200px above lower prompt lane!)
          pushWaxSeal(
            new THREE.Vector3(pondX, BASE_CARD_Y + 0.005, pondZ + 0.114),
            String(state.pond.count),
            '#185E3E',
            0.88,
          );
        }

        if (state.pond.isClickable) {
          this.acquireProxy(
            new THREE.Vector3(pondX, 0.025, pondZ),
            new THREE.Euler(0, 0, 0),
            state.gameId === 'classic_war' ? [0.15, 0.06, 0.14] : [0.15, 0.06, 0.19],
            { kind: 'pond', key: 'pond', slotIndex: 0 },
          );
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

    const isChoosingWildSuit =
      state.gameId === 'crazy_eights' && state.phase === 'choosing_wild_suit';
    let warSouthFaceUpCursor = 0;
    let warSouthBurnCursor = 0;
    let warNorthFaceUpCursor = 0;
    let warNorthBurnCursor = 0;

    for (let ccIdx = 0; !suppressClassicTablePiles && ccIdx < state.centerCards.length; ccIdx += 1) {
      const cc = state.centerCards[ccIdx];
      const isTopWildEight = isChoosingWildSuit && ccIdx === state.centerCards.length - 1;
      let adjX = cc.offsetX;
      let adjZ = cc.offsetZ;
      let centerScale = 1.0;
      let warCustomElevY = 0;

      if (state.gameId === 'crazy_eights') {
        if (isTopWildEight) {
          adjX = 0.0;
          adjZ = 0.0;
          centerScale = 0.98;
        } else {
          adjX = 0.078 + (ccIdx - (state.centerCards.length - 1)) * 0.004;
          adjZ = 0.0;
          centerScale = 0.96;
        }
      } else if (state.gameId === 'gin_rummy') {
        adjX = 0.078 + (ccIdx - (state.centerCards.length - 1)) * 0.004;
        adjZ = 0.0;
        centerScale = 0.96;
      } else if (state.gameId === 'classic_war') {
        const isNorthWar =
          cc.compass === 'north' ||
          (cc.compass === undefined && (cc.id.includes('-c-') || cc.id.includes('cpu')));
        if (state.centerCards.length <= 2) {
          // Unified +-12% War scale (1.04x vs 0.94x draw stacks!) with TRUE left/right ownership:
          // Player's Left Draw Deck (-0.246) launches cleanly onto Player's Left Clash (-0.105),
          // Rival's Right Draw Deck (+0.246) launches cleanly onto Rival's Right Clash (+0.105)!
          centerScale = 1.04;
          adjX = isNorthWar ? 0.105 : -0.105;
          adjZ = -0.055;
        } else if (!cc.faceUp) {
          // Face-down War-tie burn stakes fan cleanly BEHIND & BELOW both sides' face-up tying Aces (ZERO overlap on A-hearts OR A-clubs!)
          const burnIdx = isNorthWar ? warNorthBurnCursor++ : warSouthBurnCursor++;
          const clampedBurn = Math.min(burnIdx, 3);
          centerScale = 0.86;
          adjX = isNorthWar
            ? 0.120 - clampedBurn * 0.017
            : -0.120 + clampedBurn * 0.017;
          adjZ = -0.046;
          warCustomElevY = 0.0006 + clampedBurn * 0.0014;
        } else {
          // Face-up tying cards & deciding War Champions sit side-by-side ON TOP & IN FRONT, 100% unobstructed inside centerWell!
          const faceIdx = isNorthWar ? warNorthFaceUpCursor++ : warSouthFaceUpCursor++;
          const clampedFace = Math.min(faceIdx, 2);
          centerScale = faceIdx > 0 ? 0.96 : 0.92;
          adjX = isNorthWar
            ? 0.086 - clampedFace * 0.018
            : -0.086 + clampedFace * 0.018;
          adjZ = 0.030 + clampedFace * 0.005;
          warCustomElevY = 0.0095 + clampedFace * 0.0038;
        }
      } else if (state.gameId === 'hearts') {
        // Generous 0.94x Hearts center trick cards strictly inside centerWell — wider +-0.112m horizontal spread on Landscape/Desktop
        // so 4-card tricks (7c / Ac / Qc) breathe cleanly with zero crowding!
        centerScale = 0.94;
        const isPortraitCenter =
          this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
        const heartsSideX = isPortraitCenter ? 0.095 : 0.112;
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
          adjZ = -0.044;
        } else if (inferredCompass === 'west') {
          adjX = -heartsSideX;
          adjZ = 0.0;
        } else if (inferredCompass === 'east') {
          adjX = heartsSideX;
          adjZ = 0.0;
        } else {
          adjX = 0.0;
          adjZ = 0.044;
        }
      } else {
        const well = TABLE_COMPARTMENT_BOUNDS.centerWell;
        adjX = THREE.MathUtils.clamp(cc.offsetX, well.minX + 0.06, well.maxX - 0.06);
        adjZ = THREE.MathUtils.clamp(cc.offsetZ, well.minZ + 0.06, well.maxZ - 0.06);
      }

      // Crisp 12-deg optical pitch lift on face-up tabletop cards at eye-level, flattening cleanly in overhead Table-Cam!
      const opticalLiftCenterX = THREE.MathUtils.lerp(
        THREE.MathUtils.degToRad(12),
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
          ? THREE.MathUtils.lerp(THREE.MathUtils.degToRad(18), 0.04, this.tableCamFlatten01)
          : opticalLiftCenterX
        : 0;
      const effTiltX = cc.tiltX ?? defaultCenterTiltX;
      const tiltLiftCenterY =
        effTiltX > 0 ? Math.sin(effTiltX) * CARD_HEIGHT_M * centerScale * 0.50 : 0;
      const shake = this.sampleRejectShake(now, cc.id, cc.card.id, cc.clickActionId);
      const warApexElevY =
        state.gameId === 'classic_war' && state.centerCards.length > 2
          ? warCustomElevY
          : 0;
      const pos = new THREE.Vector3(
        adjX + (shake ? shake.normWave * 0.012 : 0),
        BASE_CARD_Y + tiltLiftCenterY + (cc.offsetY ?? 0) + warApexElevY + (isCenterLastTrickSplay ? 0.006 : 0),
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

      const baseYaw =
        state.gameId === 'hearts'
          ? THREE.MathUtils.clamp(cc.rotY ?? 0, -0.06, 0.06)
          : (cc.rotY ?? 0);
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
      const glow: [number, number, number] = shake
        ? [0.22 * shake.envelope, 0.03 * shake.envelope, 0.02 * shake.envelope]
        : isKbFocused || cc.highlight === 'winner' || cc.highlight === 'selected'
          ? [0.25, 0.19, 0.05]
          : cc.highlight === 'playable'
            ? [0.12, 0.09, 0.02]
            : [0, 0, 0];
      pushTableCardShadow(pos.x, pos.z, effYaw, centerScale, 0.004 + tiltLiftCenterY * 0.55);
      if (cc.faceUp && handHiDpiUvs?.has(cc.card.id) && centerSqueeze <= 0.001) {
        pushHandCard(pos, euler, cc.card, glow, centerScale, BRIGHT_LEGAL_TINT, false, centerSqueeze);
      } else {
        pushTableCard(pos, euler, uv, glow, centerScale, BRIGHT_LEGAL_TINT, centerSqueeze);
      }
    }

    // 2B. Poker Community Cards (1.72x desktop / 1.95x mobile portrait broadcast scale) + South 2 Hole Cards (with live aCornerSqueeze!)
    //     & Blackjack North Dealer Cards (with upward dealer-corner hole-card peek!) + Multi-Hand South Split Lanes (90-deg Double-Down!)
    if (this.pokerBlackjackState && this.pokerBlackjackState.mode !== 'inactive') {
      const pb = this.pokerBlackjackState;
      if (pb.mode === 'poker') {
        if (pb.communityCards && pb.communityCards.length > 0) {
          const commCards = pb.communityCards.slice(0, 5);
          const commScale = isPortraitPokerView ? 1.44 : DEFAULT_POKER_ANCHORS.communityCardScale * 1.07;
          const commTiltX = THREE.MathUtils.lerp(
            THREE.MathUtils.degToRad(12),
            0.02,
            this.tableCamFlatten01,
          );
          const commTiltLift = Math.sin(commTiltX) * CARD_HEIGHT_M * commScale * 0.50;
          const baseZ = isPortraitPokerView ? -0.022 : (DEFAULT_POKER_ANCHORS.communitySlots[0]?.[2] ?? -0.068);
          const baseY = DEFAULT_POKER_ANCHORS.communitySlots[0]?.[1] ?? BASE_CARD_Y;
          const stepX = isPortraitPokerView ? 0.152 : 0.149;
          commCards.forEach((commCard, ci) => {
            const slotPos = DEFAULT_POKER_ANCHORS.communitySlots[ci];
            if (!slotPos) return;
            const cx =
              commCards.length < 5 || isPortraitPokerView
                ? (ci - (commCards.length - 1) * 0.5) * stepX
                : slotPos[0];
            const sq = this.holeCardSqueezes.get(commCard.id) ?? pb.holeCardSqueeze?.[commCard.id] ?? 0;
            const pos = new THREE.Vector3(cx, baseY + 0.0016 + commTiltLift, baseZ);
            const euler = new THREE.Euler(commTiltX, 0, 0, 'YXZ');
            pushTableCardShadow(pos.x, pos.z, 0, commScale, 0.0045 + commTiltLift * 0.45);
            pushTableCard(pos, euler, getCardUvRect(commCard), [0.065, 0.048, 0.014], commScale, BRIGHT_LEGAL_TINT, sq);
          });
        }

        if (pb.pokerHoleCards && pb.pokerHoleCards.length > 0) {
          const holeCards = pb.pokerHoleCards.slice(0, 2);
          if (isPortraitPokerView && camera) {
            // Mobile Portrait (390x844): project BOTH player Hole Cards LARGE, crisp Hi-DPI & cleanly ABOVE You/$540 + bottom console!
            const dist = 0.88;
            const holeFgScale = 1.32;
            holeCards.forEach((holeCard, hi) => {
              const centered = holeCards.length > 1 ? hi - (holeCards.length - 1) * 0.5 : 0;
              const lx = centered * 0.150;
              const ly = -0.255 - Math.abs(centered) * 0.005;
              const lz = -dist + hi * 0.014;
              const roll = -centered * 0.19;
              const pitch = Math.PI * 0.485;
              const camSpacePos = new THREE.Vector3(lx, ly, lz);
              const worldPos = camSpacePos.applyMatrix4(camera.matrixWorld);
              const localQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(pitch, 0, roll, 'ZYX'),
              );
              const worldQuat = camera.quaternion.clone().multiply(localQuat);
              const worldEuler = new THREE.Euler().setFromQuaternion(worldQuat);
              const sq = this.holeCardSqueezes.get(holeCard.id) ?? pb.holeCardSqueeze?.[holeCard.id] ?? 0;
              pushHandCard(
                worldPos,
                worldEuler,
                holeCard,
                sq > 0.01 ? [0.14, 0.10, 0.025] : [0.06, 0.044, 0.012],
                holeFgScale,
                BRIGHT_LEGAL_TINT,
                false,
                sq,
              );
            });
          } else {
            // Desktop / Landscape: 1.24x broadcast Hole Cards seated strictly INSIDE the green felt (zero wooden rail overlap!)
            // with ~88% flat rectangular card body + crisp ~22% peeled lower-left corner revealing the jumbo rank & suit index!
            const holeScale = 1.24;
            const holeTiltX = 0.115;
            const holeTiltLift = Math.sin(holeTiltX) * CARD_HEIGHT_M * holeScale * 0.50;
            const spacing = DEFAULT_POKER_ANCHORS.holeCardSpacingM * 1.38;
            holeCards.forEach((holeCard, hi) => {
              const centered = holeCards.length > 1 ? hi - (holeCards.length - 1) * 0.5 : 0;
              const isFaceUp = holeCard.faceUp !== false;
              const hx = centered * spacing;
              const hz = 0.190 + Math.abs(centered) * 0.004;
              const sqRaw = this.holeCardSqueezes.get(holeCard.id) ?? pb.holeCardSqueeze?.[holeCard.id] ?? 0;
              const isPeelingDown = !isFaceUp && sqRaw > 0.01;
              const hy =
                BASE_CARD_Y +
                0.0020 +
                (isFaceUp ? holeTiltLift : 0) +
                (isPeelingDown ? 0.0038 : 0) +
                hi * 0.0014;
              const yaw = isPeelingDown ? 0.04 : -centered * 0.11;
              // Positive aCornerSqueeze on a player's face-down hole card peels ONLY the outer ~22% South-Left corner
              // past 90 deg UPWARD (+worldY) toward the camera, clearly revealing the real rank & suit index underneath!
              const sq = Math.abs(sqRaw);
              const pos = new THREE.Vector3(hx, hy, hz);
              const euler = new THREE.Euler(isFaceUp ? holeTiltX : (isPeelingDown ? 0.06 : 0), yaw, isFaceUp ? 0 : Math.PI, 'YXZ');
              pushTableCardShadow(hx, hz, yaw, holeScale, 0.006 + holeTiltLift * 0.45);
              pushTableCard(
                pos,
                euler,
                getCardUvRect(holeCard),
                sqRaw > 0.01 ? [0.20, 0.16, 0.06] : [0.075, 0.056, 0.016],
                holeScale,
                BRIGHT_LEGAL_TINT,
                sq,
              );
            });
          }
        }
      }

      if (pb.mode === 'blackjack') {
        if (pb.blackjackDealerCards && pb.blackjackDealerCards.length > 0) {
          const dealerCards = pb.blackjackDealerCards.slice(0, 8);
          const dealerScale = dealerCards.length >= 4 ? 0.86 : 1.04;
          const dealerTiltX = 0.06;
          const dealerTiltLift = Math.sin(dealerTiltX) * CARD_HEIGHT_M * dealerScale * 0.50;
          const stepX = dealerCards.length >= 4 ? 0.076 : 0.118;
          dealerCards.forEach((entry, di) => {
            const centered = di - (dealerCards.length - 1) * 0.5;
            const dx = centered * stepX;
            const dz = -0.188;
            const isHolePeek =
              !entry.faceUp && Boolean(pb.blackjackShoe?.dealerPeekingHoleCard);
            const rawSq = isHolePeek
              ? 0.48 + 0.08 * Math.sin(now * 0.007)
              : (this.holeCardSqueezes.get(entry.card.id) ?? pb.holeCardSqueeze?.[entry.card.id] ?? 0);
            const isPeeking = isHolePeek || rawSq > 0.01;
            // Lift base Y +0.0045m when peeking & pass signed negative squeeze for face-down dealer card
            // so the North-facing corner curls strictly UPWARD (+worldY) into air with ZERO underground clipping!
            const dy =
              BASE_CARD_Y +
              0.0016 +
              (entry.faceUp ? dealerTiltLift : 0) +
              (isPeeking ? 0.0045 : 0) +
              di * 0.0016;
            const sq = !entry.faceUp && rawSq > 0.001 ? -Math.abs(rawSq) : rawSq;
            const pos = new THREE.Vector3(dx, dy, dz);
            const euler = new THREE.Euler(entry.faceUp ? dealerTiltX : 0, 0, entry.faceUp ? 0 : Math.PI, 'YXZ');
            pushTableCardShadow(dx, dz, 0, dealerScale, 0.004 + di * 0.001);
            pushTableCard(
              pos,
              euler,
              entry.faceUp ? getCardUvRect(entry.card) : backUv,
              isHolePeek ? [0.14, 0.10, 0.024] : [0.04, 0.03, 0.008],
              dealerScale,
              BRIGHT_LEGAL_TINT,
              sq,
            );
          });
        }

        if (pb.blackjackSplitHands && pb.blackjackSplitHands.length > 0) {
          const splitHands = pb.blackjackSplitHands.slice(0, 4);
          const isPortraitBj =
            (camera ? camera.aspect : this.viewportWidth / Math.max(1, this.viewportHeight)) < 0.85;
          const isPortrait2x2 = isPortraitBj && splitHands.length >= 3;
          const lanes = PokerBlackjackPropsRig.getBlackjackSplitLanePositions(
            splitHands.length,
            isPortraitBj,
          );
          const bjScale = isPortrait2x2 ? 0.72 : splitHands.length >= 3 ? 0.76 : 1.00;
          const cardStepX = isPortrait2x2 ? 0.026 : 0.044;
          splitHands.forEach((hand, hIdx) => {
            const laneIdx = Math.max(0, Math.min(lanes.length - 1, hand.handIndex ?? hIdx));
            const laneCenter = lanes[laneIdx] ?? lanes[hIdx];
            if (!laneCenter) return;
            const handGlow: [number, number, number] = hand.isActive
              ? [0.16, 0.12, 0.03]
              : [0, 0, 0];
            hand.cards.forEach((card, ci) => {
              const isDoubleDown =
                Boolean(hand.doubleDownCardId && hand.doubleDownCardId === card.id) ||
                Boolean((card as Card & { isDoubleDownCard?: boolean }).isDoubleDownCard);
              // Keep Card 1 & Card 2 top-left indices 100% exposed even when a 90-deg sideways Double-Down card lands!
              const cx =
                laneCenter[0] +
                ci * cardStepX -
                (hand.cards.length - 1) * (cardStepX * 0.38) +
                (isDoubleDown ? -0.012 : 0);
              const cy = BASE_CARD_Y + 0.0014 + ci * 0.0020 + (isDoubleDown ? 0.0028 : 0);
              const cz =
                laneCenter[2] +
                (isPortrait2x2 ? (laneIdx < 2 ? 0.044 : 0.026) : 0.004) -
                ci * (isPortrait2x2 ? 0.008 : 0.011) +
                (isDoubleDown ? (isPortrait2x2 ? 0.042 : 0.066) : 0);
              const yaw = isDoubleDown ? Math.PI * 0.5 : (ci - (hand.cards.length - 1) * 0.5) * -0.04;
              const sq = this.holeCardSqueezes.get(card.id) ?? pb.holeCardSqueeze?.[card.id] ?? 0;
              const pos = new THREE.Vector3(cx, cy, cz);
              const euler = new THREE.Euler(0.055, yaw, 0, 'YXZ');
              pushTableCardShadow(cx, cz, yaw, bjScale, 0.004 + ci * 0.001);
              pushTableCard(pos, euler, getCardUvRect(card), handGlow, bjScale, BRIGHT_LEGAL_TINT, sq);
            });
          });
        }
      }
    }

    // 3. Special 3D Game Props (Frameless DOM 4-Point Radial Diamond Compass replaces 3D brown disc so played Wild 8 shows cleanly!)
    if (this.compassGroup) {
      const showCompass = state.phase === 'choosing_wild_suit';
      this.compassGroup.visible = false;
      if (showCompass) {
        const compassZ = 0.0;
        const quads: Array<[string, number, number]> = [
          ['hearts', 0.0, -0.088],
          ['spades', -0.095, 0.0],
          ['diamonds', 0.095, 0.0],
          ['clubs', 0.0, 0.088],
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
      this.envelopeGroup.visible = false;
    }

    // 4. Compartment-Bounded Stepped-Shingle Pairs / Trios / Books & Classic War Piles
    const aspectStacks = this.viewportWidth / Math.max(1, this.viewportHeight);
    const isPortraitStacks = aspectStacks < 0.85;
    const isShortLandscape = this.viewportHeight < 520;
    this.lastTableStackPlacements = [];

    const faceDownWarStacks = suppressClassicTablePiles ? [] : state.tableStacks.filter((s) => !s.faceUp);
    const faceUpMeldStacks = suppressClassicTablePiles ? [] : state.tableStacks.filter((s) => s.faceUp);

    // 4A. Face-Down Classic War Draw & Spoils Piles (strictly inside South & North Bays with Wax Count Seals)
    for (const st of faceDownWarStacks) {
      const isWarCpuDrawStack = st.id === 'war-draw-cpu';
      let sx: number;
      let sz: number;
      let effScale: number;
      if (st.id === 'war-spoils-human') {
        // Player owns LEFT side of table: Won spoils sits cleanly behind Player's Left Draw deck (-0.255, +0.072) — 100% unclipped on 390px!
        sx = -0.255;
        sz = -0.095;
        effScale = 0.88;
      } else if (isWarCpuDrawStack) {
        // Rival owns RIGHT side of table: Rival Draw deck sits cleanly at (+0.255, -0.072)
        sx = 0.255;
        sz = -0.072;
        effScale = 0.90;
      } else if (st.id === 'war-spoils-cpu') {
        // Rival Won spoils sits cleanly forward of Rival's Right Draw deck (+0.255, +0.095)
        sx = 0.255;
        sz = 0.095;
        effScale = 0.88;
      } else {
        const comp: SeatCompass =
          st.ownerCompass ?? (st.side === 'left' ? 'south' : 'north');
        const bay = TABLE_COMPARTMENT_BOUNDS.bays[comp];
        sx = (bay.minX + bay.maxX) * 0.5;
        sz = (bay.minZ + bay.maxZ) * 0.5;
        effScale = 0.84;
      }

      const sliceCount = Math.min(
        Math.max(1, Number(st.sealLabel) || st.cards.length),
        isWarCpuDrawStack ? 16 : 8,
      );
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
        const posY = BASE_CARD_Y + ci * 0.00145;
        const pos = new THREE.Vector3(sx + (ci % 2) * 0.0012, posY, sz);
        const yaw = ((ci % 3) - 1) * 0.02;
        const euler = new THREE.Euler(0, yaw, Math.PI);
        if (isWarCpuDrawStack && ci === cardsToDraw.length - 1) {
          this.lastWarCpuDeckTopPos.copy(pos);
        }
        pushTableCard(pos, euler, backUv, [0, 0, 0], effScale);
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

      if (st.sealLabel) {
        // Legible antique-brass count medallion aligned directly along each War stack's outer lane (x = +-0.255):
        // Compensate extra -18mm on far (-Z) stacks for 16-card height perspective overhang so top-right red ring keeps
        // the exact same crisp clean gap as the bottom-left green ring!
        const sideOffZ = sz >= 0 ? 0.114 : -0.132;
        pushWaxSeal(
          new THREE.Vector3(sx, BASE_CARD_Y + 0.005, sz + sideOffZ),
          st.sealLabel,
          st.sealColor ?? '#9E1B22',
          0.88,
        );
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
      ) => {
        const cards = st.cards;
        if (cards.length === 0) return;
        const effScale =
          state.gameId === 'old_maid' && compass === 'south'
            ? Math.min(rawEffScale, faceUpMeldStacks.length <= 8 ? 0.86 : 0.43)
            : rawEffScale;
        const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
        const n = cards.length;
        const isSplayedInspect =
          this.splayedStackId !== null &&
          (this.splayedStackId === st.id ||
            this.splayedStackId === st.clickActionId ||
            ((this.splayedStackId === 'last_trick' || this.splayedStackId === 'elbow_last_trick') &&
              /trick/i.test(st.id)));
        const stepRatio = n <= 2 ? 0.43 : n === 3 ? 0.36 : 0.29;
        // +24mm horizontal rank-index stepping on Display-Easel melds/books/pairs (bounded cleanly to bay width & scaled on >12 stress stacks),
        // or exact proportional non-overlapping step on multi-meld Gin Showdown bays, expanded radially +28mm when splayed!
        const baseStepX = CARD_WIDTH_M * effScale * stepRatio;
        const maxBayStepX =
          n > 1
            ? Math.max(0.008, (bay.maxX - bay.minX - CARD_WIDTH_M * effScale - 0.010) / (n - 1))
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
          CARD_WIDTH_M * effScale * 0.5 +
          ((n - 1) * cardStepX) * 0.5 +
          (overrideStepX !== undefined ? 0.002 : 0.006);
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
        const setHalfSpanZ =
          CARD_HEIGHT_M * effScale * 0.5 * Math.cos(meldPitchX) + 0.006 + n * 0.0014;

        const minSafeX = bay.minX + setHalfSpanX;
        const maxSafeX = bay.maxX - setHalfSpanX;
        const cx =
          minSafeX <= maxSafeX
            ? THREE.MathUtils.clamp(rawCenterX, minSafeX, maxSafeX)
            : (bay.minX + bay.maxX) * 0.5;

        const effBayMaxZ =
          state.gameId === 'old_maid' && compass === 'south'
            ? Math.min(bay.maxZ, faceUpMeldStacks.length <= 8 ? 0.272 : 0.215)
            : state.gameId === 'old_maid' && (compass === 'west' || compass === 'east')
              ? Math.min(bay.maxZ, 0.095)
              : bay.maxZ;
        const minSafeZ = bay.minZ + setHalfSpanZ;
        const maxSafeZ = effBayMaxZ - setHalfSpanZ;
        const centerZ =
          minSafeZ <= maxSafeZ
            ? THREE.MathUtils.clamp(rawCenterZ, minSafeZ, maxSafeZ)
            : (bay.minZ + effBayMaxZ) * 0.5;
        void portraitTwoColMode;

        const wingYaw = Math.abs(cx) > 0.21 ? -Math.sign(cx) * 0.06 : 0;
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

        cards.forEach((c, ci) => {
          const centeredIdx = ci - (n - 1) * 0.5;
          const dx = centeredIdx * cardStepX;
          const dz = isSplayedInspect
            ? Math.abs(centeredIdx) * 0.009
            : n === 2
              ? Math.abs(centeredIdx) * 0.002
              : ci * 0.001;
          const yaw = isSplayedInspect
            ? centeredIdx * -0.16
            : n === 2
              ? centeredIdx * -0.04
              : centeredIdx * -0.02;
          const isLayoffCard =
            layoffCardIdSet.has(c.id) || /layoff/i.test(st.id);
          const isDeadwoodStack = /deadwood/i.test(st.id);
          const posY = baseY + ci * 0.0014 + (isLayoffCard ? 0.0075 : 0);
          const pos = new THREE.Vector3(
            cx + dx,
            posY,
            centerZ + dz + (isLayoffCard ? (compass === 'north' ? 0.014 : -0.014) : 0),
          );
          const euler = new THREE.Euler(meldPitchX, wingYaw + yaw, 0, 'YXZ');
          const quat = new THREE.Quaternion().setFromEuler(euler);

          placedStackCards.push({
            worldPos: pos.clone(),
            worldQuat: quat,
            cardScale: effScale,
          });

          if (!this.suppressedStackCardIds.has(c.id)) {
            const glow: [number, number, number] = isLayoffCard
              ? [0.06, 0.34, 0.16]
              : isInteractiveTrio || isSplayedInspect
                ? [0.24, 0.18, 0.05]
                : [0.02, 0.015, 0.004];
            const stackCardTint: [number, number, number] = isDeadwoodStack
              ? [0.91, 0.89, 0.85]
              : BRIGHT_LEGAL_TINT;
            pushTableCardShadow(pos.x, pos.z, wingYaw + yaw, effScale, 0.003 + ci * 0.0012);
            pushTableCard(pos, euler, getCardUvRect(c), glow, effScale, stackCardTint);
            if (isLayoffCard) {
              pushActiveCardFrame(pos, quat, effScale, '#4EF09A');
            } else if (isInteractiveTrio || isSplayedInspect) {
              pushActiveCardFrame(pos, quat, effScale, '#FFE27A');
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
          // Unified physical card scale (strictly inside +-12% of 0.94 stock/discard AND strictly inside 0.140m South/North bay Z depth!)
          const effScale = isPairBay
            ? stacks.length <= 4
              ? 0.82
              : stacks.length <= 8
                ? 0.76
                : 0.52
            : stacks.length <= 2
              ? 0.78
              : stacks.length <= 4
                ? 0.74
                : stacks.length <= 6
                  ? 0.68
                  : 0.48;
          const numRows = isPairBay
            ? stacks.length <= 3
              ? 1
              : stacks.length <= 14
                ? 2
                : 3
            : stacks.length <= 2
              ? 1
              : stacks.length <= 10
                ? 2
                : 3;
          const colsPerRow = Math.ceil(stacks.length / numRows);
          const signZ = compass === 'north' ? -1 : 1;
          const rowZs =
            numRows === 1
              ? [
                  compass === 'south' && isPairBay
                    ? bay.minZ + CARD_HEIGHT_M * effScale * 0.5 + 0.003
                    : (bay.minZ + bay.maxZ) * 0.5,
                ]
              : numRows === 2
                ? compass === 'north'
                  ? [-0.245, -0.175]
                  : [0.175, 0.245]
                : [
                    bay.minZ + 0.042,
                    (bay.minZ + bay.maxZ) * 0.5,
                    bay.maxZ - 0.042,
                  ];

          stacks.forEach((st, idx) => {
            const row = Math.floor(idx / colsPerRow);
            const col = idx % colsPerRow;
            const itemsInRow = Math.min(colsPerRow, stacks.length - row * colsPerRow);
            const n = st.cards.length;
            const stepRatio = n <= 2 ? 0.43 : n === 3 ? 0.36 : 0.29;
            const cardStepX = CARD_WIDTH_M * effScale * stepRatio;
            const halfW = CARD_WIDTH_M * effScale * 0.5 + ((n - 1) * cardStepX) * 0.5 + 0.002;
            const availSpanX = Math.max(0.02, bay.maxX - bay.minX - halfW * 2);
            const stepX =
              itemsInRow > 1
                ? Math.min(halfW * 2.15, availSpanX / (itemsInRow - 1))
                : 0;
            const sx = (col - (itemsInRow - 1) * 0.5) * stepX;
            const sz = rowZs[Math.min(row, rowZs.length - 1)] ?? signZ * 0.215;
            const riserY = row * 0.0024;
            emitFaceUpMeldAt(st, compass, sx, sz, riserY, effScale);
          });
        } else {
          const sideSign = compass === 'west' ? -1 : 1;
          const effScale = isPairBay
            ? stacks.length <= 4
              ? 0.72
              : stacks.length <= 8
                ? 0.62
                : 0.50
            : stacks.length <= 3
              ? 0.68
              : stacks.length <= 6
                ? 0.56
                : 0.44;
          const numCols = isPairBay
            ? stacks.length <= 4
              ? 1
              : 2
            : stacks.length <= 6
              ? 1
              : 2;
          const rowsPerCol = Math.ceil(stacks.length / numCols);
          const colXs =
            numCols === 1
              ? [(bay.minX + bay.maxX) * 0.5]
              : [sideSign * 0.320, sideSign * 0.235];

          const bayMaxZ =
            state.gameId === 'old_maid' ? Math.min(bay.maxZ, 0.095) : bay.maxZ;
          stacks.forEach((st, idx) => {
            const col = Math.floor(idx / rowsPerCol);
            const row = idx % rowsPerCol;
            const itemsInCol = Math.min(rowsPerCol, stacks.length - col * rowsPerCol);
            const sx = colXs[Math.min(col, colXs.length - 1)];
            const halfZ = CARD_HEIGHT_M * effScale * 0.5 + 0.002;
            const availSpanZ = Math.max(0.02, bayMaxZ - bay.minZ - halfZ * 2);
            const stepZ =
              itemsInCol > 1
                ? Math.min(halfZ * 2.05, availSpanZ / (itemsInCol - 1))
                : 0;
            const midZ = (bay.minZ + bayMaxZ) * 0.5;
            const sz = midZ + (row - (itemsInCol - 1) * 0.5) * stepZ;
            const riserY = row * 0.0020 + col * 0.0008;
            emitFaceUpMeldAt(st, compass, sx, sz, riserY, effScale);
          });
        }
      };

      // Dedicated Single-Row Proportional Multi-Stack Gin Rummy Showdown Bay Layout:
      // Renders ALL 1..4 stacks per player (Meld 1, Meld 2, Meld 3, tagged Layoffs & Deadwood — all 10 cards!)
      // cleanly side-by-side inside TABLE_COMPARTMENT_BOUNDS.bays.north/south with ZERO 2-row Z-clamp burial!
      const layoutGinShowdownSingleRowBay = (compass: 'north' | 'south', stacks: VisualTableStack[]) => {
        if (stacks.length === 0) return;
        const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
        const bayW = bay.maxX - bay.minX - 0.006;
        const gapM = stacks.length >= 4 ? 0.009 : stacks.length === 3 ? 0.012 : 0.018;
        const stepRatioFor = (n: number) =>
          stacks.length >= 4 ? 0.20 : stacks.length === 3 ? 0.24 : n >= 5 ? 0.23 : 0.30;
        const unitWFor = (n: number) =>
          CARD_WIDTH_M * (1 + Math.max(0, n - 1) * stepRatioFor(n));
        const sumUnitW = stacks.reduce((acc, st) => acc + unitWFor(st.cards.length), 0);
        const totalGap = Math.max(0, stacks.length - 1) * gapM;
        const maxScaleCap = stacks.length <= 2 ? 0.76 : stacks.length === 3 ? 0.68 : 0.58;
        const effScale = Math.max(
          0.42,
          Math.min(maxScaleCap, (bayW - totalGap) / Math.max(0.05, sumUnitW)),
        );
        const stackWidths = stacks.map((st) => unitWFor(st.cards.length) * effScale);
        const totalSpan =
          stackWidths.reduce((acc, w) => acc + w, 0) + totalGap;
        let cursorX = (bay.minX + bay.maxX) * 0.5 - totalSpan * 0.5;
        const midZ = (bay.minZ + bay.maxZ) * 0.5;
        stacks.forEach((st, idx) => {
          const w = stackWidths[idx];
          const cx = cursorX + w * 0.5;
          const stepX = CARD_WIDTH_M * effScale * stepRatioFor(st.cards.length);
          emitFaceUpMeldAt(st, compass, cx, midZ, idx * 0.0005, effScale, false, stepX);
          cursorX += w + gapM;
        });
      };

      const usePortraitTwoColumnBays =
        isPortraitStacks &&
        (state.gameId === 'go_fish' || state.gameId === 'old_maid');

      if (state.gameId === 'gin_rummy') {
        layoutGinShowdownSingleRowBay('north', byCompass.north);
        layoutGinShowdownSingleRowBay('south', byCompass.south);
        layoutBayStacks('west', byCompass.west);
        layoutBayStacks('east', byCompass.east);
      } else if (usePortraitTwoColumnBays) {
        // Mobile Portrait 2-column vertical bays:
        // - North & South bays step cleanly in 2 balanced columns (left/right halves stepped North->South inside each bay)
        // - West & East bays flank at x = -0.24..-0.28m & +0.24..+0.28m (stepped North->South strictly inside TABLE_COMPARTMENT_BOUNDS!)
        for (const compass of ['north', 'south'] as const) {
          const stacks = byCompass[compass];
          if (stacks.length === 0) continue;
          const bay = TABLE_COMPARTMENT_BOUNDS.bays[compass];
          const maxCardsInBay = Math.max(...stacks.map((s) => s.cards.length));
          const isPairBay = maxCardsInBay <= 2;
          const effScale = isPairBay
            ? stacks.length <= 2
              ? 0.86
              : stacks.length <= 4
                ? 0.78
                : stacks.length <= 8
                  ? 0.64
                  : 0.44
            : stacks.length <= 2
              ? 0.88
              : stacks.length <= 4
                ? 0.78
                : stacks.length <= 8
                  ? 0.58
                  : 0.42;
          const rowsPerCol = Math.max(1, Math.ceil(stacks.length / 2));
          const effBayMaxZ =
            state.gameId === 'old_maid' && compass === 'south'
              ? Math.min(bay.maxZ, 0.215)
              : bay.maxZ;
          const zSpan = Math.max(0.02, effBayMaxZ - bay.minZ - CARD_HEIGHT_M * effScale);
          const colXs = stacks.length === 1 ? [0] : [-0.102, 0.102];
          stacks.forEach((st, idx) => {
            const col = idx % colXs.length;
            const row = Math.floor(idx / colXs.length);
            const tRow =
              rowsPerCol > 1
                ? row / (rowsPerCol - 1)
                : state.gameId === 'old_maid' && compass === 'south'
                  ? 0.0
                  : 0.5;
            const sz = bay.minZ + CARD_HEIGHT_M * effScale * 0.5 + tRow * zSpan;
            const riserY = Math.min(0.024, row * 0.0020 + col * 0.0006);
            emitFaceUpMeldAt(st, compass, colXs[col], sz, riserY, effScale, true);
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
    //    Suppress cleanly when: (a) Blackjack dealer cards are on felt, (b) overhead Table-Cam/macro_felt hides busts
    //    (ZERO disembodied red fans hovering on empty chairs!), (c) Director hides off-screen edge rival, or (d) wide-armed drama pose!
    const hideRivalFansForBlackjack = Boolean(
      isBlackjackMode &&
        this.pokerBlackjackState?.blackjackDealerCards &&
        this.pokerBlackjackState.blackjackDealerCards.length > 0,
    );
    const restRivalStacksOnRimForOverhead = this.tableCamFlatten01 >= 0.45;
    this.lastRivalSlotPositions.clear();
    for (
      let rIdx = 0;
      !hideRivalFansForBlackjack && rIdx < state.rivals.length;
      rIdx += 1
    ) {
      const rival = state.rivals[rIdx];
      if (this.directorHiddenRivalIds.has(rival.playerId)) continue;
      if (this.rivalFanModifiers.get(rival.playerId)?.hideFan && !restRivalStacksOnRimForOverhead) continue;
      const anchor = this.rivalHandAnchors.get(rival.playerId);
      const inFlightToRival = incomingRivalCounts.get(rival.playerId) ?? 0;
      const visibleHandCount = Math.max(0, rival.handCount - inFlightToRival);
      if (!anchor || visibleHandCount <= 0) continue;

      // Overhead Table-Cam / Showdown grounding: when busts feather out, rest each rival's cards neatly stacked flat
      // on their own tabletop rim with soft drop shadows — ZERO disembodied fans hovering over empty wooden chairs!
      if (restRivalStacksOnRimForOverhead) {
        const comp = rival.seatCompass ?? rival.compass ?? (Math.abs(anchor.rotY) < 0.25 ? 'north' : anchor.pos.x < 0 ? 'west' : 'east');
        const seatHasFaceUpMelds = faceUpMeldStacks.some(
          (st) => (st.ownerCompass ?? (st.side === 'left' ? 'south' : 'north')) === comp,
        );
        const isCompletedShowdown =
          state.phase === 'hand_over' || state.phase === 'match_over';
        // In Gin Rummy Showdown (or whenever North's hand is already laid face-up on the felt in Showdown),
        // hide the duplicate face-down resting rim stack so it NEVER overlaps laid-down melds!
        if (state.gameId === 'gin_rummy' && (seatHasFaceUpMelds || isCompletedShowdown)) {
          continue;
        }
        // Pull West/East resting rim stacks neatly inside +-0.258m so 100% of North, West & East rim stacks keep
        // generous ~12px wooden breathing margins inside tight chair-cropped Portrait Table-Cam 4-edge framing!
        const rimX =
          comp === 'west'
            ? seatHasFaceUpMelds ? -0.312 : -0.258
            : comp === 'east'
              ? seatHasFaceUpMelds ? 0.312 : 0.258
              : 0.0;
        const rimZ =
          comp === 'north'
            ? seatHasFaceUpMelds ? -0.358 : -0.278
            : -0.020;
        const rimYaw = comp === 'west' ? Math.PI * 0.5 : comp === 'east' ? -Math.PI * 0.5 : 0.0;
        const rimSlices = Math.min(visibleHandCount, 6);
        const rimScale = seatHasFaceUpMelds ? 0.64 : 0.76;
        pushTableCardShadow(rimX, rimZ, rimYaw, rimScale, Math.min(0.016, rimSlices * 0.0014));
        for (let si = 0; si < rimSlices; si += 1) {
          const jitter = ((si % 3) - 1) * 0.014;
          const pos = new THREE.Vector3(rimX + (si % 2) * 0.0012, BASE_CARD_Y + si * 0.00135, rimZ);
          pushTableCard(pos, new THREE.Euler(0, rimYaw + jitter, Math.PI), backUv, [0, 0, 0], rimScale);
        }
        continue;
      }

      const isBlindPick = Boolean(rival.allowBlindSlotPick);
      const count = isPokerMode ? Math.min(visibleHandCount, 2) : Math.min(visibleHandCount, 14);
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
        : isCompact4PPortrait
          ? Math.min(0.132, Math.max(0.056, count * 0.0132))
          : isPortraitStacks || isShortLandscape
            ? Math.min(0.205, Math.max(0.075, count * 0.0195))
            : Math.min(0.245, Math.max(0.085, count * 0.023));
      // Cohesive tightly overlapped 2-card Poker cup on North seat (ZERO split-apart chest gap between hole cards!)
      const baseFanWidth = isPokerTwoCardHold ? (isNorthSeat ? 0.044 : 0.060) : rawBaseFanWidth;
      const actionSpreadMult = fanActionMod ? fanActionMod.spreadMult : 1.0;
      const anchorWidthScale = anchor.fanWidthScale ?? 1.0;
      // On wide-spaced North hooves/paws (especially Hank the Mule with 1-3c late-game hands!), ensure small fans
      // nest directly into a real hoof/paw rather than floating freestanding in the center gap between hooves!
      const minSmallNorthSpan =
        isNorthSeat && !isPokerTwoCardHold && count === 3
          ? 0.145
          : isNorthSeat && !isPokerTwoCardHold && count === 2
            ? 0.085
            : 0;
      const fanWidth = Math.max(
        minSmallNorthSpan,
        baseFanWidth * postureSpreadMult * actionSpreadMult * anchorWidthScale,
      );
      const smallHandHoofShiftX =
        isNorthSeat && !isPokerTwoCardHold && count <= 2 && (rival.mascotId === 'mochi' || rival.mascotId === 'barnaby')
          ? 0.070
          : isNorthSeat && !isPokerTwoCardHold && count === 3 && rival.mascotId === 'mochi'
            ? 0.018
            : 0.0;

      const cardScale = isBlindPick
        ? isShortLandscape
          ? 0.72
          : isPortraitStacks
            ? 0.74
            : anchor.isV3GripLocked
              ? 0.78
              : 0.90
        : isPokerTwoCardHold && isNorthSeat
          ? isCompact4PPortrait
            ? 0.62
            : 0.78
          : isCompact4PPortrait
            ? 0.53
            : isShortLandscape
              ? 0.64
              : isPortraitStacks
                ? 0.68
                : 0.72;
      const baseRollSpan = isPokerTwoCardHold
        ? 0.22
        : isBlindPick
          ? 0.56
          : isCompact4PPortrait
            ? 0.48
            : 0.52;
      const fanRollSpan = baseRollSpan * postureSpreadMult * actionSpreadMult;
      const nowSecForFan = now * 0.001;
      const phaseSeed = rIdx * 2.15 + 0.7;

      // Coupled respiratory breath & posture shift on the entire held fan
      const breathWave = Math.sin(nowSecForFan * 1.68 + phaseSeed);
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
      const fanSwayX =
        posture === 'head_shake_deny'
          ? Math.sin(nowSecForFan * 11.5 + phaseSeed) * 0.012
          : Math.sin(nowSecForFan * 0.75 + phaseSeed) * 0.004;
      const fanTapBounceY = isCelebrateLean
        ? Math.abs(Math.sin(nowSecForFan * 6.8 + phaseSeed)) * 0.012
        : isGroanDroop
          ? -0.014
          : isJolted
            ? 0.016
            : 0.0;

      const activeScanFloat = isStudyingHand
        ? ((nowSecForFan * (rival.isDeliberatingHeavy ? 1.65 : 2.45)) % Math.max(1, count))
        : -99;
      const fidgetState = this.rivalFidgetStates.get(rival.playerId);
      const fidgetPrimaryIdx = count > 1 ? Math.floor(count * 0.38) : 0;
      const fidgetSecondaryIdx = count >= 3 ? Math.floor(count * 0.66) : -1;
      const sagTiltRad = fanActionMod?.sagTiltRad ?? 0;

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

        // Live thinking fidget (+8mm gentle lift, or +16mm hold-and-tuck False Pull) on 1-2 individual 3D cards!
        let fidgetLiftY = 0;
        let fidgetTiltZ = 0;
        if (fidgetState && fidgetState.intensity > 0.01) {
          const isPrimary = i === fidgetPrimaryIdx;
          const isSecondary = i === fidgetSecondaryIdx;
          if (isPrimary || isSecondary) {
            const fi = fidgetState.intensity;
            if (fidgetState.falsePull && isPrimary) {
              // 1.4s hold-and-tuck False Pull: smooth rise (0..0.32), brief hold at +16mm (0.32..0.68), tuck back down (0.68..1.0)
              const cyc = (fidgetState.elapsedSec % 1.4) / 1.4;
              const env =
                cyc < 0.32
                  ? THREE.MathUtils.smoothstep(cyc, 0.0, 0.32)
                  : cyc < 0.68
                    ? 1.0
                    : 1.0 - THREE.MathUtils.smoothstep(cyc, 0.68, 1.0);
              fidgetLiftY = 0.016 * fi * env;
              fidgetTiltZ = 0.055 * fi * env;
            } else {
              const wave = 0.5 + 0.5 * Math.sin(fidgetState.elapsedSec * 4.2 + (isSecondary ? 1.7 : 0));
              fidgetLiftY = 0.008 * fi * wave;
              fidgetTiltZ = (isPrimary ? 1 : -1) * 0.032 * fi * wave;
            }
          }
        }
        // Gus crooked uneven fan sag on groan/bust beats
        const sagDropY = sagTiltRad > 0.001 ? -Math.abs(t) * 0.014 - (i % 2 === 0 ? 0.004 : 0) : 0;

        // Visible human card-thumbing & candidate inspection lift as opponent scans across their hand
        const scanDist = isStudyingHand ? Math.abs(i - activeScanFloat) : 99;
        const thinkingCardPulse =
          scanDist < 1.15
            ? Math.cos((scanDist / 1.15) * Math.PI * 0.5) *
              (rival.isDeliberatingHeavy ? 0.028 : 0.018)
            : 0;
        const thinkingCardTiltZ =
          (scanDist < 1.15
            ? Math.sin(((i - activeScanFloat) / 1.15) * Math.PI * 0.5) * 0.075
            : 0) +
          fidgetTiltZ +
          (sagTiltRad > 0.001 ? sagTiltRad * (i % 2 === 0 ? 1 : -0.55) : 0);
        const tellJitterY =
          isTellSlot && rival.activeTellKind === 'pair_bounce'
            ? Math.abs(Math.sin(nowSecForFan * 6.4 + i)) * 0.014
            : isTellSlot && rival.activeTellKind === 'nervous_jitter'
              ? Math.sin(nowSecForFan * 12.0 + i) * 0.006
              : 0;
        const breathFanBob =
          breathWave * 0.0045 +
          Math.sin(nowSecForFan * 1.85 + i * 0.42 + phaseSeed) * (isStudyingHand ? 0.0032 : 0.0016);

        const liftY =
          (isHoveredSlot ? 0.030 : 0) +
          (isProwledSlot ? 0.028 : 0) +
          (isHintSlot ? 0.020 : 0) +
          (isTellSlot ? 0.014 : 0) +
          (isBlindPick ? 0.008 : 0) +
          fidgetLiftY +
          sagDropY +
          thinkingCardPulse +
          tellJitterY +
          fanTapBounceY +
          breathFanBob;

        // When anchor is pixel-locked to a V3 stop-motion animal's actual gripping hand/hoof/trunk,
        // seat the LOWER EDGE of the curved card fan squarely INSIDE the grip point (ZERO empty gap above paws!)
        // In Poker 2-card mode on North seat, align the 2 tightly overlapped hole cards right inside the
        // center-cupped poker_peek hands (+0.026m Y) directly behind the Layer-3 north_poker_grip_cap fingers!
        const pokerNorthDropY = isPokerTwoCardHold && isNorthSeat ? 0.026 : 0.0;
        const actionShiftX = (fanActionMod ? fanActionMod.shiftX : 0.0) + smallHandHoofShiftX;
        const actionShiftY = fanActionMod ? fanActionMod.shiftY : 0.0;
        const actionShiftZ = fanActionMod?.shiftZ ?? 0.0;
        const baseHeightY =
          (anchor.isV3GripLocked
            ? CARD_HEIGHT_M * cardScale * 0.25
            : isBlindPick
              ? 0.086
              : isShortLandscape
                ? 0.054
                : 0.075) +
          pokerNorthDropY +
          actionShiftY;
        // Curved inward hand-held arc (strictly INSIDE Layer-2 behind co-planar +0.008m Layer-3 paws — NEVER push Poker cards ahead of paws,
        // and for Beau's East/West Old Maid blind-pick fans keep outer cards strictly forward of his blue feathered neck!)
        const isPeacockSideBlind = isBlindPick && !isNorthSeat && rival.mascotId === 'peacock';
        const arcDepthZ =
          (anchor.isV3GripLocked
            ? (isPeacockSideBlind ? 0.006 : -Math.pow(Math.abs(t) * 1.4, 2) * 0.002) +
              i * 0.00022 +
              fanForwardZ * 0.12
            : -Math.pow(Math.abs(t) * 1.4, 2) * 0.016 + i * 0.0018 + fanForwardZ) +
          actionShiftZ;
        const arcArchY = Math.cos(t * 1.95) * (anchor.isV3GripLocked ? 0.010 : 0.016);
        const localOffset = new THREE.Vector3(
          t * (anchor.isV3GripLocked && count >= 10 ? fanWidth * 0.80 : fanWidth) + fanSwayX + actionShiftX,
          baseHeightY + arcArchY + liftY,
          arcDepthZ,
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
          (anchor.isV3GripLocked ? -Math.PI * 0.465 : -Math.PI * 0.44) + fanBasePitchOffset * (anchor.isV3GripLocked ? 0.55 : 1.0),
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
        const fanDepthShade = 0.82 + 0.16 * fanOrderFrac;
        const rivalCardTint: [number, number, number] = isBlindPick
          ? [1.05 * fanDepthShade, 1.00 * fanDepthShade, 0.88 * fanDepthShade]
          : state.gameId === 'old_maid'
            ? [0.90 * fanDepthShade, 0.89 * fanDepthShade, 0.90 * fanDepthShade]
            : [fanDepthShade * 0.98, fanDepthShade * 0.95, fanDepthShade * 0.93];
        pushTableCard(worldPos, euler, backUv, glow, cardScale, rivalCardTint);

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

    // 6. Foreground Human 3D Hand (Hi-DPI 384x540 + Drop Shadows + Legal Dimming + Prominence/Parting + Live Drag!)
    //    Tucked/hidden cleanly during Director `close_up_rival` broadcast close-ups so zero cards clip the tabletop!
    this.lastHandPlacements = [];
    this.handSpringsSettling = false;
    if (camera && state.humanHand.length > 0 && !this.directorHideHumanHand && !suppressClassicHumanHand) {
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
        if (p < 0.26) {
          const gp = p / 0.26;
          const gEase = 1 - Math.pow(1 - gp, 2.4);
          pos.lerpVectors(f.fromPos, f.gatherPos, gEase);
          travelDx = f.gatherPos.x - f.fromPos.x;
          travelDz = f.gatherPos.z - f.fromPos.z;
          bankEnv = Math.sin(gp * Math.PI) * 0.45;
        } else {
          const sp = (p - 0.26) / 0.74;
          const sEase = sp < 0.5 ? 2 * sp * sp : 1 - Math.pow(-2 * sp + 2, 2) / 2;
          pos.lerpVectors(f.gatherPos, f.toPos, sEase);
          pos.y += Math.sin(sp * Math.PI) * f.arcHeight;
          travelDx = f.toPos.x - f.gatherPos.x;
          travelDz = f.toPos.z - f.gatherPos.z;
          bankEnv = Math.sin(sp * Math.PI);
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
          if (f.peekPoise && ap > 0.45 && ap < 0.92) {
            const poiseEnv = Math.sin(((ap - 0.45) / 0.47) * Math.PI);
            pos.y += poiseEnv * 0.028;
            flightScale *= 1 + poiseEnv * 0.10;
          }
          bankEnv = Math.sin(ap * Math.PI);
        }
      } else {
        const ease = 1 - Math.pow(1 - p, 3);
        pos.lerpVectors(f.fromPos, f.toPos, ease);
        pos.y += Math.sin(Math.pow(p, 0.84) * Math.PI) * f.arcHeight;
      }

      const aeroBankRoll = THREE.MathUtils.clamp(-travelDx * 0.38, -0.22, 0.22) * bankEnv;
      const pondSpecTilt =
        f.isPondDraw && p < 0.34 ? -0.26 * Math.sin((p / 0.34) * Math.PI) : 0;
      const aeroGlidePitch =
        pondSpecTilt +
        (f.isDeckOrFanPeel && p < 0.22 ? -0.14 * (p / 0.22) : 0) +
        THREE.MathUtils.clamp(travelDz * 0.26, -0.16, 0.16) * bankEnv;
      const flipProgress = f.isDeckOrFanPeel ? Math.max(0, (p - 0.16) / 0.72) : p;
      const easeRot = 1 - Math.pow(1 - Math.min(1, flipProgress), 2.4);
      const yaw = f.startRotY + easeRot * f.spinYaw;

      let flipZ: number;
      if (!f.faceUp) {
        flipZ = Math.PI + aeroBankRoll;
      } else if (f.startFaceUp) {
        flipZ = aeroBankRoll;
      } else {
        flipZ = (1 - easeRot) * Math.PI + aeroBankRoll;
      }

      let flightEuler = new THREE.Euler(aeroGlidePitch, yaw, flipZ, 'YXZ');
      const isHumanHandDeal =
        f.kind === 'deal_or_play' &&
        (f.toEndpoint === 'human' || (!f.toEndpoint && f.toPos.z > 0.35));
      if (f.isHeroPickupPeel && camera) {
        // 340ms 1.35x tilted hero peel arcing dramatically toward the camera lens before slotting into player's hand!
        const heroEnv = Math.sin(p * Math.PI);
        flightScale = THREE.MathUtils.lerp(startSc, endSc, p) * (1.0 + 0.35 * heroEnv);
        const camToward = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        pos.addScaledVector(camToward, 0.095 * heroEnv);
      }
      if (isHumanHandDeal && camera) {
        // Prevent mid-deal Z-slicing through settled foreground hand cards:
        // Lift smoothly toward camera (+0.036m * sin(p*PI)) & slerp flight orientation into target hand slot worldQuat over p in [0.55, 1.0]!
        const camForwardToViewer = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        pos.addScaledVector(camForwardToViewer, 0.036 * Math.sin(p * Math.PI));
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

      const flightGlow: [number, number, number] = f.isPondDraw
        ? [0.24, 0.18, 0.06]
        : f.kind === 'trick_sweep'
          ? [0.16, 0.12, 0.04]
          : [0.15, 0.11, 0.035];
      pushTableCard(
        pos,
        flightEuler,
        f.faceUp || f.startFaceUp ? getCardUvRect(f.card) : backUv,
        flightGlow,
        flightScale,
      );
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

      pushTableCardShadow(ox - 0.075, oz, 0, shScale, 0.026);
      pushTableCardShadow(ox + 0.075, oz, 0, shScale, 0.026);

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

    // 7C. Classic War Spoils Domino Flip (2x3 Portrait / Horizontal Landscape cascade, 45ms stagger, golden stolenRoyalIds glow!)
    if (this.warDominoAnim) {
      const wd = this.warDominoAnim;
      const elapsedWd = now - wd.startMs;
      if (elapsedWd >= wd.durationMs) {
        this.warDominoAnim = null;
      } else {
        const isPortraitDomino = this.viewportWidth / Math.max(1, this.viewportHeight) < 0.85;
        const countWd = wd.cards.length;
        const dominoScale = isPortraitDomino ? 0.80 : 0.86;
        const flipDurMs = Math.max(220, Math.min(380, wd.durationMs * 0.42));
        for (let wi = 0; wi < countWd; wi += 1) {
          const card = wd.cards[wi];
          const cardAge = elapsedWd - wi * wd.staggerMs;
          const flipT = THREE.MathUtils.clamp(cardAge / flipDurMs, 0, 1);
          const easeT = flipT * flipT * (3 - 2 * flipT);
          let dx: number;
          let dz: number;
          if (isPortraitDomino) {
            // 2x3 Portrait domino grid (cols: +-0.095m, rows: -0.14m, 0.0m, +0.14m)
            const col = wi % 2;
            const row = Math.floor(wi / 2) % 3;
            dx = (col === 0 ? -1 : 1) * 0.095;
            dz = (row - 1) * 0.14;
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
    if (this.feltGhostSlips.length > 0) {
      this.feltGhostSlips = this.feltGhostSlips.filter((g) => now - g.startMs < g.durationMs);
      for (const g of this.feltGhostSlips) {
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
    this.cardMesh.instanceMatrix.needsUpdate = true;
    this.uvRectAttr.needsUpdate = true;
    this.glowAttr.needsUpdate = true;
    this.tintAttr.needsUpdate = true;
    this.cornerSqueezeAttr.needsUpdate = true;

    this.handCardMesh.count = handIdx;
    this.handCardMesh.visible = handIdx > 0;
    this.handCardMesh.instanceMatrix.needsUpdate = true;
    this.handUvRectAttr.needsUpdate = true;
    this.handGlowAttr.needsUpdate = true;
    this.handTintAttr.needsUpdate = true;
    this.handCornerSqueezeAttr.needsUpdate = true;

    this.handShadowMesh.count = shadowIdx;
    this.handShadowMesh.instanceMatrix.needsUpdate = true;

    this.activeCardFrameMesh.count = frameIdx;
    this.activeCardFrameMesh.instanceMatrix.needsUpdate = true;
    if (frameIdx > 0 && this.activeCardFrameMesh.instanceColor) {
      this.activeCardFrameMesh.instanceColor.needsUpdate = true;
    }

    this.brassClipMesh.count = clipIdx;
    this.brassClipMesh.instanceMatrix.needsUpdate = true;

    this.waxSealMesh.count = sealIdx;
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

    const layoutSig = `${this.viewportWidth}x${this.viewportHeight}|${this.handFocused}|${camera.fov.toFixed(2)}`;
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

    // Prune spring cache entries for cards no longer in hand
    const liveCardIds = new Set(hand.map((h) => h.card.id));
    for (const cachedId of [...this.handSprings.keys()]) {
      if (!liveCardIds.has(cachedId)) {
        this.handSprings.delete(cachedId);
      }
    }

    // 2-Tier Curved Parlor Fan on Portrait phones ONLY when holding >= 8 cards (keeps 1..7 cards in ONE tactile curved thumb-fan arc
    // while keeping >= 45 CSS px hit targets & 0px clipping across 360x660 & 390x844!).
    const isEyesOverCardsPeekDip = isPortrait && this.currentHandDipPx <= -12 && this.currentHandDipPx > -24;
    const useTwoTier = isPortrait && hand.length >= (isEyesOverCardsPeekDip ? 9 : 8);
    const zStep = 0.0034;
    const archDrop = isPortrait
      ? useTwoTier
        ? 0.011
        : 0.017
      : isShortLandscape
        ? 0.010
        : 0.024;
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
        ? 0.54
        : this.handFocused
          ? 0.71
          : 0.68
      : isShortLandscape
        ? hand.length >= 11
          ? 0.68
          : 0.78
        : isPortrait
          ? hand.length >= 7
            ? isEyesOverCardsPeekDip
              ? 0.58
              : 0.62
            : hand.length >= 6
              ? isEyesOverCardsPeekDip
                ? 0.64
                : 0.71
              : this.handFocused
                ? 0.86
                : 0.83
          : this.handFocused
            ? 0.90
            : 0.87;

    const computeRowBaselineSlots = (
      cardsInRow: VisualHandCard[],
      rowYFrac: number,
      zDepthOffset: number,
      cardScale: number,
    ) => {
      const n = cardsInRow.length;
      const maxRoll = isPortrait
        ? useTwoTier
          ? 0.068
          : n >= 7
            ? 0.105
            : 0.125
        : isShortLandscape
          ? 0.08
          : 0.15;
      const closestLz = Math.max(0.35, dist - zDepthOffset - Math.max(1, n) * zStep - 0.032);
      const visHalfW = halfVisW * (closestLz / dist);
      const visHalfH = halfVisH * (closestLz / dist);
      const ext = computeCardHalfExtents(cardScale, maxRoll, false);
      const padLeft = visHalfW * (isPortrait ? 0.020 : isShortLandscape ? 0.285 : 0.030);
      const padRight = visHalfW * (isPortrait ? 0.020 : isShortLandscape ? 0.145 : 0.030);
      const padY = visHalfH * (isShortLandscape ? 0.035 : isPortrait ? 0.108 : 0.042);
      const maxDownY = Math.max(0.05, visHalfH - ext.hy - archDrop - padY);
      const centerY = -Math.min(halfVisH * rowYFrac, maxDownY);
      const hardSpan = Math.max(0.02, 2.0 * visHalfW - 2.0 * ext.hx - padLeft - padRight);
      const desiredSpan = isPortrait
        ? hardSpan
        : isShortLandscape
          ? hardSpan * 0.97
          : Math.min(hardSpan, halfVisW * (n >= 10 ? 1.68 : 1.54));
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
          const backBase = computeRowBaselineSlots(baseBackCards, 0.515, -0.045, baseRowScale);
          const frontBase = computeRowBaselineSlots(
            baseFrontCards,
            isPortrait ? 0.768 : 0.77,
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
      if (activeDragCardId) {
        const splitAt = Math.ceil(previewHand.length / 2);
        tierBackCards = previewHand.slice(0, splitAt);
        tierFrontCards = previewHand.slice(splitAt);
      } else {
        [tierBackCards, tierFrontCards] = splitHandIntoTiers(previewHand);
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
          ? 0.068
          : nCards >= 7
            ? 0.105
            : 0.125
        : isShortLandscape
          ? 0.08
          : 0.15;

      const baseClosestLz = Math.max(0.35, dist - zDepthOffset - nCards * zStep - 0.032);
      const baseVisHalfW = halfVisW * (baseClosestLz / dist);
      const baseVisHalfH = halfVisH * (baseClosestLz / dist);
      const baseExt = computeCardHalfExtents(cardScale, maxRoll, false);
      const safePadLeft = baseVisHalfW * (isPortrait ? 0.012 : isShortLandscape ? 0.285 : 0.026);
      const safePadRight = baseVisHalfW * (isPortrait ? 0.012 : isShortLandscape ? 0.145 : 0.026);
      const safePadY = baseVisHalfH * (isShortLandscape ? 0.165 : isPortrait ? 0.108 : 0.042);

      const maxDownwardCenterY = Math.max(
        0.05,
        baseVisHalfH - baseExt.hy - archDrop - safePadY,
      );
      const effectiveDipPx =
        this.currentHandDipPx < -120
          ? this.currentHandDipPx * (useTwoTier ? 2.35 : 1.55)
          : this.currentHandDipPx;
      const dipMeters =
        (effectiveDipPx / Math.max(240, this.viewportHeight)) * (2 * baseVisHalfH);
      const baseCenterY = -Math.min(halfVisH * rowYFrac, maxDownwardCenterY) + dipMeters;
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
      const isUniformPassMultiSelect =
        activePhase === 'passing_cards' &&
        !anyHoveredInHand &&
        (useTwoTier && rowIndex === 1 ? true : selectedCountInRow > 1);
      const singleSelectedIdx =
        !anyHoveredInHand && !isUniformPassMultiSelect && selectedCountInRow === 1
          ? selectedIndices[0]
          : -1;

      let focalSubCounter = 0;

      // Precompute per-card target scale, roll, and Z-depth!
      // Non-focal cards strictly maintain monotonic left-to-right Z (lz[0] < lz[1] < ...) so all upright top-left corner indices remain visible!
      const cardMeta = rowCards.map((hc, idx) => {
        const playable = isHandCardPlayableFlag(hc);
        const isIllegalActivePlay = !playable && activePhase === 'playing';
        const isDimmed = (shouldDimUnplayable && !playable) || isIllegalActivePlay;
        const isDragged = activeDragCardId === hc.card.id;
        const isKbFocused =
          this.keyboardFocusTarget?.kind === 'hand_card' &&
          (this.keyboardFocusTarget.key === hc.clickKey ||
            this.keyboardFocusTarget.key === hc.card.id);
        const isHovered = !isDragged && (matchesHoverOrFocus(hc) || isKbFocused);
        const isGoFishRestingPairMate =
          !hc.isSelected &&
          !isHovered &&
          !isDragged &&
          !isKbFocused &&
          ((activeGameId === 'go_fish' &&
            Boolean(hc.isGoFishSetReady || hc.isGoFishCapReady)) ||
            ((activeGameId === 'gin_rummy' || activeGameId === 'old_maid') &&
              Boolean(hc.hasPairMate)));
        const shakeActive = Boolean(this.sampleRejectShake(nowMs, hc.card.id, hc.clickKey));
        const isFrontFocal =
          isDragged ||
          (activeDragCardId === null && isHovered && !shakeActive) ||
          (idx === singleSelectedIdx && !isIllegalActivePlay);
        const isFocalProminent = isDragged || (isHovered && !isDimmed && !isIllegalActivePlay);
        const hasFrame =
          isDragged ||
          isHovered ||
          isKbFocused ||
          (hc.isSelected && !isDimmed) ||
          (hc.isHinted && !isDimmed) ||
          Boolean(hc.isNewlyReceived) ||
          Boolean(hc.isBaitJutted) ||
          Boolean(hc.isDangerHighlight) ||
          isGoFishRestingPairMate ||
          shakeActive;

        let scaleMult = 1.0;
        if (isDragged) {
          scaleMult = isDragPlayZoneReady && !isDimmed ? 0.94 : 1.10;
        } else if (isFocalProminent) {
          scaleMult = 1.12;
        } else if (isHovered && isDimmed && !shakeActive) {
          scaleMult = 1.09;
        } else if (hc.isSelected && !isDimmed) {
          scaleMult = isUniformPassMultiSelect ? 1.04 : selectedCountInRow > 1 ? 1.06 : 1.1;
        } else if (hc.isHinted && !isDimmed) {
          scaleMult = 1.05;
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
        const rowFrontRestingLz = -dist + zDepthOffset + (nCards - 1) * zStep;
        if (isFrontFocal) {
          // Dragged cards pull ahead of ALL rows for cross-row dragging; hovered/selected focal cards pull cleanly ahead of their own row!
          const anchorLz = isDragged ? frontMostHandRestingLz : rowFrontRestingLz;
          const pullForward = isDragged ? 0.032 : isDimmed ? 0.014 : 0.018;
          targetLz = anchorLz + pullForward + focalSubCounter * zStep;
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
          : Math.min(hardAvailableSpan, halfVisW * (nCards >= 10 ? 1.72 : 1.58));

      // Protected floor step evaluated at the furthest Z in this row guarantees >= 45 CSS px hit width on EVERY card!
      const furthestAbsLz = Math.max(
        baseClosestLz,
        ...cardMeta.map((cm) => -cm.targetLz + 0.005),
      );
      const visHalfWAtFurthest = halfVisW * (furthestAbsLz / dist);
      const pxToMetersAtFurthest = (2 * visHalfWAtFurthest) / Math.max(320, this.viewportWidth);
      const protectedHitStep = Math.min(
        nCards > 1 ? maxSpan / (nCards - 1) : maxSpan,
        46.8 * pxToMetersAtFurthest,
      );

      // Compute neighbor-parted intervals d[0 .. nCards-2] with per-interval occlusion floors!
      const hasActiveFocalInRow = cardMeta.some((cm) => cm.isFrontFocal);
      const intervals: number[] = [];
      const minFloors: number[] = [];
      const isPartedInterval: boolean[] = [];

      for (let i = 0; i < nCards - 1; i += 1) {
        const leftM = cardMeta[i];
        const rightM = cardMeta[i + 1];
        const sameGroup = leftM.hc.groupId === rightM.hc.groupId;
        const sharedFocalCluster =
          leftM.isFrontFocal && rightM.isFrontFocal && leftM.hc.clickKey === rightM.hc.clickKey;

        const baseGap = denseRow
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

        let floorStep = protectedHitStep;
        let desiredStep = Math.max(protectedHitStep, baseGap);
        let parted = false;

        const estLx =
          nCards > 1 ? (i / (nCards - 1) - 0.5) * maxSpan : 0;
        const zL = Math.max(0.25, -leftM.targetLz);
        const zR = Math.max(0.25, -rightM.targetLz);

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
              0.0035 * cardScale +
              extraRow0PortraitPxM;
            desiredStep = Math.max(
              floorStep + 0.007 * cardScale,
              baseGap + 0.034 * cardScale + extraRow0PortraitPxM,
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
            desiredStep = Math.max(
              floorStep + 0.006 * cardScale,
              baseGap + (rightM.isDragged ? 0.030 : 0.024) * cardScale,
            );
            parted = true;
          } else if (
            !(useTwoTier && rowIndex === 1 && activePhase === 'passing_cards') &&
            ((leftM.hc.isSelected && !leftM.isDimmed) ||
              (rightM.hc.isSelected && !rightM.isDimmed))
          ) {
            desiredStep = Math.max(protectedHitStep, baseGap + 0.014 * cardScale);
            parted = true;
          }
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
            const fitRatio = maxSpan / Math.max(1e-5, minTotal);
            for (let i = 0; i < intervals.length; i += 1) {
              intervals[i] = minFloors[i] * fitRatio;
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
        const groupLift =
          activeGameId === 'go_fish'
            ? 0
            : hc.groupKind === 'trio' || hc.groupKind === 'set' || hc.groupKind === 'run'
              ? 0.009
              : hc.groupKind === 'pair'
                ? 0.004
                : 0;

        // Prominent +28..36 CSS px equivalent vertical lift for the actively selected/hovered legal card; [G4] illegal cards never stay elevated ~30px!
        const shake = this.sampleRejectShake(nowMs, hc.card.id, hc.clickKey);
        const pxToMetersY = (2 * baseVisHalfH) / Math.max(240, this.viewportHeight);
        const focalLiftM = Math.min(0.056, Math.max(0.033, 31 * pxToMetersY));
        const selectedLiftM = Math.min(0.046, Math.max(0.027, 28 * pxToMetersY));
        const isProbedByCpu = this.lastVisualState?.humanProbedSlot === rowStartGlobalIdx + idx;
        let stateLift = 0;
        if (isDragged) {
          stateLift = focalLiftM;
        } else if (isFocalProminent) {
          stateLift = hc.isSelected ? focalLiftM + 0.004 : focalLiftM;
        } else if (isHovered && isDimmed) {
          stateLift = shake ? 0.0 : focalLiftM * 0.56;
        } else if (hc.isSelected && !isDimmed) {
          stateLift = selectedLiftM;
        } else if (isProbedByCpu) {
          stateLift = Math.max(0.024, 24 * pxToMetersY);
        } else if (hc.isBaitJutted) {
          stateLift = Math.max(0.022, 22 * pxToMetersY);
        } else if (hc.isNewlyReceived) {
          stateLift = Math.max(0.018, 18 * pxToMetersY);
        } else if (hc.isHinted && !isDimmed) {
          stateLift = Math.max(0.020, 20 * pxToMetersY);
        } else if (shouldDimUnplayable && !playable) {
          stateLift = -0.015;
        } else if (playable && activeGameId !== 'go_fish') {
          stateLift = shouldDimUnplayable ? 0.012 : 0.005;
        }

        let goalLx = targetSlotLx[idx];
        let goalLy = baseCenterY - normT * normT * archDrop + groupLift + stateLift;
        const goalPitch = isDragged && isDragPlayZoneReady && !isDimmed
          ? Math.PI * 0.41 // Gently pitches forward toward tabletop play zone!
          : isFrontFocal
            ? Math.PI * 0.492
            : Math.PI * 0.485;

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

        const minLxBase = -visWHere + extBase.hx + padLeftHere;
        const maxLxBase = visWHere - extBase.hx - padRightHere;
        const minLyHere = -visHHere + extBase.hy + padYHere + Math.min(0, dipMeters);
        const maxLyHere = visHHere - extBase.hy - padYHere;

        const clampedGoalLx = THREE.MathUtils.clamp(goalLx, minLxBase, maxLxBase);
        const clampedGoalLy = THREE.MathUtils.clamp(goalLy, minLyHere, maxLyHere);

        let sp = this.handSprings.get(hc.card.id);
        if (!sp || snapSpringsThisFrame || (sp.row !== rowIndex && !activeDragCardId)) {
          sp = {
            lx: clampedGoalLx,
            ly: clampedGoalLy,
            lz: targetLz,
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
          sp.lz = targetLz;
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
            sp.lz = targetLz;
            sp.roll = desiredRoll;
            sp.pitch = desiredPitch;
            sp.scale = effScale;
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

        const localQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(pitch, 0, roll, 'ZYX'),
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
            : meta.isGoFishRestingPairMate
              ? [0.95, 1.01, 0.98]
              : BRIGHT_LEGAL_TINT;

        // Subtle stock-luminance-gated sheen (preserves deep black & rich crimson ink contrast!)
        const glow: [number, number, number] = shake
          ? [0.22 * shake.envelope, 0.03 * shake.envelope, 0.02 * shake.envelope]
          : isDragged && isDragPlayZoneReady && !isDimmed
            ? [0.14, 0.13, 0.05]
            : (isKbFocused || isFocalProminent || (hc.isSelected && !isDimmed) || hc.isHinted) &&
                !isDimmed
              ? [0.09, 0.065, 0.015]
              : playable && !shouldDimUnplayable
                ? [0.02, 0.015, 0.004]
                : playable
                  ? [0.04, 0.03, 0.008]
                  : [0, 0, 0];

        const isIncomingInFlight = this.activeSuppressedHandIds.has(hc.card.id);
        const isInFlight =
          isIncomingInFlight || this.activeFlights.some((f) => f.card.id === hc.card.id);
        if (!isIncomingInFlight) {
          pushHandCard(worldPos, worldEuler, hc.card, glow, emitScale, tint, Boolean(hc.faceDown));

          // Inter-card physical drop shadow strictly on lifted foreground human hand cards (suppressed when hand dives for Table-Cam)
          if (this.currentHandDipPx > -150) {
            const shadowLocalX = isFrontFocal ? -0.0012 * emitScale : -0.0056 * emitScale;
            const shadowLocalY = (isFrontFocal ? -0.0018 : -0.00085) * HAND_DEPTH_SCALE;
            const shadowLocalZ = (isFrontFocal ? 0.0062 : 0.0038) * emitScale;
            const shadowScaleX = emitScale * (isFrontFocal ? 1.07 : 1.03);
            const shadowScaleZ = emitScale * (isFrontFocal ? 1.07 : 1.03);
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

          // Crisp 3D rounded outer highlight frame (outside the dark walnut keyline!)
          const showHighlightFrame =
            isDragged ||
            isHovered ||
            isKbFocused ||
            (hc.isSelected && !isDimmed) ||
            (hc.isHinted && !isDimmed) ||
            meta.isGoFishRestingPairMate ||
            Boolean(shake);
          if (showHighlightFrame) {
            const frameHex = shake
              ? '#FF7A66'
              : isDragged && isDragPlayZoneReady
                ? isDimmed
                  ? '#E07A5F'
                  : '#B8FFE0'
                : hc.isDangerHighlight
                  ? '#FF6B6B'
                  : hc.isNewlyReceived
                    ? '#FFE599'
                    : hc.isBaitJutted
                      ? '#FFB74D'
                        : meta.isGoFishRestingPairMate
                          ? hc.isGoFishCapReady
                            ? '#F5C85B'
                            : '#52B788'
                          : isDimmed
                          ? '#94A3B8'
                          : isDragged || isFocalProminent || isKbFocused
                            ? '#FFE885'
                            : '#F5CE62';
            pushActiveCardFrame(worldPos, worldQuat, emitScale, frameHex);

            if (
              ((isDragged && isDragPlayZoneReady) || (hc.isSelected && playable)) &&
              !isDimmed
            ) {
              if (activeGameId === 'gin_rummy' || activeGameId === 'crazy_eights') {
                this.tableFocusRingMesh.position.set(
                  this.lastDiscardTopWorldPos.x,
                  0.014,
                  this.lastDiscardTopWorldPos.z,
                );
              } else if (activeGameId === 'hearts') {
                this.tableFocusRingMesh.position.set(
                  0,
                  0.014,
                  activePhase === 'passing_cards' ? -0.05 : 0.035,
                );
              } else if (activeGameId === 'old_maid') {
                this.tableFocusRingMesh.position.set(0, 0.014, 0);
              } else {
                this.tableFocusRingMesh.position.set(0, 0.014, 0);
              }
              this.tableFocusRingMesh.visible =
                activeGameId !== 'go_fish' || (isDragged && isDragPlayZoneReady);
            }
          }
        }

        if (isKbFocused) {
          this.cardFocusFrameMesh.position.copy(worldPos);
          this.cardFocusFrameMesh.quaternion.copy(worldQuat);
          this.cardFocusFrameMesh.scale.setScalar(emitScale);
          this.cardFocusFrameMesh.visible = true;
        }

        this.lastHandPlacements.push({
          hc,
          row: rowIndex,
          camLz: lz * HAND_DEPTH_SCALE,
          isFrontProminent: isFrontFocal,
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

        // Exact unoccluded horizontal hit-proxy slice matching Z-order (what you see is always what you click!)
        const curHalfW = CARD_WIDTH_M * effScale * 0.48;
        let leftEdge = lx - curHalfW;
        let rightEdge = lx + curHalfW;

        if (idx > 0) {
          const prevPc = placedCards[idx - 1];
          if (prevPc.lz > lz + 0.001) {
            const prevRight = prevPc.lx + CARD_WIDTH_M * prevPc.effScale * 0.48;
            leftEdge = Math.min(rightEdge - 0.036, Math.max(leftEdge, prevRight));
          }
        }
        if (idx < placedCards.length - 1) {
          const nextPc = placedCards[idx + 1];
          if (nextPc.lz > lz + 0.001) {
            const nextLeft = nextPc.lx - CARD_WIDTH_M * nextPc.effScale * 0.48;
            rightEdge = Math.max(leftEdge + 0.036, Math.min(rightEdge, nextLeft));
          }
        }

        // Suppress foreground hand hit proxies when deeply dipped out of view during Table-Cam (-180px dive)
        if (this.currentHandDipPx > -150) {
          const hitCenterLx = 0.5 * (leftEdge + rightEdge);
          const hitWidthM = Math.max(0.038, rightEdge - leftEdge);
          const proxyCamPos = new THREE.Vector3(
            hitCenterLx * HAND_DEPTH_SCALE,
            ly * HAND_DEPTH_SCALE,
            (lz + 0.004) * HAND_DEPTH_SCALE,
          );
          const proxyWorldPos = proxyCamPos.applyMatrix4(camera.matrixWorld);
          const proxyEuler = new THREE.Euler().setFromQuaternion(camera.quaternion);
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
      renderRow(tierBackCards, 0, 0, 0.515, -0.045, baseRowScale);
      renderRow(tierFrontCards, 1, tierBackCards.length, isPortrait ? 0.768 : 0.77, 0.018, baseRowScale);
    } else if (isShortLandscape) {
      renderRow(tierFrontCards, 0, 0, 0.625, 0.0, baseRowScale);
    } else {
      const portraitSingleYFrac =
        this.lastVisualState?.gameId === 'old_maid'
          ? 0.798
          : isEyesOverCardsPeekDip
            ? 0.655
            : 0.68;
      renderRow(tierFrontCards, 0, 0, isPortrait ? portraitSingleYFrac : 0.805, 0.0, baseRowScale);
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

  public hasActiveFlights(): boolean {
    return (
      this.activeFlights.length > 0 ||
      this.activeRejectShakes.size > 0 ||
      this.handSpringsSettling ||
      Math.abs(this.currentHandDipPx - this.targetHandDipPx) > 0.35 ||
      this.dragInputState !== null ||
      this.pulledTableCard !== null ||
      this.isRiffleShuffleActive() ||
      this.isWarDominoFlipActive() ||
      this.feltGhostSlips.length > 0 ||
      Boolean(this.pokerBlackjackState?.blackjackShoe?.dealerPeekingHoleCard)
    );
  }

  public tickFlights(): void {
    if (this.hasActiveFlights() && this.lastVisualState) {
      // Avoid redundant double-sync when TableStage already called syncVisualState in the exact same frame (< 2ms ago)
      if (performance.now() - this.lastSyncTimeMs > 2.5) {
        this.syncVisualState(this.lastVisualState, this.cameraRef);
      }
    }
  }

  public dispose(): void {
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
