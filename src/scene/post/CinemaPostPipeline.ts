import * as THREE from 'three';
import type { CanonicalWorldId } from '../../core/types';

export interface CinemaVenueGradeProfile {
  /** 3-way split-tone shadow tint (applied gently to deep lows luma < 0.30) */
  shadowTint: [number, number, number];
  /** 3-way split-tone highlight tint (applied gently to upper mids/highs) */
  highlightTint: [number, number, number];
  /** Warm Kodak 5219 halation tint added to HDR selective bloom */
  halationTint: [number, number, number];
  /** Optical bloom additive intensity */
  bloomStrength: number;
  /** Linear HDR luminance threshold (crisp white cards sit ~0.70..0.88 -> strictly unblown!) */
  bloomThreshold: number;
  /** Subtle contrast S-curve lift (1.0 = neutral, 1.08 = punchy cinema) */
  contrast: number;
  /** Saturation multiplier (1.0 = neutral) */
  saturation: number;
  /** Base optical vignette darkness at outer corners */
  vignetteBase: number;
  /** Subtle animated 35mm fine film grain strength */
  grainStrength: number;
}

export const CINEMA_VENUE_GRADES: Readonly<Record<CanonicalWorldId, CinemaVenueGradeProfile>> = {
  pullman_express: {
    // Stage 4 Sculptural 3-Point Pullman (03c): rich warm brass contrast, deep velvet alpine shadows, crisp luminous whites!
    shadowTint: [0.97, 0.99, 1.04],
    highlightTint: [1.03, 1.00, 0.96],
    halationTint: [1.10, 0.90, 0.68],
    bloomStrength: 0.17,
    bloomThreshold: 1.38,
    contrast: 1.045,
    saturation: 1.03,
    vignetteBase: 0.055,
    grainStrength: 0.004,
  },
  velvet_club: {
    // Stage 4 Sculptural Manhattan Salon: crisp dark-walnut & jewel emerald baize depth, rich warm candle contrast!
    shadowTint: [0.98, 0.99, 1.03],
    highlightTint: [1.03, 1.00, 0.96],
    halationTint: [1.10, 0.92, 0.70],
    bloomStrength: 0.16,
    bloomThreshold: 1.40,
    contrast: 1.045,
    saturation: 1.03,
    vignetteBase: 0.055,
    grainStrength: 0.004,
  },
  conservatory_hearth: {
    // Stage 4 Sunlit Glass Conservatory: crisp garden daylight + rich flickering hearth shadow depth!
    shadowTint: [0.99, 0.99, 1.02],
    highlightTint: [1.02, 1.00, 0.98],
    halationTint: [1.09, 0.93, 0.74],
    bloomStrength: 0.15,
    bloomThreshold: 1.42,
    contrast: 1.04,
    saturation: 1.02,
    vignetteBase: 0.045,
    grainStrength: 0.004,
  },
  aquarium_slate: {
    // Stage 4 Sculptural Nautilus Gallery (02b): rich deep marine teal + glowing 2700K ship-lantern amber, ZERO milky cyan wash!
    shadowTint: [0.97, 0.99, 1.03],
    highlightTint: [1.02, 1.00, 0.97],
    halationTint: [0.98, 1.01, 1.04],
    bloomStrength: 0.17,
    bloomThreshold: 1.38,
    contrast: 1.05,
    saturation: 1.03,
    vignetteBase: 0.045,
    grainStrength: 0.004,
  },
  kitchen_morning: {
    // Stage 4 Airy Morning Daylight: crisp neutral whites, warm oak & sage depth, clean contrast!
    shadowTint: [0.99, 1.00, 1.02],
    highlightTint: [1.01, 1.00, 0.99],
    halationTint: [1.05, 0.99, 0.92],
    bloomStrength: 0.11,
    bloomThreshold: 1.46,
    contrast: 1.035,
    saturation: 1.015,
    vignetteBase: 0.035,
    grainStrength: 0.003,
  },
  park_bench: {
    // Stage 4 Sunlit Golden-Hour Park (01b/04b): rich oiled cedar contrast, luminous pond highlights, deep stone shadows!
    shadowTint: [0.98, 1.00, 1.03],
    highlightTint: [1.02, 1.00, 0.97],
    halationTint: [1.08, 0.97, 0.84],
    bloomStrength: 0.13,
    bloomThreshold: 1.44,
    contrast: 1.045,
    saturation: 1.025,
    vignetteBase: 0.035,
    grainStrength: 0.003,
  },
};

export interface CinemaRenderStats {
  drawCalls: number;
  triangles: number;
  usedPostPipeline: boolean;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * Pass 1: Half-resolution Karis-averaged Selective HDR Bright Extract.
 * Extracts strictly HDR light sources (lamps, flames, gold foil, sun glints, felt impact pulses > threshold)
 * while leaving crisp white playing cards (~0.70..0.88 linear) 100% sharp and untouched.
 */
const BLOOM_EXTRACT_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tSceneB;
  uniform float uDiagActive;
  uniform vec2 uFullResPx;
  uniform vec2 uDiagOriginPx;
  uniform vec2 uDiagNormalPx;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  varying vec2 vUv;

