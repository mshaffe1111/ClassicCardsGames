import * as THREE from 'three';
import { getMascotDef, getWorldDef } from '../../core/catalog';
import type { CanonicalWorldId, MascotId, TellKind } from '../../core/types';
import type { PartnerDecisionPosture, VisualRivalSeat } from '../../games/adapter';
import type { SeatPoseSpec } from '../tables/TableRegistry';

/**
 * High-subdivision curved bas-relief bust mesh (56x56 quads, 20-deg natural shoulder wrap).
 * Displaced in 3D Z-relief by each character's dedicated depth map (`*_depth.{png,webp}`)
 * and lit by their normal map (`*_normal.{png,webp}`) + real parlor lights.
 */
function buildSculptedBustGeometry(width = 0.58, height = 0.58, wrapAngle = 0.34): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 56, 56);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const radius = width / Math.max(0.05, wrapAngle);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const theta = x / radius;
    const cx = Math.sin(theta) * radius;
    const cz = (Math.cos(theta) - 1.0) * radius;
    const vNorm = (y + height * 0.5) / height;
    const domeZ = Math.sin(vNorm * Math.PI) * 0.024 * Math.cos(theta * 1.6);
    pos.setXYZ(i, cx, y, cz + domeZ);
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

/**
 * Pixel-calibrated per-character UV eye centers, per-eye iris radii (respecting monocles & spectacles!),
 * 2D brow-fur patch vertical translation offset, and waist grounding offsets verified across all 8 `*_3d.{png,webp}` portraits.
 */
const MASCOT_EYE_RIGS: Readonly<Record<MascotId, MascotEyeRigSpec>> = {
  mochi: {
    leftEye: [0.422, 0.692],
    rightEye: [0.578, 0.692],
    leftRadius: [0.034, 0.033],
    rightRadius: [0.034, 0.033],
    furOffV: 0.042,
    lidShadeMult: 0.95,
    bottomOpaqueV: 0.034,
    groundYOffset: -0.012,
    reliefDepth: 0.064,
  },
  barnaby: {
    leftEye: [0.415, 0.695],
    rightEye: [0.585, 0.695],
    leftRadius: [0.030, 0.029],
    rightRadius: [0.030, 0.029],
    furOffV: 0.024,
    lidShadeMult: 1.18,
    bottomOpaqueV: 0.018,
    groundYOffset: -0.022,
    reliefDepth: 0.068,
  },
  vesper: {
    leftEye: [0.418, 0.610],
    rightEye: [0.578, 0.609],
    leftRadius: [0.036, 0.033],
    // Strictly inside Vesper's gilt monocle wire while translating real 2D red fox fur downward!
    rightRadius: [0.025, 0.027],
    furOffV: 0.088,
    lidShadeMult: 0.46,
    bottomOpaqueV: 0.012,
    groundYOffset: -0.025,
    reliefDepth: 0.068,
  },
  pip: {
    leftEye: [0.397, 0.718],
    rightEye: [0.603, 0.718],
    // Strictly inside Professor Pip's round gilt spectacle lenses!
    leftRadius: [0.041, 0.035],
    rightRadius: [0.041, 0.035],
    furOffV: 0.078,
    lidShadeMult: 0.94,
    bottomOpaqueV: 0.004,
    groundYOffset: -0.028,
    reliefDepth: 0.066,
  },
  aldous: {
    leftEye: [0.365, 0.735],
    rightEye: [0.642, 0.732],
    leftRadius: [0.034, 0.034],
    rightRadius: [0.040, 0.040],
    furOffV: 0.045,
    lidShadeMult: 0.90,
    bottomOpaqueV: 0.010,
    groundYOffset: -0.026,
    reliefDepth: 0.068,
  },
  bramwell: {
    leftEye: [0.418, 0.743],
    rightEye: [0.582, 0.743],
    leftRadius: [0.026, 0.023],
    rightRadius: [0.026, 0.023],
    furOffV: 0.035,
    lidShadeMult: 0.92,
    bottomOpaqueV: 0.036,
    groundYOffset: -0.010,
    reliefDepth: 0.068,
  },
  rocco: {
    leftEye: [0.422, 0.663],
    rightEye: [0.578, 0.665],
    leftRadius: [0.031, 0.029],
    rightRadius: [0.031, 0.029],
    furOffV: 0.023,
    lidShadeMult: 0.84,
    bottomOpaqueV: 0.040,
    groundYOffset: -0.008,
    reliefDepth: 0.066,
  },
  clover: {
    leftEye: [0.395, 0.658],
    rightEye: [0.604, 0.658],
    leftRadius: [0.040, 0.042],
    rightRadius: [0.040, 0.042],
    furOffV: 0.056,
    lidShadeMult: 0.92,
    bottomOpaqueV: 0.062,
    groundYOffset: -0.004,
    reliefDepth: 0.060,
  },
};

