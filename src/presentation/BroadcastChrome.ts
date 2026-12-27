import { ACHIEVEMENTS_CATALOG, getMascotDef } from '../core/catalog';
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
  normalizeToCardinalCompass,
  pickEmphasisWord,
  resolveLandscapeSlotExclusion,
  solveBroadcastMultiFeedRects,
  solveDiagonalSplitCutLine,
  type ActiveBanterItem,
  type BroadcastActionStampState,
  type BroadcastActionStatementState,
  type BroadcastAllInEquityState,
  type BroadcastChromeState,
  type BroadcastChyronState,
  type BroadcastDualMonitorsState,
  type BroadcastFeltMaxTickerState,
  type BroadcastGameBugState,
  type BroadcastNormalizedScissorRect,
  type BroadcastOddsMode,
  type BroadcastOpticalPulseState,
  type BroadcastPipFeedState,
  type BroadcastSafeAreaInsets,
  type BroadcastShowdownRevealedHand,
  type BroadcastShowdownState,
  type BroadcastSplitScreenState,
  type BroadcastStareDownState,
  type BroadcastTableCueState,
  type BroadcastTransitionKind,
  type BroadcastTvLowerThirdState,
  type DecisionBeatCameraSpec,
} from './BroadcastDirector';

export interface BroadcastChromeCallbacks {
  onTableCamPointerDown?: (nowMs: number) => void;
  onTableCamPointerUp?: (nowMs: number) => void;
  onTableCamPointerCancel?: () => void;
  onTableCamToggleLock?: () => void;
  onDismissBanter?: () => void;
  onDealNextHand?: () => void;
  onToggleXRay?: () => void;
  onScrubReplayTurn?: (stepIndex: number) => void;
  onRematch?: () => void;
  onReturnLobby?: () => void;
  onDualMonitorAsk?: (seatId: string) => void;
  onDismissSplitScreen?: () => void;
  onDismissMatchupBumper?: () => void;
  onAdvanceShowdownResultBeat?: () => void;
  onScissorRectsChanged?: (rects: {
    pipRectNorm: BroadcastNormalizedScissorRect | null;
    dualMonitorRectsNorm: Array<{ seatId: string; rectNorm: BroadcastNormalizedScissorRect }>;
  }) => void;
}

export interface BanterCorridorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface BanterCorridorPlacement {
  left: number;
  top: number;
  maxWidth: number;
  slotId: string;
  suppressed?: boolean;
}

function banterRectOverlapArea(a: BanterCorridorRect, b: BanterCorridorRect, pad = 6): number {
  const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
  const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
  return ox * oy;
}

export function solveNonCollidingBanterRect(params: {
  vw: number;
  vh: number;
  orientation: 'portrait' | 'landscape';
  handedness: 'left' | 'right';
  banterWidth: number;
  banterHeight: number;
  obstacles: readonly BanterCorridorRect[];
  hasSideSeats?: boolean;
  crowdedSkyRail?: boolean;
}): BanterCorridorPlacement | null {
  const { vw, vh, orientation, handedness, obstacles } = params;
  const isCompactLandscape = orientation === 'landscape' && vh > 0 && vh < 540;
  const isDesktop = vw >= 960 && vh >= 600;
  if (!isCompactLandscape && !isDesktop) return null;

  const bw = Math.max(180, Math.min(isCompactLandscape ? 286 : 310, Math.round(params.banterWidth || 260)));
  const bh = Math.max(30, Math.min(54, Math.round(params.banterHeight || 38)));

  const effectiveObstacles: BanterCorridorRect[] = [...obstacles];
  if (isCompactLandscape && !params.hasSideSeats) {
    effectiveObstacles.push({
      left: Math.round(vw * 0.40),
      top: 18,
      right: Math.round(vw * 0.60),
      bottom: 120,
    });
  }

  const centeredRow0Obstacle = isCompactLandscape
    ? effectiveObstacles.find((o) => o.top < 36 && o.left > 240 && o.right < vw - 200)
    : undefined;
  const landTopLeftMaxW = centeredRow0Obstacle
    ? Math.max(188, Math.min(258, Math.floor(centeredRow0Obstacle.left - 74)))
    : Math.min(286, Math.max(200, Math.floor(vw * 0.34)));

  const candidates: Array<BanterCorridorPlacement> = isCompactLandscape
    ? [
        { slotId: 'land-top-left', left: 60, top: 4, maxWidth: landTopLeftMaxW },
        { slotId: 'land-top-right', left: Math.max(60, vw - 152 - bw), top: 4, maxWidth: Math.min(286, Math.max(200, Math.floor(vw * 0.34))) },
        { slotId: 'land-top-center', left: Math.round((vw - bw) / 2), top: 2, maxWidth: Math.min(340, vw - 260) },
      ]
    : handedness === 'left'
      ? [
          { slotId: 'desk-top-right-shoulder', left: Math.max(64, vw - 64 - bw), top: 54, maxWidth: 300 },
          { slotId: 'desk-top-right-sky', left: Math.max(240, Math.round(vw * 0.56)), top: 8, maxWidth: 308 },
          { slotId: 'desk-top-left-sky', left: 244, top: 8, maxWidth: 300 },
          { slotId: 'desk-top-left-beside-chat', left: 64, top: 54, maxWidth: 300 },
        ]
      : [
          { slotId: 'desk-top-left-beside-chat', left: 64, top: 54, maxWidth: 300 },
          { slotId: 'desk-top-left-sky', left: 244, top: 8, maxWidth: 296 },
          { slotId: 'desk-top-right-sky', left: Math.min(vw - 170 - bw, Math.round(vw * 0.56)), top: 8, maxWidth: 308 },
          { slotId: 'desk-mid-left-clear', left: 64, top: 108, maxWidth: 288 },
        ];

  if (isCompactLandscape && params.crowdedSkyRail) {
    return { ...candidates[0], suppressed: true };
  }

  let best: BanterCorridorPlacement = candidates[0];
  let bestScore = Infinity;

  for (const cand of candidates) {
    const clampedLeft = Math.max(8, Math.min(vw - 8 - Math.min(bw, cand.maxWidth), cand.left));
    const effW = Math.min(bw, cand.maxWidth);
    const rect: BanterCorridorRect = {
      left: clampedLeft,
      top: cand.top,
      right: clampedLeft + effW,
      bottom: cand.top + bh,
    };
    let overlapScore = 0;
    for (const obs of effectiveObstacles) {
      overlapScore += banterRectOverlapArea(rect, obs, 6);
    }
    if (overlapScore === 0) {
      return { ...cand, left: clampedLeft, suppressed: false };
    }
    if (overlapScore < bestScore) {
      bestScore = overlapScore;
      best = { ...cand, left: clampedLeft };
    }
  }
  if (isCompactLandscape && bestScore > 0) {
    return { ...best, suppressed: true };
  }
  return { ...best, suppressed: false };
}

export interface PortraitGameBugCorridor {
  centerX: number;
  maxWidth: number;
}

export function solvePortraitGameBugCorridor(params: {
  vw: number;
  vh: number;
  homeRight: number;
  rightClusterLeft: number;
  padPx?: number;
}): PortraitGameBugCorridor | null {
  const { vw, vh } = params;
  if (vw <= 0 || vh < 540 || vw >= 760) return null;
  const pad = params.padPx ?? 8;
  const leftEdge = Math.max(48, Math.ceil(params.homeRight) + pad);
  const rightEdge = Math.min(vw - 88, Math.floor(params.rightClusterLeft) - pad);
  const maxWidth = Math.max(112, rightEdge - leftEdge);
  const centerX = Math.round((leftEdge + rightEdge) * 0.5);
  return { centerX, maxWidth };
}

function esc(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
  const tallyText = state.tableCam.tallyLabel;
  const tallyHtml = tallyText
    ? `
      <div class="bc-tally ${modeClass}" data-testid="bc-table-cam-tally">
        <span class="bc-tally__dot" aria-hidden="true"></span>
        <span class="bc-tally__label">${esc(tallyText.replace(/^●\s*/, ''))}</span>
      </div>`
    : '';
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
      ${tallyHtml}
    </div>
  `;
}

function renderTableCamButtonMarkup(state: BroadcastChromeState): string {
  const active = state.tableCam.active;
  const locked = state.tableCam.isLocked;
  const hiddenForLive = Boolean(state.showdown?.active || state.zeroWordSaladMode);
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
      ${hiddenForLive ? 'hidden aria-hidden="true"' : ''}
    >
      <svg class="bc-tablecam-btn__icon" viewBox="0 0 36 36" width="28" height="28" aria-hidden="true">
        <path class="bc-cam-bracket" d="M5 12V7a2 2 0 0 1 2-2h5M24 5h5a2 2 0 0 1 2 2v5M31 24v5a2 2 0 0 1-2 2h-5M12 31H7a2 2 0 0 1-2-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        <rect x="11.8" y="11.8" width="12.4" height="12.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <rect class="bc-cam-core" x="15.6" y="15.6" width="4.8" height="4.8" rx="1" fill="currentColor"/>
      </svg>
      <span class="bc-tablecam-btn__lock-dot" aria-hidden="true"${locked ? '' : ' hidden'}></span>
    </button>
  `;
}

export function formatBroadcastChyronBadge(
  rawBadge: string,
  maxChars: number = CHYRON_MAX_BADGE_CHARS,
): string {
  const expanded = rawBadge
    .trim()
    .replace(/\bAs\b/g, 'Aces')
    .replace(/\bKs\b/g, 'Kings')
    .replace(/\bQs\b/g, 'Queens')
    .replace(/\bJs\b/g, 'Jacks')
    .replace(/\b(\d+)x\b/g, '$1×');
  const fitExact =
    expanded.length === maxChars + 1 && expanded.endsWith('!')
      ? expanded.slice(0, -1)
      : expanded;
  return clampChyronBadge(fitExact, maxChars);
}

function renderChyronBadgeHtml(formattedBadge: string): string {
  const pluralized = esc(formattedBadge).replace(
    /\b(10|[2-9])s\b/g,
    '$1<span class="bc-chyron__plural-s">s</span>',
  );
  return pluralized.replace(/([♥♦♣♠])/g, (_m, suit) => {
    if (suit === '♥') return '<span class="bc-suit-heart bc-game-bug__suit-red">♥</span>';
    if (suit === '♦') return '<span class="bc-suit-diamond bc-game-bug__suit-red">♦</span>';
    if (suit === '♣') return '<span class="bc-suit-club">♣</span>';
    return '<span class="bc-suit-spade">♠</span>';
  });
}

function renderChyronMarkup(
  chyron: BroadcastChyronState | null,
  oddsMode: BroadcastOddsMode,
  fallbackGameId?: string,
): string {
  if (!chyron || !isChyronAllowedForOddsMode(chyron, oddsMode)) return '';
  const badge = formatBroadcastChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS);
  const detail = clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS);
  if (!badge && !detail) return '';
  const showId = chyron.gameId ?? fallbackGameId ?? '';
  const tier = chyron.escalationTier ?? 0;
  const suitAccent = chyron.suitAccent ?? '';
  const showClass = showId ? ` bc-chyron--show-${esc(showId)}` : '';
  const tierClass = tier >= 2 ? ` bc-chyron--tier-${tier}` : '';
  const suitClass = suitAccent ? ` bc-chyron--suit-${esc(suitAccent)}` : '';

  const normAlphaNum = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const streakDuplicatesBadge = Boolean(
    chyron.streakLabel && badge && normAlphaNum(badge).includes(normAlphaNum(chyron.streakLabel)),
  );
  const streakHtml =
    chyron.streakLabel && tier >= 2 && !streakDuplicatesBadge
      ? `<span class="bc-chyron__streak" data-testid="bc-chyron-streak">${esc(chyron.streakLabel)}</span>`
      : '';

  const warStrikeHtml =
    showId === 'classic_war' && chyron.strikeStep
      ? `<span class="bc-chyron__strikes" data-testid="bc-chyron-strikes" aria-hidden="true">${[1, 2, 3, 4]
          .map(
            (n) =>
              `<span class="bc-chyron__strike-pip${n <= chyron.strikeStep! ? ' is-lit' : ''}${n === 4 ? ' is-flip' : ''}"></span>`,
          )
          .join('')}</span>`
      : '';

  const pokerStreetHtml =
    showId === 'poker_holdem' && chyron.streetStep
      ? `<span class="bc-chyron__streets" data-testid="bc-chyron-streets" data-street-step="${chyron.streetStep}" aria-hidden="true">${[1, 2, 3, 4]
          .map(
            (n) =>
              `<span class="bc-chyron__street-pip${n <= chyron.streetStep! ? ' is-lit' : ''}${n === chyron.streetStep ? ' is-current' : ''}"></span>`,
          )
          .join('')}</span>`
      : '';

  const showOrnamentLeft =
    showId === 'gin_rummy'
      ? '<span class="bc-chyron__caliper bc-chyron__caliper--l" aria-hidden="true"></span>'
      : showId === 'go_fish' && tier >= 1
        ? '<span class="bc-chyron__suits" aria-hidden="true">♠♥♦♣</span>'
        : showId === 'blackjack'
          ? '<span class="bc-chyron__bj-diamond" aria-hidden="true">◆</span>'
          : '';
  const showOrnamentRight =
    showId === 'gin_rummy'
      ? '<span class="bc-chyron__caliper bc-chyron__caliper--r" aria-hidden="true"></span>'
      : showId === 'blackjack'
        ? '<span class="bc-chyron__bj-diamond" aria-hidden="true">◆</span>'
        : '';

  const isHeartsPassArrivalChyron = Boolean(
    showId === 'hearts' && /\b(from\s+\w+|received)\b/i.test(`${badge} ${detail}`),
  );
  return `
    <aside
      class="bc-chyron bc-chyron--${esc(chyron.tone)}${showClass}${tierClass}${suitClass}${isHeartsPassArrivalChyron ? ' bc-chyron--hearts-pass-arrival' : ''}"
      data-testid="bc-climax-chyron"
      data-priority="${esc(chyron.priority)}"
      data-show-vibe="${esc(showId)}"
      data-escalation-tier="${tier}"
      ${isHeartsPassArrivalChyron ? 'data-chyron-kind="hearts_pass_arrival"' : ''}
      ${suitAccent ? `data-suit-accent="${esc(suitAccent)}"` : ''}
      role="status"
      aria-live="polite"
    >
      <div class="bc-chyron__row">
        <span class="bc-chyron__head">
          ${showOrnamentLeft}
          <span class="bc-chyron__badge" data-testid="bc-chyron-badge">${renderChyronBadgeHtml(badge)}</span>
          ${streakHtml}
          ${warStrikeHtml}
          ${pokerStreetHtml}
          ${showOrnamentRight}
        </span>
        ${detail ? '<span class="bc-chyron__sep" aria-hidden="true"></span>' : ''}
        ${detail ? `<span class="bc-chyron__detail" data-testid="bc-chyron-detail">${renderInlineCardChipsHtml(detail)}</span>` : ''}
      </div>
      <div class="bc-chyron__hairline" aria-hidden="true"></div>
    </aside>
  `;
}

const PREWARMED_AVATAR_URLS = new Set<string>();

function prewarmMascotAvatar(rawUrl: string): void {
  if (typeof Image === 'undefined' || !rawUrl || PREWARMED_AVATAR_URLS.has(rawUrl)) return;
  PREWARMED_AVATAR_URLS.add(rawUrl);
  try {
    const img = new Image();
    img.decoding = 'sync';
    img.src = rawUrl;
  } catch {
  }
}

function resolveMascotAvatarImgAttrs(mascotId: ActiveBanterItem['mascotId']): string {
  const mascot = getMascotDef(mascotId);
  const rawUrl = mascot.artPath;
  prewarmMascotAvatar(rawUrl);
  const fallback = getMascotCameoFallbackDataUri(mascot.name, mascot.accentColor);
  const onErrorAttr =
    'onerror="if(this.dataset.fallbackSrc&&this.src!==this.dataset.fallbackSrc){this.src=this.dataset.fallbackSrc;}"';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const resolved = resolveOfflineSafeImgSrc(rawUrl, fallback);
    const deferred = resolved.deferredOfflineUrl
      ? ` data-offline-src="${esc(resolved.deferredOfflineUrl)}"`
      : '';
    return `src="${esc(resolved.src)}" data-fallback-src="${esc(fallback)}"${deferred} ${onErrorAttr}`;
  }
  return `src="${esc(rawUrl)}" data-fallback-src="${esc(fallback)}" ${onErrorAttr}`;
}

function readLiveNorthSeatStatCompact(): string {
  if (typeof document === 'undefined') return '';
  const statsEl = document.querySelector<HTMLElement>(
    '.seat-medallion-anchor[data-seat-compass="north"] .seat-medallion__stats',
  );
  const raw = (statsEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const cardMatch = raw.match(/(\d+)\s*(?:cards?|c)\b/i);
  if (cardMatch) return `${cardMatch[1]}c`;
  const cleanTokens = raw
    .replace(/\s*[•·]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/\$|\b(?:CALL|RAISE|BET|ALL-IN|CHECK|FOLD|SB|BB)\b/i.test(cleanTokens)) {
    return cleanTokens;
  }
  return cleanTokens.length <= 22 ? cleanTokens : cleanTokens.slice(0, 22).replace(/\s+\S*$/, '').trim();
}

function normalizeBroadcastWinnerLabel(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\bYou\s+Wins\b/gi, (m) => (m === m.toUpperCase() ? 'YOU WIN' : 'You Win'))
    .replace(/\bYou\s+Takes\b/gi, (m) => (m === m.toUpperCase() ? 'YOU TAKE' : 'You Take'))
    .replace(/\bYou\s+Clears\b/gi, (m) => (m === m.toUpperCase() ? 'YOU CLEAR' : 'You Clear'));
}

function renderBanterRailMarkup(
  banter: ActiveBanterItem | null,
  orientation?: BroadcastChromeState['orientation'],
  suppressSamePipCoin = false,
): string {
  if (!banter) return '';
  const isHumanQuip = banter.seatId === 'human';
  const lineHtml = renderEmphasisTextHtml(banter.text, banter.emphasisWord);
  const cardinalCompass = banter.seatCompass ? normalizeToCardinalCompass(banter.seatCompass) : 'north';
  const northStatCompact =
    !isHumanQuip &&
    (orientation === 'portrait' || orientation === 'landscape') &&
    cardinalCompass === 'north'
      ? readLiveNorthSeatStatCompact()
      : '';
  const hasCashOrActionStat = Boolean(
    northStatCompact && /\$|\b(?:CALL|RAISE|BET|ALL-IN|CHECK|FOLD|SB|BB)\b/i.test(northStatCompact),
  );
  const compactBadgeText = (() => {
    const rawBadge = (banter.speakerBadge ?? '').trim();
    if (!rawBadge) return '';
    if (hasCashOrActionStat) {
      return '';
    }
    if (orientation === 'portrait' && /\bTO YOU\b/i.test(rawBadge)) {
      const stripped = rawBadge.replace(/\s*[•·]\s*TO YOU\b/gi, '').trim();
      return stripped || rawBadge;
    }
    return rawBadge;
  })();
  const badgeHtml = compactBadgeText
    ? `<span class="bc-banter__badge" data-testid="bc-banter-badge"> • ${esc(compactBadgeText)}</span>`
    : '';
  const statHtml = northStatCompact
    ? `<span class="bc-banter__stat" data-testid="bc-banter-stat"> · ${esc(northStatCompact)}</span>`
    : '';
  const mascotDef = !isHumanQuip ? getMascotDef(banter.mascotId) : null;
  const coinCameoBgStyle = mascotDef
    ? ` style="background-image:url('${esc(getMascotCameoFallbackDataUri(mascotDef.name, mascotDef.accentColor))}');background-size:cover;background-position:center;"`
    : '';
  const speakerSafe = String(banter.speakerName ?? 'Rival').trim() || 'Rival';
  const prioritySafe = String(banter.priority ?? 'P1').toLowerCase();
  const coinInnerHtml = isHumanQuip
    ? `<span class="bc-banter__human-monogram" aria-hidden="true">${esc(
        (speakerSafe.slice(0, 1) || 'Y').toUpperCase(),
      )}</span>`
    : `<img
          class="bc-banter__avatar"
          ${resolveMascotAvatarImgAttrs(banter.mascotId)}
          alt="${esc(speakerSafe)}"
          width="34"
          height="34"
          decoding="sync"
          fetchpriority="high"
        />`;

  const coinMarkup = suppressSamePipCoin
    ? ''
    : `
      <span class="bc-banter__coin${isHumanQuip ? ' bc-banter__coin--human' : ''}"${coinCameoBgStyle}>
        ${coinInnerHtml}
      </span>`;

  return `
    <aside
      class="bc-banter bc-banter--${esc(banter.tone ?? 'neutral')} bc-banter--${esc(prioritySafe)}${isHumanQuip ? ' bc-banter--human' : ''}"
      data-testid="bc-banter-rail"
      data-action="dismiss-banter"
      data-seat-id="${esc(banter.seatId)}"
      data-seat-compass="${esc(cardinalCompass)}"
      data-mascot-id="${esc(banter.mascotId)}"
      ${suppressSamePipCoin ? 'data-pip-same-speaker="true"' : ''}
      role="status"
      aria-live="polite"
      title="Tap to dismiss"
    >
      <span class="bc-banter__edge-arrow" aria-hidden="true"></span>
      <span class="bc-banter__speaker">${esc(banter.speakerName)}${badgeHtml}${statHtml}</span>${coinMarkup}
      <div class="bc-banter__copy">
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
  const safeLabel = String(cardLabel ?? '').trim();
  const m = safeLabel.match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
  if (!m) {
    const isRed = safeLabel.includes('♥') || safeLabel.includes('♦');
    return `<span class="bc-card-pill ${isRed ? 'is-red' : ''}">${esc(safeLabel)}</span>`;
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
  return `<span class="bc-card-pill ${suitClass}" aria-label="${esc(safeLabel)}"><span class="bc-card-pill__rank">${esc(rank)}</span><span class="sr-only">${suit}</span>${renderSuitGlyphSvg(suit)}</span>`;
}

function renderMiniPlayingCardHtml(cardLabel: string, compact = false): string {
  const cleaned = String(cardLabel ?? '').trim();
  const m = cleaned.match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
  const compactCls = compact ? ' bc-mini-card--compact' : '';
  if (!m) {
    const isRed = cleaned.includes('♥') || cleaned.includes('♦');
    return `<span class="bc-mini-card${compactCls}${isRed ? ' is-red' : ''}" aria-label="${esc(cleaned)}"><span class="bc-mini-card__rank">${esc(cleaned)}</span></span>`;
  }
  const rank = m[1].toUpperCase();
  const suit = m[2];
  const suitClass =
    suit === '♥'
      ? 'bc-mini-card--hearts is-red'
      : suit === '♦'
        ? 'bc-mini-card--diamonds is-red'
        : suit === '♣'
          ? 'bc-mini-card--clubs'
          : 'bc-mini-card--spades';
  return `<span class="bc-mini-card${compactCls} ${suitClass}" aria-label="${esc(cleaned)}"><span class="bc-mini-card__rank">${esc(rank)}</span><span class="sr-only">${suit}</span>${renderSuitGlyphSvg(suit)}</span>`;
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
  const trimmed = String(raw ?? '').trim();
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
  return [...cards].map((c) => String(c ?? '')).sort((a, b) => {
    const ma = a.trim().match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
    const mb = b.trim().match(/^([A-Z0-9]+)([♠♣♥♦])$/i);
    if (!ma || !mb) return a.localeCompare(b);
    const suitDiff = (SUIT_SORT_ORDER[ma[2]] ?? 9) - (SUIT_SORT_ORDER[mb[2]] ?? 9);
    if (suitDiff !== 0) return suitDiff;
    return (RANK_SORT_ORDER[mb[1].toUpperCase()] ?? 0) - (RANK_SORT_ORDER[ma[1].toUpperCase()] ?? 0);
  });
}

function formatTrophyDisplayTitle(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const match = ACHIEVEMENTS_CATALOG.find((a) => a.id === trimmed);
  if (match) return match.title;
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(trimmed)) {
    return trimmed
      .split('_')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
      .join(' ');
  }
  return trimmed;
}

function shouldKeepBugVisibleInTableCam(bug: BroadcastGameBugState): boolean {
  return (
    bug.gameId === 'hearts' ||
    bug.gameId === 'crazy_eights' ||
    bug.gameId === 'poker_holdem' ||
    bug.gameId === 'blackjack' ||
    (bug.gameId === 'gin_rummy' && (typeof bug.knockLimit === 'number' || Boolean(bug.doubleSpades)))
  );
}

function formatUsdCompact(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  return `$${safe.toLocaleString('en-US')}`;
}

export function formatUsdResponsiveCompact(amount: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    return `$${m % 1 === 0 ? m.toFixed(0) : Number(m.toFixed(1))}M`;
  }
  if (safe >= 10_000) {
    const k = safe / 1_000;
    const rounded = Math.round(k * 10) / 10;
    return `$${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}K`;
  }
  return `$${safe.toLocaleString('en-US')}`;
}

function renderUsdResponsiveHtml(amount: number): string {
  const full = formatUsdCompact(amount);
  const compact = formatUsdResponsiveCompact(amount);
  if (compact === full) return esc(full);
  return `<span class="bc-usd" data-usd-compact="${esc(compact)}"><span class="bc-usd__full">${esc(full)}</span></span>`;
}

function renderUsdDeltaResponsiveHtml(rawDelta: string): string {
  const trimmed = rawDelta.trim();
  const match = trimmed.match(/^([+-])\s*\$([\d,]+)$/);
  if (!match) return esc(trimmed);
  const sign = match[1];
  const numeric = Number(match[2].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric < 10_000) return esc(trimmed);
  const compact = `${sign}${formatUsdResponsiveCompact(numeric)}`;
  if (compact === trimmed) return esc(trimmed);
  return `<span class="bc-usd" data-usd-compact="${esc(compact)}"><span class="bc-usd__full">${esc(trimmed)}</span></span>`;
}

function tintRedSuitGlyphsHtml(text: string): string {
  return esc(text).replace(/([♥♦♣♠])/g, (_m, suit) => {
    if (suit === '♥') return '<span class="bc-suit-heart bc-game-bug__suit-red">♥</span>';
    if (suit === '♦') return '<span class="bc-suit-diamond bc-game-bug__suit-red">♦</span>';
    if (suit === '♣') return '<span class="bc-suit-club">♣</span>';
    return '<span class="bc-suit-spade">♠</span>';
  });
}

function resolveBroadcastFourColorActive(state: BroadcastChromeState): boolean {
  if (typeof state.fourColorSuits === 'boolean') return state.fourColorSuits;
  if (typeof state.showdown?.fourColorSuits === 'boolean') return state.showdown.fourColorSuits;
  if (typeof document !== 'undefined') {
    const bodyAttr = document.body?.dataset?.fourColorSuits ?? document.body?.getAttribute('data-four-color-suits');
    if (bodyAttr === '1' || bodyAttr === 'true') return true;
    const chrome = document.querySelector('.parlor-table-chrome');
    const chromeAttr = chrome?.getAttribute('data-four-color');
    if (chromeAttr === '1' || chromeAttr === 'true') return true;
  }
  return false;
}

function renderRevealedHandsRowsHtml(
  hands: readonly BroadcastShowdownRevealedHand[],
  turnBadge?: string,
  allowDeadwood = true,
): string {
  const headerHtml = turnBadge
    ? `<div class="bc-xray__hands-head"><span class="bc-xray__hands-tag" data-testid="bc-xray-hands-turn">${esc(turnBadge)}</span></div>`
    : '';
  const rowsHtml = hands
    .slice(0, 4)
    .map((rh) => {
      const hasStructuredMelds =
        allowDeadwood &&
        ((rh.meldGroups && rh.meldGroups.length > 0) ||
          (rh.layoffs && rh.layoffs.length > 0) ||
          rh.deadwood !== undefined);

      let cardsHtml = '';
      let renderedCardCount = 0;
      if (rh.mucked) {
        cardsHtml = '<em class="bc-xray__mucked">Mucked</em>';
      } else if (hasStructuredMelds) {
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
      } else if (Array.isArray(rh.cards) && rh.cards.length > 0) {
        const sorted = sortCardLabels(rh.cards);
        renderedCardCount = Math.min(11, sorted.length);
        cardsHtml = `${sorted.slice(0, 11).map(renderShowdownCardBadge).join('')}${
          sorted.length > 11
            ? `<span class="bc-card-pill bc-card-pill--more">+${sorted.length - 11}</span>`
            : ''
        }`;
      } else {
        cardsHtml = '<em class="bc-xray__empty-out">0 cards (Out!)</em>';
      }

      const denseClass = renderedCardCount >= 10 ? ' is-dense-hand' : '';
      const showHandRankTag = Boolean(
        rh.handRankLabel && !(rh.mucked && /^\s*mucked\s*$/i.test(rh.handRankLabel)),
      );
      const rankTagHtml = showHandRankTag
        ? `<span class="bc-xray__hand-rank">· ${tintRedSuitGlyphsHtml(rh.handRankLabel!)}</span>`
        : '';
      return `
        <div class="bc-xray__hand-row${rh.isWinner ? ' is-winner' : ''}">
          <span class="bc-xray__hand-seat">${rh.isWinner ? '★ ' : ''}${esc(rh.seatName)}:</span>
          <span class="bc-xray__hand-cards${denseClass}">${cardsHtml}${rankTagHtml}</span>
        </div>
      `;
    })
    .join('');

  return `${headerHtml}${rowsHtml}`;
}

function resolveEffectiveGameBug(state: BroadcastChromeState): BroadcastGameBugState | null {
  if (state.gameBug) return state.gameBug;
  if (state.showdown?.active && !state.tableCam.active) {
    const gId = state.showdown.gameId ?? 'classic_war';
    const prefix = state.showdown.isMatchOver ? 'FINAL' : 'SHOWDOWN';
    // Stage 12 `[CRITIC-S12-BC-01 / S12-OM-07]`: Never let long verbose Showdown titles clip mid-word
    // (`SHOWDOWN · YOU DREW THE OLD M`) — keep Old Maid & Classic War top bugs razor-crisp!
    if (gId === 'old_maid') {
      return {
        gameId: 'old_maid',
        primaryText: `${prefix} · OLD MAID`,
      };
    }
    if (gId === 'classic_war') {
      return {
        gameId: 'classic_war',
        primaryText: `${prefix} · CLASSIC WAR`,
      };
    }
    const label = normalizeBroadcastWinnerLabel(state.showdown.winnerLabel);
    const compactLabel = label.length > 18 ? label.slice(0, 18).replace(/\s+\S*$/, '').trim() : label;
    return {
      gameId: gId,
      primaryText: compactLabel ? `${prefix} · ${compactLabel.toUpperCase()}` : prefix,
    };
  }
  return null;
}

function renderGameBugMarkup(
  state: BroadcastChromeState,
  suppressBugForChyron = false,
  playReverseFlash?: boolean,
  pulsePotBump = false,
): string {
  const bug = resolveEffectiveGameBug(state);
  if (!bug) return '';
  const keepOverhead = shouldKeepBugVisibleInTableCam(bug);
  if (state.tableCam.active && !keepOverhead) return '';
  const hasMeter = typeof bug.meterPct === 'number' && Number.isFinite(bug.meterPct);
  const clampedMeter = hasMeter ? Math.max(0, Math.min(100, Math.round(bug.meterPct!))) : 0;
  const vignetteHtml =
    bug.focusVignette && !state.tableCam.active
      ? `<div class="bc-focus-vignette bc-focus-vignette--${esc(bug.gameId)}" data-testid="bc-oldmaid-vignette" aria-hidden="true"></div>`
      : '';
  if (suppressBugForChyron) {
    return vignetteHtml;
  }
  if (
    bug.gameId === 'poker_holdem' &&
    (bug.pokerBlindsText !== undefined ||
      typeof bug.pokerPotAmount === 'number' ||
      bug.pokerStreet !== undefined ||
      bug.pokerAllIn)
  ) {
    const isAllIn = Boolean(bug.pokerAllIn) || Boolean(bug.alertText && /all-?in/i.test(bug.alertText));
    const blindsPart = bug.pokerBlindsText
      ? `<span class="bc-game-bug__primary" data-testid="bc-game-bug-poker-blinds"><span class="bc-game-bug__verb">BLINDS </span>${esc(bug.pokerBlindsText)}</span>`
      : '';
    const potPart =
      typeof bug.pokerPotAmount === 'number'
        ? `<span class="bc-game-bug__pot${pulsePotBump ? ' is-pot-bump' : ''}" data-testid="bc-game-bug-poker-pot">POT ${renderUsdResponsiveHtml(bug.pokerPotAmount)}</span>`
        : '';
    const rawStreetLabel = bug.pokerStreet ?? '';
    const displayStreetLabel =
      rawStreetLabel === 'SHOWDOWN'
        ? state.orientation === 'portrait'
          ? ''
          : 'SHOWDOWN'
        : rawStreetLabel === 'PRE'
          ? 'PRE-FLOP'
          : rawStreetLabel;
    const streetPart = displayStreetLabel
      ? `<span class="bc-game-bug__street" data-testid="bc-game-bug-poker-street">${esc(displayStreetLabel)}</span>`
      : '';
    const alertLabel = bug.alertText ?? (isAllIn ? 'ALL-IN!' : '');
    const alertPart = alertLabel
      ? `<span class="bc-game-bug__alert${isAllIn ? ' bc-game-bug__alert--allin' : ''}" data-testid="bc-game-bug-poker-alert">${esc(alertLabel)}</span>`
      : '';
    const segments = [blindsPart, potPart, streetPart].filter(Boolean);
    return `
      ${vignetteHtml}
      <div
        class="bc-game-bug bc-game-bug--poker_holdem ${keepOverhead ? 'bc-game-bug--keep-overhead' : ''} ${bug.isPulse || isAllIn ? 'is-pulse' : ''} ${isAllIn ? 'is-allin' : ''} ${bug.hasTacticalChip ? 'has-tactical-chip' : ''}"
        data-testid="bc-game-bug"
        data-game-vibe="poker_holdem"
        data-poker-street="${esc(bug.pokerStreet ?? '')}"
        data-allin="${isAllIn ? 'true' : 'false'}"
        role="status"
        aria-live="polite"
      >
        ${segments.join(' <span class="bc-game-bug__sep" aria-hidden="true">·</span> ')}
        ${alertPart ? ` <span class="bc-game-bug__sep" aria-hidden="true">·</span> ${alertPart}` : ''}
      </div>
    `;
  }

  if (
    bug.gameId === 'blackjack' &&
    (typeof bug.blackjackShoeRemaining === 'number' ||
      typeof bug.blackjackBankroll === 'number' ||
      typeof bug.blackjackBetAmount === 'number' ||
      typeof bug.blackjackTotalHands === 'number')
  ) {
    const hasSplitHands =
      typeof bug.blackjackTotalHands === 'number' &&
      bug.blackjackTotalHands >= 2 &&
      typeof bug.blackjackActiveHandIndex === 'number';
    const titlePart = !hasSplitHands
      ? `<span class="bc-game-bug__title" data-testid="bc-game-bug-bj-title">BLACKJACK</span>`
      : '';
    const handPart = hasSplitHands
      ? `<span class="bc-game-bug__hand-tag" data-testid="bc-game-bug-bj-hand"><span class="bc-game-bug__hand-word">HAND </span>${Math.max(1, Math.round(bug.blackjackActiveHandIndex!))}/${Math.max(2, Math.round(bug.blackjackTotalHands!))}</span>`
      : '';
    const bankPart =
      typeof bug.blackjackBankroll === 'number'
        ? `<span class="bc-game-bug__primary" data-testid="bc-game-bug-bj-bank"><span class="bc-game-bug__verb">BANK </span>${renderUsdResponsiveHtml(bug.blackjackBankroll)}</span>`
        : '';
    const betPart =
      typeof bug.blackjackBetAmount === 'number'
        ? `<span class="bc-game-bug__bet" data-testid="bc-game-bug-bj-bet">BET ${renderUsdResponsiveHtml(bug.blackjackBetAmount)}</span>`
        : '';
    const alertPart = bug.alertText
      ? `<span class="bc-game-bug__alert" data-testid="bc-game-bug-bj-alert">${esc(bug.alertText)}</span>`
      : '';
    const segments = [titlePart, handPart, bankPart, betPart].filter(Boolean);
    return `
      ${vignetteHtml}
      <div
        class="bc-game-bug bc-game-bug--blackjack ${keepOverhead ? 'bc-game-bug--keep-overhead' : ''} ${bug.isPulse ? 'is-pulse' : ''} ${hasSplitHands ? 'has-split-hands' : ''} ${bug.hasTacticalChip ? 'has-tactical-chip' : ''}"
        data-testid="bc-game-bug"
        data-game-vibe="blackjack"
        data-split-hands="${hasSplitHands ? `${bug.blackjackActiveHandIndex}/${bug.blackjackTotalHands}` : ''}"
        role="status"
        aria-live="polite"
      >
        ${segments.join(' <span class="bc-game-bug__sep" aria-hidden="true">·</span> ')}
        ${alertPart ? ` <span class="bc-game-bug__sep" aria-hidden="true">·</span> ${alertPart}` : ''}
      </div>
    `;
  }

  const sanitizeVisibleWsop = (raw: string): string =>
    raw
      .replace(/\bWSOP\b/gi, "HOLD'EM")
      .replace(/\bWSOC\b/gi, "HOLD'EM")
      .replace(/\bGRN\b/g, 'GIN RUMMY')
      .replace(/\bGIN\s+TV\b/gi, 'GIN RUMMY')
      .replace(/\bV21\b/g, 'BLACKJACK')
      .replace(/\bVIP\s*21\b/gi, 'BLACKJACK')
      .replace(/\b(?:HRTS|HTV)\b/g, 'HEARTS')
      .replace(/\b(?:C8TV|C8\s+LIVE)\b/gi, 'CRAZY EIGHTS')
      .replace(/\bGFTV\b/g, 'GO FISH')
      .replace(/\bOMTV\b/g, 'OLD MAID')
      .replace(/\bWBN\b/g, 'WAR')
      .replace(/\bCPC\s*TV\b/gi, 'THE CLASSICS');
  const isNonTvGameBugMode =
    state.cameraViewMode === 'classic_seated' || state.cameraViewMode === 'head_turn_pov';
  const stripNonTvNetworkPrefix = (raw: string): string =>
    isNonTvGameBugMode
      ? raw.replace(/^(?:[•·●◆★]\s*)?(?:GRN|WBN|OMTV|GFTV|HRTS|HTV|C8TV|C8\s+LIVE|V21|WSOP|WSOC|CPC\s*TV)\s*[•·\-:]\s*/i, '').trim()
      : sanitizeVisibleWsop(raw);
  const rawPrimaryText =
    stripNonTvNetworkPrefix(String(bug.primaryText ?? '').trim()) ||
    (bug.gameId === 'classic_war' ? 'CLASSIC WAR' : '');
  const compactGinShowdownBug = (raw: string): string =>
    bug.gameId === 'gin_rummy'
      ? raw
          .replace(/\bSCORES?\s+([+-]?\d+)\b/gi, '$1')
          .replace(/\bWINS?\s+([+-]?\d+)\b/gi, '$1')
          .replace(/\bDW\s+(\d+)\b/g, 'DEADWOOD $1')
      : raw;
  const effectiveAlertText =
    state.showdown?.active && bug.gameId === 'crazy_eights' && /\b1\s*CARD\b/i.test(String(bug.alertText ?? ''))
      ? ''
      : String(bug.alertText ?? '').trim();
  const displayPrimaryText =
    bug.gameId === 'crazy_eights' && effectiveAlertText
      ? rawPrimaryText.replace(/^(?:ACTIVE|WILD)\s+SUIT:\s*/i, '')
      : compactGinShowdownBug(rawPrimaryText);

  const oklahomaKnockHtml =
    bug.gameId === 'gin_rummy' && typeof bug.knockLimit === 'number'
      ? `<span class="bc-game-bug__oklahoma${bug.knockLimit === 0 ? ' is-gin-only' : ''}" data-testid="bc-game-bug-knock">${
          bug.knockLimit === 0 ? 'GIN ONLY' : `KNOCK ≤ ${Math.max(1, Math.round(bug.knockLimit))}`
        }</span>`
      : '';
  const doubleSpadesHtml =
    bug.gameId === 'gin_rummy' && bug.doubleSpades
      ? `<span class="bc-game-bug__double-spades" data-testid="bc-game-bug-spades-2x">♠ 2×</span>`
      : '';

  const shouldFlashReverse = playReverseFlash ?? ((bug.reverseFlashSeq ?? 0) > 0);
  const turnDirHtml =
    bug.gameId === 'crazy_eights' && bug.turnDirection
      ? `<span class="bc-game-bug__dir bc-game-bug__dir--${esc(bug.turnDirection)}${shouldFlashReverse ? ' is-reversed' : ''}" data-testid="bc-game-bug-direction" data-dir="${esc(bug.turnDirection)}" data-reverse-seq="${bug.reverseFlashSeq ?? 0}" aria-label="${
          bug.turnDirection === 'ccw' ? 'Counter-clockwise turn order' : 'Clockwise turn order'
        }">${bug.turnDirection === 'ccw' ? '↺ REV' : '↻ CW'}</span>`
      : '';

  const hasVariantPrefix = Boolean(oklahomaKnockHtml || doubleSpadesHtml);
  const strippedGinPrimary =
    hasVariantPrefix && bug.gameId === 'gin_rummy'
      ? displayPrimaryText
          .replace(/^(?:GIN\s+RUMMY|GIN|OKLAHOMA(?:\s+GIN)?)\s*[·•:\-]\s*/i, '')
          .replace(/^KNOCK\s*(?:<=|≤)\s*\d+\s*(?:[·•:\-]\s*)?/i, '')
          .trim()
      : displayPrimaryText;
  const suppressRedundantGinPrimary =
    hasVariantPrefix &&
    (!strippedGinPrimary || /^(?:gin(?:\s+rummy)?|oklahoma(?:\s+gin)?|knock\s*(?:<=|≤)\s*\d+)$/i.test(strippedGinPrimary));
  const finalPrimaryText = bug.gameId === 'gin_rummy' && hasVariantPrefix ? strippedGinPrimary : displayPrimaryText;
  const primaryTextHtml = tintRedSuitGlyphsHtml(finalPrimaryText);

  return `
    ${vignetteHtml}
    <div
      class="bc-game-bug bc-game-bug--${esc(bug.gameId)} ${keepOverhead ? 'bc-game-bug--keep-overhead' : ''} ${bug.isPulse ? 'is-pulse' : ''} ${bug.isReady ? 'is-ready' : ''} ${bug.hasTacticalChip ? 'has-tactical-chip' : ''}"
      data-testid="bc-game-bug"
      data-game-vibe="${esc(bug.gameId)}"
      ${bug.turnDirection ? `data-turn-dir="${esc(bug.turnDirection)}"` : ''}
      role="status"
      aria-live="polite"
    >
      ${oklahomaKnockHtml}
      ${doubleSpadesHtml ? `${oklahomaKnockHtml ? ' <span class="bc-game-bug__sep" aria-hidden="true">•</span> ' : ''}${doubleSpadesHtml}` : ''}
      ${
        !suppressRedundantGinPrimary && displayPrimaryText
          ? `${hasVariantPrefix ? ' <span class="bc-game-bug__sep" aria-hidden="true">•</span> ' : ''}<span class="bc-game-bug__primary">${primaryTextHtml}</span>`
          : ''
      }
      ${
        bug.secondaryText
          ? ` <span class="bc-game-bug__sep" aria-hidden="true">•</span> <span class="bc-game-bug__secondary">${tintRedSuitGlyphsHtml(bug.secondaryText)}</span>`
          : ''
      }
      ${turnDirHtml ? ` <span class="bc-game-bug__sep" aria-hidden="true">•</span> ${turnDirHtml}` : ''}
      ${
        effectiveAlertText
          ? `${bug.gameId === 'crazy_eights' ? ' <span class="bc-game-bug__sep" aria-hidden="true">•</span> ' : ' '}<span class="bc-game-bug__alert">${tintRedSuitGlyphsHtml(compactGinShowdownBug(effectiveAlertText))}</span>`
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

function extractWarSnapshotDeckCounts(
  snapshot: unknown,
): { humanCount: number; rivalCount: number } | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const rec = snapshot as {
    humanCount?: number;
    rivalCount?: number;
    stackCountsBySeat?: Record<string, number>;
  };
  const rawHuman =
    typeof rec.humanCount === 'number'
      ? rec.humanCount
      : typeof rec.stackCountsBySeat?.human === 'number'
        ? rec.stackCountsBySeat.human
        : typeof rec.stackCountsBySeat?.south === 'number'
          ? rec.stackCountsBySeat.south
          : undefined;
  const rawRival =
    typeof rec.rivalCount === 'number'
      ? rec.rivalCount
      : rec.stackCountsBySeat
        ? Object.entries(rec.stackCountsBySeat).find(
            ([k, v]) => k !== 'human' && k !== 'south' && typeof v === 'number',
          )?.[1]
        : undefined;
  if (
    typeof rawHuman === 'number' &&
    Number.isFinite(rawHuman) &&
    typeof rawRival === 'number' &&
    Number.isFinite(rawRival)
  ) {
    return {
      humanCount: Math.max(0, Math.round(rawHuman)),
      rivalCount: Math.max(0, Math.round(rawRival)),
    };
  }
  return null;
}

function resolveWarStandingNames(showdown: BroadcastShowdownState): {
  humanName: string;
  rivalName: string;
} {
  const standings = showdown.standings ?? [];
  const humanStanding =
    standings.find((s) => /^you$/i.test(String(s?.name ?? '').trim())) ?? standings[0];
  const rivalStanding =
    standings.find((s) => s !== humanStanding) ?? standings[1];
  return {
    humanName: String(humanStanding?.name ?? '').trim() || 'You',
    rivalName: String(rivalStanding?.name ?? '').trim() || 'Rival',
  };
}

function formatStandingScoreDisplay(value: number, isCurrencyGame = false): string {
  if (!Number.isFinite(value)) return isCurrencyGame ? '$0' : '0';
  if (isCurrencyGame) {
    const sign = value < 0 ? '-' : '';
    const abs = Math.abs(value);
    const formatted = Number.isInteger(abs)
      ? Math.round(abs).toLocaleString('en-US')
      : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${sign}$${formatted}`;
  }
  if (Number.isInteger(value)) return String(value);
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const BC_BOLT_ICON_SVG =
  '<svg class="bc-icon-bolt" viewBox="0 0 12 14" width="11" height="13" aria-hidden="true" focusable="false"><path d="M7.2 0.8L1.6 7.8h3.7L4.4 13.2 10.4 6.2H6.7L7.2 0.8z" fill="currentColor"/></svg>';

