import { registerSW } from 'virtual:pwa-register';

export interface VersionManifest {
  buildId: string;
  version: string;
  builtAt?: string;
}

export type UpdateStatus = 'up_to_date' | 'update_available' | 'offline';

export interface UpdateCheckResult {
  status: UpdateStatus;
  currentBuildId: string;
  remoteBuildId?: string;
  version: string;
  builtAt?: string;
  message: string;
}

let swRegistration: ServiceWorkerRegistration | undefined;
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | undefined;

export function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.length > 0
    ? __APP_BUILD_ID__
    : 'dev-local';
}

export function getCurrentAppVersion(): string {
  return typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0
    ? __APP_VERSION__
    : '2.0.0';
}

/**
 * Proactively deletes any stale runtime asset caches (including legacy 60-day
 * `classics-parlor-assets-v1` or older build-stamped `classics-parlor-assets-*` caches)
 * on app boot while preserving 100% of `localStorage` saves and IndexedDB photos.
 */
export async function purgeStaleAssetCaches(
  currentBuildId: string = getCurrentBuildId(),
): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window)) return [];
  const activeCacheName = `classics-parlor-assets-${currentBuildId}`;
  const purged: string[] = [];
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('classics-parlor-assets-') && key !== activeCacheName)
        .map(async (key) => {
          const deleted = await caches.delete(key);
          if (deleted) purged.push(key);
        }),
    );
  } catch {
    // Ignore restricted CacheStorage contexts; never touch localStorage
  }
  return purged;
}

export function registerPwaServiceWorker(onUpdateReady?: () => void): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  // [BUG-VS1-09] Defer SW precache registration until first user interaction (or 18s post-load idle)
  // so cold Start-Screen boot NEVER double-downloads hashed JS/CSS chunks during initial paint (< 8 MB boot!).
  let started = false;
  let idleTimer: number | null = null;
  const startRegistration = () => {
    if (started) return;
    started = true;
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
    window.removeEventListener('pointerdown', startRegistration);
    window.removeEventListener('keydown', startRegistration);
    try {
      swUpdateFn = registerSW({
        immediate: true,
        onNeedRefresh() {
          onUpdateReady?.();
        },
        onRegistered(reg) {
          swRegistration = reg;
        },
        onRegisterError() {
          // Ignore SW errors in dev or restricted contexts
        },
      });
    } catch {
      // Ignore when virtual:pwa-register is unavailable
    }
  };
  const armDeferred = () => {
    window.addEventListener('pointerdown', startRegistration, { once: true, passive: true });
    window.addEventListener('keydown', startRegistration, { once: true, passive: true });
    idleTimer = window.setTimeout(startRegistration, 18000);
  };
  if (document.readyState === 'complete') {
    armDeferred();
  } else {
    window.addEventListener('load', armDeferred, { once: true });
  }
}

export async function checkForAppUpdate(versionUrl: string = './version.json'): Promise<UpdateCheckResult> {
  const currentBuildId = getCurrentBuildId();
  const currentVersion = getCurrentAppVersion();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      currentBuildId,
      version: currentVersion,
      message: `OFFLINE MODE • CACHED BUILD ${currentBuildId}`,
    };
  }

  try {
    const res = await fetch(versionUrl, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) {
      return {
        status: 'offline',
        currentBuildId,
        version: currentVersion,
        message: `OFFLINE MODE • CACHED BUILD ${currentBuildId}`,
      };
    }

    const remote = (await res.json()) as Partial<VersionManifest>;
    const remoteBuildId = typeof remote.buildId === 'string' ? remote.buildId.trim() : '';
    const remoteVersion = typeof remote.version === 'string' ? remote.version : currentVersion;

    if (!remoteBuildId || remoteBuildId === currentBuildId) {
      return {
        status: 'up_to_date',
        currentBuildId,
        remoteBuildId: remoteBuildId || currentBuildId,
        version: remoteVersion,
        builtAt: remote.builtAt,
        message: `UP TO DATE • BUILD ${currentBuildId}`,
      };
    }

    return {
      status: 'update_available',
      currentBuildId,
      remoteBuildId,
      version: remoteVersion,
      builtAt: remote.builtAt,
      message: `UPDATE READY • BUILD ${remoteBuildId}`,
    };
  } catch {
    return {
      status: 'offline',
      currentBuildId,
      version: currentVersion,
      message: `OFFLINE MODE • CACHED BUILD ${currentBuildId}`,
    };
  }
}

/**
 * Flushes stale Service Worker CacheStorage caches while preserving all
 * localStorage save data and IndexedDB custom photos, then reloads cleanly.
 */
export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Continue update even if CacheStorage is restricted
  }

  try {
    if (swRegistration) {
      await swRegistration.update();
    }
    if (swUpdateFn) {
      await swUpdateFn(true);
      return;
    }
  } catch {
    // Fallback to clean reload below
  }

  window.location.reload();
}
