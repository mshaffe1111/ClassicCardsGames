import { DECKS_CATALOG, MASCOTS_CATALOG, WORLDS_CATALOG, getDeckDef, getMascotDef, getWorldDef } from '../core/catalog';
import type { DeckId, GameId, MascotId, WorldId } from '../core/types';
import { applyAppUpdate, checkForAppUpdate } from '../pwa/updater';
import { withAssetVersion } from '../scene/assetVersion';
import type { KeyboardFocusCue } from '../scene/TableStage';
import * as SaveStoreApi from '../storage/saveStore';
import type { FolioTabId } from './ParlorFolios';

export const START_SCREEN_CARD_ATLAS_URL = './art/decks_v3/vegas_jumbo_1974/atlas_52.webp';

/**
 * Resolves any public-folder relative asset (`./art/...`, `./textures/...`) against `document.baseURI`
 * so CSS custom properties evaluated inside `dist/assets/index-*.css` NEVER 404 to `/assets/art/...`!
 */
export function resolvePublicAssetUrl(relPath: string): string {
  const versioned = withAssetVersion(relPath);
  if (typeof document !== 'undefined' && document.baseURI && /^https?:/i.test(document.baseURI)) {
    try {
      return new URL(versioned, document.baseURI).href;
    } catch {
      // Fall back to relative versioned path
    }
  }
  return versioned;
}

export function getGameCoverArtUrl(gameId: GameId): string {
  return resolvePublicAssetUrl(`./art/game_covers/${gameId}.webp`);
}

// Persistent decoded Image caches so Chromium NEVER evicts deck or venue bitmaps before trays open ([BUG-051])
const retainedDeckThumbCache = new Map<string, HTMLImageElement>();
const retainedVenueThumbCache = new Map<string, HTMLImageElement>();
let deckThumbWarmScheduled = false;

export function warmDeckThumbsInBackground(immediate = false): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const warmOneDeck = (d: (typeof DECKS_CATALOG)[number], idx: number, highPriority: boolean) => {
    // Stage 4.11 + Stage 10E: ALWAYS warm the tiny pre-baked 140x196 `queen_thumb.webp` (~6.6 KB/deck)
    // plus bespoke `custom_photo` heirloom tuck/back plates instead of pulling multi-MB atlases into GPU RAM!
    const urls = d.isCustomPhoto
      ? [
          resolvePublicAssetUrl('./art/decks_v3/custom_photo/tuck_box.webp'),
          resolvePublicAssetUrl('./art/decks_v3/custom_photo/back.webp'),
        ]
      : [
          resolvePublicAssetUrl(d.plateDir ? `${d.plateDir}/queen_thumb.webp` : './art/decks_v3/vegas_jumbo_1974/queen_thumb.webp'),
          resolvePublicAssetUrl(d.artPath ?? (d.plateDir ? `${d.plateDir}/back.webp` : './art/decks_v3/vegas_jumbo_1974/back.webp')),
          resolvePublicAssetUrl(d.plateDir ? `${d.plateDir}/tuck_box.webp` : './art/decks_v3/vegas_jumbo_1974/tuck_box.webp'),
        ];
    for (const u of urls) {
      if (retainedDeckThumbCache.has(u)) continue;
      try {
        const im = new Image();
        if (highPriority && idx < 4 && 'fetchPriority' in im) {
          (im as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
        }
        im.decoding = 'async';
        im.src = u;
        retainedDeckThumbCache.set(u, im);
        void im.decode?.().catch(() => undefined);
      } catch {
        // non-fatal
      }
    }
  };
  if (immediate) {
    deckThumbWarmScheduled = true;
    DECKS_CATALOG.forEach((d, idx) => warmOneDeck(d, idx, true));
    return;
  }
  if (deckThumbWarmScheduled) return;
  deckThumbWarmScheduled = true;
  // Lightweight deferred warm (~66.7 KB total for all 10 Q♥ thumbs + backs + tucks)
  DECKS_CATALOG.forEach((d, idx) => {
    if (d.isCustomPhoto) return;
    window.setTimeout(() => warmOneDeck(d, idx, false), 900 + idx * 140);
  });
}

export function warmVenueThumbsInBackground(): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  for (const world of WORLDS_CATALOG) {
    try {
      const url = resolvePublicAssetUrl(world.backdropPath);
      if (retainedVenueThumbCache.has(url)) continue;
      const thumb = new Image();
      thumb.decoding = 'async';
      thumb.src = url;
      retainedVenueThumbCache.set(url, thumb);
      void thumb.decode?.().catch(() => undefined);
    } catch {
      // Non-fatal in jsdom
    }
  }
  // [Exec Driver C4 02_landscape_unified_setup_l998] Warm tiny 25KB head-cropped avatar.webp plates alongside venues
  // so Landscape Setup paints 10/10 seated & roster portraits immediately on Frame 1 (0 empty dark squares)!
  for (const mascot of MASCOTS_CATALOG) {
    try {
      const url = resolvePublicAssetUrl(mascot.artPath);
      if (retainedVenueThumbCache.has(url)) continue;
      const av = new Image();
      av.decoding = 'async';
      av.src = url;
      retainedVenueThumbCache.set(url, av);
      void av.decode?.().catch(() => undefined);
    } catch {
      // Non-fatal in jsdom
    }
  }
}

export function getWarmDeckThumbCacheSize(): number {
  return retainedDeckThumbCache.size;
}

export interface StartScreenAtlasSlice {
  code: string;
  col: number;
  row: number;
  rotDeg: number;
  txPx: number;
  tyPx: number;
  scale?: number;
}

export interface StartScreenGameBladeSpec {
  id: GameId;
  title: string;
  spineLabel: string;
  seatLabel: '1–4P' | '2–3P' | '2P' | '2–4P' | '2–6P' | '4P';
  cornerSuit: '♠' | '♥' | '♦' | '♣';
  suitTone: 'ink' | 'ruby';
  accentHex: string;
  enamelTop: string;
  enamelMid: string;
  enamelDeep: string;
  foilHex: string;
  fanTiltDeg: number;
  fanLiftPx: number;
  atlasSlices: readonly StartScreenAtlasSlice[];
}

