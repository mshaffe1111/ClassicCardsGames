import type { AudioEngine } from '../audio';
import {
  ACHIEVEMENTS_CATALOG,
  COLLECTOR_UNLOCKS_CATALOG,
  DECKS_CATALOG,
  GAMES_CATALOG,
  MASCOTS_CATALOG,
  WORLDS_CATALOG,
  getGameDef,
  getRankShortLabel,
  getSuitSymbol,
  resolveDeckId,
  resolveWorldId,
} from '../core/catalog';
import { buildStreakCalendar, getDailyChallengeForDate } from '../core/daily';
import type {
  CameraMode,
  Card,
  DeckId,
  DifficultyTier,
  GameId,
  LayoutMode,
  MascotId,
  QualityTier,
  SaveState,
  WorldId,
} from '../core/types';
import { MASCOT_AI_PERSONALITIES } from '../games/personalities';
import type {
  ClubTableConfig,
  TableSceneVisualState,
  UniversalPostHandSummary,
} from '../games/adapter';
import {
  getMascotCameoFallbackDataUri,
  getVenueThumbFallbackDataUri,
  hydrateOfflineSafeImages,
  resolveOfflineSafeImgSrc,
} from '../pwa/offlineImages';
import { applyAppUpdate, checkForAppUpdate, getCurrentBuildId } from '../pwa/updater';
import type { KeyboardFocusCue } from '../scene/TableStage';
import { deleteCustomPhoto, uploadAndStoreCustomPhoto } from '../storage/photoStore';
import {
  getGameplayOptions,
  type BanterFrequencyMode,
  type GamePace,
  type GameplayOptions,
  type PreferredSortMode,
} from '../storage/saveStore';

export type FolioTabId = 'games_setup' | 'partners' | 'worlds_decks' | 'rules_daily' | 'audio';

