import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GAMES_CATALOG, getMascotDef, getWorldDef } from '../../core/catalog';
import type { GameId, MascotId, WorldId } from '../../core/types';
import type { SurfacePbrLibrary } from '../tables/SurfacePbrFactory';

export type LobbyUtilityId = 'worlds' | 'partners' | 'rules_daily' | 'audio';

export type LobbyHitAction =
  | { kind: 'game'; gameId: GameId }
  | { kind: 'box_deal'; gameId: GameId }
  | { kind: 'utility'; utilityId: LobbyUtilityId };

interface VariantBundle {
  model: THREE.Group;
  lidNode: THREE.Object3D | null;
  lidPlateNode: THREE.Object3D | null;
  stationNodes: Map<GameId, THREE.Object3D[]>;
  stationBaseY: Map<THREE.Object3D, number>;
  stationOrigins: Map<GameId, THREE.Vector3>;
  utilityNodes: Map<LobbyUtilityId, THREE.Object3D[]>;
  utilityBaseY: Map<THREE.Object3D, number>;
  utilityFaceMeshes: Map<LobbyUtilityId, THREE.Mesh>;
  proxies: THREE.Group;
}

const OAK_ATLAS_STATION_ORDER: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'old_maid',
  'crazy_eights',
  'hearts',
  'gin_rummy',
];

const DEAL_CARD_COUNT = 7;

export class DiegeticLobbyStage {
  private readonly root = new THREE.Group();
  private readonly loader: GLTFLoader;
  private readonly pbrLibrary: SurfacePbrLibrary;
  private readonly maxAnisotropy: number;
  private oakDesktop: VariantBundle | null = null;
  private hearthPortrait: VariantBundle | null = null;
  private isPortraitLayout = false;

  private hoveredActionKey: string | null = null;
  private keyboardFocusKey: string | null = null;
  private lidOpenProgress = 0;
  private dealBurstActive = false;
  private dealBurstElapsedSec = 0;
  private dealBurstDurationSec = 0.65;
  private dealBurstOrigin = new THREE.Vector3(0, 0.06, -0.02);
  private readonly boxWarmLight: THREE.PointLight;

  // Persistent 1-draw-call InstancedMesh for 650ms parabolic 3D flying deal cards (0 per-deal allocations!)
  private readonly dealCardsMesh: THREE.InstancedMesh;
  private readonly dealCardTex: THREE.CanvasTexture;
  private readonly focusRingMesh: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();

  private readonly proxyGeom = new THREE.BoxGeometry(1, 1, 1);
  private readonly proxyMat = new THREE.MeshBasicMaterial({
    visible: false,
  });
  private readonly generatedTextures: THREE.Texture[] = [];
  private readonly plaqueCache = new Map<string, THREE.CanvasTexture>();

  private activePartnerId: MascotId = 'barnaby';
  private activeWorldId: WorldId = 'park_bench';
  private readonly previewImgCache = new Map<string, HTMLImageElement>();

  private readonly partnersCanvas = document.createElement('canvas');
  private readonly partnersTex: THREE.CanvasTexture;
  private readonly worldsCanvas = document.createElement('canvas');
  private readonly worldsTex: THREE.CanvasTexture;

  constructor(
    parentScene: THREE.Scene,
    loader: GLTFLoader,
    pbrLibrary: SurfacePbrLibrary,
    maxAnisotropy = 4,
  ) {
    this.loader = loader;
    this.pbrLibrary = pbrLibrary;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.root.name = 'DiegeticLobbyStageRoot';
    parentScene.add(this.root);

    this.boxWarmLight = new THREE.PointLight('#FFB958', 0.0, 1.4, 1.6);
    this.boxWarmLight.position.set(0, 0.11, -0.02);
    this.root.add(this.boxWarmLight);

    // Live context-preview textures for Partners & Worlds utility props
    this.partnersCanvas.width = 384;
    this.partnersCanvas.height = 320;
    this.partnersTex = this.configurePlaqueTex(new THREE.CanvasTexture(this.partnersCanvas));

    this.worldsCanvas.width = 384;
    this.worldsCanvas.height = 320;
    this.worldsTex = this.configurePlaqueTex(new THREE.CanvasTexture(this.worldsCanvas));

    // Persistent 7-card 3D flying deal burst mesh (works on both Desktop Oak & Mobile Portrait Tray!)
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

    // Diegetic 3D Brass/Gold Keyboard Focus Ring for sighted Tab navigation
    const ringGeom = new THREE.RingGeometry(0.115, 0.132, 36);
    ringGeom.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#F8D46B',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.focusRingMesh = new THREE.Mesh(ringGeom, ringMat);
    this.focusRingMesh.visible = false;
    this.focusRingMesh.renderOrder = 12;
    this.root.add(this.focusRingMesh);

    this.redrawPartnersPreview();
    this.redrawWorldsPreview();
  }

