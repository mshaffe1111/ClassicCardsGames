import { getDeckDef, getMascotDef, getWorldDef } from '../core/catalog';
import type { DeckId, GameId, MascotId, WorldId } from '../core/types';
import {
  getCrestFallbackDataUri,
  hydrateOfflineSafeImages,
  resolveOfflineSafeImgSrc,
} from '../pwa/offlineImages';
import { applyAppUpdate, checkForAppUpdate } from '../pwa/updater';
import type { KeyboardFocusCue } from '../scene/TableStage';
import type { FolioTabId } from './ParlorFolios';

export interface StartScreenGameBladeSpec {
  id: GameId;
  roman: 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';
  title: string;
  seatLabel: '2–3P' | '2P' | '2–4P' | '4P';
  spineHex: string;
  emblemId: GameId;
  emblemPath: string;
}

export const START_SCREEN_BLADES: readonly StartScreenGameBladeSpec[] = [
  {
    id: 'go_fish',
    roman: 'I',
    title: 'Go Fish',
    seatLabel: '2–3P',
    spineHex: '#1B5E6B', // Pelagic Teal
    emblemId: 'go_fish',
    emblemPath: 'inline-svg:go_fish',
  },
  {
    id: 'classic_war',
    roman: 'II',
    title: 'Classic War',
    seatLabel: '2P',
    spineHex: '#7E281F', // Oxblood
    emblemId: 'classic_war',
    emblemPath: 'inline-svg:classic_war',
  },
  {
    id: 'crazy_eights',
    roman: 'III',
    title: 'Crazy Eights',
    seatLabel: '2–4P',
    spineHex: '#8A5E18', // Ochre
    emblemId: 'crazy_eights',
    emblemPath: 'inline-svg:crazy_eights',
  },
  {
    id: 'old_maid',
    roman: 'IV',
    title: 'Old Maid',
    seatLabel: '2–4P',
    spineHex: '#5D2C52', // Mulberry
    emblemId: 'old_maid',
    emblemPath: 'inline-svg:old_maid',
  },
  {
    id: 'gin_rummy',
    roman: 'V',
    title: 'Gin Rummy',
    seatLabel: '2P',
    spineHex: '#1F573A', // Forest Buckram
    emblemId: 'gin_rummy',
    emblemPath: 'inline-svg:gin_rummy',
  },
  {
    id: 'hearts',
    roman: 'VI',
    title: 'Hearts',
    seatLabel: '4P',
    spineHex: '#7A1E29', // Claret
    emblemId: 'hearts',
    emblemPath: 'inline-svg:hearts',
  },
];

/**
 * Renders 6 unique, high-contrast (>= 10:1 against #25160e walnut blade)
 * antique-gilt (#F5D27A) & warm-vellum (#FAF0DA) bookbinder emblem medallions.
 */