// Exact 8x7 cell coordinates in public/art/decks_v3/vegas_jumbo_1974/atlas_52.webp (2048x2520, 256x360 per card)
// Stage 8 Spotlight: Texas Hold'em & Go Fish lead the top shelf (all 8 classics remain 1-tap playable!)
export const START_SCREEN_BLADES: readonly StartScreenGameBladeSpec[] = [
  {
    id: 'poker_holdem',
    title: 'Texas Hold’em',
    spineLabel: 'Poker',
    seatLabel: '2–6P',
    cornerSuit: '♠',
    suitTone: 'ink',
    accentHex: '#1D4F91',
    enamelTop: '#173f78',
    enamelMid: '#0c2448',
    enamelDeep: '#061329',
    foilHex: '#f7dc8e',
    fanTiltDeg: -9.5,
    fanLiftPx: 14,
    atlasSlices: [
      { code: 'A♠', col: 4, row: 1, rotDeg: -10, txPx: -12, tyPx: 2 },
      { code: 'A♥', col: 1, row: 3, rotDeg: 11, txPx: 12, tyPx: -2 },
    ],
  },
  {
    id: 'go_fish',
    title: 'Go Fish',
    spineLabel: 'Go Fish',
    seatLabel: '2–3P',
    cornerSuit: '♣',
    suitTone: 'ink',
    accentHex: '#1F7A8C',
    enamelTop: '#1a5363',
    enamelMid: '#103744',
    enamelDeep: '#081f29',
    foilHex: '#f4d382',
    fanTiltDeg: -5.8,
    fanLiftPx: 5,
    atlasSlices: [
      { code: '10♦', col: 2, row: 4, rotDeg: -12, txPx: -12, tyPx: 3 },
      { code: 'A♣', col: 3, row: 6, rotDeg: 9, txPx: 12, tyPx: -2 },
    ],
  },
  {
    id: 'classic_war',
    title: 'Classic War',
    spineLabel: 'War',
    seatLabel: '2P',
    cornerSuit: '♠',
    suitTone: 'ink',
    accentHex: '#A63429',
    enamelTop: '#811f28',
    enamelMid: '#59121a',
    enamelDeep: '#33080d',
    foilHex: '#f7d98e',
    fanTiltDeg: -3.2,
    fanLiftPx: 2,
    atlasSlices: [
      { code: 'K♥', col: 0, row: 3, rotDeg: -12, txPx: -12, tyPx: 2 },
      { code: 'A♠', col: 4, row: 1, rotDeg: 10, txPx: 12, tyPx: -2 },
    ],
  },
  {
    id: 'crazy_eights',
    title: 'Crazy Eights',
    spineLabel: 'Eights',
    seatLabel: '2–4P',
    cornerSuit: '♦',
    suitTone: 'ruby',
    accentHex: '#B87E1E',
    enamelTop: '#805018',
    enamelMid: '#58340c',
    enamelDeep: '#311b05',
    foilHex: '#ffe29c',
    fanTiltDeg: -1.1,
    fanLiftPx: 0,
    atlasSlices: [
      { code: '8♥', col: 3, row: 2, rotDeg: -11, txPx: -12, tyPx: 2 },
      { code: '8♠', col: 6, row: 0, rotDeg: 10, txPx: 12, tyPx: -2 },
    ],
  },
  {
    id: 'blackjack',
    title: 'Blackjack',
    spineLabel: '21',
    seatLabel: '1–4P',
    cornerSuit: '♠',
    suitTone: 'ink',
    accentHex: '#B5892E',
    enamelTop: '#2b2722',
    enamelMid: '#18161a',
    enamelDeep: '#0b0a0e',
    foilHex: '#ffe39a',
    fanTiltDeg: 1.1,
    fanLiftPx: 0,
    atlasSlices: [
      { code: 'A♠', col: 4, row: 1, rotDeg: -11, txPx: -12, tyPx: 2 },
      { code: 'J♠', col: 1, row: 1, rotDeg: 10, txPx: 12, tyPx: -2 },
    ],
  },
  {
    id: 'old_maid',
    title: 'Old Maid',
    spineLabel: 'Old Maid',
    seatLabel: '2–4P',
    cornerSuit: '♠',
    suitTone: 'ink',
    accentHex: '#843B74',
    enamelTop: '#582654',
    enamelMid: '#3b163a',
    enamelDeep: '#200a21',
    foilHex: '#f4d492',
    fanTiltDeg: 3.2,
    fanLiftPx: 2,
    atlasSlices: [
      { code: 'BACK', col: 4, row: 6, rotDeg: -12, txPx: -13, tyPx: 4, scale: 0.94 },
      { code: 'Q♠', col: 2, row: 1, rotDeg: 5, txPx: 7, tyPx: -2, scale: 1.05 },
    ],
  },
  {
    id: 'gin_rummy',
    title: 'Gin Rummy',
    spineLabel: 'Gin',
    seatLabel: '2P',
    cornerSuit: '♥',
    suitTone: 'ruby',
    accentHex: '#25734B',
    enamelTop: '#185339',
    enamelMid: '#0e3826',
    enamelDeep: '#071f15',
    foilHex: '#f5d484',
    fanTiltDeg: 5.8,
    fanLiftPx: 5,
    atlasSlices: [
      { code: '10♥', col: 5, row: 2, rotDeg: -14, txPx: -16, tyPx: 4, scale: 0.90 },
      { code: 'J♥', col: 6, row: 2, rotDeg: 0, txPx: 0, tyPx: -2, scale: 0.96 },
      { code: 'Q♥', col: 7, row: 2, rotDeg: 14, txPx: 16, tyPx: 4, scale: 0.90 },
    ],
  },
  {
    id: 'hearts',
    title: 'Hearts',
    spineLabel: 'Hearts',
    seatLabel: '4P',
    cornerSuit: '♥',
    suitTone: 'ruby',
    accentHex: '#9E2434',
    enamelTop: '#74182e',
    enamelMid: '#4e0e1e',
    enamelDeep: '#2b0610',
    foilHex: '#f9d79b',
    fanTiltDeg: 9.5,
    fanLiftPx: 14,
    atlasSlices: [
      { code: 'A♥', col: 1, row: 3, rotDeg: -11, txPx: -12, tyPx: 3 },
      { code: 'Q♠', col: 2, row: 1, rotDeg: 9, txPx: 12, tyPx: -2 },
    ],
  },
];

let preloadedCoversDone = false;
let activeStartScreenAbort: AbortController | null = null;

function ensureGameCoversPreloaded(): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  if (!preloadedCoversDone) {
    preloadedCoversDone = true;
    if (typeof document !== 'undefined') {
      const rs = document.documentElement.style;
      rs.setProperty('--tex-leather', `url('${resolvePublicAssetUrl('./textures/pebbled_leather_albedo.webp')}')`);
      rs.setProperty('--tex-walnut', `url('${resolvePublicAssetUrl('./textures/walnut_wood.jpg')}')`);
      rs.setProperty('--tex-linen', `url('${resolvePublicAssetUrl('./textures/card_linen.jpg')}')`);
    }
    for (const blade of START_SCREEN_BLADES) {
      try {
        const cov = new Image();
        cov.decoding = 'sync';
        cov.src = getGameCoverArtUrl(blade.id);
        void cov.decode?.().catch(() => undefined);
      } catch {
        // Non-fatal in jsdom
      }
    }
    // [BUG-VS1-09] NEVER eagerly preload all 6 WORLDS_CATALOG full-res backdrops on cold Start Screen boot!
    // Venue thumbs now warm strictly on-demand via `warmVenueThumbsInBackground()` when Venues folio opens.
  }
}

/**
 * Legacy synthetic WebAudio noise scrub retired — AudioEngine's 160 kbps `playLobbyFanTick`
 * (bound via `data-active-index` MutationObserver in `main.ts`) delivers real linen cardstock foley!
 */
function playSubtleCardScrubTick(_muted: boolean): void {
  // Handled by AudioEngine.playLobbyFanTick via data-active-index observer
}

/**
 * Renders crisp real playing-card artwork sliced directly from the rebuilt
 * `vegas_jumbo_1974` 8×7 atlas (`./art/decks_v3/vegas_jumbo_1974/atlas_52.webp`),
 * cache-busted in live builds via `withAssetVersion` so cards never render blank.
 */