  private configurePlaqueTex(tex: THREE.CanvasTexture): THREE.CanvasTexture {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    this.generatedTextures.push(tex);
    return tex;
  }

  public async loadModels(): Promise<void> {
    const [oakGltf, trayGltf] = await Promise.all([
      this.loader.loadAsync('./models/lobby_oak_table.glb'),
      this.loader.loadAsync('./models/lobby_hearth_tray.glb'),
    ]);

    this.oakDesktop = this.prepareVariant(oakGltf.scene, 'desktop_oak');
    this.hearthPortrait = this.prepareVariant(trayGltf.scene, 'portrait_tray');

    this.root.add(this.oakDesktop.model, this.oakDesktop.proxies);
    this.root.add(this.hearthPortrait.model, this.hearthPortrait.proxies);
    this.applyViewportMode(this.isPortraitLayout);
  }

  private prepareVariant(model: THREE.Group, tag: 'desktop_oak' | 'portrait_tray'): VariantBundle {
    this.pbrLibrary.decorateGltfMaterials(
      model,
      tag === 'portrait_tray' ? 'pebbled_leather' : 'wood_grain',
    );
    const stationNodes = new Map<GameId, THREE.Object3D[]>();
    const stationBaseY = new Map<THREE.Object3D, number>();
    const stationOrigins = new Map<GameId, THREE.Vector3>();
    const utilityNodes = new Map<LobbyUtilityId, THREE.Object3D[]>();
    const utilityBaseY = new Map<THREE.Object3D, number>();
    const utilityFaceMeshes = new Map<LobbyUtilityId, THREE.Mesh>();
    let lidNode: THREE.Object3D | null = null;
    let lidPlateNode: THREE.Object3D | null = null;

    const pushMapItem = <K>(map: Map<K, THREE.Object3D[]>, key: K, obj: THREE.Object3D) => {
      const arr = map.get(key) ?? [];
      arr.push(obj);
      map.set(key, arr);
    };

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = !/(Face|Label|Plate|Atlas)/i.test(obj.name);
        mesh.receiveShadow = true;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mesh.geometry.attributes.color) {
          mat.vertexColors = true;
        }
      }

      if (obj.name === 'LobbyBoxLid') {
        lidNode = obj;
      }
      if (obj.name === 'LobbyBoxLidPlate') {
        lidPlateNode = obj;
        obj.position.y += 0.0012;
      }
      if (obj.name === 'LobbyBoxLidPlate' || obj.name === 'TrayCrestPlate') {
        this.assignTexture(
          obj,
          this.getOrMakePlaque(`crest:${tag}`, () =>
            this.makeCrestPlaqueTexture(tag === 'portrait_tray'),
          ),
          0.34,
          0.56,
        );
      }
      if (obj.name === 'StationLabelsAtlas') {
        this.assignTexture(
          obj,
          this.getOrMakePlaque('labels_atlas_oak', () => this.makeBrassLabelsAtlasTexture()),
          0.3,
          0.74,
        );
      }

      for (const game of GAMES_CATALOG) {
        if (obj.name === `Station_${game.id}`) {
          pushMapItem(stationNodes, game.id, obj);
          stationBaseY.set(obj, obj.position.y);
        } else if (obj.name === `StationFace_${game.id}`) {
          pushMapItem(stationNodes, game.id, obj);
          stationBaseY.set(obj, obj.position.y);
          const isTuck = tag === 'portrait_tray' && game.id === 'go_fish';
          const includeTitle = tag === 'portrait_tray';
          this.assignTexture(
            obj,
            this.getOrMakePlaque(`face:${tag}:${game.id}`, () =>
              this.makeGameCardFaceTexture(game.id, isTuck, includeTitle),
            ),
            0.56,
            0.12,
          );
        } else if (obj.name === `StationLabel_${game.id}`) {
          this.assignTexture(
            obj,
            this.getOrMakePlaque(`label:${game.id}`, () =>
              this.makeBrassLabelPlaqueTexture(game.title, game.playerCounts),
            ),
            0.3,
            0.72,
          );
        }
      }

      const utils: LobbyUtilityId[] = ['worlds', 'partners', 'rules_daily', 'audio'];
      for (const uid of utils) {
        if (obj.name === `Utility_${uid}`) {
          pushMapItem(utilityNodes, uid, obj);
          utilityBaseY.set(obj, obj.position.y);
        } else if (obj.name === `UtilityFace_${uid}`) {
          pushMapItem(utilityNodes, uid, obj);
          utilityBaseY.set(obj, obj.position.y);
          if ((obj as THREE.Mesh).isMesh) {
            utilityFaceMeshes.set(uid, obj as THREE.Mesh);
          }
          const tex =
            uid === 'partners'
              ? this.partnersTex
              : uid === 'worlds'
                ? this.worldsTex
                : this.getOrMakePlaque(`util:${uid}`, () => this.makeStaticUtilityFaceTexture(uid));
          this.assignTexture(obj, tex, 0.46, 0.22, uid === 'audio');
        }
      }
    });

    const proxies = new THREE.Group();
    model.updateMatrixWorld(true);

    // Central keepsake box proxy on Desktop Oak Table (works whether LobbyBoxBase is separate or merged!)
    if (tag === 'desktop_oak') {
      const boxBase = model.getObjectByName('LobbyBoxBase');
      const p = new THREE.Vector3(0, 0, -0.02);
      if (boxBase) boxBase.getWorldPosition(p);
      const mesh = this.addProxy(proxies, p, [0.33, 0.11, 0.23], {
        kind: 'box_deal',
        gameId: 'go_fish',
      });
      mesh.userData.actionKey = 'game:go_fish';
    }

    for (const [gid, nodes] of stationNodes.entries()) {
      const primary = nodes[0];
      if (!primary) continue;
      const p = new THREE.Vector3();
      primary.getWorldPosition(p);
      stationOrigins.set(gid, p.clone());
      const isHero = tag === 'portrait_tray' && gid === 'go_fish';
      const sz: [number, number, number] = isHero
        ? [0.64, 0.08, 0.24]
        : tag === 'portrait_tray'
          ? [0.22, 0.07, 0.24]
          : [0.23, 0.07, 0.27];
      const mesh = this.addProxy(proxies, p, sz, { kind: 'game', gameId: gid });
      mesh.userData.actionKey = `game:${gid}`;
    }

    for (const [uid, nodes] of utilityNodes.entries()) {
      const primary = nodes[0];
      if (!primary) continue;
      const p = new THREE.Vector3();
      primary.getWorldPosition(p);
      const sz: [number, number, number] =
        tag === 'portrait_tray' ? [0.16, 0.07, 0.16] : [0.20, 0.07, 0.19];
      const mesh = this.addProxy(proxies, p, sz, { kind: 'utility', utilityId: uid });
      mesh.userData.actionKey = `util:${uid}`;
    }

    return {
      model,
      lidNode,
      lidPlateNode,
      stationNodes,
      stationBaseY,
      stationOrigins,
      utilityNodes,
      utilityBaseY,
      utilityFaceMeshes,
      proxies,
    };
  }

  private addProxy(
    group: THREE.Group,
    pos: THREE.Vector3,
    size: [number, number, number],
    action: LobbyHitAction,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.proxyGeom, this.proxyMat);
    mesh.position.set(pos.x, pos.y + 0.025, pos.z);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.userData = { lobbyHitAction: action };
    group.add(mesh);
    return mesh;
  }

  private getOrMakePlaque(key: string, build: () => THREE.CanvasTexture): THREE.CanvasTexture {
    const existing = this.plaqueCache.get(key);
    if (existing) return existing;
    const tex = this.configurePlaqueTex(build());
    this.plaqueCache.set(key, tex);
    return tex;
  }

  private assignTexture(
    obj: THREE.Object3D,
    tex: THREE.CanvasTexture,
    roughness: number,
    metalness: number,
    alphaCutout = false,
  ): void {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.vertexColors = false;
      mat.roughness = roughness;
      mat.metalness = metalness;
      if (alphaCutout) {
        mat.transparent = true;
        mat.alphaTest = 0.14;
      }
      mat.needsUpdate = true;
    }
  }

  private makeFlyingDealCardTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 360;
    const ctx = c.getContext('2d')!;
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
    return this.configurePlaqueTex(new THREE.CanvasTexture(c));
  }

  private makeCrestPlaqueTexture(wideRibbon: boolean): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = wideRibbon ? 1024 : 512;
    c.height = wideRibbon ? 176 : 340;
    const ctx = c.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
    if (wideRibbon) {
      grad.addColorStop(0, '#8E661F');
      grad.addColorStop(0.5, '#F0CA70');
      grad.addColorStop(1, '#7D5718');
    } else {
      grad.addColorStop(0, '#3C0E10');
      grad.addColorStop(0.5, '#581619');
      grad.addColorStop(1, '#2E0A0C');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = wideRibbon ? '#2F1E06' : '#E5BC63';
    ctx.lineWidth = wideRibbon ? 6 : 8;
    ctx.strokeRect(14, 14, c.width - 28, c.height - 28);

    ctx.fillStyle = wideRibbon ? '#231402' : '#F8DCA0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (wideRibbon) {
      // Generous 1024px brass ribbon + maxWidth guard guarantees zero right/left clipping!
      ctx.font = 'bold 46px Georgia, serif';
      ctx.fillText('THE CLASSICS • PARLOR EDITION', c.width * 0.5, c.height * 0.52, c.width - 64);
    } else {
      ctx.font = 'bold 54px Georgia, serif';
      ctx.fillText('THE CLASSICS', c.width * 0.5, c.height * 0.36, c.width - 48);
      ctx.font = '600 24px Georgia, serif';
      ctx.fillStyle = '#E6C27A';
      ctx.fillText('SIX HEIRLOOM PARLOR GAMES', c.width * 0.5, c.height * 0.61, c.width - 48);
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText('Tap Any Game Station to Deal', c.width * 0.5, c.height * 0.80, c.width - 48);
    }

    return new THREE.CanvasTexture(c);
  }

  private drawMiniPlayingCard(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotRad: number,
    rank: string,
    suit: string,
    isRed: boolean,
    highlightDark = false,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    ctx.shadowColor = 'rgba(18, 10, 4, 0.34)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;

    ctx.fillStyle = highlightDark ? '#2B1D28' : '#FAF3E3';
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 10);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = highlightDark ? '#D9A84E' : '#C8A258';
    ctx.lineWidth = 3;
    ctx.stroke();

    const ink = highlightDark ? '#F8DF9D' : isRed ? '#A61B1E' : '#1B1918';
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `bold ${Math.round(w * 0.24)}px Georgia, serif`;
    ctx.fillText(rank, -w * 0.40, -h * 0.43);
    ctx.font = `${Math.round(w * 0.21)}px Georgia, serif`;
    ctx.fillText(suit, -w * 0.40, -h * 0.22);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(w * 0.52)}px Georgia, serif`;
    ctx.fillText(suit, 0, h * 0.06);
    ctx.restore();
  }

  private drawGameVignetteCards(
    ctx: CanvasRenderingContext2D,
    gameId: GameId,
    cx: number,
    cy: number,
    scale = 1.0,
  ): void {
    const cw = 112 * scale;
    const ch = 156 * scale;
    switch (gameId) {
      case 'go_fish':
        // Fanned 3-card Trio of Aces + wax seal
        this.drawMiniPlayingCard(ctx, cx - 44 * scale, cy + 8 * scale, cw, ch, -0.22, 'A', '♦', true);
        this.drawMiniPlayingCard(ctx, cx, cy - 6 * scale, cw, ch, 0.0, 'A', '♠', false);
        this.drawMiniPlayingCard(ctx, cx + 44 * scale, cy + 8 * scale, cw, ch, 0.22, 'A', '♥', true);
        break;
      case 'classic_war':
        // Crossed King vs Ace Skirmish Duel
        this.drawMiniPlayingCard(ctx, cx - 36 * scale, cy + 4 * scale, cw, ch, -0.26, 'K', '♠', false);
        this.drawMiniPlayingCard(ctx, cx + 36 * scale, cy - 2 * scale, cw, ch, 0.24, 'A', '♥', true);
        break;
      case 'crazy_eights':
        // Wild 4-Suit Eights Fan
        this.drawMiniPlayingCard(ctx, cx - 50 * scale, cy + 12 * scale, cw * 0.92, ch * 0.92, -0.28, '8', '♣', false);
        this.drawMiniPlayingCard(ctx, cx - 16 * scale, cy - 2 * scale, cw * 0.92, ch * 0.92, -0.09, '8', '♥', true);
        this.drawMiniPlayingCard(ctx, cx + 18 * scale, cy - 2 * scale, cw * 0.92, ch * 0.92, 0.09, '8', '♠', false);
        this.drawMiniPlayingCard(ctx, cx + 50 * scale, cy + 12 * scale, cw * 0.92, ch * 0.92, 0.28, '8', '♦', true);
        break;
      case 'old_maid':
        // Paired Red Queens + Mysterious Dark Queen of Spades
        this.drawMiniPlayingCard(ctx, cx - 42 * scale, cy + 10 * scale, cw, ch, -0.20, 'Q', '♥', true);
        this.drawMiniPlayingCard(ctx, cx + 2 * scale, cy + 4 * scale, cw, ch, -0.04, 'Q', '♦', true);
        this.drawMiniPlayingCard(ctx, cx + 46 * scale, cy - 4 * scale, cw, ch, 0.18, 'Q', '♠', false, true);
        break;
      case 'gin_rummy':
        // Suited Diamond Run (9♦-10♦-J♦) clipped cleanly
        this.drawMiniPlayingCard(ctx, cx - 42 * scale, cy + 6 * scale, cw, ch, -0.16, '9', '♦', true);
        this.drawMiniPlayingCard(ctx, cx, cy - 4 * scale, cw, ch, 0.0, '10', '♦', true);
        this.drawMiniPlayingCard(ctx, cx + 42 * scale, cy + 6 * scale, cw, ch, 0.16, 'J', '♦', true);
        break;
      case 'hearts':
        // Crimson Hearts + Dreaded Queen of Spades Trick Spread
        this.drawMiniPlayingCard(ctx, cx - 44 * scale, cy + 8 * scale, cw, ch, -0.22, 'K', '♥', true);
        this.drawMiniPlayingCard(ctx, cx + 44 * scale, cy + 8 * scale, cw, ch, 0.22, 'A', '♥', true);
        this.drawMiniPlayingCard(ctx, cx, cy - 4 * scale, cw, ch, 0.02, 'Q', '♠', false, true);
        break;
    }
  }

  private makeGameCardFaceTexture(
    gameId: GameId,
    landscapeTuck: boolean,
    includeTitleOnCard: boolean,
  ): THREE.CanvasTexture {
    const def = GAMES_CATALOG.find((g) => g.id === gameId)!;
    const c = document.createElement('canvas');
    c.width = landscapeTuck ? 640 : 420;
    c.height = landscapeTuck ? 430 : 580;
    const ctx = c.getContext('2d')!;

    if (landscapeTuck) {
      const g = ctx.createLinearGradient(0, 0, c.width, c.height);
      g.addColorStop(0, '#10243C');
      g.addColorStop(0.5, '#19395A');
      g.addColorStop(1, '#0D1E32');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, c.width, c.height);

      ctx.strokeStyle = '#E8C268';
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, c.width - 32, c.height - 32);
      ctx.lineWidth = 3;
      ctx.strokeRect(28, 28, c.width - 56, c.height - 56);

      this.drawGameVignetteCards(ctx, 'go_fish', 160, 215, 0.92);

      ctx.fillStyle = '#FBE2A0';
      ctx.textAlign = 'center';
      ctx.font = 'bold 66px Georgia, serif';
      ctx.fillText('GO FISH', 432, 165, 310);
      ctx.fillStyle = '#E5C687';
      ctx.font = 'bold 25px Georgia, serif';
      ctx.fillText('CLUB & CLASSIC • 2P / 3P', 432, 222, 310);

      ctx.fillStyle = '#9E1B22';
      ctx.beginPath();
      ctx.arc(435, 314, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F0CA74';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#FFF3DA';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillText('DEAL', 435, 323);
    } else if (!includeTitleOnCard) {
      // Desktop Oak Table: brass plaque below already prints Title + Player Count!
      // Render an heirloom linen card-mat showcasing a rich fanned card vignette (0 duplicate title printing!).
      ctx.fillStyle = '#EFE4CC';
      ctx.fillRect(0, 0, c.width, c.height);

      ctx.strokeStyle = def.accentColor;
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, c.width - 32, c.height - 32);
      ctx.strokeStyle = '#C99B3B';
      ctx.lineWidth = 3;
      ctx.strokeRect(30, 30, c.width - 60, c.height - 60);

      // Subtle inner parlor medallion halo
      ctx.fillStyle = `${def.accentColor}18`;
      ctx.beginPath();
      ctx.arc(c.width * 0.5, 270, 142, 0, Math.PI * 2);
      ctx.fill();

      // Corner edition numeral + charm subtitle
      ctx.fillStyle = def.accentColor;
      ctx.textAlign = 'left';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(`NO. ${def.numberBadge}`, 44, 72);

      this.drawGameVignetteCards(ctx, gameId, c.width * 0.5, 278, 1.28);

      // Wax-stamped DEAL ribbon at foot
      ctx.fillStyle = '#7E1B20';
      ctx.beginPath();
      ctx.roundRect(108, 488, c.width - 216, 46, 8);
      ctx.fill();
      ctx.strokeStyle = '#E8C268';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#FFF2D6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText('DEAL HAND', c.width * 0.5, 512);
    } else {
      // Mobile Portrait Hearth Tray well: Fanned card vignette on top + crisp upright Title below!
      ctx.fillStyle = '#F5ECD8';
      ctx.fillRect(0, 0, c.width, c.height);

      ctx.strokeStyle = def.accentColor;
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, c.width - 32, c.height - 32);
      ctx.strokeStyle = '#C99B3B';
      ctx.lineWidth = 3;
      ctx.strokeRect(28, 28, c.width - 56, c.height - 56);

      this.drawGameVignetteCards(ctx, gameId, c.width * 0.5, 192, 1.02);

      ctx.fillStyle = '#1E1610';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = def.title.toUpperCase().split(' ');
      if (words.length === 1) {
        ctx.font = 'bold 54px Georgia, serif';
        ctx.fillText(words[0], c.width * 0.5, 396, c.width - 68);
      } else {
        ctx.font = 'bold 46px Georgia, serif';
        ctx.fillText(words[0], c.width * 0.5, 372, c.width - 68);
        ctx.fillText(words.slice(1).join(' '), c.width * 0.5, 424, c.width - 68);
      }

      ctx.fillStyle = '#5C4228';
      ctx.font = 'bold 27px Georgia, serif';
      ctx.fillText(`${def.playerCounts} • DEAL`, c.width * 0.5, 502, c.width - 68);
    }

    return new THREE.CanvasTexture(c);
  }

  private drawBrassPlaqueRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    sub: string,
  ): void {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#9A7022');
    g.addColorStop(0.5, '#ECC66C');
    g.addColorStop(1, '#855E19');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#2B1B04';
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

    ctx.fillStyle = '#1D1202';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(title.toUpperCase(), x + w * 0.5, y + h * 0.40, w - 32);
    ctx.font = 'bold 25px Georgia, serif';
    ctx.fillText(sub, x + w * 0.5, y + h * 0.75, w - 32);
  }

  private makeBrassLabelsAtlasTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 384;
    const ctx = c.getContext('2d')!;
    const cellW = 512;
    const cellH = 128;
    OAK_ATLAS_STATION_ORDER.forEach((gid, idx) => {
      const def = GAMES_CATALOG.find((g) => g.id === gid)!;
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      this.drawBrassPlaqueRect(
        ctx,
        col * cellW,
        row * cellH,
        cellW,
        cellH,
        def.title,
        `${def.playerCounts} • PARLOR`,
      );
    });
    return new THREE.CanvasTexture(c);
  }

  private makeBrassLabelPlaqueTexture(title: string, sub: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    this.drawBrassPlaqueRect(ctx, 0, 0, 512, 128, title, sub);
    return new THREE.CanvasTexture(c);
  }

  private makeStaticUtilityFaceTexture(uid: LobbyUtilityId): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const ctx = c.getContext('2d')!;

    if (uid === 'audio') {
      ctx.clearRect(0, 0, 320, 320);
      ctx.fillStyle = '#F9F2E2';
      ctx.beginPath();
      ctx.arc(160, 160, 148, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8F681E';
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.fillStyle = '#21160A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px Georgia, serif';
      ctx.fillText('AUDIO', 160, 138);
      ctx.font = 'bold 28px Georgia, serif';
      ctx.fillStyle = '#7A541C';
      ctx.fillText('& FOLIO', 160, 186);
    } else {
      // Rules, Daily Envelope & Trophies Scorepad (red wax seal moved to corner so 100% uncovered!)
      ctx.fillStyle = '#F6EEDB';
      ctx.fillRect(0, 0, 320, 320);
      ctx.strokeStyle = '#9E1B22';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, 292, 292);
      ctx.fillStyle = '#23170E';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 38px Georgia, serif';
      ctx.fillText('DAILY', 160, 110);
      ctx.fillText('& RULES', 160, 160);
      ctx.fillStyle = '#9E1B22';
      ctx.font = 'bold 25px Georgia, serif';
      ctx.fillText('TROPHIES', 160, 218);
    }

    return new THREE.CanvasTexture(c);
  }

  private ensurePreviewImage(url: string, onReady: () => void): HTMLImageElement | null {
    const cached = this.previewImgCache.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) return cached;
    if (!cached && typeof Image !== 'undefined') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => onReady();
      img.src = url;
      this.previewImgCache.set(url, img);
    }
    return null;
  }

  private redrawPartnersPreview(): void {
    const mascot = getMascotDef(this.activePartnerId);
    const ctx = this.partnersCanvas.getContext('2d')!;
    const w = this.partnersCanvas.width;
    const h = this.partnersCanvas.height;

    ctx.fillStyle = '#431814';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E4BC64';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    const img = this.ensurePreviewImage(mascot.bustPath, () => this.redrawPartnersPreview());
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(92, 134, 62, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#2A120E';
      ctx.fillRect(26, 68, 132, 132);
      ctx.drawImage(img, 28, 70, 128, 128);
      ctx.restore();
    } else {
      ctx.fillStyle = mascot.accentColor;
      ctx.beginPath();
      ctx.arc(92, 134, 58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#F2CE7A';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(92, 134, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FCE6B2';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('PARTNERS', 170, 102, w - 192);
    ctx.fillStyle = '#F5C96B';
    ctx.font = 'bold 26px Georgia, serif';
    const shortName = mascot.name.replace(/^Captain\s+/i, 'Capt. ').replace(/^Professor\s+/i, 'Prof. ');
    ctx.fillText(shortName, 170, 144, w - 192);
    ctx.fillStyle = '#E6D2AE';
    ctx.font = 'italic 21px Georgia, serif';
    ctx.fillText(mascot.species, 170, 180, w - 192);

    ctx.fillStyle = '#DFB65C';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText('8 SEATED RIVALS • TAP TO CHOOSE', w * 0.5, 266, w - 48);

    this.partnersTex.needsUpdate = true;
  }

  private redrawWorldsPreview(): void {
    const world = getWorldDef(this.activeWorldId);
    const ctx = this.worldsCanvas.getContext('2d')!;
    const w = this.worldsCanvas.width;
    const h = this.worldsCanvas.height;

    ctx.fillStyle = '#20352B';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E4BC64';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    const img = this.ensurePreviewImage(world.backdropPath, () => this.redrawWorldsPreview());
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(28, 56, 136, 140, 12);
      ctx.clip();
      ctx.drawImage(img, 28, 56, 136, 140);
      ctx.restore();
    } else {
      ctx.fillStyle = world.feltHex;
      ctx.fillRect(28, 56, 136, 140);
    }
    ctx.strokeStyle = '#F2CE7A';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 56, 136, 140);

    ctx.fillStyle = '#FCE6B2';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 31px Georgia, serif';
    ctx.fillText('TABLES & DECKS', 180, 96, w - 200);
    ctx.fillStyle = '#F5C96B';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText(world.name, 180, 140, w - 200);
    ctx.fillStyle = '#D9E5DC';
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText(world.surfaceMaterialLabel, 180, 176, w - 200);

    ctx.fillStyle = '#DFB65C';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText('6 PARLOR TABLES • 4 COLLECTOR DECKS', w * 0.5, 266, w - 48);

    this.worldsTex.needsUpdate = true;
  }

  public setContextPreview(partnerId: MascotId, worldId: WorldId): void {
    const partnerChanged = this.activePartnerId !== partnerId;
    const worldChanged = this.activeWorldId !== worldId;
    this.activePartnerId = partnerId;
    this.activeWorldId = worldId;
    if (partnerChanged) this.redrawPartnersPreview();
    if (worldChanged) this.redrawWorldsPreview();
  }

  public applyViewportMode(isPortrait: boolean): void {
    this.isPortraitLayout = isPortrait;
    if (this.oakDesktop) {
      this.oakDesktop.model.visible = !isPortrait;
      this.oakDesktop.proxies.visible = !isPortrait;
    }
    if (this.hearthPortrait) {
      this.hearthPortrait.model.visible = isPortrait;
      this.hearthPortrait.proxies.visible = isPortrait;
    }
    this.syncFocusRingPosition();
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) {
      this.hoveredActionKey = null;
      this.keyboardFocusKey = null;
      this.dealBurstActive = false;
      this.dealCardsMesh.visible = false;
      this.focusRingMesh.visible = false;
    }
  }

  public setHoveredAction(action: LobbyHitAction | null): void {
    if (!action) {
      this.hoveredActionKey = null;
      return;
    }
    if (action.kind === 'game' || action.kind === 'box_deal') {
      this.hoveredActionKey = `game:${action.gameId}`;
    } else {
      this.hoveredActionKey = `util:${action.utilityId}`;
    }
  }

  public setKeyboardFocusedAction(action: LobbyHitAction | null): void {
    if (!action) {
      this.keyboardFocusKey = null;
      this.focusRingMesh.visible = false;
      return;
    }
    this.keyboardFocusKey =
      action.kind === 'utility' ? `util:${action.utilityId}` : `game:${action.gameId}`;
    this.syncFocusRingPosition();
  }

  private syncFocusRingPosition(): void {
    if (!this.keyboardFocusKey || !this.root.visible) {
      this.focusRingMesh.visible = false;
      return;
    }
    const active = this.isPortraitLayout ? this.hearthPortrait : this.oakDesktop;
    if (!active) return;
    const match = active.proxies.children.find(
      (c) => c.userData.actionKey === this.keyboardFocusKey,
    );
    if (!match) {
      this.focusRingMesh.visible = false;
      return;
    }
    this.focusRingMesh.position.set(match.position.x, 0.022, match.position.z);
    this.focusRingMesh.visible = true;
  }

  /**
   * Launches 7 physical 3D cards in staggered 650ms parabolic deal arcs on BOTH Desktop & Mobile Portrait!
   */
  public triggerDealOpenAnimation(gameId: GameId = 'go_fish', durationMs = 650): void {
    this.dealBurstActive = true;
    this.dealBurstElapsedSec = 0;
    this.dealBurstDurationSec = Math.max(0.25, durationMs / 1000);
    const active = this.isPortraitLayout ? this.hearthPortrait : this.oakDesktop;
    if (this.isPortraitLayout && active?.stationOrigins.has(gameId)) {
      const orig = active.stationOrigins.get(gameId)!;
      this.dealBurstOrigin.set(orig.x, 0.04, orig.z);
    } else {
      this.dealBurstOrigin.set(0, 0.07, -0.02);
    }
    this.dealCardsMesh.visible = true;
    this.updateDealBurstCards(0.02);
  }

  private updateDealBurstCards(progress01: number): void {
    const p = Math.max(0, Math.min(1, progress01));
    // Fan 5 cards to foreground player hand + 2 cards across to rival seat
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
    if (!this.root.visible) return [];
    const active = this.isPortraitLayout ? this.hearthPortrait : this.oakDesktop;
    return active ? active.proxies.children : [];
  }

  public update(deltaSec: number): void {
    if (!this.root.visible) return;
    const active = this.isPortraitLayout ? this.hearthPortrait : this.oakDesktop;
    if (!active) return;

    const spring = 1 - Math.exp(-deltaSec * 14);
    const activeKey = this.hoveredActionKey ?? this.keyboardFocusKey;

    const wantLidOpen =
      this.dealBurstActive || (activeKey !== null && activeKey.startsWith('game:'));
    const targetLid = this.dealBurstActive ? 1.0 : wantLidOpen ? 0.58 : 0.08;
    this.lidOpenProgress += (targetLid - this.lidOpenProgress) * spring;
    if (active.lidNode) {
      active.lidNode.rotation.x = -this.lidOpenProgress * 0.68;
    }
    if (active.lidPlateNode) {
      active.lidPlateNode.rotation.x = -this.lidOpenProgress * 0.68;
    }
    this.boxWarmLight.intensity = this.lidOpenProgress * 1.15;

    if (this.dealBurstActive) {
      this.dealBurstElapsedSec += deltaSec;
      const t01 = Math.min(1, this.dealBurstElapsedSec / this.dealBurstDurationSec);
      this.updateDealBurstCards(t01);
    }

    for (const [gid, nodes] of active.stationNodes.entries()) {
      const isHov = activeKey === `game:${gid}`;
      for (const node of nodes) {
        const baseY = active.stationBaseY.get(node) ?? 0;
        const targetY = baseY + (isHov ? 0.020 : 0);
        node.position.y += (targetY - node.position.y) * spring;
      }
    }

    for (const [uid, nodes] of active.utilityNodes.entries()) {
      const isHov = activeKey === `util:${uid}`;
      for (const node of nodes) {
        const baseY = active.utilityBaseY.get(node) ?? 0;
        const targetY = baseY + (isHov ? 0.016 : 0);
        node.position.y += (targetY - node.position.y) * spring;
      }
    }
  }

  public dispose(): void {
    this.proxyGeom.dispose();
    this.proxyMat.dispose();
    this.dealCardsMesh.geometry.dispose();
    (this.dealCardsMesh.material as THREE.Material).dispose();
    this.focusRingMesh.geometry.dispose();
    (this.focusRingMesh.material as THREE.Material).dispose();
    for (const t of this.generatedTextures) t.dispose();
    this.generatedTextures.length = 0;
  }
}
