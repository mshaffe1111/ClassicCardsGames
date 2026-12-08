import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GameId, MascotId, WorldId } from '../../core/types';
import type { SurfacePbrLibrary } from '../tables/SurfacePbrFactory';

export type LobbyUtilityId = 'worlds' | 'partners' | 'rules_daily' | 'audio';

export type LobbyHitAction =
  | { kind: 'game'; gameId: GameId }
  | { kind: 'box_deal'; gameId: GameId }
  | { kind: 'utility'; utilityId: LobbyUtilityId };

const DEAL_CARD_COUNT = 7;

/**
 * Retired tilted 1px-6px 3D lobby text plaques in favor of upright fine-press bookcloth blades
 * (`StartScreenHub.ts`) rendered directly over the live active 3D venue table.
 * Preserves public contract & lightweight 7-card parabolic deal-burst InstancedMesh.
 */
export class DiegeticLobbyStage {
  private readonly root = new THREE.Group();
  private readonly maxAnisotropy: number;
  private isPortraitLayout = false;

  private dealBurstActive = false;
  private dealBurstElapsedSec = 0;
  private dealBurstDurationSec = 0.65;
  private readonly dealBurstOrigin = new THREE.Vector3(0, 0.06, -0.02);

  private readonly dealCardsMesh: THREE.InstancedMesh;
  private readonly dealCardTex: THREE.CanvasTexture;
  private readonly dummy = new THREE.Object3D();

  constructor(
    parentScene: THREE.Scene,
    _loader: GLTFLoader,
    _pbrLibrary: SurfacePbrLibrary,
    maxAnisotropy = 4,
  ) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'DiegeticLobbyStageRoot';
    this.root.visible = false;
    parentScene.add(this.root);

    this.dealCardTex = this.makeFlyingDealCardTexture();
    const dealGeom = new THREE.BoxGeometry(0.105, 0.0024, 0.148);
    const dealMat = new THREE.MeshStandardMaterial({
      map: this.dealCardTex,
      roughness: 0.55,
      metalness: 0.08,
    });
    this.dealCardsMesh = new THREE.InstancedMesh(dealGeom, dealMat, DEAL_CARD_COUNT);
    this.dealCardsMesh.visible = false;
    this.dealCardsMesh.castShadow = true;
    this.dealCardsMesh.frustumCulled = false;
    this.root.add(this.dealCardsMesh);
  }

  private makeFlyingDealCardTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 360;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#F3E8D0';
      ctx.fillRect(0, 0, 256, 360);
      ctx.fillStyle = '#7C1921';
      ctx.fillRect(16, 16, 224, 328);
      ctx.strokeStyle = '#E6BD64';
      ctx.lineWidth = 6;
      ctx.strokeRect(26, 26, 204, 308);
      ctx.fillStyle = '#F7DBA0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 30px Georgia, serif';
      ctx.fillText('THE CLASSICS', 128, 180);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  public async loadModels(): Promise<void> {
    this.root.visible = false;
  }

  public setContextPreview(_partnerId: MascotId, _worldId: WorldId): void {
    // Live active venue preview is rendered directly by WorldTableStageController + CardInstancedPool
  }

  public applyViewportMode(isPortrait: boolean): void {
    this.isPortraitLayout = isPortrait;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.dealBurstActive = false;
      this.dealCardsMesh.visible = false;
    }
  }

  public setHoveredAction(_action: LobbyHitAction | null): void {}

  public setKeyboardFocusedAction(_action: LobbyHitAction | null): void {}

  public triggerDealOpenAnimation(_gameId: GameId = 'go_fish', durationMs = 380): void {
    this.dealBurstActive = true;
    this.dealBurstElapsedSec = 0;
    this.dealBurstDurationSec = Math.max(0.2, durationMs / 1000);
    this.dealCardsMesh.visible = this.root.visible;
    if (this.root.visible) {
      this.updateDealBurstCards(0.02);
    }
  }

  private updateDealBurstCards(progress01: number): void {
    const p = Math.max(0, Math.min(1, progress01));
    const targets: Array<[number, number, number]> = [
      [-0.28, 0.14, 0.56],
      [-0.14, 0.15, 0.58],
      [0.0, 0.16, 0.60],
      [0.14, 0.15, 0.58],
      [0.28, 0.14, 0.56],
      [-0.22, 0.08, -0.44],
      [0.22, 0.08, -0.44],
    ];
    for (let i = 0; i < DEAL_CARD_COUNT; i += 1) {
      const stagger = i * 0.075;
      const localT = Math.max(0, Math.min(1, (p - stagger) / Math.max(0.25, 1 - stagger)));
      const ease = 1 - Math.pow(1 - localT, 2.4);
      const [tx, ty, tz] = targets[i];
      const x = this.dealBurstOrigin.x + (tx - this.dealBurstOrigin.x) * ease;
      const z = this.dealBurstOrigin.z + (tz - this.dealBurstOrigin.z) * ease;
      const arcLift = Math.sin(ease * Math.PI) * (0.22 + (i % 3) * 0.03);
      const y = this.dealBurstOrigin.y + (ty - this.dealBurstOrigin.y) * ease + arcLift;

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(
        -0.25 * ease,
        (i - 3) * 0.14 * ease + (1 - ease) * Math.PI * 0.85,
        Math.sin(ease * Math.PI) * 0.18 * (i % 2 === 0 ? 1 : -1),
      );
      const sc = localT <= 0.001 ? 0.001 : this.isPortraitLayout ? 0.84 : 1.0;
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.dealCardsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dealCardsMesh.instanceMatrix.needsUpdate = true;
  }

  public getRaycastProxies(): THREE.Object3D[] {
    return [];
  }

  public update(deltaSec: number): void {
    if (!this.root.visible || !this.dealBurstActive) return;
    this.dealBurstElapsedSec += deltaSec;
    const t01 = Math.min(1, this.dealBurstElapsedSec / this.dealBurstDurationSec);
    this.updateDealBurstCards(t01);
  }

  public dispose(): void {
    this.dealCardsMesh.geometry.dispose();
    (this.dealCardsMesh.material as THREE.Material).dispose();
    this.dealCardTex.dispose();
  }
}