interface MountedPartnerSlot {
  mascotId: MascotId;
  playerId: string;
  group: THREE.Group;
  bustPivot: THREE.Group;
  bustMesh: THREE.Mesh;
  bustMat: THREE.MeshStandardMaterial;
  contactShadowMesh: THREE.Mesh;
  turnCoasterMesh: THREE.Mesh;
  turnCoasterMat: THREE.MeshStandardMaterial;
  cookbookStackGroup: THREE.Group | null;
  activeTellKind?: TellKind;
  decisionPosture: PartnerDecisionPosture;
  isDeliberatingHeavy: boolean;
  isActiveTurn: boolean;
  hasActiveSpeech: boolean;
  rimColorUniform: { value: THREE.Color };
  bounceColorUniform: { value: THREE.Color };
  depthMapUniform: { value: THREE.Texture };
  reliefDepthUniform: { value: number };
  blinkUniform: { value: number };
  squintUniform: { value: number };
  glintUniform: { value: number };
  gazeNormUniform: { value: THREE.Vector2 };
  leftEyeUniform: { value: THREE.Vector4 };
  rightEyeUniform: { value: THREE.Vector4 };
  lidSampleUniform: { value: THREE.Vector4 };
  bottomFeatherUniform: { value: number };
  // Smoothed physical pose state
  curPitchX: number;
  curYawDelta: number;
  curRollZ: number;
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

  // Shared high-relief sculpted geometry & static materials across all partner switches -> 0 geometry leaks!
  private readonly bustGeom = buildSculptedBustGeometry(0.58, 0.58, 0.46);
  private readonly contactShadowGeom = new THREE.PlaneGeometry(0.54, 0.22);
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly turnCoasterGeom = new THREE.CylinderGeometry(0.036, 0.04, 0.006, 24);
  private readonly bookCoverGeomA = new THREE.BoxGeometry(0.45, 0.038, 0.25);
  private readonly bookPagesGeom = new THREE.BoxGeometry(0.43, 0.030, 0.234);
  private readonly bookCoverGeomB = new THREE.BoxGeometry(0.41, 0.034, 0.225);
  private readonly bookCoverMatA: THREE.MeshStandardMaterial;
  private readonly bookPagesMat: THREE.MeshStandardMaterial;
  private readonly bookCoverMatB: THREE.MeshStandardMaterial;
  private readonly bookCoverTex: THREE.CanvasTexture;
  private readonly shadowTex: THREE.CanvasTexture;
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

    this.shadowTex = this.makeSoftOvalShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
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