  float lumaHdr(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  vec3 sampleSceneExtract(vec2 uv) {
    vec3 res = texture2D(tScene, uv).rgb;
    if (uDiagActive > 0.5) {
      float sd = dot(uv * uFullResPx - uDiagOriginPx, uDiagNormalPx);
      res = sd >= 0.0 ? res : texture2D(tSceneB, uv).rgb;
    }
    return res;
  }

  vec3 softThreshold(vec3 c, float thresh) {
    float br = max(max(c.r, c.g), c.b);
    float knee = 0.28;
    float soft = clamp(br - thresh + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / max(1e-5, 4.0 * knee);
    float contrib = max(soft, br - thresh) / max(br, 1e-4);
    return max(vec3(0.0), c * contrib);
  }

  void main() {
    vec2 o = uTexelSize * 0.75;
    vec3 c0 = sampleSceneExtract(vUv + vec2(-o.x, -o.y));
    vec3 c1 = sampleSceneExtract(vUv + vec2( o.x, -o.y));
    vec3 c2 = sampleSceneExtract(vUv + vec2(-o.x,  o.y));
    vec3 c3 = sampleSceneExtract(vUv + vec2( o.x,  o.y));
    // Karis weighting suppresses single-pixel metallic fireflies!
    float w0 = 1.0 / (1.0 + lumaHdr(c0));
    float w1 = 1.0 / (1.0 + lumaHdr(c1));
    float w2 = 1.0 / (1.0 + lumaHdr(c2));
    float w3 = 1.0 / (1.0 + lumaHdr(c3));
    vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(1e-4, w0 + w1 + w2 + w3);
    vec3 hi = softThreshold(min(avg, vec3(6.0)), uThreshold);
    gl_FragColor = vec4(hi, 1.0);
  }
`;

/**
 * Pass 2: Quarter-resolution 5-tap Dual-Kawase Downsample Blur.
 */
const KAWASE_DOWN_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 h = uTexelSize * 1.35;
    vec3 acc = texture2D(tInput, vUv).rgb * 0.40;
    acc += texture2D(tInput, vUv + vec2(-h.x, -h.y)).rgb * 0.15;
    acc += texture2D(tInput, vUv + vec2( h.x, -h.y)).rgb * 0.15;
    acc += texture2D(tInput, vUv + vec2(-h.x,  h.y)).rgb * 0.15;
    acc += texture2D(tInput, vUv + vec2( h.x,  h.y)).rgb * 0.15;
    gl_FragColor = vec4(acc, 1.0);
  }
`;

/**
 * Pass 3: Half-resolution 8-tap Dual-Kawase Tent Upsample Blur (silky wide optical bloom!).
 */
const KAWASE_UP_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform sampler2D tDetail;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 d = uTexelSize * 1.65;
    vec3 acc = vec3(0.0);
    acc += texture2D(tInput, vUv + vec2(-d.x * 2.0, 0.0)).rgb;
    acc += texture2D(tInput, vUv + vec2( d.x * 2.0, 0.0)).rgb;
    acc += texture2D(tInput, vUv + vec2(0.0, -d.y * 2.0)).rgb;
    acc += texture2D(tInput, vUv + vec2(0.0,  d.y * 2.0)).rgb;
    acc += texture2D(tInput, vUv + vec2(-d.x, -d.y)).rgb * 2.0;
    acc += texture2D(tInput, vUv + vec2( d.x, -d.y)).rgb * 2.0;
    acc += texture2D(tInput, vUv + vec2(-d.x,  d.y)).rgb * 2.0;
    acc += texture2D(tInput, vUv + vec2( d.x,  d.y)).rgb * 2.0;
    vec3 wide = acc / 12.0;
    vec3 tight = texture2D(tDetail, vUv).rgb;
    gl_FragColor = vec4(wide * 0.72 + tight * 0.36, 1.0);
  }
`;

/**
 * Pass 4: 35mm Cinema Master Composite
 *  - Linear HDR Optical Bloom + Kodak 5219 Emulsion Halation
 *  - Subtle outer-corner edge-only lens chromatic dispersion on tight telephoto shots (0px on cards!)
 *  - Exact Three.js ACESFilmic tone mapping (single pass — zero double tonemapping!)
 *  - Per-venue 3-way split-tone 35mm filmic color grade + subtle S-curve micro-contrast
 *  - Heat- & shot-reactive optical lens vignette + luminance-masked fine 35mm film grain
 *  - Exact IEC 61966-2-1 Linear -> sRGB encoding
 */
const CINEMA_COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tSceneB;
  uniform sampler2D tBloom;
  uniform float uDiagActive;
  uniform vec2 uFullResPx;
  uniform vec2 uDiagOriginPx;
  uniform vec2 uDiagNormalPx;
  uniform float uPixelRatio;
  uniform float uExposure;
  uniform float uBloomStrength;
  uniform vec3 uHalationTint;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uCrimsonEdge;
  uniform float uChromaEdge;
  uniform float uBokehStrength;
  uniform vec2 uTexelSize;
  uniform float uGrainStrength;
  uniform float uTime;
  varying vec2 vUv;

  vec3 sampleMainHdr(vec2 uv) {
    vec3 res = texture2D(tScene, uv).rgb;
    if (uDiagActive > 0.5) {
      float sd = dot(uv * uFullResPx - uDiagOriginPx, uDiagNormalPx);
      float mixB = 1.0 - smoothstep(-0.75, 0.75, sd);
      res = mix(res, texture2D(tSceneB, uv).rgb, mixB);
    }
    return res;
  }

  // Exact Three.js r174 ACESFilmicToneMapping (AP1 RRT + ODT fit)
  vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }

  vec3 acesFilmic(vec3 color) {
    const mat3 ACESInputMat = mat3(
      0.59719, 0.07600, 0.02840,
      0.35458, 0.90834, 0.13383,
      0.04823, 0.01566, 0.83777
    );
    const mat3 ACESOutputMat = mat3(
       1.60475, -0.10208, -0.00327,
      -0.53108,  1.10813, -0.07276,
      -0.07367, -0.00605,  1.07602
    );
    color *= uExposure / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
  }

  vec3 linearToSrgbExact(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  float filmHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float rSq = dot(centered, centered);
    float rDist = sqrt(rSq);

    // Stage 4 Producer Zero-Blur Sharpness Law: KILLED destructive 9-tap screen-space radial box blur & outer chromatic smear
    // (previously smeared outer cards, rival ears, Kitchen curtains, Pullman windows & Velvet skyline into Gaussian mud!).
    // Keep 100% native 1:1 3x-DPR crispness across the entire frame!
    vec3 hdr = sampleMainHdr(vUv);

    // Additive Selective HDR Optical Bloom + warm Kodak 5219 Emulsion Halation
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    float bloomEnergy = dot(bloom, vec3(0.299, 0.587, 0.114));
    vec3 halation = bloom * mix(vec3(1.0), uHalationTint, smoothstep(0.04, 0.45, bloomEnergy));
    hdr += halation * uBloomStrength;

    // Single-pass ACES Filmic tone mapping (matching Three.js r174 exactly!)
    vec3 col = acesFilmic(max(vec3(0.0), hdr));

    // Stage 3 Luminous Color-Science Reset:
    // 1. Subtle neutral venue balance (<= 18% tint weight — ZERO muddy orange/brown wash!)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowW = 1.0 - smoothstep(0.06, 0.42, luma);
    float highW = smoothstep(0.52, 0.92, luma);
    vec3 gradeTint = mix(vec3(1.0), uShadowTint, shadowW * 0.20);
    gradeTint *= mix(vec3(1.0), uHighlightTint, highW * 0.18);
    col *= gradeTint;

    // 2. Open shadow lift (prevents dark fur/sweaters/wood from ever crushing to muddy black!)
    //    + AgX-style soft highlight roll-off + OLED HSV saturation ceiling (<= 0.72 so cyan water & crimson cards NEVER clip neon on Pixel 11 OLED!)
    float lumaLin = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float hiRoll = smoothstep(0.76, 0.99, max(col.r, max(col.g, col.b)));
    float effSat = uSaturation * (1.0 - hiRoll * 0.28);
    col = clamp(mix(vec3(lumaLin), col, effSat), 0.0, 1.0);
    // Crisp linear shadow-toe cushion (+0.003 floor on deep shadows only — kills milky grey veil while protecting Zone 1 dark fur!)
    col += vec3(0.003) * (1.0 - smoothstep(0.0, 0.10, lumaLin));
    // Soft white highlight shoulder above 0.88 linear so white card paper & acrylic shoe NEVER clip harsh solid white
    float maxCh = max(col.r, max(col.g, col.b));
    if (maxCh > 0.88) {
      float compressed = 0.88 + (maxCh - 0.88) / (1.0 + (maxCh - 0.88) * 2.1);
      col *= compressed / max(maxCh, 0.0001);
    }

    // Ultra-subtle optical edge feather ONLY at extreme corners (NEVER gloomy dark borders!)
    float vigMask = smoothstep(0.46, 0.96, rDist);
    vec3 vigColor = mix(vec3(0.58, 0.60, 0.64), vec3(0.52, 0.14, 0.16), uCrimsonEdge);
    col = mix(col, col * vigColor, vigMask * clamp(uVignette, 0.0, 0.14));

    // Exact linear -> sRGB encoding BEFORE ultra-gentle perceptual contrast (zero shadow crush below sRGB 0.30!)
    vec3 srgb = linearToSrgbExact(max(vec3(0.0), col));
    float lumaSrgb = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
    // Filmic OLED HSV Saturation Guard: soft-compress extreme >0.66 sRGB saturation so cyan water & crimson backs NEVER scream >0.78 on OLED!
    float sMax = max(srgb.r, max(srgb.g, srgb.b));
    float sMin = min(srgb.r, min(srgb.g, srgb.b));
    float hsvSat = sMax > 0.01 ? (sMax - sMin) / sMax : 0.0;
    if (hsvSat > 0.62) {
      float targetSat = 0.62 + (hsvSat - 0.62) / (1.0 + (hsvSat - 0.62) * 3.4);
      float scaleSat = targetSat / max(hsvSat, 0.0001);
      srgb = mix(vec3(sMax), srgb, scaleSat);
    }
    float contrastToe = smoothstep(0.14, 0.42, lumaSrgb);
    float effContrast = 1.0 + (uContrast - 1.0) * contrastToe;
    srgb = clamp((srgb - 0.5) * effContrast + 0.5, 0.0, 1.0);

    // Luminance-masked fine 35mm film grain (adds photographic cohesion in mids/shadows, nearly 0 on bright card faces!)
    float grainMask = (1.0 - smoothstep(0.55, 0.90, lumaSrgb)) * 0.72 + 0.18;
    float g1 = filmHash(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5;
    srgb = clamp(srgb + vec3(g1 * uGrainStrength * grainMask), 0.0, 1.0);

    // Stage 4 Diagonal Split-Screen physical recessed bevel shadow cleanly tucked beneath Broadcast's forged-brass SVG beam!
    if (uDiagActive > 0.5) {
      float sdPx = abs(dot(vUv * uFullResPx - uDiagOriginPx, uDiagNormalPx));
      float seamDrop = 1.0 - 0.44 * exp(-sdPx / max(1.0, 5.5 * uPixelRatio));
      float coreLine = smoothstep(0.6, max(1.5, 1.8 * uPixelRatio), sdPx);
      srgb *= seamDrop * mix(0.24, 1.0, coreLine);
    }

    gl_FragColor = vec4(srgb, 1.0);
  }
`;

function createFullscreenTriangleGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  // Single full-screen overscan triangle (faster than 2-tri quad, zero diagonal seam!)
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return geom;
}

export class CinemaPostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly supported: boolean;
  private enabled = true;
  private disposed = false;
  private activeWorld: CanonicalWorldId = 'park_bench';

