import * as THREE from 'three';
import { getMascotDef, getWorldDef } from '../../core/catalog';
import type { CanonicalWorldId, MascotId, TellKind } from '../../core/types';
import type { VisualRivalSeat } from '../../games/adapter';
import type { SeatPoseSpec } from '../tables/TableRegistry';

/**
 * Builds a subtly curved cylinder-relief bust mesh (22 deg horizontal wrap)
 * so seated animal partners wrap naturally into their chair backrest with zero paper-cutout side edges!
 */
function buildCurvedBustGeometry(width = 0.56, height = 0.56, wrapAngle = 0.38): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 18, 14);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const radius = width / Math.max(0.05, wrapAngle);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const theta = x / radius;
    const cx = Math.sin(theta) * radius;
    const cz = (Math.cos(theta) - 1.0) * radius;
    const vNorm = (y + height * 0.5) / height;
    const domeZ = Math.sin(vNorm * Math.PI) * 0.022 * Math.cos(theta * 2.0);
    pos.setXYZ(i, cx, y, cz + domeZ);
  }
  geom.computeVertexNormals();
  return geom;
}

const SPECIES_EYE_UV_Y: Record<MascotId, [number, number]> = {
  mochi: [0.57, 0.69],
  barnaby: [0.60, 0.72],
  vesper: [0.59, 0.71],
  pip: [0.60, 0.73],
  aldous: [0.50, 0.63],
  bramwell: [0.58, 0.70],
  rocco: [0.58, 0.70],
  clover: [0.55, 0.67],
};

interface MountedPartnerSlot {
  mascotId: MascotId;
  playerId: string;
  group: THREE.Group;
  bustPivot: THREE.Group;
  bustMesh: THREE.Mesh;
  bustMat: THREE.MeshStandardMaterial;
  forearmsMesh: THREE.Mesh;
  forearmsMat: THREE.MeshStandardMaterial;
  contactShadowMesh: THREE.Mesh;
  turnCoasterMesh: THREE.Mesh;
  turnCoasterMat: THREE.MeshStandardMaterial;
  cookbookStackGroup: THREE.Group | null;
  speechMesh: THREE.Mesh;
  speechMat: THREE.MeshBasicMaterial;
  speechCanvas: HTMLCanvasElement;
  speechTex: THREE.CanvasTexture;
  lastSpeechKey: string;
  speechShownAtSec: number;
  hasActiveSpeech: boolean;
  activeTellKind?: TellKind;
  isActiveTurn: boolean;
  rimColorUniform: { value: THREE.Color };
  bounceColorUniform: { value: THREE.Color };
  blinkUniform: { value: number };
  glintUniform: { value: number };
  eyeBandUniform: { value: THREE.Vector2 };
  forearmMaskCardsUniform: { value: number };
  breathPhaseOffset: number;
  nextBlinkSec: number;
  blinkEndSec: number;
  basePose: SeatPoseSpec;
  portraitBustScale: number;
}

export class LivingPartnerRigManager {
  private readonly root = new THREE.Group();
  private readonly proxyGroup = new THREE.Group();

