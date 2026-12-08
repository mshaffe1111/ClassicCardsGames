/**
 * Offline-safe image & CacheStorage hydration helpers.
 * Prevents uncached <img> or HTMLImageElement loads from firing failed network
 * requests when navigator.onLine === false while seamlessly hydrating assets
 * that exist in Workbox precache or runtime CacheStorage.
 */

const resolvedOfflineUrlCache = new Map<string, string>();
const pendingOfflineLookups = new Map<string, Promise<string | null>>();

export function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function encodeSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getCrestFallbackDataUri(): string {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 228" width="520" height="228">
      <defs>
        <linearGradient id="crestGilt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FCE8B2"/>
          <stop offset="0.5" stop-color="#DFB155"/>
          <stop offset="1" stop-color="#9B6E1F"/>
        </linearGradient>
        <linearGradient id="crestShield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6B1B22"/>
          <stop offset="1" stop-color="#2B120C"/>
        </linearGradient>
      </defs>
      <path d="M56 44 L260 16 L464 44 L484 114 L464 184 L260 212 L56 184 L36 114 Z" fill="url(#crestShield)" stroke="url(#crestGilt)" stroke-width="5"/>
      <path d="M68 54 L260 28 L452 54 L469 114 L452 174 L260 200 L68 174 L51 114 Z" fill="none" stroke="#F6DC9C" stroke-width="1.8" stroke-dasharray="6 4" opacity="0.82"/>
      <text x="260" y="72" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="700" letter-spacing="4" fill="#F5D58A">HEIRLOOM PARLOR CLUB</text>
      <text x="260" y="128" text-anchor="middle" font-family="Georgia, serif" font-size="44" font-weight="700" letter-spacing="3" fill="#FFF6E2">THE CLASSICS</text>
      <text x="260" y="168" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-style="italic" font-weight="700" fill="#F2CF7E">♠  ♥  Six Fine-Press Table Games  ♣  ♦</text>
    </svg>
  `;
  return encodeSvgDataUri(svg);
}

export function getMascotCameoFallbackDataUri(name: string, accentHex = '#7A1E29'): string {
  const clean = name.replace(/^(Captain|Capt\.|Professor|Prof\.)\s+/i, '').trim();
  const initial = escapeXml((clean.charAt(0) || 'R').toUpperCase());
  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(accentHex) ? accentHex : '#7A1E29';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
      <polygon points="28,6 68,6 90,28 90,68 68,90 28,90 6,68 6,28" fill="${safeAccent}" stroke="#F3D283" stroke-width="4"/>
      <polygon points="32,13 64,13 83,32 83,64 64,83 32,83 13,64 13,32" fill="#2A170E" stroke="#DFB257" stroke-width="1.6"/>
      <path d="M35 28 L42 20 L48 27 L54 20 L61 28 Z" fill="#F5D380"/>
      <text x="48" y="65" text-anchor="middle" font-family="Georgia, serif" font-size="38" font-weight="700" fill="#FAF0DA">${initial}</text>
    </svg>
  `;
  return encodeSvgDataUri(svg);
}

export function getVenueThumbFallbackDataUri(title: string, tintHex = '#2E1D13'): string {
  const safeTint = /^#[0-9a-fA-F]{3,8}$/.test(tintHex) ? tintHex : '#2E1D13';
  const safeTitle = escapeXml(title.slice(0, 28));
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 144" width="320" height="144">
      <rect width="320" height="144" fill="${safeTint}"/>
      <rect x="8" y="8" width="304" height="128" fill="none" stroke="#E4BC68" stroke-width="2"/>
      <text x="160" y="78" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#FAF0DA">${safeTitle}</text>
    </svg>
  `;
  return encodeSvgDataUri(svg);
}

export function getCachedOfflineSrcSync(url: string): string | undefined {
  return resolvedOfflineUrlCache.get(url);
}

async function blobToUsableUrl(blob: Blob): Promise<string> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const objUrl = URL.createObjectURL(blob);
      if (objUrl) return objUrl;
    } catch {
      // Fall back to base64 data URI below
    }
  }
  const ab =
    typeof blob.arrayBuffer === 'function'
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer();
  const bytes = new Uint8Array(ab);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(bin)}`;
}

