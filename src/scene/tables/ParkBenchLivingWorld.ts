import * as THREE from 'three';
import type { ResolvedAtmosphereMood } from '../DirectorVisualContract';

export interface ParkBenchWorldStats {
  skyTris: number;
  waterTris: number;
  foliageTris: number;
  drawCalls: number;
}

const ATLAS_UV = {
  canopy: [0.125488, 0.430664, 0.874512, 0.975586] as const,
  swan: [0.046875, 0.073242, 0.25, 0.337891] as const,
  duck: [0.317871, 0.095703, 0.517578, 0.297852] as const,
  lilies: [0.570312, 0.132812, 0.73584, 0.253906] as const,
  mote: [0.785645, 0.196289, 0.847168, 0.319336] as const,
  butterfly: [0.891113, 0.188477, 0.952637, 0.311523] as const,
};

function createSolidFallbackTexture(
  r: number,
  g: number,
  b: number,
  a: number,
  isColor: boolean,
): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a, r, g, b, a, r, g, b, a, r, g, b, a]);
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function isCompactMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return Math.min(window.innerWidth || 1280, window.innerHeight || 800) < 520;
}

function loadWebpTextureIntoUniform(
  url: string,
  uniform: { value: THREE.Texture },
  maxAnisotropy: number,
  wrapS: THREE.Wrapping,
  disposedRef: { value: boolean },
  ownedTextures: THREE.Texture[],
  mobileMaxDim?: number,
): void {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (disposedRef.value) return;
    if (!img.naturalWidth || !img.naturalHeight) return;
    let tex: THREE.Texture;
    if (mobileMaxDim && isCompactMobileViewport() && Math.max(img.naturalWidth, img.naturalHeight) > mobileMaxDim) {
      const scale = mobileMaxDim / Math.max(img.naturalWidth, img.naturalHeight);
      const cw = Math.max(64, Math.round(img.naturalWidth * scale));
      const ch = Math.max(64, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      c.getContext('2d')!.drawImage(img, 0, 0, cw, ch);
      tex = new THREE.CanvasTexture(c);
    } else {
      tex = new THREE.Texture(img);
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = wrapS;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.max(1, maxAnisotropy);
    tex.needsUpdate = true;
    const prev = uniform.value;
    uniform.value = tex;
    ownedTextures.push(tex);
    const prevIdx = ownedTextures.indexOf(prev);
    if (prev && prev !== tex && prevIdx >= 0) {
      ownedTextures.splice(prevIdx, 1);
      prev.dispose();
    }
  };
  img.onerror = () => {
    // Keep neutral fallback texture cleanly in offline/jsdom unit test environments
  };
  img.src = url;
}

/**
 * Gentle, horizon-true curved scenic cyclorama centered far behind the camera (radius 18m,
 * front apex at z = -5.2m) so the European park lagoon & 3-arch stone bridge stay 100% FLAT
 * and horizon-level across Desktop, Mobile Portrait, Mobile Landscape, AND +-0.52 rad orbits
 * (ZERO U-shaped fishbowl crater, ZERO stretched vertical pond smear!).
 */
function createHorizonTrueOverlookGeometry(): THREE.BufferGeometry {
  const segsX = 36;
  const segsY = 14;
  const radius = 18.0;
  const centerZ = 12.8; // apex z = 12.8 - 18.0 = -5.2m
  const maxAng = 0.64; // +-37 deg around centerZ -> spans x in [-10.8m, +10.8m] cleanly even on steep orbits!
  const yBot = -6.80; // Extends well below balustrade sightlines even in high Portrait 6-Max & steep orbital tilt (ZERO blue sky void!)
  const yTop = 3.15;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segsY; iy += 1) {
    const ty = iy / segsY;
    const y = yBot + (yTop - yBot) * ty;
    for (let ix = 0; ix <= segsX; ix += 1) {
      const tx = ix / segsX;
      const ang = -maxAng + tx * maxAng * 2;
      const x = Math.sin(ang) * radius;
      const z = centerZ - Math.cos(ang) * radius;
      positions.push(x, y, z);
      uvs.push(tx, ty);
    }
  }

  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy += 1) {
    for (let ix = 0; ix < segsX; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Transparent golden water-sparkle & live concentric swan/duck wake-shimmer curtain hovering
 * cleanly just in front of the overlook's calm pond band (y in [-2.45m, -0.52m]).
 */
function createWaterShimmerOverlayGeometry(): THREE.BufferGeometry {
  const segsX = 24;
  const segsY = 4;
  const radius = 17.85;
  const centerZ = 12.8; // apex z = -5.05m
  const maxAng = 0.52;
  const yBot = -2.45;
  const yTop = -0.58;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segsY; iy += 1) {
    const ty = iy / segsY;
    const y = yBot + (yTop - yBot) * ty;
    for (let ix = 0; ix <= segsX; ix += 1) {
      const tx = ix / segsX;
      const ang = -maxAng + tx * maxAng * 2;
      const x = Math.sin(ang) * radius;
      const z = centerZ - Math.cos(ang) * radius;
      positions.push(x, y, z);
      uvs.push(tx, ty);
    }
  }

  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy += 1) {
    for (let ix = 0; ix < segsX; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

interface LivingPropBuilder {
  positions: number[];
  uvs: number[];
  localCoords: number[];
  propKinds: number[];
  propParams: number[];
  indices: number[];
}

function appendQuad(
  b: LivingPropBuilder,
  corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]],
  uvRect: readonly [number, number, number, number],
  propKind: number,
  params: [number, number, number, number],
): void {
  const base = b.positions.length / 3;
  const [u0, v0, u1, v1] = uvRect;
  const quadUvs: [number, number][] = [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ];
  const quadLocal: [number, number][] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (let i = 0; i < 4; i += 1) {
    b.positions.push(corners[i][0], corners[i][1], corners[i][2]);
    b.uvs.push(quadUvs[i][0], quadUvs[i][1]);
    b.localCoords.push(quadLocal[i][0], quadLocal[i][1]);
    b.propKinds.push(propKind);
    b.propParams.push(params[0], params[1], params[2], params[3]);
  }
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Single-draw-call merged geometry for ALL foreground & midground living park wildlife & foliage:
 *  - ZERO sinking tilted boat! Every floating element sits 100% horizontally LEVEL on its waterline
 *    with a soft vertically-flipped water reflection directly underneath it!
 *  - Back-to-front ordered:
 *    1) Gliding White Mute Swan + soft mirrored waterline reflection (propKind 1 & 6)
 *    2) Swimming Mallard Drake + soft mirrored waterline reflection (propKind 3 & 7)
 *    3) Low-angle oblique Blooming Pink Water-Lily Clusters resting gently along pond margins (propKind 2)
 *    4) Drifting Backlit Golden Pollen Motes & Fluttering Golden-Amber Monarch Butterflies (propKind 4 & 5)
 *    5) Wind-swaying Overhanging Sunlit Weeping Willow & Oak Canopy Arch framing upper corners (propKind 0)
 */