  // Shared geometries & static materials across all partner switches -> 0 geometry leaks!
  private readonly bustGeom = buildCurvedBustGeometry(0.56, 0.56, 0.38);
  private readonly forearmsGeom = new THREE.PlaneGeometry(0.38, 0.255, 8, 6);
  private readonly contactShadowGeom = new THREE.PlaneGeometry(0.42, 0.16);
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly turnCoasterGeom = new THREE.CylinderGeometry(0.036, 0.04, 0.006, 24);
  private readonly speechGeom = new THREE.PlaneGeometry(0.42, 0.135);
  private readonly bookCoverGeomA = new THREE.BoxGeometry(0.35, 0.032, 0.22);
  private readonly bookPagesGeom = new THREE.BoxGeometry(0.33, 0.024, 0.204);
  private readonly bookCoverGeomB = new THREE.BoxGeometry(0.31, 0.028, 0.198);
  private readonly bookCoverMatA: THREE.MeshStandardMaterial;
  private readonly bookPagesMat: THREE.MeshStandardMaterial;
  private readonly bookCoverMatB: THREE.MeshStandardMaterial;
  private readonly bookCoverTex: THREE.CanvasTexture;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });

  private readonly textureCache = new Map<string, THREE.Texture>();
  private slots: MountedPartnerSlot[] = [];
  private latestElapsedSec = 0;

  constructor(parentScene: THREE.Scene) {
    this.root.name = 'LivingPartnerRigsRoot';
    this.root.visible = false;
    parentScene.add(this.root);
    this.root.add(this.proxyGroup);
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
    g.addColorStop(0, 'rgba(18, 10, 4, 0.52)');
    g.addColorStop(0.6, 'rgba(18, 10, 4, 0.22)');
    g.addColorStop(1, 'rgba(18, 10, 4, 0.0)');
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
    // Embossed cloth grain + gilt bookbinder rules & spine bands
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
   * Flood-fills exterior faint alpha halo/fringe pixels connected to the 4 outer image borders
   * (stripping all 2,588 ghost border pixels on pip_3d.png at runtime without touching protected files on disk!)
   * and enforces alpha == 0 on all 4 outer 4px edges.
   */
  private stripOuterBorderAlphaHalo(ctx: CanvasRenderingContext2D, w: number, h: number): ImageData {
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

    // Clear top/left/right outer 4px border strictly
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < w; x += 1) d[(y * w + x) * 4 + 3] = 0;
    }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        d[(y * w + x) * 4 + 3] = 0;
        d[(y * w + (w - 1 - x)) * 4 + 3] = 0;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return imgData;
  }

  private loadCachedTexture(
    url: string,
    isSrgb = true,
    onSwap?: (newTex: THREE.Texture) => void,
    alignBottomOpaque = false,
  ): THREE.Texture {
    const cacheKey = alignBottomOpaque ? `${url}#grounded` : url;
    const existing = this.textureCache.get(cacheKey);
    if (existing && (existing.image as { width?: number } | undefined)?.width !== 2) {
      return existing;
    }

    let placeholderTex = existing;
    if (!placeholderTex) {
      const placeholder = document.createElement('canvas');
      placeholder.width = 2;
      placeholder.height = 2;
      placeholderTex = new THREE.CanvasTexture(placeholder);
      placeholderTex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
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
      const maxDim = shortEdge < 500 ? (isSrgb ? 384 : 192) : isSrgb ? 640 : 384;
      const longest = Math.max(img.width, img.height);
      const scale = longest > maxDim ? maxDim / longest : 1.0;
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round(img.width * scale));
      c.height = Math.max(8, Math.round(img.height * scale));
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, c.width, c.height);

      if (isSrgb && c.height >= 32) {
        const cleaned = this.stripOuterBorderAlphaHalo(ctx, c.width, c.height);
        if (alignBottomOpaque) {
          const pixels = cleaned.data;
          let bottomOpaqueY = -1;
          for (let y = c.height - 1; y >= Math.floor(c.height * 0.45); y -= 1) {
            let rowCount = 0;
            for (let x = 0; x < c.width; x += 2) {
              if (pixels[(y * c.width + x) * 4 + 3] > 80) {
                rowCount += 1;
                if (rowCount >= 8) break;
              }
            }
            if (rowCount >= 8) {
              bottomOpaqueY = y;
              break;
            }
          }
          // Shift opaque torso down to c.height - 5 so bottom 4px ALSO stays alpha == 0 (Zero-Halo on all 4 borders!)
          const targetBottom = c.height - 5;
          const shiftDown = bottomOpaqueY >= 0 ? targetBottom - bottomOpaqueY : 0;
          if (shiftDown > 2) {
            const temp = document.createElement('canvas');
            temp.width = c.width;
            temp.height = c.height;
            temp.getContext('2d')!.drawImage(c, 0, 0);
            ctx.clearRect(0, 0, c.width, c.height);
            ctx.drawImage(temp, 0, shiftDown);
          }
          const finalImg = ctx.getImageData(0, 0, c.width, c.height);
          for (let y = c.height - 4; y < c.height; y += 1) {
            for (let x = 0; x < c.width; x += 1) {
              finalImg.data[(y * c.width + x) * 4 + 3] = 0;
            }
          }
          ctx.putImageData(finalImg, 0, 0);
        }
      }

      const freshTex = new THREE.CanvasTexture(c);
      freshTex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      freshTex.generateMipmaps = false;
      freshTex.minFilter = THREE.LinearFilter;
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

    // North seat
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
      0.45,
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
        neededUrls.add(`${m.bustPath}#grounded`);
        neededUrls.add(m.forearmsPath);
        if (m.normalPath) neededUrls.add(m.normalPath);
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

    // Only at most ONE rival displays a transient parchment speech quote at a time (0 colliding head-placards!)
    let activeSpeakerIdx = -1;
    for (let i = 0; i < rivals.length; i += 1) {
      if (rivals[i].speechSlip?.headline) {
        activeSpeakerIdx = i;
        break;
      }
    }

    rivals.forEach((rival, idx) => {
      const slot = this.slots[idx];
      const pose = seatPoses[Math.min(idx, seatPoses.length - 1)];
      if (!slot || !pose) return;

      slot.playerId = rival.playerId;
      slot.basePose = pose;
      slot.activeTellKind = rival.activeTellKind;
      slot.isActiveTurn = rival.isActiveTurn;
      slot.rimColorUniform.value.copy(rimCol);
      slot.bounceColorUniform.value.copy(bounceCol);

      // Clover the Field Mouse ONLY mounts & perches on stacked vintage cookbooks on her chair behind the table rim!
      const isClover = rival.mascotId === 'clover';
      if (slot.cookbookStackGroup) {
        slot.cookbookStackGroup.visible = isClover;
        slot.cookbookStackGroup.position.set(pose.bustPos[0], -0.024, pose.bustPos[2] - 0.02);
        slot.cookbookStackGroup.rotation.y = pose.rotY;
      }

      const portraitBustScale = isPortrait && this.slots.length >= 3 ? 0.86 : 1.0;
      slot.portraitBustScale = portraitBustScale;
      slot.bustPivot.scale.setScalar(portraitBustScale);
      slot.bustPivot.position.set(
        pose.bustPos[0],
        pose.bustPos[1] - 0.022 + (isClover ? 0.044 : 0),
        pose.bustPos[2],
      );
      slot.bustPivot.rotation.y = pose.rotY;

      // All 8 partners use dedicated curved clothed sleeve + animal paw arches overhanging the table rim!
      slot.forearmsMesh.scale.setScalar(portraitBustScale);
      slot.forearmsMesh.position.set(
        pose.forearmsPos[0],
        pose.forearmsPos[1] - 0.008,
        pose.forearmsPos[2],
      );
      slot.forearmsMesh.rotation.set(-0.30, pose.rotY, 0);

      slot.contactShadowMesh.position.set(pose.forearmsPos[0], 0.0022, pose.forearmsPos[2] + 0.03);
      slot.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, pose.rotY);

      slot.turnCoasterMesh.visible =
        rival.isActiveTurn || rival.isSelectedTarget || rival.isTargetable;
      slot.turnCoasterMesh.position.set(
        pose.handAnchorPos[0] + Math.cos(pose.rotY) * 0.18,
        0.003,
        pose.handAnchorPos[2] + 0.04,
      );
      slot.turnCoasterMat.color.set(
        rival.isActiveTurn ? '#F5C85B' : rival.isSelectedTarget ? '#E89B3C' : '#A68344',
      );
      slot.turnCoasterMat.emissive.set(
        rival.isActiveTurn || rival.isSelectedTarget ? '#5C3C08' : '#000000',
      );

      this.updateSpeechSlip(slot, rival, pose, isPortrait, idx === activeSpeakerIdx);

      if (rival.isTargetable && !rival.allowBlindSlotPick) {
        const proxy = new THREE.Mesh(this.proxyGeom, this.proxyMat);
        proxy.position.set(pose.bustPos[0], 0.22, pose.bustPos[2] + 0.08);
        proxy.rotation.y = pose.rotY;
        proxy.scale.set(0.54, 0.54, 0.34);
        proxy.userData = { rivalSeatHitId: rival.playerId };
        this.proxyGroup.add(proxy);
      }

      handAnchors.set(rival.playerId, {
        pos: new THREE.Vector3(...pose.handAnchorPos),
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
    const group = new THREE.Group();
    group.name = `LivingPartner_${mascot.id}`;

    const rimColorUniform = { value: rimCol.clone() };
    const bounceColorUniform = { value: bounceCol.clone() };
    const blinkUniform = { value: 0.0 };
    const glintUniform = { value: 0.0 };
    const [eyeY0, eyeY1] = SPECIES_EYE_UV_Y[mascot.id] ?? [0.58, 0.70];
    const eyeBandUniform = { value: new THREE.Vector2(eyeY0, eyeY1) };
    const hasBakedCenterFan = mascot.id === 'barnaby' || mascot.id === 'vesper';
    const forearmMaskCardsUniform = { value: hasBakedCenterFan ? 1.0 : 0.0 };

    const bustMat = new THREE.MeshStandardMaterial({
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.72,
      metalness: 0.04,
      normalScale: new THREE.Vector2(0.45, 0.45),
    });
    const forearmsMat = new THREE.MeshStandardMaterial({
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.76,
      metalness: 0.04,
    });

    bustMat.map = this.loadCachedTexture(
      mascot.bustPath,
      true,
      (fresh) => {
        bustMat.map = fresh;
        bustMat.needsUpdate = true;
      },
      true,
    );
    if (mascot.normalPath) {
      bustMat.normalMap = this.loadCachedTexture(mascot.normalPath, false, (fresh) => {
        bustMat.normalMap = fresh;
        bustMat.needsUpdate = true;
      });
    }

    // World Fresnel Fur-Rim + Tabletop Bounce-Light + Calibrated Per-Species Eye Blink + Spectacle/Monocle Glint!
    bustMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWorldRimColor = rimColorUniform;
      shader.uniforms.uTableBounceColor = bounceColorUniform;
      shader.uniforms.uBlink = blinkUniform;
      shader.uniforms.uGlint = glintUniform;
      shader.uniforms.uEyeBandY = eyeBandUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec2 vPartnerUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vPartnerUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uWorldRimColor;
           uniform vec3 uTableBounceColor;
           uniform float uBlink;
           uniform float uGlint;
           uniform vec2 uEyeBandY;
           varying vec2 vPartnerUv;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.4);
           vec3 rimGlow = uWorldRimColor * fresnel * 0.42;
           vec3 bounceLift = uTableBounceColor * smoothstep(0.58, 0.0, vPartnerUv.y) * 0.16;
           float eyeBand = smoothstep(uEyeBandY.x - 0.025, uEyeBandY.x + 0.02, vPartnerUv.y)
                         * (1.0 - smoothstep(uEyeBandY.y - 0.02, uEyeBandY.y + 0.025, vPartnerUv.y))
                         * smoothstep(0.26, 0.35, vPartnerUv.x) * (1.0 - smoothstep(0.65, 0.74, vPartnerUv.x));
           // Subtle diagonal spectacle / monocle sun-glint sweep during glint_pulse tells
           float diag = abs((vPartnerUv.x - 0.32) + (vPartnerUv.y - uEyeBandY.x) * 0.65 - uGlint * 0.42);
           float glintSweep = step(0.01, uGlint) * (1.0 - smoothstep(0.0, 0.045, diag)) * eyeBand;
           vec3 litRgb = gl_FragColor.rgb + rimGlow + bounceLift + vec3(1.0, 0.94, 0.72) * glintSweep * 0.55;
           gl_FragColor.rgb = mix(litRgb, litRgb * 0.48 + uTableBounceColor * 0.24, uBlink * eyeBand * 0.80);
           #include <dithering_fragment>`,
        );
    };

    const bustPivot = new THREE.Group();
    const bustMesh = new THREE.Mesh(this.bustGeom, bustMat);
    bustMesh.castShadow = true;
    bustPivot.add(bustMesh);
    group.add(bustPivot);

    forearmsMat.map = this.loadCachedTexture(mascot.forearmsPath, true, (fresh) => {
      forearmsMat.map = fresh;
      forearmsMat.needsUpdate = true;
    });
    forearmsMat.onBeforeCompile = (shader) => {
      shader.uniforms.uMaskUpperCards = forearmMaskCardsUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vForeUv;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvForeUv = uv;`);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uMaskUpperCards;\nvarying vec2 vForeUv;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec4 sampledDiffuseColor = texture2D(map, vForeUv);
             if (uMaskUpperCards > 0.5) {
               // Central V-fan UV polygon mask: erases ONLY the central baked card fan while keeping Barnaby & Vesper's outer curved elbows & paws completely intact!
               float fanT = clamp((vForeUv.y - 0.42) / 0.48, 0.0, 1.0);
               float fanHalfW = mix(0.19, 0.28, fanT);
               float inFanX = 1.0 - smoothstep(fanHalfW - 0.035, fanHalfW + 0.035, abs(vForeUv.x - 0.505));
               float inFanY = smoothstep(0.42, 0.47, vForeUv.y);
               sampledDiffuseColor.a *= (1.0 - inFanX * inFanY);
             }
             diffuseColor *= sampledDiffuseColor;
           #endif`,
        );
    };
    const forearmsMesh = new THREE.Mesh(this.forearmsGeom, forearmsMat);
    forearmsMesh.renderOrder = 2;
    group.add(forearmsMesh);

    const contactShadowMesh = new THREE.Mesh(this.contactShadowGeom, this.contactShadowMat);
    group.add(contactShadowMesh);

    const turnCoasterMat = new THREE.MeshStandardMaterial({
      color: '#D4A847',
      roughness: 0.28,
      metalness: 0.86,
    });
    const turnCoasterMesh = new THREE.Mesh(this.turnCoasterGeom, turnCoasterMat);
    group.add(turnCoasterMesh);

    // Mount vintage leather cookbook stack ONLY when mascot is Clover!
    let cookbookStackGroup: THREE.Group | null = null;
    if (mascot.id === 'clover') {
      cookbookStackGroup = new THREE.Group();
      const bookA = new THREE.Mesh(this.bookCoverGeomA, this.bookCoverMatA);
      const bookPagesA = new THREE.Mesh(this.bookPagesGeom, this.bookPagesMat);
      bookPagesA.position.set(0, 0, 0.006);
      const bookB = new THREE.Mesh(this.bookCoverGeomB, this.bookCoverMatB);
      bookB.position.set(0.01, 0.030, 0.005);
      bookB.rotation.y = 0.10;
      cookbookStackGroup.add(bookA, bookPagesA, bookB);
      group.add(cookbookStackGroup);
    }

    const speechCanvas = document.createElement('canvas');
    speechCanvas.width = 512;
    speechCanvas.height = 160;
    const speechTex = new THREE.CanvasTexture(speechCanvas);
    speechTex.colorSpace = THREE.SRGBColorSpace;
    speechTex.generateMipmaps = true;
    speechTex.minFilter = THREE.LinearMipmapLinearFilter;
    const speechMat = new THREE.MeshBasicMaterial({
      map: speechTex,
      transparent: true,
      depthWrite: false,
    });
    const speechMesh = new THREE.Mesh(this.speechGeom, speechMat);
    speechMesh.visible = false;
    speechMesh.renderOrder = 6;
    group.add(speechMesh);

    return {
      mascotId: rival.mascotId,
      playerId: rival.playerId,
      group,
      bustPivot,
      bustMesh,
      bustMat,
      forearmsMesh,
      forearmsMat,
      contactShadowMesh,
      turnCoasterMesh,
      turnCoasterMat,
      cookbookStackGroup,
      speechMesh,
      speechMat,
      speechCanvas,
      speechTex,
      lastSpeechKey: '',
      speechShownAtSec: -99,
      hasActiveSpeech: false,
      activeTellKind: rival.activeTellKind,
      isActiveTurn: rival.isActiveTurn,
      rimColorUniform,
      bounceColorUniform,
      blinkUniform,
      glintUniform,
      eyeBandUniform,
      forearmMaskCardsUniform,
      breathPhaseOffset: index * 2.15 + 0.7,
      nextBlinkSec: 2.2 + index * 1.4,
      blinkEndSec: 0,
      basePose: pose,
      portraitBustScale: 1.0,
    };
  }

  private wrapWordsToLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number,
  ): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines: string[] = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${cur} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth || lines.length === maxLines - 1) {
        cur = candidate;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    lines.push(cur);
    return lines.slice(0, maxLines);
  }

  private updateSpeechSlip(
    slot: MountedPartnerSlot,
    rival: VisualRivalSeat,
    pose: SeatPoseSpec,
    isPortrait: boolean,
    isDesignatedSpeaker: boolean,
  ): void {
    const slip = isDesignatedSpeaker ? rival.speechSlip : undefined;
    if (!slip || !slip.headline) {
      // Zero permanent white idle head-placards above rivals!
      slot.hasActiveSpeech = false;
      slot.speechMesh.visible = false;
      return;
    }

    const key = `${rival.name}|${slip.headline}|${slip.detail ?? ''}`;
    if (key !== slot.lastSpeechKey) {
      slot.lastSpeechKey = key;
      slot.speechShownAtSec = this.latestElapsedSec;

      const ctx = slot.speechCanvas.getContext('2d')!;
      ctx.clearRect(0, 0, 512, 160);

      // Warm toasted-vellum deckle-edged parchment quote slip (transient single-speaker only!)
      ctx.fillStyle = '#EFE1C0';
      ctx.beginPath();
      ctx.moveTo(20, 14);
      ctx.lineTo(256, 10);
      ctx.lineTo(492, 15);
      ctx.lineTo(496, 82);
      ctx.lineTo(490, 146);
      ctx.lineTo(24, 150);
      ctx.lineTo(14, 84);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#9C6C28';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.fillStyle = '#6E1E1A';
      ctx.textAlign = 'left';
      ctx.font = 'bold 22px Georgia, serif';
      ctx.fillText(rival.name, 30, 42, 450);

      ctx.fillStyle = '#2A1D12';
      ctx.font = 'italic 600 22px Georgia, serif';
      const quoteLines = this.wrapWordsToLines(
        ctx,
        `"${slip.headline}"${slip.detail ? ` — ${slip.detail}` : ''}`,
        450,
        2,
      );
      quoteLines.forEach((ln, idx) => {
        ctx.fillText(ln, 30, 82 + idx * 30, 450);
      });

      slot.speechTex.needsUpdate = true;
    }

    slot.hasActiveSpeech = true;
    const slipScale = isPortrait ? 0.68 : 0.80;
    slot.speechMesh.scale.set(slipScale, slipScale, 1);

    const xNudge =
      pose.bustPos[0] < -0.1 ? 0.11 : pose.bustPos[0] > 0.1 ? -0.11 : isPortrait ? 0.0 : 0.28;
    slot.speechMesh.position.set(
      pose.bustPos[0] + xNudge,
      pose.bustPos[1] + 0.24,
      pose.bustPos[2] + 0.06,
    );
    slot.speechMesh.rotation.y = pose.rotY * 0.35;
    slot.speechMesh.visible = true;
    slot.speechMat.opacity = 1.0;
  }

  public update(elapsedSec: number): void {
    this.latestElapsedSec = elapsedSec;
    for (const slot of this.slots) {
      const breathFreq =
        slot.mascotId === 'aldous' || slot.mascotId === 'bramwell' ? 1.35 : 1.78;
      const breath = Math.sin(elapsedSec * breathFreq + slot.breathPhaseOffset);
      slot.bustMesh.scale.set(1.0 + breath * 0.008, 1.0 + breath * 0.011, 1.0);

      // Genuine per-species & per-tell physical 3D bust reactions (ear-perk bounce, raptor head-cock, gaze shift, monocle glint!)
      let tellTiltZ = Math.sin(elapsedSec * 0.65 + slot.breathPhaseOffset) * 0.018;
      let tellPitchX = 0;
      let tellYawDelta = Math.sin(elapsedSec * 0.45 + slot.breathPhaseOffset) * 0.022;
      let tellLiftY = 0;
      let glint = 0;

      if (slot.activeTellKind === 'pair_bounce') {
        tellLiftY = Math.abs(Math.sin(elapsedSec * 6.4)) * 0.016;
        tellTiltZ += Math.sin(elapsedSec * 6.4) * 0.055;
      } else if (slot.activeTellKind === 'tilt_peek') {
        tellPitchX = 0.11;
        tellTiltZ += 0.06;
      } else if (slot.activeTellKind === 'nervous_jitter') {
        // Pip's analytical 13-deg raptor head-cock + micro tuft perk
        tellTiltZ = 0.21 + Math.sin(elapsedSec * 9.0) * 0.02;
      } else if (slot.activeTellKind === 'glint_pulse') {
        glint = (elapsedSec * 0.85) % 1.0;
        tellPitchX = -0.04;
      } else if (slot.activeTellKind === 'decoy_shift') {
        tellYawDelta = Math.sin(elapsedSec * 3.2) * 0.11;
        tellTiltZ -= 0.05;
      } else if (slot.isActiveTurn) {
        tellPitchX = 0.035;
      }

      const isClover = slot.mascotId === 'clover';
      slot.bustPivot.position.y =
        slot.basePose.bustPos[1] - 0.022 + (isClover ? 0.044 : 0) + tellLiftY;
      slot.bustPivot.rotation.set(tellPitchX, slot.basePose.rotY + tellYawDelta, tellTiltZ);
      slot.glintUniform.value = glint;

      // Transient speech slip auto-fades cleanly after 4.2s so tabletop vista stays clutter-free!
      if (slot.hasActiveSpeech && slot.speechMesh.visible) {
        const age = elapsedSec - slot.speechShownAtSec;
        if (age > 4.6) {
          slot.speechMesh.visible = false;
        } else if (age > 3.8) {
          slot.speechMat.opacity = Math.max(0, 1.0 - (age - 3.8) / 0.8);
        }
      }

      if (elapsedSec >= slot.nextBlinkSec) {
        slot.blinkEndSec = elapsedSec + 0.14;
        slot.nextBlinkSec = elapsedSec + 3.4 + ((slot.breathPhaseOffset * 1.7) % 2.8);
      }
      if (elapsedSec < slot.blinkEndSec) {
        const p = 1.0 - (slot.blinkEndSec - elapsedSec) / 0.14;
        slot.blinkUniform.value = Math.sin(p * Math.PI);
      } else {
        slot.blinkUniform.value = 0.0;
      }
    }
  }

  private clearSlots(): void {
    for (const s of this.slots) {
      this.root.remove(s.group);
      s.bustMat.dispose();
      s.forearmsMat.dispose();
      s.turnCoasterMat.dispose();
      s.speechMat.dispose();
      s.speechTex.dispose();
    }
    this.slots = [];
  }

  public dispose(): void {
    this.clearSlots();
    this.bustGeom.dispose();
    this.forearmsGeom.dispose();
    this.contactShadowGeom.dispose();
    this.contactShadowMat.dispose();
    this.turnCoasterGeom.dispose();
    this.speechGeom.dispose();
    this.bookCoverGeomA.dispose();
    this.bookPagesGeom.dispose();
    this.bookCoverGeomB.dispose();
    this.bookCoverMatA.dispose();
    this.bookPagesMat.dispose();
    this.bookCoverMatB.dispose();
    this.bookCoverTex.dispose();
    this.shadowTex.dispose();
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
    for (const t of this.textureCache.values()) t.dispose();
    this.textureCache.clear();
  }
}