export function normalizeFolioTabId(rawTab: string | FolioTabId | undefined | null): FolioTabId {
  switch (rawTab) {
    case 'games_setup':
    case 'games':
      return 'games_setup';
    case 'partners':
    case 'rivals':
      return 'partners';
    case 'worlds_decks':
    case 'tables_decks':
    case 'tables':
    case 'venues':
      return 'worlds_decks';
    case 'rules_daily':
    case 'daily':
    case 'trophies':
      return 'rules_daily';
    case 'audio':
    case 'audio_build':
      return 'audio';
    default:
      return 'games_setup';
  }
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCardShort(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

export interface GameVariantSpec {
  id: string;
  label: string;
  summary: string;
}

export function getVariantsForGame(gameId: GameId): GameVariantSpec[] {
  switch (gameId) {
    case 'go_fish':
      return [
        {
          id: 'classic',
          label: 'Classic 4-Card Books (Traditional)',
          summary: 'Traditional rules: collect all 4 cards of a rank for a Book (1 pt each), draw 1 card if empty on your turn, and play out all 13 Books.',
        },
        {
          id: 'club',
          label: 'Club Trios & Cap 4th',
          summary: 'Lay 3-of-a-kind Trios right away, cap the 4th card for +15 + rank bonus, Call the Hook (±20), or score Clean Out (+15) with 3-card Pond refills.',
        },
      ];
    case 'classic_war':
      return [
        {
          id: 'classic',
          label: 'Classic Face-Down War (Traditional)',
          summary: 'True face-down decks: simultaneous flips, 3-down-1-up Wars, FIFO bottom-of-deck returns, and full 52-card capture.',
        },
        {
          id: 'blitz',
          label: 'Blitz 26-Flip Sprint',
          summary: 'Fast face-down deck War decided over 26 rapid skirmishes.',
        },
        {
          id: 'tactical',
          label: 'Tactical 3-Card Hand',
          summary: 'Optional strategic variant: hold 3 cards, pick which rank marches into battle, and optionally shuffle before War.',
        },
      ];
    case 'crazy_eights':
      return [
        {
          id: 'classic',
          label: 'Classic Wild Eights (Traditional)',
          summary: 'Pure traditional shedding: only 8s are Wild, Draw-Until-Playable, starter 8s bury back into stock, and blocked hands score net difference.',
        },
        {
          id: 'countdown_club',
          label: 'Countdown Action Club',
          summary: 'Wild 8s plus stackable Draw-2 Twos, Queen Skips, Jack Reverses, and 1-draw with Hold & Pass.',
        },
      ];
    case 'old_maid':
      return [
        {
          id: 'classic',
          label: 'Classic Pure Blind (Traditional)',
          summary: '51 cards (1 Queen removed): any two Queens pair off, draw blind from your Right neighbor & offer Left — zero points, zero tells.',
        },
        {
          id: 'tell_hunter',
          label: 'Tell-Hunter Parlor',
          summary: 'Marked Q♠ parlor stakes with subtle card-twitch tells, Mix Hand fan scrambling, and safe-finish scoring.',
        },
      ];
    case 'gin_rummy':
      return [
        {
          id: 'standard',
          label: 'Standard Gin (Knock ≤ 10)',
          summary: 'Traditional Gin: Turn-1 Upcard Pass, 3+ card Runs & Sets, Knock ≤ 10, defender layoffs & +25 Undercut, Gin +25, Big Gin +31.',
        },
        {
          id: 'oklahoma',
          label: 'Oklahoma Gin',
          summary: 'Opening upcard sets the Knock limit (Ace = Gin-only); Spades double the hand score.',
        },
      ];
    case 'hearts':
      return [
        {
          id: 'classic',
          label: 'Classic Pass-3 Hearts',
          summary: 'Pass 3 (Left/Right/Across/Hold), mandatory 2♣ lead, no points on Trick 1, and 26-pt Shoot the Moon (+26 to rivals or -26 survival).',
        },
        {
          id: 'jack_diamonds',
          label: 'Jack of Diamonds (-10)',
          summary: 'Classic Hearts plus capturing J♦ awards a -10 point bonus to its taker.',
        },
      ];
  }
}

export const GAME_RULES_DIGEST: Record<GameId, { objective: string; bullets: string[] }> = {
  go_fish: {
    objective: 'Collect complete 4-card Books (Traditional Classic, 1 pt each across all 13 Books) or 3-card Trios & Cap 4th steals (Club Variation) by asking rivals for ranks you hold.',
    bullets: [
      'Traditional Classic: Ask any rival for a rank in your hand to lay complete 4-card Books (1 pt each); if your hand empties on your own turn, draw 1 card from the Pond and play out all 13 Books.',
      'Club Variation: Lay 3-card Trios right away (15 + 3× rank value; 2–10 face, J/Q/K = 10, A = 15), Cap the 4th card (+15 + rank value), and earn Clean Out (+15) with a visible 3-card Pond refill that ends your streak turn cleanly.',
      'Call the Hook (Club Variation): Wager ±20 pts on an Ask — +20 to you on a Hit, or +20 counter-bonus to the asked rival on a Miss.',
    ],
  },
  classic_war: {
    objective: 'Capture all 52 cards in Traditional Classic War (or lead after 26 flips in Blitz 26) via simultaneous head-to-head face-down flips.',
    bullets: [
      'Traditional Classic War: Both decks stay strictly face-down with simultaneous flips, FIFO bottom-of-deck returns, and no mid-game shuffling — play until one seat captures all 52 cards.',
      'Matching ranks trigger WAR: 3 face-down burn cards each + 1 decisive face-up War Champion for the entire pot.',
      'Variations — Blitz 26: rapid 26-flip sprint; Tactical 3-Card Hand: choose from 3 held cards each round with an optional pre-War shuffle.',
    ],
  },
  crazy_eights: {
    objective: 'Be first to empty your hand by matching the active suit or top discard rank (50 / 100 / 200-pt targets; penalties: 8 = 50, J/Q/K = 10, Ace = 1, 2–10 = face value).',
    bullets: [
      'Traditional Classic Wild Eights: Only 8s are Wild (declare any suit on the 4-Point Compass), a starter 8 is buried back into stock, Draw-Until-Playable when stuck, and blocked hands score the net difference.',
      'Countdown Action Club Variation: Adds stackable Draw-2 Twos, Queen Skips, Jack Reverses, and 1-draw with Hold & Pass.',
      'Empty your hand first to score penalty points left in rivals’ hands and race to the match target.',
    ],
  },
  old_maid: {
    objective: 'Pair off matching ranks onto the table and avoid being the sole loser left holding the final unpaired Queen.',
    bullets: [
      'Traditional Classic Pure Blind: 51 cards (1 Queen removed); any two Queens pair off, draw blind from your Right neighbor and offer Left, with zero points and zero tells — sole loser holds the final unpaired Queen.',
      'Tell-Hunter Variation: Queen of Clubs is removed so marked Q♠ is unpairable — read subtle card-twitch tells before plucking, tap Mix Hand to scramble your fan, and score parlor stakes (+5 live pairs, +15/+10/+5 safe finishes, -10 Old Maid).',
      'Initial dealt pairs clear onto the table before the first blind draw begins.',
    ],
  },
  gin_rummy: {
    objective: 'Arrange your 10-card hand into Sets (3–4 of a rank) and Suited Runs (3+ in sequence; Ace low A-2-3; deadwood: A = 1, 2–9 face, 10/J/Q/K = 10) to Knock or go Gin.',
    bullets: [
      'Opening & Deal: Every hand starts with the Turn-1 Upcard Pass (non-dealer option → dealer option → Stock draw), and the Winner Deals the next hand.',
      'Standard Gin (Traditional): Knock at ≤ 10 deadwood; non-Gin knocks allow optimal defender layoffs and award +25 Undercut if defender ties or beats your deadwood, while Gin scores +25 and 11-card Big Gin scores +31.',
      'Oklahoma Gin Variation: The opening upcard sets the Knock limit (Ace = Gin-only), and a Spade upcard doubles the hand score.',
    ],
  },
  hearts: {
    objective: 'Finish with the LOWEST cumulative score when any seat reaches 50 / 100 / 150 pts (Hearts = +1 pt, Q♠ = +13 pts; optional Jack of Diamonds = -10 pts).',
    bullets: [
      'Classic Pass-3 Hearts (Traditional): Pass 3 cards (rotating Left / Right / Across / Hold), open Trick 1 with the mandatory 2♣ lead, and play no point cards (no Hearts or Q♠) on Trick 1.',
      'Always follow lead suit if able; Hearts cannot be led until broken.',
      'Shoot the Moon & Variations: Capturing all 13 Hearts + Q♠ (26 pts) deals +26 to rivals or triggers smart -26 survival; optional Jack of Diamonds (-10) awards a bonus to its taker.',
    ],
  },
};

/**
 * 1. Lobby Screen: ZERO visible DOM boxes! Pure `sr-only` semantic WCAG mirror for all 6 3D game stations & 4 3D utilities.
 */
export function renderLobbyDomMirror(
  uiRoot: HTMLElement,
  callbacks: {
    onSelectGame: (gameId: GameId) => void;
    onOpenFolio: (tab: FolioTabId) => void;
    onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
  },
): void {
  uiRoot.innerHTML = `
    <nav class="sr-only" aria-label="The Classics Heirloom Parlor Table">
      <h1>THE CLASSICS — Six Heirloom 3D Card Games</h1>
      ${GAMES_CATALOG.map(
        (g) =>
          `<button type="button" data-testid="lobby-game-${g.id}" data-game-id="${g.id}">Deal ${esc(g.title)} (${esc(g.playerCounts)})</button>`,
      ).join('')}
      <button type="button" data-testid="lobby-util-partners" data-lobby-util="partners" data-folio-tab="partners">Choose Your Partner (${MASCOTS_CATALOG.length} Rivals)</button>
      <button type="button" data-testid="lobby-util-worlds" data-lobby-util="worlds" data-folio-tab="worlds_decks">Tables, Collector Decks &amp; Layout</button>
      <button type="button" data-testid="lobby-util-rules_daily" data-lobby-util="rules_daily" data-folio-tab="rules_daily">Rules, Daily Club &amp; Trophies</button>
      <button type="button" data-testid="lobby-util-audio" data-lobby-util="audio" data-folio-tab="audio">Audio Pocket Watch &amp; Updates</button>
    </nav>
  `;

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((btn) => {
    const gameId = btn.dataset.gameId as GameId;
    btn.addEventListener('click', () => {
      callbacks.onSelectGame(gameId);
    });
    btn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: btn.textContent?.trim() ?? `Deal ${gameId}`,
        lobbyAction: { kind: 'game', gameId },
      });
    });
    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-folio-tab]').forEach((btn) => {
    const utilityId = (btn.dataset.lobbyUtil ?? 'rules_daily') as 'worlds' | 'partners' | 'rules_daily' | 'audio';
    btn.addEventListener('click', () => {
      callbacks.onOpenFolio(btn.dataset.folioTab as FolioTabId);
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
}

/**
 * 2. Active Table Screen: At most 3 tiny (36px) chamfered antique-brass corner medallions + optional parchment hint slip + sr-only ARIA mirror.
 */
export function renderTableCornerMedallions(
  uiRoot: HTMLElement,
  visual: TableSceneVisualState,
  callbacks: {
    onReturnLobby: () => void;
    onOpenFolio: (tab: FolioTabId) => void;
    onHandCard: (key: string) => void;
    onPond: () => void;
    onPrimaryCoin: () => void;
    onRivalSeat: (id: string) => void;
    onRivalBlindSlot: (id: string, slot: number) => void;
    onWildSuit: (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs') => void;
    onCenterCard: (actionId: string) => void;
    onTableStack: (actionId: string) => void;
    onPassEnvelope: () => void;
    onUndo: () => void;
    onHint: () => void;
    onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
  },
): void {
  uiRoot.innerHTML = `
    <button type="button" class="brass-pin brass-pin--top-left" data-testid="pin-home" aria-label="Return to Parlor Table" title="Parlor Lobby">
      <span class="brass-pin__coin">⌂</span>
    </button>
    <button type="button" class="brass-pin brass-pin--top-right-second" data-testid="pin-ledger" aria-label="Open Score Ledger and Rules" title="Ledger &amp; Rules">
      <span class="brass-pin__coin">▤</span>
    </button>
    <button type="button" class="brass-pin brass-pin--top-right" data-testid="pin-folio" aria-label="Open Parlor Folio and Settings" title="Parlor Folio">
      <span class="brass-pin__coin">⚙</span>
    </button>
    <div class="sr-only" aria-label="Active 3D Card Table Controls">
      ${visual.humanHand
        .map(
          (hc, ix) =>
            `<button type="button" data-testid="sr-hand-${ix}" data-hand-key="${esc(hc.clickKey)}">Card ${esc(formatCardShort(hc.card))}</button>`,
        )
        .join('')}
      ${
        visual.pond.isClickable
          ? `<button type="button" data-testid="sr-pond">Draw from Pond / Stock (${visual.pond.count})</button>`
          : ''
      }
      ${
        visual.coin.visible && visual.coin.enabled
          ? `<button type="button" data-testid="sr-coin">${esc(visual.coin.topLabel)} ${esc(visual.coin.subLabel)}</button>`
          : ''
      }
      ${visual.rivals
        .map((r) =>
          r.allowBlindSlotPick
            ? Array.from({ length: r.handCount }, (_, s) => `<button type="button" data-testid="sr-blind-${r.playerId}-${s}" data-blind-rival="${r.playerId}" data-blind-slot="${s}">Pluck slot ${s + 1} from ${esc(r.name)}</button>`).join('')
            : `<button type="button" data-testid="sr-rival-${r.playerId}" data-rival-id="${r.playerId}">${esc(r.name)}</button>`,
        )
        .join('')}
      ${
        visual.phase === 'choosing_wild_suit'
          ? (['spades', 'hearts', 'diamonds', 'clubs'] as const)
              .map((s) => `<button type="button" data-testid="sr-suit-${s}" data-wild-suit="${s}">Declare ${s}</button>`)
              .join('')
          : ''
      }
      ${visual.centerCards
        .filter((cc) => cc.isClickable && cc.clickActionId)
        .map(
          (cc) =>
            `<button type="button" data-testid="sr-center-${esc(cc.clickActionId!)}" data-center-action="${esc(cc.clickActionId!)}">Take Center Card ${esc(cc.card.id)}</button>`,
        )
        .join('')}
      ${visual.tableStacks
        .filter((ts) => ts.isClickable && ts.clickActionId)
        .map(
          (ts) =>
            `<button type="button" data-testid="sr-stack-${esc(ts.clickActionId!)}" data-stack-action="${esc(ts.clickActionId!)}">Stack ${esc(ts.clickActionId!)}</button>`,
        )
        .join('')}
      ${
        visual.passEnvelope?.readyToSend
          ? `<button type="button" data-testid="sr-pass-confirm">Confirm Pass 3 Cards</button>`
          : ''
      }
      ${visual.canUndo ? `<button type="button" data-testid="sr-undo">Eraser Undo</button>` : ''}
      ${visual.canHint ? `<button type="button" data-testid="sr-hint">Brass Loupe Hint</button>` : ''}
    </div>
  `;

  const bindFocus = (el: Element | null, buildCue: () => KeyboardFocusCue) => {
    if (!el) return;
    el.addEventListener('focus', () => callbacks.onKeyboardFocus?.(buildCue()));
    el.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  };

  uiRoot.querySelector('[data-testid="pin-home"]')?.addEventListener('click', callbacks.onReturnLobby);
  uiRoot.querySelector('[data-testid="pin-ledger"]')?.addEventListener('click', () => callbacks.onOpenFolio('rules_daily'));
  uiRoot.querySelector('[data-testid="pin-folio"]')?.addEventListener('click', () => callbacks.onOpenFolio('games_setup'));

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-hand-key]').forEach((b) => {
    const key = b.dataset.handKey!;
    b.addEventListener('click', () => callbacks.onHandCard(key));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? `Hand ${key}`,
      cardTarget: { kind: 'hand_card', key },
    }));
  });
  const pondBtn = uiRoot.querySelector('[data-testid="sr-pond"]');
  pondBtn?.addEventListener('click', callbacks.onPond);
  bindFocus(pondBtn, () => ({
    scope: 'table',
    label: pondBtn?.textContent?.trim() ?? 'Draw from Stock',
    cardTarget: { kind: 'pond', key: 'pond' },
  }));

  const coinBtn = uiRoot.querySelector('[data-testid="sr-coin"]');
  coinBtn?.addEventListener('click', callbacks.onPrimaryCoin);
  bindFocus(coinBtn, () => ({
    scope: 'table',
    label: coinBtn?.textContent?.trim() ?? 'Brass Coin',
    diegeticControl: 'hook_coin',
  }));

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-rival-id]').forEach((b) => {
    b.addEventListener('click', () => callbacks.onRivalSeat(b.dataset.rivalId!));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? 'Rival Seat',
      diegeticControl: 'scorepad',
    }));
  });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-blind-rival]').forEach((b) => {
    const rid = b.dataset.blindRival!;
    const slot = Number(b.dataset.blindSlot);
    b.addEventListener('click', () => callbacks.onRivalBlindSlot(rid, slot));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? `Pluck slot ${slot + 1}`,
      cardTarget: { kind: 'rival_blind_slot', key: `${rid}:${slot}` },
    }));
  });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-wild-suit]').forEach((b) => {
    const suit = b.dataset.wildSuit as 'spades' | 'hearts' | 'diamonds' | 'clubs';
    b.addEventListener('click', () => callbacks.onWildSuit(suit));
    bindFocus(b, () => ({
      scope: 'table',
      label: `Declare ${suit}`,
      cardTarget: { kind: 'wild_suit', key: suit },
    }));
  });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-center-action]').forEach((b) => {
    const act = b.dataset.centerAction!;
    b.addEventListener('click', () => callbacks.onCenterCard(act));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? act,
      cardTarget: { kind: 'center_card', key: act },
    }));
  });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-stack-action]').forEach((b) => {
    const act = b.dataset.stackAction!;
    b.addEventListener('click', () => callbacks.onTableStack(act));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? act,
      cardTarget: { kind: 'table_stack', key: act },
    }));
  });
  const passBtn = uiRoot.querySelector('[data-testid="sr-pass-confirm"]');
  passBtn?.addEventListener('click', callbacks.onPassEnvelope);
  bindFocus(passBtn, () => ({
    scope: 'table',
    label: 'Confirm Pass 3 Cards',
    cardTarget: { kind: 'pass_envelope', key: 'confirm_pass' },
  }));

  const undoBtn = uiRoot.querySelector('[data-testid="sr-undo"]');
  undoBtn?.addEventListener('click', callbacks.onUndo);
  bindFocus(undoBtn, () => ({
    scope: 'table',
    label: 'Eraser Undo',
    diegeticControl: 'eraser_undo',
  }));

  const hintBtn = uiRoot.querySelector('[data-testid="sr-hint"]');
  hintBtn?.addEventListener('click', callbacks.onHint);
  bindFocus(hintBtn, () => ({
    scope: 'table',
    label: 'Brass Loupe Hint',
    diegeticControl: 'brass_loupe',
  }));
}

