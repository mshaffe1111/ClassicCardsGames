import { isNavigatorOffline } from '../pwa/offlineImages';

declare const __APP_BUILD_ID__: string | undefined;

/**
 * Returns the active Vite build stamp when available in browser builds (empty in offline/test harnesses).
 */
export function getSceneBuildId(): string {
  try {
    if (typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim().length > 0) {
      return __APP_BUILD_ID__.trim();
    }
  } catch {
    // Vitest / non-Vite runtime without defined __APP_BUILD_ID__
  }
  return '';
}

/**
 * Pure helper for appending `?v=<buildId>` cleanly (preserves `data:`, `blob:`, and existing `?v=` params).
 */
export function appendBuildVersion(url: string, buildId: string): string {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (/[?&]v=/.test(url)) return url;
  const cleanId = buildId.trim();
  if (!cleanId) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(cleanId)}`;
}

/**
 * Resolves document-relative `./...` paths against `document.baseURI` in live browser builds so
 * CSS custom properties consumed from `dist/assets/index-*.css` NEVER mis-resolve to `/assets/art/...` (404),
 * and appends `?v=<APP_BUILD_ID>` to HTTP/HTTPS runtime fetches to bust stale browser caches across live drops.
 * Preserves `data:`, `blob:`, offline SW precache keys, and non-HTTP Vitest `fs` loaders untouched.
 */
export function withAssetVersion(url: string): string {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  // Keep Vitest Node/jsdom mock fs GLB loaders un-queried; always resolve & cache-bust live browser fetches!
  if (
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { MODE?: string; VITEST?: unknown } }).env &&
      ((import.meta as unknown as { env?: { MODE?: string; VITEST?: unknown } }).env?.MODE === 'test' ||
        Boolean((import.meta as unknown as { env?: { MODE?: string; VITEST?: unknown } }).env?.VITEST))) ||
    (typeof process !== 'undefined' && Boolean(process.env?.VITEST))
  ) {
    return url;
  }
  let resolved = url;
  if (
    resolved.startsWith('./') &&
    typeof document !== 'undefined' &&
    typeof document.baseURI === 'string' &&
    /^https?:/i.test(document.baseURI)
  ) {
    try {
      resolved = new URL(resolved, document.baseURI).href;
    } catch {
      // Preserve original URL if baseURI is malformed
    }
  }
  if (/[?&]v=/.test(resolved)) return resolved;
  if (isNavigatorOffline()) return resolved;
  const buildId = getSceneBuildId();
  if (!buildId) return resolved;
  return appendBuildVersion(resolved, buildId);
}