  private makeSoftOvalShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(14, 8, 3, 0.58)');
    g.addColorStop(0.58, 'rgba(14, 8, 3, 0.24)');
    g.addColorStop(1, 'rgba(14, 8, 3, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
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
      const maxDim =
        kind === 'diffuse'
          ? shortEdge < 500
            ? 640
            : 768
          : kind === 'normal'
            ? shortEdge < 500
              ? 256
              : 512
            : 256;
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

      if (kind === 'diffuse' && c.height >= 32) {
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
    if (opts.posture !== undefined) slot.decisionPosture = opts.posture;
  }

  private resolveCompassHandAnchor(
    rival: VisualRivalSeat,
    fallbackPose: SeatPoseSpec | undefined,
    worldId: CanonicalWorldId,
    isPortrait: boolean,
  ): { pos: THREE.Vector3; rotY: number } {
    const compass = rival.seatCompass ?? rival.compass ?? 'north';
    const northZ =
      worldId === 'aquarium_slate'
        ? -0.52
        : worldId === 'conservatory_hearth'
          ? -0.48
          : worldId === 'pullman_express'
            ? -0.39
            : -0.43;

    if (compass === 'west') {
      if (isPortrait) {
        return rival.allowBlindSlotPick
          ? { pos: new THREE.Vector3(-0.125, 0.018, -0.31), rotY: 0.18 }
          : { pos: new THREE.Vector3(-0.26, 0.015, -0.31), rotY: 0.48 };
      }
      return { pos: new THREE.Vector3(-0.49, 0.015, -0.25), rotY: 0.68 };
    }

    if (compass === 'east') {
      if (isPortrait) {
        return rival.allowBlindSlotPick
          ? { pos: new THREE.Vector3(0.125, 0.018, -0.31), rotY: -0.18 }
          : { pos: new THREE.Vector3(0.26, 0.015, -0.31), rotY: -0.48 };
      }
      return { pos: new THREE.Vector3(0.49, 0.015, -0.25), rotY: -0.68 };
    }

    const baseY = fallbackPose?.handAnchorPos[1] ?? 0.015;
    return {
      pos: new THREE.Vector3(0, baseY, northZ),
      rotY: 0,
    };
  }

  public getRaycastProxies(): THREE.Object3D[] {
    return this.root.visible ? this.proxyGroup.children : [];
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
        neededUrls.add(`${m.bustPath}#diffuse`);
        if (m.normalPath) neededUrls.add(`${m.normalPath}#normal`);
        if (m.depthPath) neededUrls.add(`${m.depthPath}#depth`);
      });
      for (const [url, tex] of this.textureCache.entries()) {
        if (!neededUrls.has(url)) {
          tex.dispose();
          this.textureCache.delete(url);
        }
      }