function createMergedLivingPropsGeometry(): THREE.BufferGeometry {
  const b: LivingPropBuilder = {
    positions: [],
    uvs: [],
    localCoords: [],
    propKinds: [],
    propParams: [],
    indices: [],
  };

  // --- 1. Realistic Perspective-Scaled White Mute Swan (propKind 1 + mirrored water reflection propKind 6) ---
  // Sized accurately against the distant 3-arch limestone bridge (zero kaiju giant birds!)
  const swanW = 0.22;
  const swanH = swanW / 1.5311; // 0.144m
  // Subtle vertically-flipped watery reflection right underneath the flat waterline (y in [-0.22, 0])
  appendQuad(
    b,
    [
      [-swanW * 0.48, -swanH * 0.56, -0.02],
      [swanW * 0.48, -swanH * 0.56, -0.02],
      [swanW * 0.48, 0.0, -0.02],
      [-swanW * 0.48, 0.0, -0.02],
    ],
    [ATLAS_UV.swan[0], ATLAS_UV.swan[3], ATLAS_UV.swan[2], ATLAS_UV.swan[1]], // flipped vertically!
    6,
    [0, 0, 0, 0.30],
  );
  // Crisp sunlit white mute swan seated strictly horizontal on y = 0
  appendQuad(
    b,
    [
      [-swanW * 0.5, 0.0, 0.0],
      [swanW * 0.5, 0.0, 0.0],
      [swanW * 0.5, swanH, 0.0],
      [-swanW * 0.5, swanH, 0.0],
    ],
    ATLAS_UV.swan,
    1,
    [0, 0, 0, 1.0],
  );

  // --- 2. Realistic Perspective-Scaled Mallard Drake (propKind 3 + mirrored water reflection propKind 7) ---
  const duckW = 0.145;
  const duckH = duckW / 1.9665; // 0.074m
  appendQuad(
    b,
    [
      [-duckW * 0.48, -duckH * 0.58, -0.02],
      [duckW * 0.48, -duckH * 0.58, -0.02],
      [duckW * 0.48, 0.0, -0.02],
      [-duckW * 0.48, 0.0, -0.02],
    ],
    [ATLAS_UV.duck[0], ATLAS_UV.duck[3], ATLAS_UV.duck[2], ATLAS_UV.duck[1]],
    7,
    [0, 0, 0, 0.30],
  );
  appendQuad(
    b,
    [
      [-duckW * 0.5, 0.0, 0.0],
      [duckW * 0.5, 0.0, 0.0],
      [duckW * 0.5, duckH, 0.0],
      [-duckW * 0.5, duckH, 0.0],
    ],
    ATLAS_UV.duck,
    3,
    [0, 0, 0, 1.0],
  );

  // --- 3. Low-Angle Oblique Blooming Pink Water-Lily Pad Clusters along calm pond edges (propKind 2 + reflection 8 + waterline shadow 9) ---
  const lilyClusters: Array<{ x: number; y: number; z: number; w: number; phase: number }> = [
    { x: -2.65, y: -1.26, z: -4.45, w: 0.38, phase: 0.4 },
    { x: 3.18, y: -1.30, z: -4.50, w: 0.36, phase: 2.7 },
  ];
  for (const lc of lilyClusters) {
    const hw = lc.w * 0.5;
    const hh = lc.w / 2.7063;
    // 3a. Soft vertically-flipped watery reflection directly beneath each lily cluster (matching swan & duck!)
    appendQuad(
      b,
      [
        [lc.x - hw * 0.96, lc.y - hh * 0.62, lc.z - 0.02],
        [lc.x + hw * 0.96, lc.y - hh * 0.62, lc.z - 0.02],
        [lc.x + hw * 0.96, lc.y + hh * 0.12, lc.z - 0.02],
        [lc.x - hw * 0.96, lc.y + hh * 0.12, lc.z - 0.02],
      ],
      [ATLAS_UV.lilies[0], ATLAS_UV.lilies[3], ATLAS_UV.lilies[2], ATLAS_UV.lilies[1]],
      8,
      [lc.x, lc.y, lc.z, lc.phase],
    );
    // 3b. Dark pad-rim waterline contact shadow anchoring pads directly into the water meniscus
    appendQuad(
      b,
      [
        [lc.x - hw * 1.04, lc.y - hh * 0.14, lc.z - 0.01],
        [lc.x + hw * 1.04, lc.y - hh * 0.14, lc.z - 0.01],
        [lc.x + hw * 1.04, lc.y + hh * 0.44, lc.z - 0.01],
        [lc.x - hw * 1.04, lc.y + hh * 0.44, lc.z - 0.01],
      ],
      ATLAS_UV.lilies,
      9,
      [lc.x, lc.y, lc.z, lc.phase],
    );
    // 3c. Crisp sunlit floating water-lily cluster
    appendQuad(
      b,
      [
        [lc.x - hw, lc.y, lc.z],
        [lc.x + hw, lc.y, lc.z],
        [lc.x + hw, lc.y + hh, lc.z],
        [lc.x - hw, lc.y + hh, lc.z],
      ],
      ATLAS_UV.lilies,
      2,
      [lc.x, lc.y, lc.z, lc.phase],
    );
  }

  // --- 4. Drifting Sunlit Golden Pollen Motes (propKind 4) & Golden-Amber Monarch Butterflies (propKind 5) ---
  let seed = 48271;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 16; i += 1) {
    const mx = (rand() - 0.5) * 5.8;
    const my = 0.52 + rand() * 0.95; // Strictly inside sunlit tree canopy (ZERO white circles over sky clouds or dark table!)
    const mz = -2.40 - rand() * 2.1;
    const r = 0.007 + rand() * 0.007;
    const phase = rand() * Math.PI * 2;
    const speed = 0.45 + rand() * 0.65;
    appendQuad(
      b,
      [
        [mx - r, my - r, mz],
        [mx + r, my - r, mz],
        [mx + r, my + r, mz],
        [mx - r, my + r, mz],
      ],
      ATLAS_UV.mote,
      4,
      [mx, my, phase, speed],
    );
  }

  // Keep fluttering monarch butterflies strictly BELOW the rival nameplate band & over the outer sunlit pond wings across Desktop & Mobile!
  const butterflies: Array<[number, number, number, number]> = [
    [-2.35, -0.86, -3.40, 0.4],
    [2.42, -0.82, -3.45, 2.6],
    [-2.68, -0.94, -3.55, 4.9],
  ];
  for (const [bx, by, bz, bPhase] of butterflies) {
    const r = 0.036;
    appendQuad(
      b,
      [
        [bx - r, by - r, bz],
        [bx + r, by - r, bz],
        [bx + r, by + r, bz],
        [bx - r, by + r, bz],
      ],
      ATLAS_UV.butterfly,
      5,
      [bx, by, bz, bPhase],
    );
  }

  // --- 5. Overhanging Sunlit Backlit Weeping Willow & Oak Canopy Arch (propKind 0) ---
  // Gently frames the top-left & top-right sky corners on both Desktop & Mobile Portrait
  // without ever blocking the centered 3-arch stone bridge or rivals!
  const canopySegs = 12;
  const canopyArchRadius = 4.4;
  const canopyAngSpan = Math.PI * 0.50;
  const canopyTopY = 2.08;
  const canopyBotY = 0.88;
  const [cu0, cv0, cu1, cv1] = ATLAS_UV.canopy;
  for (let i = 0; i < canopySegs; i += 1) {
    const t0 = i / canopySegs;
    const t1 = (i + 1) / canopySegs;
    const a0 = -canopyAngSpan + t0 * canopyAngSpan * 2;
    const a1 = -canopyAngSpan + t1 * canopyAngSpan * 2;
    const x0 = Math.sin(a0) * canopyArchRadius;
    const z0 = -Math.cos(a0) * canopyArchRadius + 0.55;
    const x1 = Math.sin(a1) * canopyArchRadius;
    const z1 = -Math.cos(a1) * canopyArchRadius + 0.55;
    const drop0 = Math.pow(Math.abs(t0 - 0.5) * 2, 1.45) * 0.44;
    const drop1 = Math.pow(Math.abs(t1 - 0.5) * 2, 1.45) * 0.44;
    const base = b.positions.length / 3;
    const segU0 = cu0 + (cu1 - cu0) * t0;
    const segU1 = cu0 + (cu1 - cu0) * t1;
    const pts: [number, number, number][] = [
      [x0, canopyBotY - drop0, z0],
      [x1, canopyBotY - drop1, z1],
      [x1, canopyTopY - drop1 * 0.30, z1 - 0.20],
      [x0, canopyTopY - drop0 * 0.30, z0 - 0.20],
    ];
    const uvsPt: [number, number][] = [
      [segU0, cv0],
      [segU1, cv0],
      [segU1, cv1],
      [segU0, cv1],
    ];
    const locPt: [number, number][] = [
      [t0, 0],
      [t1, 0],
      [t1, 1],
      [t0, 1],
    ];
    for (let k = 0; k < 4; k += 1) {
      b.positions.push(pts[k][0], pts[k][1], pts[k][2]);
      b.uvs.push(uvsPt[k][0], uvsPt[k][1]);
      b.localCoords.push(locPt[k][0], locPt[k][1]);
      b.propKinds.push(0);
      b.propParams.push(pts[k][0], pts[k][2], 0, 1);
    }
    b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.setAttribute('aLocal', new THREE.Float32BufferAttribute(b.localCoords, 2));
  geom.setAttribute('aPropKind', new THREE.Float32BufferAttribute(b.propKinds, 1));
  geom.setAttribute('aPropParam', new THREE.Float32BufferAttribute(b.propParams, 4));
  geom.setIndex(b.indices);
  return geom;
}

