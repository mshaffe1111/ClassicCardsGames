import { getMascotDef } from '../core/catalog';
import {
  getMascotCameoFallbackDataUri,
  hydrateOfflineSafeImages,
  resolveOfflineSafeImgSrc,
} from '../pwa/offlineImages';
import {
  BANTER_MAX_MOBILE_CHARS,
  CHYRON_MAX_BADGE_CHARS,
  CHYRON_MAX_DETAIL_CHARS,
  clampChyronBadge,
  clampChyronDetail,
  enforceMobileBanterLength,
  isChyronAllowedForOddsMode,
  pickEmphasisWord,
  resolveLandscapeSlotExclusion,
  type ActiveBanterItem,
  type BroadcastChromeState,
  type BroadcastChyronState,
  type BroadcastGameBugState,
  type BroadcastOddsMode,
  type BroadcastShowdownRevealedHand,
  type BroadcastShowdownState,
} from './BroadcastDirector';

export interface BroadcastChromeCallbacks {
  onTableCamPointerDown?: (nowMs: number) => void;
  onTableCamPointerUp?: (nowMs: number) => void;
  onTableCamPointerCancel?: () => void;
  onTableCamToggleLock?: () => void;
  onDealNextHand?: () => void;
  onToggleXRay?: () => void;
  onScrubReplayTurn?: (stepIndex: number) => void;
  onRematch?: () => void;
  onReturnLobby?: () => void;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Formats banter copy with at most 1 kinetic gold emphasis word, strictly XSS-escaped.
 * Uses whole-token boundary matching first so `"War"` never matches inside `"Beware"`
 * while preserving suit symbols like `Q♠` or `A♠`.
 */
export function renderEmphasisTextHtml(rawText: string, explicitEmphasis?: string | null): string {
  const safeText = enforceMobileBanterLength(rawText, BANTER_MAX_MOBILE_CHARS);
  const emphasis = pickEmphasisWord(safeText, explicitEmphasis ?? undefined);
  if (!emphasis) return esc(safeText);

  const escapedLit = escapeRegExp(emphasis);
  const boundedPattern = new RegExp(`(?<![A-Za-z0-9_])(${escapedLit})(?![A-Za-z0-9_])`, 'i');
  const match = boundedPattern.exec(safeText) ?? new RegExp(`(${escapedLit})`, 'i').exec(safeText);
  if (!match || match.index < 0) return esc(safeText);

  const before = safeText.slice(0, match.index);
  const hit = safeText.slice(match.index, match.index + match[0].length);
  const after = safeText.slice(match.index + match[0].length);
  return `${esc(before)}<strong class="bc-banter__emphasis">${esc(hit)}</strong>${esc(after)}`;
}

function renderViewfinderMarkup(state: BroadcastChromeState): string {
  if (!state.tableCam.active) return '';
  const modeClass = state.tableCam.isLocked ? 'is-locked' : 'is-peek';
  const tallyText = state.tableCam.tallyLabel || '● OVERHEAD';
  return `
    <div
      class="bc-viewfinder ${modeClass}"
      data-testid="bc-table-cam-viewfinder"
      aria-hidden="true"
    >
      <span class="bc-viewfinder__corner bc-viewfinder__corner--tl"></span>
      <span class="bc-viewfinder__corner bc-viewfinder__corner--tr"></span>
      <span class="bc-viewfinder__corner bc-viewfinder__corner--bl"></span>
      <span class="bc-viewfinder__corner bc-viewfinder__corner--br"></span>
      <div class="bc-tally ${modeClass}" data-testid="bc-table-cam-tally">
        <span class="bc-tally__dot" aria-hidden="true"></span>
        <span class="bc-tally__label">${esc(tallyText.replace(/^●\s*/, ''))}</span>
      </div>
    </div>
  `;
}

function renderTableCamButtonMarkup(state: BroadcastChromeState): string {
  const active = state.tableCam.active;
  const locked = state.tableCam.isLocked;
  const hiddenForShowdown = Boolean(state.showdown?.active);
  const stateClass = locked ? 'is-locked' : active ? 'is-peek' : '';
  const ariaLabel = locked
    ? 'Table-Cam Overhead Locked (tap to return to seated view)'
    : 'Table-Cam Overhead (hold to peek, quick tap to lock)';

  return `
    <button
      type="button"
      class="bc-tablecam-btn ${stateClass}"
      data-testid="bc-table-cam-btn"
      data-action="table-cam"
      aria-pressed="${locked ? 'true' : 'false'}"
      aria-label="${esc(ariaLabel)}"
      title="Hold to peek overhead • Quick tap to lock"
      ${hiddenForShowdown ? 'hidden aria-hidden="true"' : ''}
    >
      <svg class="bc-tablecam-btn__icon" viewBox="0 0 36 36" width="28" height="28" aria-hidden="true">
        <path class="bc-cam-bracket" d="M5 12V7a2 2 0 0 1 2-2h5M24 5h5a2 2 0 0 1 2 2v5M31 24v5a2 2 0 0 1-2 2h-5M12 31H7a2 2 0 0 1-2-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="18" cy="18" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <circle class="bc-cam-core" cx="18" cy="18" r="2.4" fill="currentColor"/>
      </svg>
      <span class="bc-tablecam-btn__lock-dot" aria-hidden="true"${locked ? '' : ' hidden'}></span>
    </button>
  `;
}

function renderChyronMarkup(
  chyron: BroadcastChyronState | null,
  oddsMode: BroadcastOddsMode,
): string {
  if (!chyron || !isChyronAllowedForOddsMode(chyron, oddsMode)) return '';
  const badge = clampChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS);
  const detail = clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS);
  if (!badge && !detail) return '';
  return `
    <aside
      class="bc-chyron bc-chyron--${esc(chyron.tone)}"
      data-testid="bc-climax-chyron"
      role="status"
      aria-live="polite"
    >
      <div class="bc-chyron__row">
        <span class="bc-chyron__badge" data-testid="bc-chyron-badge">${esc(badge)}</span>
        <span class="bc-chyron__sep" aria-hidden="true"></span>
        <span class="bc-chyron__detail" data-testid="bc-chyron-detail">${esc(detail)}</span>
      </div>
      <div class="bc-chyron__hairline" aria-hidden="true"></div>
    </aside>
  `;
}