      rivals.forEach((r, idx) => {
        const pose = seatPoses[Math.min(idx, seatPoses.length - 1)];
        const slot = this.createPartnerSlot(r, pose, idx, rimCol, bounceCol);
        this.slots.push(slot);
        this.root.add(slot.group);
      });
    }

    this.proxyGroup.clear();
    const handAnchors = new Map<string, { pos: THREE.Vector3; rotY: number }>();

    rivals.forEach((rival, idx) => {
      const slot = this.slots[idx];
      const fallbackPose = seatPoses[Math.min(idx, seatPoses.length - 1)];
      if (!slot || !fallbackPose) return;

      // Align seat pose cleanly to explicit compass when 3P/4P seats sit West / North / East
      const compass = rival.seatCompass ?? rival.compass;
      const pose: SeatPoseSpec =
        compass === 'west' && Math.abs(fallbackPose.bustPos[0]) < 0.15
          ? {
              seatPos: [-0.52, 0, -0.84],
              bustPos: [isPortrait ? -0.34 : -0.50, 0.25, -0.60],
              forearmsPos: [isPortrait ? -0.28 : -0.44, 0.072, -0.44],
              handAnchorPos: [isPortrait ? -0.26 : -0.42, 0.015, -0.38],
              rotY: isPortrait ? 0.34 : 0.46,
            }
          : compass === 'east' && Math.abs(fallbackPose.bustPos[0]) < 0.15
            ? {
                seatPos: [0.52, 0, -0.84],
                bustPos: [isPortrait ? 0.34 : 0.50, 0.25, -0.60],
                forearmsPos: [isPortrait ? 0.28 : 0.44, 0.072, -0.44],
                handAnchorPos: [isPortrait ? 0.26 : 0.42, 0.015, -0.38],
                rotY: isPortrait ? -0.34 : -0.46,
              }
            : fallbackPose;

      const eyeSpec = MASCOT_EYE_RIGS[rival.mascotId];
      slot.playerId = rival.playerId;
      slot.basePose = pose;
      slot.activeTellKind = rival.activeTellKind;
      slot.isActiveTurn = rival.isActiveTurn;
      slot.isDeliberatingHeavy = Boolean(rival.isDeliberatingHeavy);
      slot.hasActiveSpeech = Boolean(rival.speechSlip?.headline);
      slot.decisionPosture =
        rival.decisionPosture ??
        (rival.isActiveTurn
          ? rival.isDeliberatingHeavy
            ? 'thinking_hard'
            : 'scanning_cards'
          : rival.speechSlip?.headline
            ? 'speaking'
            : 'idle');

      slot.rimColorUniform.value.copy(rimCol);
      slot.bounceColorUniform.value.copy(bounceCol);

      const isClover = rival.mascotId === 'clover';
      if (slot.cookbookStackGroup) {
        slot.cookbookStackGroup.visible = isClover;
        slot.cookbookStackGroup.position.set(pose.bustPos[0], 0.018, pose.bustPos[2] + 0.055);
        slot.cookbookStackGroup.rotation.y = pose.rotY;
      }

      const isShortLandscape =
        !isPortrait &&
        typeof window !== 'undefined' &&
        (window.innerHeight || 800) < 500 &&
        (window.innerWidth || 1280) > (window.innerHeight || 800);
      const portraitBustScale =
        isPortrait && this.slots.length >= 3
          ? 0.84
          : isPortrait && this.slots.length === 2
            ? 0.96
            : isShortLandscape
              ? 0.98
              : 1.04;
      const landscapeYOffset = isShortLandscape ? -0.026 : 0;
      slot.portraitBustScale = portraitBustScale;
      slot.landscapeYOffset = landscapeYOffset;
      slot.bustPivot.scale.setScalar(portraitBustScale);
      // Pull characters slightly closer toward the table rail (+0.055m Z) so their sculpted paws rest naturally right behind their 3D card fan!
      slot.bustPivot.position.set(
        pose.bustPos[0],
        pose.bustPos[1] + eyeSpec.groundYOffset + landscapeYOffset,
        pose.bustPos[2] + 0.055,
      );
      slot.bustPivot.rotation.y = pose.rotY;

      slot.contactShadowMesh.position.set(
        pose.bustPos[0] * 0.92,
        0.0024,
        pose.bustPos[2] + 0.13,
      );
      slot.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, pose.rotY);

      slot.turnCoasterMesh.visible =
        rival.isActiveTurn || rival.isSelectedTarget || rival.isTargetable;
      slot.turnCoasterMesh.position.set(
        pose.handAnchorPos[0] + Math.cos(pose.rotY) * 0.19,
        0.0032,
        pose.handAnchorPos[2] + 0.045,
      );
      slot.turnCoasterMat.color.set(
        rival.isActiveTurn ? '#F5C85B' : rival.isSelectedTarget ? '#E89B3C' : '#A68344',
      );
      slot.turnCoasterMat.emissive.set(
        rival.isActiveTurn || rival.isSelectedTarget ? '#5C3C08' : '#000000',
      );

      // Generous 3D click/tap hit proxy on targetable seated characters (e.g. Go Fish direct opponent targeting!)
      if (rival.isTargetable && !rival.allowBlindSlotPick) {
        const proxy = new THREE.Mesh(this.proxyGeom, this.proxyMat);
        proxy.position.set(pose.bustPos[0], 0.25, pose.bustPos[2] + 0.08);
        proxy.rotation.y = pose.rotY;
        proxy.scale.set(0.56, 0.58, 0.36);
        proxy.userData = { rivalSeatHitId: rival.playerId };
        this.proxyGroup.add(proxy);
      }

      handAnchors.set(rival.playerId, {
        pos: new THREE.Vector3(
          pose.handAnchorPos[0],
          pose.handAnchorPos[1],
          pose.handAnchorPos[2] + 0.02,
        ),
        rotY: pose.rotY,
      });
    });

    return handAnchors;
  }

  private createPartnerSlot(
    rival: VisualRivalSeat,
    pose: SeatPoseSpec,
    index: number,
    rimCol: THREE.Color,
    bounceCol: THREE.Color,
  ): MountedPartnerSlot {
    const mascot = getMascotDef(rival.mascotId);
    const eyeSpec = MASCOT_EYE_RIGS[mascot.id];
    const group = new THREE.Group();
    group.name = `LivingPartner_${mascot.id}`;

    const rimColorUniform = { value: rimCol.clone() };
    const bounceColorUniform = { value: bounceCol.clone() };
    const depthMapUniform = { value: this.neutralDepthTex as THREE.Texture };
    const reliefDepthUniform = { value: eyeSpec.reliefDepth };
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
      roughness: 0.68,
      metalness: 0.04,
      normalScale: new THREE.Vector2(0.58, 0.58),
    });

    bustMat.map = this.loadCachedTexture(mascot.bustPath, 'diffuse', (fresh) => {
      bustMat.map = fresh;
      bustMat.needsUpdate = true;
    });
    if (mascot.normalPath) {
      bustMat.normalMap = this.loadCachedTexture(mascot.normalPath, 'normal', (fresh) => {
        bustMat.normalMap = fresh;
        bustMat.needsUpdate = true;
      });
    }
    if (mascot.depthPath) {
      depthMapUniform.value = this.loadCachedTexture(mascot.depthPath, 'depth', (fresh) => {
        depthMapUniform.value = fresh;
      });
    }

    // 2.5D Depth-Sculpted Relief + Anatomical Fur Eyelid Blink/Squint + Proportional Pupil Gaze-Tracking + Parlor Rim/Bounce!
    bustMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWorldRimColor = rimColorUniform;
      shader.uniforms.uTableBounceColor = bounceColorUniform;
      shader.uniforms.uDepthMap = depthMapUniform;
      shader.uniforms.uReliefDepth = reliefDepthUniform;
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
           varying vec2 vPartnerUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vPartnerUv = uv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float reliefSample = texture2D(uDepthMap, uv).r;
           float edgeTaper = smoothstep(0.015, 0.10, uv.x)
                           * smoothstep(0.985, 0.90, uv.x)
                           * smoothstep(0.015, 0.09, uv.y)
                           * smoothstep(0.985, 0.91, uv.y);
           transformed.z += reliefSample * edgeTaper * uReliefDepth;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uWorldRimColor;
           uniform vec3 uTableBounceColor;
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
                 float pupilWeight = 1.0 - smoothstep(0.30, 0.86, rawR);
                 vec2 gazeUv = uv - gazeNorm * eyeSpec.zw * pupilWeight;
                 vec4 shifted = texture2D(tex, gazeUv);
                 baseCol.rgb = mix(baseCol.rgb, shifted.rgb, pupilWeight * 0.92);
               }

               // 2. True 2D Fur-Patch Eyelid Translation + Curved Pixar Eyelash Crease
               float arch = (1.0 - clamp(d.x * d.x, 0.0, 1.0)) * 0.25;
               float upperClose = clamp(blinkAmt * 1.04 + squintAmt * 0.50, 0.0, 1.04);
               float lidLineY = mix(1.14 + arch, -0.62 - arch * 0.22, upperClose);

               float lowerClose = clamp(blinkAmt * 0.34 + squintAmt * 0.44, 0.0, 0.68);
               float lowerLineY = -1.08 + lowerClose * 0.74;

               float upperCov = smoothstep(lidLineY - 0.14, lidLineY + 0.06, d.y);
               float lowerCov = 1.0 - smoothstep(lowerLineY - 0.06, lowerLineY + 0.14, d.y);
               float socketMask = 1.0 - smoothstep(0.74, 1.08, r);
               float lidMask = clamp(max(upperCov, lowerCov), 0.0, 1.0) * socketMask;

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
             vec4 sampledDiffuseColor = texture2D(map, vPartnerUv);
             evalPartnerEye(vPartnerUv, uLeftEye, uLidSample.x, uLidSample.y, uBlink, uSquint, uGazeNorm, map, sampledDiffuseColor);
             evalPartnerEye(vPartnerUv, uRightEye, uLidSample.x, uLidSample.y, uBlink, uSquint, uGazeNorm, map, sampledDiffuseColor);
             // Soft bottom waist/table-rail blend so lower edge never shows a harsh horizontal cut
             float waistFade = smoothstep(uBottomFeatherV - 0.004, uBottomFeatherV + 0.020, vPartnerUv.y);
             sampledDiffuseColor.a *= waistFade;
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
           vec3 bounceLift = uTableBounceColor * smoothstep(0.56, 0.0, vPartnerUv.y) * 0.18;
           float eyeBandY = 0.5 * (uLeftEye.y + uRightEye.y);
           float eyeBand = smoothstep(eyeBandY - 0.055, eyeBandY - 0.015, vPartnerUv.y)
                         * (1.0 - smoothstep(eyeBandY + 0.015, eyeBandY + 0.055, vPartnerUv.y))
                         * smoothstep(0.28, 0.36, vPartnerUv.x)
                         * (1.0 - smoothstep(0.64, 0.72, vPartnerUv.x));
           float diag = abs((vPartnerUv.x - 0.33) + (vPartnerUv.y - eyeBandY) * 0.65 - uGlint * 0.44);
           float glintSweep = step(0.01, uGlint) * (1.0 - smoothstep(0.0, 0.042, diag)) * eyeBand;
           gl_FragColor.rgb += rimGlow + bounceLift + vec3(1.0, 0.94, 0.74) * glintSweep * 0.52;
           #include <dithering_fragment>`,
        );
    };

    const bustPivot = new THREE.Group();
    const bustMesh = new THREE.Mesh(this.bustGeom, bustMat);
    bustMesh.castShadow = true;
    bustMesh.receiveShadow = true;
    bustPivot.add(bustMesh);
    group.add(bustPivot);

    const contactShadowMesh = new THREE.Mesh(this.contactShadowGeom, this.contactShadowMat);
    group.add(contactShadowMesh);

    const turnCoasterMat = new THREE.MeshStandardMaterial({
      color: '#D4A847',
      roughness: 0.28,
      metalness: 0.86,
    });
    const turnCoasterMesh = new THREE.Mesh(this.turnCoasterGeom, turnCoasterMat);
    group.add(turnCoasterMesh);

    let cookbookStackGroup: THREE.Group | null = null;
    if (mascot.id === 'clover') {
      cookbookStackGroup = new THREE.Group();
      const bookA = new THREE.Mesh(this.bookCoverGeomA, this.bookCoverMatA);
      const bookPagesA = new THREE.Mesh(this.bookPagesGeom, this.bookPagesMat);
      bookPagesA.position.set(0, 0, 0.006);
      const bookB = new THREE.Mesh(this.bookCoverGeomB, this.bookCoverMatB);
      bookB.position.set(0.01, 0.032, 0.005);
      bookB.rotation.y = 0.10;
      cookbookStackGroup.add(bookA, bookPagesA, bookB);
      group.add(cookbookStackGroup);
    }

    return {
      mascotId: rival.mascotId,
      playerId: rival.playerId,
      group,
      bustPivot,
      bustMesh,
      bustMat,
      contactShadowMesh,
      turnCoasterMesh,
      turnCoasterMat,
      cookbookStackGroup,
      activeTellKind: rival.activeTellKind,
      decisionPosture: rival.decisionPosture ?? 'idle',
      isDeliberatingHeavy: Boolean(rival.isDeliberatingHeavy),
      isActiveTurn: rival.isActiveTurn,
      hasActiveSpeech: Boolean(rival.speechSlip?.headline),
      rimColorUniform,
      bounceColorUniform,
      depthMapUniform,
      reliefDepthUniform,
      blinkUniform,
      squintUniform,
      glintUniform,
      gazeNormUniform,
      leftEyeUniform,
      rightEyeUniform,
      lidSampleUniform,
      bottomFeatherUniform,
      curPitchX: 0,
      curYawDelta: 0,
      curRollZ: 0,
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
    if (!this.root.visible || this.slots.length === 0) return;
    const smoothLerp = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, deltaSec)) * 7.8);

    for (const slot of this.slots) {
      const eyeSpec = MASCOT_EYE_RIGS[slot.mascotId];
      const breathFreq =
        slot.mascotId === 'aldous' || slot.mascotId === 'bramwell' ? 1.32 : 1.74;
      const breath = Math.sin(elapsedSec * breathFreq + slot.breathPhaseOffset);
      slot.bustMesh.scale.set(1.0 + breath * 0.008, 1.0 + breath * 0.012, 1.0);

      // Base organic seated micro-motion
      let targetRollZ = Math.sin(elapsedSec * 0.62 + slot.breathPhaseOffset) * 0.014;
      let targetPitchX = Math.cos(elapsedSec * 0.48 + slot.breathPhaseOffset) * 0.010;
      let postureYawMicro = Math.sin(elapsedSec * 0.41 + slot.breathPhaseOffset) * 0.014;
      let targetLiftY = breath * 0.0025;
      let targetLeanZ = 0;
      let targetSquint = 0;
      let targetGazeX = 0;
      let targetGazeY = 0;
      let glint = 0;

      // Camera-locked 2.5D bas-relief presence: align 90% with live camera sightline so turning sideways
      // or sitting at West/East seats NEVER exposes a flat paper-cutout edge or shears the depth-map nose!
      let camSightAzimuth = slot.basePose.rotY;
      if (cameraPos) {
        const dxCam = cameraPos.x - slot.basePose.bustPos[0];
        const dzCam = Math.max(0.55, cameraPos.z - slot.basePose.bustPos[2]);
        camSightAzimuth = Math.atan2(dxCam, dzCam);
      }
      const baseCameraAlignDelta =
        THREE.MathUtils.lerp(slot.basePose.rotY, camSightAzimuth, 0.90) - slot.basePose.rotY;

      // 1. Human Decision & Reaction Posture Choreography
      const posture = slot.decisionPosture;
      if (posture === 'thinking_hard' || posture === 'hesitating') {
        // Multi-beat human deliberation cycle: study cards down-left -> study down-right -> brief glance UP at player/table!
        const cycle = (elapsedSec * 0.62 + slot.breathPhaseOffset) % 3.2;
        const glancingUp = cycle > 2.35 && cycle < 2.95;
        targetPitchX = glancingUp ? 0.02 : 0.135;
        targetRollZ += Math.sin(elapsedSec * 1.15 + slot.breathPhaseOffset) * 0.068;
        targetLeanZ = 0.026;
        targetSquint = glancingUp ? 0.16 : 0.34;
        targetGazeX = glancingUp
          ? 0.0
          : Math.sin(elapsedSec * 2.25 + slot.breathPhaseOffset) * 0.30;
        targetGazeY = glancingUp ? 0.02 : -0.34;
      } else if (posture === 'scanning_cards') {
        targetPitchX = 0.105;
        targetLeanZ = 0.016;
        targetSquint = 0.16;
        targetGazeX = Math.sin(elapsedSec * 2.6 + slot.breathPhaseOffset) * 0.26;
        targetGazeY = -0.30;
      } else if (posture === 'speaking' || posture === 'confident_lean') {
        targetPitchX = -0.028 + Math.sin(elapsedSec * 5.2) * 0.016;
        targetRollZ += Math.cos(elapsedSec * 3.4) * 0.024;
        targetLeanZ = 0.022;
        targetLiftY += 0.005;
        targetGazeX = 0;
        targetGazeY = 0.02;
      } else if (posture === 'surprised_jolt') {
        targetPitchX = -0.055;
        targetLiftY += 0.016;
        targetLeanZ = -0.012;
        targetSquint = 0;
        targetGazeY = 0.04;
      } else if (posture === 'caught_groan') {
        targetPitchX = 0.145;
        targetLiftY -= 0.012;
        targetRollZ -= 0.05;
        targetSquint = 0.28;
        targetGazeY = -0.28;
      } else {
        // Natural human idle attention cycle: alternate between making eye contact, watching center cards, and glancing across seats
        const attentionBeat = (elapsedSec * 0.38 + slot.breathPhaseOffset * 1.3) % 4.0;
        if (attentionBeat < 1.55) {
          // Looking straight across the table at YOU
          targetGazeX = 0;
          targetGazeY = 0.01;
        } else if (attentionBeat < 2.85) {
          // Glancing down at their own card fan / center felt
          targetPitchX += 0.045;
          targetGazeX = Math.sin(elapsedSec * 1.1 + slot.breathPhaseOffset) * 0.14;
          targetGazeY = -0.22;
        } else {
          // Glancing toward another seat across the table
          const lookSide = slot.basePose.bustPos[0] < -0.1 ? 0.24 : slot.basePose.bustPos[0] > 0.1 ? -0.24 : Math.sin(elapsedSec * 0.7) * 0.22;
          targetGazeX = lookSide;
          targetGazeY = -0.06;
          postureYawMicro += lookSide * 0.08;
        }
      }

      // 2. Signature Species Tells layered cleanly over posture
      if (slot.activeTellKind === 'pair_bounce') {
        targetLiftY += Math.abs(Math.sin(elapsedSec * 6.2)) * 0.015;
        targetRollZ += Math.sin(elapsedSec * 6.2) * 0.052;
      } else if (slot.activeTellKind === 'tilt_peek') {
        targetPitchX += 0.075;
        targetRollZ += 0.055;
        targetGazeY = -0.32;
      } else if (slot.activeTellKind === 'nervous_jitter') {
        targetRollZ = 0.18 + Math.sin(elapsedSec * 8.4) * 0.018;
        targetSquint = Math.max(targetSquint, 0.22);
      } else if (slot.activeTellKind === 'glint_pulse') {
        glint = (elapsedSec * 0.85) % 1.0;
        targetPitchX -= 0.025;
      } else if (slot.activeTellKind === 'decoy_shift') {
        postureYawMicro += Math.sin(elapsedSec * 3.0) * 0.055;
        targetRollZ -= 0.045;
        targetGazeX = Math.sin(elapsedSec * 3.0) * 0.26;
      }

      const targetYawDelta =
        baseCameraAlignDelta + THREE.MathUtils.clamp(postureYawMicro, -0.065, 0.065);

      if (slot.forcedGazeOverride) {
        targetGazeX = slot.forcedGazeOverride[0];
        targetGazeY = slot.forcedGazeOverride[1];
      }

      // Smoothly damp every physical degree of freedom
      slot.curPitchX += (targetPitchX - slot.curPitchX) * smoothLerp;
      slot.curYawDelta += (targetYawDelta - slot.curYawDelta) * smoothLerp;
      slot.curRollZ += (targetRollZ - slot.curRollZ) * smoothLerp;
      slot.curLiftY += (targetLiftY - slot.curLiftY) * smoothLerp;
      slot.curLeanZ += (targetLeanZ - slot.curLeanZ) * smoothLerp;
      slot.curSquint += (targetSquint - slot.curSquint) * smoothLerp;
      slot.curGazeX += (targetGazeX - slot.curGazeX) * (1 - Math.exp(-deltaSec * 11.5));
      slot.curGazeY += (targetGazeY - slot.curGazeY) * (1 - Math.exp(-deltaSec * 11.5));

      const liveYaw = slot.basePose.rotY + slot.curYawDelta;
      const offAxisRad = Math.abs(liveYaw - camSightAzimuth);
      slot.reliefDepthUniform.value =
        eyeSpec.reliefDepth * Math.max(0.68, Math.cos(Math.min(0.65, offAxisRad * 2.1)));

      slot.bustPivot.position.set(
        slot.basePose.bustPos[0] + Math.sin(slot.basePose.rotY) * slot.curLeanZ,
        slot.basePose.bustPos[1] + eyeSpec.groundYOffset + slot.landscapeYOffset + slot.curLiftY,
        slot.basePose.bustPos[2] + 0.055 + Math.cos(slot.basePose.rotY) * slot.curLeanZ,
      );
      slot.bustPivot.rotation.set(
        slot.curPitchX,
        liveYaw,
        slot.curRollZ,
      );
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
    this.contactShadowGeom.dispose();
    this.contactShadowMat.dispose();
    this.turnCoasterGeom.dispose();
    this.bookCoverGeomA.dispose();
    this.bookPagesGeom.dispose();
    this.bookCoverGeomB.dispose();
    this.bookCoverMatA.dispose();
    this.bookPagesMat.dispose();
    this.bookCoverMatB.dispose();
    this.bookCoverTex.dispose();
    this.shadowTex.dispose();
    this.neutralDepthTex.dispose();
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
    for (const t of this.textureCache.values()) t.dispose();
    this.textureCache.clear();
  }
}