  private rtWidth = 0;
  private rtHeight = 0;
  private msaaSamples = 4;

  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private splitB_RT: THREE.WebGLRenderTarget | null = null;
  private bloomExtractRT: THREE.WebGLRenderTarget | null = null;
  private bloomDownRT: THREE.WebGLRenderTarget | null = null;
  private bloomUpRT: THREE.WebGLRenderTarget | null = null;

  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeom: THREE.BufferGeometry;
  private readonly quadScene = new THREE.Scene();
  private readonly quadMesh: THREE.Mesh;

  private readonly extractMat: THREE.ShaderMaterial;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly upMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private readonly uExtractTexel = { value: new THREE.Vector2(1 / 640, 1 / 400) };
  private readonly uBloomThreshold = { value: 0.96 };
  private readonly uDownTexel = { value: new THREE.Vector2(1 / 320, 1 / 200) };
  private readonly uUpTexel = { value: new THREE.Vector2(1 / 320, 1 / 200) };

  private readonly uExposure = { value: 1.02 };
  private readonly uBloomStrength = { value: 0.34 };
  private readonly uHalationTint = { value: new THREE.Color(1.14, 0.88, 0.56) };
  private readonly uShadowTint = { value: new THREE.Color(0.94, 0.98, 1.05) };
  private readonly uHighlightTint = { value: new THREE.Color(1.03, 1.01, 0.96) };
  private readonly uContrast = { value: 1.05 };
  private readonly uSaturation = { value: 1.04 };
  private readonly uVignette = { value: 0.18 };
  private readonly uCrimsonEdge = { value: 0.0 };
  private readonly uChromaEdge = { value: 0.0 };
  private readonly uBokehStrength = { value: 0.0 };
  private readonly uGrainStrength = { value: 0.008 };
  private readonly uTime = { value: 0.0 };
  private readonly uDiagActive = { value: 0.0 };
  private readonly uFullResPx = { value: new THREE.Vector2(1280, 800) };
  private readonly uDiagOriginPx = { value: new THREE.Vector2(0, 400) };
  private readonly uDiagNormalPx = { value: new THREE.Vector2(0, 1) };
  private readonly uPixelRatio = { value: 1.0 };

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const caps = renderer.capabilities as { isWebGL2?: boolean; maxSamples?: number } | undefined;
    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    const isWebGL2 = Boolean(caps?.isWebGL2 && gl && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext);
    const hasHalfFloatRender =
      isWebGL2 &&
      Boolean(
        renderer.extensions?.has?.('EXT_color_buffer_half_float') ||
          renderer.extensions?.has?.('EXT_color_buffer_float'),
      );
    this.supported =
      isWebGL2 &&
      hasHalfFloatRender &&
      typeof renderer.setRenderTarget === 'function';
    this.msaaSamples = this.supported ? Math.min(4, Math.max(0, caps?.maxSamples ?? 4)) : 0;