export function renderStartBladeEmblemSvg(gameId: GameId): string {
  switch (gameId) {
    case 'go_fish':
      // I. Go Fish: Octagonal gilt-rimmed vellum medallion with leaping trout & parlor hook
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="go_fish" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <polygon points="10,2 22,2 30,10 30,22 22,30 10,30 2,22 2,10" fill="#FAF0DA" stroke="#F5D27A" stroke-width="2.2"/>
          <path d="M7 17 C10 11, 18 10, 22 15 C18 20, 10 20, 7 17 Z" fill="#1B5E6B" stroke="#23130B" stroke-width="1.2"/>
          <polygon points="21,15 26,11 25,19" fill="#1B5E6B" stroke="#23130B" stroke-width="1.1"/>
          <circle cx="11.2" cy="15.2" r="1.3" fill="#FAF0DA"/>
          <path d="M15 6 V11 C15 13, 18 13, 18 10.8" fill="none" stroke="#8C5B16" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M7 24 Q16 21.5 25 24" fill="none" stroke="#1B5E6B" stroke-width="1.6" stroke-linecap="round"/>
        </svg>
      `;

    case 'classic_war':
      // II. Classic War: Crossed ceremonial gilt sabers behind an illuminated vellum heater shield
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="classic_war" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <path d="M5 5 L27 27 M27 5 L5 27" stroke="#F5D27A" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M4 8 L8 4 M24 4 L28 8" stroke="#FAF0DA" stroke-width="2" stroke-linecap="round"/>
          <path d="M8 6 H24 V16 C24 22.5, 16 27.5, 16 27.5 C16 27.5, 8 22.5, 8 16 Z" fill="#FAF0DA" stroke="#F5D27A" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M12 15.5 L16 11.5 L20 15.5 L16 21.5 Z" fill="#7E281F"/>
        </svg>
      `;

    case 'crazy_eights':
      // III. Crazy Eights: Radiant cardinal suit-compass star & sculpted vellum Figure-8
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="crazy_eights" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <circle cx="16" cy="16" r="13.5" fill="#FAF0DA" stroke="#F5D27A" stroke-width="2.2"/>
          <path d="M16 2.5 L18 6.5 L14 6.5 Z M16 29.5 L18 25.5 L14 25.5 Z M2.5 16 L6.5 14 L6.5 18 Z M29.5 16 L25.5 14 L25.5 18 Z" fill="#F5D27A"/>
          <circle cx="16" cy="11.3" r="4.1" fill="none" stroke="#24140C" stroke-width="2.6"/>
          <circle cx="16" cy="20.3" r="4.6" fill="none" stroke="#8A5E18" stroke-width="2.7"/>
        </svg>
      `;

    case 'old_maid':
      // IV. Old Maid: Ornate Victorian cameo locket crowned by a 3-point gilt Queen's coronet
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="old_maid" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <path d="M9 10 L11.5 4 L16 8 L20.5 4 L23 10 Z" fill="#F5D27A" stroke="#FAF0DA" stroke-width="1"/>
          <ellipse cx="16" cy="19.5" rx="9.8" ry="10.2" fill="#FAF0DA" stroke="#F5D27A" stroke-width="2.2"/>
          <path d="M16 13 C19.5 16.5, 20.2 19.6, 18.2 21.2 C17.1 22, 16.4 21.3, 16 20.6 L17.3 24.5 H14.7 L16 20.6 C15.6 21.3, 14.9 22, 13.8 21.2 C11.8 19.6, 12.5 16.5, 16 13 Z" fill="#5D2C52"/>
        </svg>
      `;

    case 'gin_rummy':
      // V. Gin Rummy: Three fanned vellum parlor cards bound by an antique gilt meld clasp
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="gin_rummy" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <g transform="rotate(-14 16 22)">
            <rect x="6" y="7" width="11" height="17" rx="2" fill="#FAF0DA" stroke="#24140C" stroke-width="1.4"/>
          </g>
          <g transform="rotate(14 16 22)">
            <rect x="15" y="7" width="11" height="17" rx="2" fill="#FAF0DA" stroke="#24140C" stroke-width="1.4"/>
          </g>
          <rect x="10.5" y="6" width="11" height="18" rx="2" fill="#FAF0DA" stroke="#F5D27A" stroke-width="1.9"/>
          <polygon points="16,11 19.2,15 16,19 12.8,15" fill="#1F573A"/>
          <rect x="9" y="4" width="14" height="4.2" rx="1.4" fill="#F5D27A" stroke="#24140C" stroke-width="1.1"/>
        </svg>
      `;

    case 'hearts':
      // VI. Hearts: Scalloped antique-gilt wax seal framing a luminous vellum & claret Heart
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="hearts" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
          <circle cx="16" cy="16" r="13.4" fill="#FAF0DA" stroke="#F5D27A" stroke-width="2.4"/>
          <circle cx="16" cy="16" r="10.6" fill="none" stroke="#C8963E" stroke-width="1.1" stroke-dasharray="2.4 1.8"/>
          <path d="M16 24.4 C10.2 19.8, 7.6 15.8, 7.6 12.5 C7.6 9.8, 9.7 8, 12.1 8 C13.9 8, 15.2 9, 16 10.4 C16.8 9, 18.1 8, 19.9 8 C22.3 8, 24.4 9.8, 24.4 12.5 C24.4 15.8, 21.8 19.8, 16 24.4 Z" fill="#8C1D2B" stroke="#24140C" stroke-width="1.1"/>
          <circle cx="12.2" cy="11.6" r="1.3" fill="#FAF0DA" opacity="0.85"/>
        </svg>
      `;
  }
}

interface StartUtilityTabSpec {
  utilId: 'worlds' | 'partners' | 'rules_daily' | 'audio';
  folioTab: FolioTabId;
  label: string;
  ariaLabel: string;
}

const START_UTILITY_TABS: readonly StartUtilityTabSpec[] = [
  {
    utilId: 'worlds',
    folioTab: 'worlds_decks',
    label: 'Venues',
    ariaLabel: 'Venues, Collector Decks and Table Setup',
  },
  {
    utilId: 'partners',
    folioTab: 'partners',
    label: 'Rivals',
    ariaLabel: 'Choose Seated Parlor Rivals',
  },
  {
    utilId: 'rules_daily',
    folioTab: 'rules_daily',
    label: 'Daily',
    ariaLabel: 'Daily Club Challenge, Rules and Trophies',
  },
  {
    utilId: 'audio',
    folioTab: 'audio',
    label: 'Audio',
    ariaLabel: 'Chamber Score, Table Options and Build Updates',
  },
];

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
}