function resolveMascotAvatarImgAttrs(mascotId: ActiveBanterItem['mascotId']): string {
  const mascot = getMascotDef(mascotId);
  const rawUrl = mascot.artPath;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const fallback = getMascotCameoFallbackDataUri(mascot.name, mascot.accentColor);
    const resolved = resolveOfflineSafeImgSrc(rawUrl, fallback);
    const deferred = resolved.deferredOfflineUrl
      ? ` data-offline-src="${esc(resolved.deferredOfflineUrl)}"`
      : '';
    return `src="${esc(resolved.src)}" data-fallback-src="${esc(fallback)}"${deferred}`;
  }
  return `src="${esc(rawUrl)}"`;
}

function renderBanterRailMarkup(banter: ActiveBanterItem | null): string {
  if (!banter) return '';
  const avatarAttrs = resolveMascotAvatarImgAttrs(banter.mascotId);
  const lineHtml = renderEmphasisTextHtml(banter.text, banter.emphasisWord);
  const badgeHtml = banter.speakerBadge
    ? `<span class="bc-banter__badge" data-testid="bc-banter-badge">• ${esc(banter.speakerBadge)}</span>`
    : '';

  return `
    <aside
      class="bc-banter bc-banter--${esc(banter.tone)} bc-banter--${esc(banter.priority.toLowerCase())}"
      data-testid="bc-banter-rail"
      data-seat-id="${esc(banter.seatId)}"
      data-seat-compass="${esc(banter.seatCompass ?? 'north')}"
      data-mascot-id="${esc(banter.mascotId)}"
      role="status"
      aria-live="polite"
    >
      <span class="bc-banter__coin">
        <img
          class="bc-banter__avatar"
          ${avatarAttrs}
          alt="${esc(banter.speakerName)}"
          width="34"
          height="34"
          decoding="async"
        />
      </span>
      <div class="bc-banter__copy">
        <span class="bc-banter__speaker">${esc(banter.speakerName)}${badgeHtml}</span>
        <p class="bc-banter__text" data-testid="bc-banter-text">${lineHtml}</p>
      </div>
    </aside>
  `;
}

function renderSuitGlyphSvg(suitChar: string): string {
  switch (suitChar) {
    case '♠':
      return `<svg class="bc-card-pill__svg" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.4C5.3 4.4 2.2 6.8 2.2 9.6c0 1.8 1.3 3 2.9 3 1 0 1.8-.4 2.3-1.1-.1 1.2-.6 2.3-1.6 3.1h4.4c-1-.8-1.5-1.9-1.6-3.1.5.7 1.3 1.1 2.3 1.1 1.6 0 2.9-1.2 2.9-3C13.8 6.8 10.7 4.4 8 1.4z"/></svg>`;
    case '♣':
      return `<svg class="bc-card-pill__svg" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.7a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM4.4 6.5a2.6 2.6 0 1 0 1.8 4.5c-.2 1.2-.8 2.4-1.7 3.3h7c-.9-.9-1.5-2.1-1.7-3.3a2.6 2.6 0 1 0 1.8-4.5c-.9 0-1.7.4-2.2 1.1H6.6c-.5-.7-1.3-1.1-2.2-1.1z"/></svg>`;
    case '♥':
      return `<svg class="bc-card-pill__svg" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 14.3S1.8 10.2 1.8 5.9C1.8 3.6 3.5 2 5.5 2c1.1 0 2 .6 2.5 1.5C8.5 2.6 9.4 2 10.5 2c2 0 3.7 1.6 3.7 3.9 0 4.3-6.2 8.4-6.2 8.4z"/></svg>`;
    case '♦':
      return `<svg class="bc-card-pill__svg" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.2 13.6 8 8 14.8 2.4 8 8 1.2z"/></svg>`;
    default:
      return '';
  }
}

function renderShowdownCardBadge(cardLabel: string): string {
  const m = cardLabel.trim().match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
  if (!m) {
    const isRed = cardLabel.includes('♥') || cardLabel.includes('♦');
    return `<span class="bc-card-pill ${isRed ? 'is-red' : ''}">${esc(cardLabel)}</span>`;
  }
  const rank = m[1];
  const suit = m[2];
  const suitClass =
    suit === '♥'
      ? 'bc-card-pill--hearts is-red'
      : suit === '♦'
        ? 'bc-card-pill--diamonds is-red'
        : suit === '♣'
          ? 'bc-card-pill--clubs'
          : 'bc-card-pill--spades';
  return `<span class="bc-card-pill ${suitClass}" aria-label="${esc(cardLabel)}"><span class="bc-card-pill__rank">${esc(rank)}</span><span class="sr-only">${suit}</span>${renderSuitGlyphSvg(suit)}</span>`;
}

const SUIT_SORT_ORDER: Record<string, number> = {
  '♠': 0,
  '♥': 1,
  '♣': 2,
  '♦': 3,
};

const RANK_SORT_ORDER: Record<string, number> = {
  A: 14,
  K: 13,
  Q: 12,
  J: 11,
  '10': 10,
  '9': 9,
  '8': 8,
  '7': 7,
  '6': 6,
  '5': 5,
  '4': 4,
  '3': 3,
  '2': 2,
};

function humanizeReplayStepLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Move';
  const low = trimmed.toLowerCase();
  const map: Record<string, string> = {
    draw_discard: 'Drew Discard',
    draw_stock: 'Drew Stock',
    discard: 'Discarded',
    pass_upcard: 'Passed Upcard',
    take_upcard: 'Took Upcard',
    knock: 'Knock!',
    gin: 'Gin!',
    big_gin: 'Big Gin!',
    undercut: 'Undercut!',
    play_card: 'Card Played',
    trick_win: 'Trick Won',
    pass_cards: 'Cards Passed',
    ask_rank: 'Asked Rank',
    go_fish: 'Went Fishing',
    book_laid: 'Book Laid',
    pair_laid: 'Pair Laid',
    wild_eight: 'Wild 8 Declared',
    war_flip: 'Cards Flipped',
    war_tie: 'War Tie!',
  };
  if (map[low]) return map[low];
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(trimmed)) {
    return trimmed
      .split('_')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
      .join(' ');
  }
  return trimmed;
}

function sortCardLabels(cards: readonly string[]): string[] {
  return [...cards].sort((a, b) => {
    const ma = a.trim().match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
    const mb = b.trim().match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
    if (!ma || !mb) return a.localeCompare(b);
    const suitDiff = (SUIT_SORT_ORDER[ma[2]] ?? 9) - (SUIT_SORT_ORDER[mb[2]] ?? 9);
    if (suitDiff !== 0) return suitDiff;
    return (RANK_SORT_ORDER[mb[1].toUpperCase()] ?? 0) - (RANK_SORT_ORDER[ma[1].toUpperCase()] ?? 0);
  });
}