const BC_FLAME_ICON_SVG =
  '<svg class="bc-icon-flame" viewBox="0 0 12 14" width="11" height="12" aria-hidden="true" focusable="false"><path d="M6.4 0.6L9.8 5.2L8.6 6.4L10.6 9.4L6.2 13.4L1.8 9.2L3.6 5.6L4.9 6.6L6.4 0.6Z" fill="currentColor"/></svg>';

const BC_FROST_ICON_SVG =
  '<svg class="bc-icon-frost" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false"><path d="M6 0.6V11.4M0.6 6H11.4M2.2 2.2L9.8 9.8M9.8 2.2L2.2 9.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/></svg>';

function renderShowdownMarkup(
  showdown: BroadcastShowdownState | null,
  oddsMode: BroadcastOddsMode,
): string {
  if (!showdown || !showdown.active) return '';

  const tp = showdown.turningPoint;
  const safeConfessions = Array.isArray(showdown.bluffConfessions) ? showdown.bluffConfessions : [];
  const safeReplaySteps = Array.isArray(showdown.replaySteps) ? showdown.replaySteps : [];
  const hasXRay = Boolean(
    tp ||
      safeConfessions.length > 0 ||
      safeReplaySteps.length > 0 ||
      (showdown.revealedHands && showdown.revealedHands.length > 0) ||
      showdown.ginBreakdown ||
      showdown.pokerBreakdown ||
      showdown.blackjackBreakdown,
  );
  const xrayPanelHtml =
    showdown.xrayOpen && hasXRay ? renderXRayDrawerMarkup(showdown, oddsMode) : '';

  const isLowScoreWins =
    showdown.gameId === 'hearts' ||
    showdown.gameId === 'old_maid' ||
    /hearts|old maid/i.test(showdown.scoreSummary ?? '');

  const activeStepForStandings =
    showdown.xrayOpen && showdown.gameId === 'classic_war' && safeReplaySteps.length > 0
      ? safeReplaySteps[
          Math.max(0, Math.min(safeReplaySteps.length - 1, showdown.selectedReplayIndex ?? 0))
        ]
      : null;
  const liveWarStandingsCounts =
    showdown.xrayOpen && showdown.gameId === 'classic_war'
      ? extractWarSnapshotDeckCounts(activeStepForStandings?.tableSnapshot)
      : null;

  const isCurrencyGame =
    showdown.gameId === 'poker_holdem' ||
    showdown.gameId === 'blackjack' ||
    Boolean(
      showdown.standings?.some((st) => /[+-]?\s*\$/.test(st.deltaText ?? '')) ||
        /\$\d/.test(showdown.winnerLabel ?? '') ||
        /\$\d/.test(showdown.scoreSummary ?? ''),
    );
  const mainDockWinningCardsRaw = (() => {
    if (showdown.xrayOpen || showdown.suppressRedundantCardPills) return null;
    if (showdown.pokerBreakdown?.winningCards && showdown.pokerBreakdown.winningCards.length > 0) {
      return {
        label: showdown.pokerBreakdown.winningHandRank || 'Winning Hand',
        cards: [...showdown.pokerBreakdown.winningCards].slice(0, 5),
      };
    }
    const winnerHand = showdown.revealedHands?.find(
      (rh) => rh.isWinner && !rh.mucked && Array.isArray(rh.cards) && rh.cards.length > 0,
    );
    if (winnerHand) {
      return {
        label: winnerHand.handRankLabel || `${winnerHand.seatName || 'Winner'}'s Hand`,
        cards: [...(winnerHand.cards ?? [])].slice(0, 5),
      };
    }
    if (
      showdown.blackjackBreakdown?.dealerCards &&
      showdown.blackjackBreakdown.dealerCards.length > 0
    ) {
      const rawDealer = String(showdown.blackjackBreakdown.dealerTotalText ?? '').trim();
      return {
        label: /^dealer\b/i.test(rawDealer) ? rawDealer : `Dealer ${rawDealer}`,
        cards: [...showdown.blackjackBreakdown.dealerCards].slice(0, 6),
      };
    }
    return null;
  })();
  const showdownHeaderNorm = `${showdown.winnerLabel ?? ''} ${showdown.scoreSummary ?? ''}`.toLowerCase();
  const mainDockWinningCards = mainDockWinningCardsRaw
    ? {
        ...mainDockWinningCardsRaw,
        label:
          showdown.gameId === 'poker_holdem' &&
          mainDockWinningCardsRaw.label &&
          showdownHeaderNorm.includes(
            mainDockWinningCardsRaw.label.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase(),
          )
            ? 'BEST 5'
            : mainDockWinningCardsRaw.label,
      }
    : null;
  const mainDockWinningCardsHtml = mainDockWinningCards
    ? `
      <div class="bc-showdown__cards" data-testid="bc-showdown-winning-cards" data-four-color="${showdown.fourColorSuits ? 'true' : 'false'}">
        <span class="bc-showdown__cards-label">${tintRedSuitGlyphsHtml(mainDockWinningCards.label)}</span>
        <span class="bc-showdown__cards-row">${mainDockWinningCards.cards
          .map((c) => renderMiniPlayingCardHtml(c, true))
          .join('')}</span>
      </div>
    `
    : '';
  const hasLongPortraitStanding = Boolean(
    isCurrencyGame &&
      showdown.standings &&
      showdown.standings.length >= 2 &&
      showdown.standings.some((st) => {
        const nameLen = String(st.name ?? '').trim().length;
        const compactScore =
          Number.isInteger(st.score) && Math.abs(st.score) >= 10_000
            ? formatUsdResponsiveCompact(st.score)
            : formatStandingScoreDisplay(st.score, true);
        const rawDeltaStr = (st.deltaText ?? '').trim();
        const deltaMatch = rawDeltaStr.match(/^([+-])\s*\$([\d,]+)$/);
        const deltaNum = deltaMatch ? Number(deltaMatch[2].replace(/,/g, '')) : 0;
        const compactDelta =
          deltaMatch && Number.isFinite(deltaNum) && deltaNum >= 10_000
            ? `${deltaMatch[1]}${formatUsdResponsiveCompact(deltaNum)}`
            : rawDeltaStr;
        const totalCompactChars =
          (st.isWinner ? 2 : 0) + nameLen + compactScore.length + compactDelta.length;
        return nameLen >= 9 || totalCompactChars >= 22;
      }),
  );
  const standingsHtml =
    showdown.standings && showdown.standings.length > 0
      ? `
        <div class="bc-showdown__standings" data-testid="bc-showdown-standings" data-standings-layout="${hasLongPortraitStanding ? 'stacked' : 'inline'}">
          ${showdown.standings
            .map((st, idx) => {
              const safeStandingName = String(st?.name ?? '').trim() || (idx === 0 ? 'You' : 'Rival');
              const isHumanRow =
                idx === 0 || /^you$/i.test(safeStandingName);
              const liveCount = liveWarStandingsCounts
                ? isHumanRow
                  ? liveWarStandingsCounts.humanCount
                  : liveWarStandingsCounts.rivalCount
                : null;
              const displayScoreNum = liveCount !== null ? liveCount : st.score;
              const isCurrencyScore = isCurrencyGame && liveCount === null;
              const displayScore = formatStandingScoreDisplay(displayScoreNum, isCurrencyScore);
              // Critic C8 #8c & Auditor `[S11R2-A-03]`: Render `54 pts` / `0 pts` cleanly ONCE on Crazy Eights standings
              // (strip `'· 1 hand'`, `'0 hands'`, `'0 pts'`, and duplicate `'+54 pts'` matching total score!).
              const isC8PtsStanding = showdown.gameId === 'crazy_eights' && liveCount === null && !isCurrencyScore;
              const displayScoreFinal =
                isC8PtsStanding && !/\bpts?\b/i.test(displayScore) ? `${displayScore} pts` : displayScore;
              const displayScoreHtml =
                isCurrencyScore && Number.isInteger(displayScoreNum) && Math.abs(displayScoreNum) >= 10_000
                  ? renderUsdResponsiveHtml(displayScoreNum)
                  : esc(displayScoreFinal);
              const rawDeltaCandidate =
                liveCount !== null ? `${liveCount} cards` : (st.deltaText ?? '').trim();
              let rawDelta = rawDeltaCandidate;
              if (isC8PtsStanding) {
                const strippedHands = rawDeltaCandidate
                  .replace(/(?:\s*[·•]\s*)?\b\d+\s+hands?\b/gi, '')
                  .replace(/^\s*[·•]\s*|\s*[·•]\s*$/g, '')
                  .trim();
                const strippedNorm = strippedHands.replace(/^\+/, '').trim().toLowerCase();
                const isRedundantC8Delta =
                  !strippedHands ||
                  /^\+?0(?:\s*pts?)?$/i.test(strippedHands) ||
                  strippedNorm === displayScoreFinal.toLowerCase() ||
                  strippedNorm === displayScore.toLowerCase();
                rawDelta = isRedundantC8Delta
                  ? ''
                  : strippedHands.replace(/\s*pts?\b/i, '').trim();
              }
              const displayDeltaHtml =
                isCurrencyScore && rawDelta ? renderUsdDeltaResponsiveHtml(rawDelta) : esc(rawDelta);
              const escapedScorePrefix = displayScore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const scorePrefixRe = new RegExp(`^${escapedScorePrefix}\\s+(?:books?|sets?|cards?|pairs?|pts?)\\b`, 'i');
              const deltaDuplicatesScore = Boolean(rawDelta && scorePrefixRe.test(rawDelta));
              if (deltaDuplicatesScore) {
                return `
                  <span class="bc-standing-chip ${st.isWinner ? 'is-winner' : ''}" data-standing-index="${idx}" data-standing-human="${isHumanRow ? '1' : '0'}">
                    <span class="bc-standing-chip__name">${st.isWinner ? '★ ' : ''}${esc(st.name)}</span>
                    <span class="bc-standing-chip__sep" aria-hidden="true">•</span>
                    <span class="bc-standing-chip__score">${esc(rawDelta)}</span>
                  </span>
                `;
              }
              let deltaToneCls = '';
              if (rawDelta && isLowScoreWins) {
                const posMatch = rawDelta.match(/\+(\d+)/);
                const posVal = posMatch ? Number(posMatch[1]) : 0;
                if (posVal > 0 || /\b(?:caught|old maid|busted|lost|stuck)\b/i.test(rawDelta)) {
                  deltaToneCls = 'is-penalty';
                } else if (/(?:^|\()(?:\+?0\b|-\d+|clean|safe)/i.test(rawDelta)) {
                  deltaToneCls = 'is-clean';
                }
              } else if (
                rawDelta &&
                (/^\s*-\s*\$?\d/.test(rawDelta) || /\b(?:caught|old maid|busted|lost)\b/i.test(rawDelta))
              ) {
                deltaToneCls = 'is-penalty';
              } else if (rawDelta && /^\s*\+\s*\$/.test(rawDelta)) {
                deltaToneCls = 'is-clean';
              }
              return `
                <span class="bc-standing-chip ${st.isWinner ? 'is-winner' : ''}" data-standing-index="${idx}" data-standing-human="${isHumanRow ? '1' : '0'}">
                  <span class="bc-standing-chip__name">${st.isWinner ? '★ ' : ''}${esc(st.name)}</span>
                  <span class="bc-standing-chip__score">${displayScoreHtml}</span>
                  ${rawDelta ? `<span class="bc-standing-chip__delta ${deltaToneCls}">${displayDeltaHtml}</span>` : ''}
                </span>
              `;
            })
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
            .map((t) => `<span class="bc-trophy-badge">★ ${esc(formatTrophyDisplayTitle(t))}</span>`)
            .join('')}
        </div>
      `
      : '';

  const primaryLabel = showdown.isMatchOver ? 'New Match' : 'Deal Next Hand';
  const primaryAction = showdown.isMatchOver ? 'rematch' : 'deal-next';
  const primaryEnabled = showdown.isMatchOver ? true : showdown.canDealNextHand;
  const crownLabel = showdown.isMatchOver ? 'FINAL SHOWDOWN' : 'SHOWDOWN';
  const nbspUnits = (text: string): string =>
    text.replace(/(\d)\s+(pts?|cards?|books?|sets?|pairs?)\b/gi, '$1\u00A0$2');
  const sanitizedScoreSummary = (() => {
    const raw = (showdown.scoreSummary ?? '')
      .trim()
      .replace(/\bYou\s+leads\b/g, 'You lead')
      .replace(/\bYou\s+claims\b/g, 'You claim')
      .replace(/\bYou\s+wins\b/g, 'You win')
      .replace(/^(.+?)\s+beats\s+\1$/i, '$1 wins on kicker');
    const hasHeartsStandingsGrid = Boolean(
      showdown.gameId === 'hearts' && showdown.standings && showdown.standings.length >= 2,
    );
    const isStaleTurnPrompt =
      !raw ||
      /^(?:tap\b|click\b|your turn|it'?s your turn|pick\b|ask a rival|draw\b|select\b|choose\b|play\b|flip\b|discard\b|lead\b|pass\b|drag\b|\d+\s+cards?\s+dealt\b)/i.test(
        raw,
      ) ||
      /\bfirst option on\b/i.test(raw);
    if (hasHeartsStandingsGrid) {
      const looksLikePerSeatScoreDump =
        /\bpts?\b/i.test(raw) || /\([+-]?\d+\)/.test(raw) || /•/.test(raw) || /:\s*-?\d+/.test(raw);
      if (isStaleTurnPrompt || looksLikePerSeatScoreDump) {
        const handMatch = raw.match(/\bHand\s+\d+\b/i);
        return showdown.isMatchOver
          ? ''
          : handMatch
            ? `${handMatch[0]} settled`
            : '';
      }
      return nbspUnits(raw);
    }
    if (isStaleTurnPrompt) {
      const winner = showdown.standings?.find((s) => s.isWinner) ?? showdown.standings?.[0];
      const winnerSafeName = String(winner?.name ?? '').trim() || 'Winner';
      const leadVerb = winner && /^you$/i.test(winnerSafeName) ? 'lead' : 'leads';
      const winnerScoreSummary =
        winner && showdown.gameId === 'crazy_eights' && typeof winner.score === 'number'
          ? `${winner.score} pts`
          : winner?.deltaText || winner?.score;
      return winner
        ? nbspUnits(`${winnerSafeName} ${leadVerb} (${winnerScoreSummary})`)
        : showdown.isMatchOver
          ? 'Match complete'
          : 'Hand complete';
    }
    return nbspUnits(raw);
  })();

  const heroStanding = showdown.standings?.find((st) => /^you$/i.test(String(st?.name ?? '').trim()));
  const anyStandingWinner = Boolean(showdown.standings?.some((st) => st.isWinner));
  const safeWinnerLabel = String(showdown.winnerLabel ?? '').trim();
  const earlyCareerDeltaNum =
    typeof showdown.lastHandCareerDelta === 'number' && Number.isFinite(showdown.lastHandCareerDelta)
      ? Math.round(showdown.lastHandCareerDelta * 100) / 100
      : null;
  const heroStandingDeltaStr = String(heroStanding?.deltaText ?? '').trim();
  const bjDeltaStr = String(showdown.blackjackBreakdown?.netDeltaText ?? '').trim();
  // Stage 14 `[BUG-TESTER-53 P0]`: A negative Hero net delta (`-$485` in a side-pot / main-pot split) MUST NEVER classify as `PUSH`!
  const heroHasExplicitNetLoss =
    (earlyCareerDeltaNum !== null && earlyCareerDeltaNum < 0) ||
    heroStandingDeltaStr.startsWith('-') ||
    bjDeltaStr.startsWith('-');
  const heroHasExplicitNetWin =
    (earlyCareerDeltaNum !== null && earlyCareerDeltaNum > 0) ||
    heroStandingDeltaStr.startsWith('+') ||
    bjDeltaStr.startsWith('+');
  const isPushOutcome =
    !heroHasExplicitNetLoss &&
    !heroHasExplicitNetWin &&
    (/\b(?:push|tie|tied|split\s+pot|draw)\b/i.test(safeWinnerLabel) ||
      Boolean(showdown.pokerBreakdown?.isSplitPot) ||
      bjDeltaStr === '$0');
  const heroWonState: 'true' | 'false' | 'neutral' = heroHasExplicitNetLoss
    ? 'false'
    : isPushOutcome
      ? 'neutral'
      : heroHasExplicitNetWin ||
          heroStanding?.isWinner ||
          /^(?:you\s+(?:win|won|took|sweep|swept|claim|gin|undercut|escaped|avoided)|blackjack\s+3:2|gin!\s*you|victory)/i.test(
            safeWinnerLabel,
          )
        ? 'true'
        : anyStandingWinner ||
            /\b(?:wins?|dealer|busted|caught|lost|defeat)\b/i.test(safeWinnerLabel)
          ? 'false'
          : 'neutral';
  const outcomeTone: 'win' | 'loss' | 'push' =
    heroWonState === 'true' ? 'win' : heroWonState === 'false' ? 'loss' : 'push';
  const outcomePillLabel =
    outcomeTone === 'win'
      ? showdown.isMatchOver
        ? 'MATCH VICTORY'
        : 'YOU WIN'
      : outcomeTone === 'loss'
        ? showdown.isMatchOver
          ? 'MATCH COMPLETE'
          : 'RIVAL WINS'
        : 'PUSH';

  const resultBeat = showdown.xrayOpen ? 'result_strip' : (showdown.resultStageBeat ?? 'result_strip');
  const rawPayoutLabel = String(showdown.payoutLabel ?? '').trim();
  const payoutLabelClean =
    /^folded$/i.test(rawPayoutLabel) && outcomeTone === 'loss' ? 'YOU FOLDED' : rawPayoutLabel;
  const fmtUsdPrecise = (val: number): string => {
    const abs = Math.round(Math.abs(val) * 100) / 100;
    const hasCents = Math.abs(abs - Math.round(abs)) >= 0.005;
    return `$${abs.toLocaleString('en-US', hasCents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)}`;
  };
  const careerDeltaNum =
    typeof showdown.lastHandCareerDelta === 'number' && Number.isFinite(showdown.lastHandCareerDelta)
      ? Math.round(showdown.lastHandCareerDelta * 100) / 100
      : null;
  const careerBankrollNum =
    typeof showdown.careerBankrollAfter === 'number' && Number.isFinite(showdown.careerBankrollAfter)
      ? Math.round(showdown.careerBankrollAfter * 100) / 100
      : null;
  const rawCareerTierClean = String(showdown.careerTierLabel ?? '').trim();
  const isTellHunterShowdown = Boolean(
    showdown.gameId === 'old_maid' &&
      (showdown.oldMaidMode === 'tell_hunter' ||
        /tell[-\s]*hunter/i.test(
          `${rawCareerTierClean} ${payoutLabelClean} ${sanitizedScoreSummary ?? ''} ${showdown.scoreSummary ?? ''} ${showdown.matchHighlight ?? ''}`,
        )),
  );
  // Stage 12 + Stage 13 Chunk 1 `[S13-BACK-04]`: Replace generic venue rank strings (`MORNING KITCHEN REGULAR`)
  // on Old Maid Showdown with accurate mode badge `TELL-HUNTER CLUB` or `CLASSIC OLD MAID`!
  const careerTierClean =
    showdown.gameId === 'old_maid' && isTellHunterShowdown
      ? 'TELL-HUNTER CLUB'
      : showdown.gameId === 'old_maid' &&
          rawCareerTierClean &&
          /\b(?:morning\s+kitchen|park\s+bench|pullman|aquarium|velvet|conservatory)\b/i.test(rawCareerTierClean) &&
          !/old\s+maid|tell[-\s]*hunter/i.test(rawCareerTierClean)
        ? 'CLASSIC OLD MAID'
        : rawCareerTierClean;
  const matchHighlightClean = String(showdown.matchHighlight ?? '').trim();
  const rawCareerDeltaText =
    careerDeltaNum !== null && careerDeltaNum !== 0
      ? `${careerDeltaNum > 0 ? '+' : '-'}${fmtUsdPrecise(careerDeltaNum)}`
      : '';
  const careerDeltaText =
    rawCareerDeltaText && payoutLabelClean.includes(rawCareerDeltaText) ? '' : rawCareerDeltaText;
  const careerBankrollText =
    careerBankrollNum !== null && (careerBankrollNum > 0 || Boolean(showdown.isMatchOver))
      ? `CLUB ${fmtUsdPrecise(careerBankrollNum)}`
      : '';
  const hasCareerRow = Boolean(payoutLabelClean || careerDeltaText || careerBankrollText || careerTierClean);
  const careerRowHtml = hasCareerRow
    ? `
      <div class="bc-showdown__career-row" data-testid="bc-showdown-career-pill">
        ${payoutLabelClean ? `<span class="bc-showdown__payout-tag">${esc(payoutLabelClean)}</span>` : ''}
        ${careerDeltaText ? `<span class="bc-showdown__career-delta ${careerDeltaNum! > 0 ? 'is-gain' : 'is-loss'}">${esc(careerDeltaText)}</span>` : ''}
        ${careerBankrollText ? `<span class="bc-showdown__career-bank">${esc(careerBankrollText)}</span>` : ''}
        ${careerTierClean ? `<span class="bc-showdown__career-tier">${esc(careerTierClean.toUpperCase())}</span>` : ''}
      </div>
    `
    : '';
  // Stage 13 `[BUG-TESTER-11.2]`: Clarify Hold'em uncontested pot Showdown summary (`You took $45 pot (+$35 net)`)
  // whenever gross pot collected exceeds Hero's net profit after subtracting Hero's own committed blind/bet!
  const clarifiedScoreSummary = (() => {
    if (!sanitizedScoreSummary) return sanitizedScoreSummary;
    if (
      showdown.gameId === 'poker_holdem' &&
      outcomeTone === 'win' &&
      careerDeltaNum !== null &&
      careerDeltaNum > 0 &&
      !/\bnet\b/i.test(sanitizedScoreSummary)
    ) {
      const potM = sanitizedScoreSummary.match(/\b(?:took|won|scooped|claimed)\s+\$([\d,]+)(?:\s+pot)?\b/i);
      if (potM) {
        const grossPot = Number(potM[1].replace(/,/g, ''));
        if (Number.isFinite(grossPot) && grossPot > Math.round(careerDeltaNum)) {
          return `${sanitizedScoreSummary} (+${fmtUsdPrecise(careerDeltaNum)} net)`;
        }
      }
    }
    return sanitizedScoreSummary;
  })();
  const matchHighlightNorm = matchHighlightClean.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
  const matchHighlightDeduped =
    matchHighlightClean &&
    (
      (clarifiedScoreSummary && clarifiedScoreSummary.toLowerCase().includes(matchHighlightNorm)) ||
      (safeWinnerLabel && safeWinnerLabel.toLowerCase().includes(matchHighlightNorm))
    )
      ? ''
      : matchHighlightClean;
  const matchHighlightHtml = matchHighlightDeduped
    ? `<div class="bc-showdown__highlight" data-testid="bc-showdown-highlight">${esc(matchHighlightDeduped)}</div>`
    : '';
  const bountyClean = String(showdown.bountyLabel ?? '').trim();
  const bountyHtml = bountyClean
    ? `<div class="bc-showdown__bounty" data-testid="bc-showdown-bounty">${esc(bountyClean.toUpperCase())}</div>`
    : '';
  const hotStreakMult =
    typeof showdown.hotStreakMultiplier === 'number' && Number.isFinite(showdown.hotStreakMultiplier)
      ? showdown.hotStreakMultiplier
      : 1;
  const hotStreakBadgeHtml =
    hotStreakMult > 1
      ? `<span class="bc-showdown__streak" data-testid="bc-showdown-streak">${BC_FLAME_ICON_SVG}<span>${hotStreakMult}× HOT STREAK</span></span>`
      : '';
  // Stage 10 Extension [Producer / Critic Anti-AI-Slop]: Strip green finance/crypto-chart
  // `LIVE MOMENTUM SPARKLINE` from default Showdown panels — warm walnut & brass sports-desk verdict only!
  const showdownSparklineHtml = '';
  const tabledOwnerEntries =
    showdown.gameId === 'poker_holdem' && Array.isArray(showdown.revealedHands)
      ? showdown.revealedHands.filter((h) => h && !h.mucked && Array.isArray(h.cards) && h.cards.length > 0)
      : [];
  const tabledOwnersHtml =
    tabledOwnerEntries.length > 0
      ? `<div class="bc-showdown__tabled-owners" data-testid="bc-showdown-tabled-owners">${tabledOwnerEntries
          .slice(0, 4)
          .map(
            (h) =>
              `<span class="bc-showdown__owner-chip${h.isWinner ? ' is-winner' : ''}"><span class="bc-showdown__owner-name">${esc(String(h.seatName || h.seatId || 'Player').trim().toUpperCase())}:</span><span class="bc-showdown__owner-cards">${renderInlineCardChipsHtml(h.cards.slice(0, 2).join(' '))}</span></span>`,
          )
          .join('')}</div>`
      : '';
  const tapeReadClean = String(showdown.tapeBreakdownLine ?? '').trim();
  const tapeReadHtml = tapeReadClean
    ? `<div class="bc-showdown__tape-read" data-testid="bc-showdown-tape-read">${renderInlineCardChipsHtml(tapeReadClean)}</div>`
    : '';
  const hasSlowMoReplay =
    safeReplaySteps.length >= 2 &&
    showdown.gameId !== 'hearts' &&
    showdown.gameId !== 'crazy_eights';
  const effectiveResultBeat =
    showdown.gameId === 'hearts' || showdown.gameId === 'crazy_eights'
      ? 'result_strip'
      : resultBeat;
  const beatSkipHintHtml =
    effectiveResultBeat === 'proof_on_felt' || effectiveResultBeat === 'payout_reaction'
      ? `<button type="button" class="bc-showdown__beat-skip" data-action="advance-result-strip" data-testid="bc-showdown-beat-skip"><span class="bc-showdown__beat-dots" aria-hidden="true"><i class="is-on"></i><i class="${effectiveResultBeat === 'payout_reaction' ? 'is-on' : ''}"></i><i></i></span><span>${effectiveResultBeat === 'proof_on_felt' ? 'PROOF ON FELT · TAP FOR SUMMARY ▸' : 'PAYOUT & REACTION · TAP FOR FULL SUMMARY ▸'}</span></button>`
      : '';
  const showSecondaryMatchButtons = Boolean(
    showdown.showMatchActions &&
      (showdown.isMatchOver ||
        (showdown.gameId !== 'hearts' && showdown.gameId !== 'crazy_eights')),
  );
  const normalizedWinnerHeadline = normalizeBroadcastWinnerLabel(showdown.winnerLabel);
  const celebPlan = showdown.victoryCelebration ?? null;
  const celebTier = celebPlan?.tier ?? '';
  const celebrationFlairHtml =
    celebPlan && (celebPlan.tier === 'club_match_ovation' || celebPlan.tier === 'grand_marathon_spectacle')
      ? `<div class="bc-celebration-flair bc-celebration-flair--${esc(celebPlan.tier)}" data-testid="bc-celebration-flair" data-style="${esc(celebPlan.styleId)}"><svg class="bc-celebration-flair__crest" viewBox="0 0 18 14" width="16" height="12" aria-hidden="true"><polygon points="9,1 12,5 17,3 15,11 3,11 1,3 6,5" fill="currentColor"/><rect x="3" y="12" width="12" height="1.5" fill="currentColor"/></svg><span class="bc-celebration-flair__kicker">${esc(celebPlan.bannerKicker)}</span>${
          celebPlan.marathonEnduranceBonusDollars > 0
            ? `<span class="bc-celebration-flair__bonus" data-testid="bc-celebration-endurance-bonus">+${fmtUsdPrecise(celebPlan.marathonEnduranceBonusDollars)} ENDURANCE BONUS</span>`
            : ''
        }</div>`
      : '';

  return `
    <section
      class="bc-showdown bc-showdown--${outcomeTone} ${showdown.xrayOpen ? 'is-xray-open' : ''}${celebTier ? ` bc-showdown--celeb-${esc(celebTier)}` : ''}"
      data-testid="bc-showdown-bar"
      data-game="${esc(showdown.gameId ?? '')}"
      data-match-over="${showdown.isMatchOver ? 'true' : 'false'}"
      data-hero-won="${heroWonState}"
      data-outcome-tone="${outcomeTone}"
      data-result-beat="${esc(effectiveResultBeat)}"
      ${celebTier ? `data-celebration-tier="${esc(celebTier)}"` : ''}
      aria-label="Hand Showdown"
    >
      ${xrayPanelHtml}
      ${bountyHtml}
      <div class="bc-showdown__dock">
        ${celebrationFlairHtml}
        <div class="bc-showdown__crown" aria-hidden="true">
          <span class="bc-showdown__crown-rule"></span>
          <span class="bc-showdown__crown-suits bc-showdown__crown-suits--left">♠ <em>♥</em></span>
          <span class="bc-showdown__crown-title">${crownLabel}</span>
          <span class="bc-showdown__crown-suits bc-showdown__crown-suits--right"><em>♦</em> ♣</span>
          <span class="bc-showdown__crown-rule"></span>
        </div>
        ${beatSkipHintHtml}
        <div class="bc-showdown__body">
          <div class="bc-showdown__verdict">
            <div class="bc-showdown__headline-row">
              <span class="bc-showdown__verdict-pill bc-showdown__verdict-pill--${outcomeTone}" data-testid="bc-showdown-outcome-pill">${outcomePillLabel}</span>
              <span class="bc-showdown__winner" data-testid="bc-showdown-winner">${esc(normalizedWinnerHeadline)}</span>
              ${hotStreakBadgeHtml}
              ${clarifiedScoreSummary ? `<span class="bc-showdown__score">${esc(clarifiedScoreSummary)}</span>` : ''}
            </div>
            ${careerRowHtml}
            ${showdownSparklineHtml}
            ${tabledOwnersHtml}
            ${tapeReadHtml}
            ${matchHighlightHtml}
            ${mainDockWinningCardsHtml}
            ${standingsHtml}
            ${trophyHtml}
          </div>
          <div class="bc-showdown__actions${!showdown.showMatchActions && (hasXRay || hasSlowMoReplay) ? ' bc-showdown__actions--pair' : ''}">
          ${
            hasSlowMoReplay
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--slowmo"
                  data-testid="bc-slowmo-replay-btn"
                  data-action="slowmo-replay"
                  aria-label="Play Slow-Mo X-Ray Replay"
                >↺ Replay</button>`
              : ''
          }
          ${
            hasXRay
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--xray ${showdown.xrayOpen ? 'is-active' : ''}"
                  data-testid="bc-xray-toggle-btn"
                  data-action="toggle-xray"
                  aria-expanded="${showdown.xrayOpen ? 'true' : 'false'}"
                >${BC_BOLT_ICON_SVG}<span>X-RAY</span></button>`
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
            showSecondaryMatchButtons && !showdown.isMatchOver
              ? `<button
                  type="button"
                  class="bc-blade bc-blade--ghost"
                  data-testid="bc-rematch-btn"
                  data-action="rematch"
                >New Match</button>`
              : ''
          }
          ${
            showSecondaryMatchButtons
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
      </div>
    </section>
  `;
}