/**
 * 3. Unified Tactile Parlor Folio (Carved Stitched-Leather Partner Gallery + Parchment Tables/Decks/Rules/Daily/Audio)
 */
export function renderParlorFolioModal(
  modalRoot: HTMLElement,
  initialTab: FolioTabId,
  ctx: {
    getConfig: () => ClubTableConfig;
    getSave: () => SaveState;
    audioEngine: AudioEngine;
    inActiveMatch: boolean;
    onUpdateConfig: (patch: Partial<ClubTableConfig>) => void;
    onUpdateProfile: (patch: Partial<SaveState['profile']>) => void;
    onUpdateGameplayOptions?: (patch: Partial<GameplayOptions>) => void;
    onUpdateAudio: (patch: Partial<SaveState['audio']>) => void;
    onCustomCardBackChanged: (dataUrl?: string) => void;
    onDealGame: (configOverride?: Partial<ClubTableConfig>) => void;
    onReturnLobby: () => void;
    onClose: () => void;
  },
): void {
  let activeTab: FolioTabId = normalizeFolioTabId(initialTab);
  let updateStatusText = `BUILD ${getCurrentBuildId()}`;
  let updateReady = false;

  const close = () => {
    modalRoot.classList.remove('is-open');
    modalRoot.innerHTML = '';
    ctx.onClose();
  };

  const render = () => {
    const cfg = ctx.getConfig();
    const save = ctx.getSave();
    const gpOpts = getGameplayOptions(save);
    const gameDef = getGameDef(cfg.gameId);
    const canonicalWorld = resolveWorldId(cfg.worldId);
    const canonicalDeck = resolveDeckId(cfg.deckId);
    const isMahogany = false;

    let bodyHtml = '';

    if (activeTab === 'games_setup') {
      const variants = getVariantsForGame(cfg.gameId);
      const activeVariant = variants.find((v) => v.id === cfg.variantId) ?? variants[0];
      const activeVariantId = activeVariant.id;
      bodyHtml = `
        <div class="ledger-section">
          <h3>1. Choose Classic Card Game</h3>
          <div class="option-row">
            ${GAMES_CATALOG.map(
              (g) =>
                `<button type="button" class="stamp-toggle ${g.id === cfg.gameId ? 'is-selected' : ''}" data-pick-game="${g.id}" data-testid="folio-game-${g.id}">
                   ${esc(g.numberBadge)} • ${esc(g.title)} (${esc(g.playerCounts)})
                 </button>`,
            ).join('')}
          </div>
          <p class="ledger-section__hook">${esc(activeVariant.summary)}</p>
        </div>

        <div class="ledger-section">
          <h3>2. Rule Variant, Seats &amp; AI Craft</h3>
          <div class="option-row option-row--spaced">
            ${variants
              .map(
                (v) =>
                  `<button type="button" class="stamp-toggle ${activeVariantId === v.id ? 'is-selected' : ''}" data-pick-variant="${v.id}">
                     ${esc(v.label)}
                   </button>`,
              )
              .join('')}
            ${gameDef.supportedPlayerCounts
              .map(
                (pc) =>
                  `<button type="button" class="stamp-toggle ${cfg.playerCount === pc ? 'is-selected' : ''}" data-pick-seats="${pc}">
                     ${pc} Players
                   </button>`,
              )
              .join('')}
          </div>
          <div class="option-row">
            ${(['relaxed', 'club', 'master'] as DifficultyTier[])
              .map(
                (d) =>
                  `<button type="button" class="stamp-toggle ${cfg.difficulty === d ? 'is-selected' : ''}" data-pick-diff="${d}">
                     ${d.toUpperCase()} AI
                   </button>`,
              )
              .join('')}
            ${(['quick', 'standard', 'grand'] as const)
              .map(
                (tm) =>
                  `<button type="button" class="stamp-toggle ${cfg.targetMode === tm ? 'is-selected' : ''}" data-pick-target="${tm}">
                     ${tm.toUpperCase()} Stakes
                   </button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="ledger-section">
          <h3>3. Table Tempo, Hand Ergonomics &amp; Suit Clarity</h3>
          <div class="option-row option-row--spaced">
            ${(
              [
                ['relaxed', 'Tempo: Relaxed'],
                ['normal', 'Tempo: Normal'],
                ['fast', 'Tempo: Fast'],
              ] as Array<[GamePace, string]>
            )
              .map(
                ([pace, lbl]) =>
                  `<button type="button" class="stamp-toggle ${gpOpts.gamePace === pace ? 'is-selected' : ''}" data-pick-pace="${pace}" data-testid="folio-pace-${pace}">
                     ${esc(lbl)}
                   </button>`,
              )
              .join('')}
            <button type="button" class="stamp-toggle ${gpOpts.highlightLegalMoves ? 'is-selected' : ''}" data-toggle-highlight-legal="1" data-testid="folio-toggle-highlight-legal">
              Highlight Legal Cards: ${gpOpts.highlightLegalMoves ? 'ON' : 'OFF'}
            </button>
            <button type="button" class="stamp-toggle ${gpOpts.manualTableReplies ? 'is-selected' : ''}" data-toggle-manual-replies="1" data-testid="folio-toggle-manual-replies">
              Hands-On Replies &amp; Manual Pairing: ${gpOpts.manualTableReplies ? 'ON' : 'OFF'}
            </button>
            <button type="button" class="stamp-toggle ${gpOpts.fourColorSuitMode ? 'is-selected' : ''}" data-toggle-four-color="1" data-testid="folio-toggle-four-color">
              4-Color Suits: ${gpOpts.fourColorSuitMode ? 'ON' : 'OFF'}
            </button>
          </div>
          <div class="option-row option-row--spaced">
            ${(
              [
                ['eye_level', 'View: Parlor'],
                ['seated', 'View: Close Rail'],
                ['topdown', 'View: Overhead'],
              ] as Array<[CameraMode, string]>
            )
              .map(
                ([cm, lbl]) =>
                  `<button type="button" class="stamp-toggle ${(save.profile.cameraMode ?? 'eye_level') === cm ? 'is-selected' : ''}" data-pick-camera="${cm}" data-testid="folio-camera-${cm}">
                     ${esc(lbl)}
                   </button>`,
              )
              .join('')}
            ${(
              [
                ['lively', 'Banter: Lively'],
                ['balanced', 'Banter: Balanced'],
                ['quiet', 'Banter: Quiet'],
              ] as Array<[BanterFrequencyMode, string]>
            )
              .map(
                ([bf, lbl]) =>
                  `<button type="button" class="stamp-toggle ${gpOpts.banterFrequency === bf ? 'is-selected' : ''}" data-pick-banter="${bf}" data-testid="folio-banter-${bf}">
                     ${esc(lbl)}
                   </button>`,
              )
              .join('')}
          </div>
          <div class="option-row option-row--spaced">
            ${(
              [
                ['melds', 'Default Sort: Melds'],
                ['suit', 'Default Sort: Suit'],
                ['rank', 'Default Sort: Rank'],
              ] as Array<[PreferredSortMode, string]>
            )
              .map(
                ([sm, lbl]) =>
                  `<button type="button" class="stamp-toggle ${gpOpts.preferredSortMode === sm ? 'is-selected' : ''}" data-pick-default-sort="${sm}" data-testid="folio-sort-${sm}">
                     ${esc(lbl)}
                   </button>`,
              )
              .join('')}
            <button type="button" class="stamp-toggle ${gpOpts.handedness === 'right' ? 'is-selected' : ''}" data-pick-handedness="right" data-testid="folio-handed-right">
              Right-Handed
            </button>
            <button type="button" class="stamp-toggle ${gpOpts.handedness === 'left' ? 'is-selected' : ''}" data-pick-handedness="left" data-testid="folio-handed-left">
              Left-Handed
            </button>
          </div>
          <div class="option-row option-row--spaced">
            ${(
              [
                ['L3', '★ Smart Parlor Gaze'],
                ['L2', 'Elevated Tabletop'],
                ['L1', 'Classic Seated Gaze'],
              ] as Array<[LayoutMode, string]>
            )
              .map(
                ([lm, lbl]) =>
                  `<button type="button" class="stamp-toggle ${(save.profile.layoutMode ?? 'L3') === lm ? 'is-selected' : ''}" data-pick-layout="${lm}">
                     ${esc(lbl)}
                   </button>`,
              )
              .join('')}
            <button type="button" class="stamp-toggle ${cfg.jumboIndex ? 'is-selected' : ''}" data-toggle-jumbo="1">
              Jumbo Corner Indices: ${cfg.jumboIndex ? 'ON' : 'OFF'}
            </button>
          </div>
          <div class="option-row">
            ${(
              [
                ['auto', 'Detail: Auto'],
                ['high', 'Detail: High'],
                ['balanced', 'Detail: Balanced'],
                ['battery', 'Detail: Battery Saver'],
              ] as Array<[QualityTier, string]>
            )
              .map(
                ([qt, qLabel]) =>
                  `<button type="button" class="stamp-toggle ${save.profile.qualityTier === qt ? 'is-selected' : ''}" data-pick-quality="${qt}">
                     ${esc(qLabel)}
                   </button>`,
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (activeTab === 'partners') {
      const neededCount = Math.max(1, cfg.playerCount - 1);
      const activeSeatedOpps = cfg.opponents.slice(0, neededCount);
      bodyHtml = `
        <div class="ledger-section" style="margin-bottom:14px;">
          <h3>Seated Rivals (${neededCount} Seated for ${esc(gameDef.title)} ${cfg.playerCount}P • ${MASCOTS_CATALOG.length} Rivals)</h3>
          <p style="margin:0;font-size:14px;color:#3d2814;">Tap any rival portrait to seat or rotate from all ${MASCOTS_CATALOG.length} table animals. Standby rivals stay queued when toggling 2P / 3P / 4P.</p>
        </div>
        <div class="partner-breakout-grid">
          ${MASCOTS_CATALOG.map((m) => {
            const seatIdx = activeSeatedOpps.indexOf(m.id);
            const isSeated = seatIdx >= 0;
            const standbyIdx = !isSeated ? cfg.opponents.indexOf(m.id) : -1;
            const homeWorld = WORLDS_CATALOG.find((w) => w.id === m.homeWorldId)?.name ?? '';
            const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
            const cameoImg = resolveOfflineSafeImgSrc(
              typeof navigator !== 'undefined' && navigator.onLine === false ? m.artPath : m.bustPath,
              cameoFallback,
            );
            return `
              <button type="button" class="leather-frame-card ${isSeated ? 'is-selected' : ''}" data-toggle-partner="${m.id}" data-testid="partner-card-${m.id}">
                <div class="leather-frame-card__portrait-well">
                  <img
                    class="leather-frame-card__img"
                    src="${esc(cameoImg.src)}"
                    data-fallback-src="${esc(cameoFallback)}"
                    ${cameoImg.deferredOfflineUrl ? `data-offline-src="${esc(cameoImg.deferredOfflineUrl)}"` : ''}
                    alt="${esc(m.name)}"
                  />
                </div>
                <div class="leather-frame-card__nameplate">${esc(m.name)}</div>
                <div class="leather-frame-card__badge">${esc(MASCOT_AI_PERSONALITIES[m.id]?.archetypeLabel ?? m.badge)} • ${esc(m.species)}</div>
                <div class="leather-frame-card__meta">${
                  isSeated
                    ? `★ SEAT ${seatIdx + 1} ACTIVE`
                    : standbyIdx >= 0
                      ? `STANDBY SEAT ${standbyIdx + 1}`
                      : esc(homeWorld)
                }</div>
              </button>
            `;
          }).join('')}
        </div>
      `;
    } else if (activeTab === 'worlds_decks') {
      bodyHtml = `
        <div class="ledger-section">
          <h3>Parlor Venues &amp; Table Surfaces</h3>
          <div class="parchment-grid parchment-grid--venues">
            ${WORLDS_CATALOG.map(
              (w) => {
                const thumbFallback = getVenueThumbFallbackDataUri(w.name, w.feltHex);
                const thumbImg = resolveOfflineSafeImgSrc(w.backdropPath, thumbFallback);
                return `
                <button type="button" class="parchment-choice parchment-choice--compact ${canonicalWorld === w.id ? 'is-selected' : ''}" data-pick-world="${w.id}" data-testid="world-card-${w.id}">
                  <img
                    class="parchment-choice__thumb"
                    src="${esc(thumbImg.src)}"
                    data-fallback-src="${esc(thumbFallback)}"
                    ${thumbImg.deferredOfflineUrl ? `data-offline-src="${esc(thumbImg.deferredOfflineUrl)}"` : ''}
                    alt="${esc(w.name)}"
                  />
                  <div class="parchment-choice__title">${esc(w.name)}</div>
                  <div>
                    <span class="parchment-choice__tag">${esc(w.tableShapeLabel)}</span>
                  </div>
                  <div class="parchment-choice__desc">${esc(w.surfaceMaterialLabel)}</div>
                </button>
              `;
              },
            ).join('')}
          </div>
        </div>

        <div class="ledger-section">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h3 style="margin:0;">Illustrated Collector Playing Card Decks</h3>
            <div class="option-row" style="gap:6px;flex-wrap:wrap;">
              <label class="brass-plaque-btn" style="display:inline-flex;align-items:center;min-height:44px;padding:4px 10px;text-transform:none;letter-spacing:0;white-space:nowrap;">
                Upload Custom Card-Back Photo
                <input type="file" accept="image/*" data-upload-card-back="1" style="display:none;" />
              </label>
              <button type="button" class="stamp-toggle" style="white-space:nowrap;" data-clear-card-back="1">Clear Custom Photo</button>
            </div>
          </div>
          <div class="parchment-grid parchment-grid--decks">
            ${DECKS_CATALOG.map(
              (d) => `
                <button type="button" class="parchment-choice parchment-choice--compact ${canonicalDeck === d.id ? 'is-selected' : ''}" data-pick-deck="${d.id}" data-testid="deck-card-${d.id}">
                  <div class="parchment-choice__title">${esc(d.name)}</div>
                  <div>
                    <span class="parchment-choice__tag">${d.fourColor ? '4-Color Suit Inks' : '2-Color Fine Press'}</span>
                  </div>
                  <div class="parchment-choice__desc">${esc(d.subtitle)}</div>
                </button>
              `,
            ).join('')}
          </div>
        </div>
      `;
    } else if (activeTab === 'rules_daily') {
      const daily = getDailyChallengeForDate();
      const streakDays = buildStreakCalendar(save.dailyHistory, 7);
      const rules = GAME_RULES_DIGEST[cfg.gameId];
      bodyHtml = `
        <div class="ledger-section">
          <h3>Daily Club Challenge — ${esc(daily.dateKey)}</h3>
          <p style="margin:0 0 6px;font-size:14px;"><strong>${esc(daily.title)}</strong> • ${esc(daily.subtitle)} • Current Streak: <strong>${save.dailyStreak} day${save.dailyStreak === 1 ? '' : 's'}</strong></p>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div class="option-row" style="gap:5px;">
              ${streakDays
                .map(
                  (d) =>
                    `<span class="parchment-choice__tag">${esc(d.dayShort)} ${d.dayNumber}: ${d.completed ? '★ DONE' : '·'}</span>`,
                )
                .join('')}
            </div>
            <button type="button" class="wax-seal-btn" style="padding:6px 12px;" data-start-daily="1" data-testid="start-daily-btn">Deal Daily Hand</button>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Parlor Rules — ${esc(gameDef.title)}</h3>
          <p style="margin:0 0 8px;font-size:14px;"><strong>Objective:</strong> ${esc(rules.objective)}</p>
          <ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.45;">
            ${rules.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}
          </ul>
        </div>

        <div class="ledger-section">
          <h3>Collector Trophies &amp; Card Trims (${save.unlockedAchievementIds.length} / ${ACHIEVEMENTS_CATALOG.length} Unlocked)</h3>
          <div class="option-row" style="margin-bottom:10px;">
            <button type="button" class="stamp-toggle ${!save.profile.equippedTrimId ? 'is-selected' : ''}" data-equip-trim="">Standard Stock Edge</button>
            ${COLLECTOR_UNLOCKS_CATALOG.filter((u) => u.kind === 'deck_trim')
              .map((u) => {
                const trimUnlocked = save.unlockedCollectorIds.includes(u.id);
                return `<button type="button" class="stamp-toggle ${save.profile.equippedTrimId === u.id && trimUnlocked ? 'is-selected' : ''}" data-equip-trim="${u.id}" ${trimUnlocked ? '' : 'disabled'} title="${esc(u.requirementText)}">
                     ${trimUnlocked ? '★ ' : 'Locked: '}${esc(u.name)}
                   </button>`;
              })
              .join('')}
          </div>
          <div class="parchment-grid">
            ${ACHIEVEMENTS_CATALOG.map((a) => {
              const unlocked = save.unlockedAchievementIds.includes(a.id);
              return `
                <div class="parchment-choice ${unlocked ? 'is-selected' : ''}">
                  <div class="parchment-choice__title">${unlocked ? '★ ' : ''}${esc(a.title)}</div>
                  <div class="parchment-choice__desc">${esc(a.description)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      const snap = ctx.audioEngine.getSnapshot();
      const recordNum = (snap.settings.currentTrackIndex ?? 0) + 1;
      const totalRecords = 7;
      const partnerChimesOn = save.audio.partnerChimes !== false;
      const fmtVol = (v: number): string => {
        const p = Math.round(v * 100);
        return p >= 100 ? 'Full' : `${p}%`;
      };
      bodyHtml = `
        <div class="ledger-section">
          <h3>Brass Pocket-Watch Acoustic Mixer &amp; Jukebox</h3>
          <div class="slider-row">
            <label for="sl-music">Chamber Score</label>
            <input id="sl-music" type="range" min="0" max="100" value="${Math.round(save.audio.musicVolume * 100)}" data-vol="musicVolume" />
            <span>${fmtVol(save.audio.musicVolume)}</span>
          </div>
          <div class="slider-row">
            <label for="sl-amb">Room Bed</label>
            <input id="sl-amb" type="range" min="0" max="100" value="${Math.round(save.audio.ambienceVolume * 100)}" data-vol="ambienceVolume" />
            <span>${fmtVol(save.audio.ambienceVolume)}</span>
          </div>
          <div class="slider-row">
            <label for="sl-sfx">Table Foley</label>
            <input id="sl-sfx" type="range" min="0" max="100" value="${Math.round(save.audio.sfxVolume * 100)}" data-vol="sfxVolume" />
            <span>${fmtVol(save.audio.sfxVolume)}</span>
          </div>
          <div class="jukebox-readout" data-testid="jukebox-now-playing">
            <div class="jukebox-readout__title">Now Playing: Record ${recordNum} of ${totalRecords} — ${esc(snap.currentTrack.title)}</div>
            <div class="jukebox-readout__sub">${esc(snap.currentTrack.subtitle)}</div>
          </div>
          <div class="option-row" style="margin-top:10px;">
            <button type="button" class="brass-plaque-btn" data-prev-track="1" data-testid="prev-record-btn">◀ Prev Record</button>
            <button type="button" class="brass-plaque-btn" data-next-track="1" data-testid="next-record-btn">Next Record ▶</button>
            <button type="button" class="stamp-toggle ${partnerChimesOn ? 'is-selected' : ''}" data-toggle-partner-chimes="1" data-testid="toggle-partner-chimes">
              Partner Chimes: ${partnerChimesOn ? 'ON' : 'OFF'}
            </button>
            <button type="button" class="stamp-toggle ${save.audio.ownMusicMode ? 'is-selected' : ''}" data-toggle-own-music="1" data-testid="toggle-own-music">
              Own Music Mode (Mute Score &amp; Bookmark Track): ${save.audio.ownMusicMode ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Player Signature &amp; Club Edition Updates</h3>
          <div class="option-row">
            <label style="font-weight:700;font-size:14px;">
              Player Signature:
              <input type="text" maxlength="14" value="${esc(save.profile.playerName)}" data-player-name="1" style="margin-left:8px;padding:6px 10px;border:2px solid #8d6b35;border-radius:3px;background:#fffaf0;font-family:Georgia,serif;font-size:14px;" />
            </label>
            <button type="button" class="brass-plaque-btn" data-check-updates="1" data-testid="check-updates-btn">
              ${updateReady ? 'Apply Update Now' : 'Check for Updates'}
            </button>
            <span class="parchment-choice__tag" data-testid="update-status-badge">${esc(updateStatusText)}</span>
          </div>
        </div>
      `;
    }

    modalRoot.classList.add('is-open');
    modalRoot.innerHTML = `
      <div class="parlor-folio ${isMahogany ? 'parlor-folio--mahogany' : ''}" role="dialog" aria-modal="true" data-testid="parlor-folio">
        <div class="parlor-folio__header">
          <div>
            <h2 class="parlor-folio__title">${isMahogany ? 'Choose Your Parlor Partner' : 'The Classics — Parlor Folio'}</h2>
            <p class="parlor-folio__subtitle">${esc(gameDef.title)} (${esc(gameDef.playerCounts)}) • ${esc(WORLDS_CATALOG.find((w) => w.id === canonicalWorld)?.name ?? '')}</p>
          </div>
          <button type="button" class="brass-plaque-btn" data-close-folio="1" data-testid="close-folio-btn">Close</button>
        </div>
        <div class="folio-tabs" role="tablist">
          <button type="button" class="folio-tab ${activeTab === 'games_setup' ? 'is-active' : ''}" data-tab="games_setup">Games &amp; Ruleset</button>
          <button type="button" class="folio-tab ${activeTab === 'partners' ? 'is-active' : ''}" data-tab="partners">Partners (${MASCOTS_CATALOG.length})</button>
          <button type="button" class="folio-tab ${activeTab === 'worlds_decks' ? 'is-active' : ''}" data-tab="worlds_decks">Tables &amp; Decks</button>
          <button type="button" class="folio-tab ${activeTab === 'rules_daily' ? 'is-active' : ''}" data-tab="rules_daily">Daily &amp; Trophies</button>
          <button type="button" class="folio-tab ${activeTab === 'audio' ? 'is-active' : ''}" data-tab="audio">Sound &amp; Club</button>
        </div>
        <div class="parlor-folio__body-wrap">
          <div class="parlor-folio__body folio-body" data-folio-body="1">
            ${bodyHtml}
          </div>
          <div class="parlor-folio__scroll-fade" data-folio-scroll-fade="1" aria-hidden="true"></div>
        </div>
        <div class="parlor-folio__footer">
          <div class="option-row">
            ${
              ctx.inActiveMatch
                ? `<button type="button" class="brass-plaque-btn" data-return-lobby="1">Return to Lobby Table</button>`
                : ''
            }
          </div>
          <button type="button" class="wax-seal-btn" data-deal-now="1" data-testid="folio-deal-btn">
            Deal ${esc(gameDef.title)}
          </button>
        </div>
      </div>
    `;

    hydrateOfflineSafeImages(modalRoot);

    const folioBody = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
    const scrollFade = modalRoot.querySelector<HTMLElement>('[data-folio-scroll-fade]');
    if (folioBody) {
      requestAnimationFrame(() => {
        // Prevent resting scrollTop=0 mid-line text/card slicing on trophy grids across all rule lengths
        const bodyRect = folioBody.getBoundingClientRect();
        if (bodyRect.height > 80 && folioBody.scrollTop === 0) {
          const cards = Array.from(folioBody.querySelectorAll<HTMLElement>('.parchment-grid .parchment-choice'));
          let pushPx = 0;
          let pushTop = Infinity;
          for (const card of cards) {
            const r = card.getBoundingClientRect();
            const relTop = r.top - bodyRect.top;
            const relBot = r.bottom - bodyRect.top;
            if (relTop > 40 && relTop < bodyRect.height - 2 && relBot > bodyRect.height - 2) {
              pushTop = Math.min(pushTop, relTop);
              pushPx = Math.max(pushPx, Math.ceil(bodyRect.height - relTop + 4));
            }
          }
          if (pushPx > 0 && pushPx < 120) {
            for (const card of cards) {
              const relTop = card.getBoundingClientRect().top - bodyRect.top;
              if (Math.abs(relTop - pushTop) <= 6) {
                card.style.marginTop = `${pushPx}px`;
              }
            }
          }
        }
        if (scrollFade) {
          const hasMoreBelow =
            folioBody.scrollHeight - folioBody.scrollTop - folioBody.clientHeight > 18;
          scrollFade.classList.toggle('is-visible', hasMoreBelow);
        }
      });
      if (scrollFade) {
        folioBody.addEventListener(
          'scroll',
          () => {
            const hasMoreBelow =
              folioBody.scrollHeight - folioBody.scrollTop - folioBody.clientHeight > 18;
            scrollFade.classList.toggle('is-visible', hasMoreBelow);
          },
          { passive: true },
        );
      }
    }

    // Wire folio interactions
    modalRoot.querySelector('[data-close-folio]')?.addEventListener('click', close);
    modalRoot.querySelector('[data-return-lobby]')?.addEventListener('click', () => {
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onReturnLobby();
    });
    modalRoot.querySelector('[data-deal-now]')?.addEventListener('click', () => {
      const latestCfg = ctx.getConfig();
      const latestVariants = getVariantsForGame(latestCfg.gameId);
      const needsVariantSync = !latestVariants.some((v) => v.id === latestCfg.variantId);
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onDealGame(needsVariantSync ? { variantId: latestVariants[0].id } : undefined);
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = normalizeFolioTabId(b.dataset.tab);
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-game]').forEach((b) => {
      b.addEventListener('click', () => {
        const gid = b.dataset.pickGame as GameId;
        const g = getGameDef(gid);
        const firstVariant = getVariantsForGame(gid)[0].id;
        const nextCount = g.supportedPlayerCounts.includes(cfg.playerCount)
          ? cfg.playerCount
          : g.supportedPlayerCounts[0];
        ctx.onUpdateConfig({ gameId: gid, variantId: firstVariant, playerCount: nextCount });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-variant]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateConfig({ variantId: b.dataset.pickVariant! });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-seats]').forEach((b) => {
      b.addEventListener('click', () => {
        const pc = Number(b.dataset.pickSeats) as 2 | 3 | 4;
        ctx.onUpdateConfig({ playerCount: pc });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-diff]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateConfig({ difficulty: b.dataset.pickDiff as DifficultyTier });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-target]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateConfig({ targetMode: b.dataset.pickTarget as ClubTableConfig['targetMode'] });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-layout]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateProfile({ layoutMode: b.dataset.pickLayout as LayoutMode });
        render();
      });
    });

    modalRoot.querySelector('[data-toggle-jumbo]')?.addEventListener('click', () => {
      const next = !cfg.jumboIndex;
      ctx.onUpdateConfig({ jumboIndex: next });
      ctx.onUpdateProfile({ jumboIndex: next });
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-quality]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateProfile({ qualityTier: b.dataset.pickQuality as QualityTier });
        render();
      });
    });

    const applyGameplayOpt = (patch: Partial<GameplayOptions>) => {
      if (ctx.onUpdateGameplayOptions) {
        ctx.onUpdateGameplayOptions(patch);
      } else {
        ctx.onUpdateProfile(patch as Partial<SaveState['profile']>);
      }
      render();
    };

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-pace]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ gamePace: b.dataset.pickPace as GamePace });
      });
    });

    modalRoot.querySelector('[data-toggle-highlight-legal]')?.addEventListener('click', () => {
      applyGameplayOpt({ highlightLegalMoves: !gpOpts.highlightLegalMoves });
    });

    modalRoot.querySelector('[data-toggle-manual-replies]')?.addEventListener('click', () => {
      const nextManual = !gpOpts.manualTableReplies;
      ctx.onUpdateConfig({ interactiveTableMode: nextManual });
      applyGameplayOpt({ manualTableReplies: nextManual });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-banter]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ banterFrequency: b.dataset.pickBanter as BanterFrequencyMode });
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-camera]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateProfile({ cameraMode: b.dataset.pickCamera as CameraMode });
        render();
      });
    });

    modalRoot.querySelector('[data-toggle-four-color]')?.addEventListener('click', () => {
      applyGameplayOpt({ fourColorSuitMode: !gpOpts.fourColorSuitMode });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-default-sort]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ preferredSortMode: b.dataset.pickDefaultSort as PreferredSortMode });
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-handedness]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ handedness: b.dataset.pickHandedness as 'left' | 'right' });
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-toggle-partner]').forEach((b) => {
      b.addEventListener('click', () => {
        const pid = b.dataset.togglePartner as MascotId;
        const needed = Math.max(1, cfg.playerCount - 1);
        const fallbackOrder = MASCOTS_CATALOG.map((m) => m.id);
        const fullLineup: MascotId[] = [];
        for (const m of [...cfg.opponents, ...fallbackOrder]) {
          if (!fullLineup.includes(m)) fullLineup.push(m);
          if (fullLineup.length >= 3) break;
        }
        let activePrefix = fullLineup.slice(0, needed);
        const standbyTail = fullLineup.slice(needed);

        if (needed === 1) {
          // Replace seat 1 while preserving previous seat 1 in standby slots 2..3!
          const nextLineup: MascotId[] = [pid];
          for (const m of fullLineup) {
            if (!nextLineup.includes(m)) nextLineup.push(m);
            if (nextLineup.length === 3) break;
          }
          ctx.onUpdateConfig({ opponents: nextLineup });
        } else {
          if (activePrefix.includes(pid)) {
            if (activePrefix.length > 1) {
              activePrefix = activePrefix.filter((x) => x !== pid);
              // Pull first non-duplicate standby companion forward to keep activePrefix === needed
              for (const m of [...standbyTail, ...fallbackOrder]) {
                if (m !== pid && !activePrefix.includes(m)) {
                  activePrefix.push(m);
                  if (activePrefix.length === needed) break;
                }
              }
            }
          } else {
            activePrefix.push(pid);
            while (activePrefix.length > needed) {
              const rotatedOut = activePrefix.shift()!;
              standbyTail.unshift(rotatedOut);
            }
          }
          const nextLineup: MascotId[] = [...activePrefix];
          for (const m of [...standbyTail, ...fallbackOrder]) {
            if (!nextLineup.includes(m)) nextLineup.push(m);
            if (nextLineup.length === 3) break;
          }
          ctx.onUpdateConfig({ opponents: nextLineup });
        }
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-world]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateConfig({ worldId: b.dataset.pickWorld as WorldId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-deck]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.onUpdateConfig({ deckId: b.dataset.pickDeck as DeckId });
        render();
      });
    });

    const uploadInput = modalRoot.querySelector<HTMLInputElement>('[data-upload-card-back]');
    uploadInput?.addEventListener('change', async () => {
      const file = uploadInput.files?.[0];
      if (!file) return;
      const stored = await uploadAndStoreCustomPhoto('card_back', file);
      ctx.onUpdateProfile({ customCardBackId: stored.id });
      ctx.onUpdateConfig({ deckId: 'custom_photo' });
      ctx.onCustomCardBackChanged(stored.dataUrl);
      render();
    });

    modalRoot.querySelector('[data-clear-card-back]')?.addEventListener('click', async () => {
      await deleteCustomPhoto('card_back');
      ctx.onUpdateProfile({ customCardBackId: undefined });
      if (cfg.deckId === 'custom_photo') ctx.onUpdateConfig({ deckId: 'hoyle_heritage' });
      ctx.onCustomCardBackChanged(undefined);
      render();
    });

    modalRoot.querySelector('[data-start-daily]')?.addEventListener('click', () => {
      const spec = getDailyChallengeForDate();
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onDealGame({
        gameId: 'go_fish',
        variantId: spec.config.rulePreset,
        playerCount: spec.config.playerCount,
        opponents: [...spec.config.opponents],
        difficulty: spec.config.difficulty,
        targetMode: spec.config.targetMode,
        worldId: spec.config.worldId,
        deckId: spec.config.deckId,
        seed: spec.seed,
        isDailyChallenge: true,
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-equip-trim]').forEach((b) => {
      b.addEventListener('click', () => {
        const trimId = b.dataset.equipTrim || undefined;
        if (trimId && !save.unlockedCollectorIds.includes(trimId)) return;
        ctx.onUpdateProfile({ equippedTrimId: trimId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.vol as 'musicVolume' | 'ambienceVolume' | 'sfxVolume';
        const pct = Math.max(0, Math.min(100, Math.round(Number(inp.value))));
        ctx.onUpdateAudio({ [key]: pct / 100 });
        const readout = inp.nextElementSibling;
        if (readout) readout.textContent = pct >= 100 ? 'Full' : `${pct}%`;
      });
    });

    modalRoot.querySelector('[data-toggle-own-music]')?.addEventListener('click', () => {
      ctx.onUpdateAudio({ ownMusicMode: !save.audio.ownMusicMode });
      render();
    });

    modalRoot.querySelector('[data-toggle-partner-chimes]')?.addEventListener('click', () => {
      const curOn = save.audio.partnerChimes !== false;
      ctx.onUpdateAudio({ partnerChimes: !curOn });
      render();
    });

    modalRoot.querySelector('[data-prev-track]')?.addEventListener('click', () => {
      ctx.audioEngine.prevTrack();
      ctx.onUpdateAudio({ currentTrackIndex: ctx.audioEngine.getSettings().currentTrackIndex });
      render();
    });

    modalRoot.querySelector('[data-next-track]')?.addEventListener('click', () => {
      ctx.audioEngine.nextTrack();
      ctx.onUpdateAudio({ currentTrackIndex: ctx.audioEngine.getSettings().currentTrackIndex });
      render();
    });

    const nameInput = modalRoot.querySelector<HTMLInputElement>('[data-player-name]');
    nameInput?.addEventListener('input', () => {
      ctx.onUpdateProfile({ playerName: nameInput.value.trim().slice(0, 14) || 'You' });
    });
    nameInput?.addEventListener('change', () => {
      ctx.onUpdateProfile({ playerName: nameInput.value.trim().slice(0, 14) || 'You' });
      render();
    });

    modalRoot.querySelector('[data-check-updates]')?.addEventListener('click', async () => {
      if (updateReady) {
        await applyAppUpdate();
        return;
      }
      const res = await checkForAppUpdate('./version.json');
      updateStatusText = res.message;
      updateReady = res.status === 'update_available';
      render();
    });
  };

  render();
}

function renderCardMiniChip(cardLabel: string, fourColor = false): string {
  let colorCls = '';
  if (cardLabel.includes('♥')) {
    colorCls = 'card-mini-chip--red';
  } else if (cardLabel.includes('♦')) {
    colorCls = fourColor ? 'card-mini-chip--blue' : 'card-mini-chip--red';
  } else if (fourColor && cardLabel.includes('♣')) {
    colorCls = 'card-mini-chip--green';
  }
  return `<span class="card-mini-chip ${colorCls}">${esc(cardLabel)}</span>`;
}

export interface PostHandLedgerHandle {
  toggleInspectTable: () => void;
  isInspectingTable: () => boolean;
}

/**
 * 4. Ruled Cream Parchment Post-Hand / Post-Match Ledger Ceremony (Works Across All 6 Games!)
 *    Includes Inspect-Table toggle (Esc-safe, zero soft-lock), Go Fish EV Coaching & Replay Scrubber,
 *    and Gin Rummy Knocker/Defender Showdown Spread.
 */
export function renderPostHandParchmentLedger(
  modalRoot: HTMLElement,
  summary: UniversalPostHandSummary,
  newlyUnlockedAchievementIds: string[],
  callbacks: {
    onNextHand: () => void;
    onRematch: () => void;
    onReturnLobby: () => void;
    onReturnToTable?: () => void;
  },
): PostHandLedgerHandle {
  let inspectingTable = false;
  const isHandComplete = summary.isHandComplete ?? true;
  const replayFrames = summary.goFishCoaching?.replayFrames ?? [];
  let replayIdx = Math.max(0, replayFrames.length - 1);

  const cleanupModal = () => {
    modalRoot.classList.remove('is-open', 'is-inspecting');
    modalRoot.innerHTML = '';
  };

  const render = () => {
    modalRoot.classList.add('is-open');
    modalRoot.classList.toggle('is-inspecting', inspectingTable);

    if (inspectingTable) {
      modalRoot.innerHTML = `
        <div class="ledger-inspect-dock" data-testid="post-hand-inspect-dock">
          <button type="button" class="brass-plaque-btn" data-return-ledger="1" data-testid="return-to-ledger-btn">
            Return to Score Ledger (Esc)
          </button>
          ${
            !isHandComplete
              ? `<button type="button" class="wax-seal-btn" data-dock-return="1" data-testid="dock-return-table-btn">Return to Table</button>`
              : !summary.isMatchOver
                ? `<button type="button" class="wax-seal-btn" data-dock-next="1" data-testid="dock-next-hand-btn">Deal Next Hand</button>`
                : `<button type="button" class="wax-seal-btn" data-dock-rematch="1" data-testid="dock-rematch-btn">Fresh Match</button>`
          }
        </div>
      `;
      modalRoot.querySelector('[data-return-ledger]')?.addEventListener('click', () => {
        inspectingTable = false;
        render();
      });
      modalRoot.querySelector('[data-dock-return]')?.addEventListener('click', () => {
        cleanupModal();
        callbacks.onReturnToTable?.();
      });
      modalRoot.querySelector('[data-dock-next]')?.addEventListener('click', () => {
        cleanupModal();
        callbacks.onNextHand();
      });
      modalRoot.querySelector('[data-dock-rematch]')?.addEventListener('click', () => {
        cleanupModal();
        callbacks.onRematch();
      });
      return;
    }

    const gf = summary.goFishCoaching;
    const activeFrame = replayFrames[replayIdx];
    const gin = summary.ginShowdown;
    const useFourColor = getGameplayOptions().fourColorSuitMode;
    const chipHtml = (lbl: string) => renderCardMiniChip(lbl, useFourColor);
    const ledgerHeading = isHandComplete ? summary.headline : 'LIVE HAND LEDGER & TURN LOG';
    const optimalReadsText = gf
      ? gf.totalDecisions === 0
        ? '0 / 0 (Play a turn to record EV reads)'
        : gf.optimalCount === gf.totalDecisions
          ? `Perfect (All ${gf.totalDecisions} / ${gf.totalDecisions} Optimal)`
          : `${gf.optimalCount} / ${gf.totalDecisions} (${gf.decisionAccuracyPct}%)`
      : '';
    const bestMoveText = gf
      ? gf.totalDecisions === 0
        ? 'Awaiting first decision'
        : gf.bestMoveNote ?? 'Clean opening discipline.'
      : '';
    const biggestMissText = gf
      ? gf.totalDecisions === 0
        ? 'No decisions recorded yet'
        : gf.biggestMissNote ?? 'Zero suboptimal asks — every ask matched top EV!'
      : '';
    const recentTurnLog = [...(summary.recentPlays ?? [])].reverse();

    modalRoot.innerHTML = `
      <div class="parlor-folio" role="dialog" aria-modal="true" data-testid="post-hand-ledger" data-hand-complete="${isHandComplete ? 'true' : 'false'}">
        <div class="parlor-folio__header">
          <div>
            <h2 class="parlor-folio__title">${esc(ledgerHeading)}</h2>
            <p class="parlor-folio__subtitle">${esc(summary.gameTitle)} • ${esc(summary.subheadline)}</p>
          </div>
          <button type="button" class="brass-plaque-btn" data-ledger-inspect="1" data-testid="post-hand-inspect">
            Inspect Table
          </button>
        </div>
        <div class="parlor-folio__body folio-body">
          <div class="ledger-section">
            <h3>Official Parlor Standings</h3>
            <table class="ledger-table">
              <thead>
                <tr>
                  <th>Seat</th>
                  <th>Tally</th>
                  <th>Round Notes</th>
                  <th>Breakdown</th>
                </tr>
              </thead>
              <tbody>
                ${summary.standings
                  .map(
                    (row) => `
                      <tr class="${row.isWinner ? 'is-winner' : ''}">
                        <td>${row.isWinner ? '★ ' : ''}${esc(row.name)}</td>
                        <td>${row.score}</td>
                        <td>${esc(row.deltaText)}</td>
                        <td>${esc(row.detail)}</td>
                      </tr>
                    `,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="option-row">
            ${summary.highlights
              .map(
                (h) =>
                  `<span class="parchment-choice__tag">${esc(h.label)}: <strong>${esc(h.value)}</strong></span>`,
              )
              .join('')}
            <span class="parchment-choice__tag">Eraser Undos: <strong>${summary.undosUsed}</strong></span>
          </div>

          ${
            gin
              ? `<div class="ledger-section" style="margin-top:14px;" data-testid="gin-showdown-section">
                   <h3>Gin Rummy Showdown Spread — ${esc(gin.outcome)} (+${gin.pointsAwarded} pts)</h3>
                   <div class="showdown-columns">
                     <div class="showdown-seat-box">
                       <div style="font-weight:800;margin-bottom:6px;font-size:14px;">Knocker: ${esc(gin.knockerName)} (${gin.knockerDeadwoodPts} DW)</div>
                       <div style="font-size:14px;margin-bottom:4px;"><strong>Melds:</strong> ${
                         gin.knockerMelds.length > 0
                           ? gin.knockerMelds
                               .map((m) => `<span class="card-chip-group">${m.map(chipHtml).join('')}</span>`)
                               .join('')
                           : '<em>None</em>'
                       }</div>
                       <div style="font-size:14px;"><strong>Deadwood:</strong> ${
                         gin.knockerDeadwood.length > 0
                           ? gin.knockerDeadwood.map(chipHtml).join(' ')
                           : '<em>0 — Pure Gin!</em>'
                       }</div>
                     </div>
                     <div class="showdown-seat-box">
                       <div style="font-weight:800;margin-bottom:6px;font-size:14px;">Defender: ${esc(gin.defenderName)} (${gin.defenderNetDeadwoodPts} Net DW)</div>
                       <div style="font-size:14px;margin-bottom:4px;"><strong>Melds:</strong> ${
                         gin.defenderMelds.length > 0
                           ? gin.defenderMelds
                               .map((m) => `<span class="card-chip-group">${m.map(chipHtml).join('')}</span>`)
                               .join('')
                           : '<em>None</em>'
                       }</div>
                       ${
                         gin.defenderLayoffs.length > 0
                           ? `<div style="font-size:14px;margin-bottom:4px;"><strong>Layoffs:</strong> ${gin.defenderLayoffs.map(chipHtml).join(' ')}</div>`
                           : ''
                       }
                       <div style="font-size:14px;"><strong>Remaining Deadwood:</strong> ${
                         gin.defenderDeadwood.length > 0
                           ? gin.defenderDeadwood.map(chipHtml).join(' ')
                           : '<em>0 pts</em>'
                       }</div>
                     </div>
                   </div>
                 </div>`
              : ''
          }

          ${
            gf
              ? `<div class="ledger-section" style="margin-top:14px;" data-testid="gofish-coaching-section">
                   <h3>Loupe EV Coaching &amp; Turn-by-Turn Replay</h3>
                   <div style="font-size:14px;line-height:1.45;margin-bottom:8px;">
                     <div><strong>Optimal Reads:</strong> ${esc(optimalReadsText)}</div>
                     <div><strong>Best Move:</strong> ${esc(bestMoveText)}</div>
                     <div><strong>Biggest EV Miss:</strong> ${esc(biggestMissText)}</div>
                   </div>
                   ${
                     replayFrames.length > 0 && activeFrame
                       ? `<div class="slider-row" style="grid-template-columns:110px 1fr 78px;margin-bottom:4px;">
                            <label for="gf-replay-range">Replay Beat</label>
                            <input id="gf-replay-range" type="range" min="0" max="${replayFrames.length - 1}" value="${replayIdx}" data-replay-scrubber="1" data-testid="replay-scrubber" />
                            <span>${replayIdx + 1} / ${replayFrames.length}</span>
                          </div>
                          <div class="replay-frame-card" data-testid="replay-frame-detail">
                            <div><strong>Turn ${activeFrame.turnNumber}:</strong> ${esc(activeFrame.message)}</div>
                            <div style="margin-top:4px;font-size:14px;color:#4e3b27;">${esc(activeFrame.scoresText)} • Pond: ${activeFrame.pondCount} • Sets on Wood: ${activeFrame.meldsTotal}</div>
                            <div style="margin-top:5px;"><strong>Your Hand:</strong> ${
                              activeFrame.humanHandLabels.length > 0
                                ? activeFrame.humanHandLabels.map(chipHtml).join(' ')
                                : '<em>Empty</em>'
                            }</div>
                            ${
                              activeFrame.revealedTellNote
                                ? `<div style="margin-top:5px;color:#8b1c1c;font-weight:700;">★ ${esc(activeFrame.revealedTellNote)}</div>`
                                : ''
                            }
                          </div>`
                       : ''
                   }
                 </div>`
              : `<div class="ledger-section" style="margin-top:14px;" data-testid="ledger-turn-log-section">
                   <h3>Turn-by-Turn Table Log</h3>
                   ${
                     recentTurnLog.length > 0
                       ? `<ul class="popover-plays-list">
                            ${recentTurnLog
                              .slice(0, 5)
                              .map(
                                (rp) => {
                                  const stripped = rp.summary.startsWith(`${rp.actorName} `)
                                    ? rp.summary.slice(rp.actorName.length + 1)
                                    : rp.summary;
                                  const cleanSum = stripped
                                    ? stripped.charAt(0).toUpperCase() + stripped.slice(1)
                                    : stripped;
                                  return `
                                  <li class="popover-plays-list__item ${rp.isHighlight ? 'is-highlight' : ''}">
                                    <strong>${esc(rp.actorName)}:</strong> ${esc(cleanSum)}
                                  </li>
                                `;
                                },
                              )
                              .join('')}
                          </ul>`
                       : `<div class="parlor-popover__empty">Opening deal — play a turn to record table history.</div>`
                   }
                 </div>`
          }

          ${
            newlyUnlockedAchievementIds.length > 0
              ? `<div class="ledger-section" style="margin-top:14px;">
                   <h3>Newly Stamped Collector Trophies!</h3>
                   <div class="option-row">
                     ${newlyUnlockedAchievementIds
                       .map((id) => {
                         const a = ACHIEVEMENTS_CATALOG.find((x) => x.id === id);
                         return `<span class="parchment-choice__tag">★ ${esc(a?.title ?? id)}</span>`;
                       })
                       .join('')}
                   </div>
                 </div>`
              : ''
          }
        </div>
        <div class="parlor-folio__footer">
          <button type="button" class="brass-plaque-btn" data-ledger-lobby="1" data-testid="post-hand-lobby">
            Parlor Lobby Table
          </button>
          <div class="option-row">
            <button type="button" class="brass-plaque-btn" data-ledger-rematch="1" data-testid="post-hand-rematch">
              Fresh Match
            </button>
            ${
              !isHandComplete
                ? `<button type="button" class="wax-seal-btn" data-ledger-return="1" data-testid="post-hand-return-table">
                     Return to Table
                   </button>`
                : !summary.isMatchOver
                  ? `<button type="button" class="wax-seal-btn" data-ledger-next="1" data-testid="post-hand-next">
                       Deal Next Hand
                     </button>`
                  : ''
            }
          </div>
        </div>
      </div>
    `;

    modalRoot.querySelector('[data-ledger-inspect]')?.addEventListener('click', () => {
      inspectingTable = true;
      render();
    });
    const scrubber = modalRoot.querySelector<HTMLInputElement>('[data-replay-scrubber]');
    scrubber?.addEventListener('input', () => {
      replayIdx = Math.max(0, Math.min(replayFrames.length - 1, Number(scrubber.value)));
      render();
    });
    modalRoot.querySelector('[data-ledger-lobby]')?.addEventListener('click', () => {
      cleanupModal();
      callbacks.onReturnLobby();
    });
    modalRoot.querySelector('[data-ledger-rematch]')?.addEventListener('click', () => {
      cleanupModal();
      callbacks.onRematch();
    });
    modalRoot.querySelector('[data-ledger-return]')?.addEventListener('click', () => {
      cleanupModal();
      callbacks.onReturnToTable?.();
    });
    modalRoot.querySelector('[data-ledger-next]')?.addEventListener('click', () => {
      cleanupModal();
      callbacks.onNextHand();
    });
  };

  render();

  return {
    toggleInspectTable: () => {
      inspectingTable = !inspectingTable;
      render();
    },
    isInspectingTable: () => inspectingTable,
  };
}

/**
 * 5. Upfront Pre-Game Match Setup Sheet (Mode / Ruleset + Opponent Character Picker + Seats / Skill / Room)
 *    Opens whenever selecting a game from the Start Screen so the player chooses how & who to play upfront.
 */
export function renderPregameSetupModal(
  modalRoot: HTMLElement,
  ctx: {
    getConfig: () => ClubTableConfig;
    audioEngine: AudioEngine;
    onUpdateConfig: (patch: Partial<ClubTableConfig>) => void;
    onDeal: () => void;
    onCancel: () => void;
  },
): void {
  const close = () => {
    modalRoot.classList.remove('is-open');
    modalRoot.innerHTML = '';
    ctx.onCancel();
  };

  const render = () => {
    const prevScroll =
      modalRoot.querySelector<HTMLElement>('[data-folio-body]')?.scrollTop ?? 0;
    const cfg = ctx.getConfig();
    const gameDef = getGameDef(cfg.gameId);
    const variants = getVariantsForGame(cfg.gameId);
    const activeVariant =
      variants.find((v) => v.id === cfg.variantId) ?? variants[0];
    const neededCount = Math.max(1, cfg.playerCount - 1);
    const activeSeatedOpps = cfg.opponents.slice(0, neededCount);
    const canonicalWorld = resolveWorldId(cfg.worldId);
    const seatHeading =
      neededCount === 1
        ? `Choose Your Opponent (1 Seated Across • ${MASCOTS_CATALOG.length} Rivals)`
        : `Choose Your Opponents (${neededCount} Seated • ${MASCOTS_CATALOG.length} Rivals)`;

    modalRoot.classList.add('is-open');
    modalRoot.innerHTML = `
      <div class="parlor-folio parlor-folio--pregame" role="dialog" aria-modal="true" aria-label="${esc(gameDef.title)} Match Setup" data-testid="pregame-setup-modal">
        <div class="parlor-folio__header">
          <div>
            <h2 class="parlor-folio__title">${esc(gameDef.title)} — Table Setup</h2>
            <p class="parlor-folio__subtitle">${esc(activeVariant.label)} • ${esc(gameDef.playerCounts)}</p>
          </div>
          <button type="button" class="brass-plaque-btn" data-pregame-back="1" data-testid="pregame-back-btn">← Back</button>
        </div>

        <div class="parlor-folio__body-wrap">
          <div class="parlor-folio__body folio-body" data-folio-body="1">
            <div class="ledger-section">
              <h3>1. Game Type &amp; Rules</h3>
              <div class="pregame-variant-grid">
                ${variants
                  .map(
                    (v) => `
                      <button
                        type="button"
                        class="pregame-variant-card ${activeVariant.id === v.id ? 'is-selected' : ''}"
                        data-pregame-variant="${esc(v.id)}"
                        data-testid="pregame-variant-${esc(v.id)}"
                      >
                        <span class="pregame-variant-card__head">
                          <span class="pregame-variant-card__title">${esc(v.label)}</span>
                          <span class="pregame-variant-card__state">${activeVariant.id === v.id ? '✓ Selected' : 'Select'}</span>
                        </span>
                        <span class="pregame-variant-card__desc">${esc(v.summary)}</span>
                      </button>
                    `,
                  )
                  .join('')}
              </div>
            </div>

            <div class="ledger-section">
              <div class="pregame-section-head">
                <h3>2. ${esc(seatHeading)}</h3>
                ${
                  gameDef.supportedPlayerCounts.length > 1
                    ? `<div class="option-row">
                        ${gameDef.supportedPlayerCounts
                          .map(
                            (pc) =>
                              `<button type="button" class="stamp-toggle ${cfg.playerCount === pc ? 'is-selected' : ''}" data-pregame-seats="${pc}" data-testid="pregame-seats-${pc}">
                                 ${pc} Players
                               </button>`,
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </div>
              <div class="partner-breakout-grid pregame-partner-grid">
                ${MASCOTS_CATALOG.map((m) => {
                  const seatIdx = activeSeatedOpps.indexOf(m.id);
                  const isSeated = seatIdx >= 0;
                  const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
                  const cameoImg = resolveOfflineSafeImgSrc(
                    typeof navigator !== 'undefined' && navigator.onLine === false ? m.artPath : m.bustPath,
                    cameoFallback,
                  );
                  const seatTag = isSeated
                    ? neededCount === 1
                      ? '★ YOUR OPPONENT'
                      : `★ SEAT ${seatIdx + 1}`
                    : `Tap to Select`;
                  return `
                    <button
                      type="button"
                      class="leather-frame-card ${isSeated ? 'is-selected' : ''}"
                      data-pregame-partner="${m.id}"
                      data-testid="pregame-partner-${m.id}"
                    >
                      <div class="leather-frame-card__portrait-well">
                        <img
                          class="leather-frame-card__img"
                          src="${esc(cameoImg.src)}"
                          data-fallback-src="${esc(cameoFallback)}"
                          ${cameoImg.deferredOfflineUrl ? `data-offline-src="${esc(cameoImg.deferredOfflineUrl)}"` : ''}
                          alt="${esc(m.name)}"
                        />
                      </div>
                      <div class="leather-frame-card__nameplate">${esc(m.name)}</div>
                      <div class="leather-frame-card__badge">${esc(m.badge)} • ${esc(m.species)}</div>
                      <div class="leather-frame-card__meta">${esc(seatTag)}</div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="ledger-section">
              <h3>3. Opponent Skill &amp; Parlor Room</h3>
              <div class="option-row option-row--spaced">
                ${(
                  [
                    ['relaxed', 'Relaxed AI'],
                    ['club', 'Club AI'],
                    ['master', 'Master AI'],
                  ] as Array<[DifficultyTier, string]>
                )
                  .map(
                    ([d, lbl]) =>
                      `<button type="button" class="stamp-toggle ${cfg.difficulty === d ? 'is-selected' : ''}" data-pregame-diff="${d}" data-testid="pregame-diff-${d}">
                         ${esc(lbl)}
                       </button>`,
                  )
                  .join('')}
                ${
                  cfg.gameId !== 'classic_war'
                    ? (
                        [
                          ['quick', 'Quick Match'],
                          ['standard', 'Standard Match'],
                          ['grand', 'Grand Match'],
                        ] as const
                      )
                        .map(
                          ([tm, lbl]) =>
                            `<button type="button" class="stamp-toggle ${cfg.targetMode === tm ? 'is-selected' : ''}" data-pregame-target="${tm}" data-testid="pregame-target-${tm}">
                               ${esc(lbl)}
                             </button>`,
                        )
                        .join('')
                    : ''
                }
              </div>
              <div class="option-row">
                ${WORLDS_CATALOG.map(
                  (w) =>
                    `<button type="button" class="stamp-toggle ${canonicalWorld === w.id ? 'is-selected' : ''}" data-pregame-world="${w.id}" data-testid="pregame-world-${w.id}">
                       ${esc(w.name)}
                     </button>`,
                ).join('')}
              </div>
            </div>
          </div>
          <div class="parlor-folio__scroll-fade" data-folio-scroll-fade="1" aria-hidden="true"></div>
        </div>

        <div class="parlor-folio__footer parlor-folio__footer--pregame">
          <button type="button" class="brass-plaque-btn pregame-back-cta" data-pregame-back="1">← Games</button>
          <button type="button" class="wax-seal-btn pregame-deal-cta" data-pregame-deal="1" data-testid="pregame-deal-btn">
            Deal ${esc(gameDef.title)} ▸
          </button>
        </div>
      </div>
    `;

    hydrateOfflineSafeImages(modalRoot);

    const body = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
    const scrollFade = modalRoot.querySelector<HTMLElement>('[data-folio-scroll-fade]');
    if (body) {
      if (prevScroll > 0) {
        body.scrollTop = prevScroll;
      }
      const syncFade = () => {
        if (!scrollFade) return;
        const hasMore = body.scrollHeight - body.scrollTop - body.clientHeight > 16;
        scrollFade.classList.toggle('is-visible', hasMore);
      };
      requestAnimationFrame(syncFade);
      body.addEventListener('scroll', syncFade, { passive: true });
    }

    modalRoot.querySelectorAll('[data-pregame-back]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        close();
      });
    });

    modalRoot.querySelector('[data-pregame-deal]')?.addEventListener('click', () => {
      const latestCfg = ctx.getConfig();
      const latestVariants = getVariantsForGame(latestCfg.gameId);
      if (!latestVariants.some((v) => v.id === latestCfg.variantId)) {
        ctx.onUpdateConfig({ variantId: latestVariants[0].id });
      }
      void ctx.audioEngine.play('card_riffle');
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onDeal();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-variant]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        ctx.onUpdateConfig({ variantId: b.dataset.pregameVariant! });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-seats]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        const pc = Number(b.dataset.pregameSeats) as 2 | 3 | 4;
        ctx.onUpdateConfig({ playerCount: pc });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-diff]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        ctx.onUpdateConfig({ difficulty: b.dataset.pregameDiff as DifficultyTier });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-target]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        ctx.onUpdateConfig({ targetMode: b.dataset.pregameTarget as ClubTableConfig['targetMode'] });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-world]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        ctx.onUpdateConfig({ worldId: b.dataset.pregameWorld as WorldId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-partner]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.play('ui_click');
        const pid = b.dataset.pregamePartner as MascotId;
        const needed = Math.max(1, cfg.playerCount - 1);
        const fallbackOrder = MASCOTS_CATALOG.map((m) => m.id);
        const fullLineup: MascotId[] = [];
        for (const m of [...cfg.opponents, ...fallbackOrder]) {
          if (!fullLineup.includes(m)) fullLineup.push(m);
          if (fullLineup.length >= 3) break;
        }
        let activePrefix = fullLineup.slice(0, needed);
        const standbyTail = fullLineup.slice(needed);

        if (needed === 1) {
          const nextLineup: MascotId[] = [pid];
          for (const m of fullLineup) {
            if (!nextLineup.includes(m)) nextLineup.push(m);
            if (nextLineup.length === 3) break;
          }
          ctx.onUpdateConfig({ opponents: nextLineup });
        } else {
          if (activePrefix.includes(pid)) {
            if (activePrefix.length > 1) {
              activePrefix = activePrefix.filter((x) => x !== pid);
              for (const m of [...standbyTail, ...fallbackOrder]) {
                if (m !== pid && !activePrefix.includes(m)) {
                  activePrefix.push(m);
                  if (activePrefix.length === needed) break;
                }
              }
            }
          } else {
            activePrefix.push(pid);
            while (activePrefix.length > needed) {
              const rotatedOut = activePrefix.shift()!;
              standbyTail.unshift(rotatedOut);
            }
          }
          const nextLineup: MascotId[] = [...activePrefix];
          for (const m of [...standbyTail, ...fallbackOrder]) {
            if (!nextLineup.includes(m)) nextLineup.push(m);
            if (nextLineup.length === 3) break;
          }
          ctx.onUpdateConfig({ opponents: nextLineup });
        }
        render();
      });
    });
  };

  render();
}