export class ParkBenchLivingWorld {
  public readonly root = new THREE.Group();

  private readonly disposedRef = { value: false };
  private readonly ownedTextures: THREE.Texture[] = [];

  private readonly timeUniform = { value: 0 };
  private readonly sunbeamWarmthUniform = { value: 1.0 };
  private readonly tensionVignetteUniform = { value: 0.0 };
  private readonly swanPosUniform = {
    value: new THREE.Vector3(-0.75, -1.06, -4.75),
  };
  private readonly swanFacingUniform = { value: 1.0 };
  private readonly duckPosUniform = {
    value: new THREE.Vector3(0.68, -1.24, -4.45),
  };
  private readonly duckFacingUniform = { value: 1.0 };

  private readonly overlookTexUniform: { value: THREE.Texture };
  private readonly atlasTexUniform: { value: THREE.Texture };

  private readonly skyGeom: THREE.BufferGeometry;
  private readonly skyMat: THREE.MeshBasicMaterial;
  private readonly skyMesh: THREE.Mesh;

  private readonly waterGeom: THREE.BufferGeometry;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly waterMesh: THREE.Mesh;

  private readonly foliageGeom: THREE.BufferGeometry;
  private readonly foliageMat: THREE.ShaderMaterial;
  private readonly foliageMesh: THREE.Mesh;

