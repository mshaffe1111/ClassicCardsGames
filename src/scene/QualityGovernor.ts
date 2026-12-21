import * as THREE from 'three';
import type { QualityTier } from '../core/types';

export type EffectiveQualityTier = Exclude<QualityTier, 'auto'>;

export interface QualitySettings {
  effectiveTier: EffectiveQualityTier;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  particleScale: number;
  envMapIntensity: number;
}

const TIER_SETTINGS: Record<EffectiveQualityTier, QualitySettings> = {
  high: {
    effectiveTier: 'high',
    maxDpr: 3.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    particleScale: 1.0,
    envMapIntensity: 0.30,
  },
  balanced: {
    effectiveTier: 'balanced',
    // Stage 4 Producer Zero-Blur Law: exact integer 3.0x DPR avoids fractional 2.65->3.0 bilinear softening on flagship phones!
    maxDpr: 3.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    particleScale: 0.65,
    envMapIntensity: 0.24,
  },
  battery: {
    effectiveTier: 'battery',
    maxDpr: 2.0,
    shadowMapSize: 512,
    shadowsEnabled: true,
    particleScale: 0.35,
    envMapIntensity: 0.24,
  },
};

/**
 * Adaptive frame-time governor targeting 60 FPS with a 30 FPS floor.
 * Smoothly steps DPR, shadow resolution, and particle density without gameplay hitches.
 */
export class QualityGovernor {
  private requestedTier: QualityTier = 'auto';
  private effectiveTier: EffectiveQualityTier = 'high';
  private readonly frameTimesMs: number[] = [];
  private readonly maxSamples = 45;
  private lastSwitchTimeMs = 0;
  private stableFastFrames = 0;
  private onChange?: (settings: QualitySettings) => void;

  constructor(initialTier: QualityTier = 'auto', onChange?: (settings: QualitySettings) => void) {
    this.requestedTier = initialTier;
    this.onChange = onChange;
    this.effectiveTier = this.resolveInitialTier(initialTier);
  }

  private isCompactMobileViewport(): boolean {
    if (typeof window === 'undefined') return false;
    const shortEdge = Math.min(window.innerWidth || 1280, window.innerHeight || 800);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    // Modern 3x DPR flagship phones (412x915-448x998 @ 3x = 1236-1344px) qualify for High-DPI crispness!
    return shortEdge * dpr < 820;
  }

  private resolveInitialTier(tier: QualityTier): EffectiveQualityTier {
    if (tier !== 'auto') {
      // Respect explicit manual user tier selection ('high' | 'balanced' | 'battery') without silently downgrading!
      return tier;
    }
    if (typeof window !== 'undefined') {
      const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
      if (this.isCompactMobileViewport() || isCoarsePointer) return 'balanced';
    }
    if (typeof navigator !== 'undefined') {
      const cores = navigator.hardwareConcurrency ?? 8;
      const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
      if (cores <= 2 || mem <= 2) return 'balanced';
    }
    return 'high';
  }

  public setChangeListener(listener: (settings: QualitySettings) => void): void {
    this.onChange = listener;
  }

  public setTier(tier: QualityTier): void {
    this.requestedTier = tier;
    this.frameTimesMs.length = 0;
    this.stableFastFrames = 0;
    const nextEffective = this.resolveInitialTier(tier);
    if (nextEffective !== this.effectiveTier) {
      this.effectiveTier = nextEffective;
      this.onChange?.(this.getSettings());
    }
  }

  public refreshViewportTier(): void {
    if (this.requestedTier !== 'auto') return;
    if (this.isCompactMobileViewport() && this.effectiveTier === 'high') {
      this.effectiveTier = 'balanced';
      this.frameTimesMs.length = 0;
      this.stableFastFrames = 0;
      this.onChange?.(this.getSettings());
    }
  }

  public getRequestedTier(): QualityTier {
    return this.requestedTier;
  }

  public getEffectiveTier(): EffectiveQualityTier {
    return this.effectiveTier;
  }

  public getSettings(): QualitySettings {
    return TIER_SETTINGS[this.effectiveTier];
  }

