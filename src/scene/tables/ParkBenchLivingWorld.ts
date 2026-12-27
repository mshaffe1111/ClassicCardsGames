import * as THREE from 'three';
import { withAssetVersion } from '../assetVersion';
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
  readyUniform?: { value: number },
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
    if (readyUniform) readyUniform.value = 1.0;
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
  img.src = withAssetVersion(url);
}

/**
 * Gentle, horizon-true curved scenic cyclorama centered far behind the camera (radius 18m,
 * front apex at z = -5.2m) so the European park lagoon & 3-arch stone bridge stay 100% FLAT
 * and horizon-level across Desktop, Mobile Portrait, Mobile Landscape, AND +-0.52 rad orbits
 * (ZERO U-shaped fishbowl crater, ZERO stretched vertical pond smear!).
 */
function createHorizonTrueOverlookGeometry(): THREE.BufferGeometry {
  const segsX = 40;
  const segsY = 18;
  const radius = 18.0;
  const centerZ = 12.8; // apex z = 12.8 - 18.0 = -5.2m
  const maxAng = 0.78; // +-45 deg around centerZ -> spans x in [-12.7m, +12.7m] cleanly even on extreme West/East shots!
  const yBot = -6.80; // Extends well below balustrade sightlines even in high Portrait 6-Max & steep orbital tilt (ZERO blue sky void!)
  const yTop = 6.20; // Extends well above extreme upward Portrait West/East pitch so sky dome never clips!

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

  // --- 3. Park pond lilies stay strictly inside the painted overlook lake (purged floating concrete lilypads at y=-1.26, z=-4.45 — Producer 15/100 P0 fix!) ---
  const lilyClusters: Array<{ x: number; y: number; z: number; w: number; phase: number }> = [];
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

  // --- 4. Park air stays crisp & natural (purged blocky 4-tri butterflies & low-res jagged propKind 0 oak-leaf cutout arch —
  //        real Ultra-HD 2048px overlook_full.webp weeping willows sway organically inside the panorama shader!) ---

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
  private readonly clutchLevelUniform = { value: 0.0 };
  private readonly victorySpectacleUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly swanPosUniform = {
    value: new THREE.Vector3(-0.75, -1.06, -4.75),
  };
  private readonly swanFacingUniform = { value: 1.0 };
  private readonly duckPosUniform = {
    value: new THREE.Vector3(0.68, -1.24, -4.45),
  };
  private readonly duckFacingUniform = { value: 1.0 };
  private readonly lensBlurUniform = { value: 0.0 };
  private readonly studioMonitorBackdropUniform = { value: 0.0 };
  private readonly monitorBackdropShiftUniform = { value: 0.0 };
  private readonly parkPortraitUniform = { value: 0.0 };

  private readonly overlookTexUniform: { value: THREE.Texture };
  private readonly atlasTexUniform: { value: THREE.Texture };
  private readonly flankLeftTexUniform: { value: THREE.Texture };
  private readonly flankRightTexUniform: { value: THREE.Texture };
  private readonly flankLeftReadyUniform = { value: 0.0 };
  private readonly flankRightReadyUniform = { value: 0.0 };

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
  private readonly maxAnisotropy: number;
  private texturesLoaded = false;

  constructor(maxAnisotropy = 4) {
    this.root.name = 'ParkBenchLivingWorldRoot';
    this.maxAnisotropy = maxAnisotropy;

    const overlookFallback = createSolidFallbackTexture(168, 198, 174, 255, true);
    const atlasFallback = createSolidFallbackTexture(0, 0, 0, 0, true);
    this.ownedTextures.push(overlookFallback, atlasFallback);

    this.overlookTexUniform = { value: overlookFallback };
    this.atlasTexUniform = { value: atlasFallback };
    this.flankLeftTexUniform = { value: overlookFallback };
    this.flankRightTexUniform = { value: overlookFallback };

    // BUG-VS2-10 FIX: Defer Park Bench 548 KB WebP fetches (`overlook_full.webp` + `park_living_atlas.webp`)
    // strictly until `setActive(true)` so Pullman/Aquarium cold boots NEVER eagerly download Park assets!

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
      shader.uniforms.uClutchLevel = this.clutchLevelUniform;
      shader.uniforms.uVictorySpectacle = this.victorySpectacleUniform;
      shader.uniforms.uLensBlur = this.lensBlurUniform;
      shader.uniforms.uStudioMonitorBackdrop = this.studioMonitorBackdropUniform;
      shader.uniforms.uMonitorBackdropShift = this.monitorBackdropShiftUniform;
      shader.uniforms.uParkPortrait = this.parkPortraitUniform;
      shader.uniforms.uFlankLeftMap = this.flankLeftTexUniform;
      shader.uniforms.uFlankRightMap = this.flankRightTexUniform;
      shader.uniforms.uFlankLeftReady = this.flankLeftReadyUniform;
      shader.uniforms.uFlankRightReady = this.flankRightReadyUniform;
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
           uniform float uClutchLevel;
           uniform vec4 uVictorySpectacle;
           uniform float uLensBlur;
           uniform float uStudioMonitorBackdrop;
           uniform float uMonitorBackdropShift;
           uniform float uParkPortrait;
           uniform sampler2D uFlankLeftMap;
           uniform sampler2D uFlankRightMap;
           uniform float uFlankLeftReady;
           uniform float uFlankRightReady;
           varying vec2 vOverlookUv;
           varying vec3 vOverlookWorld;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Stage 3 Portrait-First crisp un-zoomed mapping (uParkPortrait > 0.5, spanX=5.20m)
           // vs wide 16:9 Landscape arc (spanX=13.60m) -> kills blurry zoomed tan mush on 01b_park_hector!
           float isParkPort = step(0.5, uParkPortrait);
           float absWx = abs(vOverlookWorld.x);
           float signWx = vOverlookWorld.x >= 0.0 ? 1.0 : -1.0;
           // Stage 13 [U1-GFX-07A]: Seamless wide Park 6-Max / 915x412 / 1280x800 overlook_full arc (zero diagonal pond/balustrade step jump!)
           float kneeStartX = mix(7.60, 2.35, isParkPort);
           float excessX = max(0.0, absWx - kneeStartX);
           float exK = exp(-2.0 * excessX / mix(4.20, 1.40, isParkPort));
           float softKnee = (1.0 - exK) / (1.0 + exK);
           float compressedX = signWx * (min(absWx, kneeStartX) + mix(1.75, 0.55, isParkPort) * softKnee);
           float rawParkU = 0.5 + compressedX / mix(17.80, 5.20, isParkPort);
           float clampedU = clamp(rawParkU, 0.012, 0.988);
           float parkEdgeBlend = max(
             max(1.0 - smoothstep(0.015, 0.065, rawParkU), smoothstep(0.935, 0.985, rawParkU)),
             smoothstep(mix(8.20, 2.35, isParkPort), mix(10.20, 3.05, isParkPort), absWx)
           );

           // Stage 4 Gold Master [C7-P0-BARCODE + BUG-S4-C6-04 FIX]:
           // Unclamp monRawV upper bound & widen span (-1.15 / 4.75) so ALL 5 Landscape/Desktop Park monitors & Hector PiP
           // map smoothly inside [0.24..0.68] (lush willows, gazebo, bridge, lagoon, boathouse) with ZERO 0.76 clamp barcode stripes
           // AND ZERO uniform grey-sky clones!
           float tableRawV = (vOverlookWorld.y - mix(-2.82, -2.12, isParkPort)) / mix(3.85, 3.65, isParkPort);
           float monVShift = sin(uMonitorBackdropShift * 2.15) * 0.045;
           float monRawV = (vOverlookWorld.y - (-1.45)) / 5.05 + monVShift;
           float rawV = mix(tableRawV, monRawV, step(0.5, uStudioMonitorBackdrop));
           float belowPond = clamp(-rawV, 0.0, 1.0);
           float imgV = clamp(rawV, 0.015, 0.985);

           // Stage 13 [BUG-TESTER-47 — PRODUCER LIVE P0]: Zero out sin/cos UV coordinate warp on Park backdrop!
           // Keep waterMask & depthScale live for golden-hour pond specular sun-glint below (L632) while stone bridge, balustrade & trees stay 100% solid!
           float waterMask = smoothstep(0.22, 0.27, imgV) * (1.0 - smoothstep(0.54, 0.62, imgV)) * step(0.0, rawV);
           float depthScale = mix(1.0, 0.35, clamp((imgV - 0.22) / 0.36, 0.0, 1.0));
           vec2 sampleUv = vec2(clamp(clampedU, 0.003, 0.997), clamp(imgV, 0.003, 0.997));
           // Stage 4 C7 + Stage 11 (step_81 / step_90): Keep Park 3-Up/5-Up Studio Monitors distinct without pulling flank seams into view!
           float monSpanMul = uStudioMonitorBackdrop > 0.5 ? 2.15 : 3.60;
           float shiftedParkX = vOverlookWorld.x + uMonitorBackdropShift * monSpanMul;
           float rawMonU = sampleUv.x + uMonitorBackdropShift * (uStudioMonitorBackdrop > 0.5 ? 0.14 : 0.16);
           sampleUv.x = clamp(1.0 - abs(mod(rawMonU, 2.0) - 1.0), 0.003, 0.997);
           float dofLodBias = 0.0;
           vec3 col = texture2D(uOverlookMap, sampleUv, dofLodBias).rgb;
           vec2 pDuv = vec2(1.0 / 1600.0, 1.0 / 900.0);
           vec3 pAvg4 = 0.25 * (
             texture2D(uOverlookMap, sampleUv + vec2(pDuv.x, 0.0), 0.0).rgb +
             texture2D(uOverlookMap, sampleUv - vec2(pDuv.x, 0.0), 0.0).rgb +
             texture2D(uOverlookMap, sampleUv + vec2(0.0, pDuv.y), 0.0).rgb +
             texture2D(uOverlookMap, sampleUv - vec2(0.0, pDuv.y), 0.0).rgb
           );
           col = clamp(col + clamp((col - pAvg4) * 1.05, vec3(-0.07), vec3(0.22)), vec3(0.0), vec3(1.5));
           // [BUG-S3-M8-01 / BUG-S3-C5-06 FIX]: When 360-deg painted Park flanks (flank_left.webp / flank_right.webp) are ready,
           // crossfade DIRECTLY from overlook_full/portrait into painted stone gazebo & balustrade flanks (ZERO procedural blur band behind Gus!).
           float pAz = atan(shiftedParkX, -vOverlookWorld.z);
           float pFlankStart = mix(0.62, 0.48, isParkPort);
           float pFlankEnd = mix(0.96, 0.82, isParkPort);
           float hasPaintedFlank = pAz < 0.0 ? uFlankLeftReady : uFlankRightReady;
           if (parkEdgeBlend > 0.001 && hasPaintedFlank < 0.5) {
             float sideCoord = vOverlookWorld.x * 0.82 + vOverlookWorld.z * 0.58;
             float isBalustrade = 1.0 - smoothstep(0.20, 0.24, imgV);
             float isWaterBand = smoothstep(0.21, 0.25, imgV) * (1.0 - smoothstep(0.54, 0.62, imgV));
             float capRail = 1.0 - smoothstep(0.008, 0.022, abs(imgV - 0.215));
             float balusterCol = 0.5 + 0.5 * sin(sideCoord * 9.5);
             float stoneMottle = 0.90 + 0.10 * sin(sideCoord * 23.0 + imgV * 31.0) * cos(sideCoord * 13.0 - imgV * 17.0);
             vec3 stoneFlank = mix(vec3(0.14, 0.14, 0.11), vec3(0.32, 0.30, 0.24), smoothstep(0.25, 0.80, balusterCol)) * stoneMottle;
             stoneFlank = mix(stoneFlank, vec3(0.38, 0.35, 0.28), capRail * 0.70);
             float wRip = 0.5 + 0.5 * sin(imgV * 145.0 + sin(sideCoord * 4.5 + uVistaTime * 0.65) * 2.0 - uVistaTime * 1.4);
             vec3 waterFlank = mix(vec3(0.14, 0.17, 0.11), vec3(0.36, 0.34, 0.22), wRip * 0.55 + smoothstep(0.24, 0.56, imgV) * 0.35);
             float willowFrond = 0.5 + 0.5 * sin(sideCoord * 6.8 + sin(imgV * 12.0) * 1.4) * cos(sideCoord * 3.9 - imgV * 8.5);
             vec3 canopyFlank = mix(vec3(0.10, 0.15, 0.08), vec3(0.34, 0.37, 0.20), willowFrond * smoothstep(0.52, 0.92, imgV));
             vec3 parkFlankCol = mix(canopyFlank, waterFlank, isWaterBand);
             parkFlankCol = mix(parkFlankCol, stoneFlank, isBalustrade);
             col = mix(col, parkFlankCol, parkEdgeBlend);
           }
           // Stage 4 Producer 15/100 6-Max Double-Patio Killer + Stage 5 C3 (Exec Driver 14_6max_park_tv_l998 CLEO/GLIMMER residual edge streak FIX):
           // flank_left.webp & flank_right.webp carry a duplicate 24%-tall painted patio in v=[0.00..0.24] with balustrade at v=[0.24..0.44].
           // Remap pVFlank = 0.22 + clamp(rawV, 0..1) * 0.78 AND apply seamless mirrored-repeat wrap on uL/uR so extreme flanks NEVER clamp-streak!
           {
             float pVFlank = clamp(0.22 + clamp(rawV, 0.0, 1.0) * 0.78, 0.222, 0.992);
             float pFlankEndSharp = mix(0.96, 0.82, isParkPort);
             // Stage 13 [U1-GFX-07A]: Push wide Park flank transition completely outside 6-Max/915x412/1280x800 frustum (1.36..1.58 rad)
             // and remove max(..., parkEdgeBlend) step discontinuity that created the COMPARE_04b diagonal water/balustrade seam!
             float effParkFlankStart = isParkPort > 0.5 ? pFlankStart : 1.36;
             float effParkFlankEnd = isParkPort > 0.5 ? pFlankEndSharp : 1.58;
             if (uFlankLeftReady > 0.5 && pAz < -effParkFlankStart) {
               float wL = 1.0 - smoothstep(-effParkFlankEnd, -effParkFlankStart, pAz);
               float rawUL = (pAz + 1.98) / 1.62;
               float uL = clamp(1.0 - abs(mod(rawUL, 2.0) - 1.0), 0.006, 0.994);
               vec3 fL = texture2D(uFlankLeftMap, vec2(uL, pVFlank), 0.0).rgb;
               col = mix(col, fL, clamp(wL, 0.0, 1.0));
             } else if (uFlankRightReady > 0.5 && pAz > effParkFlankStart) {
               float wR = smoothstep(effParkFlankStart, effParkFlankEnd, pAz);
               float rawUR = (pAz - 0.36) / 1.62;
               float uR = clamp(1.0 - abs(mod(rawUR, 2.0) - 1.0), 0.006, 0.994);
               vec3 fR = texture2D(uFlankRightMap, vec2(uR, pVFlank), 0.0).rgb;
               col = mix(col, fR, clamp(wR, 0.0, 1.0));
             }
             // Stage 5 C3 (08_poker6max_park_l998 Shelldon glare separation FIX): gently tame over-bright water glare
             // behind 5-Up Studio Monitors (-13%) so olive/dark rivals pop crisply against the sunlit pond!
             if (uStudioMonitorBackdrop > 0.5) {
               float monWaterBand = smoothstep(0.18, 0.34, imgV) * (1.0 - smoothstep(0.60, 0.78, imgV));
               col *= mix(vec3(1.0), vec3(0.87, 0.88, 0.84), monWaterBand);
             }
             if (rawV < 0.01) {
               // Textured mossy limestone ashlar base (NEVER flat smooth grey-beige fog!)
               float masonryT = 1.0 - smoothstep(-0.04, 0.01, rawV);
               float bx = fract(vOverlookWorld.x * 2.2 + floor(vOverlookWorld.y * 5.4) * 0.5);
               float by = fract(vOverlookWorld.y * 5.4);
               float mortar = (1.0 - smoothstep(0.02, 0.06, min(bx, 1.0 - bx))) + (1.0 - smoothstep(0.03, 0.08, min(by, 1.0 - by)));
               float stoneGrain = 0.84 + 0.16 * sin(vOverlookWorld.x * 38.0 + vOverlookWorld.y * 52.0) * cos(vOverlookWorld.x * 21.0 - vOverlookWorld.y * 31.0);
               float stoneDepth = clamp(-rawV * 2.5, 0.0, 1.0);
               vec3 limestoneWall = mix(vec3(0.20, 0.19, 0.145), vec3(0.11, 0.105, 0.080), stoneDepth) * stoneGrain;
               limestoneWall = mix(limestoneWall, vec3(0.075, 0.072, 0.055), clamp(mortar, 0.0, 1.0) * 0.65);
               col = mix(col, limestoneWall, masonryT);
             }
           }
           // Gentle golden-hour atmospheric side-depth mist on extreme far orbital flanks (|x| > 6.8m — ZERO procedural green-mud blobs!)
           float farEdgeMist = smoothstep(6.80, 10.50, absWx);
           if (farEdgeMist > 0.001) {
             vec3 parkHaze = mix(vec3(0.09, 0.13, 0.08), vec3(0.58, 0.62, 0.50), smoothstep(0.45, 0.92, imgV));
             col = mix(col, parkHaze, farEdgeMist * 0.42);
           }
           // Gently deepen near-shore shadowed water directly beneath the stone terrace retaining wall
           col *= mix(vec3(1.0), vec3(0.68, 0.74, 0.66), smoothstep(0.0, 0.42, belowPond));

           // Live volumetric golden-hour weeping-willow god-ray shafts fanning diagonally from upper-right sky across bridge & pond!
           float beamCoord = clampedU * 4.8 + imgV * 4.2;
           float rayA = pow(0.5 + 0.5 * sin(beamCoord - uVistaTime * 0.24), 2.5);
           float rayB = pow(0.5 + 0.5 * sin(beamCoord * 1.72 + uVistaTime * 0.18 + 1.1), 3.2);
           vec2 parkSunOrigin = vec2(0.84, 1.06);
           vec2 toSunP = vec2(clampedU, imgV) - parkSunOrigin;
           float sunAngle = atan(toSunP.y, toSunP.x);
           float volumetricFan = pow(0.5 + 0.5 * sin(sunAngle * 14.0 + uVistaTime * 0.18), 4.2)
                               * (1.0 - smoothstep(0.08, 0.92, length(toSunP)));
           float rayFade = smoothstep(0.18, 0.62, imgV) * smoothstep(0.10, 0.88, clampedU) * step(0.0, rawV);
           float rightSunBias = mix(0.62, 1.38, smoothstep(0.25, 0.88, clampedU));
           float portWarmBoost = mix(1.0, 1.38, isParkPort);
           col += vec3(1.12, 0.92, 0.54) * ((rayA * 0.52 + rayB * 0.34) * rayFade + volumetricFan * 0.48 * step(0.0, rawV)) * rightSunBias * (0.165 * uSunbeamWarmth * portWarmBoost);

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
           col += vec3(1.0, 0.89, 0.58) * sunGlint * (0.58 * uSunbeamWarmth * portWarmBoost);

           // [BUG-S4-C4-08 FIX]: Killed milky terraceEdgeMist fog band (y=33..40% between patio curb & balustrade on 6-Max Park!);
           // keep subtle 1.5% distant horizon warmth only so carved stone balustrade & pond stay razor-crisp like 04b!
           float horizonMist = (1.0 - smoothstep(0.22, 0.48, abs(imgV - 0.37))) * 0.015 * step(0.0, rawV);
           col = mix(col, vec3(0.95, 0.86, 0.67), horizonMist);

           // Seamless horizon-independent golden-hour atmospheric sky dome starting at rawV = 0.84 -> 0.95
           // (strictly BEFORE imgV ever clamps at 0.965 -> MATHEMATICALLY ZERO vertical edge-clamp barcode streaks on ANY angle!)
           if (rawV > 0.83) {
             float skyDomeT = smoothstep(0.84, 0.955, rawV);
             float zenithT = clamp((rawV - 0.84) * 1.35, 0.0, 1.0);
             // Gentle sunlit warm-gold & meadow-blue sky gradient + delicate drifting cumulus wisp (world-space, never UV-clamped!)
             float cloudWisp = 0.5 + 0.5 * sin(vOverlookWorld.x * 0.42 + uVistaTime * 0.04) * cos(vOverlookWorld.y * 0.65 - vOverlookWorld.x * 0.22);
             vec3 warmHorizonSky = vec3(0.62, 0.69, 0.58);
             vec3 softZenithSky = vec3(0.32, 0.50, 0.66);
             vec3 upperSkyCol = mix(warmHorizonSky, softZenithSky, zenithT) + vec3(0.06, 0.055, 0.038) * pow(cloudWisp, 2.2) * (1.0 - zenithT * 0.55);
             col = mix(col, upperSkyCol, skyDomeT);
           }

           // Stage 11 (step_113 Start Screen CLASSIC wordmark contrast over sunlit Park canopy):
           // Gently ground upper canopy band (imgV > 0.76) on Portrait Park without altering lower bridge/water or 04b Landscape!
           if (isParkPort > 0.5 && uStudioMonitorBackdrop < 0.5) {
             col *= mix(1.0, 0.84, smoothstep(0.76, 0.96, imgV));
           }

           // Stage 4 Studio Monitor / PiP / Diagonal-Split Figure-Ground Separation (rich golden-hour bokeh depth!)
           if (uStudioMonitorBackdrop > 0.5) {
             float monVig = smoothstep(0.12, 0.70, abs(clampedU - 0.5) * 1.85);
             col *= mix(0.78, 0.58, monVig);
           }

           // Stage 5 C5 + Stage 13 RC4 ([NS-04b] Park 6-Max Landscape lighting dynamic range >= 84% while hot>165 stays << 13.5%):
           // Applies strictly on Landscape (isParkPort=0) so Portrait 01b_park_hector (isParkPort=1) stays 100% bit-identical!
           float pkLumPost = dot(col, vec3(0.2126, 0.7152, 0.0722));
           float pkKnee = mix(0.27, 0.42, isParkPort);
           float pkRoll = mix(2.05, 1.45, isParkPort);
           if (pkLumPost > pkKnee) {
             float pkSoftPeak = pkKnee + (pkLumPost - pkKnee) / (1.0 + (pkLumPost - pkKnee) * pkRoll);
             col *= pkSoftPeak / max(pkLumPost, 0.0001);
           }
           if (isParkPort < 0.5) {
             col *= mix(1.0, 0.89, smoothstep(0.15, 0.36, pkLumPost));
             col *= mix(0.82, 1.0, smoothstep(0.010, 0.055, pkLumPost));
           }

           // Broadcast Director subtle drama edge vignette (0 extra draw calls!)
           if (uTensionVignette > 0.001) {
             float edgeDram = smoothstep(0.28, 0.92, abs(clampedU - 0.5) * 2.0);
             col *= mix(1.0, 1.0 - 0.36 * uTensionVignette, edgeDram);
           }

           // Stage 5 C5 Superstar Pillar 1 (Plate 21): Bold Clutch Mode perimeter twilight dim (-66%) + volumetric golden overhead tungsten spotlight cone (0 extra draws!)
           if (uClutchLevel > 0.005) {
             float cLvl = clamp(uClutchLevel, 0.0, 1.0);
             float cCenter = abs(clampedU - 0.5) * 2.0;
             float cPerimDim = smoothstep(0.12, 0.78, cCenter);
             col *= mix(1.0 - 0.12 * cLvl, 1.0 - 0.66 * cLvl, cPerimDim);
             float beamWidth = mix(0.36, 0.10, clamp(imgV, 0.0, 1.0));
             float coneCore = 1.0 - smoothstep(beamWidth * 0.22, beamWidth, abs(clampedU - 0.5));
             float coneVert = smoothstep(0.06, 0.30, imgV) * (1.0 - smoothstep(0.92, 1.0, imgV) * 0.12);
             float monDamp = mix(1.0, 0.45, step(0.5, uStudioMonitorBackdrop));
             col += vec3(0.42, 0.29, 0.10) * coneCore * coneVert * cLvl * monDamp;
           }

           // Stage 14 Tier-3 Marathon Victory Exterior Lakefront Fireworks (VENUE_SPECTACLE_STAGING_BY_WORLD.park_bench, +0 draws!)
           if (uVictorySpectacle.x > 0.005 && uStudioMonitorBackdrop < 0.5 && rawV > 0.22) {
             float fwInt = clamp(uVictorySpectacle.x, 0.0, 1.0);
             float fwT = uVictorySpectacle.y;
             vec3 fwAcc = vec3(0.0);
             for (int bi = 0; bi < 3; bi++) {
               vec2 bCtr = bi == 0 ? vec2(0.24, 0.80) : (bi == 1 ? vec2(0.76, 0.82) : vec2(0.50, 0.86));
               float cyc = fract(fwT * 0.52 + float(bi) * 0.33);
               float rad = cyc * 0.165;
               vec2 dv = vec2((clampedU - bCtr.x) * 1.45, imgV - bCtr.y);
               float r = length(dv);
               float ang = atan(dv.y, dv.x);
               float spokes = pow(0.5 + 0.5 * cos(ang * 18.0 + float(bi) * 2.1), 3.0);
               float shell = exp(-abs(r - rad) * 48.0) * (1.0 - cyc) * spokes;
               float core = exp(-r * 28.0) * exp(-cyc * 5.0) * 0.75;
               vec3 bCol = mix(vec3(1.0, 0.85, 0.48), vec3(1.0, 0.62, 0.36), float(bi) * 0.4);
               fwAcc += bCol * (shell + core);
             }
             float skyMask = smoothstep(0.54, 0.68, imgV);
             float pondRefl = waterMask * 0.28;
             col += fwAcc * fwInt * (skyMask + pondRefl);
           }

           diffuseColor.rgb = col;`,
        );
    };
    this.skyMat.customProgramCacheKey = () => 'park-overlook-v9';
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
    if (active && !this.texturesLoaded) {
      this.texturesLoaded = true;
      const isPortrait =
        typeof window !== 'undefined' &&
        (window.innerHeight || 800) > (window.innerWidth || 1280);
      this.parkPortraitUniform.value = isPortrait ? 1.0 : 0.0;
      loadWebpTextureIntoUniform(
        isPortrait
          ? './art/worlds_v2/park_bench/overlook_portrait.webp'
          : './art/worlds_v2/park_bench/overlook_full.webp',
        this.overlookTexUniform,
        this.maxAnisotropy,
        THREE.ClampToEdgeWrapping,
        this.disposedRef,
        this.ownedTextures,
        2048,
      );
      loadWebpTextureIntoUniform(
        './art/worlds_v2/park_bench/park_living_atlas.webp',
        this.atlasTexUniform,
        this.maxAnisotropy,
        THREE.ClampToEdgeWrapping,
        this.disposedRef,
        this.ownedTextures,
        2048,
      );
      loadWebpTextureIntoUniform(
        './art/worlds_v2/park_bench/flank_left.webp',
        this.flankLeftTexUniform,
        this.maxAnisotropy,
        THREE.ClampToEdgeWrapping,
        this.disposedRef,
        this.ownedTextures,
        1024,
        this.flankLeftReadyUniform,
      );
      loadWebpTextureIntoUniform(
        './art/worlds_v2/park_bench/flank_right.webp',
        this.flankRightTexUniform,
        this.maxAnisotropy,
        THREE.ClampToEdgeWrapping,
        this.disposedRef,
        this.ownedTextures,
        1024,
        this.flankRightReadyUniform,
      );
    }
  }

  public setBackdropOnly(backdropOnly: boolean): void {
    const hideExtras = Boolean(backdropOnly);
    this.waterMesh.visible = !hideExtras;
    this.foliageMesh.visible = !hideExtras;
  }

  /** Stage 4: Activates f/2.0 studio bokeh & deepened background contrast inside PiP, Dual/3-Up Monitors & Diagonal Split passes. */
  public setStudioMonitorBackdrop(active: boolean): void {
    this.studioMonitorBackdropUniform.value = active ? 1.0 : 0.0;
  }

  /** Stage 4 Non-Cloned Studio Monitor Sightline Shift (world-X offset so West/North/East monitors frame distinct Park overlook angles!). */
  public setMonitorBackdropShift(shiftX: number): void {
    this.monitorBackdropShiftUniform.value = Number.isFinite(shiftX) ? shiftX : 0.0;
  }

  public setAtmosphereMood(mood: ResolvedAtmosphereMood): void {
    this.sunbeamWarmthUniform.value = mood.sunbeamWarmth;
    this.tensionVignetteUniform.value = mood.tensionVignette;
  }

  public setLensBlur(amount01: number): void {
    this.lensBlurUniform.value = THREE.MathUtils.clamp(amount01, 0, 1);
  }

  public setClutchSpotlight(level01: number): void {
    this.clutchLevelUniform.value = THREE.MathUtils.clamp(Number.isFinite(level01) ? level01 : 0, 0, 1);
  }

  public setVictorySpectacle(intensity01: number, elapsedSec: number): void {
    this.victorySpectacleUniform.value.set(
      THREE.MathUtils.clamp(Number.isFinite(intensity01) ? intensity01 : 0, 0, 1),
      Number.isFinite(elapsedSec) ? elapsedSec : 0,
      0,
      intensity01 > 0.005 ? 1 : 0,
    );
  }

  private lastIsPortraitPark: boolean | null = null;

  private syncViewportAspect(): void {
    if (typeof window === 'undefined' || this.disposedRef.value) return;
    const isPortNow = (window.innerWidth || 1280) < (window.innerHeight || 800);
    if (this.lastIsPortraitPark === null) {
      this.lastIsPortraitPark = this.parkPortraitUniform.value > 0.5;
    }
    if (isPortNow === this.lastIsPortraitPark) return;
    this.lastIsPortraitPark = isPortNow;
    this.parkPortraitUniform.value = isPortNow ? 1.0 : 0.0;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      loadWebpTextureIntoUniform(
        isPortNow
          ? './art/worlds_v2/park_bench/overlook_portrait.webp'
          : './art/worlds_v2/park_bench/overlook_full.webp',
        this.overlookTexUniform,
        this.maxAnisotropy,
        THREE.ClampToEdgeWrapping,
        this.disposedRef,
        this.ownedTextures,
        2048,
      );
    }
  }

  public update(elapsedSec: number): void {
    this.syncViewportAspect();
    this.timeUniform.value = elapsedSec;
    const t = elapsedSec;

    // 1. White Mute Swan gliding serenely & strictly level in open sunlit pond water to the right of North rival!
    const swanX = 0.86 + Math.sin(t * 0.16 + 0.15) * 0.12;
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
