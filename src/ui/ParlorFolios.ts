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
import type {
  ClubTableConfig,
  TableSceneVisualState,
  UniversalPostHandSummary,
} from '../games/adapter';
import { applyAppUpdate, checkForAppUpdate, getCurrentBuildId } from '../pwa/updater';
import type { KeyboardFocusCue } from '../scene/TableStage';
import { deleteCustomPhoto, uploadAndStoreCustomPhoto } from '../storage/photoStore';

export type FolioTabId = 'games_setup' | 'partners' | 'worlds_decks' | 'rules_daily' | 'audio';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCardShort(card: Card): string {
  return card.id === 'spades-12-oldmaid'
    ? 'Q♠ Old Maid'
    : `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

export function getVariantsForGame(gameId: GameId): Array<{ id: string; label: string }> {
  switch (gameId) {
    case 'go_fish':
      return [
        { id: 'club', label: 'Club Rules (Trios, Cap 4th & Hook ×2)' },
        { id: 'classic', label: 'Classic Traditional (4-Card Books)' },
      ];
    case 'classic_war':
      return [
        { id: 'tactical', label: 'Tactical 3-Card Reserve' },
        { id: 'classic', label: 'Classic Flip' },
        { id: 'blitz', label: 'Blitz 26 (26-Round Sprint)' },
      ];
    case 'crazy_eights':
      return [
        { id: 'countdown_club', label: 'Countdown Club (Skip Q, Reverse J, Draw-2)' },
        { id: 'classic', label: 'Classic Shedding (Wild 8s)' },
      ];
    case 'old_maid':
      return [
        { id: 'tell_hunter', label: 'Tell-Hunter Stakes (Rival Card-Jitter Tells)' },
        { id: 'classic', label: 'Parlor Classic' },
      ];
    case 'gin_rummy':
      return [
        { id: 'standard', label: 'Standard 100-pt Match (Knock ≤ 10)' },
        { id: 'oklahoma', label: 'Oklahoma Gin (Upcard Knock Limit & 2×♠)' },
      ];
    case 'hearts':
      return [
        { id: 'classic', label: 'Classic Pass-3 & Shoot the Moon' },
        { id: 'jack_diamonds', label: 'Jack of Diamonds (-10 Bonus)' },
      ];
  }
}

export const GAME_RULES_DIGEST: Record<GameId, { objective: string; bullets: string[] }> = {
  go_fish: {
    objective: 'Collect matching 3-card Trios (Club) or 4-card Books (Classic) by asking seated rivals for ranks you hold.',
    bullets: [
      'Tap any rank cluster in your 3D hand to lift it; tap again (or tap a Rival) to Ask.',
      'Club Rules: 3-of-a-kind scores an immediate Trio; tap any Trio when holding the 4th card to Cap 4th (+20 bonus)!',
      'Flip the Brass HOOK ×2 Coin before asking to wager double stakes on a confident read.',
    ],
  },
  classic_war: {
    objective: 'Command all 52 cards (or lead at round cap) across head-to-head Leather Duel Mat skirmishes.',
    bullets: [
      'Tactical 3-Card Reserve: Hold 3 reserve soldiers and choose which rank marches into each skirmish!',
      'Matching ranks trigger WAR: 3 face-down soldiers each + 1 decisive face-up War Champion for the entire pot.',
      'Hold Aces in reserve to ambush 10-card War tie-breakers.',
    ],
  },
  crazy_eights: {
    objective: 'Be first to empty your hand by matching the active suit or top discard rank.',
    bullets: [
      '8s are ALWAYS Wild: playing an 8 slides out the 3D Engraved Brass Suit-Compass to pivot the suit!',
      'Countdown Club: 2s arm Draw +2 chains (stackable with another 2!), Queens Skip, Jacks Reverse.',
      'Winner scores penalty points left in rivals’ hands (8 = 50, J/Q/K = 10, Ace = 1).',
    ],
  },
  old_maid: {
    objective: 'Pair off all matching ranks onto wood lanes and avoid being left holding the lone Queen of Spades (Q♠).',
    bullets: [
      'Queen of Clubs is removed (51 cards) so Q♠ is strictly unpairable.',
      'On your turn, pluck any blind card directly from your neighbor’s 3D paws!',
      'In Tell-Hunter Stakes, watch subtle card twitches before plucking—and tap Brass SHUFFLE to scramble your own fan.',
    ],
  },
  gin_rummy: {
    objective: 'Arrange your 10-card hand into Sets (3–4 of a rank) and Suited Runs (3+ in sequence; Ace is low A-2-3).',
    bullets: [
      'Antique Brass Clasps automatically bind your optimal Sets & Runs in hand so deadwood is crystal clear.',
      'Each turn: Draw from Stock (left) or Face-Up Discard (right), then tap a card in hand to Discard.',
      'When deadwood ≤ Knock Limit, tap the glowing Brass KNOCK / GIN! Coin to close (watch out for +25 Undercuts!).',
    ],
  },
  hearts: {
    objective: 'Finish with the LOWEST score when any seat reaches the point ceiling (Hearts = +1 pt, Q♠ = +13 pts).',
    bullets: [
      'Pass-3 Phase: Tap 3 cards into the Stitched-Leather Pass Envelope (Left, Right, Across, Hold) and tap the Wax Seal.',
      '2♣ opens Trick 1; always follow lead suit if able; Hearts cannot be led until broken.',
      'Shoot the Moon: Capturing ALL 13 Hearts + Q♠ (26 pts) gives you 0 and slams +26 onto all 3 rivals!',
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
      <button type="button" data-testid="lobby-util-partners" data-lobby-util="partners" data-folio-tab="partners">Choose Your Partner (8 Rivals)</button>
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
    onUpdateAudio: (patch: Partial<SaveState['audio']>) => void;
    onCustomCardBackChanged: (dataUrl?: string) => void;
    onDealGame: (configOverride?: Partial<ClubTableConfig>) => void;
    onReturnLobby: () => void;
    onClose: () => void;
  },
): void {
  let activeTab: FolioTabId = initialTab;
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
    const gameDef = getGameDef(cfg.gameId);
    const canonicalWorld = resolveWorldId(cfg.worldId);
    const canonicalDeck = resolveDeckId(cfg.deckId);
    const isMahogany = activeTab === 'partners';

    let bodyHtml = '';

    if (activeTab === 'games_setup') {
      const variants = getVariantsForGame(cfg.gameId);
      bodyHtml = `
        <div class="ledger-section">
          <h3>1. Choose Heirloom Card Game (All 6 Playable)</h3>
          <div class="option-row">
            ${GAMES_CATALOG.map(
              (g) =>
                `<button type="button" class="stamp-toggle ${g.id === cfg.gameId ? 'is-selected' : ''}" data-pick-game="${g.id}" data-testid="folio-game-${g.id}">
                   ${esc(g.numberBadge)} • ${esc(g.title)} (${esc(g.playerCounts)})
                 </button>`,
            ).join('')}
          </div>
          <p style="margin:10px 0 0;font-size:13.5px;color:#4a3824;">${esc(gameDef.hookSummary)}</p>
        </div>

        <div class="ledger-section">
          <h3>2. Rule Variant, Seats &amp; AI Craft</h3>
          <div class="option-row" style="margin-bottom:10px;">
            ${variants
              .map(
                (v) =>
                  `<button type="button" class="stamp-toggle ${cfg.variantId === v.id ? 'is-selected' : ''}" data-pick-variant="${v.id}">
                     ${esc(v.label)}
                   </button>`,
              )
              .join('')}
          </div>
          <div class="option-row" style="margin-bottom:10px;">
            ${gameDef.supportedPlayerCounts
              .map(
                (pc) =>
                  `<button type="button" class="stamp-toggle ${cfg.playerCount === pc ? 'is-selected' : ''}" data-pick-seats="${pc}">
                     ${pc} Players
                   </button>`,
              )
              .join('')}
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
          <h3>3. Camera &amp; Tactile Ergonomics</h3>
          <div class="option-row">
            ${(
              [
                ['L3', 'L3 ★ Smart Split-Focus Camera'],
                ['L2', 'L2 Elevated 45° Tabletop'],
                ['L1', 'L1 First-Person Room Vista'],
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
            ${(['auto', 'high', 'balanced', 'battery'] as QualityTier[])
              .map(
                (qt) =>
                  `<button type="button" class="stamp-toggle ${save.profile.qualityTier === qt ? 'is-selected' : ''}" data-pick-quality="${qt}">
                     GPU: ${qt.toUpperCase()}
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
        <div class="ledger-section ledger-section--dark" style="margin-bottom:22px;">
          <h3>Seated Rivals (${neededCount} Seated for ${esc(gameDef.title)} ${cfg.playerCount}P)</h3>
          <p style="margin:0;font-size:13px;color:#ead9be;">Tap any carved leather frame to seat or rotate your parlor rivals. Standby companions stay queued when toggling 2P / 3P / 4P.</p>
        </div>
        <div class="partner-breakout-grid">
          ${MASCOTS_CATALOG.map((m) => {
            const seatIdx = activeSeatedOpps.indexOf(m.id);
            const isSeated = seatIdx >= 0;
            const standbyIdx = !isSeated ? cfg.opponents.indexOf(m.id) : -1;
            const homeWorld = WORLDS_CATALOG.find((w) => w.id === m.homeWorldId)?.name ?? '';
            return `
              <button type="button" class="leather-frame-card ${isSeated ? 'is-selected' : ''}" data-toggle-partner="${m.id}" data-testid="partner-card-${m.id}">
                <div class="leather-frame-card__portrait-well">
                  <img class="leather-frame-card__img" src="${esc(m.bustPath)}" alt="${esc(m.name)}" />
                </div>
                <div class="leather-frame-card__nameplate">${esc(m.name)}</div>
                <div class="leather-frame-card__badge">${esc(m.badge)} • ${esc(m.species)}</div>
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
          <h3>Six Non-Identical 3D Worlds (Strictly 1/6 Wool Felt)</h3>
          <div class="parchment-grid">
            ${WORLDS_CATALOG.map(
              (w) => `
                <button type="button" class="parchment-choice ${canonicalWorld === w.id ? 'is-selected' : ''}" data-pick-world="${w.id}" data-testid="world-card-${w.id}">
                  <img class="parchment-choice__thumb" src="${esc(w.backdropPath)}" alt="${esc(w.name)}" />
                  <div class="parchment-choice__title">${esc(w.name)}</div>
                  <div>
                    <span class="parchment-choice__tag">${esc(w.tableShapeLabel)}</span>
                    <span class="parchment-choice__tag">${w.isFelt ? '1/6 Wool Baize' : 'Non-Felt'}</span>
                  </div>
                  <div class="parchment-choice__desc">${esc(w.surfaceMaterialLabel)}</div>
                </button>
              `,
            ).join('')}
          </div>
        </div>

        <div class="ledger-section">
          <h3>Four Bespoke Non-Clone Collector Decks (64 Unique Plates) + Custom Photo</h3>
          <div class="parchment-grid">
            ${DECKS_CATALOG.map(
              (d) => `
                <button type="button" class="parchment-choice ${canonicalDeck === d.id ? 'is-selected' : ''}" data-pick-deck="${d.id}" data-testid="deck-card-${d.id}">
                  <div class="parchment-choice__title">${esc(d.name)}</div>
                  <div>
                    <span class="parchment-choice__tag">${d.fourColor ? '4-Color Pro Inks' : '2-Color Heirloom'}</span>
                  </div>
                  <div class="parchment-choice__desc">${esc(d.subtitle)}</div>
                </button>
              `,
            ).join('')}
          </div>
          <div class="option-row" style="margin-top:12px;">
            <label class="brass-plaque-btn" style="display:inline-flex;align-items:center;">
              Upload Custom Card-Back Photo
              <input type="file" accept="image/*" data-upload-card-back="1" style="display:none;" />
            </label>
            <button type="button" class="stamp-toggle" data-clear-card-back="1">Clear Custom Photo</button>
          </div>
        </div>
      `;
    } else if (activeTab === 'rules_daily') {
      const daily = getDailyChallengeForDate();
      const streakDays = buildStreakCalendar(save.dailyHistory, 7);
      const rules = GAME_RULES_DIGEST[cfg.gameId];
      bodyHtml = `
        <div class="ledger-section">
          <h3>Wax-Sealed Daily Club Challenge — ${esc(daily.dateKey)}</h3>
          <p style="margin:0 0 8px;font-size:14px;"><strong>${esc(daily.title)}</strong> • ${esc(daily.subtitle)} • Current Streak: <strong>${save.dailyStreak} day${save.dailyStreak === 1 ? '' : 's'}</strong></p>
          <div class="option-row" style="margin-bottom:10px;">
            ${streakDays
              .map(
                (d) =>
                  `<span class="parchment-choice__tag">${esc(d.dayShort)} ${d.dayNumber}: ${d.completed ? '★ SEALED' : '·'}</span>`,
              )
              .join('')}
          </div>
          <button type="button" class="wax-seal-btn" data-start-daily="1" data-testid="start-daily-btn">Break Wax Seal &amp; Deal Daily Challenge</button>
        </div>

        <div class="ledger-section">
          <h3>Parlor Rules — ${esc(gameDef.title)}</h3>
          <p style="margin:0 0 8px;font-size:14px;"><strong>Objective:</strong> ${esc(rules.objective)}</p>
          <ul style="margin:0;padding-left:20px;font-size:13.5px;line-height:1.45;">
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
      bodyHtml = `
        <div class="ledger-section">
          <h3>Brass Pocket-Watch Acoustic Mixer &amp; Jukebox</h3>
          <div class="slider-row">
            <label for="sl-music">Jazz Band</label>
            <input id="sl-music" type="range" min="0" max="100" value="${Math.round(save.audio.musicVolume * 100)}" data-vol="musicVolume" />
            <span>${Math.round(save.audio.musicVolume * 100)}%</span>
          </div>
          <div class="slider-row">
            <label for="sl-amb">Room Bed</label>
            <input id="sl-amb" type="range" min="0" max="100" value="${Math.round(save.audio.ambienceVolume * 100)}" data-vol="ambienceVolume" />
            <span>${Math.round(save.audio.ambienceVolume * 100)}%</span>
          </div>
          <div class="slider-row">
            <label for="sl-sfx">Table Foley</label>
            <input id="sl-sfx" type="range" min="0" max="100" value="${Math.round(save.audio.sfxVolume * 100)}" data-vol="sfxVolume" />
            <span>${Math.round(save.audio.sfxVolume * 100)}%</span>
          </div>
          <div class="option-row" style="margin-top:12px;">
            <button type="button" class="stamp-toggle ${save.audio.ownMusicMode ? 'is-selected' : ''}" data-toggle-own-music="1" data-testid="toggle-own-music">
              Own Music Mode (Mute Band &amp; Bookmark Track): ${save.audio.ownMusicMode ? 'ON' : 'OFF'}
            </button>
            <button type="button" class="brass-plaque-btn" data-prev-track="1">Prev Record</button>
            <button type="button" class="brass-plaque-btn" data-next-track="1">Next Record (${esc(snap.currentTrack.title)})</button>
          </div>
        </div>

        <div class="ledger-section">
          <h3>Parlor Identity &amp; Non-Destructive PWA Build Check</h3>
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
          <button type="button" class="folio-tab ${activeTab === 'partners' ? 'is-active' : ''}" data-tab="partners">Partners (8)</button>
          <button type="button" class="folio-tab ${activeTab === 'worlds_decks' ? 'is-active' : ''}" data-tab="worlds_decks">Tables &amp; Decks</button>
          <button type="button" class="folio-tab ${activeTab === 'rules_daily' ? 'is-active' : ''}" data-tab="rules_daily">Daily &amp; Trophies</button>
          <button type="button" class="folio-tab ${activeTab === 'audio' ? 'is-active' : ''}" data-tab="audio">Audio &amp; Build</button>
        </div>
        <div class="parlor-folio__body">
          ${bodyHtml}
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

    // Wire folio interactions
    modalRoot.querySelector('[data-close-folio]')?.addEventListener('click', close);
    modalRoot.querySelector('[data-return-lobby]')?.addEventListener('click', () => {
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onReturnLobby();
    });
    modalRoot.querySelector('[data-deal-now]')?.addEventListener('click', () => {
      modalRoot.classList.remove('is-open');
      modalRoot.innerHTML = '';
      ctx.onDealGame();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.tab as FolioTabId;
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

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-toggle-partner]').forEach((b) => {
      b.addEventListener('click', () => {
        const pid = b.dataset.togglePartner as MascotId;
        const needed = Math.max(1, cfg.playerCount - 1);
        const fallbackOrder: MascotId[] = ['barnaby', 'vesper', 'pip', 'mochi', 'aldous', 'bramwell', 'rocco', 'clover'];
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
        if (readout) readout.textContent = `${pct}%`;
      });
    });

    modalRoot.querySelector('[data-toggle-own-music]')?.addEventListener('click', () => {
      ctx.onUpdateAudio({ ownMusicMode: !save.audio.ownMusicMode });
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

function renderCardMiniChip(cardLabel: string): string {
  const isRed = cardLabel.includes('♥') || cardLabel.includes('♦');
  return `<span class="card-mini-chip ${isRed ? 'card-mini-chip--red' : ''}">${esc(cardLabel)}</span>`;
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
  },
): PostHandLedgerHandle {
  let inspectingTable = false;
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
            !summary.isMatchOver
              ? `<button type="button" class="wax-seal-btn" data-dock-next="1" data-testid="dock-next-hand-btn">Deal Next Hand</button>`
              : `<button type="button" class="wax-seal-btn" data-dock-rematch="1" data-testid="dock-rematch-btn">Fresh Match</button>`
          }
        </div>
      `;
      modalRoot.querySelector('[data-return-ledger]')?.addEventListener('click', () => {
        inspectingTable = false;
        render();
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

    modalRoot.innerHTML = `
      <div class="parlor-folio" role="dialog" aria-modal="true" data-testid="post-hand-ledger">
        <div class="parlor-folio__header">
          <div>
            <h2 class="parlor-folio__title">${esc(summary.headline)}</h2>
            <p class="parlor-folio__subtitle">${esc(summary.gameTitle)} • ${esc(summary.subheadline)}</p>
          </div>
          <button type="button" class="brass-plaque-btn" data-ledger-inspect="1" data-testid="post-hand-inspect">
            Inspect Table
          </button>
        </div>
        <div class="parlor-folio__body">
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
                       <div style="font-weight:800;margin-bottom:6px;">Knocker: ${esc(gin.knockerName)} (${gin.knockerDeadwoodPts} DW)</div>
                       <div style="font-size:12.5px;margin-bottom:4px;"><strong>Melds:</strong> ${
                         gin.knockerMelds.length > 0
                           ? gin.knockerMelds
                               .map((m) => `<span class="card-chip-group">${m.map(renderCardMiniChip).join('')}</span>`)
                               .join('')
                           : '<em>None</em>'
                       }</div>
                       <div style="font-size:12.5px;"><strong>Deadwood:</strong> ${
                         gin.knockerDeadwood.length > 0
                           ? gin.knockerDeadwood.map(renderCardMiniChip).join(' ')
                           : '<em>0 — Pure Gin!</em>'
                       }</div>
                     </div>
                     <div class="showdown-seat-box">
                       <div style="font-weight:800;margin-bottom:6px;">Defender: ${esc(gin.defenderName)} (${gin.defenderNetDeadwoodPts} Net DW)</div>
                       <div style="font-size:12.5px;margin-bottom:4px;"><strong>Melds:</strong> ${
                         gin.defenderMelds.length > 0
                           ? gin.defenderMelds
                               .map((m) => `<span class="card-chip-group">${m.map(renderCardMiniChip).join('')}</span>`)
                               .join('')
                           : '<em>None</em>'
                       }</div>
                       ${
                         gin.defenderLayoffs.length > 0
                           ? `<div style="font-size:12.5px;margin-bottom:4px;"><strong>Layoffs:</strong> ${gin.defenderLayoffs.map(renderCardMiniChip).join(' ')}</div>`
                           : ''
                       }
                       <div style="font-size:12.5px;"><strong>Remaining Deadwood:</strong> ${
                         gin.defenderDeadwood.length > 0
                           ? gin.defenderDeadwood.map(renderCardMiniChip).join(' ')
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
                   <div style="font-size:13px;line-height:1.45;margin-bottom:8px;">
                     <div><strong>Optimal Reads:</strong> ${gf.optimalCount} / ${gf.totalDecisions} (${gf.decisionAccuracyPct}%)</div>
                     <div><strong>Best Move:</strong> ${esc(gf.bestMoveNote ?? 'Clean opening discipline.')}</div>
                     <div><strong>Biggest EV Miss:</strong> ${esc(gf.biggestMissNote ?? 'None — every ask matched top EV!')}</div>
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
                            <div style="margin-top:4px;font-size:12.5px;color:#4e3b27;">${esc(activeFrame.scoresText)} • Pond: ${activeFrame.pondCount} • Sets on Wood: ${activeFrame.meldsTotal}</div>
                            <div style="margin-top:5px;"><strong>Your Hand:</strong> ${
                              activeFrame.humanHandLabels.length > 0
                                ? activeFrame.humanHandLabels.map(renderCardMiniChip).join(' ')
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
              : ''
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
              !summary.isMatchOver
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