function renderRevealedHandsRowsHtml(
  hands: readonly BroadcastShowdownRevealedHand[],
  turnBadge?: string,
): string {
  const headerHtml = turnBadge
    ? `<div class="bc-xray__hands-head"><span class="bc-xray__hands-tag" data-testid="bc-xray-hands-turn">${esc(turnBadge)}</span></div>`
    : '';
  const rowsHtml = hands
    .slice(0, 4)
    .map((rh) => {
      const hasStructuredMelds =
        (rh.meldGroups && rh.meldGroups.length > 0) ||
        (rh.layoffs && rh.layoffs.length > 0) ||
        rh.deadwood !== undefined;

      let cardsHtml = '';
      let renderedCardCount = 0;
      if (hasStructuredMelds) {
        const meldGroupsNonEmpty = (rh.meldGroups ?? []).filter((g) => g.length > 0);
        const meldBlocks = meldGroupsNonEmpty
          .map(
            (group) =>
              `<span class="bc-xray__meld-group" data-meld-group="1">${group.map(renderShowdownCardBadge).join('')}</span>`,
          )
          .join('');
        const layoffBlock =
          rh.layoffs && rh.layoffs.length > 0
            ? `<span class="bc-xray__layoff-group" title="Layoffs"><span class="bc-xray__group-tag">LAY</span>${rh.layoffs.map(renderShowdownCardBadge).join('')}</span>`
            : '';
        const deadwoodSorted = sortCardLabels(rh.deadwood ?? []);
        const dwLabel =
          typeof rh.deadwoodPts === 'number'
            ? rh.deadwoodPts === 0
              ? '0 DW'
              : `${rh.deadwoodPts} DW`
            : 'DW';
        const deadwoodBlock =
          deadwoodSorted.length > 0
            ? `<span class="bc-xray__deadwood-group" data-deadwood-group="1"><span class="bc-xray__group-tag bc-xray__group-tag--dw">${esc(dwLabel)}</span>${deadwoodSorted.slice(0, 11).map(renderShowdownCardBadge).join('')}</span>`
            : `<span class="bc-xray__deadwood-group bc-xray__deadwood-group--gin" data-deadwood-group="1"><span class="bc-xray__group-tag bc-xray__group-tag--gin">0 DW</span></span>`;
        const sepHtml =
          meldBlocks || layoffBlock
            ? `<span class="bc-xray__meld-sep" aria-hidden="true"></span>`
            : '';
        renderedCardCount =
          meldGroupsNonEmpty.reduce((sum, g) => sum + g.length, 0) +
          (rh.layoffs?.length ?? 0) +
          Math.min(11, deadwoodSorted.length);
        cardsHtml = `${meldBlocks}${layoffBlock}${sepHtml}${deadwoodBlock}`;
      } else if (rh.cards.length > 0) {
        const sorted = sortCardLabels(rh.cards);
        renderedCardCount = Math.min(11, sorted.length);
        cardsHtml = `${sorted.slice(0, 11).map(renderShowdownCardBadge).join('')}${
          sorted.length > 11
            ? `<span class="bc-card-pill bc-card-pill--more">+${sorted.length - 11}</span>`
            : ''
        }`;
      } else {
        cardsHtml = '<em>Empty</em>';
      }

      const denseClass = renderedCardCount >= 10 ? ' is-dense-hand' : '';
      return `
        <div class="bc-xray__hand-row">
          <span class="bc-xray__hand-seat">${esc(rh.seatName)}:</span>
          <span class="bc-xray__hand-cards${denseClass}">${cardsHtml}</span>
        </div>
      `;
    })
    .join('');

  return `${headerHtml}${rowsHtml}`;
}

function renderGameBugMarkup(
  state: BroadcastChromeState,
  suppressBugForChyron = false,
): string {
  const bug = state.gameBug;
  if (!bug || state.tableCam.active || state.showdown?.active) return '';
  const hasMeter = typeof bug.meterPct === 'number' && Number.isFinite(bug.meterPct);
  const clampedMeter = hasMeter ? Math.max(0, Math.min(100, Math.round(bug.meterPct!))) : 0;
  const vignetteHtml = bug.focusVignette
    ? `<div class="bc-focus-vignette bc-focus-vignette--${esc(bug.gameId)}" data-testid="bc-oldmaid-vignette" aria-hidden="true"></div>`
    : '';
  // Unified single top broadcast slot: high-priority chyron cleanly suppresses Show Bug!
  if (suppressBugForChyron) {
    return vignetteHtml;
  }
  return `
    ${vignetteHtml}
    <div
      class="bc-game-bug bc-game-bug--${esc(bug.gameId)} ${bug.isPulse ? 'is-pulse' : ''} ${bug.isReady ? 'is-ready' : ''} ${bug.hasTacticalChip ? 'has-tactical-chip' : ''}"
      data-testid="bc-game-bug"
      data-game-vibe="${esc(bug.gameId)}"
      role="status"
      aria-live="polite"
    >
      <span class="bc-game-bug__primary">${esc(bug.primaryText)}</span>
      ${
        bug.secondaryText
          ? `<span class="bc-game-bug__sep" aria-hidden="true">•</span><span class="bc-game-bug__secondary">${esc(bug.secondaryText)}</span>`
          : ''
      }
      ${
        bug.alertText
          ? `<span class="bc-game-bug__alert">${esc(bug.alertText)}</span>`
          : ''
      }
      ${
        hasMeter
          ? `<span class="bc-game-bug__meter" aria-hidden="true"><span class="bc-game-bug__meter-fill" style="width:${clampedMeter}%"></span></span>`
          : ''
      }
    </div>
  `;
}

