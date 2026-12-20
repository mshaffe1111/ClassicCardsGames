import * as THREE from 'three';
import type { CanonicalWorldId, MascotId } from '../../core/types';

/**
 * Lazy Per-Venue / Per-Character HD Streaming Loader (`< 8 MB` Initial PWA Boot Contract).
 *
 * Streams optional North Star HD Normal+Depth maps (`*_nd.webp`, `RGB = [nx, ny, depth]`) and
 * venue HD PBR texture layers strictly on demand for the active table and seated rivals —
 * NEVER precached into the initial boot payload, deduplicated in flight, offline-safe, and
 * gracefully falling back to procedural/baked defaults if a sidecar does not exist yet.
 */

export interface CharacterNormalDepthUrls {
  northNormalDepthUrl: string;
  westNormalDepthUrl: string;
  earThicknessUrl?: string;
}

export interface VenueHdStreamUrls {
  backdropHdUrl?: string;
  tableAlbedoHdUrl?: string;
  tableNormalHdUrl?: string;
  chairWoodHdUrl?: string;
}

const CHARACTER_FOLDER_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  barnaby: 'sloppy_pig',
  vesper: 'sly_cat',
  bramwell: 'elephant',
  clover: 'golden_retriever',
  mochi: 'mule',
  pip: 'magpie',
  aldous: 'tortoise',
  rocco: 'monkey',
  peacock: 'peacock',
  chameleon: 'chameleon',
};

/**
 * Pilot North Star baked Normal+Depth sidecars verified present on disk (strictly lazy-fetched on active seat!).
 * Populated strictly as each `*_nd.webp` file lands on disk so ZERO HTTP 404 requests ever fire!
 */
export const BAKED_CHARACTER_ND_SET: ReadonlySet<MascotId> = new Set<MascotId>([
  'barnaby',
  'vesper',
  'bramwell',
  'clover',
  'mochi',
  'pip',
  'aldous',
]);

export function resolveCharacterNormalDepthUrls(mascotId: MascotId): CharacterNormalDepthUrls | null {
  if (!BAKED_CHARACTER_ND_SET.has(mascotId)) return null;
  const folder = CHARACTER_FOLDER_BY_MASCOT[mascotId];
  if (!folder) return null;
  return {
    northNormalDepthUrl: `./art/characters/${folder}/north_nd.webp`,
    westNormalDepthUrl: `./art/characters/${folder}/west_nd.webp`,
  };
}

/**
 * Verified lazy-streamed HD venue sidecars on disk (populated strictly as each `.webp` asset lands — zero 404s!).
 */
export const BAKED_VENUE_HD_URLS: Readonly<Partial<Record<CanonicalWorldId, VenueHdStreamUrls>>> = {};

export interface LazyHdStreamDiagnostics {
  loadedImageCount: number;
  loadedTextureCount: number;
  inFlightCount: number;
  failedUrlCount: number;
}

export class LazyHdAssetStream {
  private readonly imageCache = new Map<string, HTMLImageElement>();
  private readonly textureCache = new Map<string, THREE.Texture>();
  private readonly inFlightImages = new Map<string, Promise<HTMLImageElement | null>>();
  private readonly failedUrls = new Set<string>();
  private disposed = false;

  public getCachedImage(url: string): HTMLImageElement | null {
    return this.imageCache.get(url) ?? null;
  }

  public getCachedTexture(url: string): THREE.Texture | null {
    return this.textureCache.get(url) ?? null;
  }

  public requestImage(url: string): Promise<HTMLImageElement | null> {
    if (this.disposed || !url || this.failedUrls.has(url)) {
      return Promise.resolve(null);
    }
    const hit = this.imageCache.get(url);
    if (hit) return Promise.resolve(hit);
    const pending = this.inFlightImages.get(url);
    if (pending) return pending;
    if (typeof Image === 'undefined') {
      return Promise.resolve(null);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve(null);
    }

    const promise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.inFlightImages.delete(url);
        if (this.disposed) {
          resolve(null);
          return;
        }
        this.imageCache.set(url, img);
        resolve(img);
      };
      img.onerror = () => {
        this.inFlightImages.delete(url);
        this.failedUrls.add(url);
        resolve(null);
      };
      img.src = url;
    });

    this.inFlightImages.set(url, promise);
    return promise;
  }

  public async requestTexture(
    url: string,
    opts?: { colorSpace?: THREE.ColorSpace; flipY?: boolean; anisotropy?: number; wrapRepeat?: boolean },
  ): Promise<THREE.Texture | null> {
    const existing = this.textureCache.get(url);
    if (existing) return existing;
    const img = await this.requestImage(url);
    if (!img || this.disposed) return null;
    const tex = new THREE.Texture(img);
    tex.colorSpace = opts?.colorSpace ?? THREE.NoColorSpace;
    tex.flipY = opts?.flipY ?? true;
    tex.wrapS = opts?.wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = opts?.wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (opts?.anisotropy) {
      tex.anisotropy = opts.anisotropy;
    }
    tex.needsUpdate = true;
    this.textureCache.set(url, tex);
    return tex;
  }

  public getDiagnostics(): LazyHdStreamDiagnostics {
    return {
      loadedImageCount: this.imageCache.size,
      loadedTextureCount: this.textureCache.size,
      inFlightCount: this.inFlightImages.size,
      failedUrlCount: this.failedUrls.size,
    };
  }

  public dispose(): void {
    this.disposed = true;
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
    this.imageCache.clear();
    this.inFlightImages.clear();
  }
}