export function renderStartScreenHub(
  uiRoot: HTMLElement,
  context: StartScreenHubContext,
  callbacks: {
    onSelectGame: (gameId: GameId) => void;
    onOpenFolio: (tab: FolioTabId) => void;
    onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
  },
): void {
  const world = getWorldDef(context.worldId);
  const deck = getDeckDef(context.deckId);
  const leadRival = getMascotDef(context.leadPartnerId);
  const shortRival = leadRival.name
    .replace(/^Captain\s+/i, 'Capt. ')
    .replace(/^Professor\s+/i, 'Prof. ');

  const crestFallback = getCrestFallbackDataUri();
  const crestImgSpec = resolveOfflineSafeImgSrc('./art/crest-the-classics.png', crestFallback);

  uiRoot.innerHTML = `
    <section class="start-hub" aria-label="The Classics Fine-Press Parlor Menu" data-testid="start-screen-hub">
      <h1 class="sr-only">THE CLASSICS — Six Heirloom 3D Parlor Card Games</h1>

      <header class="start-hub__crest-block">
        <img
          class="start-hub__crest-img"
          src="${esc(crestImgSpec.src)}"
          data-fallback-src="${esc(crestFallback)}"
          ${crestImgSpec.deferredOfflineUrl ? `data-offline-src="${esc(crestImgSpec.deferredOfflineUrl)}"` : ''}
          alt="The Classics — Parlor Card Club"
          draggable="false"
        />
        <div class="start-hub__venue-whisper start-venue-whisper" data-testid="start-venue-whisper">
          <span>${esc(world.name)}</span> • <span style="white-space:nowrap;">${esc(shortRival)}</span>
        </div>
      </header>

      <div class="start-hub__blades-grid" role="list" aria-label="Choose a Card Game to Deal">
        ${START_SCREEN_BLADES.map(
          (b) => `
            <button
              type="button"
              class="bookcloth-blade"
              style="--blade-spine:${b.spineHex};"
              data-testid="lobby-game-${b.id}"
              data-game-id="${b.id}"
              aria-label="Deal ${esc(b.title)} (${esc(b.seatLabel)})"
            >
              <span class="bookcloth-blade__spine" aria-hidden="true"></span>
              <span class="bookcloth-blade__inner">
                <span class="bookcloth-blade__roman">${b.roman}</span>
                ${renderStartBladeEmblemSvg(b.id)}
                <span class="bookcloth-blade__title">${esc(b.title)}</span>
                <span class="bookcloth-blade__seats">${esc(b.seatLabel)}</span>
              </span>
            </button>
          `,
        ).join('')}
      </div>

      <nav class="start-hub__utilities" aria-label="Parlor Folios">
        ${START_UTILITY_TABS.map(
          (u) => `
            <button
              type="button"
              class="bookcloth-util-tab"
              data-testid="lobby-util-${u.utilId}"
              data-lobby-util="${u.utilId}"
              data-folio-tab="${u.folioTab}"
              aria-label="${esc(u.ariaLabel)}"
              title="${esc(u.ariaLabel)} (${esc(deck.name)})"
            >
              <span class="bookcloth-util-tab__label">${esc(u.label)}</span>
            </button>
          `,
        ).join('')}
      </nav>

      <div class="start-hub__update-row">
        <button
          type="button"
          class="start-hub__update-btn"
          data-testid="start-check-updates-btn"
          data-update-status="idle"
          aria-live="polite"
        >
          <span class="start-hub__update-label" data-testid="start-update-status-label">Check for Updates</span>
        </button>
      </div>
    </section>
  `;

  hydrateOfflineSafeImages(uiRoot);

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((btn) => {
    const gameId = btn.dataset.gameId as GameId;
    btn.addEventListener('click', () => {
      callbacks.onSelectGame(gameId);
    });
    btn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: `Deal ${gameId}`,
        lobbyAction: { kind: 'game', gameId },
      });
    });
    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-folio-tab]').forEach((btn) => {
    const utilityId = (btn.dataset.lobbyUtil ?? 'rules_daily') as
      | 'worlds'
      | 'partners'
      | 'rules_daily'
      | 'audio';
    const folioTab = btn.dataset.folioTab as FolioTabId;
    btn.addEventListener('click', () => {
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
}