function renderShowdownMarkup(
  showdown: BroadcastShowdownState | null,
  oddsMode: BroadcastOddsMode,
): string {
  if (!showdown || !showdown.active) return '';

  const tp = showdown.turningPoint;
  const hasXRay = Boolean(
    tp ||
      showdown.bluffConfessions.length > 0 ||
      showdown.replaySteps.length > 0 ||
      (showdown.revealedHands && showdown.revealedHands.length > 0) ||
      showdown.ginBreakdown,
  );
  const xrayPanelHtml =
    showdown.xrayOpen && hasXRay ? renderXRayDrawerMarkup(showdown, oddsMode) : '';

  const standingsHtml =
    showdown.standings && showdown.standings.length > 0
      ? `
        <div class="bc-showdown__standings" data-testid="bc-showdown-standings">
          ${showdown.standings
            .map(
              (st) => `
                <span class="bc-standing-chip ${st.isWinner ? 'is-winner' : ''}">
                  <span class="bc-standing-chip__name">${st.isWinner ? '★ ' : ''}${esc(st.name)}</span>
                  <span class="bc-standing-chip__score">${st.score}</span>
                  ${st.deltaText ? `<span class="bc-standing-chip__delta">${esc(st.deltaText)}</span>` : ''}
                </span>
              `,
            )
            .join('')}
        </div>
      `
      : '';

  const trophyHtml =
    showdown.newlyUnlockedTitles && showdown.newlyUnlockedTitles.length > 0
      ? `
        <div class="bc-showdown__trophies" data-testid="bc-showdown-trophies">
          ${showdown.newlyUnlockedTitles
            .slice(0, 3)
            .map((t) => `<span class="bc-trophy-badge">★ ${esc(t)}</span>`)
            .join('')}
        </div>
      `
      : '';

  const primaryLabel = showdown.isMatchOver ? 'New Match' : 'Deal Next Hand';
  const primaryAction = showdown.isMatchOver ? 'rematch' : 'deal-next';
  const primaryEnabled = showdown.isMatchOver ? true : showdown.canDealNextHand;

  return `
    <section
      class="bc-showdown ${showdown.xrayOpen ? 'is-xray-open' : ''}"
      data-testid="bc-showdown-bar"
      aria-label="Hand Showdown"
    >
      ${xrayPanelHtml}
      <div class="bc-showdown__dock">
        <div class="bc-showdown__verdict">
          <div class="bc-showdown__headline-row">
            <span class="bc-showdown__winner" data-testid="bc-showdown-winner">${esc(showdown.winnerLabel)}</span>
            <span class="bc-showdown__score">${esc(showdown.scoreSummary)}</span>
          </div>
          ${standingsHtml}
          ${trophyHtml}
        </div>
        <div class="bc-showdown__actions">
          ${
            hasXRay
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--xray ${showdown.xrayOpen ? 'is-active' : ''}"
                  data-testid="bc-xray-toggle-btn"
                  data-action="toggle-xray"
                  aria-expanded="${showdown.xrayOpen ? 'true' : 'false'}"
                >⚡ X-RAY</button>`
              : ''
          }
          <button
            type="button"
            class="bc-blade bc-blade--deal"
            data-testid="bc-deal-next-btn"
            data-action="${primaryAction}"
            ${primaryEnabled ? '' : 'disabled'}
          >${primaryLabel}</button>
          ${
            showdown.showMatchActions && !showdown.isMatchOver
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--ghost"
                  data-testid="bc-rematch-btn"
                  data-action="rematch"
                >New Match</button>`
              : ''
          }
          ${
            showdown.showMatchActions
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--ghost"
                  data-testid="bc-lobby-btn"
                  data-action="return-lobby"
                >Lobby</button>`
              : ''
          }
        </div>
      </div>
    </section>
  `;
}

function renderXRayDrawerMarkup(
  showdown: BroadcastShowdownState,
  oddsMode: BroadcastOddsMode,
): string {
  const tp = showdown.turningPoint;
  const beforePct = tp ? Math.round(Math.max(0, Math.min(100, tp.beforeWinPct))) : 50;
  const afterPct = tp ? Math.round(Math.max(0, Math.min(100, tp.afterWinPct))) : 50;
  const delta = afterPct - beforePct;
  const deltaSign = delta > 0 ? `+${delta}%` : `${delta}%`;
  const deltaToneClass = delta >= 0 ? 'is-positive' : 'is-negative';
  const analystTag =
    oddsMode === 'analyst'
      ? '<span class="bc-xray__analyst-tag" data-testid="bc-xray-analyst-tag">ANALYST</span>'
      : '';

  const swingHtml = tp
    ? `
      <div class="bc-xray__swing" data-testid="bc-xray-swing">
        <div class="bc-xray__swing-head">
          <span class="bc-xray__kicker">⚡ X-RAY TURNING POINT • TURN ${tp.turnNumber}${analystTag}</span>
          <span class="bc-xray__prob ${deltaToneClass}" data-testid="bc-xray-prob">
            ${beforePct}% → ${afterPct}% <em>(${deltaSign})</em>
          </span>
        </div>
        <div class="bc-xray__bar" aria-hidden="true">
          <span class="bc-xray__bar-before" style="width:${beforePct}%"></span>
          <span class="bc-xray__bar-after ${deltaToneClass}" style="width:${afterPct}%"></span>
        </div>
        <p class="bc-xray__summary">${esc(tp.summary)}</p>
      </div>
    `
    : '';

  const confessionsHtml =
    showdown.bluffConfessions.length > 0
      ? `
        <div class="bc-xray__confessions" data-testid="bc-xray-confessions">
          ${showdown.bluffConfessions
            .slice(0, 2)
            .map((c) => {
              const avatarAttrs = resolveMascotAvatarImgAttrs(c.mascotId);
              const tag = c.wasBluff ? 'BLUFF CONFESSED' : 'HONEST TELL';
              const tagCls = c.wasBluff ? 'is-bluff' : 'is-honest';
              return `
                <div class="bc-confession">
                  <img class="bc-confession__avatar" ${avatarAttrs} alt="${esc(c.speakerName)}" width="26" height="26" decoding="async"/>
                  <span class="bc-confession__tag ${tagCls}">${tag}</span>
                  <span class="bc-confession__text">${esc(c.caption)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const steps = showdown.replaySteps;
  const total = steps.length;
  const curIdx = total > 0 ? Math.max(0, Math.min(total - 1, showdown.selectedReplayIndex)) : 0;
  const curStep = total > 0 ? steps[curIdx] : null;
  const pct = total > 1 ? Math.round((curIdx / (total - 1)) * 100) : 100;
  const stepHasHands = Boolean(curStep?.revealedHands && curStep.revealedHands.length > 0);
  const activeHands = stepHasHands ? curStep!.revealedHands! : showdown.revealedHands ?? [];
  const handsTurnBadge =
    stepHasHands && curStep
      ? curIdx === total - 1
        ? `Final Hands • Turn ${curStep.turnNumber}`
        : `Rewind • Turn ${curStep.turnNumber}`
      : undefined;

  const revealedHandsHtml =
    activeHands.length > 0
      ? `
        <div
          class="bc-xray__hands"
          data-testid="bc-xray-hands"
          data-four-color="${showdown.fourColorSuits ? 'true' : 'false'}"
          data-step-turn="${curStep ? curStep.turnNumber : 0}"
        >
          ${renderRevealedHandsRowsHtml(activeHands, handsTurnBadge)}
        </div>
      `
      : '';

  const ginHtml = showdown.ginBreakdown
    ? `
      <div class="bc-xray__gin" data-testid="bc-xray-gin">
        <span class="bc-xray__gin-tag">${esc(showdown.ginBreakdown.outcome)}</span>
        <span>${esc(showdown.ginBreakdown.knockerLabel)} • ${esc(showdown.ginBreakdown.defenderLabel)}${
          showdown.ginBreakdown.layoffsLabel ? ` • ${esc(showdown.ginBreakdown.layoffsLabel)}` : ''
        }</span>
      </div>
    `
    : '';

  const scrubHtml =
    total > 0 && curStep
      ? `
        <div class="bc-riffle" data-testid="bc-xray-riffle">
          <button
            type="button"
            class="bc-riffle__step"
            data-testid="bc-riffle-prev"
            data-action="riffle-prev"
            aria-label="Previous turn"
            ${curIdx <= 0 ? 'disabled' : ''}
          >◂</button>
          <div
            class="bc-riffle__track"
            data-testid="bc-riffle-track"
            data-action="riffle-track"
            data-step-count="${total}"
            role="slider"
            tabindex="0"
            aria-label="Thumb-riffle hand replay"
            aria-valuemin="0"
            aria-valuemax="${total - 1}"
            aria-valuenow="${curIdx}"
            aria-valuetext="Turn ${curStep.turnNumber}: ${esc(humanizeReplayStepLabel(curStep.label))}"
          >
            <div class="bc-riffle__rail">
              <div class="bc-riffle__fill" data-role="riffle-fill" style="width:${pct}%"></div>
              <div class="bc-riffle__detents" data-role="riffle-detents">
                ${steps
                  .map(
                    (s, i) =>
                      `<span class="bc-riffle__detent ${i === curIdx ? 'is-current' : ''} ${s.isTurningPoint ? 'is-pivot' : ''}"></span>`,
                  )
                  .join('')}
              </div>
              <span class="bc-riffle__thumb" data-role="riffle-thumb" style="left:${pct}%"></span>
            </div>
            <div class="bc-riffle__meta">
              <span data-testid="bc-riffle-caption">Turn ${curStep.turnNumber} • ${esc(humanizeReplayStepLabel(curStep.label))}</span>
              <span data-role="riffle-winpct">${Math.round(curStep.winPct)}% Win</span>
            </div>
          </div>
          <button
            type="button"
            class="bc-riffle__step"
            data-testid="bc-riffle-next"
            data-action="riffle-next"
            aria-label="Next turn"
            ${curIdx >= total - 1 ? 'disabled' : ''}
          >▸</button>
        </div>
      `
      : '';

  return `
    <div class="bc-xray" data-testid="bc-xray-overlay" data-four-color="${showdown.fourColorSuits ? 'true' : 'false'}">
      <div class="bc-xray__analysis">
        ${swingHtml}
        ${ginHtml}
        ${revealedHandsHtml}
        ${confessionsHtml}
      </div>
      ${scrubHtml}
    </div>
  `;
}

/**
 * Pure, deterministic zero-box HTML markup renderer for all Broadcast Chrome elements.
 */
export function renderBroadcastChromeMarkup(state: BroadcastChromeState): string {
  // Never let a mid-beat climax chyron slice across North's laid-down 3D melds during active Showdown / X-Ray!
  const allowedChyron =
    !state.showdown?.active &&
    state.chyron &&
    isChyronAllowedForOddsMode(state.chyron, state.oddsMode)
      ? state.chyron
      : null;
  // Enforce strict Landscape mutual exclusion defensively even on direct render() calls
  const { chyron, banter } = resolveLandscapeSlotExclusion(
    state.orientation,
    allowedChyron,
    state.banter,
  );

  const hasVisibleChyron = Boolean(
    chyron &&
      (clampChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS) ||
        clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS)),
  );

  return `
    ${renderViewfinderMarkup(state)}
    ${renderGameBugMarkup(state, hasVisibleChyron)}
    ${renderChyronMarkup(chyron, state.oddsMode)}
    ${renderBanterRailMarkup(banter)}
    ${renderTableCamButtonMarkup(state)}
    ${renderShowdownMarkup(state.showdown, state.oddsMode)}
  `;
}

function showdownStructureKey(
  showdown: BroadcastShowdownState | null,
  oddsMode: BroadcastOddsMode,
): string {
  if (!showdown || !showdown.active) return 'off';
  const tp = showdown.turningPoint
    ? `${showdown.turningPoint.turnNumber}|${showdown.turningPoint.beforeWinPct}|${showdown.turningPoint.afterWinPct}|${showdown.turningPoint.summary}`
    : '';
  const confs = showdown.bluffConfessions
    .slice(0, 2)
    .map((c) => `${c.mascotId}:${c.wasBluff ? 1 : 0}:${c.caption}`)
    .join(';');
  const steps = showdown.replaySteps
    .map((s) => `${s.turnNumber}:${s.label}:${Math.round(s.winPct)}:${s.isTurningPoint ? 1 : 0}`)
    .join(';');
  const standingsKey = (showdown.standings ?? [])
    .map((s) => `${s.name}:${s.score}:${s.isWinner ? 1 : 0}`)
    .join(',');
  const handsKey = (showdown.revealedHands ?? [])
    .map(
      (h) =>
        `${h.seatName}:${h.cards.join(',')}|${(h.meldGroups ?? []).map((g) => g.join('.')).join('/')}|${(h.deadwood ?? []).join(',')}`,
    )
    .join(';');
  const ginKey = showdown.ginBreakdown
    ? `${showdown.ginBreakdown.outcome}|${showdown.ginBreakdown.knockerLabel}|${showdown.ginBreakdown.defenderLabel}|${showdown.ginBreakdown.layoffsLabel ?? ''}`
    : '';
  return `${oddsMode}|${showdown.fourColorSuits ? 1 : 0}|${showdown.winnerLabel}|${showdown.scoreSummary}|${showdown.canDealNextHand ? 1 : 0}|${showdown.isMatchOver ? 1 : 0}|${showdown.showMatchActions ? 1 : 0}|${showdown.xrayOpen ? 1 : 0}|${tp}|${confs}|${steps}|${standingsKey}|${handsKey}|${ginKey}`;
}

/**
 * Self-contained Mobile-First Broadcast Chrome controller ready to mount into `uiRoot`.
 * Uses persistent keyed DOM slots so live renders NEVER destroy active pointer capture,
 * drop keyboard focus, or re-trigger CSS enter animations on unchanged elements!
 */
export class BroadcastChrome {
  private host: HTMLElement | null = null;
  private rootEl: HTMLDivElement | null = null;
  private viewfinderSlot: HTMLDivElement | null = null;
  private gameBugSlot: HTMLDivElement | null = null;
  private chyronSlot: HTMLDivElement | null = null;
  private banterSlot: HTMLDivElement | null = null;
  private tableCamBtn: HTMLButtonElement | null = null;
  private tableCamLockDot: HTMLSpanElement | null = null;
  private showdownSlot: HTMLDivElement | null = null;

  private lastViewfinderKey = '';
  private lastGameBugKey = '';
  private lastChyronKey = '';
  private lastBanterKey = '';
  private lastShowdownKey = '';

  private callbacks: BroadcastChromeCallbacks;
  private lastState: BroadcastChromeState | null = null;
  private activeTableCamPointerId: number | null = null;
  private activeRifflePointerId: number | null = null;
  private windowPointerBound = false;

  constructor(callbacks?: BroadcastChromeCallbacks) {
    this.callbacks = callbacks ?? {};
  }

  public setCallbacks(callbacks: BroadcastChromeCallbacks): void {
    this.callbacks = callbacks;
  }

  public mount(host: HTMLElement): HTMLDivElement {
    if (this.rootEl && this.host === host) {
      return this.rootEl;
    }
    this.dispose();
    const el = document.createElement('div');
    el.className = 'bc-layer';
    el.dataset.testid = 'broadcast-chrome-layer';
    el.dataset.orientation = 'portrait';
    el.dataset.viewportClass = 'portrait';
    el.dataset.handedness = 'right';
    el.dataset.oddsMode = 'broadcast';
    el.dataset.tableCam = 'off';
    el.dataset.showdown = 'off';

    const makeSlot = (name: string): HTMLDivElement => {
      const slot = document.createElement('div');
      slot.className = 'bc-slot';
      slot.dataset.slot = name;
      return slot;
    };

    this.viewfinderSlot = makeSlot('viewfinder');
    this.gameBugSlot = makeSlot('gameBug');
    this.chyronSlot = makeSlot('chyron');
    this.banterSlot = makeSlot('banter');
    this.showdownSlot = makeSlot('showdown');

    // Persistent Table-Cam button (updated in place so pointer capture & focus never break!)
    const btnWrapper = document.createElement('div');
    btnWrapper.innerHTML = renderTableCamButtonMarkup({
      orientation: 'portrait',
      handedness: 'right',
      oddsMode: 'broadcast',
      tableCam: {
        mode: 'off',
        active: false,
        isLocked: false,
        tallyLabel: '',
        feltTacticalBloom: 0,
        orientation: 'portrait',
        viewportWidth: 390,
        viewportHeight: 844,
      },
      chyron: null,
      banter: null,
      showdown: null,
    });
    const camBtn = btnWrapper.querySelector<HTMLButtonElement>('[data-testid="bc-table-cam-btn"]')!;
    this.tableCamBtn = camBtn;
    this.tableCamLockDot = camBtn.querySelector<HTMLSpanElement>('.bc-tablecam-btn__lock-dot');

    el.appendChild(this.viewfinderSlot);
    el.appendChild(this.gameBugSlot);
    el.appendChild(this.chyronSlot);
    el.appendChild(this.banterSlot);
    el.appendChild(camBtn);
    el.appendChild(this.showdownSlot);

    el.addEventListener('pointerdown', this.handlePointerDown);
    el.addEventListener('click', this.handleClick);
    el.addEventListener('keydown', this.handleKeyDown);
    host.appendChild(el);

    this.host = host;
    this.rootEl = el;
    this.lastViewfinderKey = '';
    this.lastGameBugKey = '';
    this.lastChyronKey = '';
    this.lastBanterKey = '';
    this.lastShowdownKey = '';
    return el;
  }

  public setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.dataset.visible = visible ? 'true' : 'false';
  }

  public getRootElement(): HTMLDivElement | null {
    return this.rootEl;
  }

  public render(state: BroadcastChromeState): void {
    this.lastState = state;
    if (!this.rootEl) return;

    this.rootEl.dataset.orientation = state.orientation;
    this.rootEl.dataset.viewportClass =
      state.orientation === 'landscape'
        ? 'landscape'
        : state.tableCam.viewportWidth >= 900 && state.tableCam.viewportHeight >= 540
          ? 'desktop'
          : 'portrait';
    this.rootEl.dataset.handedness = state.handedness;
    this.rootEl.dataset.oddsMode = state.oddsMode;
    this.rootEl.dataset.tableCam = state.tableCam.mode;
    this.rootEl.dataset.showdown = state.showdown?.active
      ? state.showdown.xrayOpen
        ? 'xray'
        : 'active'
      : 'off';
    if (state.gameBug?.gameId) {
      this.rootEl.dataset.gameVibe = state.gameBug.gameId;
    } else {
      delete this.rootEl.dataset.gameVibe;
    }

    // 1. Update persistent Table-Cam button in place (zero DOM replacement!)
    this.syncTableCamButton(state);

    // 2. Viewfinder slot (updates only when active/mode/tally changes)
    const vfKey = state.tableCam.active
      ? `${state.tableCam.mode}|${state.tableCam.tallyLabel}`
      : 'off';
    if (this.viewfinderSlot && vfKey !== this.lastViewfinderKey) {
      this.lastViewfinderKey = vfKey;
      this.viewfinderSlot.innerHTML = renderViewfinderMarkup(state);
    }

    // Resolve oddsMode & strict Landscape mutual exclusion FIRST so Show Bug cleanly yields to active Chyron!
    // Suppress Chyron whenever Showdown / X-Ray is open so 100% of North's 3D laid-down melds remain unobstructed!
    const allowedChyron =
      !state.showdown?.active &&
      state.chyron &&
      isChyronAllowedForOddsMode(state.chyron, state.oddsMode)
        ? state.chyron
        : null;
    const { chyron, banter } = resolveLandscapeSlotExclusion(
      state.orientation,
      allowedChyron,
      state.banter,
    );
    const hasVisibleChyron = Boolean(
      chyron &&
        (clampChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS) ||
          clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS)),
    );

    // 2b. Per-Game Broadcast Show Bug & Focus Vignette slot (yields top slot cleanly when Chyron is active)
    const bug: BroadcastGameBugState | null | undefined = state.gameBug;
    const bugKey =
      bug && !state.tableCam.active && !state.showdown?.active
        ? `${hasVisibleChyron ? 'yield' : 'show'}|${bug.gameId}|${bug.primaryText}|${bug.secondaryText ?? ''}|${bug.alertText ?? ''}|${bug.isPulse ? 1 : 0}|${bug.isReady ? 1 : 0}|${bug.meterPct ?? ''}|${bug.focusVignette ? 1 : 0}|${bug.hasTacticalChip ? 1 : 0}`
        : 'off';
    if (this.gameBugSlot && bugKey !== this.lastGameBugKey) {
      this.lastGameBugKey = bugKey;
      this.gameBugSlot.innerHTML = renderGameBugMarkup(state, hasVisibleChyron);
    }

    // 3. Chyron slot
    const chyronKey = chyron
      ? `${chyron.badge}|${chyron.detail}|${chyron.tone}|${chyron.priority}|${chyron.startedAtMs}`
      : 'off';
    if (this.chyronSlot && chyronKey !== this.lastChyronKey) {
      this.lastChyronKey = chyronKey;
      this.chyronSlot.innerHTML = renderChyronMarkup(chyron, state.oddsMode);
    }

    // 4. Banter rail slot
    const banterKey = banter
      ? `${banter.id}|${banter.mascotId}|${banter.speakerBadge ?? ''}|${banter.text}|${banter.emphasisWord ?? ''}|${banter.tone}|${banter.priority}`
      : 'off';
    if (this.banterSlot && banterKey !== this.lastBanterKey) {
      this.lastBanterKey = banterKey;
      this.banterSlot.innerHTML = renderBanterRailMarkup(banter);
      hydrateOfflineSafeImages(this.banterSlot);
    }

    // 5. Showdown + X-Ray slot (in-place riffle scrubber sync preserves drag capture & keyboard focus!)
    const sdKey = showdownStructureKey(state.showdown, state.oddsMode);
    if (this.showdownSlot) {
      if (sdKey !== this.lastShowdownKey) {
        this.lastShowdownKey = sdKey;
        this.showdownSlot.innerHTML = renderShowdownMarkup(state.showdown, state.oddsMode);
        hydrateOfflineSafeImages(this.showdownSlot);
      } else if (state.showdown?.active && state.showdown.xrayOpen) {
        this.syncRiffleScrubberInPlace(state.showdown);
      }
    }
  }

  public dispose(): void {
    this.unbindWindowPointerListeners();
    if (this.rootEl) {
      this.rootEl.removeEventListener('pointerdown', this.handlePointerDown);
      this.rootEl.removeEventListener('click', this.handleClick);
      this.rootEl.removeEventListener('keydown', this.handleKeyDown);
      this.rootEl.remove();
    }
    this.rootEl = null;
    this.host = null;
    this.viewfinderSlot = null;
    this.gameBugSlot = null;
    this.chyronSlot = null;
    this.banterSlot = null;
    this.tableCamBtn = null;
    this.tableCamLockDot = null;
    this.showdownSlot = null;
    this.activeTableCamPointerId = null;
    this.activeRifflePointerId = null;
    this.lastViewfinderKey = '';
    this.lastGameBugKey = '';
    this.lastChyronKey = '';
    this.lastBanterKey = '';
    this.lastShowdownKey = '';
  }

  private syncTableCamButton(state: BroadcastChromeState): void {
    const btn = this.tableCamBtn;
    if (!btn) return;
    const active = state.tableCam.active;
    const locked = state.tableCam.isLocked;
    const hiddenForShowdown = Boolean(state.showdown?.active);
    btn.hidden = hiddenForShowdown;
    btn.setAttribute('aria-hidden', hiddenForShowdown ? 'true' : 'false');
    btn.classList.toggle('is-locked', locked);
    btn.classList.toggle('is-peek', active && !locked);
    btn.setAttribute('aria-pressed', locked ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      locked
        ? 'Table-Cam Overhead Locked (tap to return to seated view)'
        : 'Table-Cam Overhead (hold to peek, quick tap to lock)',
    );
    if (this.tableCamLockDot) {
      this.tableCamLockDot.hidden = !locked;
    }
  }

  private syncRiffleScrubberInPlace(showdown: BroadcastShowdownState): void {
    if (!this.showdownSlot) return;
    const steps = showdown.replaySteps;
    const total = steps.length;
    if (total === 0) return;

    const curIdx = Math.max(0, Math.min(total - 1, showdown.selectedReplayIndex));
    const curStep = steps[curIdx];
    const pct = total > 1 ? Math.round((curIdx / (total - 1)) * 100) : 100;

    const prettyStepLabel = humanizeReplayStepLabel(curStep.label);
    const track = this.showdownSlot.querySelector<HTMLElement>('[data-testid="bc-riffle-track"]');
    if (track) {
      track.setAttribute('aria-valuenow', String(curIdx));
      track.setAttribute('aria-valuetext', `Turn ${curStep.turnNumber}: ${prettyStepLabel}`);
    }
    const fill = this.showdownSlot.querySelector<HTMLElement>('[data-role="riffle-fill"]');
    if (fill) fill.style.width = `${pct}%`;

    const thumb = this.showdownSlot.querySelector<HTMLElement>('[data-role="riffle-thumb"]');
    if (thumb) thumb.style.left = `${pct}%`;

    const detents = this.showdownSlot.querySelectorAll<HTMLElement>('.bc-riffle__detent');
    detents.forEach((d, idx) => {
      d.classList.toggle('is-current', idx === curIdx);
    });

    const caption = this.showdownSlot.querySelector<HTMLElement>('[data-testid="bc-riffle-caption"]');
    if (caption) caption.textContent = `Turn ${curStep.turnNumber} • ${prettyStepLabel}`;

    const winPct = this.showdownSlot.querySelector<HTMLElement>('[data-role="riffle-winpct"]');
    if (winPct) winPct.textContent = `${Math.round(curStep.winPct)}% Win`;

    const prevBtn = this.showdownSlot.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-prev"]');
    if (prevBtn) prevBtn.disabled = curIdx <= 0;

    const nextBtn = this.showdownSlot.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-next"]');
    if (nextBtn) nextBtn.disabled = curIdx >= total - 1;

    // Live X-Ray Rewind: swap revealed hands in-place when scrubbing turns without disturbing slider capture/focus!
    const handsEl = this.showdownSlot.querySelector<HTMLElement>('[data-testid="bc-xray-hands"]');
    if (handsEl) {
      const stepHasHands = Boolean(curStep.revealedHands && curStep.revealedHands.length > 0);
      const activeHands = stepHasHands ? curStep.revealedHands! : showdown.revealedHands ?? [];
      const turnBadge = stepHasHands
        ? curIdx === total - 1
          ? `Final Hands • Turn ${curStep.turnNumber}`
          : `Rewind • Turn ${curStep.turnNumber}`
        : undefined;
      handsEl.dataset.fourColor = showdown.fourColorSuits ? 'true' : 'false';
      handsEl.dataset.stepTurn = String(curStep.turnNumber);
      handsEl.innerHTML = renderRevealedHandsRowsHtml(activeHands, turnBadge);
    }
  }

  private bindWindowPointerListeners(): void {
    if (this.windowPointerBound || typeof window === 'undefined') return;
    this.windowPointerBound = true;
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
  }

  private unbindWindowPointerListeners(): void {
    if (!this.windowPointerBound || typeof window === 'undefined') return;
    this.windowPointerBound = false;
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
  }

  private releaseWindowListenersIfIdle(): void {
    if (this.activeTableCamPointerId === null && this.activeRifflePointerId === null) {
      this.unbindWindowPointerListeners();
    }
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  private eventTimestampMs(ev: Event): number {
    if (typeof ev.timeStamp === 'number' && Number.isFinite(ev.timeStamp) && ev.timeStamp > 0) {
      return ev.timeStamp;
    }
    return this.nowMs();
  }

  private computeScrubIndexFromClientX(trackEl: HTMLElement, clientX: number): number {
    const count = Number(trackEl.dataset.stepCount ?? 0);
    if (!Number.isFinite(count) || count <= 1) return 0;
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(frac * (count - 1));
  }

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    // Ignore secondary mouse buttons (right/middle click)
    if (ev.pointerType === 'mouse' && typeof ev.button === 'number' && ev.button !== 0) {
      return;
    }
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const camBtn = target.closest<HTMLElement>('[data-action="table-cam"]');
    if (camBtn) {
      if (this.activeTableCamPointerId !== null) return;
      this.activeTableCamPointerId = ev.pointerId;
      try {
        camBtn.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore in jsdom / unsupported environments
      }
      this.bindWindowPointerListeners();
      this.callbacks.onTableCamPointerDown?.(this.eventTimestampMs(ev));
      return;
    }

    const track = target.closest<HTMLElement>('[data-action="riffle-track"]');
    if (track) {
      if (this.activeRifflePointerId !== null) return;
      this.activeRifflePointerId = ev.pointerId;
      try {
        track.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore in jsdom / unsupported environments
      }
      this.bindWindowPointerListeners();
      const idx = this.computeScrubIndexFromClientX(track, ev.clientX);
      this.callbacks.onScrubReplayTurn?.(idx);
    }
  };

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    if (
      this.activeRifflePointerId === null ||
      ev.pointerId !== this.activeRifflePointerId ||
      !this.rootEl
    ) {
      return;
    }
    const track = this.rootEl.querySelector<HTMLElement>('[data-action="riffle-track"]');
    if (!track) return;
    const idx = this.computeScrubIndexFromClientX(track, ev.clientX);
    this.callbacks.onScrubReplayTurn?.(idx);
  };

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    if (this.activeTableCamPointerId !== null && ev.pointerId === this.activeTableCamPointerId) {
      this.activeTableCamPointerId = null;
      this.callbacks.onTableCamPointerUp?.(this.eventTimestampMs(ev));
    }
    if (this.activeRifflePointerId !== null && ev.pointerId === this.activeRifflePointerId) {
      this.activeRifflePointerId = null;
    }
    this.releaseWindowListenersIfIdle();
  };

  private readonly handlePointerCancel = (ev: PointerEvent): void => {
    if (this.activeTableCamPointerId !== null && ev.pointerId === this.activeTableCamPointerId) {
      this.activeTableCamPointerId = null;
      this.callbacks.onTableCamPointerCancel?.();
    }
    if (this.activeRifflePointerId !== null && ev.pointerId === this.activeRifflePointerId) {
      this.activeRifflePointerId = null;
    }
    this.releaseWindowListenersIfIdle();
  };

  private readonly handleClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl || actionEl.hasAttribute('disabled')) return;
    const action = actionEl.dataset.action;
    if (!action) return;

    if (action === 'deal-next') {
      this.callbacks.onDealNextHand?.();
      return;
    }
    if (action === 'rematch') {
      (this.callbacks.onRematch ?? this.callbacks.onDealNextHand)?.();
      return;
    }
    if (action === 'return-lobby') {
      this.callbacks.onReturnLobby?.();
      return;
    }
    if (action === 'toggle-xray') {
      this.callbacks.onToggleXRay?.();
      return;
    }
    if (action === 'riffle-prev' && this.lastState?.showdown) {
      this.callbacks.onScrubReplayTurn?.(Math.max(0, this.lastState.showdown.selectedReplayIndex - 1));
      return;
    }
    if (action === 'riffle-next' && this.lastState?.showdown) {
      const maxIdx = Math.max(0, this.lastState.showdown.replaySteps.length - 1);
      this.callbacks.onScrubReplayTurn?.(
        Math.min(maxIdx, this.lastState.showdown.selectedReplayIndex + 1),
      );
    }
  };

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-action="table-cam"]') && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      this.callbacks.onTableCamToggleLock?.();
      return;
    }

    if (target.closest('[data-action="riffle-track"]') && this.lastState?.showdown) {
      const maxIdx = Math.max(0, this.lastState.showdown.replaySteps.length - 1);
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        this.callbacks.onScrubReplayTurn?.(
          Math.max(0, this.lastState.showdown.selectedReplayIndex - 1),
        );
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        this.callbacks.onScrubReplayTurn?.(
          Math.min(maxIdx, this.lastState.showdown.selectedReplayIndex + 1),
        );
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        this.callbacks.onScrubReplayTurn?.(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        this.callbacks.onScrubReplayTurn?.(maxIdx);
      }
    }
  };
}

export function createBroadcastChrome(callbacks?: BroadcastChromeCallbacks): BroadcastChrome {
  return new BroadcastChrome(callbacks);
}