export async function lookupCachedArrayBuffer(url: string): Promise<ArrayBuffer | null> {
  if (!url || typeof caches === 'undefined' || typeof caches.match !== 'function') {
    return null;
  }
  try {
    let resp = await caches.match(url);
    if (!resp && typeof window !== 'undefined' && window.location?.href) {
      const absUrl = new URL(url, window.location.href).href;
      resp = await caches.match(absUrl);
      if (!resp) {
        resp = await caches.match(absUrl, { ignoreSearch: true });
      }
    }
    if (!resp) {
      resp = await caches.match(url, { ignoreSearch: true });
    }
    if (!resp || !resp.ok) return null;
    return typeof resp.arrayBuffer === 'function'
      ? await resp.arrayBuffer()
      : await new Response(await resp.blob()).arrayBuffer();
  } catch {
    return null;
  }
}

export async function lookupCachedAssetUrl(url: string): Promise<string | null> {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) {
    return url || null;
  }
  const hit = resolvedOfflineUrlCache.get(url);
  if (hit) return hit;

  const inflight = pendingOfflineLookups.get(url);
  if (inflight) return inflight;

  const task = (async (): Promise<string | null> => {
    if (typeof caches === 'undefined' || typeof caches.match !== 'function') {
      return null;
    }
    try {
      let resp = await caches.match(url);
      if (!resp && typeof window !== 'undefined' && window.location?.href) {
        const absUrl = new URL(url, window.location.href).href;
        resp = await caches.match(absUrl);
        if (!resp) {
          resp = await caches.match(absUrl, { ignoreSearch: true });
        }
      }
      if (!resp || !resp.ok) return null;
      const blob = await resp.blob();
      const usable = await blobToUsableUrl(blob);
      resolvedOfflineUrlCache.set(url, usable);
      return usable;
    } catch {
      return null;
    } finally {
      pendingOfflineLookups.delete(url);
    }
  })();

  pendingOfflineLookups.set(url, task);
  return task;
}

export function resolveOfflineSafeImgSrc(url: string, fallbackDataUri: string): {
  src: string;
  deferredOfflineUrl: string | null;
} {
  if (!url) {
    return { src: fallbackDataUri, deferredOfflineUrl: null };
  }
  if (!isNavigatorOffline()) {
    return { src: url, deferredOfflineUrl: null };
  }
  const syncHit = resolvedOfflineUrlCache.get(url);
  if (syncHit) {
    return { src: syncHit, deferredOfflineUrl: null };
  }
  return { src: fallbackDataUri, deferredOfflineUrl: url };
}

export function hydrateOfflineSafeImages(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-fallback-src]').forEach((img) => {
    const fallback = img.dataset.fallbackSrc;
    if (fallback) {
      img.addEventListener(
        'error',
        () => {
          if (img.src !== fallback) {
            img.src = fallback;
          }
        },
        { once: true },
      );
    }
  });

  root.querySelectorAll<HTMLImageElement>('img[data-offline-src]').forEach((img) => {
    const targetUrl = img.dataset.offlineSrc;
    if (!targetUrl) return;
    void lookupCachedAssetUrl(targetUrl).then((cachedUrl) => {
      if (cachedUrl && img.isConnected) {
        img.removeAttribute('data-offline-src');
        img.src = cachedUrl;
      }
    });
  });
}

export async function loadOfflineSafeHtmlImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !url) return null;

  if (isNavigatorOffline()) {
    const cachedUrl = await lookupCachedAssetUrl(url);
    if (!cachedUrl) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = cachedUrl;
    });
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