  private readonly stats: ParkBenchWorldStats;

  constructor(maxAnisotropy = 4) {
    this.root.name = 'ParkBenchLivingWorldRoot';

    const overlookFallback = createSolidFallbackTexture(168, 198, 174, 255, true);
    const atlasFallback = createSolidFallbackTexture(0, 0, 0, 0, true);
    this.ownedTextures.push(overlookFallback, atlasFallback);

    this.overlookTexUniform = { value: overlookFallback };
    this.atlasTexUniform = { value: atlasFallback };

    loadWebpTextureIntoUniform(
      './art/worlds_v2/park_bench/overlook_full.webp',
      this.overlookTexUniform,
      maxAnisotropy,
      THREE.ClampToEdgeWrapping,
      this.disposedRef,
      this.ownedTextures,
      1024,
    );
    loadWebpTextureIntoUniform(
      './art/worlds_v2/park_bench/park_living_atlas.webp',
      this.atlasTexUniform,
      maxAnisotropy,
      THREE.ClampToEdgeWrapping,
      this.disposedRef,
      this.ownedTextures,
      1024,
    );

    // 1. Horizon-True European Park Lagoon Overlook + Live Water Ripple Refraction, Willow Breeze & Golden Sunbeams
    //    (1 draw call, fog: false -> 0% fishbowl distortion, 0% stretched vertical green smear!)
    this.skyGeom = createHorizonTrueOverlookGeometry();
    this.skyMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.DoubleSide,
      depthWrite: true,
      fog: false,
    });
    this.skyMat.onBeforeCompile = (shader) => {
      shader.uniforms.uVistaTime = this.timeUniform;
      shader.uniforms.uOverlookMap = this.overlookTexUniform;
      shader.uniforms.uSunbeamWarmth = this.sunbeamWarmthUniform;
      shader.uniforms.uTensionVignette = this.tensionVignetteUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vOverlookUv;\nvarying vec3 vOverlookWorld;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvOverlookUv = uv;\nvOverlookWorld = (modelMatrix * vec4(position, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uVistaTime;
           uniform sampler2D uOverlookMap;
           uniform float uSunbeamWarmth;
           uniform float uTensionVignette;
           varying vec2 vOverlookUv;
           varying vec3 vOverlookWorld;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Map x in [-4.75m, +4.75m] linearly across lush overlook panorama, then transition smoothly via monotonic
           // soft-knee compression on extreme +-0.52 rad orbital flanks (ZERO double-boathouse mirror fold, ZERO barcode clamping smear!)
           float absWx = abs(vOverlookWorld.x);
           float signWx = vOverlookWorld.x >= 0.0 ? 1.0 : -1.0;
           float excessX = max(0.0, absWx - 4.75);
           float exK = exp(-2.0 * excessX / 2.85);
           float softKnee = (1.0 - exK) / (1.0 + exK);
           float compressedX = signWx * (min(absWx, 4.75) + 1.24 * softKnee);
           float clampedU = clamp(0.5 + compressedX / 12.20, 0.006, 0.994);
           float flankBlend = smoothstep(5.65, 8.20, absWx);

           // Map y in [-2.50m, +1.80m] cleanly onto overlook_full.webp V in [0, 1] so the full 3-arch stone bridge & willow canopy stay framed on Desktop & Mobile!
           // Below rawV < 0 (visible behind balustrade in high 6-Max Portrait / orbital views), mirror-fold smoothly into calm rippled near-bank pond water (ZERO sky-blue void!)
           float rawV = (vOverlookWorld.y - (-2.50)) / 4.30;
           float belowPond = clamp(-rawV, 0.0, 1.0);
           float imgV = rawV < 0.0
             ? clamp(0.012 + abs(rawV) * 0.24, 0.008, 0.22)
             : clamp(rawV, 0.004, 0.996);

           // LIVE PHOTOREALISTIC MICRO-RIPPLE REFRACTION strictly across the calm lower pond water band (imgV < 0.365)!
           // High-frequency, low-amplitude multi-octave ripples keep the bridge arch reflections glass-calm (ZERO cartoon zig-zags!)
           float waterMask = rawV < 0.0 ? 1.0 : (1.0 - smoothstep(0.320, 0.380, imgV));
           float depthScale = mix(1.0, 0.30, clamp(imgV / 0.36, 0.0, 1.0));
           float ripA = sin(imgV * 350.0 + clampedU * 38.0 - uVistaTime * 2.10) * 0.00072;
           float ripB = sin(imgV * 610.0 - clampedU * 68.0 + uVistaTime * 2.85) * 0.00042;
           float ripC = cos(imgV * 195.0 + clampedU * 21.0 - uVistaTime * 1.35) * 0.00030;
           vec2 waterOff = vec2(ripA + ripB + ripC, (ripA - ripB) * 0.42) * waterMask * depthScale;

           // GENTLE WIND MICRO-SWAY strictly across hanging willow fronds (imgV in 0.44..0.82, clear of stone bridge!)
           float bridgeGuard = 1.0 - (smoothstep(0.22, 0.30, clampedU) * (1.0 - smoothstep(0.70, 0.78, clampedU)) * (1.0 - smoothstep(0.42, 0.56, imgV)));
           float willowBand = smoothstep(0.40, 0.54, imgV) * (1.0 - smoothstep(0.80, 0.94, imgV)) * bridgeGuard * step(0.0, rawV);
           float windOff = sin(uVistaTime * 1.55 + clampedU * 32.0 + imgV * 10.0) * 0.0011 * willowBand;

           vec2 sampleUv = vec2(clamp(clampedU + waterOff.x + windOff, 0.003, 0.997), clamp(imgV + waterOff.y, 0.003, 0.997));
           vec3 col = texture2D(uOverlookMap, sampleUv).rgb;
           // Soft atmospheric shoreline foliage/water continuation strictly on far orbital flanks (|x| > 5.05m -> ZERO stretched boathouse/edge bands!)
           if (flankBlend > 0.001) {
             float fCanopyA = 0.5 + 0.5 * sin(vOverlookWorld.x * 2.4 + sin(vOverlookWorld.y * 3.1) * 0.9) * cos(vOverlookWorld.x * 1.4 - vOverlookWorld.y * 2.5);
             float fCanopyB = 0.5 + 0.5 * sin(vOverlookWorld.x * 6.2 + vOverlookWorld.y * 5.8);
             float fLeaf = clamp(fCanopyA * 0.68 + fCanopyB * 0.32, 0.0, 1.0);
             // True linear HDR foliage/water/sky continuation strictly on extreme orbital flanks (|x| > 5.65m — zero chalky sRGB fog over boathouse roof!)
             vec3 flankFoliage = mix(vec3(0.032, 0.052, 0.018), vec3(0.16, 0.20, 0.075), fLeaf);
             vec3 flankPond = mix(vec3(0.035, 0.058, 0.032), vec3(0.12, 0.16, 0.10), 0.5 + 0.5 * sin(imgV * 95.0 + vOverlookWorld.x * 2.6 - uVistaTime * 1.4));
             vec3 flankSky = mix(vec3(0.54, 0.60, 0.48), vec3(0.68, 0.66, 0.51), smoothstep(0.72, 0.98, imgV));
             vec3 flankTarget = mix(flankFoliage, flankPond, waterMask);
             flankTarget = mix(flankTarget, flankSky, smoothstep(0.70, 0.95, imgV));
             col = mix(col, flankTarget, flankBlend * 0.88);
           }
           // Gently deepen near-shore shadowed water directly beneath the stone terrace retaining wall
           col *= mix(vec3(1.0), vec3(0.68, 0.74, 0.66), smoothstep(0.0, 0.42, belowPond));

           // Live slow diagonal golden-hour afternoon sunbeams streaming from upper-right sky/willows toward terrace!
           float beamCoord = clampedU * 4.8 + imgV * 4.2;
           float rayA = pow(0.5 + 0.5 * sin(beamCoord - uVistaTime * 0.24), 2.5);
           float rayB = pow(0.5 + 0.5 * sin(beamCoord * 1.72 + uVistaTime * 0.18 + 1.1), 3.2);
           float rayFade = smoothstep(0.20, 0.62, imgV) * smoothstep(0.10, 0.88, clampedU) * step(0.0, rawV);
           float rightSunBias = mix(0.62, 1.32, smoothstep(0.25, 0.88, clampedU));
           col += vec3(1.0, 0.85, 0.50) * (rayA * 0.60 + rayB * 0.40) * rayFade * rightSunBias * (0.135 * uSunbeamWarmth);

           // Warm golden-hour horizontal pond water sun-glint streaks (organic domain-warped 1D wave ridges — ZERO dot grids!)
           float waterLuma = dot(col, vec3(0.299, 0.587, 0.114));
           float brightReflection = smoothstep(0.18, 0.52, waterLuma);
           float xWarp = clampedU + sin(imgV * 115.0 + uVistaTime * 1.15) * 0.018;
           float waveRidgeA = sin(imgV * 420.0 + sin(xWarp * 24.0 + uVistaTime * 0.85) * 2.4 - uVistaTime * 2.4);
           float waveRidgeB = sin(imgV * 680.0 - sin(xWarp * 41.0 - uVistaTime * 1.10) * 1.9 + uVistaTime * 3.1);
           float streakEnv = 0.5 + 0.5 * sin(xWarp * 14.0 + imgV * 18.0 - uVistaTime * 0.55);
           float sunGlint = pow(max(0.0, waveRidgeA * 0.55 + waveRidgeB * 0.45), 4.6)
                          * smoothstep(0.18, 0.84, streakEnv)
                          * waterMask * brightReflection * mix(0.45, 1.0, depthScale) * (1.0 - smoothstep(0.0, 0.25, belowPond));
           col += vec3(1.0, 0.89, 0.58) * sunGlint * (0.40 * uSunbeamWarmth);

           // Subtle golden-hour sunlit haze tie-in along the pond-terrace horizon seam & lower terrace water edge
           float horizonMist = (1.0 - smoothstep(0.22, 0.48, abs(imgV - 0.37))) * 0.060 * step(0.0, rawV);
           float terraceEdgeMist = (1.0 - smoothstep(0.05, 0.18, imgV)) * 0.075 * (1.0 - smoothstep(0.0, 0.20, belowPond));
           col = mix(col, vec3(0.95, 0.86, 0.67), horizonMist + terraceEdgeMist);

           // Smooth atmospheric sky zenith continuation above rawV > 0.94 (zero seam on steep upward tilt!)
           vec3 upperSkyCol = mix(vec3(0.68, 0.78, 0.82), vec3(0.36, 0.56, 0.74), clamp((rawV - 0.94) * 2.2, 0.0, 1.0));
           col = mix(col, upperSkyCol, smoothstep(0.95, 1.18, rawV));

           // Broadcast Director subtle drama edge vignette (0 extra draw calls!)
           if (uTensionVignette > 0.001) {
             float edgeDram = smoothstep(0.28, 0.92, abs(clampedU - 0.5) * 2.0);
             col *= mix(1.0, 1.0 - 0.36 * uTensionVignette, edgeDram);
           }

           diffuseColor.rgb = col;`,
        );
    };
    this.skyMat.customProgramCacheKey = () => 'park-overlook-v7';
    this.skyMesh = new THREE.Mesh(this.skyGeom, this.skyMat);
    this.skyMesh.name = 'ParkBenchSkyDome';
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = 0;
    this.root.add(this.skyMesh);

    // 2. Live Expanding Waterline Wake Ripples & Golden Sun Shimmer Overlay around the Gliding Swan & Mallard Duck
    //    (1 draw call, transparent subtle sheen directly aligned with the swan & duck waterlines!)
    this.waterGeom = createWaterShimmerOverlayGeometry();
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uWaterTime: this.timeUniform,
        uSwanPos: this.swanPosUniform,
        uDuckPos: this.duckPosUniform,
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uWaterTime;
        uniform vec3 uSwanPos;
        uniform vec3 uDuckPos;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          // Flat perspective-foreshortened elliptical wake rings directly beneath the gliding swan & duck!
          vec2 dSwan = vec2((vWorldPos.x - uSwanPos.x) * 1.15, (vWorldPos.y - (uSwanPos.y - 0.03)) * 5.8);
          float rSwan = length(dSwan);
          float wakeSwan = exp(-rSwan * 2.6) * (0.5 + 0.5 * cos(rSwan * 26.0 - uWaterTime * 4.2));

          vec2 dDuck = vec2((vWorldPos.x - uDuckPos.x) * 1.35, (vWorldPos.y - (uDuckPos.y - 0.02)) * 6.4);
          float rDuck = length(dDuck);
          float wakeDuck = exp(-rDuck * 3.1) * (0.5 + 0.5 * cos(rDuck * 30.0 - uWaterTime * 4.8));

          float edgeMask = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));

          // Pure elliptical swan/duck wake ripples ONLY (ZERO sin(x)*sin(y) polka-dot grids!)
          float intensity = (wakeSwan * 0.24 + wakeDuck * 0.22) * edgeMask;
          if (intensity < 0.008) discard;

          vec3 col = vec3(0.88, 0.95, 0.90);
          gl_FragColor = vec4(col, clamp(intensity, 0.0, 0.34));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.waterMesh = new THREE.Mesh(this.waterGeom, this.waterMat);
    this.waterMesh.name = 'ParkBenchLakeWater';
    this.waterMesh.frustumCulled = false;
    this.waterMesh.renderOrder = 1;
    this.root.add(this.waterMesh);

    // 3. Single-Draw-Call Living Wildlife & Foliage Atlas (1 draw call, < 220 tris!)
    //    Gliding white mute swan + swimming mallard drake (strictly LEVEL waterlines + water reflections!)
    //    + oblique blooming water lilies + golden pollen + fluttering monarch butterflies + swaying willow canopy!
    this.foliageGeom = createMergedLivingPropsGeometry();
    this.foliageMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uAtlas: this.atlasTexUniform,
        uWindTime: this.timeUniform,
        uSwanPos: this.swanPosUniform,
        uSwanFacing: this.swanFacingUniform,
        uDuckPos: this.duckPosUniform,
        uDuckFacing: this.duckFacingUniform,
      },
      vertexShader: `
        attribute vec2 aLocal;
        attribute float aPropKind;
        attribute vec4 aPropParam;

        uniform float uWindTime;
        uniform vec3 uSwanPos;
        uniform float uSwanFacing;
        uniform vec3 uDuckPos;
        uniform float uDuckFacing;

        varying vec2 vUv;
        varying float vKind;
        varying float vAlphaMul;
        varying vec3 vTint;

        void main() {
          vUv = uv;
          vKind = aPropKind;
          vAlphaMul = 1.0;
          vTint = vec3(1.0);

          vec3 pos = position;

          if (aPropKind < 0.5) {
            // 0: Overhanging sunlit weeping willow & oak canopy arch — gentle breeze sway!
            float tipWeight = clamp(1.0 - aLocal.y, 0.0, 1.0);
            float ph = aPropParam.x * 1.15 + aPropParam.y * 0.65;
            float swayX = (sin(uWindTime * 1.45 + ph) * 0.65 + cos(uWindTime * 2.35 - ph * 1.2) * 0.35) * 0.085;
            float swayZ = sin(uWindTime * 1.15 + ph * 1.4) * 0.04;
            pos.x += swayX * tipWeight;
            pos.z += swayZ * tipWeight;
            pos.y += cos(uWindTime * 1.85 + ph) * 0.018 * tipWeight;
            vTint = vec3(1.02, 1.01, 0.96);
          } else if (aPropKind < 1.5) {
            // 1: Strictly LEVEL gliding white mute swan (faces RIGHT in atlas -> uSwanFacing = +1 right, -1 left)
            vec3 lp = pos;
            lp.x *= uSwanFacing;
            float bobY = sin(uWindTime * 2.1) * 0.005;
            pos = uSwanPos + lp + vec3(0.0, bobY, 0.0);
            vTint = vec3(1.02, 1.00, 0.95);
          } else if (aPropKind < 2.5) {
            // 2: Low-angle oblique floating pink water-lily clusters
            float ph = aPropParam.w;
            pos.y += sin(uWindTime * 1.5 + ph) * 0.005;
            pos.x += cos(uWindTime * 0.55 + ph) * 0.010;
          } else if (aPropKind < 3.5) {
            // 3: Strictly LEVEL gliding mallard drake (faces LEFT in atlas -> uDuckFacing = +1 left, -1 right)
            vec3 lp = pos;
            lp.x *= uDuckFacing;
            float bobY = sin(uWindTime * 2.8 + 1.2) * 0.005;
            pos = uDuckPos + lp + vec3(0.0, bobY, 0.0);
            vTint = vec3(1.02, 1.01, 0.96);
          } else if (aPropKind < 4.5) {
            // 4: Drifting sunlit golden pollen motes
            float ph = aPropParam.z;
            float spd = aPropParam.w;
            pos.x += sin(uWindTime * 0.42 * spd + ph) * 0.32 + cos(uWindTime * 0.18 + ph * 2.0) * 0.14;
            pos.y += cos(uWindTime * 0.55 * spd + ph * 1.3) * 0.16;
            pos.z += sin(uWindTime * 0.36 * spd + ph * 0.8) * 0.18;
            vAlphaMul = 0.26 + 0.34 * (0.5 + 0.5 * sin(uWindTime * 2.1 * spd + ph * 3.1));
            vTint = vec3(1.0, 0.96, 0.82);
          } else if (aPropKind < 5.5) {
            // 5: Fluttering golden-amber monarch butterflies along sunlit figure-8 arcs
            vec3 center = aPropParam.xyz;
            float ph = aPropParam.w;
            vec3 rel = pos - center;
            float flap = 0.32 + 0.68 * abs(cos(uWindTime * 11.2 + ph * 4.0));
            rel.x *= flap;
            float bank = sin(uWindTime * 0.9 + ph) * 0.32;
            float cb = cos(bank);
            float sb = sin(bank);
            rel = vec3(rel.x * cb - rel.y * sb, rel.x * sb + rel.y * cb, rel.z);
            vec3 drift = vec3(
              sin(uWindTime * 0.52 + ph) * 0.24 + cos(uWindTime * 0.27 + ph) * 0.10,
              sin(uWindTime * 1.35 + ph * 1.7) * 0.055 + cos(uWindTime * 0.68 + ph) * 0.025,
              cos(uWindTime * 0.44 + ph * 1.2) * 0.18
            );
            pos = center + drift + rel;
            vAlphaMul = 0.94;
            vTint = vec3(1.06, 1.00, 0.86);
          } else if (aPropKind < 6.5) {
            // 6: Soft mirrored water reflection directly under the white mute swan
            vec3 lp = pos;
            lp.x *= uSwanFacing;
            lp.x += sin(uWindTime * 4.2 + aLocal.y * 12.0) * 0.012;
            pos = uSwanPos + lp;
            vAlphaMul = aPropParam.w * (0.25 + 0.75 * aLocal.y);
            vTint = vec3(0.55, 0.68, 0.62);
          } else if (aPropKind < 7.5) {
            // 7: Soft mirrored water reflection directly under the mallard duck
            vec3 lp = pos;
            lp.x *= uDuckFacing;
            lp.x += sin(uWindTime * 4.8 + aLocal.y * 12.0) * 0.010;
            pos = uDuckPos + lp;
            vAlphaMul = aPropParam.w * (0.25 + 0.75 * aLocal.y);
            vTint = vec3(0.50, 0.64, 0.58);
          } else if (aPropKind < 8.5) {
            // 8: Soft mirrored water reflection directly beneath blooming water-lily pads!
            float ph = aPropParam.w;
            pos.y += sin(uWindTime * 1.5 + ph) * 0.005;
            pos.x += cos(uWindTime * 0.55 + ph) * 0.010 + sin(uWindTime * 3.8 + aLocal.y * 11.0 + ph) * 0.009;
            vAlphaMul = 0.42 * (0.24 + 0.76 * aLocal.y);
            vTint = vec3(0.48, 0.62, 0.52);
          } else {
            // 9: Crisp dark pad-rim waterline contact shadow grounding lily pads into the pond!
            float ph = aPropParam.w;
            pos.y += sin(uWindTime * 1.5 + ph) * 0.005;
            pos.x += cos(uWindTime * 0.55 + ph) * 0.010;
            vAlphaMul = 0.58 * (1.0 - smoothstep(0.32, 1.0, aLocal.y));
            vTint = vec3(0.06, 0.11, 0.08);
          }

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying float vKind;
        varying float vAlphaMul;
        varying vec3 vTint;

        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float alpha = tex.a * vAlphaMul;
          if (alpha < 0.015) discard;
          gl_FragColor = vec4(tex.rgb * vTint, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.foliageMesh = new THREE.Mesh(this.foliageGeom, this.foliageMat);
    this.foliageMesh.name = 'ParkBenchFoliageInstanced';
    this.foliageMesh.castShadow = false;
    this.foliageMesh.receiveShadow = false;
    this.foliageMesh.frustumCulled = false;
    this.foliageMesh.renderOrder = 2;
    this.root.add(this.foliageMesh);

    const skyTris = this.skyGeom.index ? this.skyGeom.index.count / 3 : this.skyGeom.getAttribute('position').count / 3;
    const waterTris = this.waterGeom.index ? this.waterGeom.index.count / 3 : this.waterGeom.getAttribute('position').count / 3;
    const foliageTris = this.foliageGeom.index
      ? this.foliageGeom.index.count / 3
      : this.foliageGeom.getAttribute('position').count / 3;
    this.stats = {
      skyTris: Math.round(skyTris),
      waterTris: Math.round(waterTris),
      foliageTris: Math.round(foliageTris),
      drawCalls: 3,
    };
  }

  public setActive(active: boolean): void {
    this.root.visible = active;
  }

  public setAtmosphereMood(mood: ResolvedAtmosphereMood): void {
    this.sunbeamWarmthUniform.value = mood.sunbeamWarmth;
    this.tensionVignetteUniform.value = mood.tensionVignette;
  }

  public update(elapsedSec: number): void {
    this.timeUniform.value = elapsedSec;
    const t = elapsedSec;

    // 1. White Mute Swan gliding serenely & strictly level in open water under the center-right stone bridge arch!
    const swanX = 0.66 + Math.sin(t * 0.16 + 0.15) * 0.12;
    const swanVx = Math.cos(t * 0.16 + 0.15) * 0.12 * 0.16;
    const swanY = -0.92 + Math.sin(t * 0.32) * 0.008;
    this.swanPosUniform.value.set(swanX, swanY, -4.82);
    this.swanFacingUniform.value = swanVx >= 0 ? 1.0 : -1.0;

    // 2. Mallard Drake gliding horizontally in open water under the left bridge arch!
    const duckX = -0.78 + Math.sin(t * 0.22 + 1.2) * 0.24;
    const duckVx = Math.cos(t * 0.22 + 1.2) * 0.24 * 0.22;
    const duckY = -1.02 + Math.cos(t * 0.42) * 0.008;
    this.duckPosUniform.value.set(duckX, duckY, -4.62);
    this.duckFacingUniform.value = duckVx > 0 ? -1.0 : 1.0;
  }

  public getAnimatedUniformTime(): number {
    return this.timeUniform.value;
  }

  public getStats(): ParkBenchWorldStats {
    return { ...this.stats };
  }

  public dispose(): void {
    this.disposedRef.value = true;
    this.skyGeom.dispose();
    this.skyMat.dispose();
    this.waterGeom.dispose();
    this.waterMat.dispose();
    this.foliageGeom.dispose();
    this.foliageMat.dispose();
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;
    this.root.removeFromParent();
  }
}
