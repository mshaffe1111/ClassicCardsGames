import {
  formatPossessive,
  getDeckDef,
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
} from '../core/catalog';
import type { CameraMode, Card, HandednessMode, PlayerTableEmoteId, Rank, Suit } from '../core/types';
import {
  snapChipBetAmount,
  type CompletedTrickHold,
  type HandSortMode,
  type HumanQuickReactionId,
  type RankDeductionCell,
  type SeatCollectedSetGroup,
  type SeatCompass,
  type SeatRankChip,
  type SeatSummary,
  type SelectedCardPreview,
  type StructuredCoachHint,
  type TableSpotlightReveal,
  type TableSceneVisualState,
  type VisualHandCard,
  type VisualRivalSeat,
} from '../games/adapter';
import type {
  CameraFocusState,
  KeyboardFocusCue,
  SeatScreenProjection,
  StagedHandCardSelection,
} from '../scene/TableStage';
import type {
  HandCardScreenBound,
  TableStackScreenBound,
} from '../scene/cards/CardInstancedPool';
import {
  getMascotCameoFallbackDataUri,
  hydrateOfflineSafeImages,
  resolveOfflineSafeImgSrc,
} from '../pwa/offlineImages';
import { withAssetVersion } from '../scene/assetVersion';
import { resolvePublicAssetUrl } from './StartScreenHub';
import {
  classifyViewportProfile,
  resolveBroadcastCameraViewMode,
  type CameraIntensityMode,
} from '../presentation/BroadcastDirector';
import { loadSaveState, resolveCameraViewMode } from '../storage/saveStore';
import {
  getPlayerChatCategories,
  resolvePlayerChatPhrase,
  type PlayerChatCategoryId,
  type PlayerChatCategorySpec,
} from './ParlorBanterEngine';
import {
  getBroadcastStylePref,
  resolveActiveBroadcastStyle,
  type FolioTabId,
} from './ParlorFolios';
import { MUSIC_TRACKS, type MusicTrackDef } from '../audio/manifest';
import type { MusicLoopMode } from '../audio/AudioEngine';

export type TableConsolePopoverId = 'hint' | 'log' | 'pairs' | 'music' | null;
export type { PlayerTableEmoteId };

export interface SeatScreenRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SeatScreenProjectionExt extends SeatScreenProjection {
  heldFanRect?: SeatScreenRect;
}

let quickReactionDrawerOpen = false;
let quickReactionActiveCategory: PlayerChatCategoryId | null = null;
let pokerBetDrawerOpen = false;
let pokerDraftBetAmount = 0;
let pokerLastTurnSig = '';
let bjLastWagerAmount = 25;
let inGameMusicDrawerOpen = false;
let inGameMusicSelectedIndex = 0;
let inGameMusicPausedLocal = false;
let inGameMusicLoopLocal: MusicLoopMode = 'radio';
let tableEmoteStripOpen = false;
let tableEmoteCooldownUntil = 0;
let lastTriggeredTableEmote: PlayerTableEmoteId | null = null;
const TABLE_EMOTE_COOLDOWN_MS = 1800;
const latestChromeStateByRoot = new WeakMap<HTMLElement, ParlorTableChromeState>();
const broadcastRootObserverByRoot = new WeakMap<HTMLElement, MutationObserver>();
let broadcastObserverResyncRaf = 0;
let activeQuickReactDismissController: AbortController | null = null;
const quickReactDismissedEvents = new WeakSet<Event>();

export function wasQuickReactionDismissedByEvent(evt: Event): boolean {
  return quickReactDismissedEvents.has(evt);
}

export function closeQuickReactionDrawerDom(uiRoot?: HTMLElement | null): void {
  quickReactionDrawerOpen = false;
  quickReactionActiveCategory = null;
  if (!uiRoot) return;
  const liveToggle = uiRoot.querySelector<HTMLButtonElement>('[data-quick-react-toggle]');
  const liveBar = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]');
  if (liveToggle) {
    liveToggle.setAttribute('aria-expanded', 'false');
    liveToggle.classList.remove('is-active');
  }
  if (liveBar) {
    liveBar.hidden = true;
    liveBar.style.display = 'none';
    liveBar.style.maxHeight = '';
    liveBar.style.overflowY = '';
    liveBar.dataset.chatTier = '1';
    liveBar.classList.remove('quick-react-bar--tier2');
    liveBar.classList.add('quick-react-bar--tier1');
  }
}

export function resetQuickReactionDrawerState(): void {
  quickReactionDrawerOpen = false;
  quickReactionActiveCategory = null;
  activeQuickReactDismissController?.abort();
  activeQuickReactDismissController = null;
}

export function isQuickReactionDrawerOpen(): boolean {
  return quickReactionDrawerOpen;
}

export function resetCasinoChromeTransientState(): void {
  pokerBetDrawerOpen = false;
  pokerDraftBetAmount = 0;
  pokerLastTurnSig = '';
  inGameMusicDrawerOpen = false;
  tableEmoteStripOpen = false;
  tableEmoteCooldownUntil = 0;
  lastTriggeredTableEmote = null;
}

export function isPokerBetDrawerOpen(): boolean {
  return pokerBetDrawerOpen;
}

export function closePokerBetDrawer(): void {
  pokerBetDrawerOpen = false;
}

const CHAT_TIER1_DISPLAY_LABEL: Record<PlayerChatCategoryId, string> = {
  brag: 'Brag',
  congratulate: 'Congratulate',
  tease: 'Tease',
  groan: 'Groan',
  table_talk: 'Table Talk',
};

function mapChatCategoryToLegacyReaction(category: PlayerChatCategoryId): HumanQuickReactionId {
  switch (category) {
    case 'brag':
      return 'nice_play';
    case 'congratulate':
      return 'good_game';
    case 'tease':
      return 'bluff_check';
    case 'groan':
      return 'no_way';
    default:
      return 'good_game';
  }
}

function renderQuickReactDrawerInnerHtml(
  gameId: TableSceneVisualState['gameId'],
  activeCategory: PlayerChatCategoryId | null,
  recommendedCategory: PlayerChatCategoryId,
  customCategories?: PlayerChatCategorySpec[],
): string {
  const categories =
    customCategories && customCategories.length > 0
      ? customCategories
      : getPlayerChatCategories(gameId);
  if (activeCategory) {
    const activeSpec = categories.find((c) => c.id === activeCategory) ?? categories[0];
    const phrases = activeSpec.phrases.slice(0, 4);
    return `
      <div class="quick-react-bar__head">
        <button
          type="button"
          class="quick-react-back"
          data-quick-react-back="1"
          data-testid="quick-react-back"
          aria-label="Back to chat categories"
        >← Back</button>
        <span class="quick-react-bar__title">${esc(activeSpec.label)}</span>
      </div>
      <div class="quick-react-bar__lines" role="group" aria-label="${esc(activeSpec.label)} phrases">
        ${phrases
          .map(
            (p) => `
              <button
                type="button"
                class="quick-react-line"
                data-quick-react-line="${esc(p.id)}"
                data-quick-react-cat="${activeSpec.id}"
                data-testid="quick-react-line-${esc(p.id)}"
              >${esc(p.label)}</button>
            `,
          )
          .join('')}
      </div>
    `;
  }
  return `
    <div class="quick-react-bar__cats quick-react-bar__grid" role="group" aria-label="Situational Chat Categories">
      ${categories
        .map((cat) => {
          const isRec = cat.id === recommendedCategory;
          const displayLabel = CHAT_TIER1_DISPLAY_LABEL[cat.id] ?? cat.shortLabel;
          return `
            <button
              type="button"
              class="quick-react-cat ${isRec ? 'is-recommended' : ''}"
              data-quick-react-cat="${cat.id}"
              data-testid="quick-react-cat-${cat.id}"
              ${isRec ? 'data-recommended="1"' : ''}
            >${esc(displayLabel)}</button>
          `;
        })
        .join('')}
    </div>
  `;
}

export interface WarStepPromptInfo {
  mode: 'lay_burn' | 'champion_flip' | 'spoils_reveal';
  nextStep?: number;
  requiredBurnCount?: number;
  ctaLabel: string;
  compactCtaLabel: string;
  whisperText: string;
  srPondLabel: string;
  spoilsCallout?: string;
}

/**
 * Formats a celebratory stolen-royals callout for a resolved Classic War spoils pile,
 * e.g. `"YOU WON: A♠ K♥ (+8 cards)"` or `"GUS WON: A♦ Q♣ (+10 cards)"`.
 */
export function formatWarSpoilsCallout(visual: TableSceneVisualState): string | null {
  if (visual.gameId !== 'classic_war') return null;
  const wts = visual.warTieStage;
  const ws = wts?.spoilsReveal ?? visual.warSpoilsReveal;
  const wc = visual.warChoreography;
  const wvs = visual.warVisualState;
  const spoilsCards: Card[] =
    ws && ws.capturedRoyals.length > 0
      ? [...ws.capturedRoyals, ...ws.burnedCardsRevealed]
      : ws && ws.burnedCardsRevealed.length > 0
        ? ws.burnedCardsRevealed
        : wc?.capturedCards && wc.capturedCards.length > 0
          ? wc.capturedCards
          : wvs?.lastRoundWasWar && wvs.lastRoundPotCards.length > 0
            ? wvs.lastRoundPotCards
            : [];
  const totalCount = Math.max(
    spoilsCards.length,
    ws?.spoilsCount ?? wts?.spoilsWon ?? wc?.potTotal ?? wvs?.lastRoundPotCards.length ?? 0,
  );
  if (totalCount <= 0 && !ws && wts?.stage !== 'war_resolved') return null;

  const winnerId = ws?.winnerId ?? wts?.winnerId ?? wc?.winnerId ?? wvs?.lastRoundWinnerId;
  const winnerCompass = ws?.winnerCompass ?? wts?.winnerCompass ?? wvs?.lastRoundWinnerCompass;
  const humanWon = winnerId === 'human' || winnerCompass === 'south';
  const rivalName =
    ws?.winnerName ??
    wts?.winnerName ??
    visual.rivals[0]?.name ??
    'Rival';
  const prefix = humanWon ? 'YOU WON' : `${firstWordName(rivalName).toUpperCase()} WON`;

  const seen = new Set<string>();
  const sortedUnique = [...spoilsCards]
    .filter((c) => {
      if (!c || seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    })
    .sort((a, b) => b.rank - a.rank);
  const royals = sortedUnique.filter((c) => c.rank >= 11);
  const featured = (royals.length > 0 ? royals : sortedUnique).slice(0, 3);
  const cardList = featured.map((c) => formatCardBadge(c)).join(' ');
  const countTag = totalCount > 0 ? ` (+${totalCount} cards)` : '';

  if (cardList) {
    return `${prefix}: ${cardList}${countTag}`;
  }
  return `${prefix} WAR!${countTag}`;
}

/**
 * Resolves interactive step-by-step War laying (`Lay Burn 1/3 -> 2/3 -> 3/3 -> FLIP FOR WAR!`)
 * and face-up spoils reveal callouts when Gameplay's interactive War telemetry is active.
 * Returns `null` for non-interactive/legacy mocks so standard Classic War tests stay 100% intact.
 */
export function resolveWarStepPromptInfo(visual: TableSceneVisualState): WarStepPromptInfo | null {
  if (visual.gameId !== 'classic_war') return null;
  const wvs = visual.warVisualState;
  const wts = visual.warTieStage;

  const isInteractiveBurn =
    Boolean(wvs?.awaitingBurnLay) ||
    Boolean(
      wts?.active &&
        wts.interactiveStepByStep &&
        (wts.warStakesLaidCount ?? 0) < (wts.warRequiredBurnCount ?? 0),
    );
  if (isInteractiveBurn) {
    const laid = Math.max(0, wvs?.warStakesLaidCount ?? wts?.warStakesLaidCount ?? 0);
    const req = Math.max(1, wvs?.warRequiredBurnCount ?? wts?.warRequiredBurnCount ?? 3);
    const nextStep = Math.min(req, laid + 1);
    return {
      mode: 'lay_burn',
      nextStep,
      requiredBurnCount: req,
      ctaLabel: `Lay Burn ${nextStep}/${req} ▸`,
      compactCtaLabel: `Burn ${nextStep}/${req} ▸`,
      whisperText: `WAR! Tap deck — Lay Burn ${nextStep}/${req}`,
      srPondLabel: `Lay Burn ${nextStep}/${req}`,
    };
  }

  const isInteractiveChampion =
    Boolean(wvs?.awaitingChampionFlip) ||
    Boolean(wts?.active && wts.interactiveStepByStep && wts.stage === 'awaiting_champion');
  if (isInteractiveChampion) {
    return {
      mode: 'champion_flip',
      ctaLabel: 'FLIP FOR WAR! ▸',
      compactCtaLabel: 'FLIP WAR! ▸',
      whisperText: 'STAKES LAID — FLIP FOR WAR!',
      srPondLabel: 'FLIP FOR WAR!',
    };
  }

  const war4 = visual.warFourthCardReveal;
  const awaitingWarSpoils = Boolean(visual.awaitingWarCollect || war4?.awaitingSpoilsCollect);
  if (awaitingWarSpoils) {
    const count = Math.max(
      2,
      war4?.spoilsCount ?? visual.pendingWarCollectCount ?? wts?.spoilsWon ?? 0,
    );
    const callout = formatWarSpoilsCallout(visual) ?? `WAR SPOILS (+${count} CARDS)`;
    const cta = war4?.collectCtaLabel?.trim() || `Collect +${count} Cards ▸`;
    return {
      mode: 'spoils_reveal',
      ctaLabel: cta,
      compactCtaLabel: `Collect +${count} ▸`,
      whisperText: `${callout} · Tap to collect`,
      srPondLabel: cta,
      spoilsCallout: callout,
    };
  }

  const isSpoilsReveal =
    (Boolean(wts?.active) && wts?.stage === 'war_resolved') ||
    visual.warChoreography?.stage === 'spoils_reveal';
  if (isSpoilsReveal) {
    const callout = formatWarSpoilsCallout(visual) ?? 'WAR SPOILS WON!';
    return {
      mode: 'spoils_reveal',
      ctaLabel: 'Collect Spoils ▸',
      compactCtaLabel: 'Collect ▸',
      whisperText: `${callout} · Tap to collect`,
      srPondLabel: 'Collect War Spoils',
      spoilsCallout: callout,
    };
  }

  return null;
}

export interface ParlorTableChromeState {
  visual: TableSceneVisualState;
  stagedCard: StagedHandCardSelection | null;
  hoverPreview?: SelectedCardPreview | null;
  activePopover: TableConsolePopoverId;
  activeHint: StructuredCoachHint | null;
  lastCompletedTrick: CompletedTrickHold | null;
  handedness: HandednessMode;
  fourColorSuits: boolean;
  cameraMode?: CameraMode;
  cameraIntensity?: CameraIntensityMode;
  recommendedChatCategory?: PlayerChatCategoryId;
  playerChatCategories?: PlayerChatCategorySpec[];
  hasCustomCameraOrbit?: boolean;
  seatProjections?: SeatScreenProjectionExt[];
  handCardBounds?: HandCardScreenBound[];
  tableStackBounds?: TableStackScreenBound[];
  projectedTargets?: Array<{ kind: string; id: string; x: number; y: number }>;
  ephemeralFeedback?: {
    reason: string;
    timestamp: number;
    cardId?: string;
    target?: string;
    tone?: 'error' | 'status';
  } | null;
  cameraFocusState?: CameraFocusState | null;
  useBroadcastHud?: boolean;
  showdownActive?: boolean;
  tableCamActive?: boolean;
  activeCameraPreset?: string | null;
  isMatchOver?: boolean;
  /** Retires the 1-time-only Hand-1 `"Tap face to Read"` Stare-Down onboarding whisper after first use. */
  stareDownHintRetired?: boolean;
  /** True while BroadcastDirector is displaying a 3D Split-Screen duel (suppresses bottom hole-card squeeze hint). */
  splitScreenActive?: boolean;
  /** Stage 5 #4: Live music station snapshot for 1-tap in-game jukebox switcher. */
  musicState?: {
    currentTrackId?: string;
    currentTrackTitle?: string;
    currentTrackGenre?: string;
    currentTrackIndex?: number;
    isPaused?: boolean;
    loopMode?: MusicLoopMode;
    ownMusicMode?: boolean;
    tracks?: readonly MusicTrackDef[];
  } | null;
}

export interface ParlorTableChromeCallbacks {
  onReturnLobby: () => void;
  onOpenFolio: (tab: FolioTabId) => void;
  onCycleSort: () => void;
  onTogglePairsPopover?: () => void;
  onToggleHintPopover: () => void;
  onUndo: () => void;
  onToggleLogPopover: () => void;
  onClosePopover: () => void;
  onRematch?: () => void;
  onClaimTram: () => void;
  onHandCard: (key: string) => void;
  onCommitHandCard?: (key: string) => void;
  onPond: () => void;
  onPrimaryCoin: () => void;
  onRivalSeat: (id: string) => void;
  onRivalBlindSlot: (id: string, slot: number) => void;
  onWildSuit: (suit: Suit) => void;
  onCenterCard: (actionId: string) => void;
  onTableStack: (actionId: string) => void;
  onPassEnvelope: () => void;
  onHoldAndPass?: () => void;
  onLayOldMaidPairs?: () => void;
  onMixOldMaidHand?: () => void;
  onGoFishReply?: () => void;
  onGoFishSlamMeld?: (rank?: Rank) => void;
  onWarShuffleDeck?: () => void;
  onGinPassUpcard?: () => void;
  onQuickReaction?: (reaction: HumanQuickReactionId) => void;
  onSituationalChat?: (
    category: PlayerChatCategoryId,
    phraseId: string,
    bubbleText: string,
  ) => void;
  onCycleCameraView?: () => void;
  onResetCameraView?: () => void;
  onFocusSeatCue?: (compass: SeatCompass | null) => void;
  onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
  onPokerFold?: () => void;
  onPokerCheck?: () => void;
  onPokerCall?: () => void;
  onPokerBetOrRaise?: (amountChips: number) => void;
  onPokerAllIn?: () => void;
  onPokerRebuy?: (amountChips?: number) => void;
  onPokerStareDown?: (seatId: string) => void;
  onPokerRabbitHunt?: () => void;
  onPokerFlashBluff?: () => void;
  onPokerSkipToNextHand?: () => void;
  onPokerCommitRiverSweat?: () => void;
  onPokerBetScrubChange?: (
    fraction01: number,
    isAllInLock: boolean,
    isNotchSnap: boolean,
    draftChips: number,
  ) => void;
  onPokerBetDrawerToggle?: (open: boolean) => void;
  onBlackjackPlaceBet?: (amountChips: number) => void;
  onBlackjackPlaceSideBet?: (amountChips: number) => void;
  onBlackjackRebetAndDeal?: (multiplier?: 1 | 2) => void;
  onBlackjackNewBet?: () => void;
  onBlackjackDeal?: (betChips?: number) => void;
  onBlackjackHit?: () => void;
  onBlackjackStand?: () => void;
  onBlackjackDouble?: () => void;
  onBlackjackRevealDoubleCard?: () => void;
  onBlackjackSplit?: () => void;
  onBlackjackInsurance?: (take: boolean, evenMoney?: boolean) => void;
  onBlackjackSurrender?: () => void;
  onBlackjackRebuy?: (amountChips?: number) => void;
  /** Stage 5 #4: 1-Tap In-Game Music Station Switcher callbacks. */
  onToggleMusicPopover?: () => void;
  onSelectMusicTrack?: (index: number) => void;
  onPrevMusicTrack?: () => void;
  onNextMusicTrack?: () => void;
  onToggleMusicPause?: () => void;
  onSetMusicLoopMode?: (mode: MusicLoopMode) => void;
  /** Stage 5 #13: War 4th-card face-up spoils tap-to-collect callback (falls back to onPrimaryCoin). */
  onCollectWarSpoils?: () => void;
  /** Superstar Wave Pillar 4: Silent 1-tap physical player Table-Emote callback (`tap_felt | tip_hat | bluff_stare | chip_riffle`). */
  onTriggerTableEmote?: (emote: PlayerTableEmoteId) => void;
}

const CASINO_SVG_FAST_FORWARD = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l7 6-7 6V6Z"/><path d="M13 6l7 6-7 6V6Z"/></svg>`;
const CASINO_SVG_RABBIT_PEEK = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="11" height="16" rx="2"/><path d="M15 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6"/><path d="M9.5 10l1.5 2-1.5 2-1.5-2 1.5-2Z"/></svg>`;
const CASINO_SVG_FLASH_CARDS = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="10" height="14" rx="1.8" transform="rotate(-8 8 12)"/><rect x="11" y="5" width="10" height="14" rx="1.8" transform="rotate(8 16 12)"/></svg>`;
const CASINO_SVG_DIAMOND = `<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8 1.5L14 8 8 14.5 2 8 8 1.5Z"/></svg>`;
const CASINO_SVG_CLOSE_X = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;

function formatCasinoChips(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const hasCents = Math.abs(safe - Math.round(safe)) > 0.004;
  return `$${
    hasCents
      ? safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(safe).toLocaleString('en-US')
  }`;
}

function normalizeCasinoCurrencyString(text: string): string {
  return text
    .replace(/\$-(\d[\d,]*(?:\.\d+)?)/g, '-$$$1')
    .replace(/([+-]?\$)(\d[\d,]*)\.(\d)(?!\d)/g, '$1$2.$30');
}

function resolveSixMaxCorridorClass(seatKey: string): string {
  switch (seatKey) {
    case 'west_near':
      return 'seat-medallion-anchor--w';
    case 'west_far':
      return 'seat-medallion-anchor--nw';
    case 'east_far':
      return 'seat-medallion-anchor--ne';
    case 'east_near':
      return 'seat-medallion-anchor--e';
    default:
      return '';
  }
}

function isBrightDaytimeVenue(worldId: string | undefined): boolean {
  if (!worldId) return false;
  return (
    worldId === 'park_bench' ||
    worldId === 'kitchen_morning' ||
    worldId === 'conservatory_hearth' ||
    worldId === 'park' ||
    worldId === 'kitchen' ||
    worldId === 'conservatory'
  );
}

function resolveWarBlitzRoundBadge(visual: TableSceneVisualState): string | null {
  if (visual.gameId !== 'classic_war') return null;
  const title = visual.scorepad?.gameTitle ?? '';
  const subtitle = visual.scorepad?.subtitle ?? '';
  const shortBtn = visual.tableTracker?.buttonShortLabel?.trim() ?? '';
  const coinSub = visual.coin?.subLabel?.trim() ?? '';
  const isBlitz =
    /blitz/i.test(title) ||
    /blitz|tiebreak/i.test(subtitle) ||
    /^R\d+\/\d+$/i.test(shortBtn) ||
    /^Tiebreak$/i.test(shortBtn) ||
    /^R\d+\/\d+$/i.test(coinSub) ||
    /^TIEBREAK$/i.test(coinSub);
  if (!isBlitz) return null;
  if (/tiebreak/i.test(shortBtn) || /tiebreak/i.test(coinSub) || /tiebreak/i.test(subtitle)) {
    return 'TIEBREAK';
  }
  const shortMatch = shortBtn.match(/R(\d+\/\d+)/i) ?? coinSub.match(/R(\d+\/\d+)/i);
  if (shortMatch) {
    return `R${shortMatch[1]}`;
  }
  const subMatch = subtitle.match(/Round\s+(\d+)\s*\/\s*(\d+)/i);
  if (subMatch) {
    return `R${subMatch[1]}/${subMatch[2]}`;
  }
  return null;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineCardTokensHtml(escapedText: string): string {
  // [Stage 6 C2 — Exec Driver `03_hearts_trick_p448.png`] Remove commas between adjacent inline card tokens
  // (`A♣, 4♠` -> `[A♣] [4♠]`) so wrapped prompts never start line 2 with an orphan leading comma!
  const cleaned = escapedText.replace(
    /(\b(?:10|[AJQK2-9])[♠♥♦♣]),\s+(?=(?:10|[AJQK2-9])[♠♥♦♣])/g,
    '$1 ',
  );
  return cleaned.replace(
    /\b(10|[AJQK2-9])([♠♥♦♣])/g,
    (_m, rk: string, suit: string) => {
      const suitCls =
        suit === '♥'
          ? 'is-hearts'
          : suit === '♦'
            ? 'is-diamonds'
            : suit === '♣'
              ? 'is-clubs'
              : 'is-spades';
      return `<span class="inline-card-chip ${suitCls}">${rk}${suit}</span>`;
    },
  );
}

function formatEnglishSmallCount(n: number): string {
  const words = ['Zero', 'One', 'Two', 'Three', 'Four'];
  return n >= 0 && n < words.length ? words[n] : String(n);
}

function resolveCompactBjDealerVsLabel(rawLabel: string | undefined): string {
  if (!rawLabel) return '';
  const cleaned = rawLabel.replace(/^dealer\s*[:·•-]?\s*/i, '').trim();
  if (!cleaned || cleaned === '?' || cleaned === '--') return '';
  if (/blackjack/i.test(cleaned)) return 'BJ 21';
  const bustMatch = cleaned.match(/bust\s*\((\d+)\)/i) ?? cleaned.match(/(\d+)\s*bust/i);
  if (bustMatch) return `${bustMatch[1]} BUST`;
  const showingMatch = cleaned.match(/showing\s+([A-Z0-9]+[♠♥♦♣])/i);
  if (showingMatch) return showingMatch[1];
  return cleaned;
}

function compactName(name: string): string {
  return name.replace(/^Captain\s+/i, 'Capt. ').replace(/^Professor\s+/i, 'Prof. ');
}

function firstWordName(name: string): string {
  const clean = compactName(name);
  if (clean.startsWith('Capt. ')) return 'Gus';
  if (clean.startsWith('Prof. ')) return 'Glimmer';
  return clean.split(/\s+/)[0] || clean;
}

function isOldMaidClassicMode(visual: TableSceneVisualState): boolean {
  return (
    visual.gameId === 'old_maid' &&
    (/odd queen/i.test(visual.scorepad?.subtitle ?? '') ||
      /odd queen/i.test(visual.tableTracker?.sheetSubtitle ?? ''))
  );
}

function formatCardBadge(card: Card): string {
  if (card.id === 'spades-12-oldmaid') return 'Q♠';
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function resolveWildMedallionSuitHex(suit: Suit, fourColor: boolean): string {
  if (suit === 'hearts') return '#FF5E6B';
  if (suit === 'diamonds') return fourColor ? '#66B9FF' : '#FF5E6B';
  if (suit === 'clubs') return fourColor ? '#4FE69B' : '#FFF7E4';
  return '#FFF7E4';
}

function isRivalSeatDeparted(visual: TableSceneVisualState, rival: VisualRivalSeat): boolean {
  if (rival.seatDeparted) return true;
  if (rival.isEliminated && (visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack')) {
    return true;
  }
  return false;
}

/**
 * Single source of truth for Portrait 6-Max side-edge off-screen promotion:
 * promotes a West/East rival to the flush brass wing rail whenever their anchor
 * exits the viewport edge OR their head silhouette is genuinely clipped by `[2, vw - 2]`
 * (keeps completely on-screen 5-rival projections like P12 360px untouched!).
 */
function isPortrait6MaxSideClippedOffscreen(
  proj: SeatScreenProjection | undefined,
  vw: number,
  isPortrait6MaxSide: boolean,
): boolean {
  if (!proj) return false;
  if (proj.isOffscreenLeft || proj.isOffscreenRight) return true;
  if (vw <= 0) return false;
  if (proj.anchorX < 14 || proj.anchorX > vw - 14) return true;
  if (isPortrait6MaxSide) {
    const hb = proj.safeHeadRect ?? proj.headBounds;
    if (hb && hb.maxX > hb.minX && (hb.minX < 2 || hb.maxX > vw - 2)) {
      return true;
    }
  }
  return false;
}

function renderCeremonyMiniCardHtml(card: Card, fourColor: boolean): string {
  const rankTxt = getRankShortLabel(card.rank);
  const suitSym = getSuitSymbol(card.suit);
  const toneCls =
    card.suit === 'hearts'
      ? 'is-red'
      : card.suit === 'diamonds'
        ? fourColor
          ? 'is-blue'
          : 'is-red'
        : card.suit === 'clubs' && fourColor
          ? 'is-green'
          : 'is-ink';
  return `<span class="ceremony-mini-card ${toneCls}" aria-label="${esc(`${rankTxt}${suitSym}`)}"><span class="ceremony-mini-card__rank">${esc(rankTxt)}</span><span class="ceremony-mini-card__suit">${suitSym}</span></span>`;
}

function resolveMascotAvatarImgSrc(mascotId: string, name: string): { src: string; fallback: string } {
  const def = getMascotDef(mascotId as Parameters<typeof getMascotDef>[0]);
  const fallback = getMascotCameoFallbackDataUri(def?.name ?? name, def?.accentColor ?? '#c59843');
  const rawUrl =
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? (def?.artPath ?? '')
      : (def?.bustPath ?? def?.artPath ?? '');
  const resolved = rawUrl
    ? resolveOfflineSafeImgSrc(withAssetVersion(resolvePublicAssetUrl(rawUrl)), fallback)
    : { src: fallback, deferredOfflineUrl: null };
  return { src: resolved.src, fallback };
}

function renderCardChipHtml(card: Card, fourColor: boolean): string {
  const color = resolveWildMedallionSuitHex(card.suit, fourColor);
  return `<span class="parlor-card-chip" style="color:${color};">${esc(formatCardBadge(card))}</span>`;
}

function renderSeatRankChipsHtml(
  prefix: string | undefined,
  chips: SeatRankChip[] | undefined,
  overflowCount: number | undefined,
  testId?: string,
): string {
  if (!chips || chips.length === 0) return '';
  return `
    <div class="seat-rank-chips" ${testId ? `data-testid="${esc(testId)}"` : ''}>
      ${prefix ? `<span class="seat-rank-chips__prefix">${esc(prefix)}:</span>` : ''}
      ${chips
        .map(
          (c) =>
            `<span class="seat-rank-chip seat-rank-chip--${c.tone ?? 'neutral'} ${c.isNew ? 'is-new' : ''}">${esc(c.label)}</span>`,
        )
        .join('')}
      ${
        overflowCount && overflowCount > 0
          ? `<span class="seat-rank-chip seat-rank-chip--more">+${overflowCount}</span>`
          : ''
      }
    </div>
  `;
}

function formatSortModeLabel(mode: HandSortMode | undefined, hasCustomOrder?: boolean): string {
  if (hasCustomOrder) return 'Custom';
  if (mode === 'suit') return 'Suit';
  if (mode === 'rank') return 'Rank';
  return 'Melds';
}

function isDesktopPointerViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(pointer: fine)').matches && window.innerWidth >= 760);
}

const HIDDEN_INFO_NO_UNDO_GAMES = new Set<TableSceneVisualState['gameId']>([
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
]);

const HEARTS_PENALTY_TAG_REGEX = /\((?:[+-](?:\d+(?:[♥♦♠♣]?|\s+MOON)|Q♠|J♦)\s*)+\)/;

/**
 * Formats a Hearts penalty tag cleanly while preserving Gameplay's structured
 * `(+26 MOON)` / `(+16 MOON)` / `(+4♥ +Q♠)` tokens and NEVER rewriting a
 * 0-heart Shoot-the-Moon victim (`+26`) into `(+13♥ +Q♠)`.
 */
function normalizeLegacyHeartsPenaltyTag(rawTag: string): string {
  if (!rawTag || /MOON|Q♠|J♦/i.test(rawTag)) return rawTag;
  if (/^\(\+(?:1[3-9]|2[0-6])♥\)$/.test(rawTag)) {
    const numeric = Number(rawTag.match(/\d+/)?.[0] ?? 0);
    if (numeric >= 26) return `(+${numeric} MOON)`;
    const heartCount = Math.max(0, numeric - 13);
    return heartCount > 0 ? `(+${heartCount}♥ +Q♠)` : '(+Q♠)';
  }
  return rawTag;
}

function resolveHeartsHumanHandPenaltyBreakdown(visual: TableSceneVisualState): {
  pts: number;
  heartsPts: number;
  hasQSpade: boolean;
  hasJDiamondBonus: boolean;
} {
  if (visual.gameId !== 'hearts') {
    return { pts: 0, heartsPts: 0, hasQSpade: false, hasJDiamondBonus: false };
  }
  const humanGroup = visual.tableTracker?.seatGroups?.find((g) => g.isHuman);
  if (humanGroup && humanGroup.sets.length > 0) {
    const isJackBonus = /jack of diamonds|j♦/i.test(visual.scorepad?.subtitle ?? '');
    let heartsPts = 0;
    let hasQSpade = false;
    let hasJDiamondBonus = false;
    let total = 0;
    for (const s of humanGroup.sets) {
      for (const c of s.cards) {
        if (c.suit === 'hearts') {
          heartsPts += 1;
          total += 1;
        } else if (c.suit === 'spades' && c.rank === 12) {
          hasQSpade = true;
          total += 13;
        } else if (isJackBonus && c.suit === 'diamonds' && c.rank === 11) {
          hasJDiamondBonus = true;
          total -= 10;
        }
      }
    }
    return { pts: total, heartsPts, hasQSpade, hasJDiamondBonus };
  }
  const direct = (visual as TableSceneVisualState & { humanHandPenaltyPts?: number })
    .humanHandPenaltyPts;
  if (typeof direct === 'number' && Number.isFinite(direct)) {
    return { pts: direct, heartsPts: 0, hasQSpade: false, hasJDiamondBonus: false };
  }
  const humanSeat = (visual.seats ?? []).find((s) => s.isHuman);
  const seatDeltaMatch = humanSeat?.secondaryStatLabel.match(/\(([+-]\d+)[♥♦♠♣]?\)/);
  if (seatDeltaMatch) {
    const parsed = Number(seatDeltaMatch[1]);
    if (Number.isFinite(parsed)) {
      return { pts: parsed, heartsPts: 0, hasQSpade: false, hasJDiamondBonus: false };
    }
  }
  return { pts: 0, heartsPts: 0, hasQSpade: false, hasJDiamondBonus: false };
}

function formatHeartsPenaltyTag(
  pts: number,
  breakdown?: { heartsPts: number; hasQSpade: boolean; hasJDiamondBonus: boolean },
): string {
  if (breakdown && breakdown.hasQSpade) {
    const parts: string[] = [];
    if (breakdown.heartsPts > 0) parts.push(`+${breakdown.heartsPts}♥`);
    parts.push('+Q♠');
    if (breakdown.hasJDiamondBonus) parts.push('-10♦');
    return `(${parts.join(' ')})`;
  }
  if (!Number.isFinite(pts) || pts === 0) return '';
  if (breakdown && breakdown.heartsPts > 0 && !breakdown.hasJDiamondBonus) {
    return `(+${breakdown.heartsPts}♥)`;
  }
  return pts > 0 ? `(+${pts})` : `(${pts})`;
}

function isBlackjackDealerRival(visual: TableSceneVisualState, rival: VisualRivalSeat): boolean {
  if (visual.gameId !== 'blackjack') return false;
  if (rival.playerId === 'dealer' || Boolean(rival.isDealer)) return true;
  const comp = rival.seatCompass ?? rival.compass;
  return comp === 'north' && (!rival.seatCompass6Max || rival.seatCompass6Max === 'north');
}

function formatDealerRevealedTotalCompact(rawLabel?: string): string | null {
  const lbl = (rawLabel ?? '').trim();
  if (!lbl || /^dealer\s+ready$/i.test(lbl) || /^showing\b/i.test(lbl)) return null;
  const stripped = lbl.replace(/^dealer\s+/i, '').trim();
  if (!stripped || /^ready$/i.test(stripped) || /^showing\b/i.test(stripped)) return null;
  if (/blackjack/i.test(stripped)) return 'BJ 21';
  const bustMatch = stripped.match(/bust\s*\(?\s*(\d+)\s*\)?/i);
  if (bustMatch) return `Bust ${bustMatch[1]}`;
  if (/^(?:soft\s+)?\d+$/i.test(stripped)) return stripped;
  return null;
}

function formatDealerLiveBadgeText(rawLabel?: string): string | null {
  const revealed = formatDealerRevealedTotalCompact(rawLabel);
  if (revealed) return `Dealer ${revealed}`;
  const lbl = (rawLabel ?? '').trim();
  const showingMatch = lbl.match(/^showing\s+(.+)$/i);
  if (showingMatch) {
    const up = showingMatch[1].trim();
    return up ? `Dealer ${up}` : null;
  }
  return null;
}

function resolvePokerSeatBadgeClass(actionText: string): string {
  const low = actionText.trim().toLowerCase();
  if (/all-?in/.test(low)) return 'poker-seat-badge--allin';
  if (/fold/.test(low)) return 'poker-seat-badge--fold';
  if (/raise|3-?bet|4-?bet/.test(low)) return 'poker-seat-badge--raise';
  if (/bet/.test(low)) return 'poker-seat-badge--bet';
  if (/call/.test(low)) return 'poker-seat-badge--call';
  if (/check/.test(low)) return 'poker-seat-badge--check';
  if (/\b(?:sb|bb|blind|ante)\b/.test(low)) return 'poker-seat-badge--blind';
  if (/win|won/.test(low)) return 'poker-seat-badge--winner';
  return 'poker-seat-badge--check';
}

function formatSeatStatLine(
  visual: TableSceneVisualState,
  rival: VisualRivalSeat,
  seatMeta?: SeatSummary,
): { text: string; penaltyTag?: string; isOneCardAlert: boolean } {
  const isOneCardAlert = visual.gameId === 'crazy_eights' && rival.handCount === 1;

  if (visual.gameId === 'poker_holdem') {
    const stack = Math.max(0, rival.stackChips ?? rival.score ?? 0);
    const badges: string[] = [];
    // Note: sculpted ivory `.poker-dealer-btn` (`D`) puck is rendered directly on the nameplate,
    // so omit redundant plain-text `D` from badges here!
    if (rival.isSmallBlind) badges.push('SB');
    if (rival.isBigBlind) badges.push('BB');
    if (rival.isEliminated) badges.push('OUT');
    else if (rival.isFolded) badges.push('FOLD');
    else if (rival.isAllIn) badges.push('ALL-IN');
    const stackStr = formatCasinoChips(stack);
    return {
      text: badges.length > 0 ? `${stackStr} • ${badges.join(' ')}` : stackStr,
      isOneCardAlert: false,
    };
  }

  if (visual.gameId === 'blackjack') {
    if (isBlackjackDealerRival(visual, rival)) {
      const compactTotal = formatDealerRevealedTotalCompact(visual.blackjackHud?.dealerTotalLabel);
      return {
        text: compactTotal ? `Dealer • ${compactTotal}` : 'Dealer',
        isOneCardAlert: false,
      };
    }
    const chips = Math.max(0, rival.stackChips ?? rival.score ?? 0);
    const chipsStr = formatCasinoChips(chips);
    const totalSuffixMatch =
      rival.handCount > 0 ? rival.secondaryLabel?.match(/[•·]\s*((?:Soft\s+)?\d+|BJ\s*21|BUST.*)$/i) : null;
    return {
      text: totalSuffixMatch ? `${chipsStr} • ${totalSuffixMatch[1].trim()}` : chipsStr,
      isOneCardAlert: false,
    };
  }

  if (visual.gameId === 'hearts') {
    const rawDeltaMatch = seatMeta?.secondaryStatLabel.match(HEARTS_PENALTY_TAG_REGEX);
    const deltaTag = normalizeLegacyHeartsPenaltyTag(rawDeltaMatch ? rawDeltaMatch[0] : '');
    return {
      text: `${rival.score} pts${deltaTag ? ` ${deltaTag}` : ''} • ${rival.handCount}c`,
      penaltyTag: deltaTag || undefined,
      isOneCardAlert: false,
    };
  }

  if (visual.gameId === 'classic_war') {
    return {
      text: `${rival.score} cards`,
      isOneCardAlert: false,
    };
  }

  if (visual.gameId === 'old_maid') {
    if (isOldMaidClassicMode(visual)) {
      return {
        text: rival.handCount === 0 ? 'SAFE!' : `${rival.handCount}c`,
        isOneCardAlert: false,
      };
    }
    return {
      text:
        rival.handCount === 0
          ? `${rival.score} pts • SAFE!`
          : `${rival.score} pts • ${rival.handCount}c`,
      isOneCardAlert: false,
    };
  }

  if (visual.gameId === 'go_fish' && !rival.secondaryLabel.includes('pts')) {
    const cleanSecondary = rival.secondaryLabel.replace(/(\S)\s*([•·])\s*(\S)/g, '$1 $2 $3');
    return {
      text: `${cleanSecondary} • ${rival.handCount}c`,
      isOneCardAlert: false,
    };
  }

  return {
    text: isOneCardAlert ? `${rival.score} pts` : `${rival.score} pts • ${rival.handCount}c`,
    isOneCardAlert,
  };
}

interface ResolvedPrimaryCta {
  label: string;
  compactLabel: string;
  enabled: boolean;
  armed: boolean;
  variant?: 'primary' | 'secondary';
  onTrigger: (cb: ParlorTableChromeCallbacks) => void;
}

function resolvePrimaryActionBlade(
  visual: TableSceneVisualState,
  stagedEntry: VisualHandCard | undefined,
  hoverPreview?: SelectedCardPreview | null,
): ResolvedPrimaryCta {
  if (visual.phase === 'hand_over' || visual.phase === 'match_over') {
    return {
      label: 'Hand Complete',
      compactLabel: 'Complete',
      enabled: false,
      armed: false,
      onTrigger: () => {},
    };
  }
  if (!visual.isHumanTurn && visual.gameId !== 'classic_war') {
    const activeRival = visual.rivals.find((r) => r.isActiveTurn);
    const rName = activeRival ? firstWordName(activeRival.name) : 'Rival';
    return {
      label: `${rName}’s Turn`,
      compactLabel: `${rName} Turn`,
      enabled: false,
      armed: false,
      onTrigger: () => {},
    };
  }

  // 1. Hearts 1-tap Claim Remaining Tricks (TRAM)
  if (visual.canClaimTram) {
    return {
      label: 'Claim Rest ▸',
      compactLabel: 'Claim Rest ▸',
      enabled: true,
      armed: true,
      onTrigger: (cb) => cb.onClaimTram(),
    };
  }

  // 2. Hearts Pass-3 Phase
  if (visual.gameId === 'hearts' && visual.phase === 'passing_cards' && visual.passEnvelope) {
    const env = visual.passEnvelope;
    const dirWord = env.directionLabel.replace(/^PASS(?:\s+3)?\s+/i, '');
    const titleCaseDir = dirWord.charAt(0).toUpperCase() + dirWord.slice(1).toLowerCase();
    if (env.readyToSend) {
      return {
        label: `Pass 3 ${titleCaseDir} ▸`,
        compactLabel: `Pass 3 ${titleCaseDir} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onPassEnvelope(),
      };
    }
    return {
      label: `Pick 3 (${env.selectedCount}/3)`,
      compactLabel: `Pass ${env.selectedCount}/3`,
      enabled: false,
      armed: false,
      onTrigger: (cb) => cb.onPassEnvelope(),
    };
  }

  // 3. Crazy Eights Wild Suit Selection
  if (visual.gameId === 'crazy_eights' && visual.phase === 'choosing_wild_suit') {
    return {
      label: 'Choose Suit ↑',
      compactLabel: 'Pick Suit ↑',
      enabled: false,
      armed: true,
      onTrigger: () => {},
    };
  }

  // 4. Go Fish
  if (visual.gameId === 'go_fish') {
    if (visual.pendingGoFishReply) {
      const rep = visual.pendingGoFishReply;
      const rankWord =
        rep.matchingCount === 1 ? getRankLabel(rep.rank) : getRankPluralLabel(rep.rank);
      if (rep.matchingCount > 0) {
        return {
          label: `Hand Over ${rep.matchingCount} ${rankWord} ▸`,
          compactLabel: `Hand Over ▸`,
          enabled: true,
          armed: true,
          onTrigger: (cb) => cb.onGoFishReply?.(),
        };
      }
      return {
        label: 'Tell ’Em: Go Fish! ▸',
        compactLabel: 'Go Fish! ▸',
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onGoFishReply?.(),
      };
    }
    if (visual.pond.isClickable) {
      // Always enable `Draw Pond ▸` whenever the center Pond is clickable — even when Coach Hints are OFF!
      return {
        label: 'Draw Pond ▸',
        compactLabel: 'Draw Pond ▸',
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onPond(),
      };
    }
    if (visual.slammableGoFishRanks && visual.slammableGoFishRanks.length > 0) {
      const stagedSlamRank =
        hoverPreview && visual.slammableGoFishRanks.includes(hoverPreview.card.rank)
          ? hoverPreview.card.rank
          : !hoverPreview &&
              stagedEntry &&
              visual.slammableGoFishRanks.includes(stagedEntry.card.rank)
            ? stagedEntry.card.rank
            : !hoverPreview && !stagedEntry
              ? visual.slammableGoFishRanks[0]
              : undefined;
      if (stagedSlamRank !== undefined) {
        const plural = getRankPluralLabel(stagedSlamRank);
        const heldCnt = visual.humanHand.filter((h) => h.card.rank === stagedSlamRank).length;
        return {
          label: heldCnt >= 4 ? `Lay ${plural} Book ▸` : `Lay ${plural} Set ▸`,
          compactLabel: `Lay ${getRankShortLabel(stagedSlamRank)}s ▸`,
          enabled: true,
          armed: true,
          onTrigger: (cb) => cb.onGoFishSlamMeld?.(stagedSlamRank),
        };
      }
    }
    const autoCapRank =
      hoverPreview && visual.capableGoFishRanks?.includes(hoverPreview.card.rank)
        ? hoverPreview.card.rank
        : !hoverPreview && stagedEntry && visual.capableGoFishRanks?.includes(stagedEntry.card.rank)
          ? stagedEntry.card.rank
          : !hoverPreview &&
              !stagedEntry &&
              visual.capableGoFishRanks &&
              visual.capableGoFishRanks.length > 0
            ? visual.capableGoFishRanks[0]
            : undefined;
    const capTarget =
      autoCapRank !== undefined
        ? `cap:${autoCapRank}`
        : visual.structuredHint?.highlightTarget?.startsWith('cap:')
          ? visual.structuredHint.highlightTarget
          : undefined;
    if (capTarget && capTarget.startsWith('cap:')) {
      const capRk = Number(capTarget.slice(4)) as Rank;
      const capStack = visual.tableStacks.find((ts) => ts.clickActionId === capTarget);
      if (capStack && capStack.isClickable) {
        const rkShort = getRankShortLabel(capRk);
        return {
          label: `Cap 4th ${rkShort} ▸`,
          compactLabel: `Cap 4th ${rkShort} ▸`,
          enabled: true,
          armed: true,
          onTrigger: (cb) => cb.onTableStack(capTarget),
        };
      }
    }
    const targetRival =
      visual.rivals.find((r) => r.isSelectedTarget) ??
      visual.rivals.find((r) => r.isTargetable) ??
      visual.rivals[0];
    const targetShortName = targetRival ? firstWordName(targetRival.name) : 'Rival';
    const isMultiTargetGoFish = visual.rivals.length > 1 && Boolean(targetRival);
    const focalPreview = hoverPreview ?? (stagedEntry ? visual.selectedCardPreview : undefined);
    if (focalPreview && focalPreview.canCommit) {
      const plural = getRankPluralLabel(focalPreview.card.rank);
      const isCapAction = focalPreview.actionLabel.startsWith('Cap 4th');
      const isLayAction = focalPreview.actionLabel.startsWith('Lay ');
      const rkShort = getRankShortLabel(focalPreview.card.rank);
      const compactRank = plural.length <= 4 ? plural : `${rkShort}s`;
      return {
        label: `${focalPreview.actionLabel} ▸`,
        compactLabel: isCapAction
          ? `Cap 4th ${rkShort} ▸`
          : isLayAction
            ? `Lay ${rkShort}s ▸`
            : isMultiTargetGoFish
              ? `Ask ${targetShortName}: ${compactRank} ▸`
              : `Ask ${plural} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) =>
          isCapAction
            ? cb.onTableStack(`cap:${focalPreview.card.rank}`)
            : isLayAction
              ? cb.onGoFishSlamMeld?.(focalPreview.card.rank)
              : (cb.onCommitHandCard ?? cb.onHandCard)(focalPreview.cardId),
      };
    }
    const selCard = stagedEntry ?? visual.humanHand.find((h) => h.isSelected);
    if (selCard) {
      const plural = getRankPluralLabel(selCard.card.rank);
      const rkShort = getRankShortLabel(selCard.card.rank);
      const compactRank = plural.length <= 4 ? plural : `${rkShort}s`;
      const actLabel = visual.selectedActionLabel ?? `Ask ${targetShortName} for ${plural}`;
      return {
        label: `${actLabel} ▸`,
        compactLabel: isMultiTargetGoFish
          ? `Ask ${targetShortName}: ${compactRank} ▸`
          : `Ask ${plural} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => (cb.onCommitHandCard ?? cb.onHandCard)(selCard.card.id),
      };
    }
    return {
      label: isDesktopPointerViewport()
        ? isMultiTargetGoFish
          ? `Click a card to Ask ${targetShortName}`
          : 'Click a card to Ask'
        : isMultiTargetGoFish
          ? `Touch Card to Ask ${targetShortName}`
          : 'Touch Card to Ask',
      compactLabel: isMultiTargetGoFish ? `Ask ${targetShortName}` : 'Pick Card',
      enabled: false,
      armed: false,
      onTrigger: () => {},
    };
  }

  // 5. Gin Rummy
  if (visual.gameId === 'gin_rummy') {
    if (visual.pond.isClickable) {
      const topDiscard = visual.centerCards[visual.centerCards.length - 1];
      if (
        visual.structuredHint?.highlightTarget === 'gin_draw_discard' &&
        topDiscard &&
        topDiscard.isClickable
      ) {
        const upBadge = formatCardBadge(topDiscard.card);
        return {
          label: `Take ${upBadge} ▸`,
          compactLabel: `Take ${upBadge} ▸`,
          enabled: true,
          armed: true,
          variant: 'primary',
          onTrigger: (cb) => cb.onCenterCard('gin_draw_discard'),
        };
      }
      if (
        visual.ginFirstUpcardOption?.canPass &&
        visual.structuredHint?.highlightTarget === 'pass_upcard'
      ) {
        return {
          label: 'Pass Upcard ▸',
          compactLabel: 'Pass Upcard ▸',
          enabled: true,
          armed: true,
          onTrigger: (cb) => (cb.onGinPassUpcard ?? cb.onPond)(),
        };
      }
      if (visual.structuredHint?.highlightTarget === 'pond') {
        return {
          label: 'Draw Stock ▸',
          compactLabel: 'Draw Stock ▸',
          enabled: true,
          armed: true,
          onTrigger: (cb) => cb.onPond(),
        };
      }
      if (visual.ginFirstUpcardOption?.canPass) {
        return {
          label: 'Take Upcard or Pass',
          compactLabel: 'Upcard / Pass',
          enabled: false,
          armed: false,
          onTrigger: () => {},
        };
      }
      return {
        label: isDesktopPointerViewport() ? 'Click Stock or Upcard' : 'Tap Stock or Upcard',
        compactLabel: 'Draw Stock',
        enabled: false,
        armed: false,
        onTrigger: () => {},
      };
    }
    if (
      visual.coin.enabled &&
      (!stagedEntry || visual.structuredHint?.highlightTarget === 'coin')
    ) {
      const isGin = visual.coin.topLabel === 'GIN!';
      return {
        label: isGin ? 'Declare Gin! ▸' : `Knock (${visual.coin.subLabel}) ▸`,
        compactLabel: isGin ? 'Gin! ▸' : 'Knock! ▸',
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    if (stagedEntry && stagedEntry.isPlayable) {
      const act =
        visual.selectedCardId === stagedEntry.card.id && visual.selectedActionLabel
          ? visual.selectedActionLabel
          : `Discard ${formatCardBadge(stagedEntry.card)}`;
      return {
        label: `${act} ▸`,
        compactLabel: `${act} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onHandCard(stagedEntry.card.id),
      };
    }
    if (hoverPreview && hoverPreview.canCommit) {
      return {
        label: `${hoverPreview.actionLabel} ▸`,
        compactLabel: `${hoverPreview.actionLabel} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onHandCard(hoverPreview.cardId),
      };
    }
    if (
      visual.selectedCardId &&
      visual.selectedCardPreview?.canCommit &&
      visual.humanHand.some((h) => h.card.id === visual.selectedCardId && h.isPlayable)
    ) {
      const selAct = visual.selectedCardPreview.actionLabel;
      const selId = visual.selectedCardId;
      return {
        label: `${selAct} ▸`,
        compactLabel: `${selAct} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onHandCard(selId),
      };
    }
    if (visual.coin.enabled) {
      const isGin = visual.coin.topLabel === 'GIN!';
      return {
        label: isGin ? 'Declare Gin! ▸' : `Knock (${visual.coin.subLabel}) ▸`,
        compactLabel: isGin ? 'Gin! ▸' : 'Knock! ▸',
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    return {
      label: isDesktopPointerViewport() ? 'Click a card to Discard' : 'Tap a card to Discard',
      compactLabel: 'Discard',
      enabled: false,
      armed: false,
      onTrigger: () => {},
    };
  }

  // 6. Classic War
  if (visual.gameId === 'classic_war') {
    const isFaceDownWar = Boolean(visual.humanHand[0]?.faceDown);
    const warStep = resolveWarStepPromptInfo(visual);
    if (warStep && (warStep.mode === 'lay_burn' || warStep.mode === 'champion_flip')) {
      return {
        label: warStep.ctaLabel,
        compactLabel: warStep.compactCtaLabel,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    if (isFaceDownWar) {
      if (visual.coin.armed) {
        return {
          label: 'Flip War! ▸',
          compactLabel: 'Flip War! ▸',
          enabled: visual.coin.enabled,
          armed: true,
          onTrigger: (cb) => cb.onPrimaryCoin(),
        };
      }
      return {
        label: 'Flip Card ▸',
        compactLabel: 'Flip Card ▸',
        enabled: visual.coin.enabled,
        armed: visual.coin.enabled,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    const warFocal =
      stagedEntry && stagedEntry.isPlayable
        ? stagedEntry
        : visual.humanHand.length > 1 && visual.selectedCardId
          ? visual.humanHand.find((h) => h.card.id === visual.selectedCardId && h.isPlayable)
          : undefined;
    if (warFocal) {
      const badge = formatCardBadge(warFocal.card);
      return {
        label: `Deploy ${badge} ▸`,
        compactLabel: `Play ${badge} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onHandCard(warFocal.card.id),
      };
    }
    if (hoverPreview && hoverPreview.canCommit && visual.humanHand.length > 1) {
      return {
        label: `${hoverPreview.actionLabel} ▸`,
        compactLabel: `${hoverPreview.actionLabel} ▸`,
        enabled: true,
        armed: true,
        onTrigger: (cb) => cb.onHandCard(hoverPreview.cardId),
      };
    }
    if (visual.coin.armed) {
      return {
        label: 'Flip War! ▸',
        compactLabel: 'War! ▸',
        enabled: visual.coin.enabled,
        armed: true,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    if (visual.structuredHint) {
      return {
        label: `${visual.structuredHint.recommendedLabel} ▸`,
        compactLabel: 'Flip Duel ▸',
        enabled: visual.coin.enabled,
        armed: true,
        onTrigger: (cb) => cb.onPrimaryCoin(),
      };
    }
    if (visual.humanHand.length > 1) {
      return {
        label: 'Choose Reserve Card',
        compactLabel: 'Pick Card',
        enabled: false,
        armed: false,
        onTrigger: () => {},
      };
    }
    return {
      label: 'Flip Card ▸',
      compactLabel: 'Flip Card ▸',
      enabled: visual.coin.enabled,
      armed: visual.coin.enabled,
      onTrigger: (cb) => cb.onPrimaryCoin(),
    };
  }

  // 7. Old Maid — manual pairing & genuine blind fan plucking (ZERO random-slot autopilot button!)
  if (visual.gameId === 'old_maid') {
    const omPreview = hoverPreview ?? (stagedEntry ? visual.selectedCardPreview : undefined);
    if (omPreview && omPreview.canCommit && omPreview.actionLabel.startsWith('Lay Pair')) {
      return {
        label: `${omPreview.actionLabel} ▸`,
        compactLabel: 'Lay Pair ▸',
        enabled: true,
        armed: true,
        variant: 'primary',
        onTrigger: (cb) => (cb.onCommitHandCard ?? cb.onHandCard)(omPreview.cardId),
      };
    }
    if (visual.holdableOldMaidPairCount && visual.holdableOldMaidPairCount > 0) {
      const cnt = visual.holdableOldMaidPairCount;
      return {
        label: cnt === 1 ? 'Lay Matching Pair ▸' : `Lay ${cnt} Pairs ▸`,
        compactLabel: cnt === 1 ? 'Lay Pair ▸' : `Lay ${cnt} Pairs ▸`,
        enabled: true,
        armed: true,
        variant: 'primary',
        onTrigger: (cb) => cb.onLayOldMaidPairs?.(),
      };
    }
    if (omPreview && omPreview.canCommit) {
      return {
        label: `${omPreview.actionLabel} ▸`,
        compactLabel: `${omPreview.actionLabel} ▸`,
        enabled: true,
        armed: false,
        variant: 'secondary',
        onTrigger: (cb) => cb.onHandCard(omPreview.cardId),
      };
    }
    const donor =
      visual.rivals.find((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0) ??
      visual.rivals.find((r) => r.isTargetable && r.handCount > 0);
    if (visual.isHumanTurn && donor && donor.handCount > 0) {
      const rShort = firstWordName(donor.name);
      if (donor.hintedBlindSlot !== undefined) {
        const slotIdx = donor.hintedBlindSlot;
        return {
          label: `Pluck ${rShort} #${slotIdx + 1} ▸`,
          compactLabel: `Pluck #${slotIdx + 1} ▸`,
          enabled: true,
          armed: true,
          variant: 'primary',
          onTrigger: (cb) => cb.onRivalBlindSlot(donor.playerId, slotIdx),
        };
      }
      return {
        label: donor.handCount === 1 ? `Pluck ${rShort}’s Last Card` : `Pluck ${rShort}’s Fan`,
        compactLabel: `Pluck ${rShort}`,
        enabled: false,
        armed: false,
        variant: 'secondary',
        onTrigger: () => {},
      };
    }
    return {
      label: 'Await Neighbor',
      compactLabel: 'Wait Turn',
      enabled: false,
      armed: false,
      variant: 'secondary',
      onTrigger: () => {},
    };
  }

  // 8. Crazy Eights & Hearts Trick Play
  if (stagedEntry && stagedEntry.isPlayable) {
    const act =
      visual.selectedCardId === stagedEntry.card.id && visual.selectedActionLabel
        ? visual.selectedActionLabel
        : `Play ${formatCardBadge(stagedEntry.card)}`;
    return {
      label: `${act} ▸`,
      compactLabel: `${act} ▸`,
      enabled: true,
      armed: true,
      variant: 'primary',
      onTrigger: (cb) => cb.onHandCard(stagedEntry.card.id),
    };
  }
  if (hoverPreview && hoverPreview.canCommit) {
    return {
      label: `${hoverPreview.actionLabel} ▸`,
      compactLabel: `${hoverPreview.actionLabel} ▸`,
      enabled: true,
      armed: true,
      variant: 'primary',
      onTrigger: (cb) => cb.onHandCard(hoverPreview.cardId),
    };
  }
  if (
    visual.selectedCardId &&
    visual.selectedCardPreview?.canCommit &&
    visual.humanHand.some((h) => h.card.id === visual.selectedCardId && h.isPlayable)
  ) {
    const selAct = visual.selectedCardPreview.actionLabel;
    const selId = visual.selectedCardId;
    return {
      label: `${selAct} ▸`,
      compactLabel: `${selAct} ▸`,
      enabled: true,
      armed: true,
      variant: 'primary',
      onTrigger: (cb) => cb.onHandCard(selId),
    };
  }

  if (visual.gameId === 'crazy_eights' && visual.canHoldAndPass) {
    return {
      label: 'Hold & Pass ▸',
      compactLabel: 'Hold/Pass ▸',
      enabled: true,
      armed: false,
      variant: 'secondary',
      onTrigger: (cb) => cb.onHoldAndPass?.(),
    };
  }

  const legalCards = visual.humanHand.filter((h) => h.isPlayable);
  if (
    visual.gameId === 'crazy_eights' &&
    visual.pond.isClickable &&
    visual.structuredHint?.highlightTarget === 'pond'
  ) {
    const drawLbl =
      visual.coin.topLabel.startsWith('DRAW +') ? `${visual.coin.topLabel} ▸` : 'Draw Stock ▸';
    return {
      label: drawLbl,
      compactLabel: drawLbl,
      enabled: true,
      armed: true,
      variant: 'primary',
      onTrigger: (cb) => cb.onPond(),
    };
  }

  if (visual.gameId === 'crazy_eights' && legalCards.length === 0 && visual.pond.isClickable) {
    return {
      label: isDesktopPointerViewport() ? 'Click Stock to Draw' : 'Tap Stock to Draw',
      compactLabel: 'Draw Stock',
      enabled: false,
      armed: false,
      variant: 'secondary',
      onTrigger: () => {},
    };
  }

  if (visual.gameId === 'crazy_eights' && visual.pond.isClickable) {
    return {
      label: isDesktopPointerViewport() ? 'Click Card or Stock' : 'Touch Card or Stock',
      compactLabel: 'Play Card',
      enabled: false,
      armed: false,
      variant: 'secondary',
      onTrigger: () => {},
    };
  }

  return {
    label: isDesktopPointerViewport() ? 'Click a highlighted card' : 'Play a card',
    compactLabel: 'Play Card',
    enabled: false,
    armed: false,
    onTrigger: () => {},
  };
}

function compactGoFishAskDetail(visual: TableSceneVisualState, rawDetail: string): string {
  const trimmed = rawDetail.trim();
  if (!trimmed) return '';
  const isCompactLandscapePrompt =
    typeof window !== 'undefined' &&
    window.innerHeight > 0 &&
    window.innerHeight < 540 &&
    window.innerWidth > window.innerHeight;
  const askMatch = trimmed.match(
    /^.+?\s+selected\s+[—–-]\s+ask\s+(.+?)\s+for\s+([^\s(]+(?:\s*\(Hook ×2\))?)(?:\s*\(tap another rival badge to switch\))?$/i,
  );
  if (!askMatch) {
    // Portrait multi-target staged fallback (`Tap 7 again or tap Gus to ask for 7s`): rewrite cleanly!
    const tapAgainMatch = trimmed.match(
      /^tap\s+\S+\s+again\s+or\s+tap\s+(.+?)\s+to\s+ask\s+for\s+([^\s(]+(?:\s*\(Hook ×2\))?)$/i,
    );
    if (tapAgainMatch) {
      const targetShortFallback = firstWordName(tapAgainMatch[1].trim());
      const rankFallback = tapAgainMatch[2].trim();
      return `Ask ${targetShortFallback} for ${rankFallback}`;
    }
    // Portrait multi-target pre-selection whisper (handles BOTH real `'Your turn — ask for a rank'`
    // AND `'Tap/Pick/Touch a card...'`): crisp 5-word single-line callout (`<= 7` words Law 3 — target chips below handle switching!).
    if (
      visual.isHumanTurn &&
      !visual.pond.isClickable &&
      !visual.pendingGoFishReply &&
      visual.rivals.length > 1 &&
      (/^(?:tap|pick|touch|click|choose)\s+a\s+card\b/i.test(trimmed) ||
        /^your\s+turn\b.*ask\s+for\s+a\s+rank/i.test(trimmed))
    ) {
      const locked =
        visual.rivals.find((r) => r.isSelectedTarget) ??
        visual.rivals.find((r) => r.isTargetable);
      if (locked) {
        const lockedShort = firstWordName(locked.name);
        return `Asking ${lockedShort} · Tap a card`;
      }
    }
    return trimmed;
  }
  const targetShort = firstWordName(askMatch[1].trim());
  const rankAndHook = askMatch[2].trim();
  if (isCompactLandscapePrompt) {
    return `Ask ${targetShort} for ${rankAndHook}`;
  }
  if (visual.rivals.length > 1) {
    const otherRival =
      visual.rivals.find((r) => r.isTargetable && !r.isSelectedTarget) ??
      visual.rivals.find(
        (r) =>
          r.isTargetable &&
          firstWordName(r.name).toLowerCase() !== targetShort.toLowerCase(),
      ) ??
      visual.rivals.find(
        (r) =>
          !r.isSelectedTarget &&
          firstWordName(r.name).toLowerCase() !== targetShort.toLowerCase(),
      );
    if (otherRival) {
      const otherCompass = otherRival.seatCompass ?? otherRival.compass;
      const otherShort = firstWordName(otherRival.name);
      const cueStr =
        otherCompass === 'west'
          ? `◄ ${otherShort}`
          : otherCompass === 'north'
            ? `▲ ${otherShort}`
            : `${otherShort} ►`;
      return `Ask ${targetShort} for ${rankAndHook} · tap ${cueStr} to switch`;
    }
  }
  return `Ask ${targetShort} for ${rankAndHook}`;
}

function compactDiegeticPrompt(visual: TableSceneVisualState, rawPrompt: string): string {
  const trimmed = rawPrompt.trim();
  if (!trimmed) return '';

  if (visual.gameId === 'classic_war') {
    if (/^Tap Flip Card or your (?:Left Deck to battle|face-down top card!?)$/i.test(trimmed)) {
      return 'Tap your deck to flip';
    }
    if (/^Choose 1 of your 3 Reserve Cards to duel$/i.test(trimmed)) {
      return 'Pick a reserve card to duel';
    }
    if (/^WAR!\s*Tap Flip War! or your face-down card$/i.test(trimmed)) {
      return 'WAR! Tap deck or Flip War';
    }
    if (/^WAR!\s*Tap a Reserve Soldier or Flip War!$/i.test(trimmed)) {
      return 'WAR! Pick a reserve card';
    }
    return trimmed;
  }

  if (visual.gameId === 'crazy_eights') {
    const capSuit = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
    const topDiscard = visual.centerCards[visual.centerCards.length - 1]?.card;
    const c8MatchRank = trimmed.match(
      /^Play\s+([♠♥♦♣])\s+(spades|hearts|diamonds|clubs),\s*match\s+rank,\s*or\s+Wild\s+8!?$/i,
    );
    if (c8MatchRank) {
      const rankLabel = topDiscard
        ? `Match ${getRankShortLabel(topDiscard.rank)}`
        : 'Match Rank';
      return `${c8MatchRank[1]} ${capSuit(c8MatchRank[2])} · ${rankLabel} · Wild 8`;
    }
    const c8WildOnly = trimmed.match(
      /^Play\s+([♠♥♦♣])\s+(spades|hearts|diamonds|clubs)\s+or\s+Wild\s+8!?$/i,
    );
    if (c8WildOnly) {
      return `${c8WildOnly[1]} ${capSuit(c8WildOnly[2])} · Wild 8`;
    }
    return trimmed;
  }

  if (visual.gameId === 'gin_rummy') {
    if (/^Deadwood\s+\d+\s+pts\s+[—–-]\s+tap\s+a\s+card\s+in\s+hand\s+to\s+discard$/i.test(trimmed)) {
      return 'Tap a card to discard';
    }
    if (/^Deadwood\s+\d+\s+pts\s+[—–-]\s+tap\s+Knock\s+or\s+a\s+card\s+to\s+discard$/i.test(trimmed)) {
      return 'Tap Knock or discard a card';
    }
    return trimmed
      .replace(/\btap the Brass KNOCK(?:\/GIN)? (?:Coin|Token)!?/gi, 'tap Knock!')
      .replace(/\bBrass KNOCK(?:\/GIN)? (?:Coin|Token)!?/gi, 'Knock!');
  }

  if (visual.gameId === 'go_fish') {
    return compactGoFishAskDetail(visual, trimmed);
  }

  if (visual.gameId === 'hearts') {
    const leadMatch = trimmed.match(
      /^Follow\s+([♠♥♦♣])(?:\s+(?:spades|hearts|diamonds|clubs)\s+if held)?(?:\s*•\s*(.+))?$/i,
    );
    if (leadMatch) {
      const suitSym = leadMatch[1];
      if (visual.trickLeaderName && visual.trickLeadCard) {
        const leaderShort = compactName(visual.trickLeaderName);
        const highCard = visual.trickHighCard;
        if (highCard && highCard !== visual.trickLeadCard) {
          return `Follow ${suitSym} • ${leaderShort} led ${visual.trickLeadCard} · ${highCard} high`;
        }
        return `Follow ${suitSym} • ${leaderShort} led ${visual.trickLeadCard}`;
      }
      const tail = leadMatch[2]?.trim();
      if (tail) {
        // Truthful fallback when structured telemetry is absent:
        // NEVER rewrite "<HighHolder> leads (<highCard>)" into "<HighHolder> led <highCard>"!
        const legacyHighMatch = tail.match(/^(.+?)\s+(?:leads|lead)\s*\(([^)]+)\)$/i);
        if (legacyHighMatch) {
          return `Follow ${suitSym} • ${legacyHighMatch[2]} high`;
        }
        return `Follow ${suitSym} • ${tail}`;
      }
      return `Follow ${suitSym} if held`;
    }
    return trimmed;
  }

  if (visual.gameId === 'old_maid') {
    const donor =
      visual.rivals.find((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0) ??
      visual.rivals.find((r) => r.isTargetable && r.handCount > 0);
    if (donor && donor.handCount === 1) {
      const donorPossessive = formatPossessive(compactName(donor.name));
      if (/^(?:Pluck|Pick)\s+(?:1|a)\s+card\s+from\s+/i.test(trimmed)) {
        return `Pluck ${donorPossessive} last card`;
      }
      if (/^Pair\s+twins\s+or\s+pluck\s+/i.test(trimmed)) {
        return `Pair twins or pluck ${donorPossessive} last card`;
      }
    }
  }

  return trimmed;
}

function resolveWhisperPillContent(
  visual: TableSceneVisualState,
  stagedEntry: VisualHandCard | undefined,
  hoverPreview?: SelectedCardPreview | null,
  ephemeralFeedback?: {
    reason: string;
    timestamp: number;
    cardId?: string;
    target?: string;
    tone?: 'error' | 'status';
  } | null,
): { text: string; isRejection: boolean; cardId?: string; actionLabel?: string; hookBadgeText?: string } {
  if (
    ephemeralFeedback &&
    Date.now() - ephemeralFeedback.timestamp < 3600 &&
    !(
      visual.gameId !== 'go_fish' &&
      /^Target locked:/i.test(ephemeralFeedback.reason.trim())
    )
  ) {
    return {
      text: ephemeralFeedback.reason,
      isRejection: ephemeralFeedback.tone !== 'status',
      cardId: ephemeralFeedback.cardId,
    };
  }
  if (visual.lastRejection && Date.now() - visual.lastRejection.timestamp < 4800) {
    return {
      text: visual.lastRejection.reason,
      isRejection: true,
      cardId: visual.lastRejection.cardId,
    };
  }

  if (visual.pendingGoFishReply) {
    const rep = visual.pendingGoFishReply;
    const askerLabel = compactName(rep.askerName);
    const asksVerb = askerLabel.toLowerCase() === 'you' ? 'ask' : 'asks';
    const rawHeadline = rep.headline?.trim();
    const askerPrefixRe = new RegExp(`^${askerLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*`, 'i');
    const cleanedHeadline = rawHeadline
      ? (rep.callHook ? rawHeadline.replace(/^HOOK\s*[×x]\s*2!?\s*/i, '') : rawHeadline)
          .replace(askerPrefixRe, '')
          .replace(/^[“"]|[”"]$/g, '')
          .trim()
      : '';
    return {
      text: cleanedHeadline
        ? `${askerLabel}: “${cleanedHeadline}”`
        : `${askerLabel} ${asksVerb}: “Got any ${getRankPluralLabel(rep.rank)}?”`,
      isRejection: false,
      hookBadgeText: rep.callHook ? 'HOOK ×2 (±20)' : undefined,
    };
  }

  const activePreview = hoverPreview ?? (stagedEntry ? visual.selectedCardPreview : undefined);
  if (activePreview) {
    if (activePreview.canCommit) {
      if (
        visual.gameId === 'go_fish' ||
        (visual.gameId === 'hearts' && visual.phase === 'passing_cards')
      ) {
        return {
          text:
            visual.gameId === 'go_fish'
              ? compactGoFishAskDetail(visual, activePreview.detailLabel)
              : activePreview.detailLabel,
          isRejection: false,
          cardId: activePreview.cardId,
          actionLabel: activePreview.actionLabel,
        };
      }
      const isTouchStagedOnly = Boolean(stagedEntry && !hoverPreview);
      return {
        text: isTouchStagedOnly
          ? `${activePreview.actionLabel} ▸`
          : `${activePreview.actionLabel} — ${activePreview.detailLabel}`,
        isRejection: false,
        cardId: activePreview.cardId,
        actionLabel: activePreview.actionLabel,
      };
    }
    return {
      text: `${activePreview.actionLabel}: ${activePreview.detailLabel}`,
      isRejection: false,
      cardId: activePreview.cardId,
      actionLabel: activePreview.actionLabel,
    };
  }

  if (visual.completedTrickHold) {
    const h = visual.completedTrickHold;
    const ptsTag =
      h.pointsInTrick !== 0
        ? ` (${h.pointsInTrick > 0 ? `+${h.pointsInTrick}` : h.pointsInTrick} pts)`
        : '';
    const winnerLabel = compactName(h.winnerName);
    const takesVerb = winnerLabel.toLowerCase() === 'you' ? 'take' : 'takes';
    return {
      text: `${winnerLabel} ${takesVerb} Trick #${h.trickNumber} with ${formatCardBadge(h.winningCard)}${ptsTag}`,
      isRejection: false,
    };
  }

  const warStepWhisper = resolveWarStepPromptInfo(visual);
  if (warStepWhisper) {
    return {
      text: warStepWhisper.whisperText,
      isRejection: false,
    };
  }

  if (visual.warTieStage?.active) {
    const isFaceDownWar = Boolean(visual.humanHand[0]?.faceDown);
    if (visual.warTieStage.stage === 'awaiting_champion' && isFaceDownWar) {
      return {
        text: 'WAR! Tap your deck to flip',
        isRejection: false,
      };
    }
    return {
      text: visual.warTieStage.chantLabel,
      isRejection: false,
    };
  }

  if (visual.diegeticPrompt) {
    return {
      text: compactDiegeticPrompt(visual, visual.diegeticPrompt),
      isRejection: false,
      cardId: visual.selectedCardId,
      actionLabel: visual.selectedActionLabel,
    };
  }

  const activeRival = visual.rivals.find((r) => r.isActiveTurn);
  if (activeRival) {
    // Producer Law: NEVER narrate "Gus is studying his cards closely" or "Gus's turn..." like a book!
    // The camera, character glance, and active seat glow already show whose turn it is cleanly.
    return {
      text: '',
      isRejection: false,
    };
  }

  return {
    text: visual.scorepad.footerPrompt || '',
    isRejection: false,
  };
}

function isPokerHeroTableViewCamera(
  preset: string | null | undefined,
  opts: {
    splitScreenActive?: boolean;
    tableCamActive?: boolean;
    pokerStareDown?: unknown;
    isHumanTurn?: boolean;
  },
): boolean {
  if (opts.splitScreenActive || opts.tableCamActive || opts.pokerStareDown) return false;
  if (
    typeof document !== 'undefined' &&
    document.body?.classList.contains('director-cinematic-closeup')
  ) {
    return false;
  }
  const clean = (preset ?? '').trim().toLowerCase();
  if (!clean) return true;
  // [PROD-P2-07b & 02b Portrait Hero Turn] Stage 2.1 Cam A (`iso_actor_0deg`) hides Hero's hand-rank pill on CPU close-ups,
  // while keeping it visible on Portrait `02b` Hero Turn (`isHumanTurn === true` with `preserveFeltContext: true`)!
  if (clean === 'iso_actor_0deg' || clean.includes('iso_actor')) {
    return Boolean(opts.isHumanTurn);
  }
  return (
    clean === 'seated' ||
    clean === 'classic_seated' ||
    clean === 'player_ots' ||
    clean === 'topdown' ||
    clean === 'hero_table' ||
    clean === 'overhead_felt_action'
  );
}

export function renderParlorTableChrome(
  uiRoot: HTMLElement,
  state: ParlorTableChromeState,
  callbacks: ParlorTableChromeCallbacks,
): void {
  const {
    visual,
    stagedCard,
    hoverPreview,
    activePopover,
    activeHint,
    lastCompletedTrick,
    handedness,
  } = state;
  const deckFourColor = getDeckDef(visual.deckId).fourColor;
  const useFourColor = state.fourColorSuits || deckFourColor;

  const stagedEntry = stagedCard
    ? visual.humanHand.find(
        (h) => h.card.id === stagedCard.cardId || h.clickKey === stagedCard.clickKey,
      )
    : undefined;

  const seatByPlayerId = new Map((visual.seats ?? []).map((s) => [s.playerId, s]));
  const isBrightVenue = isBrightDaytimeVenue(visual.worldId);
  const brightVenueScrimVar =
    '--bright-venue-scrim:radial-gradient(closest-side at 50% 50%,rgba(6,7,12,0.90) 0%,rgba(6,7,12,0.68) 58%,rgba(6,7,12,0) 98%);';
  const brightPlateScrimCss = isBrightVenue
    ? `${brightVenueScrimVar}text-shadow:0 1px 2px rgba(0,0,0,0.99),0 0 8px rgba(0,0,0,0.92),0 2px 12px rgba(0,0,0,0.72);`
    : '';
  const hasNorthRival = visual.rivals.some((r) => (r.seatCompass ?? r.compass) === 'north');
  const hasWestRival = visual.rivals.some((r) => (r.seatCompass ?? r.compass) === 'west');
  const hasSideRivals =
    hasWestRival || visual.rivals.some((r) => (r.seatCompass ?? r.compass) === 'east');
  const showWildPetals =
    visual.gameId === 'crazy_eights' && visual.phase === 'choosing_wild_suit';
  const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 760;

  // Support 2 simultaneous speakers on wide/landscape tables (1 on narrow portrait so West & East never collide!)
  // Auto-hide legacy ParlorTableChrome dialogue & spotlight when BroadcastChrome owns the live banter/chyron stage,
  // or while a popover / Wild-8 compass / showdown is open.
  const broadcastOwnsBanter = Boolean(state.useBroadcastHud);
  const showdownActive = Boolean(state.showdownActive);
  const maxSimultaneousSpeakers = isNarrowViewport ? 1 : 2;
  const activeSpeakerIds =
    broadcastOwnsBanter || showdownActive || activePopover !== null || showWildPetals
      ? new Set<string>()
      : new Set(
          visual.rivals
            .filter((r) => Boolean(r.speechSlip?.headline))
            .slice(0, maxSimultaneousSpeakers)
            .map((r) => r.playerId),
        );

  const projectionByPlayerId = new Map(
    (state.seatProjections ?? []).map((p) => [p.playerId, p]),
  );

  // [R7] Guarantee 100% unique `data-testid` per seated rival across 6-Max Poker & 4P Blackjack
  // (kills duplicate `seat-medallion-west` when 2 rivals occupy west_near / west_far!).
  const nonDealerCardinalCount: Record<SeatCompass, number> = {
    north: 0,
    south: 0,
    west: 0,
    east: 0,
  };
  for (const r of visual.rivals) {
    if (isBlackjackDealerRival(visual, r) || isRivalSeatDeparted(visual, r)) continue;
    const rc: SeatCompass = r.seatCompass ?? r.compass ?? 'north';
    nonDealerCardinalCount[rc] = (nonDealerCardinalCount[rc] ?? 0) + 1;
  }
  const usedMedallionTestIds = new Set<string>();
  const compassSeenCount: Record<SeatCompass, number> = {
    north: 0,
    south: 0,
    west: 0,
    east: 0,
  };

  const renderSeatMedallion = (rival: VisualRivalSeat): string => {
    if (isRivalSeatDeparted(visual, rival)) return '';
    const compass: SeatCompass = rival.seatCompass ?? rival.compass ?? 'north';
    const isBjDealerSeat = isBlackjackDealerRival(visual, rival);
    const sameSideIdx = isBjDealerSeat ? 0 : compassSeenCount[compass]++;
    const inferred6MaxKey =
      rival.seatCompass6Max ??
      ((compass === 'west' || compass === 'east') && nonDealerCardinalCount[compass] > 1
        ? `${compass}_${sameSideIdx === 0 ? 'near' : 'far'}`
        : compass);
    const seatKey6Max = inferred6MaxKey;
    const isPoker6MaxSeat =
      (visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack') &&
      (Boolean(rival.seatCompass6Max) || nonDealerCardinalCount[compass] > 1);
    let medallionTestId = isBjDealerSeat
      ? 'seat-medallion-north'
      : isPoker6MaxSeat && seatKey6Max !== compass
        ? `seat-medallion-${seatKey6Max}`
        : visual.gameId === 'poker_holdem' && Boolean(rival.seatCompass6Max)
          ? `seat-medallion-${seatKey6Max}`
          : `seat-medallion-${compass}`;
    if (usedMedallionTestIds.has(medallionTestId)) {
      const disambigKey =
        compass === 'west' || compass === 'east'
          ? `seat-medallion-${compass}_${sameSideIdx === 0 ? 'near' : 'far'}`
          : `seat-medallion-${compass}-${sameSideIdx + 1}`;
      medallionTestId = usedMedallionTestIds.has(disambigKey)
        ? `${medallionTestId}-${sameSideIdx + 1}`
        : disambigKey;
    }
    usedMedallionTestIds.add(medallionTestId);
    const seatMeta = seatByPlayerId.get(rival.playerId);
    const stat = formatSeatStatLine(visual, rival, seatMeta);
    const isDropTarget = visual.gameId === 'go_fish' && rival.isTargetable;
    const proj = projectionByPlayerId.get(rival.playerId);
    const viewportW = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight || 0 : 0;
    const isPortrait6MaxSideEdge =
      viewportW > 0 &&
      viewportW < 760 &&
      viewportH >= 540 &&
      visual.gameId === 'poker_holdem' &&
      visual.rivals.length >= 4 &&
      (compass === 'west' || compass === 'east');
    const isOffscreen = isPortrait6MaxSideClippedOffscreen(proj, viewportW, isPortrait6MaxSideEdge);

    const isGoFishMultiTarget =
      visual.gameId === 'go_fish' &&
      visual.rivals.length > 1 &&
      visual.phase === 'playing' &&
      visual.isHumanTurn &&
      !visual.pond.isClickable &&
      visual.rivals.some((r) => r.isTargetable);
    const isGoFishLocked = isGoFishMultiTarget && Boolean(rival.isSelectedTarget);
    const isGoFishDimmed = isGoFishMultiTarget && !rival.isSelectedTarget;
    const isPokerRivalTilted = Boolean(visual.gameId === 'poker_holdem' && rival.isTilted);
    const isPokerStareDownArmed = Boolean(
      visual.gameId === 'poker_holdem' &&
        !showdownActive &&
        activePopover === null &&
        visual.pokerHud &&
        !visual.pokerHud.stareDownUsedThisHand &&
        visual.pokerHud.canStareDownSeatIds?.includes(rival.playerId),
    );
    const sixMaxCorridorCls = isPoker6MaxSeat ? resolveSixMaxCorridorClass(seatKey6Max) : '';

    const cls = [
      'seat-medallion',
      `seat-medallion--${compass}`,
      isPoker6MaxSeat ? `seat-medallion--${seatKey6Max}` : '',
      isBjDealerSeat ? 'seat-medallion--bj-dealer' : '',
      hasNorthRival && (compass === 'west' || compass === 'east') ? 'seat-medallion--4p-side' : '',
      rival.isActiveTurn ? 'is-active-turn' : '',
      rival.isTargetable ? 'is-targetable' : '',
      rival.isSelectedTarget ? 'is-selected-target' : '',
      rival.isFolded ? 'is-folded' : '',
      rival.isAllIn ? 'is-allin' : '',
      isPokerRivalTilted ? 'is-tilted' : '',
      isPokerStareDownArmed ? 'is-staredown-armed' : '',
      isGoFishLocked ? 'is-gofish-locked' : '',
      isGoFishDimmed ? 'is-gofish-dimmed' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <div
        class="seat-medallion-anchor seat-medallion-anchor--${compass} ${isPoker6MaxSeat ? `seat-medallion-anchor--${seatKey6Max}` : ''} ${sixMaxCorridorCls} ${hasNorthRival ? 'has-north' : ''} ${hasSideRivals ? 'has-side-rivals' : ''} ${isOffscreen ? 'is-offscreen' : ''}"
        data-seat-compass="${compass}"
        data-seat-compass-6max="${seatKey6Max}"
        data-seat-player-id="${esc(rival.playerId)}"
      >
        <button
          type="button"
          class="${cls}"
          data-testid="${esc(medallionTestId)}"
          data-rival-seat="${esc(rival.playerId)}"
          ${isPokerRivalTilted ? 'data-tilted="true" data-rival-tilted="1"' : ''}
          ${isPokerStareDownArmed ? `data-staredown-armed="1" data-staredown-target="${esc(rival.playerId)}"` : ''}
          ${isDropTarget ? `data-drop-rival="${esc(rival.playerId)}"` : ''}
          ${isGoFishLocked ? 'data-gofish-locked-target="1"' : ''}
          aria-label="${esc(rival.name)} (${seatKey6Max} seat${isGoFishLocked ? ', target locked to ask' : ''}${isPokerStareDownArmed ? ', tap to stare down' : ''}): ${esc(stat.text)}"
        >
          <span class="seat-medallion__plate ${isBrightVenue ? 'is-bright-venue' : ''} ${isGoFishLocked ? 'is-gofish-locked' : ''} ${rival.isFolded ? 'is-folded' : ''}"${isBrightVenue ? ` style="${brightPlateScrimCss}"` : ''}>
            <span class="seat-medallion__turn-dot" aria-hidden="true"></span>
            ${
              visual.gameId === 'poker_holdem' && rival.isDealer
                ? `<span class="poker-dealer-btn" data-testid="poker-dealer-puck-${esc(seatKey6Max)}" style="width:18px;height:18px;font-size:11px;margin-right:3px;flex:0 0 auto;">D</span>`
                : ''
            }
            ${
              isGoFishLocked
                ? `<span class="seat-medallion__ask-tag" data-testid="gofish-ask-lock-tag">ASK ▸</span>`
                : ''
            }
            <span class="seat-medallion__meta">
              <span class="seat-medallion__name seat-name">${esc(firstWordName(rival.name))}</span>
              <span class="seat-sep" aria-hidden="true">•</span>
              <span class="seat-medallion__stats seat-stat">
                ${stat.isOneCardAlert ? `<span class="seat-medallion__one-card">1 CARD!</span> ` : ''}
                <span>${
                  stat.penaltyTag
                    ? esc(stat.text).replace(
                        esc(stat.penaltyTag),
                        `<span class="seat-medallion__penalty ${stat.penaltyTag.startsWith('(+') ? 'is-ruby' : 'is-bonus'}">${esc(stat.penaltyTag)}</span>`,
                      )
                    : esc(stat.text)
                }</span>
                ${
                  visual.gameId === 'poker_holdem' &&
                  rival.lastActionShort &&
                  !rival.isFolded &&
                  !rival.isAllIn &&
                  !rival.isEliminated
                    ? `<span class="poker-seat-badge ${resolvePokerSeatBadgeClass(rival.lastActionShort)}" data-testid="poker-seat-badge-${esc(seatKey6Max)}" style="margin-left:4px;padding:1px 6px;font-size:11px;">${esc(rival.lastActionShort)}</span>`
                    : ''
                }
                ${
                  visual.gameId === 'go_fish' &&
                  (rival.lastAskedRank ?? rival.lastSoughtRanks?.[0])
                    ? `<span class="seat-medallion__asked-tag" data-testid="gofish-asked-tag-${esc(rival.playerId)}">Asked: ${esc(getRankShortLabel((rival.lastAskedRank ?? rival.lastSoughtRanks?.[0])!))}</span>`
                    : ''
                }
                ${
                  visual.gameId === 'old_maid' &&
                  visual.isHumanTurn &&
                  Boolean(rival.allowBlindSlotPick) &&
                  rival.handCount > 0
                    ? `<span class="seat-medallion__pick-badge" data-testid="old-maid-pick-badge">◄ Pick 1</span>`
                    : ''
                }
              </span>
            </span>
          </span>
        </button>
      </div>
    `;
  };

  const isMultiSide6Max =
    (visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack') && visual.rivals.length >= 4;
  const westRival = isMultiSide6Max
    ? undefined
    : visual.rivals.find((r) => (r.seatCompass ?? r.compass) === 'west');
  const eastRival = isMultiSide6Max
    ? undefined
    : visual.rivals.find((r) => (r.seatCompass ?? r.compass) === 'east');
  const renderEdgeSeatCue = (
    compass: 'west' | 'east',
    rival: VisualRivalSeat | undefined,
  ): string => {
    if (!rival || isRivalSeatDeparted(visual, rival)) return '';
    const isManualFocused = state.cameraFocusState?.manualFocusSeat === compass;
    const isTargetable = Boolean(rival.isTargetable || rival.allowBlindSlotPick);
    const isGoFishSwitch =
      visual.gameId === 'go_fish' &&
      visual.rivals.length > 1 &&
      visual.phase === 'playing' &&
      visual.isHumanTurn &&
      Boolean(rival.isTargetable);
    const isSelectedEdge = Boolean(rival.isSelectedTarget);
    const shortName = esc(firstWordName(rival.name));
    const seatMeta = seatByPlayerId.get(rival.playerId);
    let countTag =
      visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack'
        ? formatCasinoChips(Math.max(0, rival.stackChips ?? rival.score ?? 0))
        : visual.gameId === 'old_maid' && rival.handCount === 0
          ? 'SAFE'
          : `${rival.handCount}c`;
    if (visual.gameId === 'go_fish') {
      const bookSrc = `${seatMeta?.secondaryStatLabel ?? ''} ${rival.secondaryLabel ?? ''}`;
      const bookMatch = bookSrc.match(/(\d+)\s*(book|books|set|sets)\b/i);
      const trackerGroup = visual.tableTracker?.seatGroups?.find(
        (g) => g.seatId === rival.playerId,
      );
      const isClubSets =
        (bookMatch ? /^set/i.test(bookMatch[2]) : false) ||
        (visual.tableTracker?.buttonLabel ?? '').startsWith('Sets');
      const bookCount = bookMatch
        ? Number(bookMatch[1])
        : trackerGroup
          ? trackerGroup.sets.length
          : isClubSets
            ? 0
            : Math.max(0, rival.score);
      countTag = `${bookCount}${isClubSets ? 'S' : 'B'} · ${rival.handCount}c`;
    }
    const rawHeartDeltaMatch =
      visual.gameId === 'hearts'
        ? seatMeta?.secondaryStatLabel.match(HEARTS_PENALTY_TAG_REGEX)
        : null;
    const formattedHeartDelta = normalizeLegacyHeartsPenaltyTag(
      rawHeartDeltaMatch ? rawHeartDeltaMatch[0] : '',
    );
    const penaltyHtml = formattedHeartDelta
      ? ` <span class="seat-edge-cue__penalty">${esc(formattedHeartDelta)}</span>`
      : '';
    const goFishAskedRankEdge =
      visual.gameId === 'go_fish' ? (rival.lastAskedRank ?? rival.lastSoughtRanks?.[0]) : undefined;
    const askedEdgeHtml = goFishAskedRankEdge
      ? ` <span class="seat-edge-cue__asked-tag" data-testid="gofish-asked-edge-${compass}">Asked: ${esc(getRankShortLabel(goFishAskedRankEdge))}</span>`
      : '';
    const countMetaHtml = `<span class="seat-edge-cue__meta">· ${esc(countTag)}${penaltyHtml}${askedEdgeHtml}</span>`;
    const askLockEdgePrefix =
      isGoFishSwitch && isSelectedEdge
        ? '<span class="seat-edge-cue__ask-tag">ASK</span> '
        : '';
    const labelHtml =
      compass === 'west'
        ? `◄ ${askLockEdgePrefix}${shortName} ${countMetaHtml}`
        : `${askLockEdgePrefix}${shortName} ${countMetaHtml} ►`;
    const ariaCount = formattedHeartDelta ? `${countTag} ${formattedHeartDelta}` : countTag;
    return `
      <button
        type="button"
        class="seat-edge-cue seat-edge-cue--${compass} ${isManualFocused ? 'is-focused' : ''} ${isTargetable ? 'is-targetable' : ''} ${isGoFishSwitch ? 'is-gofish-switch' : ''} ${isSelectedEdge ? 'is-selected-target' : ''} is-hidden"
        data-testid="seat-cue-${compass}"
        data-seat-cue="${compass}"
        ${isGoFishSwitch ? 'data-gofish-target-switch="1"' : ''}
        ${isGoFishSwitch && isSelectedEdge ? 'data-gofish-locked-target="1"' : ''}
        aria-pressed="${isManualFocused || isSelectedEdge ? 'true' : 'false'}"
        aria-label="${isGoFishSwitch ? `${isSelectedEdge ? 'Locked target: ' : 'Switch Ask target to '}${esc(compactName(rival.name))} (${compass} seat, ${esc(ariaCount)})` : `Focus ${compass} seat (${esc(compactName(rival.name))}, ${esc(ariaCount)})`}"
        title="${isGoFishSwitch ? `${isSelectedEdge ? 'Locked target: ' : 'Switch Ask target to '}${esc(compactName(rival.name))}` : `Pan camera to ${esc(compactName(rival.name))} (${compass})`}"
      ><span class="seat-edge-cue__plate ${isBrightVenue ? 'is-bright-venue' : ''} ${isGoFishSwitch && isSelectedEdge ? 'is-gofish-locked' : ''}"${isBrightVenue ? ` style="${brightPlateScrimCss}"` : ''}>${labelHtml}</span></button>
    `;
  };
  const edgeSeatCuesHtml = `${renderEdgeSeatCue('west', westRival)}${renderEdgeSeatCue('east', eastRival)}`;

  // [R7] 6-Max Portrait Off-Screen Wing Rail (`.poker-wing-rail--left` / `--right` — binds 1:1 to app.css R7 contract!):
  // Keeps off-screen 6-Max side-wing rivals (`◄ Gus · CALL $50` / `Hank · FOLD ►`) cleanly visible strictly in `y = 84..140px`
  // clear of `[💬]` and the oval table rim, with strict mutual exclusion against on-screen `.seat-medallion-anchor`!
  const pokerWingRailsHtml = (() => {
    if (
      visual.gameId !== 'poker_holdem' ||
      visual.rivals.length < 4 ||
      showdownActive ||
      activePopover !== null
    ) {
      return '';
    }
    const viewportWNow = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
    const isPortraitWingNow =
      typeof window !== 'undefined' &&
      viewportWNow > 0 &&
      viewportWNow < 760 &&
      (window.innerHeight || 0) >= 540;
    const renderWingRail = (side: 'left' | 'right'): string => {
      const targetCompass: SeatCompass = side === 'left' ? 'west' : 'east';
      const sideRivals = visual.rivals
        .filter((r) => !isRivalSeatDeparted(visual, r) && (r.seatCompass ?? r.compass) === targetCompass)
        .sort((a, b) => {
          const ka = a.seatCompass6Max ?? '';
          const kb = b.seatCompass6Max ?? '';
          const score = (k: string) => (k.endsWith('_near') ? 0 : k.endsWith('_far') ? 1 : 2);
          return score(ka) - score(kb);
        });
      if (sideRivals.length === 0) return '';
      let anyVisibleInit = false;
      const chipsHtml = sideRivals
        .map((r, idx) => {
          const sk = r.seatCompass6Max ?? `${targetCompass}_${idx === 0 ? 'near' : 'far'}`;
          const proj = projectionByPlayerId.get(r.playerId);
          const offscreenNow = Boolean(
            isPortraitWingNow && isPortrait6MaxSideClippedOffscreen(proj, viewportWNow, true),
          );
          if (offscreenNow) anyVisibleInit = true;
          const actionText = r.isFolded
            ? 'FOLD'
            : r.isAllIn
              ? 'ALL-IN'
              : r.isEliminated
                ? 'OUT'
                : r.lastActionShort
                  ? r.lastActionShort.trim().toUpperCase()
                  : formatCasinoChips(Math.max(0, r.stackChips ?? r.score ?? 0));
          const statusCls = r.isFolded || r.isEliminated
            ? 'is-folded'
            : r.isAllIn
              ? 'is-allin'
              : r.isActiveTurn
                ? 'is-acting'
                : r.lastActionShort && /raise|bet|3-?bet|4-?bet/i.test(r.lastActionShort)
                  ? 'is-raised'
                  : r.lastActionShort && /call|check/i.test(r.lastActionShort)
                    ? 'is-called'
                    : '';
          const shortName = esc(firstWordName(r.name));
          const innerHtml =
            side === 'left'
              ? `◄ <span>${shortName}</span> · <span class="poker-wing-chip__action">${esc(actionText)}</span>`
              : `<span>${shortName}</span> · <span class="poker-wing-chip__action">${esc(actionText)}</span> ►`;
          return `<div class="poker-wing-chip ${statusCls}" data-wing-player-id="${esc(r.playerId)}" data-wing-seat="${esc(sk)}" data-testid="poker-wing-chip-${esc(sk)}"${offscreenNow ? '' : ' hidden'}>${innerHtml}</div>`;
        })
        .join('');
      return `<div class="poker-wing-rail poker-wing-rail--${side}" data-testid="poker-wing-rail-${side}" role="status" aria-label="${side === 'left' ? 'Left' : 'Right'} off-screen Poker seats"${anyVisibleInit ? '' : ' hidden'}>${chipsHtml}</div>`;
    };
    return `${renderWingRail('left')}${renderWingRail('right')}`;
  })();

  // Riveted Antique-Brass Portrait Dialogue Plaque (02b / 03c sculpted hardware — zero flat web bars!)
  const activeSpeakingRivals = visual.rivals.filter(
    (r) => activeSpeakerIds.has(r.playerId) && Boolean(r.speechSlip?.headline),
  );
  const dialogueStageHtml =
    activeSpeakingRivals.length > 0
      ? `
        <div
          class="parlor-dialogue-stage ${hasNorthRival ? 'has-north' : ''} ${hasSideRivals ? 'has-side-rivals' : ''}"
          data-testid="parlor-dialogue-stage"
          role="status"
          aria-live="polite"
        >
          ${activeSpeakingRivals
            .map((rv) => {
              const spCompass: SeatCompass = rv.seatCompass ?? rv.compass ?? 'north';
              const tone = rv.speechSlip?.tone ?? 'neutral';
              const avatar = resolveMascotAvatarImgSrc(rv.mascotId, rv.name);
              return `
                <div
                  class="parlor-dialogue-line parlor-dialogue-line--${tone}"
                  data-testid="seat-speech-${spCompass}"
                >
                  <span class="parlor-dialogue-line__tag">
                    <span class="parlor-dialogue-line__speaker">${esc(compactName(rv.name))}:</span>
                    <span class="parlor-dialogue-line__sep" aria-hidden="true">•</span>
                    <span class="parlor-dialogue-line__to">TO YOU</span>
                  </span>
                  <span class="parlor-dialogue-line__quote">“${esc(rv.speechSlip!.headline)}”</span>
                  <span class="parlor-dialogue-line__coin" aria-hidden="true">
                    <img class="parlor-dialogue-line__avatar" src="${esc(avatar.src)}" data-offline-fallback="${esc(avatar.fallback)}" alt="" />
                  </span>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  // Crazy Eights Frameless Open-Center 4-Point Radial Diamond Compass (>= 48x48px each petal, open ~108px center window!)
  const wildPetalsHtml = showWildPetals
    ? `
      <div class="wild-suit-overlay" role="group" aria-label="Declare Wild 8 Suit" data-testid="wild-suit-petals">
        <div class="wild-suit-overlay__ribbon" data-testid="wild-suit-ribbon">Declare Wild 8 Suit</div>
        <div class="wild-suit-overlay__compass">
          ${(
            [
              ['hearts', '♥', 'Hearts', 'north'],
              ['spades', '♠', 'Spades', 'west'],
              ['diamonds', '♦', 'Diamonds', 'east'],
              ['clubs', '♣', 'Clubs', 'south'],
            ] as const
          )
            .map(([suit, sym, label, compassDir]) => {
              const suitHex = resolveWildMedallionSuitHex(suit, useFourColor);
              return `
                <button
                  type="button"
                  class="wild-suit-petal wild-suit-petal--${compassDir}"
                  style="--petal-ink:${suitHex};"
                  data-wild-suit-petal="${suit}"
                  data-compass="${compassDir}"
                  data-testid="wild-suit-petal-${suit}"
                  aria-label="Declare ${label} (${sym})"
                >
                  <span class="wild-suit-petal__sym" aria-hidden="true">${sym}</span>
                  <span class="wild-suit-petal__name">${label}</span>
                </button>
              `;
            })
            .join('')}
          <div class="wild-suit-overlay__window" aria-hidden="true"></div>
        </div>
      </div>
    `
    : '';

  // Contextual Low-Apron / Console Tactical Chip (ZERO top-right floating blocks over opponent speech balloons!)
  // [q52_04 & wave4_redo_verification] When Coach Hint activates the primary `Pass Upcard ▸` CTA, suppress the
  // secondary tactical `Pass Upcard` chip so ONLY ONE button ever mounts (0px collision over bottom-right `Log ≡`!)
  const isGinPassCoachPrimary =
    visual.gameId === 'gin_rummy' &&
    visual.isHumanTurn &&
    Boolean(visual.ginFirstUpcardOption?.canPass) &&
    visual.structuredHint?.highlightTarget === 'pass_upcard';
  const showGinPassUpcardChip =
    visual.gameId === 'gin_rummy' &&
    visual.isHumanTurn &&
    Boolean(visual.ginFirstUpcardOption?.canPass) &&
    !isGinPassCoachPrimary;
  const ginPassUpcardHtml = showGinPassUpcardChip
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--mix console-tactical-chip--pass-upcard"
        data-gin-pass-upcard="1"
        data-testid="gin-pass-upcard"
        aria-label="Pass Opening Upcard"
      >
        <span class="console-tactical-chip__label">Pass Upcard</span>
      </button>
    `
    : '';

  const primaryCta = resolvePrimaryActionBlade(visual, stagedEntry, hoverPreview);
  const primaryIsGinKnock =
    visual.gameId === 'gin_rummy' &&
    primaryCta.enabled &&
    /\b(?:knock|gin)\b/i.test(primaryCta.label);
  const showGinKnockTarget =
    visual.gameId === 'gin_rummy' && visual.coin.enabled && !primaryIsGinKnock;
  const isPureGin = visual.coin.topLabel === 'GIN!';
  const ginKnockHtml = showGinKnockTarget
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--knock"
        data-drop-knock="1"
        data-testid="gin-knock-drop-target"
      >
        <span>${isPureGin ? 'Declare GIN! (+25)' : `Knock • ${esc(visual.coin.subLabel)}`}</span>
      </button>
    `
    : '';

  const showHookToggle =
    visual.gameId === 'go_fish' &&
    visual.coin.visible &&
    visual.coin.enabled;
  const hookToggleHtml = showHookToggle
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--hook ${visual.coin.armed ? 'is-armed' : ''}"
        data-hook-toggle="1"
        data-testid="gofish-hook-toggle"
        aria-pressed="${visual.coin.armed ? 'true' : 'false'}"
      >
        <span>${visual.coin.armed ? '★ Hook ×2' : 'Hook ×2'}</span>
      </button>
    `
    : '';

  const hasHoldableOldMaidPairs = Boolean(
    visual.gameId === 'old_maid' && (visual.holdableOldMaidPairCount ?? 0) > 0,
  );
  // Hide Mix Hand whenever an Old Maid primary CTA (`Lay N Pairs ▸`, `Lay Pair ▸`, `Pluck #5 ▸`) is active
  // so primary CTAs NEVER clip at 360px / 390px Portrait!
  const showMixHandChip =
    visual.gameId === 'old_maid' && !hasHoldableOldMaidPairs && !primaryCta.enabled;
  const canMixHandLive =
    showMixHandChip && visual.phase === 'playing' && visual.humanHand.length > 1;
  const mixHandHtml = showMixHandChip
    ? `
      <button
        type="button"
        class="console-tool-btn console-tool-btn--bottom console-tool-btn--mix"
        data-console-mix="1"
        data-mix-hand="1"
        data-testid="console-mix-hand"
        ${canMixHandLive ? '' : 'disabled'}
        aria-label="Mix Your Hand Defensively"
      >
        <span class="console-tool-btn__plate">
          <span class="console-tool-btn__full">Mix Hand</span>
          <span class="console-tool-btn__short">Mix</span>
        </span>
      </button>
    `
    : '';

  const warHumanSpoilsStack =
    visual.gameId === 'classic_war'
      ? visual.tableStacks.find((ts) => ts.id === 'war-spoils-human')
      : undefined;
  const warHumanSpoilsCount = warHumanSpoilsStack?.sealLabel
    ? Number(warHumanSpoilsStack.sealLabel) || warHumanSpoilsStack.cards.length
    : 0;
  const warDeckPoolCount = visual.pond.count + warHumanSpoilsCount;
  const showWarShuffleChip =
    visual.gameId === 'classic_war' &&
    visual.phase !== 'match_over' &&
    visual.coin.enabled &&
    visual.humanHand.length > 1 &&
    !visual.humanHand[0]?.faceDown &&
    !visual.warTieStage?.active &&
    !visual.coin.armed &&
    warDeckPoolCount > 1;
  const warShuffleHtml = showWarShuffleChip
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--mix"
        data-war-shuffle="1"
        data-testid="war-shuffle-deck"
        aria-label="Shuffle Your Face-Down War Deck"
      >
        <span>Shuffle Deck</span>
      </button>
    `
    : '';

  const showHoldAndPassChip =
    visual.gameId === 'crazy_eights' && Boolean(visual.canHoldAndPass);
  const holdPassHtml = showHoldAndPassChip
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--mix"
        data-console-hold-pass="1"
        data-testid="c8-hold-pass"
        aria-label="Hold Drawn Card and Pass Turn"
      >
        <span>Hold &amp; Pass</span>
      </button>
    `
    : '';

  const hasTacticalChip =
    showGinPassUpcardChip ||
    showGinKnockTarget ||
    showHookToggle ||
    showWarShuffleChip ||
    showHoldAndPassChip;

  // Frameless Upper-Table Pair / Set / Snatch Callout (yields cleanly to BroadcastChrome Climax Chyron when active!)
  const spot: TableSpotlightReveal | undefined =
    !broadcastOwnsBanter && !showdownActive && activePopover === null && !showWildPetals
      ? visual.activeSpotlightReveal
      : undefined;
  const spotlightHtml = spot
    ? `
      <div class="table-spotlight-reveal table-spotlight-reveal--${spot.tone}" data-testid="table-spotlight-reveal" role="status">
        <span class="table-spotlight-reveal__kicker">${esc(spot.kickerLabel)}</span>
        ${
          spot.cards.length > 0
            ? `<span class="table-spotlight-reveal__cards">
                 ${spot.cards
                   .slice(0, 4)
                   .map((c) => renderCardChipHtml(c, useFourColor))
                   .join(' ')}
                 ${
                   spot.cards.length > 4
                     ? `<span class="table-spotlight-reveal__more">+${spot.cards.length - 4}</span>`
                     : ''
                 }
               </span>`
            : ''
        }
        ${
          spot.detailLabel
            ? `<span class="table-spotlight-reveal__detail">• ${esc(spot.detailLabel)}</span>`
            : ''
        }
      </div>
    `
    : '';

  const isOldMaidPairRevealActive = Boolean(
    visual.gameId === 'old_maid' &&
      (visual.microVictoryBeat?.kind === 'old_maid_pair' ||
        visual.activeSpotlightReveal?.tone === 'pair'),
  );

  // --- Phase 2 Zero-Box Obsidian/Brass Texas Hold'em & Casino Blackjack Controls ---
  const pokerHud = visual.gameId === 'poker_holdem' ? visual.pokerHud ?? null : null;
  const bjHud = visual.gameId === 'blackjack' ? visual.blackjackHud ?? null : null;
  if (bjHud && bjHud.currentBet > 0) {
    bjLastWagerAmount = bjHud.currentBet;
  }

  const pokerHoleCards = visual.pokerBlackjackState?.pokerHoleCards ?? [];
  // [BUG-078 + r6_04 + rv10] Gate ALL hand-rank readouts strictly behind peeked/face-up hole cards so hidden hole cards
  // are NEVER spoiled — AND strictly suppress `.poker-squeeze-hint` whenever ANY hero hole card is already face-up
  // (`pokerHoleCards.some(c => c.faceUp === true)` / `humanHand.some(c => c.faceDown === false)` / `holeCardSqueeze >= 0.70`)!
  const anyPokerHoleFaceUp =
    pokerHoleCards.length > 0
      ? pokerHoleCards.some((c) => c.faceUp === true)
      : visual.humanHand.length > 0 && visual.humanHand.some((c) => c.faceDown === false);
  const pokerHoleBridgeFaceDown =
    pokerHoleCards.length > 0
      ? pokerHoleCards.some((c) => c.faceUp !== true)
      : visual.humanHand.length > 0 && visual.humanHand.some((c) => Boolean(c.faceDown));
  const isPokerHoleCardsFaceDown = Boolean(
    pokerHud &&
      !showdownActive &&
      visual.phase === 'playing' &&
      pokerHud.holeCardSqueeze < 0.7 &&
      !anyPokerHoleFaceUp &&
      pokerHoleBridgeFaceDown,
  );
  const hasFaceDownPokerHoleCards = Boolean(isPokerHoleCardsFaceDown && activePopover === null);

  const showPokerActionDock = Boolean(
    pokerHud &&
      !showdownActive &&
      activePopover === null &&
      (pokerHud.canRebuy ||
        pokerHud.canFold ||
        pokerHud.canCheck ||
        pokerHud.canCall ||
        pokerHud.canBetOrRaise ||
        pokerHud.canAllIn),
  );

  if (!showPokerActionDock || !pokerHud?.canBetOrRaise || pokerHud.canRebuy) {
    pokerBetDrawerOpen = false;
  }
  let pokerMinRaise = 0;
  let pokerMaxRaise = 0;
  let pokerPresets: Array<{ key: string; label: string; amount: number }> = [];
  if (pokerHud && pokerHud.canBetOrRaise && !pokerHud.canRebuy) {
    pokerMinRaise = Math.max(1, Math.floor(pokerHud.minRaise));
    pokerMaxRaise = Math.max(pokerMinRaise, Math.floor(pokerHud.maxRaise));
    const turnSig = `${pokerHud.streetLabel}|${pokerHud.toCall}|${pokerMinRaise}|${pokerMaxRaise}|${pokerHud.potSize}|${pokerHud.humanStack}`;
    if (turnSig !== pokerLastTurnSig) {
      pokerLastTurnSig = turnSig;
      pokerDraftBetAmount = pokerMinRaise;
    } else {
      pokerDraftBetAmount = Math.max(
        pokerMinRaise,
        Math.min(pokerMaxRaise, Math.floor(pokerDraftBetAmount || pokerMinRaise)),
      );
    }
    const rawSuggested = pokerHud.suggestedRaiseChips ?? [];
    const thirdPotRaw = snapChipBetAmount(
      Math.max(pokerMinRaise, Math.round(pokerHud.toCall + Math.max(pokerHud.potSize, pokerMinRaise) / 3)),
      pokerMinRaise,
      pokerMaxRaise,
    );
    const halfPotRaw =
      rawSuggested.length >= 2 && Number.isFinite(rawSuggested[1])
        ? rawSuggested[1]
        : snapChipBetAmount(
            Math.max(pokerMinRaise, Math.round(pokerHud.toCall + Math.max(pokerHud.potSize, pokerMinRaise) * 0.5)),
            pokerMinRaise,
            pokerMaxRaise,
          );
    const potRaw =
      rawSuggested.length >= 3 && Number.isFinite(rawSuggested[2])
        ? rawSuggested[2]
        : snapChipBetAmount(
            Math.max(pokerMinRaise, pokerHud.toCall + pokerHud.potSize),
            pokerMinRaise,
            pokerMaxRaise,
          );
    const candidatePresets: Array<{ key: string; label: string; amount: number }> = [
      { key: 'min', label: 'Min', amount: pokerMinRaise },
      {
        key: 'third_pot',
        label: '⅓',
        amount: Math.max(pokerMinRaise, Math.min(pokerMaxRaise, Math.floor(thirdPotRaw))),
      },
      {
        key: 'half_pot',
        label: '½',
        amount: Math.max(pokerMinRaise, Math.min(pokerMaxRaise, Math.floor(halfPotRaw))),
      },
      {
        key: 'pot',
        label: 'Pot',
        amount: Math.max(pokerMinRaise, Math.min(pokerMaxRaise, Math.floor(potRaw))),
      },
      { key: 'all_in', label: 'All-In', amount: pokerMaxRaise },
    ];
    // Deduplicate pot fractions on short stacks so no two brass tick labels map to the same chip amount!
    const seenPresetAmounts = new Set<number>();
    const deduped: Array<{ key: string; label: string; amount: number }> = [];
    for (const pr of candidatePresets) {
      if (pr.key === 'all_in') {
        if (pr.amount === pokerMinRaise && deduped.length === 1) {
          deduped[0] = pr;
          continue;
        }
        if (seenPresetAmounts.has(pr.amount)) {
          const dupIdx = deduped.findIndex((d) => d.amount === pr.amount && d.key !== 'min');
          if (dupIdx >= 0) {
            deduped[dupIdx] = pr;
            continue;
          }
          continue;
        }
      } else if (seenPresetAmounts.has(pr.amount)) {
        continue;
      }
      seenPresetAmounts.add(pr.amount);
      deduped.push(pr);
    }
    pokerPresets = deduped;
  } else if (visual.gameId !== 'poker_holdem') {
    pokerBetDrawerOpen = false;
    pokerLastTurnSig = '';
  }

  const showPokerSqueezeHint = Boolean(
    hasFaceDownPokerHoleCards &&
      !pokerBetDrawerOpen &&
      !visual.pokerStareDown &&
      !pokerHud?.riverSweatPending &&
      !state.splitScreenActive &&
      state.activeCameraPreset !== 'split_screen_duel',
  );
  const pokerBlindsMatch = pokerHud?.blindsLabel?.match(/\/\s*\$?([\d,]+)/);
  const pokerBigBlindVal = pokerBlindsMatch
    ? Math.max(1, Number(pokerBlindsMatch[1].replace(/,/g, '')) || 20)
    : 20;
  const isPokerShortStack = Boolean(
    pokerHud && pokerHud.humanStack > 0 && pokerHud.humanStack <= pokerBigBlindVal * 5,
  );

  const showBlackjackWagerDock = Boolean(
    bjHud && !showdownActive && activePopover === null && bjHud.phase === 'betting',
  );
  const showBlackjackHandOverRebet = Boolean(
    bjHud &&
      !showdownActive &&
      activePopover === null &&
      bjHud.phase === 'hand_over' &&
      bjHud.canRebetAndDeal &&
      !bjHud.canRebuy &&
      bjHud.lastBetChips > 0,
  );
  const showBlackjackInsuranceBar = Boolean(
    bjHud &&
      !showdownActive &&
      activePopover === null &&
      bjHud.phase === 'insurance_offer' &&
      (bjHud.canInsure || bjHud.canTakeEvenMoney),
  );
  const showBlackjackActionDock = Boolean(
    bjHud &&
      !showdownActive &&
      activePopover === null &&
      bjHud.phase === 'player_turn' &&
      (bjHud.canHit || bjHud.canStand || bjHud.canDouble || bjHud.canSplit || bjHud.canSurrender),
  );

  const pokerSqueezeHintHtml = showPokerSqueezeHint
    ? `<div class="poker-squeeze-hint" data-testid="poker-squeeze-hint" role="status">↑ Peel or tap hole cards to peek</div>`
    : '';

  const pokerFreeCheckWhisperHtml =
    visual.gameId === 'poker_holdem' &&
    !showdownActive &&
    activePopover === null &&
    state.ephemeralFeedback?.reason &&
    /free check/i.test(state.ephemeralFeedback.reason)
      ? `<div class="poker-free-check-whisper" data-testid="poker-free-check-whisper" role="status">Free check!</div>`
      : '';

  const pokerShowdownVsText = (pokerHud?.showdownReveal?.whatBeatWhatSummary ?? '')
    .trim()
    .replace(/^(.+?)\s+beats\s+\1$/i, '$1 wins on kicker');
  const pokerShowdownVsHtml =
    pokerHud && !showdownActive && activePopover === null && pokerShowdownVsText
      ? `<div class="poker-showdown-vs" data-testid="poker-showdown-vs" role="status">${esc(pokerShowdownVsText)}</div>`
      : '';

  const pokerRiverSweatHtml =
    pokerHud && !showdownActive && activePopover === null && pokerHud.riverSweatPending
      ? `<button type="button" class="poker-sweat-whisper" data-poker-sweat-commit="1" data-testid="poker-sweat-whisper" style="--peel-pct:${Math.round(Math.max(0, Math.min(1, pokerHud.riverSweatProgress ?? 0)) * 100)}%;">↑ Peel or Tap to Flip River</button>`
      : '';

  const pokerRabbitResultHtml =
    pokerHud && activePopover === null && pokerHud.rabbitHuntResult
      ? `<div class="poker-rabbit-result" data-testid="poker-rabbit-result" role="status">${CASINO_SVG_RABBIT_PEEK}<span>${esc(pokerHud.rabbitHuntResult.headline)}</span></div>`
      : '';

  const pokerFoldSkipBarHtml = (() => {
    if (activePopover !== null) return '';
    const pieces: string[] = [];
    const spectatorFlow = visual.spectatorFlow;
    if (pokerHud?.canRabbitHunt) {
      pieces.push(
        `<button type="button" class="poker-rabbit-hunt-btn" data-poker-extra="rabbit-hunt" data-testid="poker-rabbit-hunt-btn">${CASINO_SVG_RABBIT_PEEK}<span>Rabbit Hunt</span></button>`,
      );
    }
    if (pokerHud?.canFlashBluff) {
      pieces.push(
        `<button type="button" class="poker-flash-bluff-btn" data-poker-extra="flash-bluff" data-testid="poker-flash-bluff-btn">${CASINO_SVG_FLASH_CARDS}<span>Flash Bluff</span></button>`,
      );
    }
    const canSkipNow =
      !showdownActive &&
      Boolean(pokerHud?.canSkipToNextHand || spectatorFlow?.canSkipToHandEnd);
    if (canSkipNow) {
      const skipLabel = (spectatorFlow?.skipCtaLabel || 'Skip to Next Hand ▸').trim();
      pieces.push(
        `<button type="button" class="poker-skip-hand-btn" data-poker-extra="skip-hand" data-testid="poker-skip-hand-btn">${CASINO_SVG_FAST_FORWARD}<span>${esc(skipLabel)}</span></button>`,
      );
    }
    // Bold readable post-fold rival action callout while Hero spectates
    const spectatorActionCallout = (() => {
      if (showdownActive || !spectatorFlow?.active) return '';
      const activeActor =
        visual.rivals.find((r) => !isRivalSeatDeparted(visual, r) && r.isActiveTurn && r.lastActionShort) ??
        visual.rivals.find((r) => !isRivalSeatDeparted(visual, r) && Boolean(r.lastActionShort) && !r.isFolded);
      if (!activeActor || !activeActor.lastActionShort) return '';
      const label = `${firstWordName(activeActor.name).toUpperCase()} · ${activeActor.lastActionShort.toUpperCase()}`;
      return `<div class="poker-spectator-callout" data-testid="poker-spectator-callout" role="status">${esc(label)}</div>`;
    })();
    if (pieces.length === 0 && !spectatorActionCallout) return '';
    return `
      ${spectatorActionCallout}
      ${pieces.length > 0 ? `<div class="poker-fold-skip-bar" data-testid="poker-fold-skip-bar" role="group" aria-label="Post-Fold & Bluff Actions">${pieces.join('')}</div>` : ''}
    `;
  })();

  const pokerStareDownBtnHtml = (() => {
    if (
      !pokerHud ||
      showdownActive ||
      activePopover !== null ||
      pokerBetDrawerOpen ||
      !showPokerActionDock ||
      showPokerSqueezeHint ||
      isPokerHoleCardsFaceDown ||
      visual.pokerStareDown ||
      pokerHud.stareDownUsedThisHand ||
      !pokerHud.canStareDownSeatIds ||
      pokerHud.canStareDownSeatIds.length === 0 ||
      state.stareDownHintRetired ||
      state.splitScreenActive ||
      state.activeCameraPreset === 'split_screen_duel'
    ) {
      return '';
    }
    // 1-Time-Only Hand-1 Direct-Touch Onboarding Whisper (retires permanently after first Stare-Down use;
    // suppressed while preflop `↑ Peel hole-card corners to peek` is active so hints NEVER stack!)
    return `<div class="poker-staredown-hint" data-testid="poker-staredown-hint" role="status">Tap face to Read</div>`;
  })();

  // [R7 Photo #2 + r6_04] Hide `.poker-hand-rank-pill` during rival pans/close-ups/split-screen/stare-down
  // (NEVER hovering on top of 3D chips during a rival closeup!) AND build a crisp compact peeked-hole-cards
  // pill (`Q♠ Q♣ • Pocket Queens`) cleanly at the top of `.poker-bet-drawer` so Hero NEVER sizes a raise blind!
  const activeCameraPresetNow =
    state.activeCameraPreset ??
    (typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? null) : null);
  const isPokerRivalOrCutawayView = !isPokerHeroTableViewCamera(activeCameraPresetNow, {
    splitScreenActive: state.splitScreenActive,
    tableCamActive: state.tableCamActive,
    pokerStareDown: visual.pokerStareDown,
    isHumanTurn: visual.isHumanTurn,
  });
  const pokerRankRawLabel = (
    pokerHud?.liveHandRank?.madeLabel ??
    pokerHud?.bestHandRankLabel ??
    ''
  ).trim();
  const pokerRankToneMod = (() => {
    if (!pokerHud || !pokerRankRawLabel) return '';
    const tier = pokerHud.liveHandRank?.tier;
    const cat = pokerRankRawLabel.toLowerCase();
    if (tier === 'monster' || /royal|straight\s+flush|four\s+of|full\s+house/.test(cat)) {
      return 'poker-hand-rank-pill--monster';
    }
    if (tier === 'strong' || /flush|straight|three\s+of|two\s+pair/.test(cat)) {
      return 'poker-hand-rank-pill--strong';
    }
    if (pokerHud.liveHandRank?.drawLabel && (tier === 'high' || /draw/.test(cat))) {
      return 'poker-hand-rank-pill--draw';
    }
    return '';
  })();
  const pokerPeekedCardsForCaliper: Card[] = (() => {
    if (!pokerHud || isPokerHoleCardsFaceDown) return [];
    if (pokerHoleCards.length > 0) return pokerHoleCards.slice(0, 2);
    if (visual.humanHand.length > 0) return visual.humanHand.slice(0, 2).map((h) => h.card);
    return [];
  })();
  const pokerRaiseCardsPillHtml = (() => {
    if (!pokerHud || isPokerHoleCardsFaceDown || pokerPeekedCardsForCaliper.length === 0) return '';
    const cardsInlineHtml = pokerPeekedCardsForCaliper
      .map((c) => {
        const suitSym = getSuitSymbol(c.suit);
        const rankTxt = getRankShortLabel(c.rank);
        const suitColor =
          c.suit === 'hearts'
            ? '#ff7d8a'
            : c.suit === 'diamonds'
              ? useFourColor
                ? '#7fc4ff'
                : '#ff7d8a'
              : c.suit === 'clubs' && useFourColor
                ? '#7eeeba'
                : '#fff6dc';
        return `<span style="color:${suitColor};font-weight:900;letter-spacing:0;">${esc(rankTxt)}${suitSym}</span>`;
      })
      .join(' ');
    const isPocketPairPreflop =
      pokerPeekedCardsForCaliper.length === 2 &&
      pokerPeekedCardsForCaliper[0].rank === pokerPeekedCardsForCaliper[1].rank &&
      (visual.pokerBlackjackState?.communityCards?.length ?? 0) === 0;
    const rankDisplay = isPocketPairPreflop
      ? `Pocket ${getRankPluralLabel(pokerPeekedCardsForCaliper[0].rank)}`
      : pokerRankRawLabel;
    const isCompactLandCaliper =
      typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 540;
    return `
      <div
        class="poker-hand-rank-pill ${pokerRankToneMod} poker-bet-drawer__hand-pill"
        data-testid="poker-raise-hand-pill"
        role="status"
        style="order:0;align-self:center;margin-bottom:4px;max-width:100%;overflow:hidden;text-overflow:ellipsis;${isCompactLandCaliper ? 'font-size:12px;padding:2px 7px;gap:4px;' : ''}"
      >
        <span class="poker-bet-drawer__cards" data-testid="poker-raise-cards">${cardsInlineHtml}</span>
        ${rankDisplay ? `<span class="poker-hand-rank-pill__kicker" style="text-transform:none;">${esc(rankDisplay)}</span>` : ''}
      </div>
    `;
  })();

  const pokerActionDockHtml = (() => {
    if (!showPokerActionDock || !pokerHud) return '';
    const fmtChips = formatCasinoChips;
    // [Stage 5 #8] Non-Linear Piecewise Precision Poker Bet Curve + Exact Blind-Step `−`/`+` Steppers
    // Solves Producer's Pixel 11 Pro XL note ("started at $10, couldn't get it to $20 — jumped to $65 then $100!"):
    // First 58% of slider travel glides smoothly across `Min -> max(Min + 12*step, 2×Pot)` in exact `1 SB` (`$5`) increments;
    // upper 36% scales quadratically up to `All-In` (`>= 94%` locks All-In).
    const blindsParts = pokerHud.blindsLabel?.match(/\$?([\d,]+)\s*\/\s*\$?([\d,]+)/);
    const parsedSmallBlind = blindsParts ? Number(blindsParts[1].replace(/,/g, '')) : 0;
    const pokerFineStep =
      Number.isFinite(parsedSmallBlind) && parsedSmallBlind >= 1
        ? Math.max(1, Math.round(parsedSmallBlind))
        : pokerMinRaise >= 100
          ? 25
          : 5;
    const pokerPotPivotRaw = Math.max(
      pokerMinRaise + pokerFineStep * 12,
      Math.round(((pokerHud.toCall ?? 0) + Math.max(pokerHud.potSize ?? 0, pokerFineStep * 4)) * 2 / pokerFineStep) *
        pokerFineStep,
    );
    const pokerFineCap = Math.min(pokerMaxRaise, Math.max(pokerMinRaise, pokerPotPivotRaw));
    const POKER_FINE_RATIO = 0.58;
    const POKER_ALLIN_RATIO = 0.94;
    const pokerAmountToRatio01 = (amt: number): number => {
      if (pokerMaxRaise <= pokerMinRaise) return 1;
      const clampedAmt = Math.max(pokerMinRaise, Math.min(pokerMaxRaise, amt));
      if (clampedAmt >= pokerMaxRaise) return 1;
      if (pokerFineCap <= pokerMinRaise || pokerFineCap >= pokerMaxRaise) {
        return Math.min(POKER_ALLIN_RATIO - 0.01, (clampedAmt - pokerMinRaise) / Math.max(1, pokerMaxRaise - pokerMinRaise) * POKER_ALLIN_RATIO);
      }
      if (clampedAmt <= pokerFineCap) {
        return ((clampedAmt - pokerMinRaise) / Math.max(1, pokerFineCap - pokerMinRaise)) * POKER_FINE_RATIO;
      }
      const upperT = (clampedAmt - pokerFineCap) / Math.max(1, pokerMaxRaise - pokerFineCap);
      return POKER_FINE_RATIO + Math.pow(Math.max(0, Math.min(1, upperT)), 1 / 1.65) * (POKER_ALLIN_RATIO - POKER_FINE_RATIO);
    };
    const scrubPct = pokerAmountToRatio01(pokerDraftBetAmount) * 100;
    // [Stage 7 BUG-UI-11] Only lock All-In when `pokerDraftBetAmount >= pokerMaxRaise` (matching `syncDraftBetDom:6231`!)
    // so tapping `−` from All-In never snaps back to All-In on subsequent chrome re-renders!
    const isAllInThreshold = pokerDraftBetAmount >= pokerMaxRaise;
    const effectiveConfirmAmount = isAllInThreshold ? pokerMaxRaise : pokerDraftBetAmount;
    const confirmLabel = isAllInThreshold
      ? `ALL-IN ${fmtChips(effectiveConfirmAmount)} ▸`
      : `${pokerHud.isBetNotRaise ? 'Bet' : 'Raise'} ${fmtChips(effectiveConfirmAmount)} ▸`;
    const betDrawerHtml =
      pokerHud.canBetOrRaise && !pokerHud.canRebuy
        ? `
          <div class="poker-bet-drawer ${pokerBetDrawerOpen ? 'is-open' : ''} ${isAllInThreshold ? 'is-allin-threshold' : ''}" data-testid="poker-bet-drawer" data-poker-fine-step="${pokerFineStep}" data-poker-fine-cap="${pokerFineCap}" role="region" aria-label="Bet or Raise Sizing">
            ${pokerRaiseCardsPillHtml}
            <div class="poker-bet-drawer__header">
              <span class="poker-bet-drawer__amount" data-testid="poker-bet-drawer-amount">${fmtChips(effectiveConfirmAmount)}</span>
              <div class="poker-bet-drawer__actions">
                <button type="button" class="poker-bet-drawer__cancel" data-poker-drawer-cancel="1" data-testid="poker-bet-cancel" aria-label="Cancel Raise">${CASINO_SVG_CLOSE_X}</button>
                <button type="button" class="poker-bet-drawer__confirm" data-poker-drawer-confirm="1" data-testid="poker-bet-confirm">${confirmLabel}</button>
              </div>
            </div>
            <div class="poker-bet-presets" role="group" aria-label="Quick Bet Presets">
              ${pokerPresets
                .map(
                  (pr) => `
                    <button
                      type="button"
                      class="poker-preset-btn ${effectiveConfirmAmount === pr.amount ? 'is-active' : ''}"
                      data-poker-preset="${pr.amount}"
                      data-poker-preset-key="${pr.key}"
                      data-testid="poker-preset-${pr.key}"
                    >${esc(pr.label)}</button>
                  `,
                )
                .join('')}
            </div>
            <div class="poker-bet-scrub-row" data-testid="poker-bet-scrub-row">
              <button
                type="button"
                class="poker-bet-step-btn poker-bet-step-btn--down"
                data-poker-step="-1"
                data-testid="poker-bet-step-down"
                aria-label="Decrease bet by ${fmtChips(pokerFineStep)}"
                title="Decrease by ${fmtChips(pokerFineStep)}"
                ${effectiveConfirmAmount <= pokerMinRaise ? 'disabled' : ''}
              >−</button>
              <div
                class="poker-bet-scrub ${isAllInThreshold ? 'is-allin-threshold' : ''}"
                data-poker-scrub="1"
                data-testid="poker-bet-scrub"
                role="slider"
                tabindex="0"
                aria-label="Bet Amount Scrub Rail"
                aria-valuemin="${pokerMinRaise}"
                aria-valuemax="${pokerMaxRaise}"
                aria-valuenow="${effectiveConfirmAmount}"
                aria-valuetext="${fmtChips(effectiveConfirmAmount)}"
                style="--scrub-pct:${scrubPct.toFixed(2)}%;"
              >
                <div class="poker-bet-scrub__track">
                  <div class="poker-bet-scrub__fill"></div>
                  <div class="poker-bet-scrub__thumb"></div>
                </div>
              </div>
              <button
                type="button"
                class="poker-bet-step-btn poker-bet-step-btn--up"
                data-poker-step="1"
                data-testid="poker-bet-step-up"
                aria-label="Increase bet by ${fmtChips(pokerFineStep)}"
                title="Increase by ${fmtChips(pokerFineStep)}"
                ${effectiveConfirmAmount >= pokerMaxRaise ? 'disabled' : ''}
              >+</button>
            </div>
          </div>
        `
        : '';

    // [R7 rv07] Keep Call button strictly <= 2 crisp lines (`Call` / `$200 · 1.5:1`, stripping trailing `"odds"` word!)
    const compactPotOdds = (pokerHud.callPotOddsLabel ?? '').replace(/\s+odds\b/i, '').trim();
    const callSubText = compactPotOdds
      ? `${fmtChips(pokerHud.toCall)} · ${compactPotOdds}`
      : fmtChips(pokerHud.toCall);
    // Default Hold'em rail = 3 clean blades ONLY (`Fold`, `Check`/`Call`, `Bet ▸`/`Raise ▸`).
    // All-In lives inside the In-Place Raise Morph (or as the 3rd blade ONLY when short-stacked & cannot raise normally)!
    const rebuyAmt = Math.max(100, Math.round(pokerHud.rebuyAmountChips ?? 1000));
    const barButtonsHtml = pokerHud.canRebuy
      ? `<button type="button" class="poker-btn poker-btn--raise poker-btn--full-span" data-poker-action="rebuy" data-testid="poker-btn-rebuy">Rebuy<span class="poker-btn__sub">${esc(fmtChips(rebuyAmt))}</span></button>`
      : [
          pokerHud.canFold
            ? `<button type="button" class="poker-btn poker-btn--fold" data-poker-action="fold" data-testid="poker-btn-fold"${pokerHud.freeCheckGuard ? ' data-free-check-guard="1"' : ''}>Fold</button>`
            : '',
          pokerHud.canCheck
            ? `<button type="button" class="poker-btn poker-btn--check" data-poker-action="check" data-testid="poker-btn-check">Check</button>`
            : pokerHud.canCall
              ? `<button type="button" class="poker-btn poker-btn--call" data-poker-action="call" data-testid="poker-btn-call">Call<span class="poker-btn__sub" style="white-space:nowrap;">${esc(callSubText)}</span></button>`
              : '',
          pokerHud.canBetOrRaise
            ? `<button type="button" class="poker-btn poker-btn--raise" data-poker-action="toggle-raise" data-testid="poker-btn-raise" aria-expanded="${pokerBetDrawerOpen ? 'true' : 'false'}">${pokerHud.isBetNotRaise ? 'Bet' : 'Raise'} ▸<span class="poker-btn__sub">${fmtChips(pokerMinRaise)}</span></button>`
            : pokerHud.canAllIn
              ? `<button type="button" class="poker-btn poker-btn--allin" data-poker-action="allin" data-testid="poker-btn-allin">All-In<span class="poker-btn__sub">${fmtChips(pokerHud.maxRaise)}</span></button>`
              : '',
        ]
          .filter(Boolean)
          .join('');

    return `
      <div class="poker-action-dock ${pokerBetDrawerOpen ? 'is-raise-open' : ''} ${isPokerShortStack ? 'is-short-stack' : ''}" data-testid="poker-action-dock" role="region" aria-label="Texas Hold'em Controls">
        ${betDrawerHtml}
        <div class="poker-action-dock__bar"${pokerBetDrawerOpen ? ' hidden' : ''}>
          ${barButtonsHtml}
        </div>
      </div>
    `;
  })();

  const formatBjRebetLabel = (mainChips: number, sideChips: number): string => {
    const fmtChips = formatCasinoChips;
    return sideChips > 0
      ? `Rebet ${fmtChips(mainChips)} + ${fmtChips(sideChips)} (21+3) ▸`
      : `Rebet ${fmtChips(mainChips)} & Deal ▸`;
  };

  const bjWagerDockHtml = (() => {
    if ((!showBlackjackWagerDock && !showBlackjackHandOverRebet) || !bjHud) return '';
    const fmtChips = formatCasinoChips;
    // [Stage 7 BUG-UI-12] Reserve active `21+3` side-bet chips from `maxAllowed` so chip taps / `2×` never overdraw bankroll!
    const activeSideReserved = Math.max(0, Math.floor(bjHud.sideBet21Plus3Chips ?? 0));
    const maxAllowed = Math.max(bjHud.minBet, Math.min(bjHud.maxBet, Math.floor(bjHud.bankroll) - activeSideReserved));
    const lastMain = bjHud.lastBetChips > 0 ? bjHud.lastBetChips : bjLastWagerAmount;
    const lastSide = Math.max(0, Math.floor(bjHud.lastSideBetChips ?? 0));
    const rebetTarget = Math.min(maxAllowed, Math.max(bjHud.minBet, lastMain));
    if (showBlackjackHandOverRebet && !showBlackjackWagerDock) {
      const rebetLabel = formatBjRebetLabel(lastMain, lastSide);
      const canDoubleRebet =
        lastMain * 2 <= bjHud.maxBet && bjHud.bankroll >= lastMain * 2 + lastSide;
      const isCompactLandInstant =
        typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 540;
      const instantGridStyle = isCompactLandInstant
        ? ''
        : canDoubleRebet
          ? lastSide > 0
            ? ' style="grid-template-columns:minmax(60px,0.62fr) minmax(108px,1.05fr) minmax(146px,1.33fr);"'
            : ' style="grid-template-columns:minmax(64px,0.68fr) minmax(92px,0.92fr) minmax(146px,1.4fr);"'
          : ' style="grid-template-columns:minmax(72px,0.72fr) minmax(170px,1.28fr);"';
      const doubleRebetSubText =
        lastSide > 0
          ? `${fmtChips(lastMain * 2)} + ${fmtChips(lastSide)}`
          : fmtChips(lastMain * 2);
      const doubleRebetAria =
        lastSide > 0
          ? `2× Rebet ${fmtChips(lastMain * 2)} plus ${fmtChips(lastSide)} 21+3 side bet`
          : `2× Rebet ${fmtChips(lastMain * 2)}`;
      return `
        <div class="bj-wager-dock bj-wager-dock--instant-rebet" data-testid="bj-wager-dock" role="region" aria-label="Blackjack Instant Rebet">
          <div class="bj-wager-controls"${instantGridStyle}>
            <button type="button" class="bj-btn bj-btn--clear" data-bj-action="new-bet" data-testid="bj-btn-new-bet"${isCompactLandInstant && !canDoubleRebet ? ' style="grid-column:1 / -1;"' : ''}>New Bet</button>
            ${
              canDoubleRebet
                ? `<button type="button" class="bj-btn bj-btn--double-rebet" data-bj-action="rebet-deal-2x" data-testid="bj-btn-rebet-deal-2x" aria-label="${esc(doubleRebetAria)}"><span class="bj-btn__main">2× Rebet</span><span class="bj-btn__sub">${esc(doubleRebetSubText)}</span></button>`
                : ''
            }
            <button type="button" class="bj-btn bj-btn--rebet-deal" data-bj-action="rebet-deal" data-testid="bj-btn-rebet-deal">${esc(rebetLabel)}</button>
          </div>
        </div>
      `;
    }
    if (bjHud.canRebuy) {
      return `
        <div class="bj-wager-dock" data-testid="bj-wager-dock" role="region" aria-label="Blackjack Wager">
          <div class="bj-bet-readout">
            <span class="bj-bet-readout__bet" data-testid="bj-bet-amount">Bet ${fmtChips(bjHud.currentBet)}</span>
            <span class="bj-bet-readout__bank" data-testid="bj-bankroll">Bank ${fmtChips(bjHud.bankroll)}</span>
          </div>
          <div class="bj-wager-controls">
            <button type="button" class="bj-btn bj-btn--deal" data-bj-action="rebuy" data-testid="bj-btn-rebuy" style="grid-column:1 / -1;">Rebuy<span class="bj-btn__sub">$1,000</span></button>
          </div>
        </div>
      `;
    }
    const sideActive = (bjHud.sideBet21Plus3Chips ?? 0) > 0;
    const canAffordSideBet = sideActive || Math.floor(bjHud.bankroll) - bjHud.currentBet >= 5;
    const sideBetRowHtml = bjHud.canPlaceSideBet
      ? `
        <div class="bj-sidebet-row" data-testid="bj-sidebet-row">
          <button
            type="button"
            class="bj-sidebet-toggle ${sideActive ? 'is-active' : ''}"
            data-bj-action="toggle-sidebet"
            data-testid="bj-btn-sidebet-21plus3"
            aria-pressed="${sideActive ? 'true' : 'false'}"
            ${!canAffordSideBet ? 'disabled' : ''}
          >${CASINO_SVG_DIAMOND}<span>21+3</span><span class="bj-sidebet-toggle__payout">${sideActive ? fmtChips(bjHud.sideBet21Plus3Chips) : '5:1+'}</span></button>
        </div>
      `
      : '';
    const currentSideChips = Math.max(0, Math.floor(bjHud.sideBet21Plus3Chips ?? 0));
    const matchesPriorWagerExactly =
      bjHud.currentBet === lastMain && currentSideChips === lastSide;
    const hasExplicitRebetDeal = Boolean(
      bjHud.canRebetAndDeal && bjHud.lastBetChips > 0 && !matchesPriorWagerExactly,
    );
    const canDoublePreDealBet = Boolean(
      bjHud.canPlaceBet && bjHud.currentBet > 0 && bjHud.currentBet * 2 <= maxAllowed,
    );
    const dealCtaLabel = sideActive
      ? `Deal ${fmtChips(bjHud.currentBet + currentSideChips)} ▸`
      : `Deal ${fmtChips(bjHud.currentBet)} ▸`;
    const rebetDealLabel = formatBjRebetLabel(lastMain, lastSide);
    return `
      <div class="bj-wager-dock" data-testid="bj-wager-dock" role="region" aria-label="Blackjack Wager">
        <div class="bj-bet-readout">
          <span class="bj-bet-readout__bet" data-testid="bj-bet-amount">Bet ${fmtChips(bjHud.currentBet)}${sideActive ? ` + ${fmtChips(bjHud.sideBet21Plus3Chips)} (21+3)` : ''}</span>
          <span class="bj-bet-readout__bank" data-testid="bj-bankroll">Bank ${fmtChips(bjHud.bankroll)}</span>
        </div>
        ${sideBetRowHtml}
        <div class="bj-chip-rack" role="group" aria-label="Blackjack Clay Chips">
          ${([5, 25, 100, 500] as const)
            .map((denom) => {
              const disabled =
                !bjHud.canPlaceBet ||
                bjHud.currentBet >= maxAllowed ||
                bjHud.currentBet + denom > maxAllowed;
              return `
                <button
                  type="button"
                  class="bj-chip-btn bj-chip-btn--${denom}"
                  data-bj-chip="${denom}"
                  data-testid="bj-chip-${denom}"
                  aria-label="Add $${denom} wager chip"
                  ${disabled ? 'disabled' : ''}
                >$${denom}</button>
              `;
            })
            .join('')}
        </div>
        <div class="bj-wager-controls">
          <button type="button" class="bj-btn bj-btn--clear" data-bj-action="clear" data-testid="bj-btn-clear" ${!bjHud.canPlaceBet || (bjHud.currentBet <= bjHud.minBet && currentSideChips <= 0) ? 'disabled' : ''}>Clear</button>
          ${
            hasExplicitRebetDeal
              ? `<button type="button" class="bj-btn bj-btn--rebet-deal" data-bj-action="rebet-deal" data-testid="bj-btn-rebet-deal">${esc(rebetDealLabel)}</button>`
              : matchesPriorWagerExactly
                ? `<button type="button" class="bj-btn bj-btn--double-rebet" data-bj-action="double-bet" data-testid="bj-btn-wager-2x" ${!canDoublePreDealBet ? 'disabled' : ''}>2×</button>`
                : `<button type="button" class="bj-btn bj-btn--rebet" data-bj-action="rebet" data-testid="bj-btn-rebet" data-rebet-amount="${rebetTarget}" ${!bjHud.canPlaceBet || maxAllowed < bjHud.minBet ? 'disabled' : ''}>Rebet</button>`
          }
          <button type="button" class="bj-btn bj-btn--deal" data-bj-action="deal" data-testid="bj-btn-deal" ${!bjHud.canDeal ? 'disabled' : ''}>${esc(dealCtaLabel)}</button>
        </div>
      </div>
    `;
  })();

  const resolveBjTotalModifierClasses = (
    totalLabel: string,
    status?: string,
    outcome?: string,
    isActiveSplit?: boolean,
  ): string => {
    const out: string[] = ['bj-hand-total'];
    const low = totalLabel.toLowerCase();
    if (outcome === 'blackjack' || status === 'blackjack' || /\b(?:blackjack|bj)\b/.test(low)) {
      out.push('bj-hand-total--blackjack');
    } else if (outcome === 'bust' || status === 'busted' || /\bbust\b/.test(low)) {
      out.push('bj-hand-total--bust');
    } else if (outcome === 'win') {
      out.push('bj-hand-total--win');
    } else if (outcome === 'push') {
      out.push('bj-hand-total--push');
    } else if (/\bsoft\b/.test(low) || low.includes('/')) {
      out.push('bj-hand-total--soft');
    }
    if (isActiveSplit) {
      out.push('bj-hand-total--active-split');
    }
    return out.join(' ');
  };

  const bjPlayerTotalsStripHtml = (() => {
    // [BUG-Q16-01] Hide Hero's hand-total badge during `dealer_peek` when the broadcast camera zooms onto
    // Dealer's upcard & hole-card curl so Hero's `[16]` never floats between Dealer's cards looking like Dealer's total!
    if (
      !bjHud ||
      bjHud.phase === 'betting' ||
      showdownActive ||
      activePopover !== null
    ) {
      return '';
    }
    if (!bjHud.playerHandTotals || bjHud.playerHandTotals.length === 0) return '';
    const isSplit = bjHud.playerHandTotals.length > 1;
    const bjSnapTablemates = visual.blackjackBroadcastSnapshot?.tablemates ?? [];
    const tablemateBadgesHtml =
      bjHud.phase !== 'dealer_peek' && bjSnapTablemates.length > 0
        ? `
          <div class="bj-tablemate-totals-row" data-testid="bj-tablemate-totals-row">
            ${bjSnapTablemates
              .map((tm) => {
                const h = tm.hands?.[0];
                const totText = h
                  ? h.isNaturalBlackjack
                    ? 'BJ 21'
                    : h.status === 'busted' || h.total > 21
                      ? `${h.total} BUST`
                      : `${h.isSoft ? 'Soft ' : ''}${h.total}`
                  : '';
                const outText =
                  bjHud.phase === 'hand_over' && h?.outcome
                    ? h.outcome === 'win' || h.outcome === 'blackjack'
                      ? ' · WIN'
                      : h.outcome === 'push'
                        ? ' · PUSH'
                        : h.outcome === 'surrender'
                          ? ' · SURR'
                          : ' · LOSE'
                    : '';
                const outcomeCls =
                  bjHud.phase === 'hand_over' && h?.outcome
                    ? h.outcome === 'win' || h.outcome === 'blackjack'
                      ? 'is-win'
                      : h.outcome === 'push'
                        ? 'is-push'
                        : 'is-loss'
                    : '';
                const label = `${compactName(tm.name)}${totText ? ` · ${totText}` : ''}${outText}`;
                return `<span class="bj-tablemate-pill ${outcomeCls}" data-testid="bj-tablemate-total-${esc(tm.seatId)}">${esc(label)}</span>`;
              })
              .join('')}
          </div>
        `
        : '';
    const compactDealerVs = !isSplit && bjHud.phase !== 'dealer_peek'
      ? resolveCompactBjDealerVsLabel(bjHud.dealerTotalLabel)
      : '';
    const bjVsDealerHtml = compactDealerVs
      ? `<span class="bj-vs-dealer-chip" data-testid="bj-vs-dealer-pill"><span class="bj-vs-dealer-chip__vs">vs</span><span class="bj-vs-dealer-chip__dealer">DEALER ${renderInlineCardTokensHtml(esc(compactDealerVs))}</span></span>`
      : '';
    return `
      ${tablemateBadgesHtml}
      <div class="bj-player-totals-row" data-testid="bj-player-totals-row" style="display:flex;align-items:center;justify-content:center;gap:8px;pointer-events:none;">
        ${bjHud.playerHandTotals
          .map((ht) => {
            const cls = resolveBjTotalModifierClasses(
              ht.totalLabel,
              ht.status,
              ht.outcome,
              isSplit && ht.isActive,
            );
            const prefix = isSplit ? `H${ht.handIndex + 1} · ` : '';
            const payoutSuffix =
              bjHud.phase === 'hand_over' && typeof ht.netPayoutChips === 'number'
                ? Math.abs(ht.netPayoutChips) < 0.004
                  ? ' · PUSH'
                  : ht.netPayoutChips > 0
                    ? ` · +${formatCasinoChips(ht.netPayoutChips)}`
                    : ` · -${formatCasinoChips(Math.abs(ht.netPayoutChips))}`
                : '';
            return `<span class="${cls}" data-testid="bj-player-total-${ht.handIndex}" data-hand-index="${ht.handIndex}">${esc(`${prefix}${ht.totalLabel}${payoutSuffix}`)}</span>`;
          })
          .join('')}
        ${bjVsDealerHtml}
      </div>
    `;
  })();

  // Always-visible Blackjack Dealer total badge during player_turn, dealer_peek & hand_over (NEVER drops on settlement!)
  const bjDealerTotalBadgeHtml = (() => {
    if (!bjHud || bjHud.phase === 'betting' || activePopover !== null) return '';
    if (showdownActive && bjHud.phase !== 'hand_over' && bjHud.phase !== 'dealer_peek') {
      return '';
    }
    const liveDealerText = formatDealerLiveBadgeText(bjHud.dealerTotalLabel);
    if (!liveDealerText) return '';
    const cls = resolveBjTotalModifierClasses(bjHud.dealerTotalLabel);
    return `
      <div class="bj-dealer-total-anchor" data-testid="bj-dealer-total-anchor">
        <span class="${cls}" data-testid="bj-dealer-total">${esc(liveDealerText)}</span>
      </div>
    `;
  })();

  // [P0-ORPHANED-HAND-PILL] Strictly dock Hero's hand-rank badge ONLY when Hero's action bar is active —
  // NEVER leave `♦ Q-2` stranded floating over Cleo's chips/puck during rival close-ups, rival turns, or spectator fold!
  const pokerHandRankPillHtml = (() => {
    if (
      !pokerHud ||
      !showPokerActionDock ||
      pokerHud.canRebuy ||
      Boolean(visual.spectatorFlow?.active) ||
      showdownActive ||
      activePopover !== null ||
      isPokerHoleCardsFaceDown ||
      pokerBetDrawerOpen ||
      isPokerRivalOrCutawayView
    ) {
      return '';
    }
    if (!pokerRankRawLabel) return '';
    const kickerText = (
      pokerHud.liveHandRank?.drawLabel ??
      pokerHud.liveHandRank?.kickerLabel ??
      ''
    ).trim();
    return `
      <div class="poker-hand-rank-pill ${pokerRankToneMod} ${pokerHud.liveHandRank?.justImproved ? 'is-upgraded' : ''}" data-testid="poker-hand-rank-pill" role="status">
        <span class="poker-hand-rank-pill__icon" aria-hidden="true">♦</span>
        <span class="poker-hand-rank-pill__label">${esc(pokerRankRawLabel)}</span>
        ${kickerText ? `<span class="poker-hand-rank-pill__kicker">${esc(kickerText)}</span>` : ''}
      </div>
    `;
  })();

  const bjSideBetBurstHtml =
    bjHud &&
    !showdownActive &&
    activePopover === null &&
    bjHud.sideBet21Plus3Result &&
    bjHud.sideBet21Plus3Result.netPayoutChips > 0
      ? `<div class="bj-sidebet-win-burst" data-testid="bj-sidebet-win-burst" role="status">${CASINO_SVG_DIAMOND}<span>21+3 ${esc(bjHud.sideBet21Plus3Result.label)} +${formatCasinoChips(bjHud.sideBet21Plus3Result.netPayoutChips)}</span></div>`
      : '';

  // [North Star Universal Win/Loss Ceremony + Blackjack Every-Hand Settlement Fix]
  // Renders an unmistakable beveled antique-brass & jewel-enamel outcome plaque on EVERY Blackjack hand
  // (WIN / BLACKJACK / PUSH / DEALER WINS / YOU BUST / SURRENDER — NOT just Dealer busts!) AND on ANY
  // of the 8 games whenever `visual.handOutcome` is active, complete with readable winning cards!
  const bjDealerBustBannerHtml = (() => {
    if (showdownActive || activePopover !== null) return '';

    // 1. Canonical Gameplay-driven HandOutcomeCeremonySpec across ALL 8 games
    const spec = visual.handOutcome;
    if (spec && (visual.phase === 'hand_over' || visual.phase === 'match_over' || bjHud?.phase === 'hand_over')) {
      const isBjDealerBust = Boolean(bjHud && /\bbust\b/i.test(bjHud.dealerTotalLabel));
      const toneCls =
        spec.heroOutcome === 'win'
          ? 'hand-outcome-ceremony--win'
          : spec.heroOutcome === 'loss'
            ? 'hand-outcome-ceremony--loss'
            : spec.heroOutcome === 'push'
              ? 'hand-outcome-ceremony--push'
              : 'hand-outcome-ceremony--spectator';
      const cardsHtml =
        spec.winningCards && spec.winningCards.length > 0
          ? `<div class="hand-outcome-ceremony__cards" data-testid="ceremony-winning-cards">${spec.winningCards
              .slice(0, 5)
              .map((c) => renderCeremonyMiniCardHtml(c, useFourColor))
              .join('')}</div>`
          : '';
      const bustCompatAttr = isBjDealerBust ? ' data-bj-dealer-bust="1"' : '';
      const bustCls = isBjDealerBust
        ? spec.heroOutcome === 'win'
          ? ' bj-dealer-bust-banner'
          : ' bj-dealer-bust-banner bj-dealer-bust-banner--hero-busted'
        : '';
      const bustTestAttrs = isBjDealerBust
        ? ` data-testid="bj-dealer-bust-banner"${spec.heroOutcome !== 'win' ? ' data-hero-busted="1"' : ''}`
        : '';
      const showSeparateDelta = Boolean(
        spec.heroDeltaLabel &&
          !spec.headline.toLowerCase().includes(spec.heroDeltaLabel.trim().toLowerCase()),
      );
      const displayHeadline =
        visual.gameId === 'poker_holdem' && /^YOU WIN \+\$/i.test(spec.headline.trim())
          ? spec.headline.trim().replace(/^YOU WIN \+/i, 'YOU WIN · NET +')
          : spec.headline;
      const pointTicksHtml =
        spec.perCardPointTicks && spec.perCardPointTicks.length > 0
          ? `<div class="hand-outcome-ceremony__point-ticks" data-testid="ceremony-point-ticks">${spec.perCardPointTicks
              .slice(0, 6)
              .map(
                (pt) =>
                  `<span class="hand-outcome-ceremony__tick-pill">${esc(pt.label)} <strong>${pt.points > 0 ? `+${pt.points}` : pt.points}</strong></span>`,
              )
              .join('')}</div>`
          : '';
      const careerTickHtml = (() => {
        const parts: string[] = [];
        if (spec.payoutLabel && spec.payoutLabel.trim()) {
          parts.push(spec.payoutLabel.trim());
        } else if (typeof spec.payoutChips === 'number' && spec.payoutChips !== 0) {
          parts.push(
            spec.payoutChips > 0
              ? `Club +${formatCasinoChips(spec.payoutChips)}`
              : `Club -${formatCasinoChips(Math.abs(spec.payoutChips))}`,
          );
        }
        if (typeof spec.careerBankrollAfter === 'number' && Number.isFinite(spec.careerBankrollAfter)) {
          parts.push(`Bankroll ${formatCasinoChips(spec.careerBankrollAfter)}`);
        }
        if (spec.careerTierLabel && spec.careerTierLabel.trim()) {
          parts.push(spec.careerTierLabel.trim());
        }
        if (parts.length === 0) return '';
        return `<div class="hand-outcome-ceremony__career-tick" data-testid="ceremony-career-tick"><span class="hand-outcome-ceremony__career-gem" aria-hidden="true">◆</span><span>${esc(parts.join(' · '))}</span></div>`;
      })();

      const isSpecMatchOver = Boolean(spec.isMatchOver || state.isMatchOver || visual.phase === 'match_over');
      if (isSpecMatchOver && spec.podiumStandings && spec.podiumStandings.length > 0) {
        const podiumRowsHtml = spec.podiumStandings
          .slice(0, 4)
          .map((row) => {
            const medal = row.rank === 1 ? '1ST' : row.rank === 2 ? '2ND' : row.rank === 3 ? '3RD' : `${row.rank}TH`;
            const rankTone = row.rank === 1 ? 'is-gold' : row.rank === 2 ? 'is-silver' : row.rank === 3 ? 'is-bronze' : '';
            const avatarHtml = row.isHuman
              ? `<span class="match-podium-row__avatar match-podium-row__avatar--hero" aria-hidden="true">★</span>`
              : (() => {
                  const av = resolveMascotAvatarImgSrc(row.mascotId ?? 'barnaby', row.name);
                  return `<span class="match-podium-row__avatar" aria-hidden="true"><img src="${esc(av.src)}" data-offline-fallback="${esc(av.fallback)}" alt="" /></span>`;
                })();
            return `
              <div class="match-podium-row ${row.isWinner ? 'is-winner' : ''} ${row.isHuman ? 'is-human' : ''}" data-podium-rank="${row.rank}">
                <span class="match-podium-row__rank ${rankTone}">${medal}</span>
                ${avatarHtml}
                <span class="match-podium-row__name">${esc(compactName(row.name))}</span>
                <span class="match-podium-row__score">${esc(row.scoreText)}</span>
              </div>
            `;
          })
          .join('');
        return `
          <div class="hand-outcome-ceremony match-podium-card ${toneCls}" data-testid="match-podium-card" data-hero-outcome="${esc(spec.heroOutcome)}" role="status" aria-live="polite">
            <div class="hand-outcome-ceremony__head">
              <span class="hand-outcome-ceremony__headline">${esc(displayHeadline)}</span>
              ${spec.matchHighlight ? `<span class="match-podium-card__highlight" data-testid="match-podium-highlight">${esc(spec.matchHighlight)}</span>` : ''}
            </div>
            ${spec.reasonLine ? `<div class="hand-outcome-ceremony__reason">${esc(spec.reasonLine)}</div>` : ''}
            <div class="match-podium-list" data-testid="match-podium-list">${podiumRowsHtml}</div>
            ${careerTickHtml}
            <div class="match-podium-actions">
              <button type="button" class="match-podium-btn match-podium-btn--primary" data-podium-rematch="1" data-testid="podium-rematch-btn">Rematch</button>
              <button type="button" class="match-podium-btn" data-podium-setup="1" data-testid="podium-setup-btn">Change Setup</button>
              <button type="button" class="match-podium-btn" data-podium-home="1" data-testid="podium-home-btn">Club Home</button>
            </div>
          </div>
        `;
      }

      const specExt = spec as typeof spec & {
        bountyLabel?: string | null;
        tapeBreakdownLine?: string | null;
        hotStreakCount?: number;
        hotStreakMultiplier?: number;
      };
      const bountyStampHtml =
        specExt.bountyLabel && specExt.bountyLabel.trim()
          ? `<div class="hand-outcome-ceremony__bounty-stamp" data-testid="ceremony-bounty-stamp">${esc(specExt.bountyLabel.trim())}</div>`
          : '';
      const streakMultCeremony =
        typeof specExt.hotStreakMultiplier === 'number' && specExt.hotStreakMultiplier > 1
          ? specExt.hotStreakMultiplier
          : 0;
      const streakFlameSvg =
        '<svg class="streak-flame-svg" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8.7 1.3c.2 2.2-1.4 3.5-2.3 4.8-.9 1.2-1.2 2.5-.6 3.7.4.8 1.2 1.3 2.1 1.3 1.4 0 2.3-1.1 2.1-2.5-.1-.7-.5-1.3-.9-1.8 1.5.5 2.9 1.9 2.9 4.1 0 2.3-1.9 4.1-4.3 4.1S3.4 13.2 3.4 10.6c0-2.5 1.8-4.7 3.3-6.5.9-1.1 1.6-2 2-2.8Z"/></svg>';
      const ceremonyStreakBadgeHtml =
        streakMultCeremony > 1
          ? `<span class="hand-outcome-ceremony__streak-tag" data-testid="ceremony-streak-badge">${streakFlameSvg}<span>${streakMultCeremony}× HOT STREAK</span></span>`
          : '';
      const tapeReadHtml =
        specExt.tapeBreakdownLine && specExt.tapeBreakdownLine.trim()
          ? `<div class="hand-outcome-ceremony__tape-read" data-testid="ceremony-tape-read">${esc(specExt.tapeBreakdownLine.trim())}</div>`
          : '';

      const showExplicitNextHandBtn = Boolean(
        !isSpecMatchOver &&
          spec.holdUntilPlayerTap &&
          !bjWagerDockHtml &&
          visual.phase === 'hand_over',
      );
      return `
        <div class="hand-outcome-ceremony ${toneCls}" data-testid="hand-outcome-ceremony" data-hero-outcome="${esc(spec.heroOutcome)}"${bustCompatAttr} role="status" aria-live="polite">
          ${bountyStampHtml}
          <div class="hand-outcome-ceremony__head">
            <span class="hand-outcome-ceremony__headline${!spec.reasonLine ? bustCls : ''}"${!spec.reasonLine ? bustTestAttrs : ''}>${esc(displayHeadline)}</span>
            ${ceremonyStreakBadgeHtml}
            ${showSeparateDelta ? `<span class="hand-outcome-ceremony__delta">${esc(spec.heroDeltaLabel ?? '')}</span>` : ''}
            ${showExplicitNextHandBtn ? `<button type="button" class="hand-outcome-ceremony__next-btn" data-ceremony-next-hand="1" data-testid="ceremony-next-hand-btn">Next Hand ▸</button>` : ''}
          </div>
          ${spec.reasonLine ? `<div class="hand-outcome-ceremony__reason${bustCls}"${bustTestAttrs}>${esc(spec.reasonLine)}</div>` : ''}
          ${pointTicksHtml}
          ${cardsHtml}
          ${careerTickHtml}
          ${tapeReadHtml}
        </div>
      `;
    }

    // 2. Rock-solid Blackjack fallback whenever `bjHud.phase === 'hand_over'` even if `visual.handOutcome` is absent
    if (!bjHud || bjHud.phase !== 'hand_over') return '';
    const isDealerBust = /\bbust\b/i.test(bjHud.dealerTotalLabel);
    const dealerNumMatch = bjHud.dealerTotalLabel.match(/\b(\d{1,2})\b/);
    const snapDealerTotal = visual.blackjackBroadcastSnapshot?.dealerTotal;
    const dealerTotalNum =
      typeof snapDealerTotal === 'number' && snapDealerTotal > 0
        ? snapDealerTotal
        : dealerNumMatch
          ? Number(dealerNumMatch[1])
          : 0;
    const hudHands = bjHud.playerHandTotals ?? [];
    const snapHands = visual.blackjackBroadcastSnapshot?.humanHands ?? [];
    const hasHudOutcomeInfo = hudHands.some(
      (h) =>
        typeof h.netPayoutChips === 'number' ||
        Boolean(h.outcome) ||
        h.status === 'busted' ||
        h.status === 'surrendered' ||
        /\bbust\b/i.test(h.totalLabel),
    );
    const netChips = hasHudOutcomeInfo
      ? hudHands.reduce((s, h) => s + (typeof h.netPayoutChips === 'number' ? h.netPayoutChips : 0), 0)
      : snapHands.reduce((s, h) => s + (typeof h.netPayoutChips === 'number' ? h.netPayoutChips : 0), 0);
    const primaryHudHand = hudHands[0];
    const primarySnapHand = snapHands[0];
    const heroTotalNum =
      primarySnapHand?.total ??
      Number((primaryHudHand?.totalLabel ?? '').match(/\b(\d{1,2})\b/)?.[1] ?? 0);
    const heroBlackjack =
      hudHands.some((h) => h.outcome === 'blackjack' || h.status === 'blackjack') ||
      snapHands.some((h) => h.outcome === 'blackjack' || h.status === 'blackjack');
    const heroBusted =
      (hudHands.length > 0 && hudHands.every((h) => h.outcome === 'bust' || h.status === 'busted' || /\bbust\b/i.test(h.totalLabel))) ||
      (snapHands.length > 0 && snapHands.every((h) => h.outcome === 'bust' || h.status === 'busted' || h.total > 21));
    const heroSurrendered =
      (hudHands.length > 0 && hudHands.every((h) => h.outcome === 'surrender' || h.status === 'surrendered')) ||
      (snapHands.length > 0 && snapHands.every((h) => h.outcome === 'surrender' || h.status === 'surrendered'));
    const allPush =
      !heroBusted &&
      !heroSurrendered &&
      Math.abs(netChips) < 0.004 &&
      (hudHands.some((h) => h.outcome === 'push') || snapHands.some((h) => h.outcome === 'push') || (heroTotalNum > 0 && heroTotalNum === dealerTotalNum));
    const heroWon =
      !heroBusted &&
      !heroSurrendered &&
      !allPush &&
      (netChips > 0 ||
        heroBlackjack ||
        hudHands.some((h) => h.outcome === 'win') ||
        snapHands.some((h) => h.outcome === 'win') ||
        (isDealerBust && !heroBusted));

    const outcomeKind = heroWon ? 'win' : allPush ? 'push' : 'loss';
    const deltaLabel =
      Math.abs(netChips) < 0.004
        ? allPush
          ? 'PUSH'
          : ''
        : netChips > 0
          ? `+${formatCasinoChips(netChips)}`
          : `-${formatCasinoChips(Math.abs(netChips))}`;
    const headline = heroBlackjack
      ? `BLACKJACK! ${deltaLabel}`.trim()
      : heroWon
        ? `YOU WIN ${deltaLabel}`.trim()
        : allPush
          ? 'PUSH · BET RETURNED'
          : heroBusted
            ? `YOU BUST ${deltaLabel}`.trim()
            : heroSurrendered
              ? `SURRENDERED ${deltaLabel}`.trim()
              : `DEALER WINS ${deltaLabel}`.trim();
    const reasonLine = heroBusted
      ? isDealerBust && dealerTotalNum > 0
        ? `Dealer busts (${dealerTotalNum}) — you busted earlier`
        : `Your hand busted (${heroTotalNum || 'over 21'})`
      : heroSurrendered
        ? 'Half wager returned'
        : isDealerBust && heroWon
          ? `Dealer busts (${dealerTotalNum || 'over 21'}) — TABLE WINS!`
          : allPush && heroTotalNum > 0
            ? `Both hold ${heroTotalNum}`
            : heroWon && heroTotalNum > 0 && dealerTotalNum > 0
              ? `Your ${heroTotalNum} beats Dealer ${dealerTotalNum}`
              : !heroWon && heroTotalNum > 0 && dealerTotalNum > 0
                ? `Dealer ${dealerTotalNum} beats your ${heroTotalNum}`
                : isDealerBust
                  ? `Dealer busts (${dealerTotalNum || 'over 21'})`
                  : 'Hand complete';
    const bustBannerCls = isDealerBust
      ? heroWon
        ? 'bj-dealer-bust-banner'
        : 'bj-dealer-bust-banner bj-dealer-bust-banner--hero-busted'
      : '';
    return `
      <div
        class="hand-outcome-ceremony hand-outcome-ceremony--${outcomeKind}"
        data-testid="hand-outcome-ceremony"
        data-outcome-banner="1"
        data-hero-outcome="${outcomeKind}"
        role="status"
        aria-live="polite"
      >
        <div class="hand-outcome-ceremony__head">
          <span class="hand-outcome-ceremony__headline">${esc(headline)}</span>
        </div>
        <div class="hand-outcome-ceremony__reason ${bustBannerCls}"${isDealerBust ? ` data-testid="bj-dealer-bust-banner"${!heroWon ? ' data-hero-busted="1"' : ''}` : ''}>${esc(reasonLine)}</div>
      </div>
    `;
  })();

  const bjCutCardWhisperHtml =
    bjHud &&
    !showdownActive &&
    activePopover === null &&
    bjHud.cutCardReached &&
    (bjHud.phase === 'betting' || bjHud.phase === 'hand_over')
      ? `<div class="bj-cut-card-whisper" data-testid="bj-cut-card-whisper" role="status">Cut Card Reached — Fresh Shoe Next</div>`
      : '';

  const bjDoublePeelHtml =
    bjHud &&
    !showdownActive &&
    activePopover === null &&
    (bjHud.doubleDownSqueezePending || bjHud.canPeelDoubleDown)
      ? `<button type="button" class="bj-peel-whisper" data-bj-peel-reveal="1" data-testid="bj-peel-whisper" style="--peel-pct:${Math.round(Math.max(0, Math.min(1, bjHud.doubleDownSqueezeProgress ?? 0)) * 100)}%;">↑ Peel or Tap to Reveal Double</button>`
      : '';

  // Inline Lower-Felt Blackjack Insurance Bar (sits cleanly BELOW Dealer's cards — NEVER over Dealer's face!)
  const bjInsuranceBarHtml = (() => {
    if (!showBlackjackInsuranceBar || !bjHud) return '';
    const isEvenMoney = Boolean(bjHud.canTakeEvenMoney);
    const kicker = isEvenMoney
      ? 'NATURAL 21 • EVEN MONEY 1:1?'
      : 'DEALER ACE • INSURANCE PAYS 2:1';
    const acceptBtn = isEvenMoney
      ? `<button type="button" class="bj-btn bj-btn--even-money" data-bj-action="insurance-accept" data-testid="bj-btn-even-money">Even Money<span class="bj-btn__sub">1:1</span></button>`
      : `<button type="button" class="bj-btn bj-btn--insure" data-bj-action="insurance-accept" data-testid="bj-btn-insurance">Insurance<span class="bj-btn__sub">${formatCasinoChips(bjHud.insuranceCost)}</span></button>`;
    const declineBtn = `<button type="button" class="bj-btn bj-btn--decline" data-bj-action="insurance-decline" data-testid="bj-btn-insurance-decline">${isEvenMoney ? 'No Thanks' : 'No Insurance'}</button>`;
    return `
      <div class="bj-insurance-bar" data-testid="bj-insurance-bar" role="region" aria-label="Blackjack Insurance Offer">
        <span class="bj-insurance-bar__kicker">${esc(kicker)}</span>
        <div class="bj-insurance-bar__actions">
          ${acceptBtn}
          ${declineBtn}
        </div>
      </div>
    `;
  })();

  const bjActionDockHtml = (() => {
    if (!showBlackjackActionDock || !bjHud) return '';
    const activeBjSnapHand = visual.blackjackBroadcastSnapshot?.humanHands?.[bjHud.activeSplitHandIndex];
    const activeBjHudHand =
      bjHud.playerHandTotals.find((h) => h.isActive) ??
      bjHud.playerHandTotals[bjHud.activeSplitHandIndex];
    const isHardEleven = Boolean(
      bjHud.canDouble &&
        (activeBjSnapHand
          ? activeBjSnapHand.total === 11 && !activeBjSnapHand.isSoft
          : /^11$/.test((activeBjHudHand?.totalLabel ?? '').trim())),
    );
    const buttons: string[] = [];
    if (bjHud.canHit) {
      buttons.push(
        `<button type="button" class="bj-btn bj-btn--hit" data-bj-action="hit" data-testid="bj-btn-hit"${bjHud.isHighRiskHit ? ' data-high-risk-hit="1"' : ''}>Hit</button>`,
      );
    }
    if (bjHud.canStand) {
      buttons.push(
        `<button type="button" class="bj-btn bj-btn--stand" data-bj-action="stand" data-testid="bj-btn-stand">Stand</button>`,
      );
    }
    if (bjHud.canDouble) {
      buttons.push(
        `<button type="button" class="bj-btn bj-btn--double ${isHardEleven ? 'is-hard-eleven' : ''}" data-bj-action="double" data-testid="bj-btn-double">Double<span class="bj-btn__sub">2×</span></button>`,
      );
    }
    if (bjHud.canSplit) {
      buttons.push(
        `<button type="button" class="bj-btn bj-btn--split" data-bj-action="split" data-testid="bj-btn-split">Split</button>`,
      );
    }
    if (bjHud.canSurrender) {
      buttons.push(
        `<button type="button" class="bj-btn bj-btn--surrender" data-bj-action="surrender" data-testid="bj-btn-surrender">Surrender</button>`,
      );
    }
    if (buttons.length === 0) return '';
    return `
      <div class="bj-action-dock" data-testid="bj-action-dock" role="region" aria-label="Blackjack Turn Controls">
        <div class="bj-action-dock__bar">
          ${buttons.join('')}
        </div>
      </div>
    `;
  })();

  // Stage 5 #13: Classic War 4th-card split reveal + face-up spoils tap-to-collect CTA
  const warSpoilsCollectDockHtml = (() => {
    if (visual.gameId !== 'classic_war' || showdownActive || activePopover !== null) return '';
    const war4 = visual.warFourthCardReveal;
    const isAwaiting = Boolean(visual.awaitingWarCollect || war4?.awaitingSpoilsCollect);
    if (!isAwaiting) return '';
    const count = Math.max(2, war4?.spoilsCount ?? visual.pendingWarCollectCount ?? 0);
    const ctaLabel = war4?.collectCtaLabel?.trim() || `Collect +${count} Cards ▸`;
    const clashLine = war4
      ? `${war4.winnerId === 'human' ? 'YOU WIN WAR' : `${firstWordName(war4.winnerName).toUpperCase()} WINS WAR`} · ${formatCardBadge(war4.heroCard)} vs ${formatCardBadge(war4.rivalCard)}`
      : formatWarSpoilsCallout(visual) ?? `WAR SPOILS READY (+${count} CARDS)`;
    return `
      <div class="war-spoils-collect-bar" data-testid="war-spoils-collect-bar" role="status" aria-live="polite">
        <span class="war-spoils-collect-bar__clash">${esc(clashLine)}</span>
        <button
          type="button"
          class="war-collect-btn"
          data-war-collect-spoils="1"
          data-testid="war-collect-spoils-btn"
        >${esc(ctaLabel)}</button>
      </div>
    `;
  })();

  const hasCasinoDockContent = Boolean(
    pokerSqueezeHintHtml ||
      pokerFreeCheckWhisperHtml ||
      pokerShowdownVsHtml ||
      pokerRiverSweatHtml ||
      pokerRabbitResultHtml ||
      pokerFoldSkipBarHtml ||
      pokerStareDownBtnHtml ||
      pokerHandRankPillHtml ||
      pokerActionDockHtml ||
      bjSideBetBurstHtml ||
      bjDealerBustBannerHtml ||
      warSpoilsCollectDockHtml ||
      bjCutCardWhisperHtml ||
      bjDoublePeelHtml ||
      bjInsuranceBarHtml ||
      bjWagerDockHtml ||
      bjPlayerTotalsStripHtml ||
      bjActionDockHtml,
  );
  const isCompactLandscapeDockPos =
    typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 540;
  const isPortraitDockPos =
    typeof window !== 'undefined' &&
    window.innerWidth > 0 &&
    window.innerWidth < 760 &&
    window.innerHeight >= 540;
  const casinoDockAnchorStyle = isCompactLandscapeDockPos
    ? 'position:fixed;inset:0;pointer-events:none;'
    : isPortraitDockPos
      ? 'position:fixed;left:0;right:0;bottom:calc(var(--bottom-rail-height, calc(46px + var(--safe-bottom, 0px))) + 8px);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;'
      : 'position:fixed;left:0;right:0;bottom:calc(12px + var(--safe-bottom, env(safe-area-inset-bottom, 0px)));display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;';
  const hasActiveOutcomeCeremony = Boolean(bjDealerBustBannerHtml);
  const isBjHandOverDock = Boolean(bjHud && bjHud.phase === 'hand_over');
  const casinoDockHtml = hasCasinoDockContent
    ? `
      <div class="casino-dock-anchor ${isBjHandOverDock ? 'is-bj-hand-over' : ''}" data-testid="casino-dock-anchor" style="${casinoDockAnchorStyle}">
        ${hasActiveOutcomeCeremony ? '' : pokerFreeCheckWhisperHtml}
        ${hasActiveOutcomeCeremony ? '' : pokerShowdownVsHtml}
        ${pokerRiverSweatHtml}
        ${pokerRabbitResultHtml}
        ${pokerFoldSkipBarHtml}
        ${hasActiveOutcomeCeremony ? '' : pokerStareDownBtnHtml}
        ${hasActiveOutcomeCeremony ? '' : pokerSqueezeHintHtml}
        ${hasActiveOutcomeCeremony ? '' : pokerHandRankPillHtml}
        ${bjSideBetBurstHtml}
        ${bjDealerBustBannerHtml}
        ${warSpoilsCollectDockHtml}
        ${bjCutCardWhisperHtml}
        ${bjDoublePeelHtml}
        ${bjPlayerTotalsStripHtml}
        ${bjInsuranceBarHtml}
        ${pokerActionDockHtml}
        ${bjWagerDockHtml}
        ${bjActionDockHtml}
      </div>
    `
    : '';

  const whisper = resolveWhisperPillContent(
    visual,
    stagedEntry,
    hoverPreview,
    state.ephemeralFeedback,
  );
  // [Stage 7.5 EMERG-P1-WAR-03 (`p448_classic_war_01.png`)] Guarantee Classic War ALWAYS shows a
  // crisp centered flip prompt (and makes it directly tappable to flip!) on Turn 0 & POV camera!
  if (
    visual.gameId === 'classic_war' &&
    visual.phase === 'playing' &&
    visual.isHumanTurn &&
    !warSpoilsCollectDockHtml &&
    !whisper.text
  ) {
    whisper.text = visual.coin.armed ? 'WAR! Tap to Flip ▸' : 'Tap your deck to flip ▸';
  }
  const isWarDirectFlipWhisper = Boolean(
    visual.gameId === 'classic_war' &&
      visual.phase === 'playing' &&
      visual.isHumanTurn &&
      !whisper.isRejection &&
      !warSpoilsCollectDockHtml &&
      visual.coin.enabled &&
      Boolean(visual.humanHand[0]?.faceDown),
  );
  const liveBcActionStmtEl =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('[data-testid="bc-action-statement"]:not([hidden])')
      : null;
  const hasLiveBcGoFishAskDuplicate = Boolean(
    visual.gameId === 'go_fish' &&
      !whisper.isRejection &&
      liveBcActionStmtEl &&
      liveBcActionStmtEl.textContent &&
      liveBcActionStmtEl.textContent.trim().length > 0 &&
      /(?:do you have|asked|asks|go fish!)/i.test(whisper.text) &&
      !/tap center pond|tap a card|your turn/i.test(whisper.text),
  );
  // Suppress redundant Poker/Blackjack/Go Fish turn whispers (e.g. "Your turn • $20 to call", Double-Down peel duplicate,
  // or Go Fish rival ask already shown in Broadcast's Stage-4 top `bc-action-statement`!) while keeping rejection alerts!
  const suppressRedundantCasinoWhisper =
    !whisper.isRejection &&
    (hasLiveBcGoFishAskDuplicate ||
      showPokerActionDock ||
      showBlackjackWagerDock ||
      showBlackjackHandOverRebet ||
      showBlackjackInsuranceBar ||
      showBlackjackActionDock ||
      showPokerSqueezeHint ||
      hasActiveOutcomeCeremony ||
      Boolean(bjDoublePeelHtml) ||
      Boolean(bjHud?.doubleDownSqueezePending || bjHud?.canPeelDoubleDown) ||
      bjHud?.phase === 'dealer_peek' ||
      bjHud?.dealerPeekBeat === 'peeking_ace' ||
      bjHud?.dealerPeekBeat === 'peeking_ten' ||
      Boolean(pokerRiverSweatHtml) ||
      Boolean(pokerFoldSkipBarHtml) ||
      Boolean(warSpoilsCollectDockHtml));
  const isWarWhisperWrap = visual.gameId === 'classic_war' || whisper.text.length > 32;
  const isCompactPrompt =
    !whisper.isRejection &&
    !whisper.hookBadgeText &&
    visual.gameId !== 'classic_war' &&
    whisper.text.length <= 40;
  const whisperHookBadgeHtml = whisper.hookBadgeText
    ? `<span class="turn-whisper-pill__hook nowrap-phrase" data-testid="gofish-reply-hook-badge"> · ${esc(whisper.hookBadgeText)}</span>`
    : '';
  const whisperInlineStyle = isWarWhisperWrap
    ? ' style="white-space:normal;overflow-wrap:anywhere;max-width:min(366px,calc(100vw - 24px));box-sizing:border-box;"'
    : ' style="max-width:min(366px,calc(100vw - 24px));box-sizing:border-box;"';
  const whisperBodyHtml = `${renderInlineCardTokensHtml(esc(whisper.text)).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}${whisperHookBadgeHtml}`;
  const isHumanDecisionWhisper = Boolean(
    visual.isHumanTurn && !visual.pendingGoFishReply && !whisper.isRejection,
  );
  const whisperHtml =
    !showdownActive &&
    !showWildPetals &&
    !isOldMaidPairRevealActive &&
    !suppressRedundantCasinoWhisper &&
    activePopover === null &&
    whisper.text
      ? `
      <div
        class="turn-whisper-pill ${whisper.isRejection ? 'is-rejection' : ''} ${isHumanDecisionWhisper ? 'is-human-decision' : ''} ${isCompactPrompt ? 'is-compact-prompt' : ''} ${isBrightVenue ? 'is-bright-venue' : ''} ${isWarDirectFlipWhisper ? 'is-war-flip-tap' : ''}"
        data-testid="turn-whisper-pill"
        ${isWarDirectFlipWhisper ? 'data-war-flip-tap="1" tabindex="0"' : ''}
        ${isCompactPrompt ? 'data-compact-candidate="1"' : ''}
        ${whisper.cardId ? `data-selected-card-id="${esc(whisper.cardId)}"` : ''}
        ${whisper.actionLabel ? `data-preview-action="${esc(whisper.actionLabel)}"` : ''}
        role="${whisper.isRejection ? 'alert' : isWarDirectFlipWhisper ? 'button' : 'status'}"${whisperInlineStyle}
      ><span class="turn-whisper-pill__ink">${whisperBodyHtml}</span></div>
    `
      : '';

  // Structured Coach Reasoning Popover OR Standings / Trick / Recent-Plays Popover (>= 14px everywhere!)
  const popoverSeatModifiers = [
    hasWestRival ? 'parlor-popover--has-west' : '',
    hasNorthRival ? 'parlor-popover--has-north' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const isMatchOver = Boolean(state.isMatchOver || visual.phase === 'match_over');
  const effectiveMusicPopoverOpen = activePopover === 'music' || (activePopover === null && inGameMusicDrawerOpen);
  if (activePopover !== null && activePopover !== 'music') {
    inGameMusicDrawerOpen = false;
  }
  const musicTracksList: readonly MusicTrackDef[] =
    state.musicState?.tracks && state.musicState.tracks.length > 0
      ? state.musicState.tracks
      : MUSIC_TRACKS;
  const resolvedMusicIdx = (() => {
    if (typeof state.musicState?.currentTrackIndex === 'number' && state.musicState.currentTrackIndex >= 0) {
      return state.musicState.currentTrackIndex % Math.max(1, musicTracksList.length);
    }
    if (state.musicState?.currentTrackId) {
      const idx = musicTracksList.findIndex((t) => t.id === state.musicState?.currentTrackId);
      if (idx >= 0) return idx;
    }
    return inGameMusicSelectedIndex % Math.max(1, musicTracksList.length);
  })();
  inGameMusicSelectedIndex = resolvedMusicIdx;
  const resolvedMusicPaused =
    typeof state.musicState?.isPaused === 'boolean' ? state.musicState.isPaused : inGameMusicPausedLocal;
  const resolvedMusicLoop: MusicLoopMode =
    state.musicState?.loopMode ?? inGameMusicLoopLocal;
  const activeMusicTrack = musicTracksList[resolvedMusicIdx] ?? musicTracksList[0];

  const renderMusicPopoverInnerHtml = (): string => {
    const curTr = musicTracksList[inGameMusicSelectedIndex % Math.max(1, musicTracksList.length)] ?? activeMusicTrack;
    const isLoopOne = resolvedMusicLoop === 'loop_one';
    return `
      <div class="parlor-popover__head">
        <div>
          <span class="parlor-popover__kicker"><span class="music-onair-dot ${resolvedMusicPaused ? 'is-paused' : ''}" aria-hidden="true"></span>CLUB RADIO · ${musicTracksList.length} STATIONS</span>
          <div class="parlor-popover__subkicker" data-testid="table-music-now-playing">${esc(curTr?.title ?? 'Lounge Radio')}${curTr?.genre ? ` · ${esc(curTr.genre)}` : ''}</div>
        </div>
        <button type="button" class="parlor-popover__close" data-close-music-popover="1" aria-label="Close Music Switcher">Close</button>
      </div>
      <div class="music-popover-controls" role="group" aria-label="Music Transport">
        <button type="button" class="music-popover-ctrl-btn" data-music-prev="1" data-testid="table-music-prev" aria-label="Previous Station">◀</button>
        <button type="button" class="music-popover-ctrl-btn music-popover-ctrl-btn--play" data-music-pause="1" data-testid="table-music-pause" aria-label="${resolvedMusicPaused ? 'Resume Music' : 'Pause Music'}">${resolvedMusicPaused ? '▶ Play' : '❚❚ Pause'}</button>
        <button type="button" class="music-popover-ctrl-btn" data-music-next="1" data-testid="table-music-next" aria-label="Next Station">▶</button>
        <button type="button" class="music-popover-ctrl-btn music-popover-ctrl-btn--loop ${isLoopOne ? 'is-selected' : ''}" data-music-loop="1" data-testid="table-music-loop" aria-pressed="${isLoopOne ? 'true' : 'false'}">${isLoopOne ? 'Loop 1' : 'Radio'}</button>
      </div>
      <div class="parlor-popover__scroll music-popover-stations" role="listbox" aria-label="14 Radio Stations" data-testid="table-music-station-list">
        ${musicTracksList
          .map((tr, idx) => {
            const isSel = idx === inGameMusicSelectedIndex;
            return `
              <button
                type="button"
                role="option"
                class="music-popover-station-row ${isSel ? 'is-selected' : ''}"
                data-music-select="${idx}"
                data-testid="table-music-track-${idx}"
                aria-selected="${isSel ? 'true' : 'false'}"
              >
                <span class="music-popover-station-row__num">${String(idx + 1).padStart(2, '0')}</span>
                <span class="music-popover-station-row__meta">
                  <span class="music-popover-station-row__title">${esc(tr.title)}</span>
                  ${tr.genre ? `<span class="music-popover-station-row__genre">${esc(tr.genre)}</span>` : ''}
                </span>
                ${
                  isSel
                    ? `<span class="music-popover-station-row__playing" data-testid="table-music-playing-badge">${resolvedMusicPaused ? '❚❚ PAUSED' : '♪ PLAYING'}</span>`
                    : ''
                }
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  };

  let popoverHtml = '';
  if (effectiveMusicPopoverOpen) {
    popoverHtml = `
      <aside class="parlor-popover parlor-popover--music ${popoverSeatModifiers}" role="dialog" aria-label="Club Radio and Station Switcher" data-testid="table-music-popover">
        ${renderMusicPopoverInnerHtml()}
      </aside>
    `;
  } else if (activePopover === 'hint') {
    const hint = activeHint ?? visual.structuredHint;
    if (hint) {
      const cleanHintTitle = (hint.title ?? '')
        .replace(/\s*[•·]\s*\d+%\s*(?:Hit Odds|est\.?\s*hit)(?:\s*\(EV\s*[\d.-]+\))?/gi, '')
        .replace(/\s*\(\d+%\s*(?:Hit Odds|est\.?\s*hit)\)/gi, '')
        .replace(/\s*\(EV\s*[\d.-]+\)/gi, '')
        .trim() || 'Parlor Coach';
      const escapedRec = (hint.recommendedLabel ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const strippedReason = (hint.reason ?? '')
        .replace(/\s*\(EV\s*[\d.-]+\)/gi, '')
        .replace(/\s*\(\d+%\s*(?:est\.?\s*hit|Hit Odds)\)/gi, '')
        .replace(/\b\d+%\s*est\.?\s*hit\b/gi, 'strong read')
        .replace(/\b(\d+%)\s*Hit Odds\b/gi, '$1 chance to connect')
        .replace(escapedRec ? new RegExp(`^${escapedRec}\\s*[—–\\-:]\\s*`, 'i') : /^$/, '')
        .trim();
      const cleanHintReason =
        strippedReason.length > 0
          ? strippedReason.charAt(0).toUpperCase() + strippedReason.slice(1)
          : (hint.reason ?? '').trim();
      popoverHtml = `
        <aside class="parlor-popover parlor-popover--hint ${popoverSeatModifiers}" role="dialog" aria-label="Parlor Coach Reasoning" data-testid="coach-hint-popover">
          <div class="parlor-popover__head">
            <span class="parlor-popover__kicker">${esc(cleanHintTitle)}</span>
            <button type="button" class="parlor-popover__close" data-close-popover="1" aria-label="Close Coach Hint">Close</button>
          </div>
          <div class="parlor-popover__scroll">
            <div class="parlor-popover__rec">${esc(hint.recommendedLabel)}</div>
            <p class="parlor-popover__body-text">${esc(cleanHintReason)}</p>
          </div>
        </aside>
      `;
    }
  } else if (activePopover === 'log') {
    const trickToDisplay = visual.completedTrickHold ?? lastCompletedTrick;
    const recent = [...(visual.recentPlays ?? [])].reverse().slice(0, 6);
    const seats = visual.seats ?? [];
    const isFinishedHand = visual.phase === 'hand_over' || visual.phase === 'match_over';
    const ledgerTitle = isFinishedHand
      ? `${visual.scorepad.gameTitle} • ${visual.scorepad.subtitle}`
      : 'LIVE HAND LEDGER & TURN LOG';
    popoverHtml = `
      <aside class="parlor-popover parlor-popover--log ${popoverSeatModifiers}" role="dialog" aria-label="Live Hand Ledger and Turn Log" data-testid="table-log-popover">
        <div class="parlor-popover__head">
          <div>
            <span class="parlor-popover__kicker" data-testid="table-log-title">${esc(ledgerTitle)}</span>
            ${
              !isFinishedHand
                ? `<div class="parlor-popover__subkicker">${esc(visual.scorepad.gameTitle)} • ${esc(visual.scorepad.subtitle)}</div>`
                : ''
            }
          </div>
          <button type="button" class="parlor-popover__close" data-close-popover="1" aria-label="Close Log">Close</button>
        </div>

        <div class="parlor-popover__scroll">
          <div class="parlor-popover__section">
            <div class="parlor-popover__section-title">${
              hasWestRival && hasNorthRival
                ? 'Seated Standings'
                : `Seated Standings (${seats.map((s) => s.seatCompass.charAt(0).toUpperCase()).join(' → ') || 'S → N'})`
            }</div>
            <div class="popover-standings-list">
              ${seats
                .map(
                  (s) => {
                    const rowName =
                      hasWestRival && hasNorthRival
                        ? compactName(s.name).replace(/^Capt\.\s+/i, '')
                        : compactName(s.name);
                    const detailAlreadyHasScore =
                      visual.gameId === 'go_fish' &&
                      /^\s*\d+\s+(?:books?|sets?)\b/i.test(s.secondaryStatLabel ?? '');
                    return `
                    <div class="popover-standing-row ${s.isActiveTurn ? 'is-active' : ''}">
                      <span class="popover-standing-row__compass">${s.seatCompass.charAt(0).toUpperCase()}</span>
                      <span class="popover-standing-row__name">${esc(rowName)}</span>
                      <span class="popover-standing-row__detail">${esc(s.secondaryStatLabel)}</span>
                      ${
                        detailAlreadyHasScore
                          ? ''
                          : `<span class="popover-standing-row__score">${
                              visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack'
                                ? esc(formatCasinoChips(s.score))
                                : s.score
                            }</span>`
                      }
                    </div>
                  `;
                  },
                )
                .join('')}
            </div>
          </div>

          ${
            trickToDisplay && visual.gameId === 'hearts'
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">
                    Trick #${trickToDisplay.trickNumber} — Won by ${esc(compactName(trickToDisplay.winnerName))}
                  </div>
                  <div class="popover-trick-row">
                    ${trickToDisplay.plays
                      .map(
                        (p) => `
                          <span class="popover-trick-card ${p.isWinningCard ? 'is-winner' : ''}">
                            <strong>${p.compass.charAt(0).toUpperCase()}:</strong>
                            ${renderCardChipHtml(p.card, useFourColor)}
                          </span>
                        `,
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          <div class="parlor-popover__section">
            <div class="parlor-popover__section-title">Recent Table Plays</div>
            ${
              recent.length > 0
                ? `<ul class="popover-plays-list">
                     ${recent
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
                             <strong>${esc(compactName(rp.actorName))}:</strong> ${esc(cleanSum)}
                           </li>
                         `;
                         },
                       )
                       .join('')}
                   </ul>`
                : `<div class="parlor-popover__empty">Opening deal — make the first play!</div>`
            }
          </div>
        </div>

        <div class="parlor-popover__foot parlor-popover__foot--split"${isMatchOver ? ' style="display:flex;gap:8px;align-items:center;"' : ''}>
          <button type="button" class="parlor-popover__secondary-btn" data-open-rules-folio="1">
            ${isMatchOver ? 'Rules ▸' : 'Rules &amp; Trophies ▸'}
          </button>
          ${
            isMatchOver
              ? `<button type="button" class="parlor-popover__secondary-btn" data-return-table="1" data-testid="popover-return-table">
                   Table
                 </button>
                 <button type="button" class="parlor-popover__return-btn" data-popover-rematch="1" data-testid="popover-rematch-btn">
                   Rematch
                 </button>`
              : `<button type="button" class="parlor-popover__return-btn" data-return-table="1" data-testid="popover-return-table">
                   RETURN TO TABLE
                 </button>`
          }
        </div>
      </aside>
    `;
  } else if (activePopover === 'pairs' && visual.tableTracker) {
    const tr = visual.tableTracker;
    const isClassicOldMaid = isOldMaidClassicMode(visual);
    const renderRankCell = (cell: RankDeductionCell): string => {
      const statusCls = `pairs-rank-cell--${cell.status}`;
      const countText =
        cell.status === 'odd_queen_alert'
          ? isClassicOldMaid
            ? 'OLD MAID LIVE!'
            : 'Q♠ LIVE!'
          : cell.status === 'all_out'
            ? 'OUT'
            : `${cell.outCount}/${cell.totalInDeck}`;
      return `
        <div class="pairs-rank-cell ${statusCls}" data-rank-status="${cell.status}">
          <span class="pairs-rank-cell__rk">${esc(cell.shortLabel)}</span>
          <span class="pairs-rank-cell__cnt">${esc(countText)}</span>
          ${
            cell.heldByHumanCount > 0
              ? `<span class="pairs-rank-cell__you">You×${cell.heldByHumanCount}</span>`
              : cell.ownerTag
                ? `<span class="pairs-rank-cell__owner">${esc(cell.ownerTag)}</span>`
                : ''
          }
        </div>
      `;
    };

    const isHeartsTracker = visual.gameId === 'hearts';
    const isOldMaidTracker = visual.gameId === 'old_maid';
    const seatGroupSectionTitle = isHeartsTracker
      ? 'Penalty Cards Taken by Player'
      : isOldMaidTracker
        ? 'Matched Pairs by Player'
        : 'Face-Up Sets &amp; Books by Player';
    const renderSeatSets = (sg: SeatCollectedSetGroup): string => {
      const cleanSeatName = compactName(sg.seatName);
      const humanSuffix = isHeartsTracker
        ? cleanSeatName.trim().toLowerCase() === 'you'
          ? ''
          : '(You)'
        : isOldMaidTracker
          ? '(Your Pairs)'
          : '(Your Sets)';
      const countText = isHeartsTracker
        ? sg.sets.length === 0
          ? 'Clean (0)'
          : `${sg.sets.reduce((acc, s) => acc + s.cards.length, 0)} taken`
        : isOldMaidTracker
          ? sg.sets.length === 0
            ? 'None yet'
            : `${sg.sets.length} ${sg.sets.length === 1 ? 'pair' : 'pairs'}`
          : sg.sets.length === 0
            ? 'None yet'
            : `${sg.sets.length} laid`;
      const matchingRival = !sg.isHuman
        ? visual.rivals.find((r) => r.playerId === sg.seatId)
        : undefined;
      const chipCompass: SeatCompass = matchingRival
        ? (matchingRival.seatCompass ?? matchingRival.compass ?? sg.compass)
        : sg.compass;
      const seatChipsHtml = sg.isHuman
        ? renderSeatRankChipsHtml(
            visual.humanHud?.rankChipsPrefix,
            visual.humanHud?.rankChips,
            visual.humanHud?.rankChipsOverflowCount,
            'seat-chips-south',
          )
        : renderSeatRankChipsHtml(
            matchingRival?.rankChipsPrefix,
            matchingRival?.rankChips,
            matchingRival?.rankChipsOverflowCount,
            `seat-chips-${chipCompass}`,
          );
      return `
      <div class="pairs-seat-group ${sg.isHuman ? 'is-human' : ''}">
        <div class="pairs-seat-group__head">
          <strong>${sg.isHuman && humanSuffix ? `${esc(cleanSeatName)} ${humanSuffix}` : esc(cleanSeatName)}</strong>
          <span>${esc(countText)}</span>
        </div>
        ${seatChipsHtml}
        ${
          sg.sets.length > 0
            ? `<div class="pairs-seat-group__sets">
                 ${sg.sets
                   .map(
                     (s) => `
                       <span class="pairs-laid-cluster ${s.isRecent ? 'is-recent' : ''}">
                         ${s.cards.map((c) => renderCardChipHtml(c, useFourColor)).join(' ')}
                         ${
                           s.capActionId
                             ? `<button type="button" class="pairs-inline-cap-btn" data-cap-from-sheet="${esc(s.capActionId)}" data-testid="sheet-cap-btn">${esc(s.capBonusLabel ?? 'Cap 4th ▸')}</button>`
                             : ''
                         }
                       </span>
                     `,
                   )
                   .join('')}
               </div>`
            : ''
        }
      </div>
    `;
    };
    const hasAnyMemoryChips =
      Boolean(visual.humanHud?.rankChips?.length) ||
      visual.rivals.some((r) => Boolean(r.rankChips?.length));
    const fallbackSeatChipsHtml =
      (!tr.seatGroups || tr.seatGroups.length === 0) && hasAnyMemoryChips
        ? `
          <div class="parlor-popover__section">
            <div class="parlor-popover__section-title">Ask &amp; Card Memory</div>
            <div class="pairs-seat-groups-list">
              ${
                visual.humanHud?.rankChips?.length
                  ? `<div class="pairs-seat-group is-human">
                       <div class="pairs-seat-group__head"><strong>${esc(compactName(visual.humanHud.summaryLabel))}</strong></div>
                       ${renderSeatRankChipsHtml(visual.humanHud.rankChipsPrefix, visual.humanHud.rankChips, visual.humanHud.rankChipsOverflowCount, 'seat-chips-south')}
                     </div>`
                  : ''
              }
              ${visual.rivals
                .filter((r) => Boolean(r.rankChips?.length))
                .map((r) => {
                  const rc = r.seatCompass ?? r.compass ?? 'north';
                  return `
                    <div class="pairs-seat-group">
                      <div class="pairs-seat-group__head"><strong>${esc(compactName(r.name))}</strong></div>
                      ${renderSeatRankChipsHtml(r.rankChipsPrefix, r.rankChips, r.rankChipsOverflowCount, `seat-chips-${rc}`)}
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    popoverHtml = `
      <aside class="parlor-popover parlor-popover--pairs ${popoverSeatModifiers}" role="dialog" aria-label="${esc(tr.sheetTitle)}" data-testid="table-pairs-popover">
        <div class="parlor-popover__head">
          <span class="parlor-popover__kicker" data-testid="table-pairs-title">${esc(tr.sheetTitle)}</span>
          <button type="button" class="parlor-popover__close" data-close-popover="1" aria-label="Close ${esc(tr.sheetTitle)}">Close</button>
        </div>

        <div class="parlor-popover__scroll" data-testid="table-pairs-scroll">
          <div class="parlor-popover__subkicker">${esc(tr.sheetSubtitle)}</div>

          ${
            tr.heartsTracker
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">Danger Cards &amp; Suit Status</div>
                  <div class="pairs-danger-banner ${tr.heartsTracker.queenTaken ? 'is-safe' : 'is-live'}">
                    <strong>${esc(tr.heartsTracker.queenOfSpadesStatus)}</strong>
                    <span>${
                      tr.heartsTracker.aceKingSpadesOut.length > 0
                        ? esc(tr.heartsTracker.aceKingSpadesOut.join(' • '))
                        : 'A♠ & K♠ Still Live'
                    } • ${tr.heartsTracker.heartsBroken ? '♥ Hearts Broken' : '♥ Hearts Locked'}</span>
                  </div>
                </div>
              `
              : ''
          }

          ${
            tr.crazyEightsTracker
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">Suit Counts Played</div>
                  <div class="pairs-suit-summary">
                    <span>♠ ${tr.crazyEightsTracker.suitCounts.spades}</span>
                    <span class="pairs-suit-summary__red">♥ ${tr.crazyEightsTracker.suitCounts.hearts}</span>
                    <span class="${useFourColor ? 'pairs-suit-summary__blue' : 'pairs-suit-summary__red'}">♦ ${tr.crazyEightsTracker.suitCounts.diamonds}</span>
                    <span class="${useFourColor ? 'pairs-suit-summary__green' : ''}">♣ ${tr.crazyEightsTracker.suitCounts.clubs}</span>
                  </div>
                  <div class="parlor-popover__section-title" style="margin-top:8px;">Recent Discards</div>
                  <div class="popover-trick-row">
                    ${tr.crazyEightsTracker.recentDiscards
                      .map((c) => `<span class="popover-trick-card">${renderCardChipHtml(c, useFourColor)}</span>`)
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          ${
            tr.seatGroups && tr.seatGroups.length > 0
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">${seatGroupSectionTitle}</div>
                  <div class="pairs-seat-groups-list" data-testid="pairs-seat-groups">
                    ${tr.seatGroups.map(renderSeatSets).join('')}
                  </div>
                </div>
              `
              : fallbackSeatChipsHtml
          }

          ${
            tr.rankGrid && tr.rankGrid.length > 0
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">13-Rank Deduction Board (A–K)</div>
                  <div class="pairs-rank-grid" data-testid="pairs-rank-grid">
                    ${tr.rankGrid.map(renderRankCell).join('')}
                  </div>
                </div>
              `
              : ''
          }

          ${
            tr.discardGraveyard && tr.discardGraveyard.length > 0
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">Discard History &amp; Pickups</div>
                  <div class="pairs-graveyard-list">
                    ${tr.discardGraveyard
                      .slice(0, 14)
                      .map(
                        (g) => `
                          <div class="pairs-graveyard-row ${g.takenByRival ? 'is-rival-take' : g.isTop ? 'is-top' : ''}">
                            ${renderCardChipHtml(g.card, useFourColor)}
                            <span>${esc(g.statusLabel)}</span>
                          </div>
                        `,
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          ${
            tr.recentNotes && tr.recentNotes.length > 0
              ? `
                <div class="parlor-popover__section">
                  <div class="parlor-popover__section-title">${
                    visual.gameId === 'classic_war'
                      ? 'Recent Battles &amp; Wars'
                      : visual.gameId === 'go_fish'
                        ? 'Recent Asks &amp; Clues'
                        : 'Recent Notes &amp; Clues'
                  }</div>
                  <ul class="popover-plays-list">
                    ${tr.recentNotes
                      .map((n) => `<li class="popover-plays-list__item">${esc(n)}</li>`)
                      .join('')}
                  </ul>
                </div>
              `
              : ''
          }
        </div>

        <div class="parlor-popover__foot${isMatchOver ? ' parlor-popover__foot--split' : ''}"${isMatchOver ? ' style="display:flex;gap:8px;align-items:center;"' : ''}>
          ${
            isMatchOver
              ? `<button type="button" class="parlor-popover__secondary-btn" data-return-table="1" data-testid="popover-return-table">
                   Return to Table
                 </button>
                 <button type="button" class="parlor-popover__return-btn" data-popover-rematch="1" data-testid="popover-rematch-btn">
                   Rematch
                 </button>`
              : `<button type="button" class="parlor-popover__return-btn" data-return-table="1" data-testid="popover-return-table">
                   RETURN TO TABLE
                 </button>`
          }
        </div>
      </aside>
    `;
  }

  const isFaceDownWarHand =
    visual.gameId === 'classic_war' && Boolean(visual.humanHand[0]?.faceDown);
  // Keep `Sort • Suit` / `Sort • Rank` visible cleanly in BOTH playable `Overhead` (`topdown`) AND interactive `table_cam` (`[◎]`);
  // only suppress the hand & Sort button during full-felt macro/showdown cutaways (`macro_felt` / `showdown_overhead`)!
  const hideHandForTableCam = Boolean(
    state.activeCameraPreset === 'macro_felt' ||
      state.activeCameraPreset === 'showdown_overhead',
  );
  // Playable Top (`topdown`) camera MUST NEVER set `is-table-cam-active` (which hides `.parlor-thumb-console` & Sort in app.css!)
  const isPlayableTopdown = state.cameraMode === 'topdown';
  const tableCamActive = Boolean(
    !isPlayableTopdown &&
      (state.tableCamActive ||
        (!showdownActive &&
          (state.cameraFocusState?.cameraMode as string | undefined) === 'table_cam')),
  );
  const isCasinoGame = visual.gameId === 'poker_holdem' || visual.gameId === 'blackjack';
  const showSortBtn =
    !isCasinoGame &&
    !hideHandForTableCam &&
    !isFaceDownWarHand &&
    !(visual.gameId === 'old_maid' && primaryCta.enabled) &&
    (visual.humanHand.length > 3 || Boolean(visual.hasCustomHandOrder));
  const showUndoBtn =
    !HIDDEN_INFO_NO_UNDO_GAMES.has(visual.gameId) && Boolean(visual.canUndo);
  const showHintBtn = visual.gameId !== 'classic_war';
  // Kill giant yellow HTML Flip Card footer bar for standard face-down Classic War flips
  // once direct 3D player-deck tap works reliably, while surfacing crisp interactive
  // step-by-step `"Lay Burn 1/3"` -> `"Lay Burn 2/3"` -> `"Lay Burn 3/3"` -> `"FLIP FOR WAR!"` cues!
  const activeWarStepInfo = resolveWarStepPromptInfo(visual);
  const isInteractiveWarStepAction = Boolean(
    activeWarStepInfo &&
      (activeWarStepInfo.mode === 'lay_burn' || activeWarStepInfo.mode === 'champion_flip'),
  );
  const hideStandardWarFlipBar =
    isFaceDownWarHand && visual.phase === 'playing' && !isInteractiveWarStepAction;
  const showPrimaryCta =
    !isCasinoGame &&
    ((!hideStandardWarFlipBar && primaryCta.enabled) ||
      (visual.gameId === 'hearts' && visual.phase === 'passing_cards'));
  const hasVisibleBottomControls =
    showSortBtn || showUndoBtn || hasTacticalChip || showPrimaryCta || true;
  const sortLabel = formatSortModeLabel(visual.handSortMode, visual.hasCustomHandOrder);
  const sortCycleTitle = (() => {
    const modes =
      visual.availableHandSortModes && visual.availableHandSortModes.length > 0
        ? visual.availableHandSortModes
        : (['melds', 'rank', 'suit'] as HandSortMode[]);
    const labels = modes.map((m) => formatSortModeLabel(m, false));
    return `Cycle Sort: ${labels.join(' / ')}`;
  })();
  const heartsCardsOutCount =
    visual.gameId === 'hearts'
      ? Math.max(
          0,
          52 -
            visual.humanHand.length -
            visual.rivals.reduce((acc, r) => acc + Math.max(0, r.handCount), 0),
        )
      : 0;
  const trackerFullLabel =
    visual.gameId === 'hearts'
      ? heartsCardsOutCount > 0
        ? `Cards Out • ${heartsCardsOutCount}`
        : 'Cards Out'
      : visual.gameId === 'poker_holdem' &&
          (visual.phase === 'hand_over' || visual.phase === 'match_over') &&
          /pot\s*[•·]\s*\$0\b/i.test(visual.tableTracker?.buttonLabel ?? '')
        ? 'Hand Summary'
        : visual.tableTracker?.buttonLabel ?? 'Pairs';
  const trackerShortLabel =
    visual.gameId === 'old_maid'
      ? 'Pairs'
      : visual.gameId === 'go_fish'
        ? visual.tableTracker?.buttonLabel.startsWith('Books')
          ? 'Books'
          : 'Sets'
        : visual.gameId === 'classic_war'
          ? 'Duels'
          : visual.gameId === 'poker_holdem'
            ? 'Pot'
            : visual.gameId === 'blackjack'
              ? 'Shoe'
              : 'Cards';
  const trackerTooltipSuffix =
    visual.gameId === 'poker_holdem'
      ? 'View Pot Breakdown & Hand History'
      : visual.gameId === 'blackjack'
        ? 'View Shoe & Hand History'
        : 'View Pairs, Sets, and Cards Out';
  const renderRedundantTrackerShort = !trackerFullLabel
    .toLowerCase()
    .includes(trackerShortLabel.toLowerCase());
  // [BUG-Q16-01] Honor the player's saved custom Signature name across Poker & Blackjack too (AGENTS.md §1.7
  // Player Identity Symmetry — never hardcode "You" when a custom Signature like "Maximilian XIV" is saved!)
  const customCasinoNameFull = (() => {
    const rawFromSeat = visual.seats?.find((s) => s.isHuman)?.name?.trim();
    const rawFromSummary = visual.humanHud?.summaryLabel?.split(/[•·]/)[0]?.trim();
    const picked = rawFromSeat || rawFromSummary || 'You';
    return compactName(picked) || 'You';
  })();
  const customCasinoNameShort = firstWordName(customCasinoNameFull) || 'You';
  const rawHumanSummary = (() => {
    if (visual.gameId === 'poker_holdem' && visual.pokerHud) {
      const stackText = formatCasinoChips(visual.pokerHud.humanStack);
      // [BUG-078] NEVER spoil face-down hole cards in the top-left ledger pill before the player peeks!
      const bestHand = isPokerHoleCardsFaceDown
        ? ''
        : (visual.pokerHud.bestHandRankLabel?.trim() ?? '');
      return bestHand
        ? `${customCasinoNameFull} • ${stackText} • ${bestHand}`
        : `${customCasinoNameFull} • ${stackText}`;
    }
    if (visual.gameId === 'blackjack' && visual.blackjackHud) {
      const bankText = formatCasinoChips(visual.blackjackHud.bankroll);
      return visual.blackjackHud.currentBet > 0 && visual.blackjackHud.phase !== 'betting'
        ? `${customCasinoNameFull} • ${bankText} • Bet ${formatCasinoChips(visual.blackjackHud.currentBet)}`
        : `${customCasinoNameFull} • ${bankText}`;
    }
    return normalizeCasinoCurrencyString(visual.humanHud?.summaryLabel ?? 'You');
  })();
  const compactHumanSummary = (() => {
    const isNarrowPhone =
      typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 480;
    const isCompactLandscape =
      typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 540;
    if ((isNarrowPhone || isCompactLandscape) && visual.gameId === 'poker_holdem' && visual.pokerHud) {
      return `${customCasinoNameShort} · ${formatCasinoChips(visual.pokerHud.humanStack)}`;
    }
    if ((isNarrowPhone || isCompactLandscape) && visual.gameId === 'blackjack' && visual.blackjackHud) {
      return `${customCasinoNameShort} · ${formatCasinoChips(visual.blackjackHud.bankroll)}`;
    }
    if (!isNarrowPhone && !isCompactLandscape) return rawHumanSummary;
    return rawHumanSummary
      .replace(/\s*[•·]\s*(\d+)\s*tricks?\b/gi, ' · $1t')
      .replace(/\s*[•·]\s*(\d+)\s*cards?\b/gi, ' · $1c')
      .replace(/\s*•\s*/g, ' · ');
  })();
  const heartsHandPenalty = resolveHeartsHumanHandPenaltyBreakdown(visual);
  const heartsHandPenaltyPts = heartsHandPenalty.pts;
  const humanSummaryHtml = (() => {
    const normalizedSummary =
      visual.gameId === 'hearts'
        ? compactHumanSummary.replace(/\(\+(?:1[3-9]|2[0-6])♥\)/g, (m) =>
            normalizeLegacyHeartsPenaltyTag(m),
          )
        : compactHumanSummary;
    const escaped = esc(normalizedSummary);
    if (visual.gameId === 'hearts' && HEARTS_PENALTY_TAG_REGEX.test(normalizedSummary)) {
      return escaped.replace(
        HEARTS_PENALTY_TAG_REGEX,
        (match) =>
          `<span class="human-ledger-pill__penalty ${match.includes('+') ? 'is-ruby' : 'is-bonus'}" data-testid="human-hearts-penalty">${match}</span>`,
      );
    }
    if (visual.gameId === 'hearts' && (heartsHandPenaltyPts !== 0 || heartsHandPenalty.hasQSpade)) {
      const tag = formatHeartsPenaltyTag(heartsHandPenaltyPts, heartsHandPenalty);
      const cls = heartsHandPenaltyPts > 0 || heartsHandPenalty.hasQSpade ? 'is-ruby' : 'is-bonus';
      const badge = `<span class="human-ledger-pill__penalty ${cls}" data-testid="human-hearts-penalty">${esc(tag)}</span>`;
      if (/\bpts\b/.test(escaped)) {
        return escaped.replace(/\bpts\b/, `pts ${badge}`);
      }
      return `${escaped} ${badge}`;
    }
    return escaped;
  })();
  const ginDeadwood = visual.humanHud?.ginDeadwood;
  const isPortraitPhoneLedger =
    typeof window !== 'undefined' &&
    window.innerWidth > 0 &&
    window.innerWidth < 760 &&
    window.innerHeight >= 540;
  const isCompactLandscapeLedger =
    typeof window !== 'undefined' &&
    window.innerWidth > 0 &&
    window.innerHeight > 0 &&
    window.innerHeight < 540 &&
    window.innerWidth > window.innerHeight;
  // [BUG-Q14-02] Use compact `You 0 · DW 5 ★` pill on BOTH Portrait AND Mobile Landscape (`844×390`, `915×412`, `998×448`)
  // so verbose `Deadwood: 5 pts • Knock Ready!` NEVER overflows its pill border or crashes into bottom-rail prompts!
  const isGinCompactPortraitLedger = Boolean(
    (isPortraitPhoneLedger || isCompactLandscapeLedger) && visual.gameId === 'gin_rummy' && ginDeadwood,
  );
  const portraitGinSummaryHtml = (() => {
    if (!isGinCompactPortraitLedger) return humanSummaryHtml;
    const humanSeatScore = visual.seats?.find((s) => s.isHuman)?.score;
    const parsedScoreMatch = rawHumanSummary.match(/(-?\d+)/);
    const scoreVal =
      typeof humanSeatScore === 'number' && Number.isFinite(humanSeatScore)
        ? humanSeatScore
        : parsedScoreMatch
          ? Number(parsedScoreMatch[1])
          : 0;
    const rawName = rawHumanSummary.split(/[•·]/)[0]?.trim() || 'You';
    const shortPlayer = firstWordName(compactName(rawName));
    return esc(`${shortPlayer} ${scoreVal}`);
  })();
  const ginDeadwoodDisplayLabel = (() => {
    if (!ginDeadwood) return '';
    if (!isGinCompactPortraitLedger) return ginDeadwood.badgeLabel;
    if (ginDeadwood.status === 'gin') return '· GIN 0 ★';
    if (ginDeadwood.status === 'knock_ready') return `· DW ${ginDeadwood.points} ★`;
    return `· DW ${ginDeadwood.points}`;
  })();
  const warBlitzRoundBadge = resolveWarBlitzRoundBadge(visual);
  const humanLedgerHtml = `
    <div class="human-ledger-pill ${hasTacticalChip ? 'has-tactical-chip' : ''} ${!hasVisibleBottomControls ? 'has-minimal-console' : ''} ${isGinCompactPortraitLedger ? 'is-compact-gin-portrait' : ''}" data-testid="human-ledger-pill" role="status" aria-label="Your Live Score"${isGinCompactPortraitLedger ? ' style="white-space:nowrap;flex-wrap:nowrap;"' : ''}>
      <span class="human-ledger-pill__score">${portraitGinSummaryHtml}${
        warBlitzRoundBadge
          ? `<span class="human-ledger-pill__blitz-round" data-testid="war-blitz-round-badge">${esc(warBlitzRoundBadge)}</span>`
          : ''
      }</span>
      ${
        ginDeadwood
          ? `<span class="human-ledger-pill__deadwood human-ledger-pill__deadwood--${ginDeadwood.status}" data-testid="gin-deadwood-badge">${esc(ginDeadwoodDisplayLabel)}</span>`
          : ''
      }
    </div>
  `;

  const hasResettableView = Boolean(
    state.hasCustomCameraOrbit || state.cameraFocusState?.manualFocusSeat,
  );
  const camMode = state.cameraMode ?? 'eye_level';
  const camViewMode =
    camMode === 'head_turn_pov'
      ? resolveCameraViewMode(camMode, state.cameraIntensity ?? 'balanced', tableCamActive)
      : resolveBroadcastCameraViewMode(
          camMode,
          state.cameraIntensity ?? 'balanced',
          tableCamActive,
        );
  // 4 Camera Modes: TV Broadcast ('Broadcast'/'TV') | Head-Turn POV ('Head-Turn POV'/'POV') | Classic Seated ('Classic'/'Classic') | Overhead ('Overhead'/'Top')
  // [BUG-RM1-04C] Keep compact reset glyph `'↺'` inside the sculpted cornice wing well (`0px` seam split!)
  const camShortLabel = hasResettableView
    ? 'Reset View'
    : camViewMode === 'overhead'
      ? 'Overhead'
      : camViewMode === 'head_turn_pov'
        ? 'Head-Turn POV'
        : camViewMode === 'classic_seated'
          ? 'Classic'
          : 'Broadcast';
  const camTinyLabel = hasResettableView
    ? '↺'
    : camViewMode === 'overhead'
      ? 'Top'
      : camViewMode === 'head_turn_pov'
        ? 'POV'
        : camViewMode === 'classic_seated'
          ? 'Classic'
          : 'TV';
  const cameraSwitchHtml = `
    <button
      type="button"
      class="camera-view-btn"
      data-testid="camera-view-btn"
      data-custom-orbit="${hasResettableView ? '1' : '0'}"
      data-camera-view-mode="${camViewMode}"
      aria-label="Camera View (${camShortLabel})"
      title="Switch Camera (TV Broadcast / Head-Turn POV / Classic Seated / Overhead) or drag room to orbit"
    >
      <span class="camera-view-btn__plate">
        <svg class="camera-view-btn__icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <rect x="2.5" y="6" width="14" height="12" rx="2.6" />
          <path d="M17.5 10.2 22 7.5v9l-4.5-2.7Z" />
        </svg>
        <span class="camera-view-btn__label camera-view-btn__label--full">${esc(camShortLabel)}</span>
        <span class="camera-view-btn__label camera-view-btn__label--compact">${esc(camTinyLabel)}</span>
      </span>
    </button>
  `;

  const prevPopoverEl = uiRoot.querySelector<HTMLElement>('.parlor-popover');
  const prevPopoverTestId = prevPopoverEl?.dataset.testid ?? null;
  const prevPopoverScrollTop =
    prevPopoverEl?.querySelector<HTMLElement>('.parlor-popover__scroll')?.scrollTop ?? 0;

  // [Stage 4 Anti-Slop Declutter] 100% remove floating `[💬]` Quick-Chat button & Quick-Reactions drawer from live gameplay!
  // Exported helper functions (`closeQuickReactionDrawerDom`, `resetQuickReactionDrawerState`, `isQuickReactionDrawerOpen`)
  // remain clean no-ops so `main.ts` compiles cleanly with zero dangling callers.
  quickReactionDrawerOpen = false;
  quickReactionActiveCategory = null;
  const quickReactToggleHtml = '';
  const quickReactDrawerHtml = '';

  const trackerBadgeCount = (() => {
    const tr = visual.tableTracker;
    if (!tr) return 0;
    if (visual.gameId === 'hearts') {
      return heartsCardsOutCount;
    }
    if (visual.gameId === 'classic_war') {
      return 0;
    }
    if (tr.seatGroups && tr.seatGroups.length > 0) {
      return tr.seatGroups.reduce((acc, g) => acc + g.sets.length, 0);
    }
    const m = tr.buttonLabel.match(/(\d[\d,]*)/);
    return m ? Number(m[1].replace(/,/g, '')) : 0;
  })();
  // Matches CardInstancedPool Portrait 2-tier threshold (>= 8 cards) so 7-card 1-tier hands never push whisper into table stacks!
  const handTiers = visual.humanHand.length >= 8 ? '2' : '1';
  const corniceFallbackTitle = (() => {
    const suitSymMap: Record<string, string> = {
      spades: '♠',
      hearts: '♥',
      diamonds: '♦',
      clubs: '♣',
    };
    switch (visual.gameId) {
      case 'classic_war': {
        const humanCardCnt = (() => {
          const m = (visual.humanHud?.summaryLabel ?? '').match(/(\d+)\s*(?:cards?|c)\b/i);
          return m ? Number(m[1]) : visual.humanHand.length;
        })();
        const oppCardCnt = visual.rivals.reduce((acc, r) => {
          const m = (r.secondaryLabel ?? '').match(/(\d+)\s*(?:cards?|c)\b/i);
          return acc + (m ? Number(m[1]) : Math.max(0, r.handCount));
        }, 0);
        const rnd = warBlitzRoundBadge ? `${warBlitzRoundBadge} · ` : '';
        if (visual.phase === 'match_over') return `WAR · FINAL · ${humanCardCnt}–${oppCardCnt}`;
        return `WAR · ${rnd}${humanCardCnt}–${oppCardCnt}`;
      }
      case 'gin_rummy': {
        const stockCnt = visual.pond.count ?? 0;
        const dw = ginDeadwood ? ` · DW ${ginDeadwood.points}` : '';
        return `GIN · STOCK ${stockCnt}${dw}`;
      }
      case 'old_maid': {
        const pairCnt = trackerBadgeCount > 0 ? trackerBadgeCount : 0;
        return `OLD MAID · ${pairCnt} ${pairCnt === 1 ? 'PAIR' : 'PAIRS'}`;
      }
      case 'hearts': {
        const broken =
          Boolean(visual.heartsJustBroken) ||
          /hearts?\s+broken/i.test(visual.tableTracker?.sheetSubtitle ?? '');
        return broken ? 'HEARTS · ♥ BROKEN' : 'HEARTS · NO HEARTS';
      }
      case 'crazy_eights': {
        const wildSym = visual.activeWildSuit ? suitSymMap[visual.activeWildSuit] ?? '' : '';
        const subtitleSym = visual.tableTracker?.sheetSubtitle?.match(/([♠♥♦♣])/)?.[1] ?? '';
        const sym = wildSym || subtitleSym;
        return sym ? `CRAZY 8s · SUIT ${sym}` : 'CRAZY EIGHTS';
      }
      case 'go_fish':
        return `GO FISH · OCEAN ${visual.pond.count ?? 0}`;
      case 'blackjack':
        return visual.blackjackHud
          ? `BLACKJACK · BET ${formatCasinoChips(visual.blackjackHud.currentBet)}`
          : 'BLACKJACK';
      case 'poker_holdem':
        return visual.pokerHud
          ? `${visual.pokerHud.blindsLabel} · POT ${formatCasinoChips(visual.pokerHud.potSize)}`
          : "TEXAS HOLD'EM";
      default:
        return 'THE CLASSICS';
    }
  })();
  // Superstar Pillar 3: Gleaming Chamfered Corner `🔥 1.5× / 2× / 3× STREAK` Medallion (Plates 18v2 & 21)
  const activeHotStreakMult = (() => {
    const outcomeMult = (
      visual.handOutcome as (typeof visual.handOutcome & { hotStreakMultiplier?: number }) | undefined
    )?.hotStreakMultiplier;
    if (typeof outcomeMult === 'number' && outcomeMult > 1) return outcomeMult;
    const visMult = (visual as unknown as { hotStreakMultiplier?: number }).hotStreakMultiplier;
    if (typeof visMult === 'number' && visMult > 1) return visMult;
    try {
      const loaded = loadSaveState() as unknown as {
        career?: { hotStreakMultiplier?: number };
        clubCareer?: { hotStreakMultiplier?: number };
      };
      const saveMult = loaded?.career?.hotStreakMultiplier ?? loaded?.clubCareer?.hotStreakMultiplier;
      if (typeof saveMult === 'number' && saveMult > 1) {
        return saveMult;
      }
    } catch {
      // Non-fatal in minimal test environments
    }
    return 1;
  })();
  const hotStreakCornerHtml =
    activeHotStreakMult > 1 && !showdownActive && activePopover === null && !effectiveMusicPopoverOpen
      ? `<div class="table-hot-streak-badge" data-testid="table-hot-streak-badge" data-streak-mult="${activeHotStreakMult}" role="status" aria-label="${activeHotStreakMult}x Hot Streak Active"><span class="table-hot-streak-badge__flame" aria-hidden="true"><svg class="streak-flame-svg" viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M8.7 1.3c.2 2.2-1.4 3.5-2.3 4.8-.9 1.2-1.2 2.5-.6 3.7.4.8 1.2 1.3 2.1 1.3 1.4 0 2.3-1.1 2.1-2.5-.1-.7-.5-1.3-.9-1.8 1.5.5 2.9 1.9 2.9 4.1 0 2.3-1.9 4.1-4.3 4.1S3.4 13.2 3.4 10.6c0-2.5 1.8-4.7 3.3-6.5.9-1.1 1.6-2 2-2.8Z"/></svg></span><span>${activeHotStreakMult}× STREAK</span></div>`
      : '';

  // Superstar Pillar 4: Silent 1-Tap Physical Table-Emote Strip (`Tap Felt / Tip Hat / Bluff Stare / Chip Riffle` — Plate 21)
  const emoteCooldownActive = Date.now() < tableEmoteCooldownUntil;
  const tableEmoteStripHtml =
    tableEmoteStripOpen && !showdownActive && activePopover === null && !effectiveMusicPopoverOpen
      ? `
        <div class="table-emote-strip ${emoteCooldownActive ? 'is-cooldown' : ''}" data-testid="table-emote-strip" role="toolbar" aria-label="Physical Table Actions">
          <button type="button" class="table-emote-btn" data-table-emote="tap_felt" data-testid="table-emote-btn-tap_felt" aria-label="Tap Felt" title="Tap Felt" ${emoteCooldownActive ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-2.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V13a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.5-2.8L5 13.5a1.5 1.5 0 0 1 2.4-1.7L8 13Z"/><path d="M5 21h14" stroke-dasharray="2 2"/></svg>
          </button>
          <button type="button" class="table-emote-btn" data-table-emote="tip_hat" data-testid="table-emote-btn-tip_hat" aria-label="Tip Hat" title="Tip Hat" ${emoteCooldownActive ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15.5c3.5 1.4 14.5 1.4 18 0"/><path d="M6.5 15.2 8.2 8.2c.4-1.4 1.6-2.2 3-1.8l.8.3.8-.3c1.4-.4 2.6.4 3 1.8l1.7 7"/><path d="M7.4 12.6c2.6.8 6.6.8 9.2 0"/></svg>
          </button>
          <button type="button" class="table-emote-btn" data-table-emote="bluff_stare" data-testid="table-emote-btn-bluff_stare" aria-label="Bluff Stare" title="Bluff Stare" ${emoteCooldownActive ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5c2.2-1.8 4.8-1.8 7 0-2.2 1.6-4.8 1.6-7 0Z"/><path d="M14 10.5c2.2-1.8 4.8-1.8 7 0-2.2 1.6-4.8 1.6-7 0Z"/><path d="M3 8.2 10 9.4M21 8.2 14 9.4"/><circle cx="6.5" cy="10.5" r="1.1" fill="currentColor"/><circle cx="17.5" cy="10.5" r="1.1" fill="currentColor"/></svg>
          </button>
          <button type="button" class="table-emote-btn" data-table-emote="chip_riffle" data-testid="table-emote-btn-chip_riffle" aria-label="Chip Riffle" title="Chip Riffle" ${emoteCooldownActive ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="7" height="3.2" rx="1"/><rect x="4" y="10.4" width="7" height="3.2" rx="1"/><rect x="4" y="14.8" width="7" height="3.2" rx="1"/><rect x="13" y="8" width="7" height="3.2" rx="1"/><rect x="13" y="12.4" width="7" height="3.2" rx="1"/><rect x="13" y="16.8" width="7" height="3.2" rx="1"/></svg>
          </button>
        </div>
      `
      : '';

  const corniceLiveMeta = (() => {
    const humanWarCnt = (() => {
      const m = (visual.humanHud?.summaryLabel ?? '').match(/(\d+)\s*(?:cards?|c)\b/i);
      return m ? Number(m[1]) : visual.humanHand.length;
    })();
    const oppWarCnt = visual.rivals.reduce((acc, r) => {
      const m = (r.secondaryLabel ?? '').match(/(\d+)\s*(?:cards?|c)\b/i);
      return acc + (m ? Number(m[1]) : Math.max(0, r.handCount));
    }, 0);
    const totalWarCards = Math.max(1, humanWarCnt + oppWarCnt);
    const warHeroSharePct = Math.max(4, Math.min(96, Math.round((humanWarCnt / totalWarCards) * 100)));
    const heartsBrokenNow =
      visual.gameId === 'hearts' &&
      (Boolean(visual.heartsJustBroken) || /hearts?\s+broken/i.test(visual.tableTracker?.sheetSubtitle ?? ''));
    const crazySuitNow =
      visual.gameId === 'crazy_eights'
        ? visual.activeWildSuit ??
          (() => {
            const sym = visual.tableTracker?.sheetSubtitle?.match(/([♠♥♦♣])/)?.[1];
            return sym === '♥' ? 'hearts' : sym === '♦' ? 'diamonds' : sym === '♣' ? 'clubs' : sym === '♠' ? 'spades' : '';
          })()
        : '';
    const pokerAllInNow =
      visual.gameId === 'poker_holdem' &&
      Boolean(
        visual.northStarTelemetry?.pokerAllInSplit?.active ||
          visual.rivals.some((r) => r.isAllIn) ||
          /all[- ]?in/i.test(visual.pokerHud?.streetLabel ?? ''),
      );
    const oldMaidFinalTwo =
      visual.gameId === 'old_maid' &&
      visual.humanHand.length + visual.rivals.reduce((s, r) => s + r.handCount, 0) <= 3;
    const tvDir = (
      visual as unknown as {
        tvBroadcastDirector?: {
          channel?: { code?: string; title?: string; accent?: string };
          televisedStyle?: string;
          momentum?: {
            tension01?: number;
            heroTerritoryPct?: number;
            heartsBroken?: boolean;
            crazyActiveSuit?: string;
            heroStreakCount?: number;
          };
        };
      }
    ).tvBroadcastDirector;
    const rawTelemetryStyle = (
      visual.northStarTelemetry as
        | { televisedStyle?: string; tvBroadcastDirector?: { style?: string } }
        | null
        | undefined
    );
    const momentumTerritoryPct =
      typeof tvDir?.momentum?.heroTerritoryPct === 'number' && Number.isFinite(tvDir.momentum.heroTerritoryPct)
        ? Math.max(4, Math.min(96, Math.round(tvDir.momentum.heroTerritoryPct)))
        : warHeroSharePct;
    const heartsBrokenResolved = heartsBrokenNow || Boolean(tvDir?.momentum?.heartsBroken);
    const crazySuitResolved = crazySuitNow || tvDir?.momentum?.crazyActiveSuit || '';
    const tensionHigh = (tvDir?.momentum?.tension01 ?? 0) >= 0.68;
    const activeBroadcastStyle = resolveActiveBroadcastStyle(
      getBroadcastStylePref(),
      visual.gameId,
      tvDir?.televisedStyle ?? rawTelemetryStyle?.televisedStyle ?? null,
    );
    const tvStyle = rawTelemetryStyle?.tvBroadcastDirector?.style ?? 'sports_network_live';
    if (typeof document !== 'undefined') {
      document.body.dataset.broadcastStyle = activeBroadcastStyle;
    }
    const networkBugMap: Record<string, string> = {
      poker_holdem: 'WSOP',
      blackjack: 'BJ21',
      classic_war: 'CLASH',
      hearts: 'HTV',
      go_fish: 'GFTV',
      old_maid: 'OMTV',
      gin_rummy: 'GRN',
      crazy_eights: 'C8TV',
    };
    const rawNetworkBug = tvDir?.channel?.code || networkBugMap[visual.gameId] || 'LIVE';
    const networkBug = rawNetworkBug.replace(/\bWSOC\b/gi, 'WSOP');
    const ginProgressPct = ginDeadwood
      ? Math.max(8, Math.min(100, Math.round(((40 - Math.min(40, ginDeadwood.points)) / 40) * 100)))
      : 0;
    const showTerritoryBar =
      visual.gameId === 'classic_war' ||
      (visual.gameId === 'go_fish' && typeof tvDir?.momentum?.heroTerritoryPct === 'number');
    const meterHtml = showTerritoryBar
      ? `<div class="parlor-top-cornice__meter war-territory-bar" data-testid="war-territory-meter" aria-hidden="true"><span class="war-territory-bar__hero" style="width:${momentumTerritoryPct}%;"></span><span class="war-territory-bar__clash-pip" style="left:${momentumTerritoryPct}%;"></span></div>`
      : visual.gameId === 'gin_rummy' && ginDeadwood
        ? `<div class="parlor-top-cornice__meter gin-dw-bar gin-dw-bar--${ginDeadwood.status}" data-testid="gin-deadwood-meter" aria-hidden="true"><span class="gin-dw-bar__fill" style="width:${ginProgressPct}%;"></span></div>`
        : `<div class="parlor-top-cornice__meter parlor-top-cornice__meter--accent ${tensionHigh ? 'is-high-tension' : ''}" aria-hidden="true"></div>`;
    const resolvedCamViewForTag = resolveBroadcastCameraViewMode(
      state.cameraMode,
      state.cameraIntensity ?? 'cinema',
    );
    const isTvNetTagAllowed = Boolean(
      state.useBroadcastHud &&
        state.cameraIntensity !== 'steady' &&
        resolvedCamViewForTag !== 'classic_seated' &&
        resolvedCamViewForTag !== 'head_turn_pov',
    );
    const liveTagHtml = isTvNetTagAllowed
      ? `<span class="parlor-top-cornice__net-tag" data-testid="cornice-network-tag"><i class="parlor-top-cornice__tally" aria-hidden="true"></i>${esc(networkBug)}</span>`
      : '';
    // Deduplicate redundant game-name prefix when the Broadcast network tag is live (e.g. `[● GRN] STOCK 31 · DW 46`, NEVER `[● GIN] GIN · STOCK 31`)
    const cleanCorniceTitle = isTvNetTagAllowed
      ? corniceFallbackTitle.replace(/^(?:GIN|WAR|OLD MAID|HEARTS|CRAZY 8s|GO FISH|BLACKJACK)\s*·\s*/i, '')
      : corniceFallbackTitle;
    return {
      heartsBrokenNow: heartsBrokenResolved,
      crazySuitNow: crazySuitResolved,
      pokerAllInNow,
      oldMaidFinalTwo,
      tvStyle,
      activeBroadcastStyle,
      meterHtml,
      liveTagHtml,
      cleanCorniceTitle,
    };
  })();

  // Stage 6 LAW 2 — Unmistakable Interactive Go Fish Human Reply Stage (`GUS ASKS YOU: GOT ANY 7s?` + giant 20–22px CTA)
  const goFishHumanReplyStageHtml = (() => {
    if (
      visual.gameId !== 'go_fish' ||
      !visual.pendingGoFishReply ||
      showdownActive ||
      activePopover !== null
    ) {
      return '';
    }
    const rep = visual.pendingGoFishReply as typeof visual.pendingGoFishReply & {
      matchingCardLabels?: string[];
      hasMatch?: boolean;
    };
    const askerUpper = compactName(rep.askerName).toUpperCase();
    const rankShort = getRankShortLabel(rep.rank);
    const rankPlural = getRankPluralLabel(rep.rank);
    const rankSingular = getRankLabel(rep.rank);
    const hasMatch = typeof rep.hasMatch === 'boolean' ? rep.hasMatch : rep.matchingCount > 0;
    const cardLabels = Array.isArray(rep.matchingCardLabels) ? rep.matchingCardLabels.filter(Boolean) : [];
    const ctaText = hasMatch
      ? cardLabels.length > 0
        ? `Hand Over ${cardLabels.join(' ')} ▸`
        : `Hand Over ${formatEnglishSmallCount(rep.matchingCount)} ${rep.matchingCount === 1 ? rankSingular : rankPlural} ▸`
      : 'Say “Go Fish!” ▸';
    const subCopyHtml = hasMatch
      ? cardLabels.length > 0
        ? `<div class="gf-reply-stage__cards" aria-hidden="true">${cardLabels.map((lbl) => renderInlineCardTokensHtml(esc(lbl))).join('')}</div>`
        : `<div class="gf-reply-stage__sub">You hold ${rep.matchingCount} matching ${rep.matchingCount === 1 ? rankSingular : rankPlural}</div>`
      : `<div class="gf-reply-stage__sub">You have no ${esc(rankPlural)} — send ${esc(compactName(rep.askerName))} to the Pond!</div>`;
    const headlineRankChip =
      rep.rank >= 11 ? rankPlural.toUpperCase() : `${rankShort}s`;
    return `
      <div class="gf-reply-stage ${hasMatch ? 'is-give' : 'is-gofish'}" data-testid="gofish-human-reply-stage" role="dialog" aria-label="${esc(askerUpper)} asks you for ${esc(rankPlural)}">
        <div class="gf-reply-stage__eyebrow">
          <span>${esc(askerUpper)} ASKS YOU</span>
          ${rep.callHook ? '<span class="gf-reply-stage__hook">HOOK ×2</span>' : ''}
        </div>
        <div class="gf-reply-stage__headline">GOT ANY <span class="gf-reply-stage__rank-chip">${esc(headlineRankChip)}</span>?</div>
        ${subCopyHtml}
        <button type="button" class="gf-reply-stage__cta ${hasMatch ? 'is-give' : 'is-gofish'}" data-gofish-reply-cta="1" data-testid="gofish-reply-cta">
          ${renderInlineCardTokensHtml(esc(ctaText))}
        </button>
      </div>
    `;
  })();

  // Stage 6 LAW 5 — Giant Unmistakable Crazy Eights Active Suit Medallion (`SPADES / HEARTS / DIAMONDS / CLUBS`)
  const crazyActiveSuitMedallionHtml = (() => {
    if (
      visual.gameId !== 'crazy_eights' ||
      visual.phase !== 'playing' ||
      showdownActive ||
      activePopover !== null ||
      showWildPetals
    ) {
      return '';
    }
    const suitKey = (corniceLiveMeta.crazySuitNow || '').toLowerCase();
    const suitMeta: Record<string, { sym: string; label: string; cls: string }> = {
      spades: { sym: '♠', label: 'SPADES', cls: 'is-spades' },
      hearts: { sym: '♥', label: 'HEARTS', cls: 'is-hearts' },
      diamonds: { sym: '♦', label: 'DIAMONDS', cls: 'is-diamonds' },
      clubs: { sym: '♣', label: 'CLUBS', cls: 'is-clubs' },
    };
    const meta = suitMeta[suitKey];
    if (!meta) return '';
    const isWild = Boolean(visual.crazyEightsWildDeclared);
    return `
      <div class="crazy-suit-medallion ${meta.cls} ${isWild ? 'is-wild' : ''}" data-testid="crazy-active-suit-medallion" data-suit="${esc(suitKey)}" role="status" aria-label="Active Suit ${meta.label}">
        <span class="crazy-suit-medallion__glyph" aria-hidden="true">${meta.sym}</span>
        <span class="crazy-suit-medallion__meta">
          <span class="crazy-suit-medallion__kicker">${isWild ? 'WILD 8 SUIT' : 'MATCH SUIT'}</span>
          <span class="crazy-suit-medallion__name">${meta.label}</span>
        </span>
      </div>
    `;
  })();

  // Stage 6 LAW 5 — Instant Visual Clarity Floating Felt Event Pops (`+1 BOOK!`, `PAIR OF 9s!`, `Q♠ +13!`, `WILD SUIT: ♠`, `YOU WIN +$100!`)
  const tableEventPopHtml = (() => {
    if (showdownActive || activePopover !== null) return '';
    const explicitPop = (
      visual as unknown as {
        tableEventPop?: {
          seq?: number;
          label?: string;
          tone?: 'gold' | 'emerald' | 'crimson' | 'cobalt';
          cards?: Card[];
        } | null;
      }
    ).tableEventPop;
    let label = '';
    let subLabel = '';
    let tone: 'gold' | 'emerald' | 'crimson' | 'cobalt' = 'gold';
    let popSeq = 0;

    if (explicitPop && explicitPop.label && explicitPop.label.trim()) {
      label = explicitPop.label.trim();
      tone = explicitPop.tone ?? 'gold';
      popSeq = explicitPop.seq ?? 1;
      if (explicitPop.cards && explicitPop.cards.length > 0) {
        subLabel = explicitPop.cards.slice(0, 4).map((c) => formatCardBadge(c)).join(' ');
      }
    } else if (visual.microVictoryBeat) {
      const mv = visual.microVictoryBeat;
      popSeq = mv.id.length;
      const formatEventRankPlural = (rk: Rank): string =>
        rk >= 11 ? getRankPluralLabel(rk).toUpperCase() : `${getRankShortLabel(rk)}s`;
      if (mv.kind === 'go_fish_book') {
        label = `+1 BOOK!`;
        subLabel = `FOUR ${formatEventRankPlural(mv.rank)}`;
        tone = 'gold';
      } else if (mv.kind === 'old_maid_pair') {
        label = mv.pairRank ? `PAIR OF ${formatEventRankPlural(mv.pairRank)}!` : 'PAIR DROPPED!';
        subLabel = mv.cards?.slice(0, 2).map((c) => formatCardBadge(c)).join(' ') ?? '';
        tone = 'emerald';
      } else if (mv.kind === 'hearts_qspade') {
        label = 'Q♠ +13!';
        subLabel = 'THE BLACK LADY';
        tone = 'crimson';
      } else if (mv.kind === 'hearts_broken') {
        label = '♥ HEARTS BROKEN!';
        tone = 'crimson';
      } else if (mv.kind === 'wild_eight_slam') {
        const sMap: Record<Suit, string> = { spades: '♠ SPADES', hearts: '♥ HEARTS', diamonds: '♦ DIAMONDS', clubs: '♣ CLUBS' };
        label = `WILD SUIT: ${sMap[mv.declaredSuit]}`;
        tone = 'cobalt';
      } else if (mv.kind === 'gin_meld_formed') {
        label = mv.meldKind === 'run' ? 'RUN LOCKED!' : 'SET LOCKED!';
        subLabel = mv.cards?.slice(0, 4).map((c) => formatCardBadge(c)).join(' ') ?? '';
        tone = 'emerald';
      } else if (mv.kind === 'war_royal_clash' || mv.kind === 'war_near_miss') {
        label = mv.kind === 'war_royal_clash' ? 'ROYAL CLASH!' : 'CLOSE WIN!';
        tone = 'gold';
      }
    } else if (visual.heartsJustBroken) {
      label = '♥ HEARTS BROKEN!';
      tone = 'crimson';
      popSeq = 1;
    }

    if (!label) return '';
    return `
      <div class="table-event-pop table-event-pop--${tone}" data-testid="table-event-pop" data-event-tone="${tone}" data-event-seq="${popSeq}" role="status" aria-live="polite">
        <span class="table-event-pop__main">${renderInlineCardTokensHtml(esc(label))}</span>
        ${subLabel ? `<span class="table-event-pop__sub">${renderInlineCardTokensHtml(esc(subLabel))}</span>` : ''}
      </div>
    `;
  })();

  uiRoot.innerHTML = `
    <div class="parlor-table-chrome ${showdownActive ? 'is-showdown-active' : ''} ${tableCamActive ? 'is-table-cam-active' : ''} ${hideHandForTableCam ? 'is-hand-hidden-table-cam' : ''}" data-handed="${handedness}" data-four-color="${state.fourColorSuits ? '1' : '0'}" data-human-turn="${visual.isHumanTurn ? '1' : '0'}" data-game="${visual.gameId}" data-broadcast-style="${esc(corniceLiveMeta.activeBroadcastStyle)}" data-tv-style="${esc(corniceLiveMeta.tvStyle)}" data-hearts-broken="${corniceLiveMeta.heartsBrokenNow ? '1' : '0'}" data-active-suit="${esc(corniceLiveMeta.crazySuitNow)}" data-poker-allin="${corniceLiveMeta.pokerAllInNow ? '1' : '0'}" data-oldmaid-final="${corniceLiveMeta.oldMaidFinalTwo ? '1' : '0'}" data-gin-status="${esc(ginDeadwood?.status ?? '')}" data-hand-tiers="${handTiers}" data-face-down-war="${isFaceDownWarHand ? '1' : '0'}" data-war-interactive="${isInteractiveWarStepAction ? '1' : '0'}" data-has-north="${hasNorthRival ? '1' : '0'}"${isBrightVenue ? ` style="${brightVenueScrimVar}"` : ''}>
      <div class="parlor-top-cornice" data-testid="parlor-top-cornice" aria-hidden="true">
        <span class="parlor-top-cornice__wing parlor-top-cornice__wing--left"></span>
        <span class="parlor-top-cornice__bridge">${corniceLiveMeta.liveTagHtml}<span class="parlor-top-cornice__title">${esc(corniceLiveMeta.cleanCorniceTitle)}</span></span>
        <span class="parlor-top-cornice__wing parlor-top-cornice__wing--right"></span>
        ${corniceLiveMeta.meterHtml}
      </div>
      ${hotStreakCornerHtml}
      ${crazyActiveSuitMedallionHtml}
      ${tableEventPopHtml}
      ${goFishHumanReplyStageHtml}
      ${tableEmoteStripHtml}
      <button
        type="button"
        class="brass-pin brass-pin--top-left"
        data-testid="pin-home"
        aria-label="Return to Start Screen"
        title="Start Screen"
      >
        <span class="brass-pin__coin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
            <path d="M12 2.8 2.4 11h2.7v9.4a1 1 0 0 0 1 1h4.1v-6.2h3.6v6.2h4.1a1 1 0 0 0 1-1V11h2.7L12 2.8Z" />
          </svg>
        </span>
      </button>

      ${humanLedgerHtml}

      ${cameraSwitchHtml}

      <button
        type="button"
        class="brass-pin brass-pin--top-right"
        data-testid="pin-folio"
        aria-label="Settings & Menu"
        title="Settings & Menu"
      >
        <span class="brass-pin__coin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
            <path fill-rule="evenodd" clip-rule="evenodd" d="M10.4 2.2h3.2l.55 2.45a7.7 7.7 0 0 1 1.85.77l2.13-1.34 2.26 2.26-1.34 2.13c.33.58.59 1.2.77 1.85l2.45.55v3.2l-2.45.55a7.7 7.7 0 0 1-.77 1.85l1.34 2.13-2.26 2.26-2.13-1.34a7.7 7.7 0 0 1-1.85.77l-.55 2.45h-3.2l-.55-2.45a7.7 7.7 0 0 1-1.85-.77l-2.13 1.34-2.26-2.26 1.34-2.13a7.7 7.7 0 0 1-.77-1.85l-2.45-.55v-3.2l2.45-.55c.18-.65.44-1.27.77-1.85L3.61 6.34l2.26-2.26 2.13 1.34c.58-.33 1.2-.59 1.85-.77l.55-2.45ZM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" />
          </svg>
        </span>
      </button>

      ${visual.rivals.map(renderSeatMedallion).join('')}

      ${edgeSeatCuesHtml}

      ${pokerWingRailsHtml}

      ${dialogueStageHtml}

      ${wildPetalsHtml}

      ${spotlightHtml}

      ${bjDealerTotalBadgeHtml}

      ${(() => {
        // [North Star Go Fish Classic 1-Tap Thumb Rival Target Switcher Strip + Non-Blocking ~1.1s Ask Ribbon]
        if (visual.gameId !== 'go_fish' || showdownActive || activePopover !== null) return '';
        const gfMonitor = visual.northStarTelemetry?.goFishMonitor;
        const askBeat = gfMonitor?.activeAskBeat;
        const hasLiveBcWaveform = Boolean(
          typeof document !== 'undefined' &&
            document.querySelector(
              '.bc-waveform-banner:not([hidden]), [data-testid="bc-gofish-waveform"]:not([hidden])',
            ),
        );
        const askRibbonHtml =
          askBeat && !hasLiveBcWaveform
            ? (() => {
                const rk = getRankShortLabel(askBeat.rank);
                const askerShort =
                  askBeat.askerId === 'human'
                    ? 'YOU'
                    : firstWordName(askBeat.askerName).toUpperCase();
                const targetShort =
                  askBeat.targetId === 'human'
                    ? 'YOU'
                    : firstWordName(askBeat.targetName).toUpperCase();
                const resLabel =
                  askBeat.outcome === 'gave_cards'
                    ? `GAVE ${askBeat.count}× ${rk}`
                    : askBeat.outcome === 'go_fish'
                      ? 'GO FISH!'
                      : 'ASKING';
                const toneCls =
                  askBeat.outcome === 'gave_cards'
                    ? 'is-hit'
                    : askBeat.outcome === 'go_fish'
                      ? 'is-miss'
                      : 'is-pending';
                return `
                  <div class="gofish-ask-ribbon ${toneCls}" data-testid="gofish-ask-ribbon" data-ask-seq="${askBeat.seq}" role="status" aria-live="polite">
                    <span class="gofish-ask-ribbon__wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
                    <span class="gofish-ask-ribbon__route">${esc(askerShort)} → ${esc(targetShort)}: <strong>${esc(rk)}s</strong></span>
                    <span class="gofish-ask-ribbon__sep" aria-hidden="true">·</span>
                    <span class="gofish-ask-ribbon__result">${esc(resLabel)}</span>
                  </div>
                `;
              })()
            : '';
        const targetableRivals = visual.rivals.filter((r) => !isRivalSeatDeparted(visual, r) && r.isTargetable);
        // [BUG-Q12-02 & Stage 7.5 P0 Go Fish Unselectable Rivals Fix]:
        // ONLY suppress `.gofish-target-strip` when Broadcast TV Dual Monitors are ACTUALLY mounted
        // in `interactive_target` mode with live clickable `[data-action="dual-monitor-ask"]` buttons!
        // NEVER hide `.gofish-target-strip` when `studio_strip` (non-interactive!) is mounted!
        const hasInteractiveGoFishMonitorsDom =
          typeof document !== 'undefined' &&
          document.querySelectorAll(
            '[data-testid="bc-dual-monitors"]:not([hidden]):not(.bc-dual-monitors--studio-strip) .bc-dual-monitor [data-action="dual-monitor-ask"]:not([disabled])',
          ).length >= 2;
        const hasBcLayerDom =
          typeof document !== 'undefined' &&
          Boolean(document.querySelector('[data-testid="bc-layer"], .bc-layer'));
        const isBroadcastDualMonitorsActive = Boolean(
          state.useBroadcastHud &&
            state.cameraIntensity !== 'steady' &&
            state.cameraMode !== 'topdown' &&
            !state.tableCamActive &&
            (hasInteractiveGoFishMonitorsDom
              ? true
              : hasBcLayerDom
                ? false
                : gfMonitor
                  ? Boolean(gfMonitor.active && gfMonitor.mode === 'dual_target_select')
                  : false),
        );
        const showClassicTargetStrip =
          visual.phase === 'playing' &&
          visual.isHumanTurn &&
          !visual.pond.isClickable &&
          targetableRivals.length > 1 &&
          !isBroadcastDualMonitorsActive;
        const targetStripHtml = showClassicTargetStrip
          ? `
            <div class="gofish-target-strip" data-testid="gofish-target-strip" role="group" aria-label="Choose Rival to Ask">
              ${targetableRivals
                .map((r) => {
                  const avatar = resolveMascotAvatarImgSrc(r.mascotId, r.name);
                  const askedRk = r.lastAskedRank ?? r.lastSoughtRanks?.[0];
                  const activeCls = r.isSelectedTarget ? 'is-selected' : '';
                  return `
                    <button
                      type="button"
                      class="gofish-target-chip ${activeCls}"
                      data-rival-seat="${esc(r.playerId)}"
                      data-testid="gofish-target-chip-${esc(r.playerId)}"
                      aria-pressed="${r.isSelectedTarget ? 'true' : 'false'}"
                      aria-label="Ask ${esc(firstWordName(r.name))}, ${r.handCount} cards${askedRk ? `, recently asked for ${getRankShortLabel(askedRk)}s` : ''}"
                    >
                      <img class="gofish-target-chip__avatar" src="${esc(avatar.src)}" data-offline-fallback="${esc(avatar.fallback)}" alt="" aria-hidden="true" />
                      <span class="gofish-target-chip__copy">
                        <span class="gofish-target-chip__name">${esc(firstWordName(r.name))}</span>
                        <span class="gofish-target-chip__meta">${r.handCount}c${askedRk ? ` · <em>Asked ${esc(getRankShortLabel(askedRk))}</em>` : ''}</span>
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          `
          : '';
        return `${askRibbonHtml}${targetStripHtml}`;
      })()}

      <div class="table-above-hand-stack">
        ${whisperHtml}
      </div>

      ${casinoDockHtml}

      ${popoverHtml}

      <footer
        class="parlor-thumb-console ${handedness === 'left' ? 'is-left-handed' : ''} ${showPrimaryCta ? '' : 'has-no-primary-cta'} ${hasVisibleBottomControls ? '' : 'is-console-empty'}"
        aria-label="Table Action Console"
        data-testid="parlor-thumb-console"
        ${handedness === 'left' ? 'style="flex-direction:row-reverse;"' : ''}
      >
        <div class="parlor-thumb-console__tools"${handedness === 'left' ? ` style="flex-direction:row-reverse;margin-right:0;margin-left:${showPrimaryCta ? '8px' : '0'};"` : ''}>
          ${
            showSortBtn
              ? `<button
                  type="button"
                  class="console-tool-btn console-tool-btn--bottom"
                  data-console-sort="1"
                  data-testid="console-sort"
                  aria-label="Sort Hand (Current: ${sortLabel})"
                  title="${esc(sortCycleTitle)}"
                >
                  <span class="console-tool-btn__plate">
                    <span class="console-tool-btn__short">Sort • ${sortLabel}</span>
                    <span class="console-tool-btn__full">Sort • ${sortLabel}</span>
                  </span>
                </button>`
              : ''
          }

          ${mixHandHtml}

          ${
            showUndoBtn
              ? `<button
                  type="button"
                  class="console-tool-btn console-tool-btn--bottom"
                  data-console-undo="1"
                  data-testid="console-undo"
                  aria-label="Undo Last Move"
                  title="Undo Last Move"
                >
                  <span>Undo</span>
                </button>`
              : ''
          }

          <div class="parlor-utility-tray" data-testid="parlor-utility-tray"${handedness === 'left' || (isCasinoGame && isCompactLandscapeDockPos) ? ' style="margin-left:0;margin-right:auto;"' : ''}>
            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'pairs' ? 'is-active' : ''}"
              data-console-pairs="1"
              data-testid="console-pairs-tracker"
              aria-label="${esc(trackerFullLabel)}"
              title="${esc(trackerFullLabel)} — ${trackerTooltipSuffix}"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor">
                  <path d="M9.5 2.5h8.2A2.3 2.3 0 0 1 20 4.8v11.4a2.3 2.3 0 0 1-2.3 2.3h-.9V6.8a3 3 0 0 0-3-3H8.3A2.2 2.2 0 0 1 9.5 2.5Z" opacity="0.72" />
                  <path fill-rule="evenodd" clip-rule="evenodd" d="M6.2 5.3h8a2.2 2.2 0 0 1 2.2 2.2v11.7a2.2 2.2 0 0 1-2.2 2.2h-8A2.2 2.2 0 0 1 4 19.2V7.5a2.2 2.2 0 0 1 2.2-2.2Zm4 3.5c-1.4 1.6-2.9 3.1-2.9 4.5 0 1 .8 1.8 1.8 1.8.5 0 .9-.2 1.1-.6.2.4.6.6 1.1.6 1 0 1.8-.8 1.8-1.8 0-1.4-1.5-2.9-2.9-4.5Zm-.7 6.8h1.4l.4 1.6H9.1l.4-1.6Z" />
                </svg>
                ${
                  trackerBadgeCount > 0
                    ? `<span class="console-tool-btn__badge">${visual.gameId === 'poker_holdem' ? `$${trackerBadgeCount.toLocaleString('en-US')}` : trackerBadgeCount}</span>`
                    : ''
                }
              </span>
              ${
                renderRedundantTrackerShort
                  ? `<span class="console-tool-btn__short console-tool-btn__rail-sr">${esc(trackerShortLabel)}</span>`
                  : ''
              }
              <span class="console-tool-btn__full">${esc(trackerFullLabel)}</span>
            </button>

            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail console-tool-btn--emote ${tableEmoteStripOpen ? 'is-active' : ''} ${emoteCooldownActive ? 'is-cooldown' : ''}"
              data-console-emote="1"
              data-testid="console-emote-btn"
              data-last-emote="${lastTriggeredTableEmote ?? ''}"
              aria-label="Physical Table Actions"
              aria-expanded="${tableEmoteStripOpen ? 'true' : 'false'}"
              title="Table Actions (Tap Felt, Tip Hat, Bluff Stare, Chip Riffle)"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5m0-2a1.5 1.5 0 0 1 3 0v2m0-1a1.5 1.5 0 0 1 3 0v3a5.5 5.5 0 0 1-5.5 5.5h-1a4.5 4.5 0 0 1-4-2.5L5.2 14a1.4 1.4 0 0 1 2.2-1.6L8 13Z" />
                </svg>
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">Action</span>
              <span class="console-tool-btn__full">Action</span>
            </button>

            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail console-tool-btn--music ${effectiveMusicPopoverOpen ? 'is-active' : ''}"
              data-console-music="1"
              data-testid="console-music-btn"
              aria-label="Music & Radio Stations"
              aria-expanded="${effectiveMusicPopoverOpen ? 'true' : 'false'}"
              title="Music &amp; 14 Radio Stations"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 18V5l11-2v13" />
                  <circle cx="6.5" cy="18" r="2.5" fill="currentColor" stroke="none" />
                  <circle cx="17.5" cy="16" r="2.5" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">Music</span>
              <span class="console-tool-btn__full">Radio</span>
            </button>

            ${
              showHintBtn
                ? `<button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'hint' ? 'is-active' : ''}"
              data-console-hint="1"
              data-testid="console-hint"
              aria-label="Coach Hint and Reasoning"
              title="Coach Hint and Reasoning"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="10.5" cy="10.5" r="6.3" />
                  <path d="M15.4 15.4L20.8 20.8" stroke-width="2.8" />
                </svg>
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">Hint</span>
              <span class="console-tool-btn__full">Hint</span>
            </button>`
                : ''
            }

            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'log' ? 'is-active' : ''}"
              data-console-log="1"
              data-testid="console-log"
              aria-label="Standings and Recent Plays Log"
              title="Standings and Recent Plays Log"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor">
                  <rect x="3.5" y="5" width="17" height="2.4" rx="1.2" />
                  <rect x="3.5" y="10.8" width="17" height="2.4" rx="1.2" />
                  <rect x="3.5" y="16.6" width="17" height="2.4" rx="1.2" />
                </svg>
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">Log</span>
              <span class="console-tool-btn__full">Log</span>
            </button>
          </div>
        </div>

        ${
          hasTacticalChip
            ? `<div class="parlor-thumb-console__tactical">
                 ${ginPassUpcardHtml}
                 ${ginKnockHtml}
                 ${hookToggleHtml}
                 ${warShuffleHtml}
                 ${holdPassHtml}
               </div>`
            : ''
        }

        <button
          type="button"
          class="console-primary-blade ${primaryCta.variant === 'secondary' ? 'parlor-btn--secondary' : ''} ${primaryCta.armed ? 'is-armed' : ''} ${showPrimaryCta ? '' : 'is-idle-hidden'}"
          data-console-primary="1"
          data-testid="console-primary-cta"
          data-cta-variant="${primaryCta.variant ?? 'primary'}"
          ${primaryIsGinKnock ? 'data-drop-knock="1"' : ''}
          ${primaryCta.enabled ? '' : 'disabled'}
          ${showPrimaryCta ? '' : 'hidden aria-hidden="true"'}
        >
          ${
            primaryCta.compactLabel === primaryCta.label
              ? `<span class="console-primary-blade__single">${esc(primaryCta.label).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}</span>`
              : `<span class="console-primary-blade__short">${esc(primaryCta.compactLabel).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}</span>
          <span class="console-primary-blade__full">${esc(primaryCta.label).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}</span>`
          }
        </button>
      </footer>

      ${quickReactToggleHtml}
      ${quickReactDrawerHtml}

      <div class="sr-only" data-a11y-mirror="1" aria-label="Active 3D Card Table Controls" style="pointer-events:none;left:-9999px;top:-9999px;">
        ${visual.humanHand
          .map(
            (hc, ix) =>
              `<button type="button" data-testid="sr-hand-${ix}" data-hand-key="${esc(hc.clickKey)}" data-card-id="${esc(hc.card.id)}" aria-pressed="${hc.isSelected ? 'true' : 'false'}">Card ${esc(hc.faceDown ? 'Face-Down Top Card' : formatCardBadge(hc.card))}</button>`,
          )
          .join('')}
        ${
          visual.pond.isClickable
            ? `<button type="button" data-testid="sr-pond">${
              visual.gameId === 'classic_war'
                ? activeWarStepInfo
                  ? esc(activeWarStepInfo.srPondLabel)
                  : `Flip War Card (${visual.pond.count})`
                : `Draw from ${visual.gameId === 'go_fish' ? 'Pond' : 'Stock'} (${visual.pond.count})`
              }</button>`
            : ''
        }
        ${
          visual.coin.visible &&
          visual.coin.enabled &&
          visual.gameId !== 'poker_holdem' &&
          visual.gameId !== 'blackjack'
            ? `<button type="button" data-testid="sr-coin">${esc(visual.coin.topLabel)} ${esc(visual.coin.subLabel)}</button>`
            : ''
        }
        ${visual.rivals
          .map((r) =>
            r.allowBlindSlotPick
              ? Array.from(
                  { length: r.handCount },
                  (_, s) =>
                    `<button type="button" data-testid="sr-blind-${r.playerId}-${s}" data-blind-rival="${r.playerId}" data-blind-slot="${s}">Pluck slot ${s + 1} from ${esc(r.name)}</button>`,
                ).join('')
              : `<button type="button" data-testid="sr-rival-${r.playerId}" data-rival-id="${r.playerId}">${esc(r.name)}</button>`,
          )
          .join('')}
        ${
          visual.phase === 'choosing_wild_suit'
            ? (['spades', 'hearts', 'diamonds', 'clubs'] as const)
                .map(
                  (s) =>
                    `<button type="button" data-testid="sr-suit-${s}" data-wild-suit="${s}">Declare ${s}</button>`,
                )
                .join('')
            : ''
        }
        ${visual.centerCards
          .filter((cc) => cc.isClickable && cc.clickActionId)
          .map(
            (cc) =>
              `<button type="button" data-testid="sr-center-${esc(cc.clickActionId!)}" data-center-action="${esc(cc.clickActionId!)}">${
                visual.gameId === 'classic_war'
                  ? `Flip War Card ${esc(cc.card.id)}`
                  : `Take Center Card ${esc(cc.card.id)}`
              }</button>`,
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
        ${
          showGinPassUpcardChip
            ? `<button type="button" data-testid="sr-gin-pass-upcard">Pass Opening Upcard</button>`
            : ''
        }
        ${showUndoBtn ? `<button type="button" data-testid="sr-undo">Undo</button>` : ''}
        ${showHintBtn && visual.canHint ? `<button type="button" data-testid="sr-hint">Hint</button>` : ''}
      </div>
    </div>
  `;

  if (prevPopoverTestId && prevPopoverScrollTop > 0) {
    const nextPopoverEl = uiRoot.querySelector<HTMLElement>('.parlor-popover');
    if (nextPopoverEl?.dataset.testid === prevPopoverTestId) {
      const nextScrollEl = nextPopoverEl.querySelector<HTMLElement>('.parlor-popover__scroll');
      if (nextScrollEl) {
        nextScrollEl.scrollTop = prevPopoverScrollTop;
      }
    }
  }

  if (activePopover === 'log') {
    const popScroll = uiRoot.querySelector<HTMLElement>('.parlor-popover__scroll');
    if (popScroll) {
      requestAnimationFrame(() => {
        const sRect = popScroll.getBoundingClientRect();
        if (sRect.height > 40 && popScroll.scrollTop === 0) {
          const items = Array.from(
            popScroll.querySelectorAll<HTMLElement>('.popover-plays-list__item, .parlor-popover__section-title'),
          );
          for (const item of items) {
            const r = item.getBoundingClientRect();
            const relTop = r.top - sRect.top;
            const relBot = r.bottom - sRect.top;
            if (relTop > 20 && relTop < sRect.height - 1 && relBot > sRect.height - 1) {
              item.style.marginTop = `${Math.ceil(sRect.height - relTop + 3)}px`;
              break;
            }
          }
        }
      });
    }
  }

  if (typeof document !== 'undefined') {
    document.body.classList.toggle('has-popover-open', activePopover !== null);
    document.body.classList.toggle('is-table-cam-active', tableCamActive);
    document.body.classList.toggle('is-hand-hidden-table-cam', hideHandForTableCam);
  }

  hydrateOfflineSafeImages(uiRoot);
  syncLiveCameraProjectionChrome(uiRoot, state);

  // Wire visible chrome events
  uiRoot.querySelector('[data-testid="pin-home"]')?.addEventListener('click', callbacks.onReturnLobby);
  uiRoot
    .querySelector('[data-testid="camera-view-btn"]')
    ?.addEventListener('click', () => {
      const btn = uiRoot.querySelector('[data-testid="camera-view-btn"]');
      if (btn?.getAttribute('data-custom-orbit') === '1' && callbacks.onResetCameraView) {
        callbacks.onResetCameraView();
      } else {
        callbacks.onCycleCameraView?.();
      }
    });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-seat-cue]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const compass = btn.dataset.seatCue as SeatCompass | undefined;
      if (compass) callbacks.onFocusSeatCue?.(compass);
    });
  });
  uiRoot
    .querySelector('[data-testid="pin-folio"]')
    ?.addEventListener('click', () => callbacks.onOpenFolio('settings'));

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-rival-seat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rid = btn.dataset.rivalSeat;
      if (!rid) return;
      if (btn.dataset.staredownArmed === '1' && callbacks.onPokerStareDown) {
        callbacks.onPokerStareDown(rid);
        return;
      }
      callbacks.onRivalSeat(rid);
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-wild-suit-petal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const suit = btn.dataset.wildSuitPetal as Suit | undefined;
      if (suit) callbacks.onWildSuit(suit);
    });
  });

  uiRoot.querySelector('[data-drop-knock]')?.addEventListener('click', callbacks.onPrimaryCoin);
  uiRoot.querySelector('[data-hook-toggle]')?.addEventListener('click', callbacks.onPrimaryCoin);
  uiRoot
    .querySelector('[data-gin-pass-upcard]')
    ?.addEventListener('click', () => (callbacks.onGinPassUpcard ?? callbacks.onPond)());
  uiRoot
    .querySelector('[data-testid="sr-gin-pass-upcard"]')
    ?.addEventListener('click', () => (callbacks.onGinPassUpcard ?? callbacks.onPond)());

  const quickReactToggleBtn = uiRoot.querySelector<HTMLButtonElement>('[data-quick-react-toggle]');
  const quickReactBarEl = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]');
  activeQuickReactDismissController?.abort();
  const quickReactDismissAbort =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  activeQuickReactDismissController = quickReactDismissAbort;
  const getLiveQuickReactState = () => latestChromeStateByRoot.get(uiRoot) ?? state;
  const closeQuickReactDrawer = () => {
    quickReactionDrawerOpen = false;
    quickReactionActiveCategory = null;
    const liveToggle =
      uiRoot.querySelector<HTMLButtonElement>('[data-quick-react-toggle]') ?? quickReactToggleBtn;
    const liveBar =
      uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]') ?? quickReactBarEl;
    if (liveToggle) {
      liveToggle.setAttribute('aria-expanded', 'false');
      liveToggle.classList.remove('is-active');
    }
    if (liveBar) {
      const liveState = getLiveQuickReactState();
      liveBar.hidden = true;
      liveBar.style.display = 'none';
      liveBar.style.maxHeight = '';
      liveBar.style.overflowY = '';
      liveBar.dataset.chatTier = '1';
      liveBar.classList.remove('quick-react-bar--tier2');
      liveBar.classList.add('quick-react-bar--tier1');
      liveBar.innerHTML = renderQuickReactDrawerInnerHtml(
        liveState.visual.gameId,
        null,
        liveState.recommendedChatCategory ?? 'table_talk',
        liveState.playerChatCategories,
      );
    }
  };
  const syncQuickReactDrawerTier = () => {
    if (!quickReactBarEl) return;
    const liveState = getLiveQuickReactState();
    const tier: '1' | '2' = quickReactionActiveCategory ? '2' : '1';
    quickReactBarEl.dataset.chatTier = tier;
    quickReactBarEl.classList.toggle('quick-react-bar--tier1', tier === '1');
    quickReactBarEl.classList.toggle('quick-react-bar--tier2', tier === '2');
    quickReactBarEl.innerHTML = renderQuickReactDrawerInnerHtml(
      liveState.visual.gameId,
      quickReactionActiveCategory,
      liveState.recommendedChatCategory ?? 'table_talk',
      liveState.playerChatCategories,
    );
    if (!quickReactBarEl.hidden) {
      syncLiveCameraProjectionChrome(uiRoot, liveState);
    }
  };
  quickReactToggleBtn?.addEventListener('click', (evt) => {
    evt.stopPropagation();
    if (quickReactionDrawerOpen) {
      closeQuickReactDrawer();
      return;
    }
    const hadPopover = getLiveQuickReactState().activePopover !== null;
    quickReactionDrawerOpen = true;
    quickReactionActiveCategory = null;
    if (hadPopover) {
      callbacks.onClosePopover();
      // Preserve open state in case onClosePopover triggered a synchronous re-render
      quickReactionDrawerOpen = true;
      quickReactionActiveCategory = null;
    }
    const liveToggle = uiRoot.querySelector<HTMLButtonElement>('[data-quick-react-toggle]') ?? quickReactToggleBtn;
    const liveBar = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]') ?? quickReactBarEl;
    liveToggle.setAttribute('aria-expanded', 'true');
    liveToggle.classList.add('is-active');
    if (liveBar) {
      liveBar.hidden = false;
      liveBar.style.display = 'flex';
      if (liveBar === quickReactBarEl) {
        syncQuickReactDrawerTier();
      } else {
        const liveState = getLiveQuickReactState();
        liveBar.dataset.chatTier = '1';
        liveBar.classList.add('quick-react-bar--tier1');
        liveBar.classList.remove('quick-react-bar--tier2');
        liveBar.innerHTML = renderQuickReactDrawerInnerHtml(
          liveState.visual.gameId,
          null,
          liveState.recommendedChatCategory ?? 'table_talk',
          liveState.playerChatCategories,
        );
        syncLiveCameraProjectionChrome(uiRoot, liveState);
      }
    }
  });
  quickReactBarEl?.addEventListener('click', (evt) => {
    evt.stopPropagation();
    const target = evt.target as HTMLElement | null;
    const backBtn = target?.closest<HTMLButtonElement>('[data-quick-react-back]');
    if (backBtn) {
      quickReactionActiveCategory = null;
      syncQuickReactDrawerTier();
      return;
    }
    const lineBtn = target?.closest<HTMLButtonElement>('[data-quick-react-line]');
    if (lineBtn) {
      const catId = (lineBtn.dataset.quickReactCat as PlayerChatCategoryId | undefined) ?? 'table_talk';
      const phraseId = lineBtn.dataset.quickReactLine ?? '';
      const liveState = getLiveQuickReactState();
      const activeCats = liveState.playerChatCategories;
      const customMatch = activeCats
        ?.find((c) => c.id === catId)
        ?.phrases.find((p) => p.id === phraseId);
      const resolved = customMatch ?? resolvePlayerChatPhrase(catId, phraseId, liveState.visual.gameId);
      closeQuickReactDrawer();
      if (callbacks.onSituationalChat) {
        callbacks.onSituationalChat(catId, resolved.id, resolved.bubbleText);
      } else {
        callbacks.onQuickReaction?.(mapChatCategoryToLegacyReaction(catId));
      }
      return;
    }
    const catBtn = target?.closest<HTMLButtonElement>('[data-quick-react-cat]');
    if (catBtn) {
      const catId = catBtn.dataset.quickReactCat as PlayerChatCategoryId | undefined;
      if (catId) {
        quickReactionActiveCategory = catId;
        syncQuickReactDrawerTier();
      }
    }
  });
  if (quickReactBarEl && typeof document !== 'undefined') {
    const onOutsideQuickReactPointerDown = (evt: Event) => {
      if (!uiRoot.isConnected) {
        activeQuickReactDismissController?.abort();
        activeQuickReactDismissController = null;
        return;
      }
      if (!quickReactionDrawerOpen) return;
      const target = evt.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="quick-react-bar"]') ||
        target?.closest('[data-quick-react-toggle]')
      ) {
        return;
      }
      quickReactDismissedEvents.add(evt);
      closeQuickReactDrawer();
    };
    document.addEventListener(
      'pointerdown',
      onOutsideQuickReactPointerDown,
      quickReactDismissAbort ? { capture: true, signal: quickReactDismissAbort.signal } : { capture: true },
    );
  }

  uiRoot.querySelector('[data-console-sort]')?.addEventListener('click', callbacks.onCycleSort);
  uiRoot
    .querySelector('[data-console-pairs]')
    ?.addEventListener('click', () => callbacks.onTogglePairsPopover?.());
  const dispatchMusicControlEvent = (detail: Record<string, unknown>) => {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('classics:music-control', { detail }));
      } catch {
        // non-fatal
      }
    }
  };
  const bindInGameMusicPopoverListeners = (popEl: HTMLElement | null) => {
    if (!popEl) return;
    popEl.querySelector('[data-close-music-popover]')?.addEventListener('click', () => {
      inGameMusicDrawerOpen = false;
      if (state.activePopover === 'music') {
        callbacks.onClosePopover();
      } else {
        renderParlorTableChrome(uiRoot, state, callbacks);
      }
    });
    popEl.querySelector('[data-music-prev]')?.addEventListener('click', () => {
      inGameMusicSelectedIndex = (inGameMusicSelectedIndex - 1 + musicTracksList.length) % Math.max(1, musicTracksList.length);
      callbacks.onPrevMusicTrack?.();
      dispatchMusicControlEvent({ action: 'prev', index: inGameMusicSelectedIndex });
      if (!callbacks.onPrevMusicTrack) renderParlorTableChrome(uiRoot, state, callbacks);
    });
    popEl.querySelector('[data-music-next]')?.addEventListener('click', () => {
      inGameMusicSelectedIndex = (inGameMusicSelectedIndex + 1) % Math.max(1, musicTracksList.length);
      callbacks.onNextMusicTrack?.();
      dispatchMusicControlEvent({ action: 'next', index: inGameMusicSelectedIndex });
      if (!callbacks.onNextMusicTrack) renderParlorTableChrome(uiRoot, state, callbacks);
    });
    popEl.querySelector('[data-music-pause]')?.addEventListener('click', () => {
      inGameMusicPausedLocal = !resolvedMusicPaused;
      callbacks.onToggleMusicPause?.();
      dispatchMusicControlEvent({ action: 'toggle_pause', paused: inGameMusicPausedLocal });
      if (!callbacks.onToggleMusicPause) renderParlorTableChrome(uiRoot, state, callbacks);
    });
    popEl.querySelector('[data-music-loop]')?.addEventListener('click', () => {
      const nextMode: MusicLoopMode = resolvedMusicLoop === 'loop_one' ? 'radio' : 'loop_one';
      inGameMusicLoopLocal = nextMode;
      callbacks.onSetMusicLoopMode?.(nextMode);
      dispatchMusicControlEvent({ action: 'set_loop', loopMode: nextMode });
      if (!callbacks.onSetMusicLoopMode) renderParlorTableChrome(uiRoot, state, callbacks);
    });
    popEl.querySelectorAll<HTMLButtonElement>('[data-music-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.musicSelect ?? '0');
        if (!Number.isFinite(idx)) return;
        inGameMusicSelectedIndex = Math.max(0, Math.min(musicTracksList.length - 1, Math.round(idx)));
        inGameMusicPausedLocal = false;
        callbacks.onSelectMusicTrack?.(inGameMusicSelectedIndex);
        dispatchMusicControlEvent({ action: 'select', index: inGameMusicSelectedIndex });
        if (!callbacks.onSelectMusicTrack) renderParlorTableChrome(uiRoot, state, callbacks);
      });
    });
  };
  bindInGameMusicPopoverListeners(uiRoot.querySelector<HTMLElement>('[data-testid="table-music-popover"]'));
  if (effectiveMusicPopoverOpen) {
    const musicListEl = uiRoot.querySelector<HTMLElement>('[data-testid="table-music-station-list"]');
    const activeRowEl = musicListEl?.querySelector<HTMLElement>('.music-popover-station-row.is-selected');
    if (musicListEl && activeRowEl && typeof window !== 'undefined') {
      const scrollActiveStation = () => {
        if (musicListEl.scrollHeight > musicListEl.clientHeight + 4) {
          const relTop =
            activeRowEl.offsetParent === musicListEl
              ? activeRowEl.offsetTop
              : activeRowEl.offsetTop - musicListEl.offsetTop;
          // Align cleanly on whole-row boundary so zero half-sliced top border peeks below transport controls!
          const targetTop = Math.max(0, Math.round(relTop - 8));
          const maxScroll = Math.max(0, musicListEl.scrollHeight - musicListEl.clientHeight);
          musicListEl.scrollTop = Math.min(maxScroll, targetTop);
        }
      };
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(scrollActiveStation);
      } else {
        scrollActiveStation();
      }
    }
  }
  uiRoot
    .querySelector('[data-console-emote]')
    ?.addEventListener('click', (evt) => {
      evt.stopPropagation();
      const nextOpen = !tableEmoteStripOpen;
      tableEmoteStripOpen = nextOpen;
      if (nextOpen) {
        // [Exec Driver C4 06b + Lead C4-UI-01]: Auto-close open Poker Raise drawer & popovers so Emote Strip NEVER collides over `$200`!
        pokerBetDrawerOpen = false;
        if (effectiveMusicPopoverOpen || state.activePopover !== null) {
          inGameMusicDrawerOpen = false;
          callbacks.onClosePopover?.();
        }
      }
      renderParlorTableChrome(uiRoot, state, callbacks);
      syncLiveCameraProjectionChrome(uiRoot, state);
    });
  uiRoot
    .querySelector('[data-testid="table-emote-strip"]')
    ?.addEventListener('click', (evt) => {
      evt.stopPropagation();
    });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-table-emote]').forEach((btn) => {
    btn.addEventListener('click', (evt) => {
      evt.stopPropagation();
      const emote = btn.dataset.tableEmote as PlayerTableEmoteId | undefined;
      if (!emote || Date.now() < tableEmoteCooldownUntil) return;
      tableEmoteCooldownUntil = Date.now() + TABLE_EMOTE_COOLDOWN_MS;
      lastTriggeredTableEmote = emote;
      tableEmoteStripOpen = false;
      callbacks.onTriggerTableEmote?.(emote);
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('classics-table-emote', {
            detail: { emote, gameId: state.visual.gameId, triggeredAt: Date.now() },
          }),
        );
      }
      renderParlorTableChrome(uiRoot, state, callbacks);
      syncLiveCameraProjectionChrome(uiRoot, state);
    });
  });
  uiRoot
    .querySelector('[data-console-music]')
    ?.addEventListener('click', () => {
      tableEmoteStripOpen = false;
      if (callbacks.onToggleMusicPopover) {
        callbacks.onToggleMusicPopover();
        return;
      }
      const nextOpen = !effectiveMusicPopoverOpen;
      inGameMusicDrawerOpen = nextOpen;
      if (nextOpen && state.activePopover !== null) {
        callbacks.onClosePopover();
      }
      renderParlorTableChrome(uiRoot, state, callbacks);
    });
  uiRoot.querySelector('[data-ceremony-next-hand]')?.addEventListener('click', () => {
    callbacks.onPrimaryCoin();
  });
  uiRoot.querySelector('[data-war-collect-spoils]')?.addEventListener('click', () => {
    (callbacks.onCollectWarSpoils ?? callbacks.onPrimaryCoin)();
  });
  uiRoot.querySelector('[data-gofish-reply-cta]')?.addEventListener('click', (evt) => {
    evt.stopPropagation();
    (callbacks.onGoFishReply ?? callbacks.onPrimaryCoin)();
  });
  uiRoot.querySelector('[data-podium-rematch]')?.addEventListener('click', () => {
    (callbacks.onRematch ?? callbacks.onPrimaryCoin)();
  });
  uiRoot.querySelector('[data-podium-setup]')?.addEventListener('click', () => {
    callbacks.onOpenFolio('games_setup');
  });
  uiRoot.querySelector('[data-podium-home]')?.addEventListener('click', () => {
    callbacks.onReturnLobby();
  });
  uiRoot
    .querySelector('[data-console-hint]')
    ?.addEventListener('click', callbacks.onToggleHintPopover);
  uiRoot.querySelector('[data-console-undo]')?.addEventListener('click', callbacks.onUndo);
  uiRoot
    .querySelector('[data-console-log]')
    ?.addEventListener('click', callbacks.onToggleLogPopover);
  uiRoot
    .querySelector('[data-console-mix]')
    ?.addEventListener('click', () => (callbacks.onMixOldMaidHand ?? callbacks.onPrimaryCoin)());
  uiRoot
    .querySelector('[data-war-shuffle]')
    ?.addEventListener('click', () => callbacks.onWarShuffleDeck?.());
  uiRoot
    .querySelector('[data-console-hold-pass]')
    ?.addEventListener('click', () => callbacks.onHoldAndPass?.());
  uiRoot
    .querySelector('[data-console-lay-pairs]')
    ?.addEventListener('click', () => callbacks.onLayOldMaidPairs?.());
  uiRoot.querySelector('[data-console-primary]')?.addEventListener('click', () => {
    if (primaryCta.enabled) {
      primaryCta.onTrigger(callbacks);
    }
  });

  uiRoot
    .querySelectorAll<HTMLButtonElement>('[data-cap-from-sheet]')
    .forEach((b) =>
      b.addEventListener('click', () => {
        const act = b.dataset.capFromSheet!;
        callbacks.onClosePopover();
        callbacks.onTableStack(act);
      }),
    );

  uiRoot
    .querySelectorAll('[data-close-popover], [data-return-table]')
    .forEach((b) => b.addEventListener('click', callbacks.onClosePopover));
  uiRoot.querySelectorAll('[data-popover-rematch]').forEach((b) =>
    b.addEventListener('click', () => {
      callbacks.onClosePopover();
      callbacks.onRematch?.();
    }),
  );
  uiRoot.querySelector('[data-open-rules-folio]')?.addEventListener('click', () => {
    callbacks.onClosePopover();
    callbacks.onOpenFolio('rules');
  });

  // Wire WCAG sr-only keyboard mirror
  const bindFocus = (el: Element | null, buildCue: () => KeyboardFocusCue) => {
    if (!el) return;
    el.addEventListener('focus', () => callbacks.onKeyboardFocus?.(buildCue()));
    el.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  };

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-hand-key]').forEach((b) => {
    const key = b.dataset.handKey!;
    const cardId = b.dataset.cardId ?? key;
    b.addEventListener('click', () => callbacks.onHandCard(key));
    bindFocus(b, () => ({
      scope: 'table',
      label: b.textContent?.trim() ?? `Hand ${cardId}`,
      cardTarget: { kind: 'hand_card', key: cardId },
    }));
  });

  const pondBtn = uiRoot.querySelector('[data-testid="sr-pond"]');
  pondBtn?.addEventListener('click', callbacks.onPond);
  bindFocus(pondBtn, () => ({
    scope: 'table',
    label: pondBtn?.textContent?.trim() ?? 'Draw from Stock',
    cardTarget: { kind: 'pond', key: 'pond' },
  }));

  uiRoot.querySelector('[data-testid="sr-coin"]')?.addEventListener('click', callbacks.onPrimaryCoin);

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-rival-id]').forEach((b) => {
    b.addEventListener('click', () => callbacks.onRivalSeat(b.dataset.rivalId!));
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
    const suit = b.dataset.wildSuit as Suit;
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

  uiRoot.querySelector('[data-testid="sr-undo"]')?.addEventListener('click', callbacks.onUndo);
  uiRoot
    .querySelector('[data-testid="sr-hint"]')
    ?.addEventListener('click', callbacks.onToggleHintPopover);

  // --- Wire Zero-Box Texas Hold'em Poker Controls & Open-Felt In-Place Brass Caliper ---
  uiRoot
    .querySelector<HTMLButtonElement>('[data-poker-staredown]')
    ?.addEventListener('click', (evt) => {
      const targetId = (evt.currentTarget as HTMLButtonElement).dataset.pokerStaredown;
      if (targetId) callbacks.onPokerStareDown?.(targetId);
    });
  uiRoot
    .querySelector<HTMLButtonElement>('[data-poker-sweat-commit="1"]')
    ?.addEventListener('click', () => callbacks.onPokerCommitRiverSweat?.());
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-poker-extra]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.pokerExtra;
      if (act === 'rabbit-hunt') callbacks.onPokerRabbitHunt?.();
      else if (act === 'flash-bluff') callbacks.onPokerFlashBluff?.();
      else if (act === 'skip-hand') callbacks.onPokerSkipToNextHand?.();
    });
  });

  const pokerDockEl = uiRoot.querySelector<HTMLElement>('[data-testid="poker-action-dock"]');
  if (pokerDockEl && pokerHud) {
    const drawerEl = pokerDockEl.querySelector<HTMLElement>('[data-testid="poker-bet-drawer"]');
    const barEl = pokerDockEl.querySelector<HTMLElement>('.poker-action-dock__bar');
    const amountEl = pokerDockEl.querySelector<HTMLElement>('[data-testid="poker-bet-drawer-amount"]');
    const confirmBtn = pokerDockEl.querySelector<HTMLButtonElement>('[data-testid="poker-bet-confirm"]');
    const raiseToggleBtn = pokerDockEl.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]');
    const scrubEl = pokerDockEl.querySelector<HTMLElement>('[data-poker-scrub="1"]');
    const stepDownBtn = pokerDockEl.querySelector<HTMLButtonElement>('[data-testid="poker-bet-step-down"]');
    const stepUpBtn = pokerDockEl.querySelector<HTMLButtonElement>('[data-testid="poker-bet-step-up"]');
    const squeezeHintEl = uiRoot.querySelector<HTMLElement>('[data-testid="poker-squeeze-hint"]');
    const stareDownHintEl = uiRoot.querySelector<HTMLElement>('[data-testid="poker-staredown-hint"]');
    const fmtDollar = formatCasinoChips;
    const fineStep = Math.max(1, Number(drawerEl?.dataset.pokerFineStep ?? 5) || 5);
    const fineCap = Math.min(
      pokerMaxRaise,
      Math.max(pokerMinRaise, Number(drawerEl?.dataset.pokerFineCap ?? pokerMaxRaise) || pokerMaxRaise),
    );
    const FINE_RATIO = 0.58;
    const ALLIN_RATIO = 0.94;
    const amountToFrac01 = (amt: number): number => {
      if (pokerMaxRaise <= pokerMinRaise) return 1;
      const clampedAmt = Math.max(pokerMinRaise, Math.min(pokerMaxRaise, amt));
      if (clampedAmt >= pokerMaxRaise) return 1;
      if (fineCap <= pokerMinRaise || fineCap >= pokerMaxRaise) {
        return Math.min(
          ALLIN_RATIO - 0.01,
          ((clampedAmt - pokerMinRaise) / Math.max(1, pokerMaxRaise - pokerMinRaise)) * ALLIN_RATIO,
        );
      }
      if (clampedAmt <= fineCap) {
        return ((clampedAmt - pokerMinRaise) / Math.max(1, fineCap - pokerMinRaise)) * FINE_RATIO;
      }
      const upperT = (clampedAmt - fineCap) / Math.max(1, pokerMaxRaise - fineCap);
      return FINE_RATIO + Math.pow(Math.max(0, Math.min(1, upperT)), 1 / 1.65) * (ALLIN_RATIO - FINE_RATIO);
    };
    const ratio01ToSnappedAmount = (ratio: number): number => {
      if (pokerMaxRaise <= pokerMinRaise) return pokerMaxRaise;
      if (ratio >= ALLIN_RATIO) return pokerMaxRaise;
      if (ratio <= 0.015) return pokerMinRaise;
      if (fineCap <= pokerMinRaise || fineCap >= pokerMaxRaise) {
        const linearRaw = pokerMinRaise + (ratio / ALLIN_RATIO) * (pokerMaxRaise - pokerMinRaise);
        const snapped = Math.round(linearRaw / fineStep) * fineStep;
        return Math.max(pokerMinRaise, Math.min(pokerMaxRaise, snapped));
      }
      if (ratio <= FINE_RATIO) {
        const fineT = ratio / FINE_RATIO;
        const fineRaw = pokerMinRaise + fineT * (fineCap - pokerMinRaise);
        const snapped = Math.round(fineRaw / fineStep) * fineStep;
        return Math.max(pokerMinRaise, Math.min(pokerMaxRaise, snapped));
      }
      const upperNorm = (ratio - FINE_RATIO) / (ALLIN_RATIO - FINE_RATIO);
      const upperRaw = fineCap + Math.pow(Math.max(0, Math.min(1, upperNorm)), 1.65) * (pokerMaxRaise - fineCap);
      const upperQuantum = pokerMaxRaise - fineCap > fineStep * 60 ? fineStep * 2 : fineStep;
      const snapped = Math.round(upperRaw / upperQuantum) * upperQuantum;
      return Math.max(pokerMinRaise, Math.min(pokerMaxRaise, snapped));
    };
    const initFrac = amountToFrac01(pokerDraftBetAmount);
    let lastNotchBucket = Math.round(initFrac * 4);

    const syncDraftBetDom = (nextAmount: number, notifyScrub = true, forceNotch = false) => {
      const clampedRaw = Math.max(
        pokerMinRaise,
        Math.min(pokerMaxRaise, Math.floor(Number.isFinite(nextAmount) ? nextAmount : pokerMinRaise)),
      );
      const isAllInLock = clampedRaw >= pokerMaxRaise;
      const clamped = isAllInLock ? pokerMaxRaise : clampedRaw;
      pokerDraftBetAmount = clamped;
      const frac01 = isAllInLock ? 1 : amountToFrac01(clamped);
      const pct = frac01 * 100;
      const confirmLabel = isAllInLock
        ? `ALL-IN ${fmtDollar(clamped)} ▸`
        : `${pokerHud.isBetNotRaise ? 'Bet' : 'Raise'} ${fmtDollar(clamped)} ▸`;
      if (amountEl) amountEl.textContent = fmtDollar(clamped);
      if (confirmBtn) confirmBtn.textContent = confirmLabel;
      drawerEl?.classList.toggle('is-allin-threshold', isAllInLock);
      if (stepDownBtn) stepDownBtn.disabled = clamped <= pokerMinRaise;
      if (stepUpBtn) stepUpBtn.disabled = clamped >= pokerMaxRaise;
      if (scrubEl) {
        scrubEl.classList.toggle('is-allin-threshold', isAllInLock);
        scrubEl.style.setProperty('--scrub-pct', `${pct.toFixed(2)}%`);
        scrubEl.setAttribute('aria-valuenow', String(clamped));
        scrubEl.setAttribute('aria-valuetext', fmtDollar(clamped));
      }
      pokerDockEl.querySelectorAll<HTMLButtonElement>('[data-poker-preset]').forEach((btn) => {
        const val = Number(btn.dataset.pokerPreset);
        btn.classList.toggle('is-active', val === clamped);
      });
      if (notifyScrub) {
        const bucket = Math.round(frac01 * 4);
        const isNotchSnap = forceNotch || bucket !== lastNotchBucket;
        lastNotchBucket = bucket;
        callbacks.onPokerBetScrubChange?.(frac01, isAllInLock, isNotchSnap, clamped);
      }
    };

    const setDrawerOpen = (open: boolean) => {
      pokerBetDrawerOpen = open;
      if (open && tableEmoteStripOpen) {
        tableEmoteStripOpen = false;
        uiRoot.querySelector('[data-testid="table-emote-strip"]')?.remove();
        uiRoot.querySelector('[data-testid="console-emote-btn"]')?.classList.remove('is-active');
      }
      pokerDockEl.classList.toggle('is-raise-open', open);
      drawerEl?.classList.toggle('is-open', open);
      if (barEl) barEl.hidden = open;
      raiseToggleBtn?.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (squeezeHintEl) {
        squeezeHintEl.style.display = open ? 'none' : '';
      }
      if (stareDownHintEl) {
        stareDownHintEl.style.display = open ? 'none' : '';
      }
      // Keep zero duplicate hand-rank pills when the inline Raise Caliper cards+rank badge is visible!
      const outerRankPillEl = uiRoot.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]');
      if (outerRankPillEl) {
        outerRankPillEl.style.display = open ? 'none' : '';
      }
      callbacks.onPokerBetDrawerToggle?.(open);
    };

    pokerDockEl.querySelectorAll<HTMLButtonElement>('[data-poker-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.pokerAction;
        if (act === 'fold') {
          setDrawerOpen(false);
          callbacks.onPokerFold?.();
        } else if (act === 'check') {
          setDrawerOpen(false);
          callbacks.onPokerCheck?.();
        } else if (act === 'call') {
          setDrawerOpen(false);
          callbacks.onPokerCall?.();
        } else if (act === 'allin') {
          setDrawerOpen(false);
          callbacks.onPokerAllIn?.();
        } else if (act === 'rebuy') {
          setDrawerOpen(false);
          callbacks.onPokerRebuy?.();
        } else if (act === 'toggle-raise') {
          setDrawerOpen(!pokerBetDrawerOpen);
        }
      });
    });

    pokerDockEl
      .querySelector<HTMLButtonElement>('[data-poker-drawer-cancel]')
      ?.addEventListener('click', () => setDrawerOpen(false));

    confirmBtn?.addEventListener('click', () => {
      const amountToCommit = pokerDraftBetAmount;
      setDrawerOpen(false);
      if (amountToCommit >= pokerMaxRaise && pokerHud.canAllIn) {
        callbacks.onPokerAllIn?.();
      } else {
        callbacks.onPokerBetOrRaise?.(amountToCommit);
      }
    });

    pokerDockEl.querySelectorAll<HTMLButtonElement>('[data-poker-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const amt = Number(btn.dataset.pokerPreset);
        if (Number.isFinite(amt)) {
          syncDraftBetDom(amt, true, true);
        }
      });
    });

    pokerDockEl.querySelectorAll<HTMLButtonElement>('[data-poker-step]').forEach((btn) => {
      btn.addEventListener('click', (evt) => {
        evt.stopPropagation();
        const dir = Number(btn.dataset.pokerStep) || 0;
        if (dir === 0) return;
        const base =
          dir > 0
            ? Math.floor(pokerDraftBetAmount / fineStep) * fineStep + fineStep
            : Math.ceil(pokerDraftBetAmount / fineStep) * fineStep - fineStep;
        syncDraftBetDom(base, true, true);
      });
    });

    if (scrubEl) {
      const trackEl = scrubEl.querySelector<HTMLElement>('.poker-bet-scrub__track') ?? scrubEl;
      const updateFromClientX = (clientX: number) => {
        const r = trackEl.getBoundingClientRect();
        const width = r.width > 1 ? r.width : 200;
        const ratio = Math.max(0, Math.min(1, (clientX - r.left) / width));
        const snapped = ratio01ToSnappedAmount(ratio);
        syncDraftBetDom(snapped, true, ratio >= ALLIN_RATIO);
      };
      let draggingScrub = false;
      scrubEl.addEventListener('pointerdown', (evt) => {
        draggingScrub = true;
        evt.stopPropagation();
        try {
          scrubEl.setPointerCapture?.(evt.pointerId);
        } catch {
          // Synthetic pointer events in JSDOM may not register active pointer IDs
        }
        updateFromClientX(evt.clientX);
      });
      scrubEl.addEventListener('pointermove', (evt) => {
        if (!draggingScrub) return;
        evt.stopPropagation();
        updateFromClientX(evt.clientX);
      });
      const stopScrub = (evt: PointerEvent) => {
        if (!draggingScrub) return;
        draggingScrub = false;
        evt.stopPropagation();
        try {
          scrubEl.releasePointerCapture?.(evt.pointerId);
        } catch {
          // ignore
        }
      };
      scrubEl.addEventListener('pointerup', stopScrub);
      scrubEl.addEventListener('pointercancel', stopScrub);
      scrubEl.addEventListener('keydown', (evt) => {
        if (evt.key === 'ArrowRight' || evt.key === 'ArrowUp') {
          evt.preventDefault();
          syncDraftBetDom(pokerDraftBetAmount + fineStep, true, false);
        } else if (evt.key === 'ArrowLeft' || evt.key === 'ArrowDown') {
          evt.preventDefault();
          syncDraftBetDom(pokerDraftBetAmount - fineStep, true, false);
        } else if (evt.key === 'Home') {
          evt.preventDefault();
          syncDraftBetDom(pokerMinRaise, true, true);
        } else if (evt.key === 'End') {
          evt.preventDefault();
          syncDraftBetDom(pokerMaxRaise, true, true);
        }
      });
    }
  }

  // --- Wire Zero-Box Casino Blackjack Wager, 21+3 Side Bet, Rebet & Deal, Insurance & Turn Controls ---
  uiRoot
    .querySelector<HTMLElement>('[data-war-flip-tap="1"]')
    ?.addEventListener('click', (evt) => {
      evt.stopPropagation();
      callbacks.onPrimaryCoin();
    });
  uiRoot
    .querySelector<HTMLButtonElement>('[data-bj-peel-reveal="1"]')
    ?.addEventListener('click', () => callbacks.onBlackjackRevealDoubleCard?.());

  const bjWagerEl = uiRoot.querySelector<HTMLElement>('[data-testid="bj-wager-dock"]');
  if (bjWagerEl && bjHud) {
    const activeSideReservedWire = Math.max(0, Math.floor(bjHud.sideBet21Plus3Chips ?? 0));
    const maxAllowed = Math.max(bjHud.minBet, Math.min(bjHud.maxBet, Math.floor(bjHud.bankroll) - activeSideReservedWire));
    bjWagerEl.querySelectorAll<HTMLButtonElement>('[data-bj-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const denom = Number(btn.dataset.bjChip);
        if (!Number.isFinite(denom) || denom <= 0) return;
        const nextBet = Math.min(maxAllowed, Math.max(bjHud.minBet, bjHud.currentBet + denom));
        callbacks.onBlackjackPlaceBet?.(nextBet);
      });
    });
    bjWagerEl.querySelectorAll<HTMLButtonElement>('[data-bj-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.bjAction;
        if (act === 'clear') {
          callbacks.onBlackjackPlaceBet?.(bjHud.minBet);
          if ((bjHud.sideBet21Plus3Chips ?? 0) > 0) {
            callbacks.onBlackjackPlaceSideBet?.(0);
          }
        } else if (act === 'new-bet') {
          callbacks.onBlackjackNewBet?.();
        } else if (act === 'double-bet') {
          const doubled = Math.min(maxAllowed, Math.max(bjHud.minBet, bjHud.currentBet * 2));
          callbacks.onBlackjackPlaceBet?.(doubled);
        } else if (act === 'rebet') {
          const amt = Number(btn.dataset.rebetAmount) || bjHud.minBet;
          callbacks.onBlackjackPlaceBet?.(Math.min(maxAllowed, Math.max(bjHud.minBet, amt)));
        } else if (act === 'rebet-deal') {
          callbacks.onBlackjackRebetAndDeal?.(1);
        } else if (act === 'rebet-deal-2x') {
          callbacks.onBlackjackRebetAndDeal?.(2);
        } else if (act === 'toggle-sidebet') {
          const curSide = Math.max(0, Math.floor(bjHud.sideBet21Plus3Chips ?? 0));
          const spare = Math.max(0, Math.min(100, Math.floor(bjHud.bankroll) - bjHud.currentBet));
          const nextSide =
            curSide === 0
              ? Math.min(spare, 10)
              : curSide < 25 && spare >= 25
                ? 25
                : 0;
          callbacks.onBlackjackPlaceSideBet?.(nextSide);
        } else if (act === 'deal') {
          callbacks.onBlackjackDeal?.(bjHud.currentBet);
        } else if (act === 'rebuy') {
          callbacks.onBlackjackRebuy?.();
        }
      });
    });
  }

  const bjInsBarEl = uiRoot.querySelector<HTMLElement>('[data-testid="bj-insurance-bar"]');
  if (bjInsBarEl && bjHud) {
    bjInsBarEl.querySelectorAll<HTMLButtonElement>('[data-bj-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.bjAction;
        if (act === 'insurance-accept') {
          callbacks.onBlackjackInsurance?.(true, Boolean(bjHud.canTakeEvenMoney));
        } else if (act === 'insurance-decline') {
          callbacks.onBlackjackInsurance?.(false, Boolean(bjHud.canTakeEvenMoney));
        }
      });
    });
  }

  const bjActionEl = uiRoot.querySelector<HTMLElement>('[data-testid="bj-action-dock"]');
  if (bjActionEl && bjHud) {
    bjActionEl.querySelectorAll<HTMLButtonElement>('[data-bj-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.bjAction;
        if (act === 'hit') callbacks.onBlackjackHit?.();
        else if (act === 'stand') callbacks.onBlackjackStand?.();
        else if (act === 'double') callbacks.onBlackjackDouble?.();
        else if (act === 'split') callbacks.onBlackjackSplit?.();
        else if (act === 'surrender') callbacks.onBlackjackSurrender?.();
        else if (act === 'insurance-accept')
          callbacks.onBlackjackInsurance?.(true, Boolean(bjHud.canTakeEvenMoney));
        else if (act === 'insurance-decline')
          callbacks.onBlackjackInsurance?.(false, Boolean(bjHud.canTakeEvenMoney));
      });
    });
  }
}

function rectsOverlap(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
  pad = 0,
): boolean {
  const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
  const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
  return ox > 0.5 && oy > 0.5;
}

/**
 * Release #3 post-render broadcast chrome polish (zero edits to `src/presentation/**`):
 * 1. Normalizes directed seat banter header spacing (`"Hector• To Glimmer· 4c"` -> `"Hector • To Glimmer · 4c"`).
 * 2. Tints active Crazy Eights red suit symbols (`♥` / `♦`) in `.bc-game-bug__primary` with crisp warm
 *    crimson/coral accent instead of gold so players distinguish red vs black suits at a 0.2s glance.
 */
export function syncBroadcastPostRenderChrome(root?: Document | HTMLElement | null): void {
  const scope: Document | HTMLElement | null =
    root ?? (typeof document !== 'undefined' ? document : null);
  if (!scope) return;

  // 1. Crazy Eights / directed banter seat pill spacing (`"Hector • To Glimmer · 4c"`)
  const banterRail = scope.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
  if (banterRail) {
    const speakerEl = banterRail.querySelector<HTMLElement>('.bc-banter__speaker');
    if (speakerEl) {
      speakerEl.style.columnGap = '6px';
      const badgeEl = speakerEl.querySelector<HTMLElement>('[data-testid="bc-banter-badge"]');
      if (badgeEl) {
        const raw = badgeEl.textContent ?? '';
        const norm = raw.replace(/^\s*•\s*/, ' • ').replace(/(\S)\s*([•·])\s*(\S)/g, '$1 $2 $3');
        if (norm !== raw) {
          badgeEl.textContent = norm;
        }
      }
      const statEl = speakerEl.querySelector<HTMLElement>('[data-testid="bc-banter-stat"]');
      if (statEl) {
        const raw = statEl.textContent ?? '';
        const norm = raw.replace(/^\s*·\s*/, ' · ').replace(/(\S)\s*([•·])\s*(\S)/g, '$1 $2 $3');
        if (norm !== raw) {
          statEl.textContent = norm;
        }
      }
      // Also normalize any inline text nodes inside `.bc-banter__speaker` lacking spaces before/after bullets
      speakerEl.childNodes.forEach((node) => {
        if (node.nodeType === 3 && node.nodeValue) {
          const nextVal = node.nodeValue.replace(/(\S)\s*([•·])\s*(\S)/g, '$1 $2 $3');
          if (nextVal !== node.nodeValue) {
            node.nodeValue = nextVal;
          }
        }
      });
    }
  }

  // 2. Crazy Eights active top-bar suit symbol tint (`♥` / `♦` -> crisp warm crimson/coral accent)
  // Harmonizes with `BroadcastChrome.ts` `.bc-game-bug__suit-red` (preserving its class if already rendered!)
  const gameBugEl = scope.querySelector<HTMLElement>('[data-testid="bc-game-bug"]');
  if (gameBugEl && gameBugEl.getAttribute('data-game-vibe') === 'crazy_eights') {
    const primaryEl = gameBugEl.querySelector<HTMLElement>('.bc-game-bug__primary');
    if (primaryEl) {
      const rawText = primaryEl.textContent ?? '';
      const suitMatch = rawText.match(/[♥♦♠♣]/);
      if (suitMatch) {
        const sym = suitMatch[0];
        const isRed = sym === '♥' || sym === '♦';
        const tintKey = isRed ? 'red' : 'black';
        const iconStyle = isRed
          ? 'color:#ff6b78 !important;text-shadow:0 0 8px rgba(255,94,107,0.48),0 1px 2px rgba(0,0,0,0.98);'
          : 'color:#f4f7fc !important;text-shadow:0 1px 2px rgba(0,0,0,0.98);';
        const existingBroadcastRed = isRed
          ? primaryEl.querySelector<HTMLElement>('.bc-game-bug__suit-red')
          : null;
        if (existingBroadcastRed && existingBroadcastRed.textContent === sym) {
          existingBroadcastRed.classList.add('bc-game-bug__suit-icon', 'is-red-suit');
          existingBroadcastRed.setAttribute('data-testid', 'bc-game-bug-suit-icon');
          existingBroadcastRed.dataset.suitTint = 'red';
          existingBroadcastRed.setAttribute('style', iconStyle);
          primaryEl.dataset.suitTint = 'red';
        } else {
          const existingIcon = primaryEl.querySelector<HTMLElement>(
            '[data-testid="bc-game-bug-suit-icon"]',
          );
          if (
            !existingIcon ||
            existingIcon.textContent !== sym ||
            existingIcon.dataset.suitTint !== tintKey
          ) {
            const idx = rawText.indexOf(sym);
            const before = rawText.slice(0, idx);
            const after = rawText.slice(idx + sym.length);
            const iconClasses = isRed
              ? 'bc-game-bug__suit-red bc-game-bug__suit-icon is-red-suit'
              : 'bc-game-bug__suit-icon is-black-suit';
            primaryEl.dataset.suitTint = tintKey;
            primaryEl.innerHTML = `${esc(before)}<span class="${iconClasses}" data-testid="bc-game-bug-suit-icon" data-suit-tint="${tintKey}" style="${iconStyle}">${sym}</span>${esc(after)}`;
          }
        }
      } else {
        delete primaryEl.dataset.suitTint;
      }
    }
  }

  // 3. [R7 r6_v2b] Single-Prompt Peel Deduplication:
  // Whenever ParlorTableChrome's interactive `[data-testid="bj-peel-whisper"]` (`↑ Peel or Tap to Reveal Double`)
  // or `[data-testid="poker-sweat-whisper"]` is mounted in `#ui-root`, hide BroadcastChrome's duplicate
  // `[data-testid="bc-table-cue"]` (`TAP TO PEEL DOUBLE!` / `↑ SWIPE TO SWEAT THE RIVER`) in `#broadcast-root`!
  const bcTableCueEl = scope.querySelector<HTMLElement>('[data-testid="bc-table-cue"]');
  if (bcTableCueEl) {
    const cueKind = bcTableCueEl.dataset.cueKind ?? '';
    const whisperScope: Document | HTMLElement =
      scope instanceof Document ? scope : (scope.ownerDocument ?? document);
    const hasDoublePeelPrompt = Boolean(
      whisperScope.querySelector('[data-testid="bj-peel-whisper"]'),
    );
    const hasRiverSweatPrompt = Boolean(
      whisperScope.querySelector('[data-testid="poker-sweat-whisper"]'),
    );
    const shouldHideDupCue =
      (cueKind === 'blackjack_double_peel' && hasDoublePeelPrompt) ||
      (cueKind === 'river_sweat' && hasRiverSweatPrompt);
    bcTableCueEl.hidden = shouldHideDupCue;
    bcTableCueEl.style.display = shouldHideDupCue ? 'none' : '';
  }
}

export function getLiveSafeAreaInsets(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
  corniceBottom: number;
  bottomRailHeight: number;
} {
  let top = 0;
  let bottom = 0;
  let left = 0;
  let right = 0;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const rootStyle = window.getComputedStyle(document.documentElement);
    const parsedTop = Number.parseFloat(rootStyle.getPropertyValue('--safe-top') || '');
    const parsedBottom = Number.parseFloat(rootStyle.getPropertyValue('--safe-bottom') || '');
    const parsedLeft = Number.parseFloat(rootStyle.getPropertyValue('--safe-left') || '');
    const parsedRight = Number.parseFloat(rootStyle.getPropertyValue('--safe-right') || '');
    if (Number.isFinite(parsedTop) && parsedTop > 0) {
      top = Math.round(parsedTop);
    }
    if (Number.isFinite(parsedBottom) && parsedBottom > 0) {
      bottom = Math.round(parsedBottom);
    }
    if (Number.isFinite(parsedLeft) && parsedLeft > 0) {
      left = Math.round(parsedLeft);
    }
    if (Number.isFinite(parsedRight) && parsedRight > 0) {
      right = Math.round(parsedRight);
    }
    if (top === 0) {
      const corniceEl = document.querySelector<HTMLElement>('.parlor-top-cornice');
      const cr = corniceEl?.getBoundingClientRect();
      if (cr && cr.height > 54) {
        top = Math.max(0, Math.round(cr.height - 52));
      }
    }
    if (bottom === 0) {
      const railEl = document.querySelector<HTMLElement>('.parlor-thumb-console');
      const rr = railEl?.getBoundingClientRect();
      if (rr && rr.height > 48) {
        bottom = Math.max(0, Math.round(rr.height - 46));
      }
    }
  }
  return {
    top,
    bottom,
    left,
    right,
    corniceBottom: top + 52,
    bottomRailHeight: bottom + 46,
  };
}

export function syncLiveCameraProjectionChrome(
  uiRoot: HTMLElement,
  state: ParlorTableChromeState,
): void {
  latestChromeStateByRoot.set(uiRoot, state);
  // [Stage 5 S5-Q6 / C8 c8_10] Watch `#broadcast-root` so late-mounted 3-line `.bc-tv-stat-card` /
  // `.bc-channel-bug` overlays trigger 1 debounced RAF re-solve and NEVER clip North Portrait medallions!
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const bcRoot = document.getElementById('broadcast-root');
    if (bcRoot && !broadcastRootObserverByRoot.has(bcRoot)) {
      const obs = new MutationObserver(() => {
        if (!uiRoot.isConnected) return;
        if (broadcastObserverResyncRaf) return;
        const schedule =
          typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame
            : (fn: FrameRequestCallback) => setTimeout(() => fn(0), 16) as unknown as number;
        broadcastObserverResyncRaf = schedule(() => {
          broadcastObserverResyncRaf = 0;
          const liveSt = latestChromeStateByRoot.get(uiRoot);
          if (liveSt && uiRoot.isConnected) {
            syncLiveCameraProjectionChrome(uiRoot, liveSt);
          }
        });
      });
      obs.observe(bcRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
      broadcastRootObserverByRoot.set(bcRoot, obs);
    }
  }
  syncBroadcastPostRenderChrome(typeof document !== 'undefined' ? document : uiRoot);
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
  const safeInsets = getLiveSafeAreaInsets();

  // 1. Keep Reset View / Camera Mode label live without full DOM teardown (100% unified with Table-Cam!)
  const camBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="camera-view-btn"]');
  if (camBtn) {
    const hasResettableView = Boolean(
      state.hasCustomCameraOrbit || state.cameraFocusState?.manualFocusSeat,
    );
    const camMode = state.cameraMode ?? 'eye_level';
    const camViewMode =
      camMode === 'head_turn_pov'
        ? resolveCameraViewMode(camMode, state.cameraIntensity ?? 'balanced', Boolean(state.tableCamActive))
        : resolveBroadcastCameraViewMode(
            camMode,
            state.cameraIntensity ?? 'balanced',
            Boolean(state.tableCamActive),
          );
    const camShortLabel = hasResettableView
      ? 'Reset View'
      : camViewMode === 'overhead'
        ? 'Overhead'
        : camViewMode === 'head_turn_pov'
          ? 'Head-Turn POV'
          : camViewMode === 'classic_seated'
            ? 'Classic'
            : 'Broadcast';
    const camTinyLabel = hasResettableView
      ? '↺'
      : camViewMode === 'overhead'
        ? 'Top'
        : camViewMode === 'head_turn_pov'
          ? 'POV'
          : camViewMode === 'classic_seated'
            ? 'Classic'
            : 'TV';
    camBtn.dataset.customOrbit = hasResettableView ? '1' : '0';
    camBtn.dataset.cameraViewMode = camViewMode;
    camBtn.setAttribute('aria-label', `Camera View (${camShortLabel})`);
    const fullLbl = camBtn.querySelector('.camera-view-btn__label--full');
    const tinyLbl = camBtn.querySelector('.camera-view-btn__label--compact');
    if (fullLbl) fullLbl.textContent = camShortLabel;
    if (tinyLbl) tinyLbl.textContent = camTinyLabel;
  }

  // 1.5. Unified canonical viewport profile classification reflected on `body[data-viewport-profile]`
  const vpProfile = classifyViewportProfile(vw, vh);
  if (typeof document !== 'undefined' && vw > 0 && vh > 0) {
    document.body.dataset.viewportProfile = vpProfile;
  }
  const isPortraitQuickPos = vpProfile === 'portrait' || vpProfile === 'portrait_narrow';
  const isCompactLandscapeQuickPos = vpProfile === 'landscape_compact';
  const isDesktopScreen = vpProfile === 'desktop' && vw >= 960 && vh >= 540;
  const gameBugEl =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('[data-testid="bc-game-bug"]')
      : null;
  const isShowdown = Boolean(state.showdownActive);
  const hideHandForTableCam = Boolean(
    state.activeCameraPreset === 'macro_felt' ||
      state.activeCameraPreset === 'showdown_overhead',
  );
  // Playable Top (`topdown`) view MUST NOT set `is-table-cam-active` so Hearts suit, Sort & broken indicators stay visible!
  const isPlayableTopdown = state.cameraMode === 'topdown';
  const isTableCam = Boolean(
    !isPlayableTopdown &&
      (state.tableCamActive ||
        (!isShowdown &&
          (state.cameraFocusState?.cameraMode as string | undefined) === 'table_cam')),
  );
  const chromeRootEl = uiRoot.querySelector<HTMLElement>('.parlor-table-chrome');
  chromeRootEl?.classList.toggle('is-table-cam-active', isTableCam);
  chromeRootEl?.classList.toggle('is-hand-hidden-table-cam', hideHandForTableCam);
  // [BUG-RM2-05] Yield `.parlor-top-cornice__title` ONLY when a real visible, non-empty Broadcast header
  // (`bc-game-bug`, `bc-live-bug`, or top `bc-climax-chyron`) actually occupies the top-center cornice bay!
  const corniceTitleEl = uiRoot.querySelector<HTMLElement>('.parlor-top-cornice__title');
  if (corniceTitleEl && typeof document !== 'undefined') {
    const hasVisibleTopBayText = (sel: string): boolean => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el || el.hidden) return false;
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!txt) return false;
      const cs = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number.parseFloat(cs.opacity || '1') < 0.08)) {
        return false;
      }
      const r = el.getBoundingClientRect();
      // [Broadcast 14b_crazy8s_4p_p412 + Stage 3 Safe-Top] Only yield `.parlor-top-cornice__title` when a visible
      // element ACTUALLY sits INSIDE the center cornice bay (`r.top < corniceBottom - 6 && r.bottom <= corniceBottom + 10`) —
      // NEVER let chyrons/banter below the cornice falsely blank `CRAZY 8s · SUIT ♦`!
      return (
        r.width > 16 &&
        r.height > 8 &&
        r.top < safeInsets.corniceBottom - 6 &&
        r.bottom <= safeInsets.corniceBottom + 10 &&
        (vw <= 0 || (r.left > 40 && r.right < vw - 70))
      );
    };
    const topBayOccupied =
      hasVisibleTopBayText('[data-testid="bc-game-bug"]') ||
      hasVisibleTopBayText('.bc-live-bug') ||
      hasVisibleTopBayText('[data-testid="bc-climax-chyron"]') ||
      hasVisibleTopBayText('[data-testid="bc-chyron"]') ||
      hasVisibleTopBayText('.bc-chyron') ||
      hasVisibleTopBayText('.bc-dual-monitors__live-tag');
    corniceTitleEl.classList.toggle('is-yielded', topBayOccupied);
    const corniceNetTagEl = uiRoot.querySelector<HTMLElement>('[data-testid="cornice-network-tag"]');
    if (corniceNetTagEl) {
      corniceNetTagEl.classList.toggle('is-yielded', topBayOccupied);
    }
  }
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('is-table-cam-active', isTableCam);
    document.body.classList.toggle('is-hand-hidden-table-cam', hideHandForTableCam);
  }

  const validHandRects = (state.handCardBounds ?? [])
    .filter((b) => Number.isFinite(b.minY) && Number.isFinite(b.maxY) && b.maxY > b.minY + 10)
    .map((b) => ({ left: b.minX, top: b.minY, right: b.maxX, bottom: b.maxY }));
  const minHandY =
    validHandRects.length > 0 ? Math.min(...validHandRects.map((r) => r.top)) : vh;

  // 1.6. Hard Bottom-Edge Rail Lock for `.human-ledger-pill` (`You` pill):
  // On Portrait, keep `You` permanently anchored on the bottom ledger strip
  // — NEVER teleporting up below [Home] (`.is-top-docked`) when `Play A♦ ▸` or `Pass 0/3` appears!
  // When primary CTA (`Pass 0/3` / `Play`) occupies the console row and pushes `Cards|Hint|Log` into x=90..222px,
  // align cleanly with `@MobileUiDirector`'s `bottom: +30px` tuck (`app.css:1434-1437`) without crushing maxWidth!
  const humanLedgerEl = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
  if (humanLedgerEl && vw > 0 && vh > 0) {
    humanLedgerEl.classList.remove(
      'is-top-docked',
      'is-rail-embedded',
      'is-rail-embedded-left',
      'is-staged-yielded',
    );
    humanLedgerEl.style.top = '';
    humanLedgerEl.style.bottom = '';
    humanLedgerEl.style.left = '';
    humanLedgerEl.style.right = '';
    humanLedgerEl.style.maxWidth = '';
    const isCasinoLedgerGame =
      state.visual.gameId === 'poker_holdem' || state.visual.gameId === 'blackjack';
    const hasLiveCasinoDockEl = Boolean(
      uiRoot.querySelector<HTMLElement>('[data-testid="casino-dock-anchor"]'),
    );
    const isPortraitDualMonitorsActive =
      isPortraitQuickPos &&
      typeof document !== 'undefined' &&
      (document.body.dataset.broadcastDualMonitors === '1' ||
        Boolean(document.querySelector('[data-testid="bc-dual-monitors"]:not([hidden])')));
    const portraitCtaEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
    const portraitCtaVisible = Boolean(
      portraitCtaEl &&
        !portraitCtaEl.hasAttribute('hidden') &&
        !portraitCtaEl.hidden &&
        !portraitCtaEl.classList.contains('is-idle-hidden'),
    );
    if (isPortraitQuickPos && !hideHandForTableCam) {
      if (isCasinoLedgerGame) {
        // [Stage 7 BUG-UI-01] Portrait Casino Games (360..448px): embed `You · $500` / `You · $1,000` framelessly,
        // vertically centered inside the 46px bottom rail matching Go Fish / Crazy Eights / War 1:1!
        const isLeftHandedPortraitCasino = state.handedness === 'left';
        humanLedgerEl.classList.add('is-rail-embedded-left');
        humanLedgerEl.style.top = 'auto';
        humanLedgerEl.style.setProperty(
          'bottom',
          'var(--safe-bottom, 0px)',
          'important',
        );
        humanLedgerEl.style.setProperty('transform', 'none', 'important');
        if (isLeftHandedPortraitCasino) {
          humanLedgerEl.style.setProperty('left', 'auto', 'important');
          humanLedgerEl.style.setProperty('right', 'max(12px, var(--safe-right, 0px))', 'important');
        } else {
          humanLedgerEl.style.setProperty('left', 'max(12px, var(--safe-left, 0px))', 'important');
          humanLedgerEl.style.setProperty('right', 'auto', 'important');
        }
        humanLedgerEl.style.maxWidth = `${Math.max(120, Math.floor(vw * 0.48))}px`;
      } else if (
        state.visual.gameId === 'classic_war' &&
        !portraitCtaVisible
      ) {
        // [Auditor BUG-S3-M8-02A + Stage 5 C2] Portrait Classic War: embed `You · 26c · 0 Wars` flush inside
        // the empty left half of the 46px bottom rail, clamped strictly left of `.parlor-utility-tray` (`0px` overlap!).
        const utilEl = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
        const utilR = utilEl && !utilEl.hidden ? utilEl.getBoundingClientRect() : null;
        const maxLeftW =
          utilR && utilR.width > 1 && utilR.left > 110
            ? Math.max(108, Math.floor(utilR.left - Math.max(12, safeInsets.left) - 8))
            : Math.floor(vw * 0.48);
        humanLedgerEl.classList.add('is-rail-embedded-left');
        humanLedgerEl.style.maxWidth = `${maxLeftW}px`;
      } else if (
        (isPortraitDualMonitorsActive && !portraitCtaVisible) ||
        (isPortraitDualMonitorsActive && (state.visual.gameId === 'go_fish' || state.visual.gameId === 'old_maid')) ||
        (state.visual.gameId === 'old_maid' &&
          (!portraitCtaVisible || (state.visual.holdableOldMaidPairCount ?? 0) > 0)) ||
        (state.visual.gameId === 'go_fish' && !portraitCtaVisible)
      ) {
        // - Portrait Go Fish / Old Maid / Dual Monitors IDLE (`!ctaVisible`): center `You • ...` strictly inside
        //   the measured corridor between left tools (`Sort`/`Mix`) and the 4-button `.parlor-utility-tray` (`[🃏][♫][🔍][≡]`);
        //   if corridor is too narrow (e.g. 360px/390px with Sort + 4 tools), dock visibly ABOVE the rail (`0px` overlap!).
        if (portraitCtaVisible) {
          // [Stage 7 BUG-UI-15 / Auditor BUG-S7-UI-03] NEVER hide `You · 0 Books` when `[Draw Pond ▸]` or a
          // primary CTA mounts in Go Fish / Old Maid! Dock visibly directly ABOVE the 46px bottom rail (`0px` overlap!).
          const isLeftHNow = state.handedness === 'left';
          if (isLeftHNow) {
            humanLedgerEl.style.setProperty('left', 'auto', 'important');
            humanLedgerEl.style.setProperty('right', 'max(10px, var(--safe-right, 0px))', 'important');
          } else {
            humanLedgerEl.style.setProperty('left', 'max(10px, var(--safe-left, 0px))', 'important');
            humanLedgerEl.style.setProperty('right', 'auto', 'important');
          }
          humanLedgerEl.style.setProperty(
            'bottom',
            'calc(52px + var(--safe-bottom, 0px))',
            'important',
          );
          humanLedgerEl.style.setProperty('transform', 'none', 'important');
        } else {
          const leftToolEls = Array.from(
            uiRoot.querySelectorAll<HTMLElement>(
              '[data-testid="console-sort"], [data-testid="console-mix-hand"], [data-testid="console-undo"]',
            ),
          ).filter((el) => !el.hidden);
          const leftToolRects = leftToolEls
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 1 && r.height > 1);
          const utilEl = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
          const utilR = utilEl && !utilEl.hidden ? utilEl.getBoundingClientRect() : null;
          const isLeftH = state.handedness === 'left';
          const rightmostLeftTool = leftToolRects.reduce(
            (acc, r) => (r.right < vw * 0.65 ? Math.max(acc, Math.ceil(r.right)) : acc),
            0,
          );
          const leftmostRightTool = leftToolRects.reduce(
            (acc, r) => (r.left > vw * 0.35 ? Math.min(acc, Math.floor(r.left)) : acc),
            vw,
          );
          const corrLeft = isLeftH
            ? utilR && utilR.width > 1 && utilR.right < vw * 0.72
              ? Math.ceil(utilR.right) + 6
              : Math.max(8, Math.ceil(safeInsets.left))
            : rightmostLeftTool > 0
              ? rightmostLeftTool + 6
              : Math.max(8, Math.ceil(safeInsets.left));
          const corrRight = isLeftH
            ? leftmostRightTool < vw
              ? leftmostRightTool - 6
              : vw - Math.max(8, Math.ceil(safeInsets.right))
            : utilR && utilR.width > 1 && utilR.left > vw * 0.25
              ? Math.floor(utilR.left) - 6
              : vw - Math.max(8, Math.ceil(safeInsets.right));
          const corrW = Math.max(0, corrRight - corrLeft);
          const naturalW = Math.ceil(
            Math.max(humanLedgerEl.getBoundingClientRect().width || 0, humanLedgerEl.scrollWidth || 0) || 110,
          );
          if (corrW >= Math.max(96, naturalW + 10)) {
            humanLedgerEl.classList.add('is-rail-embedded');
            const centeredLeft = Math.max(
              corrLeft,
              Math.min(corrRight - naturalW, Math.round(corrLeft + (corrW - naturalW) * 0.5)),
            );
            humanLedgerEl.style.setProperty('left', `${centeredLeft}px`, 'important');
            humanLedgerEl.style.setProperty('right', 'auto', 'important');
            humanLedgerEl.style.setProperty('transform', 'none', 'important');
            humanLedgerEl.style.maxWidth = `${corrW}px`;
          } else {
            // Corridor too tight (e.g. Old Maid `You · 5 pairs · 3c` or 390px Go Fish / Crazy 8s) ->
            // dock 100% visibly directly ABOVE the bottom rail (`0px` overlap on `[♠]` tracker icon!)
            humanLedgerEl.style.setProperty('left', 'max(10px, var(--safe-left, 0px))', 'important');
            humanLedgerEl.style.setProperty('right', 'auto', 'important');
            humanLedgerEl.style.setProperty(
              'bottom',
              'calc(52px + var(--safe-bottom, 0px))',
              'important',
            );
            humanLedgerEl.style.setProperty('transform', 'none', 'important');
          }
        }
      } else {
      // Pass O #2 & [BUG-PLAY-10]: Keep `.human-ledger-pill` permanently on its own slim row STRICTLY ABOVE
      // the 44px bottom action bar (`Sort · Suit` / `Mix` / `[Pairs]` / primary CTA) on Portrait phones (`<= 480px`),
      // even when Hearts `Pass 0/3` is disabled, so `You · 0 pts · 0t` NEVER clips `Sort · Suit`!
      humanLedgerEl.style.top = 'auto';
      const ctaBtnEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
      const ctaVisible = Boolean(
        ctaBtnEl && !ctaBtnEl.hidden && !ctaBtnEl.classList.contains('is-idle-hidden'),
      );
      const maxHandBottom =
        validHandRects.length > 0
          ? Math.max(...validHandRects.map((r) => r.bottom))
          : 0;
      const isCompactPortraitHeight = vh <= 700;
      const isWarTacticalHand = state.visual.gameId === 'classic_war' && validHandRects.length > 0;
      const defaultLedgerBottomPx =
        state.visual.gameId === 'classic_war' && ctaVisible && !isWarTacticalHand
          ? 54
          : isCompactPortraitHeight
            ? 46
            : 52;
      const minLedgerBottomFloor = isWarTacticalHand ? 44 : isCompactPortraitHeight ? 46 : 50;
      const handBottomClearPx =
        state.visual.gameId === 'classic_war' && ctaVisible && !isWarTacticalHand
          ? defaultLedgerBottomPx
          : maxHandBottom > 0 && vh - maxHandBottom < defaultLedgerBottomPx + 24
            ? Math.max(
                minLedgerBottomFloor,
                Math.min(defaultLedgerBottomPx, Math.floor(vh - maxHandBottom - 26)),
              )
            : defaultLedgerBottomPx;
      humanLedgerEl.style.setProperty(
        'bottom',
        `calc(max(4px, var(--safe-bottom, 0px)) + ${handBottomClearPx}px)`,
        'important',
      );
      const isLeftHandedPortraitLedger = state.handedness === 'left';
      if (isLeftHandedPortraitLedger) {
        humanLedgerEl.style.setProperty('left', 'auto', 'important');
        humanLedgerEl.style.setProperty('right', 'max(8px, var(--safe-right, 0px))', 'important');
      } else {
        humanLedgerEl.style.left = 'max(8px, var(--safe-left, 0px))';
        humanLedgerEl.style.right = 'auto';
      }
      // Mirror fixed Portrait Mix Hand cleanly to the left wing ONLY when it is fixed (ctaVisible),
      // avoiding +8px offset on relative-positioned inline Mix Hand in other viewports/states!
      const portraitMixBtn = uiRoot.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
      if (portraitMixBtn) {
        if (isLeftHandedPortraitLedger && ctaVisible) {
          portraitMixBtn.style.setProperty('left', 'max(8px, var(--safe-left, 0px))', 'important');
          portraitMixBtn.style.setProperty('right', 'auto', 'important');
        } else {
          portraitMixBtn.style.removeProperty('left');
          portraitMixBtn.style.removeProperty('right');
        }
      }
      const tacticalEl = uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tactical');
      // [Stage 5 C2 — Gameplay s5c1_10b_gin_p448.png] Corridor-solve Gin `Pass Upcard` between `Sort` and
      // the 4-button `.parlor-utility-tray` (`[🃏][♫][🔍][≡]`) so its right edge NEVER clips the Card-Tracker icon!
      if (
        state.visual.gameId === 'gin_rummy' &&
        tacticalEl &&
        tacticalEl.querySelector('[data-testid="gin-pass-upcard"]')
      ) {
        const sortElG = uiRoot.querySelector<HTMLElement>('[data-testid="console-sort"]');
        const utilElG = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
        const sortRG = sortElG && !sortElG.hidden ? sortElG.getBoundingClientRect() : null;
        const utilRG = utilElG && !utilElG.hidden ? utilElG.getBoundingClientRect() : null;
        const isLeftG = state.handedness === 'left';
        const cLeftG = isLeftG
          ? utilRG && utilRG.width > 1 && utilRG.right < vw * 0.72
            ? Math.ceil(utilRG.right) + 6
            : Math.max(8, Math.ceil(safeInsets.left))
          : sortRG && sortRG.width > 1 && sortRG.right < vw * 0.6
            ? Math.ceil(sortRG.right) + 6
            : Math.max(8, Math.ceil(safeInsets.left));
        const cRightG = isLeftG
          ? sortRG && sortRG.width > 1 && sortRG.left > vw * 0.4
            ? Math.floor(sortRG.left) - 6
            : vw - Math.max(8, Math.ceil(safeInsets.right))
          : utilRG && utilRG.width > 1 && utilRG.left > vw * 0.25
            ? Math.floor(utilRG.left) - 6
            : vw - Math.max(8, Math.ceil(safeInsets.right));
        const cWG = Math.max(0, cRightG - cLeftG);
        const passW = Math.ceil(tacticalEl.getBoundingClientRect().width || 106);
        if (cWG >= passW + 4) {
          const midLeft = Math.max(cLeftG, Math.min(cRightG - passW, Math.round(cLeftG + (cWG - passW) * 0.5)));
          tacticalEl.style.setProperty('left', `${midLeft}px`, 'important');
          tacticalEl.style.setProperty('right', 'auto', 'important');
          tacticalEl.style.setProperty('transform', 'none', 'important');
          tacticalEl.style.setProperty('bottom', 'calc(var(--safe-bottom, 0px) + 1px)', 'important');
        } else {
          // Lift cleanly onto the right side directly ABOVE the bottom rail (`0px` overlap on `[♠]` AND `You · 0 pts`!)
          tacticalEl.style.setProperty('bottom', 'calc(50px + var(--safe-bottom, 0px))', 'important');
          tacticalEl.style.setProperty('transform', 'none', 'important');
          if (isLeftG) {
            tacticalEl.style.setProperty('left', 'max(10px, var(--safe-left, 0px))', 'important');
            tacticalEl.style.setProperty('right', 'auto', 'important');
          } else {
            tacticalEl.style.setProperty('left', 'auto', 'important');
            tacticalEl.style.setProperty('right', 'max(10px, var(--safe-right, 0px))', 'important');
          }
        }
      }
      const tacRect = tacticalEl?.getBoundingClientRect();
      // [BUG-C2-07 / s5c2_07_gin_p448] Measure ACTUAL live `.human-ledger-pill` top/bottom (respecting `--safe-bottom`
      // and Gin's `+68px` clearance) so bottom-rail `Pass Upcard` NEVER falsely clamps `You 0 · DW 39/71` to 112px!
      const liveLedgerR = humanLedgerEl.getBoundingClientRect();
      const ledgerBottomY =
        liveLedgerR.height > 1 ? liveLedgerR.bottom : vh - safeInsets.bottom - handBottomClearPx - 4;
      const ledgerTopY =
        liveLedgerR.height > 1 ? liveLedgerR.top : ledgerBottomY - 28;
      const tacSharesVerticalBand = Boolean(
        tacRect &&
          tacRect.width > 1 &&
          tacRect.top < ledgerBottomY - 2 &&
          tacRect.bottom > ledgerTopY + 2,
      );
      if (isLeftHandedPortraitLedger) {
        let leftEdgeLimit = 8;
        if (tacSharesVerticalBand && tacRect && tacRect.right < vw - 120) {
          leftEdgeLimit = Math.max(leftEdgeLimit, tacRect.right + 8);
        }
        const availLeft = Math.floor(vw - 8 - leftEdgeLimit);
        if (availLeft >= 112) {
          humanLedgerEl.style.maxWidth = `${availLeft}px`;
        }
      } else {
        let rightEdgeLimit = vw - 8;
        if (tacSharesVerticalBand && tacRect && tacRect.left > 120) {
          rightEdgeLimit = Math.min(rightEdgeLimit, tacRect.left - 8);
        }
        const availRight = Math.floor(rightEdgeLimit - 8);
        if (availRight >= 112) {
          humanLedgerEl.style.maxWidth = `${availRight}px`;
        }
      }
      }
    } else if (isCompactLandscapeQuickPos && !hideHandForTableCam && !isShowdown) {
      // Mobile Landscape 844x390 Side Wing:
      // - Casino Games: Right-wing `.poker-action-dock`/`.bj-wager-dock`/`.bj-action-dock` owns bottom-right (`right: 10px; width: ~236px`),
      //   so dock `.parlor-utility-tray` bottom-left & park `You · $980` strictly on the left wing (`0px` overlap!).
      // - Classic Games: Right-handed docks `You` beside left tools; Left-handed mirrors `You` to right wing.
      const utilTrayEl = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
      if (isCasinoLedgerGame && hasLiveCasinoDockEl) {
        const isLeftHandedLandCasino = state.handedness === 'left';
        if (utilTrayEl) {
          utilTrayEl.style.marginLeft = isLeftHandedLandCasino ? 'auto' : '0';
          utilTrayEl.style.marginRight = isLeftHandedLandCasino ? '0' : 'auto';
        }
        const ur = utilTrayEl?.getBoundingClientRect();
        const trayChildRects = utilTrayEl
          ? Array.from(
              utilTrayEl.querySelectorAll<HTMLElement>(
                '.console-tool-btn, .console-tool-btn__badge',
              ),
            )
              .map((el) => el.getBoundingClientRect())
              .filter((r) => r.width > 1 && r.height > 1)
          : [];
        humanLedgerEl.style.top = 'auto';
        // [Stage 7 BUG-UI-42 / R1REG-11] Flush bottom: var(--safe-bottom) so 44px flex-centered
        // Landscape `.human-ledger-pill` aligns dead-center with `[🃏 $75]` & `[♦ A-7 Suited]` (zero top-line jam!)
        humanLedgerEl.style.setProperty('bottom', 'var(--safe-bottom, 0px)', 'important');
        if (isLeftHandedLandCasino) {
          const minChildLeft =
            trayChildRects.length > 0
              ? Math.min(...trayChildRects.map((r) => Math.floor(r.left)))
              : vw;
          const maxChildRight =
            trayChildRects.length > 0
              ? Math.max(...trayChildRects.map((r) => Math.ceil(r.right)))
              : 0;
          const measuredTrayW = Math.max(
            Math.ceil(ur?.width ?? 0),
            maxChildRight > minChildLeft ? maxChildRight - minChildLeft : 0,
            240,
          );
          const trayLeft =
            ur && ur.width > 1 && ur.left > vw * 0.45
              ? Math.min(Math.floor(ur.left), minChildLeft, Math.floor(vw - safeInsets.right - measuredTrayW)) - 12
              : Math.floor(vw - safeInsets.right - measuredTrayW) - 12;
          humanLedgerEl.style.setProperty('left', 'auto', 'important');
          humanLedgerEl.style.setProperty('right', `${Math.max(120, vw - trayLeft)}px`, 'important');
          humanLedgerEl.style.maxWidth = `${Math.max(118, Math.min(200, Math.floor(trayLeft - 270)))}px`;
        } else {
          // [Auditor BUG-S3-C4-UI-01 P0 Fix] Measure true right edge of `[♠ 302 | 🔍 | ☰]` INCLUDING `302` badge
          // AND `--safe-left` punch-hole padding (never falling back to stale `164px` that buried `"You"` in BJ!)
          const maxChildRight =
            trayChildRects.length > 0
              ? Math.max(...trayChildRects.map((r) => Math.ceil(r.right)))
              : 0;
          const trayRight =
            ur && ur.width > 1 && ur.left < vw * 0.35 && ur.right < vw * 0.62
              ? Math.max(Math.ceil(ur.right), maxChildRight) + 8
              : ur && ur.width > 1
                ? Math.ceil(safeInsets.left + Math.ceil(ur.width) + 12)
                : Math.ceil(safeInsets.left + 196);
          humanLedgerEl.style.setProperty('right', 'auto', 'important');
          humanLedgerEl.style.setProperty('left', `${trayRight}px`, 'important');
          humanLedgerEl.style.maxWidth = `${Math.max(108, Math.min(196, Math.floor(vw - 270 - trayRight)))}px`;
        }
      } else {
      humanLedgerEl.style.top = 'auto';
      // [Stage 7 BUG-UI-52] Flush bottom: var(--safe-bottom) matching 44px Sort & Utility Tray centerline!
      humanLedgerEl.style.setProperty('bottom', 'var(--safe-bottom, 0px)', 'important');
      const mixBtnClean = uiRoot.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
      if (mixBtnClean) {
        mixBtnClean.style.removeProperty('left');
        mixBtnClean.style.removeProperty('right');
      }
      const ctaBtnLandEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
      const sortBtnEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-sort"]');
      const mixBtnEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
      if (state.handedness === 'left') {
        // [Stage 7 BUG-UI-51 (`r2p_08_lh_poker_l998.png`)] Include `utilTrayEl` & its child rects when
        // measuring right-docked Landscape tools on CPU turns (before Hero's Casino dock mounts) so
        // `Maximilian · $125,000` NEVER collides with `[🃏 $75 | ✋ | ♫ | 🔍 | ≡]`!
        let rightToolLeft = vw;
        for (const toolEl of [sortBtnEl, mixBtnEl, utilTrayEl]) {
          if (!toolEl || toolEl.hidden || toolEl.classList.contains('is-idle-hidden')) continue;
          const target =
            toolEl.querySelector<HTMLElement>('.console-tool-btn__plate') ?? toolEl;
          const tr = target.getBoundingClientRect();
          if (tr.width > 1 && tr.bottom > vh - 64 && tr.left > vw * 0.45) {
            rightToolLeft = Math.min(rightToolLeft, Math.floor(tr.left));
          }
          if (toolEl === utilTrayEl) {
            const urAll = utilTrayEl.getBoundingClientRect();
            if (urAll.width > 1 && urAll.left > vw * 0.45) {
              rightToolLeft = Math.min(rightToolLeft, Math.floor(urAll.left));
            }
            utilTrayEl
              .querySelectorAll<HTMLElement>('.console-tool-btn, .console-tool-btn__badge')
              .forEach((childEl) => {
                const cr = childEl.getBoundingClientRect();
                if (cr.width > 1 && cr.height > 1 && cr.left > vw * 0.45) {
                  rightToolLeft = Math.min(rightToolLeft, Math.floor(cr.left));
                }
              });
            if (isCasinoLedgerGame) {
              rightToolLeft = Math.min(rightToolLeft, Math.floor(vw - safeInsets.right - 252));
            }
          }
        }
        humanLedgerEl.style.setProperty('left', 'auto', 'important');
        humanLedgerEl.style.setProperty(
          'right',
          rightToolLeft < vw ? `${Math.max(10, vw - rightToolLeft + 12)}px` : 'max(10px, var(--safe-right, 0px))',
          'important',
        );
        humanLedgerEl.style.maxWidth =
          state.visual.gameId === 'classic_war' && rightToolLeft >= vw
            ? `${Math.min(264, Math.round(vw * 0.32))}px`
            : `${Math.min(200, Math.round(vw * 0.25))}px`;
      } else {
        let leftToolRight = 0;
        for (const toolEl of [ctaBtnLandEl, sortBtnEl, mixBtnEl, utilTrayEl]) {
          if (!toolEl || toolEl.hidden || toolEl.classList.contains('is-idle-hidden')) continue;
          const target =
            toolEl.querySelector<HTMLElement>('.console-tool-btn__plate') ?? toolEl;
          const tr = target.getBoundingClientRect();
          if (tr.width > 1 && tr.bottom > vh - 64 && tr.right < vw * 0.45) {
            leftToolRight = Math.max(leftToolRight, Math.ceil(tr.right));
          }
        }
        humanLedgerEl.style.right = 'auto';
        humanLedgerEl.style.left =
          leftToolRight > 0 ? `${leftToolRight + 10}px` : 'max(10px, var(--safe-left, 0px))';
        humanLedgerEl.style.maxWidth =
          state.visual.gameId === 'classic_war' && leftToolRight === 0
            ? `${Math.min(264, Math.round(vw * 0.32))}px`
            : `${Math.min(200, Math.round(vw * 0.25))}px`;
      }
      }
    } else if (isDesktopScreen && !hideHandForTableCam && !isShowdown) {
      const mixBtnCleanDesk = uiRoot.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
      if (mixBtnCleanDesk) {
        mixBtnCleanDesk.style.removeProperty('left');
        mixBtnCleanDesk.style.removeProperty('right');
      }
      // Desktop (1280x800): position `You` strictly right of bottom-left `Sort`/`Mix Hand`/`[Cards|Hint|Log]` or left-handed CTA (0px overlap!)
      const ctaBtnDeskEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
      const sortBtnEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-sort"]');
      const mixBtnEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
      const utilTrayEl = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
      let leftToolRight = 0;
      for (const toolEl of [ctaBtnDeskEl, sortBtnEl, mixBtnEl, utilTrayEl]) {
        if (!toolEl || toolEl.hidden || toolEl.classList.contains('is-idle-hidden')) continue;
        const tr = toolEl.getBoundingClientRect();
        if (tr.width > 1 && tr.bottom > vh - 84 && tr.right < vw * 0.52) {
          leftToolRight = Math.max(leftToolRight, Math.ceil(tr.right));
        }
      }
      if (leftToolRight > 0) {
        const curRect = humanLedgerEl.getBoundingClientRect();
        if (curRect.bottom > vh - 96 && curRect.left < leftToolRight + 8) {
          humanLedgerEl.style.left = `${leftToolRight + 12}px`;
        }
      }
    }
  }

  const liveCameraPreset =
    state.activeCameraPreset ??
    (typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? null) : null);
  const liveCameraFocusSeat =
    typeof document !== 'undefined' ? document.body?.dataset.cameraFocusSeat ?? null : null;
  const isMacroFeltCam =
    (liveCameraPreset === 'macro_felt' ||
      liveCameraPreset === 'table_showcase_overhead' ||
      liveCameraPreset === 'overhead_set_showcase' ||
      liveCameraPreset === 'split_screen_duel') &&
    !isTableCam &&
    !isShowdown;
  const isCloseUpReactionCam = liveCameraPreset === 'close_up_rival' && !isTableCam && !isShowdown;
  const isRivalPanIsoCam = liveCameraPreset === 'rival_pan_iso' && !isTableCam && !isShowdown;

  const isLeftHandedPortrait = isPortraitQuickPos && state.handedness === 'left';
  const qrToggle = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
  if (qrToggle) {
    if (isPortraitQuickPos) {
      qrToggle.style.top = 'calc(var(--cornice-bottom, calc(52px + var(--safe-top, 0px))) + 4px)';
      qrToggle.style.bottom = 'auto';
      qrToggle.style.left = isLeftHandedPortrait ? 'auto' : 'max(6px, var(--safe-left, 0px))';
      qrToggle.style.right = isLeftHandedPortrait ? 'max(6px, var(--safe-right, 0px))' : 'auto';
    } else if (isCompactLandscapeQuickPos) {
      qrToggle.style.top = 'calc(max(6px, var(--safe-top, 0px)) + 48px)';
      qrToggle.style.bottom = 'auto';
      qrToggle.style.left = 'max(8px, var(--safe-left, 0px))';
      qrToggle.style.right = 'auto';
    } else {
      qrToggle.style.top = 'calc(max(8px, var(--safe-top, 0px)) + 52px)';
      qrToggle.style.bottom = 'auto';
      qrToggle.style.left = 'max(10px, var(--safe-left, 0px))';
      qrToggle.style.right = 'auto';
    }
  }
  const qrDrawer = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]');
  if (qrDrawer) {
    if ((isTableCam || isCloseUpReactionCam || isMacroFeltCam || isShowdown) && quickReactionDrawerOpen) {
      // Auto-close [💬] whenever Table-Cam / closeup / macro hides it via CSS so `isQuickReactionDrawerOpen()` never stays stuck true!
      closeQuickReactionDrawerDom(uiRoot);
    }
    qrDrawer.style.maxHeight = '';
    qrDrawer.style.overflowY = '';
    qrDrawer.style.maxWidth = '';
    if (isPortraitQuickPos) {
      qrDrawer.style.top = 'calc(var(--cornice-bottom, calc(52px + var(--safe-top, 0px))) + 52px)';
      qrDrawer.style.bottom = 'auto';
      qrDrawer.style.left = isLeftHandedPortrait ? 'auto' : 'max(10px, var(--safe-left, 0px))';
      qrDrawer.style.right = isLeftHandedPortrait ? 'max(10px, var(--safe-right, 0px))' : 'auto';
    } else if (isCompactLandscapeQuickPos) {
      qrDrawer.style.top = 'calc(max(6px, var(--safe-top, 0px)) + 96px)';
      qrDrawer.style.bottom = 'auto';
      qrDrawer.style.left = 'max(8px, var(--safe-left, 0px))';
      qrDrawer.style.right = 'auto';
    } else {
      qrDrawer.style.top = 'calc(max(8px, var(--safe-top, 0px)) + 100px)';
      qrDrawer.style.bottom = 'auto';
      qrDrawer.style.left = 'max(10px, var(--safe-left, 0px))';
      qrDrawer.style.right = 'auto';
    }
    // Keep opened Quick Reactions drawer strictly clear of its own [💬] toggle, visible rival ears/faces,
    // Portrait [◎] Table-Cam, AND strictly inside the viewport (zero clipped bottom/top/right phrases on 360x660 / 844x390)!
    if (!qrDrawer.hidden && vw > 0 && vh > 0) {
      const qrToggleRect = qrToggle?.getBoundingClientRect();
      const baseDrawerTop = isPortraitQuickPos ? 102 : isCompactLandscapeQuickPos ? 96 : 100;
      const minDrawerTop =
        qrToggleRect && qrToggleRect.height > 1
          ? Math.max(baseDrawerTop, Math.ceil(qrToggleRect.bottom) + 4)
          : baseDrawerTop;
      const qrRect = qrDrawer.getBoundingClientRect();
      if (qrRect.width > 1 && qrRect.height > 1) {
        if (qrRect.width > vw - 16) {
          qrDrawer.style.maxWidth = `${Math.max(180, vw - 16)}px`;
        }
        const heads = (state.seatProjections ?? [])
          .filter((p) => !p.isOffscreenLeft && !p.isOffscreenRight)
          .map((p) => {
            const s = p.safeHeadRect ?? p.headBounds;
            return {
              left: s.minX - 6,
              top: s.minY - 26,
              right: s.maxX + 6,
              bottom: s.maxY + 6,
            };
          });
        const tcBtnEl =
          isPortraitQuickPos && typeof document !== 'undefined'
            ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"]')
            : null;
        const tcRawRect = tcBtnEl?.getBoundingClientRect();
        const tcObs =
          tcRawRect && tcRawRect.width > 1 && tcRawRect.height > 1
            ? {
                left: tcRawRect.left - 4,
                top: tcRawRect.top - 4,
                right: tcRawRect.right + 4,
                bottom: tcRawRect.bottom + 4,
              }
            : null;
        const overlappingHeads = heads.filter((h) => rectsOverlap(qrRect, h, 0));
        const hitsHead = overlappingHeads.length > 0;
        const hitsTableCam = Boolean(tcObs && rectsOverlap(qrRect, tcObs, 0));
        const handCeilingQr =
          validHandRects.length > 0 && minHandY < vh ? Math.floor(minHandY - 12) : vh - 12;
        const effectiveMaxBottom = Math.min(
          vh - 10,
          isCompactLandscapeQuickPos ? vh - 10 : Math.max(minDrawerTop + 132, handCeilingQr),
        );
        let finalTop = Math.max(minDrawerTop, Math.round(qrRect.top));
        if (hitsHead || hitsTableCam) {
          let clearTop = minDrawerTop;
          if (hitsTableCam && tcObs) {
            clearTop = Math.max(clearTop, Math.ceil(tcObs.bottom) + 8);
          }
          if (hitsHead) {
            clearTop = Math.max(
              clearTop,
              Math.ceil(Math.max(...overlappingHeads.map((h) => h.bottom))) + 8,
            );
          } else if (heads.length > 0 && clearTop > minDrawerTop) {
            // If dropping below [◎] would land on a rival's head/ears, clear the head too!
            const droppedCand = {
              left: qrRect.left,
              top: clearTop,
              right: qrRect.right,
              bottom: clearTop + qrRect.height,
            };
            const hitHeadsAfterDrop = heads.filter((h) => rectsOverlap(droppedCand, h, 0));
            if (hitHeadsAfterDrop.length > 0) {
              clearTop = Math.max(
                clearTop,
                Math.ceil(Math.max(...hitHeadsAfterDrop.map((h) => h.bottom))) + 8,
              );
            }
          }
          const safeTop = Math.max(
            minDrawerTop,
            Math.min(effectiveMaxBottom - Math.ceil(qrRect.height), clearTop),
          );
          if (isPortraitQuickPos || safeTop > qrRect.top) {
            finalTop = safeTop;
            qrDrawer.style.top = `${finalTop}px`;
            qrDrawer.style.bottom = 'auto';
          }
        }
        // Unconditional top + bottom viewport clamp so Tier-2 never clips off 844x390 Landscape or 360x660 Portrait
        // (whether top-anchored on Desktop OR bottom-anchored via app.css `@media` on mobile)!
        if (qrRect.top < minDrawerTop) {
          const maxAvailFromBottom = Math.max(112, Math.floor(vh - minDrawerTop - 14));
          if (Math.ceil(qrRect.height) > maxAvailFromBottom) {
            qrDrawer.style.maxHeight = `${maxAvailFromBottom}px`;
            qrDrawer.style.overflowY = 'auto';
          }
        }
        if (finalTop + Math.ceil(qrRect.height) > vh - 10) {
          const pulledUpTop = Math.max(minDrawerTop, vh - 10 - Math.ceil(qrRect.height));
          if (pulledUpTop !== finalTop) {
            finalTop = pulledUpTop;
            qrDrawer.style.top = `${finalTop}px`;
            qrDrawer.style.bottom = 'auto';
          }
          const availHeight = Math.max(112, vh - 10 - finalTop);
          if (Math.ceil(qrRect.height) > availHeight) {
            qrDrawer.style.maxHeight = `${availHeight}px`;
            qrDrawer.style.overflowY = 'auto';
          }
        }
      }
    }
  }

  // 2. Hard Face-Protection HUD Solver for .seat-medallion anchors:
  //    Consumes Graphics' un-eroded `safeHeadRect` (or full `headBounds`) + optional `safeNameplateAnchor` + `heldFanRect`,
  //    and HARD-REJECTS any placement overlapping ANY rival head/face, held card fan, foreground hand, top chrome, or other medallion!
  //    During `macro_felt`, fade medallions cleanly away so low-angle card clashes & 3D War chips are 100% unobstructed;
  //    during `close_up_rival` reaction cuts, dock the focused rival cleanly as a broadcast lower-third (NEVER on nose/face)!
  const projections = (state.seatProjections ?? []) as SeatScreenProjectionExt[];
  const projByPlayerId = new Map(projections.map((p) => [p.playerId, p]));
  const projByCompass = new Map(projections.map((p) => [p.compass, p]));

  const allMedallionAnchors = Array.from(
    uiRoot.querySelectorAll<HTMLElement>('.seat-medallion-anchor'),
  );
  const hasExactFocusSeatMatch = Boolean(
    isCloseUpReactionCam &&
      liveCameraFocusSeat &&
      allMedallionAnchors.some(
        (a) =>
          a.dataset.seatPlayerId === liveCameraFocusSeat ||
          a.getAttribute('data-seat-compass-6max') === liveCameraFocusSeat,
      ),
  );
  allMedallionAnchors.forEach((anchor) => {
    anchor.classList.toggle('is-macro-hidden', isMacroFeltCam);
    if (isMacroFeltCam) {
      anchor.style.opacity = '0';
      anchor.style.pointerEvents = 'none';
    } else if (isCloseUpReactionCam) {
      const comp = anchor.dataset.seatCompass ?? '';
      const comp6 = anchor.getAttribute('data-seat-compass-6max') ?? '';
      const pid = anchor.dataset.seatPlayerId ?? '';
      const isFocusedSeat = Boolean(
        liveCameraFocusSeat &&
          (hasExactFocusSeatMatch
            ? pid === liveCameraFocusSeat || comp6 === liveCameraFocusSeat
            : comp === liveCameraFocusSeat),
      );
      anchor.classList.toggle('is-reaction-lower-third', false);
      if (isFocusedSeat) {
        // [R8 rv02_aquarium_cleo_closeup_p390] Park focused rival nameplate cleanly in the upper sky band
        // (`y <= 0.24 * vh`), clearing any stale `.is-offscreen` from Hero 6-Max wing view, NEVER at `bottom: 28px`!
        const closeUpSkyTop =
          vh > 0 && vh < 540 && vw > vh
            ? 48
            : vw > 0 && vw < 760 && vh >= 540
              ? Math.max(54, Math.min(Math.floor(vh * 0.24) - 28, 60))
              : 56;
        anchor.classList.remove('is-offscreen');
        anchor.style.opacity = '';
        anchor.style.pointerEvents = '';
        anchor.style.top = `${closeUpSkyTop}px`;
        anchor.style.bottom = 'auto';
        anchor.style.left = '50%';
        anchor.style.right = 'auto';
        anchor.style.transform = 'translateX(-50%)';
      } else {
        anchor.style.opacity = '0';
        anchor.style.pointerEvents = 'none';
      }
    } else {
      anchor.classList.remove('is-reaction-lower-third', 'is-cornice-docked');
      anchor.style.opacity = '';
      anchor.style.pointerEvents = '';
      if (anchor.style.bottom === 'auto') {
        anchor.style.bottom = '';
      }
    }
  });

  const resolvedMedallionRects = new Map<
    HTMLElement,
    { left: number; top: number; right: number; bottom: number }
  >();

  if (vw > 0 && vh > 0 && projections.length > 0 && !isMacroFeltCam && !isCloseUpReactionCam) {
    const isShortLandscape = vh < 540 && vw > vh;
    const isPortraitView = vw < 760 && vh >= 540;
    const isCasinoTableEarly =
      state.visual.gameId === 'poker_holdem' || state.visual.gameId === 'blackjack';
    const isPoker6MaxTable =
      state.visual.gameId === 'poker_holdem' && state.visual.rivals.length >= 4;
    // Enforce strict horizontal viewport clamping (`8px` standard; `4px` on tight 844x390 6-Max so Shelldon clears head + POT bug cleanly!)
    const edgeMarginX = isShortLandscape && isPoker6MaxTable ? 4 : 8;
    // Detect whether Portrait 6-Max off-screen wing rails are active (so North pins cleanly into Row-1 `y ≈ 60..84px`
    // while wing rails start strictly below North at `y >= 96px` — ZERO collision across rv04..rv08!).
    // When ALL 5 seats are projected on-screen (zero wing rails), keep legacy `minTop = 84` below Portrait banter.
    const portrait6MaxOffscreenWingCounts = (() => {
      let left = 0;
      let right = 0;
      let visibleEastHeadMinY = Infinity;
      let visibleWestHeadMinY = Infinity;
      if (!isPortraitView || !isPoker6MaxTable || isTableCam) {
        return { left, right, visibleEastHeadMinY, visibleWestHeadMinY };
      }
      for (const r of state.visual.rivals) {
        if (isRivalSeatDeparted(state.visual, r)) continue;
        const comp = (r.seatCompass ?? r.compass) as SeatCompass;
        if (comp !== 'west' && comp !== 'east') continue;
        const p = projByPlayerId.get(r.playerId);
        const off = !p || isPortrait6MaxSideClippedOffscreen(p, vw, true);
        if (off) {
          if (comp === 'west') left += 1;
          else right += 1;
        } else if (p) {
          const sh = p.safeHeadRect ?? p.headBounds;
          if (comp === 'east') visibleEastHeadMinY = Math.min(visibleEastHeadMinY, sh.minY);
          else visibleWestHeadMinY = Math.min(visibleWestHeadMinY, sh.minY);
        }
      }
      return { left, right, visibleEastHeadMinY, visibleWestHeadMinY };
    })();
    const rightWingNeedsUpperSkyClearance =
      portrait6MaxOffscreenWingCounts.right > 0 &&
      portrait6MaxOffscreenWingCounts.visibleEastHeadMinY < 165;
    const hasPortrait6MaxWingRails =
      isPortraitView &&
      isPoker6MaxTable &&
      !isTableCam &&
      (portrait6MaxOffscreenWingCounts.left > 0 || portrait6MaxOffscreenWingCounts.right > 0);
    // Reserve Row 0 (y < 50) on Portrait phones strictly for the top bar ([Home] | [Pairs/Hint/Log] | [Angle | Gear])!
    // On Portrait 6-Max Hold'em WITH off-screen wing rails (rv04..rv08), give North its own exclusive Row-1 sky band
    // at `y = 56..86px` so left/right wing rails start strictly BELOW North (`y >= 96px`) with ZERO overlap!
    // On Compact Landscape (844x390), allow minTop=2 so centered top-rail nameplates clear tall mule/cat ears!
    // On Desktop (>= 960x540), enforce >= 12px top margin so North nameplates (e.g. Gin 1280x800) never hug the top edge!
    const minTop =
      hasPortrait6MaxWingRails
        ? safeInsets.corniceBottom + 4
        : isPortraitView && isPoker6MaxTable && !isTableCam
          ? safeInsets.corniceBottom + 32
          : isPortraitView
            ? safeInsets.corniceBottom + 2
            : isShortLandscape
              ? isPoker6MaxTable && vh >= 420
                ? 6
                : 2
              : (isPoker6MaxTable ||
                    (state.visual.gameId === 'blackjack' && state.visual.rivals.length >= 2)) &&
                  !isTableCam
                ? 10
                : 12;
    const handCeiling =
      validHandRects.length > 0 && !hideHandForTableCam ? Math.floor(minHandY - 8) : vh - 48;
    const rawMaxMedallionBottom = Math.max(
      minTop + 44,
      Math.min(
        handCeiling,
        isPortraitView
          ? Math.floor(vh * 0.62)
          : isShortLandscape
            ? Math.floor(vh * 0.68)
            : Math.floor(vh * 0.62),
      ),
    );
    // [R8 rv02 + R9 d07 / p4_14]
    // - During `rival_pan_iso`, clamp rival nameplates strictly inside the upper sky band (`y <= 0.24 * vh`).
    // - On `844x390` Landscape 6-Max Poker (`d07` / `p4_14`), clamp EVERY seat nameplate strictly to the upper sky/head band
    //   (`top <= 0.24 * vh = 93px`, `bottom <= 0.24 * vh + 20 = 113px`) so Hector/Glimmer NEVER drop onto the table,
    //   Hero's red hole cards (`y ≈ 215px`), or Glimmer's hands/cards (`y ≈ 165px`)!
    const maxMedallionBottom = isRivalPanIsoCam
      ? Math.min(rawMaxMedallionBottom, Math.max(minTop + 30, Math.floor(vh * 0.24)))
      : isShortLandscape && isPoker6MaxTable && !isTableCam
        ? Math.min(rawMaxMedallionBottom, Math.max(minTop + 30, Math.floor(vh * 0.24) + 20))
        : rawMaxMedallionBottom;
    const topBarMaxY = isShortLandscape ? 46 : isPortraitView ? safeInsets.corniceBottom + 36 : 56;

    type ScreenRect = { left: number; top: number; right: number; bottom: number };
    const topBarObstacles: ScreenRect[] = [];
    const uiObstacles: ScreenRect[] = [];
    const pushDomObstacle = (
      sel: string,
      includeInTopBar = true,
      searchGlobal = false,
      extraPad = 0,
    ) => {
      const els = searchGlobal
        ? document.querySelectorAll<HTMLElement>(sel)
        : uiRoot.querySelectorAll<HTMLElement>(sel);
      for (const el of els) {
        if (!el || el.hidden) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          const rect = {
            left: r.left - extraPad,
            top: r.top - extraPad,
            right: r.right + extraPad,
            bottom: r.bottom + extraPad,
          };
          uiObstacles.push(rect);
          if (includeInTopBar && r.top < topBarMaxY) {
            topBarObstacles.push(rect);
          }
        }
      }
    };
    pushDomObstacle('[data-testid="pin-home"]', true);
    pushDomObstacle(
      '[data-testid="quick-react-toggle"]',
      isCasinoTableEarly ? true : !isShortLandscape,
      false,
      isCasinoTableEarly ? 4 : 0,
    );
    pushDomObstacle('[data-testid="chat-toggle-btn"]', true, false, 4);
    pushDomObstacle('[data-testid="parlor-utility-tray"]', true);
    pushDomObstacle('[data-testid="console-pairs-tracker"]', true);
    pushDomObstacle('[data-testid="console-hint"]', true);
    pushDomObstacle('[data-testid="console-log"]', true);
    pushDomObstacle(
      '[data-testid="camera-view-btn"]',
      true,
      false,
      isShortLandscape || isCasinoTableEarly ? 4 : 0,
    );
    pushDomObstacle(
      '[data-testid="pin-folio"]',
      true,
      false,
      isShortLandscape || isCasinoTableEarly ? 4 : 0,
    );
    pushDomObstacle(
      '[data-testid="human-ledger-pill"]',
      !isShortLandscape,
      false,
      isCasinoTableEarly && isDesktopScreen ? 6 : 0,
    );
    pushDomObstacle('[data-testid="parlor-thumb-console"]', false);
    pushDomObstacle('[data-testid="bc-table-cam-tally"]', false, true, 6);
    pushDomObstacle(
      '[data-testid="bc-tablecam-btn"], [data-testid="bc-table-cam-btn"], [data-testid="table-cam-toggle"], .bc-tablecam-btn, .table-cam-toggle',
      true,
      true,
      isShortLandscape ? 4 : isDesktopScreen && isCasinoTableEarly ? 16 : 12,
    );
    if (!isPortraitView) {
      pushDomObstacle(
        '[data-testid="bc-banter-rail"], [data-testid="bc-banter"], .bc-banter',
        true,
        true,
        isShortLandscape ? 4 : 6,
      );
    }
    pushDomObstacle('[data-testid="bc-climax-chyron"]', true, true, 4);
    pushDomObstacle(
      '[data-testid="bc-game-bug"]',
      true,
      true,
      isDesktopScreen && isCasinoTableEarly ? 14 : isShortLandscape ? 12 : 4,
    );
    if (isShortLandscape && isCasinoTableEarly) {
      pushDomObstacle(
        '.parlor-top-cornice__bridge, [data-testid="game-context-pill"]',
        true,
        true,
        12,
      );
    }
    // [North Star Q6 + Stage 4 Broadcast Obstacles] Guard Broadcast TV multi-feed overlays (#broadcast-root) via querySelectorAll
    pushDomObstacle('[data-testid="bc-live-bug"]', true, true, 4);
    pushDomObstacle('.bc-channel-bug, [data-testid="bc-channel-bug"], .bc-tv-stat-card, [data-testid="bc-tv-stat-card"]', true, true, 6);
    pushDomObstacle('[data-testid="bc-pip-cam"]', true, true, 6);
    pushDomObstacle('[data-testid="bc-dual-monitors"]', true, true, 6);
    pushDomObstacle('[data-testid="bc-action-statement"]', true, true, 6);
    pushDomObstacle('[data-testid="bc-split-screen-seam"]', false, true, 4);
    pushDomObstacle('[data-testid="bc-waveform-banner"]', false, true, 4);
    pushDomObstacle('[data-testid="bc-split-card-primary"]', false, true, 4);
    pushDomObstacle('[data-testid="bc-split-card-secondary"]', false, true, 4);
    pushDomObstacle('[data-testid="bc-split-ticker"]', false, true, 4);
    pushDomObstacle('[data-testid="poker-bet-drawer"].is-open', false, false, 4);
    pushDomObstacle('.poker-wing-rail:not([hidden])', false, false, 6);
    pushDomObstacle('.poker-wing-chip:not([hidden])', false, false, 6);
    pushDomObstacle('.seat-edge-cue:not(.is-hidden)', false, false, 6);
    const chromeRootForObs = uiRoot.querySelector<HTMLElement>('.parlor-table-chrome');
    if (isShortLandscape && chromeRootForObs?.dataset.hasNorth !== '1') {
      pushDomObstacle('[data-testid="turn-whisper-pill"]', true);
    }

    // [BUG-067 / BUG-068 / R7 rv04..rv10] Hard-reserved corner chrome guards on Casino tables (Poker 6-Max & Blackjack)
    // so West/NW/NE/East nameplates NEVER stab `[🏠]`, `[💬]`, `[📹 TV ⚙]`, `[◎]`, `BLINDS/POT`, or Desktop `You • $1,000`!
    if (isCasinoTableEarly && !isTableCam) {
      const cb = safeInsets.corniceBottom;
      const casinoCornerGuards: ScreenRect[] = isPortraitView
        ? [
            { left: 0, top: 0, right: vw, bottom: cb },
            // [Auditor BUG-S3-C5-07] Guard BOTH top-left `[💬]` AND top-right `[◎]` Overhead Cam using live `safeInsets.corniceBottom`
            // so `♦ Sunny · $490 · BB` & `♦ Cleo · $2,450 · BB` NEVER overlap `[◎]` (`x ≈ 395..438, y ≈ 105..148`) during Head-Turn POV pan!
            { left: 0, top: 0, right: 62, bottom: cb + 56 },
            { left: Math.max(0, vw - 136), top: 0, right: vw, bottom: cb + 4 },
            { left: Math.max(0, vw - 66), top: 0, right: vw, bottom: cb + 58 },
            ...(isPoker6MaxTable && !hasPortrait6MaxWingRails
              ? [{ left: 48, top: Math.max(38, cb - 14), right: vw - 8, bottom: cb + 30 }]
              : []),
            // Reserve left/right wing-rail corridors strictly below North (`y >= 94px`) when off-screen wings are active!
            ...(hasPortrait6MaxWingRails && portrait6MaxOffscreenWingCounts.left > 0
              ? [
                  {
                    left: 0,
                    top: 94,
                    right: Math.min(164, Math.round(vw * 0.45)),
                    bottom: 94 + portrait6MaxOffscreenWingCounts.left * 22 + 8,
                  },
                ]
              : []),
            ...(hasPortrait6MaxWingRails && portrait6MaxOffscreenWingCounts.right > 0
              ? rightWingNeedsUpperSkyClearance
                ? [
                    // [rs_01 / rs_02] When `east_far` (Hank) is on-screen with head at y ≈ 114px, reserve upper-right sky
                    // (`y = 52..78px`, strictly below `[🎥 TV ⚙]` & above Hank's forehead!) for `Shelldon • FOLD ►`!
                    {
                      left: Math.max(0, vw - Math.min(132, Math.round(vw * 0.38))),
                      top: 52,
                      right: vw,
                      bottom: 52 + portrait6MaxOffscreenWingCounts.right * 22 + 4,
                    },
                  ]
                : [
                    {
                      left: Math.max(0, vw - Math.min(164, Math.round(vw * 0.45))),
                      top: 94,
                      right: vw,
                      bottom: 94 + portrait6MaxOffscreenWingCounts.right * 22 + 8,
                    },
                  ]
              : []),
          ]
        : isShortLandscape
          ? [
              { left: 0, top: 0, right: 58, bottom: 96 },
              { left: Math.max(0, vw - 124), top: 0, right: vw, bottom: 46 },
              // [Graphics #1 c5_14_aquarium_6max_l998] Hard-guard top-center `$25/$50 · POT $175 · PRE` bridge bay
              // on 6-Max Poker so `Cleo · $2,450 · BB` (`west_far`) NEVER overlaps the pot/blinds pill (keeping 1P/4P BJ Dealer paired!)
              ...(isPoker6MaxTable
                ? [{ left: Math.round(vw * 0.34), top: 0, right: Math.round(vw * 0.66), bottom: 44 }]
                : []),
            ]
          : (() => {
              const liveCamEl =
                typeof document !== 'undefined'
                  ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"], .bc-tablecam-btn')
                  : null;
              const liveCamRect =
                liveCamEl && !liveCamEl.hidden ? liveCamEl.getBoundingClientRect() : null;
              const desktopCamIsRight = Boolean(
                liveCamRect && liveCamRect.width > 4 && liveCamRect.left >= vw * 0.5,
              );
              // Keep `[SHOE/BLINDS]` right-top broadcast bug in `uiObstacles` ONLY (never poisoning `topBarObstacles`
              // so `east_near` Glimmer on Desktop 4P Blackjack anchors directly above Glimmer below `y = 88px`!).
              uiObstacles.push({ left: Math.max(0, vw - 310), top: 48, right: vw, bottom: 86 });
              if (desktopCamIsRight) {
                uiObstacles.push({
                  left: Math.max(0, vw - 92),
                  top: 84,
                  right: vw,
                  bottom: Math.round(vh * 0.56),
                });
              }
              return [
                { left: 0, top: 0, right: Math.min(280, Math.round(vw * 0.25)), bottom: 60 },
                { left: 0, top: 52, right: 58, bottom: 106 },
                // [Auditor BUG-S3-C3-UI-04 / WIDE-02] Hard-reserve top-center Desktop BLINDS/POT bug (`>= 14px` clear below y=50!)
                { left: Math.max(0, Math.round(vw * 0.5 - 245)), top: 0, right: Math.min(vw, Math.round(vw * 0.5 + 245)), bottom: 64 },
                { left: Math.max(0, vw - 176), top: 0, right: vw, bottom: 56 },
                ...(desktopCamIsRight
                  ? [{ left: Math.max(0, vw - 135), top: 0, right: vw, bottom: 146 }]
                  : []),
              ];
            })();
      for (const cg of casinoCornerGuards) {
        uiObstacles.push(cg);
        topBarObstacles.push(cg);
      }
    }

    if (topBarObstacles.length === 0) {
      topBarObstacles.push(
        { left: 6, top: 6, right: 54, bottom: 52 },
        { left: vw - 130, top: 6, right: vw - 6, bottom: 52 },
      );
      uiObstacles.push(...topBarObstacles);
    }

    // Strict, un-eroded head protection rects (+4px breathing halo around full safeHeadRect / headBounds).
    // In Overhead Table-Cam (`isTableCam`), rival characters are hidden above the felt so vanished-chair head boxes
    // must NOT push rim medallions down into the middle of the playing felt!
    const headProtectionPad = isShortLandscape ? 1 : 4;
    const protectedHeadRects: Array<{
      playerId: string;
      compass: SeatCompass;
      raw: ScreenRect;
      rect: ScreenRect;
    }> =
      isTableCam
        ? []
        : projections
            .filter((p) => !p.isOffscreenLeft && !p.isOffscreenRight)
            .map((p) => {
              const src = p.safeHeadRect ?? p.headBounds;
              const raw: ScreenRect = {
                left: src.minX,
                top: src.minY,
                right: src.maxX,
                bottom: src.maxY,
              };
              return {
                playerId: p.playerId,
                compass: p.compass,
                raw,
                rect: {
                  left: raw.left - headProtectionPad,
                  top: raw.top - headProtectionPad,
                  right: raw.right + headProtectionPad,
                  bottom: raw.bottom + headProtectionPad,
                },
              };
            });

    // Protect Old Maid North face-up cleared table pairs so Gus's nameplate NEVER lands over cleared pairs!
    const oldMaidNorthPairStacks: ScreenRect[] =
      isPortraitView && !isTableCam && state.visual.gameId === 'old_maid'
        ? (state.tableStackBounds ?? [])
            .filter(
              (tb) =>
                Number.isFinite(tb.minX) &&
                tb.maxX > tb.minX + 6 &&
                tb.minY < vh * 0.56 &&
                tb.maxY > vh * 0.28,
            )
            .map((tb) => ({
              left: tb.minX - 6,
              top: tb.minY - 6,
              right: tb.maxX + 6,
              bottom: tb.maxY + 6,
            }))
        : [];
    const oldMaidNorthPairTop =
      oldMaidNorthPairStacks.length > 0
        ? Math.min(...oldMaidNorthPairStacks.map((r) => r.top))
        : null;

    // Measure Gin center Stock/Discard top edge on Portrait so Cleo's nameplate sits cleanly on the top table rail BELOW her paws/held fan
    // while leaving an unobstructed open felt corridor directly below it for `"Tap a card to discard"`!
    const ginPortraitCenterPileTop = (() => {
      if (!isPortraitView || isTableCam || state.visual.gameId !== 'gin_rummy') return null;
      let topY = Infinity;
      for (const tb of state.tableStackBounds ?? []) {
        if (Number.isFinite(tb.minY) && tb.maxY > tb.minY + 6 && tb.minY > vh * 0.34 && tb.minY < minHandY) {
          topY = Math.min(topY, tb.minY);
        }
      }
      const approxHalfH = Math.round(vh * 0.068);
      for (const pt of state.projectedTargets ?? []) {
        if (pt.kind !== 'pond' && pt.kind !== 'center_card' && pt.kind !== 'table_stack') continue;
        if (!Number.isFinite(pt.y) || pt.y < vh * 0.34 || pt.y > minHandY) continue;
        topY = Math.min(topY, pt.y - approxHalfH);
      }
      return Number.isFinite(topY) ? Math.round(topY) : null;
    })();

    // Protect rival held card fans (explicit Graphics projection OR synthesized chest/fan guard!) and foreground human hand cards
    const rivalById = new Map(state.visual.rivals.map((r) => [r.playerId, r]));
    const protectedFanRects: ScreenRect[] = [...oldMaidNorthPairStacks];
    const protectedOtherTorsoRects: Array<{ playerId: string; rect: ScreenRect }> = [];
    if (!isTableCam) {
      for (const p of projections) {
        if (p.isOffscreenLeft || p.isOffscreenRight) continue;
        if (p.heldFanRect) {
          protectedFanRects.push({
            left: p.heldFanRect.minX - 2,
            top: p.heldFanRect.minY - 2,
            right: p.heldFanRect.maxX + 2,
            bottom: p.heldFanRect.maxY + 2,
          });
          if (isDesktopScreen || isShortLandscape) {
            // Also protect collar/upper-chest gap between head bottom & held card fan so Desktop Gin/Hearts
            // nameplates NEVER drop onto a rival's collar!
            const sh = p.safeHeadRect ?? p.headBounds;
            if (p.heldFanRect.minY > sh.maxY + 4) {
              protectedFanRects.push({
                left: Math.min(sh.minX - 12, p.heldFanRect.minX - 2),
                top: sh.maxY + 2,
                right: Math.max(sh.maxX + 12, p.heldFanRect.maxX + 2),
                bottom: p.heldFanRect.minY + 2,
              });
            }
          }
        } else if (state.visual.gameId !== 'classic_war') {
          const rv = rivalById.get(p.playerId);
          if (!rv || rv.handCount > 0) {
            const sh = p.safeHeadRect ?? p.headBounds;
            if (isShortLandscape || isDesktopScreen) {
              // Landscape & Desktop: guard rival chest & held red card fan directly below head (0px card-fan overlap on Sunny/Hector!)
              protectedFanRects.push({
                left: sh.minX - 18,
                top: sh.maxY + 4,
                right: sh.maxX + 18,
                bottom: sh.maxY + Math.round(vh * 0.28),
              });
            } else if (state.visual.gameId === 'old_maid' && p.compass === 'north') {
              // Old Maid Portrait North: guard upper collar/fan while leaving clean corridor ABOVE face-up cleared table pairs!
              const pairFloor =
                oldMaidNorthPairTop !== null
                  ? Math.max(sh.maxY + 10, oldMaidNorthPairTop - 32)
                  : Math.round(vh * 0.375);
              protectedFanRects.push({
                left: sh.minX - 20,
                top: sh.maxY + 4,
                right: sh.maxX + 20,
                bottom: Math.min(sh.maxY + Math.round(vh * 0.115), pairFloor),
              });
            } else if (state.visual.gameId === 'gin_rummy' && p.compass === 'north') {
              // Gin Rummy Portrait North: guard Cleo's chest, paws & held 10-card red fan so nameplate anchors cleanly on the top table rail BELOW her paws!
              const hasGenerousCenterGap =
                ginPortraitCenterPileTop === null || ginPortraitCenterPileTop >= Math.round(vh * 0.58);
              const ginFanGuardBottom = hasGenerousCenterGap
                ? Math.min(sh.maxY + Math.round(vh * 0.21), Math.round(vh * 0.498))
                : Math.min(
                    sh.maxY + Math.round(vh * 0.145),
                    Math.max(sh.maxY + 12, ginPortraitCenterPileTop - 78),
                  );
              protectedFanRects.push({
                left: sh.minX - 24,
                top: sh.maxY + 4,
                right: sh.maxX + 24,
                bottom: ginFanGuardBottom,
              });
            } else if (p.compass === 'west' || p.compass === 'east') {
              // Portrait West/East: guard upper torso & held red card fan while keeping rail corridor below fan open!
              protectedFanRects.push({
                left: sh.minX - 20,
                top: sh.maxY + 4,
                right: sh.maxX + 20,
                bottom: Math.min(sh.maxY + Math.round(vh * 0.14), Math.round(vh * 0.42)),
              });
            } else {
              // Portrait: guard rival torso/collar & held fan.
              // When a tall/large rival (e.g. Hector in 4P Hearts `s3_05`, `sh.maxY >= 288`) sits close
              // behind the rail, guard his full crimson card fan down to ~51% vh so North NEVER sits on his cards!
              const portraitFanBottom =
                state.visual.gameId === 'go_fish'
                  ? Math.min(sh.maxY + Math.round(vh * 0.22), Math.round(vh * 0.56))
                  : (state.visual.gameId === 'hearts' || state.visual.gameId === 'crazy_eights') &&
                      sh.maxY >= 288
                    ? Math.min(sh.maxY + Math.round(vh * 0.16), Math.round(vh * 0.51))
                    : Math.min(sh.maxY + Math.round(vh * 0.155), Math.round(vh * 0.43));
              protectedFanRects.push({
                left: sh.minX - 22,
                top: sh.maxY + 4,
                right: sh.maxX + 22,
                bottom: portraitFanBottom,
              });
            }
          }
        }
        // [R7 r6_02_360 + rv10_aquarium_6max_desktop_1280 + ov_13] On Casino tables (6-Max Poker & Blackjack),
        // ALWAYS guard EVERY visible rival's chest/torso directly below their head — EVEN WHEN FOLDED / PRE-DEAL (`handCount === 0`) —
        // against other rivals' badges on ALL viewports, against own badges on Desktop/Landscape (`rv10` Hector!),
        // AND against Portrait Blackjack Dealer (`ov_13` 360x660 Pre-Deal Hector • Dealer shoulder catch!)!
        if (isCasinoTableEarly) {
          const sh = p.safeHeadRect ?? p.headBounds;
          if (
            isDesktopScreen ||
            isShortLandscape ||
            (isPortraitView && state.visual.gameId === 'blackjack' && p.compass === 'north')
          ) {
            const casinoChestBottom = isDesktopScreen
              ? Math.min(Math.round(vh * 0.62), sh.maxY + Math.round(vh * 0.26))
              : isShortLandscape
                ? Math.min(Math.round(vh * 0.66), sh.maxY + Math.round(vh * 0.28))
                : Math.min(Math.round(vh * 0.56), sh.maxY + Math.round(vh * 0.24));
            const shoulderExpandX =
              isPortraitView && state.visual.gameId === 'blackjack' && p.compass === 'north'
                ? 24
                : isShortLandscape
                  ? 32
                  : 14;
            const shoulderStartY =
              isPortraitView && state.visual.gameId === 'blackjack' && p.compass === 'north'
                ? Math.max(sh.minY + 40, sh.maxY - Math.round((sh.maxY - sh.minY) * 0.28))
                : isShortLandscape
                  ? sh.maxY
                  : sh.maxY + 2;
            protectedFanRects.push({
              left: sh.minX - shoulderExpandX,
              top: shoulderStartY,
              right: sh.maxX + shoulderExpandX,
              bottom: casinoChestBottom,
            });
          }
          protectedOtherTorsoRects.push({
            playerId: p.playerId,
            rect: {
              left: sh.minX - 6,
              top: sh.maxY + 2,
              right: sh.maxX + 6,
              bottom: Math.min(Math.round(vh * 0.54), sh.maxY + Math.round(vh * 0.14)),
            },
          });
        }
      }
      // On Compact Landscape (`844x390`), protect center felt cards & Gin Stock/Upcard (`8♣`) from ALL rival medallions!
      if (isShortLandscape) {
        let addedLandCenterBox = false;
        for (const tb of state.tableStackBounds ?? []) {
          if (!Number.isFinite(tb.minX) || tb.maxX <= tb.minX + 6) continue;
          addedLandCenterBox = true;
          protectedFanRects.push({
            left: tb.minX - 6,
            top: tb.minY - 6,
            right: tb.maxX + 6,
            bottom: tb.maxY + 6,
          });
        }
        const landCardHalfW = Math.round(vw * 0.048);
        const landCardHalfH = Math.round(vh * 0.13);
        for (const pt of state.projectedTargets ?? []) {
          if (pt.kind !== 'pond' && pt.kind !== 'center_card' && pt.kind !== 'table_stack') {
            continue;
          }
          if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
          addedLandCenterBox = true;
          protectedFanRects.push({
            left: pt.x - landCardHalfW,
            top: pt.y - landCardHalfH,
            right: pt.x + landCardHalfW,
            bottom: pt.y + landCardHalfH,
          });
        }
        if (
          !addedLandCenterBox &&
          (state.visual.gameId === 'gin_rummy' ||
            state.visual.gameId === 'crazy_eights' ||
            state.visual.gameId === 'hearts') &&
          (state.visual.pond.visible || state.visual.centerCards.length > 0)
        ) {
          protectedFanRects.push({
            left: Math.round(vw * 0.34),
            top: Math.round(vh * 0.44),
            right: Math.round(vw * 0.66),
            bottom: Math.round(vh * 0.76),
          });
        }
      }
    }
    if (!hideHandForTableCam) {
      for (const hr of validHandRects) {
        protectedFanRects.push({
          left: hr.left - 2,
          top: hr.top - 2,
          right: hr.right + 2,
          bottom: hr.bottom + 2,
        });
      }
    }

    interface MedallionItem {
      anchor: HTMLElement;
      compass: SeatCompass;
      seatKey6Max: string;
      proj: SeatScreenProjectionExt;
      headRect: ScreenRect;
      w: number;
      h: number;
      visualH: number;
    }

    const items: MedallionItem[] = [];
    const anchorNodes = Array.from(
      uiRoot.querySelectorAll<HTMLElement>('.seat-medallion-anchor'),
    );
    const anchorCompassCounts: Record<SeatCompass, number> = {
      north: 0,
      south: 0,
      west: 0,
      east: 0,
    };
    for (const a of anchorNodes) {
      const c = (a.dataset.seatCompass ?? 'north') as SeatCompass;
      anchorCompassCounts[c] = (anchorCompassCounts[c] ?? 0) + 1;
    }
    // [Graphics #1 c5_12_kitchen_bj_tight_chairs_d1280] Mirror TableStage.ts:4242-4284 `iso_actor_0deg` seat isolation:
    // whenever `iso_actor_0deg` isolates a single rival on Desktop/Landscape/Portrait, hide non-focused neighbor medallions
    // cleanly via `.is-offscreen` so ZERO ghost medallions float over empty walls!
    const rivalMascotByPid = new Map(
      state.visual.rivals.map((r) => [r.playerId, (r.mascotId ?? '').toLowerCase()]),
    );
    const liveIsoFocusKey =
      liveCameraPreset === 'iso_actor_0deg' && !isTableCam && !isShowdown && liveCameraFocusSeat
        ? liveCameraFocusSeat.trim().toLowerCase()
        : '';
    const anchorMatchesIsoFocus = (a: HTMLElement): boolean => {
      if (!liveIsoFocusKey) return false;
      const aPid = (a.dataset.seatPlayerId ?? '').toLowerCase();
      const aComp = (a.dataset.seatCompass ?? '').toLowerCase();
      const aComp6 = (a.getAttribute('data-seat-compass-6max') ?? '').toLowerCase();
      const aMascot = a.dataset.seatPlayerId ? (rivalMascotByPid.get(a.dataset.seatPlayerId) ?? '') : '';
      return (
        aPid === liveIsoFocusKey ||
        aMascot === liveIsoFocusKey ||
        aComp6 === liveIsoFocusKey ||
        aComp === liveIsoFocusKey
      );
    };
    const hasIsoAnchorMatch = Boolean(liveIsoFocusKey && anchorNodes.some(anchorMatchesIsoFocus));

    anchorNodes.forEach((anchor) => {
      const pid = anchor.dataset.seatPlayerId;
      const compass = (anchor.dataset.seatCompass ?? 'north') as SeatCompass;
      const byPid = pid ? projByPlayerId.get(pid) : undefined;
      const byComp = projByCompass.get(compass);
      const canFallbackCompass =
        !pid ||
        (anchorCompassCounts[compass] ?? 0) <= 1 ||
        byComp?.playerId === pid;
      const proj = byPid ?? (canFallbackCompass ? byComp : undefined);
      if (!proj) {
        if (projections.length > 0 && (anchorCompassCounts[compass] ?? 0) > 1) {
          anchor.classList.add('is-offscreen');
        }
        return;
      }

      const srcHead = proj.safeHeadRect ?? proj.headBounds;
      const isEdgeClippedPortraitTableCam =
        isPortraitView &&
        (isTableCam || isPlayableTopdown) &&
        compass !== 'north' &&
        (proj.anchorX < 54 ||
          proj.anchorX > vw - 54 ||
          srcHead.minX < -12 ||
          srcHead.maxX > vw + 12);
      const isPortrait6MaxWingClipped =
        isPortraitView &&
        isPoker6MaxTable &&
        compass !== 'north' &&
        isPortrait6MaxSideClippedOffscreen(proj, vw, true);
      const isIsoIsolatedHidden = Boolean(hasIsoAnchorMatch && !anchorMatchesIsoFocus(anchor));
      const isOffscreen =
        proj.isOffscreenLeft ||
        proj.isOffscreenRight ||
        isEdgeClippedPortraitTableCam ||
        isPortrait6MaxWingClipped ||
        isIsoIsolatedHidden;
      anchor.classList.toggle('is-offscreen', isOffscreen);
      if (isOffscreen) return;

      anchor.style.maxWidth = `${Math.max(120, vw - 16)}px`;
      anchor.style.alignItems = 'flex-start';
      const btn = anchor.querySelector<HTMLElement>('.seat-medallion');
      const plateEl = btn?.querySelector<HTMLElement>('.seat-medallion__plate');
      const metaEl = btn?.querySelector<HTMLElement>('.seat-medallion__meta');
      const btnRect = btn?.getBoundingClientRect();
      const plateRect = plateEl?.getBoundingClientRect();
      const rawMeasuredW = Math.max(
        btnRect && btnRect.width > 1 ? btnRect.width : 0,
        plateRect && plateRect.width > 1 ? plateRect.width : 0,
        btn?.offsetWidth || 0,
        plateEl?.offsetWidth || 0,
        anchor.offsetWidth || 0,
      );
      const w = Math.min(
        Math.max(120, vw - 16),
        Math.max(56, Math.ceil(rawMeasuredW > 1 ? rawMeasuredW : 132)),
      );
      const h = Math.max(
        24,
        Math.ceil(
          btnRect && btnRect.height > 1
            ? btnRect.height
            : btn?.offsetHeight || anchor.offsetHeight || 40,
        ),
      );
      const measuredPlateH = plateRect && plateRect.height > 1
        ? Math.ceil(plateRect.height)
        : metaEl
          ? Math.ceil(metaEl.getBoundingClientRect().height) + 4
          : 24;
      const visualH = Math.max(20, Math.min(h, measuredPlateH > 1 ? measuredPlateH : 24));
      items.push({
        anchor,
        compass,
        seatKey6Max: anchor.getAttribute('data-seat-compass-6max') ?? compass,
        proj,
        headRect: {
          left: srcHead.minX,
          top: srcHead.minY,
          right: srcHead.maxX,
          bottom: srcHead.maxY,
        },
        w,
        h,
        visualH,
      });
    });

    // Deterministic compass order: north first, then 6-Max far seats before near seats, then west/east
    const orderRank6Max: Record<string, number> = {
      north: 0,
      west_far: 1,
      east_far: 2,
      west_near: 3,
      east_near: 4,
      west: 5,
      east: 6,
      south: 7,
    };
    const orderRank: Record<SeatCompass, number> = { north: 0, west: 1, east: 2, south: 3 };
    items.sort((a, b) => {
      if (isCasinoTableEarly) {
        if (isPortraitView && isPoker6MaxTable) {
          // When off-screen wing rails are active (rv04..rv08), lock North into Row-1 (`y ≈ 60..84px`) FIRST!
          if (hasPortrait6MaxWingRails) {
            const aNorth = a.compass === 'north' ? 0 : 1;
            const bNorth = b.compass === 'north' ? 0 : 1;
            if (aNorth !== bNorth) return aNorth - bNorth;
          }
          const aWide = a.w > vw * 0.38 ? 0 : 1;
          const bWide = b.w > vw * 0.38 ? 0 : 1;
          if (aWide !== bWide) return aWide - bWide;
        }
        return (
          (orderRank6Max[a.seatKey6Max] ?? orderRank[a.compass]) -
          (orderRank6Max[b.seatKey6Max] ?? orderRank[b.compass])
        );
      }
      return orderRank[a.compass] - orderRank[b.compass];
    });

    const clampX = (x: number, w: number): number =>
      Math.max(edgeMarginX, Math.min(vw - edgeMarginX - w, Math.round(x)));
    const clampY = (y: number, visualH: number): number =>
      Math.max(minTop, Math.min(Math.max(minTop, maxMedallionBottom - visualH), Math.round(y)));

    const rectOverlapArea = (a: ScreenRect, b: ScreenRect, pad = 0): number => {
      const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
      const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
      return ox * oy;
    };

    const makeVisualRect = (left: number, top: number, w: number, visualH: number): ScreenRect => ({
      left,
      top,
      right: left + w,
      bottom: top + visualH,
    });

    const hasMultiVisibleRivalsWide =
      (isShortLandscape || isDesktopScreen) && items.length >= 2 && !isTableCam;
    const isCasinoTable =
      state.visual.gameId === 'poker_holdem' || state.visual.gameId === 'blackjack';
    if (isCasinoTable && !isTableCam) {
      // Protect center Blackjack dealer cards (A♠) and Texas Hold'em community board & South hole cards
      // from ANY rival/dealer nameplate drop!
      protectedFanRects.push({
        left: Math.round(vw * 0.24),
        top: Math.round(vh * 0.34),
        right: Math.round(vw * 0.76),
        bottom: Math.round(vh * 0.86),
      });
    }
    const hasPortraitSideRivals = state.visual.rivals.some((r) => {
      const rc = r.seatCompass ?? r.compass;
      return rc === 'west' || rc === 'east';
    });
    const landscapeNorthMaxBottom =
      isShortLandscape && isPoker6MaxTable && !isTableCam
        ? Math.min(72, Math.max(64, Math.floor(vh * 0.175)))
        : Math.round(vh * 0.38);

    const horizOrder6MaxMap: Record<string, number> = {
      west_near: 0,
      west: 0,
      west_far: 1,
      north: 2,
      east_far: 3,
      east_near: 4,
      east: 4,
    };
    const getSixMaxHorizRank = (seatKey: string, compass: SeatCompass): number =>
      horizOrder6MaxMap[seatKey] ?? horizOrder6MaxMap[compass] ?? 2;
    const sixMaxHeadCenterByRank = new Map<number, number>();
    if (isPoker6MaxTable && !isTableCam) {
      for (const it of items) {
        const rk = getSixMaxHorizRank(it.seatKey6Max, it.compass);
        sixMaxHeadCenterByRank.set(rk, (it.headRect.left + it.headRect.right) * 0.5);
      }
    }

    type PlacedSixMaxEntry = {
      playerId: string;
      horizRank: number;
      rect: ScreenRect;
      centerX: number;
    };

    const preservesSixMaxHorizontalOrder = (
      item: MedallionItem,
      left: number,
      top: number,
      w: number,
      visualH: number,
      placedList: PlacedSixMaxEntry[],
      minGap: number,
    ): boolean => {
      if (!isPoker6MaxTable || isTableCam) return true;
      const rank = getSixMaxHorizRank(item.seatKey6Max, item.compass);
      const centerX = left + w * 0.5;
      // Never cross an adjacent seated rival's true projected head center (`live_pk03_raise_844` nw <-> north swap killer!)
      const headMargin = isPortraitView ? 4 : 10;
      for (const [otherRank, otherHeadCx] of sixMaxHeadCenterByRank.entries()) {
        if (otherRank === rank) continue;
        // On ultra-narrow Portrait (360px), always lock strict west_far < north < east_far head corridors;
        // on Landscape/Desktop, lock ALL 5 corridors (`west_near < west_far < north < east_far < east_near`).
        if (isPortraitView && Math.abs(otherRank - rank) === 1 && (rank === 0 || rank === 4 || otherRank === 0 || otherRank === 4)) {
          continue;
        }
        if (otherRank < rank && centerX < otherHeadCx + headMargin) return false;
        if (otherRank > rank && centerX > otherHeadCx - headMargin) return false;
      }
      // Enforce strict left-to-right monotonic ordering against every already-placed 6-Max badge
      for (const pe of placedList) {
        if (pe.playerId === item.proj.playerId || pe.horizRank === rank) continue;
        const vertOverlap =
          Math.min(top + visualH, pe.rect.bottom) - Math.max(top, pe.rect.top) > -minGap;
        if (pe.horizRank < rank) {
          if (centerX < pe.centerX + 8) return false;
          if (vertOverlap && left < pe.rect.right + minGap) return false;
        } else {
          if (centerX > pe.centerX - 8) return false;
          if (vertOverlap && left + w + minGap > pe.rect.left) return false;
        }
      }
      return true;
    };

    const isWithinCompassLane = (
      compass: SeatCompass,
      left: number,
      w: number,
      headRect?: ScreenRect,
    ): boolean => {
      if (isShortLandscape && !isTableCam && headRect) {
        const trueHeadCenterX = (headRect.left + headRect.right) * 0.5;
        const clampedHeadLeft = clampX(trueHeadCenterX - w * 0.5, w);
        const clampedHeadCenterX = clampedHeadLeft + w * 0.5;
        const plateCenterX = left + w * 0.5;
        // For Landscape North (e.g. Hector in 1v1 Gin whose massive ears reach y <= 0), permit
        // immediate upper crown/shoulder flanks directly beside his ears so North NEVER drops onto
        // his held cards or the center `8♣` upcard, while keeping West/East locked tightly above heads!
        const maxDx = isCasinoTable
          ? Math.max(136, Math.ceil((headRect.right - headRect.left) * 0.5 + w * 0.5 + 48))
          : compass === 'north' && !hasMultiVisibleRivalsWide
            ? Math.max(24, Math.ceil((headRect.right - headRect.left) * 0.5 + w * 0.5 + 36))
            : compass === 'north' && headRect.top < minTop + 24
              ? Math.max(24, Math.ceil((headRect.right - headRect.left) * 0.5 + w * 0.5 + 16))
              : 24;
        if (Math.abs(plateCenterX - clampedHeadCenterX) > maxDx) {
          return false;
        }
      }
      if (!hasMultiVisibleRivalsWide) return true;
      const centerX = left + w * 0.5;
      if (isCasinoTable) {
        if (isShortLandscape) {
          // Strict disjoint horizontal bands on 844x390 so west_far NEVER swaps past north (`live_pk03_raise_844`)!
          if (compass === 'west') return centerX <= vw * 0.41;
          if (compass === 'east') return centerX >= vw * 0.59;
          if (compass === 'north') return centerX >= vw * 0.415 && centerX <= vw * 0.585;
        }
        // [Auditor d1280_01_aquarium_4p_poker] On Desktop 4P Poker/BJ (non-6Max), keep `west` (Gus) & `east`
        // strictly inside their own outer third (`<= 35%` / `>= 65%`) so Gus NEVER drifts center-right onto Cleo's ear!
        if (isDesktopScreen && !isPoker6MaxTable) {
          if (compass === 'west') return centerX <= vw * 0.35;
          if (compass === 'east') return centerX >= vw * 0.65;
        }
        if (compass === 'west') return centerX <= vw * 0.46;
        if (compass === 'east') return centerX >= vw * 0.54;
        if (compass === 'north') {
          return isDesktopScreen
            ? centerX >= vw * 0.43 && centerX <= vw * 0.57
            : centerX >= vw * 0.40 && centerX <= vw * 0.60;
        }
        return true;
      }
      if (compass === 'west') {
        return centerX <= vw * 0.44;
      }
      if (compass === 'east') {
        return centerX >= vw * 0.56;
      }
      if (compass === 'north') {
        if (isShortLandscape && !isTableCam && headRect && headRect.top < minTop + 24) {
          return centerX >= vw * 0.25 && centerX <= vw * 0.75;
        }
        return centerX >= vw * 0.34 && centerX <= vw * 0.66;
      }
      return true;
    };

    const isTopdownNorth = (compass?: SeatCompass): boolean =>
      !isTableCam && state.cameraMode === 'topdown' && compass === 'north';

    const isCandidateValid = (
      left: number,
      top: number,
      w: number,
      visualH: number,
      placedRects: ScreenRect[],
      compass?: SeatCompass,
      allowLandscapeEarTipGrace = false,
      headRect?: ScreenRect,
      itemForOrder?: MedallionItem,
      placedSixMax?: PlacedSixMaxEntry[],
    ): boolean => {
      if (left < edgeMarginX || left + w > vw - edgeMarginX) return false;
      if (isTopdownNorth(compass)) {
        if (top < 48 || top > 76) return false;
      } else if (
        isShortLandscape &&
        !isTableCam &&
        compass === 'north' &&
        top + visualH > landscapeNorthMaxBottom
      ) {
        // Hard upper crown/shoulder ceiling for Landscape North (`844x390` `d05`): NEVER drop onto held fan or Gin upcard!
        return false;
      } else if (top < minTop || top + visualH > maxMedallionBottom) {
        return false;
      }
      // [rs2_04] On 844x390 Landscape Blackjack, keep `Hector • Dealer` at `top >= 12px` so it never clips the top edge!
      if (
        isShortLandscape &&
        state.visual.gameId === 'blackjack' &&
        compass === 'north' &&
        !isTableCam &&
        top < 12
      ) {
        return false;
      }
      if (compass && !isWithinCompassLane(compass, left, w, headRect)) return false;
      // [R8 d02/d04] On Desktop Casino tables (`1280x800`), NEVER drop a rival's nameplate onto their own chest!
      if (isDesktopScreen && isCasinoTable && !isTableCam && headRect && top >= headRect.bottom - 10) {
        return false;
      }
      // [R7 rv10_aquarium_6max_desktop_1280 + af_24_844_landscape_poker_raise_park] Keep right-side Casino badges
      // strictly clear of `[🎥 TV ⚙]` on BOTH Desktop (`x + w <= vw - 135`) AND Landscape (`top < 54 => x + w <= vw - 124`)!
      if (isDesktopScreen && isCasinoTable && !isTableCam && compass === 'east' && top < 90 && left + w > vw - 135) {
        return false;
      }
      if (
        isShortLandscape &&
        isCasinoTable &&
        !isTableCam &&
        compass === 'east' &&
        top < 48 &&
        left + w > vw - 124
      ) {
        return false;
      }
      const visualCand = makeVisualRect(left, top, w, visualH);
      const placedPad = isShortLandscape && isPoker6MaxTable ? (vw >= 960 ? 6 : 1) : vw < 520 ? 4 : 6;
      const obstaclePad = vw < 520 ? 3 : 4;
      if (
        itemForOrder &&
        placedSixMax &&
        !preservesSixMaxHorizontalOrder(itemForOrder, left, top, w, visualH, placedSixMax, placedPad)
      ) {
        return false;
      }

      // HARD REJECT: ZERO overlap with ANY un-eroded rival head / crest / ears / beak!
      // (On ultra-short 390px Landscape, allow <= 8px (or <= 14px on tall 6-Max crown tips) outer ear-tip grace
      // ONLY for own top-edge plate at top<=4 so tall crests NEVER teleport North onto Cleo's head!
      // On compact 360x660 Portrait Crazy Eights, allow relaxing the +4px head pad strictly inside upper
      // sky y=50..115 so `◇ Gus` stays cleanly above Gus's hair tuft instead of jumping to y=276!)
      for (const hr of protectedHeadRects) {
        const isOwnHead = itemForOrder
          ? hr.playerId === itemForOrder.proj.playerId
          : compass === hr.compass;
        if (allowLandscapeEarTipGrace && isShortLandscape && isOwnHead && top <= 4) {
          const tipGracePx = isPoker6MaxTable ? 8 : 8;
          const graceHeadRect = { ...hr.rect, top: hr.rect.top + tipGracePx };
          if (rectsOverlap(visualCand, graceHeadRect, 0)) return false;
        } else if (
          allowLandscapeEarTipGrace &&
          isDesktopScreen &&
          isCasinoTable &&
          compass === 'north' &&
          isOwnHead &&
          top >= 6 &&
          top <= 18
        ) {
          // [R8 d02/d04 & Auditor d1280_01_aquarium_4p_poker] Keep top-pad grace strictly <= 4px on Desktop North
          // so tall pointed cat ears (Cleo) NEVER touch `♦ Cleo · $2,450 · BB` while still allowing sky parking!
          const graceHeadRect = { ...hr.rect, top: hr.rect.top + 4 };
          if (rectsOverlap(visualCand, graceHeadRect, 0)) return false;
        } else if (
          allowLandscapeEarTipGrace &&
          isPortraitView &&
          (state.visual.gameId === 'crazy_eights' ||
            state.visual.gameId === 'blackjack' ||
            state.visual.gameId === 'go_fish') &&
          compass === 'north' &&
          hr.compass === 'north' &&
          top >= 50 &&
          top <= 115
        ) {
          const rawSkyGraceRect =
            top <= 62 ? { ...hr.raw, top: hr.raw.top + 8 } : hr.raw;
          if (rectsOverlap(visualCand, rawSkyGraceRect, 0)) return false;
        } else if (rectsOverlap(visualCand, hr.rect, 0)) {
          return false;
        }
        // [Auditor BUG-S4-C1-10] Portrait Classic War: NEVER allow North nameplate (`Gus · 27 cards`) to drop onto
        // Gus's chin or denim collar (`[head.top, head.bottom + 56]`) when Broadcast Action Statement occupies sky!
        if (
          isPortraitView &&
          state.visual.gameId === 'classic_war' &&
          compass === 'north' &&
          isOwnHead &&
          rectsOverlap(visualCand, { ...hr.rect, bottom: hr.rect.bottom + 56 }, 0)
        ) {
          return false;
        }
      }
      // HARD REJECT: ZERO overlap with ANY rival held card fan or player foreground hand!
      for (const fr of protectedFanRects) {
        if (rectsOverlap(visualCand, fr, 0)) return false;
      }
      // [R7 r6_02_360] HARD REJECT: ZERO overlap with ANOTHER Casino rival's chest/torso (Hank NEVER drops onto Glimmer's chest!)
      if (itemForOrder && protectedOtherTorsoRects.length > 0) {
        for (const tr of protectedOtherTorsoRects) {
          if (tr.playerId !== itemForOrder.proj.playerId && rectsOverlap(visualCand, tr.rect, 0)) {
            return false;
          }
        }
      }
      // HARD REJECT: ZERO overlap with already-placed medallions!
      for (const pr of placedRects) {
        if (rectsOverlap(visualCand, pr, placedPad)) return false;
      }
      // HARD REJECT: ZERO overlap with top chrome, buttons, or broadcast pills!
      for (const ob of uiObstacles) {
        if (rectsOverlap(visualCand, ob, obstaclePad)) return false;
      }
      return true;
    };

    const leftObsRight = topBarObstacles
      .filter((o) => o.right < vw * 0.44)
      .reduce((mx, o) => Math.max(mx, Math.ceil(o.right) + 6), edgeMarginX);
    const rightObsLeft = topBarObstacles
      .filter((o) => o.left > vw * 0.62)
      .reduce(
        (mn, o) => Math.min(mn, Math.floor(o.left) - (isShortLandscape ? 4 : 6)),
        vw - edgeMarginX,
      );
    const topClearY = topBarObstacles.reduce(
      (mx, o) => Math.max(mx, Math.ceil(o.bottom) + 6),
      isShortLandscape ? 46 : 52,
    );
    // Strict Row-0 clear ceiling (excluding Row-1 `[💬]` at top=54px) so Portrait 4P North sky
    // (`y = 56..85px`) knows the exact pixel where `[🏠]` & `[📹 TV ⚙]` end!
    const row0ClearY = topBarObstacles
      .filter((o) => o.top < 36)
      .reduce((mx, o) => Math.max(mx, Math.ceil(o.bottom) + 4), isShortLandscape ? 46 : 56);
    // [Graphics #1 c7_02_kitchen_crazy8s_p448 + Auditor GRN KNOCK WATCH 390x844]:
    // [Graphics #1 c7_02 + Auditor GRN KNOCK WATCH + Self-Caught c4_10 `2× STREAK` + Broadcast c4_12 Old Maid]:
    // Track top-left Broadcast stat-card / channel-bug, top-right Hot Streak plaque, and top whisper pill rects
    // on Portrait so North medallions NEVER collide with `GFTV`, `GRN`, `2× STREAK`, or Old Maid top prompts!
    let portraitTopStatRight = 0;
    let portraitTopStatBottom = 0;
    let portraitTopStreakLeft = vw;
    let portraitTopStreakBottom = 0;
    if (isPortraitView && typeof document !== 'undefined') {
      for (const sel of [
        '.bc-tv-stat-card',
        '[data-testid="bc-tv-stat-card"]',
        '.bc-channel-bug',
        '[data-testid="bc-channel-bug"]',
        '[data-testid="bc-action-statement"]',
        '[data-testid="table-hot-streak-badge"]',
        '[data-testid="crazy-active-suit-medallion"]',
        '[data-testid="turn-whisper-pill"]',
      ]) {
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          if (!el || el.hidden) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 1 && r.height > 1 && r.top < vh * 0.30) {
            const obsRect = {
              left: r.left - 8,
              top: r.top - 4,
              right: r.right + 8,
              bottom: r.bottom + 6,
            };
            uiObstacles.push(obsRect);
            topBarObstacles.push(obsRect);
            if (sel.includes('table-hot-streak-badge')) {
              portraitTopStreakLeft = Math.min(portraitTopStreakLeft, Math.floor(r.left) - 6);
              portraitTopStreakBottom = Math.max(portraitTopStreakBottom, Math.ceil(r.bottom) + 6);
            } else if (r.left < vw * 0.45 && !sel.includes('turn-whisper-pill')) {
              portraitTopStatRight = Math.max(portraitTopStatRight, Math.ceil(r.right) + 8);
              portraitTopStatBottom = Math.max(portraitTopStatBottom, Math.ceil(r.bottom) + 6);
            }
          }
        }
      }
    }
    const centerTopBannerClearY = (() => {
      if ((!isShortLandscape && !isDesktopScreen) || typeof document === 'undefined') return 0;
      let maxBot = 0;
      const maxTopCheck = isDesktopScreen ? 72 : topBarMaxY;
      for (const sel of ['[data-testid="bc-banter-rail"]', '[data-testid="bc-climax-chyron"]']) {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el || el.hidden) continue;
        const r = el.getBoundingClientRect();
        if (
          r.width > 1 &&
          r.height > 1 &&
          r.top < maxTopCheck &&
          (!isDesktopScreen || (r.right > vw * 0.34 && r.left < vw * 0.66))
        ) {
          maxBot = Math.max(maxBot, Math.ceil(r.bottom));
        }
      }
      return maxBot > 0 ? Math.max(isDesktopScreen ? 46 : 0, maxBot + 8) : 0;
    })();

    const buildCandidates = (item: MedallionItem): Array<{ left: number; top: number }> => {
      const { compass, proj, headRect, w, visualH } = item;
      const out: Array<{ left: number; top: number }> = [];
      const seen = new Set<string>();
      const push = (lx: number, ty: number) => {
        const l = clampX(lx, w);
        const t = clampY(ty, visualH);
        const key = `${l},${t}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ left: l, top: t });
        }
      };

      const cx = proj.anchorX - w * 0.5;
      const headCenterX = (headRect.left + headRect.right) * 0.5 - w * 0.5;
      const aboveHeadY = headRect.top - headProtectionPad - 2 - visualH;
      const belowHeadY = headRect.bottom + headProtectionPad + 4;
      const outerLeftX = headRect.left - headProtectionPad - 4 - w;
      const outerRightX = headRect.right + headProtectionPad + 4;

      // Overhead Table-Cam (`[◎]`): rivals' chairs vanish in top-down view — anchor North cleanly
      // centered in the top editorial strip (NEVER hovering over an empty chair!) and West/East along the table rim.
      if (isTableCam) {
        if (compass === 'north') {
          const centeredX = (vw - w) * 0.5;
          const rimTopY = isPortraitView
            ? Math.max(minTop, Math.round(vh * 0.062))
            : Math.max(minTop + 2, Math.round(vh * 0.085));
          push(centeredX, minTop);
          push(centeredX, rimTopY);
          push(centeredX, Math.max(minTop + 34, Math.round(vh * 0.22)));
          push(centeredX, Math.max(minTop + 2, Math.round(vh * 0.165)));
        } else if (compass === 'west') {
          const rimY = isDesktopScreen
            ? Math.max(minTop + 4, Math.round(vh * 0.14))
            : Math.round(vh * 0.44 - visualH * 0.5);
          push(edgeMarginX, rimY);
          push(edgeMarginX, rimY - 26);
          push(edgeMarginX, rimY + 26);
        } else if (compass === 'east') {
          const rimY = isDesktopScreen
            ? Math.max(minTop + 4, Math.round(vh * 0.14))
            : Math.round(vh * 0.44 - visualH * 0.5);
          const rightEdge = vw - edgeMarginX - w;
          if (isDesktopScreen) {
            // Keep East overhead nameplate strictly clear of [◎] Table-Cam (right: 20px, y: 86..138) & ● LOCKED tally
            // so Glimmer stays cleanly above head/wall instead of falling onto Glimmer's chest!
            const clearOfCamX = Math.min(rightEdge - 88, rightObsLeft - w - 8);
            push(clearOfCamX, rimY);
            push(clearOfCamX, Math.max(minTop + 4, rimY - 20));
            push(clearOfCamX, rimY + 24);
            push(rightEdge, Math.max(minTop + 4, Math.round(vh * 0.22)));
            push(rightEdge, rimY);
          } else {
            push(rightEdge, rimY);
            push(rightEdge, rimY - 26);
            push(rightEdge, rimY + 26);
          }
        }
      }

      // Playable Overhead (`cameraMode === 'topdown'`): clamp North strictly into the upper rim (`y = 48..76px`)
      // so `◆ Gus • 26 cards` / `◆ Cleo` NEVER drops onto the playing felt over War stacks or Go Fish Pond!
      if (isTopdownNorth(compass)) {
        const pushRim = (lx: number, ty: number) => {
          const l = clampX(lx, w);
          const t = Math.max(48, Math.min(76, Math.round(ty)));
          const key = `${l},${t}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ left: l, top: t });
          }
        };
        const centeredX = (vw - w) * 0.5;
        const rimYs = [50, 52, 56, 60, 64, 68, 72, 76, 48];
        const rimXs = [
          centeredX,
          headCenterX,
          Math.max(leftObsRight, centeredX - 24),
          Math.min(rightObsLeft - w, centeredX + 24),
          leftObsRight,
          rightObsLeft - w,
        ];
        for (const ty of rimYs) {
          for (const lx of rimXs) {
            pushRim(lx, ty);
          }
        }
        return out;
      }

      // Priority 0 (Casino 6-Max Hold'em & Blackjack Dealer Sightline & Zero-Overlap Fix — BUG-067/068/080):
      // Strictly protect Dealer forehead/ears (`live_08`/`live_10`), eliminate Desktop `y=18px` ceiling drift,
      // stagger 6-Max `west_far`/`west_near` & `east_far`/`east_near` into clean non-overlapping lanes clear of
      // `[🏠]`, `[💬]`, `[📹 TV ⚙]`, `You • $1,000`, and Portrait `y=40..76` banter!
      if (isCasinoTable && !isTableCam && !isTopdownNorth(compass)) {
        const seatKey = item.seatKey6Max;
        const isBjDealer = state.visual.gameId === 'blackjack' && compass === 'north';
        const anchorClearsHead = (ax: number, ay: number): boolean =>
          !rectsOverlap(makeVisualRect(clampX(ax, w), clampY(ay, visualH), w, visualH), headRect, headProtectionPad);
        const rawAboveY = headRect.top - visualH - 6;
        const rawTightAboveY = headRect.top - visualH - 2;
        const rawFlushAboveY = headRect.top - visualH - 1;
        const rawHighAboveY = headRect.top - visualH - 14;
        const canSitAboveHead = rawTightAboveY >= minTop;

        // 0a. Blackjack House Dealer: lift cleanly above Dealer's brow/crown (kills live_10 forehead overlap & ov_13 360x660 Pre-Deal shoulder drop!)
        // AND on Desktop (`1280x800` live_13), pair cleanly beside Dealer's ear at `y = 80..120px` whenever crown is tall
        // so `◇ Hector · Dealer` NEVER floats up at the `y = 13px` top ceiling!
        if (isBjDealer) {
          const bjHighCrownY = headRect.top - visualH - 18;
          const bjMidCrownY = headRect.top - visualH - 12;
          const bjSnugCrownY = headRect.top - visualH - 6;
          const bjTightCrownY = headRect.top - visualH - 4;
          const bjFlushCrownY = headRect.top - visualH - 2;
          const portraitRow0Floor = isPortraitView ? Math.max(55, row0ClearY) : minTop;
          const isDesktopMultiBj = isDesktopScreen && items.length >= 2;
          const desktopCeilingFloor = isDesktopScreen
            ? isDesktopMultiBj
              ? 6
              : 64
            : isShortLandscape
              ? 12
              : portraitRow0Floor;
          // [d1280_07] Only flank beside Hector's ear on Solo 1P Blackjack (`items.length === 1`) — in 4P Desktop Blackjack
          // (`items.length >= 2`), flanking right pushes `Hector · Dealer` over the empty chair / `Cleo · $1,000`! Keep 4P Dealer centered above Hector.
          const tryDesktopEarFlankFirst =
            isDesktopScreen && items.length === 1 && bjSnugCrownY < desktopCeilingFloor;
          if (tryDesktopEarFlankFirst) {
            const deskEarYs = [
              Math.max(76, Math.min(116, Math.round(headRect.top + 18))),
              Math.max(80, Math.min(120, Math.round(headRect.top + 30))),
              Math.max(72, Math.min(108, Math.round(headRect.top + 6))),
              100,
              84,
              118,
            ];
            for (const ty of deskEarYs) {
              if (outerRightX + w <= vw - edgeMarginX) {
                push(outerRightX + 4, ty);
                push(outerRightX + 14, ty);
              }
              if (outerLeftX >= Math.max(edgeMarginX, leftObsRight)) {
                push(outerLeftX - 4, ty);
                push(outerLeftX - 14, ty);
              }
            }
          }
          const bjPortraitSafeLeft = isPortraitView ? Math.max(edgeMarginX, leftObsRight, 64) : edgeMarginX;
          const bjPortraitSafeRightLimit = isPortraitView ? Math.min(vw - edgeMarginX - w, vw - 64 - w) : vw - edgeMarginX - w;
          // [Stage 7 BUG-UI-05] On Portrait Blackjack, tuck `♦ HECTOR · DEALER` cleanly beneath the top cornice
          // (`portraitRow0Floor + 2`) when sky headroom exists instead of floating mid-air over Hector's forehead!
          const bjCrownYs = isPortraitView
            ? headRect.top >= portraitRow0Floor + visualH + 22
              ? [
                  portraitRow0Floor + 2,
                  portraitRow0Floor + 6,
                  bjHighCrownY,
                  bjMidCrownY,
                  bjSnugCrownY,
                  bjTightCrownY,
                  bjFlushCrownY,
                ]
              : [
                  bjHighCrownY,
                  bjMidCrownY,
                  bjSnugCrownY,
                  bjTightCrownY,
                  bjFlushCrownY,
                  Math.max(portraitRow0Floor, bjSnugCrownY),
                  portraitRow0Floor,
                  portraitRow0Floor + 2,
                ]
            : isDesktopMultiBj
              ? [bjHighCrownY, bjMidCrownY, bjSnugCrownY, bjTightCrownY, bjFlushCrownY, 12, 10, 8, 6]
              : [bjHighCrownY, bjMidCrownY, bjSnugCrownY];
          for (const ty of bjCrownYs) {
            const clearsCrownStrict = isPortraitView
              ? ty >= portraitRow0Floor && ty + visualH <= headRect.top + 8
              : isDesktopMultiBj
                ? ty >= desktopCeilingFloor && ty + visualH <= headRect.top + 14
                : ty >= desktopCeilingFloor && ty + visualH <= headRect.top - 4;
            if (clearsCrownStrict) {
              const clampedCenter = isPortraitView
                ? Math.max(bjPortraitSafeLeft, Math.min(bjPortraitSafeRightLimit, headCenterX))
                : headCenterX;
              const clampedMid = isPortraitView
                ? Math.max(bjPortraitSafeLeft, Math.min(bjPortraitSafeRightLimit, (vw - w) * 0.5))
                : (vw - w) * 0.5;
              push(clampedCenter, ty);
              push(clampedMid, ty);
              push(isPortraitView ? Math.max(bjPortraitSafeLeft, Math.min(bjPortraitSafeRightLimit, cx)) : cx, ty);
              if (isPortraitView) {
                push(bjPortraitSafeLeft, ty);
                push(bjPortraitSafeRightLimit, ty);
              } else {
                push(headCenterX + 14, ty);
                push(headCenterX - 14, ty);
              }
            }
          }
          // [BUG-P2-G1-08 & BUG-P2-G2-08] When Portrait Blackjack (`448x998` Velvet BJ) frames Hector's giant head right up to the
          // `52px` top cornice (`headRect.top < 84`), park `Hector • Dealer` strictly BELOW his giant ears on the open lower-right
          // velvet wall (`headRect.bottom + 8`, opposite `Dealer J♠` on the lower-left `04a` pocket!) — ZERO overlap with `[💬]`,
          // `[◎]`, ears, eyes, or trunk!
          if (isPortraitView && headRect.top < 84) {
            const belowEarY = Math.max(108, Math.min(Math.round(vh * 0.385), Math.round(headRect.bottom + 8)));
            for (const wallY of [belowEarY, belowEarY + 14, Math.max(108, belowEarY - 12)]) {
              push(vw - edgeMarginX - w, wallY);
              push(edgeMarginX, wallY);
            }
          }
          if (proj.safeNameplateAnchor) {
            const a = proj.safeNameplateAnchor;
            const ax = a.x - w * 0.5;
            const ay = a.y - visualH * 0.5;
            const portraitSafeAnchorAboveShoulders =
              !isPortraitView || ay + visualH <= headRect.top + 8;
            if (
              anchorClearsHead(ax, ay) &&
              portraitSafeAnchorAboveShoulders &&
              (!isDesktopScreen || (ay >= desktopCeilingFloor && Math.abs(ay - bjHighCrownY) <= 56))
            ) {
              push(ax, ay);
              push(ax + 12, ay);
              push(ax - 12, ay);
            }
          }
          // Clean upper crown/ear flanks strictly outside `headRect` (`live_08` & `live_10` pushed-in Portrait fix,
          // NEVER dropping to Hector's shoulders on `360x660` Pre-Deal `ov_13`, and NEVER jumping over the empty
          // right chair on Desktop 4P Blackjack `q11_02` where centered sky `y = 6..24` is open!)
          if (!isDesktopMultiBj) {
            const dealerFlankYs = isPortraitView
              ? [
                  Math.max(portraitRow0Floor, headRect.top - visualH - 2),
                  Math.max(portraitRow0Floor, headRect.top - 4),
                  Math.max(portraitRow0Floor, headRect.top + 6),
                  Math.max(portraitRow0Floor, headRect.top + 18),
                ]
              : isShortLandscape
                ? [
                    Math.max(12, headRect.top + 4),
                    Math.max(14, headRect.top + 10),
                    Math.max(12, headRect.top + 20),
                    Math.max(12, headRect.top + 32),
                    Math.max(12, Math.min(Math.round(vh * 0.28), headRect.bottom - visualH)),
                  ]
                : [
                    Math.max(minTop, headRect.top + 8),
                    Math.max(minTop, headRect.top + 22),
                    Math.max(minTop, headRect.top - 4),
                    Math.max(minTop, headRect.top + 36),
                    Math.max(minTop, Math.min(Math.round(vh * 0.28), headRect.bottom - visualH)),
                  ];
            for (const ty of dealerFlankYs) {
              const safeRight = isPortraitView && ty < 104 ? vw - 64 - w : vw - edgeMarginX - w;
              const safeLeft = isPortraitView && ty < 104 ? Math.max(edgeMarginX, leftObsRight, 64) : Math.max(edgeMarginX, leftObsRight);
              if (outerRightX <= safeRight) {
                push(outerRightX, ty);
                if (outerRightX + 8 <= safeRight) push(outerRightX + 8, ty);
              }
              push(safeRight, ty);
              if (outerLeftX >= safeLeft) {
                push(outerLeftX, ty);
                if (outerLeftX - 8 >= safeLeft) push(outerLeftX - 8, ty);
              } else if (isPortraitView) {
                push(safeLeft, ty);
              }
            }
          }
        } else {
          // 0b. Hold'em 6-Max & Blackjack Tablemates: staggered per-corridor candidates clear of corner chrome & each other
          const safeLeftStart = Math.max(edgeMarginX, leftObsRight);
          const safeRightMaxLeft = Math.max(edgeMarginX, rightObsLeft - w);
          // [R7 rv04..rv08 & BUG-P2-S21-07] On Portrait 6-Max / 4P Blackjack with wing rails active, pin North cleanly
          // in Row-1 (`y = 52..64px`, right beneath the 48px brass top cornice) strictly ABOVE Hector's eyebrows!
          if (hasPortrait6MaxWingRails && compass === 'north') {
            for (const ny of [52, 56, 60, 64]) {
              push((vw - w) * 0.5, ny);
              push(headCenterX, ny);
              push(Math.max(58, (vw - w) * 0.5), ny);
            }
          }
          // [R7 rv10, Q19 live_01b, Auditor BUG-S3-C4-UI-02 & BUG-FC-11]
          // - On Desktop (`1280x800`), try clean above-head skyline FIRST for ALL seats before `safeNameplateAnchor`.
          // - On Portrait North non-Dealer Casino (including Park Bench Head-Turn POV Pan!), ALWAYS defer
          //   `safeNameplateAnchor` so Hector's badge NEVER drops onto his tusk/chest when panning left/right!
          const isPortraitSingleNorth = isPortraitView && items.length === 1 && compass === 'north';
          const isPortraitNorthCasino = isPortraitView && compass === 'north' && !isBjDealer;
          const deferSafeAnchorForAbove =
            isPortraitNorthCasino ||
            ((isDesktopScreen || (hasPortrait6MaxWingRails && compass === 'north') || isPortraitSingleNorth) &&
              canSitAboveHead);
          if (isPortraitNorthCasino) {
            const safeSkyLeft = Math.max(66, Math.min(vw - 68 - w, Math.round(headCenterX)));
            for (const ny of [
              Math.max(minTop, rawAboveY),
              Math.max(minTop, safeInsets.corniceBottom + 4),
              Math.max(minTop, safeInsets.corniceBottom + 12),
              Math.max(minTop, safeInsets.corniceBottom + 20),
            ]) {
              push(safeSkyLeft, ny);
              push(Math.max(66, Math.min(vw - 68 - w, Math.round((vw - w) * 0.5))), ny);
            }
          }
          if (proj.safeNameplateAnchor && !deferSafeAnchorForAbove) {
            const a = proj.safeNameplateAnchor;
            const ax = a.x - w * 0.5;
            const ay = a.y - visualH * 0.5;
            if (ay >= minTop && ay < headRect.bottom - 4 && anchorClearsHead(ax, ay)) {
              push(ax, ay);
              push(ax - 14, ay);
              push(ax + 14, ay);
            }
          }
          if (canSitAboveHead) {
            const aboveYs =
              isDesktopScreen && compass === 'north'
                ? [
                    ...(centerTopBannerClearY > minTop ? [centerTopBannerClearY] : []),
                    Math.max(centerTopBannerClearY || minTop, rawHighAboveY),
                    Math.max(centerTopBannerClearY || minTop, headRect.top - visualH - 22),
                    Math.max(centerTopBannerClearY || minTop, rawAboveY),
                    Math.max(centerTopBannerClearY || minTop, rawTightAboveY),
                    12,
                    18,
                    28,
                    38,
                  ]
                : isDesktopScreen && (seatKey === 'west_far' || seatKey === 'east_far')
                  ? [
                      Math.max(minTop, headRect.top - visualH - 22),
                      Math.max(minTop, rawHighAboveY),
                      Math.max(minTop, rawAboveY),
                      Math.max(minTop, rawTightAboveY),
                      12,
                      22,
                    ]
                  : isShortLandscape && (seatKey === 'west_far' || seatKey === 'east_far')
                    ? [
                        Math.max(minTop, rawFlushAboveY),
                        Math.max(minTop, rawTightAboveY),
                        Math.max(minTop, rawAboveY),
                        Math.max(minTop, rawHighAboveY),
                      ]
                    : [
                        Math.max(minTop, rawAboveY),
                        Math.max(minTop, rawTightAboveY),
                        Math.max(minTop, rawHighAboveY),
                      ];
            for (const ty of aboveYs) {
              if (seatKey === 'west_far') {
                const landBugClearX = isShortLandscape
                  ? Math.min(headCenterX, Math.round(vw * 0.34) - w - 8)
                  : headCenterX;
                if (isShortLandscape) {
                  push(Math.max(safeLeftStart, landBugClearX), ty);
                }
                push(Math.max(safeLeftStart, headCenterX), ty);
                push(headCenterX, ty);
                push(safeLeftStart, ty);
                if (!isDesktopScreen) {
                  push(Math.max(safeLeftStart, headCenterX + 18), ty);
                } else {
                  push(Math.max(safeLeftStart, headCenterX - 18), ty);
                }
              } else if (seatKey === 'east_far') {
                const eastFarRightCap = isDesktopScreen
                  ? Math.min(safeRightMaxLeft, vw - 135 - w)
                  : safeRightMaxLeft;
                push(Math.min(eastFarRightCap, headCenterX), ty);
                push(Math.min(vw - (isDesktopScreen ? 135 : edgeMarginX) - w, headCenterX), ty);
                push(eastFarRightCap, ty);
                push(Math.min(eastFarRightCap, headCenterX - 18), ty);
              } else if (seatKey === 'west_near' || (isDesktopScreen && compass === 'west')) {
                if (isShortLandscape) {
                  push(Math.max(safeLeftStart, headCenterX), Math.max(minTop, ty));
                  push(safeLeftStart, Math.max(minTop, ty));
                }
                if (isDesktopScreen) {
                  // Center West nameplate squarely above Gus's crown (`headCenterX`) strictly below top-left `[🏠] Matt` (`y >= 64`)
                  // AND below top-left banter rail (`y ≈ 138..162`) so it stays cleanly over Gus's crown instead of dropping to shoulder!
                  push(headCenterX, Math.max(64, ty));
                  push(headCenterX, Math.max(138, rawAboveY));
                  push(Math.max(edgeMarginX, headCenterX - 18), Math.max(64, ty));
                  push(Math.max(edgeMarginX, headCenterX - 18), Math.max(138, rawAboveY));
                }
                push(Math.max(safeLeftStart, headCenterX), Math.max(isShortLandscape ? 60 : isPortraitView ? 102 : 64, ty));
                push(edgeMarginX, Math.max(isShortLandscape ? 60 : isPortraitView ? 102 : 64, ty));
                push(headCenterX, ty);
                push(Math.max(safeLeftStart, headCenterX), ty);
                push(edgeMarginX, ty);
              } else if (
                seatKey === 'east_near' ||
                (isDesktopScreen && compass === 'east')
              ) {
                const eastNearFloorY = isShortLandscape ? 56 : isDesktopScreen ? 90 : minTop;
                const eastNearRightEdge = isDesktopScreen
                  ? vw - edgeMarginX - w
                  : vw - edgeMarginX - w;
                const eastNearUpperRightEdge = isDesktopScreen
                  ? Math.min(vw - 142 - w, vw - edgeMarginX - w)
                  : vw - edgeMarginX - w;
                const eastNearClearTvLeft = Math.max(edgeMarginX, vw - 124 - w);
                const desktopBelowBugY = Math.max(eastNearFloorY, Math.min(headRect.top - visualH - 6, Math.max(eastNearFloorY, ty)));
                push(Math.min(eastNearUpperRightEdge, headCenterX), Math.max(minTop, rawAboveY));
                push(Math.min(eastNearRightEdge, headCenterX), desktopBelowBugY);
                push(eastNearRightEdge, Math.max(eastNearFloorY, ty));
                push(Math.min(eastNearRightEdge, headCenterX), Math.max(eastNearFloorY, ty));
                if (isShortLandscape) {
                  push(eastNearClearTvLeft, Math.max(18, Math.min(48, ty)));
                }
                push(Math.min(eastNearUpperRightEdge, safeRightMaxLeft, headCenterX), ty);
                push(eastNearUpperRightEdge, ty);
              } else {
                if (isPortraitSingleNorth) {
                  push((vw - w) * 0.5, ty);
                  push(headCenterX, ty);
                  push(cx, ty);
                } else {
                  push(headCenterX, ty);
                  push(cx, ty);
                  push((vw - w) * 0.5, ty);
                }
                push(headCenterX - 18, ty);
                push(headCenterX + 18, ty);
              }
            }
          } else if (isDesktopScreen && compass === 'north' && !hasMultiVisibleRivalsWide) {
            // [Q15 v05_d1280_xray_no_bleed] When Desktop overhead X-Ray cam pushes tall ears to y <= 24px
            // (`canSitAboveHead === false`), park strictly beside the rival's ears in open wall/window sky
            // rather than dropping onto Gus's chin/collar!
            for (const ty of [18, 34, 52, 70, 88]) {
              if (outerRightX + w <= vw - edgeMarginX) {
                push(outerRightX, ty);
                if (outerRightX + 14 + w <= vw - edgeMarginX) push(outerRightX + 14, ty);
              }
              if (outerLeftX >= Math.max(edgeMarginX, safeLeftStart)) {
                push(outerLeftX, ty);
                if (outerLeftX - 14 >= Math.max(edgeMarginX, safeLeftStart)) push(outerLeftX - 14, ty);
              }
            }
          }
          // Dedicated staggered upper/mid flanks for tight 360x660 / 844x390 / 1280x800 6-Max frames
          const staggerYs = isShortLandscape
            ? seatKey === 'west_far'
              ? [Math.max(minTop, rawAboveY), Math.max(minTop, rawTightAboveY), 2, 6, 16, 28, 36, 48, 60]
              : seatKey === 'east_far'
                ? [Math.max(minTop, rawAboveY), Math.max(minTop, rawTightAboveY), 2, 6, 16, 28, 36, 56, 78]
                : seatKey === 'east_near'
                  ? [
                      48,
                      50,
                      52,
                      54,
                      Math.max(48, rawAboveY),
                      Math.max(48, rawTightAboveY),
                      Math.max(48, headRect.top - visualH - 4),
                      56,
                      62,
                      68,
                      74,
                      76,
                      82,
                      88,
                      92,
                      28,
                      38,
                    ]
                  : seatKey === 'west_near'
                    ? [
                        2,
                        6,
                        14,
                        24,
                        Math.max(minTop, rawAboveY),
                        Math.max(60, rawAboveY),
                        Math.max(60, rawTightAboveY),
                        Math.max(60, headRect.top - visualH - 4),
                        60,
                        66,
                        74,
                        84,
                        96,
                      ]
                    : [
                        Math.max(minTop, safeInsets.corniceBottom + 6, rawAboveY),
                        Math.max(minTop, safeInsets.corniceBottom + 6, rawTightAboveY),
                        Math.max(46, safeInsets.corniceBottom + 6),
                        Math.max(50, safeInsets.corniceBottom + 10),
                        Math.max(54, safeInsets.corniceBottom + 14),
                        Math.max(58, safeInsets.corniceBottom + 18),
                        Math.max(minTop, safeInsets.corniceBottom + 6, landscapeNorthMaxBottom - visualH),
                      ]
            : isPortraitView
              ? seatKey === 'west_far' || seatKey === 'east_far'
                ? [
                    hasPortrait6MaxWingRails ? 128 : minTop,
                    hasPortrait6MaxWingRails ? 146 : minTop + visualH + 4,
                    Math.max(hasPortrait6MaxWingRails ? 120 : minTop, rawAboveY),
                    Math.max(hasPortrait6MaxWingRails ? 120 : minTop, rawTightAboveY),
                    minTop + 14,
                    Math.max(minTop, headRect.top - visualH - 2),
                    Math.max(minTop, headRect.top + 4),
                  ]
                : seatKey === 'west_near' || seatKey === 'east_near'
                  ? [
                      Math.max(102, rawAboveY),
                      Math.max(102, rawTightAboveY),
                      Math.max(102, headRect.top - visualH - 4),
                      Math.max(102, headRect.top + 6),
                      124,
                      148,
                    ]
                  : hasPortrait6MaxWingRails
                    ? [52, 56, 60, 64, Math.max(52, rawAboveY)]
                    : [minTop, minTop + 12, Math.max(minTop, rawAboveY), Math.max(minTop, headRect.top - visualH - 4)]
              : seatKey === 'west_far' || seatKey === 'east_far'
                ? [Math.max(minTop, rawAboveY), Math.max(minTop, rawHighAboveY), 18, 44, 66]
                : seatKey === 'east_near'
                  ? [
                      Math.max(64, rawAboveY),
                      Math.max(64, rawTightAboveY),
                      64,
                      78,
                      96,
                      122,
                      146,
                      160,
                      18,
                      Math.max(92, headRect.top - visualH - 4),
                    ]
                  : seatKey === 'west_near'
                    ? [
                        Math.max(66, rawAboveY),
                        Math.max(66, rawTightAboveY),
                        68,
                        96,
                        124,
                        Math.max(66, headRect.top + 12),
                      ]
                    : [
                        ...(centerTopBannerClearY > minTop
                          ? [centerTopBannerClearY, centerTopBannerClearY + 12]
                          : []),
                        Math.max(centerTopBannerClearY || minTop, rawAboveY),
                        Math.max(centerTopBannerClearY || minTop, rawTightAboveY),
                        Math.max(centerTopBannerClearY || minTop, rawHighAboveY),
                        6,
                        10,
                        14,
                        18,
                        22,
                        32,
                        48,
                        62,
                        76,
                      ];

          for (const ty of staggerYs) {
            if (compass === 'west') {
              const xFloor = ty < (isDesktopScreen ? 64 : 98) ? safeLeftStart : edgeMarginX;
              push(Math.max(xFloor, headCenterX), ty);
              push(xFloor, ty);
              if (outerLeftX >= xFloor) push(outerLeftX, ty);
              if (outerRightX + w <= vw * 0.49) push(Math.max(xFloor, outerRightX), ty);
            } else if (compass === 'east') {
              const desktopRightGuardCeil =
                isDesktopScreen && ty < 90
                  ? Math.min(safeRightMaxLeft, vw - 135 - w)
                  : vw - edgeMarginX - w;
              const landscapeTvCeil =
                isShortLandscape && ty < 48 ? Math.min(safeRightMaxLeft, vw - 124 - w) : desktopRightGuardCeil;
              const xCeil =
                ty < 48
                  ? Math.min(safeRightMaxLeft, desktopRightGuardCeil, landscapeTvCeil)
                  : desktopRightGuardCeil;
              push(Math.min(xCeil, headCenterX), ty);
              push(xCeil, ty);
              if (outerRightX <= xCeil) push(outerRightX, ty);
              if (outerLeftX >= vw * 0.51) push(Math.min(xCeil, outerLeftX), ty);
            } else {
              push(headCenterX, ty);
              push((vw - w) * 0.5, ty);
              if (isShortLandscape && isPoker6MaxTable && !isTableCam) {
                push(Math.max(safeLeftStart, headRect.left - w * 0.48), ty);
                push(Math.min(safeRightMaxLeft, headRect.right - w * 0.52), ty);
              }
              if (!isDesktopScreen) {
                if (outerRightX + w <= safeRightMaxLeft + w) push(outerRightX, ty);
                if (outerLeftX >= safeLeftStart) push(outerLeftX, ty);
              }
            }
          }
        }

        const rawCasinoScanMaxY = Math.min(
          maxMedallionBottom - visualH,
          Math.round(vh * (isShortLandscape ? 0.56 : 0.46)),
        );
        // [Auditor BUG-FC-11 & BUG-S3-C5-10]
        // - On Portrait North (including Head-Turn POV Pan!), NEVER let North drop across tusk/chest/cards!
        // - On Desktop 6-Max `west_far`/`east_far` (`wide_batch1_heroes5_park` Cleo), keep scan strictly ABOVE
        //   Cleo's ear tips (`headRect.top - visualH`) so `♦ Cleo · $490 · BB` NEVER drops onto her right ear/cheek!
        const isBjPortraitResult = Boolean(
          isBjDealer &&
            isPortraitView &&
            (state.visual.blackjackHud?.phase === 'hand_over' ||
              state.visual.phase === 'hand_over' ||
              state.visual.phase === 'match_over'),
        );
        const casinoScanMaxY =
          isBjPortraitResult
            ? Math.min(rawCasinoScanMaxY, Math.max(minTop + 18, Math.round(vh * 0.215)))
            : isBjDealer && isPortraitView
              ? Math.min(rawCasinoScanMaxY, Math.max(minTop + 20, Math.round(vh * 0.31)))
            : isPortraitView && compass === 'north'
              ? Math.min(
                  rawCasinoScanMaxY,
                  Math.max(
                    minTop + 20,
                    headRect.top >= safeInsets.corniceBottom + 24
                      ? Math.min(headRect.top - visualH + 4, safeInsets.corniceBottom + 48)
                      : safeInsets.corniceBottom + 44,
                  ),
                )
              : isDesktopScreen && (seatKey === 'west_far' || seatKey === 'east_far') && headRect.top >= 72
                ? Math.min(rawCasinoScanMaxY, Math.max(minTop + 16, headRect.top - visualH - 2))
                : rawCasinoScanMaxY;

        // 0b-portrait-bj: When North Blackjack Dealer's head rises right up against the safe-area cornice
        // (e.g. Hector on 448x998 with 48px safe-top in `p2_01_bj_wager_448.png` or `08_bj_settle_p448.png`),
        // seat the dealer nameplate cleanly on the open curved wooden table rim right below the dealer's trunk/paws (`0px` on face/tusks/cards!).
        if (isBjDealer && isPortraitView && !canSitAboveHead) {
          const hasTopActionBanner = Boolean(
            typeof document !== 'undefined' &&
              (() => {
                const act = document.querySelector<HTMLElement>('[data-testid="bc-action-statement"]');
                if (!act || act.hidden) return false;
                const ar = act.getBoundingClientRect();
                return ar.width > 1 && ar.height > 1 && ar.top < vh * 0.28;
              })(),
          );
          if (hasTopActionBanner && vh >= 800) {
            const lowerWoodRailY = Math.min(casinoScanMaxY, Math.round(vh * 0.482));
            for (const dy of [0, 8, -8, 16]) {
              const ty = lowerWoodRailY + dy;
              if (ty >= minTop && ty <= casinoScanMaxY) {
                push(clampX(headCenterX, w), ty);
                push(clampX((vw - w) * 0.5, w), ty);
              }
            }
          }
          const tableRimY = Math.max(
            minTop + 4,
            Math.min(Math.round(vh * 0.31), Math.max(Math.round(headRect.bottom + 8), Math.round(vh * 0.255))),
          );
          for (const dy of [0, 10, 20, -10]) {
            const ty = tableRimY + dy;
            if (ty >= minTop && ty <= casinoScanMaxY) {
              push(clampX(headCenterX, w), ty);
              push(clampX((vw - w) * 0.5, w), ty);
            }
          }
        }
        // 0c. Lane-scoped open-pocket grid scan (guarantees 0px head/chrome/medallion collision!)
        const idealCasinoX = isBjDealer
          ? headCenterX
          : compass === 'west'
            ? Math.max(edgeMarginX, Math.min(headCenterX, vw * 0.44 - w * 0.5))
            : compass === 'east'
              ? Math.min(vw - edgeMarginX - w, Math.max(headCenterX, vw * 0.56 - w * 0.5))
              : headCenterX;
        const idealCasinoY =
          isBjDealer && isDesktopScreen && items.length === 1
            ? Math.max(76, Math.min(118, canSitAboveHead && rawAboveY >= 64 ? rawAboveY : headRect.top + 18))
            : canSitAboveHead
              ? Math.max(minTop, rawAboveY)
              : Math.max(minTop, headRect.top + 6);
        const scanMinX =
          (seatKey === 'east_near' ||
            ((isDesktopScreen || isShortLandscape) && state.visual.gameId === 'blackjack' && compass === 'east'))
            ? Math.min(
                Math.max(edgeMarginX, vw - edgeMarginX - w),
                Math.max(
                  Math.floor(vw * (isDesktopScreen ? 0.72 : 0.66)),
                  Math.floor(headRect.left - 24),
                ),
              )
            : compass === 'east'
              ? Math.max(
                  edgeMarginX,
                  isPortraitView
                    ? Math.floor(vw * 0.48 - w * 0.5)
                    : Math.floor(vw * 0.50),
                )
              : compass === 'north' && (isShortLandscape || isDesktopScreen)
                ? Math.max(edgeMarginX, Math.floor(vw * (isDesktopScreen ? 0.36 : 0.30)))
                : edgeMarginX;
        const scanMaxX =
          seatKey === 'west_near' && isDesktopScreen
            ? Math.min(vw - edgeMarginX - w, Math.max(edgeMarginX, Math.ceil(vw * 0.28 - w)))
            : isShortLandscape && state.visual.gameId === 'blackjack' && compass === 'west'
              ? Math.min(vw - edgeMarginX - w, Math.max(edgeMarginX, Math.ceil(vw * 0.34 - w)))
              : compass === 'west'
              ? Math.min(
                  vw - edgeMarginX - w,
                  Math.max(
                    edgeMarginX,
                    isPortraitView
                      ? Math.ceil(vw * 0.52 - w * 0.5)
                      : Math.ceil(vw * 0.50 - w),
                  ),
                )
              : compass === 'east' && isDesktopScreen
                ? vw - edgeMarginX - w
                : compass === 'north' && (isShortLandscape || isDesktopScreen)
                  ? Math.min(vw - edgeMarginX - w, Math.ceil(vw * (isDesktopScreen ? 0.64 : 0.70) - w))
                  : vw - edgeMarginX - w;
        const casinoGrid: Array<{ left: number; top: number; dist: number }> = [];
        const cStepX = vw < 440 ? 8 : 14;
        const cStepY = 8;
        const casinoScanStartY =
          isBjDealer && isDesktopScreen && items.length === 1
            ? Math.max(minTop, 64)
            : isBjDealer && isShortLandscape
              ? Math.max(minTop, 12)
              : minTop;
        for (let ty = casinoScanStartY; ty <= casinoScanMaxY; ty += cStepY) {
          for (let lx = scanMinX; lx <= Math.max(scanMinX, scanMaxX); lx += cStepX) {
            casinoGrid.push({
              left: lx,
              top: ty,
              dist: Math.hypot(lx - idealCasinoX, ty - idealCasinoY),
            });
          }
        }
        casinoGrid.sort((a, b) => a.dist - b.dist);
        for (const cg of casinoGrid) {
          push(cg.left, cg.top);
        }
        return out;
      }

      // Priority 1: North rival — on Portrait across ALL games & ALL 10 rivals (Hearts Cleo, Gin Gus, Old Maid, Go Fish, Classic War, Crazy Eights),
      // pin cleanly 6-10px strictly ABOVE the rival's head/ears (`y = Math.max(minTop + 2, headRect.top - visualH - 6)`)
      // whenever headroom exists above `minTop` (`headRect.top >= minTop + visualH + 4`) —
      // curing BOTH Gin/Hearts held-fan overlaps AND mid-turn cliff teleports between sky and rail!
      const rivalForCompass = rivalById.get(proj.playerId);
      const isOldMaidPickDonor = Boolean(
        state.visual.gameId === 'old_maid' &&
          rivalForCompass?.allowBlindSlotPick &&
          rivalForCompass.handCount > 0,
      );
      const portraitSkyFloorY = minTop + 2;
      const hasActiveUpperBanter = Boolean(
        typeof document !== 'undefined' &&
          (() => {
            const bEl = document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
            if (!bEl || bEl.hidden || !bEl.textContent?.trim()) return false;
            const br = bEl.getBoundingClientRect();
            return br.width > 1 && br.height > 1 && br.top < vh * 0.45;
          })(),
      );
      const isCrazyEightsQuietNorthSky =
        compass === 'north' &&
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        (state.visual.gameId === 'crazy_eights' || state.visual.gameId === 'go_fish') &&
        !hasActiveUpperBanter &&
        headRect.top >= minTop + visualH - 12;
      // Portrait 4P Hearts / Crazy Eights / Go Fish (`s3_05`): all 10 rivals across all 5 venues have
      // `headRect.top = 89..145px` on `390x844` — ample 0px-overlap sky directly below Row-0 (`row0ClearY ~ 56px`):
      // `max(minTop + 35 (85px), row0ClearY + visualH + headProtectionPad)` guarantees Hector (`89..107px`),
      // Rocco (`91px`), and Pip (`97px`) stay cleanly in the upper crown safe band across 24-28px plate heights
      // instead of dropping onto Hector's crimson card fan (`364..419px`), while preserving Pass-29b pitch-lock (`84px < 85px`)!
      const portraitNorthSkyThreshold = hasPortraitSideRivals
        ? Math.max(minTop + 35, row0ClearY + visualH + headProtectionPad)
        : minTop + visualH + 22;
      const ginTopRightLimit = Math.min(vw - edgeMarginX, portraitTopStreakLeft);
      const ginCombinedStatBottom = Math.max(portraitTopStatBottom, portraitTopStreakBottom);
      // [Lead C4-UI-02 + Auditor BUG-C3-P0-04]: On 2P Portrait Gin, ALWAYS anchor North nameplate cleanly in the upper sky
      // (top-right beside `GRN`, OR in the open stone-bridge flanks directly under `GRN` / `2× STREAK` clear of Beau's tall crown!) —
      // NEVER drop to `y=472px` across the rival's red 10-card fan!
      const isGinPortraitTopRightSky =
        compass === 'north' &&
        isPortraitView &&
        state.visual.gameId === 'gin_rummy' &&
        !hasActiveUpperBanter;
      const preferPortraitNorthSky =
        compass === 'north' &&
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        (isCrazyEightsQuietNorthSky || isGinPortraitTopRightSky || headRect.top >= portraitNorthSkyThreshold);
      const lockPortraitNorthRail =
        compass === 'north' &&
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        !preferPortraitNorthSky;
      // Portrait West/East in 3P Go Fish: ALWAYS float `◆ ASK ▸ Glimmer/Hank` cleanly ABOVE the rival's
      // head/feathers/ears (`y <= headRect.top - visualH - 6`, >= minTop) — NEVER across their shoulder/chest/fan!
      const isGoFishZoomedSideTarget =
        (compass === 'west' || compass === 'east') &&
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        state.visual.gameId === 'go_fish' &&
        headRect.top >= minTop + visualH + 6;
      const lockPortraitSideRail =
        (compass === 'west' || compass === 'east') &&
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        !isGoFishZoomedSideTarget;
      const sideFanFloorY = proj.heldFanRect
        ? Math.ceil(proj.heldFanRect.maxY) + 6
        : Math.round(vh * (state.visual.gameId === 'go_fish' ? 0.42 : 0.40));
      const lockedSideRailY = Math.max(
        belowHeadY,
        Math.min(
          maxMedallionBottom - visualH,
          Math.max(Math.round(vh * (state.visual.gameId === 'go_fish' ? 0.418 : 0.40)), sideFanFloorY),
        ),
      );
      const lockedNorthRailY = (() => {
        if (state.visual.gameId === 'old_maid') {
          const oldMaidTarget =
            oldMaidNorthPairTop !== null
              ? Math.min(Math.round(vh * 0.385), oldMaidNorthPairTop - visualH - 6)
              : Math.round(vh * 0.38);
          return Math.max(belowHeadY, Math.min(maxMedallionBottom - visualH, oldMaidTarget));
        }
        if (state.visual.gameId === 'gin_rummy') {
          const hasGenerousCenterGap =
            ginPortraitCenterPileTop === null || ginPortraitCenterPileTop >= Math.round(vh * 0.58);
          // [BUG-C2-07 + broadcast_presentation Test #29] Keep Gin North medallion below rival's held card fan when
          // generous center air exists, while strictly staying >= 52px above compact center piles so 2-line Gin
          // discard/draw prompts (`ginPromptRect`) NEVER collide with `ginNorthBox`!
          const ginRailTarget = proj.heldFanRect
            ? Math.ceil(proj.heldFanRect.maxY) + 8
            : hasGenerousCenterGap
              ? Math.round(vh * 0.505)
              : Math.min(Math.round(vh * 0.425), ginPortraitCenterPileTop - visualH - 52);
          const ginRailMaxY = proj.heldFanRect
            ? Math.min(
                ginPortraitCenterPileTop !== null ? ginPortraitCenterPileTop - visualH - 8 : Math.round(vh * 0.54),
                Math.round(vh * 0.54),
              )
            : hasGenerousCenterGap
              ? Math.round(vh * 0.52)
              : Math.min(Math.round(vh * 0.47), ginPortraitCenterPileTop - visualH - 52);
          return Math.max(
            belowHeadY,
            Math.min(maxMedallionBottom - visualH, Math.min(ginRailMaxY, ginRailTarget)),
          );
        }
        const baseRailY = vh >= 720 ? Math.round(vh * 0.425) : Math.round(vh * 0.40);
        const ownFanBottom = proj.heldFanRect
          ? Math.ceil(proj.heldFanRect.maxY) + 4
          : Math.max(belowHeadY, baseRailY);
        return Math.max(
          belowHeadY,
          Math.min(maxMedallionBottom - visualH, Math.min(Math.round(vh * 0.455), ownFanBottom)),
        );
      })();
      if (compass === 'north') {
        const isOldMaidDiagonalNorth =
          state.visual.gameId === 'old_maid' &&
          isPortraitView &&
          Math.abs(proj.anchorX - vw * 0.5) > vw * 0.08;
        const trueHeadX = clampX(headCenterX, w);
        const centeredX = isOldMaidDiagonalNorth ? trueHeadX : (vw - w) * 0.5;
        if (preferPortraitNorthSky) {
          // [BUG-034 & r3_03] Pin SNUGLY 6-14px strictly ABOVE rival's head/ears — and on Portrait 3P/4P Blackjack/Poker
          // when side off-screen cues (`< Cleo • $1,000` at y >= 98) are active, anchor North Dealer cleanly into the
          // Row-1 upper window (`y = 56..84px`) strictly ABOVE the side edge cues so `< Cleo` NEVER clips `Shelldon • Dealer`!
          const isPortraitCasinoSideCueSky =
            isPortraitView &&
            isCasinoTable &&
            hasPortraitSideRivals &&
            !hasActiveUpperBanter &&
            headRect.top >= 112;
          const casinoSideCueCapY = Math.max(
            Math.max(minTop + 2, row0ClearY),
            Math.min(86 - visualH, headRect.top - visualH - 6),
          );
          const crazySkyCapY = Math.max(115, minTop + 26);
          const skyCapY = isCrazyEightsQuietNorthSky
            ? crazySkyCapY
            : isPortraitCasinoSideCueSky
              ? casinoSideCueCapY
              : Math.max(115, headRect.top - visualH - 6);
          const pinnedAboveEarsY = Math.min(
            skyCapY,
            Math.max(
              isCrazyEightsQuietNorthSky
                ? minTop
                : isPortraitCasinoSideCueSky
                  ? Math.max(minTop + 2, row0ClearY)
                  : portraitSkyFloorY,
              headRect.top - visualH - 6,
            ),
          );
          const snugUpperFloorY = Math.max(
            isCrazyEightsQuietNorthSky
              ? minTop
              : isPortraitCasinoSideCueSky
                ? Math.max(minTop + 2, row0ClearY)
                : portraitSkyFloorY,
            Math.min(skyCapY, headRect.top - visualH - 22),
          );
          const topSlotCenterX = clampX(
            Math.min(rightObsLeft - w, Math.max(leftObsRight, portraitTopStatRight > 0 ? portraitTopStatRight : trueHeadX)),
            w,
          );
          // [Stage 7 BUG-UI-05] Portrait Classic War single-rival (`06_classic_war_flip.png`): when live Broadcast bug
          // (`★ SHOWTIME`) or real safe-area top inset is present, tuck `♦ Beau · 26 cards` cleanly into the top-right
          // cornice sky (matching `04_gin_rummy_2p.png`) while preserving legacy `broadcast_presentation.test.ts:10295`!
          if (
            state.visual.gameId === 'classic_war' &&
            !hasPortraitSideRivals &&
            (portraitTopStatRight > 0 || portraitTopStatBottom > 0 || safeInsets.top >= 20) &&
            headRect.top >= minTop + visualH + 18
          ) {
            const warTopRightX = clampX(vw - edgeMarginX - w, w);
            const warTopY = Math.max(minTop + 2, row0ClearY);
            if (portraitTopStatRight <= 0 || warTopRightX >= portraitTopStatRight) {
              push(warTopRightX, warTopY);
              push(warTopRightX, minTop + 2);
            }
            push(trueHeadX, warTopY);
            push(centeredX, warTopY);
          }
          if (isGinPortraitTopRightSky) {
            const ginRightX = clampX(ginTopRightLimit - w, w);
            const ginTopY = Math.max(minTop + 2, row0ClearY);
            if ((portraitTopStatRight <= 0 || ginRightX >= portraitTopStatRight) && ginRightX + w <= ginTopRightLimit) {
              push(ginRightX, ginTopY);
              push(ginRightX, minTop + 2);
              push(ginRightX, Math.min(ginTopY + 10, Math.max(minTop + 2, headRect.top - visualH - 4)));
            }
            // Open upper sky directly below `GRN` / `2× STREAK` — try right flank, left flank, AND centered above crown!
            const belowStreakY = Math.max(minTop + 2, portraitTopStreakBottom > 0 ? portraitTopStreakBottom + 2 : ginTopY);
            const belowStatY = Math.max(minTop + 2, ginCombinedStatBottom > 0 ? ginCombinedStatBottom + 2 : ginTopY);
            const flushRightX = clampX(vw - edgeMarginX - w, w);
            const flushLeftX = edgeMarginX;
            push(flushRightX, belowStreakY);
            push(flushRightX, belowStatY);
            push(centeredX, belowStatY);
            push(trueHeadX, belowStatY);
            push(flushLeftX, belowStatY);
            const aboveCrownY = Math.max(belowStatY, headRect.top - visualH - 6);
            push(centeredX, aboveCrownY);
            push(trueHeadX, aboveCrownY);
            push(flushRightX, Math.max(belowStreakY, headRect.top - visualH + 14));
            push(flushLeftX, Math.max(belowStatY, headRect.top - visualH + 14));
            push(centeredX, minTop + 2);
            push(trueHeadX, minTop + 2);
          }
          if (portraitTopStatRight > 0) {
            // [Graphics #1 c7_02 + Auditor GRN KNOCK WATCH]: When a top-left Broadcast stat card (`GFTV · OCEAN REPORT`
            // or `GRN · KNOCK WATCH`) is live on Portrait, prefer clearing right of it (`>= 8px` gap) or cleanly beneath it FIRST!
            const rightClearX = clampX(portraitTopStatRight, w);
            if (rightClearX + w <= vw - edgeMarginX) {
              push(rightClearX, pinnedAboveEarsY);
              push(rightClearX, Math.max(minTop + 2, pinnedAboveEarsY - 6));
              push(rightClearX, minTop + 2);
            }
            if (portraitTopStatBottom > 0 && portraitTopStatBottom + visualH <= headRect.top + 6) {
              push(trueHeadX, portraitTopStatBottom);
              push(centeredX, portraitTopStatBottom);
            }
          }
          push(trueHeadX, pinnedAboveEarsY);
          push(trueHeadX, Math.min(skyCapY, Math.max(snugUpperFloorY, aboveHeadY)));
          push(centeredX, pinnedAboveEarsY);
          push(topSlotCenterX, pinnedAboveEarsY);
          push(trueHeadX, Math.max(snugUpperFloorY, pinnedAboveEarsY - 6));
          push(centeredX, Math.max(snugUpperFloorY, pinnedAboveEarsY - 6));
          push(topSlotCenterX, Math.max(snugUpperFloorY, pinnedAboveEarsY - 6));
          push(trueHeadX, Math.max(snugUpperFloorY, pinnedAboveEarsY - 12));
          push(centeredX, snugUpperFloorY);
          push(trueHeadX, snugUpperFloorY);
          if (hasPortraitSideRivals) {
            const topClearCrownY = Math.max(minTop + 2, row0ClearY);
            const tightCrownClearY = Math.max(minTop + 2, headRect.top - headProtectionPad - visualH - 1);
            const flushCrownClearY = Math.max(minTop + 2, headRect.top - headProtectionPad - visualH);
            for (const skyY of [topClearCrownY, tightCrownClearY, flushCrownClearY, 56, minTop + 4, minTop + 2]) {
              if (skyY + visualH <= headRect.top - headProtectionPad) {
                push(trueHeadX, skyY);
                push(centeredX, skyY);
                push(topSlotCenterX, skyY);
              }
            }
          }
          if (isCrazyEightsQuietNorthSky) {
            for (const skyY of [
              Math.min(crazySkyCapY, Math.max(minTop, headRect.top - visualH - 4)),
              Math.min(crazySkyCapY, Math.max(minTop, headRect.top - visualH - 2)),
              Math.min(crazySkyCapY, Math.max(minTop, topClearY - 3)),
              Math.min(crazySkyCapY, Math.max(minTop, topClearY)),
              minTop + 5,
              minTop + 4,
              minTop,
              Math.min(crazySkyCapY, minTop + 34),
            ]) {
              push(trueHeadX, skyY);
              push(centeredX, skyY);
              push(clampX(leftObsRight, w), skyY);
              push(clampX(rightObsLeft - w, w), skyY);
            }
          }
          if (state.visual.gameId === 'go_fish') {
            // [Auditor BUG-S6-C1-10] Keep 2P Portrait Go Fish North (`♦ Gus · 0 Books · 9c [Asked: 6]`) strictly
            // in the upper sky (flush top-right / centered above ears — NEVER dropping onto Gus's held card fan!).
            const gfFlushRightX = clampX(vw - edgeMarginX - w, w);
            const gfBelowBugY = Math.max(minTop + 2, portraitTopStatBottom > 0 ? portraitTopStatBottom + 2 : minTop + 2);
            const gfAboveCrownY = Math.max(minTop + 2, headRect.top - visualH - 6);
            push(gfFlushRightX, minTop + 2);
            push(gfFlushRightX, gfBelowBugY);
            push(gfFlushRightX, gfAboveCrownY);
            push(centeredX, minTop + 2);
            push(centeredX, gfBelowBugY);
            push(centeredX, gfAboveCrownY);
            push(trueHeadX, gfAboveCrownY);
          } else {
            push(trueHeadX, lockedNorthRailY);
            push(centeredX, lockedNorthRailY);
            push(trueHeadX, belowHeadY);
          }
        } else if (lockPortraitNorthRail) {
          push(trueHeadX, lockedNorthRailY);
          push(centeredX, lockedNorthRailY);
          push(trueHeadX, Math.max(belowHeadY, lockedNorthRailY - 8));
          push(trueHeadX, Math.min(maxMedallionBottom - visualH, lockedNorthRailY + 8));
          push(trueHeadX, Math.max(belowHeadY, lockedNorthRailY - 16));
          push(trueHeadX, Math.min(maxMedallionBottom - visualH, lockedNorthRailY + 16));
          push(centeredX, Math.max(belowHeadY, Math.round(vh * 0.41)));
          push(trueHeadX, belowHeadY);
          if (isOldMaidDiagonalNorth) {
            push(cx, lockedNorthRailY);
            push(cx, belowHeadY);
          }
        } else if (isShortLandscape && !isTableCam) {
          // [Auditor BUG-C4-P0-05] During Landscape Blackjack `dealer_peek` camera zoom onto Dealer's cards,
          // pin `♦ SHELLDON · DEALER` cleanly into the top sky (`y = 6..26px`) so it NEVER crosses `K♥` / hole card!
          const isLandscapeBjPeekNorth = Boolean(
            state.visual.gameId === 'blackjack' &&
              (state.visual.blackjackHud?.phase === 'dealer_peek' ||
                state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ace' ||
                state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ten' ||
                (typeof document !== 'undefined' && document.body?.dataset.cameraPreset === 'bj_dealer_peek')),
          );
          if (isLandscapeBjPeekNorth) {
            const peekTopY = Math.max(6, minTop);
            push(headCenterX, peekTopY);
            push((vw - w) * 0.5, peekTopY);
            push(Math.max(66, leftObsRight), peekTopY);
            push(Math.min(vw - edgeMarginX - w, rightObsLeft - w), peekTopY);
          }
          // Compact Landscape 844x390:
          // Priority A: directly centered above rival's true projected head (`|dx| <= 24px`).
          const tightAboveY = headRect.top - visualH - 2;
          const northTopYs = [
            ...(centerTopBannerClearY > minTop && centerTopBannerClearY + visualH <= headRect.top - 1
              ? [centerTopBannerClearY]
              : []),
            ...(aboveHeadY >= minTop ? [aboveHeadY] : []),
            ...(tightAboveY >= minTop ? [tightAboveY] : []),
            ...(topClearY > minTop && topClearY + visualH <= headRect.top - 1 ? [topClearY] : []),
            minTop + 2,
            minTop,
          ];
          for (const ty of northTopYs) {
            push(headCenterX, ty);
            push(headCenterX - 10, ty);
            push(headCenterX + 10, ty);
            push(headCenterX - 20, ty);
            push(headCenterX + 20, ty);
          }
          // Priority B (`d05` 844x390 Gin Hector fix): when tall ears/crown fill y <= 24px,
          // park cleanly in the open upper crown/shoulder sky beside Hector's ears — NEVER dropping
          // below his head onto his held card fan or the center `8♣` upcard!
          const maxFlankTop = Math.max(minTop + 4, landscapeNorthMaxBottom - visualH);
          const flankCrownYs = [
            minTop + 4,
            14,
            24,
            38,
            54,
            Math.min(maxFlankTop, 72),
            Math.min(maxFlankTop, 92),
          ];
          for (const ty of flankCrownYs) {
            if (outerRightX + w <= vw - edgeMarginX) {
              push(outerRightX, ty);
              push(outerRightX + 8, ty);
              if (outerRightX + 20 + w <= vw - edgeMarginX) push(outerRightX + 20, ty);
            }
            if (outerLeftX >= edgeMarginX) {
              push(outerLeftX, ty);
              push(outerLeftX - 8, ty);
              if (outerLeftX - 20 >= edgeMarginX) push(outerLeftX - 20, ty);
            }
          }
        } else {
          // Desktop (1280x800): pin cleanly 6-10px directly above rival's ears/head — NEVER floating way up on wall sconce!
          // And when overhead X-Ray cam pushes tall ears to y <= 24px (`q15_04_d1280_xray.png`), park cleanly in the
          // open wall/window flanks beside the rival's ears rather than dropping onto their chin/collar!
          const primaryNorthX = isPortraitView ? trueHeadX : headCenterX;
          const tightAboveY = headRect.top - visualH - 4;
          const desktopCloseAboveY = Math.max(minTop + 2, headRect.top - visualH - 6);
          if (aboveHeadY >= minTop) {
            push(primaryNorthX, desktopCloseAboveY);
            push(primaryNorthX, aboveHeadY);
            push(primaryNorthX, Math.max(minTop, aboveHeadY - 8));
            push(primaryNorthX - 16, desktopCloseAboveY);
            push(primaryNorthX + 16, desktopCloseAboveY);
            push(primaryNorthX, minTop + 2);
            push(primaryNorthX, minTop);
          } else if (tightAboveY >= minTop) {
            push(primaryNorthX, tightAboveY);
            push(primaryNorthX, minTop);
          } else if (isPortraitView) {
            push(trueHeadX, lockedNorthRailY);
            push(trueHeadX, belowHeadY);
          } else {
            for (const ty of [minTop + 4, 24, 42, 60, 78]) {
              if (outerRightX + w <= vw - edgeMarginX) {
                push(outerRightX, ty);
                if (outerRightX + 14 + w <= vw - edgeMarginX) push(outerRightX + 14, ty);
              }
              if (outerLeftX >= edgeMarginX) {
                push(outerLeftX, ty);
                if (outerLeftX - 14 >= edgeMarginX) push(outerLeftX - 14, ty);
              }
            }
          }
        }
      } else if (isShortLandscape && !isTableCam) {
        // Compact Landscape 844x390 West/East: lock strictly centered directly above each rival's true head (`|dx| <= 24px`),
        // NEVER shifting `87-160px` sideways into the window!
        const tightAboveY = headRect.top - visualH - 2;
        const sideTopYs = [
          ...(aboveHeadY >= minTop ? [aboveHeadY] : []),
          ...(tightAboveY >= minTop ? [tightAboveY] : []),
          minTop + 2,
          minTop,
        ];
        if (compass === 'west') {
          // [e05 915x412 Crazy 8s] Guard against 2-line top-left banter brushing the top edge of West seat medallion!
          const westBanterClearY =
            typeof document !== 'undefined'
              ? (() => {
                  let maxB = 0;
                  document
                    .querySelectorAll<HTMLElement>('[data-testid="bc-banter-rail"], [data-testid="bc-banter"], .bc-banter')
                    .forEach((el) => {
                      if (el.hidden) return;
                      const r = el.getBoundingClientRect();
                      if (r.width > 4 && r.height > 4 && r.top < 84 && r.left < vw * 0.55) {
                        maxB = Math.max(maxB, Math.ceil(r.bottom) + 6);
                      }
                    });
                  return maxB;
                })()
              : 0;
          const westTopYs = [
            ...(westBanterClearY > minTop ? [westBanterClearY] : []),
            ...sideTopYs,
          ];
          const baseWestX = Math.max(leftObsRight, headCenterX);
          for (const ty of westTopYs) {
            push(headCenterX, ty);
            push(baseWestX, ty);
            push(headCenterX + 12, ty);
            push(headCenterX - 12, ty);
            push(headCenterX + 22, ty);
            push(headCenterX - 22, ty);
          }
        } else if (compass === 'east') {
          const maxEastLeft = Math.max(edgeMarginX, rightObsLeft - w);
          const eastHeadX = Math.min(maxEastLeft, headCenterX);
          for (const ty of sideTopYs) {
            push(eastHeadX, ty);
            push(headCenterX, ty);
            push(Math.min(maxEastLeft, headCenterX - 12), ty);
            push(Math.min(maxEastLeft, headCenterX + 12), ty);
            push(Math.min(maxEastLeft, headCenterX - 22), ty);
          }
        }
      } else if (isDesktopScreen && !isTableCam) {
        // Desktop (1280x800) West/East: anchor directly 6-10px above each seated rival's head/crest
        // BEFORE consulting `safeNameplateAnchor`, so 4P Hearts plates never float up on wall sconces at y=55-85!
        const desktopCloseAboveY = Math.max(minTop + 2, headRect.top - visualH - 6);
        const deskXs =
          compass === 'east'
            ? [
                Math.min(rightObsLeft - w, headCenterX),
                headCenterX,
                headCenterX - 18,
                headCenterX + 18,
              ]
            : [Math.max(leftObsRight, headCenterX), headCenterX, headCenterX + 18, headCenterX - 18];
        if (aboveHeadY >= minTop) {
          for (const ty of [desktopCloseAboveY, aboveHeadY, Math.max(minTop, aboveHeadY - 8)]) {
            for (const lx of deskXs) push(lx, ty);
          }
        }
      } else if (isGoFishZoomedSideTarget) {
        // 3P Go Fish Ask Target-Lock (West Glimmer / East Shelldon):
        // ALWAYS park strictly ABOVE the rival's head/feathers (`y <= headRect.top - visualH - 6`),
        // clamped inside `[8px, vw - w - 8px]` AND trying `leftObsRight` / `rightObsLeft - w` so `[💬]` / `[◎]`
        // NEVER bounce `ASK ▸ Glimmer` down onto her denim shoulder!
        const tightAboveHeadY = Math.max(minTop + 2, headRect.top - visualH - 6);
        const highAboveEarsY = Math.max(minTop + 4, Math.min(aboveHeadY, headRect.top - visualH - 30));
        const centeredSideX = clampX(headCenterX, w);
        const clearLeftX = clampX(Math.max(edgeMarginX, leftObsRight), w);
        const clearRightX = clampX(Math.min(vw - edgeMarginX - w, rightObsLeft - w), w);
        const midX = clampX((vw - w) * 0.5, w);
        const sideAboveYs = [tightAboveHeadY, aboveHeadY, highAboveEarsY, Math.max(minTop + 2, aboveHeadY - 12)];
        const sideAboveXs =
          compass === 'west'
            ? [centeredSideX, clearLeftX, midX, clearRightX]
            : [centeredSideX, clearRightX, midX, clearLeftX];
        for (const ty of sideAboveYs) {
          for (const lx of sideAboveXs) push(lx, ty);
        }
      } else if (lockPortraitSideRail) {
        // Portrait West/East (Hearts, Old Maid, Crazy Eights, tight Go Fish):
        // When clean headroom exists above ears/crest (`headRect.top >= minTop + visualH + 4`), pin cleanly
        // ABOVE the rival's head FIRST (clearing `[💬]`/`[◎]` & strictly within `[8px, vw - w - 8px]`) —
        // guaranteeing Old Maid `◆ Camille • 8c | ◄ Pick 1` NEVER covers her pickable card fan!
        const minSideAboveHeadTop = isOldMaidPickDonor ? minTop + visualH + 4 : minTop + visualH + 6;
        if (headRect.top >= minSideAboveHeadTop) {
          const sideSkyFloor = isOldMaidPickDonor ? minTop + 2 : Math.min(74, Math.max(minTop + 2, headRect.top - visualH - 6));
          const tightAboveHeadY = Math.max(sideSkyFloor, headRect.top - visualH - 6);
          const clearLeftX = clampX(Math.max(edgeMarginX, leftObsRight), w);
          const clearRightX = clampX(Math.min(vw - edgeMarginX - w, rightObsLeft - w), w);
          const sideAboveXs =
            compass === 'west'
              ? [clampX(headCenterX, w), clearLeftX, clampX((vw - w) * 0.5, w), clearRightX]
              : [clampX(headCenterX, w), clearRightX, clampX((vw - w) * 0.5, w), clearLeftX];
          for (const lx of sideAboveXs) {
            push(lx, tightAboveHeadY);
            if (aboveHeadY >= minTop) push(lx, aboveHeadY);
            if (isOldMaidPickDonor) push(lx, Math.max(minTop + 2, headRect.top - visualH - 4));
          }
        }
        const sideX =
          compass === 'west'
            ? Math.max(edgeMarginX, Math.min(cx, vw * 0.36 - w * 0.5))
            : Math.min(vw - edgeMarginX - w, Math.max(cx, vw * 0.64 - w * 0.5));
        const edgeX = compass === 'west' ? edgeMarginX : vw - edgeMarginX - w;
        const railYs = [
          lockedSideRailY,
          Math.max(belowHeadY, sideFanFloorY),
          Math.max(belowHeadY, Math.round(vh * 0.385)),
          Math.min(maxMedallionBottom - visualH, Math.round(vh * 0.425)),
          Math.min(maxMedallionBottom - visualH, Math.round(vh * 0.46)),
          Math.max(belowHeadY, lockedSideRailY - 14),
          Math.min(maxMedallionBottom - visualH, lockedSideRailY + 14),
          belowHeadY,
        ];
        for (const ry of railYs) {
          push(sideX, ry);
          push(cx, ry);
          push(headCenterX, ry);
          push(edgeX, ry);
        }
      }

      if (
        proj.safeNameplateAnchor &&
        !lockPortraitNorthRail &&
        !lockPortraitSideRail &&
        !preferPortraitNorthSky &&
        !isShortLandscape &&
        !isDesktopScreen
      ) {
        const a = proj.safeNameplateAnchor;
        const ax = a.x - w * 0.5;
        const ay = a.y - visualH * 0.5;
        push(ax, ay);
        push(ax, ay - 6);
        push(ax, ay + 6);
        push(ax - 10, ay);
        push(ax + 10, ay);
      }

      // Priority 2: Directly above head (strictly clear of top of ears/crest; disabled for locked Portrait rail anchors!)
      if (aboveHeadY >= minTop && !lockPortraitNorthRail && !lockPortraitSideRail) {
        const aboveYs = [aboveHeadY, Math.max(minTop, aboveHeadY - 8), minTop + 2];
        const aboveXs =
          compass === 'west'
            ? [cx, headCenterX, headCenterX + 24, leftObsRight, edgeMarginX, outerLeftX]
            : compass === 'east'
              ? [
                  cx,
                  headCenterX,
                  headCenterX - 28,
                  headCenterX - 56,
                  rightObsLeft - w,
                  vw - edgeMarginX - w,
                  outerRightX,
                ]
              : [headCenterX, cx, (vw - w) * 0.5, headCenterX - 24, headCenterX + 24];
        for (const ty of aboveYs) {
          for (const lx of aboveXs) push(lx, ty);
        }
      }

      // Priority 3: Compass-true outer flank / open window corridor (0px face & card-fan contact!)
      const flankYs = [
        Math.max(minTop + 2, headRect.top),
        Math.max(topClearY, headRect.top),
        headRect.top + Math.round((headRect.bottom - headRect.top) * 0.35),
        Math.max(topClearY, headRect.bottom - visualH),
        belowHeadY,
      ];
      if (compass === 'west') {
        if (!isShortLandscape) {
          for (const ty of flankYs) {
            if (outerLeftX >= edgeMarginX) push(outerLeftX, ty);
            push(edgeMarginX, ty);
          }
          if (isDesktopScreen) {
            for (const ty of [minTop + 2, topClearY, headRect.top]) {
              if (outerRightX + w <= vw * 0.48) push(outerRightX, ty);
            }
          }
        }
        // Shoulder / table-rim tuck below West head
        for (const dy of [0, 10, 22, 34]) {
          push(headCenterX, belowHeadY + dy);
          push(cx, belowHeadY + dy);
          if (!isShortLandscape) push(edgeMarginX, belowHeadY + dy);
        }
      } else if (compass === 'east') {
        const rightEdgeX = vw - edgeMarginX - w;
        if (!isShortLandscape) {
          for (const ty of flankYs) {
            if (outerRightX + w <= vw - edgeMarginX) push(outerRightX, ty);
            push(rightEdgeX, ty);
          }
        }
        // Shoulder / table-rim tuck below East head (NEVER pushing East 160px left into outerLeftX window!)
        for (const dy of [0, 10, 22, 34]) {
          push(headCenterX, belowHeadY + dy);
          push(cx, belowHeadY + dy);
          if (!isShortLandscape) push(rightEdgeX, belowHeadY + dy);
        }
      } else {
        // North: on Portrait keep strictly centered above the table rail; on wide views allow open sky pockets
        const centeredX = (vw - w) * 0.5;
        for (const dy of [0, 10, 22, 34, 48]) {
          push(centeredX, belowHeadY + dy);
          if (!isPortraitView) {
            push(cx, belowHeadY + dy);
            push(headCenterX, belowHeadY + dy);
          }
        }
        if (!isPortraitView) {
          for (const ty of [minTop + 2, topClearY, headRect.top, headRect.bottom - visualH]) {
            if (outerLeftX >= edgeMarginX) push(outerLeftX, ty);
            if (outerRightX + w <= vw - edgeMarginX) push(outerRightX, ty);
          }
          for (const dy of [0, 10, 22, 34]) {
            push(outerLeftX, belowHeadY + dy);
            push(outerRightX, belowHeadY + dy);
          }
        }
      }

      // Priority 4: Exhaustive open-margin grid scan sorted by proximity to this rival's anchor
      // Guarantees finding a 0px face-overlap pocket anywhere in the safe upper/mid frame!
      const isOldMaidDiagonalNorthIdeal =
        compass === 'north' &&
        state.visual.gameId === 'old_maid' &&
        isPortraitView &&
        Math.abs(proj.anchorX - vw * 0.5) > vw * 0.08;
      const idealX =
        compass === 'west'
          ? Math.max(edgeMarginX, Math.min(cx, vw * 0.38 - w * 0.5))
          : compass === 'east'
            ? Math.min(vw - edgeMarginX - w, Math.max(cx, vw * 0.62 - w * 0.5))
            : isPortraitView
              ? isOldMaidDiagonalNorthIdeal
                ? clampX(headCenterX, w)
                : (vw - w) * 0.5
              : cx;
      const idealY = lockPortraitNorthRail
        ? lockedNorthRailY
        : lockPortraitSideRail
          ? lockedSideRailY
          : aboveHeadY >= minTop
            ? aboveHeadY
            : belowHeadY;
      const gridCandidates: Array<{ left: number; top: number; dist: number }> = [];
      const stepX = vw < 440 ? 10 : 16;
      const stepY = 10;
      const gridStartY =
        lockPortraitNorthRail || lockPortraitSideRail ? Math.max(minTop, belowHeadY) : minTop;
      for (let ty = gridStartY; ty <= maxMedallionBottom - visualH; ty += stepY) {
        for (let lx = edgeMarginX; lx <= vw - edgeMarginX - w; lx += stepX) {
          const laneBias =
            compass === 'west' && lx > vw * 0.52
              ? 400
              : compass === 'east' && lx + w < vw * 0.48
                ? 400
                : compass === 'north' && isPortraitView
                  ? Math.abs(lx - idealX) * 3.5
                  : 0;
          const dist = Math.hypot(lx - idealX, ty - idealY) + laneBias;
          gridCandidates.push({ left: lx, top: ty, dist });
        }
      }
      gridCandidates.sort((a, b) => a.dist - b.dist);
      for (const gc of gridCandidates) {
        push(gc.left, gc.top);
      }

      return out;
    };

    const placedVisualRects: ScreenRect[] = [];
    const placedSixMaxEntries: PlacedSixMaxEntry[] = [];
    const resolvedEntries: Array<{ item: MedallionItem; left: number; top: number }> = [];
    const corniceDockedAnchors = new Set<HTMLElement>();

    // Detect whether the sculpted Portrait Top Cornice center bay (`[🏠] ... [📹 TV ⚙]`) is currently free
    // so Cam-B Overhead non-casino North (`Gus • 0 Books • 7c`, `Cleo • 0 pts • 10c`, `Gus • 26 cards`) can dock
    // directly inside the brass cornice instead of slamming onto Cleo's red fan (`p2q8_08`), Go Fish Pond (`s21_09`),
    // or mid-table War wood (`p2q8_10`)!
    const isOverheadFeltActionCam =
      (state.activeCameraPreset ?? '').toLowerCase() === 'overhead_felt_action' ||
      (typeof document !== 'undefined' &&
        (document.body?.dataset.cameraPreset ?? '').toLowerCase() === 'overhead_felt_action');
    const portraitCorniceBay = (() => {
      if (!isPortraitView || isTableCam || state.cameraMode === 'topdown' || isCasinoTable || !isOverheadFeltActionCam) {
        return null;
      }
      const readVisRect = (el: HTMLElement | null): ScreenRect | null => {
        if (!el || el.hidden) return null;
        const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
        if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) return null;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4
          ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
          : null;
      };
      if (typeof document !== 'undefined') {
        for (const sel of [
          '[data-testid="bc-game-bug"]',
          '[data-testid="bc-live-bug"]',
          '[data-testid="bc-climax-chyron"]',
        ]) {
          const r = readVisRect(document.querySelector<HTMLElement>(sel));
          if (r && r.top < safeInsets.top + 52 && r.left < vw * 0.68 && r.right > vw * 0.32) {
            return null;
          }
        }
      }
      const homeR = readVisRect(uiRoot.querySelector<HTMLElement>('[data-testid="pin-home"]'));
      const tvR = readVisRect(uiRoot.querySelector<HTMLElement>('[data-testid="camera-view-btn"]'));
      const gearR = readVisRect(uiRoot.querySelector<HTMLElement>('[data-testid="pin-folio"]'));
      const bayLeft = Math.max(54, homeR ? Math.ceil(homeR.right + 6) : 54);
      const rightEls = [tvR, gearR].filter((r): r is ScreenRect => Boolean(r));
      const bayRight =
        rightEls.length > 0
          ? Math.min(vw - 106, Math.floor(Math.min(...rightEls.map((r) => r.left)) - 6))
          : vw - 110;
      return bayRight - bayLeft >= 112 ? { left: bayLeft, right: bayRight } : null;
    })();

    for (const item of items) {
      const candidates = buildCandidates(item);
      let picked: { left: number; top: number } | null = null;
      if (
        portraitCorniceBay &&
        item.compass === 'north' &&
        item.headRect.top < minTop + item.visualH - 2 &&
        item.w <= portraitCorniceBay.right - portraitCorniceBay.left + 8
      ) {
        const bayCenterLeft = Math.max(
          portraitCorniceBay.left,
          Math.min(
            portraitCorniceBay.right - item.w,
            Math.round((portraitCorniceBay.left + portraitCorniceBay.right - item.w) * 0.5),
          ),
        );
        picked = {
          left: bayCenterLeft,
          top: safeInsets.top + Math.max(9, Math.round((46 - item.visualH) * 0.5)),
        };
        corniceDockedAnchors.add(item.anchor);
      }
      // [Self-Caught c4_10_gin_beau_p448 + Auditor BUG-C4-P0-11 + Stage 6 Velvet Gin `Hector + 10♣` Fix]:
      // On 2P Portrait Gin Rummy, ALWAYS keep North nameplate (`♦ Beau` / `♦ Hector`) cleanly in open upper sky
      // (`y < 0.28vh` — below `2× STREAK` on right flank, OR centered/top-right sky on `1×` Streak when no streak/stat card is mounted!)
      // so it NEVER drops onto Beau's 10-card fan OR Hector's `10♣` Velvet Club discard pile!
      const ginHasUpperBanterLive =
        typeof document !== 'undefined' &&
        (() => {
          const bEl = document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
          if (!bEl || bEl.hidden || !bEl.textContent?.trim()) return false;
          const br = bEl.getBoundingClientRect();
          return br.width > 1 && br.height > 1 && br.top < vh * 0.45;
        })();
      if (
        !picked &&
        isPortraitView &&
        state.visual.gameId === 'gin_rummy' &&
        item.compass === 'north' &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        !ginHasUpperBanterLive &&
        (portraitTopStreakBottom > 0 || portraitTopStatBottom > 0 || safeInsets.top >= 20)
      ) {
        const rightDockLeft = Math.max(edgeMarginX, vw - edgeMarginX - item.w);
        const rightDockTop =
          portraitTopStreakBottom > 0
            ? Math.max(minTop + 2, portraitTopStreakBottom + 4)
            : Math.max(minTop + 2, row0ClearY);
        const centerDockLeft = Math.max(edgeMarginX, Math.round((vw - item.w) * 0.5));
        const trySlots: Array<{ left: number; top: number }> = [
          { left: rightDockLeft, top: rightDockTop },
          { left: centerDockLeft, top: Math.max(minTop + 2, row0ClearY) },
          { left: rightDockLeft, top: Math.max(minTop + 2, Math.max(portraitTopStreakBottom, portraitTopStatBottom) + 4) },
        ];
        for (const slot of trySlots) {
          const slotRect: ScreenRect = {
            left: slot.left,
            top: slot.top,
            right: slot.left + item.w,
            bottom: slot.top + item.visualH,
          };
          const hitsTopChrome = topBarObstacles.some((o) => rectsOverlap(slotRect, o, 2));
          if (!hitsTopChrome && slotRect.bottom < Math.round(vh * 0.28)) {
            picked = slot;
            break;
          }
        }
      }
      // [Stage 6 Residual Polish — Landscape Blackjack `♦ SHELLDON · DEALER` over `K♥`]:
      // During Landscape Blackjack `dealer_peek` (when Dealer's `K♥` / hole card zooms up into mid-upper frame),
      // hard-pin North Dealer strictly into the open upper sky row (`y >= 12px`, left or right of center `BLACKJACK` bug)
      // so it NEVER drops onto Dealer's `K♥` / hole card while preserving `P18` (`hTop >= 12`)!
      const isBjLandDealerPeekHardPin = Boolean(
        isShortLandscape &&
          state.visual.gameId === 'blackjack' &&
          item.compass === 'north' &&
          !isTableCam &&
          (state.visual.blackjackHud?.phase === 'dealer_peek' ||
            state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ace' ||
            state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ten' ||
            (typeof document !== 'undefined' && document.body?.dataset.cameraPreset === 'bj_dealer_peek')),
      );
      if (!picked && isBjLandDealerPeekHardPin) {
        const bjTopY = Math.max(12, minTop);
        const bjRightOfCenter = Math.min(vw - edgeMarginX - item.w, Math.round(vw * 0.5 + 148));
        const bjLeftOfCenter = Math.max(66, Math.round(vw * 0.5 - 148 - item.w));
        const bjSkySlots = [
          { left: bjRightOfCenter, top: bjTopY },
          { left: bjLeftOfCenter, top: bjTopY },
          { left: Math.max(66, Math.min(vw - edgeMarginX - item.w, Math.round((vw - item.w) * 0.5))), top: Math.max(bjTopY, 44) },
        ];
        for (const slot of bjSkySlots) {
          const slotRect: ScreenRect = {
            left: slot.left,
            top: slot.top,
            right: slot.left + item.w,
            bottom: slot.top + item.visualH,
          };
          const hitsTopChrome = topBarObstacles.some((o) => rectsOverlap(slotRect, o, 2));
          if (!hitsTopChrome && slotRect.bottom <= Math.round(vh * 0.24)) {
            picked = slot;
            break;
          }
        }
      }
      const preferCrazyEightsQuietNorthSky =
        isPortraitView &&
        !isTableCam &&
        state.cameraMode !== 'topdown' &&
        state.visual.gameId === 'crazy_eights' &&
        item.compass === 'north' &&
        item.headRect.top >= minTop + item.visualH - 6 &&
        !(
          typeof document !== 'undefined' &&
          (() => {
            const bEl = document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
            if (!bEl || bEl.hidden || !bEl.textContent?.trim()) return false;
            const br = bEl.getBoundingClientRect();
            return br.width > 1 && br.height > 1 && br.top < vh * 0.45;
          })()
        );

      if (preferCrazyEightsQuietNorthSky) {
        const skyCandidates = candidates.filter((c) => c.top >= 50 && c.top <= 115);
        for (const c of skyCandidates) {
          if (
            isCandidateValid(
              c.left,
              c.top,
              item.w,
              item.visualH,
              placedVisualRects,
              item.compass,
              false,
              item.headRect,
              item,
              placedSixMaxEntries,
            )
          ) {
            picked = c;
            break;
          }
        }
        if (!picked) {
          for (const c of skyCandidates) {
            if (
              isCandidateValid(
                c.left,
                c.top,
                item.w,
                item.visualH,
                placedVisualRects,
                item.compass,
                true,
                item.headRect,
                item,
                placedSixMaxEntries,
              )
            ) {
              picked = c;
              break;
            }
          }
        }
      }

      // [q11_02] Desktop 4P Blackjack (`Hector • Dealer`): prefer dead-center blue sky directly above Hector's
      // crown (`x ≈ center ± 36, y = 6..24`) with gentle top alpha-pad grace BEFORE accepting an off-center grid shift!
      if (
        !picked &&
        isDesktopScreen &&
        !isTableCam &&
        state.visual.gameId === 'blackjack' &&
        item.compass === 'north' &&
        items.length >= 2
      ) {
        const centerXTarget = (vw - item.w) * 0.5;
        const centerSkyCands = candidates.filter(
          (c) => Math.abs(c.left - centerXTarget) <= 36 && c.top >= 6 && c.top <= 24,
        );
        for (const c of centerSkyCands) {
          if (
            isCandidateValid(
              c.left,
              c.top,
              item.w,
              item.visualH,
              placedVisualRects,
              item.compass,
              true,
              item.headRect,
              item,
              placedSixMaxEntries,
            )
          ) {
            picked = c;
            break;
          }
        }
      }

      if (!picked) {
        for (const c of candidates) {
          if (
            isCandidateValid(
              c.left,
              c.top,
              item.w,
              item.visualH,
              placedVisualRects,
              item.compass,
              false,
              item.headRect,
              item,
              placedSixMaxEntries,
            )
          ) {
            picked = c;
            break;
          }
        }
      }

      if (
        !picked &&
        !isTableCam &&
        (isShortLandscape ||
          (isDesktopScreen && isCasinoTable && item.compass === 'north') ||
          (isPortraitView &&
            (state.visual.gameId === 'crazy_eights' ||
              state.visual.gameId === 'blackjack' ||
              state.visual.gameId === 'go_fish') &&
            item.compass === 'north' &&
            state.cameraMode !== 'topdown'))
      ) {
        // Tall-eared Landscape rivals (Mule / Cat / Elephant / Peacock) & Crazy Eights Portrait North sky:
        // allow gentle outer ear-tip grace so the plate stays cleanly above its animal instead of jumping onto paws or neighbors!
        for (const c of candidates) {
          if (
            isCandidateValid(
              c.left,
              c.top,
              item.w,
              item.visualH,
              placedVisualRects,
              item.compass,
              true,
              item.headRect,
              item,
              placedSixMaxEntries,
            )
          ) {
            picked = c;
            break;
          }
        }
      }

      if (!picked) {
        // Scored fallback: head overlap carries 100,000,000 weight, while 6-Max horizontal seat crossover
        // carries 2,000,000,000,000 so `north` NEVER teleports over `west_far` (and vice versa)!
        // In playable Top (`cameraMode === 'topdown'`) North rim mode, stay strictly in `y = 48..76px`
        // clearing top chrome / game bug and staying centered rather than dropping onto the felt or colliding with top buttons!
        const isTopdownNorthFallback = isTopdownNorth(item.compass);
        const topdownNorthHeadReachesRim =
          isTopdownNorthFallback && item.headRect.top < 76 + item.visualH;
        const isLockedPortraitNorthFallback =
          !isCasinoTable &&
          item.compass === 'north' &&
          isPortraitView &&
          !isTableCam &&
          state.cameraMode !== 'topdown';
        const isLockedPortraitSideFallback =
          !isCasinoTable &&
          (item.compass === 'west' || item.compass === 'east') &&
          isPortraitView &&
          !isTableCam &&
          state.cameraMode !== 'topdown';
        const isOldMaidDiagonalNorthFallback =
          isLockedPortraitNorthFallback &&
          state.visual.gameId === 'old_maid' &&
          Math.abs(item.proj.anchorX - vw * 0.5) > vw * 0.08;
        const idealX = isTopdownNorthFallback
          ? clampX((vw - item.w) * 0.5, item.w)
          : isCasinoTable && item.proj.safeNameplateAnchor
            ? clampX(item.proj.safeNameplateAnchor.x - item.w * 0.5, item.w)
            : isLockedPortraitNorthFallback
              ? isOldMaidDiagonalNorthFallback
                ? clampX((item.headRect.left + item.headRect.right) * 0.5 - item.w * 0.5, item.w)
                : (vw - item.w) * 0.5
              : item.proj.anchorX - item.w * 0.5;
        const isCrazyEightsSkyFallback =
          isLockedPortraitNorthFallback &&
          (state.visual.gameId === 'crazy_eights' || state.visual.gameId === 'go_fish') &&
          item.headRect.top >= minTop + item.visualH - 6;
        const isLandscapeNorthCrownFallback =
          isShortLandscape && !isTableCam && item.compass === 'north';
        const fallbackNorthY = isCrazyEightsSkyFallback
          ? Math.max(minTop, Math.min(115, item.headRect.top - item.visualH - 6))
          : state.visual.gameId === 'old_maid'
            ? Math.max(item.headRect.bottom + 8, Math.round(vh * 0.38))
            : state.visual.gameId === 'gin_rummy' &&
                (ginPortraitCenterPileTop === null || ginPortraitCenterPileTop >= Math.round(vh * 0.54))
              ? Math.max(item.headRect.bottom + 8, Math.round(vh * 0.456))
              : Math.max(item.headRect.bottom + 8, Math.round(vh * 0.425));
        const idealY = isTopdownNorthFallback
          ? 50
          : isCasinoTable && item.proj.safeNameplateAnchor
            ? clampY(item.proj.safeNameplateAnchor.y - item.visualH * 0.5, item.visualH)
            : isLockedPortraitNorthFallback
              ? fallbackNorthY
              : isLandscapeNorthCrownFallback
                ? Math.max(minTop, Math.min(Math.round(vh * 0.14), item.headRect.top + 8))
                : isLockedPortraitSideFallback
                  ? Math.max(item.headRect.bottom + 8, Math.round(vh * 0.40))
                  : Math.max(minTop, item.headRect.top - item.visualH - 8);
        let best = candidates[0] ?? {
          left: clampX(idealX, item.w),
          top: isTopdownNorthFallback ? 50 : clampY(idealY, item.visualH),
        };
        let bestScore = Infinity;
        const fallbackPad = vw < 520 ? 4 : 6;
        for (const c of candidates) {
          const vr = makeVisualRect(c.left, c.top, item.w, item.visualH);
          let ovHeads = 0;
          for (const hr of protectedHeadRects) {
            const isOwnDesktopNorthSky =
              isDesktopScreen &&
              isCasinoTable &&
              !isTableCam &&
              item.compass === 'north' &&
              hr.playerId === item.proj.playerId &&
              c.top >= 6 &&
              c.top <= 24;
            const isOwnLandscape6MaxNorthCrest =
              isShortLandscape &&
              isPoker6MaxTable &&
              !isTableCam &&
              item.compass === 'north' &&
              hr.playerId === item.proj.playerId &&
              c.top >= 34 &&
              c.top <= 48;
            const evalHeadRect = isOwnDesktopNorthSky
              ? { ...hr.rect, top: hr.rect.top + 16 }
              : isOwnLandscape6MaxNorthCrest
                ? { ...hr.rect, top: hr.rect.top + 28 }
                : hr.rect;
            ovHeads += rectOverlapArea(vr, evalHeadRect, 0);
          }
          let ovFans = 0;
          for (const fr of protectedFanRects) ovFans += rectOverlapArea(vr, fr, 0);
          let ovOtherTorsos = 0;
          for (const tr of protectedOtherTorsoRects) {
            if (tr.playerId !== item.proj.playerId) {
              ovOtherTorsos += rectOverlapArea(vr, tr.rect, 0);
            }
          }
          let ovPlaced = 0;
          for (const pr of placedVisualRects) ovPlaced += rectOverlapArea(vr, pr, 4);
          let ovObs = 0;
          for (const ob of uiObstacles) ovObs += rectOverlapArea(vr, ob, 3);
          const dist = Math.hypot(c.left - idealX, c.top - idealY);
          const sixMaxOrderPenalty = preservesSixMaxHorizontalOrder(
            item,
            c.left,
            c.top,
            item.w,
            item.visualH,
            placedSixMaxEntries,
            fallbackPad,
          )
            ? 0
            : 2_000_000_000_000;
          const outOfLanePenalty = isWithinCompassLane(item.compass, c.left, item.w, item.headRect)
            ? 0
            : 500_000_000;
          const desktopTvRightPenalty =
            ((isDesktopScreen &&
              isCasinoTable &&
              !isTableCam &&
              item.compass === 'east' &&
              c.top < 90 &&
              c.left + item.w > vw - 135) ||
              (isShortLandscape &&
                isCasinoTable &&
                !isTableCam &&
                item.compass === 'east' &&
                c.top < 48 &&
                c.left + item.w > vw - 124))
              ? 500_000_000
              : 0;
          const isPortraitBjWallFlank =
            isPortraitView &&
            state.visual.gameId === 'blackjack' &&
            item.compass === 'north' &&
            !isTableCam &&
            item.headRect.top < 84 &&
            c.top >= Math.max(108, item.headRect.bottom + 2) &&
            c.top <= Math.round(vh * 0.40) &&
            (c.left <= edgeMarginX + 12 || c.left + item.w >= vw - edgeMarginX - 12);
          const desktopChestDropPenalty =
            (((isDesktopScreen || isShortLandscape) &&
              isCasinoTable &&
              !isTableCam &&
              c.top >= item.headRect.bottom - 10) ||
              (isPortraitView &&
                state.visual.gameId === 'blackjack' &&
                item.compass === 'north' &&
                !isTableCam &&
                !isPortraitBjWallFlank &&
                c.top >= item.headRect.top + 36))
              ? 5_000_000_000_000
              : 0;
          const belowCrownBandPenalty =
            isLandscapeNorthCrownFallback && c.top + item.visualH > landscapeNorthMaxBottom
              ? isPoker6MaxTable
                ? 5_000_000_000_000
                : 350_000_000
              : 0;
          const headWeight = topdownNorthHeadReachesRim ? 1_000 : 100_000_000;
          const placedWeight =
            isCasinoTable && !isPortraitView && !isTableCam ? 900_000_000 : 10_000_000;
          const obsWeight = topdownNorthHeadReachesRim
            ? 100_000_000
            : isCasinoTable &&
                !isTableCam &&
                (isShortLandscape ||
                  (isPortraitView && state.visual.gameId === 'blackjack' && item.compass === 'north') ||
                  (isDesktopScreen && item.compass !== 'north'))
              ? 800_000_000
              : isShortLandscape && !isTableCam
                ? 150_000_000
                : 5_000_000;
          const centerBias = topdownNorthHeadReachesRim ? Math.abs(c.left - idealX) * 8_000 : 0;
          const score =
            sixMaxOrderPenalty +
            outOfLanePenalty +
            desktopTvRightPenalty +
            desktopChestDropPenalty +
            belowCrownBandPenalty +
            ovHeads * headWeight +
            ovOtherTorsos * 80_000_000 +
            ovFans * 20_000_000 +
            ovPlaced * placedWeight +
            ovObs * obsWeight +
            centerBias +
            dist;
          if (score < bestScore) {
            bestScore = score;
            best = c;
          }
        }
        picked = best;
      }

      resolvedEntries.push({ item, left: picked.left, top: picked.top });
      const pickedRect = makeVisualRect(picked.left, picked.top, item.w, item.visualH);
      placedVisualRects.push(pickedRect);
      placedSixMaxEntries.push({
        playerId: item.proj.playerId,
        horizRank: getSixMaxHorizRank(item.seatKey6Max, item.compass),
        rect: pickedRect,
        centerX: picked.left + item.w * 0.5,
      });
    }

    // [BUG-067 / live_pk03_raise_844] Deterministic pairwise non-overlap sweep for Casino 6-Max/Blackjack medallions:
    // guarantees 0px pairwise overlap AND strict left-to-right 6-Max horizontal order (`west_near < west_far < north < east_far < east_near`)!
    if (isCasinoTable && resolvedEntries.length > 1) {
      const minGap = isShortLandscape && isPoker6MaxTable ? 2 : isDesktopScreen || isShortLandscape ? 6 : 4;
      const toPlacedListExcluding = (skipIdx: number): PlacedSixMaxEntry[] =>
        resolvedEntries
          .filter((_, idx) => idx !== skipIdx)
          .map((e) => ({
            playerId: e.item.proj.playerId,
            horizRank: getSixMaxHorizRank(e.item.seatKey6Max, e.item.compass),
            rect: makeVisualRect(e.left, e.top, e.item.w, e.item.visualH),
            centerX: e.left + e.item.w * 0.5,
          }));
      const canApplyEntryMove = (
        entryIdx: number,
        candLeft: number,
        candTop: number,
        enforceHeads: boolean,
      ): boolean => {
        const entry = resolvedEntries[entryIdx];
        const cxN = clampX(candLeft, entry.item.w);
        const cyN =
          isShortLandscape && isPoker6MaxTable && !isTableCam && entry.item.compass === 'north'
            ? Math.max(
                minTop,
                Math.min(Math.max(minTop, landscapeNorthMaxBottom - entry.item.visualH), Math.round(candTop)),
              )
            : clampY(candTop, entry.item.visualH);
        const cr = makeVisualRect(cxN, cyN, entry.item.w, entry.item.visualH);
        const others = toPlacedListExcluding(entryIdx);
        if (others.some((o) => rectsOverlap(cr, o.rect, minGap))) return false;
        if (uiObstacles.some((ob) => rectsOverlap(cr, ob, 3))) return false;
        if (
          isDesktopScreen &&
          isCasinoTable &&
          !isTableCam &&
          entry.item.compass === 'east' &&
          cyN < 90 &&
          cxN + entry.item.w > vw - 135
        ) {
          return false;
        }
        if (
          isShortLandscape &&
          isCasinoTable &&
          !isTableCam &&
          entry.item.compass === 'east' &&
          cyN < 48 &&
          cxN + entry.item.w > vw - 124
        ) {
          return false;
        }
        if (
          !preservesSixMaxHorizontalOrder(
            entry.item,
            cxN,
            cyN,
            entry.item.w,
            entry.item.visualH,
            others,
            minGap,
          )
        ) {
          return false;
        }
        if (
          enforceHeads &&
          (protectedHeadRects.some((hr) => rectsOverlap(cr, hr.rect, 0)) ||
            protectedFanRects.some((fr) => rectsOverlap(cr, fr, 0)) ||
            protectedOtherTorsoRects.some(
              (tr) => tr.playerId !== entry.item.proj.playerId && rectsOverlap(cr, tr.rect, 0),
            ))
        ) {
          return false;
        }
        entry.left = cxN;
        entry.top = cyN;
        return true;
      };

      for (let pass = 0; pass < 4; pass += 1) {
        let adjusted = false;
        for (let i = 0; i < resolvedEntries.length; i += 1) {
          for (let j = i + 1; j < resolvedEntries.length; j += 1) {
            const a = resolvedEntries[i];
            const b = resolvedEntries[j];
            const ra = makeVisualRect(a.left, a.top, a.item.w, a.item.visualH);
            const rb = makeVisualRect(b.left, b.top, b.item.w, b.item.visualH);
            if (!rectsOverlap(ra, rb, minGap)) continue;
            const rankA = getSixMaxHorizRank(a.item.seatKey6Max, a.item.compass);
            const rankB = getSixMaxHorizRank(b.item.seatKey6Max, b.item.compass);
            const belowTop = Math.round(ra.bottom + minGap);
            const aboveTop = Math.round(ra.top - b.item.visualH - minGap);
            const leftShift = Math.round(ra.left - b.item.w - minGap);
            const rightShift = Math.round(ra.right + minGap);
            // Only push `b` in its order-preserving horizontal direction (NEVER cross `a`!)
            const nudgesB: Array<{ left: number; top: number }> = [
              { left: b.left, top: belowTop },
              { left: b.left, top: aboveTop },
              ...(rankB > rankA
                ? [
                    { left: rightShift, top: b.top },
                    { left: rightShift, top: belowTop },
                    { left: rightShift, top: aboveTop },
                  ]
                : rankB < rankA
                  ? [
                      { left: leftShift, top: b.top },
                      { left: leftShift, top: belowTop },
                      { left: leftShift, top: aboveTop },
                    ]
                  : [
                      { left: leftShift, top: b.top },
                      { left: rightShift, top: b.top },
                    ]),
            ];
            let resolvedPair = false;
            for (const enforceHeads of [true, false]) {
              for (const cand of nudgesB) {
                if (canApplyEntryMove(j, cand.left, cand.top, enforceHeads)) {
                  adjusted = true;
                  resolvedPair = true;
                  break;
                }
              }
              if (resolvedPair) break;
              // Fallback: also allow nudging `a` outward in its own order-preserving direction
              const nudgesA: Array<{ left: number; top: number }> =
                rankA < rankB
                  ? [
                      { left: Math.round(rb.left - a.item.w - minGap), top: a.top },
                      { left: a.left, top: Math.round(rb.top - a.item.visualH - minGap) },
                      { left: a.left, top: Math.round(rb.bottom + minGap) },
                    ]
                  : [
                      { left: Math.round(rb.right + minGap), top: a.top },
                      { left: a.left, top: Math.round(rb.top - a.item.visualH - minGap) },
                      { left: a.left, top: Math.round(rb.bottom + minGap) },
                    ];
              for (const cand of nudgesA) {
                if (canApplyEntryMove(i, cand.left, cand.top, enforceHeads)) {
                  adjusted = true;
                  resolvedPair = true;
                  break;
                }
              }
              if (resolvedPair) break;
            }
          }
        }
        if (!adjusted) break;
      }

      // Final 6-Max Monotonicity Guard: verify `centerX(west_near) < centerX(west_far) < centerX(north) < centerX(east_far) < centerX(east_near)`
      if (isPoker6MaxTable && !isTableCam) {
        const byOrder = resolvedEntries
          .map((entry, idx) => ({
            entry,
            idx,
            rank: getSixMaxHorizRank(entry.item.seatKey6Max, entry.item.compass),
          }))
          .sort((x, y) => x.rank - y.rank);
        for (let k = 0; k < byOrder.length - 1; k += 1) {
          const leftWrap = byOrder[k];
          const rightWrap = byOrder[k + 1];
          const leftCx = leftWrap.entry.left + leftWrap.entry.item.w * 0.5;
          const rightCx = rightWrap.entry.left + rightWrap.entry.item.w * 0.5;
          if (leftCx >= rightCx - 2) {
            const targetLeftX = clampX(
              (leftWrap.entry.item.headRect.left + leftWrap.entry.item.headRect.right) * 0.5 -
                leftWrap.entry.item.w * 0.5,
              leftWrap.entry.item.w,
            );
            const targetRightX = clampX(
              (rightWrap.entry.item.headRect.left + rightWrap.entry.item.headRect.right) * 0.5 -
                rightWrap.entry.item.w * 0.5,
              rightWrap.entry.item.w,
            );
            const staggerY = clampY(
              leftWrap.entry.top + leftWrap.entry.item.visualH + minGap,
              rightWrap.entry.item.visualH,
            );
            if (!canApplyEntryMove(leftWrap.idx, targetLeftX, leftWrap.entry.top, false)) {
              canApplyEntryMove(rightWrap.idx, targetRightX, staggerY, false);
            }
          }
        }
      }
    }

    // [DEFECT-LIVE-1802-C & p05_04] Deterministic `04b` Upper Sky-Rail Layout for Short-Landscape 6-Max Poker
    // AND 4P+ Blackjack (`844×390`, `915×412`, `998×448`): anchors all 4–5 seat lozenges cleanly into the 2-row upper
    // sky/wall band matching `docs/north_star_benchmarks/04b_park_6max_horseshoe_TARGET.jpg` — strictly ABOVE every
    // rival's ears/forehead/eyes, with mathematically guaranteed 0px pairwise/top-bar overlap & strict projected L->R order!
    const is4PlusLandscapeCasino =
      isShortLandscape &&
      !isTableCam &&
      (isPoker6MaxTable || (state.visual.gameId === 'blackjack' && state.visual.rivals.length >= 4));
    if (is4PlusLandscapeCasino && resolvedEntries.length >= 4) {
      const readTopRect = (el: HTMLElement | null): ScreenRect | null => {
        if (!el || el.hidden) return null;
        const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
        if (st && (st.display === 'none' || st.visibility === 'hidden')) return null;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4
          ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
          : null;
      };
      const homeRect = readTopRect(uiRoot.querySelector<HTMLElement>('[data-testid="pin-home"]'));
      const rawBugRect = readTopRect(document.querySelector<HTMLElement>('[data-testid="bc-game-bug"]'));
      const climaxBannerRect =
        readTopRect(document.querySelector<HTMLElement>('[data-testid="bc-climax-chyron"], .bc-climax-chyron')) ??
        (() => {
          const b = readTopRect(document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"], .bc-banter'));
          return b && b.top < 44 && b.left < vw * 0.62 && b.right > vw * 0.38 ? b : null;
        })();
      const tvRect = readTopRect(uiRoot.querySelector<HTMLElement>('[data-testid="camera-view-btn"]'));
      const gearRect = readTopRect(uiRoot.querySelector<HTMLElement>('[data-testid="pin-folio"]'));

      const leftBound = Math.max(54, homeRect ? Math.ceil(homeRect.right + 6) : 54);
      const rightBtns = [tvRect, gearRect].filter((r): r is ScreenRect => Boolean(r));
      const rightBoundRow1 =
        rightBtns.length > 0
          ? Math.min(vw - 118, Math.floor(Math.min(...rightBtns.map((r) => r.left)) - 6))
          : vw - 168;
      const rawBugIsCenter = Boolean(
        rawBugRect &&
          rawBugRect.right - rawBugRect.left > 40 &&
          rawBugRect.left < vw * 0.60 &&
          rawBugRect.right > vw * 0.40,
      );
      const bugRect: ScreenRect | null =
        rawBugIsCenter && rawBugRect && climaxBannerRect
          ? {
              left: Math.min(rawBugRect.left, climaxBannerRect.left),
              top: Math.min(rawBugRect.top, climaxBannerRect.top),
              right: Math.max(rawBugRect.right, climaxBannerRect.right),
              bottom: Math.max(rawBugRect.bottom, climaxBannerRect.bottom),
            }
          : rawBugIsCenter
            ? rawBugRect
            : climaxBannerRect;
      const isCenterBug = Boolean(bugRect && bugRect.right - bugRect.left > 40);
      const rightSideBugRect =
        rawBugRect && !rawBugIsCenter && rawBugRect.left >= vw * 0.55 ? rawBugRect : null;
      const tvBottom =
        rightBtns.length > 0
          ? Math.max(44, Math.ceil(Math.max(...rightBtns.map((r) => r.bottom))))
          : 44;

      // Assign horseshoe slots (`s0..s4`) by TRUE PROJECTED head centerX relative to North (`s2`) —
      // NEVER trust seat-array insertion order (`p05_04` Cleo/Gus horizontal swap killer!).
      const getHeadCx = (e: (typeof resolvedEntries)[number]): number =>
        (e.item.headRect.left + e.item.headRect.right) * 0.5;
      const northEntry =
        resolvedEntries.find(
          (e) =>
            e.item.compass === 'north' ||
            Boolean(e.item.anchor.querySelector('.seat-medallion--bj-dealer')),
        ) ?? null;
      const northHeadCx = northEntry ? getHeadCx(northEntry) : vw * 0.5;
      const nonNorth = resolvedEntries.filter((e) => e !== northEntry);
      const leftGroup = nonNorth
        .filter((e) => e.item.compass === 'west' || (e.item.compass !== 'east' && getHeadCx(e) < northHeadCx))
        .sort((a, b) => getHeadCx(a) - getHeadCx(b));
      const rightGroup = nonNorth
        .filter((e) => !leftGroup.includes(e))
        .sort((a, b) => getHeadCx(a) - getHeadCx(b));

      const s0 = leftGroup.length >= 1 ? leftGroup[0] : undefined;
      const s1 = leftGroup.length >= 2 ? leftGroup[1] : undefined;
      const s2 = northEntry ?? undefined;
      const s3 = rightGroup.length >= 2 ? rightGroup[0] : undefined;
      const s4 = rightGroup.length >= 2 ? rightGroup[1] : rightGroup.length === 1 ? rightGroup[0] : undefined;
      const row1Y = 2;
      const gapX = 5;

      if (isCenterBug && bugRect) {
        const bugL = Math.floor(bugRect.left);
        const bugR = Math.ceil(bugRect.right);
        const bugB = Math.ceil(bugRect.bottom);
        // 1. [BUG-P2-G1-10] Center North seat compactly below `$5/$10 • POT $100 • FLOP` (`y = bugB + 1`, height 20px -> strictly above Hector/Beau's brow!)
        let northL = bugL;
        let northR = bugR;
        if (s2) {
          const yN = Math.max(bugB + 1, 28);
          const xN = Math.max(
            leftBound + 40,
            Math.min(rightBoundRow1 - 40 - s2.item.w, Math.round((vw - s2.item.w) * 0.5)),
          );
          s2.left = xN;
          s2.top = yN;
          northL = xN;
          northR = xN + s2.item.w;
        }
        // 2. Left Sky Corridor (`west_near` + `west_far` — exact `04b` twin Row-1 sky rail when both fit; tight `y=24..44` Row 2 strictly above Cleo's ears!)
        const leftMax = Math.max(leftBound + 120, bugL - gapX);
        if (s0 && s1) {
          if (s0.item.w + gapX + s1.item.w <= leftMax - leftBound) {
            s1.top = row1Y;
            s1.left = leftMax - s1.item.w;
            s0.top = row1Y;
            s0.left = Math.max(leftBound, s1.left - gapX - s0.item.w);
          } else {
            s0.top = row1Y;
            s0.left = leftBound;
            const s1Row2MaxR = Math.min(bugL - gapX, northL - gapX);
            const s1Row2Y = Math.max(30, row1Y + Math.max(24, s0.item.visualH) + 6);
            const minMonoX1 = Math.round(s0.left + (s0.item.w - s1.item.w) * 0.5 + 12);
            s1.top = s1Row2Y;
            s1.left = Math.max(leftBound, Math.max(minMonoX1, s1Row2MaxR - s1.item.w));
            if (s1.left + s1.item.w > s1Row2MaxR) {
              s1.left = Math.max(leftBound, s1Row2MaxR - s1.item.w);
            }
          }
        } else if (s0 || s1) {
          const soleL = (s0 ?? s1)!;
          const headCx = (soleL.item.headRect.left + soleL.item.headRect.right) * 0.5;
          soleL.top = row1Y;
          soleL.left = Math.max(leftBound, Math.min(leftMax - soleL.item.w, Math.round(headCx - soleL.item.w * 0.5)));
        }
        // 3. Right Sky Corridor (`east_far` Row 1 + `east_near` Row 2 — exact `04b` top-right sky stack!)
        // [BUG-P2-CLIP-09 & BUG-P2-G1-10] NEVER allow `s3`/`s4` to hit `[📹 TV]` (`rightBoundRow1`), AND push `s4`
        // (Hank) flush-right into the open balustrade sky ABOVE Hank's head (`y=24..44`, clear of Sunny's eyes/shoulder!)
        const rightMin = Math.max(bugR + gapX, Math.min(rightBoundRow1 - 120, bugR + gapX));
        if (s3 && s4) {
          if (rightMin + s3.item.w + gapX + s4.item.w <= rightBoundRow1) {
            s3.top = row1Y;
            s3.left = rightMin;
            s4.top = row1Y;
            s4.left = Math.min(rightBoundRow1 - s4.item.w, s3.left + s3.item.w + gapX);
          } else if (rightMin + s3.item.w <= rightBoundRow1) {
            s3.top = row1Y;
            s3.left = rightMin;
            const s4MinL = Math.max(rightMin, northR + gapX);
            const minMonoX4 = Math.round(s3.left + (s3.item.w - s4.item.w) * 0.5 + 12);
            const s4Row2Y = Math.max(30, row1Y + Math.max(24, s3.item.visualH) + 6);
            const s4CandLeft = Math.max(s4MinL, Math.max(minMonoX4, rightBoundRow1 - s4.item.w));
            // [BUG-P2-G1-10] If Row-2 `s4` (`Hank • $470 RAISE $30`) would graze `s3` (Sunny's cheek/ear!) at `y=26`,
            // tuck `s4` cleanly below `[📹 TV]` over open right-side sky strictly ABOVE Hank's head!
            const s4HitsS3Head =
              s4CandLeft < s3.item.headRect.right - 2 &&
              s4Row2Y + s4.item.visualH > s3.item.headRect.top + 4;
            if (!s4HitsS3Head && Math.max(s4MinL, minMonoX4) + s4.item.w <= rightBoundRow1) {
              s4.top = s4Row2Y;
              s4.left = s4CandLeft;
            } else {
              // Tuck cleanly just below `[TV]` where full right margin opens above Hank (`0px` on Sunny's cheek!)
              s4.top = Math.max(tvBottom + 2, 45);
              s4.left = Math.max(
                s4MinL,
                Math.max(
                  Math.round(s3.item.headRect.right + 4),
                  Math.min(vw - edgeMarginX - s4.item.w, Math.max(minMonoX4, vw - edgeMarginX - s4.item.w)),
                ),
              );
            }
          } else {
            const s3MaxLeft = rightBoundRow1 - s3.item.w;
            if (s3MaxLeft >= northR + gapX && s3MaxLeft >= bugR - 2) {
              s3.top = row1Y;
              s3.left = s3MaxLeft;
            } else {
              s3.top = Math.max(24, bugB + 2);
              s3.left = Math.max(northR + gapX, Math.min(s3MaxLeft, rightMin));
            }
            const s4MinL = Math.max(northR + gapX, Math.round(s3.left + (s3.item.w - s4.item.w) * 0.5 + 10));
            const s4Row2Y = Math.max(tvBottom + 4, s3.top + Math.max(24, s3.item.visualH) + 6);
            s4.top = s4Row2Y;
            s4.left = Math.max(s4MinL, Math.min(vw - edgeMarginX - s4.item.w, rightBoundRow1 - s4.item.w));
          }
        } else if (s3 || s4) {
          const soleR = (s3 ?? s4)!;
          const headCx = (soleR.item.headRect.left + soleR.item.headRect.right) * 0.5;
          const soleMaxL = rightBoundRow1 - soleR.item.w;
          if (rightMin <= soleMaxL) {
            soleR.top = row1Y;
            soleR.left = Math.max(rightMin, Math.min(soleMaxL, Math.round(headCx - soleR.item.w * 0.5)));
          } else {
            soleR.top = Math.max(tvBottom + 4, 48);
            soleR.left = Math.min(vw - edgeMarginX - soleR.item.w, Math.max(northR + gapX, Math.round(headCx - soleR.item.w * 0.5)));
          }
        }
      } else {
        // No top-center bug in DOM (e.g. 4P Blackjack with top-right `SHOE/BET` bug at y=52 or Classic camera):
        // Place North on Row 1 (`y = 6`), Left pair (`s0`+`s1`) cleanly on Row 1 when both fit (else Row 1 + Row 2
        // strictly left of North), and Right (`s4`) cleanly on Row 1 strictly ABOVE right-side `SHOE/BET` & Sunny's head!
        let northL = Math.round(vw * 0.5 - 80);
        let northR = Math.round(vw * 0.5 + 80);
        if (s2) {
          s2.top = row1Y;
          s2.left = Math.max(
            leftBound + 40,
            Math.min(rightBoundRow1 - 40 - s2.item.w, Math.round((vw - s2.item.w) * 0.5)),
          );
          northL = s2.left;
          northR = s2.left + s2.item.w;
        }
        const leftSkyMaxR = Math.max(leftBound + 110, northL - gapX);
        const row2Y = 34;
        if (s0 && s1) {
          if (s0.item.w + gapX + s1.item.w <= leftSkyMaxR - leftBound) {
            // Both left seats (`Cleo` + `Gus`) fit cleanly side-by-side in Row 1 open sky (`04b` style!)
            const hCx0 = getHeadCx(s0);
            const hCx1 = getHeadCx(s1);
            const idealS1 = Math.max(
              leftBound + s0.item.w + gapX,
              Math.min(leftSkyMaxR - s1.item.w, Math.round(hCx1 - s1.item.w * 0.5)),
            );
            const idealS0 = Math.max(
              leftBound,
              Math.min(idealS1 - gapX - s0.item.w, Math.round(hCx0 - s0.item.w * 0.5)),
            );
            s0.top = row1Y;
            s0.left = idealS0;
            s1.top = row1Y;
            s1.left = Math.max(s0.left + s0.item.w + gapX, idealS1);
          } else {
            s0.top = row1Y;
            s0.left = leftBound;
            const hCx1 = getHeadCx(s1);
            const minX1 = Math.round(s0.left + (s0.item.w - s1.item.w) * 0.5 + 14);
            const maxX1 = Math.max(leftBound, leftSkyMaxR - s1.item.w);
            s1.top = Math.min(row2Y + 14, Math.max(30, row1Y + Math.max(24, s0.item.visualH) + 6));
            s1.left = Math.max(leftBound, Math.min(maxX1, Math.max(minX1, Math.round(hCx1 - s1.item.w * 0.5))));
          }
        } else if (s0) {
          s0.top = row1Y;
          const hCx0 = getHeadCx(s0);
          s0.left = Math.max(leftBound, Math.min(leftSkyMaxR - s0.item.w, Math.round(hCx0 - s0.item.w * 0.5)));
        }
        const rightBugHitsRow1 = Boolean(
          rightSideBugRect && rightSideBugRect.top < row1Y + (s4?.item.visualH ?? 26) + 4,
        );
        const s4MaxRight =
          rightBugHitsRow1 && rightSideBugRect
            ? Math.min(rightBoundRow1, Math.floor(rightSideBugRect.left) - gapX)
            : rightBoundRow1;
        if (s4) {
          s4.top = row1Y;
          const hCx4 = getHeadCx(s4);
          // On 4P Blackjack with sole East seat, right-align `s4` cleanly toward Sunny's seat (`s4MaxRight - w`)
          // when room allows so `Dealer 4♦` can sit in open Row-1 sky right beside `Hector • Dealer`!
          const bjDealerPocketLeft =
            state.visual.gameId === 'blackjack' && !s3 && northR + 96 + s4.item.w <= s4MaxRight
              ? northR + 96
              : northR + gapX;
          const s4IdealLeft = Math.max(
            bjDealerPocketLeft,
            Math.min(s4MaxRight - s4.item.w, Math.round(hCx4 - s4.item.w * 0.5)),
          );
          s4.left = Math.max(northR + gapX, Math.min(s4MaxRight - s4.item.w, s4IdealLeft));
        }
        if (s3) {
          const hCx3 = getHeadCx(s3);
          const minX3 = Math.max(
            s1 && s1.top >= row2Y - 6 ? s1.left + s1.item.w + gapX : northR + gapX,
            s2 ? Math.round(s2.left + (s2.item.w - s3.item.w) * 0.5 + 14) : northR + gapX,
          );
          const maxX3 = s4 ? Math.round(s4.left + (s4.item.w - s3.item.w) * 0.5 - 14) : rightBoundRow1 - s3.item.w;
          s3.top = row2Y;
          s3.left = Math.max(minX3, Math.min(maxX3, Math.round(hCx3 - s3.item.w * 0.5)));
        }
      }
    }

    // [Gameplay Live Playtest `feel_01b_war_skirmish_live.png`] Classic War Portrait close-up skirmish zoom:
    // Whenever Hector/rival zooms close enough that the North medallion dropped below his head onto his trunk & chest
    // (`top >= headRect.bottom - 12`), tuck it cleanly in the open top-left sky/water corner right below the cornice
    // (or top-right if a Broadcast top-left badge occupies left) — 0px over trunk, 0px over eyes/ears, 0px over cards!
    if (
      state.visual.gameId === 'classic_war' &&
      isPortraitView &&
      !isTableCam &&
      state.cameraMode !== 'topdown'
    ) {
      const warNorth = resolvedEntries.find((e) => e.item.compass === 'north');
      if (warNorth && warNorth.top >= warNorth.item.headRect.bottom - 16) {
        const cornerTop = Math.max(minTop, safeInsets.corniceBottom + 6);
        const leftCornerX = edgeMarginX + 4;
        const rightCornerX = Math.max(edgeMarginX + 4, vw - edgeMarginX - 4 - warNorth.item.w);
        const leftRect = makeVisualRect(leftCornerX, cornerTop, warNorth.item.w, warNorth.item.visualH);
        const leftBlocked = uiObstacles.some((ob) => rectOverlapArea(leftRect, ob, 4) > 0);
        warNorth.left = leftBlocked ? rightCornerX : leftCornerX;
        warNorth.top = cornerTop;
      }
    }

    for (const entry of resolvedEntries) {
      const isCorniceDocked = corniceDockedAnchors.has(entry.item.anchor);
      entry.item.anchor.classList.toggle('is-cornice-docked', isCorniceDocked);
      const liveAnchorW = Math.max(
        entry.item.w,
        Math.ceil(entry.item.anchor.getBoundingClientRect().width || 0),
      );
      const rightSafetyPad = isPortraitView ? Math.max(edgeMarginX, 10) : edgeMarginX;
      const clampedLeft = Math.max(
        edgeMarginX,
        Math.min(vw - rightSafetyPad - liveAnchorW, Math.round(entry.left)),
      );
      const finalTop = isCorniceDocked
        ? Math.round(entry.top)
        : isTopdownNorth(entry.item.compass)
          ? Math.max(48, Math.min(76, Math.round(entry.top)))
          : is4PlusLandscapeCasino && entry.item.compass === 'north'
            ? Math.max(
                minTop,
                Math.min(
                  Math.max(minTop, landscapeNorthMaxBottom - entry.item.visualH),
                  Math.round(entry.top),
                ),
              )
            : entry.top;
      entry.item.anchor.style.left = `${clampedLeft}px`;
      entry.item.anchor.style.top = `${finalTop}px`;
      entry.item.anchor.style.right = 'auto';
      entry.item.anchor.style.bottom = 'auto';
      entry.item.anchor.style.maxWidth = `${Math.max(120, vw - edgeMarginX * 2)}px`;
      entry.item.anchor.style.alignItems = 'flex-start';
      entry.item.anchor.style.margin = '0';
      entry.item.anchor.style.transform = 'none';
      resolvedMedallionRects.set(entry.item.anchor, {
        left: clampedLeft,
        top: finalTop,
        right: clampedLeft + entry.item.w,
        bottom: finalTop + entry.item.visualH,
      });
    }
  }

  // 2.5. Keep centered Parlor Cinema Subtitles strictly clear of dynamically projected seat medallions & top-bar buttons
  const dialogueStage = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-dialogue-stage"]');
  if (dialogueStage && vw > 0 && vh > 0) {
    dialogueStage.style.left = '';
    dialogueStage.style.right = '';
    dialogueStage.style.top = '';
    dialogueStage.style.width = '';
    dialogueStage.style.maxWidth = '';
    dialogueStage.style.margin = '';

    const upperBlockers: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    const pushUpperBlocker = (el: HTMLElement | null) => {
      if (!el) return;
      const anchor = el.closest('.seat-medallion-anchor');
      if (anchor?.classList.contains('is-offscreen')) return;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1 && r.top < vh * 0.56) {
        upperBlockers.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    };
    uiRoot.querySelectorAll<HTMLElement>('.seat-medallion').forEach(pushUpperBlocker);
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="pin-home"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="console-pairs-tracker"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="console-hint"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="console-log"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="camera-view-btn"]'));
    pushUpperBlocker(uiRoot.querySelector<HTMLElement>('[data-testid="pin-folio"]'));

    const getSpeechOverlapBlockers = () => {
      const lines = Array.from(
        dialogueStage.querySelectorAll<HTMLElement>('[data-testid^="seat-speech-"]'),
      );
      const targets = lines.length > 0 ? lines : [dialogueStage];
      const hitting: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      for (const el of targets) {
        const sr = el.getBoundingClientRect();
        if (sr.width <= 1 || sr.height <= 1) continue;
        for (const b of upperBlockers) {
          if (rectsOverlap(sr, b, 3)) {
            hitting.push(b);
          }
        }
      }
      return hitting;
    };

    const initialHits = getSpeechOverlapBlockers();
    if (initialHits.length > 0) {
      let stageRect = dialogueStage.getBoundingClientRect();
      // Pass A: If a center-lane obstacle (e.g. North seat medallion) blocks the center, nudge below it first
      const centerBlockers = initialHits.filter(
        (b) => b.left < vw * 0.54 && b.right > vw * 0.46,
      );
      if (centerBlockers.length > 0) {
        const belowCenterTop = Math.ceil(Math.max(...centerBlockers.map((b) => b.bottom))) + 6;
        if (belowCenterTop < vh * 0.48) {
          dialogueStage.style.top = `${belowCenterTop}px`;
          stageRect = dialogueStage.getBoundingClientRect();
        }
      }

      // Pass B: Fit cleanly inside the open horizontal corridor between left-side and right-side obstacles in this Y band
      const yBandBlockers = upperBlockers.filter(
        (b) => b.bottom + 4 > stageRect.top && b.top - 4 < stageRect.bottom,
      );
      const leftSide = yBandBlockers.filter((b) => b.right <= vw * 0.52);
      const rightSide = yBandBlockers.filter((b) => b.left >= vw * 0.48);
      const corridorLeft =
        leftSide.length > 0 ? Math.max(10, Math.ceil(Math.max(...leftSide.map((b) => b.right))) + 8) : 10;
      const corridorRight =
        rightSide.length > 0
          ? Math.min(vw - 10, Math.floor(Math.min(...rightSide.map((b) => b.left))) - 8)
          : vw - 10;
      const corridorW = corridorRight - corridorLeft;

      if (corridorW >= 190) {
        const boxW = Math.min(520, Math.floor(corridorW));
        const boxLeft = Math.round(corridorLeft + (corridorW - boxW) * 0.5);
        dialogueStage.style.left = `${boxLeft}px`;
        dialogueStage.style.right = 'auto';
        dialogueStage.style.width = `${boxW}px`;
        dialogueStage.style.maxWidth = `${boxW}px`;
        dialogueStage.style.margin = '0';
      }

      // Pass C: If any speech line still collides (e.g., narrow mobile corridor < 190px or taller wrap), step cleanly below blocking medallions
      const remainingHits = getSpeechOverlapBlockers();
      if (remainingHits.length > 0) {
        const dropTop = Math.ceil(Math.max(...remainingHits.map((b) => b.bottom))) + 6;
        if (dropTop < vh * 0.52) {
          const safeW = Math.min(520, Math.max(200, vw - 24));
          dialogueStage.style.top = `${dropTop}px`;
          dialogueStage.style.left = `${Math.round((vw - safeW) * 0.5)}px`;
          dialogueStage.style.right = 'auto';
          dialogueStage.style.width = `${safeW}px`;
          dialogueStage.style.maxWidth = `${safeW}px`;
          dialogueStage.style.margin = '0';
        }
      }
    }
  }

  // 2.6. Hard Face-Protection Solver for Coach Hint Popover (`.parlor-popover--hint`):
  //      NEVER slap Coach Hint across the North rival's face (`safeHeadRect`) on Portrait, Landscape, or Desktop!
  const hintPopoverEl = uiRoot.querySelector<HTMLElement>('[data-testid="coach-hint-popover"]');
  if (hintPopoverEl && vw > 0 && vh > 0) {
    hintPopoverEl.style.left = '';
    hintPopoverEl.style.right = '';
    hintPopoverEl.style.top = '';
    hintPopoverEl.style.bottom = '';
    hintPopoverEl.style.transform = '';

    const visibleHeadRects = (state.seatProjections ?? [])
      .filter((p) => !p.isOffscreenLeft && !p.isOffscreenRight)
      .map((p) => {
        const src = p.safeHeadRect ?? p.headBounds;
        return {
          compass: p.compass,
          left: src.minX - 6,
          top: src.minY - 6,
          right: src.maxX + 6,
          bottom: src.maxY + 6,
        };
      });

    if (visibleHeadRects.length > 0) {
      const pRect = hintPopoverEl.getBoundingClientRect();
      const popW = Math.min(vw - 16, Math.max(200, Math.ceil(pRect.width || hintPopoverEl.offsetWidth || 320)));
      const popH = Math.max(88, Math.ceil(pRect.height || hintPopoverEl.offsetHeight || 136));
      const padX = 8;
      const topFloor = isPortraitQuickPos ? 52 : isCompactLandscapeQuickPos ? 46 : 58;
      const bottomCeil =
        validHandRects.length > 0 && minHandY < vh
          ? Math.max(topFloor + popH + 4, Math.floor(minHandY - 8))
          : vh - 60;
      const maxTop = Math.max(topFloor, bottomCeil - popH);
      const clampHL = (x: number) => Math.max(padX, Math.min(vw - padX - popW, Math.round(x)));
      const clampHT = (y: number) => Math.max(topFloor, Math.min(maxTop, Math.round(y)));

      const hintTopObs: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      for (const tid of ['pin-home', 'camera-view-btn', 'pin-folio', 'bc-game-bug']) {
        const el =
          uiRoot.querySelector<HTMLElement>(`[data-testid="${tid}"]`) ??
          (typeof document !== 'undefined'
            ? document.querySelector<HTMLElement>(`[data-testid="${tid}"]`)
            : null);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1 && r.top < vh * 0.35) {
          hintTopObs.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
      }

      const northHead = visibleHeadRects.find((h) => h.compass === 'north');
      const hintCands: Array<{ left: number; top: number; bias: number }> = [];
      const pushHintCand = (lx: number, ty: number, bias: number) => {
        hintCands.push({ left: clampHL(lx), top: clampHT(ty), bias });
      };

      const centerLeft = (vw - popW) * 0.5;
      if (northHead) {
        // Prefer directly below North's head over the open table felt (clear of face AND clear of hand!)
        pushHintCand(centerLeft, northHead.bottom + 8, 0);
        pushHintCand(centerLeft, northHead.bottom + 18, 4);
        // Also try hugging cleanly above foreground hand over the open wooden table felt (great for 844x390 Landscape!)
        pushHintCand(centerLeft, bottomCeil - popH, 2);
        // Or flanking left / right of North's head on wider screens
        if (northHead.left - popW - 8 >= padX) {
          pushHintCand(northHead.left - popW - 8, topFloor, 2);
        }
        if (northHead.right + 8 + popW <= vw - padX) {
          pushHintCand(northHead.right + 8, topFloor, 3);
        }
        // Or above North's head if sky pocket fits
        if (northHead.top - popH - 8 >= topFloor) {
          pushHintCand(centerLeft, northHead.top - popH - 8, 6);
        }
      } else {
        pushHintCand(centerLeft, topFloor, 0);
        pushHintCand(centerLeft, bottomCeil - popH, 2);
      }

      // Exhaustive grid fallback across safe felt corridor
      for (let ty = topFloor; ty <= maxTop; ty += 16) {
        pushHintCand(centerLeft, ty, 12 + Math.abs(ty - (northHead ? northHead.bottom + 8 : topFloor)) * 0.05);
        pushHintCand(padX, ty, 16 + Math.abs(ty - topFloor) * 0.05);
        pushHintCand(vw - padX - popW, ty, 18 + Math.abs(ty - topFloor) * 0.05);
      }

      const areaOv = (
        a: { left: number; top: number; right: number; bottom: number },
        b: { left: number; top: number; right: number; bottom: number },
      ) => {
        const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return ox * oy;
      };

      let bestHint = hintCands[0] ?? { left: clampHL(centerLeft), top: clampHT(topFloor), bias: 0 };
      let bestHintCost = Infinity;
      for (const c of hintCands) {
        const box = { left: c.left, top: c.top, right: c.left + popW, bottom: c.top + popH };
        let ovHead = 0;
        for (const h of visibleHeadRects) ovHead += areaOv(box, h);
        let ovHand = 0;
        for (const hr of validHandRects) ovHand += areaOv(box, hr);
        let ovTop = 0;
        for (const ob of hintTopObs) ovTop += areaOv(box, ob);
        const cost = ovHead * 100_000_000 + ovHand * 25_000_000 + ovTop * 10_000_000 + c.bias;
        if (cost < bestHintCost) {
          bestHintCost = cost;
          bestHint = c;
        }
      }

      hintPopoverEl.style.left = `${bestHint.left}px`;
      hintPopoverEl.style.top = `${bestHint.top}px`;
      hintPopoverEl.style.right = 'auto';
      hintPopoverEl.style.bottom = 'auto';
      hintPopoverEl.style.transform = 'none';
    }
  }

  // 3. Sync Edge Seat Cues (◄ West / East ►) & yield cleanly on popovers, speech, spotlight, or lower hand zone
  const showWildPetals =
    state.visual.gameId === 'crazy_eights' && state.visual.phase === 'choosing_wild_suit';
  const manualSeat = state.cameraFocusState?.manualFocusSeat ?? null;
  const speechRects: DOMRect[] = [];
  const whisperRects: DOMRect[] = [];
  if (vw > 0 && vh > 0) {
    uiRoot.querySelectorAll<HTMLElement>('[data-testid^="seat-speech-"]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) speechRects.push(r);
    });
    const spotEl = uiRoot.querySelector<HTMLElement>('[data-testid="table-spotlight-reveal"]');
    if (spotEl) {
      const sr = spotEl.getBoundingClientRect();
      if (sr.width > 1 && sr.height > 1) speechRects.push(sr);
    }
    const whisperEl = uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
    if (whisperEl && whisperEl.textContent?.trim()) {
      const wr = whisperEl.getBoundingClientRect();
      if (wr.width > 1 && wr.height > 1) whisperRects.push(wr);
    }
    if (typeof document !== 'undefined') {
      const banterEl = document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]');
      if (banterEl && !banterEl.hidden && banterEl.textContent?.trim()) {
        const br = banterEl.getBoundingClientRect();
        if (br.width > 1 && br.height > 1) whisperRects.push(br);
      }
    }
  }
  const medallionRects: DOMRect[] = [];
  if (vw > 0 && vh > 0) {
    uiRoot.querySelectorAll<HTMLElement>('.seat-medallion').forEach((el) => {
      const anchor = el.closest('.seat-medallion-anchor');
      if (anchor?.classList.contains('is-offscreen')) return;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) medallionRects.push(r);
    });
  }

  // Compute per-side safe vertical floor so edge seat cues NEVER collide with North rival's face/eyes,
  // MOON WATCH / FINAL SHOWDOWN / Show Bug / [◎] Table-Cam on Portrait, Landscape, OR Desktop!
  // On Portrait, anchor ◄ West / East ► down at table-rail height (~50-54% vh) strictly clear of Hank/North's face!
  const visibleHeadBoxesForCues = (state.seatProjections ?? [])
    .filter((p) => !p.isOffscreenLeft && !p.isOffscreenRight)
    .map((p) => {
      const s = p.safeHeadRect ?? p.headBounds;
      // On Portrait, North's rectangular ear-span bounding box extends far into the open left/right mountain windows
      // below the ear tips; inset North's horizontal ear fringe for outer-edge cues so `◄ West` & `East ►` stay
      // cleanly visible in the open 24.5% vh window margin instead of dropping onto the brass lampshade or yielding!
      const isPortraitNorthEarSpan =
        vw > 0 && vw < 760 && vh >= 540 && p.compass === 'north' && s.maxX - s.minX > vw * 0.44;
      const earInsetX = isPortraitNorthEarSpan ? Math.round((s.maxX - s.minX) * 0.16) : -6;
      return {
        left: s.minX + earInsetX,
        top: s.minY - 6,
        right: s.maxX - earInsetX,
        bottom: s.maxY + 6,
      };
    });

  // Detect active Old Maid side donor (West or East) in 3/4 `eyes_over_cards` focus:
  // HIDE the active donor's own edge cue completely (never stamp `Hank · 4c ►` over his pluckable red card fan!)
  // and lift the opposite offscreen cue cleanly into open upper sky/pond (~24% vh, clear of North's wrist/fan)!
  const oldMaidActiveSideDonorCompass: 'west' | 'east' | null = (() => {
    if (state.visual.gameId !== 'old_maid' || state.visual.phase !== 'playing') return null;
    const donor = state.visual.rivals.find(
      (r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0,
    );
    const comp = donor ? (donor.seatCompass ?? donor.compass) : null;
    return comp === 'west' || comp === 'east' ? comp : null;
  })();

  const isCasinoCueGame =
    state.visual.gameId === 'poker_holdem' || state.visual.gameId === 'blackjack';
  const computeEdgeCueTop = (side: 'west' | 'east'): number => {
    const isPortraitCue = vw < 760 && vh >= 540;
    const isLandscapeCue = vh < 540 && vw > vh;
    if (isPortraitCue && vh > 0) {
      if (isCasinoCueGame) {
        // [R7 Photo #3] Portrait Poker/Blackjack off-screen edge cues (`◄ Glimmer • $2,475`):
        // Anchor cleanly in the open upper corridor strictly BELOW `[💬]` and strictly ABOVE the oval table rim
        // (`y = 98..148px`, never dropping onto the rival's shoulder or across the green table rim!).
        const chatEl =
          uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]') ??
          uiRoot.querySelector<HTMLElement>('[data-testid="chat-toggle-btn"]');
        const chatRect = chatEl?.getBoundingClientRect();
        const chatBottomY =
          side === 'west' && chatRect && chatRect.width > 1 && chatRect.left < vw * 0.45
            ? Math.ceil(chatRect.bottom) + 6
            : 98;
        const camElForCasino =
          typeof document !== 'undefined'
            ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"], .bc-tablecam-btn')
            : null;
        const camRectCasino = camElForCasino && !camElForCasino.hidden ? camElForCasino.getBoundingClientRect() : null;
        const eastCamBottomY =
          side === 'east' && camRectCasino && camRectCasino.width > 1 && camRectCasino.right >= vw * 0.55 && camRectCasino.top < vh * 0.32
            ? Math.ceil(camRectCasino.bottom) + 6
            : 64;
        const minCasinoCueY = side === 'west' ? Math.max(98, chatBottomY) : Math.max(64, eastCamBottomY);
        const maxCasinoCueY = Math.max(minCasinoCueY + 12, Math.min(168, Math.round(vh * 0.24)));
        const idealCasinoCueY = Math.max(minCasinoCueY, Math.min(maxCasinoCueY, Math.round(vh * 0.14)));
        return idealCasinoCueY;
      }
      if (
        state.visual.gameId === 'old_maid' &&
        oldMaidActiveSideDonorCompass !== null &&
        side !== oldMaidActiveSideDonorCompass
      ) {
        return Math.max(58, Math.round(vh * 0.24));
      }
      // Pass O #3: Portrait Upper Window Margin (`~23.5-26% vh`): parked cleanly in the quiet upper window
      // strictly ABOVE the glowing white brass lampshade, Shelldon's shell, Hank's elbows, AND 280px ABOVE
      // mid-table prompts (`"Go Fish! Tap center Pond to draw"`) — zero overlap with lamp or whisper!
      const railTarget = Math.round(vh * 0.245);
      const minRailFloor = Math.round(vh * 0.215);
      const maxRailCeil = Math.round(vh * 0.285);
      const sideLaneHeads = visibleHeadBoxesForCues.filter((h) =>
        side === 'west' ? h.left < vw * 0.34 : h.right > vw * 0.66,
      );
      const maxBelowHeads = sideLaneHeads.reduce(
        (mx, h) => Math.max(mx, Math.ceil(h.bottom) + 10),
        railTarget,
      );
      let topY = Math.max(railTarget, Math.min(maxRailCeil, maxBelowHeads));
      if (typeof document !== 'undefined') {
        const camEl = document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"], .bc-tablecam-btn');
        if (camEl && !camEl.hidden) {
          const cr = camEl.getBoundingClientRect();
          if (cr.width > 1 && cr.height > 1) {
            const sameSideCam = side === 'east' ? cr.right >= vw * 0.55 : cr.left <= vw * 0.45;
            if (sameSideCam && topY < cr.bottom + 8 && topY + 44 > cr.top - 8) {
              topY = Math.max(topY, Math.ceil(cr.bottom) + 10);
            }
          }
        }
      }
      const handCap =
        validHandRects.length > 0 && minHandY < vh
          ? Math.floor(minHandY - 46)
          : maxRailCeil;
      return Math.max(minRailFloor, Math.min(maxRailCeil, handCap, topY));
    }
    let minTop = 54;
    if (vw <= 0 || vh <= 0 || typeof document === 'undefined') return minTop;

    const upperCeiling = isLandscapeCue ? Math.round(vh * 0.36) : Math.round(vh * 0.34);
    const sameSideCheck = (r: DOMRect): boolean => {
      return side === 'east' ? r.right >= vw * 0.62 : r.left <= vw * 0.38;
    };
    const sels = [
      '[data-testid="bc-climax-chyron"]',
      '[data-testid="bc-game-bug"]',
      '.bc-channel-bug',
      '[data-testid="bc-channel-bug"]',
      '.bc-tv-stat-card',
      '[data-testid="bc-tv-stat-card"]',
      '[data-testid="bc-table-cam-btn"]',
      '.bc-tablecam-btn',
      '[data-testid="quick-react-toggle"]',
      '[data-testid="pin-home"]',
      '[data-testid="camera-view-btn"]',
      '[data-testid="pin-folio"]',
    ];
    for (const sel of sels) {
      const els = document.querySelectorAll<HTMLElement>(sel);
      for (const el of els) {
        if (!el || el.hidden || el.classList.contains('is-hidden')) continue;
        const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue;
        if (r.top < upperCeiling && sameSideCheck(r)) {
          // On Landscape 844x390, Table-Cam is centered vertically at y=169 — never push East cue below Table-Cam when it fits cleanly above at y=84!
          if (isLandscapeCue && sel === '[data-testid="bc-table-cam-btn"]') continue;
          minTop = Math.max(minTop, Math.ceil(r.bottom) + 8);
        }
      }
    }
    return Math.min(Math.round(vh * 0.42), minTop);
  };

  const goFishSelectedSideCompass: 'west' | 'east' | null = (() => {
    if (state.visual.gameId !== 'go_fish' || state.visual.rivals.length < 2) return null;
    if (manualSeat === 'west' || manualSeat === 'east') return manualSeat;
    if (liveCameraFocusSeat === 'west' || liveCameraFocusSeat === 'east') return liveCameraFocusSeat;
    const sel = state.visual.rivals.find((r) => r.isSelectedTarget);
    const comp = sel ? (sel.seatCompass ?? sel.compass) : null;
    return comp === 'west' || comp === 'east' ? comp : null;
  })();

  // [R9 wg07_old_maid_aquarium_p390] Measure top-left/top-right `[💬]` chat trigger as a HARD obstacle
  // for ALL side edge cues (`◄ Cleo • 9c` / `Sunny • 7c ►`) across ALL 8 games so no edge cue EVER sits on `[💬]`!
  const chatCueObs: { left: number; top: number; right: number; bottom: number; side: 'west' | 'east' } | null = (() => {
    if (vw <= 0 || vh <= 0) return null;
    const chatEl =
      uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]') ??
      uiRoot.querySelector<HTMLElement>('[data-testid="chat-toggle-btn"]');
    const isPortraitChat = vw < 760 && vh >= 540;
    const leftHandedChat = isPortraitChat && state.handedness === 'left';
    if (chatEl && !chatEl.hidden) {
      const cr = chatEl.getBoundingClientRect();
      if (cr.width > 1 && cr.height > 1) {
        return {
          left: cr.left - 4,
          top: cr.top - 4,
          right: cr.right + 4,
          bottom: cr.bottom + 4,
          side: cr.left + cr.width * 0.5 < vw * 0.5 ? 'west' : 'east',
        };
      }
      if (isPortraitChat) {
        return leftHandedChat
          ? { left: Math.max(0, vw - 58), top: 50, right: vw, bottom: 100, side: 'east' }
          : { left: 0, top: 50, right: 58, bottom: 100, side: 'west' };
      }
    }
    return null;
  })();

  // [BUG-PLAY-10] Guard Broadcast's top-right `[◎]` Table-Cam button (`.bc-tablecam-btn`) as a HARD obstacle
  // for Portrait side edge cues (`Shelldon • 13c ►` in Hearts!) so no right-edge cue EVER hides behind `[◎]`!
  const tableCamCueObs: { left: number; top: number; right: number; bottom: number; side: 'west' | 'east' } | null = (() => {
    if (vw <= 0 || vh <= 0 || typeof document === 'undefined') return null;
    const camEl = document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"], .bc-tablecam-btn');
    if (camEl && !camEl.hidden) {
      const cr = camEl.getBoundingClientRect();
      if (cr.width > 1 && cr.height > 1 && cr.top < vh * 0.35) {
        return {
          left: cr.left - 4,
          top: cr.top - 4,
          right: cr.right + 4,
          bottom: cr.bottom + 4,
          side: cr.left + cr.width * 0.5 < vw * 0.5 ? 'west' : 'east',
        };
      }
    }
    return null;
  })();

  const isIsoActor0DegNow =
    liveCameraPreset === 'iso_actor_0deg' ||
    (typeof document !== 'undefined' && document.body?.dataset.cameraPreset === 'iso_actor_0deg');
  const isoActorSeatHint =
    state.visual.northStarTelemetry?.recommendedCameraBeat?.actorSeatId ?? '';
  const isoActiveRivalNow = isIsoActor0DegNow
    ? state.visual.rivals.find(
        (r) =>
          Boolean(r.isActiveTurn) ||
          (isoActorSeatHint.length > 0 && r.playerId === isoActorSeatHint),
      ) ?? null
    : null;
  const isoActiveRivalCompass = isoActiveRivalNow
    ? (isoActiveRivalNow.seatCompass ?? isoActiveRivalNow.compass ?? null)
    : null;
  const isoActiveRivalPid = isoActiveRivalNow?.playerId ?? '';

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-seat-cue]').forEach((cue) => {
    const compass = cue.dataset.seatCue as 'west' | 'east';
    const proj = projByCompass.get(compass);
    const medAnchorEl = uiRoot.querySelector<HTMLElement>(
      `.seat-medallion-anchor[data-seat-compass="${compass}"]`,
    );
    const isPortraitCueNow = vw > 0 && vw < 760 && vh >= 540;
    // Pass N #1 (P0 GAME-BREAKING FIX): When focused on West in 3P/4P Portrait Go Fish, TableStage's
    // seat filter may omit East from `seatProjections` (leaving stale `.seat-medallion-anchor` without `.is-offscreen`).
    // ALWAYS keep the opposite rival's tappable switch pill pinned cleanly inside the viewport edge!
    const isGoFishOppositeSide = Boolean(
      isPortraitCueNow &&
        state.visual.gameId === 'go_fish' &&
        goFishSelectedSideCompass !== null &&
        goFishSelectedSideCompass !== compass,
    );
    const seatMissingFromProjections = projections.length > 0 && !proj;
    const isEdgeClippedOppositeGoFish = Boolean(
      isGoFishOppositeSide &&
        (seatMissingFromProjections ||
          !proj ||
          proj.isOffscreenLeft ||
          proj.isOffscreenRight ||
          (vw > 0 && (proj.anchorX < 36 || proj.anchorX > vw - 36))),
    );
    if (isEdgeClippedOppositeGoFish && medAnchorEl) {
      // [BUG-021] Strict mutual exclusion: NEVER show BOTH an edge cue (`Glimmer • 0B • 4c ►`)
      // AND a live seat medallion (`◆ Glimmer • 0 Books • 4c`) stacked for the same rival!
      medAnchorEl.classList.add('is-offscreen');
    }
    const medAnchorOffscreen = isEdgeClippedOppositeGoFish
      ? true
      : medAnchorEl
        ? medAnchorEl.classList.contains('is-offscreen')
        : Boolean(
            proj &&
              (proj.isOffscreenLeft ||
                proj.isOffscreenRight ||
                (vw > 0 && (proj.anchorX < 14 || proj.anchorX > vw - 14))),
          );
    // NEVER render two simultaneous nameplates for the same rival, and NEVER stamp an edge cue
    // over the actively framed Old Maid 3/4 donor (or manually focused Old Maid side seat)!
    const hideForOldMaidActiveSide =
      state.visual.gameId === 'old_maid' &&
      (compass === oldMaidActiveSideDonorCompass || manualSeat === compass);
    // [R7] Strict mutual exclusion on 6-Max Portrait Poker: when `.poker-wing-rail--left/--right` owns
    // off-screen wing rivals (`◄ Gus · CALL $50` / `Hank · FOLD ►`), NEVER also show legacy `.seat-edge-cue`
    // at the exact same `(left: 4-6px, top: 98px)` coordinates!
    const hasPokerWingRailForSide = Boolean(
      isPortraitCueNow &&
        state.visual.gameId === 'poker_holdem' &&
        uiRoot.querySelector(`.poker-wing-rail--${compass === 'west' ? 'left' : 'right'}`),
    );
    // [BUG-S4-C4-06] In `iso_actor_0deg` solo shot, NEVER show an off-screen directional arrow (`Sunny · $2,450 ►`)
    // for the rival who is literally centered dead-on on-screen!
    const hideForIsoActorCentered = Boolean(
      isIsoActor0DegNow && (compass === isoActiveRivalCompass || compass === manualSeat),
    );
    // [Stage 7 BUG-UI-02/05/08] Suppress distracting mid-air `◄ Gus · $960` / `Cleo · $970 ►` curtain badges during
    // Blackjack betting phase AND whenever `.bj-tablemate-totals-row` already displays tablemate totals cleanly!
    const hideForBjCurtainClutter = Boolean(
      state.visual.gameId === 'blackjack' &&
        (state.visual.blackjackHud?.phase === 'betting' ||
          (isPortraitCueNow && (state.visual.blackjackBroadcastSnapshot?.tablemates?.length ?? 0) > 0)),
    );
    const shouldShowForViewport = Boolean(
      !isTableCam &&
        !isShowdown &&
        !isMacroFeltCam &&
        !isCloseUpReactionCam &&
        !hasPokerWingRailForSide &&
        !state.visual.pendingGoFishReply &&
        !hideForBjCurtainClutter &&
        medAnchorOffscreen &&
        !hideForOldMaidActiveSide &&
        !hideForIsoActorCentered,
    );
    if (shouldShowForViewport && medAnchorEl) {
      medAnchorEl.classList.add('is-offscreen');
    }
    const isFocused = manualSeat === compass;
    cue.classList.toggle('is-focused', isFocused);
    cue.setAttribute('aria-pressed', isFocused ? 'true' : 'false');

    if (!shouldShowForViewport) {
      cue.classList.add('is-hidden');
      cue.classList.remove('is-yielded');
      return;
    }
    cue.classList.remove('is-hidden');
    const isPortraitCueAlign = vw > 0 && vw < 760 && vh >= 540;
    cue.style.alignItems = isPortraitCueAlign ? 'flex-start' : '';
    cue.style.top = `${computeEdgeCueTop(compass)}px`;

    if (state.activePopover !== null || showWildPetals) {
      cue.classList.add('is-yielded');
      return;
    }

    cue.classList.remove('is-yielded');
    if (vw > 0 && vh > 0) {
      const isPortraitCue = vw < 760 && vh >= 540;
      // [BUG-034] Clamp West/East side-seat pills strictly to outer screen margins (`4px`), lift above portrait
      // overlays via CSS `.is-portrait-lifted` (`var(--z-seat-cue)`), and NEVER clip trailing `'c'` on `◄ Glimmer · 2c`!
      const cuePlateEl = cue.querySelector<HTMLElement>('.seat-edge-cue__plate');
      if (compass === 'west') {
        cue.style.setProperty('left', '4px', 'important');
        cue.style.setProperty('right', 'auto', 'important');
      } else if (compass === 'east') {
        cue.style.setProperty('right', '4px', 'important');
        cue.style.setProperty('left', 'auto', 'important');
      }
      if (isPortraitCue) {
        const maxViewportCueW = Math.min(Math.floor(vw * 0.48), Math.max(140, vw - 16));
        cue.classList.add('is-portrait-lifted');
        cue.style.setProperty('max-width', `${maxViewportCueW}px`, 'important');
        if (cuePlateEl) {
          type CueRectLike = { left: number; top: number; right: number; bottom: number };
          const northHead = visibleHeadBoxesForCues.reduce<CueRectLike | null>(
            (best, h) => {
              const cx = (h.left + h.right) * 0.5;
              const bestCx = best ? (best.left + best.right) * 0.5 : -9999;
              return !best || Math.abs(cx - vw * 0.5) < Math.abs(bestCx - vw * 0.5) ? h : best;
            },
            null,
          );
          const marginRoom = northHead
            ? compass === 'west'
              ? Math.floor(northHead.left - 8)
              : Math.floor(vw - northHead.right - 8)
            : Math.floor(vw * 0.44);
          // Clear stale clamped maxWidth before measuring natural label width so `'c'` on `◄ Glimmer · 2c` never clips!
          cuePlateEl.style.maxWidth = '';
          const naturalPlateW = Math.ceil(
            Math.max(cuePlateEl.scrollWidth || 0, cuePlateEl.getBoundingClientRect().width || 0),
          );
          // Only narrow to `marginRoom` when the full pill label fits unclipped; otherwise keep full readable width
          // (`<= 48% vw`) and let the vertical head-avoidance solver park it cleanly above/below the head!
          const safePlateMaxW =
            marginRoom >= Math.max(132, naturalPlateW + 4)
              ? Math.min(maxViewportCueW, marginRoom)
              : maxViewportCueW;
          cuePlateEl.style.maxWidth = `${safePlateMaxW}px`;
        }
      } else {
        cue.classList.remove('is-portrait-lifted');
        cue.style.maxWidth = '';
        if (cuePlateEl) {
          cuePlateEl.style.maxWidth = '';
        }
      }
      let cueRect = cue.getBoundingClientRect();
      if (cueRect.width > 1 && cueRect.height > 1) {
        const cueHNow = Math.max(24, Math.ceil(cueRect.height));
        const minHeadTop = visibleHeadBoxesForCues.reduce((mn, h) => Math.min(mn, h.top), vh);
        const maxHeadBottom = visibleHeadBoxesForCues.reduce((mx, h) => Math.max(mx, h.bottom), 0);
        // [Exec Driver P0 05_narrow_390x844_poker4p]: Keep side edge cues strictly BELOW top-left/top-right
        // Broadcast channel bugs (`• WSOP MAIN EVENT`) & stat cards across 390x844 and 448x998!
        let bcBugMinY = 54;
        if (isPortraitCue && typeof document !== 'undefined') {
          document
            .querySelectorAll<HTMLElement>(
              '.bc-channel-bug, [data-testid="bc-channel-bug"], .bc-tv-stat-card, [data-testid="bc-tv-stat-card"]',
            )
            .forEach((bugEl) => {
              if (!bugEl || bugEl.hidden || bugEl.classList.contains('is-hidden')) return;
              const cs = typeof getComputedStyle === 'function' ? getComputedStyle(bugEl) : null;
              if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) return;
              const br = bugEl.getBoundingClientRect();
              if (br.width <= 1 || br.height <= 1 || br.top > vh * 0.34) return;
              const onSameSide = compass === 'east' ? br.right >= vw * 0.56 : br.left <= vw * 0.44;
              if (onSameSide) {
                bcBugMinY = Math.max(bcBugMinY, Math.ceil(br.bottom) + 8);
              }
            });
        }
        const sideChatMinY = Math.max(
          bcBugMinY,
          isPortraitCue && chatCueObs && chatCueObs.side === compass
            ? Math.max(98, Math.ceil(chatCueObs.bottom) + 4)
            : 54,
          isPortraitCue && tableCamCueObs && tableCamCueObs.side === compass
            ? Math.max(98, Math.ceil(tableCamCueObs.bottom) + 6)
            : 54,
        );
        // Hard face protection for edge cues: if it ever touches ANY rival's head on Portrait,
        // move strictly ABOVE (clear of `[💬]`!) or BELOW the head — NEVER staying across North rival's face/brow or `[💬]`!
        // On Portrait Casino (`Photo #3`), NEVER drop below the oval table rim (`<= vh * 0.34`, prefer `y = 98..150px`!).
        const hitHead = visibleHeadBoxesForCues.find((h) => rectsOverlap(cueRect, h, 2));
        if (hitHead) {
          const aboveHeadTop = Math.floor(hitHead.top - cueHNow - 4);
          if (isPortraitCue && isCasinoCueGame) {
            const casinoMinY = Math.max(sideChatMinY, compass === 'west' ? 98 : 64);
            const casinoAboveY = Math.max(casinoMinY, Math.min(Math.round(vh * 0.30), aboveHeadTop));
            cue.style.top = `${casinoAboveY}px`;
            cueRect = cue.getBoundingClientRect();
          } else if (isPortraitCue && aboveHeadTop >= sideChatMinY) {
            cue.style.top = `${aboveHeadTop}px`;
            cueRect = cue.getBoundingClientRect();
          } else {
            const safeBelowHead = Math.max(
              sideChatMinY,
              Math.min(
                Math.round(vh * (isPortraitCue ? 0.44 : 0.58)),
                Math.ceil(hitHead.bottom) + 6,
              ),
            );
            cue.style.top = `${safeBelowHead}px`;
            cueRect = cue.getBoundingClientRect();
          }
        }
        // [R9 wg07 & BUG-PLAY-10] Immediately drop any edge cue overlapping `[💬]` OR top-right `[◎]` Table-Cam strictly below it!
        if (
          isPortraitCue &&
          ((chatCueObs && chatCueObs.side === compass && rectsOverlap(cueRect, chatCueObs, 2)) ||
            (tableCamCueObs && tableCamCueObs.side === compass && rectsOverlap(cueRect, tableCamCueObs, 2)))
        ) {
          cue.style.top = `${sideChatMinY}px`;
          cueRect = cue.getBoundingClientRect();
        }
        // If an edge cue grazes a visible medallion (e.g. Go Fish Ask-Cam wide `ASK ▸` nameplate),
        // re-park cleanly clear while staying above Portrait Pullman tea saucer & brass lamp!
        const hitMed = medallionRects.find((r) => rectsOverlap(cueRect, r, 2));
        if (hitMed) {
          if (isPortraitCue && isCasinoCueGame) {
            const casinoMinY = compass === 'west' ? 98 : 64;
            const aboveMedY = Math.floor(hitMed.top - cueHNow - 6);
            const belowMedSafeY = Math.min(Math.round(vh * 0.32), Math.ceil(hitMed.bottom) + 6);
            cue.style.top = `${aboveMedY >= casinoMinY ? aboveMedY : belowMedSafeY}px`;
            cueRect = cue.getBoundingClientRect();
          } else {
            const steppedTop = Math.min(
              Math.round(vh * (isPortraitCue ? 0.46 : 0.44)),
              Math.ceil(hitMed.bottom) + 8,
            );
            cue.style.top = `${steppedTop}px`;
            cueRect = cue.getBoundingClientRect();
          }
        }
        // Keep ◄ West / East ► strictly clear of turn-whisper ("Hank is considering...") & banter rail (0px collision!)
        const hitWhisper = whisperRects.find((wr) => rectsOverlap(cueRect, wr, 4));
        if (hitWhisper) {
          const cueH = Math.max(24, Math.ceil(cueRect.height));
          const maxHeadBottomForW = visibleHeadBoxesForCues.reduce(
            (mx, h) => Math.max(mx, Math.ceil(h.bottom) + 8),
            Math.round(vh * 0.34),
          );
          const aboveWhisperY = Math.floor(hitWhisper.top - cueH - 6);
          const belowWhisperY = Math.ceil(hitWhisper.bottom + 6);
          const propCeiling =
            isPortraitCue && isCasinoCueGame
              ? Math.round(vh * 0.34)
              : isPortraitCue
                ? Math.round(vh * 0.46)
                : Math.round(vh * 0.62);
          const handCeiling =
            validHandRects.length > 0 && minHandY < vh
              ? Math.min(propCeiling, Math.floor(minHandY - cueH - 4))
              : propCeiling;
          if (aboveWhisperY >= (isPortraitCue && isCasinoCueGame ? (compass === 'west' ? 98 : 64) : maxHeadBottomForW)) {
            cue.style.top = `${aboveWhisperY}px`;
            cueRect = cue.getBoundingClientRect();
          } else if (belowWhisperY <= handCeiling) {
            cue.style.top = `${belowWhisperY}px`;
            cueRect = cue.getBoundingClientRect();
          }
        }
        const isGoFishSwitchCue =
          cue.classList.contains('is-gofish-switch') || isGoFishOppositeSide;
        const exceedsMidBand = cueRect.bottom > vh * (isPortraitCue ? (isCasinoCueGame ? 0.36 : 0.65) : 0.56);
        const hitsSpeech = speechRects.some((r) => rectsOverlap(cueRect, r, 3));
        const stillHitsWhisper = whisperRects.some((r) => rectsOverlap(cueRect, r, 3));
        const hitsMedallion = medallionRects.some((r) => rectsOverlap(cueRect, r, 2));
        const stillHitsHead = visibleHeadBoxesForCues.some((h) => rectsOverlap(cueRect, h, 2));
        const hitsChatCue = Boolean(
          isPortraitCue && chatCueObs && chatCueObs.side === compass && rectsOverlap(cueRect, chatCueObs, 2),
        );
        if (
          isGoFishSwitchCue ||
          (isPortraitCue &&
            (hitsMedallion ||
              stillHitsHead ||
              hitsChatCue ||
              (isCasinoCueGame && (stillHitsWhisper || exceedsMidBand))))
        ) {
          // [BUG-034 + R9 wg07] NEVER vanish outer-edge cues AND NEVER leave them stamped over `[💬]` or North rival's face/brow!
          // Search above-head, below-head, and outer-margin bands and pick the ZERO-chat + ZERO-head-overlap slot!
          if (exceedsMidBand || hitsSpeech || stillHitsWhisper || hitsMedallion || stillHitsHead || hitsChatCue) {
            const casinoMinAltY = Math.max(sideChatMinY, compass === 'west' ? 98 : 64);
            const medClearAltYs = medallionRects.flatMap((m) => {
              const out: number[] = [];
              const belowM = Math.ceil(m.bottom) + 6;
              if (belowM >= casinoMinAltY && belowM <= Math.round(vh * 0.36)) out.push(belowM);
              const aboveM = Math.floor(m.top - cueHNow - 6);
              if (aboveM >= casinoMinAltY) out.push(aboveM);
              return out;
            });
            const altTops = isPortraitCue && isCasinoCueGame
              ? [
                  casinoMinAltY,
                  Math.max(casinoMinAltY, 114),
                  Math.max(casinoMinAltY, 132),
                  ...medClearAltYs,
                  Math.max(casinoMinAltY, 152),
                  ...(minHeadTop < vh && minHeadTop - cueHNow - 6 >= casinoMinAltY
                    ? [Math.floor(minHeadTop - cueHNow - 6)]
                    : []),
                  Math.round(vh * 0.21),
                  Math.round(vh * 0.27),
                  Math.round(vh * 0.32),
                ]
              : [
                  ...(minHeadTop < vh && minHeadTop - cueHNow - 6 >= sideChatMinY
                    ? [Math.floor(minHeadTop - cueHNow - 6)]
                    : []),
                  ...medClearAltYs,
                  Math.max(sideChatMinY, Math.round(vh * 0.135)),
                  Math.max(sideChatMinY, Math.round(vh * 0.16)),
                  Math.max(sideChatMinY, Math.round(vh * 0.245)),
                  ...(maxHeadBottom > 0
                    ? [Math.max(sideChatMinY, Math.min(Math.round(vh * 0.45), Math.ceil(maxHeadBottom + 6)))]
                    : []),
                  Math.round(vh * 0.295),
                  Math.round(vh * 0.36),
                  Math.round(vh * 0.42),
                ];
            const cueOverlapArea = (
              a: { left: number; top: number; right: number; bottom: number },
              b: { left: number; top: number; right: number; bottom: number },
              pad = 0,
            ): number => {
              const ox = Math.min(a.right + pad, b.right + pad) - Math.max(a.left - pad, b.left - pad);
              const oy = Math.min(a.bottom + pad, b.bottom + pad) - Math.max(a.top - pad, b.top - pad);
              return ox > 0 && oy > 0 ? ox * oy : 0;
            };
            let bestTop = Math.max(sideChatMinY, Math.round(vh * 0.38));
            let bestPenalty = Number.POSITIVE_INFINITY;
            for (const altY of altTops) {
              cue.style.top = `${altY}px`;
              cueRect = cue.getBoundingClientRect();
              const chatArea =
                chatCueObs && chatCueObs.side === compass ? cueOverlapArea(cueRect, chatCueObs, 2) : 0;
              const headArea = visibleHeadBoxesForCues.reduce(
                (acc, h) => acc + cueOverlapArea(cueRect, h, 2),
                0,
              );
              const medArea = medallionRects.reduce(
                (acc, r) => acc + cueOverlapArea(cueRect, r, 4),
                0,
              );
              const whArea = whisperRects.reduce(
                (acc, r) => acc + cueOverlapArea(cueRect, r, 2),
                0,
              );
              const score = chatArea * 2_000_000 + headArea * 1_000_000 + medArea * 500_000 + whArea * 10_000;
              if (score < bestPenalty) {
                bestPenalty = score;
                bestTop = altY;
              }
              if (score === 0) break;
            }
            cue.style.top = `${bestTop}px`;
          }
        } else if (
          exceedsMidBand ||
          hitsSpeech ||
          stillHitsWhisper ||
          stillHitsHead ||
          hitsMedallion
        ) {
          cue.classList.add('is-yielded');
        }
      }
    }
  });

  // 3b. [R7] Sync 6-Max Portrait Off-Screen Wing Rails (`.poker-wing-rail--left` / `--right`):
  // Strictly mirror off-screen `.seat-medallion-anchor` status (`y = 84..140px`, clear of `[💬]`,
  // on-screen `west_far`/`east_far` medallions, and the oval table rim!), hiding cleanly during any cutaway/pan!
  const wingRails = uiRoot.querySelectorAll<HTMLElement>('.poker-wing-rail');
  if (wingRails.length > 0) {
    const isPortraitWingSync = vw > 0 && vw < 760 && vh >= 540;
    const bodyCamForWing =
      typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? null) : null;
    const isHeroViewForWing = isPokerHeroTableViewCamera(liveCameraPreset ?? bodyCamForWing, {
      splitScreenActive: state.splitScreenActive,
      tableCamActive: isTableCam,
      pokerStareDown: state.visual.pokerStareDown,
      isHumanTurn: state.visual.isHumanTurn,
    });
    const allowWingRails = Boolean(
      isPortraitWingSync &&
        isHeroViewForWing &&
        !isTableCam &&
        !isShowdown &&
        !isMacroFeltCam &&
        !isCloseUpReactionCam &&
        state.activePopover === null,
    );
    const chatToggleForWing =
      uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]') ??
      uiRoot.querySelector<HTMLElement>('[data-testid="chat-toggle-btn"]');
    const chatRectWing = chatToggleForWing?.getBoundingClientRect();
    // [R7 rv04..rv08] Measure resolved North medallion bottom (`◇ Hector • $10,000 • FOLD` at Row-1 `y ≈ 60..84px`)
    // and ALWAYS start BOTH left & right wing rails strictly BELOW North (`>= max(96, northBottom + 8)`) — ZERO collision!
    let northResolvedBottomForWing = 0;
    for (const [anc, rect] of resolvedMedallionRects.entries()) {
      if (anc.dataset.seatCompass === 'north' && !anc.classList.contains('is-offscreen')) {
        northResolvedBottomForWing = Math.max(northResolvedBottomForWing, Math.ceil(rect.bottom));
      }
    }
    if (northResolvedBottomForWing <= 0) {
      const northAncDom = uiRoot.querySelector<HTMLElement>(
        '.seat-medallion-anchor[data-seat-compass="north"]:not(.is-offscreen)',
      );
      if (northAncDom) {
        const nr = northAncDom.getBoundingClientRect();
        if (nr.height > 1) {
          northResolvedBottomForWing = Math.ceil(nr.bottom);
        } else {
          const topStyle = Number.parseFloat(northAncDom.style.top || '');
          if (Number.isFinite(topStyle) && topStyle > 0) {
            northResolvedBottomForWing = Math.ceil(topStyle + 24);
          }
        }
      }
    }
    const banterElForWing =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"], .bc-banter')
        : null;
    const banterWingBottom =
      banterElForWing &&
      !banterElForWing.hidden &&
      banterElForWing.style.display !== 'none' &&
      banterElForWing.textContent?.trim()
        ? (() => {
            const br = banterElForWing.getBoundingClientRect();
            return br.width > 1 && br.height > 1 && br.top < vh * 0.35 ? Math.ceil(br.bottom) + 8 : 0;
          })()
        : 0;
    const tableCamElForWing =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-tablecam-btn"], .bc-tablecam-btn')
        : null;
    const tableCamRectWing =
      tableCamElForWing && !tableCamElForWing.hidden && tableCamElForWing.style.display !== 'none'
        ? (() => {
            const tr = tableCamElForWing.getBoundingClientRect();
            return tr.width > 4 && tr.height > 4 && tr.top < vh * 0.35 ? tr : null;
          })()
        : null;
    const rightTableCamFloor =
      tableCamRectWing && tableCamRectWing.right > vw * 0.55
        ? Math.ceil(tableCamRectWing.bottom) + 8
        : 0;
    const leftTableCamFloor =
      tableCamRectWing && tableCamRectWing.left < vw * 0.45
        ? Math.ceil(tableCamRectWing.bottom) + 8
        : 0;
    const wingBelowNorthFloor = Math.max(
      98,
      northResolvedBottomForWing > 0 ? northResolvedBottomForWing + 8 : 98,
      banterWingBottom,
    );
    const leftWingFloor = Math.max(
      wingBelowNorthFloor,
      leftTableCamFloor,
      chatRectWing && chatRectWing.width > 1 && chatRectWing.left < vw * 0.45
        ? Math.ceil(chatRectWing.bottom) + 8
        : 98,
    );
    const rightWingFloor = Math.max(wingBelowNorthFloor, rightTableCamFloor);
    const wingVisibleHeads: Array<{ left: number; top: number; right: number; bottom: number; compass: SeatCompass }> = [];
    for (const p of projections) {
      if (p.isOffscreenLeft || p.isOffscreenRight) continue;
      if (vw > 0 && (p.anchorX < 14 || p.anchorX > vw - 14)) continue;
      const sh = p.safeHeadRect ?? p.headBounds;
      const headPadX = p.compass === 'north' ? 14 : 4;
      wingVisibleHeads.push({
        left: sh.minX - headPadX,
        top: sh.minY - 6,
        right: sh.maxX + headPadX,
        bottom: sh.maxY + 4,
        compass: p.compass,
      });
    }
    wingRails.forEach((rail) => {
      const isLeftRail = rail.classList.contains('poker-wing-rail--left');
      let visibleChipCount = 0;
      rail.querySelectorAll<HTMLElement>('.poker-wing-chip').forEach((chip) => {
        const pid = chip.dataset.wingPlayerId ?? '';
        const anchor = pid
          ? uiRoot.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${pid}"]`)
          : null;
        const proj = pid ? projByPlayerId.get(pid) : undefined;
        // [BUG-S4-C4-06] Never show an off-screen wing arrow (`Sunny · $2,450 ►`) for the rival currently centered in `iso_actor_0deg`!
        const isIsoCenteredWing = Boolean(isIsoActor0DegNow && pid && pid === isoActiveRivalPid);
        const isOffscreenWing = Boolean(
          allowWingRails &&
            !isIsoCenteredWing &&
            (anchor
              ? anchor.classList.contains('is-offscreen')
              : projections.length > 0 && (!proj || proj.isOffscreenLeft || proj.isOffscreenRight)),
        );
        chip.hidden = !isOffscreenWing;
        chip.style.display = isOffscreenWing ? '' : 'none';
        if (isOffscreenWing) visibleChipCount += 1;
      });
      const showRail = allowWingRails && visibleChipCount > 0;
      rail.hidden = !showRail;
      rail.style.display = showRail ? '' : 'none';
      if (showRail) {
        const estRailH = Math.max(20, visibleChipCount * 22);
        const measuredRailW = Math.ceil(rail.getBoundingClientRect().width || 0);
        const estRailW = Math.min(Math.round(vw * 0.46), Math.max(152, measuredRailW));
        const railLeftX = isLeftRail ? 6 : Math.max(6, vw - 6 - estRailW);
        const sideHeadsOnRail = wingVisibleHeads.filter(
          (h) =>
            h.compass === (isLeftRail ? 'west' : 'east') &&
            h.right > railLeftX - 4 &&
            h.left < railLeftX + estRailW + 4,
        );
        const minSideHeadTop = sideHeadsOnRail.reduce((mn, h) => Math.min(mn, h.top), Infinity);
        const activeRightFloor = rightWingFloor;
        const hasUpperSideHeadCollisionRisk =
          !isLeftRail &&
          Number.isFinite(minSideHeadTop) &&
          minSideHeadTop < 165 &&
          activeRightFloor + estRailH > minSideHeadTop;
        const hasRightMedallionCollisionRisk =
          !isLeftRail &&
          medallionRects.some(
            (mr) =>
              mr.right > railLeftX - 4 &&
              mr.left < railLeftX + estRailW + 4 &&
              mr.bottom > activeRightFloor - 2 &&
              mr.top < activeRightFloor + estRailH + 2,
          );
        // [VS1-FINAL-01] Only allow lifting right wing rail above `activeRightFloor` when top-right `[◎]` Table-Cam
        // is NOT occupying `y = 54..98px`! Otherwise strictly obey `max(northBottom, tableCamBottom) + 8px`!
        const allowUpperRightSky =
          rightTableCamFloor === 0 &&
          (hasUpperSideHeadCollisionRisk || hasRightMedallionCollisionRisk);
        const minY = isLeftRail
          ? leftWingFloor
          : allowUpperRightSky
            ? 54
            : activeRightFloor;
        const maxY = Math.max(minY, Math.min(Math.round(vh * 0.30), 178) - estRailH);
        const aboveSideHeadY = Number.isFinite(minSideHeadTop)
          ? Math.max(minY, Math.floor(minSideHeadTop - estRailH - 4))
          : minY;
        const candidateYs = Array.from(
          new Set(
            allowUpperRightSky
              ? [
                  54,
                  58,
                  64,
                  72,
                  Math.max(54, Math.min(maxY, aboveSideHeadY)),
                  Math.max(54, Math.min(maxY, activeRightFloor)),
                  Math.max(54, Math.min(maxY, minY + 18)),
                  maxY,
                ]
              : [
                  minY,
                  Math.max(minY, Math.min(maxY, minY + 10)),
                  Math.max(minY, Math.min(maxY, minY + 22)),
                  maxY,
                  // [Lead rm_10 + 02b_TARGET] On tall modern phones (`vh >= 780`), if every upper right-wing candidate
                  // grazes North Cleo's right cheek/whiskers, drop cleanly to the 02b_TARGET felt edge (`56% vh`)!
                  ...(!isLeftRail && vh >= 780 ? [Math.round(vh * 0.56)] : []),
                ],
          ),
        );
        const topRightChromeBox = {
          left: Math.max(
            0,
            tableCamRectWing && tableCamRectWing.right > vw * 0.55
              ? Math.min(vw - 136, Math.floor(tableCamRectWing.left) - 4)
              : vw - 136,
          ),
          top: 0,
          right: vw,
          bottom: Math.max(52, rightTableCamFloor),
        };
        let pickedRailY = candidateYs[0];
        let bestRailScore = Infinity;
        for (const cy of candidateYs) {
          const rr = {
            left: railLeftX,
            top: cy,
            right: railLeftX + estRailW,
            bottom: cy + estRailH,
          };
          let headOv = 0;
          for (const h of wingVisibleHeads) {
            const ox = Math.max(0, Math.min(rr.right, h.right) - Math.max(rr.left, h.left));
            const oy = Math.max(0, Math.min(rr.bottom, h.bottom) - Math.max(rr.top, h.top));
            headOv += ox * oy;
          }
          let chromeOv = 0;
          if (!isLeftRail) {
            const ox = Math.max(0, Math.min(rr.right, topRightChromeBox.right) - Math.max(rr.left, topRightChromeBox.left));
            const oy = Math.max(0, Math.min(rr.bottom, topRightChromeBox.bottom) - Math.max(rr.top, topRightChromeBox.top));
            chromeOv += ox * oy;
          }
          let medOv = 0;
          for (const mr of medallionRects) {
            const ox = Math.max(0, Math.min(rr.right, mr.right + 2) - Math.max(rr.left, mr.left - 2));
            const oy = Math.max(0, Math.min(rr.bottom, mr.bottom + 2) - Math.max(rr.top, mr.top - 2));
            medOv += ox * oy;
          }
          const score = headOv * 1000 + chromeOv * 500 + medOv * 2000;
          if (score === 0) {
            pickedRailY = cy;
            bestRailScore = 0;
            break;
          }
          if (score < bestRailScore) {
            bestRailScore = score;
            pickedRailY = cy;
          }
        }
        rail.style.top = `${Math.max(minY, pickedRailY)}px`;
      }
    });
  }

  // 4. Dynamic `minHandY` Clearance for `.table-above-hand-stack`, `.bc-tablecam-btn` & `.bc-banter`
  //    Guarantees 0px overlap against foreground player hand cards & center trick cards in Portrait, Landscape, Overhead & Desktop!
  if (vw > 0 && vh > 0) {
    const isPortraitScreen = vw < 760 && vh >= 540;
    const isLandscapeScreen = vh < 540 && vw > vh;

    // 4a. Keep `.table-above-hand-stack` strictly clear of foreground hand cards & center trick cards
    //     - Landscape: CSS docks in bottom-center floor strip (has-north=1) or top-center sky strip (3P)
    //     - Desktop (>= 960x540): ALWAYS docked in open bottom floor corridor (bottom: 14px) with dynamic right clearance for CTA / tactical chip / Show Bug!
    const aboveStack = uiRoot.querySelector<HTMLElement>('.table-above-hand-stack');
    if (aboveStack) {
      aboveStack.style.bottom = '';
      aboveStack.style.right = '';
      aboveStack.style.left = '';
      aboveStack.style.width = '';
      aboveStack.style.maxWidth = '';
      aboveStack.style.transform = '';
      aboveStack.style.alignItems = '';
      if (isDesktopScreen && !isTableCam && !isShowdown) {
        let rightUsedPx = 18;
        let leftUsedPx = 18;
        const considerBottomObstacle = (el: HTMLElement | null) => {
          if (!el || el.hidden) return;
          const r = el.getBoundingClientRect();
          if (r.width <= 1 || r.height <= 1 || r.bottom < vh - 96) return;
          const centerX = (r.left + r.right) * 0.5;
          if (centerX < vw * 0.5) {
            leftUsedPx = Math.max(leftUsedPx, Math.ceil(r.right) + 12);
          } else {
            rightUsedPx = Math.max(rightUsedPx, Math.ceil(vw - r.left) + 12);
          }
        };
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tools'));
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]'));
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]'));
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tactical'));
        considerBottomObstacle(gameBugEl);
        const clampedLeft = Math.min(Math.round(vw * 0.44), leftUsedPx);
        const clampedRight = Math.min(Math.round(vw * 0.44), rightUsedPx);
        const availW = Math.max(160, vw - clampedLeft - clampedRight);
        aboveStack.style.top = 'auto';
        aboveStack.style.bottom = '14px';
        aboveStack.style.left = `${clampedLeft}px`;
        aboveStack.style.right = `${clampedRight}px`;
        aboveStack.style.width = 'auto';
        aboveStack.style.maxWidth = `${availW}px`;
        aboveStack.style.transform = 'none';
        aboveStack.style.alignItems = 'center';
      } else if (isLandscapeScreen && !isTableCam && !isShowdown) {
        // Mobile Landscape 844x390: keep bottom-center whisper strictly clear of bottom-left `You` ledger
        // AND bottom-right `Pass 0/3` / CTA button, and compact Crazy Eights suit text so it NEVER clips at y=365px!
        const whisperPillLand = aboveStack.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
        if (whisperPillLand && whisperPillLand.textContent) {
          if (state.visual.gameId === 'crazy_eights') {
            const compactC8 = whisperPillLand.textContent.replace(
              /\s*[—–-]\s*Matches active\s+[A-Za-z]+\s*\(([♠♥♦♣])\)/i,
              ' • Matches $1',
            );
            if (compactC8 !== whisperPillLand.textContent) {
              whisperPillLand.textContent = compactC8;
            }
          } else if (state.visual.gameId === 'go_fish') {
            // [Audio Live Catch live_gofish_l915] Keep Landscape Go Fish Pond prompt a sleek 1-line bar so it never wraps 2 lines onto Hero's hand!
            const compactGf = whisperPillLand.textContent.replace(
              /Go Fish!\s*Tap the center Pond to draw your card first!?/i,
              'Go Fish! Tap Pond to draw',
            );
            if (compactGf !== whisperPillLand.textContent) {
              whisperPillLand.textContent = compactGf;
            }
          }
        }
        const youElLand = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
        const ctaElLand = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
        const utilElLand = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
        let leftClear = 18;
        let rightClear = 18;
        if (youElLand && !youElLand.hidden) {
          const yr = youElLand.getBoundingClientRect();
          let maxRight = yr.right;
          for (const child of Array.from(youElLand.children)) {
            const cr = (child as HTMLElement).getBoundingClientRect();
            if (cr.width > 1) maxRight = Math.max(maxRight, cr.right);
          }
          if (yr.width > 1 && yr.bottom > vh - 64 && maxRight < vw * 0.62) {
            leftClear = Math.max(leftClear, Math.ceil(maxRight) + 12);
          }
        }
        const tacElLand = uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tactical');
        for (const rightEl of [ctaElLand, utilElLand, tacElLand]) {
          if (!rightEl || rightEl.hidden || rightEl.classList.contains('is-idle-hidden')) continue;
          const cr = rightEl.getBoundingClientRect();
          if (cr.width > 1 && cr.bottom > vh - 64 && cr.left > vw * 0.52) {
            rightClear = Math.max(rightClear, Math.ceil(vw - cr.left) + 12);
          }
        }
        const availLandW = vw - leftClear - rightClear;
        if (availLandW >= 160) {
          aboveStack.style.left = `${leftClear}px`;
          aboveStack.style.right = `${rightClear}px`;
          aboveStack.style.width = 'auto';
          aboveStack.style.maxWidth = `${availLandW}px`;
          aboveStack.style.transform = 'none';
          aboveStack.style.alignItems = 'center';
        }
        // [l844_05, BUG-Q12-01, BUG-P2-CLIP-18 & Audio live_gofish_l915] Mobile Landscape (`844×390`, `915×412`, `998×448`):
        // When Hero's hand reaches the bottom edge (`maxHandBotLand > vh - 36`) in Crazy Eights, Gin Rummy, Go Fish, Hearts, or Old Maid,
        // park `.table-above-hand-stack` strictly clear of Hero's hand cards (open felt valley above hand, or top-center sky if Pond fills center)!
        if (
          state.visual.gameId === 'crazy_eights' ||
          state.visual.gameId === 'gin_rummy' ||
          state.visual.gameId === 'go_fish' ||
          state.visual.gameId === 'hearts' ||
          state.visual.gameId === 'old_maid'
        ) {
          const maxHandBotLand = validHandRects.reduce((mx, r) => Math.max(mx, r.bottom), 0);
          const minHandTopLand = validHandRects.reduce((mn, r) => Math.min(mn, r.top), vh);
          let maxFeltBotLand = 0;
          for (const tb of state.tableStackBounds ?? []) {
            if (Number.isFinite(tb.maxY) && tb.maxY > tb.minY + 6 && tb.minY < minHandTopLand - 4) {
              maxFeltBotLand = Math.max(maxFeltBotLand, tb.maxY);
            }
          }
          const stHLand = Math.max(24, Math.ceil(aboveStack.getBoundingClientRect().height || 26));
          if (maxHandBotLand > vh - 36) {
            if (maxFeltBotLand > 0 && minHandTopLand - maxFeltBotLand >= stHLand + 4) {
              const valleyTop = maxFeltBotLand + 2;
              const valleyBot = minHandTopLand - 2;
              const midTop = Math.round((valleyTop + valleyBot - stHLand) * 0.5);
              aboveStack.style.top = 'auto';
              aboveStack.style.bottom = `${Math.max(10, Math.round(vh - (midTop + stHLand)))}px`;
            } else if (
              state.visual.gameId === 'go_fish' &&
              minHandTopLand >= Math.round(vh * 0.54) &&
              minHandTopLand < vh - 28
            ) {
              // [Audio live_gofish_l915 + q5_04_l915] Lift Go Fish Landscape prompt strictly ABOVE settled Hero cards
              // (requiring `minHandTopLand >= 54% vh` so mid-deal flying cards NEVER drag prompt onto Gus's forehead!)
              const aboveHandTop = Math.max(Math.round(vh * 0.50), Math.round(minHandTopLand - stHLand - 6));
              aboveStack.style.top = `${aboveHandTop}px`;
              aboveStack.style.bottom = 'auto';
            } else if (state.visual.gameId === 'crazy_eights') {
              aboveStack.style.top = 'auto';
              aboveStack.style.bottom = '6px';
            }
          } else if (state.visual.gameId === 'crazy_eights') {
            aboveStack.style.top = 'auto';
            aboveStack.style.bottom = '6px';
          }
        }
      } else if (!isLandscapeScreen && !isDesktopScreen && !isTableCam && !isShowdown) {
        // Center Portrait prompt strictly within viewport bounds [12px, vw - 12px] (`<= 366px` on 390px!) without CSS 50vw shrink-to-fit clamp!
        const portraitPromptMaxW = Math.min(366, Math.max(240, vw - 24));
        const portraitPromptW =
          state.visual.gameId === 'classic_war'
            ? portraitPromptMaxW
            : Math.min(366, Math.max(240, vw - 24));
        aboveStack.style.left = '50%';
        aboveStack.style.right = 'auto';
        aboveStack.style.width = `${portraitPromptW}px`;
        aboveStack.style.maxWidth = 'calc(100vw - 24px)';
        aboveStack.style.transform = 'translateX(-50%)';
        aboveStack.style.alignItems = 'center';
        // [BUG-016] Guarantee Classic War spoils/final-round whispers & any wide-glyph strings wrap cleanly inside `<= 366px` (0px right-edge clip!)
        const whisperPill = aboveStack.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
        if (whisperPill) {
          whisperPill.style.maxWidth = `${portraitPromptMaxW}px`;
          whisperPill.style.boxSizing = 'border-box';
          if (state.visual.gameId === 'classic_war') {
            whisperPill.classList.remove('is-compact-prompt');
            whisperPill.style.whiteSpace = 'normal';
            whisperPill.style.overflowWrap = 'anywhere';
          } else if (whisperPill.dataset.compactCandidate === '1') {
            whisperPill.classList.add('is-compact-prompt');
            if (whisperPill.clientWidth > 1 && whisperPill.scrollWidth > whisperPill.clientWidth + 1) {
              whisperPill.classList.remove('is-compact-prompt');
              whisperPill.style.whiteSpace = 'normal';
            }
          }
        }
        if (validHandRects.length > 0 && minHandY < vh) {
          // Portrait prompt clearance:
          // Clear BOTH foreground hand cards (including 11-card Gin 2-tier hands & Hearts 1-row Trick 4),
          // felt Stock/Discard/trick cards, AND North's locked editorial nameplate (>= 8px gap)!
          const stRect = aboveStack.getBoundingClientRect();
          const whisperLen = whisperPill?.textContent?.trim().length ?? 0;
          const stackHeight = stRect.height > 1 ? Math.ceil(stRect.height) : whisperLen > 38 ? 42 : 28;
          const isOldMaidSingleTierWithPairs =
            state.visual.gameId === 'old_maid' &&
            state.visual.humanHand.length < 8 &&
            (state.visual.tableTracker?.seatGroups?.some((g) => g.isHuman && g.sets.length > 0) ?? false);
          const isTacticalWarHand =
            state.visual.gameId === 'classic_war' && !Boolean(state.visual.humanHand[0]?.faceDown);
          const isShortHeartsHand =
            state.visual.gameId === 'hearts' &&
            state.visual.humanHand.length > 0 &&
            state.visual.humanHand.length <= 5;
          const handRowsPresent = new Set(
            (state.handCardBounds ?? [])
              .filter(
                (b) => Number.isFinite(b.minY) && Number.isFinite(b.maxY) && b.maxY > b.minY + 10,
              )
              .map((b) => b.row ?? 0),
          );
          const hasTwoHandRows =
            handRowsPresent.size >= 2 ||
            handRowsPresent.has(1) ||
            (state.visual.gameId === 'hearts' &&
              !state.visual.completedTrickHold &&
              state.visual.humanHand.length >= 11);
          // [BUG-RM4-08 + q4_14_p448] Only reserve synthetic 30.5% two-tier height when Hero's hand ACTUALLY spans 2 rows
          // (`hasTwoHandRows`) or before hand bounds project — modern 412×870 / 448×998 phones render 10-card Gin in 1 row!
          const isDenseTwoTierHand =
            (hasTwoHandRows || (validHandRects.length === 0 && state.visual.humanHand.length >= 8)) &&
            state.visual.gameId !== 'classic_war';
          const stagedPopExtraPx =
            state.stagedCard && state.visual.gameId === 'go_fish' ? 30 : 0;
          const handGapPx =
            (isOldMaidSingleTierWithPairs
              ? 36
              : isTacticalWarHand
                ? 10
                : isShortHeartsHand
                  ? 20
                  : hasTwoHandRows
                    ? 16
                    : state.visual.gameId === 'crazy_eights'
                      ? 14
                      : 12) + stagedPopExtraPx;

          // Resolve placed visible rival medallions (North AND active West/East in 3P Go Fish!) + their held card fans
          // so prompts (`Ask Gus for 7s`, `Follow ♦`, `Tap a card to discard`) NEVER collide with `◆ ASK ▸ Gus`,
          // `◆ Hank • 0 pts`, `◆ Cleo`, OR any visible rival's held card fan!
          let northMedBottom = Math.max(84, safeInsets.corniceBottom + 32);
          uiRoot.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
            if (anc.classList.contains('is-offscreen') || anc.classList.contains('is-macro-hidden')) {
              return;
            }
            const plate = anc.querySelector<HTMLElement>('.seat-medallion__plate') ?? anc;
            const nr = plate.getBoundingClientRect();
            const parsedTop = Number.parseFloat(anc.style.top || '');
            const measuredBottom =
              nr.height > 1 && nr.bottom > 1
                ? Math.ceil(nr.bottom)
                : Number.isFinite(parsedTop)
                  ? Math.ceil(parsedTop + 26)
                  : 0;
            if (measuredBottom > 0 && measuredBottom < vh * 0.62) {
              northMedBottom = Math.max(northMedBottom, measuredBottom);
            }
          });
          for (const sp of state.seatProjections ?? []) {
            if (sp.isOffscreenLeft || sp.isOffscreenRight) continue;
            if (sp.heldFanRect && sp.heldFanRect.maxY > 0 && sp.heldFanRect.maxY < vh * 0.56) {
              northMedBottom = Math.max(northMedBottom, Math.ceil(sp.heldFanRect.maxY) + 4);
            }
            // [Auditor BUG-S3-C5-19] NEVER allow Portrait Crazy Eights felt prompts to climb onto
            // North rival's head/crest (`Camille` crest at 26..30%) once banter clears!
            if (sp.compass === 'north' && state.visual.gameId === 'crazy_eights') {
              const nhb = sp.safeHeadRect ?? sp.headBounds;
              if (nhb && nhb.maxY > 0 && nhb.maxY < vh * 0.56) {
                northMedBottom = Math.max(northMedBottom, Math.ceil(nhb.maxY) + 12);
              }
            }
          }

          // Collect center felt card boxes (Stock / Discard / Trick cards) so prompt NEVER stamps over cards!
          type PromptBox = { left: number; top: number; right: number; bottom: number };
          const feltCardBoxes: PromptBox[] = [];
          const pLeft = Math.round((vw - Math.min(340, Math.max(240, vw - 24))) * 0.5);
          const pRight = vw - pLeft;
          let hasRealTableStackBounds = false;
          for (const tb of state.tableStackBounds ?? []) {
            if (!Number.isFinite(tb.minX) || tb.maxX <= tb.minX + 6) continue;
            // In Old Maid, include ALL cleared face-up pair stacks intersecting the horizontal prompt lane
            // (`[pLeft - 4, pRight + 4]`) so `"Pair twins (or Lay N Pairs) first"` NEVER overlaps cleared pair ranks!
            if (
              state.visual.gameId === 'old_maid' &&
              (tb.maxX < pLeft - 4 || tb.minX > pRight + 4)
            ) {
              continue;
            }
            if (tb.minY < minHandY - 6 && tb.maxY > vh * 0.28) {
              hasRealTableStackBounds = true;
              const feltPadBottom = state.visual.gameId === 'gin_rummy' ? 2 : 6;
              feltCardBoxes.push({
                left: tb.minX - 6,
                top: tb.minY - 6,
                right: tb.maxX + 6,
                bottom: tb.maxY + feltPadBottom,
              });
            }
          }
          // Only synthesize approximate `cardHalfH` boxes from `projectedTargets` when real `tableStackBounds`
          // are absent (or for center cards not tracked in `tableStackBounds`), preventing bloated Pond/Discard
          // proxy boxes from shoving Gin Rummy's `"Tap a card to discard"` up into Cleo's red card fan!
          const cardHalfW = Math.round(vw * 0.122);
          const cardHalfH = Math.round(vh * 0.068);
          for (const pt of state.projectedTargets ?? []) {
            if (pt.kind !== 'pond' && pt.kind !== 'center_card' && pt.kind !== 'table_stack') {
              continue;
            }
            if (hasRealTableStackBounds && (pt.kind === 'pond' || pt.kind === 'table_stack')) {
              continue;
            }
            if (hasRealTableStackBounds && state.visual.gameId === 'gin_rummy') {
              continue;
            }
            if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
            if (pt.y < vh * 0.30 || pt.y > minHandY + 12) continue;
            feltCardBoxes.push({
              left: pt.x - cardHalfW,
              top: pt.y - cardHalfH,
              right: pt.x + cardHalfW,
              bottom: pt.y + cardHalfH,
            });
          }
          const isOldMaidPairFirstPrompt = Boolean(
            state.visual.gameId === 'old_maid' &&
              ((state.visual.holdableOldMaidPairCount ?? 0) > 0 ||
                /pair\s+twins|lay\s+\d*\s*pair/i.test(whisperPill?.textContent ?? '')),
          );
          const isOldMaidPluckPrompt = Boolean(
            state.visual.gameId === 'old_maid' &&
              !isOldMaidPairFirstPrompt &&
              /pluck|draw|pick/i.test(whisperPill?.textContent ?? ''),
          );
          if (state.cameraMode !== 'topdown') {
            if (isOldMaidPluckPrompt) {
              // [Auditor BUG-S3-M8-02B] Guard North rival's held pluckable card fan (`~44%..64% vh` on Portrait)
              // so `"Pluck 1 card from Gus's fan"` ALWAYS sits cleanly on open lower felt strictly BELOW the fan
              // and strictly ABOVE Hero's hand!
              feltCardBoxes.push({
                left: Math.round(vw * 0.10),
                top: Math.round(vh * 0.44),
                right: Math.round(vw * 0.90),
                bottom: Math.round(vh * 0.65),
              });
            }
            if (
              feltCardBoxes.length === 0 &&
              state.visual.gameId === 'hearts' &&
              state.visual.centerCards.length > 0
            ) {
              // True Portrait Pullman Hero-camera Hearts trick diamond envelope (~56%-72% vh):
              // Keeps `Follow ♣ • Gus led 2♣ · J♣ high` cleanly in the open upper-felt Corridor B
              // (~50-54% vh) strictly ABOVE `2♣`/`J♣` and strictly BELOW `◆ Gus`!
              feltCardBoxes.push({
                left: Math.round(vw * 0.14),
                top: Math.round(vh * 0.56),
                right: Math.round(vw * 0.86),
                bottom: Math.round(vh * 0.72),
              });
            } else if (
              state.visual.gameId === 'go_fish' &&
              state.visual.pond.visible &&
              state.visual.pond.count > 0
            ) {
              // [v2_06_390_kitchen_gofish] Guard the true splayed red Go Fish Pond (~56.8%..68.0% vh = 479..574px on 390x844)
              // so unstaged prompts sit cleanly in the open green valley below the Pond (`y ≈ 576..610px`) or strictly above it!
              feltCardBoxes.push({
                left: Math.round(vw * 0.14),
                top: Math.round(vh * 0.568),
                right: Math.round(vw * 0.86),
                bottom: Math.round(vh * 0.68),
              });
            } else if (
              feltCardBoxes.length === 0 &&
              isOldMaidPairFirstPrompt &&
              (state.visual.tableStacks.length > 0 ||
                (state.visual.tableTracker?.seatGroups?.some((g) => g.sets.length > 0) ?? false))
            ) {
              // [BUG-VS2-08] Guard cleared face-up Old Maid pair ranks on the mid-upper felt (~36%..62% vh on Portrait 390x844 / 448x998)
              // so `"Pair twins (or Lay N Pairs) first"` ALWAYS offsets strictly below cleared pair ranks!
              feltCardBoxes.push({
                left: Math.round(vw * 0.10),
                top: Math.round(vh * 0.36),
                right: Math.round(vw * 0.90),
                bottom: Math.round(vh * 0.62),
              });
            } else if (
              feltCardBoxes.length === 0 &&
              state.visual.gameId === 'crazy_eights' &&
              (state.visual.pond.visible || state.visual.centerCards.length > 0)
            ) {
              // [s6_02_crazy8s_suit_medallion_p448 + P24] When Rocco/North sits high (`northMedBottom <= 56% vh` AND
              // raw `heldFanRect.maxY <= 56% vh`), lift Stock/Discard guard to `59.4% vh` so enlarged Stage 6 prompt clears `J♠`;
              // otherwise preserve `61.8% vh` for tall-fan seats (`P24`: `heldFanRect.maxY = 575`).
              const c8MaxHeldFanY = Math.max(0, ...(state.seatProjections ?? []).map((p) => p.heldFanRect?.maxY ?? 0));
              const c8FallbackTopRatio =
                northMedBottom <= Math.round(vh * 0.56) && c8MaxHeldFanY <= Math.round(vh * 0.56) ? 0.594 : 0.618;
              feltCardBoxes.push({
                left: Math.round(vw * 0.16),
                top: Math.round(vh * c8FallbackTopRatio),
                right: Math.round(vw * 0.84),
                bottom: Math.round(vh * 0.715),
              });
            } else if (
              feltCardBoxes.length === 0 &&
              state.visual.gameId === 'gin_rummy' &&
              (state.visual.pond.visible || state.visual.centerCards.length > 0)
            ) {
              feltCardBoxes.push({
                left: Math.round(vw * 0.16),
                top: Math.round(vh * 0.50),
                right: Math.round(vw * 0.84),
                bottom: Math.round(vh * 0.65),
              });
            } else if (
              state.visual.gameId === 'classic_war' &&
              validHandRects.length > 0
            ) {
              // [BUG-Q16-02 & BUG-Q20-02] Guard War Tactical 3-Card Hand's left green `DRAW 23` puck (~58%..69.5% vh)
              // strictly ABOVE the wide-open lower wood corridor (`~70%..76% vh` between DRAW puck and Hero's 3 cards)
              // so `"Pick a reserve card to duel"` NEVER jumps up onto Gus's hooves AND never crosses the green puck!
              feltCardBoxes.push({
                left: 4,
                top: Math.round(vh * 0.56),
                right: Math.round(vw * 0.56),
                bottom: Math.round(vh * 0.695),
              });
            }
          }

          // [Auditor BUG-S3-M8-04 P0 Fix] Guard live Broadcast PiP (`[data-testid="bc-pip-cam"]`) and Dual Monitors
          // (`[data-testid="bc-dual-monitors"]`) so Crazy 8s / Gin / Old Maid / War prompts NEVER slice across a PiP bezel!
          let pipAvoidFloorY = 0;
          if (typeof document !== 'undefined') {
            for (const sel of [
              '[data-testid="bc-pip-cam"]',
              '.bc-dual-monitor',
              '[data-testid="bc-action-statement"]',
              '[data-testid="bc-split-screen-seam"]',
            ]) {
              const nodes = document.querySelectorAll<HTMLElement>(sel);
              for (const el of nodes) {
                if (!el || el.hidden) continue;
                const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
                if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) continue;
                const br = el.getBoundingClientRect();
                if (br.width > 24 && br.height > 24 && br.top < vh * 0.56 && br.bottom < vh * 0.65) {
                  pipAvoidFloorY = Math.max(pipAvoidFloorY, Math.ceil(br.bottom) + 14);
                }
              }
            }
          }
          const liveLedgerForFloor = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
          const ledgerFloorPx = (() => {
            if (
              !liveLedgerForFloor ||
              liveLedgerForFloor.classList.contains('is-staged-yielded')
            ) {
              return 0;
            }
            const lr = liveLedgerForFloor.getBoundingClientRect();
            // Even if embedded-left, guard any ledger pill that visibly projects above the bottom 56px rail
            // (e.g. Classic War Burn 1/3 `c3_07_war_diag_p448.png`) with >= 14px vertical clearance!
            if (lr.height > 8 && lr.top > vh * 0.5 && lr.top < vh - 50 - safeInsets.bottom) {
              return Math.ceil(vh - lr.top) + 14;
            }
            return 0;
          })();
          const safeBottomFloorPx = Math.max(72, 76 + safeInsets.bottom, ledgerFloorPx);
          const minTopAllowed = Math.max(84, Math.round(vh * 0.24), northMedBottom + 6, pipAvoidFloorY);
          const maxBottomPx = Math.max(safeBottomFloorPx, Math.round(vh - minTopAllowed - stackHeight));
          const isRejectionWhisperNow = Boolean(whisperPill?.classList.contains('is-rejection'));
          const twoTierMinBottomPx = isDenseTwoTierHand && !isRejectionWhisperNow ? Math.round(vh * 0.305) : safeBottomFloorPx;
          const handLimitTop =
            isOldMaidPairFirstPrompt || (state.visual.gameId === 'gin_rummy' && minHandY > 0)
              ? minHandY - 8
              : Math.min(minHandY - handGapPx, vh - twoTierMinBottomPx);

          aboveStack.classList.remove('is-rail-docked-right', 'is-rail-docked-left');
          let lockedInC8UpperCorridor = false;
          let ginDockedOnBottomRail = false;
          let finalBottomPx: number;
          if (isTacticalWarHand && minHandY > 0) {
            // [BUG-Q20-02] Anchor War Tactical 3-Card `"Pick a reserve card to duel"` cleanly inside the wide-open
            // lower wood band strictly BELOW the green `DRAW 23` puck (`~69.5% vh`) and strictly ABOVE Hero's 3 cards
            // (`minHandY - 8`), NEVER letting Corridor B shove it up onto Gus's hooves & red cards!
            const puckFloorY = Math.round(vh * 0.704);
            const warHandCeilTop = Math.floor(minHandY - stackHeight - 8);
            const targetWarTop =
              warHandCeilTop >= puckFloorY
                ? Math.round((puckFloorY + warHandCeilTop) * 0.5)
                : Math.max(minTopAllowed, warHandCeilTop);
            finalBottomPx = Math.max(
              safeBottomFloorPx,
              Math.min(maxBottomPx, Math.round(vh - (targetWarTop + stackHeight))),
            );
          } else if (isOldMaidPluckPrompt && minHandY > 0) {
            // [Auditor BUG-S3-M8-02B] Anchor `"Pluck 1 card from Gus's fan"` cleanly in the open emerald felt valley
            // strictly BELOW Gus's pluckable card fan (`>= 65% vh`) & cleared pairs, and strictly ABOVE Hero's hand!
            const fanFloorY = Math.max(
              Math.round(vh * 0.65),
              feltCardBoxes.length > 0 ? Math.max(...feltCardBoxes.map((b) => b.bottom)) + 10 : 0,
            );
            const handCeilTop = Math.floor(minHandY - stackHeight - 10);
            const targetPluckTop =
              handCeilTop >= fanFloorY
                ? Math.round((fanFloorY + handCeilTop) * 0.5)
                : Math.max(minTopAllowed, Math.min(handCeilTop, fanFloorY));
            finalBottomPx = Math.max(
              safeBottomFloorPx,
              Math.min(maxBottomPx, Math.round(vh - (targetPluckTop + stackHeight))),
            );
          } else if (isOldMaidPairFirstPrompt && minHandY > 0) {
            // [VS1-FINAL-02, Test 21 & Graphics #2 c5_05_camille_aquarium_p448]
            // Anchor Old Maid `"Lay N matching pairs first"` cleanly strictly BELOW laid-down face-up pairs
            // when room exists, OR cleanly in the open green felt valley strictly ABOVE laid-down pairs
            // (`minPairTop - stackHeight - 8 >= minTopAllowed`) so ZERO pair ranks/suits are ever overlapped!
            const maxPairBottom =
              feltCardBoxes.length > 0 ? Math.max(...feltCardBoxes.map((b) => b.bottom)) : 0;
            const minPairTop =
              feltCardBoxes.length > 0 ? Math.min(...feltCardBoxes.map((b) => b.top)) : vh;
            const belowPairsTop = maxPairBottom + 6;
            const abovePairsTop = minPairTop - stackHeight - 8;
            // [16_oldmaid_p448.png Forehead Fix] Check North rival head bounds so `Lay N matching pairs first`
            // NEVER lands across Camille's/rival's forehead or eyes! When lower felt is full (2-row hand + pairs),
            // park cleanly in the open upper-sky margin right below the top cornice strictly ABOVE rival nameplate/crest!
            const northOmProj = (state.seatProjections ?? []).find(
              (s) => s.compass === 'north' && !s.isOffscreenLeft && !s.isOffscreenRight,
            );
            const northOmHead = northOmProj?.safeHeadRect ?? northOmProj?.headBounds ?? null;
            const hitsNorthOmFace = (candTop: number): boolean => {
              if (!northOmHead || northOmHead.maxY <= northOmHead.minY) return false;
              return candTop < northOmHead.maxY + 6 && candTop + stackHeight > northOmHead.minY - 8;
            };
            const upperSkySafeTop = Math.max(
              safeInsets.corniceBottom + 10,
              pipAvoidFloorY > 0 ? pipAvoidFloorY : safeInsets.corniceBottom + 10,
            );
            const northMedTopNow = (() => {
              const nm = uiRoot.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]');
              if (!nm || nm.classList.contains('is-hidden')) return vh;
              const nr = nm.getBoundingClientRect();
              return nr.height > 4 ? nr.top : vh;
            })();
            const upperSkyClearOfHead =
              !hitsNorthOmFace(upperSkySafeTop) &&
              (northMedTopNow >= upperSkySafeTop + stackHeight + 6 || upperSkySafeTop + stackHeight <= (northOmHead?.minY ?? vh) - 10);

            let chosenPairTop: number;
            if (maxPairBottom > 0 && belowPairsTop + stackHeight <= minHandY - 6 && !hitsNorthOmFace(belowPairsTop)) {
              chosenPairTop = Math.max(
                minTopAllowed,
                Math.round((belowPairsTop + (minHandY - 6 - stackHeight)) * 0.5),
              );
            } else if (maxPairBottom > 0 && minHandY - maxPairBottom >= 26 && !hitsNorthOmFace(maxPairBottom + 2)) {
              // Tight Portrait band (Test 21 `390x844`): tuck cleanly directly below laid pairs (`0px` overlap on pairs!)
              chosenPairTop = Math.max(minTopAllowed, maxPairBottom + 2);
            } else if (minPairTop < vh && abovePairsTop >= minTopAllowed && !hitsNorthOmFace(abovePairsTop)) {
              chosenPairTop = abovePairsTop;
            } else if (upperSkyClearOfHead) {
              // Wide-open upper sky corridor right below top cornice, strictly above North rival's nameplate & crest!
              chosenPairTop = upperSkySafeTop;
            } else {
              chosenPairTop = Math.max(minTopAllowed, Math.round(minHandY - stackHeight - 6));
            }
            const clampedTop = Math.min(minHandY - stackHeight - 6, chosenPairTop);
            const omMaxBottomPx = upperSkyClearOfHead
              ? Math.max(maxBottomPx, Math.round(vh - upperSkySafeTop - stackHeight))
              : maxBottomPx;
            finalBottomPx = Math.max(
              safeBottomFloorPx,
              Math.min(omMaxBottomPx, Math.round(vh - clampedTop - stackHeight)),
            );
          } else if (feltCardBoxes.length > 0) {
            const minFeltTop = Math.min(...feltCardBoxes.map((b) => b.top));
            const maxFeltBottom = Math.max(...feltCardBoxes.map((b) => b.bottom));
            const preferredFeltGap = 14;
            const tightFeltGap = 6;
            // In Gin Rummy, Go Fish & Crazy Eights Portrait Corridor B, sit snugly directly above Stock/Discard/Pond (~6px gap)
            // so Gin clears Cleo's fan, Go Fish clears Gus's hooves, AND Crazy Eights clears both Jinx's cards AND the `3♠` discard pile!
            const c8MaxHeldFanGapY =
              state.visual.gameId === 'crazy_eights'
                ? Math.max(0, ...(state.seatProjections ?? []).map((p) => p.heldFanRect?.maxY ?? 0))
                : 0;
            const corrBGap =
              state.visual.gameId === 'crazy_eights'
                ? northMedBottom <= Math.round(vh * 0.56) && c8MaxHeldFanGapY <= Math.round(vh * 0.56)
                  ? 8
                  : 4
                : state.visual.gameId === 'gin_rummy' || state.visual.gameId === 'go_fish'
                  ? 6
                  : preferredFeltGap;
            // Corridor A (preferred >= +14px clear below Stock/Discard/trick cards AND >= +14..16px above foreground hand)
            const corrA14Top = Math.max(minTopAllowed, maxFeltBottom + preferredFeltGap);
            const corrABottom = handLimitTop;
            // Corridor B (clear above Stock/Discard/trick cards AND below North nameplate / Cleo's fan)
            const corrBTop = minTopAllowed;
            const corrB14Bottom = Math.min(minFeltTop - corrBGap, handLimitTop);
            // Secondary tight corridors (6px felt clearance) when viewport cannot fit full 14px on both sides
            const corrA6Top = Math.max(minTopAllowed, maxFeltBottom + tightFeltGap);
            const corrB6Bottom = Math.min(minFeltTop - tightFeltGap, handLimitTop);
            let chosenTop: number;
            const centerOverlappingHand = validHandRects.filter(
              (hr) => hr.right > pLeft - 6 && hr.left < pRight + 6,
            );
            const centerHandMinY =
              centerOverlappingHand.length > 0
                ? Math.min(...centerOverlappingHand.map((hr) => hr.top))
                : minHandY;
            if (
              state.visual.gameId === 'gin_rummy' &&
              centerHandMinY > 0 &&
              maxFeltBottom > 0 &&
              centerHandMinY - maxFeltBottom >= stackHeight + 4
            ) {
              // [Lead 10_gin2p_p448 & Auditor BUG-S4-C3-03 & BUG-S4-C4-03] Anchor Portrait Gin Rummy prompts
              // strictly BELOW Stock/Discard and strictly ABOVE horizontally-overlapping Hero hand cards
              // (ignoring lifted far-left melds like `A♣ 2♣ 3♣` that don't overlap the center prompt)!
              const ginValleyTop = maxFeltBottom + 4;
              const ginValleyBot = centerHandMinY - 4;
              chosenTop = Math.round((ginValleyTop + ginValleyBot - stackHeight) * 0.5);
            } else if (
              state.visual.gameId === 'crazy_eights' &&
              (() => {
                const c8MonitorsEl =
                  typeof document !== 'undefined'
                    ? document.querySelector<HTMLElement>('[data-testid="bc-dual-monitors"], .bc-dual-monitors')
                    : null;
                const c8MonRect =
                  c8MonitorsEl && !c8MonitorsEl.hidden && c8MonitorsEl.style.display !== 'none'
                    ? c8MonitorsEl.getBoundingClientRect()
                    : null;
                return Boolean(c8MonRect && c8MonRect.height > 20);
              })()
            ) {
              // [BUG-S4-C4-02] 3P/4P Portrait Crazy Eights under 2-Up/3-Up Studio Monitors (`09_crazy8s4p_p448.png`):
              // Measure BOTH the Studio Monitor strip AND any `.bc-tv-stat-card` (`● C8TV`) right below it,
              // then pin `"PLAY CLUBS (♣), J, OR WILD 8"` strictly inside the open upper emerald felt band
              // BELOW `● C8TV` (`~38% vh`) and ABOVE Stock & Discard (`~43.5% vh`) — 0px overlap on Stock/`J♣`!
              let c8TopFloor = Math.round(vh * 0.34);
              for (const sel of [
                '[data-testid="bc-dual-monitors"]',
                '.bc-dual-monitors',
                '.bc-tv-stat-card',
                '[data-testid="bc-tv-stat-card"]',
                '.bc-stat-pill',
                '.bc-matchup-bumper',
              ]) {
                const els = document.querySelectorAll<HTMLElement>(sel);
                for (const el of els) {
                  if (!el || el.hidden) continue;
                  const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
                  if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) continue;
                  const br = el.getBoundingClientRect();
                  if (br.width > 24 && br.height > 10 && br.bottom < vh * 0.44) {
                    c8TopFloor = Math.max(c8TopFloor, Math.ceil(br.bottom) + 6);
                  }
                }
              }
              const c8CardsCeiling = Math.min(minFeltTop - 8, Math.round(vh * 0.405));
              const centeredUpper = Math.round(c8TopFloor + Math.max(0, (c8CardsCeiling - c8TopFloor - stackHeight) * 0.38));
              chosenTop = Math.max(
                c8TopFloor,
                Math.min(c8CardsCeiling - stackHeight - 6, centeredUpper),
              );
              lockedInC8UpperCorridor = true;
            } else if (corrABottom - corrA14Top >= stackHeight) {
              // [Lead 09_crazy8s4p_p448] On Portrait Crazy Eights, anchor cleanly in the lower half of the felt valley
              // right above Hero's hand so the prompt clears the white active-suit (`♥`) token strictly above it!
              chosenTop =
                state.visual.gameId === 'crazy_eights'
                  ? Math.max(corrA14Top, corrABottom - stackHeight - 4)
                  : Math.min(
                      corrABottom - stackHeight,
                      Math.round((corrA14Top + corrABottom - stackHeight) * 0.5),
                    );
            } else if (corrABottom - corrA6Top >= stackHeight) {
              // Keep turn prompts (`Play Clubs (♣)...`) pinned cleanly in the lower prompt lane above the player hand
              // BEFORE ever considering jumping up into Corridor B near rival hands!
              chosenTop =
                state.visual.gameId === 'crazy_eights'
                  ? Math.max(corrA6Top, corrABottom - stackHeight - 4)
                  : Math.min(corrABottom - stackHeight, corrA6Top + 2);
            } else if (
              (state.visual.gameId === 'go_fish' ||
                state.visual.gameId === 'crazy_eights' ||
                state.visual.gameId === 'gin_rummy' ||
                isRejectionWhisperNow) &&
              (state.visual.pond.visible || state.visual.centerCards.length > 0) &&
              minHandY - 2 - (maxFeltBottom + 2) >=
                (state.visual.gameId === 'crazy_eights' ? stackHeight + 4 : Math.min(stackHeight, 16))
            ) {
              // [v2_06_390_kitchen_gofish, BUG-P2-CLIP-16, c6_04_crazy8s & BUG-S4-C4-03]
              // Sit cleanly centered in the crisp open felt valley strictly BELOW Stock/Discard/Pond and strictly ABOVE
              // Hero's hand — locking Gin Rummy (`y≈68%`) off Cleo's paws even when Hero's hand sits slightly taller!
              const valleyTop = maxFeltBottom + 3;
              const valleyBot = minHandY - 3;
              chosenTop =
                valleyBot - valleyTop >= stackHeight
                  ? Math.round((valleyTop + valleyBot - stackHeight) * 0.5)
                  : Math.max(valleyTop - 2, valleyBot - stackHeight);
            } else if (
              state.visual.gameId === 'hearts' &&
              state.visual.centerCards.length > 0 &&
              !/\blead any card\b/i.test(state.visual.diegeticPrompt ?? '') &&
              minHandY > vh * 0.55 &&
              minHandY - 12 - (maxFeltBottom + 8) >= stackHeight
            ) {
              // [Stage 7 BUG-UI-45 / Auditor BUG-S7-R2NEW-01 (`v17_hearts_live_trick.png`)]
              // NEVER stamp `Follow ♣ · Cleo led [2♣] · [5♣] high` on top of live Hearts trick cards!
              // Seat cleanly in the wide-open wood valley strictly BELOW the trick cards and >= 14px ABOVE Hero's hand!
              const hTop = maxFeltBottom + 10;
              const hBot = minHandY - 14;
              chosenTop =
                hBot - hTop >= stackHeight
                  ? Math.round((hTop + hBot - stackHeight) * 0.5)
                  : Math.max(hTop, hBot - stackHeight);
            } else if (
              state.visual.gameId === 'hearts' &&
              state.visual.centerCards.length > 0 &&
              !/\blead any card\b/i.test(state.visual.diegeticPrompt ?? '') &&
              minHandY > vh * 0.55 &&
              minFeltTop - stackHeight - 10 >= Math.max(corrBTop, pipAvoidFloorY + 6)
            ) {
              // Secondary Hearts live-trick corridor: strictly BELOW the 3-Up monitors and >= 10px ABOVE trick cards!
              chosenTop = Math.max(
                Math.max(corrBTop, pipAvoidFloorY + 6),
                Math.floor(minFeltTop - stackHeight - 12),
              );
              lockedInC8UpperCorridor = true;
            } else if (
              isOldMaidPairFirstPrompt &&
              minHandY - 8 - (maxFeltBottom + 4) >= stackHeight
            ) {
              // [BUG-VS2-08] Center Old Maid `"Lay N matching pairs first"` cleanly in the open leather band
              // strictly BELOW cleared face-up pair ranks AND strictly ABOVE Hero's 2-tier hand!
              const omTop = maxFeltBottom + 8;
              const omBot = minHandY - 10;
              chosenTop =
                omBot - omTop >= stackHeight
                  ? Math.round((omTop + omBot - stackHeight) * 0.5)
                  : Math.max(maxFeltBottom + 4, minHandY - 8 - stackHeight);
            } else if (
              isOldMaidPairFirstPrompt &&
              minHandY - 4 - (maxFeltBottom - (hasRealTableStackBounds ? 6 : 0) + 2) >= stackHeight
            ) {
              // Tight fallback when viewport cannot fit 8px gap on both sides: still strictly below cleared pairs
              const rawPairFloorY = maxFeltBottom - (hasRealTableStackBounds ? 6 : 0) + 2;
              const preferredPairFloorY =
                minHandY - 4 - (maxFeltBottom + 2) >= stackHeight ? maxFeltBottom + 2 : rawPairFloorY;
              chosenTop = Math.min(minHandY - 4 - stackHeight, preferredPairFloorY);
            } else if (corrB14Bottom - corrBTop >= stackHeight) {
              // [Graphics #2 c5_03_jinx_aquarium_p448] On Crazy Eights Portrait Corridor B, lift cleanly >= 12px ABOVE
              // North rival's spiky crown/ears when sitting in the upper sky band so prompt NEVER grazes Jinx's hair!
              const northProjC8 =
                state.visual.gameId === 'crazy_eights'
                  ? (state.seatProjections ?? []).find((p) => p.compass === 'north' && !p.isOffscreenLeft && !p.isOffscreenRight)
                  : null;
              const northHeadTopC8 = northProjC8 ? (northProjC8.safeHeadRect ?? northProjC8.headBounds).minY : null;
              const rawCorrBTop = corrB14Bottom - stackHeight;
              chosenTop =
                northHeadTopC8 !== null &&
                rawCorrBTop + stackHeight > northHeadTopC8 - 10 &&
                rawCorrBTop < northHeadTopC8 + 32 &&
                northHeadTopC8 - stackHeight - 12 >= corrBTop
                  ? Math.round(northHeadTopC8 - stackHeight - 12)
                  : rawCorrBTop;
            } else if (corrB6Bottom - corrBTop >= stackHeight) {
              chosenTop = corrB6Bottom - stackHeight;
            } else {
              // Tight viewport fallback: scan vertical slot strictly above Row 1 (`minHandY - stackHeight - handGapPx`),
              // minimizing overlap with hand, felt cards & North nameplate
              const scanMinY = Math.max(84, northMedBottom + 6, pipAvoidFloorY);
              const scanMaxY = Math.max(
                scanMinY,
                Math.floor(minHandY - stackHeight - (isOldMaidPairFirstPrompt ? 6 : handGapPx)),
              );
              let bestY = scanMinY;
              let bestPenalty = Infinity;
              const promptOvArea = (
                a: PromptBox,
                b: PromptBox,
                pad = 0,
              ): number => {
                const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
                const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
                return ox * oy;
              };
              const scanTargetY = isOldMaidPairFirstPrompt
                ? maxFeltBottom + 8
                : minFeltTop - stackHeight - preferredFeltGap;
              for (let y = scanMinY; y <= scanMaxY; y += 4) {
                const box = { left: pLeft, top: y, right: pRight, bottom: y + stackHeight };
                let handOv = 0;
                for (const hr of validHandRects) handOv += promptOvArea(box, hr, isOldMaidPairFirstPrompt ? 4 : handGapPx);
                let feltOv = 0;
                for (const fb of feltCardBoxes) feltOv += promptOvArea(box, fb, 4);
                const northPen = y < northMedBottom + 6 ? (northMedBottom + 6 - y) * 180 : 0;
                const penalty =
                  handOv * 10_000 +
                  feltOv * 500 +
                  northPen +
                  Math.abs(y - scanTargetY) * 0.1;
                if (penalty < bestPenalty) {
                  bestPenalty = penalty;
                  bestY = y;
                }
              }
              chosenTop = bestY;
            }
            const neededBottomPx = Math.max(safeBottomFloorPx, Math.round(vh - (chosenTop + stackHeight)));
            finalBottomPx = lockedInC8UpperCorridor
              ? neededBottomPx
              : Math.min(maxBottomPx, neededBottomPx);
          } else {
            const neededBottomPx = Math.max(
              safeBottomFloorPx,
              twoTierMinBottomPx,
              Math.ceil(vh - minHandY + handGapPx),
            );
            finalBottomPx = Math.min(maxBottomPx, neededBottomPx);
          }

          // Pass N #2 + Pass O #3 + Pass P #2 Universal Portrait Rival-Head, Thinking-Text & Old Maid Fan Guard:
          if (!lockedInC8UpperCorridor) {
            const whisperTextNow = whisperPill?.textContent?.trim() ?? '';
            const isRivalThinkingPrompt =
              !state.visual.isHumanTurn ||
              /\b(?:studying|considering|thinking|pondering|mulling|eyeballing)\b/i.test(whisperTextNow);
            const curTop = vh - finalBottomPx - stackHeight;
            const curBot = curTop + stackHeight;
            const overlappingBoxes: Array<{ minY: number; maxY: number }> = [];
            let allVisibleHeadMaxY = 0;
            for (const sp of state.seatProjections ?? []) {
              if (sp.isOffscreenLeft || sp.isOffscreenRight) continue;
              const sh = sp.safeHeadRect ?? sp.headBounds;
              allVisibleHeadMaxY = Math.max(
                allVisibleHeadMaxY,
                sh.maxY,
                sp.heldFanRect ? sp.heldFanRect.maxY : 0,
              );
              if (
                sh.maxX > pLeft - 8 &&
                sh.minX < pRight + 8 &&
                curBot > sh.minY - 6 &&
                curTop < sh.maxY + 8
              ) {
                overlappingBoxes.push({ minY: sh.minY, maxY: sh.maxY });
              }
              // [p390_03 & play_03_gin_mid_turn + ceremony_15 Crazy Eights] Guard rival held card fans across ALL classic games
              // (synthesizing Portrait torso-fan envelope for Old Maid, Crazy Eights, and ALL Gin Rummy turns!)
              if (
                state.visual.gameId === 'old_maid' ||
                state.visual.gameId === 'crazy_eights' ||
                state.visual.gameId === 'gin_rummy' ||
                Boolean(sp.heldFanRect)
              ) {
                const fanRect = sp.heldFanRect ?? {
                  minX: sh.minX - 24,
                  maxX: sh.maxX + 24,
                  minY: sh.maxY,
                  maxY: Math.min(
                    Math.round(vh * (state.visual.gameId === 'gin_rummy' ? 0.595 : 0.545)),
                    sh.maxY + Math.round(vh * (state.visual.gameId === 'gin_rummy' ? 0.26 : 0.22)),
                  ),
                };
                allVisibleHeadMaxY = Math.max(allVisibleHeadMaxY, fanRect.maxY);
                const fanTopPad = state.visual.gameId === 'old_maid' ? 18 : 4;
                const fanBotPad = state.visual.gameId === 'old_maid' ? 14 : 8;
                if (
                  fanRect.maxX > pLeft - 8 &&
                  fanRect.minX < pRight + 8 &&
                  curBot > fanRect.minY - fanTopPad &&
                  curTop < fanRect.maxY + fanBotPad
                ) {
                  overlappingBoxes.push({ minY: fanRect.minY - fanTopPad, maxY: fanRect.maxY + fanBotPad });
                }
              }
            }
            const minFeltY =
              feltCardBoxes.length > 0 ? Math.min(...feltCardBoxes.map((b) => b.top)) : Infinity;
            const maxFeltY =
              feltCardBoxes.length > 0 ? Math.max(...feltCardBoxes.map((b) => b.bottom)) : 0;
            const clearsFeltBoxes = (candTop: number): boolean =>
              feltCardBoxes.length === 0 ||
              candTop + stackHeight <= minFeltY - 2 ||
              candTop >= maxFeltY + 2;
            // [Audio live_gin_rummy_p448 / live_crazy_eights_p448] Also guard against prompts jumping ABOVE Gus's ears
            // (`curTop < head.minY`) on non-upcard Gin Rummy & Crazy Eights turns (never touching Gin Turn-1 Pass Upcard)!
            const isUpcardPassPromptNow =
              state.visual.gameId === 'gin_rummy' &&
              (Boolean(state.visual.ginFirstUpcardOption?.canPass) ||
                /\bpass\s+upcard\b/i.test(whisperTextNow));
            const jumpedAboveCharacterEars = Boolean(
              !isUpcardPassPromptNow &&
                (state.visual.gameId === 'gin_rummy' || state.visual.gameId === 'crazy_eights') &&
                allVisibleHeadMaxY > 0 &&
                curTop < Math.round(vh * 0.34),
            );
            if (isRivalThinkingPrompt && allVisibleHeadMaxY > 0 && curTop < Math.max(allVisibleHeadMaxY + 12, Math.round(vh * 0.50))) {
              const handClearTop = Math.max(84, Math.floor(minHandY - stackHeight - 8));
              const thinkingFeltTop = Math.min(
                handClearTop,
                Math.max(Math.ceil(allVisibleHeadMaxY) + 14, Math.round(vh * 0.55)),
              );
              const belowFeltTop = Math.ceil(maxFeltY) + 6;
              const aboveFeltTop = Math.floor(minFeltY - stackHeight - 6);
              if (thinkingFeltTop >= allVisibleHeadMaxY + 8 && clearsFeltBoxes(thinkingFeltTop)) {
                finalBottomPx = Math.max(72, Math.round(vh - (thinkingFeltTop + stackHeight)));
              } else if (
                feltCardBoxes.length > 0 &&
                belowFeltTop >= allVisibleHeadMaxY + 8 &&
                belowFeltTop + stackHeight <= minHandY - 6
              ) {
                finalBottomPx = Math.max(72, Math.round(vh - (belowFeltTop + stackHeight)));
              } else if (
                feltCardBoxes.length > 0 &&
                aboveFeltTop >= Math.max(northMedBottom + 4, Math.ceil(allVisibleHeadMaxY) + 6)
              ) {
                finalBottomPx = Math.max(72, Math.round(vh - (aboveFeltTop + stackHeight)));
              }
            } else if (overlappingBoxes.length > 0 || jumpedAboveCharacterEars) {
              const maxObBottom =
                overlappingBoxes.length > 0
                  ? Math.max(...overlappingBoxes.map((b) => b.maxY))
                  : allVisibleHeadMaxY;
              const minObTop =
                overlappingBoxes.length > 0
                  ? Math.min(...overlappingBoxes.map((b) => b.minY))
                  : Math.round(vh * 0.25);
              const handClearTop = Math.max(84, Math.floor(minHandY - stackHeight - 8));
              const lowerFeltTop = Math.min(
                handClearTop,
                Math.max(Math.ceil(maxObBottom) + 10, Math.round(vh * 0.56)),
              );
              const aboveHeadTop = Math.max(84, northMedBottom + 4);
              const aboveFeltClearTop = Math.floor(minFeltY - stackHeight - 6);
              const maxHB = validHandRects.reduce((mx, hr) => Math.max(mx, hr.bottom), 0);
              const ledgerElNow = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
              const ledgerTopNow =
                ledgerElNow && ledgerElNow.getBoundingClientRect().height > 4
                  ? ledgerElNow.getBoundingClientRect().top
                  : vh - 86;
              const belowHandTop =
                maxHB >= Math.round(vh * 0.72) && maxHB + 4 + stackHeight <= ledgerTopNow - 4
                  ? Math.max(
                      maxHB + 4,
                      Math.min(
                        ledgerTopNow - 4 - stackHeight,
                        Math.round((maxHB + 4 + (ledgerTopNow - 4) - stackHeight) * 0.5),
                      ),
                    )
                  : null;
              if (
                lowerFeltTop >= maxObBottom + 6 &&
                lowerFeltTop + stackHeight <= minHandY - 4 &&
                clearsFeltBoxes(lowerFeltTop)
              ) {
                finalBottomPx = Math.max(72, Math.round(vh - (lowerFeltTop + stackHeight)));
              } else if (belowHandTop !== null) {
                finalBottomPx = Math.max(54, Math.round(vh - (belowHandTop + stackHeight)));
              } else if (
                feltCardBoxes.length > 0 &&
                aboveFeltClearTop >= Math.max(northMedBottom + 4, Math.ceil(maxObBottom) + 6)
              ) {
                finalBottomPx = Math.max(72, Math.round(vh - (aboveFeltClearTop + stackHeight)));
              } else if (handClearTop >= maxObBottom + 6 && clearsFeltBoxes(handClearTop)) {
                finalBottomPx = Math.max(72, Math.round(vh - (handClearTop + stackHeight)));
              } else if (
                state.visual.gameId === 'gin_rummy' &&
                feltCardBoxes.length > 0 &&
                aboveFeltClearTop >= Math.round(vh * 0.44)
              ) {
                // [BUG-RM4-08 / 03c_pullman_cleo_TARGET_emerald.jpg] Keep Gin Rummy prompts (`Take Q♥ or Pass Upcard` /
                // `Draw from Stock or Discard`) anchored cleanly on the table-rim horizon right above Stock/Discard
                // (`y ≈ 51%–56% vh`) — NEVER teleporting up to `aboveHeadTop` across Cleo's or Gus's ears!
                finalBottomPx = Math.max(72, Math.round(vh - (aboveFeltClearTop + stackHeight)));
              } else if (aboveHeadTop + stackHeight <= minObTop - 6 && clearsFeltBoxes(aboveHeadTop)) {
                finalBottomPx = Math.max(72, Math.round(vh - (aboveHeadTop + stackHeight)));
              }
            }
          }
          // [BUG-056] Portrait Gin Turn-1 Upcard Prompt (`"Take 8♥ or Pass Upcard"`):
          // When placed in Corridor B (ABOVE Stock/Discard), nudge ~14px down onto the open leather band
          // directly above Stock/Discard so it breathes clear of North's seat rail while staying strictly
          // clear of Stock/Discard and the foreground hand (NEVER teleporting Corridor A prompts upward!).
          const isPortraitGinUpcardPrompt =
            state.visual.gameId === 'gin_rummy' &&
            ((Boolean(state.visual.ginFirstUpcardOption?.canPass) &&
              /\bpass(\s+upcard)?\b/i.test(whisperPill?.textContent ?? state.visual.diegeticPrompt ?? '')) ||
              /\btake\s+\S+\s+or\s+pass(\s+upcard)?\b/i.test(whisperPill?.textContent ?? ''));
          if (isPortraitGinUpcardPrompt) {
            let realCardTop = Infinity;
            let realCardBottom = 0;
            for (const tb of state.tableStackBounds ?? []) {
              if (Number.isFinite(tb.minY) && tb.maxY > tb.minY + 6 && tb.minY < minHandY - 4 && tb.maxY > vh * 0.28) {
                realCardTop = Math.min(realCardTop, tb.minY);
                realCardBottom = Math.max(realCardBottom, tb.maxY);
              }
            }
            const curPromptBottomY = vh - finalBottomPx;
            const centerOverlappingHandGin = validHandRects.filter(
              (hr) => hr.right > pLeft - 6 && hr.left < pRight + 6,
            );
            const centerHandMinYGin =
              centerOverlappingHandGin.length > 0
                ? Math.min(...centerOverlappingHandGin.map((hr) => hr.top))
                : minHandY;
            // [BUG-S4-C4-03 + Stage 7 BUG-UI-16 & BUG-UI-31 (`r2_19_gin_2p.png`)]
            // Center `"Take [4♥] or Pass"` cleanly in the open green felt valley between Stock/Upcard
            // (`realCardBottom`) and Hero's center cards (`centerHandMinYGin`), enforcing >= 14px breathing air
            // above Hero's cards — and NEVER drop it onto the bottom-right rail when `[Pass Upcard]` is visible!
            const ginPassBtnVisible = Boolean(
              uiRoot.querySelector('[data-testid="gin-pass-upcard"]:not([hidden])') ||
                uiRoot.querySelector('[data-testid="console-primary-cta"]:not([hidden]):not(.is-idle-hidden)'),
            );
            if (
              realCardBottom > vh * 0.42 &&
              centerHandMinYGin - realCardBottom >= stackHeight + 10
            ) {
              const centeredValleyTop = Math.round((realCardBottom + centerHandMinYGin - stackHeight) * 0.5);
              const maxCleanTop = Math.floor(centerHandMinYGin - stackHeight - 14);
              const lowerTop = Math.max(Math.ceil(realCardBottom + 6), Math.min(maxCleanTop, centeredValleyTop));
              finalBottomPx = Math.max(72, Math.round(vh - (lowerTop + stackHeight)));
            } else if (curPromptBottomY <= (Number.isFinite(realCardTop) ? realCardTop : vh * 0.63) + 20) {
              // Dock cleanly on the opposite end of the bottom mahogany rail beside `You 0 · DW 51`
              // ONLY when `[Pass Upcard]` is NOT occupying the bottom-right rail (`[Stage 7 BUG-UI-31/43]`)!
              const isLeftHandedGin = Boolean(
                uiRoot.querySelector('.parlor-thumb-console.is-left-handed'),
              );
              const ledgerElGin = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
              const ledgerRectGin = ledgerElGin?.getBoundingClientRect();
              const maxHandBottomGin = validHandRects.reduce((mx, hr) => Math.max(mx, hr.bottom), 0);
              const railBottom =
                ledgerRectGin && ledgerRectGin.height > 12 && ledgerRectGin.bottom < vh - 40
                  ? Math.max(64 + safeInsets.bottom, Math.round(vh - ledgerRectGin.bottom))
                  : 68 + safeInsets.bottom;
              const railTopY = vh - railBottom - stackHeight;
              const ledgerRightRoom =
                ledgerRectGin && ledgerRectGin.width > 20
                  ? isLeftHandedGin
                    ? ledgerRectGin.left - 16
                    : vw - ledgerRectGin.right - 16
                  : vw - 160;
              const railHandSlack = vh >= 900 ? 10 : -4;
              if (
                !ginPassBtnVisible &&
                ledgerRightRoom >= 155 &&
                (maxHandBottomGin <= 0 || railTopY + railHandSlack >= maxHandBottomGin)
              ) {
                aboveStack.classList.add(
                  isLeftHandedGin ? 'is-rail-docked-left' : 'is-rail-docked-right',
                );
                finalBottomPx = railBottom;
                ginDockedOnBottomRail = true;
              } else {
                const realCardTopLimit = (() => {
                  let minRealTop = realCardTop;
                  if (!Number.isFinite(minRealTop)) {
                    const tightHalfH = Math.round(vh * 0.050);
                    for (const pt of state.projectedTargets ?? []) {
                      if (pt.kind !== 'pond' && pt.kind !== 'center_card' && pt.kind !== 'table_stack') continue;
                      if (!Number.isFinite(pt.y) || pt.y < vh * 0.30 || pt.y > minHandY + 12) continue;
                      minRealTop = Math.min(minRealTop, pt.y - tightHalfH);
                    }
                  }
                  if (!Number.isFinite(minRealTop)) {
                    minRealTop = Math.round(vh * 0.50) + 14;
                  }
                  return Math.min(handLimitTop, minRealTop);
                })();
                if (curPromptBottomY <= realCardTopLimit + 6) {
                  const minClearBottomPx = Math.max(72, Math.round(vh - realCardTopLimit));
                  finalBottomPx = Math.max(minClearBottomPx, finalBottomPx - 14);
                }
              }
            }
          }
          if (!ginDockedOnBottomRail) {
            aboveStack.classList.remove('is-rail-docked-right', 'is-rail-docked-left');
          }
          aboveStack.style.bottom = `${finalBottomPx}px`;
        } else {
          // During Classic Face-Down War or `macro_felt` (empty validHandRects),
          // clear BOTH `safeInsets.bottom` AND any live `You · 24c · 0 Wars` ledger pill (`c3_07_war_diag_p448.png`)!
          const warLedgerEl = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
          let warLedgerFloor = 0;
          if (warLedgerEl && !warLedgerEl.classList.contains('is-staged-yielded')) {
            const wlr = warLedgerEl.getBoundingClientRect();
            if (wlr.height > 8 && wlr.top > vh * 0.5 && wlr.top < vh) {
              warLedgerFloor = Math.ceil(vh - wlr.top) + 14;
            }
          }
          const warFloorBottom = Math.max(88 + safeInsets.bottom, warLedgerFloor);
          aboveStack.style.bottom = `${warFloorBottom}px`;
        }
      }
    }

    // 4a-wild. [BUG-S4-C4-17] Dynamically seat Crazy Eights compact 4-Suit Bar strictly ABOVE Hero's hand (`minHandY`)
    //          so ZERO Hero cards (6♣ / K♠ / Q♥) or Stock/8♦ are ever covered!
    const wildOverlayEl = uiRoot.querySelector<HTMLElement>('[data-testid="wild-suit-petals"]');
    if (wildOverlayEl && vw > 0 && vh > 0) {
      const validHandTops = (state.handCardBounds ?? [])
        .filter((b) => Number.isFinite(b.minY) && b.minY > vh * 0.35 && b.minY < vh)
        .map((b) => b.minY);
      const liveHandTop = validHandTops.length > 0 ? Math.min(...validHandTops) : Math.round(vh * 0.72);
      const wildBottomPx = Math.max(96, Math.round(vh - liveHandTop + 10));
      wildOverlayEl.style.setProperty('top', 'auto', 'important');
      wildOverlayEl.style.setProperty('bottom', `${wildBottomPx}px`, 'important');
    }

    // 4b. Keep `.bc-tablecam-btn` cleanly parked in upper-right prop-free corridor (no bottom override fighting CSS top park!)
    const tableCamBtn =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-btn"]')
        : null;
    if (tableCamBtn) {
      tableCamBtn.style.bottom = '';
      tableCamBtn.style.top = '';
    }

    // [North Star Q6 & BUG-VS1-02D] Auto-yield Classic Go Fish Target Switcher Strip, seat medallions,
    // edge cues, and wing rails whenever Broadcast Dual Monitors or Split-Screen Duel are active (ALL 8 games — NOT gated on casinoDockEl!)
    const dualMonEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-dual-monitors"], .bc-dual-monitors')
        : null;
    const dualMonVisible = Boolean(
      dualMonEl &&
        !dualMonEl.hidden &&
        dualMonEl.style.display !== 'none' &&
        dualMonEl.getBoundingClientRect().height > 1,
    );
    const isSplitFeedVisible = Boolean(
      state.splitScreenActive ||
        liveCameraPreset === 'split_screen_duel' ||
        (typeof document !== 'undefined' &&
          Boolean(document.body?.dataset.splitScreen && document.body.dataset.splitScreen !== 'off')),
    );
    const bodyCamPresetLive =
      typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? '').trim() : '';
    const bodyCamViewModeLive =
      typeof document !== 'undefined' ? (document.body?.dataset.cameraViewMode ?? '').trim() : '';
    const isClassicOrPovCamera =
      liveCameraPreset === 'classic_seated' ||
      liveCameraPreset === 'head_turn_pov' ||
      bodyCamPresetLive === 'classic_seated' ||
      bodyCamPresetLive === 'head_turn_pov' ||
      bodyCamViewModeLive === 'classic_seated' ||
      bodyCamViewModeLive === 'head_turn_pov';
    // [Stage 7.5 P0 Go Fish Turn 2/3 Fix (Gameplay `gf_t2_pre.png` + Lead)]:
    // NEVER hide `.seat-edge-cue[data-gofish-target-switch="1"]` or `[data-testid="gofish-target-strip"]`
    // unless `>= 2` clickable `[data-action="dual-monitor-ask"]` Dual Monitors are ACTUALLY mounted in the DOM!
    const hasInteractiveAskMonitors =
      typeof document !== 'undefined' &&
      document.querySelectorAll(
        '[data-testid="bc-dual-monitors"]:not([hidden]):not(.bc-dual-monitors--studio-strip) .bc-dual-monitor [data-action="dual-monitor-ask"]:not([disabled])',
      ).length >= 2;
    const hideSeatChromeForMultiFeed =
      !isClassicOrPovCamera && (dualMonVisible || isSplitFeedVisible);
    uiRoot
      .querySelectorAll<HTMLElement>(
        '.seat-medallion-anchor, .seat-edge-cue, .poker-wing-rail, .quick-react-toggle, .quick-react-bar',
      )
      .forEach((el) => {
        const isLiveGoFishFallbackCue =
          state.visual.gameId === 'go_fish' &&
          el.classList.contains('seat-edge-cue') &&
          el.dataset.gofishTargetSwitch === '1' &&
          !hasInteractiveAskMonitors;
        el.classList.toggle('is-multifeed-hidden', hideSeatChromeForMultiFeed && !isLiveGoFishFallbackCue);
        if (isClassicOrPovCamera || isLiveGoFishFallbackCue) {
          el.classList.remove('is-macro-hidden');
        }
      });
    const gfStripLiveEl = uiRoot.querySelector<HTMLElement>('[data-testid="gofish-target-strip"]');
    if (gfStripLiveEl) {
      const hideGfStripNow = !isClassicOrPovCamera && (hasInteractiveAskMonitors || isSplitFeedVisible);
      gfStripLiveEl.hidden = hideGfStripNow;
      gfStripLiveEl.style.display = hideGfStripNow ? 'none' : '';
      // [BUG-Q12-02] Dynamically dock Classic 3P Go Fish `.gofish-target-strip` in the Portrait thumb zone
      // strictly ABOVE Hero's hand cards (`minHandY`) and strictly CLEAR of Ocean/Pond & turn-whisper prompt!
      if (!hideGfStripNow && !isLandscapeScreen && !isDesktopScreen && vw > 0 && vh > 0) {
        const stripH = Math.max(46, Math.ceil(gfStripLiveEl.getBoundingClientRect().height || 50));
        const safeHandTop = validHandRects.length > 0 && minHandY < vh ? minHandY : Math.round(vh * 0.72);
        const targetBottomPx = Math.max(82, Math.round(vh - safeHandTop + 8));
        gfStripLiveEl.style.bottom = `${targetBottomPx}px`;
        if (aboveStack) {
          // Always seat the Classic Go Fish turn whisper (`"Asking Gus • Pick a card..."`) snugly 6px above
          // the brass target switcher strip (`y ≈ 575..599` on 448x998) — strictly BELOW Gus's red card fan
          // and strictly ABOVE `[Gus 5c] [Cleo 5c]` with 0px overlap!
          aboveStack.style.bottom = `${targetBottomPx + stripH + 6}px`;
        }
      } else {
        gfStripLiveEl.style.bottom = '';
      }
    }

    // [Gameplay p3_03/p3_04 + Exec Driver S2/S3] Dynamically position gleaming `2×/3× STREAK` badge cleanly
    // BELOW live Studio Monitors (`dualMonVisible`) OR top-right Broadcast Matchup Bumpers/Chyrons (`ALL-TIME 3-1 VS GUS`)
    // so it is ALWAYS 100% visible with 0px burial or overlap!
    const streakBadgeLiveEl = uiRoot.querySelector<HTMLElement>('[data-testid="table-hot-streak-badge"]');
    if (streakBadgeLiveEl && vw > 0 && vh > 0 && typeof document !== 'undefined') {
      const pipVisibleNow = Boolean(
        document.querySelector('#broadcast-root [data-testid="bc-pip-cam"]:not([hidden])'),
      );
      if (pipVisibleNow) {
        streakBadgeLiveEl.style.top = '';
        streakBadgeLiveEl.style.left = '';
        streakBadgeLiveEl.style.right = '';
      } else if (isLandscapeScreen) {
        streakBadgeLiveEl.style.top = dualMonVisible ? '56px' : '';
        streakBadgeLiveEl.style.left = '';
        streakBadgeLiveEl.style.right = dualMonVisible ? 'max(12px, var(--safe-right, 0px))' : '';
      } else {
        const baseTop =
          state.visual.gameId === 'classic_war'
            ? safeInsets.corniceBottom + 40
            : safeInsets.corniceBottom + 6;
        let resolvedTop = baseTop;
        let dockLeftEdge = false;
        if (dualMonVisible) {
          const monEl = document.querySelector<HTMLElement>(
            '#broadcast-root [data-testid="bc-dual-monitors"]:not([hidden]), #broadcast-root .bc-dual-monitors:not([hidden])',
          );
          const mr = monEl?.getBoundingClientRect();
          const monBottom = mr && mr.height > 20 ? Math.ceil(mr.bottom) : 344;
          document.documentElement.style.setProperty('--bc-monitors-bottom', `${monBottom}px`);
          resolvedTop = Math.min(Math.round(vh * 0.56), Math.max(baseTop, monBottom + 6));
          dockLeftEdge = true;
        } else {
          // Check top-right Matchup Bumper / Rival Dossier / Climax Chyron / Banter / North Medallion overlapping `y = baseTop..baseTop+32`
          const rightZoneLeft = vw - 155;
          document
            .querySelectorAll<HTMLElement>(
              '#broadcast-root [data-testid="bc-climax-chyron"]:not([hidden]), #broadcast-root [data-testid="bc-rival-dossier"]:not([hidden]), #broadcast-root [data-testid="bc-matchup-bumper"]:not([hidden]), #broadcast-root .bc-matchup-bumper:not([hidden]), #broadcast-root .bc-banter:not([hidden]), #broadcast-root .bc-climax-chyron:not([hidden]), #broadcast-root .bc-action-statement:not([hidden]), #ui-root .seat-medallion-anchor:not(.is-offscreen):not(.is-macro-hidden):not(.is-multifeed-hidden) .seat-medallion__plate, #ui-root [data-testid="turn-whisper-pill"]:not([hidden])',
            )
            .forEach((bEl) => {
              const st = typeof getComputedStyle === 'function' ? getComputedStyle(bEl) : null;
              if (st && (st.display === 'none' || st.visibility === 'hidden' || Number.parseFloat(st.opacity) < 0.05)) {
                return;
              }
              const br = bEl.getBoundingClientRect();
              if (br.width < 12 || br.height < 12) return;
              if (br.right > rightZoneLeft && br.top < resolvedTop + 32 && br.bottom > resolvedTop - 4) {
                resolvedTop = Math.min(Math.round(vh * 0.42), Math.max(resolvedTop, Math.ceil(br.bottom) + 6));
              }
            });
        }
        streakBadgeLiveEl.style.top = `${resolvedTop}px`;
        if (dockLeftEdge) {
          streakBadgeLiveEl.style.left = 'max(10px, var(--safe-left, 0px))';
          streakBadgeLiveEl.style.right = 'auto';
        } else {
          streakBadgeLiveEl.style.left = '';
          streakBadgeLiveEl.style.right = '';
        }
      }
    }

    // [Auditor BUG-C4-P0-12 + Exec 06b + Lead C4-UI-01] Mathematically guarantee `.table-emote-strip` sits >= 10px
    // strictly ABOVE live `[Fold | Call | Raise]`, Blackjack docks, primary CTA, and rank/totals badges (`0px` overlap!).
    const emoteStripLiveEl = uiRoot.querySelector<HTMLElement>('[data-testid="table-emote-strip"]');
    if (emoteStripLiveEl && vw > 0 && vh > 0) {
      let minDockTop = vh - safeInsets.bottomRailHeight - 8;
      uiRoot
        .querySelectorAll<HTMLElement>(
          '[data-testid="poker-action-dock"], [data-testid="bj-action-dock"], [data-testid="bj-wager-dock"], [data-testid="bj-insurance-bar"], [data-testid="poker-hand-rank-pill"], [data-testid="bj-player-totals-row"], [data-testid="console-primary-cta"]:not([hidden]):not(.is-idle-hidden), [data-testid="gin-pass-upcard"]:not([hidden]), [data-testid="human-ledger-pill"]:not(.is-rail-embedded):not(.is-rail-embedded-left)',
        )
        .forEach((dockEl) => {
          if (dockEl.hidden) return;
          const st = typeof getComputedStyle === 'function' ? getComputedStyle(dockEl) : null;
          if (st && (st.display === 'none' || st.visibility === 'hidden' || Number.parseFloat(st.opacity) < 0.05)) {
            return;
          }
          const dr = dockEl.getBoundingClientRect();
          if (dr.width > 8 && dr.height > 8 && dr.top > vh * 0.45 && dr.top < minDockTop) {
            minDockTop = dr.top;
          }
        });
      const targetBottomPx = Math.max(
        safeInsets.bottomRailHeight + 10,
        Math.min(Math.round(vh * 0.44), Math.ceil(vh - minDockTop + 10)),
      );
      emoteStripLiveEl.style.bottom = `${targetBottomPx}px`;
    }

    // [Stage 6 LAW 2 — Interactive Go Fish Human Reply Stage] Dock cleanly in lower open felt strictly ABOVE
    // Hero's lifted glowing hand cards (`minHandY - 12px`) and strictly below Gus's head (`0px` face/card overlap!).
    const gfReplyStageEl = uiRoot.querySelector<HTMLElement>('[data-testid="gofish-human-reply-stage"]');
    if (gfReplyStageEl && vw > 0 && vh > 0) {
      if (isLandscapeScreen) {
        gfReplyStageEl.style.bottom = `${Math.max(58, safeInsets.bottom + 54)}px`;
      } else {
        // [Stage 6 C2 — Gameplay `s6c1_02` Snout-Clearance Polish] Drop Human Reply stage snugly right above
        // Hero's lifted hand cards (`+4px` gap, max `35% vh`) so Gus's FULL snout & mouth stay 100% uncovered!
        const safeHandTop = validHandRects.length > 0 && minHandY < vh ? minHandY : Math.round(vh * 0.72);
        const targetBottomPx = Math.max(
          safeInsets.bottomRailHeight + 14,
          Math.min(Math.round(vh * 0.35), Math.ceil(vh - safeHandTop + 4)),
        );
        gfReplyStageEl.style.bottom = `${targetBottomPx}px`;
      }
    }

    // [Stage 6 LAW 5 — Giant Crazy Eights Active Suit Medallion] Park cleanly in open upper-left sky/felt below
    // cornice, `★ SHOWTIME` bug, Hero Action Plaque, OR Studio Monitors (`0px` overlap on faces or monitors!).
    const crazySuitMedEl = uiRoot.querySelector<HTMLElement>('[data-testid="crazy-active-suit-medallion"]');
    if (crazySuitMedEl && vw > 0 && vh > 0 && typeof document !== 'undefined') {
      if (isLandscapeScreen) {
        crazySuitMedEl.style.top = '62px';
        crazySuitMedEl.style.left = 'max(14px, var(--safe-left, 0px))';
      } else {
        let suitTop = safeInsets.corniceBottom + 8;
        if (dualMonVisible) {
          const monEl = document.querySelector<HTMLElement>(
            '#broadcast-root [data-testid="bc-dual-monitors"]:not([hidden]), #broadcast-root .bc-dual-monitors:not([hidden])',
          );
          const mr = monEl?.getBoundingClientRect();
          const monBottom = mr && mr.height > 20 ? Math.ceil(mr.bottom) : 344;
          suitTop = monBottom + 6;
          crazySuitMedEl.style.top = `${suitTop}px`;
          crazySuitMedEl.style.left = 'auto';
          crazySuitMedEl.style.right = 'max(10px, var(--safe-right, 0px))';
          // [Lead/Graphics s6c1_05_crazy8_wild_juice_p448] Yield to centered prompt / Hero Action Plaque when
          // 3-Up Studio Monitors are active (top cornice + 3D felt puck already display active suit!).
          const hasCenterPrompt = Boolean(
            uiRoot.querySelector('[data-testid="turn-whisper-pill"]') ||
              document.body.dataset.heroActionPlaque === 'active' ||
              document.querySelector('#broadcast-root [data-testid="bc-action-statement"]:not([hidden])'),
          );
          crazySuitMedEl.classList.toggle('is-yielded-to-prompt', hasCenterPrompt);
        } else {
          crazySuitMedEl.classList.remove('is-yielded-to-prompt');
          document
            .querySelectorAll<HTMLElement>(
              '#broadcast-root [data-testid="bc-channel-bug"]:not([hidden]), #broadcast-root .bc-channel-bug:not([hidden]), #broadcast-root [data-testid="bc-tv-stat-card"]:not([hidden]), #broadcast-root [data-testid="bc-action-statement"]:not([hidden])',
            )
            .forEach((el) => {
              const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
              if (st && (st.display === 'none' || st.visibility === 'hidden' || Number.parseFloat(st.opacity) < 0.05)) return;
              const r = el.getBoundingClientRect();
              if (r.width > 12 && r.height > 12 && r.left < vw * 0.46 && r.top < suitTop + 44 && r.bottom > suitTop - 4) {
                suitTop = Math.min(Math.round(vh * 0.34), Math.max(suitTop, Math.ceil(r.bottom) + 6));
              }
            });
          crazySuitMedEl.style.top = `${suitTop}px`;
          crazySuitMedEl.style.left = 'max(10px, var(--safe-left, 0px))';
          crazySuitMedEl.style.right = '';
        }
      }
    }

    // 4b-2. Coordinate Casino Dock Anchor, Live Rival-Pan Hide for `.poker-hand-rank-pill`,
    //       Landscape Utility-Tray De-Collision, Insurance Lift, Dealer-Peek Clearance & Blackjack Dealer Total Badge
    //       BEFORE banter placement so locked-banter early return NEVER skips casino HUD layout AND banter avoids them!
    const casinoDockEl = uiRoot.querySelector<HTMLElement>('[data-testid="casino-dock-anchor"]');
    if (casinoDockEl) {
      // [R7 Photo #2] Live-frame hide for `.poker-hand-rank-pill` during ANY non-Hero cutaway / rival pan /
      // split-screen / stare-down / Table-Cam or when Hero's hole cards are face-down or Raise Caliper is open!
      const rankPillLiveEl = casinoDockEl.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]');
      if (rankPillLiveEl) {
        const bodyCamPreset =
          typeof document !== 'undefined' ? (document.body?.dataset.cameraPreset ?? null) : null;
        const effCamPreset = liveCameraPreset ?? bodyCamPreset;
        const pokerHoleLive = state.visual.pokerBlackjackState?.pokerHoleCards ?? [];
        const anyLiveHoleFaceUp =
          pokerHoleLive.length > 0
            ? pokerHoleLive.some((c) => c.faceUp === true)
            : state.visual.humanHand.length > 0 && state.visual.humanHand.some((c) => c.faceDown === false);
        const holeLiveBridgeFaceDown =
          pokerHoleLive.length > 0
            ? pokerHoleLive.some((c) => c.faceUp !== true)
            : state.visual.humanHand.length > 0 && state.visual.humanHand.some((c) => Boolean(c.faceDown));
        const holeFaceDownLive = Boolean(
          state.visual.pokerHud &&
            !isShowdown &&
            state.visual.phase === 'playing' &&
            state.visual.pokerHud.holeCardSqueeze < 0.7 &&
            !anyLiveHoleFaceUp &&
            holeLiveBridgeFaceDown,
        );
        const isHeroTableViewNow = isPokerHeroTableViewCamera(effCamPreset, {
          splitScreenActive: state.splitScreenActive,
          tableCamActive: isTableCam,
          pokerStareDown: state.visual.pokerStareDown,
          isHumanTurn: state.visual.isHumanTurn,
        });
        const livePkHud = state.visual.pokerHud;
        const hasLivePokerHeroAction = Boolean(
          livePkHud &&
            !livePkHud.canRebuy &&
            (livePkHud.canFold ||
              livePkHud.canCheck ||
              livePkHud.canCall ||
              livePkHud.canBetOrRaise ||
              livePkHud.canAllIn),
        );
        const hideRankPillNow = Boolean(
          holeFaceDownLive ||
            pokerBetDrawerOpen ||
            !isHeroTableViewNow ||
            !hasLivePokerHeroAction ||
            Boolean(state.visual.spectatorFlow?.active),
        );
        rankPillLiveEl.hidden = hideRankPillNow;
        rankPillLiveEl.style.display = hideRankPillNow ? 'none' : '';
      }

      // [BUG-PLAY-01 & Exec Driver c5_deep `BJ 21` P0] Keep Hero's Blackjack total (`BJ 21` / `19`) ALWAYS visible
      // whenever Hero holds Natural 21 or Hero's hand is framed on table (only hide on pure rival-only close-up cutaways!).
      const bjPlayerTotalsHideEl = casinoDockEl.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]');
      if (bjPlayerTotalsHideEl) {
        const hasNaturalBjTotal = Boolean(
          state.visual.blackjackHud?.playerHandTotals?.some(
            (ht) => ht.status === 'blackjack' || ht.outcome === 'blackjack' || /\b(?:bj|21)\b/i.test(ht.totalLabel),
          ),
        );
        const isBjDealerPeekLiveNow = Boolean(
          state.visual.gameId === 'blackjack' &&
            (state.visual.blackjackHud?.phase === 'dealer_peek' ||
              state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ace' ||
              state.visual.blackjackHud?.dealerPeekBeat === 'peeking_ten' ||
              liveCameraPreset === 'bj_dealer_peek' ||
              (typeof document !== 'undefined' && document.body?.dataset.cameraPreset === 'bj_dealer_peek')),
        );
        const bjTablemateRowEl = casinoDockEl.querySelector<HTMLElement>('[data-testid="bj-tablemate-totals-row"]');
        if (bjTablemateRowEl) {
          const hideTablematesNow = Boolean(isBjDealerPeekLiveNow || isRivalPanIsoCam || isCloseUpReactionCam);
          bjTablemateRowEl.hidden = hideTablematesNow;
          bjTablemateRowEl.style.display = hideTablematesNow ? 'none' : '';
        }
        const isBjCloseUpHide = Boolean(
          !hasNaturalBjTotal &&
            state.visual.blackjackHud?.phase !== 'hand_over' &&
            state.visual.blackjackHud?.phase !== 'player_turn' &&
            (isRivalPanIsoCam ||
              isCloseUpReactionCam ||
              (!isLandscapeScreen && state.visual.blackjackHud?.phase === 'dealer_peek')),
        );
        bjPlayerTotalsHideEl.hidden = isBjCloseUpHide;
        bjPlayerTotalsHideEl.style.display = isBjCloseUpHide ? 'none' : 'flex';
      }

      const utilTrayForCasino = uiRoot.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
      if (isLandscapeScreen) {
        if (utilTrayForCasino) {
          utilTrayForCasino.style.marginLeft = '0';
          utilTrayForCasino.style.marginRight = 'auto';
        }
        casinoDockEl.style.position = 'fixed';
        casinoDockEl.style.inset = '0';
        casinoDockEl.style.left = '0';
        casinoDockEl.style.right = '0';
        casinoDockEl.style.bottom = '0';
        casinoDockEl.style.display = 'block';
        const bjInsBarLive = casinoDockEl.querySelector<HTMLElement>('[data-testid="bj-insurance-bar"]');
        const bjInsRectLive = bjInsBarLive ? bjInsBarLive.getBoundingClientRect() : null;
        const bjInsHeightLive = bjInsBarLive
          ? Math.max(72, Math.ceil((bjInsRectLive && bjInsRectLive.height > 1 ? bjInsRectLive.height : bjInsBarLive.offsetHeight) || 76))
          : 0;
        const bjPlayerTotalsLive = casinoDockEl.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]');
        const bjTotalsHeightLive = bjPlayerTotalsLive
          ? Math.max(24, Math.ceil(bjPlayerTotalsLive.getBoundingClientRect().height || bjPlayerTotalsLive.offsetHeight || 26))
          : 0;
        // [R7 r6_06_844] Lift player total badge cleanly ABOVE `.bj-insurance-bar` whenever Insurance is open (zero peeking between buttons!)
        const bjTotalsBottomLand = bjInsBarLive ? 14 + bjInsHeightLive + 8 : 10;
        // [R7 r6_v2b] Park Double-Down peel prompt cleanly ABOVE `16 + ?` (never colliding at bottom:14px vs 12px!)
        const bjPeelBottomLand = bjPlayerTotalsLive
          ? bjTotalsBottomLand + bjTotalsHeightLive + 8
          : 14;
        // [R7 r6_11] During 844x390 DEALER PEEK camera closeup, shift player's total pill left beside You
        // so `[18]` stays strictly below Hero's cards & NEVER floats over Hector's hole card!
        const bjHudLive = state.visual.gameId === 'blackjack' ? state.visual.blackjackHud : undefined;
        const isBjDealerPeekLand = Boolean(
          state.visual.gameId === 'blackjack' &&
            !bjInsBarLive &&
            (bjHudLive?.phase === 'dealer_peek' ||
              bjHudLive?.dealerPeekBeat === 'peeking_ace' ||
              bjHudLive?.dealerPeekBeat === 'peeking_ten' ||
              liveCameraPreset === 'rival_pan_iso' ||
              (typeof document !== 'undefined' &&
                (document.body?.dataset.cameraPreset === 'bj_dealer_peek' ||
                  document.body?.dataset.cameraPreset === 'rival_pan_iso' ||
                  Boolean(
                    document.querySelector(
                      '[data-testid="bc-climax-chyron"][data-tone="peek"], .bc-chyron[data-tone="peek"]',
                    ),
                  )))),
        );
        // [p05_03_holdem_showdown_998x448] Measure live Broadcast `.bc-equity-strip` / `[data-testid="bc-allin-equity"]`
        // so `[data-testid="poker-sweat-whisper"]` (`↑ Peel or Tap to Flip River`) ALWAYS lifts cleanly ABOVE the
        // All-In equity strip (`>= 58px`, layered via `var(--z-whisper-sweat)` in `app.css`) instead of hiding behind it!
        const liveEqStripEl =
          typeof document !== 'undefined'
            ? document.querySelector<HTMLElement>('[data-testid="bc-allin-equity"], .bc-equity-strip')
            : null;
        const liveEqRect =
          liveEqStripEl && !liveEqStripEl.hidden ? liveEqStripEl.getBoundingClientRect() : null;
        const pokerSweatBottomLand =
          liveEqRect && liveEqRect.height > 4
            ? Math.max(58, Math.ceil(vh - liveEqRect.top) + 8)
            : 58;
        // [Lead P0 s3_08_velvet_4p_bj_l998.png & P15/P16 844x390] Measure live `human-ledger-pill` right edge on Landscape:
        // keep 844x390 (`vw < 860`) within `<= 268px` (unless live ledger extends past it), and on 915/998x448 (`vw >= 860`)
        // clear `You · $975` (`x = 206..345px` w/ 24px safe-left) by >= 14px so Hero's `10` lozenge NEVER clips `$975`!
        const ledgerElLand = uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
        const lrLand = ledgerElLand && !ledgerElLand.hidden ? ledgerElLand.getBoundingClientRect() : null;
        const hasLiveLedgerRect = Boolean(lrLand && lrLand.width > 1);
        const ledgerRightLand = hasLiveLedgerRect
          ? Math.ceil(lrLand!.right)
          : vw >= 860
            ? 344 + safeInsets.left
            : 0;
        const bjTotalsRectLand = bjPlayerTotalsLive?.getBoundingClientRect();
        const bjTotalsWLand =
          bjTotalsRectLand && bjTotalsRectLand.width > 1
            ? Math.ceil(bjTotalsRectLand.width)
            : bjPlayerTotalsLive?.offsetWidth || 64;
        const basePeekLeft844 = Math.max(120, Math.min(268, Math.round(vw * 0.31)));
        const bjPeekLeftLand =
          vw < 860
            ? hasLiveLedgerRect && ledgerRightLand > basePeekLeft844 - 6
              ? Math.min(Math.round(vw * 0.44), ledgerRightLand + 12)
              : basePeekLeft844
            : Math.max(ledgerRightLand + 14, Math.max(364, Math.round(vw * 0.38)));
        const bjCenteredLeftLand = Math.round(vw * 0.5 - bjTotalsWLand * 0.5);
        const bjTotalsExplicitLeftLand = isBjDealerPeekLand
          ? bjPeekLeftLand
          : ledgerRightLand > 0 && bjCenteredLeftLand < ledgerRightLand + 14
            ? ledgerRightLand + 14
            : undefined;
        const centerLandEls: Array<{ selector: string; bottomPx: number; leftPx?: number }> = [
          { selector: '[data-testid="poker-squeeze-hint"]', bottomPx: 12 },
          { selector: '[data-testid="poker-hand-rank-pill"]', bottomPx: 10 },
          {
            selector: '[data-testid="bj-player-totals-row"]',
            bottomPx: bjTotalsBottomLand,
            ...(typeof bjTotalsExplicitLeftLand === 'number'
              ? { leftPx: bjTotalsExplicitLeftLand }
              : {}),
          },
          { selector: '[data-testid="bj-insurance-bar"]', bottomPx: 14 },
          { selector: '[data-testid="poker-sweat-whisper"]', bottomPx: pokerSweatBottomLand },
          { selector: '[data-testid="bj-peel-whisper"]', bottomPx: bjPeelBottomLand },
          { selector: '[data-testid="poker-staredown-hint"]', bottomPx: 52 },
          { selector: '[data-testid="poker-free-check-whisper"]', bottomPx: 54 },
          { selector: '[data-testid="poker-showdown-vs"]', bottomPx: 52 },
          { selector: '[data-testid="poker-rabbit-result"]', bottomPx: 62 },
          { selector: '[data-testid="bj-dealer-bust-banner"]', bottomPx: 8 },
          { selector: '[data-testid="hand-outcome-ceremony"]', bottomPx: 8 },
          { selector: '[data-testid="poker-spectator-callout"]', bottomPx: 58 },
          { selector: '[data-testid="bj-sidebet-win-burst"]', bottomPx: 56 },
          { selector: '[data-testid="bj-cut-card-whisper"]', bottomPx: 62 },
        ];
        for (const item of centerLandEls) {
          const el = casinoDockEl.querySelector<HTMLElement>(item.selector);
          if (!el) continue;
          el.style.position = 'fixed';
          if (typeof item.leftPx === 'number') {
            el.style.left = `${item.leftPx}px`;
            el.style.transform = 'none';
          } else {
            el.style.left = '50%';
            el.style.transform = 'translateX(-50%)';
          }
          el.style.bottom = `${item.bottomPx}px`;
        }
        // [Exec Driver 18_poker_4p_tv_spectate_0deg_l998.png P0 & Auditor BUG-C2-14] Park Landscape `[Skip to Next Hand ▸]`
        // compactly bottom-right (`0px` overlap over live Flop/Turn/River cards!).
        const skipBarLandEl = casinoDockEl.querySelector<HTMLElement>('[data-testid="poker-fold-skip-bar"]');
        if (skipBarLandEl) {
          skipBarLandEl.style.position = 'fixed';
          skipBarLandEl.style.left = 'auto';
          skipBarLandEl.style.right = 'max(12px, var(--safe-right, 0px))';
          skipBarLandEl.style.bottom = 'max(10px, var(--safe-bottom, 0px))';
          skipBarLandEl.style.transform = 'none';
        }
      } else if (isPortraitScreen) {
        casinoDockEl.style.position = 'fixed';
        casinoDockEl.style.inset =
          'auto 0 calc(var(--bottom-rail-height, calc(46px + var(--safe-bottom, 0px))) + 6px) 0';
        casinoDockEl.style.display = 'flex';
        casinoDockEl.style.flexDirection = 'column';
        casinoDockEl.style.alignItems = 'center';
        casinoDockEl.style.gap = '3px';
        // Clear any stale Landscape fixed overrides when rotating Portrait <-> Landscape
        casinoDockEl
          .querySelectorAll<HTMLElement>(
            '[data-testid="bj-player-totals-row"], [data-testid="bj-peel-whisper"], [data-testid="bj-insurance-bar"], [data-testid="poker-hand-rank-pill"], [data-testid="poker-sweat-whisper"], [data-testid="poker-fold-skip-bar"], [data-testid="hand-outcome-ceremony"], [data-testid="poker-spectator-callout"]',
          )
          .forEach((el) => {
            el.style.position = '';
            el.style.left = '';
            el.style.bottom = '';
            el.style.transform = '';
          });
      } else {
        casinoDockEl.style.position = 'fixed';
        casinoDockEl.style.inset = 'auto 0 calc(12px + var(--safe-bottom, env(safe-area-inset-bottom, 0px))) 0';
        casinoDockEl.style.display = 'flex';
        casinoDockEl.style.flexDirection = 'column';
        casinoDockEl.style.alignItems = 'center';
        casinoDockEl.style.gap = '6px';
        casinoDockEl
          .querySelectorAll<HTMLElement>(
            '[data-testid="bj-player-totals-row"], [data-testid="bj-peel-whisper"], [data-testid="bj-insurance-bar"], [data-testid="poker-hand-rank-pill"], [data-testid="poker-sweat-whisper"], [data-testid="poker-fold-skip-bar"], [data-testid="hand-outcome-ceremony"], [data-testid="poker-spectator-callout"]',
          )
          .forEach((el) => {
            el.style.position = '';
            el.style.left = '';
            el.style.bottom = '';
            el.style.transform = '';
          });
      }

      // [Q15 X-Ray Bleed Killer] Never allow `[data-testid="poker-fold-skip-bar"]` (`Rabbit Hunt` / `Flash Bluff`)
      // to sit buried behind Broadcast's `.bc-showdown` or ghost-bleed through expanded `.bc-showdown.is-xray-open`!
      // Hide cleanly while X-Ray is expanded, and float cleanly ABOVE collapsed `.bc-showdown` so `Rabbit Hunt` is clickable!
      const foldSkipBarEl = casinoDockEl.querySelector<HTMLElement>('[data-testid="poker-fold-skip-bar"]');
      if (foldSkipBarEl && typeof document !== 'undefined') {
        const liveShowdownEl = document.querySelector<HTMLElement>('[data-testid="bc-showdown-bar"], .bc-showdown');
        const liveShowdownRect =
          liveShowdownEl && !liveShowdownEl.hidden ? liveShowdownEl.getBoundingClientRect() : null;
        const isLiveXrayOpen = Boolean(
          liveShowdownEl &&
            !liveShowdownEl.hidden &&
            (liveShowdownEl.classList.contains('is-xray-open') ||
              Boolean(liveShowdownEl.querySelector('[data-testid="bc-xray-riffle"]'))),
        );
        if (isLiveXrayOpen) {
          foldSkipBarEl.style.display = 'none';
          foldSkipBarEl.classList.remove('is-above-showdown');
        } else if (liveShowdownRect && liveShowdownRect.height > 20 && vh > 0) {
          foldSkipBarEl.style.display = '';
          foldSkipBarEl.style.position = 'fixed';
          foldSkipBarEl.style.left = '50%';
          foldSkipBarEl.style.transform = 'translateX(-50%)';
          foldSkipBarEl.style.bottom = `${Math.max(12, Math.ceil(vh - liveShowdownRect.top) + 4)}px`;
          foldSkipBarEl.classList.add('is-above-showdown');
        } else {
          foldSkipBarEl.style.display = '';
          foldSkipBarEl.classList.remove('is-above-showdown');
        }
      }
    }

    const bjDealerAnchorEl = uiRoot.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]');
    if (bjDealerAnchorEl) {
      const dealerProj = projByPlayerId.get('dealer') ?? projByCompass.get('north');
      const dealerHead = dealerProj ? (dealerProj.safeHeadRect ?? dealerProj.headBounds) : null;
      const chatToggleEl =
        uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]') ??
        uiRoot.querySelector<HTMLElement>('[data-testid="chat-toggle-btn"]');
      const chatRect = chatToggleEl?.getBoundingClientRect();
      const chatRight =
        chatRect && chatRect.width > 1 && chatRect.left < vw * 0.35
          ? Math.ceil(chatRect.right) + 8
          : isLandscapeScreen
            ? 64
            : 12;
      const minSafeDealerLeft = isLandscapeScreen ? Math.max(64, chatRight) : 10;
      const badgeRectNow = bjDealerAnchorEl.getBoundingClientRect();
      const badgeW = Math.max(78, Math.ceil(badgeRectNow.width || 88));
      const badgeH = Math.max(24, Math.ceil(badgeRectNow.height || 26));
      const rightEdgeLimit = isPortraitScreen ? vw - badgeW - 10 : vw - badgeW - 14;
      // [rs2_04 & BUG-Q14-01] On Mobile Landscape Blackjack, top-bar chrome sits only at outer corners (`x < 60` & `x > vw-168`),
      // so center-sky `y >= 6px` on 4P tables lets `Dealer 2♠` park cleanly above Dealer's head without touching Cleo's face!
      const minSafeDealerTop = isPortraitScreen
        ? safeInsets.corniceBottom + 6
        : isLandscapeScreen
          ? state.visual.rivals.length >= 2
            ? 6
            : 12
          : 56;
      const maxSafeDealerTop = Math.max(minSafeDealerTop + 20, Math.round(vh * 0.42));

      // Guard against colliding with resolved North Dealer nameplate (`Cleo • Dealer` / `Hector • Dealer`),
      // Dealer head & chest/torso (`r6_06_360`), Broadcast `SHOE 308c` / Row-0 bug (`r6_07_844`),
      // `[💬]`, `[🏠]`, `[📹 TV ⚙]`, `[◎]` Table-Cam, and active chyrons/banter!
      const dealerBadgeObs: Array<{
        left: number;
        top: number;
        right: number;
        bottom: number;
        weight?: number;
      }> = [];
      let northDealerMedRect: { left: number; top: number; right: number; bottom: number } | null = null;
      for (const [anc, rect] of resolvedMedallionRects.entries()) {
        // [BUG-PLAY-08] Hard weight=80 (> dealerHead=30) + 6px pad so `Dealer J♣` NEVER sits on top of `Hector • Dealer`!
        dealerBadgeObs.push({
          left: rect.left - 6,
          top: rect.top - 4,
          right: rect.right + 6,
          bottom: rect.bottom + 4,
          weight: 80,
        });
        if (anc.dataset.seatCompass === 'north' || anc.querySelector('.seat-medallion--bj-dealer')) {
          northDealerMedRect = rect;
        }
      }
      // [Audio Live Catch live_bj_p448 + Exec Driver P0 02_bj_outcome_ceremony_p448]:
      // On Blackjack `hand_over` or `dealer_turn`, when North Dealer's onscreen nameplate (`Shelldon • Dealer • 17`)
      // is visible and already displays the revealed numeric total, suppress the duplicate floating `[Dealer 17]` badge!
      const liveDealerMedDom =
        northDealerMedRect !== null
          ? true
          : Boolean(
              uiRoot.querySelector<HTMLElement>(
                '.seat-medallion-anchor[data-seat-compass="north"]:not(.is-offscreen):not(.is-macro-hidden):not(.is-multifeed-hidden) .seat-medallion--bj-dealer',
              ),
            );
      const isDealerTotalAlreadyOnMedallion = Boolean(
        (liveDealerMedDom &&
          formatDealerRevealedTotalCompact(state.visual.blackjackHud?.dealerTotalLabel) !== null) ||
          // [Auditor BUG-S4-C3-11] Suppress floating `Dealer 8♣` during active Broadcast Diagonal Split / Split-Screen
          // so it NEVER sits across Cleo's forehead while `CLEO BUSTS (22)` owns the frame!
          (typeof document !== 'undefined' &&
            Boolean(
              document.querySelector(
                '[data-testid="bc-diagonal-split"]:not([hidden]), .bc-diagonal-split:not([hidden]), [data-testid="bc-split-screen-seam"]:not([hidden]), .bc-split-stage:not([hidden])',
              ),
            )),
      );
      bjDealerAnchorEl.classList.toggle('is-deduped-by-seat', isDealerTotalAlreadyOnMedallion);
      if (chatRect && chatRect.width > 1 && chatRect.height > 1) {
        dealerBadgeObs.push({
          left: chatRect.left - 6,
          top: chatRect.top - 6,
          right: chatRect.right + 6,
          bottom: chatRect.bottom + 6,
          weight: 80,
        });
      }
      if (typeof document !== 'undefined') {
        const pushDealerDomObs = (sel: string, extraPad = 4, weight = 1) => {
          const seen = new Set<HTMLElement>();
          document.querySelectorAll<HTMLElement>(sel).forEach((el) => seen.add(el));
          uiRoot.querySelectorAll<HTMLElement>(sel).forEach((el) => seen.add(el));
          for (const el of seen) {
            if (!el || el.hidden || el.classList.contains('is-hidden')) continue;
            const r = el.getBoundingClientRect();
            if (r.width > 1 && r.height > 1) {
              dealerBadgeObs.push({
                left: r.left - extraPad,
                top: r.top - extraPad,
                right: r.right + extraPad,
                bottom: r.bottom + extraPad,
                weight,
              });
            }
          }
        };
        // [R7 r6_07_844 & BUG-PLAY-01 & BUG-Q20-01] Explicitly guard Broadcast `SHOE 308c` / Row-0 bug, chyrons, banter,
        // Table-Cam, `[💬]` quick-react button (hard weight=80!), AND ALL side `.seat-edge-cue` / `.poker-wing-chip`!
        pushDealerDomObs('.quick-react-toggle, [data-testid="quick-react-toggle"]', 6, 80);
        pushDealerDomObs('[data-testid="bc-game-bug"]', 6, 20);
        pushDealerDomObs('[data-testid="bc-climax-chyron"], .bc-climax-chyron', 6, 24);
        pushDealerDomObs('[data-testid="bc-banter-rail"], [data-testid="bc-banter"], .bc-banter', 6, 80);
        pushDealerDomObs('[data-testid="table-cam-toggle"], .table-cam-toggle, [data-testid="table-cam-btn"], [data-testid="bc-table-cam-btn"], [data-testid="bc-tablecam-btn"], .bc-tablecam-btn', 8, 85);
        // [BUG-MARATHON-01 + Broadcast c7_01 + Stage 4] Hard-guard live Broadcast PiP monitor + caption/meta + Action Statement
        // so `Dealer 4♦` / `Dealer 20` NEVER sits behind a PiP caption or Broadcast Action Statement banner!
        pushDealerDomObs(
          '[data-testid="bc-pip-cam"], .bc-pip-cam, .bc-pip, .bc-pip-cam__caption, .bc-pip-cam__meta',
          8,
          95,
        );
        pushDealerDomObs('[data-testid="bc-action-statement"], .bc-action-statement', 6, 85);
        pushDealerDomObs('.bc-tv-stat-card, [data-testid="bc-tv-stat-card"], .bc-stat-pill, .bc-matchup-bumper', 8, 95);
        // [Auditor c2_01_bj_stmt_1.png] Protect EVERY live projected table card stack (especially Macro Card Reveal zoomed cards!)
        // so `Dealer 14` NEVER sits on top of Dealer's `4♥` / `J♥` pips!
        for (const tb of state.tableStackBounds ?? []) {
          if (Number.isFinite(tb.minX) && tb.maxX > tb.minX + 12 && tb.maxY > tb.minY + 12) {
            dealerBadgeObs.push({
              left: tb.minX - 6,
              top: tb.minY - 6,
              right: tb.maxX + 6,
              bottom: tb.maxY + 6,
              weight: 110,
            });
          }
        }
        if (isPortraitScreen) {
          // [BUG-P2-CLIP-03 + Stage 3 Safe-Top] Hard top-right Portrait `[◎]` Table-Cam exclusion guard
          // anchored cleanly to live `safeInsets.corniceBottom` so `Dealer 18` NEVER sits behind `[◎]` or PiP!
          dealerBadgeObs.push({
            left: vw - 64,
            top: safeInsets.corniceBottom - 6,
            right: vw,
            bottom: safeInsets.corniceBottom + 56,
            weight: 85,
          });
        }
        pushDealerDomObs('.seat-edge-cue:not(.is-hidden)', 6, 40);
        pushDealerDomObs('.poker-wing-chip:not([hidden])', 6, 40);
        pushDealerDomObs('[data-testid="pin-home"]', 4, 8);
        pushDealerDomObs('[data-testid="camera-view-btn"]', 4, 8);
        pushDealerDomObs('[data-testid="pin-folio"]', 4, 8);
        pushDealerDomObs('[data-testid="human-ledger-pill"]', 4, 8);
      }
      if (dealerHead && dealerHead.maxX > dealerHead.minX) {
        // Protect Dealer head (with small horizontal ear-tip inset strictly on ultra-narrow Portrait <= 420px
        // so `Dealer 5♣` can park cleanly in the open window beside Hector's ear rather than dropping onto his chest!)
        const narrowEarInset =
          isPortraitScreen && vw <= 420
            ? Math.min(8, Math.round((dealerHead.maxX - dealerHead.minX) * 0.06))
            : 0;
        dealerBadgeObs.push({
          left: dealerHead.minX + narrowEarInset - 4,
          top: dealerHead.minY - 4,
          right: dealerHead.maxX - narrowEarInset + 4,
          bottom: dealerHead.maxY + 4,
          weight: isPortraitScreen ? 120 : 40,
        });
        // [R7 r6_06_360 + Producer Photo #4 Shoulder Guard] Strictly protect Dealer's trunk/chest (`weight: 85`)
        // AND outer knit cardigan shoulders (`±10% vw`, `weight: 42` — always lower than head `120` so solver NEVER
        // bounces onto Hector's face, instead sliding cleanly to outer flank or just below shoulders above dealt cards!).
        const chestGuardBottom = Math.min(Math.round(vh * 0.43), dealerHead.maxY + Math.round(vh * 0.16));
        dealerBadgeObs.push({
          left: dealerHead.minX - 10,
          top: dealerHead.maxY,
          right: dealerHead.maxX + 10,
          bottom: chestGuardBottom,
          weight: 85,
        });
        if (isPortraitScreen) {
          const shoulderWingPad = Math.round(vw * 0.10);
          dealerBadgeObs.push({
            left: Math.max(0, dealerHead.minX - shoulderWingPad),
            top: dealerHead.maxY,
            right: Math.min(vw, dealerHead.maxX + shoulderWingPad),
            bottom: chestGuardBottom,
            weight: 42,
          });
        }
      }
      // [BUG-Q14-01 & r2_04] Guard EVERY visible non-dealer tablemate head (with +28px upper ear/crest margin!)
      // & torso from `seatProjections` so `Dealer Q♠` on 4P Landscape/Desktop Blackjack NEVER lands on Cleo's ears or face!
      for (const sp of state.seatProjections ?? []) {
        if (sp.isOffscreenLeft || sp.isOffscreenRight) continue;
        if (dealerProj && sp.playerId === dealerProj.playerId) continue;
        const sh = sp.safeHeadRect ?? sp.headBounds;
        if (!sh || sh.maxX <= sh.minX) continue;
        dealerBadgeObs.push({
          left: sh.minX - 6,
          top: Math.max(0, sh.minY - 28),
          right: sh.maxX + 6,
          bottom: sh.maxY + 6,
          weight: 55,
        });
        dealerBadgeObs.push({
          left: sh.minX - 8,
          top: sh.maxY,
          right: sh.maxX + 8,
          bottom: Math.min(Math.round(vh * 0.56), sh.maxY + Math.round(vh * 0.16)),
          weight: 25,
        });
      }
      if (isLandscapeScreen) {
        dealerBadgeObs.push(
          { left: 0, top: 0, right: Math.max(60, minSafeDealerLeft - 2), bottom: 96, weight: 8 },
          { left: Math.max(0, vw - 168), top: 0, right: vw, bottom: 56, weight: 8 },
          // Fallback guard for Landscape right-docked Broadcast `SHOE 308c` bug (`top: 52px; right: 8px`)!
          { left: Math.max(0, vw - 260), top: 48, right: vw, bottom: 84, weight: 20 },
        );
      } else if (isPortraitScreen) {
        dealerBadgeObs.push(
          { left: 0, top: 0, right: vw, bottom: safeInsets.corniceBottom + 2, weight: 95 },
          // [BUG-Q20-01 + Stage 3 Safe-Top] Hard-block top-left `[💬]` chat button zone below live cornice!
          { left: 0, top: 0, right: 66, bottom: safeInsets.corniceBottom + 54, weight: 85 },
          { left: Math.max(0, vw - 136), top: 0, right: vw, bottom: safeInsets.corniceBottom + 2, weight: 95 },
        );
      } else {
        dealerBadgeObs.push(
          { left: 0, top: 0, right: Math.min(280, Math.round(vw * 0.25)), bottom: 60, weight: 8 },
          { left: 0, top: 52, right: 58, bottom: 106, weight: 8 },
          { left: Math.max(0, vw - 172), top: 0, right: vw, bottom: 60, weight: 8 },
          { left: Math.max(0, vw - 280), top: 48, right: vw, bottom: 86, weight: 20 },
        );
      }

      // Compute safe above-cards band for Blackjack Macro Card Reveal (`c2_01_bj_stmt_1.png`), where cards zoom large
      // across the center felt and `dealerHead` may be zoomed off-screen or cropped above the top edge.
      const tableCardTops = (state.tableStackBounds ?? [])
        .filter(
          (tb) =>
            Number.isFinite(tb.minY) &&
            tb.maxX - tb.minX > 24 &&
            tb.maxY - tb.minY > 24 &&
            tb.minY > safeInsets.corniceBottom &&
            tb.minY < vh * 0.65,
        )
        .map((tb) => tb.minY);
      const minMacroCardTop = tableCardTops.length > 0 ? Math.min(...tableCardTops) : null;
      const liveStmtElForDealer =
        typeof document !== 'undefined'
          ? document.querySelector<HTMLElement>('[data-testid="bc-action-statement"]:not([hidden])')
          : null;
      const liveStmtRectForDealer =
        liveStmtElForDealer && liveStmtElForDealer.getBoundingClientRect().height > 1
          ? liveStmtElForDealer.getBoundingClientRect()
          : null;
      const macroTopCorridorY =
        liveStmtRectForDealer !== null
          ? Math.max(minSafeDealerTop, Math.ceil(liveStmtRectForDealer.bottom + 8))
          : minSafeDealerTop + 6;
      const aboveMacroCardsY =
        minMacroCardTop !== null
          ? Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.floor(minMacroCardTop - badgeH - 10)))
          : macroTopCorridorY;
      const isMacroCardZoom =
        isPortraitScreen &&
        (liveStmtRectForDealer !== null ||
          (state.tableStackBounds ?? []).some(
            (tb) => tb.maxX - tb.minX >= vw * 0.28 || tb.maxY - tb.minY >= vh * 0.24,
          ));

      if (dealerHead && dealerHead.maxX > dealerHead.minX && !isMacroCardZoom) {
        const rightOfHeadX = Math.max(
          minSafeDealerLeft,
          Math.min(rightEdgeLimit, Math.ceil(dealerHead.maxX + 10)),
        );
        const leftOfHeadX = Math.max(
          minSafeDealerLeft,
          Math.min(rightEdgeLimit, Math.floor(dealerHead.minX - badgeW - 10)),
        );
        const topNearDealerY = Math.max(
          minSafeDealerTop,
          Math.min(Math.round(vh * 0.30), Math.round(dealerHead.minY + 12)),
        );
        const belowBugY = Math.max(minSafeDealerTop, isLandscapeScreen ? 88 : minSafeDealerTop + 26);
        const aboveHeadSafeY = Math.floor(dealerHead.minY - badgeH - 6);
        const centeredAboveDealerX = Math.max(
          minSafeDealerLeft,
          Math.min(rightEdgeLimit, Math.round((dealerHead.minX + dealerHead.maxX - badgeW) * 0.5)),
        );
        const isMultiSeatLandBj = isLandscapeScreen && state.visual.rivals.length >= 2;
        const dealerCandidates: Array<{ left: number; top: number }> = [
          // [BUG-Q14-01 & r2_04] On Multi-Seat Landscape Blackjack (4P), pair `Dealer Q♠` tightly beside
          // `♦ Shelldon • Dealer` (right sky pocket FIRST, then left sky pocket, then directly above Dealer head)
          // so it reads as ONE unified Dealer pair instead of drifting 350px left over Cleo's forehead!
          ...(isMultiSeatLandBj && northDealerMedRect
            ? [
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.right + 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.right + 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.bottom + 4))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.left - badgeW - 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
              ]
            : []),
          ...(isMultiSeatLandBj
            ? [
                {
                  left: centeredAboveDealerX,
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, aboveHeadSafeY)),
                },
                { left: centeredAboveDealerX, top: minSafeDealerTop },
                { left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, centeredAboveDealerX + 24)), top: minSafeDealerTop },
                { left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, centeredAboveDealerX - 24)), top: minSafeDealerTop },
              ]
            : []),
          // [rs2_04] On Landscape, pair `Dealer 5♥` snugly directly underneath (or beside) `Hector • Dealer` FIRST
          // so the two Dealer labels read as ONE unified anchored pair instead of drifting apart into empty carpet!
          ...(isLandscapeScreen && northDealerMedRect
            ? [
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.left))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.bottom + 6))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.right + 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.left - badgeW - 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
              ]
            : []),
          // [BUG-P2-G2-08] On Portrait Blackjack when Dealer's giant head touches the cornice (`dealerHead.minY < 84`),
          // anchor `Dealer J♠` cleanly in `04a`'s verified open outer-left shoulder pocket (`left = minSafeDealerLeft`,
          // `top = dealerHead.maxY + 8`, strictly off Hector's brow, ear, AND trunk, symmetrically opposite `Hector • Dealer` on the right)!
          ...(isPortraitScreen && dealerHead.minY < safeInsets.corniceBottom + 32
            ? [
                {
                  left: minSafeDealerLeft,
                  top: Math.max(safeInsets.corniceBottom + 56, Math.min(maxSafeDealerTop, Math.round(dealerHead.maxY + 8))),
                },
                {
                  left: minSafeDealerLeft,
                  top: Math.max(safeInsets.corniceBottom + 56, Math.min(maxSafeDealerTop, Math.round(dealerHead.maxY + 24))),
                },
                {
                  left: rightEdgeLimit,
                  top: Math.max(safeInsets.corniceBottom + 56, Math.min(maxSafeDealerTop, Math.round(dealerHead.maxY + 8))),
                },
                {
                  left: minSafeDealerLeft,
                  top: Math.max(safeInsets.corniceBottom + 56, Math.min(maxSafeDealerTop, Math.round(vh * 0.35))),
                },
              ]
            : []),
          ...(isPortraitScreen && dealerHead.minY >= safeInsets.corniceBottom + 32 && northDealerMedRect && northDealerMedRect.top < safeInsets.corniceBottom + 44
            ? [
                {
                  left: Math.max(68, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.right + 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
              ]
            : []),
          ...(isPortraitScreen
            ? [{ left: rightEdgeLimit, top: Math.max(minSafeDealerTop, safeInsets.corniceBottom + 54) }]
            : []),
          { left: rightOfHeadX, top: topNearDealerY },
          { left: leftOfHeadX, top: topNearDealerY },
          { left: rightEdgeLimit, top: topNearDealerY },
          ...(!isMultiSeatLandBj ? [{ left: minSafeDealerLeft, top: topNearDealerY }] : []),
          { left: rightOfHeadX, top: belowBugY },
          { left: leftOfHeadX, top: belowBugY },
          { left: rightEdgeLimit, top: belowBugY },
          { left: minSafeDealerLeft, top: belowBugY },
          { left: rightEdgeLimit, top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(dealerHead.minY + 42))) },
          { left: minSafeDealerLeft, top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(dealerHead.minY + 42))) },
          { left: rightEdgeLimit, top: minSafeDealerTop + 4 },
          { left: minSafeDealerLeft, top: Math.max(minSafeDealerTop, isPortraitScreen ? 102 : minSafeDealerTop + 4) },
          ...(aboveHeadSafeY >= minSafeDealerTop
            ? [
                {
                  left: Math.max(
                    minSafeDealerLeft,
                    Math.min(rightEdgeLimit, Math.round((dealerHead.minX + dealerHead.maxX - badgeW) * 0.5)),
                  ),
                  top: aboveHeadSafeY,
                },
                { left: rightEdgeLimit, top: aboveHeadSafeY },
                { left: minSafeDealerLeft, top: Math.max(isPortraitScreen ? 102 : minSafeDealerTop, aboveHeadSafeY) },
              ]
            : []),
          // Priority 2: Paired cleanly beside or cleanly below `Hector • Dealer` nameplate (only if clear of head & chest!)
          ...(northDealerMedRect
            ? [
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.right + 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.left - badgeW - 8))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.top))),
                },
                {
                  left: Math.max(minSafeDealerLeft, Math.min(rightEdgeLimit, Math.round(northDealerMedRect.left))),
                  top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(northDealerMedRect.bottom + 6))),
                },
              ]
            : []),
          // Priority 3: Lower outer window flanks strictly outside Dealer's chest/shoulders (NEVER centered on chest!)
          {
            left: minSafeDealerLeft,
            top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(vh * 0.42))),
          },
          {
            left: rightEdgeLimit,
            top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(vh * 0.42))),
          },
          {
            left: rightEdgeLimit,
            top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(dealerHead.maxY + 8))),
          },
          {
            left: minSafeDealerLeft,
            top: Math.max(minSafeDealerTop, Math.min(maxSafeDealerTop, Math.round(dealerHead.maxY + 8))),
          },
        ];
        let pickedDealerPos = dealerCandidates[0];
        let bestDealerOv = Infinity;
        for (const cand of dealerCandidates) {
          const cr = {
            left: cand.left,
            top: cand.top,
            right: cand.left + badgeW,
            bottom: cand.top + badgeH,
          };
          let ov = 0;
          for (const ob of dealerBadgeObs) {
            const ox = Math.max(0, Math.min(cr.right, ob.right + 4) - Math.max(cr.left, ob.left - 4));
            const oy = Math.max(0, Math.min(cr.bottom, ob.bottom + 4) - Math.max(cr.top, ob.top - 4));
            ov += ox * oy * (ob.weight ?? 1);
          }
          if (ov === 0) {
            pickedDealerPos = cand;
            bestDealerOv = 0;
            break;
          }
          if (ov < bestDealerOv) {
            bestDealerOv = ov;
            pickedDealerPos = cand;
          }
        }
        bjDealerAnchorEl.style.setProperty('left', `${pickedDealerPos.left}px`, 'important');
        bjDealerAnchorEl.style.setProperty('right', 'auto', 'important');
        bjDealerAnchorEl.style.setProperty('top', `${pickedDealerPos.top}px`, 'important');
      } else if (isPortraitScreen && isMacroCardZoom) {
        // [Auditor c2_01_bj_stmt_1.png] Portrait Blackjack Macro Card Reveal / off-screen Dealer head:
        // park `Dealer 14` cleanly in the upper dark margin STRICTLY ABOVE the zoomed cards (`0px` on `4♥`/`J♥`!)
        const centeredMacroX = Math.max(
          minSafeDealerLeft,
          Math.min(rightEdgeLimit, Math.round((vw - badgeW) * 0.5)),
        );
        const macroCandidates: Array<{ left: number; top: number }> = [
          { left: centeredMacroX, top: macroTopCorridorY },
          { left: minSafeDealerLeft, top: macroTopCorridorY },
          { left: rightEdgeLimit, top: macroTopCorridorY },
          { left: centeredMacroX, top: aboveMacroCardsY },
          { left: minSafeDealerLeft, top: aboveMacroCardsY },
          { left: rightEdgeLimit, top: aboveMacroCardsY },
          { left: minSafeDealerLeft, top: minSafeDealerTop + 4 },
          { left: rightEdgeLimit, top: minSafeDealerTop + 4 },
        ];
        let pickedMacroPos = macroCandidates[0];
        let bestMacroOv = Infinity;
        for (const cand of macroCandidates) {
          const cr = {
            left: cand.left,
            top: cand.top,
            right: cand.left + badgeW,
            bottom: cand.top + badgeH,
          };
          let ov = 0;
          for (const ob of dealerBadgeObs) {
            const ox = Math.max(0, Math.min(cr.right, ob.right + 4) - Math.max(cr.left, ob.left - 4));
            const oy = Math.max(0, Math.min(cr.bottom, ob.bottom + 4) - Math.max(cr.top, ob.top - 4));
            ov += ox * oy * (ob.weight ?? 1);
          }
          if (ov === 0) {
            pickedMacroPos = cand;
            bestMacroOv = 0;
            break;
          }
          if (ov < bestMacroOv) {
            bestMacroOv = ov;
            pickedMacroPos = cand;
          }
        }
        bjDealerAnchorEl.style.setProperty('left', `${pickedMacroPos.left}px`, 'important');
        bjDealerAnchorEl.style.setProperty('right', 'auto', 'important');
        bjDealerAnchorEl.style.setProperty('top', `${pickedMacroPos.top}px`, 'important');
      } else if (isLandscapeScreen) {
        bjDealerAnchorEl.style.setProperty('left', `${minSafeDealerLeft}px`, 'important');
        bjDealerAnchorEl.style.setProperty('right', 'auto', 'important');
      }
    }

    // 4c. Dock `.bc-banter` in the safe upper-mid broadcast corridor — HARD 0px overlap with hand cards, medallions, rival card fans & Wild-8 compass!
    const banterEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]')
        : null;
    if (banterEl) {
      const prevLockedSig = banterEl.dataset.lockedPlacementSig ?? '';
      const prevLockedLeft = Number.parseFloat(banterEl.style.left || '');
      const prevLockedTop = Number.parseFloat(banterEl.style.top || '');
      const prevLockedMaxW = banterEl.style.maxWidth || '';

      banterEl.style.top = '';
      banterEl.style.bottom = '';
      banterEl.style.left = '';
      banterEl.style.right = '';
      banterEl.style.maxWidth = '';
      banterEl.style.transform = '';

      let bRect = banterEl.getBoundingClientRect();
      let bw = Math.max(180, Math.ceil(bRect.width || banterEl.offsetWidth || 280));
      let bh = Math.max(42, Math.ceil(bRect.height || banterEl.offsetHeight || 54));

      type BoxRect = { left: number; top: number; right: number; bottom: number };
      const topObs: BoxRect[] = [];
      const addRectIfVisible = (list: BoxRect[], el: HTMLElement | null) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          list.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
      };
      const addTopBarRectIfVisible = (el: HTMLElement | null) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        // Only treat controls genuinely docked in the upper viewport band as top-bar obstacles
        // (on Desktop 1280x800 and Landscape, quick-react/Cards/Hint/Log live in the bottom bar!).
        // [BUG-RM4-06] Account for `.bc-banter__speaker` protruding 15px above `.bc-banter`'s top brass rim (`+16px` bottom guard)
        // so `CLEO · CUNNING` NEVER kisses `You · 0 pts Deadwood: 67 pts` on Desktop 1280x800 Gin!
        if (r.width > 1 && r.height > 1 && r.top < vh * 0.35 && r.bottom < vh * 0.4) {
          const speakerProtrusionPad = isDesktopScreen ? 22 : 0;
          topObs.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom + speakerProtrusionPad });
        }
      };
      for (const tid of [
        'pin-home',
        'quick-react-toggle',
        'console-pairs-tracker',
        'console-hint',
        'console-log',
        'camera-view-btn',
        'pin-folio',
      ]) {
        addTopBarRectIfVisible(uiRoot.querySelector<HTMLElement>(`[data-testid="${tid}"]`));
      }
      addTopBarRectIfVisible(uiRoot.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]'));
      addTopBarRectIfVisible(document.querySelector<HTMLElement>('[data-testid="bc-game-bug"]'));
      addTopBarRectIfVisible(document.querySelector<HTMLElement>('[data-testid="bc-settings-btn"]'));

      // Track active top-center Climax Chyron (`MOON WATCH`, `FINAL SHOWDOWN`, etc.) explicitly so Desktop/Portrait banter NEVER collides with it!
      const chyronObs: BoxRect[] = [];
      addRectIfVisible(chyronObs, document.querySelector<HTMLElement>('[data-testid="bc-climax-chyron"]'));

      const medObs: BoxRect[] = [];
      const medByCompass = new Map<SeatCompass, BoxRect>();
      uiRoot.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        if (anc.classList.contains('is-offscreen')) return;
        const resolvedBox = resolvedMedallionRects.get(anc);
        if (resolvedBox && resolvedBox.right > resolvedBox.left + 1) {
          medObs.push(resolvedBox);
          const comp = (anc.dataset.seatCompass ?? 'north') as SeatCompass;
          medByCompass.set(comp, resolvedBox);
          return;
        }
        const plate = anc.querySelector<HTMLElement>('.seat-medallion__plate') ?? anc;
        const r = plate.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          medObs.push(box);
          const comp = (anc.dataset.seatCompass ?? 'north') as SeatCompass;
          medByCompass.set(comp, box);
        }
      });
      uiRoot.querySelectorAll<HTMLElement>('.seat-edge-cue').forEach((cue) => {
        if (cue.classList.contains('is-hidden') || cue.classList.contains('is-yielded')) return;
        const plate = cue.querySelector<HTMLElement>('.seat-edge-cue__plate') ?? cue;
        addRectIfVisible(medObs, plate);
      });

      const visibleProjs = (state.seatProjections ?? []).filter(
        (p) => !p.isOffscreenLeft && !p.isOffscreenRight,
      );
      // Use full un-eroded `safeHeadRect` + generous halo so upper-left banter NEVER grazes Hank's forehead or tall mule ears!
      const headObs: BoxRect[] = visibleProjs.map((p) => {
        const s = p.safeHeadRect ?? p.headBounds;
        return {
          left: s.minX - 10,
          top: Math.max(0, s.minY - 10),
          right: s.maxX + 10,
          bottom: s.maxY + 8,
        };
      });
      // Protect rival torso & held card fan directly below each visible rival's head (using Graphics' real `heldFanRect` when present!).
      // Classic War rivals play from a tabletop deck stack rather than a wide hand fan, so omit the synthetic fallback box in War!
      const rivalHandObs: BoxRect[] = visibleProjs.flatMap((p) => {
        if (p.heldFanRect) {
          return [
            {
              left: p.heldFanRect.minX - 6,
              top: Math.max(0, p.heldFanRect.minY - 6),
              right: p.heldFanRect.maxX + 6,
              bottom: p.heldFanRect.maxY + 6,
            },
          ];
        }
        if (state.visual.gameId === 'classic_war') {
          return [];
        }
        const s = p.safeHeadRect ?? p.headBounds;
        return [
          {
            left: s.minX - 24,
            top: s.maxY,
            right: s.maxX + 24,
            bottom: Math.min(s.maxY + Math.round(vh * 0.14), Math.round(vh * 0.42)),
          },
        ];
      });

      const centerStackObs: BoxRect[] = (state.tableStackBounds ?? [])
        .filter((s) => Number.isFinite(s.minX) && s.maxX > s.minX + 6)
        .map((s) => {
          const isWarStack = state.visual.gameId === 'classic_war' || s.stackId.startsWith('war-');
          return {
            left: s.minX - (isWarStack ? 22 : 6),
            top: Math.max(0, s.minY - (isWarStack ? 46 : 24)),
            right: s.maxX + (isWarStack ? 22 : 6),
            bottom: s.maxY + (isWarStack ? 42 : 12),
          };
        });
      const hasRealBanterTableStackBounds = centerStackObs.length > 0;
      // Include projected center felt targets (Stock / Discard / starter 2♣ / War clash) so banter NEVER lands on cards!
      const banterCardHalfW = Math.round(vw * (isPortraitScreen ? 0.12 : 0.055));
      const banterCardHalfH = Math.round(vh * (isPortraitScreen ? 0.072 : 0.085));
      for (const pt of state.projectedTargets ?? []) {
        if (pt.kind !== 'pond' && pt.kind !== 'center_card' && pt.kind !== 'table_stack') continue;
        if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        if (hasRealBanterTableStackBounds && (pt.kind === 'pond' || pt.kind === 'table_stack')) continue;
        centerStackObs.push({
          left: pt.x - banterCardHalfW,
          top: Math.max(0, pt.y - banterCardHalfH),
          right: pt.x + banterCardHalfW,
          bottom: pt.y + banterCardHalfH,
        });
      }
      // On Portrait Classic War, guard ALL War draw decks, circular counter medallions (bottom-left player green chip 22/27 & 32 deck + right CPU deck),
      // and the center clash zone so Hank's banter chyron NEVER stamps over player chips, deck stacks, or clash cards!
      if (isPortraitScreen && state.visual.gameId === 'classic_war') {
        centerStackObs.push(
          {
            left: 4,
            top: Math.round(vh * 0.62),
            right: Math.round(vw * 0.56),
            bottom: Math.round(vh * 0.90),
          },
          {
            left: Math.round(vw * 0.14),
            top: Math.round(vh * 0.50),
            right: Math.round(vw * 0.86),
            bottom: Math.round(vh * 0.72),
          },
          {
            left: Math.round(vw * 0.56),
            top: Math.round(vh * 0.43),
            right: vw - 4,
            bottom: Math.round(vh * 0.62),
          },
        );
      } else if (
        !hasRealBanterTableStackBounds &&
        isPortraitScreen &&
        state.visual.gameId === 'go_fish' &&
        state.visual.pond.visible &&
        state.visual.pond.count > 0
      ) {
        // Guard the true splayed Go Fish Pond (~63%-76% vh) when real `tableStackBounds` are absent!
        centerStackObs.push({
          left: Math.round(vw * 0.12),
          top: Math.round(vh * 0.628),
          right: Math.round(vw * 0.88),
          bottom: Math.round(vh * 0.765),
        });
      } else if (
        !hasRealBanterTableStackBounds &&
        isPortraitScreen &&
        state.visual.gameId === 'hearts' &&
        state.visual.centerCards.length > 0
      ) {
        // Guard played Hearts trick cards (`3♦`, `5♦`, etc.) when real `tableStackBounds` are absent!
        centerStackObs.push({
          left: Math.round(vw * 0.14),
          top: Math.round(vh * 0.425),
          right: Math.round(vw * 0.86),
          bottom: Math.round(vh * 0.625),
        });
      } else if (
        !hasRealBanterTableStackBounds &&
        isPortraitScreen &&
        (state.visual.gameId === 'crazy_eights' || state.visual.gameId === 'gin_rummy')
      ) {
        // Guard Crazy Eights starter 2♣ / Stock and Gin Rummy Stock/Discard ONLY when real `tableStackBounds`
        // are absent — on Phase 2 Cam-B Overhead (`p2q8_09`), real `tableStackBounds` leave the open lower green
        // felt valley (`y = 455..535`) clear so Jinx's banter NEVER blindfolds Jinx's eyes!
        centerStackObs.push({
          left: Math.round(vw * 0.14),
          top: Math.round(vh * 0.50),
          right: Math.round(vw * 0.86),
          bottom: Math.round(vh * 0.665),
        });
      }

      const whisperObs: BoxRect[] = [];
      if (!isTableCam && !isShowdown) {
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="wild-suit-petals"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="poker-action-dock"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="bj-wager-dock"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="bj-action-dock"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]'));
      }
      const camBtnObs: BoxRect[] = [];
      addRectIfVisible(camBtnObs, tableCamBtn);
      addRectIfVisible(
        camBtnObs,
        typeof document !== 'undefined'
          ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-tally"]')
          : null,
      );

      const defaultTopFloor = isPortraitScreen
        ? safeInsets.corniceBottom + 4
        : isLandscapeScreen
          ? 46
          : 58;
      const safeTopFloor = Math.min(
        Math.round(vh * 0.25),
        topObs.reduce((mx, o) => Math.max(mx, Math.ceil(o.bottom) + 6), defaultTopFloor),
      );
      const padX = isPortraitScreen ? 10 : 16;

      const speakerCompass = (banterEl.dataset.seatCompass ?? 'north') as SeatCompass;
      const speakerProj = (state.seatProjections ?? []).find((p) => p.compass === speakerCompass);
      const isOffscreenSideSpeaker = Boolean(
        isPortraitScreen &&
          (speakerCompass === 'west' || speakerCompass === 'east') &&
          speakerProj &&
          (speakerProj.isOffscreenLeft || speakerProj.isOffscreenRight),
      );
      if (isOffscreenSideSpeaker) {
        banterEl.dataset.offscreenSide = speakerCompass;
      } else {
        delete banterEl.dataset.offscreenSide;
      }
      const speakerMed = medByCompass.get(speakerCompass);
      const westMed = medByCompass.get('west');
      const eastMed = medByCompass.get('east');
      const northMed = medByCompass.get('north');
      const whisperTop = whisperObs.length > 0 ? Math.min(...whisperObs.map((w) => w.top)) : minHandY;

      const ovArea = (a: BoxRect, list: BoxRect[], pad = 0): number => {
        let sum = 0;
        for (const b of list) {
          const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
          const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
          sum += ox * oy;
        }
        return sum;
      };

      // Anti-teleport stability guard: if the SAME banter line already sits in a 0px-collision optical lane
      // on the same viewport/camera mode, preserve its exact locked anchor instead of hijacking top/left every RAF frame!
      const currentBanterSig = `${banterEl.dataset.banterId ?? ''}|${speakerCompass}|${(banterEl.textContent ?? '').trim().slice(0, 64)}|${vw}x${vh}|${state.cameraMode ?? 'eye_level'}|${isTableCam ? 1 : 0}|${Math.round(minHandY / 16)}|${medObs.length}`;
      if (
        prevLockedSig &&
        prevLockedSig === currentBanterSig &&
        Number.isFinite(prevLockedLeft) &&
        Number.isFinite(prevLockedTop)
      ) {
        const prevW = prevLockedMaxW ? Math.min(bw, Number.parseInt(prevLockedMaxW, 10) || bw) : bw;
        const parsedLockedH = Number.parseFloat(banterEl.dataset.lockedHeight || '');
        const prevH = Number.isFinite(parsedLockedH) && parsedLockedH > 0 ? Math.max(bh, parsedLockedH) : bh;
        const lockedBox: BoxRect = {
          left: prevLockedLeft,
          top: prevLockedTop,
          right: prevLockedLeft + prevW,
          bottom: prevLockedTop + prevH,
        };
        const lockedStillClean =
          prevLockedLeft >= padX &&
          prevLockedLeft + prevW <= vw - padX &&
          prevLockedTop >= (isLandscapeScreen ? 6 : safeInsets.corniceBottom + 2) &&
          prevLockedTop + prevH <= vh - 10 &&
          ovArea(lockedBox, headObs, 4) === 0 &&
          ovArea(lockedBox, rivalHandObs, 2) === 0 &&
          ovArea(lockedBox, centerStackObs, 4) === 0 &&
          ovArea(lockedBox, validHandRects, 6) === 0 &&
          ovArea(lockedBox, whisperObs, 6) === 0 &&
          ovArea(lockedBox, chyronObs, 6) === 0 &&
          ovArea(lockedBox, topObs, 2) === 0 &&
          ovArea(lockedBox, medObs, 2) === 0;
        if (lockedStillClean) {
          banterEl.style.left = `${Math.round(prevLockedLeft)}px`;
          banterEl.style.top = `${Math.round(prevLockedTop)}px`;
          banterEl.style.right = 'auto';
          banterEl.style.bottom = 'auto';
          banterEl.style.maxWidth = prevLockedMaxW;
          banterEl.style.transform = 'none';
          return;
        }
      }

      const maxRivalHeadAndFanBottom = Math.max(
        headObs.reduce((mx, h) => Math.max(mx, Math.ceil(h.bottom)), 0),
        rivalHandObs.reduce((mx, h) => Math.max(mx, Math.ceil(h.bottom)), 0),
      );
      const minRivalHeadTop =
        headObs.length > 0 ? Math.min(...headObs.map((h) => Math.floor(h.top))) : vh;

      const solveBanterSlot = (boxW: number, boxH: number) => {
        const viewportBottomCap = Math.max(safeTopFloor, vh - boxH - 12);
        const portraitWarSkyCeiling =
          isPortraitScreen && state.visual.gameId === 'classic_war'
            ? Math.max(safeTopFloor, Math.floor(vh * 0.50 - boxH - 6))
            : viewportBottomCap;
        const maxAllowedTop = Math.min(
          viewportBottomCap,
          portraitWarSkyCeiling,
          validHandRects.length > 0 && minHandY < vh
            ? Math.max(safeTopFloor, Math.floor(minHandY - boxH - 10))
            : Math.max(safeTopFloor, vh - boxH - 76),
        );
        const clampBX = (x: number) => Math.max(padX, Math.min(vw - padX - boxW, Math.round(x)));
        const clampBY = (y: number, minTopOverride?: number) =>
          Math.max(minTopOverride ?? safeTopFloor, Math.min(maxAllowedTop, Math.round(y)));

        const candidates: Array<{ left: number; top: number; bias: number }> = [];
        const addCand = (lx: number, ty: number, bias: number, minTopOverride?: number) => {
          candidates.push({ left: clampBX(lx), top: clampBY(ty, minTopOverride), bias });
        };

        if (!isPortraitScreen && !isLandscapeScreen) {
          // Desktop (>= 960x600): when a top-center chyron (`MOON WATCH` etc.) is active, push banter STRICTLY to open left/right sky corridors (`x <= 340` or `x >= 920`) so 0px EVER collides!
          const hasActiveChyron = chyronObs.length > 0;
          const leftCorridorX = 16;
          const rightCorridorX = Math.max(920, vw - boxW - 16);
          addCand(leftCorridorX, safeTopFloor, 0);
          if (!hasActiveChyron) {
            addCand((vw - boxW) * 0.5, 12, 2, 12);
            addCand((vw - boxW) * 0.5, safeTopFloor, 3);
          }
          addCand(rightCorridorX, safeTopFloor, 5);
          if (westMed) addCand(leftCorridorX, westMed.bottom + 28, 6);
          if (eastMed) addCand(rightCorridorX, eastMed.bottom + 28, 8);
          if (northMed) addCand((vw - boxW) * 0.5, northMed.bottom + 28, 9);
          if (hasActiveChyron) {
            addCand(leftCorridorX, Math.min(Math.round(vh * 0.24), maxAllowedTop), 10);
            addCand(rightCorridorX, Math.min(Math.round(vh * 0.24), maxAllowedTop), 11);
          }
          addCand(leftCorridorX, Math.min(Math.round(vh * 0.36), maxAllowedTop), 14);
          addCand(rightCorridorX, Math.min(Math.round(vh * 0.36), maxAllowedTop), 18);
          addCand(leftCorridorX, Math.min(Math.round(vh * 0.54), maxAllowedTop), 22);
          addCand(rightCorridorX, Math.min(Math.round(vh * 0.54), maxAllowedTop), 24);
        } else if (isLandscapeScreen) {
          // Mobile Landscape (844x390 — e.g. `act06_hearts_844`):
          // NEVER stamp banter onto rival eyes/faces/held fans! Prioritize open top sky strip (y=6..14),
          // open inter-rival window gaps (between West/North & North/East), clean lower-felt ribbon below fans,
          // and open left/right bottom wings clear of the centered foreground human hand!
          const speakerHead = speakerProj ? (speakerProj.safeHeadRect ?? speakerProj.headBounds) : null;
          const sortedHeadsX = [...headObs].sort((a, b) => a.left - b.left);
          const interGapXs: number[] = [];
          for (let gi = 0; gi < sortedHeadsX.length - 1; gi += 1) {
            const gapLeft = sortedHeadsX[gi].right + 4;
            const gapRight = sortedHeadsX[gi + 1].left - 4;
            if (gapRight - gapLeft >= Math.min(boxW * 0.65, 116)) {
              interGapXs.push(Math.round((gapLeft + gapRight - boxW) * 0.5));
            }
          }
          const addLandFeltOrWingCand = (lx: number, ty: number, bias: number) => {
            const maxWingY = Math.max(safeTopFloor, vh - boxH - 50);
            const clampedY = Math.max(6, Math.min(maxWingY, Math.round(ty)));
            candidates.push({ left: clampBX(lx), top: clampedY, bias });
          };
          // Priority A: open upper sky strip (`y = 6..12`) clear of `[🏠]` left & `[📹 TV ⚙]` right
          addCand((vw - boxW) * 0.5, 6, 0, 6);
          for (const gx of interGapXs) {
            addCand(gx, 6, 1, 6);
            addCand(gx, 16, 2, 6);
            addCand(gx, safeTopFloor, 3);
          }
          addCand(vw * 0.24, 6, 2, 6);
          addCand(vw * 0.76 - boxW, 6, 2, 6);
          // Priority B: open window flanks beside speaking rival
          if (speakerCompass === 'west') {
            if (speakerHead) {
              addCand(speakerHead.maxX + 10, 6, 1, 6);
              addCand(speakerHead.maxX + 10, safeTopFloor, 4);
            }
            addCand(vw * 0.28, safeTopFloor, 6);
            if (westMed) addCand(14, westMed.bottom + 6, 7);
            addCand((vw - boxW) * 0.5, safeTopFloor, 8);
            addCand(vw - boxW - 14, safeTopFloor, 10);
          } else if (speakerCompass === 'east') {
            if (speakerHead) {
              addCand(speakerHead.minX - boxW - 10, 6, 1, 6);
              addCand(speakerHead.minX - boxW - 10, safeTopFloor, 4);
            }
            addCand(vw * 0.72 - boxW, safeTopFloor, 6);
            if (eastMed) addCand(vw - boxW - 14, eastMed.bottom + 6, 7);
            addCand((vw - boxW) * 0.5, safeTopFloor, 8);
            addCand(14, safeTopFloor, 10);
          } else {
            if (speakerHead) {
              addCand(speakerHead.maxX + 10, 6, 1, 6);
              addCand(speakerHead.minX - boxW - 10, 6, 2, 6);
              addCand(speakerHead.maxX + 10, safeTopFloor, 4);
              addCand(speakerHead.minX - boxW - 10, safeTopFloor, 5);
            }
            addCand((vw - boxW) * 0.5, safeTopFloor, 6);
            addCand(vw * 0.28, safeTopFloor, 7);
            addCand(vw * 0.72 - boxW, safeTopFloor, 8);
            addCand(14, safeTopFloor, 9);
            addCand(vw - boxW - 14, safeTopFloor, 10);
          }
          // Priority C: clean lower-felt ribbon strictly BELOW rival heads/fans and open left/right bottom wings
          // clear of the centered foreground human hand (scoring penalizes any hand overlap cleanly!)
          if (maxRivalHeadAndFanBottom > 0) {
            const lowerFeltY = maxRivalHeadAndFanBottom + 4;
            const tightAboveHandY =
              validHandRects.length > 0 && minHandY < vh
                ? Math.max(lowerFeltY, Math.floor(minHandY - boxH - 4))
                : lowerFeltY;
            addLandFeltOrWingCand((vw - boxW) * 0.5, lowerFeltY, 12);
            addLandFeltOrWingCand(padX, lowerFeltY, 13);
            addLandFeltOrWingCand(vw - padX - boxW, lowerFeltY, 14);
            addLandFeltOrWingCand(padX, tightAboveHandY, 15);
            addLandFeltOrWingCand(vw - padX - boxW, tightAboveHandY, 16);
            addLandFeltOrWingCand(padX, vh - boxH - 54, 18);
            addLandFeltOrWingCand(vw - padX - boxW, vh - boxH - 54, 19);
          }
        } else if (isOffscreenSideSpeaker) {
          // Off-screen West/East speaker on Portrait: pin strictly to their actual Left (`west`) or Right (`east`)
          // screen edge with directional pointer `◄`/`►` — NEVER stamping across North rival Gus's chest!
          const edgeDockX = speakerCompass === 'east' ? vw - padX - boxW : padX;
          addCand(edgeDockX, safeTopFloor, 0);
          for (let ty = safeTopFloor; ty <= Math.min(maxAllowedTop, Math.round(vh * 0.34)); ty += 18) {
            addCand(edgeDockX, ty, 2 + Math.round((ty - safeTopFloor) * 0.03));
          }
          if (northMed) {
            addCand(edgeDockX, northMed.bottom + 8, 12);
          }
          const midStart = Math.max(safeTopFloor, Math.round(vh * 0.38));
          for (let ty = midStart; ty <= maxAllowedTop; ty += 14) {
            addCand(edgeDockX, ty, 20 + Math.round((ty - midStart) * 0.04));
          }
        } else {
          // Mobile Portrait (390x844 — e.g. `07_oldmaid_390`):
          // On Portrait 6-Max Hold'em, prefer Broadcast's tightened safe-band (`y = 40..76px; left >= 52px`)
          // strictly ABOVE the `y >= 84px` 6-Max rival medallions so `0px` overlap ever occurs!
          if (state.visual.gameId === 'poker_holdem' && state.visual.rivals.length >= 4) {
            addCand(Math.max(52, padX), 40, 0, 40);
            addCand(Math.max(52, (vw - boxW) * 0.5), 40, 1, 40);
          }
          // STRICTLY prefer the open upper-sky optical lane ABOVE rival head/ears FIRST; if close-up head fills
          // upper sky, anchor cleanly in the lower-felt optical lane strictly BELOW rival head & held fan!
          const oppositeSideX =
            speakerCompass === 'west'
              ? vw - padX - boxW
              : speakerCompass === 'east'
                ? padX
                : padX;
          if (minRivalHeadTop - boxH - 6 >= safeTopFloor) {
            const aboveAllHeadsY = Math.min(safeTopFloor + 20, minRivalHeadTop - boxH - 6);
            addCand((vw - boxW) * 0.5, aboveAllHeadsY, 0);
            addCand(oppositeSideX, aboveAllHeadsY, 1);
          }
          addCand(oppositeSideX, safeTopFloor, 1);
          addCand(padX, safeTopFloor, 2);
          addCand(vw - padX - boxW, safeTopFloor, 3);
          addCand((vw - boxW) * 0.5, safeTopFloor, 3);
          if (speakerMed) {
            const sx =
              speakerCompass === 'east'
                ? vw - padX - boxW
                : speakerCompass === 'west'
                  ? padX
                  : (vw - boxW) * 0.5;
            addCand(sx, speakerMed.bottom + 6, 4);
          }
          // Scan upper-sky corridor cleanly below edge cues & medallions (y = 48..220px)
          for (let ty = safeTopFloor; ty <= Math.min(maxAllowedTop, Math.round(vh * 0.34)); ty += 24) {
            addCand(oppositeSideX, ty, 5 + Math.round((ty - safeTopFloor) * 0.03));
            addCand(padX, ty, 6 + Math.round((ty - safeTopFloor) * 0.03));
            addCand(vw - padX - boxW, ty, 7 + Math.round((ty - safeTopFloor) * 0.03));
            addCand((vw - boxW) * 0.5, ty, 8 + Math.round((ty - safeTopFloor) * 0.03));
          }
          if (northMed) {
            addCand((vw - boxW) * 0.5, northMed.bottom + 6, 8);
          }
          // Clean lower-felt optical lane strictly BELOW rival head + held fan (0px face/fan overlap in Old Maid!)
          if (maxRivalHeadAndFanBottom > 0 && maxRivalHeadAndFanBottom + 8 <= maxAllowedTop) {
            const belowFanY = maxRivalHeadAndFanBottom + 8;
            addCand((vw - boxW) * 0.5, belowFanY, 14);
            addCand(padX, belowFanY, 15);
            addCand(vw - padX - boxW, belowFanY, 16);
          }
          // Mid-table fallback strictly above OR strictly below center felt discard/pair piles, whisper pill & foreground hand cards
          if (centerStackObs.length > 0) {
            const minCenterStackY = Math.min(...centerStackObs.map((s) => s.top));
            const maxCenterStackY = Math.max(...centerStackObs.map((s) => s.bottom));
            const aboveStackY = minCenterStackY - boxH - 6;
            if (aboveStackY >= safeTopFloor) {
              addCand(padX, aboveStackY, 18);
              addCand((vw - boxW) * 0.5, aboveStackY, 20);
            }
            // [Gameplay p2q8_09] Open lower green felt valley strictly BELOW Stock/Discard & strictly ABOVE turn whisper!
            const belowStackY = maxCenterStackY + 8;
            if (belowStackY + boxH <= whisperTop - 6 && belowStackY <= maxAllowedTop) {
              addCand((vw - boxW) * 0.5, belowStackY, 12);
              addCand(padX, belowStackY, 14);
            }
          }
          const midBandStart = Math.max(
            safeTopFloor,
            maxRivalHeadAndFanBottom > 0
              ? Math.min(maxAllowedTop, maxRivalHeadAndFanBottom + 8)
              : Math.round(vh * 0.36),
          );
          for (let ty = midBandStart; ty <= maxAllowedTop; ty += 14) {
            addCand(padX, ty, 24 + Math.round((ty - midBandStart) * 0.04));
            addCand((vw - boxW) * 0.5, ty, 26 + Math.round((ty - midBandStart) * 0.04));
          }
          const aboveWhisperY = whisperTop - boxH - 8;
          if (aboveWhisperY >= safeTopFloor) {
            addCand(padX, aboveWhisperY, 34);
            addCand((vw - boxW) * 0.5, aboveWhisperY, 36);
          }
        }

        let best = candidates[0] ?? { left: clampBX(padX), top: clampBY(safeTopFloor), bias: 0 };
        let bestCost = Infinity;
        let bestStackOv = 0;
        const isCasinoBanterGame =
          state.visual.gameId === 'poker_holdem' || state.visual.gameId === 'blackjack';
        const medObsWeight = isCasinoBanterGame ? 22_000_000 : 1_500_000;
        // [Auditor BUG-FC-10] Include protruding `.bc-banter__speaker` (`22px` on Desktop, `12px` mobile)
        // in the collision box so `HANK` speaker plate NEVER stamps over `♦ Glimmer · $1,000`!
        const speakerProtrudeTop = isDesktopScreen ? 22 : 10;
        for (const c of candidates) {
          const box: BoxRect = {
            left: c.left,
            top: Math.max(0, c.top - speakerProtrudeTop),
            right: c.left + boxW,
            bottom: c.top + boxH,
          };
          const stackOv = ovArea(box, centerStackObs, 4);
          const cost =
            ovArea(box, headObs, 4) * 48_000_000 +
            ovArea(box, rivalHandObs, 2) * 20_000_000 +
            stackOv * 16_000_000 +
            ovArea(box, validHandRects, 6) * 12_000_000 +
            ovArea(box, whisperObs, 8) * 9_500_000 +
            ovArea(box, chyronObs, 8) * 8_000_000 +
            ovArea(box, topObs, 4) * 2_000_000 +
            ovArea(box, medObs, 4) * medObsWeight +
            ovArea(box, camBtnObs, 4) * 1_000_000 +
            c.bias;
          if (cost < bestCost) {
            bestCost = cost;
            best = c;
            bestStackOv = stackOv;
          }
        }
        return { best, bestCost, bestStackOv };
      };

      let solved = solveBanterSlot(bw, bh);
      // Landscape Inter-Rival Corridor Fit (`act06_hearts_844`): if full-width banter collided with rival eyes/faces/fans,
      // compact cleanly (`<= 248px`) to slip into the open top sky / window corridor with 0px face/fan overlap!
      if (isLandscapeScreen && solved.bestCost >= 1_500_000) {
        const landCompactW = Math.min(244, Math.floor(vw * 0.29));
        if (landCompactW >= 180 && landCompactW < bw) {
          banterEl.style.maxWidth = `${landCompactW}px`;
          bRect = banterEl.getBoundingClientRect();
          const lW = Math.min(landCompactW, Math.max(176, Math.ceil(bRect.width || landCompactW)));
          const lH = Math.max(42, Math.ceil(bRect.height || banterEl.offsetHeight || bh));
          const landSolved = solveBanterSlot(lW, lH);
          if (landSolved.bestCost < solved.bestCost) {
            solved = landSolved;
            bw = lW;
            bh = lH;
          } else {
            banterEl.style.maxWidth = '';
          }
        }
      }
      // Off-screen side-seat speaker on Portrait: constrain width cleanly so edge-docked banter never reaches North's chest!
      if (isOffscreenSideSpeaker && solved.bestCost >= 450_000) {
        const edgeMaxW = Math.min(248, Math.floor(vw - 110));
        if (edgeMaxW >= 184 && edgeMaxW < bw) {
          banterEl.style.maxWidth = `${edgeMaxW}px`;
          bRect = banterEl.getBoundingClientRect();
          const edgeW = Math.min(edgeMaxW, Math.max(176, Math.ceil(bRect.width || edgeMaxW)));
          const edgeH = Math.max(42, Math.ceil(bRect.height || banterEl.offsetHeight || bh));
          const edgeSolved = solveBanterSlot(edgeW, edgeH);
          if (edgeSolved.bestCost < solved.bestCost) {
            solved = edgeSolved;
            bw = edgeW;
            bh = edgeH;
          } else {
            banterEl.style.maxWidth = '';
          }
        }
      }
      // Portrait Upper-Sky Corridor Fit: if full-width banter collided with `💬` / `[◎]` / whisper / Pond
      // (e.g. Go Fish Morning Kitchen `390x844` where `💬` is x=10..54 and `[◎]` is x=324..376),
      // narrow maxWidth cleanly to fit inside the open upper sky corridor (`x = 58..318`, width ~252px)
      // directly below North's nameplate and strictly ABOVE ears, Pond & whisper!
      if (isPortraitScreen && solved.bestCost >= 450_000) {
        const skyBetweenIconsW = Math.floor(vw - 134);
        if (skyBetweenIconsW >= 210 && skyBetweenIconsW < bw) {
          banterEl.style.maxWidth = `${skyBetweenIconsW}px`;
          bRect = banterEl.getBoundingClientRect();
          const skyW = Math.min(skyBetweenIconsW, Math.max(180, Math.ceil(bRect.width || skyBetweenIconsW)));
          const skyH = Math.max(42, Math.ceil(bRect.height || banterEl.offsetHeight || bh));
          const skySolved = solveBanterSlot(skyW, skyH);
          if (skySolved.bestCost < solved.bestCost) {
            solved = skySolved;
            bw = skyW;
            bh = skyH;
          } else {
            banterEl.style.maxWidth = '';
          }
        }
      }
      // Portrait Classic War Tactical: if full-width banter still collides with Gus's right-side War deck + circular medallion,
      // wrap cleanly inside the open left-of-stack wood corridor so 0px EVER touches the stack or counter badge!
      if (isPortraitScreen && state.visual.gameId === 'classic_war' && solved.bestStackOv > 0) {
        const rightStacks = centerStackObs.filter((s) => s.left > vw * 0.52);
        if (rightStacks.length > 0) {
          const rightMinLeft = Math.min(...rightStacks.map((s) => s.left));
          const corridorMaxW = Math.floor(rightMinLeft - padX - 8);
          if (corridorMaxW >= 188 && corridorMaxW < bw) {
            banterEl.style.maxWidth = `${corridorMaxW}px`;
            bRect = banterEl.getBoundingClientRect();
            const narrowW = Math.min(corridorMaxW, Math.max(180, Math.ceil(bRect.width || corridorMaxW)));
            const narrowH = Math.max(42, Math.ceil(bRect.height || banterEl.offsetHeight || bh));
            const narrowed = solveBanterSlot(narrowW, narrowH);
            if (narrowed.bestCost < solved.bestCost) {
              solved = narrowed;
              bw = narrowW;
              bh = narrowH;
            } else {
              banterEl.style.maxWidth = '';
            }
          }
        }
      }

      banterEl.style.left = `${solved.best.left}px`;
      banterEl.style.top = `${solved.best.top}px`;
      banterEl.style.right = 'auto';
      banterEl.style.bottom = 'auto';
      banterEl.style.transform = 'none';
      banterEl.dataset.lockedPlacementSig = currentBanterSig;
      banterEl.dataset.lockedHeight = String(bh);
    }
  }
}