export function renderStartCardAtlasMarkup(
  spec: StartScreenGameBladeSpec,
  atlasUrl: string = withAssetVersion(START_SCREEN_CARD_ATLAS_URL),
  options?: { omitImage?: boolean },
): string {
  const countCls = spec.atlasSlices.length >= 3 ? 'is-trio' : 'is-duo';
  const bgPrefix = options?.omitImage ? '' : `background-image:url('${esc(atlasUrl)}');`;
  return `
    <span class="collector-card-art ${countCls}" data-card-art-game="${spec.id}" aria-hidden="true">
      ${spec.atlasSlices
        .map((s, idx) => {
          const xPct = ((s.col / 7) * 100).toFixed(4);
          const yPct = ((s.row / 6) * 100).toFixed(4);
          const sc = s.scale ?? 1;
          return `<span
            class="collector-card-art__slice"
            data-atlas-card="${esc(s.code)}"
            style="${bgPrefix}--atlas-x:${xPct}%;--atlas-y:${yPct}%;--slice-rot:${s.rotDeg}deg;--slice-tx:${s.txPx}px;--slice-ty:${s.tyPx}px;--slice-scale:${sc};z-index:${idx + 1};"
          ></span>`;
        })
        .join('')}
    </span>
  `;
}

interface StartUtilityTabSpec {
  utilId: 'worlds' | 'partners' | 'decks' | 'rules_daily' | 'audio';
  folioTab: FolioTabId;
  label: string;
  ariaLabel: string;
}

const START_CORNER_UTILITY_TABS: readonly StartUtilityTabSpec[] = [
  {
    utilId: 'rules_daily',
    folioTab: 'daily',
    label: 'Daily',
    ariaLabel: 'Daily Challenge and Trophies',
  },
  {
    utilId: 'audio',
    folioTab: 'settings',
    label: 'Settings',
    ariaLabel: 'Settings and Audio',
  },
];