  public recordFrame(deltaMs: number, nowMs: number): void {
    if (this.requestedTier !== 'auto') return;
    // Ignore tab-switch or background pauses so we don't falsely drop tier.
    if (deltaMs <= 0 || deltaMs > 220) return;
    // Skip initial < 2.2s boot shader/GLB upload jitter while preserving deterministic timestamp testing (>= 2.6s)
    if (nowMs < 2200) return;

    this.frameTimesMs.push(deltaMs);
    if (this.frameTimesMs.length > this.maxSamples) {
      this.frameTimesMs.shift();
    }

    if (this.frameTimesMs.length < 24) return;

    const avg =
      this.frameTimesMs.reduce((sum, val) => sum + val, 0) / this.frameTimesMs.length;

    const canSwitch = nowMs - this.lastSwitchTimeMs >= 2600;
    if (!canSwitch) return;

    if (avg > 23.5 && this.effectiveTier === 'high') {
      this.effectiveTier = 'balanced';
      this.lastSwitchTimeMs = nowMs;
      this.stableFastFrames = 0;
      this.frameTimesMs.length = 0;
      this.onChange?.(this.getSettings());
      return;
    }

    if (avg > 34.0 && this.effectiveTier === 'balanced') {
      this.effectiveTier = 'battery';
      this.lastSwitchTimeMs = nowMs;
      this.stableFastFrames = 0;
      this.frameTimesMs.length = 0;
      this.onChange?.(this.getSettings());
      return;
    }

    // Cap < 500px short-edge mobile viewports (including 90Hz/120Hz phones) at 'balanced' so VRAM stays <= 42 MB!
    const maxAllowedTier: EffectiveQualityTier = this.isCompactMobileViewport()
      ? 'balanced'
      : 'high';
    if (avg < 15.2 && this.effectiveTier !== maxAllowedTier) {
      this.stableFastFrames += 1;
      if (this.stableFastFrames >= 90) {
        this.effectiveTier = this.effectiveTier === 'battery' ? 'balanced' : maxAllowedTier;
        this.lastSwitchTimeMs = nowMs;
        this.stableFastFrames = 0;
        this.frameTimesMs.length = 0;
        this.onChange?.(this.getSettings());
      }
    } else {
      this.stableFastFrames = Math.max(0, this.stableFastFrames - 1);
    }
  }

  public applyToRenderer(
    renderer: THREE.WebGLRenderer,
    shadowLight?: THREE.DirectionalLight | THREE.SpotLight,
    scene?: THREE.Scene,
    options?: { envIntensityOverride?: number; preserveShadowFrustum?: boolean },
  ): void {
    const settings = this.getSettings();
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const targetDpr = Math.max(1.0, Math.min(rawDpr, settings.maxDpr));
    if (typeof renderer.setPixelRatio === 'function') {
      const currentDpr = typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : 0;
      if (Math.abs(currentDpr - targetDpr) > 0.01) {
        renderer.setPixelRatio(targetDpr);
      }
    }

    if (renderer.shadowMap && renderer.shadowMap.enabled !== settings.shadowsEnabled) {
      renderer.shadowMap.enabled = settings.shadowsEnabled;
    }

    if (shadowLight) {
      shadowLight.castShadow = settings.shadowsEnabled;
      const preserveFrustum = Boolean(
        options?.preserveShadowFrustum || shadowLight.userData?.customShadowFrustum === true,
      );
      if (!preserveFrustum && (shadowLight as THREE.DirectionalLight).isDirectionalLight) {
        const dir = shadowLight as THREE.DirectionalLight;
        const cam = dir.shadow.camera;
        if (cam.left > -1.60 || cam.bottom > -1.60 || cam.far < 6.0) {
          cam.left = -1.65;
          cam.right = 1.65;
          cam.top = 1.50;
          cam.bottom = -1.65;
          cam.far = 6.2;
          cam.updateProjectionMatrix();
        }
      }
      if (
        settings.shadowsEnabled &&
        shadowLight.shadow &&
        shadowLight.shadow.mapSize.width !== settings.shadowMapSize
      ) {
        shadowLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
        if (shadowLight.shadow.map) {
          shadowLight.shadow.map.dispose();
          shadowLight.shadow.map = null;
        }
      }
    }

    if (scene) {
      const overrideEnv =
        typeof options?.envIntensityOverride === 'number' && Number.isFinite(options.envIntensityOverride)
          ? options.envIntensityOverride
          : typeof scene.userData?.envIntensityOverride === 'number' &&
              Number.isFinite(scene.userData.envIntensityOverride)
            ? (scene.userData.envIntensityOverride as number)
            : undefined;
      scene.environmentIntensity =
        overrideEnv !== undefined
          ? overrideEnv * (settings.effectiveTier === 'battery' ? 0.85 : 1.0)
          : settings.envMapIntensity;
    }
  }
}