function renderWinProbSparklineSvg(
  showdown: BroadcastShowdownState,
  curIdx: number,
  isPositiveSwing: boolean,
): string {
  const steps = Array.isArray(showdown.replaySteps) ? showdown.replaySteps : [];
  const tp = showdown.turningPoint;
  const points: number[] =
    steps.length >= 2
      ? steps.map((s) => Math.max(4, Math.min(96, Math.round(s.winPct))))
      : tp
        ? [
            Math.max(4, Math.min(96, Math.round(tp.beforeWinPct))),
            Math.max(4, Math.min(96, Math.round(tp.afterWinPct))),
          ]
        : [];
  if (points.length < 2) return '';

  const W = 220;
  const H = 26;
  const padX = 6;
  const padY = 4;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const coords = points.map((p, i) => {
    const x = Number((padX + (i / (points.length - 1)) * innerW).toFixed(1));
    const y = Number((padY + ((100 - p) / 100) * innerH).toFixed(1));
    return { x, y, p };
  });

  const polylinePts = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPts = `${coords[0].x},${H - padY} ${polylinePts} ${coords[coords.length - 1].x},${H - padY}`;
  const pivotIdx =
    steps.length >= 2
      ? Math.max(
          0,
          steps.findIndex((s) => Boolean(s.isTurningPoint)),
        )
      : points.length - 1;
  const pivotCoord = coords[Math.min(coords.length - 1, Math.max(0, pivotIdx))];
  const playIdx = steps.length >= 2 ? Math.min(coords.length - 1, Math.max(0, curIdx)) : coords.length - 1;
  const playCoord = coords[playIdx];
  const toneCls = isPositiveSwing ? 'is-positive' : 'is-negative';

  return `
    <div class="bc-xray__sparkline ${toneCls}" data-testid="bc-xray-sparkline" aria-hidden="true">
      <svg class="bc-xray__spark-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <line class="bc-xray__spark-mid" x1="${padX}" y1="${(H / 2).toFixed(1)}" x2="${W - padX}" y2="${(H / 2).toFixed(1)}" />
        <polygon class="bc-xray__spark-area" points="${areaPts}" />
        <polyline class="bc-xray__spark-line" points="${polylinePts}" />
        <polygon
          class="bc-xray__spark-pivot"
          data-role="spark-pivot"
          points="${pivotCoord.x},${(pivotCoord.y - 3.6).toFixed(1)} ${(pivotCoord.x + 3.6).toFixed(1)},${pivotCoord.y} ${pivotCoord.x},${(pivotCoord.y + 3.6).toFixed(1)} ${(pivotCoord.x - 3.6).toFixed(1)},${pivotCoord.y}"
        />
        <rect
          class="bc-xray__spark-playhead"
          data-role="spark-playhead"
          x="${(playCoord.x - 3.0).toFixed(1)}"
          y="${(playCoord.y - 3.0).toFixed(1)}"
          width="6.0"
          height="6.0"
          rx="1"
        />
      </svg>
    </div>
  `;
}