function shortDeckCallout(name: string): string {
  return name
    .replace(/^Vegas Strip Jumbo '74$/i, "Vegas '74")
    .replace(/^House of Ten\s*[—-].*$/i, 'House of Ten')
    .replace(/^Shibuya 1989.*$/i, "Shibuya '89")
    .replace(/^Edo Ukiyo-e Woodblock$/i, 'Edo Woodblock')
    .replace(/^1962 Golden-Age Pulp Comic$/i, "Pulp '62")
    .replace(/^1950s Sailor Tattoo Flash$/i, 'Sailor Flash')
    .replace(/^Oaxaca Loteria Woodcut$/i, 'Loteria')
    .replace(/^1958 Cyanotype Blueprint$/i, "Cyanotype '58")
    .replace(/^1972 Risograph Folk Garden$/i, "Risograph '72")
    .replace(/^1898 Mucha Art Nouveau$/i, 'Mucha 1898')
    .replace(/^Hoyle Heritage.*$/i, 'Hoyle Linen')
    .replace(/^Custom.*Photo$/i, 'My Photo')
    .replace(/\s*\(.*\)$/, '');
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface StartScreenHubContext {
  worldId: WorldId;
  deckId: DeckId;
  leadPartnerId: MascotId;
  dailyStreak: number;
  featuredGameId?: GameId;
  resumableMatch?: {
    gameId: GameId;
    gameTitle: string;
    sublabel?: string;
  } | null;
  isMusicPaused?: boolean;
  isMasterMuted?: boolean;
}

function renderUtilityIconSvg(utilId: StartUtilityTabSpec['utilId']): string {
  switch (utilId) {
    case 'worlds':
      return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M3 15l5.2-4.4 4.1 3.6 2.8-2.4L21 16.5"/><circle cx="16.2" cy="9" r="1.4" fill="currentColor" stroke="none"/></svg>`;
    case 'partners':
      return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.2" r="3.8"/><path d="M4.8 19.6c1.1-3.7 3.7-5.6 7.2-5.6s6.1 1.9 7.2 5.6"/></svg>`;
    case 'decks':
      return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="4" width="11.5" height="15.5" rx="2"/><path d="M4.5 7.5v11a2 2 0 0 0 2 2h9.5"/></svg>`;
    case 'rules_daily':
      return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1-4.4-4.3 6.1-.9z"/></svg>`;
    case 'audio':
      return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
  }
}

function renderCornerTuneSvg(): string {
  return `<svg class="collector-game-card__tune-svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2.2" fill="currentColor"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="15" cy="17" r="2.2" fill="currentColor"/></svg>`;
}

function renderUpdateIconSvg(): string {
  return `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`;
}

function renderFullscreenIconSvg(isFullscreen: boolean): string {
  return isFullscreen
    ? `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><polyline points="14 20 14 14 20 14"/><polyline points="10 4 10 10 4 10"/></svg>`
    : `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><polyline points="21 15 21 21 15 21"/><polyline points="3 9 3 3 9 3"/></svg>`;
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const docAny = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement ?? docAny.webkitFullscreenElement ?? null;
}

export function renderStartScreenHub(
  uiRoot: HTMLElement,
  context: StartScreenHubContext,
  callbacks: {
    onSelectGame: (gameId: GameId) => void;
    onQuickDeal?: (gameId: GameId) => void;
    onResumeMatch?: () => void;
    onToggleMute?: () => boolean;
    onToggleMusicPause?: () => boolean;
    onOpenFolio: (tab: FolioTabId) => void;
    onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
    getLobbySpatialAnchors?: () => Array<{
      kind: 'rival' | 'deck_tuck_box' | 'venue_window';
      screenX: number;
      screenY: number;
      radiusPx: number;
    }>;
  },
): void {
  const atlasUrl = withAssetVersion(START_SCREEN_CARD_ATLAS_URL);
  ensureGameCoversPreloaded();

  const world = getWorldDef(context.worldId);
  const deck = getDeckDef(context.deckId);
  const leadRival = getMascotDef(context.leadPartnerId);
  const shortWorldName = world.name
    .replace(/^Rainy Orient Express Pullman$/i, 'Pullman Express')
    .replace(/^Sunlit\s+/i, '')
    .replace(/^Grandma's\s+Morning\s+Kitchen$/i, 'Kitchen')
    .replace(/^Grandma's\s+/i, '')
    .replace(/^Abyssal\s+/i, '')
    .replace(/\s+Gallery$/i, '')
    .replace(/^Velvet Parlor\s*\/\s*Classic Club$/i, 'Velvet Club')
    .replace(/^Midnight\s+/i, '');
  const venueSpaceIdx = shortWorldName.indexOf(' ');
  const venueHtml = /^Glass\s+Conservatory$/i.test(shortWorldName)
    ? `<span class="start-hub__club-venue-ext">Glass </span>Conservatory`
    : venueSpaceIdx > 0
      ? `${esc(shortWorldName.slice(0, venueSpaceIdx))}<span class="start-hub__club-venue-ext">${esc(shortWorldName.slice(venueSpaceIdx))}</span>`
      : esc(shortWorldName);
  const shortDeck = shortDeckCallout(deck.name);
  const shortRival = leadRival.name
    .replace(/^Captain\s+/i, 'Capt. ')
    .replace(/^Professor\s+/i, 'Prof. ');
  let isMuted = Boolean(context.isMasterMuted);

  // Default to center-balanced flagship card (index 3: Texas Hold'em beside Blackjack & Go Fish) or honor explicit featuredGameId
  const initialIdx = context.featuredGameId
    ? Math.max(0, START_SCREEN_BLADES.findIndex((b) => b.id === context.featuredGameId))
    : 3;
  let featuredIdx = initialIdx;
  let featuredGame: StartScreenGameBladeSpec = START_SCREEN_BLADES[featuredIdx] ?? START_SCREEN_BLADES[0];

  const renderUtilButton = (u: StartUtilityTabSpec) => `
    <button
      type="button"
      class="bookcloth-util-tab start-util-glyph start-util-glyph--${u.utilId}"
      data-testid="lobby-util-${u.utilId}"
      data-lobby-util="${u.utilId}"
      data-folio-tab="${u.folioTab}"
      data-open-folio="${u.folioTab}"
      aria-label="${esc(u.ariaLabel)}"
      title="${esc(u.ariaLabel)}"
    >
      ${renderUtilityIconSvg(u.utilId)}
      <span class="bookcloth-util-tab__label">${esc(u.label)}</span>
    </button>
  `;

  const renderWorldHotspot = (opts: {
    utilId: 'worlds' | 'partners' | 'decks';
    folioTab: FolioTabId;
    kicker: string;
    valueHtml: string;
    ariaLabel: string;
  }) => `
    <button
      type="button"
      class="start-setup-seg start-setup-seg--${opts.utilId}"
      data-testid="lobby-util-${opts.utilId}"
      data-lobby-util="${opts.utilId}"
      data-folio-tab="${opts.folioTab}"
      data-open-folio="${opts.folioTab}"
      aria-label="${esc(opts.ariaLabel)}"
      title="${esc(opts.ariaLabel)}"
    >
      <span class="start-setup-seg__icon" aria-hidden="true">${renderUtilityIconSvg(opts.utilId)}</span>
      <span class="start-setup-seg__copy">
        <span class="start-setup-seg__kicker">${esc(opts.kicker)}</span>
        <span class="start-setup-seg__value${opts.utilId === 'worlds' ? ' start-hub__club-venue' : ''}">${opts.valueHtml}</span>
      </span>
      <span class="start-setup-seg__chev" aria-hidden="true">▾</span>
    </button>
  `;

  const renderMuteSvg = (muted: boolean) =>
    muted
      ? `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.8L12.5 18.5V5.5L7.8 9.5H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>`
      : `<svg class="start-util-glyph__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.8L12.5 18.5V5.5L7.8 9.5H4z"/><path d="M16 8.8a4.6 4.6 0 0 1 0 6.4M18.8 6.2a8.2 8.2 0 0 1 0 11.6"/></svg>`;

  const quickMuteHtml = callbacks.onToggleMute
    ? `
      <button
        type="button"
        class="start-micro-icon ${isMuted ? 'is-off' : ''}"
        data-testid="lobby-quick-mute"
        aria-pressed="${isMuted ? 'true' : 'false'}"
        aria-label="${isMuted ? 'Unmute Sound' : 'Mute Sound'}"
        title="${isMuted ? 'Unmute Sound' : 'Quick Mute'}"
      >
        <span class="start-micro-icon__glyph">${renderMuteSvg(isMuted)}</span>
      </button>
    `
    : '';

  const resumeBtnHtml =
    context.resumableMatch && callbacks.onResumeMatch
      ? `
        <button
          type="button"
          class="start-hub__resume-btn"
          data-testid="start-resume-btn"
          aria-label="Resume ${esc(context.resumableMatch.gameTitle)}"
        >
          <span class="start-hub__resume-diamond" aria-hidden="true">◈</span>
          <span class="start-hub__resume-text">Resume ${esc(context.resumableMatch.gameTitle)}</span>
          <span class="start-hub__resume-arrow" aria-hidden="true">▸</span>
        </button>
      `
      : '';

  const careerPillHtml = (() => {
    let bankroll = 1000;
    let tourLabel = 'Park Bench Regular';
    let bossCount = 0;
    let hotStreakMult = 1;
    try {
      const api = SaveStoreApi as unknown as {
        loadSaveState?: () => {
          career?: {
            defeatedVenueBosses?: string[];
            hotStreakMultiplier?: number;
          };
          clubCareer?: {
            defeatedVenueBosses?: string[];
            hotStreakMultiplier?: number;
          };
        };
        getCareerSnapshot?: (s?: unknown) => {
          clubBankroll?: number;
          tourStopName?: string;
          careerTier?: string;
          defeatedVenueBosses?: string[];
          hotStreakMultiplier?: number;
        };
      };
      const rawSave = typeof api.loadSaveState === 'function' ? api.loadSaveState() : undefined;
      const snap =
        typeof api.getCareerSnapshot === 'function'
          ? api.getCareerSnapshot(rawSave)
          : null;
      if (snap && typeof snap.clubBankroll === 'number' && Number.isFinite(snap.clubBankroll)) {
        bankroll = Math.max(0, Math.round(snap.clubBankroll * 100) / 100);
      }
      const rawTour = snap?.tourStopName || snap?.careerTier;
      if (rawTour && rawTour.trim()) {
        tourLabel = rawTour.trim();
      }
      const bosses =
        snap?.defeatedVenueBosses ??
        rawSave?.career?.defeatedVenueBosses ??
        rawSave?.clubCareer?.defeatedVenueBosses ??
        [];
      if (Array.isArray(bosses)) bossCount = Math.min(6, bosses.length);
      const mult =
        snap?.hotStreakMultiplier ??
        rawSave?.career?.hotStreakMultiplier ??
        rawSave?.clubCareer?.hotStreakMultiplier ??
        1;
      if (typeof mult === 'number' && Number.isFinite(mult) && mult > 1) {
        hotStreakMult = mult;
      }
    } catch {
      // Non-fatal in minimal test environments
    }
    let nextBossTag = '';
    try {
      const nb = SaveStoreApi.getNextBossTourChallengeConfig?.();
      if (nb) {
        const rmClean = nb.roomTitle.replace(/\s+(?:Amateur|Regular|Circuit|Classic|Invitational|High-Roller)$/i, '').replace(/^Morning\s+/i, '');
        const bFirst = nb.bossName.split(/\s+/)[0] ?? nb.bossName;
        nextBossTag = nb.alreadyCrowned ? `♛ 6/6 Crowned` : `Next Boss: ${bFirst} (${rmClean})`;
      }
    } catch {
      // Optional in minimal harness
    }
    const shortTour = tourLabel
      .replace(/\s+Regular$/i, ' Tour')
      .replace(/^Grandma's\s+/i, '');
    const hasBankCents = Math.abs(bankroll - Math.round(bankroll)) > 0.001;
    const bankrollFormatted = hasBankCents
      ? `$${bankroll.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `$${Math.round(bankroll).toLocaleString('en-US')}`;
    return `
      <button
        type="button"
        class="start-career-pill"
        data-testid="start-career-pill"
        data-folio-tab="career"
        data-lobby-util="rules_daily"
        aria-label="Club Career: ${bankrollFormatted} bankroll, ${esc(tourLabel)}, ${bossCount} of 6 Club Bosses defeated${nextBossTag ? `, ${nextBossTag}` : ''}"
      >
        <span class="start-career-pill__gem" aria-hidden="true">◆</span>
        <span class="start-career-pill__bank" data-testid="start-career-bankroll">${bankrollFormatted}</span>
        <span class="start-career-pill__sep" aria-hidden="true">·</span>
        <span class="start-career-pill__tour">${esc(shortTour)}</span>
        <span class="start-career-pill__sep" aria-hidden="true">·</span>
        <span class="start-career-pill__bosses" data-testid="start-boss-trophies-count" title="${bossCount}/6 Venue Boss Trophies">♛ ${bossCount}/6</span>
        ${nextBossTag ? `<span class="start-career-pill__sep" aria-hidden="true">·</span><span class="start-career-pill__next-boss" data-testid="start-next-boss-label">${esc(nextBossTag)}</span>` : ''}
        ${hotStreakMult > 1 ? `<span class="start-career-pill__streak" data-testid="start-career-streak"><svg class="streak-flame-svg" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8.7 1.3c.2 2.2-1.4 3.5-2.3 4.8-.9 1.2-1.2 2.5-.6 3.7.4.8 1.2 1.3 2.1 1.3 1.4 0 2.3-1.1 2.1-2.5-.1-.7-.5-1.3-.9-1.8 1.5.5 2.9 1.9 2.9 4.1 0 2.3-1.9 4.1-4.3 4.1S3.4 13.2 3.4 10.6c0-2.5 1.8-4.7 3.3-6.5.9-1.1 1.6-2 2-2.8Z"/></svg> ${hotStreakMult}×</span>` : ''}
        <span class="start-career-pill__arrow" aria-hidden="true">▸</span>
      </button>
    `;
  })();

  const sideFor = (idx: number, activeIdx: number): 'left' | 'center' | 'right' => {
    if (idx === activeIdx) return 'center';
    return idx < activeIdx ? 'left' : 'right';
  };

  const visFor = (_idx: number, _activeIdx: number): 'full' | 'peek' | 'off' => 'full';

  uiRoot.innerHTML = `
    <section
      class="start-hub start-hub--diorama start-hub--flagship start-hub--s4 ${resumeBtnHtml ? 'has-resumable' : ''}"
      data-world-id="${esc(world.id)}"
      aria-label="Classic Card Games Lobby"
      data-testid="start-screen-hub"
      style="--atlas-url:url('${esc(atlasUrl)}');"
    >
      <h1 class="sr-only">CLASSIC CARD GAMES — THE CLASSICS</h1>

      <header class="start-hub__topbar start-hub__topbar--s4">
        <div class="start-hub__brand-cluster">
          <div class="start-hub__club-mark start-hub__club-mark--s4" data-testid="start-club-mark">
            <span class="sr-only">THE CLASSICS — CLASSIC CARD GAMES</span>
            <span class="start-hub__crest-eyebrow" aria-hidden="true">
              <span class="start-hub__crest-rule start-hub__crest-rule--left"></span>
              <span class="start-hub__crest-pip start-hub__crest-pip--gold">♠</span>
              <span class="start-hub__crest-pip start-hub__crest-pip--ruby">♥</span>
              <span class="start-hub__crest-the">CLASSIC</span>
              <span class="start-hub__crest-pip start-hub__crest-pip--ruby">♦</span>
              <span class="start-hub__crest-pip start-hub__crest-pip--gold">♣</span>
              <span class="start-hub__crest-rule start-hub__crest-rule--right"></span>
            </span>
            <span class="start-hub__club-title start-hub__club-wordmark" data-text="CARD GAMES" aria-hidden="true">CARD GAMES</span>
            <span class="sr-only start-venue-whisper" data-testid="start-venue-whisper">${esc(shortWorldName)} · ${esc(shortRival)}</span>
          </div>
        </div>

        <nav class="start-hub__utilities start-hub__utilities--s4" aria-label="Club Quick Controls">
          <div class="start-hub__utilities-left">
            ${renderUtilButton(START_CORNER_UTILITY_TABS[0])}
            <button
              type="button"
              class="start-util-glyph start-util-glyph--fullscreen"
              data-testid="start-fullscreen-btn"
              data-fullscreen-state="${getFullscreenElement() ? 'on' : 'off'}"
              aria-pressed="${getFullscreenElement() ? 'true' : 'false'}"
              aria-label="${getFullscreenElement() ? 'Exit Fullscreen' : 'Enter Fullscreen'}"
              title="${getFullscreenElement() ? 'Exit Fullscreen' : 'Maximize Fullscreen'}"
            >
              <span class="start-fullscreen-glyph">${renderFullscreenIconSvg(Boolean(getFullscreenElement()))}</span>
              <span class="bookcloth-util-tab__label start-fullscreen-label">${getFullscreenElement() ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>
          <div class="start-hub__utilities-right">
            ${renderUtilButton(START_CORNER_UTILITY_TABS[1])}
            <button
              type="button"
              class="start-util-glyph start-util-glyph--updates"
              data-testid="start-check-updates-btn"
              data-update-status="idle"
              aria-live="polite"
              aria-label="Check for Updates"
              title="Check for Updates"
            >
              ${renderUpdateIconSvg()}
              <span class="start-update-status-label" data-testid="start-update-status-label">Check for Updates</span>
            </button>
            ${quickMuteHtml}
          </div>
        </nav>
        <div class="start-hub__status-toast" data-testid="start-fullscreen-toast" role="status" aria-live="polite" hidden></div>
      </header>

      <div class="start-hub__command-deck" data-testid="start-command-deck">
        ${resumeBtnHtml ? `<div class="start-hub__resume-row">${resumeBtnHtml}</div>` : ''}

        <div class="start-hub__game-gallery-wrap">
          <button
            type="button"
            class="start-hub__fan-nudge start-hub__fan-nudge--prev"
            data-fan-prev="1"
            data-testid="start-fan-prev"
            aria-label="Previous game"
            ${featuredIdx <= 0 ? 'disabled' : ''}
          >‹</button>

          <div
            class="start-hub__blades-grid start-hub__card-fan start-hub__game-rail"
            role="list"
            aria-label="Choose a Card Game to Play"
            data-testid="start-game-fan"
            data-active-index="${featuredIdx}"
            style="--active-index:${featuredIdx};--fan-count:${START_SCREEN_BLADES.length};"
          >
            ${START_SCREEN_BLADES.map((b, idx) => {
              const isFeat = idx === featuredIdx;
              const side = sideFor(idx, featuredIdx);
              const vis = visFor(idx, featuredIdx);
              const dist = Math.abs(idx - featuredIdx);
              const zOrder = 24 - dist * 3;
              const coverUrl = getGameCoverArtUrl(b.id);
              const isResumableThisGame = Boolean(
                context.resumableMatch && context.resumableMatch.gameId === b.id,
              );
              return `
                <div
                  class="collector-game-card-slot s4-game-slot ${isFeat ? 'is-featured' : ''} ${isResumableThisGame ? 'is-resumable-game' : ''}"
                  role="listitem"
                  data-card-slot="${b.id}"
                  data-fan-side="${side}"
                  data-fan-vis="${vis}"
                  style="--blade-spine:${b.accentHex};--card-enamel-top:${b.enamelTop};--card-enamel-mid:${b.enamelMid};--card-enamel-deep:${b.enamelDeep};--card-foil:${b.foilHex};--fan-index:${idx};--fan-dist:${dist};--fan-z:${zOrder};"
                >
                  <button
                    type="button"
                    class="bookcloth-blade collector-game-card collector-game-card--illustrated s4-game-card ${isFeat ? 'is-featured' : ''}"
                    data-testid="lobby-game-${b.id}"
                    data-game-id="${b.id}"
                    data-select-game="${b.id}"
                    data-blade-index="${idx}"
                    data-fan-side="${side}"
                    aria-pressed="${isFeat ? 'true' : 'false'}"
                    aria-label="${esc(b.title)} (${esc(b.seatLabel)})"
                    style="background-image:url('${esc(coverUrl)}');background-size:cover;background-position:center;"
                  >
                    <img
                      class="collector-game-card__artwork"
                      src="${esc(coverUrl)}"
                      alt=""
                      loading="eager"
                      decoding="sync"
                      fetchpriority="high"
                      draggable="false"
                      aria-hidden="true"
                    />
                    <span class="s4-game-card__scrim" aria-hidden="true"></span>
                    ${isResumableThisGame ? '<span class="s4-game-card__resume-ribbon" aria-hidden="true">RESUME</span>' : ''}
                    <span class="s4-game-card__selected-pill" aria-hidden="true">★</span>
                    <span class="bookcloth-blade__seats s4-game-card__seats">${esc(b.seatLabel)}</span>
                    <span class="collector-game-card__atlas-seal sr-only" aria-hidden="true">${renderStartCardAtlasMarkup(b, atlasUrl, { omitImage: true })}</span>
                    <span class="s4-game-card__footer">
                      <span class="bookcloth-blade__title s4-game-card__title">
                        <span class="s4-title-short">${esc(
                          b.id === 'poker_holdem'
                            ? 'Hold’em'
                            : b.id === 'classic_war'
                              ? 'War'
                              : b.id === 'crazy_eights'
                                ? 'Crazy 8s'
                                : b.id === 'gin_rummy'
                                  ? 'Gin'
                                  : b.title,
                        )}</span>
                        <span class="s4-title-full">${esc(b.title)}</span>
                      </span>
                    </span>
                  </button>
                </div>
              `;
            }).join('')}
          </div>

          <button
            type="button"
            class="start-hub__fan-nudge start-hub__fan-nudge--next"
            data-fan-next="1"
            data-testid="start-fan-next"
            aria-label="Next game"
            ${featuredIdx >= START_SCREEN_BLADES.length - 1 ? 'disabled' : ''}
          >›</button>
        </div>

        <div class="start-hub__controls-bar">
          <div class="start-hub__career-row">${careerPillHtml}</div>
          <nav class="start-setup-bar" aria-label="Table Setup" data-testid="start-setup-bar">
            ${renderWorldHotspot({
              utilId: 'worlds',
              folioTab: 'worlds_decks',
              kicker: 'Venue',
              valueHtml: venueHtml,
              ariaLabel: `Change Venue (${shortWorldName})`,
            })}
            ${renderWorldHotspot({
              utilId: 'partners',
              folioTab: 'partners',
              kicker: 'Rival',
              valueHtml: esc(shortRival),
              ariaLabel: `Change Rival (${shortRival})`,
            })}
            ${renderWorldHotspot({
              utilId: 'decks',
              folioTab: 'decks',
              kicker: 'Deck',
              valueHtml: esc(shortDeck),
              ariaLabel: `Change Deck (${deck.name})`,
            })}
          </nav>

          <div class="start-cta-row">
            <button
              type="button"
              class="start-play-cta"
              data-testid="start-play-cta"
              aria-label="Play ${esc(featuredGame.title)}"
            >
              <span class="start-play-cta__tri" aria-hidden="true">▶</span>
              <span class="start-play-cta__label" data-testid="start-play-cta-label">Play ${esc(featuredGame.title)}</span>
            </button>
            <button
              type="button"
              class="start-setup-cta"
              data-testid="start-setup-btn"
              aria-label="Table Setup and Rules for ${esc(featuredGame.title)}"
            >
              <span class="start-setup-cta__icon" aria-hidden="true">${renderCornerTuneSvg()}</span>
              <span class="start-setup-cta__label">Table Setup</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  `;

  const fanEl = uiRoot.querySelector<HTMLElement>('[data-testid="start-game-fan"]');
  const playCtaBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-play-cta"]');
  const playCtaLabel = uiRoot.querySelector<HTMLElement>('[data-testid="start-play-cta-label"]');
  const setupBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-setup-btn"]');
  const fanPrevBtn = uiRoot.querySelector<HTMLButtonElement>('[data-fan-prev]');
  const fanNextBtn = uiRoot.querySelector<HTMLButtonElement>('[data-fan-next]');

  const scrollFeaturedCardIntoView = (slotEl: HTMLElement | null) => {
    if (!slotEl || typeof slotEl.scrollIntoView !== 'function') return;
    try {
      slotEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    } catch {
      // jsdom or older browsers without scrollIntoView options
    }
  };

  const setFeaturedGame = (gameId: GameId, opts?: { playTick?: boolean; scrollIntoView?: boolean }) => {
    const nextIdx = START_SCREEN_BLADES.findIndex((b) => b.id === gameId);
    if (nextIdx < 0) return;
    const found = START_SCREEN_BLADES[nextIdx];
    const changed = featuredIdx !== nextIdx;
    featuredIdx = nextIdx;
    featuredGame = found;
    if (fanEl) {
      fanEl.dataset.activeIndex = String(nextIdx);
      fanEl.style.setProperty('--active-index', String(nextIdx));
    }
    if (fanPrevBtn) fanPrevBtn.disabled = nextIdx <= 0;
    if (fanNextBtn) fanNextBtn.disabled = nextIdx >= START_SCREEN_BLADES.length - 1;
    let matchedSlot: HTMLElement | null = null;
    uiRoot.querySelectorAll<HTMLElement>('[data-card-slot]').forEach((slotEl, idx) => {
      const isMatch = idx === nextIdx;
      const side = sideFor(idx, nextIdx);
      const vis = visFor(idx, nextIdx);
      const dist = Math.abs(idx - nextIdx);
      const zOrder = 24 - dist * 3;
      if (isMatch) matchedSlot = slotEl;
      slotEl.classList.toggle('is-featured', isMatch);
      slotEl.dataset.fanSide = side;
      slotEl.dataset.fanVis = vis;
      slotEl.style.setProperty('--fan-dist', String(dist));
      slotEl.style.setProperty('--fan-z', String(zOrder));
      const cardBtn = slotEl.querySelector<HTMLButtonElement>('[data-game-id]');
      if (cardBtn) {
        cardBtn.classList.toggle('is-featured', isMatch);
        cardBtn.dataset.fanSide = side;
        cardBtn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      }
    });
    if (playCtaBtn) {
      playCtaBtn.setAttribute('aria-label', `Play ${found.title}`);
    }
    if (playCtaLabel) {
      playCtaLabel.textContent = `Play ${found.title}`;
    }
    if (setupBtn) {
      setupBtn.setAttribute('aria-label', `Setup and Rules for ${found.title}`);
    }
    if (opts?.scrollIntoView) {
      scrollFeaturedCardIntoView(matchedSlot);
    }
    if (changed && opts?.playTick) {
      playSubtleCardScrubTick(isMuted);
    }
  };

  // Center initial featured card smoothly inside horizontal rail on Portrait
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      const initialSlot = uiRoot.querySelector<HTMLElement>(`[data-card-slot="${featuredGame.id}"]`);
      if (initialSlot && fanEl && fanEl.scrollWidth > fanEl.clientWidth + 8) {
        const targetScroll = initialSlot.offsetLeft - (fanEl.clientWidth - initialSlot.clientWidth) * 0.5;
        fanEl.scrollLeft = Math.max(0, Math.round(targetScroll));
      }
    });
  }

  // Clean up any previous Start Screen window drag listeners before mounting fresh ones
  activeStartScreenAbort?.abort();
  activeStartScreenAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const hubSignal = activeStartScreenAbort?.signal;

  // Horizontal thumb-scrubbing across the 6-card curved fan + bulletproof upward flick-to-deal (mouse & touch)!
  interface ActiveCardDrag {
    gameId: GameId;
    btn: HTMLButtonElement;
    slotEl: HTMLElement | null;
    pointerId: number;
    startX: number;
    startY: number;
    isTuneTap: boolean;
    scrubActive: boolean;
    committed: boolean;
    targetGameId: GameId;
  }
  let activeDrag: ActiveCardDrag | null = null;
  let suppressNextClick = false;

  const resolveGameAtPoint = (clientX: number, clientY?: number): GameId | null => {
    if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function' && typeof clientY === 'number' && Number.isFinite(clientY)) {
      const hitEl = document.elementFromPoint(clientX, clientY);
      const cardBtn = hitEl?.closest?.<HTMLElement>('[data-game-id]');
      const hitId = cardBtn?.dataset?.gameId as GameId | undefined;
      if (hitId && START_SCREEN_BLADES.some((b) => b.id === hitId)) {
        return hitId;
      }
    }
    if (!fanEl) return null;
    const rect = fanEl.getBoundingClientRect();
    if (rect.width <= 1) return null;
    const cs = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' ? window.getComputedStyle(fanEl) : null;
    if (cs?.display === 'grid' && typeof clientY === 'number' && Number.isFinite(clientY) && rect.height > 1) {
      const cols = 2;
      const rows = Math.max(1, Math.ceil(START_SCREEN_BLADES.length / cols));
      const col = Math.max(0, Math.min(cols - 1, Math.floor(((clientX - rect.left) / rect.width) * cols)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor(((clientY - rect.top) / rect.height) * rows)));
      return START_SCREEN_BLADES[row * cols + col]?.id ?? null;
    }
    const frac = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const idx = Math.floor(frac * START_SCREEN_BLADES.length);
    return START_SCREEN_BLADES[idx]?.id ?? null;
  };

  const resetDragVisuals = (drag: ActiveCardDrag | null) => {
    if (!drag) return;
    drag.slotEl?.style.removeProperty('--flick-lift');
    drag.btn.classList.remove('is-flick-lifting');
    fanEl?.classList.remove('is-scrubbing');
  };

  const commitQuickDeal = (drag: ActiveCardDrag) => {
    if (drag.committed) return;
    drag.committed = true;
    suppressNextClick = true;
    resetDragVisuals(drag);
    const dealId = drag.targetGameId;
    drag.btn.classList.add('is-flick-dealing');
    activeDrag = null;
    (callbacks.onQuickDeal ?? callbacks.onSelectGame)(dealId);
  };

  const handleDragMove = (e: PointerEvent | MouseEvent) => {
    if (fanEl) {
      const rect = fanEl.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1) {
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        fanEl.style.setProperty('--sheen-x', `${(nx * 100).toFixed(1)}%`);
        fanEl.style.setProperty('--sheen-y', `${(ny * 100).toFixed(1)}%`);
        const tiltY = ((nx - 0.5) * 14).toFixed(2);
        const tiltX = ((0.5 - ny) * 10).toFixed(2);
        fanEl.style.setProperty('--card-tilt-y', `${tiltY}deg`);
        fanEl.style.setProperty('--card-tilt-x', `${tiltX}deg`);
      }
    }
    if (!activeDrag || activeDrag.committed) return;
    const pid = 'pointerId' in e ? e.pointerId : 1;
    if (pid !== activeDrag.pointerId) return;

    const dx = e.clientX - activeDrag.startX;
    const dyUp = activeDrag.startY - e.clientY;
    const dxAbs = Math.abs(dx);

    // Horizontal scrub across fan (require clear horizontal intent so natural angled thumb flicks up stay vertical!)
    if (!activeDrag.scrubActive && dxAbs >= 18 && dxAbs > Math.abs(dyUp) * 1.35) {
      activeDrag.scrubActive = true;
      activeDrag.slotEl?.style.removeProperty('--flick-lift');
      activeDrag.btn.classList.remove('is-flick-lifting');
      fanEl?.classList.add('is-scrubbing');
    }

    if (activeDrag.scrubActive) {
      const hoveredId = resolveGameAtPoint(e.clientX, e.clientY);
      if (hoveredId) {
        activeDrag.targetGameId = hoveredId;
        setFeaturedGame(hoveredId, { playTick: true });
        if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
      return;
    }

    // Live vertical flick-up lift directly under thumb/cursor (even when cursor moves onto felt!)
    if (dyUp > 6 && dxAbs < Math.max(72, dyUp * 1.25)) {
      activeDrag.slotEl?.style.setProperty('--flick-lift', `${Math.min(84, Math.round(dyUp))}px`);
      activeDrag.btn.classList.add('is-flick-lifting');
      if (!activeDrag.isTuneTap && dyUp >= 64 && dxAbs < Math.max(78, dyUp * 1.25)) {
        commitQuickDeal(activeDrag);
      }
    } else {
      activeDrag.slotEl?.style.removeProperty('--flick-lift');
      activeDrag.btn.classList.remove('is-flick-lifting');
    }
  };

  const handleDragEnd = (e: PointerEvent | MouseEvent) => {
    if (!activeDrag || activeDrag.committed) return;
    const pid = 'pointerId' in e ? e.pointerId : 1;
    if (pid !== activeDrag.pointerId) return;

    const drag = activeDrag;
    const dyUp = drag.startY - e.clientY;
    const dxAbs = Math.abs(e.clientX - drag.startX);

    if (drag.scrubActive) {
      resetDragVisuals(drag);
      activeDrag = null;
      if (dyUp >= 36 && dxAbs < Math.max(76, dyUp * 1.35)) {
        suppressNextClick = true;
        drag.btn.classList.add('is-flick-dealing');
        (callbacks.onQuickDeal ?? callbacks.onSelectGame)(drag.targetGameId);
      } else {
        suppressNextClick = true;
      }
      return;
    }

    // Bulletproof upward flick-to-deal (commits reliably at >= 36px upward drag, works even off-card!)
    if (!drag.isTuneTap && dyUp >= 36 && dxAbs < Math.max(76, dyUp * 1.35)) {
      commitQuickDeal(drag);
      return;
    }

    resetDragVisuals(drag);
    activeDrag = null;
  };

  const handleDragCancel = (e?: PointerEvent) => {
    if (!activeDrag) return;
    const drag = activeDrag;
    const liftedPx = parseFloat(drag.slotEl?.style.getPropertyValue('--flick-lift') || '0') || 0;
    const dyUp = e && Number.isFinite(e.clientY) ? drag.startY - e.clientY : liftedPx;
    if (!drag.committed && !drag.isTuneTap && !drag.scrubActive && Math.max(liftedPx, dyUp) >= 40) {
      commitQuickDeal(drag);
      return;
    }
    resetDragVisuals(drag);
    activeDrag = null;
  };

  if (fanEl) {
    fanEl.addEventListener('pointermove', handleDragMove);
    fanEl.addEventListener('pointerleave', () => {
      fanEl.style.setProperty('--card-tilt-x', '0deg');
      fanEl.style.setProperty('--card-tilt-y', '0deg');
    });
  }
  if (typeof window !== 'undefined') {
    const winOpts = hubSignal ? { signal: hubSignal } : undefined;
    window.addEventListener('pointermove', handleDragMove, winOpts);
    window.addEventListener('pointerup', handleDragEnd, winOpts);
    window.addEventListener('pointercancel', handleDragCancel, winOpts);
  }

  fanPrevBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const prev = START_SCREEN_BLADES[Math.max(0, featuredIdx - 1)];
    if (prev) setFeaturedGame(prev.id, { playTick: true, scrollIntoView: true });
  });
  fanNextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = START_SCREEN_BLADES[Math.min(START_SCREEN_BLADES.length - 1, featuredIdx + 1)];
    if (next) setFeaturedGame(next.id, { playTick: true, scrollIntoView: true });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((btn) => {
    const gameId = btn.dataset.gameId as GameId;
    const slotEl = btn.closest<HTMLElement>('[data-card-slot]');

    btn.addEventListener('pointerdown', (e) => {
      const pid = e.pointerId ?? 1;
      suppressNextClick = false;
      activeDrag = {
        gameId,
        btn,
        slotEl,
        pointerId: pid,
        startX: e.clientX,
        startY: e.clientY,
        isTuneTap: false,
        scrubActive: false,
        committed: false,
        targetGameId: gameId,
      };
    });

    btn.addEventListener('pointerup', handleDragEnd);
    btn.addEventListener('pointercancel', handleDragCancel);

    btn.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      const wasAlreadyFeatured = featuredGame.id === gameId;
      setFeaturedGame(gameId, { playTick: !wasAlreadyFeatured, scrollIntoView: true });
      // Stage 5 #2: Tapping any game card immediately opens the Unified Match Setup Desk
      // (Players, Explicit Seat Slots, Location, Deck, Rules & Deal).
      callbacks.onSelectGame(gameId);
    });

    btn.addEventListener('focus', () => {
      setFeaturedGame(gameId, { scrollIntoView: true });
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: `Play ${gameId}`,
        lobbyAction: { kind: 'game', gameId },
      });
    });

    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  playCtaBtn?.addEventListener('click', () => {
    (callbacks.onQuickDeal ?? callbacks.onSelectGame)(featuredGame.id);
  });

  setupBtn?.addEventListener('click', () => {
    callbacks.onSelectGame(featuredGame.id);
  });

  uiRoot.querySelector('[data-testid="start-resume-btn"]')?.addEventListener('click', () => {
    callbacks.onResumeMatch?.();
  });

  const muteBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="lobby-quick-mute"]');
  muteBtn?.addEventListener('click', () => {
    if (!callbacks.onToggleMute) return;
    isMuted = callbacks.onToggleMute();
    muteBtn.classList.toggle('is-off', isMuted);
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute Sound' : 'Mute Sound');
    muteBtn.title = isMuted ? 'Unmute Sound' : 'Quick Mute';
    const glyph = muteBtn.querySelector('.start-micro-icon__glyph');
    if (glyph) glyph.innerHTML = renderMuteSvg(isMuted);
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-folio-tab]').forEach((btn) => {
    const utilityId = (btn.dataset.lobbyUtil ?? 'rules_daily') as
      | 'worlds'
      | 'partners'
      | 'rules_daily'
      | 'audio';
    const folioTab = btn.dataset.folioTab as FolioTabId;
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onOpenFolio(folioTab);
    });
    btn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: btn.textContent?.trim() ?? utilityId,
        lobbyAction: { kind: 'utility', utilityId },
      });
    });
    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  const updateBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]');
  const updateLbl = uiRoot.querySelector<HTMLElement>('[data-testid="start-update-status-label"]');
  let updateReadyToApply = false;
  let checkingUpdate = false;

  if (updateBtn && updateLbl) {
    updateBtn.addEventListener('click', async () => {
      if (checkingUpdate) return;
      if (updateReadyToApply) {
        checkingUpdate = true;
        updateLbl.textContent = 'Updating…';
        await applyAppUpdate();
        return;
      }
      checkingUpdate = true;
      updateLbl.textContent = 'Checking Build…';
      try {
        const res = await checkForAppUpdate('./version.json');
        updateBtn.dataset.updateStatus = res.status;
        if (res.status === 'update_available') {
          updateReadyToApply = true;
          updateLbl.textContent = `Apply Update • Build ${res.remoteBuildId ?? res.currentBuildId}`;
        } else if (res.status === 'up_to_date') {
          updateReadyToApply = false;
          updateLbl.textContent = `Up to date • Build ${res.currentBuildId}`;
        } else {
          updateReadyToApply = false;
          updateLbl.textContent = `Offline • Build ${res.currentBuildId}`;
        }
      } finally {
        checkingUpdate = false;
      }
    });
    updateBtn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: updateLbl.textContent?.trim() ?? 'Check for Updates',
        lobbyAction: { kind: 'utility', utilityId: 'audio' },
      });
    });
    updateBtn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  }

  // Producer Feature Order: Dedicated Start Screen Maximize / Fullscreen control (graceful iOS Safari tip fallback!)
  const fsBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-fullscreen-btn"]');
  const fsToast = uiRoot.querySelector<HTMLElement>('[data-testid="start-fullscreen-toast"]');
  let fsToastTimer: number | null = null;

  const showStartStatusToast = (msg: string) => {
    if (!fsToast) return;
    fsToast.textContent = msg;
    fsToast.hidden = false;
    if (fsToastTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(fsToastTimer);
    }
    if (typeof window !== 'undefined') {
      fsToastTimer = window.setTimeout(() => {
        fsToast.hidden = true;
      }, 4200);
    }
  };

  const syncFullscreenButton = () => {
    if (!fsBtn) return;
    const active = Boolean(getFullscreenElement());
    fsBtn.dataset.fullscreenState = active ? 'on' : 'off';
    fsBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    fsBtn.setAttribute('aria-label', active ? 'Exit Fullscreen' : 'Enter Fullscreen');
    fsBtn.title = active ? 'Exit Fullscreen' : 'Maximize Fullscreen';
    const glyphHost = fsBtn.querySelector<HTMLElement>('.start-fullscreen-glyph');
    if (glyphHost) glyphHost.innerHTML = renderFullscreenIconSvg(active);
    const lblHost = fsBtn.querySelector<HTMLElement>('.start-fullscreen-label');
    if (lblHost) lblHost.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
  };

  if (fsBtn && typeof document !== 'undefined') {
    const docOpts = hubSignal ? { signal: hubSignal } : undefined;
    document.addEventListener('fullscreenchange', syncFullscreenButton, docOpts);
    document.addEventListener('webkitfullscreenchange', syncFullscreenButton, docOpts);
    fsBtn.addEventListener('click', async () => {
      try {
        const docAny = document as Document & {
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        const rootAny = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (getFullscreenElement()) {
          if (typeof document.exitFullscreen === 'function') {
            await document.exitFullscreen();
          } else if (typeof docAny.webkitExitFullscreen === 'function') {
            await docAny.webkitExitFullscreen();
          }
          syncFullscreenButton();
        } else if (typeof rootAny.requestFullscreen === 'function') {
          await rootAny.requestFullscreen();
          syncFullscreenButton();
        } else if (typeof rootAny.webkitRequestFullscreen === 'function') {
          await rootAny.webkitRequestFullscreen();
          syncFullscreenButton();
        } else {
          showStartStatusToast('Tip: Share → Add to Home Screen for full screen');
        }
      } catch {
        showStartStatusToast('Tip: Share → Add to Home Screen for full screen');
      }
    });
    fsBtn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: fsBtn.getAttribute('aria-label') ?? 'Fullscreen',
        lobbyAction: { kind: 'utility', utilityId: 'audio' },
      });
    });
    fsBtn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  }

  // [BUG-VS1-09] Do NOT eagerly warm all 10 multi-MB `atlas_52_hd.webp` deck atlases on cold Start Screen boot!
  // `ParlorFolios.ts` calls `warmDeckThumbsInBackground(true)` strictly on-demand when the user opens Decks.
}