    this.quadGeom = createFullscreenTriangleGeometry();
    this.extractMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_EXTRACT_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tSceneB: { value: null },
        uDiagActive: this.uDiagActive,
        uFullResPx: this.uFullResPx,
        uDiagOriginPx: this.uDiagOriginPx,
        uDiagNormalPx: this.uDiagNormalPx,
        uTexelSize: this.uExtractTexel,
        uThreshold: this.uBloomThreshold,
      },
    });
    this.downMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tInput: { value: null },
        uTexelSize: this.uDownTexel,
      },
    });
    this.upMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_UP_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tInput: { value: null },
        tDetail: { value: null },
        uTexelSize: this.uUpTexel,
      },
    });
    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: CINEMA_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tSceneB: { value: null },
        tBloom: { value: null },
        uDiagActive: this.uDiagActive,
        uFullResPx: this.uFullResPx,
        uDiagOriginPx: this.uDiagOriginPx,
        uDiagNormalPx: this.uDiagNormalPx,
        uPixelRatio: this.uPixelRatio,
        uExposure: this.uExposure,
        uBloomStrength: this.uBloomStrength,
        uHalationTint: this.uHalationTint,
        uShadowTint: this.uShadowTint,
        uHighlightTint: this.uHighlightTint,
        uContrast: this.uContrast,
        uSaturation: this.uSaturation,
        uVignette: this.uVignette,
        uCrimsonEdge: this.uCrimsonEdge,
        uChromaEdge: this.uChromaEdge,
        uBokehStrength: this.uBokehStrength,
        uTexelSize: this.uExtractTexel,
        uGrainStrength: this.uGrainStrength,
        uTime: this.uTime,
      },
    });
    this.quadMesh = new THREE.Mesh(this.quadGeom, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.setWorld('park_bench');
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public isEnabled(): boolean {
    return this.supported && this.enabled && !this.disposed;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public setQualityTier(effectiveTier: 'high' | 'balanced' | 'medium' | 'battery'): void {
    if (effectiveTier === 'battery') {
      this.enabled = false;
      return;
    }
    this.enabled = true;
    const caps = this.renderer.capabilities as { maxSamples?: number } | undefined;
    const maxS = Math.max(0, caps?.maxSamples ?? 4);
    // Keep full 4x MSAA on BOTH 'high' and 'balanced' so 3x DPR flagship phones get silky anti-aliased card edges!
    const nextSamples =
      effectiveTier === 'high' || effectiveTier === 'balanced'
        ? Math.min(4, maxS)
        : Math.min(2, maxS);
    if (nextSamples !== this.msaaSamples && this.sceneRT) {
      this.msaaSamples = nextSamples;
      const w = this.rtWidth;
      const h = this.rtHeight;
      this.disposeRenderTargets();
      if (w > 0 && h > 0) {
        this.ensureTargets(w, h);
      }
    } else {
      this.msaaSamples = nextSamples;
    }
  }

  public setWorld(worldId: CanonicalWorldId): void {
    this.activeWorld = worldId;
    const g = CINEMA_VENUE_GRADES[worldId];
    this.uShadowTint.value.setRGB(g.shadowTint[0], g.shadowTint[1], g.shadowTint[2]);
    this.uHighlightTint.value.setRGB(g.highlightTint[0], g.highlightTint[1], g.highlightTint[2]);
    this.uHalationTint.value.setRGB(g.halationTint[0], g.halationTint[1], g.halationTint[2]);
    this.uBloomStrength.value = g.bloomStrength;
    this.uBloomThreshold.value = g.bloomThreshold;
    this.uContrast.value = g.contrast;
    this.uSaturation.value = g.saturation;
    this.uGrainStrength.value = g.grainStrength;
  }

  public getActiveWorldGrade(): CinemaVenueGradeProfile {
    return CINEMA_VENUE_GRADES[this.activeWorld];
  }

  public updateFrameMood(params: {
    elapsedSec: number;
    exposure: number;
    tableHeat01: number;
    tensionVignette01: number;
    isTightShot: boolean;
    isMacroFelt: boolean;
    crimsonEnv01: number;
    bokehStrength01?: number;
  }): void {
    const g = CINEMA_VENUE_GRADES[this.activeWorld];
    this.uTime.value = params.elapsedSec;
    this.uExposure.value = params.exposure;
    // Stage 3 Luminous Law: ZERO gloomy vignette darkening during normal play (`<= 0.14` max cap, crimson stings only)!
    const heatVig = THREE.MathUtils.clamp(params.tableHeat01, 0, 1) * 0.025;
    const shotVig = params.isMacroFelt ? 0.025 : 0.0;
    const moodVig = THREE.MathUtils.clamp(params.tensionVignette01, 0, 1) * 0.025;
    this.uVignette.value = THREE.MathUtils.clamp(
      g.vignetteBase + heatVig + shotVig + moodVig + params.crimsonEnv01 * 0.06,
      0.02,
      0.14,
    );
    this.uCrimsonEdge.value = THREE.MathUtils.clamp(params.crimsonEnv01, 0, 1);
    this.uChromaEdge.value = params.isMacroFelt ? 0.0014 : 0.0;
    this.uBokehStrength.value = THREE.MathUtils.clamp(params.bokehStrength01 ?? 0.0, 0.0, 1.0);
    this.uBloomStrength.value = g.bloomStrength * (1.0 + params.crimsonEnv01 * 0.12);
  }

  private ensureTargets(pixelW: number, pixelH: number): boolean {
    const safeW = Math.max(64, Math.floor(pixelW));
    const safeH = Math.max(64, Math.floor(pixelH));
    if (this.sceneRT && this.rtWidth === safeW && this.rtHeight === safeH) {
      return true;
    }
    this.disposeRenderTargets();

    const halfW = Math.max(32, Math.floor(safeW * 0.5));
    const halfH = Math.max(32, Math.floor(safeH * 0.5));
    const qtrW = Math.max(16, Math.floor(safeW * 0.25));
    const qtrH = Math.max(16, Math.floor(safeH * 0.25));

    try {
      this.sceneRT = new THREE.WebGLRenderTarget(safeW, safeH, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: this.msaaSamples,
      });
      this.bloomExtractRT = new THREE.WebGLRenderTarget(halfW, halfH, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
      this.bloomDownRT = new THREE.WebGLRenderTarget(qtrW, qtrH, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
      this.bloomUpRT = new THREE.WebGLRenderTarget(halfW, halfH, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
      this.rtWidth = safeW;
      this.rtHeight = safeH;
      this.uFullResPx.value.set(safeW, safeH);
      this.uExtractTexel.value.set(1 / safeW, 1 / safeH);
      this.uDownTexel.value.set(1 / halfW, 1 / halfH);
      this.uUpTexel.value.set(1 / qtrW, 1 / qtrH);
      return true;
    } catch {
      this.disposeRenderTargets();
      this.enabled = false;
      return false;
    }
  }

  /** Lazily allocates the secondary full-res MSAA HDR target ONLY when Diagonal Split-Screen is actively requested. */
  private ensureDiagonalTarget(pixelW: number, pixelH: number): boolean {
    const safeW = Math.max(64, Math.floor(pixelW));
    const safeH = Math.max(64, Math.floor(pixelH));
    if (this.splitB_RT && this.splitB_RT.width === safeW && this.splitB_RT.height === safeH) {
      return true;
    }
    this.splitB_RT?.dispose();
    this.splitB_RT = null;
    try {
      this.splitB_RT = new THREE.WebGLRenderTarget(safeW, safeH, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: this.msaaSamples,
      });
      return true;
    } catch {
      this.splitB_RT?.dispose();
      this.splitB_RT = null;
      return false;
    }
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): CinemaRenderStats {
    if (!this.isEnabled()) {
      this.renderer.render(scene, camera);
      return {
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        usedPostPipeline: false,
      };
    }

    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    if (drawSize.x < 64 || drawSize.y < 64 || !this.ensureTargets(drawSize.x, drawSize.y)) {
      this.renderer.render(scene, camera);
      return {
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        usedPostPipeline: false,
      };
    }

    // 1. Render full 3D scene into Linear HDR MSAA RenderTarget (Three.js automatically skips final ACES/sRGB!)
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(scene, camera);
    const sceneCalls = this.renderer.info.render.calls;
    const sceneTris = this.renderer.info.render.triangles;

    // 2. Selective HDR Bright Extract (1/2 res, Karis firefly suppression)
    this.uDiagActive.value = 0.0;
    this.extractMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.extractMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.bloomExtractRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 3. Dual-Kawase Downsample (1/4 res)
    this.downMat.uniforms.tInput.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.downMat;
    this.renderer.setRenderTarget(this.bloomDownRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 4. Dual-Kawase Tent Upsample (1/2 res wide optical bloom + detail)
    this.upMat.uniforms.tInput.value = this.bloomDownRT!.texture;
    this.upMat.uniforms.tDetail.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.upMat;
    this.renderer.setRenderTarget(this.bloomUpRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 5. 35mm Master Filmic Composite -> Screen (single ACES pass + Halation + Venue LUT + Vignette + Fine Grain!)
    this.compositeMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomUpRT!.texture;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    return {
      drawCalls: sceneCalls,
      triangles: sceneTris,
      usedPostPipeline: true,
    };
  }

  /**
   * TRUE WEBGL2 DUAL-VIEWPORT 3D SPLIT-SCREEN (`split_screen_duel`):
   * Renders TWO independent aspect-corrected 3D cameras into the existing Linear HDR MSAA RenderTarget
   * (`0` extra VRAM!) separated by a crisp 3px dark-walnut gutter, then passes both panes together through
   * the full 35mm Kodak 5219 selective bloom & per-venue ACESFilmic color-grade composite!
   */
  public renderSplitScreen(
    scene: THREE.Scene,
    primaryCam: THREE.PerspectiveCamera,
    secondaryCam: THREE.PerspectiveCamera,
    opts: {
      splitVertical: boolean;
      primaryFrac?: number;
      gutterPx?: number;
      onBeforePrimaryPass?: () => void;
      onAfterPrimaryPass?: () => void;
      onBeforeSecondaryPass?: () => void;
      onAfterSecondaryPass?: () => void;
    },
  ): CinemaRenderStats {
    const splitVertical = opts.splitVertical;
    const primaryFrac = THREE.MathUtils.clamp(opts.primaryFrac ?? (splitVertical ? 0.46 : 0.50), 0.30, 0.70);
    const gutterCss = Math.max(2, Math.round(opts.gutterPx ?? 3));

    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    const fullW = Math.max(64, Math.floor(drawSize.x));
    const fullH = Math.max(64, Math.floor(drawSize.y));
    const pr = Math.max(1, this.renderer.getPixelRatio());
    const gutter = Math.max(2, Math.round(gutterCss * pr));

    // Three.js viewport origin (0,0) is BOTTOM-LEFT:
    // - Vertical split (Portrait): Primary = TOP primaryFrac, Secondary = BOTTOM (1 - primaryFrac)
    // - Horizontal split (Landscape/Desktop): Primary = LEFT primaryFrac, Secondary = RIGHT (1 - primaryFrac)
    let pX = 0, pY = 0, pW = fullW, pH = fullH;
    let sX = 0, sY = 0, sW = fullW, sH = fullH;
    if (splitVertical) {
      const topH = Math.max(32, Math.floor(fullH * primaryFrac) - Math.floor(gutter * 0.5));
      const botH = Math.max(32, fullH - topH - gutter);
      pX = 0; pY = botH + gutter; pW = fullW; pH = topH;
      sX = 0; sY = 0; sW = fullW; sH = botH;
    } else {
      const leftW = Math.max(32, Math.floor(fullW * primaryFrac) - Math.floor(gutter * 0.5));
      const rightW = Math.max(32, fullW - leftW - gutter);
      pX = 0; pY = 0; pW = leftW; pH = fullH;
      sX = leftW + gutter; sY = 0; sW = rightW; sH = fullH;
    }

    primaryCam.aspect = pW / Math.max(1, pH);
    primaryCam.clearViewOffset();
    primaryCam.updateProjectionMatrix();
    secondaryCam.aspect = sW / Math.max(1, sH);
    secondaryCam.clearViewOffset();
    secondaryCam.updateProjectionMatrix();

    const usePost = this.isEnabled() && this.ensureTargets(fullW, fullH);
    const prevAutoClear = this.renderer.autoClear;
    const prevClearColor = new THREE.Color();
    const prevClearAlpha = this.renderer.getClearAlpha();
    this.renderer.getClearColor(prevClearColor);

    let totalCalls = 0;
    let totalTris = 0;
    const rt = usePost ? this.sceneRT : null;
    try {
      if (rt) {
        // Three.js WebGLRenderer.setRenderTarget(rt) restores viewport/scissor from rt.viewport, rt.scissor & rt.scissorTest
        // after every shadow-map pass inside renderer.render()! Drive rt.viewport/rt.scissor directly so shadow passes
        // NEVER wipe out the dual-viewport split-screen panes!
        rt.viewport.set(0, 0, fullW, fullH);
        rt.scissor.set(0, 0, fullW, fullH);
        rt.scissorTest = false;
        this.renderer.setRenderTarget(rt);
        this.renderer.setClearColor(0x0c0907, 1);
        this.renderer.clear(true, true, false);
        this.renderer.autoClear = false;

        // Pane A: Primary Camera (Portrait Top 46% / Wide Left 50%)
        opts.onBeforePrimaryPass?.();
        try {
          rt.viewport.set(pX, pY, pW, pH);
          rt.scissor.set(pX, pY, pW, pH);
          rt.scissorTest = true;
          this.renderer.setRenderTarget(rt);
          this.renderer.clear(true, true, false);
          this.renderer.render(scene, primaryCam);
          totalCalls += this.renderer.info.render.calls;
          totalTris += this.renderer.info.render.triangles;
        } finally {
          opts.onAfterPrimaryPass?.();
        }

        // Pane B: Secondary Camera (Portrait Bottom 54% / Wide Right 50%)
        opts.onBeforeSecondaryPass?.();
        try {
          rt.viewport.set(sX, sY, sW, sH);
          rt.scissor.set(sX, sY, sW, sH);
          rt.scissorTest = true;
          this.renderer.setRenderTarget(rt);
          this.renderer.clear(true, true, false);
          this.renderer.render(scene, secondaryCam);
          totalCalls += this.renderer.info.render.calls;
          totalTris += this.renderer.info.render.triangles;
        } finally {
          opts.onAfterSecondaryPass?.();
        }
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.setScissorTest(false);
        const invPr = 1 / pr;
        this.renderer.setViewport(0, 0, fullW * invPr, fullH * invPr);
        this.renderer.setClearColor(0x0c0907, 1);
        this.renderer.clear(true, true, false);
        this.renderer.autoClear = false;
        this.renderer.setScissorTest(true);

        // Pane A: Primary Camera
        opts.onBeforePrimaryPass?.();
        try {
          this.renderer.setViewport(pX * invPr, pY * invPr, pW * invPr, pH * invPr);
          this.renderer.setScissor(pX * invPr, pY * invPr, pW * invPr, pH * invPr);
          this.renderer.clear(true, true, false);
          this.renderer.render(scene, primaryCam);
          totalCalls += this.renderer.info.render.calls;
          totalTris += this.renderer.info.render.triangles;
        } finally {
          opts.onAfterPrimaryPass?.();
        }

        // Pane B: Secondary Camera
        opts.onBeforeSecondaryPass?.();
        try {
          this.renderer.setViewport(sX * invPr, sY * invPr, sW * invPr, sH * invPr);
          this.renderer.setScissor(sX * invPr, sY * invPr, sW * invPr, sH * invPr);
          this.renderer.clear(true, true, false);
          this.renderer.render(scene, secondaryCam);
          totalCalls += this.renderer.info.render.calls;
          totalTris += this.renderer.info.render.triangles;
        } finally {
          opts.onAfterSecondaryPass?.();
        }
      }
    } finally {
      if (rt) {
        rt.viewport.set(0, 0, fullW, fullH);
        rt.scissor.set(0, 0, fullW, fullH);
        rt.scissorTest = false;
      }
      this.renderer.setScissorTest(false);
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      const cssW = fullW / pr;
      const cssH = fullH / pr;
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, cssW, cssH);
    }

    if (!usePost) {
      return {
        drawCalls: totalCalls,
        triangles: totalTris,
        usedPostPipeline: false,
      };
    }

    // Shared 35mm HDR selective bloom + per-venue ACESFilmic composite over BOTH split-screen panes!
    this.uDiagActive.value = 0.0;
    this.extractMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.extractMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.bloomExtractRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.downMat.uniforms.tInput.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.downMat;
    this.renderer.setRenderTarget(this.bloomDownRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.upMat.uniforms.tInput.value = this.bloomDownRT!.texture;
    this.upMat.uniforms.tDetail.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.upMat;
    this.renderer.setRenderTarget(this.bloomUpRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.compositeMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomUpRT!.texture;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    return {
      drawCalls: totalCalls,
      triangles: totalTris,
      usedPostPipeline: true,
    };
  }

  /**
   * STAGE 4 TRUE WEBGL2 DIAGONAL SPLIT-SCREEN (`splitLayout: 'diagonal'`):
   * Renders Pane A into `sceneRT` and Pane B into lazily-allocated `splitB_RT` at full native `2x/3x DPR` MSAA HDR,
   * shifting each camera's optical center via `setViewOffset` so Pane A & Pane B sit squarely inside their diagonal halves
   * with ZERO squash, ZERO blur, and `0.0px` seam alignment against BroadcastChrome's forged-brass SVG divider beam!
   */
  public renderDiagonalSplitScreen(
    scene: THREE.Scene,
    primaryCam: THREE.PerspectiveCamera,
    secondaryCam: THREE.PerspectiveCamera,
    opts: {
      cutLineNorm: { x0: number; y0: number; x1: number; y1: number };
      primaryCenterNorm: { x: number; y: number };
      secondaryCenterNorm: { x: number; y: number };
      onBeforePrimaryPass?: () => void;
      onAfterPrimaryPass?: () => void;
      onBeforeSecondaryPass?: () => void;
      onAfterSecondaryPass?: () => void;
    },
  ): CinemaRenderStats {
    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    const fullW = Math.max(64, Math.floor(drawSize.x));
    const fullH = Math.max(64, Math.floor(drawSize.y));
    const pr = Math.max(1, this.renderer.getPixelRatio());
    const fullAspect = fullW / Math.max(1, fullH);

    // Fallback gracefully to classic split-screen if HalfFloat HDR post is disabled (e.g. battery tier / WebGL1)
    if (!this.isEnabled() || !this.ensureTargets(fullW, fullH) || !this.ensureDiagonalTarget(fullW, fullH)) {
      return this.renderSplitScreen(scene, primaryCam, secondaryCam, {
        splitVertical: fullAspect < 1.0,
        primaryFrac: 0.48,
        gutterPx: 3,
        onBeforePrimaryPass: opts.onBeforePrimaryPass,
        onAfterPrimaryPass: opts.onAfterPrimaryPass,
        onBeforeSecondaryPass: opts.onBeforeSecondaryPass,
        onAfterSecondaryPass: opts.onAfterSecondaryPass,
      });
    }

    // Shift each camera's optical center smoothly onto its diagonal pane centroid with zero distortion!
    const pOffX = (0.5 - THREE.MathUtils.clamp(opts.primaryCenterNorm.x, 0.1, 0.9)) * fullW;
    const pOffY = (0.5 - THREE.MathUtils.clamp(opts.primaryCenterNorm.y, 0.1, 0.9)) * fullH;
    primaryCam.aspect = fullAspect;
    primaryCam.setViewOffset(fullW, fullH, pOffX, pOffY, fullW, fullH);
    primaryCam.updateProjectionMatrix();

    const sOffX = (0.5 - THREE.MathUtils.clamp(opts.secondaryCenterNorm.x, 0.1, 0.9)) * fullW;
    const sOffY = (0.5 - THREE.MathUtils.clamp(opts.secondaryCenterNorm.y, 0.1, 0.9)) * fullH;
    secondaryCam.aspect = fullAspect;
    secondaryCam.setViewOffset(fullW, fullH, sOffX, sOffY, fullW, fullH);
    secondaryCam.updateProjectionMatrix();

    // Compute exact WebGL bottom-left pixel-space origin & unit normal pointing strictly into Pane A (Top or Left)!
    const p0x = opts.cutLineNorm.x0 * fullW;
    const p0y = (1 - opts.cutLineNorm.y0) * fullH;
    const p1x = opts.cutLineNorm.x1 * fullW;
    const p1y = (1 - opts.cutLineNorm.y1) * fullH;
    const dx = p1x - p0x;
    const dy = p1y - p0y;
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    let nx = -dy / len;
    let ny = dx / len;
    const isHorizontalSlash = Math.abs(opts.cutLineNorm.x1 - opts.cutLineNorm.x0) >= Math.abs(opts.cutLineNorm.y1 - opts.cutLineNorm.y0);
    const refAx = isHorizontalSlash ? 0.5 * fullW : 0.02 * fullW;
    const refAy = isHorizontalSlash ? 0.98 * fullH : 0.5 * fullH;
    if ((refAx - p0x) * nx + (refAy - p0y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const prevAutoClear = this.renderer.autoClear;
    let totalCalls = 0;
    let totalTris = 0;
    const rtA = this.sceneRT!;
    const rtB = this.splitB_RT!;

    try {
      this.renderer.autoClear = true;
      // Pane A (Top / Left) -> sceneRT
      rtA.viewport.set(0, 0, fullW, fullH);
      rtA.scissor.set(0, 0, fullW, fullH);
      rtA.scissorTest = false;
      opts.onBeforePrimaryPass?.();
      try {
        this.renderer.setRenderTarget(rtA);
        this.renderer.render(scene, primaryCam);
        totalCalls += this.renderer.info.render.calls;
        totalTris += this.renderer.info.render.triangles;
      } finally {
        opts.onAfterPrimaryPass?.();
      }

      // Pane B (Bottom / Right) -> splitB_RT
      rtB.viewport.set(0, 0, fullW, fullH);
      rtB.scissor.set(0, 0, fullW, fullH);
      rtB.scissorTest = false;
      opts.onBeforeSecondaryPass?.();
      try {
        this.renderer.setRenderTarget(rtB);
        this.renderer.render(scene, secondaryCam);
        totalCalls += this.renderer.info.render.calls;
        totalTris += this.renderer.info.render.triangles;
      } finally {
        opts.onAfterSecondaryPass?.();
      }
    } finally {
      primaryCam.clearViewOffset();
      secondaryCam.clearViewOffset();
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setScissorTest(false);
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, fullW / pr, fullH / pr);
    }

    // Shared 35mm HDR selective bloom + razor-sharp diagonal anti-aliased ACESFilmic composite!
    this.uDiagActive.value = 1.0;
    this.uFullResPx.value.set(fullW, fullH);
    this.uDiagOriginPx.value.set(p0x, p0y);
    this.uDiagNormalPx.value.set(nx, ny);
    this.uPixelRatio.value = pr;

    this.extractMat.uniforms.tScene.value = rtA.texture;
    this.extractMat.uniforms.tSceneB.value = rtB.texture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.bloomExtractRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.downMat.uniforms.tInput.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.downMat;
    this.renderer.setRenderTarget(this.bloomDownRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.upMat.uniforms.tInput.value = this.bloomDownRT!.texture;
    this.upMat.uniforms.tDetail.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.upMat;
    this.renderer.setRenderTarget(this.bloomUpRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.compositeMat.uniforms.tScene.value = rtA.texture;
    this.compositeMat.uniforms.tSceneB.value = rtB.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomUpRT!.texture;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.uDiagActive.value = 0.0;

    return {
      drawCalls: totalCalls,
      triangles: totalTris,
      usedPostPipeline: true,
    };
  }

  /**
   * Renders the primary camera full-screen plus 1..N normalized WebGL2 scissor overlay feeds
   * (live top-right PiP reaction cam `07` or Dual Straight-On Rival TV Monitors `08`/`09`)
   * inside the shared HDR scene render target (`0` extra VRAM!), then composites once through
   * the 35mm Kodak 5219 selective bloom & per-venue ACESFilmic pass.
   */
  public renderWithOverlayFeeds(
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
    overlayFeeds: ReadonlyArray<{
      camera: THREE.PerspectiveCamera;
      rectNorm: { x: number; y: number; w: number; h: number };
      onBeforePass?: () => void;
      onAfterPass?: () => void;
    }>,
  ): CinemaRenderStats {
    if (overlayFeeds.length === 0) {
      return this.render(scene, mainCam);
    }

    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    const fullW = Math.max(64, Math.floor(drawSize.x));
    const fullH = Math.max(64, Math.floor(drawSize.y));
    const pr = Math.max(1, this.renderer.getPixelRatio());
    const usePost = this.isEnabled() && this.ensureTargets(fullW, fullH);
    const prevAutoClear = this.renderer.autoClear;
    const prevClearColor = new THREE.Color();
    const prevClearAlpha = this.renderer.getClearAlpha();
    this.renderer.getClearColor(prevClearColor);

    let totalCalls = 0;
    let totalTris = 0;
    const rt = usePost ? this.sceneRT : null;
    try {
      if (rt) {
        rt.viewport.set(0, 0, fullW, fullH);
        rt.scissor.set(0, 0, fullW, fullH);
        rt.scissorTest = false;
        this.renderer.setRenderTarget(rt);
        this.renderer.autoClear = true;
        this.renderer.render(scene, mainCam);
        totalCalls += this.renderer.info.render.calls;
        totalTris += this.renderer.info.render.triangles;

        this.renderer.autoClear = false;
        for (const feed of overlayFeeds) {
          const rx = THREE.MathUtils.clamp(feed.rectNorm.x, 0, 0.96);
          const ry = THREE.MathUtils.clamp(feed.rectNorm.y, 0, 0.96);
          const rw = THREE.MathUtils.clamp(feed.rectNorm.w, 0.04, 1 - rx);
          const rh = THREE.MathUtils.clamp(feed.rectNorm.h, 0.04, 1 - ry);
          const glX = Math.floor(rx * fullW);
          const glW = Math.max(16, Math.floor(rw * fullW));
          const glH = Math.max(16, Math.floor(rh * fullH));
          // Convert top-left CSS Y into Three.js bottom-left WebGL scissor Y
          const glY = Math.max(0, fullH - Math.floor((ry + rh) * fullH));
          feed.camera.aspect = glW / Math.max(1, glH);
          feed.camera.clearViewOffset();
          feed.camera.updateProjectionMatrix();

          feed.onBeforePass?.();
          try {
            rt.viewport.set(glX, glY, glW, glH);
            rt.scissor.set(glX, glY, glW, glH);
            rt.scissorTest = true;
            this.renderer.setRenderTarget(rt);
            this.renderer.clear(true, true, false);
            this.renderer.render(scene, feed.camera);
            totalCalls += this.renderer.info.render.calls;
            totalTris += this.renderer.info.render.triangles;
          } finally {
            feed.onAfterPass?.();
          }
        }
      } else {
        const invPr = 1 / pr;
        this.renderer.setRenderTarget(null);
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, fullW * invPr, fullH * invPr);
        this.renderer.autoClear = true;
        this.renderer.render(scene, mainCam);
        totalCalls += this.renderer.info.render.calls;
        totalTris += this.renderer.info.render.triangles;

        this.renderer.autoClear = false;
        this.renderer.setScissorTest(true);
        for (const feed of overlayFeeds) {
          const rx = THREE.MathUtils.clamp(feed.rectNorm.x, 0, 0.96);
          const ry = THREE.MathUtils.clamp(feed.rectNorm.y, 0, 0.96);
          const rw = THREE.MathUtils.clamp(feed.rectNorm.w, 0.04, 1 - rx);
          const rh = THREE.MathUtils.clamp(feed.rectNorm.h, 0.04, 1 - ry);
          const glX = Math.floor(rx * fullW) * invPr;
          const glW = Math.max(16, Math.floor(rw * fullW)) * invPr;
          const glH = Math.max(16, Math.floor(rh * fullH)) * invPr;
          const glY = Math.max(0, fullH - Math.floor((ry + rh) * fullH)) * invPr;
          feed.camera.aspect = glW / Math.max(1, glH);
          feed.camera.clearViewOffset();
          feed.camera.updateProjectionMatrix();

          feed.onBeforePass?.();
          try {
            this.renderer.setViewport(glX, glY, glW, glH);
            this.renderer.setScissor(glX, glY, glW, glH);
            this.renderer.clear(true, true, false);
            this.renderer.render(scene, feed.camera);
            totalCalls += this.renderer.info.render.calls;
            totalTris += this.renderer.info.render.triangles;
          } finally {
            feed.onAfterPass?.();
          }
        }
      }
    } finally {
      if (rt) {
        rt.viewport.set(0, 0, fullW, fullH);
        rt.scissor.set(0, 0, fullW, fullH);
        rt.scissorTest = false;
      }
      this.renderer.setScissorTest(false);
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      const cssW = fullW / pr;
      const cssH = fullH / pr;
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, cssW, cssH);
    }

    if (!usePost) {
      return {
        drawCalls: totalCalls,
        triangles: totalTris,
        usedPostPipeline: false,
      };
    }

    this.uDiagActive.value = 0.0;
    this.extractMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.extractMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.quadMesh.material = this.extractMat;
    this.renderer.setRenderTarget(this.bloomExtractRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.downMat.uniforms.tInput.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.downMat;
    this.renderer.setRenderTarget(this.bloomDownRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.upMat.uniforms.tInput.value = this.bloomDownRT!.texture;
    this.upMat.uniforms.tDetail.value = this.bloomExtractRT!.texture;
    this.quadMesh.material = this.upMat;
    this.renderer.setRenderTarget(this.bloomUpRT);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.compositeMat.uniforms.tScene.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tSceneB.value = this.sceneRT!.texture;
    this.compositeMat.uniforms.tBloom.value = this.bloomUpRT!.texture;
    this.quadMesh.material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    return {
      drawCalls: totalCalls,
      triangles: totalTris,
      usedPostPipeline: true,
    };
  }

  private disposeRenderTargets(): void {
    this.sceneRT?.dispose();
    this.splitB_RT?.dispose();
    this.bloomExtractRT?.dispose();
    this.bloomDownRT?.dispose();
    this.bloomUpRT?.dispose();
    this.sceneRT = null;
    this.splitB_RT = null;
    this.bloomExtractRT = null;
    this.bloomDownRT = null;
    this.bloomUpRT = null;
    this.rtWidth = 0;
    this.rtHeight = 0;
  }

  /** Releases GPU render targets cleanly on WebGL context loss so the next restored frame rebuilds valid FBOs automatically. */
  public handleContextLost(): void {
    this.disposeRenderTargets();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeRenderTargets();
    this.quadGeom.dispose();
    this.extractMat.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.compositeMat.dispose();
  }
}
