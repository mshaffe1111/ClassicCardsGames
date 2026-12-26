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
  if (typeof window === 'undefined') return;
  // Clean one-time `_upd` cache-bust parameter after applyAppUpdate() completes cleanly.
  try {
    const cur = new URL(window.location.href);
    if (cur.searchParams.has('_upd')) {
      cur.searchParams.delete('_upd');
      window.history?.replaceState?.(null, '', cur.toString());
    }
  } catch {
    // Ignore restricted history/URL contexts
  }
  // Stage 10 Extension PWA/HTTP Stale-Cache Self-Heal: If a stale Service Worker OR GitHub Pages
  // HTTP disk cache serves an older bundle after a new build went live, a tiny 120-byte `no-store`
  // version.json check immediately flushes stale SW/caches & reloads ONCE (guarded by sessionStorage
  // so offline/failed swaps never loop, preserving 100% of localStorage & IndexedDB custom photos!).
  const currentBuild = getCurrentBuildId();
  if (currentBuild !== 'dev-local') {
    void checkForAppUpdate('./version.json')
      .then((res) => {
        if (res.status !== 'update_available' || !res.remoteBuildId) return;
        try {
          const guardKey = 'ccg_sw_auto_upd_target';
          if (window.sessionStorage?.getItem(guardKey) === res.remoteBuildId) return;
          window.sessionStorage?.setItem(guardKey, res.remoteBuildId);
        } catch {
          // Proceed even in restricted sessionStorage environments
        }
        onUpdateReady?.();
        void applyAppUpdate();
      })
      .catch(() => undefined);
  }
  if (!('serviceWorker' in navigator)) return;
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
      registerSW({
        immediate: true,
        onNeedRefresh() {
          onUpdateReady?.();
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
    // [Stage 7 BUG-LEAD-PWA-01] Proactively nudge any active Service Worker registration
    // to check for a newly deployed sw.js in parallel with version.json!
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.update?.().catch(() => undefined))))
        .catch(() => undefined);
    }
    const sep = versionUrl.includes('?') ? '&' : '?';
    const bustedUrl = `${versionUrl}${sep}_t=${Date.now()}`;
    const res = await fetch(bustedUrl, {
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
 * Flushes stale Service Worker CacheStorage caches and unregisters stale SWs
 * while preserving 100% of localStorage save data and IndexedDB custom photos,
 * then forces a clean cache-busted reload into the newly deployed index.html.
 */
export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;

  // [Stage 7 BUG-LEAD-PWA-01] Unregister EVERY active/waiting Service Worker FIRST so no dying
  // controller intercepts or re-populates CacheStorage mid-flush on installed Android/iOS PWAs.
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
    }
  } catch {
    // Continue to cache purge below
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Continue update even if CacheStorage is restricted
  }

  const stamp = String(Date.now());
  let nextUrlStr: string | null = null;
  try {
    const loc = window.location;
    if (loc && typeof loc.href === 'string') {
      const nextUrl = new URL(loc.href);
      nextUrl.searchParams.set('_upd', stamp);
      nextUrlStr = nextUrl.toString();

      // Force Chrome's HTTP disk cache (GitHub Pages `max-age=600`) to revalidate BOTH the
      // current entry URL and `./index.html` from the network BEFORE navigating, bounded by
      // a 1500ms timeout so offline/flaky mobile links never stall the reload.
      if (typeof fetch === 'function') {
        const cleanRoot = new URL('./', nextUrl.href).toString();
        const cleanIndex = new URL('./index.html', nextUrl.href).toString();
        const reloadOpts: RequestInit = {
          cache: 'reload',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        };
        const bustFetch = Promise.allSettled([
          fetch(cleanRoot, reloadOpts),
          fetch(cleanIndex, reloadOpts),
        ]);
        await Promise.race([
          bustFetch,
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      }

      if (typeof loc.replace === 'function') {
        loc.replace(nextUrlStr);
        return;
      }
    }
  } catch {
    // Fallback to reload() below
  }

  window.location.reload();
}