function renderXRayDrawerMarkup(
  showdown: BroadcastShowdownState,
  oddsMode: BroadcastOddsMode,
  activeTab: 'play' | 'hands' = 'play',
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

  const steps = Array.isArray(showdown.replaySteps) ? showdown.replaySteps : [];
  const total = steps.length;
  const curIdx = total > 0 ? Math.max(0, Math.min(total - 1, showdown.selectedReplayIndex ?? 0)) : 0;
  const curStep = total > 0 ? steps[curIdx] : null;
  const pct = total > 1 ? Math.round((curIdx / (total - 1)) * 100) : 100;

  // Stage 12 `[S12-OM-08]`: Permanently retire banned red/green crypto sparkline charts from X-Ray drawer across ALL 8 games.
  void renderWinProbSparklineSvg;
  const sparklineHtml = '';

  const swingHtml = tp
    ? `
      <div class="bc-xray__swing" data-testid="bc-xray-swing">
        <div class="bc-xray__swing-head">
          <span class="bc-xray__kicker">${BC_BOLT_ICON_SVG}<span>PIVOT T${tp.turnNumber}</span>${analystTag}</span>
          <span class="bc-xray__prob ${deltaToneClass}" data-testid="bc-xray-prob">
            ${beforePct}% → ${afterPct}% <em>(${deltaSign})</em>
          </span>
        </div>
        ${sparklineHtml}
        <div class="bc-xray__bar" aria-hidden="true">
          <span class="bc-xray__bar-before" style="width:${beforePct}%"></span>
          <span class="bc-xray__bar-after ${deltaToneClass}" style="width:${afterPct}%"></span>
        </div>
        <p class="bc-xray__summary">${esc(tp.summary)}</p>
      </div>
    `
    : '';

  const safeBluffConfessions = Array.isArray(showdown.bluffConfessions) ? showdown.bluffConfessions : [];
  const confessionsHtml =
    safeBluffConfessions.length > 0
      ? `
        <div class="bc-xray__confessions" data-testid="bc-xray-confessions">
          ${safeBluffConfessions
            .slice(0, 2)
            .map((c) => {
              const avatarAttrs = resolveMascotAvatarImgAttrs(c.mascotId);
              const tag = c.wasBluff ? 'BLUFF CONFESSED' : 'HONEST TELL';
              const tagCls = c.wasBluff ? 'is-bluff' : 'is-honest';
              return `
                <div class="bc-confession">
                  <img class="bc-confession__avatar" ${avatarAttrs} alt="${esc(c.speakerName)}" width="24" height="24" decoding="sync" fetchpriority="high"/>
                  <span class="bc-confession__tag ${tagCls}">${tag}</span>
                  <span class="bc-confession__text">${esc(c.caption)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const dossierNoteObj =
    showdown.dossierUnlockNote
      ? typeof showdown.dossierUnlockNote === 'string'
        ? { note: showdown.dossierUnlockNote }
        : showdown.dossierUnlockNote
      : null;
  const dossierNoteText = String(dossierNoteObj?.note ?? '').trim();
  const dossierHtml =
    dossierNoteText.length > 0
      ? `
        <div class="bc-xray__dossier" data-testid="bc-xray-dossier">
          <span class="bc-xray__dossier-tag">RIVAL READ</span>
          <span class="bc-xray__dossier-text">${esc(dossierNoteText)}</span>
        </div>
      `
      : '';
  const stepHasHands = Boolean(curStep?.revealedHands && curStep.revealedHands.length > 0);
  const activeHands = stepHasHands ? curStep!.revealedHands! : showdown.revealedHands ?? [];
  const handsTurnBadge =
    stepHasHands && curStep
      ? curIdx === total - 1
        ? `Final Hands • Turn ${curStep.turnNumber}`
        : `Rewind • Turn ${curStep.turnNumber}`
      : undefined;

  const allowDeadwood = !showdown.gameId || showdown.gameId === 'gin_rummy';
  const revealedHandsHtml =
    !showdown.suppressRedundantCardPills && activeHands.length > 0
      ? `
        <div
          class="bc-xray__hands"
          data-testid="bc-xray-hands"
          data-four-color="${showdown.fourColorSuits ? 'true' : 'false'}"
          data-step-turn="${curStep ? curStep.turnNumber : 0}"
        >
          ${renderRevealedHandsRowsHtml(activeHands, handsTurnBadge, allowDeadwood)}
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

  const pokerWinningCardsHtml =
    showdown.pokerBreakdown?.winningCards && showdown.pokerBreakdown.winningCards.length > 0
      ? `<span class="bc-xray__poker-cards" data-testid="bc-xray-poker-cards">${showdown.pokerBreakdown.winningCards.slice(0, 5).map(renderShowdownCardBadge).join('')}</span>`
      : '';
  const pokerHasInlinePot = Boolean(
    showdown.pokerBreakdown &&
      !pokerWinningCardsHtml &&
      showdown.pokerBreakdown.pots &&
      showdown.pokerBreakdown.pots.length > 0,
  );
  const pokerHtml = showdown.pokerBreakdown
    ? `
      <div class="bc-xray__poker${pokerHasInlinePot ? ' has-inline-pot' : ''}" data-testid="bc-xray-poker">
        <div class="bc-xray__poker-head">
          <span class="bc-xray__poker-rank" data-testid="bc-xray-poker-rank">${tintRedSuitGlyphsHtml(showdown.pokerBreakdown.winningHandRank)}</span>
          ${pokerWinningCardsHtml}
          ${showdown.pokerBreakdown.isSplitPot ? '<span class="bc-xray__poker-split" data-testid="bc-xray-poker-split">SPLIT POT</span>' : ''}
        </div>
        ${pokerHasInlinePot ? '<span class="bc-xray__poker-sep" aria-hidden="true">·</span>' : ''}
        ${
          showdown.pokerBreakdown.pots && showdown.pokerBreakdown.pots.length > 0
            ? `<div class="bc-xray__poker-pots" data-testid="bc-xray-poker-pots">
                ${showdown.pokerBreakdown.pots
                  .slice(0, 4)
                  .map(
                    (pot) =>
                      `<span class="bc-xray__poker-pot" data-testid="bc-xray-poker-pot"><strong>${esc(pot.label)}</strong> ${renderUsdResponsiveHtml(pot.amount)}${pot.winnerNames.length > 0 ? ` · ${esc(pot.winnerNames.join(' & '))}` : ''}</span>`,
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `
    : '';

  const bjDealerCardsHtml =
    showdown.blackjackBreakdown?.dealerCards && showdown.blackjackBreakdown.dealerCards.length > 0
      ? `<span class="bc-xray__bj-dealer-cards" data-testid="bc-xray-bj-dealer-cards">${showdown.blackjackBreakdown.dealerCards.slice(0, 7).map(renderShowdownCardBadge).join('')}</span>`
      : '';
  const bjDealerRaw = String(showdown.blackjackBreakdown?.dealerTotalText ?? '').trim();
  const bjDealerLabel = showdown.blackjackBreakdown
    ? /^dealer\b/i.test(bjDealerRaw)
      ? bjDealerRaw
      : `Dealer ${bjDealerRaw}`
    : '';
  const blackjackHtml = showdown.blackjackBreakdown
    ? `
      <div class="bc-xray__blackjack" data-testid="bc-xray-blackjack">
        <div class="bc-xray__bj-head">
          <span class="bc-xray__bj-dealer-group">
            <span class="bc-xray__bj-dealer" data-testid="bc-xray-bj-dealer">${esc(bjDealerLabel)}</span>
            ${bjDealerCardsHtml}
          </span>
          ${
            showdown.blackjackBreakdown.netDeltaText
              ? `<span class="bc-xray__bj-net ${String(showdown.blackjackBreakdown.netDeltaText).startsWith('+') ? 'is-win' : String(showdown.blackjackBreakdown.netDeltaText).startsWith('-') ? 'is-lose' : 'is-push'}" data-testid="bc-xray-bj-net">${esc(showdown.blackjackBreakdown.netDeltaText)}</span>`
              : ''
          }
        </div>
        <div class="bc-xray__bj-hands" data-testid="bc-xray-bj-hands">
          ${(Array.isArray(showdown.blackjackBreakdown.hands) ? showdown.blackjackBreakdown.hands : [])
            .slice(0, 4)
            .map((h) => {
              // Authentic casino rule guard: a split-hand 21 pays 1:1 (`WIN`), never 3:2 Natural `BLACKJACK`!
              const isMultiSplit = (showdown.blackjackBreakdown?.hands?.length ?? 0) > 1;
              const resolvedOutcome = isMultiSplit && h.outcome === 'blackjack' ? 'win' : h.outcome;
              const safePayout = String(h.payoutText ?? '');
              const resolvedPayoutText =
                isMultiSplit && h.outcome === 'blackjack'
                  ? safePayout.replace(/\bBLACKJACK\b/gi, 'WIN')
                  : safePayout;
              return `
                <div class="bc-xray__bj-hand bc-xray__bj-hand--${esc(resolvedOutcome)}" data-testid="bc-xray-bj-hand" data-outcome="${esc(resolvedOutcome)}">
                  <span class="bc-xray__bj-label">${esc(h.handLabel)}${h.wasDoubled ? ' 2×' : ''}</span>
                  <span class="bc-xray__bj-total">${esc(h.totalText)}</span>
                  <span class="bc-xray__bj-payout">${esc(resolvedPayoutText)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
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
              <span class="bc-riffle__caption" data-testid="bc-riffle-caption">T${curStep.turnNumber} • ${esc(humanizeReplayStepLabel(curStep.label))}</span>
              <span class="bc-riffle__winpct" data-role="riffle-winpct">${Math.round(curStep.winPct)}% Win</span>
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

  const warCounts =
    showdown.gameId === 'classic_war'
      ? extractWarSnapshotDeckCounts(curStep?.tableSnapshot)
      : null;
  const warNames = warCounts ? resolveWarStandingNames(showdown) : null;
  const warCountsHtml =
    warCounts && warNames
      ? `
        <div
          class="bc-xray__war-counts"
          data-testid="bc-xray-war-counts"
          data-human-count="${warCounts.humanCount}"
          data-rival-count="${warCounts.rivalCount}"
        >
          <span class="bc-xray__war-chip bc-xray__war-chip--human" data-testid="bc-xray-war-human-count">${esc(warNames.humanName)} · ${warCounts.humanCount} cards</span>
          <span class="bc-xray__war-sep" aria-hidden="true">vs</span>
          <span class="bc-xray__war-chip bc-xray__war-chip--rival" data-testid="bc-xray-war-rival-count">${esc(warNames.rivalName)} · ${warCounts.rivalCount} cards</span>
        </div>
      `
      : '';

  const hasPrimaryPane = Boolean(
    swingHtml || ginHtml || pokerHtml || blackjackHtml || warCountsHtml || confessionsHtml || (!revealedHandsHtml && dossierHtml),
  );
  const hasHandsPane = Boolean(revealedHandsHtml);
  const placeDossierInRightCol = Boolean(dossierHtml) && Boolean(hasHandsPane || swingHtml || pokerHtml || blackjackHtml || ginHtml);
  const balanceConfessionsToRight = !hasHandsPane && Boolean(confessionsHtml) && Boolean(swingHtml || pokerHtml || blackjackHtml || ginHtml);
  const resolvedTab: 'play' | 'hands' =
    hasPrimaryPane && hasHandsPane ? activeTab : hasHandsPane ? 'hands' : 'play';

  const isCurrencyShowdown = showdown.gameId === 'poker_holdem' || showdown.gameId === 'blackjack';
  const topStandingsCompact = (showdown.standings ?? [])
    .slice(0, 2)
    .map(
      (s) =>
        `${s.isWinner ? '★ ' : ''}${s.name} ${formatStandingScoreDisplay(s.score, isCurrencyShowdown)}${s.deltaText ? ` (${s.deltaText})` : ''}`,
    )
    .join(' · ');

  const tabsHtml =
    hasPrimaryPane && hasHandsPane
      ? `
        <div class="bc-xray__tabs" data-testid="bc-xray-tabs" role="tablist" aria-label="X-Ray breakdown view">
          <button
            type="button"
            role="tab"
            class="bc-xray__tab ${resolvedTab === 'play' ? 'is-active' : ''}"
            data-testid="bc-xray-tab-play"
            data-action="xray-tab"
            data-tab="play"
            aria-selected="${resolvedTab === 'play' ? 'true' : 'false'}"
          >${BC_BOLT_ICON_SVG}<span>Key Play</span></button>
          <button
            type="button"
            role="tab"
            class="bc-xray__tab ${resolvedTab === 'hands' ? 'is-active' : ''}"
            data-testid="bc-xray-tab-hands"
            data-action="xray-tab"
            data-tab="hands"
            aria-selected="${resolvedTab === 'hands' ? 'true' : 'false'}"
          >♠ Hands</button>
        </div>
      `
      : '';

  const headerStripHtml = `
    <div class="bc-xray__broadcast-bar" data-testid="bc-xray-verdict-bar">
      <div class="bc-xray__verdict-mini">
        <span class="bc-xray__verdict-title">${esc(normalizeBroadcastWinnerLabel(showdown.winnerLabel))}</span>
        ${topStandingsCompact ? `<span class="bc-xray__verdict-scores">${esc(topStandingsCompact)}</span>` : ''}
      </div>
      ${tabsHtml}
    </div>
  `;

  const secondaryColInner = `${revealedHandsHtml}${balanceConfessionsToRight ? confessionsHtml : ''}${placeDossierInRightCol ? dossierHtml : ''}${scrubHtml}`;
  const hasSecondaryCol = secondaryColInner.trim().length > 0;

  return `
    <div
      class="bc-xray ${hasPrimaryPane && hasHandsPane ? 'has-tabs' : ''}"
      data-testid="bc-xray-overlay"
      data-four-color="${showdown.fourColorSuits ? 'true' : 'false'}"
      data-xray-tab="${resolvedTab}"
    >
      ${headerStripHtml}
      <div class="bc-xray__columns${hasSecondaryCol ? '' : ' is-single-col'}">
        <div class="bc-xray__analysis bc-xray__col-primary" data-xray-pane="play">
          ${pokerHtml}
          ${blackjackHtml}
          ${swingHtml}
          ${ginHtml}
          ${warCountsHtml}
          ${balanceConfessionsToRight ? '' : confessionsHtml}
          ${placeDossierInRightCol ? '' : dossierHtml}
        </div>
        ${hasSecondaryCol ? `<div class="bc-xray__col-secondary" data-xray-pane="hands">${secondaryColInner}</div>` : ''}
      </div>
    </div>
  `;
}

function renderHeartsBrokenPulseMarkup(state: BroadcastChromeState): string {
  if (!state.heartsBrokenPulseActive || state.showdown?.active) return '';
  const seq = state.heartsBrokenPulseSeq ?? 1;
  return `
    <div
      class="bc-hearts-broken-flash"
      data-testid="bc-hearts-broken-flash"
      data-pulse-seq="${seq}"
      aria-hidden="true"
    >
      <span class="bc-hearts-broken-flash__ring"></span>
    </div>
  `;
}

function renderOpticalPulseMarkup(
  pulse: BroadcastOpticalPulseState | null | undefined,
  suppressForShowdown: boolean,
): string {
  if (!pulse || suppressForShowdown) return '';
  if (pulse.kind === 'hearts_dread') return '';
  const suitCls = pulse.suitAccent ? ` bc-optical-pulse--suit-${esc(pulse.suitAccent)}` : '';
  const pulseInt = Math.max(0.24, Math.min(1, Number.isFinite(pulse.intensity01) ? pulse.intensity01 : 0.78)).toFixed(2);
  return `
    <div
      class="bc-optical-pulse bc-optical-pulse--${esc(pulse.kind)} bc-optical-pulse--tier-${pulse.escalationTier}${suitCls}"
      data-testid="bc-optical-pulse"
      data-pulse-kind="${esc(pulse.kind)}"
      data-pulse-seq="${pulse.seq}"
      data-escalation-tier="${pulse.escalationTier}"
      data-pulse-intensity="${pulseInt}"
      style="--bc-pulse-intensity:${pulseInt};"
      ${pulse.suitAccent ? `data-suit-accent="${esc(pulse.suitAccent)}"` : ''}
      aria-hidden="true"
    >
      <span class="bc-optical-pulse__ring"></span>
    </div>
  `;
}

function renderHeatAuraMarkup(
  heat: DecisionBeatCameraSpec | null | undefined,
  suppress: boolean,
): string {
  if (!heat || suppress || heat.heatAuraKind === 'none' || heat.heatIntensity01 <= 0) {
    return '';
  }
  const op = Math.max(0.2, Math.min(0.95, heat.heatIntensity01)).toFixed(2);
  return `
    <div
      class="bc-heat-aura bc-heat-aura--${esc(heat.heatAuraKind)} bc-heat-aura--tier-${heat.escalationTier}"
      data-testid="bc-heat-aura"
      data-heat-kind="${esc(heat.heatAuraKind)}"
      data-escalation-tier="${heat.escalationTier}"
      style="--bc-heat-opacity:${op};"
      aria-hidden="true"
    ></div>
  `;
}

function hasRichNorthStarSplitTelemetry(split: BroadcastSplitScreenState | null | undefined): boolean {
  if (!split?.active) return false;
  return Boolean(
    typeof split.primaryWinPct === 'number' ||
      typeof split.secondaryWinPct === 'number' ||
      split.primaryName ||
      split.subHeadline ||
      split.primaryBluffIndexLabel ||
      (split.boardCards && split.boardCards.length > 0) ||
      (split.spectatorXRayCards && split.spectatorXRayCards.length > 0),
  );
}

function hasVisibleAllInEquity(state: BroadcastChromeState): boolean {
  const eq = state.allInEquity;
  if (state.splitScreen?.active && typeof state.splitScreen.primaryWinPct === 'number') {
    return false;
  }
  return Boolean(
    eq &&
      eq.isFaceUpRunout === true &&
      Array.isArray(eq.rows) &&
      eq.rows.length >= 2 &&
      state.oddsMode !== 'pure_felt' &&
      !state.showdown?.active &&
      !state.tableCam.active,
  );
}

function renderAllInEquityMarkup(state: BroadcastChromeState): string {
  if (!hasVisibleAllInEquity(state)) return '';
  const eq: BroadcastAllInEquityState = state.allInEquity!;
  const a = eq.rows[0];
  const b = eq.rows[1];
  const tiePct = Math.max(0, Math.min(100, Math.round(eq.tiePct ?? 0)));
  const totalRaw = a.equityPct + b.equityPct + tiePct;
  const heroPct =
    totalRaw > 0 ? Math.max(0, Math.min(100, Math.round((a.equityPct / totalRaw) * 100))) : 50;
  const tieNorm =
    totalRaw > 0 ? Math.max(0, Math.min(100 - heroPct, Math.round((tiePct / totalRaw) * 100))) : 0;
  const rivalPct = Math.max(0, 100 - heroPct - tieNorm);
  const splitMounted = Boolean(state.splitScreen?.active);
  const tone = eq.dramaTone ?? 'dominant';
  const outsHtml = eq.outsCallout
    ? (() => {
        const rawOuts = eq.outsCallout.trim();
        const alreadyPrefixed = /^(?:your|danger)\s+outs\b/i.test(rawOuts);
        const strippedBody = rawOuts.replace(/^outs\s*[:•·-]\s*/i, '').trim();
        const prefixHtml =
          !alreadyPrefixed && eq.outsOwnerRole === 'hero'
            ? `<span class="bc-equity-strip__outs-tag bc-equity-strip__outs-tag--hero" data-testid="bc-allin-outs-role">YOUR OUTS:</span>`
            : !alreadyPrefixed && eq.outsOwnerRole === 'rival'
              ? `<span class="bc-equity-strip__outs-tag bc-equity-strip__outs-tag--danger" data-testid="bc-allin-outs-role">DANGER OUTS${eq.outsOwnerName ? ` (${esc(eq.outsOwnerName)})` : ''}:</span>`
              : '';
        return `<span class="bc-equity-strip__outs-wrap">${prefixHtml}<span class="bc-equity-strip__outs" data-testid="bc-allin-outs">${tintRedSuitGlyphsHtml(prefixHtml ? strippedBody : rawOuts)}</span></span>`;
      })()
    : `<span class="bc-equity-strip__outs" data-testid="bc-allin-outs">${esc(eq.street.toUpperCase())}</span>`;
  const multiTail = eq.rows.length > 2 ? ` +${eq.rows.length - 2}` : '';
  const revealedRivalOwners = eq.rows.filter(
    (r) =>
      r.seatId !== 'human' &&
      r.compass !== 'south' &&
      !/^you$/i.test(r.name.trim()) &&
      Array.isArray(r.cards) &&
      r.cards.length >= 2,
  );
  const ownersRowHtml =
    revealedRivalOwners.length > 0
      ? `<div class="bc-equity-strip__owners" data-testid="bc-allin-owners">${revealedRivalOwners
          .slice(0, 3)
          .map(
            (r) =>
              `<span class="bc-allin-owner-pill"><span class="bc-allin-owner-pill__name">${esc(r.name.trim().toUpperCase())}:</span><span class="bc-allin-owner-pill__cards">${renderInlineCardChipsHtml(r.cards!.slice(0, 2).join(' '))}</span></span>`,
          )
          .join('')}</div>`
      : '';

  return `
    <aside
      class="bc-equity-strip bc-equity-strip--${esc(tone)}${splitMounted ? ' is-split-mounted' : ''}${eq.leaderFlipped ? ' is-lead-flip' : ''}"
      data-testid="bc-allin-equity"
      data-street="${esc(eq.street)}"
      data-drama-tone="${esc(tone)}"
      data-outs-role="${esc(eq.outsOwnerRole ?? 'neutral')}"
      data-pulse-seq="${eq.pulseSeq ?? 1}"
      role="status"
      aria-live="polite"
    >
      <div class="bc-equity-strip__head">
        <span class="bc-equity-strip__hero" data-testid="bc-allin-hero">${esc(a.name)} <strong>${a.equityPct}%</strong></span>
        ${outsHtml}
        <span class="bc-equity-strip__rival" data-testid="bc-allin-rival"><strong>${b.equityPct}%</strong> ${esc(b.name)}${esc(multiTail)}</span>
      </div>
      <div
        class="bc-equity-strip__bar"
        style="--eq-hero:${heroPct}%;--eq-tie:${tieNorm}%;--eq-rival:${rivalPct}%;"
        aria-hidden="true"
      >
        <span class="bc-equity-strip__fill bc-equity-strip__fill--hero"></span>
        ${tieNorm > 0 ? '<span class="bc-equity-strip__fill bc-equity-strip__fill--tie"></span>' : ''}
        <span class="bc-equity-strip__fill bc-equity-strip__fill--rival"></span>
        <span class="bc-equity-strip__pivot" style="left:${heroPct}%;"></span>
      </div>
      ${ownersRowHtml}
    </aside>
  `;
}

function renderStareDownVignetteMarkup(
  stareDown: BroadcastStareDownState | null | undefined,
  suppress: boolean,
): string {
  if (!stareDown?.active || suppress) return '';
  return `
    <div
      class="bc-staredown-vignette"
      data-testid="bc-staredown-vignette"
      data-target-seat="${esc(stareDown.targetSeatId)}"
      aria-hidden="true"
    ></div>
  `;
}

function renderTableCueMarkup(
  cue: BroadcastTableCueState | null | undefined,
  splitSweatCue: string | null | undefined,
  suppress: boolean,
): string {
  if (suppress) return '';
  const activeKind = cue?.kind ?? (splitSweatCue ? 'river_sweat' : null);
  if (activeKind === 'blackjack_double_peel') return '';
  const label = cue?.label ?? splitSweatCue ?? '';
  if (!activeKind || !label.trim()) return '';
  return `
    <div
      class="bc-table-cue bc-table-cue--${esc(activeKind)}"
      data-testid="bc-table-cue"
      data-cue-kind="${esc(activeKind)}"
      role="status"
      aria-live="polite"
    >
      <span class="bc-table-cue__label">${esc(label.trim())}</span>
    </div>
  `;
}

function renderSplitContenderCardHtml(params: {
  side: 'primary' | 'secondary';
  name: string;
  subtitle?: string | null;
  cards?: readonly string[];
  winPct?: number | null;
  isLeader?: boolean;
  stackLabel?: string | null;
  handLabel?: string | null;
  bpm?: number | null;
  bluffLabel?: string | null;
  badgeText?: string | null;
  badgeTone?: 'garnet' | 'xray' | 'gold';
}): string {
  const {
    side,
    name,
    subtitle,
    cards,
    winPct,
    isLeader,
    stackLabel,
    handLabel,
    bpm,
    bluffLabel,
    badgeText,
    badgeTone = 'garnet',
  } = params;
  const pctHtml =
    typeof winPct === 'number' && Number.isFinite(winPct)
      ? `<div class="bc-split-card__prob ${isLeader ? 'is-lead' : 'is-trail'}" data-testid="bc-split-${side}-winpct">
          <span class="bc-split-card__prob-label">WIN</span>
          <span class="bc-split-card__prob-val">${Math.max(0, Math.min(100, Math.round(winPct)))}%</span>
        </div>`
      : '';
  const cardsHtml =
    cards && cards.length > 0
      ? `<div class="bc-split-card__cards">${cards.slice(0, 4).map((c) => renderMiniPlayingCardHtml(c, false)).join('')}</div>`
      : '';
  const bpmVal = typeof bpm === 'number' && Number.isFinite(bpm) ? Math.round(bpm) : null;
  // Stage 12 `[S12-OM-02]`: Permanently purge banned ECG sparkline polyline from split-screen cards!
  const bpmHtml =
    bpmVal !== null
      ? `<span class="bc-split-card__bpm${bpmVal >= 112 ? ' is-high' : ''}" data-testid="bc-split-${side}-bpm">♥ ${bpmVal} BPM</span>`
      : '';
  const bluffHtml = bluffLabel
    ? `<span class="bc-split-card__bluff" data-testid="bc-split-${side}-bluff">${esc(bluffLabel)}</span>`
    : '';
  const metaTail = [bluffHtml, bpmHtml].filter(Boolean).join('');
  const normVerb = (s: string | null | undefined): string =>
    String(s ?? '')
      .trim()
      .toUpperCase()
      .replace(/(?:ED|D|S)$/, '')
      .replace(/E$/, '');
  const badgeVerbNorm = normVerb(badgeText);
  const stackVerbNorm = normVerb(stackLabel);
  const dedupedStackLabel =
    stackLabel && badgeVerbNorm && stackVerbNorm === badgeVerbNorm ? null : stackLabel;
  return `
    <article
      class="bc-split-card bc-split-card--${side}${isLeader ? ' is-leader' : ''}"
      data-testid="bc-split-card-${side}"
    >
      ${
        badgeText
          ? `<span class="bc-split-card__badge bc-split-card__badge--${badgeTone}">${esc(badgeText)}</span>`
          : ''
      }
      <div class="bc-split-card__top">
        <div class="bc-split-card__id">
          <span class="bc-split-card__name">${esc(name)}</span>
          ${subtitle ? `<span class="bc-split-card__sub">${esc(subtitle)}</span>` : ''}
        </div>
        ${pctHtml}
      </div>
      ${
        cardsHtml || dedupedStackLabel || handLabel
          ? `<div class="bc-split-card__mid">
              ${cardsHtml}
              <div class="bc-split-card__details">
                ${dedupedStackLabel ? `<span class="bc-split-card__stack">${esc(dedupedStackLabel)}</span>` : ''}
                ${handLabel ? `<span class="bc-split-card__hand">${tintRedSuitGlyphsHtml(handLabel)}</span>` : ''}
              </div>
            </div>`
          : ''
      }
      ${metaTail ? `<div class="bc-split-card__foot">${metaTail}</div>` : ''}
    </article>
  `;
}

function formatBroadcastAskText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\bYOU\s+ASKS\b/g, 'YOU ASK')
    .replace(/\b(10|[2-9])S\b/g, '$1s');
}

function enrichPokerSplitTagWithLiveBet(rawTag: string | null | undefined): string {
  const trimmed = (rawTag ?? '').trim();
  if (!trimmed || trimmed.includes('$') || typeof document === 'undefined') {
    return trimmed;
  }
  const bareMatch = trimmed.match(/^([A-Z0-9 '\-]+?)\s*[•·]\s*(BET|RAISE|CALL|ALL-IN)$/i);
  if (!bareMatch) return trimmed;
  const targetName = bareMatch[1].trim().toLowerCase();
  const verb = bareMatch[2].toUpperCase();
  const nodes = document.querySelectorAll<HTMLElement>(
    '.seat-medallion-anchor, .seat-edge-cue, .poker-wing-rail, [data-seat-id]',
  );
  for (let i = 0; i < nodes.length; i += 1) {
    const txt = (nodes[i].textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!txt || !txt.toLowerCase().includes(targetName)) continue;
    const actionAmt = txt.match(/\b(?:BET|RAISE|CALL|ALL-IN)\s+(\$\d[\d,]*)/i);
    if (actionAmt?.[1]) {
      return `${bareMatch[1].trim()} • ${verb} ${actionAmt[1]}`;
    }
  }
  return trimmed;
}

function renderSplitScreenSeamMarkup(state: BroadcastChromeState): string {
  const split = state.splitScreen;
  const active =
    Boolean(split?.active) &&
    state.cameraViewMode !== 'classic_seated' &&
    !state.showdown?.active &&
    !state.tableCam.active;
  if (!active) return '';
  const mode = split?.mode ?? 'rival_vs_felt';
  const resolvedLayout: 'side_by_side' | 'stacked' | 'diagonal' =
    split?.splitLayout === 'diagonal' && split?.gameId !== 'poker_holdem'
      ? 'diagonal'
      : split?.splitLayout === 'side_by_side' || split?.splitLayout === 'stacked'
        ? split.splitLayout
        : mode === 'rival_vs_felt'
          ? 'stacked'
          : state.orientation === 'portrait'
            ? 'stacked'
            : 'side_by_side';
  const diagCut =
    resolvedLayout === 'diagonal'
      ? (split?.diagonalCutLineNorm ??
          solveDiagonalSplitCutLine(
            state.orientation,
            state.tableCam.viewportWidth,
            state.tableCam.viewportHeight,
            split?.diagonalStyle ?? 'slash_forward',
          ))
      : null;
  const diagMidXPct = diagCut ? ((diagCut.x0 + diagCut.x1) * 50).toFixed(2) : '50.00';
  const diagMidYPct = diagCut ? ((diagCut.y0 + diagCut.y1) * 50).toFixed(2) : '46.00';
  const diagSvgHtml = diagCut
    ? `
      <svg
        class="bc-diag-beam bc-diag-beam--animated"
        data-testid="bc-diagonal-split"
        data-diag-style="${esc(split?.diagonalStyle ?? 'slash_forward')}"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bc-diag-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#9e7429" />
            <stop offset="32%" stop-color="#f7dc8d" />
            <stop offset="50%" stop-color="#fff4cc" />
            <stop offset="68%" stop-color="#dfad49" />
            <stop offset="100%" stop-color="#8b621c" />
          </linearGradient>
        </defs>
        <line
          class="bc-diag-beam__casing"
          x1="${(diagCut.x0 * 100).toFixed(2)}"
          y1="${(diagCut.y0 * 100).toFixed(2)}"
          x2="${(diagCut.x1 * 100).toFixed(2)}"
          y2="${(diagCut.y1 * 100).toFixed(2)}"
          stroke="rgba(8, 9, 14, 0.94)"
          stroke-width="8"
          vector-effect="non-scaling-stroke"
        />
        <line
          class="bc-diag-beam__brass"
          x1="${(diagCut.x0 * 100).toFixed(2)}"
          y1="${(diagCut.y0 * 100).toFixed(2)}"
          x2="${(diagCut.x1 * 100).toFixed(2)}"
          y2="${(diagCut.y1 * 100).toFixed(2)}"
          stroke="url(#bc-diag-gold-grad)"
          stroke-width="3.6"
          vector-effect="non-scaling-stroke"
        />
        <line
          class="bc-diag-beam__specular"
          x1="${(diagCut.x0 * 100).toFixed(2)}"
          y1="${(diagCut.y0 * 100).toFixed(2)}"
          x2="${(diagCut.x1 * 100).toFixed(2)}"
          y2="${(diagCut.y1 * 100).toFixed(2)}"
          stroke="rgba(255, 250, 232, 0.88)"
          stroke-width="1.1"
          vector-effect="non-scaling-stroke"
        />
      </svg>
    `
    : '';
  const diagStyleAttr = diagCut
    ? ` style="--bc-diag-mx:${diagMidXPct}%;--bc-diag-my:${diagMidYPct}%;"`
    : '';
  const isRich = hasRichNorthStarSplitTelemetry(split);
  const equityOwnsSeam = hasVisibleAllInEquity(state);
  const chyronOwnsHeadline = Boolean(state.chyron && isChyronAllowedForOddsMode(state.chyron, state.oddsMode));
  const rawLiveDiagStmt =
    resolvedLayout === 'diagonal' && state.actionStatement?.active ? state.actionStatement : null;
  const isStaleTablemateOverBjDealer = Boolean(
    rawLiveDiagStmt &&
      split?.reason === 'blackjack_dealer_reveal' &&
      !/dealer|^north$/i.test(String(rawLiveDiagStmt.actorSeatId ?? '').trim()) &&
      !/\bdealer\b/i.test(String(rawLiveDiagStmt.headline || rawLiveDiagStmt.text || '')),
  );
  const liveDiagStmt = isStaleTablemateOverBjDealer ? null : rawLiveDiagStmt;
  const liveDiagPrimary = liveDiagStmt
    ? String(liveDiagStmt.headline || liveDiagStmt.text || '').trim()
    : '';
  const liveDiagResponse =
    liveDiagStmt && liveDiagStmt.phase === 'response'
      ? String(liveDiagStmt.responseHeadline || liveDiagStmt.responseText || '').trim()
      : '';

  if (isRich && split) {
    const headline =
      split.reason === 'old_maid_final_two'
        ? '50/50 · FINAL DRAW'
        : (split.headline?.trim() || 'ALL-IN').toUpperCase();
    const subHeadline = (split.subHeadline?.trim() || 'HEAD-TO-HEAD SHOWDOWN').toUpperCase();
    const networkLabel =
      split.networkLabel?.trim().replace(/\bOMTV\b/g, 'OLD MAID').replace(/\bCPC\s*TV\b/gi, 'THE CLASSICS') ||
      (split.gameId === 'old_maid' ? 'OLD MAID' : split.gameId === 'classic_war' ? 'CLASSIC WAR' : 'THE CLASSICS');
    const subAlreadyHasPot = /\bPOT\s+\$[\d,]+/i.test(subHeadline);
    const livePotSegment = split.potLabel && !subAlreadyHasPot ? split.potLabel : '';
    const liveHeaderHtml =
      !chyronOwnsHeadline &&
      !split.dismissible &&
      resolvedLayout !== 'diagonal' &&
      split.gameId !== 'poker_holdem' &&
      (livePotSegment || networkLabel)
        ? `
          <div class="bc-split-live-bar" data-testid="bc-split-live-header">
            <span class="bc-live-dot" aria-hidden="true"></span>
            <span class="bc-split-live-bar__live">LIVE</span>
            ${livePotSegment ? `<span class="bc-split-live-bar__sep" aria-hidden="true">·</span><span class="bc-split-live-bar__pot">${esc(livePotSegment)}</span>` : ''}
            <span class="bc-split-live-bar__sep bc-split-live-bar__sep--net" aria-hidden="true">·</span>
            <span class="bc-split-live-bar__net">${esc(networkLabel)}</span>
          </div>
        `
        : '';

    const normCrest = (s: string | null | undefined): string =>
      String(s ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const crestHasLiveStmt = Boolean(liveDiagPrimary);
    const crestTitleText = crestHasLiveStmt ? liveDiagResponse || liveDiagPrimary : headline;
    const rawCrestSubText = crestHasLiveStmt
      ? liveDiagResponse
        ? liveDiagPrimary
        : headline
      : subHeadline;
    const crestSubText =
      rawCrestSubText && normCrest(rawCrestSubText) !== normCrest(crestTitleText)
        ? rawCrestSubText
        : '';
    const crestTitleHtml = crestHasLiveStmt
      ? `<span class="bc-split-seam__crest-title bc-split-seam__crest-title--live" data-testid="bc-diagonal-action-text">${tintRedSuitGlyphsHtml(crestTitleText)}</span>`
      : `<span class="bc-split-seam__crest-title">${esc(headline)}</span>`;
    const crestHtml = `
      <div class="bc-split-seam__crest${crestHasLiveStmt ? ' bc-split-seam__crest--live-stmt' : ''}" data-testid="bc-split-seam-emblem"${crestHasLiveStmt ? ' data-live-statement="true"' : ''}>
        <span class="bc-split-seam__crest-bars bc-split-seam__crest-bars--l" aria-hidden="true"></span>
        <span class="bc-split-seam__crest-body">
          ${crestTitleHtml}
          ${crestSubText ? `<span class="bc-split-seam__crest-sub">${tintRedSuitGlyphsHtml(crestSubText)}</span>` : ''}
        </span>
        <span class="bc-split-seam__crest-bars bc-split-seam__crest-bars--r" aria-hidden="true"></span>
      </div>
    `;

    const pWin = typeof split.primaryWinPct === 'number' ? split.primaryWinPct : null;
    const sWin = typeof split.secondaryWinPct === 'number' ? split.secondaryWinPct : null;
    const isTrueAllIn =
      headline.includes('ALL-IN') ||
      split.reason === 'poker_allin_showdown' ||
      split.reason === 'poker_hero_allin_runout';
    const isRaiseDuel =
      split.reason === 'poker_reraise_clash' ||
      split.reason === 'poker_raise_faceoff' ||
      /RAISE|3-BET|BET/i.test(headline);
    const isRiverDuel = split.reason === 'poker_river_sweat' || headline.includes('RIVER');
    const defaultSplitBadge = isTrueAllIn
      ? 'ALL-IN'
      : isRaiseDuel
        ? 'RAISE'
        : isRiverDuel
          ? 'SHOWDOWN'
          : split.reason === 'blackjack_dealer_reveal'
            ? 'DEALER'
            : null;
    const hasLegalXRay = Boolean(split.spectatorXRayCards && split.spectatorXRayCards.length > 0);
    const enrichedPrimaryTag = enrichPokerSplitTagWithLiveBet(split.primaryTag);
    const enrichedSecondaryTag = enrichPokerSplitTagWithLiveBet(split.secondaryTag);
    const primaryIsActualDealer =
      /dealer|^north$/i.test(String(split.primarySeatOrId ?? '').trim()) ||
      /dealer/i.test(String(split.primaryName ?? '').trim());
    const primaryNameAlreadySaysDealer = /\bdealer\b/i.test(String(split.primaryName ?? '').trim());
    const primaryBadgeText = hasLegalXRay
      ? 'X-RAY'
      : resolvedLayout === 'diagonal'
        ? split.reason === 'blackjack_dealer_reveal' && primaryIsActualDealer && !primaryNameAlreadySaysDealer
          ? 'DEALER'
          : null
        : defaultSplitBadge &&
            (defaultSplitBadge !== 'DEALER' || primaryIsActualDealer) &&
            !primaryNameAlreadySaysDealer &&
            defaultSplitBadge.toUpperCase() !== String(split.primaryName ?? '').trim().toUpperCase()
          ? defaultSplitBadge
          : split.reason === 'blackjack_dealer_reveal' && primaryIsActualDealer && !primaryNameAlreadySaysDealer
            ? 'PEEK'
            : null;
    const secondaryBadgeText =
      resolvedLayout === 'diagonal'
        ? null
        : mode === 'rival_vs_rival' &&
            defaultSplitBadge &&
            defaultSplitBadge !== 'DEALER' &&
            defaultSplitBadge.toUpperCase() !== String(split.secondaryName ?? '').trim().toUpperCase()
          ? defaultSplitBadge
          : null;
    let resolvedPrimarySubtitle = split.primarySubtitle;
    let resolvedSecondarySubtitle = split.secondarySubtitle;
    if (mode === 'rival_vs_rival' && split.primaryName && split.secondaryName && split.headline) {
      const hlUpper = split.headline.trim().toUpperCase();
      const pNameUpper = split.primaryName.trim().toUpperCase();
      const sNameUpper = split.secondaryName.trim().toUpperCase();
      const headlineNamesSecondaryOnly =
        sNameUpper.length >= 2 &&
        hlUpper.includes(sNameUpper) &&
        (!pNameUpper || !hlUpper.includes(pNameUpper));
      const pSubStr = String(resolvedPrimarySubtitle ?? '').trim();
      const sSubStr = String(resolvedSecondarySubtitle ?? '').trim();
      if (
        headlineNamesSecondaryOnly &&
        pSubStr &&
        !sSubStr &&
        /\b(BET|RAISE|ALL-IN|CALL|CHECK|FOLD|RE-RAISE)\b/i.test(pSubStr)
      ) {
        resolvedSecondarySubtitle = pSubStr;
        resolvedPrimarySubtitle = null;
      }
    }
    const primaryCardHtml = split.primaryName
      ? renderSplitContenderCardHtml({
          side: 'primary',
          name: split.primaryName,
          subtitle: resolvedPrimarySubtitle,
          cards: hasLegalXRay ? split.spectatorXRayCards : split.primaryCards,
          winPct: pWin,
          isLeader: pWin !== null && (sWin === null || pWin >= sWin),
          stackLabel: split.primaryStackLabel,
          handLabel: split.primaryHandLabel,
          bpm: split.primaryBpm,
          bluffLabel: split.primaryBluffIndexLabel,
          badgeText: primaryBadgeText,
          badgeTone: hasLegalXRay ? 'xray' : 'garnet',
        })
      : enrichedPrimaryTag
        ? `<div class="bc-split-seam__tag bc-split-seam__tag--primary" data-testid="bc-split-primary-tag">${tintRedSuitGlyphsHtml(enrichedPrimaryTag)}</div>`
        : '';
    const secondaryCardHtml = split.secondaryName
      ? renderSplitContenderCardHtml({
          side: 'secondary',
          name: split.secondaryName,
          subtitle: resolvedSecondarySubtitle,
          cards: split.secondaryCards,
          winPct: sWin,
          isLeader: sWin !== null && (pWin === null || sWin > pWin),
          stackLabel: split.secondaryStackLabel,
          handLabel: split.secondaryHandLabel,
          bpm: split.secondaryBpm,
          bluffLabel: split.secondaryBluffIndexLabel,
          badgeText: secondaryBadgeText,
          badgeTone: 'garnet',
        })
      : enrichedSecondaryTag
        ? `<div class="bc-split-seam__tag bc-split-seam__tag--secondary" data-testid="bc-split-secondary-tag">${tintRedSuitGlyphsHtml(enrichedSecondaryTag)}</div>`
        : '';

    const boardHtml =
      split.boardCards && split.boardCards.length > 0
        ? `
          <div class="bc-split-board" data-testid="bc-split-board">
            <span class="bc-split-board__label">BOARD</span>
            <span class="bc-split-board__cards">${split.boardCards
              .slice(0, 5)
              .map((c) => renderMiniPlayingCardHtml(c, true))
              .join('')}</span>
            ${split.cardsToComeLabel ? `<span class="bc-split-board__next">${esc(split.cardsToComeLabel)}</span>` : ''}
          </div>
        `
        : '';

    const tickerLine = split.neededOutsSummary?.trim() || split.equityLabel?.trim() || '';
    const rawLeader = split.chipLeaderLabel?.trim() || '';
    const formattedLeader = rawLeader
      ? /^chip\s+leader\b/i.test(rawLeader)
        ? rawLeader
        : `CHIP LEADER: ${rawLeader}`
      : '';
    const pokerStreetPipsHtml =
      split.gameId === 'poker_holdem' && state.pokerStreet
        ? (() => {
            const streets: Array<{ id: string; label: string }> = [
              { id: 'preflop', label: 'PRE' },
              { id: 'flop', label: 'FLOP' },
              { id: 'turn', label: 'TURN' },
              { id: 'river', label: 'RIVER' },
            ];
            const activeIdx = streets.findIndex((s) => s.id === state.pokerStreet);
            return `<div class="bc-street-pips" data-testid="bc-poker-street-pips">${streets
              .map(
                (s, i) =>
                  `<span class="bc-street-pip${i === activeIdx ? ' is-current' : i < activeIdx || state.pokerStreet === 'showdown' ? ' is-done' : ''}">${s.label}</span>`,
              )
              .join('<span class="bc-street-pip__sep" aria-hidden="true">•</span>')}</div>`;
          })()
        : '';
    const formattedTickerLineHtml = (() => {
      if (!tickerLine) return '';
      const dangerM = tickerLine.match(/^(DANGER\s+OUTS(?:\s*\([^)]+\))?:)\s*(.+)$/i);
      if (dangerM) {
        return `<span class="bc-equity-strip__outs-tag bc-equity-strip__outs-tag--danger">${esc(dangerM[1].toUpperCase())}</span> ${tintRedSuitGlyphsHtml(dangerM[2])}`;
      }
      const heroM = tickerLine.match(/^(YOUR\s+OUTS:)\s*(.+)$/i);
      if (heroM) {
        return `<span class="bc-equity-strip__outs-tag bc-equity-strip__outs-tag--hero">${esc(heroM[1].toUpperCase())}</span> ${tintRedSuitGlyphsHtml(heroM[2])}`;
      }
      return tintRedSuitGlyphsHtml(tickerLine);
    })();
    const splitOwnerPillHtml =
      split.gameId === 'poker_holdem' &&
      isTrueAllIn &&
      split.primaryName &&
      !/^you$/i.test(split.primaryName.trim()) &&
      Array.isArray(split.primaryCards) &&
      split.primaryCards.length >= 2
        ? `<div class="bc-equity-strip__owners" data-testid="bc-split-allin-owners"><span class="bc-allin-owner-pill"><span class="bc-allin-owner-pill__name">${esc(split.primaryName.trim().toUpperCase())}:</span><span class="bc-allin-owner-pill__cards">${renderInlineCardChipsHtml(split.primaryCards.slice(0, 2).join(' '))}</span></span></div>`
        : '';
    const tickerHtml =
      boardHtml || formattedTickerLineHtml || formattedLeader || pokerStreetPipsHtml || splitOwnerPillHtml
        ? `
          <div class="bc-split-ticker" data-testid="bc-split-ticker">
            ${pokerStreetPipsHtml}
            ${boardHtml}
            ${formattedTickerLineHtml ? `<div class="bc-split-ticker__outs">${formattedTickerLineHtml}</div>` : ''}
            ${splitOwnerPillHtml}
            ${formattedLeader ? `<div class="bc-split-ticker__leader">${esc(formattedLeader)}</div>` : ''}
          </div>
        `
        : '';

    const dismissBtnHtml = split.dismissible
      ? `<button type="button" class="bc-split-dismiss" data-action="dismiss-split" data-testid="bc-split-dismiss" aria-label="Skip split-screen">SKIP ▸</button>`
      : '';

    const isBlackjackDealerSplit =
      split.gameId === 'blackjack' ||
      split.reason === 'blackjack_dealer_reveal' ||
      /peek/i.test(String(split.reason ?? ''));
    const isWarClashSplit = split.gameId === 'classic_war' || split.reason === 'war_tie_duel';
    const isPokerHoldemSplit = split.gameId === 'poker_holdem';
    const isOldMaidFinalSplit = split.reason === 'old_maid_final_two' || split.gameId === 'old_maid';
    // Stage 12 `[S12-OM-02]`: Never stack duplicate `50/50 LIVE DUEL` badge directly on top of `FINAL DRAW` crest!
    const diagDuelBadgeHtml =
      resolvedLayout === 'diagonal' &&
      !isBlackjackDealerSplit &&
      !isWarClashSplit &&
      !isPokerHoldemSplit &&
      !isOldMaidFinalSplit
        ? (() => {
            const topRatio =
              typeof pWin === 'number' && typeof sWin === 'number'
                ? `${Math.round(pWin)}/${Math.round(sWin)}`
                : isTrueAllIn
                  ? 'ALL-IN'
                  : 'VS';
            return `<div class="bc-diag-duel-badge" data-testid="bc-diag-duel-badge"><span class="bc-diag-duel-badge__ratio">${esc(topRatio)}</span><span class="bc-diag-duel-badge__sub">LIVE DUEL</span></div>`;
          })()
        : '';

    return `
      <div
        class="bc-split-seam bc-split-seam--${esc(mode)} bc-split-seam--${esc(resolvedLayout)} bc-split-seam--artdeco"
        data-testid="bc-split-screen-seam"
        data-split-mode="${esc(mode)}"
        data-split-layout="${esc(resolvedLayout)}"
        data-split-theme="${esc(split.gameId ?? 'poker_holdem')}"${diagStyleAttr}
        aria-hidden="true"
      >
        ${resolvedLayout === 'diagonal' ? (isWarClashSplit ? '' : diagSvgHtml) : '<span class="bc-split-seam__line bc-split-seam__line--artdeco"></span>'}
        ${diagDuelBadgeHtml}
        ${liveHeaderHtml}
        ${dismissBtnHtml}
        ${crestHtml}
        ${primaryCardHtml}
        ${secondaryCardHtml}
        ${tickerHtml}
      </div>
    `;
  }

  const emblemParts = liveDiagPrimary
    ? [liveDiagResponse || liveDiagPrimary, liveDiagResponse ? liveDiagPrimary : split?.equityLabel?.trim()].filter(Boolean) as string[]
    : ([split?.headline?.trim(), split?.equityLabel?.trim()].filter(Boolean) as string[]);
  const emblemHtml =
    emblemParts.length > 0 && !equityOwnsSeam && (!chyronOwnsHeadline || Boolean(liveDiagPrimary))
      ? `<div class="bc-split-seam__emblem${liveDiagPrimary ? ' bc-split-seam__emblem--live-stmt' : ''}" data-testid="bc-split-seam-emblem"${liveDiagPrimary ? ' data-live-statement="true"' : ''}>${emblemParts
          .map((p, idx) =>
            idx === 0
              ? `<span class="bc-split-seam__headline${liveDiagPrimary ? ' bc-split-seam__crest-title--live' : ''}"${liveDiagPrimary ? ' data-testid="bc-diagonal-action-text"' : ''}>${tintRedSuitGlyphsHtml(p)}</span>`
              : `<span class="bc-split-seam__equity">${tintRedSuitGlyphsHtml(p)}</span>`,
          )
          .join('<span class="bc-split-seam__dot" aria-hidden="true">·</span>')}</div>`
      : '';
  const resolvedPrimaryTag = enrichPokerSplitTagWithLiveBet(split?.primaryTag);
  const resolvedSecondaryTag = enrichPokerSplitTagWithLiveBet(split?.secondaryTag);
  const primaryTagHtml = resolvedPrimaryTag
    ? `<div class="bc-split-seam__tag bc-split-seam__tag--primary" data-testid="bc-split-primary-tag">${tintRedSuitGlyphsHtml(resolvedPrimaryTag)}</div>`
    : '';
  const secondaryTagHtml = resolvedSecondaryTag
    ? `<div class="bc-split-seam__tag bc-split-seam__tag--secondary" data-testid="bc-split-secondary-tag">${tintRedSuitGlyphsHtml(resolvedSecondaryTag)}</div>`
    : '';

  if (split?.reason === 'war_tie_duel' && !emblemHtml && !primaryTagHtml && !secondaryTagHtml && !equityOwnsSeam) {
    return '';
  }

  const dismissLiteHtml = split?.dismissible
    ? `<button type="button" class="bc-split-dismiss" data-action="dismiss-split" data-testid="bc-split-dismiss" aria-label="Skip split-screen">SKIP ▸</button>`
    : '';

  return `
    <div
      class="bc-split-seam bc-split-seam--${esc(mode)} bc-split-seam--${esc(resolvedLayout)}${equityOwnsSeam ? ' has-equity-strip' : ''}"
      data-testid="bc-split-screen-seam"
      data-split-mode="${esc(mode)}"
      data-split-layout="${esc(resolvedLayout)}"${diagStyleAttr}
      aria-hidden="true"
    >
      ${resolvedLayout === 'diagonal' ? diagSvgHtml : '<span class="bc-split-seam__line"></span>'}
      ${dismissLiteHtml}
      ${emblemHtml || (equityOwnsSeam ? '' : '<span class="bc-split-seam__pip"></span>')}
      ${primaryTagHtml}
      ${secondaryTagHtml}
    </div>
  `;
}

function parseCssPxValue(raw: string | null | undefined): number {
  if (!raw) return 0;
  const m = String(raw).trim().match(/^(-?\d+(?:\.\d+)?)px$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function measureLiveBroadcastSafeAreaInsets(
  stateInsets?: BroadcastSafeAreaInsets | null,
): BroadcastSafeAreaInsets {
  let safeTopPx = Math.max(0, Number(stateInsets?.safeTopPx ?? 0) || 0);
  let corniceBottomPx = Math.max(0, Number(stateInsets?.corniceBottomPx ?? 0) || 0);
  let safeBottomPx = Math.max(0, Number(stateInsets?.safeBottomPx ?? 0) || 0);
  let safeLeftPx = Math.max(0, Number(stateInsets?.safeLeftPx ?? 0) || 0);
  let safeRightPx = Math.max(0, Number(stateInsets?.safeRightPx ?? 0) || 0);

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      const rootStyle = window.getComputedStyle(document.documentElement);
      const cssSafeTop = parseCssPxValue(
        rootStyle.getPropertyValue('--safe-top') || rootStyle.getPropertyValue('--bc-safe-top'),
      );
      const cssSafeBottom = parseCssPxValue(
        rootStyle.getPropertyValue('--safe-bottom') || rootStyle.getPropertyValue('--bc-safe-bottom'),
      );
      const cssSafeLeft = parseCssPxValue(
        rootStyle.getPropertyValue('--safe-left') || rootStyle.getPropertyValue('--bc-safe-left'),
      );
      const cssSafeRight = parseCssPxValue(
        rootStyle.getPropertyValue('--safe-right') || rootStyle.getPropertyValue('--bc-safe-right'),
      );
      const cssCorniceBottom = parseCssPxValue(rootStyle.getPropertyValue('--cornice-bottom'));
      safeTopPx = Math.max(safeTopPx, cssSafeTop);
      safeBottomPx = Math.max(safeBottomPx, cssSafeBottom);
      safeLeftPx = Math.max(safeLeftPx, cssSafeLeft);
      safeRightPx = Math.max(safeRightPx, cssSafeRight);
      if (cssCorniceBottom > 0) {
        corniceBottomPx = Math.max(corniceBottomPx, cssCorniceBottom);
      }
      const topBarEl = document.querySelector<HTMLElement>(
        '.parlor-top-cornice, .table-topbar, [data-testid="table-topbar"], .parlor-table-chrome .topbar',
      );
      if (topBarEl) {
        const rect = topBarEl.getBoundingClientRect();
        if (rect.height > 12 && rect.bottom > 24 && rect.bottom < 220) {
          corniceBottomPx = Math.max(corniceBottomPx, Math.ceil(rect.bottom));
        }
      }
    } catch {
    }
  }
  return {
    safeTopPx,
    corniceBottomPx: Math.max(corniceBottomPx, safeTopPx > 0 ? safeTopPx + 52 : 0),
    safeBottomPx,
    safeLeftPx,
    safeRightPx,
  };
}

function condenseGoFishWaveformSubline(
  rawSubline: string | null | undefined,
  outcomeLabel: string | null | undefined,
): string {
  const cleaned = formatBroadcastAskText(rawSubline);
  if (!cleaned) return '';
  let compact = cleaned
    .replace(/\s*[·•]\s*OCEAN\s*\d+\b/gi, '')
    .replace(/^OCEAN\s*\d+\s*[·•]\s*/gi, '')
    .trim();
  if (outcomeLabel) {
    compact = compact
      .replace(/^MATCH\s+FOR\s+[A-Z0-9]+!\s*/i, '')
      .replace(/^GO\s+FISH!\s*/i, '')
      .trim();
  }
  return compact || cleaned;
}

function renderActionStampMarkup(stamp: BroadcastActionStampState | null | undefined, suppress: boolean): string {
  if (suppress || !stamp || !stamp.active) return '';
  const actor = String(stamp.actorName ?? '').trim();
  const action = String(stamp.actionText ?? '').trim();
  if (!actor || !action) return '';
  return `
    <div
      class="bc-action-stamp bc-action-stamp--${esc(stamp.tone ?? 'gold')}"
      data-testid="bc-action-stamp"
      role="status"
      aria-live="polite"
    >
      <span class="bc-action-stamp__actor">${esc(actor)}</span>
      <span class="bc-action-stamp__sep" aria-hidden="true">·</span>
      <span class="bc-action-stamp__action">${tintRedSuitGlyphsHtml(action)}</span>
    </div>
  `;
}

function formatRectNormInlineStyle(rect: BroadcastNormalizedScissorRect): string {
  const pct = (n: number): string => `${(Math.max(0, Math.min(1, n)) * 100).toFixed(3)}%`;
  return `left:${pct(rect.x)};top:${pct(rect.y)};width:${pct(rect.w)};height:${pct(rect.h)};`;
}

function renderPipFeedMarkup(
  state: BroadcastChromeState,
  overrideRectNorm?: BroadcastNormalizedScissorRect | null,
): string {
  const pip: BroadcastPipFeedState | null | undefined = state.pipFeed;
  const pipSeatLower = String(pip?.seatId ?? '').trim().toLowerCase();
  const pipMainLower = String(pip?.mainSeatId ?? '').trim().toLowerCase();
  const focusSeatLower = String(state.mainCameraFocusSeatId ?? '').trim().toLowerCase();
  const allowShowdownPipMarkup = Boolean(
    state.showdown?.active && !state.showdown.xrayOpen && pip?.showdownReaction,
  );
  if (
    !pip ||
    !pip.active ||
    (pipSeatLower && ((pipMainLower && pipSeatLower === pipMainLower) || (focusSeatLower && pipSeatLower === focusSeatLower))) ||
    (state.showdown?.active && !allowShowdownPipMarkup) ||
    state.tableCam.active ||
    state.splitScreen?.active ||
    state.dualMonitors?.active ||
    Boolean(state.matchupBumper?.active && state.matchupBumper.networkTitle?.trim()) ||
    state.cameraViewMode === 'classic_seated' ||
    state.cameraViewMode === 'head_turn_pov'
  ) {
    return '';
  }
  const liveInsets = measureLiveBroadcastSafeAreaInsets(state.safeAreaInsets);
  const solvedPip = solveBroadcastMultiFeedRects(
    state.orientation,
    state.tableCam.viewportWidth,
    state.tableCam.viewportHeight,
    liveInsets,
  ).pipWindowRectNorm;
  const baseRect = overrideRectNorm ?? pip.rectNorm ?? solvedPip;
  const rectNorm: BroadcastNormalizedScissorRect = {
    ...baseRect,
    y: Math.max(baseRect.y, solvedPip.y),
  };

  const bpmHtml =
    typeof pip.heartRateBpm === 'number' && Number.isFinite(pip.heartRateBpm)
      ? `<span class="bc-pip__bpm">♥${Math.round(pip.heartRateBpm)}</span>`
      : '';

  const pipName = String(pip.name ?? 'Rival').trim() || 'Rival';
  const pipStatus = String(pip.statusLabel ?? 'WATCHING').trim() || 'WATCHING';
  const compactWatchMatch = bpmHtml ? pipStatus.match(/^WATCHING\s*[·•]\s*(\d+)\s*(?:c|cards?)$/i) : null;
  const rawPipStatusDisplay = compactWatchMatch
    ? `${compactWatchMatch[1]} ${Number(compactWatchMatch[1]) === 1 ? 'card' : 'cards'}`
    : pipStatus.replace(/\b(\d+)c\b/gi, (_m, n) => `${n} ${Number(n) === 1 ? 'card' : 'cards'}`);
  const pipStatusDisplay = rawPipStatusDisplay;
  const askAskerRaw = String(pip.askBanner?.askerName ?? '').trim();
  const askSpeakerLabel = pip.askBanner
    ? /^you$/i.test(askAskerRaw)
      ? 'YOU ASK'
      : `${(askAskerRaw || 'RIVAL').toUpperCase()} ASKS`
    : '';
  const askQuestionLabel = pip.askBanner ? formatBroadcastAskText(pip.askBanner.questionText) : '';
  const isPendingHumanGoFishReplyDom =
    typeof document !== 'undefined' &&
    Boolean(
      document.querySelector(
        '.gofish-human-reply-stage:not([hidden]), [data-testid="gofish-reply-go-fish"]:not([hidden]), [data-testid="gofish-reply-hand-over"]:not([hidden])',
      ),
    );
  const askOutcomeTone = pip.askBanner?.outcomeTone ?? 'pending';
  const suppressStalePendingOutcome =
    isPendingHumanGoFishReplyDom ||
    Boolean(state.dualMonitors?.awaitingHumanReply) ||
    askOutcomeTone === 'pending';
  const askOutcomeLabel =
    !suppressStalePendingOutcome && pip.askBanner?.outcomeLabel
      ? String(pip.askBanner.outcomeLabel).trim()
      : '';
  const askSublineLabel = pip.askBanner?.subline
    ? condenseGoFishWaveformSubline(pip.askBanner.subline, askOutcomeLabel)
    : '';
  const showInlineOutcome =
    !suppressStalePendingOutcome &&
    Boolean(askOutcomeLabel) &&
    !askQuestionLabel.toUpperCase().includes(askOutcomeLabel.toUpperCase());
  const askOutcomeHtml = showInlineOutcome
    ? `<span class="bc-waveform-banner__outcome is-${esc(askOutcomeTone)}" data-testid="bc-waveform-outcome">${esc(askOutcomeLabel)}</span>`
    : '';

  const askBannerHtml =
    pip.askBanner && !state.actionStatement?.active
      ? `
      <div class="bc-waveform-banner" data-testid="bc-waveform-banner" role="status" aria-live="polite">
        <span class="bc-waveform-banner__speaker" data-testid="bc-waveform-speaker">${esc(askSpeakerLabel)}</span>
        <div class="bc-waveform-banner__bar">
          <span class="bc-waveform-bars bc-waveform-bars--l" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
          <span class="bc-waveform-banner__question" data-testid="bc-waveform-question">${esc(askQuestionLabel)}</span>
          ${askOutcomeHtml}
          <span class="bc-waveform-bars bc-waveform-bars--r" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        </div>
        ${askSublineLabel ? `<span class="bc-waveform-banner__sub">${esc(askSublineLabel)}</span>` : ''}
      </div>
    `
    : '';

  const pipMascotLow = String(pip.mascotId ?? '').trim().toLowerCase();
  const pipHighBpmThreshold =
    pipMascotLow === 'pip' || pipMascotLow === 'magpie' || pipMascotLow === 'glimmer' || pipMascotLow === 'rocco' || pipMascotLow === 'monkey'
      ? 132
      : 104;
  const isHighBpm =
    typeof pip.heartRateBpm === 'number' && Number.isFinite(pip.heartRateBpm) && pip.heartRateBpm >= pipHighBpmThreshold;
  const pipTempHtml =
    pip.temperament === 'tilted'
      ? `<span class="bc-temp-badge bc-temp-badge--tilted" data-testid="bc-pip-temperament">${BC_FLAME_ICON_SVG}<span>${esc(pip.temperamentLabel || 'TILTED')}</span></span>`
      : pip.temperament === 'ice_cold'
        ? `<span class="bc-temp-badge bc-temp-badge--ice" data-testid="bc-pip-temperament">${BC_FROST_ICON_SVG}<span>${esc(pip.temperamentLabel || 'LOCKED IN')}</span></span>`
        : '';
  const pipRxCls = pip.reactionEmotion ? ` bc-pip-cam--rx-${esc(pip.reactionEmotion)}` : '';
  return `
    <div class="bc-pip-layer" data-testid="bc-pip-layer">
      <aside
        class="bc-pip-cam${isHighBpm ? ' is-high-bpm' : ''}${pip.showdownReaction ? ' is-showdown-reaction' : ''}${pipRxCls}"
        data-testid="bc-pip-cam"
        data-seat-id="${esc(pip.seatId)}"
        data-mascot-id="${esc(pip.mascotId)}"
        ${pip.reactionEmotion ? `data-reaction="${esc(pip.reactionEmotion)}"` : ''}
        style="${formatRectNormInlineStyle(rectNorm)}"
        aria-label="${esc(`${pipName} reaction camera: ${pipStatus}`)}"
      >
        <div class="bc-pip-cam__window" data-testid="bc-pip-viewport" aria-hidden="true">
          <span class="bc-bezel-miters" aria-hidden="true"></span>
          <span class="bc-pip-cam__rec" aria-hidden="true"></span>
        </div>
        <div class="bc-pip-cam__caption" data-testid="bc-pip-caption">
          <span class="bc-pip-cam__name">${esc(pipName.toUpperCase())}</span>
          ${pipTempHtml}
          <span class="bc-pip-cam__sep" aria-hidden="true">·</span>
          <span class="bc-pip-cam__meta">
            <span class="bc-pip-cam__status">${esc(pipStatusDisplay)}</span>
            ${bpmHtml}
          </span>
        </div>
      </aside>
      ${askBannerHtml}
    </div>
  `;
}

function renderDualMonitorsMarkup(
  state: BroadcastChromeState,
  overrideRects?: readonly BroadcastNormalizedScissorRect[] | null,
): string {
  const dual: BroadcastDualMonitorsState | null | undefined = state.dualMonitors;
  // Stage 11 R2 `[S11R2-H-07]`: Keep multi-rival Studio Monitors LIVE even when `[⚡ X-RAY]` opens!
  const allowShowdownDualMarkup = Boolean(
    state.showdown?.active &&
      (dual?.mode === 'showdown_reaction' ||
        ((dual?.gameId === 'poker_holdem' ||
          dual?.gameId === 'blackjack' ||
          dual?.gameId === 'hearts' ||
          dual?.gameId === 'crazy_eights' ||
          dual?.gameId === 'go_fish') &&
          dual?.mode === 'studio_strip')),
  );
  if (
    !dual ||
    !dual.active ||
    !Array.isArray(dual.feeds) ||
    dual.feeds.length < 2 ||
    (state.showdown?.active && !allowShowdownDualMarkup) ||
    state.tableCam.active ||
    state.splitScreen?.active ||
    state.cameraViewMode === 'classic_seated' ||
    state.cameraViewMode === 'head_turn_pov'
  ) {
    return '';
  }
  const liveInsets = measureLiveBroadcastSafeAreaInsets(state.safeAreaInsets);
  const solvedRects = solveBroadcastMultiFeedRects(
    state.orientation,
    state.tableCam.viewportWidth,
    state.tableCam.viewportHeight,
    liveInsets,
  );
  const visibleFeeds = dual.feeds.slice(0, 5);
  const feedCount = visibleFeeds.length;
  const isCornerLoupes = dual.mode === 'corner_loupes';
  const isRedZoneMosaic = dual.mode === 'redzone_mosaic';
  const isTriple = feedCount >= 3 && !isRedZoneMosaic;
  const fallbackRects = isCornerLoupes
    ? solvedRects.cornerLoupesRectsNorm
    : isRedZoneMosaic
      ? feedCount <= 3
        ? solvedRects.redzoneMosaicThreeRectsNorm
        : solvedRects.redzoneMosaicRectsNorm
      : feedCount >= 5
        ? solvedRects.quintWindowRectsNorm
        : feedCount === 4
          ? solvedRects.quadWindowRectsNorm
          : feedCount === 3
            ? solvedRects.tripleWindowRectsNorm
            : solvedRects.dualWindowRectsNorm;

  const isReactionStrip = dual.mode === 'reaction_strip';
  const isShowdownStrip = dual.mode === 'showdown_reaction';
  const isStudioStrip =
    dual.mode === 'studio_strip' || isReactionStrip || isShowdownStrip || isCornerLoupes || isRedZoneMosaic;
  const isCompactLandscape =
    (state.orientation === 'landscape' || state.tableCam.orientation === 'landscape') &&
    state.tableCam.viewportHeight > 0 &&
    state.tableCam.viewportHeight < 540;
  const rawPromptTitle = String(dual.promptTitle ?? '').trim() || 'CHOOSE YOUR TARGET';
  const activeSelectedFeed = !isStudioStrip
    ? visibleFeeds.find((f) => f.isSelected && f.isTargetable)
    : undefined;
  let stagedGoFishAskLabel = '';
  let isLiveDrawPondCta = false;
  if (dual.gameId === 'go_fish' && !isStudioStrip && typeof document !== 'undefined') {
    const primaryBtn = document.querySelector<HTMLElement>(
      '[data-testid="console-primary-cta"], .parlor-table-chrome .primary-cta-btn, .parlor-table-chrome button.primary-action, .parlor-table-chrome .parlor-primary-cta, [data-testid="primary-action-btn"]',
    );
    const btnTxt = (primaryBtn?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (/^draw\s+(?:from\s+)?pond\b|^go\s+fish\b/i.test(btnTxt)) {
      isLiveDrawPondCta = true;
    } else {
      const askMatch = btnTxt.match(/^ASK\s+([A-Z0-9 '\-]{1,18}):\s*([2-9]|10|[JQKA]|ACES|KINGS|QUEENS|JACKS)S?\b/i);
      if (askMatch) {
        const rankRaw = askMatch[2].trim();
        const rankFormatted = formatBroadcastAskText(rankRaw);
        const rankPlural = /s$/i.test(rankFormatted) ? rankFormatted : `${rankFormatted}s`;
        stagedGoFishAskLabel = `ASK ${askMatch[1].trim().toUpperCase()} FOR ${rankPlural} · TAP ASK`;
      }
    }
  }
  const isGoFishPondWait = Boolean(
    dual.gameId === 'go_fish' && !isShowdownStrip && (dual.awaitingPondTap || isLiveDrawPondCta),
  );
  const promptTitleSafe = isGoFishPondWait
    ? 'TAP OCEAN POND'
    : stagedGoFishAskLabel ||
      (dual.gameId === 'go_fish' &&
      activeSelectedFeed &&
      /^choose\s+your\s+target$/i.test(rawPromptTitle)
        ? `TAP A CARD TO ASK ${String(activeSelectedFeed.name ?? 'RIVAL').trim().toUpperCase()}`
        : rawPromptTitle);
  const promptSubSafe = isGoFishPondWait ? '' : String(dual.promptSubtitle ?? '').trim();
  const resolvedRects: BroadcastNormalizedScissorRect[] = [];

  const monitorsHtml = visibleFeeds
    .map((feed, idx) => {
      const fb = fallbackRects[idx] ?? fallbackRects[fallbackRects.length - 1];
      const rawRect = overrideRects?.[idx] ?? feed.rectNorm ?? fb;
      const rect: BroadcastNormalizedScissorRect = {
        ...rawRect,
        y: Math.max(rawRect.y, fb.y),
      };
      resolvedRects.push(rect);
      const rawFeedName = String(feed.name ?? 'Rival').trim() || 'Rival';
      const feedName =
        feed.roleBadge === 'DEALER'
          ? rawFeedName.replace(/\s*\(dealer\)\s*/gi, '').trim() || rawFeedName
          : rawFeedName;
      const isCpuGoFishLocked = Boolean(dual.gameId === 'go_fish' && dual.isCpuTurnActive);
      const canAsk = Boolean(
        !isGoFishPondWait &&
          !isCpuGoFishLocked &&
          ((feed.isTargetable && !isStudioStrip) ||
            (dual.gameId === 'go_fish' && !isShowdownStrip && !feed.isFolded && (feed.isTargetable || isStudioStrip))),
      );
      const disabledAttr = canAsk ? '' : 'disabled aria-disabled="true"';
      const askLabelRaw = String(feed.askButtonLabel ?? '').trim() || `ASK ${feedName.toUpperCase()}`;
      const askLabel = isCompactLandscape && isCpuGoFishLocked
        ? askLabelRaw
            .replace(/^DRAWING\.+$/i, 'DRAWING')
            .replace(/^WATCHING$/i, 'WAITING')
            .replace(/^ASKING\s*[·•]\s*([A-Z0-9]+)\??$/i, 'ASKS $1')
            .replace(/^(GAVE|GOT)\s+(\d+×)\s+QUEENS?$/i, '$1 $2 Q')
            .replace(/^(GAVE|GOT)\s+(\d+×)\s+KINGS?$/i, '$1 $2 K')
            .replace(/^(GAVE|GOT)\s+(\d+×)\s+JACKS?$/i, '$1 $2 J')
            .replace(/^(GAVE|GOT)\s+(\d+×)\s+ACES?$/i, '$1 $2 A')
            .replace(/^MATCH!\s*AGAIN!$/i, 'MATCH!')
        : askLabelRaw;
      const isActiveSelected = Boolean(
        !isGoFishPondWait &&
          (feed.isThinking || (feed.isSelected && (isStudioStrip || feed.isTargetable || isCpuGoFishLocked))),
      );
      const btnText = isCompactLandscape
        ? dual.gameId === 'go_fish'
          ? isActiveSelected
            ? '✓ ASK'
            : 'ASK'
          : isActiveSelected
            ? `✓ ${feedName.toUpperCase()}`
            : `ASK ${feedName.toUpperCase()}`
        : isActiveSelected
          ? `✓ ASKING ${feedName.toUpperCase()}`
          : `ASK ${feedName.toUpperCase()}`;
      const rawCompactStat = String(feed.statLine ?? '').trim();
      const vpWNow = state.tableCam?.viewportWidth || (state.orientation === 'portrait' ? 448 : 998);
      const isUltraCompactFiveUp = Boolean(
        feedCount >= 4 && ((state.orientation === 'portrait' && vpWNow <= 405) || isCompactLandscape),
      );
      const isNarrowTightTile = Boolean(
        (isCompactLandscape && feedCount >= 3) ||
          (state.orientation === 'portrait' && feedCount >= 4) ||
          (isRedZoneMosaic && idx > 0),
      );
      let cleanedStat = rawCompactStat;
      if (feed.isFolded) {
        cleanedStat = cleanedStat.replace(/^fold(?:ed)?(?:\s*[·•\-:]\s*)?/i, '').trim();
        if (isNarrowTightTile && (isCompactLandscape || isRedZoneMosaic)) {
          cleanedStat = '';
        }
      }
      if (feed.isAllIn) {
        cleanedStat = cleanedStat.replace(/^all[- ]?in(?:\s*[·•\-:]\s*)?/i, '').trim();
      }
      if (state.orientation === 'portrait' && feedCount >= 4 && cleanedStat) {
        cleanedStat = cleanedStat.replace(/\s*[·•]\s*♥\s*\d+(?:\s*BPM)?/gi, '').trim();
      }
      if (dual.gameId === 'go_fish' && cleanedStat) {
        const gfStatMatch = cleanedStat.match(/^(\d+)\s*(?:CARDS?|c)\s*[·•]\s*(\d+)\s*(?:BOOKS?|B)\b/i);
        if (gfStatMatch) {
          const cardsNum = gfStatMatch[1];
          const booksNum = gfStatMatch[2];
          const bookWord = Number(booksNum) === 1 ? 'Book' : 'Books';
          const cardWord = Number(cardsNum) === 1 ? 'Card' : 'Cards';
          const vw = state.tableCam?.viewportWidth || 448;
          // Stage 10E + Stage 13 Batch #1B-3 (`09` North Star Go Fish): Plain-English `5 Cards · 0 Books`
          // across modern phones (`412x915`, `448x998`), `915x412` 2-Up, `998x448`, and Desktop (`390x844` `vw<=405` compacts to `5c · 0 Books`).
          if (isCompactLandscape || (state.orientation === 'portrait' && (vw <= 405 || feedCount >= 3))) {
            cleanedStat = `${cardsNum}c · ${booksNum} ${bookWord}`;
          } else {
            cleanedStat = `${cardsNum} ${cardWord} · ${booksNum} ${bookWord}`;
          }
        }
      }
      const streetPillKind = feed.streetActionKind ?? null;
      const rawStreetPillLabel = String(feed.streetActionLabel ?? '').trim().toUpperCase();
      const useCompactPillNotation = Boolean(isUltraCompactFiveUp || isCompactLandscape);
      const isBlackjackMonitor = dual.gameId === 'blackjack';
      const dedupedBjPillLabel =
        isBlackjackMonitor && feed.roleBadge === 'DEALER'
          ? rawStreetPillLabel.replace(/^DEALER\s+/i, '').trim() || rawStreetPillLabel
          : rawStreetPillLabel;
      const isCompactFourUpBj = Boolean(isCompactLandscape && isBlackjackMonitor && feedCount >= 4);
      const compactStreetPillLabel = isCompactFourUpBj
        ? dedupedBjPillLabel
            .replace(/^STAND\s+(\d{1,2})$/i, '$1')
            .replace(/^HIT\s+(\d{1,2})$/i, '$1')
            .replace(/^BUST\s+\d{1,2}$/i, 'BUST')
            .replace(/^DOUBLE\s+(\d{1,2})$/i, '2× $1')
            .replace(/^DOUBLE$/i, '2×')
        : isUltraCompactFiveUp
          ? dedupedBjPillLabel
              .replace(/^(?:RAISE|BET)\s+(\$[\d,]+)$/i, '+$1')
              .replace(/^DOUBLE$/i, '2×')
          : dedupedBjPillLabel;
      const hasFooterStreetActionPill = Boolean(
        (dual.gameId === 'poker_holdem' ||
          dual.gameId === 'blackjack' ||
          dual.gameId === 'hearts' ||
          dual.gameId === 'crazy_eights') &&
          isStudioStrip &&
          !isShowdownStrip &&
          streetPillKind &&
          compactStreetPillLabel &&
          !feed.isFolded &&
          !feed.isAllIn,
      );
      if (hasFooterStreetActionPill && cleanedStat) {
        // Stage 9/10 [S9-RC-BC-01]: Keep chip stack ALWAYS visible while stripping duplicate action text
        // AND compacting >= $1,000 -> `$9.4k` on narrow 5-Up & compact Landscape so ZERO names/stacks clip!
        const stackOnlyMatch = cleanedStat.match(/\$[\d,]+/);
        if (stackOnlyMatch) {
          const numericStack = Number(stackOnlyMatch[0].replace(/[^0-9]/g, ''));
          // Stage 10E [Lead 18_holdem4p_l915 bankroll consistency]: Keep full `$2,500` on spacious 208px Landscape 3-Up;
          // only compact >= $1,000 -> `$9.4k` on narrow 4/5-Up (`isUltraCompactFiveUp`) or >= $10,000!
          const shouldCompactStack =
            Number.isFinite(numericStack) &&
            ((isUltraCompactFiveUp && numericStack >= 1000) ||
              (useCompactPillNotation && numericStack >= 10_000));
          const flooredTenthK = Math.floor(numericStack / 100) / 10;
          cleanedStat = shouldCompactStack
            ? `$${flooredTenthK % 1 === 0 ? flooredTenthK.toFixed(0) : flooredTenthK.toFixed(1)}k`
            : stackOnlyMatch[0];
        } else if (isBlackjackMonitor) {
          cleanedStat = '';
        } else {
          cleanedStat = cleanedStat
            .replace(/(?:\s*[·•]\s*)?\b(?:RAISE|BET|CALL)\s*\$[\d,]+\b/gi, '')
            .replace(/(?:\s*[·•]\s*)?\bCHECK\b/gi, '')
            .trim();
        }
      } else if (isNarrowTightTile && cleanedStat) {
        const stackPart = cleanedStat.match(/\$[\d,]+/);
        const actionPart = cleanedStat.match(/\b((?:CALL|RAISE|BET)\s*\$[\d,]+|CHECK)\b/i);
        if (stackPart) {
          const numericStack = Number(stackPart[0].replace(/[^0-9]/g, ''));
          const flooredBigK = Math.floor(numericStack / 100) / 10;
          cleanedStat =
            Number.isFinite(numericStack) && numericStack >= 10_000
              ? `$${flooredBigK % 1 === 0 ? flooredBigK.toFixed(0) : flooredBigK.toFixed(1)}k`
              : stackPart[0];
        } else if (actionPart) {
          let actStr = actionPart[1].toUpperCase();
          if (isUltraCompactFiveUp) {
            actStr = actStr.replace(/^(?:RAISE|BET)\s+(\$[\d,]+)$/i, '+$1');
          }
          cleanedStat = actStr;
        } else if (cleanedStat.length > 10 && dual.gameId !== 'hearts' && dual.gameId !== 'crazy_eights') {
          // Critic #3 & C8 #3 [P0]: NEVER slice Hearts `♥ 0 · 4 pts` or Crazy Eights `3c · 88 pts` cumulative scores on `915x412` Landscape!
          cleanedStat = cleanedStat.split(/\s*[·•]\s*/)[0].trim();
        }
      }
      const compactStat = cleanedStat;
      const foldCls = feed.isFolded ? ' is-folded' : '';
      const bjBustCls = isBlackjackMonitor && streetPillKind === 'bust' ? ' is-bj-bust' : '';
      const allInCls = feed.isAllIn ? ' is-all-in' : '';
      const dangerCls = feed.isDanger ? ' is-danger' : '';
      const thinkingCls = feed.isThinking && !feed.isFolded ? ' is-thinking' : '';
      const hasAnyThinking = Boolean(dual.activeThinkingSeatId && !isShowdownStrip && !isGoFishPondWait);
      const dimmedIdleCls =
        hasAnyThinking && !feed.isThinking && !feed.isSpeaking && !feed.isFolded && !feed.isGoldFlash
          ? ' is-dimmed-idle'
          : '';
      const speakingCls = feed.isSpeaking ? ' is-speaking' : '';
      const shakingCls = feed.isShaking ? ' is-shaking' : '';
      const goldFlashCls = feed.isGoldFlash ? ' is-gold-flash' : '';
      const stareDownCls = feed.isStareDown ? ' is-stare-down' : '';
      // Stage 10 Extension [S10E-BC-P0-02]: NEVER clip Gus's `LIVE` badge into a blank red dot oval!
      const isNarrowLandscapeActiveDot = false;
      const tempLabelTilted = isNarrowTightTile || feedCount >= 3 ? 'TILT' : (feed.temperamentLabel || 'TILTED');
      const tempLabelIce = isNarrowTightTile || feedCount >= 3 ? 'LOCKED' : (feed.temperamentLabel || 'LOCKED IN');
      // Critic #3 [P0]: Keep `TILT` / `LOCKED` consistently visible on `915x412` Landscape 3-Up (`208px` wide!)
      // matching Portrait 1:1 (only suppress on narrow 4/5-Up `isUltraCompactFiveUp` tiles).
      const tempBadgeHtml =
        !isUltraCompactFiveUp && feedCount <= 3 && !feed.isFolded && feed.temperament === 'tilted'
          ? `<span class="bc-temp-badge bc-temp-badge--tilted" data-testid="bc-monitor-temperament">${BC_FLAME_ICON_SVG}<span>${esc(tempLabelTilted)}</span></span>`
          : !isUltraCompactFiveUp && feedCount <= 3 && !feed.isFolded && feed.temperament === 'ice_cold'
            ? `<span class="bc-temp-badge bc-temp-badge--ice" data-testid="bc-monitor-temperament">${BC_FROST_ICON_SVG}<span>${esc(tempLabelIce)}</span></span>`
            : '';
      const foldBadgeLabel = isNarrowTightTile || feedCount >= 4 ? 'FOLD' : 'FOLDED';
      const isDesktopMonitorLayout = Boolean(
        state.tableCam.viewportWidth >= 900 && state.tableCam.viewportHeight >= 600,
      );
      const roleBadgeDisplay =
        feed.roleBadge === 'DEALER' && (isCompactLandscape || isUltraCompactFiveUp || (isDesktopMonitorLayout && feedCount >= 4))
          ? 'DLR'
          : (feed.roleBadge ?? '');
      const roleBadgeHtml =
        feed.roleBadge && !feed.isFolded
          ? `<span class="bc-monitor-role-badge bc-monitor-role-badge--${esc(feed.roleBadge.toLowerCase())}" data-testid="bc-monitor-role-badge">${esc(roleBadgeDisplay)}</span>`
          : '';
      // Stage 9 RC2 [RC-CATCH-01]: Never show `✴ LOCKED` / `TILT` alongside `D`/`SB`/`BB`, at Showdown, or alongside a street action pill (kills `LEO [BB] [✴ LOCKED]`!)
      const tempBadgeHtmlSafe =
        !isShowdownStrip && !roleBadgeHtml && !hasFooterStreetActionPill ? tempBadgeHtml : '';
      const streetActionPillHtml = hasFooterStreetActionPill
        ? `<span class="bc-monitor-action-pill bc-monitor-action-pill--${esc(streetPillKind!)}" data-testid="bc-monitor-action-pill" data-action-kind="${esc(streetPillKind!)}">${tintRedSuitGlyphsHtml(compactStreetPillLabel)}</span>`
        : '';
      const heartsPassDirRaw =
        dual.gameId === 'hearts' && !isShowdownStrip
          ? state.gameBug?.heartsPassDirection ??
            (() => {
              const bugCombined = `${state.gameBug?.primaryText ?? ''} ${state.gameBug?.secondaryText ?? ''}`;
              const bugM = bugCombined.match(/\bpass(?:ing)?\s+(?:3\s+)?(left|right|across)\b/i);
              if (bugM) return bugM[1].toLowerCase() as 'left' | 'right' | 'across';
              if (typeof document !== 'undefined') {
                const whisperTxt =
                  document.querySelector('[data-testid="turn-whisper-pill"], .turn-whisper-pill')?.textContent ?? '';
                const domM = whisperTxt.match(/\bpassing\s+(left|right|across)\b/i);
                if (domM) return domM[1].toLowerCase() as 'left' | 'right' | 'across';
              }
              return null;
            })()
          : null;
      const heartsActiveCueText = `${state.actionStatement?.headline ?? ''} ${state.actionStatement?.text ?? ''} ${state.chyron?.badge ?? ''} ${state.chyron?.detail ?? ''}`;
      const heartsPassAlreadyResolved =
        dual.gameId === 'hearts' &&
        Boolean(
          state.showdown?.active ||
            /\b(from\s+\w+|received|passed\s+3|plays?\s+2♣|leads?\b|trick\b|hearts\s+broken|q♠)/i.test(
              heartsActiveCueText,
            ) ||
            (typeof document !== 'undefined' &&
              (() => {
                const whisperTxt =
                  document.querySelector('[data-testid="turn-whisper-pill"], .turn-whisper-pill')?.textContent ?? '';
                if (/\b(from\s+\w+|received|pass\s+arrival|leads?\b|play\s+2♣|your\s+lead|trick)\b/i.test(whisperTxt)) {
                  return true;
                }
                const ctaEl = document.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
                if (ctaEl && !/\bpass\b/i.test(ctaEl.textContent ?? '')) {
                  return true;
                }
                return false;
              })()),
        );
      const heartsPassTargetIdx =
        heartsPassDirRaw === 'left' ? 0 : heartsPassDirRaw === 'across' ? 1 : heartsPassDirRaw === 'right' ? 2 : -1;
      const isHeartsPassTarget = Boolean(
        dual.gameId === 'hearts' &&
          !isShowdownStrip &&
          !heartsPassAlreadyResolved &&
          heartsPassTargetIdx >= 0 &&
          idx === heartsPassTargetIdx,
      );
      const heartsPassBadgeLabel = isCompactLandscape
        ? heartsPassDirRaw === 'left'
          ? '← PASS'
          : heartsPassDirRaw === 'across'
            ? '↑ PASS'
            : 'PASS →'
        : heartsPassDirRaw === 'left'
          ? '← PASS TO'
          : heartsPassDirRaw === 'across'
            ? '↑ PASS TO'
            : 'PASS TO →';
      const goldFlashBannerLabel =
        (dual.fishedWishBanner && dual.fishedWishBanner.trim()) ||
        (dual.gameId === 'hearts'
          ? 'Q♠ DROPPED!'
          : dual.gameId === 'crazy_eights'
            ? 'WILD 8!'
            : 'MATCH! GO AGAIN');
      const goldFlashDuplicatesPill = Boolean(
        hasFooterStreetActionPill &&
          goldFlashBannerLabel.replace(/[^a-z0-9]+/gi, '').toLowerCase() ===
            compactStreetPillLabel.replace(/[^a-z0-9]+/gi, '').toLowerCase(),
      );
      const isBjSettledUiVisible =
        dual.gameId === 'blackjack' &&
        typeof document !== 'undefined' &&
        Boolean(
          document.querySelector(
            '.bj-wager-dock--instant-rebet:not([hidden]), .bj-outcome-banner:not([hidden]), [data-testid="bj-outcome-banner"]:not([hidden]), .parlor-table-chrome[data-phase="hand_over"], .parlor-table-chrome[data-phase="betting"]',
          ),
        );
      const isOldMaidDonorSpotlight = Boolean(
        dual.gameId === 'old_maid' &&
          !isShowdownStrip &&
          (streetPillKind === 'om_donor' || streetPillKind === 'om_tell_read'),
      );
      const isOldMaidSafeSeat = Boolean(dual.gameId === 'old_maid' && streetPillKind === 'om_safe');
      const isOldMaidLoserSeat = Boolean(dual.gameId === 'old_maid' && streetPillKind === 'om_old_maid');
      const anyOldMaidDonorActive = Boolean(
        dual.gameId === 'old_maid' &&
          dual.feeds.some((f) => f.streetActionKind === 'om_donor' || f.streetActionKind === 'om_tell_read'),
      );
      const suppressMonitorLiveBadge = Boolean(
        state.showdown?.active ||
          isBjSettledUiVisible ||
          isOldMaidDonorSpotlight ||
          isOldMaidSafeSeat ||
          anyOldMaidDonorActive ||
          (dual.gameId === 'old_maid' && !feed.isThinking),
      );
      const cornerStatusTagHtml = isShowdownStrip && feed.subtitle === 'SAFE ✓'
        ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--safe" data-testid="bc-monitor-safe-badge">SAFE ✓</span>`
        : isShowdownStrip && feed.subtitle === 'OLD MAID!'
          ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--danger" data-testid="bc-monitor-oldmaid-badge">OLD MAID!</span>`
          : isShowdownStrip && feed.isSelected && feed.subtitle
        ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--winner" data-testid="bc-monitor-showdown-badge">${esc(feed.subtitle)}</span>`
        : feed.isFolded
          ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--folded" data-testid="bc-monitor-folded-badge">${foldBadgeLabel}</span>`
          : feed.isAllIn
            ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--allin" data-testid="bc-monitor-allin-badge">ALL-IN</span>`
            : isOldMaidSafeSeat
              ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--safe" data-testid="bc-monitor-safe-badge">SAFE ✓</span>`
              : isOldMaidLoserSeat
                ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--danger" data-testid="bc-monitor-oldmaid-badge">OLD MAID!</span>`
                : isOldMaidDonorSpotlight && isStudioStrip
                  ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--pass" data-testid="bc-monitor-donor-badge">${esc(
                      streetPillKind === 'om_tell_read'
                        ? 'TELL READ'
                        : isCompactLandscape
                          ? '← DRAW'
                          : '← DRAW FROM',
                    )}</span>`
                  : feed.isGoldFlash && !goldFlashDuplicatesPill
                    ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--wish" data-testid="bc-monitor-wish-badge">${tintRedSuitGlyphsHtml(goldFlashBannerLabel)}</span>`
                    : isShowdownStrip && feed.subtitle
                      ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--${feed.isSelected ? 'winner' : 'defeated'}" data-testid="bc-monitor-showdown-badge">${esc(feed.subtitle)}</span>`
                      : isHeartsPassTarget && isStudioStrip
                        ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--pass" data-testid="bc-monitor-pass-badge">${esc(heartsPassBadgeLabel)}</span>`
                        : isActiveSelected && isStudioStrip && !suppressMonitorLiveBadge
                          ? isNarrowLandscapeActiveDot
                            ? `<span class="bc-dual-monitor__on-air bc-dual-monitor__on-air--dot bc-dual-monitor__compact-dot" data-testid="bc-monitor-on-air" aria-hidden="true"><span class="bc-live-dot"></span></span>`
                            : `<span class="bc-dual-monitor__on-air" data-testid="bc-monitor-on-air"><span class="bc-live-dot" aria-hidden="true"></span>LIVE</span>`
                          : feed.isDanger && isStudioStrip && !isShowdownStrip && !state.showdown?.active && streetPillKind !== 'c8_one_card'
                            ? `<span class="bc-dual-monitor__status-badge bc-dual-monitor__status-badge--danger" data-testid="bc-monitor-danger-badge">1 CARD!</span>`
                            : '';
      const monitorSelectedCls = (isActiveSelected && !suppressMonitorLiveBadge) || isHeartsPassTarget || isOldMaidDonorSpotlight || (isShowdownStrip && isActiveSelected);
      const rzRoleCls = isRedZoneMosaic
        ? idx === 0
          ? ' bc-dual-monitor--redzone-hero'
          : ' bc-dual-monitor--redzone-mini'
        : '';
      const loupeCls = isCornerLoupes ? ' bc-dual-monitor--corner-loupe' : '';
      const feedRxEmotion = !feed.isFolded && !isShowdownStrip ? feed.reactionEmotion ?? null : null;
      const feedRxCls = feedRxEmotion ? ` bc-dual-monitor--rx-${esc(feedRxEmotion)}` : '';
      const hasTopLeftPassOrDonorBadge = cornerStatusTagHtml.includes('status-badge--pass');
      const reactionMicroPillHtml =
        !hasFooterStreetActionPill && !isShowdownStrip && !hasTopLeftPassOrDonorBadge && feedRxEmotion && feed.reactionLabel
          ? `<span class="bc-monitor-reaction-pill bc-monitor-reaction-pill--glass bc-monitor-reaction-pill--${esc(feedRxEmotion)}" data-testid="bc-monitor-reaction-pill">${esc(feed.reactionLabel)}</span>`
          : '';
      // [BUG-TESTER-84]: In Go Fish 2-Up/3-Up monitors, never duplicate top-left glass emotion pills
      // with an inline footer temperament badge, and compact `4 Cards · 0 Books` -> `4c · 0 Books`
      // whenever a footer temperament badge is active so `0 Books` NEVER truncates to `0 Bool`!
      const footerTempBadgeHtml =
        dual.gameId === 'go_fish' && reactionMicroPillHtml ? '' : tempBadgeHtmlSafe;
      const effectiveCompactStat =
        dual.gameId === 'go_fish' && footerTempBadgeHtml && compactStat
          ? compactStat.replace(/\b(\d+)\s+cards\b/i, '$1c')
          : compactStat;
      const goFishMemorySubHtml = (() => {
        if (dual.gameId !== 'go_fish' || isShowdownStrip || !feed.memoryClue) return '';
        const memM = String(feed.memoryClue).match(/^(?:LAST\s+(?:SOUGHT|ASKED)|ASKED)\s*:\s*([A-Z0-9]+)/i);
        if (!memM) return '';
        const rawRankWord = memM[1].trim();
        const prettyRank =
          /^(?:ACES|KINGS|QUEENS|JACKS)$/i.test(rawRankWord)
            ? rawRankWord.charAt(0).toUpperCase() + rawRankWord.slice(1).toLowerCase()
            : rawRankWord.replace(/S$/i, 's');
        return `<div class="bc-dual-monitor__memory-row" data-testid="bc-gofish-last-asked">Last Asked: <strong>${esc(prettyRank)}</strong></div>`;
      })();
      return `
        <div
          class="bc-dual-monitor${isTriple ? ' bc-dual-monitor--triple' : ''}${isShowdownStrip ? ' bc-dual-monitor--showdown' : ''}${loupeCls}${rzRoleCls}${monitorSelectedCls ? ' is-selected' : ''}${isHeartsPassTarget ? ' is-pass-target' : ''}${canAsk ? ' is-targetable' : ' is-disabled'}${isStudioStrip ? ' is-studio-strip' : ''}${isReactionStrip ? ' is-reaction-strip' : ''}${foldCls}${bjBustCls}${allInCls}${dangerCls}${thinkingCls}${dimmedIdleCls}${speakingCls}${shakingCls}${goldFlashCls}${stareDownCls}${feedRxCls}"
          data-testid="bc-dual-monitor-${idx}"
          data-seat-id="${esc(feed.seatId)}"
          data-mascot-id="${esc(feed.mascotId)}"
          data-selected="${monitorSelectedCls ? 'true' : 'false'}"
          ${canAsk ? 'data-action="dual-monitor-ask"' : ''}
          ${feed.isFolded ? 'data-folded="true"' : ''}
          ${feed.isAllIn ? 'data-all-in="true"' : ''}
          ${feed.isDanger ? 'data-danger="true"' : ''}
          ${feed.isThinking && !feed.isFolded ? 'data-thinking="true"' : ''}
          ${feed.isSpeaking ? 'data-speaking="true"' : ''}
          ${feed.isShaking ? 'data-shaking="true"' : ''}
          ${feed.isGoldFlash ? 'data-gold-flash="true"' : ''}
          ${streetPillKind ? `data-street-action="${esc(streetPillKind)}"` : ''}
          ${feedRxEmotion ? `data-reaction="${esc(feedRxEmotion)}"` : ''}
          ${feed.temperament && feed.temperament !== 'calm' ? `data-temperament="${esc(feed.temperament)}"` : ''}
          style="${formatRectNormInlineStyle(rect)}"
        >
          <div
            class="bc-dual-monitor__window"
            data-testid="bc-dual-monitor-viewport-${idx}"
            ${canAsk ? `data-action="dual-monitor-ask" data-seat-id="${esc(feed.seatId)}"` : ''}
          >
            <span class="bc-bezel-miters" aria-hidden="true"></span>
            ${cornerStatusTagHtml}
            ${reactionMicroPillHtml}
            <div class="bc-dual-monitor__panel${hasFooterStreetActionPill ? ' has-street-pill' : ''}">
              <div class="bc-dual-monitor__meta-row${hasFooterStreetActionPill ? ' has-street-pill' : ''}">
                ${
                  state.orientation === 'portrait' && !isDesktopMonitorLayout && hasFooterStreetActionPill && feedCount >= 4
                    ? `<span class="bc-dual-monitor__name-line">
                  <span class="bc-dual-monitor__name">${esc(feedName.toUpperCase())}</span>
                  ${roleBadgeHtml}
                </span>
                <span class="bc-dual-monitor__stat-pill-row">
                  ${effectiveCompactStat ? `<span class="bc-dual-monitor__stats">${tintRedSuitGlyphsHtml(effectiveCompactStat)}</span>` : ''}
                  ${streetActionPillHtml}
                </span>`
                    : state.orientation === 'portrait' && !isDesktopMonitorLayout && hasFooterStreetActionPill
                      ? `<span class="bc-dual-monitor__name-line bc-dual-monitor__name-line--with-stat">
                  <span class="bc-dual-monitor__name">${esc(feedName.toUpperCase())}</span>
                  ${roleBadgeHtml}
                  ${effectiveCompactStat ? `<span class="bc-dual-monitor__stats">${tintRedSuitGlyphsHtml(effectiveCompactStat)}</span>` : ''}
                </span>
                ${streetActionPillHtml}`
                      : `<span class="bc-dual-monitor__name-line">
                  <span class="bc-dual-monitor__name">${esc(feedName.toUpperCase())}</span>
                  ${roleBadgeHtml}
                  ${footerTempBadgeHtml}
                </span>
                ${effectiveCompactStat ? `<span class="bc-dual-monitor__stats">${tintRedSuitGlyphsHtml(effectiveCompactStat)}</span>` : ''}
                ${streetActionPillHtml}`
                }
              </div>
              ${goFishMemorySubHtml}
              ${
                !isStudioStrip
                  ? isCpuGoFishLocked
                    ? `<span class="bc-dual-monitor__cpu-status${feed.isSpeaking || feed.isThinking ? ' is-active' : ''}${feed.isGoldFlash ? ' is-gold-flash' : ''}" data-testid="bc-gofish-cpu-status-${idx}">${esc(askLabel)}</span>`
                    : `<button
                type="button"
                class="bc-dual-monitor__ask-btn${isActiveSelected ? ' is-active-target' : ''}"
                data-testid="bc-dual-monitor-ask-${idx}"
                data-action="dual-monitor-ask"
                data-seat-id="${esc(feed.seatId)}"
                aria-pressed="${isActiveSelected ? 'true' : 'false'}"
                aria-label="${esc(askLabel)}"
                ${disabledAttr}
              >${esc(btnText)}</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const minX = Math.min(...resolvedRects.map((r) => r.x));
  const minY = Math.min(...resolvedRects.map((r) => r.y));
  const maxX = Math.max(...resolvedRects.map((r) => r.x + r.w));
  const maxY = Math.max(...resolvedRects.map((r) => r.y + r.h));
  const bottomEdgePct = maxY * 100;
  const tripleBoundsStyle = `left:${(minX * 100).toFixed(3)}%;top:${(minY * 100).toFixed(3)}%;width:${((maxX - minX) * 100).toFixed(3)}%;height:${((maxY - minY) * 100).toFixed(3)}%;`;
  const bayVw = Math.max(
    320,
    Math.round(state.tableCam.viewportWidth || (state.orientation === 'landscape' ? 998 : 448)),
  );
  const bayVh = Math.max(
    320,
    Math.round(state.tableCam.viewportHeight || (state.orientation === 'landscape' ? 448 : 998)),
  );
  const isDesktopViewportBay = Boolean(
    state.tableCam.viewportWidth >= 900 && state.tableCam.viewportHeight >= 600,
  );
  const bayPadTop = isCompactLandscape ? 3 : isDesktopViewportBay ? 4 : 6;
  const bayPadBottom = isCompactLandscape ? 3 : isDesktopViewportBay ? 5 : 10;
  const liveCorniceBottomPx =
    typeof document !== 'undefined'
      ? Math.round(document.querySelector<HTMLElement>('.parlor-top-cornice')?.getBoundingClientRect().bottom ?? 0)
      : 0;
  const measuredCorniceBottom =
    liveCorniceBottomPx > 20
      ? liveCorniceBottomPx
      : typeof liveInsets.corniceBottomPx === 'number' && liveInsets.corniceBottomPx > 20
        ? Math.round(liveInsets.corniceBottomPx)
        : state.orientation === 'portrait'
          ? Math.round((liveInsets.safeTopPx ?? 0) + 46)
          : 0;
  const defaultBayTopPx = Math.max(0, Math.round(minY * bayVh) - bayPadTop);
  const bayTopPx = isCompactLandscape
    ? defaultBayTopPx
    : measuredCorniceBottom > 0 && measuredCorniceBottom <= Math.round(minY * bayVh)
      ? Math.max(0, measuredCorniceBottom - 1)
      : defaultBayTopPx;
  const bayBottomPx = Math.min(bayVh, Math.round(maxY * bayVh) + bayPadBottom);
  const bayHeightPx = Math.max(1, bayBottomPx - bayTopPx);
  const bayShadowH = isCompactLandscape ? 6 : isDesktopViewportBay ? 10 : 22;
  const bayCutoutRectsHtml = resolvedRects
    .map((r) => {
      const rx = (r.x * bayVw).toFixed(2);
      const ry = (r.y * bayVh).toFixed(2);
      const rw = (r.w * bayVw).toFixed(2);
      const rh = (r.h * bayVh).toFixed(2);
      return `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="5" ry="5" fill="#000000" />`;
    })
    .join('');
  const bayRabbetFramesHtml = resolvedRects
    .map((r) => {
      const rx = Math.max(0, r.x * bayVw - 1.25).toFixed(2);
      const ry = Math.max(0, r.y * bayVh - 1.25).toFixed(2);
      const rw = (r.w * bayVw + 2.5).toFixed(2);
      const rh = (r.h * bayVh + 2.5).toFixed(2);
      return `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="6" ry="6" fill="none" stroke="url(#bc-monitor-bay-brass)" stroke-width="1.4" opacity="0.72" />`;
    })
    .join('');
  const bayTightFramed = Boolean(isCompactLandscape || isDesktopViewportBay);
  const bayPadX = isDesktopViewportBay ? 12 : 8;
  const bayMinX = resolvedRects.reduce((acc, r) => Math.min(acc, r.x), 1);
  const bayMaxX = resolvedRects.reduce((acc, r) => Math.max(acc, r.x + r.w), 0);
  const bayRectX = bayTightFramed ? Math.max(0, Math.round(bayMinX * bayVw) - bayPadX) : 0;
  const bayRectW = bayTightFramed
    ? Math.min(bayVw - bayRectX, Math.round((bayMaxX - bayMinX) * bayVw) + bayPadX * 2)
    : bayVw;
  const bayCornerRx = bayTightFramed ? 6 : 0;
  const monitorBayBackdropSvgHtml = !isCornerLoupes
    ? `<svg class="bc-dual-monitors__bay-svg" data-testid="bc-monitor-bay-backdrop" data-bay-top-px="${bayTopPx}" viewBox="0 0 ${bayVw} ${bayVh}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="bc-monitor-bay-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#28190e" stop-opacity="0.98" />
            <stop offset="48%" stop-color="#1b1109" stop-opacity="0.97" />
            <stop offset="100%" stop-color="#120b06" stop-opacity="0.99" />
          </linearGradient>
          <linearGradient id="bc-monitor-bay-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f5dc9b" stop-opacity="0.92" />
            <stop offset="52%" stop-color="#c99642" stop-opacity="0.88" />
            <stop offset="100%" stop-color="#7c561b" stop-opacity="0.94" />
          </linearGradient>
          <linearGradient id="bc-monitor-bay-shadow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0c0602" stop-opacity="0.68" />
            <stop offset="100%" stop-color="#0c0602" stop-opacity="0" />
          </linearGradient>
          <mask id="bc-monitor-bay-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${bayVw}" height="${bayVh}">
            <rect x="${bayRectX}" y="${bayTopPx}" width="${bayRectW}" height="${bayHeightPx}" rx="${bayCornerRx}" ry="${bayCornerRx}" fill="#ffffff" />
            ${bayCutoutRectsHtml}
          </mask>
        </defs>
        <rect x="0" y="${bayTopPx}" width="${bayVw}" height="${bayHeightPx}" fill="url(#bc-monitor-bay-fill)" mask="url(#bc-monitor-bay-mask)" />
        <rect x="${bayRectX + 0.75}" y="${bayTopPx + 0.75}" width="${Math.max(1, bayRectW - 1.5)}" height="${Math.max(1, bayHeightPx - 1.5)}" rx="${bayCornerRx}" ry="${bayCornerRx}" fill="none" stroke="url(#bc-monitor-bay-brass)" stroke-width="1.5" opacity="0.82" />
        ${bayRabbetFramesHtml}
        <rect x="${bayRectX}" y="${Math.max(0, bayBottomPx - 1.8).toFixed(1)}" width="${bayRectW}" height="1.8" fill="url(#bc-monitor-bay-brass)" />
        <rect x="${bayRectX}" y="${bayBottomPx}" width="${bayRectW}" height="${bayShadowH}" fill="url(#bc-monitor-bay-shadow)" />
      </svg>`
    : '';

  const compactOceanMatch = dual.tickerText ? dual.tickerText.match(/\b(?:OCEAN|POND)\s+\d+/i) : null;
  const compactOceanLabel = compactOceanMatch ? compactOceanMatch[0].toUpperCase() : '';
  const compactOceanCount = compactOceanLabel.match(/\d+/)?.[0] ?? '';
  const liveTagMainText = compactOceanCount ? `GO FISH · ${compactOceanCount} LEFT` : 'GO FISH';
  const hasActiveStatement = Boolean(state.actionStatement?.active);

  // Stage 9 Phase 1B [S9-LEAD-BC-01 & S9-LEAD-BC-02]:
  // 1. ZERO pills/arrows/bubbles over animal portraits or foreheads (`position: fixed` strictly BELOW monitor bay!).
  // 2. When Hero Go Fish reply modal (`GUS ASKS YOU / GOT ANY 3s?`) is open, suppress duplicate speech/arrow/strip.
  // 3. On Go Fish CPU turns, consolidate directional arrow + exchange narration into ONE unified single-line Exchange Bar
  //    below the monitor bay (ZERO 3-pill pile-up!).
  const isHeroGoFishReplyModalOpen = Boolean(
    dual.gameId === 'go_fish' &&
      (dual.awaitingHumanReply ||
        (typeof document !== 'undefined' &&
          Boolean(
            document.querySelector(
              '.gofish-human-reply-stage, [data-testid="gofish-reply-give"], [data-testid="gofish-reply-fish"]',
            ),
          ))),
  );

  // Stage 9 Phase 1B [BUG-S9A-02]: Suppress floating Hold'em & Go Fish speech bubbles completely so portraits stay clean!
  const speechBubblesHtml =
    dual.gameId === 'go_fish' || dual.gameId === 'poker_holdem' || isShowdownStrip || hasActiveStatement
      ? ''
      : visibleFeeds
          .map((feed, idx) => {
            const bubbleTxt = String(feed.speechBubbleText ?? '').trim();
            if (!bubbleTxt) return '';
            const r = resolvedRects[idx];
            if (!r) return '';
            const cxPct = Math.min(84, Math.max(16, (r.x + r.w * 0.5) * 100));
            const topPct = Math.min(82, (r.y + r.h) * 100 + (isCompactLandscape ? 1.2 : 0.8));
            const tone = feed.speechBubbleTone ?? 'gold';
            return `<div class="bc-monitor-speech-bubble bc-monitor-speech-bubble--${esc(tone)}" data-testid="bc-monitor-speech-bubble" data-seat-id="${esc(feed.seatId)}" style="left:${cxPct.toFixed(2)}%;top:${topPct.toFixed(2)}%;"><span class="bc-monitor-speech-bubble__nub" aria-hidden="true"></span><span class="bc-monitor-speech-bubble__text">${tintRedSuitGlyphsHtml(bubbleTxt)}</span></div>`;
          })
          .filter(Boolean)
          .join('');

  // Unified single-line Go Fish Exchange Bar (with embedded crisp SVG directional arrow — ZERO portrait overlap!).
  let inlineGoFishArrowSvg = '';
  let inlineGoFishArrowAttrs = '';
  if (
    dual.gameId === 'go_fish' &&
    !isShowdownStrip &&
    !isHeroGoFishReplyModalOpen &&
    !isGoFishPondWait &&
    dual.askArrow &&
    visibleFeeds.length >= 2
  ) {
    const fromLow = dual.askArrow.fromSeatId.trim().toLowerCase();
    const toLow = dual.askArrow.toSeatId.trim().toLowerCase();
    const fromIdx = visibleFeeds.findIndex((f) => f.seatId.trim().toLowerCase() === fromLow);
    const toIdx = visibleFeeds.findIndex((f) => f.seatId.trim().toLowerCase() === toLow);
    const arrowTone = dual.askArrow.outcome ?? 'pending';
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx && resolvedRects[fromIdx] && resolvedRects[toIdx]) {
      const pointsRight = resolvedRects[toIdx].x > resolvedRects[fromIdx].x;
      const svgArrow = pointsRight
        ? `<svg class="bc-gofish-ask-arrow__svg" viewBox="0 0 26 12" width="26" height="12" aria-hidden="true"><rect x="1" y="4.5" width="16" height="3" fill="currentColor" /><polygon points="16,1 25,6 16,11" fill="currentColor" /></svg>`
        : `<svg class="bc-gofish-ask-arrow__svg" viewBox="0 0 26 12" width="26" height="12" aria-hidden="true"><polygon points="10,1 1,6 10,11" fill="currentColor" /><rect x="9" y="4.5" width="16" height="3" fill="currentColor" /></svg>`;
      inlineGoFishArrowSvg = `<span class="bc-gofish-ask-arrow bc-gofish-ask-arrow--inline bc-gofish-ask-arrow--${esc(arrowTone)} ${pointsRight ? 'is-right' : 'is-left'}" data-testid="bc-gofish-ask-arrow" data-from-seat="${esc(fromLow)}" data-to-seat="${esc(toLow)}">${svgArrow}</span>`;
      inlineGoFishArrowAttrs = ` data-from-seat="${esc(fromLow)}" data-to-seat="${esc(toLow)}"`;
    } else if (fromIdx >= 0 && (toLow === 'human' || toLow === 'south')) {
      const downSvg = `<svg class="bc-gofish-ask-arrow__svg bc-gofish-ask-arrow__svg--down" viewBox="0 0 12 16" width="12" height="16" aria-hidden="true"><rect x="4.5" y="1" width="3" height="8" fill="currentColor" /><polygon points="1,8 6,15 11,8" fill="currentColor" /></svg>`;
      inlineGoFishArrowSvg = `<span class="bc-gofish-ask-arrow bc-gofish-ask-arrow--inline bc-gofish-ask-arrow--down bc-gofish-ask-arrow--${esc(arrowTone)}" data-testid="bc-gofish-ask-arrow" data-from-seat="${esc(fromLow)}" data-to-seat="human">${downSvg}</span>`;
      inlineGoFishArrowAttrs = ` data-from-seat="${esc(fromLow)}" data-to-seat="human"`;
    } else if ((fromLow === 'human' || fromLow === 'south') && toIdx >= 0) {
      const upSvg = `<svg class="bc-gofish-ask-arrow__svg bc-gofish-ask-arrow__svg--up" viewBox="0 0 12 16" width="12" height="16" aria-hidden="true"><polygon points="1,8 6,1 11,8" fill="currentColor" /><rect x="4.5" y="7" width="3" height="8" fill="currentColor" /></svg>`;
      inlineGoFishArrowSvg = `<span class="bc-gofish-ask-arrow bc-gofish-ask-arrow--inline bc-gofish-ask-arrow--up bc-gofish-ask-arrow--${esc(arrowTone)}" data-testid="bc-gofish-ask-arrow" data-from-seat="human" data-to-seat="${esc(toLow)}">${upSvg}</span>`;
      inlineGoFishArrowAttrs = ` data-from-seat="human" data-to-seat="${esc(toLow)}"`;
    }
  }

  const exchangeStripTextSafe =
    dual.gameId === 'go_fish' && !isShowdownStrip && !isHeroGoFishReplyModalOpen
      ? String(dual.fishedWishBanner ? `${dual.exchangeStripText || dual.fishedWishBanner}` : (dual.exchangeStripText ?? '')).trim()
      : '';
  const exchangeStripToneSafe = dual.fishedWishBanner ? 'gold' : (dual.exchangeStripTone ?? 'gold');
  const goFishExchangeStripHtml =
    (exchangeStripTextSafe || inlineGoFishArrowSvg) &&
    !isGoFishPondWait &&
    !isHeroGoFishReplyModalOpen &&
    !hasActiveStatement
      ? `<div class="bc-gofish-exchange-strip bc-gofish-exchange-strip--${esc(exchangeStripToneSafe)}${dual.fishedWishBanner ? ' is-wish-flash' : ''}" data-testid="bc-gofish-exchange-strip"${inlineGoFishArrowAttrs} style="--bc-dual-window-bottom:${bottomEdgePct.toFixed(2)}%;">${inlineGoFishArrowSvg || '<span class="bc-gofish-exchange-strip__dot" aria-hidden="true"></span>'}<span class="bc-gofish-exchange-strip__text">${tintRedSuitGlyphsHtml(exchangeStripTextSafe || 'GO FISH EXCHANGE')}</span></div>`
      : '';
  const goFishAskArrowHtml = '';
  const suppressGoFishPromptForStage9 = Boolean(
    dual.gameId === 'go_fish' &&
      !isGoFishPondWait &&
      (dual.isCpuTurnActive || isHeroGoFishReplyModalOpen || Boolean(goFishExchangeStripHtml)),
  );

  return `
    <section
      class="bc-dual-monitors${isTriple ? ' bc-dual-monitors--triple' : ''}${isStudioStrip ? ' bc-dual-monitors--studio-strip' : ''}${isReactionStrip ? ' bc-dual-monitors--reaction-strip' : ''}${isShowdownStrip ? ' bc-dual-monitors--showdown-reaction' : ''}${isCornerLoupes ? ' bc-dual-monitors--corner-loupes bc-rect-corner-cams' : ''}${isRedZoneMosaic ? ' bc-dual-monitors--redzone-mosaic bc-redzone-mosaic' : ''}${isGoFishPondWait ? ' bc-dual-monitors--pond-wait' : ''}${dual.isCpuTurnActive ? ' bc-dual-monitors--cpu-turn' : ''}"
      data-testid="bc-dual-monitors"
      data-monitor-count="${feedCount}"
      data-game="${esc(dual.gameId)}"
      data-mode="${esc(dual.mode ?? 'interactive_target')}"
      ${isGoFishPondWait ? 'data-pond-wait="true"' : ''}
      ${dual.isCpuTurnActive ? 'data-cpu-turn="true"' : ''}
      style="--bc-dual-window-bottom:${bottomEdgePct.toFixed(2)}%;"
      aria-label="${isStudioStrip ? 'Live Rival Studio Monitors' : 'Choose Rival Target'}"
    >
      ${monitorBayBackdropSvgHtml}
      ${
        isTriple
          ? `<div class="bc-triple-monitors-bounds" data-testid="bc-triple-monitors" style="${tripleBoundsStyle}" aria-hidden="true"></div>`
          : ''
      }
      ${
        !isStudioStrip
          ? `<div class="bc-dual-monitors__live-tag" data-testid="bc-dual-monitors-header">
        <span class="bc-live-dot" aria-hidden="true"></span>
        <span>${esc(liveTagMainText)}</span>
        <span class="bc-dual-monitors__live-prompt"> · ${esc(formatBroadcastAskText(promptTitleSafe))}</span>
      </div>`
          : isReactionStrip
            ? `<div class="bc-dual-monitors__watch-pill" data-testid="bc-table-watch-badge">
        <span class="bc-live-dot" aria-hidden="true"></span>
        <span>TABLE WATCH · 0° ${isTriple ? '3-UP' : 'DUAL'} CAM</span>
      </div>`
            : ''
      }
      ${monitorsHtml}
      ${goFishAskArrowHtml}
      ${speechBubblesHtml}
      ${goFishExchangeStripHtml}
      ${
        !isStudioStrip && !hasActiveStatement && !suppressGoFishPromptForStage9
          ? `<div
        class="bc-dual-monitors__prompt"
        data-testid="bc-dual-monitors-prompt"
        style="--bc-dual-window-bottom:${bottomEdgePct.toFixed(2)}%;"
      >
        ${promptSubSafe ? `<span class="bc-dual-monitors__prompt-kicker">${esc(promptSubSafe.toUpperCase())}</span>` : ''}
        <div class="bc-dual-monitors__prompt-body">
          <span class="bc-dual-monitors__chevron bc-dual-monitors__chevron--l" aria-hidden="true"></span>
          <span class="bc-dual-monitors__prompt-title">${esc(formatBroadcastAskText(promptTitleSafe))}</span>
          <span class="bc-dual-monitors__chevron bc-dual-monitors__chevron--r" aria-hidden="true"></span>
        </div>
      </div>`
          : ''
      }
      ${
        !isStudioStrip && dual.tickerText && !hasActiveStatement && !compactOceanLabel && !goFishExchangeStripHtml
          ? `<div class="bc-dual-monitors__ticker" data-testid="bc-dual-monitors-ticker">${esc(dual.tickerText.replace(/^[\s♦◆•·]+|[\s♦◆•·]+$/g, '').trim())}</div>`
          : ''
      }
    </section>
  `;
}

function renderFeltMaxTickerMarkup(
  ticker: BroadcastFeltMaxTickerState | null | undefined,
  suppressed: boolean,
): string {
  if (suppressed || !ticker || !ticker.active) return '';
  const seatsHtml = ticker.seats
    .map((s, idx) => {
      const cls = `bc-felt-max-seat${s.isActiveTurn ? ' is-active-turn' : ''}${s.isTargetable ? ' is-targetable' : ''}${s.isSelectedTarget ? ' is-selected-target' : ''}${s.isFolded ? ' is-folded' : ''}${s.isDanger ? ' is-danger' : ''}`;
      const dotHtml = s.isActiveTurn || s.isSelectedTarget
        ? `<span class="bc-felt-max-seat__led" aria-hidden="true"></span>`
        : '';
      const extraTag = s.actionOrMemoryText
        ? `<span class="bc-felt-max-seat__tag">${tintRedSuitGlyphsHtml(s.actionOrMemoryText)}</span>`
        : '';
      const bankTag = s.bankStatusText
        ? `<span class="bc-felt-max-seat__debt" data-testid="bc-felt-max-debt">${esc(s.bankStatusText)}</span>`
        : '';
      const inner = `${dotHtml}<span class="bc-felt-max-seat__name">${esc(s.name.toUpperCase())}</span><span class="bc-felt-max-seat__stat">${tintRedSuitGlyphsHtml(s.statText)}</span>${extraTag}${bankTag}`;
      if (s.isTargetable) {
        return `<button type="button" class="${cls}" data-testid="bc-felt-max-seat-${idx}" data-action="dual-monitor-ask" data-seat-id="${esc(s.seatId)}" aria-pressed="${s.isSelectedTarget ? 'true' : 'false'}">${inner}</button>`;
      }
      return `<span class="${cls}" data-testid="bc-felt-max-seat-${idx}" data-seat-id="${esc(s.seatId)}">${inner}</span>`;
    })
    .join('');
  return `<aside class="bc-felt-max-ticker" data-testid="bc-felt-max-ticker" data-game="${esc(ticker.gameId)}" role="region" aria-label="Felt Max Live Table Strip"><span class="bc-felt-max-ticker__badge"><svg class="bc-felt-max-ticker__glyph" viewBox="0 0 12 14" width="11" height="12" aria-hidden="true"><rect x="1" y="1" width="10" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><polygon points="6,3.5 8.6,7 6,10.5 3.4,7" fill="currentColor"/></svg><span>${esc(ticker.modeBadge || 'FELT MAX')}</span></span>${
    ticker.promptOrPurseText
      ? `<span class="bc-felt-max-ticker__purse">${esc(ticker.promptOrPurseText)}</span>`
      : ''
  }<div class="bc-felt-max-ticker__seats">${seatsHtml}</div></aside>`;
}

function renderInlineCardChipsHtml(text: string): string {
  const escaped = esc(text);
  const withCards = escaped.replace(/(^|[\s(·•-])(10|[2-9JQKA])([♠♥♦♣])(?=$|[\s),.!?:·•-])/g, (_m, lead, rank, suit) => {
    const isRed = suit === '♥' || suit === '♦';
    const suitCls =
      suit === '♥'
        ? 'bc-inline-card--heart'
        : suit === '♦'
          ? 'bc-inline-card--diamond'
          : suit === '♣'
            ? 'bc-inline-card--club'
            : 'bc-inline-card--spade';
    return `${lead}<span class="bc-inline-card ${suitCls} ${isRed ? 'bc-inline-card--red' : 'bc-inline-card--black'}">${rank}${suit}</span>`;
  });
  // Also tint standalone suit glyphs (e.g. `calls ♣ CLUBS`, `calls ♦ DIAMONDS`) outside inline card chips for 4-color parity!
  return withCards.replace(/(^|[\s(·•-])([♠♥♦♣])(?=$|[\s),.!?:·•-])/g, (_m, lead, suit) => {
    if (suit === '♥') return `${lead}<span class="bc-suit-heart bc-game-bug__suit-red">♥</span>`;
    if (suit === '♦') return `${lead}<span class="bc-suit-diamond bc-game-bug__suit-red">♦</span>`;
    if (suit === '♣') return `${lead}<span class="bc-suit-club">♣</span>`;
    return `${lead}<span class="bc-suit-spade">♠</span>`;
  });
}

function renderActionStatementMarkup(
  stmt: BroadcastActionStatementState | null | undefined,
  suppressOverlay: boolean,
): string {
  if (suppressOverlay || !stmt || !stmt.active) return '';
  const primaryText = String(stmt.headline || stmt.text || '').trim();
  if (!primaryText) return '';
  const responseText = stmt.phase === 'response' ? String(stmt.responseHeadline || stmt.responseText || '').trim() : '';
  const showRouteTag =
    Boolean(stmt.actorName) &&
    !primaryText.toLowerCase().startsWith(stmt.actorName.toLowerCase()) &&
    stmt.actorSeatId !== 'table';
  const routeLabel = showRouteTag
    ? stmt.targetName
      ? `${stmt.actorName.toUpperCase()} ▸ ${stmt.targetName.toUpperCase()}`
      : stmt.actorName.toUpperCase()
    : '';
  const tone = stmt.tone ?? 'gold';
  const displayHeadline = responseText ? responseText : primaryText;
  const suppressRedundantPokerBoardChips =
    stmt.gameId === 'poker_holdem' &&
    /\b(checks?|folds?|calls?|bets?|raises?|all[- ]?in)\b/i.test(displayHeadline);
  const missingInlineChips = suppressRedundantPokerBoardChips
    ? []
    : (stmt.inlineCardLabels ?? [])
        .map((lbl) => String(lbl).trim())
        .filter((lbl) => lbl.length > 0 && !displayHeadline.includes(lbl))
        .slice(0, 4);
  const trailingChipsHtml =
    missingInlineChips.length > 0
      ? ` <span class="bc-action-statement__chips" data-testid="bc-action-statement-chips">${missingInlineChips
          .map((lbl) => {
            const isRed = lbl.includes('♥') || lbl.includes('♦');
            const suitCls = lbl.includes('♥')
              ? 'bc-inline-card--heart'
              : lbl.includes('♦')
                ? 'bc-inline-card--diamond'
                : lbl.includes('♣')
                  ? 'bc-inline-card--club'
                  : 'bc-inline-card--spade';
            return `<span class="bc-inline-card ${suitCls} ${isRed ? 'bc-inline-card--red' : 'bc-inline-card--black'}">${esc(lbl)}</span>`;
          })
          .join('')}</span>`
      : '';

  const isHeartsPassArrivalStmt = Boolean(
    stmt.gameId === 'hearts' && /\b(from\s+\w+|received|passed\s+3)\b/i.test(displayHeadline),
  );
  // Stage 12 `[S12A-11]`: Simultaneous Classic War clash / burn statements (`WAR BURN 2/3 · 6 AT STAKE`,
  // `I DECLARE WAR!`, `YOU WIN!`, `K♥ vs 9♠`) NEVER render a misleading single-actor `YOU` kicker!
  const isSimultaneousWarStmt = Boolean(
    stmt.gameId === 'classic_war' &&
      /\b(?:war\s*burn|declare\s*war|war\s*on|tie|at\s*stake|in\s*pot|you\s+win|wins?\s*\+|vs)\b/i.test(displayHeadline),
  );
  const effectiveRouteLabel = isHeartsPassArrivalStmt || isSimultaneousWarStmt ? '' : routeLabel;

  return `
    <aside
      class="bc-action-statement bc-action-statement--${esc(tone)} bc-action-statement--phase-${esc(stmt.phase)}${isHeartsPassArrivalStmt ? ' bc-action-statement--hearts-pass-arrival' : ''}"
      data-testid="bc-action-statement"
      data-stage6-hero-plaque="true"
      data-phase="${esc(stmt.phase)}"
      data-outcome="${esc(stmt.outcomeKind)}"
      data-tone="${esc(tone)}"
      data-game="${esc(stmt.gameId ?? '')}"
      data-actor-seat="${esc(stmt.actorSeatId ?? '')}"
      ${isHeartsPassArrivalStmt ? 'data-statement-kind="hearts_pass_arrival"' : ''}
      role="status"
      aria-live="polite"
    >
      ${effectiveRouteLabel ? `<span class="bc-action-statement__kicker">${esc(effectiveRouteLabel)}</span>` : ''}
      <span class="bc-action-statement__row"><span class="bc-action-statement__text">${renderInlineCardChipsHtml(displayHeadline)}</span>${trailingChipsHtml}</span>
    </aside>
  `;
}

function renderTvLowerThirdMarkup(
  lowerThird: BroadcastTvLowerThirdState | null | undefined,
  suppressOverlay: boolean,
): string {
  if (suppressOverlay || !lowerThird || !lowerThird.active || !lowerThird.headline.trim()) {
    return '';
  }
  const tone = lowerThird.tone ?? 'gold';
  return `
    <aside
      class="bc-tv-lower-third bc-tv-lower-third--${esc(tone)}"
      data-testid="bc-tv-lower-third"
      data-cam-id="${esc(lowerThird.cameraId)}"
      aria-live="polite"
    >
      <div class="bc-tv-lower-third__top">
        <span class="bc-live-dot" aria-hidden="true"></span>
        <span class="bc-tv-lower-third__cam">${esc(lowerThird.cameraTag)}</span>
        <span class="bc-tv-lower-third__sep" aria-hidden="true">·</span>
        <span class="bc-tv-lower-third__kicker">${esc(lowerThird.kicker)}</span>
      </div>
      <div class="bc-tv-lower-third__main">
        <span class="bc-tv-lower-third__headline">${tintRedSuitGlyphsHtml(lowerThird.headline)}</span>
        ${lowerThird.metaBadge ? `<span class="bc-tv-lower-third__meta">${tintRedSuitGlyphsHtml(lowerThird.metaBadge)}</span>` : ''}
      </div>
    </aside>
  `;
}

function renderTvStatCardMarkup(
  statCard: BroadcastChromeState['tvStatCard'],
  suppressOverlay: boolean,
  channelCode?: string | null,
  gameId?: BroadcastGameBugState['gameId'] | null,
): string {
  if (suppressOverlay || !statCard || !statCard.active || !statCard.headline?.trim()) {
    return '';
  }
  const tone = statCard.tone ?? 'gold';
  const eyebrow = String(statCard.eyebrow ?? 'LIVE STAT').trim().toUpperCase();
  const rawNetTag = channelCode ? String(channelCode).trim().toUpperCase() : 'LIVE';
  let netTag =
    rawNetTag === 'WSOC' || rawNetTag === 'WSOP'
      ? "HOLD'EM LIVE"
      : rawNetTag === 'GRN' || rawNetTag === 'GIN TV'
        ? 'GIN RUMMY'
        : rawNetTag === 'V21' || rawNetTag === 'VIP 21'
          ? 'BLACKJACK'
          : rawNetTag === 'HRTS' || rawNetTag === 'HTV'
            ? 'HEARTS'
            : rawNetTag === 'C8TV' || rawNetTag === 'C8 LIVE'
              ? 'CRAZY EIGHTS'
              : rawNetTag === 'GFTV'
                ? 'GO FISH'
                : rawNetTag === 'OMTV'
                  ? 'OLD MAID'
                  : rawNetTag;
  if ((netTag === 'WSOP' || netTag === "HOLD'EM LIVE") && gameId && gameId !== 'poker_holdem') {
    const fallbackByGame: Partial<Record<BroadcastGameBugState['gameId'], string>> = {
      classic_war: 'CLASSIC WAR',
      blackjack: 'BLACKJACK',
      hearts: 'HEARTS',
      go_fish: 'GO FISH',
      old_maid: 'OLD MAID',
      crazy_eights: 'CRAZY EIGHTS',
      gin_rummy: 'GIN RUMMY',
    };
    netTag = fallbackByGame[gameId] ?? 'LIVE';
  }
  const cleanHeadline = statCard.headline
    .trim()
    .replace(/\bYOU\s+LEADS\b/gi, 'YOU LEAD')
    .replace(/\bYOU\s+WINS\b/gi, 'YOU WIN')
    .replace(/\bYOU\s+HOLDS\b/gi, 'YOU HOLD');
  return `
    <aside
      class="bc-tv-stat-card bc-tv-stat-card--${esc(tone)}"
      data-testid="bc-tv-stat-card"
      data-stat-kind="${esc(statCard.kind)}"
      role="status"
      aria-live="polite"
    >
      <span class="bc-tv-stat-card__rail" aria-hidden="true"></span>
      <span class="bc-tv-stat-card__eyebrow">
        <span class="bc-live-dot" aria-hidden="true"></span>
        <span>${esc(netTag)} · ${esc(eyebrow)}</span>
      </span>
      <span class="bc-tv-stat-card__headline">${tintRedSuitGlyphsHtml(cleanHeadline)}</span>
    </aside>
  `;
}

function renderReactionCutawayMarkup(
  cutaway: BroadcastChromeState['reactionCutaway'],
  suppressOverlay: boolean,
): string {
  if (suppressOverlay || !cutaway || !cutaway.active || !cutaway.tag?.trim()) {
    return '';
  }
  return `
    <div
      class="bc-reaction-cutaway bc-reaction-cutaway--${esc(cutaway.expression ?? 'focus')}"
      data-testid="bc-reaction-cutaway"
      data-seat-id="${esc(cutaway.seatId)}"
      aria-live="polite"
    >
      <span class="bc-live-dot" aria-hidden="true"></span>
      <span class="bc-reaction-cutaway__label">${esc(cutaway.tag.trim().toUpperCase())}</span>
    </div>
  `;
}

/** Stage 8 Unified Heirloom Broadcast Look — always normalized to `'championship_wsop'`. */
function resolveLiveTelevisedStyle(_stateStyle: string | undefined): string {
  return 'championship_wsop';
}

function renderBroadcastWipeMarkup(
  seq: number | undefined,
  tone: string | undefined,
  televisedStyle?: string,
  transitionKind?: BroadcastTransitionKind,
): string {
  const kind: BroadcastTransitionKind = transitionKind ?? 'graphic_bar_wipe';
  if (!seq || seq <= 0 || kind === 'straight_cut') return '';
  const styleSlug = televisedStyle || 'championship_wsop';
  const innerHtml =
    kind === 'graphic_bar_wipe'
      ? '<span class="bc-broadcast-wipe__ribbon bc-broadcast-wipe__ribbon--top"></span><span class="bc-broadcast-wipe__ribbon bc-broadcast-wipe__ribbon--bot"></span>'
      : kind === 'split_slide_in'
        ? '<span class="bc-broadcast-wipe__rail bc-broadcast-wipe__rail--l"></span><span class="bc-broadcast-wipe__rail bc-broadcast-wipe__rail--r"></span>'
        : kind === 'tag_slide_out'
          ? '<span class="bc-broadcast-wipe__tagbar"></span>'
          : '';
  return `<div class="bc-broadcast-wipe bc-broadcast-wipe--${esc(tone ?? 'gold')} bc-broadcast-wipe--style-${esc(styleSlug)} bc-broadcast-wipe--kind-${esc(kind)}" data-testid="bc-broadcast-wipe" data-wipe-seq="${seq}" data-televised-style="${esc(styleSlug)}" data-transition-kind="${esc(kind)}" aria-hidden="true">${innerHtml}</div>`;
}

function renderMatchupBumperMarkup(
  bumper: BroadcastChromeState['matchupBumper'],
  suppressOverlay: boolean,
): string {
  if (suppressOverlay || !bumper || !bumper.active || !bumper.networkTitle?.trim()) {
    return '';
  }
  return `
    <div
      class="bc-matchup-bumper bc-matchup-bumper--${esc(bumper.televisedStyle ?? 'championship_wsop')}"
      data-testid="bc-matchup-bumper"
      data-action="dismiss-bumper"
      role="status"
      aria-live="polite"
    >
      <div class="bc-matchup-bumper__top">
        <span class="bc-live-dot" aria-hidden="true"></span>
        <span class="bc-matchup-bumper__net">${esc(bumper.networkTitle.trim().toUpperCase())}</span>
        ${bumper.stakesBadge ? `<span class="bc-matchup-bumper__stakes">${esc(bumper.stakesBadge.trim().toUpperCase())}</span>` : ''}
      </div>
      <div class="bc-matchup-bumper__line">${esc(String(bumper.matchupLine ?? '').trim())}</div>
      ${bumper.venueSubtitle ? `<div class="bc-matchup-bumper__sub">${esc(bumper.venueSubtitle.trim())}</div>` : ''}
    </div>
  `;
}

function renderKeyPlayBadgeMarkup(
  badge: BroadcastChromeState['keyPlayBadge'],
  suppressOverlay: boolean,
): string {
  if (suppressOverlay || !badge || !badge.active || !badge.label?.trim()) {
    return '';
  }
  return `
    <div
      class="bc-key-play-badge bc-key-play-badge--${esc(badge.tone ?? 'gold')}"
      data-testid="bc-key-play-badge"
      data-drama-kind="${esc(badge.kind)}"
      role="status"
      aria-live="polite"
    >
      <span class="bc-live-dot" aria-hidden="true"></span>
      <span>${esc(badge.label.trim().toUpperCase())}</span>
    </div>
  `;
}

export function renderBroadcastChromeMarkup(state: BroadcastChromeState): string {
  const allowShowdownCeremonyChyron = Boolean(
    state.showdown?.active &&
      !state.showdown.xrayOpen &&
      state.chyron?.priority === 'P0' &&
      state.showdown.gameId !== 'poker_holdem' &&
      state.showdown.gameId !== 'blackjack',
  );
  const allowedChyron =
    (!state.showdown?.active || allowShowdownCeremonyChyron) &&
    state.chyron &&
    isChyronAllowedForOddsMode(state.chyron, state.oddsMode)
      ? state.chyron
      : null;
  const pipActiveMarkup = Boolean(
    state.pipFeed?.active &&
      !state.showdown?.active &&
      !state.tableCam.active &&
      !state.splitScreen?.active &&
      !state.dualMonitors?.active &&
      state.cameraViewMode !== 'classic_seated' &&
      state.cameraViewMode !== 'head_turn_pov',
  );
  const pipSameSpeakerMarkup = Boolean(
    pipActiveMarkup &&
      state.banter &&
      state.banter.seatId !== 'human' &&
      state.pipFeed &&
      (state.banter.seatId === state.pipFeed.seatId || state.banter.mascotId === state.pipFeed.mascotId),
  );
  const { chyron, banter } = resolveLandscapeSlotExclusion(
    state.orientation,
    allowedChyron,
    state.banter,
  );

  const hasVisibleChyron = Boolean(
    chyron &&
      (formatBroadcastChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS) ||
        clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS)),
  );

  const suppressOverlay = Boolean(state.showdown?.active || state.tableCam.active);
  const actionStmtVisible = Boolean(
    state.actionStatement?.active && !suppressOverlay && !state.splitScreen?.active,
  );
  const suppressBanterForStage4 = Boolean(
    state.zeroWordSaladMode || actionStmtVisible,
  );
  const isNonTvViewModeMarkup =
    state.cameraViewMode === 'classic_seated' || state.cameraViewMode === 'head_turn_pov';
  const suppressLowerThirdForStage4 = Boolean(
    suppressOverlay || state.splitScreen?.active || actionStmtVisible || isNonTvViewModeMarkup,
  );
  const suppressTvLowerThirdMarkup = Boolean(
    suppressLowerThirdForStage4 ||
      (state.dualMonitors?.active && state.tvLowerThird?.cameraId !== 'cam_5_table_rail_pot'),
  );
  const kpVisibleMarkup = Boolean(
    !suppressOverlay &&
      !isNonTvViewModeMarkup &&
      !state.dualMonitors?.active &&
      state.keyPlayBadge?.active &&
      state.keyPlayBadge.label?.trim(),
  );
  const mbVisibleMarkup = Boolean(
    !suppressLowerThirdForStage4 && state.matchupBumper?.active && state.matchupBumper.networkTitle?.trim(),
  );
  const statCardSuppressedMarkup = Boolean(
    suppressLowerThirdForStage4 || Boolean(state.tvLowerThird?.active) || kpVisibleMarkup || mbVisibleMarkup,
  );

  const markupBugGameId = resolveEffectiveGameBug(state)?.gameId ?? state.gameBug?.gameId ?? state.dualMonitors?.gameId;
  // `[GAMEPLAY mh_02]`: Hearts & Crazy Eights chyrons anchor BELOW the 3-Up monitors (not in the top cornice!),
  // so NEVER hide `.bc-game-bug` during those chyrons (prevents legacy `.game-badge` `■ HEARTS NO HEARTS` peeking underneath!).
  const chyronUsesLowerSlotMarkup = Boolean(
    markupBugGameId === 'classic_war' ||
      markupBugGameId === 'old_maid' ||
      (state.dualMonitors?.active && (markupBugGameId === 'hearts' || markupBugGameId === 'crazy_eights')),
  );
  return `
    ${renderHeatAuraMarkup(state.decisionHeat, suppressOverlay)}
    ${renderStareDownVignetteMarkup(state.stareDown, suppressOverlay)}
    ${renderHeartsBrokenPulseMarkup(state)}
    ${renderOpticalPulseMarkup(state.opticalPulse, Boolean(state.showdown?.active))}
    ${renderSplitScreenSeamMarkup(state)}
    ${renderPipFeedMarkup(state)}
    ${renderDualMonitorsMarkup(state)}
    ${renderFeltMaxTickerMarkup(state.feltMaxTicker, suppressOverlay || state.cameraViewMode !== 'classic_seated')}
    ${renderActionStatementMarkup(state.actionStatement, suppressOverlay || Boolean(state.splitScreen?.active))}
    ${renderAllInEquityMarkup(state)}
    ${renderTableCueMarkup(state.tableCue, state.splitScreen?.sweatCueText, suppressOverlay)}
    ${renderViewfinderMarkup(state)}
    ${renderGameBugMarkup(state, hasVisibleChyron && !actionStmtVisible && !chyronUsesLowerSlotMarkup)}
    ${actionStmtVisible ? '' : renderChyronMarkup(chyron, state.oddsMode, state.gameBug?.gameId)}
    ${suppressBanterForStage4 ? '' : renderBanterRailMarkup(banter, state.orientation, pipSameSpeakerMarkup)}
    ${actionStmtVisible ? '' : renderActionStampMarkup(state.actionStamp, suppressOverlay)}
    ${renderTvLowerThirdMarkup(state.tvLowerThird, suppressTvLowerThirdMarkup)}
    ${renderTvStatCardMarkup(state.tvStatCard, statCardSuppressedMarkup, state.tvChannel?.code, state.gameBug?.gameId ?? state.dualMonitors?.gameId ?? null)}
    ${renderReactionCutawayMarkup(state.reactionCutaway, suppressLowerThirdForStage4 || Boolean(state.dualMonitors?.active))}
    ${renderMatchupBumperMarkup(state.matchupBumper, suppressLowerThirdForStage4)}
    ${renderKeyPlayBadgeMarkup(state.keyPlayBadge, suppressOverlay || isNonTvViewModeMarkup || actionStmtVisible || Boolean(state.splitScreen?.active) || Boolean(state.dualMonitors?.active))}
    ${renderBroadcastWipeMarkup(state.broadcastWipeSeq, state.broadcastWipeTone, resolveLiveTelevisedStyle(state.televisedStyle), state.broadcastTransitionKind)}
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
  const confs = (Array.isArray(showdown.bluffConfessions) ? showdown.bluffConfessions : [])
    .slice(0, 2)
    .map((c) => `${c?.mascotId ?? ''}:${c?.wasBluff ? 1 : 0}:${c?.caption ?? ''}`)
    .join(';');
  const steps = (Array.isArray(showdown.replaySteps) ? showdown.replaySteps : [])
    .map((s) => `${s?.turnNumber ?? 0}:${s?.label ?? ''}:${Math.round(Number(s?.winPct ?? 0))}:${s?.isTurningPoint ? 1 : 0}`)
    .join(';');
  const standingsKey = (Array.isArray(showdown.standings) ? showdown.standings : [])
    .map((s) => `${s?.name ?? ''}:${s?.score ?? 0}:${s?.deltaText ?? ''}:${s?.isWinner ? 1 : 0}`)
    .join(',');
  const trophiesKey = (Array.isArray(showdown.newlyUnlockedTitles) ? showdown.newlyUnlockedTitles : []).join(',');
  const handsKey = (Array.isArray(showdown.revealedHands) ? showdown.revealedHands : [])
    .map(
      (h) =>
        `${h?.seatName ?? ''}:${h?.mucked ? 'M' : (Array.isArray(h?.cards) ? h.cards : []).join(',')}:${h?.handRankLabel ?? ''}:${h?.isWinner ? 1 : 0}|${(Array.isArray(h?.meldGroups) ? h.meldGroups : []).map((g: readonly string[]) => (Array.isArray(g) ? g : []).join('.')).join('/')}|${(Array.isArray(h?.deadwood) ? h.deadwood : []).join(',')}`,
    )
    .join(';');
  const ginKey = showdown.ginBreakdown
    ? `${showdown.ginBreakdown.outcome ?? ''}|${showdown.ginBreakdown.knockerLabel ?? ''}|${showdown.ginBreakdown.defenderLabel ?? ''}|${showdown.ginBreakdown.layoffsLabel ?? ''}`
    : '';
  const pokerKey = showdown.pokerBreakdown
    ? `${showdown.pokerBreakdown.winningHandRank ?? ''}|${(Array.isArray(showdown.pokerBreakdown.winningCards) ? showdown.pokerBreakdown.winningCards : []).join(',')}|${showdown.pokerBreakdown.isSplitPot ? 1 : 0}|${(Array.isArray(showdown.pokerBreakdown.pots) ? showdown.pokerBreakdown.pots : []).map((p) => `${p?.label ?? ''}:${p?.amount ?? 0}:${(Array.isArray(p?.winnerNames) ? p.winnerNames : []).join('/')}`).join(';')}`
    : '';
  const bjKey = showdown.blackjackBreakdown
    ? `${showdown.blackjackBreakdown.dealerTotalText ?? ''}|${(Array.isArray(showdown.blackjackBreakdown.dealerCards) ? showdown.blackjackBreakdown.dealerCards : []).join(',')}|${showdown.blackjackBreakdown.netDeltaText ?? ''}|${(Array.isArray(showdown.blackjackBreakdown.hands) ? showdown.blackjackBreakdown.hands : []).map((h) => `${h?.handLabel ?? ''}:${h?.totalText ?? ''}:${h?.outcome ?? ''}:${h?.payoutText ?? ''}:${h?.wasDoubled ? 1 : 0}`).join(';')}`
    : '';
  const dossierKey = showdown.dossierUnlockNote
    ? typeof showdown.dossierUnlockNote === 'string'
      ? showdown.dossierUnlockNote
      : `${showdown.dossierUnlockNote.speakerName ?? ''}:${showdown.dossierUnlockNote.note}`
    : '';
  return `${oddsMode}|${showdown.gameId ?? ''}|${showdown.oldMaidMode ?? ''}|${showdown.victoryCelebration?.tier ?? ''}|${showdown.victoryCelebration?.styleId ?? ''}|${showdown.clubSettlementHeadline ?? ''}|${showdown.resultStageBeat ?? 'result_strip'}|${showdown.payoutLabel ?? ''}|${showdown.bountyLabel ?? ''}|${showdown.tapeBreakdownLine ?? ''}|${showdown.hotStreakMultiplier ?? 1}|${showdown.lastHandCareerDelta ?? ''}|${showdown.careerBankrollAfter ?? ''}|${showdown.careerTierLabel ?? ''}|${showdown.matchHighlight ?? ''}|${showdown.suppressRedundantCardPills ? 1 : 0}|${showdown.fourColorSuits ? 1 : 0}|${showdown.winnerLabel}|${showdown.scoreSummary}|${showdown.canDealNextHand ? 1 : 0}|${showdown.isMatchOver ? 1 : 0}|${showdown.showMatchActions ? 1 : 0}|${showdown.xrayOpen ? 1 : 0}|${tp}|${confs}|${dossierKey}|${steps}|${standingsKey}|${trophiesKey}|${handsKey}|${ginKey}|${pokerKey}|${bjKey}`;
}

export class BroadcastChrome {
  private host: HTMLElement | null = null;
  private rootEl: HTMLDivElement | null = null;
  private heatAuraSlot: HTMLDivElement | null = null;
  private stareDownSlot: HTMLDivElement | null = null;
  private heartsPulseSlot: HTMLDivElement | null = null;
  private opticalPulseSlot: HTMLDivElement | null = null;
  private splitSeamSlot: HTMLDivElement | null = null;
  private pipSlot: HTMLDivElement | null = null;
  private dualMonitorsSlot: HTMLDivElement | null = null;
  private feltMaxTickerSlot: HTMLDivElement | null = null;
  private allInEquitySlot: HTMLDivElement | null = null;
  private tableCueSlot: HTMLDivElement | null = null;
  private viewfinderSlot: HTMLDivElement | null = null;
  private gameBugSlot: HTMLDivElement | null = null;
  private chyronSlot: HTMLDivElement | null = null;
  private banterSlot: HTMLDivElement | null = null;
  private actionStampSlot: HTMLDivElement | null = null;
  private actionStatementSlot: HTMLDivElement | null = null;
  private tvLowerThirdSlot: HTMLDivElement | null = null;
  private tvStatCardSlot: HTMLDivElement | null = null;
  private reactionCutawaySlot: HTMLDivElement | null = null;
  private matchupBumperSlot: HTMLDivElement | null = null;
  private keyPlayBadgeSlot: HTMLDivElement | null = null;
  private broadcastWipeSlot: HTMLDivElement | null = null;
  private tableCamBtn: HTMLButtonElement | null = null;
  private tableCamLockDot: HTMLSpanElement | null = null;
  private showdownSlot: HTMLDivElement | null = null;

  private lastHeatAuraKey = '';
  private lastStareDownKey = '';
  private lastHeartsPulseKey = '';
  private lastOpticalPulseKey = '';
  private lastSplitSeamKey = '';
  private lastPipKey = '';
  private lastDualMonitorsKey = '';
  private lastFeltMaxTickerKey = '';
  private lastScissorEmitKey = '';
  private lastAllInEquityKey = '';
  private lastTableCueKey = '';
  private lastViewfinderKey = '';
  private lastGameBugKey = '';
  private lastReverseFlashSeq = 0;
  private lastPokerPotAmount = 0;
  private lastChyronKey = '';
  private lastBanterKey = '';
  private lastActionStampKey = '';
  private lastActionStatementKey = '';
  private lastTvLowerThirdKey = '';
  private lastTvStatCardKey = '';
  private lastReactionCutawayKey = '';
  private lastMatchupBumperKey = '';
  private lastKeyPlayBadgeKey = '';
  private lastBroadcastWipeSeq = 0;
  private lastShowdownKey = '';
  private manualSkippedShowdownSig = '';

  private callbacks: BroadcastChromeCallbacks;
  private lastState: BroadcastChromeState | null = null;
  private activeTableCamPointerId: number | null = null;
  private activeRifflePointerId: number | null = null;
  private windowPointerBound = false;
  private bodyClassObserver: MutationObserver | null = null;
  private popoverObserver: MutationObserver | null = null;
  private slowMoReplayTimer: ReturnType<typeof setInterval> | null = null;
  private slowMoReplayIndex = 0;
  private lastEmittedPipRect: BroadcastNormalizedScissorRect | null = null;
  private lastEmittedDualRects: Array<{ seatId: string; rectNorm: BroadcastNormalizedScissorRect }> = [];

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

    this.heatAuraSlot = makeSlot('heatAura');
    this.stareDownSlot = makeSlot('stareDown');
    this.heartsPulseSlot = makeSlot('heartsPulse');
    this.opticalPulseSlot = makeSlot('opticalPulse');
    this.splitSeamSlot = makeSlot('splitSeam');
    this.pipSlot = makeSlot('pipFeed');
    this.dualMonitorsSlot = makeSlot('dualMonitors');
    this.feltMaxTickerSlot = makeSlot('feltMaxTicker');
    this.allInEquitySlot = makeSlot('allInEquity');
    this.tableCueSlot = makeSlot('tableCue');
    this.viewfinderSlot = makeSlot('viewfinder');
    this.gameBugSlot = makeSlot('gameBug');
    this.chyronSlot = makeSlot('chyron');
    this.banterSlot = makeSlot('banter');
    this.actionStampSlot = makeSlot('actionStamp');
    this.actionStatementSlot = makeSlot('actionStatement');
    this.tvLowerThirdSlot = makeSlot('tvLowerThird');
    this.tvStatCardSlot = makeSlot('tvStatCard');
    this.reactionCutawaySlot = makeSlot('reactionCutaway');
    this.matchupBumperSlot = makeSlot('matchupBumper');
    this.keyPlayBadgeSlot = makeSlot('keyPlayBadge');
    this.broadcastWipeSlot = makeSlot('broadcastWipe');
    this.showdownSlot = makeSlot('showdown');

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

    el.appendChild(this.heatAuraSlot);
    el.appendChild(this.stareDownSlot);
    el.appendChild(this.heartsPulseSlot);
    el.appendChild(this.opticalPulseSlot);
    el.appendChild(this.splitSeamSlot);
    el.appendChild(this.pipSlot);
    el.appendChild(this.dualMonitorsSlot);
    el.appendChild(this.feltMaxTickerSlot);
    el.appendChild(this.allInEquitySlot);
    el.appendChild(this.tableCueSlot);
    el.appendChild(this.viewfinderSlot);
    el.appendChild(this.gameBugSlot);
    el.appendChild(this.chyronSlot);
    el.appendChild(this.banterSlot);
    el.appendChild(this.actionStampSlot);
    el.appendChild(this.actionStatementSlot);
    el.appendChild(this.tvLowerThirdSlot);
    el.appendChild(this.tvStatCardSlot);
    el.appendChild(this.reactionCutawaySlot);
    el.appendChild(this.matchupBumperSlot);
    el.appendChild(this.keyPlayBadgeSlot);
    el.appendChild(this.broadcastWipeSlot);
    el.appendChild(camBtn);
    el.appendChild(this.showdownSlot);

    el.addEventListener('pointerdown', this.handlePointerDown);
    el.addEventListener('click', this.handleClick);
    el.addEventListener('keydown', this.handleKeyDown);
    host.appendChild(el);
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.body) {
      this.bodyClassObserver = new MutationObserver(() => {
        this.syncModalScissorSuppression();
      });
      this.bodyClassObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-folio-open'],
      });
      const uiRootEl = document.getElementById('ui-root');
      const modalRootEl = document.getElementById('modal-root');
      if (uiRootEl || modalRootEl) {
        this.popoverObserver = new MutationObserver(() => {
          this.syncModalScissorSuppression();
        });
        if (uiRootEl) {
          this.popoverObserver.observe(uiRootEl, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'hidden'],
          });
        }
        if (modalRootEl) {
          this.popoverObserver.observe(modalRootEl, {
            attributes: true,
            attributeFilter: ['class', 'hidden'],
          });
        }
      }
    }

    this.host = host;
    this.rootEl = el;
    this.lastHeatAuraKey = '';
    this.lastStareDownKey = '';
    this.lastHeartsPulseKey = '';
    this.lastOpticalPulseKey = '';
    this.lastSplitSeamKey = '';
    this.lastPipKey = '';
    this.lastDualMonitorsKey = '';
    this.lastFeltMaxTickerKey = '';
    this.lastScissorEmitKey = '';
    this.lastAllInEquityKey = '';
    this.lastTableCueKey = '';
    this.lastViewfinderKey = '';
    this.lastGameBugKey = '';
    this.lastReverseFlashSeq = 0;
    this.lastPokerPotAmount = 0;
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
    this.rootEl.dataset.cameraViewMode = state.cameraViewMode ?? 'tv_broadcast';
    this.rootEl.dataset.heroParticipation = state.heroParticipationState ?? 'active';
    this.rootEl.dataset.zeroWordSalad = state.zeroWordSaladMode ? 'true' : 'false';
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.cameraViewMode = state.cameraViewMode ?? 'tv_broadcast';
    }
    this.rootEl.dataset.showdown = state.showdown?.active
      ? state.showdown.xrayOpen
        ? 'xray'
        : 'active'
      : 'off';
    if (state.gameBug?.gameId || state.tvNetworkTheme) {
      const netId = state.tvNetworkTheme ?? state.gameBug!.gameId;
      this.rootEl.dataset.gameVibe = netId;
      this.rootEl.dataset.networkTheme = netId;
    } else {
      delete this.rootEl.dataset.gameVibe;
      delete this.rootEl.dataset.networkTheme;
    }
    const tvStyle = state.tvBroadcastStyle ?? 'sports_network_live';
    const televisedStyle = state.televisedStyle || resolveLiveTelevisedStyle(undefined);
    this.rootEl.dataset.tvStyle = tvStyle;
    this.rootEl.dataset.televisedStyle = televisedStyle;
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.tvStyle = tvStyle;
      document.body.dataset.televisedStyle = televisedStyle;
    }

    const heatTier = state.tableHeatTier ?? state.momentum?.tableHeatTier ?? 0;
    this.rootEl.dataset.tableHeat = String(heatTier);
    this.rootEl.classList.toggle('is-table-heat', heatTier >= 2);
    if (typeof document !== 'undefined' && document.body) {
      if (heatTier >= 3) {
        document.body.dataset.tableHeat = 'molten';
      } else if (heatTier === 2) {
        document.body.dataset.tableHeat = 'hot';
      } else if (heatTier === 1) {
        document.body.dataset.tableHeat = 'warm';
      } else {
        delete document.body.dataset.tableHeat;
      }
    }

    this.syncTableCamButton(state);

    const dh = state.decisionHeat;
    const dhSuppressed = Boolean(state.showdown?.active || state.tableCam.active);
    const dhKey =
      dh && !dhSuppressed && dh.heatAuraKind !== 'none' && dh.heatIntensity01 > 0
        ? `${dh.heatAuraKind}:${dh.escalationTier}:${Math.round(dh.heatIntensity01 * 20)}`
        : 'off';
    if (this.heatAuraSlot && dhKey !== this.lastHeatAuraKey) {
      this.lastHeatAuraKey = dhKey;
      this.heatAuraSlot.innerHTML = renderHeatAuraMarkup(dh, dhSuppressed);
    }

    const sdVigKey =
      state.stareDown?.active && !dhSuppressed ? `on:${state.stareDown.targetSeatId}` : 'off';
    if (this.stareDownSlot && sdVigKey !== this.lastStareDownKey) {
      this.lastStareDownKey = sdVigKey;
      this.stareDownSlot.innerHTML = renderStareDownVignetteMarkup(state.stareDown, dhSuppressed);
    }

    const hpKey =
      state.heartsBrokenPulseActive && !state.showdown?.active
        ? `on:${state.heartsBrokenPulseSeq ?? 1}`
        : 'off';
    if (this.heartsPulseSlot && hpKey !== this.lastHeartsPulseKey) {
      this.lastHeartsPulseKey = hpKey;
      this.heartsPulseSlot.innerHTML = renderHeartsBrokenPulseMarkup(state);
    }
    const op = state.opticalPulse;
    const opKey =
      op && !state.showdown?.active && op.kind !== 'hearts_dread'
        ? `${op.kind}:${op.seq}:${op.escalationTier}:${op.suitAccent ?? ''}`
        : 'off';
    if (this.opticalPulseSlot && opKey !== this.lastOpticalPulseKey) {
      this.lastOpticalPulseKey = opKey;
      this.opticalPulseSlot.innerHTML = renderOpticalPulseMarkup(op, Boolean(state.showdown?.active));
    }

    const liveBodyPresetNow =
      typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? '').trim() : '';
    const bodyBlocksSplit = state.cameraViewMode === 'classic_seated';
    const splitActive =
      Boolean(state.splitScreen?.active) &&
      !bodyBlocksSplit &&
      !state.showdown?.active &&
      !state.tableCam.active;
    const splitMode = state.splitScreen?.mode ?? 'rival_vs_felt';
    const eqVisible = hasVisibleAllInEquity(state);
    this.rootEl.dataset.fourColor = resolveBroadcastFourColorActive(state) ? '1' : '0';
    this.rootEl.dataset.splitScreen = splitActive ? splitMode : 'off';
    if (typeof document !== 'undefined' && document.body) {
      if (splitActive) {
        document.body.dataset.splitScreenMode = splitMode;
      } else {
        delete document.body.dataset.splitScreenMode;
      }
    }
    const diagCutForKey =
      state.splitScreen?.splitLayout === 'diagonal'
        ? (state.splitScreen.diagonalCutLineNorm ??
            solveDiagonalSplitCutLine(
              state.orientation,
              state.tableCam.viewportWidth,
              state.tableCam.viewportHeight,
            ))
        : null;
    const splitDiagStmtKey =
      state.splitScreen?.splitLayout === 'diagonal' && state.actionStatement?.active
        ? `${state.actionStatement.seq}:${state.actionStatement.phase}:${state.actionStatement.headline}:${state.actionStatement.responseHeadline ?? ''}`
        : '';
    const splitKey = splitActive
      ? `on:${state.orientation}|${splitMode}|${state.splitScreen?.splitLayout ?? 'auto'}|${state.splitScreen?.diagonalStyle ?? ''}|${state.pokerStreet ?? ''}|${diagCutForKey ? `${diagCutForKey.x0},${diagCutForKey.y0},${diagCutForKey.x1},${diagCutForKey.y1}` : ''}|${splitDiagStmtKey}|${eqVisible ? 1 : 0}|${state.splitScreen?.headline ?? ''}|${state.splitScreen?.subHeadline ?? ''}|${state.splitScreen?.equityLabel ?? ''}|${state.splitScreen?.primaryTag ?? ''}|${state.splitScreen?.secondaryTag ?? ''}|${state.splitScreen?.primaryName ?? ''}|${state.splitScreen?.secondaryName ?? ''}|${state.splitScreen?.primaryWinPct ?? ''}|${state.splitScreen?.secondaryWinPct ?? ''}|${state.splitScreen?.primaryBpm ?? ''}|${state.splitScreen?.secondaryBpm ?? ''}|${state.splitScreen?.primaryBluffIndexLabel ?? ''}|${state.splitScreen?.secondaryBluffIndexLabel ?? ''}|${(state.splitScreen?.primaryCards ?? []).join(',')}|${(state.splitScreen?.secondaryCards ?? []).join(',')}|${(state.splitScreen?.boardCards ?? []).join(',')}|${(state.splitScreen?.spectatorXRayCards ?? []).join(',')}|${state.splitScreen?.neededOutsSummary ?? ''}|${state.splitScreen?.potLabel ?? ''}`
      : 'off';
    if (this.splitSeamSlot && splitKey !== this.lastSplitSeamKey) {
      this.lastSplitSeamKey = splitKey;
      this.splitSeamSlot.innerHTML = renderSplitScreenSeamMarkup(state);
    }

    const matchupBumperLiveEarly = Boolean(
      !state.showdown?.active &&
        !state.tableCam.active &&
        !splitActive &&
        !(state.actionStatement?.active && state.actionStatement.headline?.trim()) &&
        state.matchupBumper?.active &&
        state.matchupBumper.networkTitle?.trim(),
    );
    const liveSafeInsets = measureLiveBroadcastSafeAreaInsets(state.safeAreaInsets);
    const multiRectsFallback = solveBroadcastMultiFeedRects(
      state.orientation,
      state.tableCam.viewportWidth,
      state.tableCam.viewportHeight,
      liveSafeInsets,
    );
    const pipSeatNormDom = String(state.pipFeed?.seatId ?? '').trim().toLowerCase();
    const pipMainSeatNormDom = String(state.pipFeed?.mainSeatId ?? '').trim().toLowerCase();
    const camFocusSeatNormDom = String(state.mainCameraFocusSeatId ?? '').trim().toLowerCase();
    const pipDuplicatesMainFocusDom = Boolean(
      pipSeatNormDom &&
        ((pipMainSeatNormDom && pipSeatNormDom === pipMainSeatNormDom) ||
          (camFocusSeatNormDom && pipSeatNormDom === camFocusSeatNormDom)),
    );
    const allowShowdownPipDom = Boolean(
      state.showdown?.active && !state.showdown.xrayOpen && state.pipFeed?.showdownReaction,
    );
    const pipActive = Boolean(
      state.pipFeed?.active &&
        !pipDuplicatesMainFocusDom &&
        (!state.showdown?.active || allowShowdownPipDom) &&
        !state.tableCam.active &&
        !splitActive &&
        !state.dualMonitors?.active &&
        state.cameraViewMode !== 'classic_seated' &&
        state.cameraViewMode !== 'head_turn_pov' &&
        !matchupBumperLiveEarly,
    );
    const rawPipRect = pipActive ? (state.pipFeed!.rectNorm ?? multiRectsFallback.pipWindowRectNorm) : null;
    const pipRect = rawPipRect
      ? {
          ...rawPipRect,
          y: Math.max(rawPipRect.y, multiRectsFallback.pipWindowRectNorm.y),
        }
      : null;
    this.rootEl.dataset.pipActive = pipActive ? 'true' : 'false';
    const pipPixelWidth =
      pipActive && pipRect
        ? Math.round(pipRect.w * (state.tableCam.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 448)))
        : 0;
    const pipPixelBottom =
      pipActive && pipRect
        ? Math.round((pipRect.y + pipRect.h) * (state.tableCam.viewportHeight || (typeof window !== 'undefined' ? window.innerHeight : 998)))
        : 0;
    this.rootEl.style.setProperty('--bc-pip-w', `${pipPixelWidth}px`);
    this.rootEl.style.setProperty('--bc-pip-bottom', `${pipPixelBottom}px`);
    if (typeof document !== 'undefined' && document.body) {
      if (pipActive) {
        document.body.dataset.broadcastPipActive = '1';
        document.body.dataset.bcPip = '1';
      } else {
        delete document.body.dataset.broadcastPipActive;
        delete document.body.dataset.bcPip;
      }
    }
    const pipKey =
      pipActive && state.pipFeed && pipRect
        ? `on:${state.actionStatement?.active ? 1 : 0}|${state.pipFeed.seatId}|${state.pipFeed.mascotId}|${state.pipFeed.name}|${state.pipFeed.statusLabel}|${state.pipFeed.temperament ?? ''}|${state.pipFeed.temperamentLabel ?? ''}|${state.pipFeed.heartRateBpm ?? ''}|${pipRect.x},${pipRect.y},${pipRect.w},${pipRect.h}|${state.pipFeed.askBanner?.askerName ?? ''}|${state.pipFeed.askBanner?.questionText ?? ''}|${state.pipFeed.askBanner?.subline ?? ''}|${state.pipFeed.askBanner?.outcomeLabel ?? ''}|${state.pipFeed.askBanner?.outcomeTone ?? ''}`
        : 'off';
    if (this.pipSlot) {
      if (!pipActive) {
        this.lastPipKey = 'off';
        if (this.pipSlot.childElementCount > 0 || this.pipSlot.innerHTML !== '') {
          this.pipSlot.innerHTML = '';
        }
      } else if (pipKey !== this.lastPipKey) {
        this.lastPipKey = pipKey;
        this.pipSlot.innerHTML = renderPipFeedMarkup(state, pipRect);
      }
    }

    const allowShowdownDualDom = Boolean(
      state.showdown?.active &&
        (state.dualMonitors?.mode === 'showdown_reaction' ||
          ((state.dualMonitors?.gameId === 'poker_holdem' ||
            state.dualMonitors?.gameId === 'blackjack' ||
            state.dualMonitors?.gameId === 'hearts' ||
            state.dualMonitors?.gameId === 'crazy_eights' ||
            state.dualMonitors?.gameId === 'go_fish') &&
            state.dualMonitors?.mode === 'studio_strip')),
    );
    const allowInteractiveTargetDualDom = Boolean(
      state.dualMonitors?.active &&
        (state.dualMonitors.mode === 'interactive_target' ||
          (state.dualMonitors.gameId === 'go_fish' && !state.dualMonitors.mode)),
    );
    const bodyBlocksDualMonitors =
      !allowShowdownDualDom &&
      !allowInteractiveTargetDualDom &&
      (liveBodyPresetNow === 'cold_open' ||
        liveBodyPresetNow === 'iso_actor_0deg' ||
        liveBodyPresetNow === 'calm_tell_closeup' ||
        liveBodyPresetNow === 'wsop_rail_holecam' ||
        liveBodyPresetNow === 'table_rail_pot_cam' ||
        liveBodyPresetNow === 'chip_rail_macro' ||
        liveBodyPresetNow === 'split_screen_duel');
    const dualActive = Boolean(
      state.dualMonitors?.active &&
        (!state.showdown?.active || allowShowdownDualDom) &&
        !bodyBlocksDualMonitors &&
        !state.tableCam.active &&
        !splitActive &&
        state.cameraViewMode !== 'classic_seated' &&
        state.cameraViewMode !== 'head_turn_pov',
    );
    const dualFeedList = dualActive && state.dualMonitors ? state.dualMonitors.feeds.slice(0, 5) : [];
    const dualFallbackArr =
      state.dualMonitors?.mode === 'corner_loupes'
        ? multiRectsFallback.cornerLoupesRectsNorm
        : state.dualMonitors?.mode === 'redzone_mosaic'
          ? dualFeedList.length <= 3
            ? multiRectsFallback.redzoneMosaicThreeRectsNorm
            : multiRectsFallback.redzoneMosaicRectsNorm
          : dualFeedList.length >= 5
            ? multiRectsFallback.quintWindowRectsNorm
            : dualFeedList.length === 4
              ? multiRectsFallback.quadWindowRectsNorm
              : dualFeedList.length === 3
                ? multiRectsFallback.tripleWindowRectsNorm
                : multiRectsFallback.dualWindowRectsNorm;
    const dualRectEntries: Array<{ seatId: string; rectNorm: BroadcastNormalizedScissorRect }> =
      dualActive && state.dualMonitors
        ? dualFeedList.map((f, idx) => {
            const fb = dualFallbackArr[idx] ?? dualFallbackArr[dualFallbackArr.length - 1];
            const rawDual = f.rectNorm ?? fb;
            return {
              seatId: f.seatId,
              rectNorm: {
                ...rawDual,
                y: Math.max(rawDual.y, fb.y),
              },
            };
          })
        : [];
    const monitorsBottomPct =
      dualRectEntries.length > 0
        ? Math.max(...dualRectEntries.map((e) => (e.rectNorm.y + e.rectNorm.h) * 100))
        : 0;
    this.rootEl.dataset.dualMonitors = dualActive ? 'true' : 'false';
    this.rootEl.dataset.monitorCount = String(dualRectEntries.length);
    const clutchSpotNow = typeof state.clutchSpotlightLevel01 === 'number' ? state.clutchSpotlightLevel01 : 0;
    this.rootEl.dataset.clutchActive = clutchSpotNow > 0 ? 'true' : 'false';
    if (monitorsBottomPct > 0) {
      this.rootEl.style.setProperty('--bc-monitors-bottom', `${monitorsBottomPct.toFixed(2)}%`);
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.style.setProperty('--bc-monitors-bottom', `${monitorsBottomPct.toFixed(2)}%`);
      }
    } else {
      this.rootEl.style.removeProperty('--bc-monitors-bottom');
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.style.removeProperty('--bc-monitors-bottom');
      }
    }
    if (typeof document !== 'undefined' && document.body) {
      if (dualActive) {
        document.body.dataset.broadcastDualMonitors = '1';
      } else {
        delete document.body.dataset.broadcastDualMonitors;
      }
      const hasInteractiveGoFishMonitors = Boolean(
        dualActive &&
          state.dualMonitors?.gameId === 'go_fish' &&
          (state.dualMonitors.mode ?? 'interactive_target') === 'interactive_target' &&
          dualFeedList.some((f) => f.isTargetable),
      );
      if (hasInteractiveGoFishMonitors) {
        document.body.dataset.broadcastInteractiveGofish = '1';
      } else {
        delete document.body.dataset.broadcastInteractiveGofish;
      }
    }
    const hasAnchoredMonitorBubbleNow = Boolean(
      dualActive &&
        state.dualMonitors &&
        (state.dualMonitors.gameId === 'poker_holdem' || state.dualMonitors.gameId === 'go_fish') &&
        dualFeedList.some((f) => Boolean(f.speechBubbleText)),
    );
    const isRoutineCpuMonitorStmtCovered = Boolean(
      hasAnchoredMonitorBubbleNow &&
        state.actionStatement?.active &&
        (state.actionStatement.gameId === 'poker_holdem' || state.actionStatement.gameId === 'go_fish') &&
        state.actionStatement.actorSeatId !== 'human' &&
        state.actionStatement.actorSeatId !== 'table' &&
        state.actionStatement.outcomeKind !== 'special' &&
        state.actionStatement.outcomeKind !== 'win',
    );
    const actionStmtSuppressed = Boolean(
      state.showdown?.active || state.tableCam.active || splitActive || isRoutineCpuMonitorStmtCovered,
    );
    const actionStmtActive = Boolean(!actionStmtSuppressed && state.actionStatement?.active);
    this.rootEl.dataset.hasActionStatement = actionStmtActive ? 'true' : 'false';
    if (typeof document !== 'undefined' && document.body) {
      if (actionStmtActive) {
        document.body.dataset.heroActionPlaque = 'active';
      } else {
        delete document.body.dataset.heroActionPlaque;
      }
      if (state.cameraBudget?.stickyStageActive) {
        document.body.dataset.stickyStageActive = 'true';
      } else {
        delete document.body.dataset.stickyStageActive;
      }
    }
    const livePrimaryCtaTxt =
      dualActive && state.dualMonitors?.gameId === 'go_fish' && typeof document !== 'undefined'
        ? (
            document.querySelector<HTMLElement>(
              '[data-testid="console-primary-cta"], .parlor-table-chrome .primary-cta-btn, .parlor-table-chrome button.primary-action, [data-testid="primary-action-btn"]',
            )?.textContent ?? ''
          )
            .replace(/\s+/g, ' ')
            .trim()
        : '';
    const livePondWaitKey = Boolean(
      state.dualMonitors?.awaitingPondTap || /^draw\s+(?:from\s+)?pond\b|^go\s+fish\b/i.test(livePrimaryCtaTxt),
    );
    const dualKey =
      dualActive && state.dualMonitors
        ? `on:${state.orientation}|${state.tableCam.viewportWidth}x${state.tableCam.viewportHeight}|${dualFeedList.length}|${actionStmtActive ? 1 : 0}|${livePondWaitKey ? 1 : 0}|${livePrimaryCtaTxt}|${state.dualMonitors.isCpuTurnActive ? 1 : 0}|${state.dualMonitors.activeThinkingSeatId ?? ''}|${state.dualMonitors.exchangeStripText ?? ''}|${state.dualMonitors.exchangeStripTone ?? ''}|${state.dualMonitors.fishedWishBanner ?? ''}|${state.dualMonitors.askArrow ? `${state.dualMonitors.askArrow.fromSeatId}>${state.dualMonitors.askArrow.toSeatId}:${state.dualMonitors.askArrow.rankLabel ?? ''}:${state.dualMonitors.askArrow.outcome}` : ''}|${state.dualMonitors.gameId}|${state.dualMonitors.mode ?? 'interactive_target'}|${state.dualMonitors.promptTitle}|${state.dualMonitors.promptSubtitle ?? ''}|${state.dualMonitors.tickerText ?? ''}|${dualFeedList
            .map((f, idx) => {
              const r = dualRectEntries[idx]?.rectNorm;
              return `${f.seatId}:${f.mascotId}:${f.statLine}:${f.subtitle ?? ''}:${f.askButtonLabel}:${f.temperament ?? ''}:${f.memoryClue ?? ''}:${f.roleBadge ?? ''}:${f.streetActionKind ?? ''}:${f.streetActionLabel ?? ''}:${f.reactionEmotion ?? ''}:${f.reactionLabel ?? ''}:${f.speechBubbleText ?? ''}:${f.speechBubbleTone ?? ''}:${f.isTargetable ? 1 : 0}:${f.isSelected ? 1 : 0}:${f.isFolded ? 1 : 0}:${f.isAllIn ? 1 : 0}:${f.isDanger ? 1 : 0}:${f.isThinking ? 1 : 0}:${f.isSpeaking ? 1 : 0}:${f.isShaking ? 1 : 0}:${f.isGoldFlash ? 1 : 0}:${f.isStareDown ? 1 : 0}:${r ? `${r.x},${r.y},${r.w},${r.h}` : ''}`;
            })
            .join(';')}`
        : 'off';
    const prevDualWasOff = this.lastDualMonitorsKey === 'off';
    if (this.dualMonitorsSlot) {
      if (!dualActive) {
        if (this.lastDualMonitorsKey !== 'off') {
          this.lastScissorEmitKey = '';
        }
        this.lastDualMonitorsKey = 'off';
        if (this.dualMonitorsSlot.childElementCount > 0 || this.dualMonitorsSlot.innerHTML !== '') {
          this.dualMonitorsSlot.innerHTML = '';
        }
      } else if (dualKey !== this.lastDualMonitorsKey) {
        if (prevDualWasOff) {
          this.lastScissorEmitKey = '';
        }
        this.lastDualMonitorsKey = dualKey;
        this.dualMonitorsSlot.innerHTML = renderDualMonitorsMarkup(
          state,
          dualRectEntries.map((e) => e.rectNorm),
        );
      }
    }

    const feltMaxActive = Boolean(
      state.cameraViewMode === 'classic_seated' &&
        state.feltMaxTicker?.active &&
        !state.showdown?.active &&
        !state.tableCam.active,
    );
    const feltMaxHasInteractiveGoFish = Boolean(
      feltMaxActive &&
        state.feltMaxTicker?.gameId === 'go_fish' &&
        state.feltMaxTicker.seats.some((s) => s.isTargetable),
    );
    if (typeof document !== 'undefined' && document.body) {
      if (feltMaxActive) {
        document.body.dataset.broadcastFeltMax = '1';
      } else {
        delete document.body.dataset.broadcastFeltMax;
      }
      if (feltMaxHasInteractiveGoFish) {
        document.body.dataset.broadcastInteractiveGofish = '1';
      }
    }
    const fmKey =
      feltMaxActive && state.feltMaxTicker
        ? `on:${state.orientation}|${state.feltMaxTicker.gameId}|${state.feltMaxTicker.modeBadge}|${state.feltMaxTicker.promptOrPurseText ?? ''}|${state.feltMaxTicker.seats
            .map(
              (s) =>
                `${s.seatId}:${s.name}:${s.statText}:${s.actionOrMemoryText ?? ''}:${s.bankStatusText ?? ''}:${s.isActiveTurn ? 1 : 0}:${s.isTargetable ? 1 : 0}:${s.isSelectedTarget ? 1 : 0}:${s.isFolded ? 1 : 0}:${s.isDanger ? 1 : 0}`,
            )
            .join(';')}`
        : 'off';
    if (this.feltMaxTickerSlot && fmKey !== this.lastFeltMaxTickerKey) {
      this.lastFeltMaxTickerKey = fmKey;
      this.feltMaxTickerSlot.innerHTML = renderFeltMaxTickerMarkup(state.feltMaxTicker, !feltMaxActive);
    }

    const stmt = state.actionStatement;
    const stmtKey =
      actionStmtActive && stmt
        ? `on:${stmt.seq}|${stmt.phase}|${stmt.tone}|${stmt.outcomeKind}|${stmt.actorName}|${stmt.targetName ?? ''}|${stmt.headline}|${stmt.responseHeadline ?? ''}|${(stmt.inlineCardLabels ?? []).join(',')}|${dualActive ? 1 : 0}|${dualFeedList.length}`
        : 'off';
    if (this.actionStatementSlot && stmtKey !== this.lastActionStatementKey) {
      this.lastActionStatementKey = stmtKey;
      this.actionStatementSlot.innerHTML = renderActionStatementMarkup(stmt, actionStmtSuppressed);
    }

    const suppressStamp = Boolean(state.showdown?.active || state.tableCam.active || actionStmtActive);
    const stampKey =
      !suppressStamp && state.actionStamp?.active
        ? `on:${state.actionStamp.actorName}|${state.actionStamp.actionText}|${state.actionStamp.tone ?? 'gold'}`
        : 'off';
    if (this.actionStampSlot && stampKey !== this.lastActionStampKey) {
      this.lastActionStampKey = stampKey;
      this.actionStampSlot.innerHTML = renderActionStampMarkup(state.actionStamp, suppressStamp);
    }

    this.lastEmittedPipRect = pipRect ? { ...pipRect } : null;
    this.lastEmittedDualRects = dualRectEntries.map((e) => ({
      seatId: e.seatId,
      rectNorm: { ...e.rectNorm },
    }));
    this.syncModalScissorSuppression();

    const eq = state.allInEquity;
    const eqKey =
      eqVisible && eq
        ? `${splitActive ? 'sp' : 'fl'}|${eq.street}|${eq.dramaTone ?? ''}|${eq.outsOwnerRole ?? ''}|${eq.outsOwnerName ?? ''}|${eq.leaderFlipped ? 1 : 0}|${eq.pulseSeq ?? 0}|${eq.tiePct ?? 0}|${eq.outsCallout ?? ''}|${eq.rows.map((r) => `${r.name}:${r.equityPct}:${(r.cards ?? []).join(',')}`).join(',')}`
        : 'off';
    if (this.allInEquitySlot && eqKey !== this.lastAllInEquityKey) {
      this.lastAllInEquityKey = eqKey;
      this.allInEquitySlot.innerHTML = renderAllInEquityMarkup(state);
    }

    const cueKind = state.tableCue?.kind ?? (state.splitScreen?.sweatCueText ? 'river_sweat' : '');
    const cueLabel = state.tableCue?.label ?? state.splitScreen?.sweatCueText ?? '';
    const cueKey = !dhSuppressed && cueKind && cueLabel ? `${cueKind}|${cueLabel}` : 'off';
    if (this.tableCueSlot && cueKey !== this.lastTableCueKey) {
      this.lastTableCueKey = cueKey;
      this.tableCueSlot.innerHTML = renderTableCueMarkup(
        state.tableCue,
        state.splitScreen?.sweatCueText,
        dhSuppressed,
      );
    }

    const vfKey = state.tableCam.active
      ? `${state.tableCam.mode}|${state.tableCam.tallyLabel}`
      : 'off';
    if (this.viewfinderSlot && vfKey !== this.lastViewfinderKey) {
      this.lastViewfinderKey = vfKey;
      this.viewfinderSlot.innerHTML = renderViewfinderMarkup(state);
    }

    const allowShowdownCeremonyChyron = Boolean(
      state.showdown?.active &&
        !state.showdown.xrayOpen &&
        state.chyron?.priority === 'P0' &&
        state.showdown.gameId !== 'poker_holdem' &&
        state.showdown.gameId !== 'blackjack',
    );
    const allowedChyron =
      (!state.showdown?.active || allowShowdownCeremonyChyron) &&
      state.chyron &&
      isChyronAllowedForOddsMode(state.chyron, state.oddsMode)
        ? state.chyron
        : null;
    const { chyron: rawChyron, banter: rawSlotBanter } = resolveLandscapeSlotExclusion(
      state.orientation,
      allowedChyron,
      state.banter,
    );
    const chyron = actionStmtActive ? null : rawChyron;
    const banter =
      state.zeroWordSaladMode || actionStmtActive ? null : rawSlotBanter;
    const hasVisibleChyron = Boolean(
      chyron &&
        (clampChyronBadge(chyron.badge, CHYRON_MAX_BADGE_CHARS) ||
          clampChyronDetail(chyron.detail, CHYRON_MAX_DETAIL_CHARS)),
    );
    this.rootEl.dataset.hasChyron = hasVisibleChyron ? 'true' : 'false';
    this.rootEl.dataset.escalationTier = String(state.momentum?.escalationTier ?? 0);

    const bug: BroadcastGameBugState | null = resolveEffectiveGameBug(state);
    const chyronUsesLowerSlot = Boolean(
      bug?.gameId === 'classic_war' ||
        bug?.gameId === 'old_maid' ||
        (state.dualMonitors?.active && (bug?.gameId === 'hearts' || bug?.gameId === 'crazy_eights')),
    );
    const suppressBugForChyronNow = Boolean(hasVisibleChyron && !chyronUsesLowerSlot);
    const bugVisibleNow = Boolean(
      bug && (!state.tableCam.active || shouldKeepBugVisibleInTableCam(bug)),
    );
    const bugKey = bugVisibleNow && bug
      ? `${suppressBugForChyronNow ? 'yield' : 'show'}|${state.tableCam.active ? 'tc' : 'st'}|${bug.gameId}|${bug.primaryText}|${bug.secondaryText ?? ''}|${bug.alertText ?? ''}|${bug.isPulse ? 1 : 0}|${bug.isReady ? 1 : 0}|${bug.meterPct ?? ''}|${bug.focusVignette ? 1 : 0}|${bug.hasTacticalChip ? 1 : 0}|${bug.knockLimit ?? ''}|${bug.doubleSpades ? 1 : 0}|${bug.turnDirection ?? ''}|${bug.reverseFlashSeq ?? 0}|${bug.pokerBlindsText ?? ''}|${bug.pokerPotAmount ?? ''}|${bug.pokerStreet ?? ''}|${bug.pokerAllIn ? 1 : 0}|${bug.blackjackShoeRemaining ?? ''}|${bug.blackjackBankroll ?? ''}|${bug.blackjackBetAmount ?? ''}|${bug.blackjackActiveHandIndex ?? ''}|${bug.blackjackTotalHands ?? ''}`
      : 'off';
    if (this.gameBugSlot && bugKey !== this.lastGameBugKey) {
      this.lastGameBugKey = bugKey;
      const curReverseSeq =
        bugVisibleNow && bug?.gameId === 'crazy_eights' ? (bug.reverseFlashSeq ?? 0) : 0;
      const shouldFlashReverse = curReverseSeq > this.lastReverseFlashSeq;
      this.lastReverseFlashSeq = curReverseSeq;
      const curPokerPot =
        bugVisibleNow && bug?.gameId === 'poker_holdem' && typeof bug.pokerPotAmount === 'number'
          ? bug.pokerPotAmount
          : 0;
      const shouldBumpPot = curPokerPot > this.lastPokerPotAmount && this.lastPokerPotAmount > 0;
      this.lastPokerPotAmount = curPokerPot;
      this.gameBugSlot.innerHTML = renderGameBugMarkup(
        state,
        suppressBugForChyronNow,
        shouldFlashReverse,
        shouldBumpPot,
      );
    }
    if (bugVisibleNow && !suppressBugForChyronNow) {
      this.positionNonCollidingGameBug(state);
    }

    const chyronKey = chyron
      ? `${chyron.badge}|${chyron.detail}|${chyron.tone}|${chyron.priority}|${chyron.startedAtMs}|${chyron.gameId ?? ''}|${chyron.escalationTier ?? 0}|${chyron.streakLabel ?? ''}|${chyron.suitAccent ?? ''}|${chyron.strikeStep ?? 0}|${chyron.streetStep ?? 0}`
      : 'off';
    if (this.chyronSlot && chyronKey !== this.lastChyronKey) {
      this.lastChyronKey = chyronKey;
      this.chyronSlot.innerHTML = renderChyronMarkup(chyron, state.oddsMode, state.gameBug?.gameId);
    }

    const northStatNow =
      banter &&
      (state.orientation === 'portrait' || state.orientation === 'landscape') &&
      normalizeToCardinalCompass(banter.seatCompass) === 'north'
        ? readLiveNorthSeatStatCompact()
        : '';
    const pipSameSpeakerNow = Boolean(
      pipActive &&
        banter &&
        banter.seatId !== 'human' &&
        state.pipFeed &&
        (banter.seatId === state.pipFeed.seatId || banter.mascotId === state.pipFeed.mascotId),
    );
    const banterKey = banter
      ? `${banter.id}|${banter.mascotId}|${banter.speakerBadge ?? ''}|${northStatNow}|${banter.text}|${banter.emphasisWord ?? ''}|${banter.tone}|${banter.priority}|${pipSameSpeakerNow ? 'nocoin' : 'coin'}`
      : 'off';
    const pipHasAskBanner = Boolean(pipActive && state.pipFeed?.askBanner);
    this.rootEl.dataset.hasBanter = banter && !pipHasAskBanner && !dualActive && !splitActive ? 'true' : 'false';
    if (typeof document !== 'undefined' && document.body) {
      if (banter && !state.showdown?.active && !pipHasAskBanner && !dualActive && !splitActive) {
        document.body.dataset.bcActiveBanter = '1';
        document.body.dataset.bcActiveBanterCompass = normalizeToCardinalCompass(banter.seatCompass);
      } else {
        delete document.body.dataset.bcActiveBanter;
        delete document.body.dataset.bcActiveBanterCompass;
      }
    }
    if (this.banterSlot && banterKey !== this.lastBanterKey) {
      this.lastBanterKey = banterKey;
      this.banterSlot.innerHTML = renderBanterRailMarkup(banter, state.orientation, pipSameSpeakerNow);
      hydrateOfflineSafeImages(this.banterSlot);
    }
    if (banter && !state.showdown?.active) {
      this.positionNonCollidingBanter(state);
    }

    const activeShowdownSig = state.showdown?.active
      ? `${state.showdown.gameId ?? ''}|${state.showdown.winnerLabel}|${state.showdown.scoreSummary}`
      : '';
    if (!state.showdown?.active) {
      this.manualSkippedShowdownSig = '';
    }
    const effectiveShowdown =
      state.showdown?.active && this.manualSkippedShowdownSig && this.manualSkippedShowdownSig === activeShowdownSig
        ? { ...state.showdown, resultStageBeat: 'result_strip' as const }
        : state.showdown;
    const sdKey = showdownStructureKey(effectiveShowdown, state.oddsMode);
    if (this.showdownSlot) {
      if (sdKey !== this.lastShowdownKey) {
        this.lastShowdownKey = sdKey;
        this.showdownSlot.innerHTML = renderShowdownMarkup(effectiveShowdown, state.oddsMode);
        hydrateOfflineSafeImages(this.showdownSlot);
      } else if (effectiveShowdown?.active && effectiveShowdown.xrayOpen) {
        this.syncRiffleScrubberInPlace(effectiveShowdown);
      }
    }

    const isNonTvViewMode =
      state.cameraViewMode === 'classic_seated' || state.cameraViewMode === 'head_turn_pov';
    const lt = state.tvLowerThird;
    const baseLowerSuppressed = Boolean(
      state.showdown?.active ||
        state.tableCam.active ||
        state.splitScreen?.active ||
        actionStmtActive ||
        isNonTvViewMode,
    );
    const ltSuppressed = Boolean(
      baseLowerSuppressed || (dualActive && lt?.cameraId !== 'cam_5_table_rail_pot'),
    );
    const ltKey =
      !ltSuppressed && lt?.active && lt.headline.trim()
        ? `${lt.cameraId}|${lt.cameraTag}|${lt.kicker}|${lt.headline}|${lt.metaBadge ?? ''}|${lt.tone ?? 'gold'}`
        : 'off';
    if (this.tvLowerThirdSlot && ltKey !== this.lastTvLowerThirdKey) {
      this.lastTvLowerThirdKey = ltKey;
      this.tvLowerThirdSlot.innerHTML = renderTvLowerThirdMarkup(lt, ltSuppressed);
    }

    const kpActiveNow = Boolean(
      !state.showdown?.active &&
        !state.tableCam.active &&
        !isNonTvViewMode &&
        state.keyPlayBadge?.active &&
        state.keyPlayBadge.label?.trim(),
    );
    const mbActiveNow = Boolean(
      !baseLowerSuppressed && state.matchupBumper?.active && state.matchupBumper.networkTitle?.trim(),
    );
    const sc = state.tvStatCard;
    const scSuppressed = Boolean(
      baseLowerSuppressed || (lt?.active && lt.headline.trim()) || kpActiveNow || mbActiveNow,
    );
    const scActiveNow = Boolean(!scSuppressed && sc?.active && sc.headline?.trim());
    const scKey = scActiveNow
      ? `${sc!.id}|${sc!.eyebrow}|${sc!.headline}|${sc!.tone}|${state.tvChannel?.code ?? ''}`
      : 'off';
    if (this.tvStatCardSlot && scKey !== this.lastTvStatCardKey) {
      this.lastTvStatCardKey = scKey;
      this.tvStatCardSlot.innerHTML = renderTvStatCardMarkup(sc, scSuppressed, state.tvChannel?.code, state.gameBug?.gameId ?? state.dualMonitors?.gameId ?? null);
    }

    const rc = state.reactionCutaway;
    const rcGameId = state.dualMonitors?.gameId ?? state.gameBug?.gameId ?? null;
    const rcSuppressed = Boolean(
      baseLowerSuppressed ||
        state.orientation === 'landscape' ||
        (rcGameId !== null && rcGameId !== 'poker_holdem') ||
        Boolean(state.chyron) ||
        Boolean(state.gameBug?.alertText) ||
        (state.gameBug?.gameId === 'crazy_eights' && /wild/i.test(state.gameBug.primaryText ?? '')),
    );
    const rcKey =
      !rcSuppressed && rc?.active && rc.tag?.trim()
        ? `${rc.seatId}|${rc.expression}|${rc.tag}`
        : 'off';
    if (this.reactionCutawaySlot && rcKey !== this.lastReactionCutawayKey) {
      this.lastReactionCutawayKey = rcKey;
      this.reactionCutawaySlot.innerHTML = renderReactionCutawayMarkup(rc, rcSuppressed);
    }

    const wipeSeq = state.broadcastWipeSeq ?? 0;
    if (this.broadcastWipeSlot && wipeSeq > 0 && wipeSeq !== this.lastBroadcastWipeSeq) {
      this.lastBroadcastWipeSeq = wipeSeq;
      this.broadcastWipeSlot.innerHTML = renderBroadcastWipeMarkup(
        wipeSeq,
        state.broadcastWipeTone,
        televisedStyle,
        state.broadcastTransitionKind,
      );
    }

    const mb = state.matchupBumper;
    const mbSuppressed = Boolean(ltSuppressed);
    const mbKey =
      !mbSuppressed && mb?.active && mb.networkTitle?.trim()
        ? `${mb.televisedStyle}|${mb.networkTitle}|${mb.matchupLine}|${mb.stakesBadge}`
        : 'off';
    if (this.matchupBumperSlot && mbKey !== this.lastMatchupBumperKey) {
      this.lastMatchupBumperKey = mbKey;
      this.matchupBumperSlot.innerHTML = renderMatchupBumperMarkup(mb, mbSuppressed);
    }

    const kp = state.keyPlayBadge;
    const kpSuppressed = Boolean(
      state.showdown?.active || state.tableCam.active || isNonTvViewMode || actionStmtActive || splitActive || dualActive,
    );
    const kpKey =
      !kpSuppressed && kp?.active && kp.label?.trim() ? `${kp.kind}|${kp.label}|${kp.tone}` : 'off';
    if (this.keyPlayBadgeSlot && kpKey !== this.lastKeyPlayBadgeKey) {
      this.lastKeyPlayBadgeKey = kpKey;
      this.keyPlayBadgeSlot.innerHTML = renderKeyPlayBadgeMarkup(kp, kpSuppressed);
    }

    this.syncWhisperPipClearance(state, pipActive);
  }

  private syncWhisperPipClearance(state: BroadcastChromeState, pipActive: boolean): void {
    if (typeof document === 'undefined') return;
    const whisperEl = document.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
    if (!whisperEl) return;
    if (!pipActive || state.orientation !== 'portrait' || state.showdown?.active) {
      whisperEl.classList.remove('bc-whisper-yields-pip');
      return;
    }
    const pipEl = this.pipSlot?.querySelector<HTMLElement>('[data-testid="bc-pip-cam"]');
    if (!pipEl) {
      whisperEl.classList.remove('bc-whisper-yields-pip');
      return;
    }
    const pr = pipEl.getBoundingClientRect();
    const wr = whisperEl.getBoundingClientRect();
    const pipBottomWithCaption = pr.bottom + 36;
    const verticalOverlap =
      pr.width > 1 &&
      pr.height > 1 &&
      wr.width > 1 &&
      wr.height > 1 &&
      wr.top < pipBottomWithCaption + 6 &&
      wr.bottom > pr.top - 6;
    whisperEl.classList.toggle('bc-whisper-yields-pip', verticalOverlap);
  }

  private positionNonCollidingBanter(state: BroadcastChromeState): void {
    if (!this.banterSlot || typeof window === 'undefined' || typeof document === 'undefined') return;
    const banterEl = this.banterSlot.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
    if (!banterEl) return;

    const vw = window.innerWidth || state.tableCam.viewportWidth || 0;
    const vh = window.innerHeight || state.tableCam.viewportHeight || 0;
    const isCompactLandscape = state.orientation === 'landscape' && vh > 0 && vh < 540;
    const isDesktop = vw >= 960 && vh >= 600;
    if (!isCompactLandscape && !isDesktop) {
      banterEl.style.removeProperty('display');
      banterEl.style.left = '';
      banterEl.style.right = '';
      banterEl.style.top = '';
      banterEl.style.maxWidth = '';
      banterEl.style.transform = '';
      delete banterEl.dataset.corridorSlot;
      return;
    }

    const obstacles: BanterCorridorRect[] = [];
    const pushObs = (sel: string, pad = 0) => {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          obstacles.push({
            left: r.left - pad,
            top: r.top - pad,
            right: r.right + pad,
            bottom: r.bottom + pad,
          });
        }
      });
    };
    pushObs('[data-testid="pin-home"]');
    pushObs('[data-testid="table-home-btn"]');
    pushObs('[data-testid="quick-react-toggle"]');
    pushObs('[data-testid="chat-toggle-btn"]');
    pushObs('.parlor-chat-toggle-btn');
    pushObs('[data-testid="human-ledger-pill"]');
    pushObs('[data-testid="camera-view-btn"]');
    pushObs('[data-testid="pin-folio"]');
    pushObs('[data-testid="table-settings-btn"]');
    pushObs('[data-testid="bc-table-cam-btn"]');
    pushObs('[data-testid="bc-game-bug"]');
    pushObs('.seat-medallion-anchor', 8);
    pushObs('.seat-medallion__plate', 8);

    const visibleSeatAnchors = Array.from(
      document.querySelectorAll<HTMLElement>('.seat-medallion-anchor'),
    ).filter((el) => {
      if (el.classList.contains('is-offscreen') || el.classList.contains('is-macro-hidden')) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const plate = el.querySelector<HTMLElement>('.seat-medallion__plate') ?? el;
      const r = plate.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
    const crowdedSkyRail = isCompactLandscape && visibleSeatAnchors.length >= 4;

    const hasSideSeats = Boolean(
      document.querySelector('.seat-medallion-anchor[data-seat-compass="west"], .seat-medallion-anchor[data-seat-compass="east"]'),
    );
    const br = banterEl.getBoundingClientRect();
    const placement = solveNonCollidingBanterRect({
      vw,
      vh,
      orientation: state.orientation,
      handedness: state.handedness,
      banterWidth: br.width > 40 ? br.width : 270,
      banterHeight: br.height > 20 ? br.height : 38,
      obstacles,
      hasSideSeats,
      crowdedSkyRail,
    });
    if (!placement) return;

    if (placement.suppressed) {
      banterEl.style.setProperty('display', 'none', 'important');
      banterEl.dataset.corridorSlot = 'suppressed-crowded-sky';
      if (typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.bcActiveBanter;
        delete document.body.dataset.bcActiveBanterCompass;
      }
      return;
    }

    banterEl.style.removeProperty('display');
    banterEl.style.setProperty('left', `${placement.left}px`, 'important');
    banterEl.style.setProperty('right', 'auto', 'important');
    const safePlacementTop = isCompactLandscape ? Math.max(14, placement.top) : placement.top;
    banterEl.style.setProperty('top', `${safePlacementTop}px`, 'important');
    banterEl.style.setProperty('bottom', 'auto', 'important');
    banterEl.style.setProperty('max-width', `${placement.maxWidth}px`, 'important');
    banterEl.style.setProperty('transform', 'none', 'important');
    banterEl.dataset.corridorSlot = placement.slotId;
  }

  private positionNonCollidingGameBug(state: BroadcastChromeState): void {
    if (!this.gameBugSlot || typeof window === 'undefined' || typeof document === 'undefined') return;
    const bugEl = this.gameBugSlot.querySelector<HTMLElement>('[data-testid="bc-game-bug"]');
    if (!bugEl) return;

    const vw = window.innerWidth || state.tableCam.viewportWidth || 0;
    const vh = window.innerHeight || state.tableCam.viewportHeight || 0;
    if (vw <= 0 || vw >= 760 || vh < 540) {
      bugEl.style.removeProperty('left');
      bugEl.style.removeProperty('max-width');
      bugEl.style.removeProperty('font-size');
      bugEl.style.removeProperty('padding');
      return;
    }

    let homeRight = 52;
    document
      .querySelectorAll<HTMLElement>('[data-testid="table-home-btn"], [data-testid="pin-home"]')
      .forEach((el) => {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.top < 72 && r.right < vw * 0.45) {
          homeRight = Math.max(homeRight, r.right);
        }
      });

    let rightClusterLeft = vw - 116;
    document
      .querySelectorAll<HTMLElement>(
        '[data-testid="camera-view-btn"], [data-testid="table-settings-btn"], [data-testid="pin-folio"]',
      )
      .forEach((el) => {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.top < 72 && r.left > vw * 0.45) {
          rightClusterLeft = Math.min(rightClusterLeft, r.left);
        }
      });

    const corridor = solvePortraitGameBugCorridor({
      vw,
      vh,
      homeRight,
      rightClusterLeft,
      padPx: 8,
    });
    if (!corridor) return;

    const symmetricHalfSpan = Math.min(vw / 2 - homeRight - 8, rightClusterLeft - vw / 2 - 8);
    const symmetricMaxW = Math.floor(symmetricHalfSpan * 2);
    const useSymmetricCenter = vw >= 400 && symmetricMaxW >= 176;
    let finalCenterX = useSymmetricCenter ? Math.round(vw / 2) : corridor.centerX;
    let finalMaxW = useSymmetricCenter ? symmetricMaxW : corridor.maxWidth;

    bugEl.style.setProperty('left', `${finalCenterX}px`, 'important');
    bugEl.style.setProperty('max-width', `${finalMaxW}px`, 'important');
    bugEl.style.removeProperty('font-size');
    bugEl.style.removeProperty('padding');
    // Stage 10E [ALPHA-BC-P0-04]: If centered symmetric width clips (`$100/$200 · POT $4,400 · FLOP`),
    // expand into the full collision-free `[Home]..[TV]` corridor (`~258px`) before shrinking font!
    if (bugEl.scrollWidth > finalMaxW + 1 && useSymmetricCenter && corridor.maxWidth > finalMaxW + 8) {
      finalCenterX = corridor.centerX;
      finalMaxW = corridor.maxWidth;
      bugEl.style.setProperty('left', `${finalCenterX}px`, 'important');
      bugEl.style.setProperty('max-width', `${finalMaxW}px`, 'important');
    }
    if (bugEl.scrollWidth > finalMaxW + 1) {
      bugEl.style.setProperty('font-size', '11.5px', 'important');
      bugEl.style.setProperty('padding', '0 6px', 'important');
      if (bugEl.scrollWidth > finalMaxW + 1) {
        bugEl.style.setProperty('font-size', '10.5px', 'important');
        bugEl.style.setProperty('padding', '0 4px', 'important');
      }
    }
  }

  private syncModalScissorSuppression(): void {
    // Stage 10E [S10E-ALPHA-P0-01]: Rely on live non-hint `.parlor-popover` DOM nodes (NEVER racy
    // `body.has-popover-open` fired 1 frame before `.parlor-popover--hint` mounts!) so tapping Hint Coach
    // (`🔍`) NEVER wipes Gus & Cleo out of the WebGL2 Studio Monitors!
    const hasNonHintPopover =
      typeof document !== 'undefined' &&
      Boolean(document.querySelector('.parlor-popover:not(.parlor-popover--hint):not([hidden])'));
    const modalOpen =
      typeof document !== 'undefined' &&
      Boolean(
        document.body?.classList.contains('has-modal-open') ||
          document.body?.dataset.folioOpen === 'true' ||
          hasNonHintPopover ||
          document.querySelector('#modal-root.is-open:not(.is-inspecting), .spatial-tray--rulebook, [data-folio-body="1"]'),
      );
    const effectivePip = modalOpen ? null : this.lastEmittedPipRect;
    const effectiveDual = modalOpen ? [] : this.lastEmittedDualRects;
    const scissorEmitKey = `${modalOpen ? 'modal' : 'live'}|${effectivePip ? `${effectivePip.x},${effectivePip.y},${effectivePip.w},${effectivePip.h}` : 'none'}|${effectiveDual
      .map((e) => `${e.seatId}:${e.rectNorm.x},${e.rectNorm.y},${e.rectNorm.w},${e.rectNorm.h}`)
      .join(';')}`;
    if (scissorEmitKey !== this.lastScissorEmitKey) {
      this.lastScissorEmitKey = scissorEmitKey;
      this.callbacks.onScissorRectsChanged?.({
        pipRectNorm: effectivePip ? { ...effectivePip } : null,
        dualMonitorRectsNorm: effectiveDual.map((e) => ({
          seatId: e.seatId,
          rectNorm: { ...e.rectNorm },
        })),
      });
    }
  }

  private stopSlowMoReplay(): void {
    if (this.slowMoReplayTimer !== null) {
      clearInterval(this.slowMoReplayTimer);
      this.slowMoReplayTimer = null;
    }
    const btn = this.showdownSlot?.querySelector<HTMLButtonElement>('[data-testid="bc-slowmo-replay-btn"]');
    if (btn) {
      btn.classList.remove('is-playing');
      btn.textContent = '↺ Replay';
    }
  }

  private startSlowMoReplay(): void {
    const sd = this.lastState?.showdown;
    if (!sd || !sd.active || !Array.isArray(sd.replaySteps) || sd.replaySteps.length < 2) return;
    if (this.slowMoReplayTimer !== null) {
      this.stopSlowMoReplay();
      return;
    }
    if (!sd.xrayOpen) {
      this.callbacks.onToggleXRay?.();
    }
    const total = sd.replaySteps.length;
    this.slowMoReplayIndex = 0;
    this.callbacks.onScrubReplayTurn?.(0);
    const btn = this.showdownSlot?.querySelector<HTMLButtonElement>('[data-testid="bc-slowmo-replay-btn"]');
    if (btn) {
      btn.classList.add('is-playing');
      btn.textContent = '⏸ Pause';
    }
    this.slowMoReplayTimer = setInterval(() => {
      if (!this.lastState?.showdown?.active) {
        this.stopSlowMoReplay();
        return;
      }
      this.slowMoReplayIndex += 1;
      if (this.slowMoReplayIndex >= total) {
        this.stopSlowMoReplay();
        return;
      }
      this.callbacks.onScrubReplayTurn?.(this.slowMoReplayIndex);
    }, 1100);
  }

  public dispose(): void {
    this.stopSlowMoReplay();
    this.unbindWindowPointerListeners();
    this.bodyClassObserver?.disconnect();
    this.bodyClassObserver = null;
    this.popoverObserver?.disconnect();
    this.popoverObserver = null;
    this.lastEmittedPipRect = null;
    this.lastEmittedDualRects = [];
    if (typeof document !== 'undefined' && document.body) {
      delete document.body.dataset.bcActiveBanter;
      delete document.body.dataset.bcActiveBanterCompass;
      delete document.body.dataset.tableHeat;
      delete document.body.dataset.splitScreenMode;
      delete document.body.dataset.broadcastDualMonitors;
      delete document.body.dataset.broadcastFeltMax;
      delete document.body.dataset.broadcastInteractiveGofish;
      delete document.body.dataset.broadcastPipActive;
      document
        .querySelectorAll('.bc-whisper-yields-pip')
        .forEach((el) => el.classList.remove('bc-whisper-yields-pip'));
    }
    if (this.rootEl) {
      this.rootEl.removeEventListener('pointerdown', this.handlePointerDown);
      this.rootEl.removeEventListener('click', this.handleClick);
      this.rootEl.removeEventListener('keydown', this.handleKeyDown);
      this.rootEl.remove();
    }
    this.rootEl = null;
    this.host = null;
    this.heatAuraSlot = null;
    this.stareDownSlot = null;
    this.heartsPulseSlot = null;
    this.opticalPulseSlot = null;
    this.splitSeamSlot = null;
    this.pipSlot = null;
    this.dualMonitorsSlot = null;
    this.feltMaxTickerSlot = null;
    this.allInEquitySlot = null;
    this.tableCueSlot = null;
    this.viewfinderSlot = null;
    this.gameBugSlot = null;
    this.chyronSlot = null;
    this.banterSlot = null;
    this.actionStampSlot = null;
    this.actionStatementSlot = null;
    this.tvLowerThirdSlot = null;
    this.tableCamBtn = null;
    this.tableCamLockDot = null;
    this.showdownSlot = null;
    this.activeTableCamPointerId = null;
    this.activeRifflePointerId = null;
    this.lastHeatAuraKey = '';
    this.lastStareDownKey = '';
    this.lastHeartsPulseKey = '';
    this.lastOpticalPulseKey = '';
    this.lastSplitSeamKey = '';
    this.lastPipKey = '';
    this.lastDualMonitorsKey = '';
    this.lastFeltMaxTickerKey = '';
    this.lastScissorEmitKey = '';
    this.lastAllInEquityKey = '';
    this.lastTableCueKey = '';
    this.lastViewfinderKey = '';
    this.lastGameBugKey = '';
    this.lastReverseFlashSeq = 0;
    this.lastPokerPotAmount = 0;
    this.lastChyronKey = '';
    this.lastBanterKey = '';
    this.lastActionStampKey = '';
    this.lastActionStatementKey = '';
    this.lastShowdownKey = '';
  }

  private syncTableCamButton(state: BroadcastChromeState): void {
    const btn = this.tableCamBtn;
    if (!btn) return;
    const active = state.tableCam.active;
    const locked = state.tableCam.isLocked;
    const hiddenForLive = Boolean(state.showdown?.active || state.zeroWordSaladMode);
    btn.hidden = hiddenForLive;
    btn.setAttribute('aria-hidden', hiddenForLive ? 'true' : 'false');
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
    if (caption) caption.textContent = `T${curStep.turnNumber} • ${prettyStepLabel}`;

    const winPct = this.showdownSlot.querySelector<HTMLElement>('[data-role="riffle-winpct"]');
    if (winPct) winPct.textContent = `${Math.round(curStep.winPct)}% Win`;

    const sparkHead = this.showdownSlot.querySelector<SVGElement>('[data-role="spark-playhead"]');
    if (sparkHead && total >= 2) {
      const clampedWin = Math.max(4, Math.min(96, Math.round(curStep.winPct)));
      const cxNum = 6 + (curIdx / (total - 1)) * 208;
      const cyNum = 4 + ((100 - clampedWin) / 100) * 18;
      sparkHead.setAttribute('x', (cxNum - 3.0).toFixed(1));
      sparkHead.setAttribute('y', (cyNum - 3.0).toFixed(1));
    }

    const prevBtn = this.showdownSlot.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-prev"]');
    if (prevBtn) prevBtn.disabled = curIdx <= 0;

    const nextBtn = this.showdownSlot.querySelector<HTMLButtonElement>('[data-testid="bc-riffle-next"]');
    if (nextBtn) nextBtn.disabled = curIdx >= total - 1;

    if (showdown.gameId === 'classic_war') {
      const warCounts = extractWarSnapshotDeckCounts(curStep.tableSnapshot);
      const warCountsEl = this.showdownSlot.querySelector<HTMLElement>(
        '[data-testid="bc-xray-war-counts"]',
      );
      if (warCounts) {
        const warNames = resolveWarStandingNames(showdown);
        if (warCountsEl) {
          warCountsEl.dataset.humanCount = String(warCounts.humanCount);
          warCountsEl.dataset.rivalCount = String(warCounts.rivalCount);
          const humanChip = warCountsEl.querySelector<HTMLElement>(
            '[data-testid="bc-xray-war-human-count"]',
          );
          const rivalChip = warCountsEl.querySelector<HTMLElement>(
            '[data-testid="bc-xray-war-rival-count"]',
          );
          if (humanChip) {
            humanChip.textContent = `${warNames.humanName} · ${warCounts.humanCount} cards`;
          }
          if (rivalChip) {
            rivalChip.textContent = `${warNames.rivalName} · ${warCounts.rivalCount} cards`;
          }
        }
        const standingChips = this.showdownSlot.querySelectorAll<HTMLElement>('.bc-standing-chip');
        standingChips.forEach((chip, idx) => {
          const isHuman = chip.dataset.standingHuman === '1' || idx === 0;
          const cnt = isHuman ? warCounts.humanCount : warCounts.rivalCount;
          const scoreEl = chip.querySelector<HTMLElement>('.bc-standing-chip__score');
          const deltaEl = chip.querySelector<HTMLElement>('.bc-standing-chip__delta');
          if (scoreEl) {
            scoreEl.textContent = deltaEl ? String(cnt) : `${cnt} cards`;
          }
          if (deltaEl) {
            deltaEl.textContent = `${cnt} cards`;
          }
        });
      }
    }

    const handsEl = this.showdownSlot.querySelector<HTMLElement>('[data-testid="bc-xray-hands"]');
    if (handsEl) {
      const stepHasHands = Boolean(curStep.revealedHands && curStep.revealedHands.length > 0);
      const activeHands = stepHasHands ? curStep.revealedHands! : showdown.revealedHands ?? [];
      const turnBadge = stepHasHands
        ? curIdx === total - 1
          ? `Final Hands • Turn ${curStep.turnNumber}`
          : `Rewind • Turn ${curStep.turnNumber}`
        : undefined;
      const allowDeadwood = !showdown.gameId || showdown.gameId === 'gin_rummy';
      handsEl.dataset.fourColor = showdown.fourColorSuits ? 'true' : 'false';
      handsEl.dataset.stepTurn = String(curStep.turnNumber);
      handsEl.innerHTML = renderRevealedHandsRowsHtml(activeHands, turnBadge, allowDeadwood);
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
    const railEl = trackEl.querySelector<HTMLElement>('.bc-riffle__rail');
    const railRect = railEl?.getBoundingClientRect();
    const rect = railRect && railRect.width > 1 ? railRect : trackEl.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(frac * (count - 1));
  }

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse' && typeof ev.button === 'number' && ev.button !== 0) {
      return;
    }
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const dualAskEl = target.closest<HTMLElement>('[data-action="dual-monitor-ask"]');
    if (dualAskEl && !dualAskEl.hasAttribute('disabled')) {
      ev.stopPropagation();
      return;
    }

    const camBtn = target.closest<HTMLElement>('[data-action="table-cam"]');
    if (camBtn) {
      if (this.activeTableCamPointerId !== null) return;
      this.activeTableCamPointerId = ev.pointerId;
      try {
        camBtn.setPointerCapture?.(ev.pointerId);
      } catch {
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

    if (action === 'dual-monitor-ask') {
      const seatId = actionEl.dataset.seatId?.trim();
      if (seatId) {
        const monitors = this.dualMonitorsSlot?.querySelectorAll<HTMLElement>('.bc-dual-monitor');
        monitors?.forEach((mon) => {
          const isMatch = mon.dataset.seatId === seatId && !mon.classList.contains('is-disabled');
          mon.classList.toggle('is-selected', isMatch);
          mon.dataset.selected = isMatch ? 'true' : 'false';
          const nameEl = mon.querySelector<HTMLElement>('.bc-dual-monitor__name');
          const rivalName = (nameEl?.textContent ?? '').trim() || 'RIVAL';
          const btn = mon.querySelector<HTMLButtonElement>('.bc-dual-monitor__ask-btn');
          if (btn && !btn.disabled) {
            btn.classList.toggle('is-active-target', isMatch);
            btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
            const isLandCompact =
              this.rootEl?.dataset.orientation === 'landscape' &&
              this.rootEl?.dataset.viewportClass !== 'desktop';
            btn.textContent = isLandCompact
              ? isMatch
                ? `✓ ${rivalName}`
                : `ASK ${rivalName}`
              : isMatch
                ? `✓ ASKING ${rivalName}`
                : `ASK ${rivalName}`;
          }
          if (isMatch) {
            const promptTitleEl = this.dualMonitorsSlot?.querySelector<HTMLElement>(
              '.bc-dual-monitors__prompt-title',
            );
            if (promptTitleEl && /choose\s+your\s+target|tap\s+a\s+card\s+to\s+ask/i.test(promptTitleEl.textContent ?? '')) {
              promptTitleEl.textContent = `TAP A CARD TO ASK ${rivalName}`;
            }
          }
        });
        this.callbacks.onDualMonitorAsk?.(seatId);
      }
      return;
    }
    if (action === 'dismiss-split') {
      this.callbacks.onDismissSplitScreen?.();
      return;
    }
    if (action === 'dismiss-bumper') {
      if (this.matchupBumperSlot) {
        this.matchupBumperSlot.innerHTML = '';
        this.lastMatchupBumperKey = 'off';
      }
      this.callbacks.onDismissMatchupBumper?.();
      return;
    }
    if (action === 'dismiss-banter') {
      this.callbacks.onDismissBanter?.();
      return;
    }
    if (action === 'advance-result-strip') {
      if (this.lastState?.showdown?.active) {
        this.manualSkippedShowdownSig = `${this.lastState.showdown.gameId ?? ''}|${this.lastState.showdown.winnerLabel}|${this.lastState.showdown.scoreSummary}`;
      }
      const sdEl = this.showdownSlot?.querySelector<HTMLElement>('.bc-showdown');
      if (sdEl) {
        sdEl.dataset.resultBeat = 'result_strip';
        sdEl.querySelector('.bc-showdown__beat-skip')?.remove();
      }
      this.callbacks.onAdvanceShowdownResultBeat?.();
      return;
    }
    if (action === 'deal-next') {
      this.stopSlowMoReplay();
      this.callbacks.onDealNextHand?.();
      return;
    }
    if (action === 'rematch') {
      this.stopSlowMoReplay();
      (this.callbacks.onRematch ?? this.callbacks.onDealNextHand)?.();
      return;
    }
    if (action === 'return-lobby') {
      this.stopSlowMoReplay();
      this.callbacks.onReturnLobby?.();
      return;
    }
    if (action === 'slowmo-replay') {
      this.startSlowMoReplay();
      return;
    }
    if (action === 'toggle-xray') {
      this.stopSlowMoReplay();
      this.callbacks.onToggleXRay?.();
      return;
    }
    if (action === 'xray-tab') {
      const nextTab = actionEl.dataset.tab === 'hands' ? 'hands' : 'play';
      const xrayEl = this.showdownSlot?.querySelector<HTMLElement>('[data-testid="bc-xray-overlay"]');
      if (xrayEl) {
        xrayEl.dataset.xrayTab = nextTab;
        xrayEl.querySelectorAll<HTMLElement>('[data-action="xray-tab"]').forEach((tabBtn) => {
          const isActive = tabBtn.dataset.tab === nextTab;
          tabBtn.classList.toggle('is-active', isActive);
          tabBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
      }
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
