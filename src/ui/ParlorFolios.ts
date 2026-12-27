import type { AudioEngine } from '../audio';
import { MUSIC_TRACKS } from '../audio/manifest';
import {
  ACHIEVEMENTS_CATALOG,
  BEGINNER_RULEBOOK_CHAPTERS,
  COLLECTOR_UNLOCKS_CATALOG,
  DECKS_CATALOG,
  GAMES_CATALOG,
  MASCOTS_CATALOG,
  WORLDS_CATALOG,
  getGameDef,
  getMascotDef,
  getRankShortLabel,
  getSuitSymbol,
  getWorldDef,
  resolveDeckId,
  resolveWorldId,
} from '../core/catalog';
import {
  QUICK_START_STORAGE_KEY,
  getBeginnerQuickStartCard,
  hasSeenBeginnerQuickStartInStorage,
  loadSeenBeginnerQuickStartsFromStorage,
  parseMiniCardToken,
  recordBeginnerQuickStartSeenInStorage,
  shouldAutoShowBeginnerQuickStart,
} from '../core/beginnerQuickStart';
import {
  describeUniversalTableStakes,
  evaluateBuyInAffordability,
  formatClubUsd,
  getClubBankVaultSummary,
  normalizeClubBankLedger,
  repayClubBankManual,
  syncHumanCashWithCareerBankroll,
  type BuyInAffordabilityPreview,
  type ClubBankLedgerState,
  type ClubBankVaultSummary,
} from '../core/clubBankLedger';
import { buildStreakCalendar, getDailyChallengeForDate } from '../core/daily';
import {
  CLUB_CELEBRATION_VAULT_CATALOG,
  equipCelebrationStyle,
  getCelebrationStyleDef,
  normalizeCelebrationVaultState,
  purchaseCelebrationStyle,
  syncCelebrationUnlocksWithCareer,
  type CelebrationStyleId,
  type CelebrationVaultState,
} from '../core/victoryCelebrations';
import type {
  CameraViewMode,
  Card,
  DeckId,
  DifficultyTier,
  GameId,
  MascotId,
  SaveState,
  WorldId,
} from '../core/types';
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
import { withAssetVersion } from '../scene/assetVersion';
import {
  START_SCREEN_BLADES,
  getGameCoverArtUrl,
  resolvePublicAssetUrl,
  warmDeckThumbsInBackground,
  warmVenueThumbsInBackground,
} from './StartScreenHub';
import { deleteCustomPhoto, uploadAndStoreCustomPhoto } from '../storage/photoStore';
import * as SaveStoreApi from '../storage/saveStore';
import {
  VENUE_BOSS_BY_WORLD,
  cameraViewModeToProfilePatch,
  getBroadcastStyle,
  getCameraViewMode,
  getGameplayOptions,
  getHouseRules,
  getNextBossTourChallengeConfig,
  normalizeHouseRules,
  resolveActiveBossChallenge,
  setBroadcastStyle,
  type BroadcastStyleId as SaveBroadcastStyleId,
  type GameplayOptions,
  type HouseRulesOptions,
} from '../storage/saveStore';

export type FolioTabId =
  | 'games_setup'
  | 'worlds_decks'
  | 'decks'
  | 'partners'
  | 'daily'
  | 'career'
  | 'rules'
  | 'trophies'
  | 'audio'
  | 'settings'
  | 'rules_daily';

export type BroadcastStyleId =
  | 'auto'
  | 'championship_wsop'
  | 'grand_slam_invitational'
  | 'studio_showtime'
  | 'late_night_cinema';

export type ConcreteBroadcastStyleId = Exclude<BroadcastStyleId, 'auto'>;

const BROADCAST_STYLE_STORAGE_KEY = 'the_classics_broadcast_style_v1';

const VALID_BROADCAST_STYLES = new Set<string>([
  'auto',
  'championship_wsop',
  'grand_slam_invitational',
  'studio_showtime',
  'late_night_cinema',
]);

export function getBroadcastStylePref(save?: SaveState): BroadcastStyleId {
  if (save) {
    const canonical = getBroadcastStyle(save);
    if (canonical && VALID_BROADCAST_STYLES.has(canonical)) {
      return canonical as BroadcastStyleId;
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(BROADCAST_STYLE_STORAGE_KEY);
      if (stored && VALID_BROADCAST_STYLES.has(stored)) {
        return stored as BroadcastStyleId;
      }
    }
  } catch {
    // Ignore storage read errors in restricted sandboxes
  }
  return 'auto';
}

export function setBroadcastStylePref(style: BroadcastStyleId): void {
  try {
    setBroadcastStyle(style as SaveBroadcastStyleId);
  } catch {
    // Fallback when running under minimal test stubs
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BROADCAST_STYLE_STORAGE_KEY, style);
    }
  } catch {
    // Ignore storage write errors
  }
  if (typeof document !== 'undefined') {
    document.body.dataset.broadcastStylePref = style;
    if (style !== 'auto') {
      document.body.dataset.broadcastStyle = style;
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('classics:broadcast-style-change', { detail: { style } }));
  }
}

export function resolveActiveBroadcastStyle(
  _pref: BroadcastStyleId,
  _gameId: GameId,
  _telemetryStyle?: string | null,
): ConcreteBroadcastStyleId {
  // Stage 8 Producer Lock: 1 unified heirloom broadcast look (`championship_wsop`) across all games
  return 'championship_wsop';
}

export type SpatialTrayKind =
  | 'worlds_decks'
  | 'partners'
  | 'decks'
  | 'daily'
  | 'rules'
  | 'settings'
  | 'games_setup';

function shortRulebookTabLabel(gameId: GameId): string {
  switch (gameId) {
    case 'go_fish':
      return 'Go Fish';
    case 'classic_war':
      return 'War';
    case 'crazy_eights':
      return 'Eights';
    case 'old_maid':
      return 'Old Maid';
    case 'gin_rummy':
      return 'Gin';
    case 'hearts':
      return 'Hearts';
    case 'poker_holdem':
      return 'Hold’em';
    case 'blackjack':
      return 'Blackjack';
  }
}

export function normalizeFolioTabId(
  rawTab: string | FolioTabId | undefined | null,
): Exclude<FolioTabId, 'rules_daily'> {
  switch (rawTab) {
    case 'games_setup':
    case 'games':
      return 'games_setup';
    case 'partners':
    case 'rivals':
      return 'partners';
    case 'decks':
    case 'card_decks':
      return 'decks';
    case 'worlds_decks':
    case 'tables_decks':
    case 'tables':
    case 'venues':
      return 'worlds_decks';
    case 'rules_daily':
    case 'daily':
      return 'daily';
    case 'career':
    case 'club_career':
    case 'earnings':
      return 'career';
    case 'rules':
    case 'guide':
      return 'rules';
    case 'trophies':
    case 'achievements':
      return 'trophies';
    case 'audio':
    case 'audio_build':
      return 'audio';
    case 'settings':
    case 'studio':
    case 'preferences':
    case 'broadcast':
      return 'settings';
    default:
      return 'settings';
  }
}

function resolveSpatialTrayKind(tab: Exclude<FolioTabId, 'rules_daily'>): SpatialTrayKind {
  switch (tab) {
    case 'audio':
    case 'settings':
      return 'settings';
    case 'daily':
    case 'trophies':
    case 'career':
      return 'daily';
    case 'worlds_decks':
    case 'partners':
    case 'decks':
    case 'rules':
    case 'games_setup':
      return tab;
  }
}

const GAME_CREST_PALETTE: Readonly<
  Record<GameId, { suit: string; tone: 'gold' | 'ruby'; top: string; mid: string; deep: string }>
> = {
  go_fish: { suit: '♣', tone: 'gold', top: '#1a5363', mid: '#103744', deep: '#081f29' },
  classic_war: { suit: '♠', tone: 'gold', top: '#811f28', mid: '#59121a', deep: '#33080d' },
  crazy_eights: { suit: '♦', tone: 'ruby', top: '#805018', mid: '#58340c', deep: '#311b05' },
  old_maid: { suit: '♠', tone: 'gold', top: '#582654', mid: '#3b163a', deep: '#200a21' },
  gin_rummy: { suit: '♥', tone: 'ruby', top: '#185339', mid: '#0e3826', deep: '#071f15' },
  hearts: { suit: '♥', tone: 'ruby', top: '#74182e', mid: '#4e0e1e', deep: '#2b0610' },
  poker_holdem: { suit: '♠', tone: 'gold', top: '#173f78', mid: '#0c2448', deep: '#061329' },
  blackjack: { suit: '♠', tone: 'gold', top: '#352e22', mid: '#1a181c', deep: '#0b0a0e' },
};

function getPlaybillStyleAttr(gameId: GameId): string {
  const p = GAME_CREST_PALETTE[gameId] ?? GAME_CREST_PALETTE.hearts;
  return `--playbill-top:${p.top};--playbill-mid:${p.mid};--playbill-deep:${p.deep};`;
}

function renderGameCoverThumb(gameId: GameId, size: 'sm' | 'md' = 'sm'): string {
  const blade = START_SCREEN_BLADES.find((b) => b.id === gameId) ?? START_SCREEN_BLADES[0];
  const coverUrl = getGameCoverArtUrl(gameId);
  return `
    <span class="playbill-cover-thumb playbill-cover-thumb--${size}" style="--token-top:${blade.enamelTop};--token-deep:${blade.enamelDeep};" aria-hidden="true">
      <img class="playbill-cover-thumb__img" src="${esc(coverUrl)}" loading="eager" decoding="async" alt="" />
    </span>
  `;
}

interface RulebookSection {
  num: string;
  heading: string;
  body: string;
  items?: string[];
}

interface CompleteRulebookChapter {
  specs: string;
  tagline: string;
  sections: RulebookSection[];
}

function formatRuleInlineHtml(text: string): string {
  return esc(text).replace(
    /\[((?:[A-Z0-9]{1,2})?[♠♥♦♣])\]/g,
    (_m, cardTok: string) => {
      const isRed = cardTok.includes('♥') || cardTok.includes('♦');
      return `<span class="rule-card-chip ${isRed ? 'rule-card-chip--ruby' : 'rule-card-chip--ink'}">${cardTok}</span>`;
    },
  );
}

interface RuleDiagramCard {
  label: string;
  tone?: 'ink' | 'ruby' | 'back' | 'gold';
}

interface RuleDiagramStep {
  caption: string;
  cards: RuleDiagramCard[];
  outcome?: string;
}

function renderRulebookDiagramHtml(gameId: GameId): string {
  const miniCard = (c: RuleDiagramCard): string => {
    if (c.tone === 'back') {
      return `<span class="rule-mini-card rule-mini-card--back" aria-hidden="true"></span>`;
    }
    const cls =
      c.tone === 'ruby'
        ? 'rule-mini-card--ruby'
        : c.tone === 'gold'
          ? 'rule-mini-card--gold'
          : 'rule-mini-card--ink';
    const suitAttr = c.label.includes('♦')
      ? ' data-suit="diamonds"'
      : c.label.includes('♣')
        ? ' data-suit="clubs"'
        : c.label.includes('♥')
          ? ' data-suit="hearts"'
          : c.label.includes('♠')
            ? ' data-suit="spades"'
            : '';
    return `<span class="rule-mini-card ${cls}"${suitAttr}>${esc(c.label)}</span>`;
  };

  let steps: RuleDiagramStep[];
  switch (gameId) {
    case 'classic_war':
      steps = [
        { caption: 'Tie Clash', cards: [{ label: 'K♠' }, { label: 'K♥', tone: 'ruby' }] },
        { caption: 'Burn Face-Down', cards: [{ label: '', tone: 'back' }, { label: '', tone: 'back' }, { label: '', tone: 'back' }] },
        { caption: 'Champion Flip', cards: [{ label: 'A♠', tone: 'gold' }], outcome: 'Sweeps All!' },
      ];
      break;
    case 'hearts':
      steps = [
        { caption: 'Trick 1 Lead', cards: [{ label: '2♣' }] },
        { caption: 'Dodge Penalties', cards: [{ label: '♥', tone: 'ruby' }, { label: 'Q♠', tone: 'gold' }], outcome: '+1 / +13' },
        { caption: 'All 26 Pts', cards: [{ label: 'A♥', tone: 'ruby' }, { label: 'Q♠' }], outcome: 'Shoot Moon!' },
      ];
      break;
    case 'gin_rummy':
      steps = [
        { caption: '3–4 Rank Set', cards: [{ label: '7♠' }, { label: '7♥', tone: 'ruby' }, { label: '7♦', tone: 'ruby' }] },
        { caption: 'Suited Run', cards: [{ label: '10♥', tone: 'ruby' }, { label: 'J♥', tone: 'ruby' }, { label: 'Q♥', tone: 'ruby' }] },
        { caption: 'Deadwood ≤ 10', cards: [{ label: '4♣', tone: 'gold' }], outcome: 'Knock / Gin!' },
      ];
      break;
    case 'crazy_eights':
      steps = [
        { caption: 'Match Suit/Rank', cards: [{ label: '5♥', tone: 'ruby' }, { label: '9♥', tone: 'ruby' }] },
        { caption: 'Any 8 Is Wild', cards: [{ label: '8♦', tone: 'ruby' }], outcome: 'Pick New Suit!' },
        { caption: 'Action Club', cards: [{ label: '2♥', tone: 'ruby' }, { label: 'Q♠' }, { label: 'J♦', tone: 'ruby' }], outcome: '+2 / Skip / Rev' },
      ];
      break;
    case 'old_maid':
      steps = [
        { caption: 'Pluck Blind', cards: [{ label: '', tone: 'back' }, { label: '', tone: 'back' }] },
        { caption: 'Auto-Pair', cards: [{ label: '9♣' }, { label: '9♦', tone: 'ruby' }], outcome: 'Clears Fast!' },
        { caption: 'Lone Queen', cards: [{ label: 'Q♠', tone: 'gold' }], outcome: 'Avoid Last!' },
      ];
      break;
    case 'poker_holdem':
      steps = [
        { caption: '2 Hole Cards', cards: [{ label: 'A♠' }, { label: 'K♠' }], outcome: 'Your Private Cards' },
        { caption: 'Flop → River', cards: [{ label: 'Q♠' }, { label: 'J♠' }, { label: '10♠' }], outcome: '5 Shared Board' },
        {
          caption: 'Royal Flush',
          cards: [
            { label: 'A♠', tone: 'gold' },
            { label: 'K♠', tone: 'gold' },
            { label: 'Q♠', tone: 'gold' },
            { label: 'J♠', tone: 'gold' },
            { label: '10♠', tone: 'gold' },
          ],
          outcome: 'Best 5 Wins!',
        },
      ];
      break;
    case 'blackjack':
      steps = [
        { caption: 'Natural 21', cards: [{ label: 'A♠', tone: 'gold' }, { label: 'K♦', tone: 'ruby' }], outcome: 'Pays 3:2!' },
        { caption: 'Hit / Double', cards: [{ label: '6♣' }, { label: '5♥', tone: 'ruby' }, { label: '10♠' }], outcome: '21 Wins!' },
        { caption: 'Beat Dealer', cards: [{ label: '10♥', tone: 'ruby' }, { label: '', tone: 'back' }], outcome: 'Stand on 17' },
      ];
      break;
    default:
      steps = [
        { caption: 'Ask Held Rank', cards: [{ label: '7♠' }] },
        { caption: 'Complete Book', cards: [{ label: '7♠' }, { label: '7♥', tone: 'ruby' }, { label: '7♦', tone: 'ruby' }, { label: '7♣' }], outcome: '1 Pt Book' },
        { caption: 'Club Rules', cards: [{ label: 'K♠', tone: 'gold' }, { label: 'K♥', tone: 'ruby' }, { label: 'K♣' }], outcome: 'Trio + Cap' },
      ];
      break;
  }

  return `
    <div class="rulebook-diagram" data-testid="rulebook-diagram-${gameId}" aria-label="Visual play summary">
      ${steps
        .map(
          (st, ix) => `
            <div class="rulebook-diagram__step">
              <span class="rulebook-diagram__caption">${esc(st.caption)}</span>
              <div class="rulebook-diagram__cards">${st.cards.map(miniCard).join('')}</div>
              ${st.outcome ? `<span class="rulebook-diagram__outcome">${esc(st.outcome)}</span>` : ''}
            </div>
            ${ix < steps.length - 1 ? '<span class="rulebook-diagram__arrow" aria-hidden="true">▸</span>' : ''}
          `,
        )
        .join('')}
    </div>
  `;
}

function renderTrophyMedalSvg(icon: string): string {
  switch (icon) {
    case 'fish':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 12c2.5-4 7.5-5 12.5-1.5C14 14 9 16 6.5 12Z"/><path d="M6.5 12 2.5 8.5v7L6.5 12Z"/><circle cx="15" cy="11.2" r="1" fill="currentColor" stroke="none"/></svg>`;
    case 'anchor':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5.2" r="2.2"/><path d="M12 7.4V20M8 10.5h8M5 14a7 7 0 0 0 14 0"/></svg>`;
    case 'swords':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="M9.5 17.5 21 6V3h-3L6.5 14.5"/><path d="m11 19-6-6"/><path d="m8 16-4 4"/></svg>`;
    case 'shield':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5.5c0 4.6 3 8.1 7 9.5 4-1.4 7-4.9 7-9.5V6l-7-3Z"/><path d="M9.5 12.2 11.3 14l3.7-3.8"/></svg>`;
    case 'crown':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 17.5 5 8l4.5 3.5L12 6l2.5 5.5L19 8l1.5 9.5h-17Z"/><path d="M4.5 20h15"/></svg>`;
    case 'compass':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2.5 21.5 12 12 21.5 2.5 12"/><text x="12" y="15.8" text-anchor="middle" fill="currentColor" stroke="none" font-family="Georgia,serif" font-size="11.5" font-weight="900">8</text></svg>`;
    case 'zap':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13.2 2.5 4.5 13.5 11.5 13.5 10.5 21.5 19.5 10.5 12.5 10.5 13.2 2.5"/></svg>`;
    case 'sparkles':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="11" height="15" rx="1.6"/><rect x="10" y="4.5" width="11" height="15" rx="1.6" fill="rgba(20,14,9,0.9)"/><text x="15.5" y="15" text-anchor="middle" fill="currentColor" stroke="none" font-family="Georgia,serif" font-size="9.5" font-weight="900">21</text></svg>`;
    case 'locket':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2"/><text x="12" y="15.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="Georgia,serif" font-size="11.5" font-weight="900">Q</text></svg>`;
    case 'eye':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 12s3.6-6.2 9.8-6.2 9.8 6.2 9.8 6.2-3.6 6.2-9.8 6.2S2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>`;
    case 'gem':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 18 4 21.5 9.5 12 20.5 2.5 9.5"/><path d="M2.5 9.5h19M9 4l-1.5 5.5L12 20.5 16.5 9.5 15 4"/></svg>`;
    case 'clip':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6.5" width="8.5" height="12.5" rx="1.4" transform="rotate(-12 6.75 12.75)"/><rect x="7.8" y="4.5" width="8.5" height="12.5" rx="1.4" fill="rgba(20,14,9,0.9)"/><rect x="13" y="6.5" width="8.5" height="12.5" rx="1.4" transform="rotate(12 17.25 12.75)" fill="rgba(20,14,9,0.9)"/></svg>`;
    case 'cards':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="10.5" height="14.5" rx="1.8"/><path d="M14.5 7.5 19 8.8a1.8 1.8 0 0 1 1.2 2.2l-2.6 9.2a1.8 1.8 0 0 1-2.2 1.2l-3.8-1.1"/></svg>`;
    case 'trophy':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 20h8M12 15v5M6 4h12v5a6 6 0 0 1-12 0V4Z"/><path d="M6 6H3.5v2a3 3 0 0 0 3 3M18 6h2.5v2a3 3 0 0 1-3 3"/></svg>`;
    case 'heart':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 20.4s-7.5-4.8-9.3-9.3C1.4 7.8 3.6 4.5 7 4.5c2 0 3.7 1.1 5 2.7 1.3-1.6 3-2.7 5-2.7 3.4 0 5.6 3.3 4.3 6.6-1.8 4.5-9.3 9.3-9.3 9.3Z"/></svg>`;
    case 'diamond':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><polygon points="12 2.6 19.6 12 12 21.4 4.4 12"/></svg>`;
    case 'moon':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 14.8A8.4 8.4 0 1 1 9.2 3.8a6.8 6.8 0 0 0 11 11Z"/></svg>`;
    case 'users':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M16.5 14.5a4.2 4.2 0 0 1 4 4.5"/></svg>`;
    case 'calendar':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="m12 13 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3 1-2Z" fill="currentColor" stroke="none"/></svg>`;
    case 'flame':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5c1.5 3 5.5 5.4 5.5 10.2A5.5 5.5 0 1 1 6.5 12.7c0-2.4 1.3-4.6 3-6.2-.1 1.6.7 2.8 2 3.3-.6-2.3-.4-5 .5-7.3Z"/></svg>`;
    case 'brain':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 4.5a3.5 3.5 0 0 0-3.5 3.5c-1.7.4-3 1.9-3 3.8 0 1.6.9 3 2.3 3.6-.1 2.2 1.6 4.1 3.9 4.1 1.1 0 2.1-.5 2.8-1.3V4.5h-2.5Z"/><path d="M14.5 4.5a3.5 3.5 0 0 1 3.5 3.5c1.7.4 3 1.9 3 3.8 0 1.6-.9 3-2.3 3.6.1 2.2-1.6 4.1-3.9 4.1-1.1 0-2.1-.5-2.8-1.3V4.5h2.5Z"/></svg>`;
    case 'book':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v16.5H7a2.5 2.5 0 0 0-2.5 2.5V5.5Z"/><path d="M4.5 19.5A2.5 2.5 0 0 1 7 17h12.5"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>`;
  }
}

function getTrophyGameTag(gameId: GameId | 'club'): string {
  switch (gameId) {
    case 'hearts':
      return 'Hearts';
    case 'gin_rummy':
      return 'Gin Rummy';
    case 'classic_war':
      return 'Classic War';
    case 'crazy_eights':
      return 'Crazy Eights';
    case 'old_maid':
      return 'Old Maid';
    case 'go_fish':
      return 'Go Fish';
    case 'poker_holdem':
      return 'Texas Hold’em';
    case 'blackjack':
      return 'Blackjack';
    case 'club':
    default:
      return 'Club';
  }
}

function shortDeckRailTitle(name: string): string {
  return name
    .replace(/^Vegas Strip Jumbo '74$/i, "Vegas Strip '74")
    .replace(/^House of Ten\s*[—-]\s*Cast Edition$/i, 'House of Ten Cast')
    .replace(/^Shibuya 1989 Synth-Arcade$/i, "Shibuya '89 Arcade")
    .replace(/^Edo Ukiyo-e Woodblock$/i, 'Edo Woodblock')
    .replace(/^1962 Golden-Age Pulp Comic$/i, "Pulp Comic '62")
    .replace(/^1950s Sailor Tattoo Flash$/i, 'Sailor Flash 1950s')
    .replace(/^Oaxaca Loteria Woodcut$/i, 'Oaxaca Loteria')
    .replace(/^1958 Cyanotype Blueprint$/i, "Cyanotype '58")
    .replace(/^1972 Risograph Folk Garden$/i, "Risograph '72")
    .replace(/^1898 Mucha Art Nouveau$/i, 'Mucha 1898')
    .replace(/^Custom Heirloom Photo$/i, 'Custom Photo');
}

const COMPLETE_RULEBOOK: Readonly<Record<GameId, CompleteRulebookChapter>> = {
  ...BEGINNER_RULEBOOK_CHAPTERS,
};

function renderSuitCrownEyebrow(label: string): string {
  return `
    <div class="parlor-suit-crown" aria-hidden="true">
      <span class="parlor-suit-crown__pip parlor-suit-crown__pip--gold">♠</span>
      <span class="parlor-suit-crown__pip parlor-suit-crown__pip--ruby">♥</span>
      <span class="parlor-suit-crown__text">${esc(label)}</span>
      <span class="parlor-suit-crown__pip parlor-suit-crown__pip--ruby">♦</span>
      <span class="parlor-suit-crown__pip parlor-suit-crown__pip--gold">♣</span>
    </div>
  `;
}

const RIVAL_PLAYSTYLE_SHORT: Readonly<Record<MascotId, string>> = {
  mochi: 'Stubborn Grinder',
  barnaby: 'Reckless Gambler',
  vesper: 'Sly Trap-Setter',
  pip: 'Royal Hoarder',
  aldous: 'Defensive Rock',
  bramwell: 'Memory Shark',
  rocco: 'Chaos Trickster',
  clover: 'Eager Friendly',
  peacock: 'Showboat Bluffer',
  chameleon: 'Shifty Opportunist',
};

function shortSetupVenueChipLabel(name: string): string {
  const s = shortVenueLabel(name);
  if (/aquarium/i.test(s)) return 'Aquarium';
  if (/conservatory/i.test(s)) return 'Conservatory';
  if (/pullman/i.test(s)) return 'Pullman';
  if (/velvet/i.test(s)) return 'Velvet Club';
  if (/kitchen/i.test(s)) return 'Kitchen';
  if (/park/i.test(s)) return 'Park Bench';
  return s;
}

function shortSetupDeckChipLabel(name: string): string {
  const s = shortDeckRailTitle(name);
  return s
    .replace(/^Vegas Strip '74$/i, "Vegas '74")
    .replace(/^House of Ten Cast$/i, 'House of Ten')
    .replace(/^Shibuya '89 Arcade$/i, "Shibuya '89")
    .replace(/^Edo Woodblock$/i, 'Edo Wood')
    .replace(/^Pulp Comic '62$/i, "Pulp '62")
    .replace(/^Sailor Flash 1950s$/i, "Sailor '50s")
    .replace(/^Oaxaca Loteria$/i, 'Oaxaca')
    .replace(/^Cyanotype '58$/i, "Cyan '58")
    .replace(/^Risograph '72$/i, "Riso '72");
}

function shortVenueLabel(name: string): string {
  return name
    .replace(/^Rainy Orient Express Pullman$/i, 'Pullman Express')
    .replace(/^Sunlit\s+/i, '')
    .replace(/^Grandma's\s+/i, '')
    .replace(/^Abyssal\s+/i, '')
    .replace(/^Velvet Parlor\s*\/\s*Classic Club$/i, 'Velvet Club');
}

function shortVariantLabel(label: string): string {
  return label
    .replace(/\s*\(Traditional\)$/i, '')
    .replace(/^Classic 4-Card Books$/i, '4-Card Books')
    .replace(/^Club Trios & Cap 4th$/i, 'Club Trios')
    .replace(/^Classic Face-Down War$/i, 'Classic War')
    .replace(/^Blitz 26-Flip Sprint$/i, 'Blitz 26')
    .replace(/^Tactical 3-Card Hand$/i, '3-Card Hand')
    .replace(/^Classic Wild Eights$/i, 'Classic')
    .replace(/^Countdown Action Club$/i, 'Action Club')
    .replace(/^Classic Pure Blind$/i, 'Classic')
    .replace(/^Tell-Hunter Parlor$/i, 'Tell-Hunter')
    .replace(/^Standard Gin \(Knock ≤ 10\)$/i, 'Standard')
    .replace(/^Oklahoma Gin$/i, 'Oklahoma')
    .replace(/^Classic Pass-3 Hearts$/i, 'Classic')
    .replace(/^Jack of Diamonds \(-10\)$/i, 'Jack ♦ (-10)')
    .replace(/^No-Limit Hold’em$/i, 'No-Limit')
    .replace(/^Turbo Blinds$/i, 'Turbo Blinds')
    .replace(/^Heads-Up Showdown$/i, 'Heads-Up')
    .replace(/^Classic 3:2 Vegas$/i, '3:2 Vegas')
    .replace(/^Single-Deck Atlantic$/i, 'Single-Deck')
    .replace(/^High-Roller 6-Deck$/i, 'High-Roller');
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

function getDeckFaceFallbackDataUri(
  primaryHex: string,
  trimHex: string,
): string {
  const safePrimary = /^#[0-9a-fA-F]{3,8}$/.test(primaryHex) ? primaryHex : '#2E1E16';
  const safeTrim = /^#[0-9a-fA-F]{3,8}$/.test(trimHex) ? trimHex : '#DFB155';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 112" width="80" height="112"><rect width="80" height="112" rx="7" fill="#faf3e3"/><rect x="4" y="4" width="72" height="104" rx="5" fill="none" stroke="${safeTrim}" stroke-width="1.6"/><rect x="14" y="16" width="52" height="80" rx="3" fill="${safePrimary}" opacity="0.16" stroke="${safeTrim}" stroke-width="1.1"/><text x="11" y="21" font-family="Georgia,serif" font-size="14" font-weight="800" fill="#be1828">Q</text><text x="12" y="33" font-family="Georgia,serif" font-size="12" fill="#be1828">♥</text><text x="40" y="64" text-anchor="middle" font-family="Georgia,serif" font-size="24" font-weight="800" fill="${safePrimary}">♥</text><text x="69" y="101" text-anchor="end" font-family="Georgia,serif" font-size="14" font-weight="800" fill="#be1828">Q</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// [P0 BUG-S4-C5-04 / 16_decks_folio_p448.png] Cached 140x196 Q♥ court face thumbnails extracted sequentially
// (max 2 concurrent!) from `atlas_52_hd.webp` so opening Decks NEVER mounts 10 x 2816x3458 GPU decoder bombs
// that starved `tuck_box.webp` & `back.webp` into solid black boxes!
const DECK_FACE_PREVIEW_CACHE = new Map<string, string>();
const DECK_FACE_EXTRACT_QUEUE: Array<{ deckId: string; atlasUrl: string }> = [];
const DECK_FACE_QUEUED_IDS = new Set<string>();
let deckFaceActiveWorkers = 0;

function applyCachedDeckFaceThumb(deckId: string, dataUrl: string): void {
  if (typeof document === 'undefined') return;
  document
    .querySelectorAll<HTMLImageElement>(`img[data-deck-face-thumb="${deckId}"]`)
    .forEach((img) => {
      img.src = dataUrl;
      img.classList.add('is-face-hydrated');
      const wrap = img.closest<HTMLElement>('.deck-choice__face');
      if (wrap) wrap.classList.add('has-face-art');
    });
}

function pumpDeckFaceExtractQueue(): void {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  while (deckFaceActiveWorkers < 2 && DECK_FACE_EXTRACT_QUEUE.length > 0) {
    const job = DECK_FACE_EXTRACT_QUEUE.shift()!;
    if (DECK_FACE_PREVIEW_CACHE.has(job.deckId)) {
      applyCachedDeckFaceThumb(job.deckId, DECK_FACE_PREVIEW_CACHE.get(job.deckId)!);
      continue;
    }
    deckFaceActiveWorkers += 1;
    const img = new Image();
    img.decoding = 'async';
    img.crossOrigin = 'anonymous';
    const finish = () => {
      img.onload = null;
      img.onerror = null;
      img.src = '';
      deckFaceActiveWorkers = Math.max(0, deckFaceActiveWorkers - 1);
      pumpDeckFaceExtractQueue();
    };
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (w >= 400 && h >= 400) {
          const cw = w / 8;
          const ch = h / 7;
          const canvas = document.createElement('canvas');
          canvas.width = 140;
          canvas.height = 196;
          const c2d = canvas.getContext('2d');
          if (c2d) {
            c2d.imageSmoothingEnabled = true;
            c2d.imageSmoothingQuality = 'high';
            // Col 7, Row 2 = Q♥ court artwork in 8x7 atlas_52_hd.webp
            c2d.drawImage(img, 7 * cw, 2 * ch, cw, ch, 0, 0, 140, 196);
            let outUrl = '';
            try {
              outUrl = canvas.toDataURL('image/webp', 0.90);
              if (!outUrl.startsWith('data:image/webp')) {
                outUrl = canvas.toDataURL('image/png');
              }
            } catch {
              outUrl = canvas.toDataURL('image/png');
            }
            if (outUrl && outUrl.length > 128) {
              DECK_FACE_PREVIEW_CACHE.set(job.deckId, outUrl);
              applyCachedDeckFaceThumb(job.deckId, outUrl);
            }
          }
        }
      } catch {
        // Keep deck-colored SVG fallback on canvas errors (e.g., jsdom)
      } finally {
        finish();
      }
    };
    img.onerror = finish;
    img.src = job.atlasUrl;
  }
}

function hydrateDeckFacePreviews(root: ParentNode): void {
  const faceImgs = Array.from(
    root.querySelectorAll<HTMLImageElement>('img[data-deck-face-thumb][data-deck-atlas-url]'),
  );
  if (faceImgs.length === 0) return;

  const enqueueFaces = () => {
    faceImgs.forEach((img) => {
      const deckId = img.dataset.deckFaceThumb;
      const atlasUrl = img.dataset.deckAtlasUrl;
      if (!deckId || !atlasUrl) return;
      const cached = DECK_FACE_PREVIEW_CACHE.get(deckId);
      if (cached) {
        img.src = cached;
        img.classList.add('is-face-hydrated');
        img.closest<HTMLElement>('.deck-choice__face')?.classList.add('has-face-art');
        return;
      }
      if (!DECK_FACE_QUEUED_IDS.has(deckId)) {
        DECK_FACE_QUEUED_IDS.add(deckId);
        DECK_FACE_EXTRACT_QUEUE.push({ deckId, atlasUrl });
      }
    });
    pumpDeckFaceExtractQueue();
  };

  // Apply any already-cached Q♥ thumbnails synchronously in 0ms; pre-baked `queen_thumb.webp`
  // images already carry crisp 140x196 court art (`< 70 KB` total) and only fall back to atlas extraction on error!
  let uncachedCount = 0;
  for (const img of faceImgs) {
    const deckId = img.dataset.deckFaceThumb;
    const cached = deckId ? DECK_FACE_PREVIEW_CACHE.get(deckId) : undefined;
    if (cached) {
      img.src = cached;
      img.classList.add('is-face-hydrated');
      img.closest<HTMLElement>('.deck-choice__face')?.classList.add('has-face-art');
    } else if (img.getAttribute('src')?.includes('queen_thumb.webp')) {
      img.addEventListener(
        'error',
        () => {
          const atlasUrl = img.dataset.deckAtlasUrl;
          if (deckId && atlasUrl && !DECK_FACE_QUEUED_IDS.has(deckId)) {
            DECK_FACE_QUEUED_IDS.add(deckId);
            DECK_FACE_EXTRACT_QUEUE.push({ deckId, atlasUrl });
            pumpDeckFaceExtractQueue();
          }
        },
        { once: true },
      );
    } else {
      uncachedCount += 1;
    }
  }
  if (uncachedCount === 0) return;

  // [Auditor BUG-S4-C5-04 Refinement] Let lightweight `tuck_box.webp` + `back.webp` finish decoding FIRST
  // (max 420ms cap) before fetching `atlas_52_hd.webp` sheets so zero tuck/back cards ever starve mid-decode!
  const priorityImgs = Array.from(
    root.querySelectorAll<HTMLImageElement>('img.deck-choice__tuck, img.deck-choice__back'),
  );
  if (priorityImgs.length === 0 || typeof Promise === 'undefined') {
    enqueueFaces();
    return;
  }
  let started = false;
  const startOnce = () => {
    if (started) return;
    started = true;
    enqueueFaces();
  };
  const decodeWait = Promise.allSettled(
    priorityImgs.map((el) =>
      typeof el.decode === 'function' ? el.decode().catch(() => undefined) : Promise.resolve(),
    ),
  );
  void decodeWait.then(startOnce);
  if (typeof window !== 'undefined') {
    window.setTimeout(startOnce, 420);
  }
}

function getDeckThumbFallbackDataUri(
  primaryHex: string,
  trimHex: string,
  kind: 'back' | 'tuck',
): string {
  const safePrimary = /^#[0-9a-fA-F]{3,8}$/.test(primaryHex) ? primaryHex : '#2E1E16';
  const safeTrim = /^#[0-9a-fA-F]{3,8}$/.test(trimHex) ? trimHex : '#DFB155';
  const inner =
    kind === 'tuck'
      ? `<rect x="8" y="8" width="64" height="96" rx="6" fill="none" stroke="${safeTrim}" stroke-width="2.4"/><path d="M16 24 H64 M16 88 H64" stroke="${safeTrim}" stroke-width="1.6" opacity="0.72"/><polygon points="40,36 52,56 40,76 28,56" fill="${safeTrim}" opacity="0.9"/>`
      : `<rect x="7" y="7" width="66" height="98" rx="6" fill="none" stroke="${safeTrim}" stroke-width="2"/><rect x="13" y="13" width="54" height="86" rx="4" fill="none" stroke="${safeTrim}" stroke-width="1.2" stroke-dasharray="4 3"/><circle cx="40" cy="56" r="14" fill="none" stroke="${safeTrim}" stroke-width="2"/><polygon points="40,45 48,56 40,67 32,56" fill="${safeTrim}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 112" width="80" height="112"><rect width="80" height="112" rx="8" fill="${safePrimary}"/>${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

type ClubTableConfigWithHouseRules = ClubTableConfig & {
  houseRules?: Partial<HouseRulesOptions>;
};

function resolveActiveHouseRules(
  cfg: ClubTableConfigWithHouseRules,
  save?: SaveState,
): HouseRulesOptions {
  return normalizeHouseRules({
    ...(save ? getHouseRules(save) : {}),
    ...(cfg.houseRules ?? {}),
  });
}

function renderInlineHouseRulesHtml(
  gameId: GameId,
  hr: HouseRulesOptions,
  prefix: 'folio' | 'pregame',
  opts?: { variantId?: string; hideBlackjackDealerRow?: boolean },
): string {
  const opt = (
    key: keyof HouseRulesOptions,
    val: string,
    label: string,
    selected: boolean,
  ): string =>
    `<button type="button" class="hairline-choice ${selected ? 'is-selected' : ''}" data-house-rule-key="${key}" data-house-rule-val="${val}" data-testid="${prefix}-hr-${key}-${val}">${esc(label)}</button>`;

  const sep = `<span class="hairline-switch__sep" aria-hidden="true">/</span>`;

  switch (gameId) {
    case 'classic_war':
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <span class="hairline-subrow__label">Tie Burn</span>
          <div class="hairline-choices">
            ${opt('warTieBurnCount', '3', '3 Cards', hr.warTieBurnCount === 3)}
            ${sep}
            ${opt('warTieBurnCount', '1', '1 Card', hr.warTieBurnCount === 1)}
          </div>
        </div>
      `;
    case 'hearts':
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <div class="hairline-pair-group">
            <span class="hairline-subrow__label">Pass</span>
            <div class="hairline-choices">
              ${opt('heartsPassing', 'standard', '4-Way', hr.heartsPassing === 'standard')}
              ${sep}
              ${opt('heartsPassing', 'none', 'None', hr.heartsPassing === 'none')}
            </div>
          </div>
          <div class="hairline-pair-group">
            <span class="hairline-subrow__label">Q♠ Breaks</span>
            <div class="hairline-choices">
              ${opt('heartsQueenBreaks', 'false', 'Off', !hr.heartsQueenBreaks)}
              ${sep}
              ${opt('heartsQueenBreaks', 'true', 'On', hr.heartsQueenBreaks)}
            </div>
          </div>
        </div>
      `;
    case 'crazy_eights':
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <span class="hairline-subrow__label">Draw</span>
          <div class="hairline-choices">
            ${opt('crazyEightsDrawLimit', 'unlimited', 'Until Playable', hr.crazyEightsDrawLimit === 'unlimited')}
            ${sep}
            ${opt('crazyEightsDrawLimit', 'draw_1', 'Draw 1', hr.crazyEightsDrawLimit === 'draw_1')}
          </div>
        </div>
      `;
    case 'gin_rummy':
      if (opts?.variantId === 'oklahoma') return '';
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <span class="hairline-subrow__label">End</span>
          <div class="hairline-choices">
            ${opt('ginStraightOnly', 'false', 'Knock ≤ 10', !hr.ginStraightOnly)}
            ${sep}
            ${opt('ginStraightOnly', 'true', 'Straight Gin', hr.ginStraightOnly)}
          </div>
        </div>
      `;
    case 'poker_holdem':
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <span class="hairline-subrow__label">Antes</span>
          <div class="hairline-choices">
            ${opt('pokerAntes', 'false', 'Blinds Only', !hr.pokerAntes)}
            ${sep}
            ${opt('pokerAntes', 'true', 'Table Antes', Boolean(hr.pokerAntes))}
          </div>
        </div>
      `;
    case 'blackjack':
      return `
        <div class="hairline-subrow" data-testid="${prefix}-house-rules">
          <div class="hairline-pair-group">
            <span class="hairline-subrow__label">Soft 17</span>
            <div class="hairline-choices">
              ${opt('blackjackDealerHitsSoft17', 'false', 'Stand Soft 17', !hr.blackjackDealerHitsSoft17)}
              ${sep}
              ${opt('blackjackDealerHitsSoft17', 'true', 'Hit Soft 17', Boolean(hr.blackjackDealerHitsSoft17))}
            </div>
          </div>
          ${
            opts?.hideBlackjackDealerRow
              ? ''
              : `<div class="hairline-pair-group">
            <span class="hairline-subrow__label">Dealer</span>
            <div class="hairline-choices">
              ${opt('blackjackDealerMascotId', '', 'Auto', !hr.blackjackDealerMascotId)}
              ${sep}
              ${opt('blackjackDealerMascotId', 'vesper', 'Cleo', hr.blackjackDealerMascotId === 'vesper')}
              ${sep}
              ${opt('blackjackDealerMascotId', 'barnaby', 'Gus', hr.blackjackDealerMascotId === 'barnaby')}
              ${sep}
              ${opt('blackjackDealerMascotId', 'bramwell', 'Hector', hr.blackjackDealerMascotId === 'bramwell')}
            </div>
          </div>`
          }
        </div>
      `;
    default:
      return '';
  }
}

function parseHouseRulePatch(
  key: string | undefined,
  rawVal: string | undefined,
): Partial<HouseRulesOptions> | null {
  switch (key) {
    case 'warTieBurnCount':
      return { warTieBurnCount: rawVal === '1' ? 1 : 3 };
    case 'heartsPassing':
      return { heartsPassing: rawVal === 'none' ? 'none' : 'standard' };
    case 'heartsQueenBreaks':
      return { heartsQueenBreaks: rawVal === 'true' };
    case 'crazyEightsDrawLimit':
      return { crazyEightsDrawLimit: rawVal === 'draw_1' ? 'draw_1' : 'unlimited' };
    case 'ginStraightOnly':
      return { ginStraightOnly: rawVal === 'true' };
    case 'pokerAntes':
      return { pokerAntes: rawVal === 'true' };
    case 'blackjackDealerHitsSoft17':
      return { blackjackDealerHitsSoft17: rawVal === 'true' };
    case 'blackjackDealerMascotId':
      return {
        blackjackDealerMascotId:
          rawVal && rawVal.length > 0 ? (rawVal as MascotId) : undefined,
      };
    default:
      return null;
  }
}

export interface GameVariantSpec {
  id: string;
  label: string;
  summary: string;
}

function getShortVariantHint(gameId: GameId, variantId: string, hr?: HouseRulesOptions): string {
  const warBurn = hr?.warTieBurnCount === 1 ? '1-down' : '3-down';
  switch (`${gameId}:${variantId}`) {
    case 'go_fish:classic':
      return 'Classic: Collect complete 4-card Books across all 13 ranks (1 pt each).';
    case 'go_fish:club':
      return 'Club: Lay 3-card Trios right away, Cap 4ths & Call the Hook (±20).';
    case 'classic_war:classic':
      return `Traditional: Simultaneous flips & ${warBurn} Wars until one captures all 52.`;
    case 'classic_war:blitz':
      return `Blitz 26: Fast 26-clash sprint with ${warBurn} Wars — biggest pile wins.`;
    case 'classic_war:tactical':
      return `Tactical 3-Card: Hold 3 cards, pick your battle rank & fight ${warBurn} Wars.`;
    case 'crazy_eights:classic':
      return hr?.crazyEightsDrawLimit === 'draw_1'
        ? 'Classic: Only 8s are Wild to change suit; Draw 1 then pass if stuck.'
        : 'Classic: Only 8s are Wild to change suit; draw until playable.';
    case 'crazy_eights:countdown_club':
      return hr?.crazyEightsDrawLimit === 'unlimited'
        ? 'Action Club: Stackable Draw-2s, Queen Skips, Jack Reverses & draw until playable.'
        : 'Action Club: Stackable Draw-2s, Queen Skips, Jack Reverses & 1-draw pass.';
    case 'old_maid:classic':
      return 'Pure Blind: Pair off ranks from 51 cards & dodge the lone Queen.';
    case 'old_maid:tell_hunter':
      return 'Tell-Hunter: Spot rival micro-tells, Mix Hand & score club stakes.';
    case 'gin_rummy:standard':
      return hr?.ginStraightOnly
        ? 'Straight Gin: Build Sets & Runs until 0 unmatched Deadwood (DW) for +25 Gin.'
        : 'Standard Gin: Build Sets & Runs, Knock at ≤ 10 Deadwood (unmatched pts), or score +25 Gin.';
    case 'gin_rummy:oklahoma':
      return 'Oklahoma: First upcard sets max Knock Deadwood (Ace = Gin only); Spades double points.';
    case 'hearts:classic': {
      const qBreaks = hr?.heartsQueenBreaks ? ' Q♠ also breaks Hearts.' : '';
      return hr?.heartsPassing === 'none'
        ? `Classic (No Pass): Dodge Hearts (+1) & Q♠ (+13) — or Shoot the Moon.${qBreaks}`
        : `Classic: Pass 3, dodge Hearts (+1) & Q♠ (+13) — or Shoot the Moon.${qBreaks}`;
    }
    case 'hearts:jack_diamonds': {
      const qBreaks = hr?.heartsQueenBreaks ? ' Q♠ also breaks Hearts.' : '';
      return hr?.heartsPassing === 'none'
        ? `Jack ♦ (-10, No Pass): Hearts + capturing J♦ awards a -10 pt bonus.${qBreaks}`
        : `Jack ♦ (-10): Classic Hearts plus capturing J♦ awards a -10 pt bonus.${qBreaks}`;
    }
    case 'poker_holdem:no_limit_club':
      return 'No-Limit: Forced Blinds scale by room ($5/$10 Park · $25/$50 Club · $100/$200 Velvet) with deep 50× Big Blind stacks.';
    case 'poker_holdem:turbo_blinds':
      return 'Turbo Blinds: $15/$30 + $5 table antes — blinds climb every 5 hands until one stack remains.';
    case 'poker_holdem:heads_up_duel':
      return 'Heads-Up: 1-on-1 duel where the Dealer button (D) posts the Small Blind.';
    case 'blackjack:vegas_3_2':
      return hr?.blackjackDealerHitsSoft17
        ? '3:2 Vegas: 6-deck shoe ($5–$500), Dealer hits Soft 17 (Ace+6), Double after Split, Surrender & optional 21+3 poker side bet.'
        : '3:2 Vegas: 6-deck shoe ($5–$500), Dealer stands on all 17s, Double after Split, Surrender & optional 21+3 poker side bet.';
    case 'blackjack:single_deck':
      return hr?.blackjackDealerHitsSoft17
        ? 'Single-Deck: 1-deck 3:2 Naturals ($5–$250), Dealer hits Soft 17 & optional 21+3 side bet.'
        : 'Single-Deck: 1-deck 3:2 Naturals ($5–$250), Dealer stands on all 17s & optional 21+3 side bet.';
    case 'blackjack:high_roller_6deck':
      return hr?.blackjackDealerHitsSoft17
        ? 'High-Roller: 6-deck VIP limits ($25–$500), Dealer hits Soft 17, 3:2 Naturals, optional 21+3 & $2,500 bankroll.'
        : 'High-Roller: 6-deck VIP limits ($25–$500), Dealer stands all 17s, 3:2 Naturals, optional 21+3 & $2,500 bankroll.';
    default: {
      const variants = getVariantsForGame(gameId);
      return variants.find((v) => v.id === variantId)?.summary ?? '';
    }
  }
}

export function getVariantsForGame(gameId: GameId): GameVariantSpec[] {
  switch (gameId) {
    case 'go_fish':
      return [
        {
          id: 'classic',
          label: 'Classic 4-Card Books (Traditional)',
          summary:
            'Traditional rules: collect all 4 cards of a rank for a Book (1 pt each), draw 1 card if empty on your turn, and play out all 13 Books.',
        },
        {
          id: 'club',
          label: 'Club Trios & Cap 4th',
          summary:
            'Lay 3-of-a-kind Trios right away, cap the 4th card for +15 + rank bonus, Call the Hook (±20), or score Clean Out (+15) with 3-card Pond refills.',
        },
      ];
    case 'classic_war':
      return [
        {
          id: 'classic',
          label: 'Classic Face-Down War (Traditional)',
          summary:
            'True face-down decks: simultaneous flips, 3-down-1-up Wars, FIFO bottom-of-deck returns, and full 52-card capture.',
        },
        {
          id: 'blitz',
          label: 'Blitz 26-Flip Sprint',
          summary: 'Fast face-down deck War decided over 26 rapid skirmishes.',
        },
        {
          id: 'tactical',
          label: 'Tactical 3-Card Hand',
          summary:
            'Optional strategic variant: hold 3 cards, pick which rank marches into battle, and optionally shuffle before War.',
        },
      ];
    case 'crazy_eights':
      return [
        {
          id: 'classic',
          label: 'Classic Wild Eights (Traditional)',
          summary:
            'Pure traditional shedding: only 8s are Wild, Draw-Until-Playable, starter 8s bury back into stock, and blocked hands score net difference.',
        },
        {
          id: 'countdown_club',
          label: 'Countdown Action Club',
          summary:
            'Wild 8s plus stackable Draw-2 Twos, Queen Skips, Jack Reverses, and 1-draw with Hold & Pass.',
        },
      ];
    case 'old_maid':
      return [
        {
          id: 'classic',
          label: 'Classic Pure Blind (Traditional)',
          summary:
            '51 cards (1 Queen removed): any two Queens pair off, draw blind from your Right neighbor & offer Left — zero points, zero tells.',
        },
        {
          id: 'tell_hunter',
          label: 'Tell-Hunter Club',
          summary:
            'Marked Q♠ club stakes with subtle card-twitch tells, Mix Hand fan scrambling, and safe-finish scoring.',
        },
      ];
    case 'gin_rummy':
      return [
        {
          id: 'standard',
          label: 'Standard Gin (Knock ≤ 10)',
          summary:
            'Traditional Gin: Turn-1 Upcard Pass, 3+ card Runs & Sets, Knock ≤ 10, defender layoffs & +25 Undercut, Gin +25, Big Gin +31.',
        },
        {
          id: 'oklahoma',
          label: 'Oklahoma Gin',
          summary:
            'Opening upcard sets the Knock limit (Ace = Gin-only); Spades double the hand score.',
        },
      ];
    case 'hearts':
      return [
        {
          id: 'classic',
          label: 'Classic Pass-3 Hearts',
          summary:
            'Pass 3 (Left/Right/Across/Hold), mandatory 2♣ lead, no points on Trick 1, and 26-pt Shoot the Moon (+26 to rivals or -26 survival).',
        },
        {
          id: 'jack_diamonds',
          label: 'Jack of Diamonds (-10)',
          summary: 'Classic Hearts plus capturing J♦ awards a -10 point bonus to its taker.',
        },
      ];
    case 'poker_holdem':
      return [
        {
          id: 'no_limit_club',
          label: 'No-Limit Hold’em',
          summary: 'Venue stakes ($5/$10 Park · $25/$50 Club · $100/$200 Velvet), 50BB stacks, and 2–6 seat psychology.',
        },
        {
          id: 'turbo_blinds',
          label: 'Turbo Blinds',
          summary: 'Sit-and-Go escalation starting $15/$30 with $5 antes—blinds rise every 5 hands until one winner remains.',
        },
        {
          id: 'heads_up_duel',
          label: 'Heads-Up Showdown',
          summary: 'High-pressure 1-on-1 duel where the Dealer posts Small Blind and every hand is live.',
        },
      ];
    case 'blackjack':
      return [
        {
          id: 'vegas_3_2',
          label: 'Classic 3:2 Vegas',
          summary: '6-deck shoe ($5–$500 limits), Dealer stands on all 17s (S17), 3:2 Naturals, DAS, Late Surrender & optional 21+3.',
        },
        {
          id: 'single_deck',
          label: 'Single-Deck Atlantic',
          summary: 'Single-deck 3:2 action ($5–$250 limits), sharp cut-card penetration, optional 21+3 side bet & House Rules.',
        },
        {
          id: 'high_roller_6deck',
          label: 'High-Roller 6-Deck',
          summary: '6-deck VIP limits ($25–$500), S17, 3:2 Naturals, optional 21+3 side bet, and $2,500 starting bankroll.',
        },
      ];
  }
}

export const GAME_RULES_DIGEST: Record<GameId, { objective: string; bullets: string[] }> = {
  go_fish: {
    objective:
      'Collect complete 4-card Books (Traditional Classic, 1 pt each across all 13 Books) or 3-card Trios & Cap 4th steals (Club Variation) by asking rivals for ranks you hold.',
    bullets: [
      'Traditional Classic: Ask any rival for a rank in your hand to lay complete 4-card Books (1 pt each); if your hand empties on your own turn, draw 1 card from the Pond and play out all 13 Books.',
      'Club Variation: Lay 3-card Trios right away (15 + 3× rank value; 2–10 face, J/Q/K = 10, A = 15), Cap the 4th card (+15 + rank value), and earn Clean Out (+15) with a visible 3-card Pond refill that ends your streak turn cleanly.',
      'Call the Hook (Club Variation): Wager ±20 pts on an Ask — +20 to you on a Hit, or +20 counter-bonus to the asked rival on a Miss.',
    ],
  },
  classic_war: {
    objective:
      'Capture all 52 cards in Traditional Classic War (or lead after 26 flips in Blitz 26) via simultaneous head-to-head face-down flips.',
    bullets: [
      'Traditional Classic War: Both decks stay strictly face-down with simultaneous flips, FIFO bottom-of-deck returns, and no mid-game shuffling — play until one seat captures all 52 cards.',
      'Matching ranks trigger WAR: 3 face-down burn cards each + 1 decisive face-up War Champion for the entire pot.',
      'Variations — Blitz 26: rapid 26-flip sprint; Tactical 3-Card Hand: choose from 3 held cards each round with an optional pre-War shuffle.',
    ],
  },
  crazy_eights: {
    objective:
      'Be first to empty your hand by matching the active suit or top discard rank (50 / 100 / 200-pt targets; penalties: 8 = 50, J/Q/K = 10, Ace = 1, 2–10 = face value).',
    bullets: [
      'Traditional Classic Wild Eights: Only 8s are Wild (declare any suit on the 4-Point Compass), a starter 8 is buried back into stock, Draw-Until-Playable when stuck, and blocked hands score the net difference.',
      'Countdown Action Club Variation: Adds stackable Draw-2 Twos, Queen Skips, Jack Reverses, and 1-draw with Hold & Pass.',
      'Empty your hand first to score penalty points left in rivals’ hands and race to the match target.',
    ],
  },
  old_maid: {
    objective:
      'Pair off matching ranks onto the table and avoid being the sole loser left holding the final unpaired Queen.',
    bullets: [
      'Traditional Classic Pure Blind: 51 cards (1 Queen removed); any two Queens pair off, draw blind from your Right neighbor and offer Left, with zero points and zero tells — sole loser holds the final unpaired Queen.',
      'Tell-Hunter Variation: Queen of Clubs is removed so marked Q♠ is unpairable — read subtle card-twitch tells before plucking, tap Mix Hand to scramble your fan, and score club stakes (+5 live pairs, +15/+10/+5 safe finishes, -10 Old Maid).',
      'Initial dealt pairs clear onto the table before the first blind draw begins.',
    ],
  },
  gin_rummy: {
    objective:
      'Arrange your 10-card hand into Sets (3–4 of a rank) and Suited Runs (3+ in sequence; Ace low A-2-3; deadwood: A = 1, 2–9 face, 10/J/Q/K = 10) to Knock or go Gin.',
    bullets: [
      'Opening & Deal: Every hand starts with the Turn-1 Upcard Pass (non-dealer option → dealer option → Stock draw), and the Winner Deals the next hand.',
      'Standard Gin (Traditional): Knock at ≤ 10 deadwood; non-Gin knocks allow optimal defender layoffs and award +25 Undercut if defender ties or beats your deadwood, while Gin scores +25 and 11-card Big Gin scores +31.',
      'Oklahoma Gin Variation: The opening upcard sets the Knock limit (Ace = Gin-only), and a Spade upcard doubles the hand score.',
    ],
  },
  hearts: {
    objective:
      'Finish with the LOWEST cumulative score when any seat reaches 50 / 100 / 150 pts (Hearts = +1 pt, Q♠ = +13 pts; optional Jack of Diamonds = -10 pts).',
    bullets: [
      'Classic Pass-3 Hearts (Traditional): Pass 3 cards (rotating Left / Right / Across / Hold), open Trick 1 with the mandatory 2♣ lead, and play no point cards (no Hearts or Q♠) on Trick 1.',
      'Always follow lead suit if able; Hearts cannot be led until broken.',
      'Shoot the Moon & Variations: Capturing all 13 Hearts + Q♠ (26 pts) deals +26 to rivals or triggers smart -26 survival; optional Jack of Diamonds (-10) awards a bonus to its taker.',
    ],
  },
  poker_holdem: {
    objective:
      'Build the strongest 5-card hand from your 2 Hole Cards and 5 Community Cards — or bluff the entire table out of the pot.',
    bullets: [
      'Four Betting Streets: Pre-Flop, Flop (3 cards), Turn (4th), and River (5th) with rotating Dealer Button and Blinds.',
      '6-Max Clay Chip Play: Fold, Check/Call, Raise with quick Pot presets or denomination chips, and exact Side Pots on All-Ins.',
      'Modes: No-Limit Hold’em ($5/$10 Park · $25/$50 Club · $100/$200 Velvet, 50BB), Turbo Blinds ($15/$30 + $5 ante), or Heads-Up Showdown.',
    ],
  },
  blackjack: {
    objective:
      'Outscore the House Dealer as close to 21 as possible without busting, with 3:2 Natural Blackjacks.',
    bullets: [
      'Natural 21: An opening Ace + 10-value card pays 3:2 instantly against non-Blackjack dealer hands.',
      'Full Casino Actions: Hit, Stand, Double Down, Split Pairs up to 4 hands, Insurance (2:1), and Late Surrender.',
      'Table Rules: Classic 3:2 Vegas ($5–$500, 6-deck S17), Single-Deck Atlantic ($5–$250), or High-Roller 6-Deck ($25–$500, $2,500 bankroll) + optional 21+3 (5:1–100:1).',
    ],
  },
};

function renderCloseSvg(): string {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
}

/**
 * Native Apple-Arcade swipe-down-to-dismiss touch physics on any spatial tray header / brass crown grabber.
 */
function wireTraySwipeDismiss(modalRoot: HTMLElement, onDismiss: () => void): void {
  const trayEl = modalRoot.querySelector<HTMLElement>('.spatial-tray');
  const handleEl = modalRoot.querySelector<HTMLElement>('.spatial-tray__header');
  const grabberEl = modalRoot.querySelector<HTMLElement>('.spatial-tray__grabber');
  if (!trayEl || !handleEl) return;

  let activePid: number | null = null;
  let startY = 0;
  let startTime = 0;
  let lastDy = 0;

  const move = (e: PointerEvent) => {
    const pid = e.pointerId ?? 1;
    if (activePid === null || pid !== activePid) return;
    const rawDy = e.clientY - startY;
    // Rubber-band resistance when pulling upward; 1:1 tactile follow downward
    lastDy = rawDy < 0 ? rawDy * 0.16 : rawDy;
    trayEl.style.transform = `translateY(${lastDy.toFixed(1)}px)`;
  };

  const finish = () => {
    if (activePid === null) return;
    activePid = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    const dt = Math.max(16, Date.now() - startTime);
    const vy = lastDy / dt;
    if (lastDy > 54 || (lastDy > 24 && vy > 0.42)) {
      trayEl.style.transition = 'transform 160ms ease-in, opacity 160ms ease-in';
      trayEl.style.transform = 'translateY(105%)';
      trayEl.style.opacity = '0';
      window.setTimeout(onDismiss, 140);
    } else {
      trayEl.style.transition = 'transform 220ms var(--ease-sheet)';
      trayEl.style.transform = '';
    }
  };

  const begin = (e: PointerEvent) => {
    if ((e.target as HTMLElement | null)?.closest('button, a, input, [role="slider"]')) return;
    activePid = e.pointerId ?? 1;
    startY = e.clientY;
    startTime = Date.now();
    lastDy = 0;
    trayEl.style.transition = 'none';
    (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(activePid);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  for (const el of [handleEl, grabberEl]) {
    if (!el) continue;
    el.addEventListener('pointerdown', begin);
  }
}

/**
 * 1. Lobby Screen: ZERO visible DOM boxes! Pure `sr-only` semantic WCAG mirror for all 6 3D game stations & utilities.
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
    <nav class="sr-only" aria-label="The Classics Card Table">
      <h1>THE CLASSICS — Eight Classic 3D Card Games</h1>
      ${GAMES_CATALOG.map(
        (g) =>
          `<button type="button" data-testid="lobby-game-${g.id}" data-game-id="${g.id}">Deal ${esc(g.title)} (${esc(g.playerCounts)})</button>`,
      ).join('')}
      <button type="button" data-testid="lobby-util-partners" data-lobby-util="partners" data-folio-tab="partners">Choose Your Partner (${MASCOTS_CATALOG.length} Rivals)</button>
      <button type="button" data-testid="lobby-util-worlds" data-lobby-util="worlds" data-folio-tab="worlds_decks">Venues</button>
      <button type="button" data-testid="lobby-util-decks" data-lobby-util="decks" data-folio-tab="decks">Decks</button>
      <button type="button" data-testid="lobby-util-rules_daily" data-lobby-util="rules_daily" data-folio-tab="daily">Daily Club &amp; Trophies</button>
      <button type="button" data-testid="lobby-util-audio" data-lobby-util="audio" data-folio-tab="settings">Settings &amp; Audio</button>
    </nav>
  `;

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((btn) => {
    const gameId = btn.dataset.gameId as GameId;
    btn.addEventListener('click', () => callbacks.onSelectGame(gameId));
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
    const utilityId = (btn.dataset.lobbyUtil ?? 'rules_daily') as
      | 'worlds'
      | 'partners'
      | 'rules_daily'
      | 'audio';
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
 * 2. Active Table Screen fallback corner controls + sr-only ARIA mirror.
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
    <button type="button" class="brass-pin brass-pin--top-left" data-testid="pin-home" aria-label="Return to Lobby" title="Lobby">
      <span class="brass-pin__coin">⌂</span>
    </button>
    <button type="button" class="brass-pin brass-pin--top-right-second" data-testid="pin-ledger" aria-label="Open Rules" title="Rules">
      <span class="brass-pin__coin">▤</span>
    </button>
    <button type="button" class="brass-pin brass-pin--top-right" data-testid="pin-folio" aria-label="Settings and Audio" title="Settings">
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
          ? `<button type="button" data-testid="sr-pond">Draw from ${visual.gameId === 'go_fish' ? 'Pond' : 'Stock'} (${visual.pond.count})</button>`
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
  uiRoot.querySelector('[data-testid="pin-ledger"]')?.addEventListener('click', () => callbacks.onOpenFolio('rules'));
  uiRoot.querySelector('[data-testid="pin-folio"]')?.addEventListener('click', () => callbacks.onOpenFolio('settings'));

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
 * 3. Single-Purpose Frameless Spatial Trays (ZERO 9-tab dashboard, ZERO boxes-inside-boxes!)
 *    - Venues (`worlds_decks`): Edge-to-edge single-row visual filmstrip
 *    - Rivals (`partners`): Single-row frameless puppet bust carousel
 *    - Decks (`decks`): Horizontal fanned tuck-box + card-back row + crisp 2-Color/4-Color switch
 *    - Settings & Audio (`settings` / `audio`): Minimal, scrollbar-free 6-row hairline list
 *    - Daily & Trophies (`daily` / `trophies`): Clean frameless single-sheet hairline list
 *    - Rules (`rules`): Frameless hairline rules reference
 */
let parlorTextureVarsInstalled = false;
function ensureParlorTextureVars(): void {
  if (parlorTextureVarsInstalled || typeof document === 'undefined') return;
  parlorTextureVarsInstalled = true;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--tex-leather', `url('${resolvePublicAssetUrl('./textures/pebbled_leather_albedo.webp')}')`);
  rootStyle.setProperty('--tex-walnut', `url('${resolvePublicAssetUrl('./textures/walnut_wood.jpg')}')`);
  rootStyle.setProperty('--tex-linen', `url('${resolvePublicAssetUrl('./textures/card_linen.jpg')}')`);
}

function ensureDeckThumbsPreloaded(): void {
  warmDeckThumbsInBackground(true);
}

interface UiCareerTourStop {
  index: number;
  worldId: WorldId;
  title: string;
  minEarnings: number;
  unlocked: boolean;
  isCurrent: boolean;
}

interface UiCareerSnapshot {
  clubBankroll: number;
  lifetimeEarnings: number;
  netCareerProfit: number;
  bestSinglePayday: number;
  careerTier: string;
  tourIndex: number;
  tourStopName: string;
  nextTourStopName: string | null;
  nextTourTarget: number | null;
  tourProgress01: number;
  allTourStops: UiCareerTourStop[];
  defeatedVenueBosses?: string[];
  hotStreakCount?: number;
  hotStreakMultiplier?: number;
  perGameStats: Array<{
    gameId: GameId;
    played: number;
    wins: number;
    losses: number;
    netChips: number;
    bestPayday: number;
  }>;
  rivalRecords: Array<{
    rivalId: MascotId;
    wins: number;
    losses: number;
    netChips: number;
  }>;
  canClaimDailyReload: boolean;
  dailyReloadAmount: number;
}

const DEFAULT_TOUR_STOPS: ReadonlyArray<{ worldId: WorldId; title: string; minEarnings: number }> = [
  { worldId: 'park_bench', title: 'Park Bench Regular', minEarnings: 0 },
  { worldId: 'kitchen_morning', title: 'Kitchen Table Shark', minEarnings: 500 },
  { worldId: 'conservatory_hearth', title: 'Conservatory Contender', minEarnings: 1500 },
  { worldId: 'aquarium_slate', title: 'Aquarium High-Roller', minEarnings: 4000 },
  { worldId: 'pullman_express', title: 'Pullman Express VIP', minEarnings: 8500 },
  { worldId: 'velvet_club', title: 'Velvet Club Legend', minEarnings: 15000 },
];

export function readUiCareerSnapshot(save: SaveState): UiCareerSnapshot {
  const api = SaveStoreApi as unknown as {
    getCareerSnapshot?: (s?: SaveState) => Partial<UiCareerSnapshot>;
  };
  const live = typeof api.getCareerSnapshot === 'function' ? api.getCareerSnapshot(save) : null;
  const pokerBank = typeof save.stats?.pokerBankroll === 'number' ? save.stats.pokerBankroll : 1000;
  const bjBank = typeof save.stats?.blackjackBankroll === 'number' ? save.stats.blackjackBankroll : 1000;
  const clubBankroll =
    typeof live?.clubBankroll === 'number' ? live.clubBankroll : Math.max(1000, pokerBank, bjBank);
  const wonByGame = save.stats?.gamesWonByGame ?? {};
  const winsTotal = Object.values(wonByGame).reduce((s, n) => s + (typeof n === 'number' ? n : 0), 0);
  const lifetimeEarnings =
    typeof live?.lifetimeEarnings === 'number'
      ? live.lifetimeEarnings
      : Math.max(0, winsTotal * 125 + Math.max(0, clubBankroll - 1000));
  const netCareerProfit =
    typeof live?.netCareerProfit === 'number' ? live.netCareerProfit : clubBankroll - 1000;
  const bestSinglePayday =
    typeof live?.bestSinglePayday === 'number' ? live.bestSinglePayday : Math.max(0, netCareerProfit);
  let tourIndex = typeof live?.tourIndex === 'number' ? live.tourIndex : 0;
  if (typeof live?.tourIndex !== 'number') {
    for (let i = DEFAULT_TOUR_STOPS.length - 1; i >= 0; i -= 1) {
      if (lifetimeEarnings >= DEFAULT_TOUR_STOPS[i].minEarnings) {
        tourIndex = i;
        break;
      }
    }
  }
  const curStop = DEFAULT_TOUR_STOPS[Math.max(0, Math.min(DEFAULT_TOUR_STOPS.length - 1, tourIndex))];
  const nextStop = DEFAULT_TOUR_STOPS[tourIndex + 1] ?? null;
  const fallbackStops: UiCareerTourStop[] = DEFAULT_TOUR_STOPS.map((st, idx) => ({
    index: idx,
    worldId: st.worldId,
    title: st.title,
    minEarnings: st.minEarnings,
    unlocked: lifetimeEarnings >= st.minEarnings || idx <= tourIndex,
    isCurrent: idx === tourIndex,
  }));
  const tourProgress01 =
    typeof live?.tourProgress01 === 'number'
      ? Math.max(0, Math.min(1, live.tourProgress01))
      : nextStop
        ? Math.max(0, Math.min(1, lifetimeEarnings / Math.max(1, nextStop.minEarnings)))
        : 1;
  const fallbackPerGame = GAMES_CATALOG.map((g) => {
    const wins = typeof wonByGame[g.id] === 'number' ? (wonByGame[g.id] ?? 0) : 0;
    return {
      gameId: g.id,
      played: wins,
      wins,
      losses: 0,
      netChips: 0,
      bestPayday: 0,
    };
  });
  const fallbackRivals = MASCOTS_CATALOG.map((m) => ({
    rivalId: m.id,
    wins: 0,
    losses: 0,
    netChips: 0,
  }));
  return {
    clubBankroll,
    lifetimeEarnings,
    netCareerProfit,
    bestSinglePayday,
    careerTier: live?.careerTier ?? curStop.title,
    tourIndex,
    tourStopName: live?.tourStopName ?? curStop.title,
    nextTourStopName: live?.nextTourStopName !== undefined ? live.nextTourStopName : nextStop?.title ?? null,
    nextTourTarget: live?.nextTourTarget !== undefined ? live.nextTourTarget : nextStop?.minEarnings ?? null,
    tourProgress01,
    allTourStops: Array.isArray(live?.allTourStops) && live.allTourStops.length > 0 ? live.allTourStops : fallbackStops,
    perGameStats: Array.isArray(live?.perGameStats) && live.perGameStats.length > 0 ? live.perGameStats : fallbackPerGame,
    rivalRecords: Array.isArray(live?.rivalRecords) && live.rivalRecords.length > 0 ? live.rivalRecords : fallbackRivals,
    canClaimDailyReload: Boolean(live?.canClaimDailyReload),
    dailyReloadAmount: typeof live?.dailyReloadAmount === 'number' ? live.dailyReloadAmount : 500,
  };
}

function fmtCareerChips(n: number, signed = false): string {
  const safe = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  const absVal = Math.abs(safe);
  const hasCents = Math.abs(absVal - Math.round(absVal)) > 0.001;
  const absStr = hasCents
    ? `$${absVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `$${Math.round(absVal).toLocaleString('en-US')}`;
  if (!signed) return safe < 0 ? `-${absStr}` : absStr;
  return safe > 0 ? `+${absStr}` : safe < 0 ? `-${absStr}` : '$0';
}

const FALLBACK_BANK_STORAGE_KEY = 'the_classics_club_bank_v1';
const FALLBACK_CELEB_STORAGE_KEY = 'the_classics_celebration_vault_v1';

interface Stage14SaveStoreBridge {
  getClubBankLedger?: (s?: SaveState | null) => ClubBankLedgerState;
  getClubBankVaultSnapshot?: (s?: SaveState | null, w?: WorldId) => ClubBankVaultSummary;
  applyManualBankRepayment?: (
    amount: number,
    worldId?: WorldId,
  ) => { save: SaveState; ledger: ClubBankLedgerState; receipt: { headline: string } | null };
  previewTableBuyInAffordability?: (
    gameId: GameId,
    worldId: WorldId,
    stakesTier?: 'quick' | 'standard' | 'grand',
  ) => BuyInAffordabilityPreview;
  getCelebrationVault?: (s?: SaveState | null) => CelebrationVaultState;
  purchaseAndSaveCelebrationStyle?: (
    styleId: CelebrationStyleId,
    worldId?: WorldId,
  ) => { ok: boolean; message: string; vault: CelebrationVaultState; ledger: ClubBankLedgerState };
  equipAndSaveCelebrationStyle?: (styleId: CelebrationStyleId) => { vault: CelebrationVaultState };
  hasSeenQuickStartForGame?: (gameId: GameId, s?: SaveState | null) => boolean;
  shouldShowQuickStartForGame?: (gameId: GameId, s?: SaveState | null) => boolean;
  markQuickStartSeen?: (gameId: GameId) => unknown;
  resetAllQuickStartGuides?: () => unknown;
}

export function readStage14BankAndVault(
  save: SaveState | null | undefined,
  worldId: WorldId = 'park_bench',
): {
  ledger: ClubBankLedgerState;
  vaultSummary: ClubBankVaultSummary;
  celebrationVault: CelebrationVaultState;
} {
  const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
  const saveRec = (save ?? {}) as unknown as Record<string, unknown>;
  const bankroll =
    save?.career?.clubBankroll ?? save?.stats?.pokerBankroll ?? save?.stats?.blackjackBankroll ?? 1000;
  let storedLedgerRaw: unknown = saveRec.clubBankLedger;
  if (!storedLedgerRaw && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(FALLBACK_BANK_STORAGE_KEY);
      if (raw) storedLedgerRaw = JSON.parse(raw);
    } catch {
      // Ignore sandbox storage errors
    }
  }
  const ledger =
    typeof bridge.getClubBankLedger === 'function'
      ? bridge.getClubBankLedger(save ?? undefined)
      : syncHumanCashWithCareerBankroll(normalizeClubBankLedger(storedLedgerRaw), bankroll, worldId);
  const vaultSummary =
    typeof bridge.getClubBankVaultSnapshot === 'function'
      ? bridge.getClubBankVaultSnapshot(save ?? undefined, worldId)
      : getClubBankVaultSummary(ledger, worldId);

  let storedCelebRaw: unknown = saveRec.celebrationVault;
  if (!storedCelebRaw && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(FALLBACK_CELEB_STORAGE_KEY);
      if (raw) storedCelebRaw = JSON.parse(raw);
    } catch {
      // Ignore sandbox storage errors
    }
  }
  const bossCount = save?.career?.defeatedVenueBosses?.length ?? 0;
  const celebrationVault =
    typeof bridge.getCelebrationVault === 'function'
      ? bridge.getCelebrationVault(save ?? undefined)
      : syncCelebrationUnlocksWithCareer(normalizeCelebrationVaultState(storedCelebRaw), ledger, bossCount).vault;

  return { ledger, vaultSummary, celebrationVault };
}

export function previewStage14BuyIn(
  save: SaveState | null | undefined,
  gameId: GameId,
  worldId: WorldId,
): BuyInAffordabilityPreview {
  const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
  if (typeof bridge.previewTableBuyInAffordability === 'function') {
    return bridge.previewTableBuyInAffordability(gameId, worldId, 'standard');
  }
  const { ledger } = readStage14BankAndVault(save, worldId);
  return evaluateBuyInAffordability(ledger, 'human', gameId, worldId, 'standard');
}

export function hasSeenGameQuickStart(gameId: GameId, save?: SaveState | null): boolean {
  const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
  if (hasSeenBeginnerQuickStartInStorage(gameId)) return true;
  if (typeof bridge.hasSeenQuickStartForGame === 'function') {
    return bridge.hasSeenQuickStartForGame(gameId, save);
  }
  const seenMap = (save as unknown as { seenQuickStartByGame?: Partial<Record<GameId, boolean>> } | null)?.seenQuickStartByGame;
  return !shouldAutoShowBeginnerQuickStart(seenMap ?? loadSeenBeginnerQuickStartsFromStorage(), gameId);
}

export function markGameQuickStartSeenEverywhere(gameId: GameId): void {
  recordBeginnerQuickStartSeenInStorage(gameId);
  const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
  bridge.markQuickStartSeen?.(gameId);
}

export function resetAllGameQuickStartsEverywhere(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(QUICK_START_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
  bridge.resetAllQuickStartGuides?.();
}

export function renderBeginnerQuickStartCardHtml(
  gameId: GameId,
  opts?: { ctaLabel?: string },
): string {
  const card = getBeginnerQuickStartCard(gameId);
  const stepLabels = ['1. THE GOAL', '2. ON YOUR TURN', '3. HOW YOU WIN'] as const;
  const stepsHtml = card.steps
    .map((st, idx) => {
      const miniCards = st.exampleCards
        .map((tok) => {
          const g = parseMiniCardToken(tok);
          const suitCls =
            g.suit === 'diamonds'
              ? 'is-diamonds'
              : g.suit === 'clubs'
                ? 'is-clubs'
                : g.isRed
                  ? 'is-hearts'
                  : 'is-spades';
          return `<span class="qs-mini-card ${g.isRed ? 'is-red' : ''} ${suitCls}" data-suit="${g.suit}"><b>${esc(g.rankLabel)}</b><em>${g.suitSymbol}</em></span>`;
        })
        .join('');
      return `
        <div class="quickstart-step" data-testid="quickstart-step-${st.stepNumber}">
          <div class="quickstart-step__top">
            <span class="quickstart-step__kicker">${stepLabels[idx] ?? `${st.stepNumber}.`} · ${esc(st.verbHeading)}</span>
            <span class="quickstart-step__cards" aria-hidden="true">${miniCards}</span>
          </div>
          <p class="quickstart-step__detail">${esc(st.detail)}</p>
        </div>
      `;
    })
    .join('');

  return `
    <div class="quickstart-overlay" data-testid="beginner-quickstart-overlay" data-game="${esc(gameId)}" role="dialog" aria-modal="true" aria-label="${esc(card.title)} — How to Play in 15 Seconds">
      <div class="quickstart-overlay__backdrop" data-quickstart-dismiss="1" aria-hidden="true"></div>
      <article class="quickstart-card" data-testid="beginner-quickstart-card">
        <header class="quickstart-card__head">
          <div class="quickstart-card__title-wrap">
            <span class="quickstart-card__eyebrow">★ HOW TO PLAY IN 15 SECONDS</span>
            <h3 class="quickstart-card__title">${esc(card.title)}</h3>
            <p class="quickstart-card__goal">${esc(card.howYouWin)}</p>
          </div>
          <button type="button" class="quickstart-card__close" data-quickstart-dismiss="1" data-testid="quickstart-close-btn" aria-label="Close Quick-Start Guide">✕</button>
        </header>
        <div class="quickstart-card__steps">
          ${stepsHtml}
        </div>
        <div class="quickstart-card__tip">
          <span class="quickstart-card__tip-line"><strong>Table Tip:</strong> ${esc(card.turnOneTip)}</span>
          <span class="quickstart-card__stakes-line">♛ ${esc(card.clubStakesLine)}</span>
        </div>
        <footer class="quickstart-card__foot">
          <button type="button" class="quickstart-card__cta" data-quickstart-dismiss="1" data-testid="quickstart-got-it-btn">${esc(opts?.ctaLabel ?? `Got It — ${card.ctaLabel}`)}</button>
        </footer>
      </article>
    </div>
  `;
}

export function mountBeginnerQuickStartOverlay(
  gameId: GameId,
  opts?: { ctaLabel?: string; onDismiss?: () => void },
): void {
  if (typeof document === 'undefined') return;
  markGameQuickStartSeenEverywhere(gameId);
  let host = document.getElementById('quickstart-overlay-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'quickstart-overlay-host';
    document.body.appendChild(host);
  }
  host.innerHTML = renderBeginnerQuickStartCardHtml(gameId, { ctaLabel: opts?.ctaLabel });
  const closeOverlay = () => {
    markGameQuickStartSeenEverywhere(gameId);
    if (host) host.innerHTML = '';
    window.removeEventListener('keydown', onKey, true);
    opts?.onDismiss?.();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      closeOverlay();
    }
  };
  window.addEventListener('keydown', onKey, true);
  host.querySelectorAll<HTMLElement>('[data-quickstart-dismiss]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeOverlay();
    });
  });
}

// [Stage 5 #9] Explicit Numbered Seat-Slot Model + TRUE Tap-to-Deselect Helpers
function buildInitialSeatSlots(opponents: readonly MascotId[], needed: number): Array<MascotId | null> {
  if (needed <= 0) return [];
  const fallback = MASCOTS_CATALOG.map((m) => m.id);
  const out: Array<MascotId | null> = [];
  for (const m of [...opponents, ...fallback]) {
    if (!out.includes(m)) out.push(m);
    if (out.length >= needed) break;
  }
  return out;
}

function resizeSeatSlots(
  prev: Array<MascotId | null>,
  opponents: readonly MascotId[],
  needed: number,
): Array<MascotId | null> {
  if (needed <= 0) return [];
  const next: Array<MascotId | null> = prev.slice(0, needed);
  const used = new Set(next.filter((x): x is MascotId => x !== null));
  const pool = [...opponents, ...MASCOTS_CATALOG.map((m) => m.id)];
  while (next.length < needed) {
    const candidate = pool.find((id) => !used.has(id)) ?? null;
    next.push(candidate);
    if (candidate) used.add(candidate);
  }
  return next;
}

function materializeOpponentsFromSlots(
  seatSlots: Array<MascotId | null>,
  prevOpponents: readonly MascotId[],
  fillEmptySlots: boolean,
): MascotId[] {
  const fallback = MASCOTS_CATALOG.map((m) => m.id);
  const assigned = seatSlots.filter((x): x is MascotId => x !== null);
  const used = new Set<MascotId>(assigned);
  const pool = [...prevOpponents, ...fallback].filter((id) => !used.has(id));
  const resolvedPrefix: MascotId[] = [];
  if (fillEmptySlots) {
    for (const slot of seatSlots) {
      if (slot) {
        resolvedPrefix.push(slot);
      } else {
        const nextFill = pool.shift();
        if (nextFill) {
          resolvedPrefix.push(nextFill);
          used.add(nextFill);
        }
      }
    }
  } else {
    resolvedPrefix.push(...assigned);
  }
  const targetLen = Math.max(5, seatSlots.length);
  const out = [...resolvedPrefix];
  for (const m of [...pool, ...fallback]) {
    if (out.length >= targetLen) break;
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

function pickRandomSeatSlots(needed: number): Array<MascotId | null> {
  if (needed <= 0) return [];
  const pool = MASCOTS_CATALOG.map((m) => m.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, needed);
}

function renderSeatSlotsBarHtml(
  seatSlots: Array<MascotId | null>,
  focusedSlotIdx: number,
  opts?: { compact?: boolean; allowVacate?: boolean },
): string {
  const allowVacate = opts?.allowVacate !== false;
  const singleCls = seatSlots.length === 1 ? ' setup-seat-slots--single' : '';
  const cls = (opts?.compact ? 'setup-seat-slots setup-seat-slots--compact' : 'setup-seat-slots') + singleCls;
  const shortNum = seatSlots.length >= 4;
  return `
    <div class="${cls}" data-testid="seat-slots-strip" role="group" aria-label="Table Seat Assignments">
      ${seatSlots
        .map((mid, idx) => {
          const isFocused = idx === focusedSlotIdx;
          const seatLabel = shortNum ? `S${idx + 1}` : `Seat ${idx + 1}`;
          if (!mid) {
            return `
              <div class="setup-seat-slot is-empty ${isFocused ? 'is-focused' : ''}" data-testid="seat-slot-${idx}" data-seat-empty="1">
                <button
                  type="button"
                  class="setup-seat-slot__focus"
                  data-focus-seat="${idx}"
                  data-testid="seat-slot-focus-${idx}"
                  aria-label="Seat ${idx + 1} empty — tap an animal below to assign"
                  aria-pressed="${isFocused ? 'true' : 'false'}"
                >
                  <span class="setup-seat-slot__ring setup-seat-slot__ring--empty" aria-hidden="true">
                    <span class="setup-seat-slot__plus">+</span>
                    <span class="setup-seat-slot__tap">TAP</span>
                  </span>
                  <span class="setup-seat-slot__num">${seatLabel}</span>
                  <span class="setup-seat-slot__empty-lbl">Pick Below</span>
                </button>
              </div>
            `;
          }
          const mascot = getMascotDef(mid);
          const cameoFallback = getMascotCameoFallbackDataUri(mascot.name, mascot.accentColor);
          // Use compact head-framed `avatar.webp` (`mascot.artPath`, ~25KB) so S1..S5 portraits render immediately with 0 blank wells!
          const cameoImg = resolveOfflineSafeImgSrc(
            withAssetVersion(resolvePublicAssetUrl(mascot.artPath)),
            cameoFallback,
          );
          return `
            <div class="setup-seat-slot is-filled ${isFocused ? 'is-focused' : ''}" data-testid="seat-slot-${idx}" data-seat-mascot="${mid}">
              <button
                type="button"
                class="setup-seat-slot__focus"
                data-focus-seat="${idx}"
                data-testid="seat-slot-focus-${idx}"
                aria-label="Seat ${idx + 1}: ${esc(mascot.name)} (tap to target seat)"
                aria-pressed="${isFocused ? 'true' : 'false'}"
              >
                <span class="setup-seat-slot__num">${seatLabel}</span>
                <span class="setup-seat-slot__avatar-wrap">
                  <img
                    class="setup-seat-slot__avatar"
                    src="${esc(cameoImg.src)}"
                    data-fallback-src="${esc(cameoFallback)}"
                    style="background:url('${esc(cameoFallback)}') center/cover no-repeat;"
                    ${cameoImg.deferredOfflineUrl ? `data-offline-src="${esc(cameoImg.deferredOfflineUrl)}"` : ''}
                    loading="eager"
                    decoding="sync"
                    alt="${esc(mascot.name)}"
                  />
                </span>
                <span class="setup-seat-slot__name">${esc(mascot.name)}</span>
              </button>
              ${
                allowVacate
                  ? `<button
                type="button"
                class="setup-seat-slot__clear"
                data-clear-seat="${idx}"
                data-testid="seat-slot-clear-${idx}"
                aria-label="Remove ${esc(mascot.name)} from Seat ${idx + 1}"
                title="Remove from Seat ${idx + 1}"
              >×</button>`
                  : ''
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderParlorFolioModal(
  modalRoot: HTMLElement,
  initialTab: FolioTabId,
  ctx: {
    getConfig: () => ClubTableConfig;
    getSave: () => SaveState;
    audioEngine: AudioEngine;
    inActiveMatch: boolean;
    onUpdateConfig: (patch: Partial<ClubTableConfig> & { houseRules?: Partial<HouseRulesOptions> }) => void;
    onUpdateProfile: (patch: Partial<SaveState['profile']>) => void;
    onUpdateGameplayOptions?: (patch: Partial<GameplayOptions>) => void;
    onUpdateHouseRules?: (patch: Partial<HouseRulesOptions>) => void;
    onUpdateAudio: (patch: Partial<SaveState['audio']>) => void;
    onCustomCardBackChanged: (dataUrl?: string) => void;
    getCustomCardBackUrl?: () => string | undefined;
    onDealGame: (configOverride?: Partial<ClubTableConfig>) => void;
    onReturnLobby: () => void;
    onClose: () => void;
  },
): void {
  ensureParlorTextureVars();
  let trayKind: SpatialTrayKind = resolveSpatialTrayKind(normalizeFolioTabId(initialTab));
  let dailySubTab: 'daily' | 'trophies' | 'career' | 'vault' =
    initialTab === 'trophies'
      ? 'trophies'
      : initialTab === 'career'
        ? 'career'
        : (initialTab as string) === 'vault'
          ? 'vault'
          : 'daily';
  let vaultStatusToast = '';
  let trophyFilter: GameId | 'all' | 'club' = 'all';
  const initCfg = ctx.getConfig();
  const initNeededRivals =
    initCfg.gameId === 'blackjack' ? Math.max(0, initCfg.playerCount - 1) : Math.max(1, initCfg.playerCount - 1);
  let partnerSeatSlots: Array<MascotId | null> = buildInitialSeatSlots(initCfg.opponents, initNeededRivals);
  let partnerFocusedSlotIdx = 0;
  let rulesGameId: GameId = initCfg.gameId;
  let updateStatusText = `BUILD ${getCurrentBuildId()}`;
  let updateReady = false;

  let escapeAc: AbortController | null = null;
  const close = () => {
    if (trayKind === 'partners' && partnerSeatSlots.some((s) => s === null)) {
      const filled = materializeOpponentsFromSlots(partnerSeatSlots, ctx.getConfig().opponents, true);
      ctx.onUpdateConfig({ opponents: filled });
    }
    escapeAc?.abort();
    escapeAc = null;
    modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
    modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open');
    }
    ctx.onClose();
  };
  if (typeof window !== 'undefined') {
    escapeAc = new AbortController();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && modalRoot.classList.contains('is-open')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          void ctx.audioEngine.playMenuUiFoley?.('tray_close');
          close();
        }
      },
      { capture: true, signal: escapeAc.signal },
    );
  }

  const render = () => {
    const prevScrollX =
      modalRoot.querySelector<HTMLElement>('[data-tray-scroll-x]')?.scrollLeft ?? 0;
    const prevScrollY =
      modalRoot.querySelector<HTMLElement>('[data-folio-body]')?.scrollTop ?? 0;

    const cfg = ctx.getConfig() as ClubTableConfigWithHouseRules;
    const save = ctx.getSave();
    const gpOpts = getGameplayOptions(save);
    const activeHouseRules = resolveActiveHouseRules(cfg, save);
    const gameDef = getGameDef(cfg.gameId);
    const canonicalWorld = resolveWorldId(cfg.worldId);
    const canonicalDeck = resolveDeckId(cfg.deckId);

    let title = '';
    let subtitle = '';
    let titlePrefixHtml = '';
    let headerRightExtra = '';
    let bodyHtml = '';
    let trayVariantCls = '';
    let trayInlineStyle = '';

    if (trayKind === 'worlds_decks') {
      warmVenueThumbsInBackground();
      trayVariantCls = 'spatial-tray--open-stage spatial-tray--filmstrip';
      title = 'Venues';
      subtitle = `${shortVenueLabel(getWorldDef(canonicalWorld).name)} · ${WORLDS_CATALOG.length} Rooms`;
      headerRightExtra = '';
      bodyHtml = `
        <div class="spatial-filmstrip spatial-filmstrip--venues" data-tray-scroll-x="1" data-testid="venues-filmstrip">
          ${WORLDS_CATALOG.map((w) => {
            const thumbFallback = getVenueThumbFallbackDataUri(w.name, w.feltHex);
            const thumbImg = resolveOfflineSafeImgSrc(
              withAssetVersion(resolvePublicAssetUrl(w.backdropPath)),
              thumbFallback,
            );
            const selected = canonicalWorld === w.id;
            return `
              <button
                type="button"
                class="venue-strip-item ${selected ? 'is-selected' : ''}"
                data-pick-world="${w.id}"
                data-testid="world-card-${w.id}"
                aria-pressed="${selected ? 'true' : 'false'}"
                aria-label="${esc(w.name)}"
              >
                <span class="venue-postcard">
                  <span class="venue-strip-item__frame">
                    <img
                      class="venue-strip-item__img"
                      src="${esc(thumbImg.src)}"
                      data-fallback-src="${esc(thumbFallback)}"
                      ${thumbImg.deferredOfflineUrl ? `data-offline-src="${esc(thumbImg.deferredOfflineUrl)}"` : ''}
                      loading="eager"
                      decoding="async"
                      alt="${esc(w.name)}"
                    />
                    ${selected ? '<span class="s4-selected-check" aria-hidden="true">✓</span>' : ''}
                  </span>
                  <span class="venue-strip-item__title">${esc(shortVenueLabel(w.name))}</span>
                </span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    } else if (trayKind === 'partners') {
      trayVariantCls = 'spatial-tray--open-stage spatial-tray--carousel spatial-tray--rivals-slots';
      const neededCount =
        cfg.gameId === 'blackjack' ? Math.max(0, cfg.playerCount - 1) : Math.max(1, cfg.playerCount - 1);
      if (partnerSeatSlots.length !== neededCount) {
        partnerSeatSlots = resizeSeatSlots(partnerSeatSlots, cfg.opponents, neededCount);
      }
      if (partnerFocusedSlotIdx >= Math.max(1, neededCount)) {
        partnerFocusedSlotIdx = 0;
      }
      const filledCount = partnerSeatSlots.filter((s) => s !== null).length;
      title = 'Rivals';
      subtitle =
        neededCount === 0
          ? `House Dealer · Solo Blackjack`
          : `${filledCount}/${neededCount} Seated · Tap × or rival to vacate`;
      headerRightExtra =
        neededCount > 0
          ? `<button type="button" class="setup-randomize-btn" data-randomize-seats="1" data-testid="rivals-randomize-btn">↻ Randomize</button>`
          : '';
      bodyHtml = `
        ${neededCount > 0 ? renderSeatSlotsBarHtml(partnerSeatSlots, partnerFocusedSlotIdx) : ''}
        <div class="spatial-filmstrip spatial-filmstrip--rivals" data-tray-scroll-x="1" data-testid="rivals-carousel">
          ${MASCOTS_CATALOG.map((m) => {
            const seatIdx = partnerSeatSlots.indexOf(m.id);
            const isSeated = seatIdx >= 0;
            const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
            const cameoImg = resolveOfflineSafeImgSrc(
              withAssetVersion(resolvePublicAssetUrl(m.artPath)),
              cameoFallback,
            );
            const playstyle = RIVAL_PLAYSTYLE_SHORT[m.id] ?? m.badge;
            const dossierMap = (
              save as unknown as {
                rivalReadDossier?: Partial<
                  Record<MascotId, Array<{ tellType?: string; summary: string; verifiedCount?: number }>>
                >;
              }
            ).rivalReadDossier;
            const topTell = dossierMap?.[m.id]?.[0];
            const tellBadgeHtml = topTell?.summary
              ? `<span class="rival-carousel-item__tell" data-testid="rival-tell-${m.id}" title="${esc(topTell.summary)}"><svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M1.5 8s2.6-4.2 6.5-4.2S14.5 8 14.5 8s-2.6 4.2-6.5 4.2S1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="2"/></svg>${esc(topTell.summary)}${topTell.verifiedCount && topTell.verifiedCount > 1 ? ` ×${topTell.verifiedCount}` : ''}</span>`
              : '';
            return `
              <button
                type="button"
                class="rival-carousel-item ${isSeated ? 'is-selected' : ''}"
                data-toggle-partner="${m.id}"
                data-testid="partner-card-${m.id}"
                aria-pressed="${isSeated ? 'true' : 'false'}"
                aria-label="${esc(m.name)} — ${esc(playstyle)}${isSeated ? ` (Seat ${seatIdx + 1} — tap to remove)` : ` (tap to assign to Seat ${partnerFocusedSlotIdx + 1})`}"
              >
                <span class="rival-carousel-item__bust-well">
                  <img
                    class="rival-carousel-item__bust"
                    src="${esc(cameoImg.src)}"
                    data-fallback-src="${esc(cameoFallback)}"
                    ${cameoImg.deferredOfflineUrl ? `data-offline-src="${esc(cameoImg.deferredOfflineUrl)}"` : ''}
                    loading="eager"
                    decoding="sync"
                    alt="${esc(m.name)}"
                  />
                  ${
                    isSeated
                      ? `<span class="rival-carousel-item__seat-badge">Seat ${seatIdx + 1} ×</span>`
                      : ''
                  }
                </span>
                <span class="rival-carousel-item__plaque">
                  <span class="rival-carousel-item__name">${isSeated ? '★ ' : ''}${esc(m.name)}</span>
                  <span class="rival-carousel-item__style">${esc(playstyle)}</span>
                  ${tellBadgeHtml}
                </span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    } else if (trayKind === 'decks') {
      ensureDeckThumbsPreloaded();
      trayVariantCls = 'spatial-tray--open-stage spatial-tray--decks';
      title = 'Decks';
      subtitle = `${DECKS_CATALOG.filter((d) => !d.isCustomPhoto).length} Collector Decks + Custom`;
      headerRightExtra = '';
      const unlockedTrims = COLLECTOR_UNLOCKS_CATALOG.filter(
        (u) => u.kind === 'deck_trim' && save.unlockedCollectorIds.includes(u.id),
      );
      const trimGroupHtml =
        unlockedTrims.length > 0
          ? `
            <div class="hairline-pair-group">
              <span class="hairline-row__label">Trim</span>
              <div class="hairline-choices">
                <button type="button" class="hairline-choice ${!save.profile.equippedTrimId ? 'is-selected' : ''}" data-equip-trim="" aria-pressed="${!save.profile.equippedTrimId ? 'true' : 'false'}">Standard</button>
                ${unlockedTrims
                  .map(
                    (u) =>
                      `<button type="button" class="hairline-choice ${save.profile.equippedTrimId === u.id ? 'is-selected' : ''}" data-equip-trim="${u.id}" aria-pressed="${save.profile.equippedTrimId === u.id ? 'true' : 'false'}">★ ${esc(u.name)}</button>`,
                  )
                  .join('')}
              </div>
            </div>
          `
          : '';
      const subbarHtml = `
        <div class="spatial-tray__subbar spatial-tray__subbar--decks">
          <div class="hairline-pair-group">
            <span class="hairline-row__label">Suit Ink</span>
            <div class="hairline-switch" role="group" aria-label="Suit Ink Palette">
              <button
                type="button"
                class="hairline-choice ${!gpOpts.fourColorSuitMode ? 'is-selected' : ''}"
                data-set-four-color="0"
                data-testid="decks-suit-2color"
                aria-pressed="${!gpOpts.fourColorSuitMode ? 'true' : 'false'}"
              >2-Color<span class="suit-ink-swatches" aria-hidden="true"><i class="suit-swatch suit-swatch--ink">♠</i><i class="suit-swatch suit-swatch--ruby">♥</i></span></button>
              <span class="hairline-switch__sep" aria-hidden="true">/</span>
              <button
                type="button"
                class="hairline-choice ${gpOpts.fourColorSuitMode ? 'is-selected' : ''}"
                data-set-four-color="1"
                data-testid="decks-suit-4color"
                aria-pressed="${gpOpts.fourColorSuitMode ? 'true' : 'false'}"
              >4-Color<span class="suit-ink-swatches" aria-hidden="true"><i class="suit-swatch suit-swatch--cobalt">♦</i><i class="suit-swatch suit-swatch--emerald">♣</i></span></button>
            </div>
          </div>
          ${trimGroupHtml}
        </div>
      `;
      bodyHtml = `
        <div class="spatial-filmstrip spatial-filmstrip--decks" data-tray-scroll-x="1" data-testid="decks-filmstrip">
          ${DECKS_CATALOG.map((d) => {
            const customUrl = d.isCustomPhoto ? ctx.getCustomCardBackUrl?.() : undefined;
            const backRawUrl =
              customUrl ??
              resolvePublicAssetUrl(
                d.isCustomPhoto
                  ? './art/decks_v3/custom_photo/back.webp'
                  : (d.artPath ??
                    (d.plateDir ? `${d.plateDir}/back.webp` : './art/decks_v3/vegas_jumbo_1974/back.webp')),
              );
            const tuckRawUrl = resolvePublicAssetUrl(
              d.isCustomPhoto
                ? './art/decks_v3/custom_photo/tuck_box.webp'
                : (d.plateDir ? `${d.plateDir}/tuck_box.webp` : './art/decks_v3/vegas_jumbo_1974/tuck_box.webp'),
            );
            const faceAtlasUrl = resolvePublicAssetUrl(
              d.plateDir ? `${d.plateDir}/atlas_52_hd.webp` : './art/decks_v3/vegas_jumbo_1974/atlas_52_hd.webp',
            );
            const queenThumbRawUrl = resolvePublicAssetUrl(
              d.plateDir ? `${d.plateDir}/queen_thumb.webp` : './art/decks_v3/vegas_jumbo_1974/queen_thumb.webp',
            );
            const backFallback = getDeckThumbFallbackDataUri(d.primaryColor, d.trimColor, 'back');
            const tuckFallback = getDeckThumbFallbackDataUri(d.primaryColor, d.trimColor, 'tuck');
            const faceFallback = getDeckFaceFallbackDataUri(d.primaryColor, d.trimColor);
            const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            const versionedQueenUrl = withAssetVersion(queenThumbRawUrl);
            const versionedBackUrl = customUrl ?? withAssetVersion(backRawUrl);
            const versionedTuckUrl = withAssetVersion(tuckRawUrl);
            const queenThumbImg = isOfflineNow
              ? resolveOfflineSafeImgSrc(versionedQueenUrl, faceFallback)
              : { src: versionedQueenUrl, deferredOfflineUrl: null };
            const cachedFaceThumb = DECK_FACE_PREVIEW_CACHE.get(d.id);
            const resolvedFaceSrc = cachedFaceThumb ?? queenThumbImg.src;
            const backImg = customUrl || !isOfflineNow
              ? { src: versionedBackUrl, deferredOfflineUrl: null }
              : resolveOfflineSafeImgSrc(versionedBackUrl, backFallback);
            const tuckImg = isOfflineNow
              ? resolveOfflineSafeImgSrc(versionedTuckUrl, tuckFallback)
              : { src: versionedTuckUrl, deferredOfflineUrl: null };
            const selected = canonicalDeck === d.id;
            const railLabel = shortDeckRailTitle(d.name);
            const fanMarkup = `
              <span class="deck-strip-item__fan deck-strip-item__fan--trio" aria-hidden="true">
                <img
                  class="deck-choice__tuck"
                  src="${esc(tuckImg.src)}"
                  data-fallback-src="${esc(tuckFallback)}"
                  ${tuckImg.deferredOfflineUrl ? `data-offline-src="${esc(tuckImg.deferredOfflineUrl)}"` : ''}
                  loading="eager"
                  decoding="sync"
                  fetchpriority="high"
                  style="background-color:${esc(d.primaryColor)};background-image:url('${esc(tuckImg.src)}');background-size:cover;background-position:center;"
                  alt=""
                />
                <img
                  class="deck-choice__back"
                  src="${esc(backImg.src)}"
                  data-fallback-src="${esc(backFallback)}"
                  ${backImg.deferredOfflineUrl ? `data-offline-src="${esc(backImg.deferredOfflineUrl)}"` : ''}
                  loading="eager"
                  decoding="sync"
                  fetchpriority="high"
                  style="background-color:${esc(d.primaryColor)};background-image:url('${esc(backImg.src)}');background-size:cover;background-position:center;"
                  alt=""
                />
                <span class="deck-choice__face has-face-art" data-deck-face="${d.id}">
                  <img
                    class="deck-choice__face-thumb is-face-hydrated"
                    src="${esc(resolvedFaceSrc)}"
                    data-fallback-src="${esc(faceFallback)}"
                    ${queenThumbImg.deferredOfflineUrl ? `data-offline-src="${esc(queenThumbImg.deferredOfflineUrl)}"` : ''}
                    data-deck-face-thumb="${esc(d.id)}"
                    data-deck-atlas-url="${esc(faceAtlasUrl)}"
                    loading="eager"
                    decoding="sync"
                    fetchpriority="high"
                    style="background-color:#faf3e3;background-image:url('${esc(resolvedFaceSrc)}');background-size:cover;background-position:center;"
                    alt=""
                  />
                </span>
              </span>
            `;
            if (d.isCustomPhoto) {
              return `
                <div class="deck-strip-item deck-strip-item--custom ${selected ? 'is-selected' : ''}" data-testid="deck-card-wrap-${d.id}">
                  <button type="button" class="deck-strip-item__select" data-pick-deck="${d.id}" data-testid="deck-card-${d.id}" aria-label="${esc(d.name)}">
                    ${fanMarkup}
                    <span class="deck-strip-item__custom-badge">${esc(railLabel)}</span>
                  </button>
                  <div class="deck-strip-item__custom-actions">
                    <label class="hairline-choice deck-strip-upload-label">
                      Upload
                      <input type="file" accept="image/*" data-upload-card-back="1" style="display:none;" />
                    </label>
                    <button type="button" class="hairline-choice" data-clear-card-back="1">Clear</button>
                  </div>
                </div>
              `;
            }
            return `
              <button
                type="button"
                class="deck-strip-item ${selected ? 'is-selected' : ''}"
                data-pick-deck="${d.id}"
                data-testid="deck-card-${d.id}"
                aria-pressed="${selected ? 'true' : 'false'}"
                aria-label="${esc(d.name)}"
                title="${esc(d.name)}"
              >
                ${fanMarkup}
                ${selected ? '<span class="s4-selected-check" aria-hidden="true">✓</span>' : ''}
                <span class="deck-strip-item__title">${esc(railLabel)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${subbarHtml}
      `;
    } else if (trayKind === 'daily') {
      trayVariantCls = `spatial-tray--daily ${dailySubTab === 'trophies' ? 'spatial-tray--daily-trophies' : ''}`;
      title = 'The Club';
      const daily = getDailyChallengeForDate();
      const dailyGameId: GameId = daily.gameId;
      const streakDays = buildStreakCalendar(save.dailyHistory, 7);
      const unlockedCount = save.unlockedAchievementIds.length;
      const totalTrophies = ACHIEVEMENTS_CATALOG.length;
      const unifiedDailySubtitle = daily.subtitle
        .replace(/\s*[·•]\s*/g, ' • ')
        .replace(/(\d+)\s+pts\b/gi, '$1\u00A0pts');

      // Interleave all 6 Classic Games + Club evenly on Page 1 (unlocked first, then Bronze->Silver->Gold across all 6 games!)
      const GAME_BUCKET_ORDER: Record<GameId | 'club', number> = {
        poker_holdem: 0,
        blackjack: 1,
        hearts: 2,
        gin_rummy: 3,
        classic_war: 4,
        crazy_eights: 5,
        old_maid: 6,
        go_fish: 7,
        club: 8,
      };
      const TIER_ORDER: Record<'bronze' | 'silver' | 'gold', number> = {
        bronze: 0,
        silver: 1,
        gold: 2,
      };
      const sortedAchievements = [...ACHIEVEMENTS_CATALOG].sort((a, b) => {
        const aUnl = save.unlockedAchievementIds.includes(a.id) ? 0 : 1;
        const bUnl = save.unlockedAchievementIds.includes(b.id) ? 0 : 1;
        if (aUnl !== bUnl) return aUnl - bUnl;
        const aTier = TIER_ORDER[a.tier] ?? 0;
        const bTier = TIER_ORDER[b.tier] ?? 0;
        if (aTier !== bTier) return aTier - bTier;
        return (GAME_BUCKET_ORDER[a.gameId] ?? 9) - (GAME_BUCKET_ORDER[b.gameId] ?? 9);
      });

      const TROPHY_FILTERS: ReadonlyArray<{ id: GameId | 'all' | 'club'; label: string; pip?: string }> = [
        { id: 'all', label: 'All' },
        { id: 'poker_holdem', label: 'Hold’em', pip: '♠' },
        { id: 'blackjack', label: 'Blackjack', pip: '21' },
        { id: 'classic_war', label: 'War', pip: '⚔' },
        { id: 'go_fish', label: 'Go Fish', pip: '♣' },
        { id: 'crazy_eights', label: 'Eights', pip: '8' },
        { id: 'old_maid', label: 'Maid', pip: 'Q' },
        { id: 'gin_rummy', label: 'Gin', pip: '♦' },
        { id: 'hearts', label: 'Hearts', pip: '♥' },
        { id: 'club', label: 'Club', pip: '★' },
      ];
      const filteredAchievements =
        trophyFilter === 'all'
          ? sortedAchievements
          : sortedAchievements.filter((a) => a.gameId === trophyFilter);
      const filteredUnlocked = filteredAchievements.filter((a) =>
        save.unlockedAchievementIds.includes(a.id),
      ).length;
      const activeFilterMeta = TROPHY_FILTERS.find((f) => f.id === trophyFilter) ?? TROPHY_FILTERS[0];
      const trophyHeadingText =
        trophyFilter === 'all'
          ? `Collector Trophies • ${unlockedCount}/${totalTrophies}`
          : `Collector Trophies · ${activeFilterMeta.label} ${filteredUnlocked}/${filteredAchievements.length}`;

      const careerSnap = readUiCareerSnapshot(save);
      const { vaultSummary, celebrationVault } = readStage14BankAndVault(save, canonicalWorld);
      const humanBank = vaultSummary.humanAccount;
      subtitle = '';
      headerRightExtra = `
        <div class="hairline-choices daily-subtab-switch" role="tablist" aria-label="Boss Tour, Bank and Celebrations Vault, Daily Challenge, and Collector Trophies">
          <button
            type="button"
            role="tab"
            class="hairline-choice ${dailySubTab === 'career' ? 'is-selected' : ''}"
            data-daily-subtab="career"
            data-testid="daily-subtab-career"
            aria-selected="${dailySubTab === 'career' ? 'true' : 'false'}"
          >♛ Boss Tour</button>
          <button
            type="button"
            role="tab"
            class="hairline-choice ${dailySubTab === 'vault' ? 'is-selected' : ''}"
            data-daily-subtab="vault"
            data-testid="daily-subtab-vault"
            aria-selected="${dailySubTab === 'vault' ? 'true' : 'false'}"
          >Bank &amp; Vault</button>
          <button
            type="button"
            role="tab"
            class="hairline-choice ${dailySubTab === 'daily' ? 'is-selected' : ''}"
            data-daily-subtab="daily"
            data-testid="daily-subtab-daily"
            aria-selected="${dailySubTab === 'daily' ? 'true' : 'false'}"
          >Daily</button>
          <button
            type="button"
            role="tab"
            class="hairline-choice ${dailySubTab === 'trophies' ? 'is-selected' : ''}"
            data-daily-subtab="trophies"
            data-testid="daily-subtab-trophies"
            aria-selected="${dailySubTab === 'trophies' ? 'true' : 'false'}"
          >Trophies ${unlockedCount}/${totalTrophies}</button>
        </div>
      `;
      bodyHtml = `
        <div class="spatial-hairline-sheet spatial-hairline-sheet--daily spatial-hairline-sheet--daily-${dailySubTab}" data-folio-body="1">
          <div class="hairline-block hairline-block--daily" ${dailySubTab !== 'daily' ? 'hidden' : ''}>
            <div class="daily-hero-row">
              <div class="daily-hero-lead">
                ${renderGameCoverThumb(dailyGameId, 'sm')}
                <div class="daily-hero-copy">
                  <div class="daily-hero-kicker-row">
                    <span class="daily-hero-kicker">Daily Club • ${esc(daily.dateKey)}</span>
                    <span class="daily-streak-nowrap">${save.dailyStreak}-day streak</span>
                  </div>
                  <div class="daily-hero-title-row">
                    <div class="daily-hero-title">${esc(daily.title)}</div>
                    ${daily.twistBadge ? `<span class="daily-hero-twist">${esc(daily.twistBadge)}</span>` : ''}
                  </div>
                  <div class="daily-hero-sub">${esc(unifiedDailySubtitle)}</div>
                </div>
              </div>
              <button type="button" class="spatial-primary-btn daily-deal-btn" data-start-daily="1" data-testid="start-daily-btn">
                Deal Daily Hand
              </button>
            </div>
            <div class="daily-streak-strip">
              ${streakDays
                .map(
                  (d, idx) =>
                    `<span class="daily-day-mark ${d.completed ? 'is-done' : ''} ${idx === streakDays.length - 1 ? 'is-today' : ''}" data-testid="daily-pill-${d.dayNumber}" title="${esc(`${d.dayShort} ${d.dayNumber} · ${d.gameTitle}`)}" aria-label="${esc(`${d.dayShort} ${d.dayNumber}: ${d.gameTitle}${d.completed ? ' (Completed)' : ''}`)}"><span class="daily-day-mark__wk">${esc(d.dayShort)}</span><span class="daily-day-mark__num">${d.dayNumber}</span><span class="daily-day-mark__status" aria-hidden="true">${d.completed ? '✓' : idx === streakDays.length - 1 ? '◆' : '·'}</span></span>`,
                )
                .join('')}
            </div>
          </div>
          <div class="hairline-block hairline-block--trophies" ${dailySubTab !== 'trophies' ? 'hidden' : ''}>
            <div class="trophy-cabinet-bar">
              <span class="hairline-block__heading">${esc(trophyHeadingText)}</span>
              <span class="trophy-cabinet-progress" aria-hidden="true">
                <span class="trophy-cabinet-progress__fill" style="width:${Math.round((filteredUnlocked / Math.max(1, filteredAchievements.length)) * 100)}%;"></span>
              </span>
            </div>
            <div class="trophy-filter-bar" data-testid="trophy-filter-bar">
              <button
                type="button"
                class="trophy-filter-nudge trophy-filter-nudge--prev"
                data-trophy-filter-prev="1"
                data-testid="trophy-filter-prev"
                aria-label="Scroll trophy filters left"
                hidden
              >‹</button>
              <div class="trophy-filter-strip" role="tablist" aria-label="Filter Collector Trophies by Game" data-tray-scroll-x="1" data-testid="trophy-filter-strip">
                ${TROPHY_FILTERS.map((f) => {
                  const isSel = trophyFilter === f.id;
                  const countForFilter =
                    f.id === 'all'
                      ? totalTrophies
                      : ACHIEVEMENTS_CATALOG.filter((a) => a.gameId === f.id).length;
                  return `
                    <button
                      type="button"
                      role="tab"
                      class="hairline-choice trophy-filter-chip ${isSel ? 'is-selected' : ''}"
                      data-trophy-filter="${f.id}"
                      data-testid="trophy-filter-${f.id}"
                      aria-selected="${isSel ? 'true' : 'false'}"
                    >${f.pip ? `<span class="trophy-filter-chip__pip" aria-hidden="true">${f.pip}</span>` : ''}${esc(f.label)}${f.id === 'all' ? ` <span class="trophy-filter-chip__count">${countForFilter}</span>` : ''}</button>
                  `;
                }).join('')}
              </div>
              <button
                type="button"
                class="trophy-filter-nudge trophy-filter-nudge--next"
                data-trophy-filter-next="1"
                data-testid="trophy-filter-next"
                aria-label="Scroll trophy filters right"
                hidden
              >›</button>
            </div>
            <div class="trophy-hairline-scroll">
              <div class="trophy-hairline-grid" data-trophy-count="${filteredAchievements.length}">
                ${filteredAchievements
                  .map((a) => {
                    const unlocked = save.unlockedAchievementIds.includes(a.id);
                    const gameTag = getTrophyGameTag(a.gameId);
                    const rewardDef = a.rewardUnlockId
                      ? COLLECTOR_UNLOCKS_CATALOG.find((u) => u.id === a.rewardUnlockId)
                      : undefined;
                    return `
                      <div class="trophy-hairline-item trophy-hairline-item--${a.tier} ${unlocked ? 'is-unlocked' : ''}">
                        <span class="trophy-hairline-item__medal" aria-hidden="true">
                          ${renderTrophyMedalSvg(a.icon)}
                        </span>
                        <div class="trophy-hairline-item__copy">
                          <div class="trophy-hairline-item__top">
                            <span class="trophy-hairline-item__title">${esc(a.title)}</span>
                            <span class="trophy-hairline-item__tag">${unlocked ? '★ ' : ''}${esc(gameTag)}</span>
                          </div>
                          <span class="trophy-hairline-item__desc">${esc(a.description)}</span>
                          ${
                            rewardDef
                              ? `<span class="trophy-hairline-item__reward">Reward: ${esc(rewardDef.name)}</span>`
                              : ''
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          </div>
          <div class="hairline-block hairline-block--career" data-testid="career-folio-panel" ${dailySubTab !== 'career' ? 'hidden' : ''}>
            <div class="career-hero-plaque">
              <div class="career-hero-plaque__top">
                <div>
                  <div class="career-hero-plaque__eyebrow">UNIFIED CLUB BANKROLL</div>
                  <div class="career-hero-plaque__bankroll" data-testid="career-bankroll">${esc(fmtCareerChips(careerSnap.clubBankroll))}</div>
                </div>
                <div class="career-hero-plaque__tier-wrap">
                  <span class="career-hero-plaque__tier-badge" data-testid="career-tour-tier">★ ${esc(careerSnap.careerTier)}</span>
                  ${
                    careerSnap.canClaimDailyReload
                      ? `<button type="button" class="career-reload-btn" data-career-reload="1" data-testid="career-daily-reload-btn">Claim +${esc(fmtCareerChips(careerSnap.dailyReloadAmount))} Reload</button>`
                      : ''
                  }
                </div>
              </div>
              <div class="career-kpi-grid">
                <div class="career-kpi">
                  <span class="career-kpi__label">Lifetime Won</span>
                  <span class="career-kpi__val" data-testid="career-lifetime-earnings">${esc(fmtCareerChips(careerSnap.lifetimeEarnings))}</span>
                </div>
                <div class="career-kpi">
                  <span class="career-kpi__label">Best Payday</span>
                  <span class="career-kpi__val" data-testid="career-best-payday">${esc(fmtCareerChips(careerSnap.bestSinglePayday))}</span>
                </div>
                <div class="career-kpi">
                  <span class="career-kpi__label">Net Profit</span>
                  <span class="career-kpi__val ${careerSnap.netCareerProfit > 0 ? 'is-pos' : careerSnap.netCareerProfit < 0 ? 'is-neg' : 'is-flat'}" data-testid="career-net-profit">${esc(fmtCareerChips(careerSnap.netCareerProfit, true))}</span>
                </div>
              </div>
              <div class="career-tour-bar">
                ${(() => {
                  const saveBosses =
                    save.career?.defeatedVenueBosses ??
                    careerSnap.defeatedVenueBosses ??
                    [];
                  const bossCount = Array.isArray(saveBosses) ? Math.min(6, saveBosses.length) : 0;
                  const pctUnlock = Math.round(careerSnap.tourProgress01 * 100);
                  const nextRoomClean = careerSnap.nextTourStopName
                    ? careerSnap.nextTourStopName.replace(
                        /\s+(?:Regular|Amateur|Shark|Contender|High-Roller|VIP|Legend|Classic|Express|Gallery|Lounge)$/i,
                        '',
                      )
                    : '';
                  const nextUnlockLabel =
                    nextRoomClean && careerSnap.nextTourTarget !== null
                      ? `Next Room Unlock · ${esc(nextRoomClean)} (${esc(fmtCareerChips(careerSnap.lifetimeEarnings))} / ${esc(fmtCareerChips(careerSnap.nextTourTarget))})`
                      : '★ All 6 Club Rooms Unlocked';
                  const nextBossCfg = getNextBossTourChallengeConfig(save);
                  const bossRoomClean = nextBossCfg.roomTitle.replace(/\s+(?:Amateur|Regular|Circuit|Classic|Invitational|High-Roller)$/i, '');
                  const bossFirstName = nextBossCfg.bossName.split(/\s+/)[0] ?? nextBossCfg.bossName;
                  return `
                    <button type="button" class="boss-tour-launch-plaque" data-career-challenge-boss="1" data-testid="career-next-boss-cta" aria-label="Next Tour Stop: ${esc(bossRoomClean)} Boss ${esc(bossFirstName)}">
                      <span class="boss-tour-launch-plaque__copy">
                        <span class="boss-tour-launch-plaque__kicker">♛ ${nextBossCfg.alreadyCrowned ? 'Title Defense' : `Next Tour Stop · Stop ${nextBossCfg.stopNumber} of 6`} · +$${nextBossCfg.crownBountyDollars.toLocaleString('en-US')} Crown Bounty</span>
                        <span class="boss-tour-launch-plaque__title">${esc(bossRoomClean)} Boss (${esc(bossFirstName)}) · ${esc(getGameDef(nextBossCfg.gameId).title)}</span>
                      </span>
                      <span class="boss-tour-launch-plaque__cta">Challenge Boss ▸</span>
                    </button>
                    <div class="career-unlock-progress">
                      <div class="career-tour-bar__meta">
                        <span>${nextUnlockLabel}</span>
                        <span>${pctUnlock}%</span>
                      </div>
                      <div class="career-tour-bar__track"><div class="career-tour-bar__fill" style="width:${pctUnlock}%;"></div></div>
                    </div>
                    <div class="career-boss-tour-head">
                      <span>6-Room Boss Tour · Stop ${careerSnap.tourIndex + 1}/6</span>
                      <span>♛ ${bossCount}/6 Bosses</span>
                    </div>
                    <div class="career-tour-boss-hint">Tap any unlocked stop or Challenge Boss to play for the room’s Crown Bounty.</div>
                  `;
                })()}
                <div class="career-tour-stops" data-testid="career-tour-stops">
                  ${(() => {
                    const defeatedSet = new Set<string>(
                      save.career?.defeatedVenueBosses ??
                        careerSnap.defeatedVenueBosses ??
                        [],
                    );
                    const stopNames = ['Park', 'Kitchen', 'Aquarium', 'Conservatory', 'Pullman', 'Velvet'];
                    return careerSnap.allTourStops
                      .map((st) => {
                        const shortStop = stopNames[st.index] ?? `Stop ${st.index + 1}`;
                        const worldIdForStop = st.worldId;
                        const canonWorldForStop = resolveWorldId(worldIdForStop);
                        const bossInfo = VENUE_BOSS_BY_WORLD[canonWorldForStop];
                        const bossDefeated = Boolean(
                          worldIdForStop &&
                            (defeatedSet.has(worldIdForStop) || defeatedSet.has(canonWorldForStop)),
                        );
                        const targetShort =
                          st.minEarnings <= 0
                            ? 'Start'
                            : st.minEarnings >= 1000
                              ? `$${(st.minEarnings / 1000).toFixed(st.minEarnings % 1000 === 0 ? 0 : 1)}K`
                              : `$${st.minEarnings}`;
                        const bossTitleSuffix = bossInfo
                          ? bossDefeated
                            ? ` — ${bossInfo.title} Defeated!`
                            : ` — ${bossInfo.title}`
                          : bossDefeated
                            ? ' — Club Boss Defeated!'
                            : '';
                        return `
                          <span class="career-tour-stop-item ${st.unlocked ? 'is-unlocked' : ''} ${st.isCurrent ? 'is-current' : ''} ${bossDefeated ? 'is-boss-defeated' : ''}" data-world-id="${esc(worldIdForStop)}" ${st.unlocked ? `data-career-boss-world="${esc(worldIdForStop)}" role="button" tabindex="0"` : ''} data-boss-defeated="${bossDefeated ? '1' : '0'}">
                            <span class="career-tour-stop ${st.unlocked ? 'is-unlocked' : ''} ${st.isCurrent ? 'is-current' : ''} ${bossDefeated ? 'is-boss-defeated' : ''}" title="${esc(st.title)} (${esc(fmtCareerChips(st.minEarnings))})${esc(bossTitleSuffix)}">${bossDefeated ? '♛' : st.index + 1}</span>
                            <span class="career-tour-stop__label">${esc(shortStop)}</span>
                            <span class="career-tour-stop__target">${bossDefeated ? 'BOSS ✓' : esc(targetShort)}</span>
                          </span>
                        `;
                      })
                      .join('');
                  })()}
                </div>
              </div>
            </div>

            <div class="career-section-head">Per-Game Win Rate &amp; Earnings</div>
            <div class="career-games-grid" data-testid="career-games-grid">
              ${careerSnap.perGameStats
                .map((gs) => {
                  const gDef = getGameDef(gs.gameId);
                  const decided = gs.wins + gs.losses;
                  const winPct = decided > 0 ? Math.round((gs.wins / decided) * 100) : 0;
                  const gameBadge =
                    gs.gameId === 'poker_holdem'
                      ? '♠'
                      : gs.gameId === 'blackjack'
                        ? '21'
                        : gs.gameId === 'hearts'
                          ? '♥'
                          : gs.gameId === 'gin_rummy'
                            ? '♦'
                            : gs.gameId === 'crazy_eights'
                              ? '8'
                              : gs.gameId === 'classic_war'
                                ? '⚔'
                                : gs.gameId === 'old_maid'
                                  ? 'Q'
                                  : '♣';
                  const netCls = gs.netChips > 0 ? 'is-pos' : gs.netChips < 0 ? 'is-neg' : 'is-flat';
                  return `
                    <div class="career-game-row" data-testid="career-game-${gs.gameId}">
                      <span class="career-game-row__badge" aria-hidden="true">${gameBadge}</span>
                      <div class="career-game-row__body">
                        <span class="career-game-row__name">${esc(shortRulebookTabLabel(gs.gameId))}</span>
                        <span class="career-game-row__rec">${gs.wins}W–${gs.losses}L${gs.played > 0 ? ` · ${winPct}%` : ''}</span>
                      </div>
                      <span class="career-game-row__net ${netCls}">${esc(fmtCareerChips(gs.netChips, true))}</span>
                      <span class="sr-only">${esc(gDef.title)}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div class="career-section-head">Head-to-Head Rival Records</div>
            <div class="career-rivals-grid" data-testid="career-rivals-grid">
              ${(careerSnap.rivalRecords.length > 0
                ? careerSnap.rivalRecords
                : MASCOTS_CATALOG.map((m) => ({ rivalId: m.id, wins: 0, losses: 0, netChips: 0 }))
              )
                .map((rr) => {
                  const m = getMascotDef(rr.rivalId);
                  const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
                  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
                  const versionedCameoUrl = withAssetVersion(resolvePublicAssetUrl(m.artPath));
                  const cameoImg = isOfflineNow
                    ? resolveOfflineSafeImgSrc(versionedCameoUrl, cameoFallback)
                    : { src: versionedCameoUrl, deferredOfflineUrl: null };
                  const netCls = rr.netChips > 0 ? 'is-pos' : rr.netChips < 0 ? 'is-neg' : 'is-flat';
                  const rivalLedgerEntry = vaultSummary.rivalDebtLeaderboard.find((e) => e.actorId === rr.rivalId);
                  const rivalBankTag = rivalLedgerEntry
                    ? rivalLedgerEntry.bankDebt > 0
                      ? `${formatClubUsd(rivalLedgerEntry.ownCash)} · Owes ${formatClubUsd(rivalLedgerEntry.bankDebt)}`
                      : `${formatClubUsd(rivalLedgerEntry.ownCash)} Cash`
                    : '';
                  return `
                    <div class="career-rival-row" data-testid="career-rival-${rr.rivalId}">
                      <span class="career-rival-row__avatar-wrap" aria-hidden="true">
                        <img class="career-rival-row__avatar" src="${esc(cameoImg.src)}" data-fallback-src="${esc(cameoFallback)}" loading="eager" decoding="sync" alt="${esc(m.name)}" />
                      </span>
                      <div class="career-rival-row__body">
                        <span class="career-rival-row__name">${esc(m.name)}</span>
                        <span class="career-rival-row__rec">${rr.wins}W–${rr.losses}L${rivalBankTag ? ` · ${esc(rivalBankTag)}` : ''}</span>
                      </div>
                      <span class="career-rival-row__net ${netCls}">${esc(fmtCareerChips(rr.netChips, true))}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="hairline-block hairline-block--vault" data-testid="club-bank-vault-panel" ${dailySubTab !== 'vault' ? 'hidden' : ''}>
            <div class="career-hero-plaque club-vault-hero">
              <div class="career-hero-plaque__top">
                <div>
                  <div class="career-hero-plaque__eyebrow">THE CLUB BANK &amp; MARKER LEDGER</div>
                  <div class="career-hero-plaque__bankroll" data-testid="vault-own-cash">${esc(formatClubUsd(humanBank.ownCash))}</div>
                </div>
                <div class="career-hero-plaque__tier-wrap">
                  <span class="career-hero-plaque__tier-badge" data-testid="vault-credit-standing">★ ${esc(vaultSummary.humanStanding.badgeLabel)}</span>
                </div>
              </div>
              <div class="career-kpi-grid">
                <div class="career-kpi">
                  <span class="career-kpi__label">Your Cash</span>
                  <span class="career-kpi__val" data-testid="vault-kpi-cash">${esc(formatClubUsd(humanBank.ownCash))}</span>
                </div>
                <div class="career-kpi">
                  <span class="career-kpi__label">Your Bank Debt</span>
                  <span class="career-kpi__val ${humanBank.bankDebt > 0 ? 'is-neg' : 'is-pos'}" data-testid="vault-kpi-debt">${humanBank.bankDebt > 0 ? esc(formatClubUsd(humanBank.bankDebt)) : '$0 · CLEAR'}</span>
                </div>
                <div class="career-kpi">
                  <span class="career-kpi__label">Net Career Worth</span>
                  <span class="career-kpi__val ${humanBank.netCareerWorth >= 0 ? 'is-pos' : 'is-neg'}" data-testid="vault-kpi-net-worth">${esc(formatClubUsd(humanBank.netCareerWorth, { signed: humanBank.netCareerWorth < 0 }))}</span>
                </div>
              </div>
              ${
                humanBank.bankDebt > 0
                  ? `<div class="club-vault-repay-bar" data-testid="club-vault-repay-bar">
                      <span class="club-vault-repay-bar__note">50% of positive winnings auto-sweep toward your Bank Tab — or pay down manually anytime:</span>
                      <div class="club-vault-repay-btns">
                        ${vaultSummary.manualRepaymentPresets
                          .map(
                            (p) =>
                              `<button type="button" class="club-vault-repay-btn ${p.clearsFullTab ? 'is-clear-all' : ''}" data-bank-repay-amount="${p.amount}" data-testid="bank-repay-${p.id}">${esc(p.label)}</button>`,
                          )
                          .join('')}
                      </div>
                    </div>`
                  : `<div class="club-vault-clean-note" data-testid="club-vault-clean-note">✓ Zero Club Bank Debt — 100% of table purses &amp; Celebration Vault unlocks are open!</div>`
              }
              ${vaultStatusToast ? `<div class="club-vault-toast" data-testid="club-vault-toast" role="status">${esc(vaultStatusToast)}</div>` : ''}
            </div>

            <div class="career-section-head">Victory Celebration Vault · Debt-Free Career Cash</div>
            ${
              humanBank.bankDebt > 0
                ? `<div class="club-vault-debt-lock" data-testid="celebration-debt-lock">Clear your ${esc(formatClubUsd(humanBank.bankDebt))} Club Bank Marker above to unlock new Celebration purchases (owned styles stay equippable).</div>`
                : ''
            }
            <div class="celebration-vault-grid" data-testid="celebration-vault-grid">
              ${CLUB_CELEBRATION_VAULT_CATALOG.map((st) => {
                const isOwned = celebrationVault.ownedStyleIds.includes(st.id);
                const isEquipped = celebrationVault.equippedStyleId === st.id;
                const isDebtLocked = !isOwned && humanBank.bankDebt > 0;
                const canAfford = isOwned || (!isDebtLocked && humanBank.ownCash >= st.priceDollars);
                const freeHint =
                  !isOwned && st.freeUnlockCondition === 'all_six_parlor_purses'
                    ? ' · Free: Win all 6 Parlor Purses'
                    : !isOwned && st.freeUnlockCondition === 'out_of_the_red'
                      ? ' · Free: Clear a Bank Marker'
                      : !isOwned && st.freeUnlockCondition === 'six_boss_crowns'
                        ? ' · Free: Defeat all 6 Room Bosses'
                        : '';
                const btnLabel = isEquipped
                  ? 'Equipped ✓'
                  : isOwned
                    ? 'Equip'
                    : isDebtLocked
                      ? `Tab Lock · ${formatClubUsd(st.priceDollars)}`
                      : `Unlock ${formatClubUsd(st.priceDollars)}`;
                return `
                  <div class="celebration-vault-item ${isEquipped ? 'is-equipped' : ''} ${isOwned ? 'is-owned' : ''}" data-testid="celebration-item-${st.id}">
                    <span class="celebration-vault-item__swatch" style="background:linear-gradient(135deg, ${st.primaryColorHex} 0%, ${st.accentColorHex} 100%);" aria-hidden="true">★</span>
                    <div class="celebration-vault-item__copy">
                      <span class="celebration-vault-item__title">${esc(st.name)}</span>
                      <span class="celebration-vault-item__desc">${esc(st.tagline)}${esc(freeHint)}</span>
                    </div>
                    <button
                      type="button"
                      class="celebration-vault-item__btn ${isEquipped ? 'is-equipped' : ''} ${!isOwned && !canAfford ? 'is-locked' : ''}"
                      data-celebration-style="${st.id}"
                      data-celebration-owned="${isOwned ? '1' : '0'}"
                      data-testid="celebration-btn-${st.id}"
                      ${isEquipped ? 'disabled' : ''}
                    >${esc(btnLabel)}</button>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="career-section-head">10-Rival Club Bank Debt Leaderboard</div>
            <div class="career-rivals-grid club-debt-leaderboard" data-testid="rival-debt-leaderboard">
              ${vaultSummary.rivalDebtLeaderboard
                .map((entry) => {
                  const mId = (entry.mascotId ?? entry.actorId) as MascotId;
                  const m = getMascotDef(mId);
                  const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
                  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
                  const versionedUrl = withAssetVersion(resolvePublicAssetUrl(m.artPath));
                  const cameoSrc = isOfflineNow ? resolveOfflineSafeImgSrc(versionedUrl, cameoFallback).src : versionedUrl;
                  const hasDebt = entry.bankDebt > 0;
                  return `
                    <div class="career-rival-row" data-testid="debt-rival-${mId}">
                      <span class="career-rival-row__avatar-wrap" aria-hidden="true">
                        <img class="career-rival-row__avatar" src="${esc(cameoSrc)}" data-fallback-src="${esc(cameoFallback)}" loading="eager" decoding="sync" alt="${esc(m.name)}" />
                      </span>
                      <div class="career-rival-row__body">
                        <span class="career-rival-row__name">${esc(m.name)}</span>
                        <span class="career-rival-row__rec">${esc(formatClubUsd(entry.ownCash))} Cash · Net ${esc(formatClubUsd(entry.netCareerWorth, { signed: entry.netCareerWorth < 0 }))}</span>
                      </div>
                      <span class="career-rival-row__net ${hasDebt ? 'is-neg' : 'is-pos'}">${hasDebt ? `TAB ${esc(formatClubUsd(entry.bankDebt))}` : 'CLEAR'}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;
    } else if (trayKind === 'rules') {
      trayVariantCls = 'spatial-tray--rulebook spatial-tray--playbill';
      trayInlineStyle = getPlaybillStyleAttr(rulesGameId);
      const activeTableGame = getGameDef(cfg.gameId);
      const shownGame = getGameDef(rulesGameId);
      const chapter = COMPLETE_RULEBOOK[rulesGameId];
      title = 'Rulebook';
      subtitle = ctx.inActiveMatch
        ? `★ Playing Now: ${activeTableGame.title}`
        : `Table Ready: ${activeTableGame.title}`;
      bodyHtml = `
        <div class="rulebook-shell">
          <div class="rulebook-game-grid" role="tablist" aria-label="Select a Game Rulebook" data-testid="rules-game-grid">
            ${GAMES_CATALOG.map((g) => {
              const p = GAME_CREST_PALETTE[g.id];
              const isShown = g.id === rulesGameId;
              const isPlayingNow = ctx.inActiveMatch && g.id === cfg.gameId;
              return `
                <button
                  type="button"
                  role="tab"
                  class="rulebook-game-tab ${isShown ? 'is-selected' : ''} ${isPlayingNow ? 'is-live-game' : ''}"
                  data-rules-game="${g.id}"
                  data-testid="rules-game-${g.id}"
                  aria-label="${esc(g.title)}"
                  aria-selected="${isShown ? 'true' : 'false'}"
                  style="--tab-enamel:${p.top};"
                >
                  <span class="rulebook-game-tab__pip rulebook-game-tab__pip--${p.tone}" aria-hidden="true">${p.suit}</span>
                  <span class="rulebook-game-tab__label">
                    <span class="rulebook-tab-full">${esc(g.title)}</span>
                    <span class="rulebook-tab-short" aria-hidden="true">${esc(shortRulebookTabLabel(g.id))}</span>
                  </span>
                  ${isPlayingNow ? '<span class="rulebook-game-tab__live" aria-label="Currently playing">★</span>' : ''}
                </button>
              `;
            }).join('')}
          </div>
          <div class="spatial-hairline-sheet spatial-hairline-sheet--rulebook" data-folio-body="1" data-testid="rulebook-body">
            <div class="rulebook-hero">
              ${renderGameCoverThumb(rulesGameId, 'sm')}
              <div class="rulebook-hero__copy">
                <div class="rulebook-hero__head-line">
                  <h3 class="rulebook-hero__title">${esc(shownGame.title)}</h3>
                  <span class="rulebook-hero__kicker">${esc(chapter.specs)}</span>
                </div>
                <p class="rulebook-hero__tagline">${esc(chapter.tagline)}</p>
              </div>
            </div>
            ${renderRulebookDiagramHtml(rulesGameId)}
            <div class="rulebook-sections">
              ${chapter.sections
                .map(
                  (sec) => `
                    <article class="rulebook-section">
                      <div class="rulebook-section__head">
                        <span class="rulebook-section__num" aria-hidden="true">${esc(sec.num)}</span>
                        <h4 class="rulebook-section__title">${esc(sec.heading)}</h4>
                      </div>
                      <p class="rulebook-section__body">${formatRuleInlineHtml(sec.body)}</p>
                      ${
                        sec.items && sec.items.length > 0
                          ? `<ul class="rulebook-section__list folio-rules-list">${sec.items
                              .map((it) => `<li>${formatRuleInlineHtml(it)}</li>`)
                              .join('')}</ul>`
                          : ''
                      }
                    </article>
                  `,
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    } else if (trayKind === 'games_setup') {
      trayVariantCls = 'spatial-tray--launch spatial-tray--playbill';
      trayInlineStyle = getPlaybillStyleAttr(cfg.gameId);
      titlePrefixHtml = renderGameCoverThumb(cfg.gameId, 'sm');
      const variants = getVariantsForGame(cfg.gameId);
      const activeVariant = variants.find((v) => v.id === cfg.variantId) ?? variants[0];
      const showAiDifficulty = cfg.gameId !== 'classic_war' || activeVariant.id === 'tactical';
      title = gameDef.title;
      subtitle = `${shortVenueLabel(getWorldDef(canonicalWorld).name)} · ${getMascotDef(cfg.opponents[0] ?? 'barnaby').name}`;
      headerRightExtra = `<button type="button" class="hairline-choice hairline-choice--action" data-switch-rules="1" data-testid="folio-open-rules-btn">Rules ▸</button>`;
      bodyHtml = `
        <div class="spatial-hairline-sheet spatial-hairline-sheet--compact spatial-hairline-sheet--launch" data-folio-body="1">
          <div class="launch-rows-col">
            <div class="hairline-row hairline-row--games" data-launch-row="0">
              <span class="hairline-row__label">Game</span>
              <div class="hairline-choices hairline-choices--games" data-launch-games-rail="1">
                ${GAMES_CATALOG.map(
                  (g) =>
                    `<button type="button" class="hairline-choice ${g.id === cfg.gameId ? 'is-selected' : ''}" data-pick-game="${g.id}" data-testid="folio-game-${g.id}">${esc(g.title)}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="hairline-row" data-testid="folio-setup-world-row">
              <span class="hairline-row__label">Location</span>
              <div class="hairline-choices hairline-choices--games">
                ${WORLDS_CATALOG.map(
                  (w) =>
                    `<button type="button" class="hairline-choice ${w.id === canonicalWorld ? 'is-selected' : ''}" data-pick-world="${w.id}" data-testid="folio-world-${w.id}">${esc(shortSetupVenueChipLabel(w.name))}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="hairline-row" data-testid="folio-setup-rival-row">
              <span class="hairline-row__label">Rivals</span>
              <div class="hairline-choices hairline-choices--games">
                ${MASCOTS_CATALOG.map(
                  (m) =>
                    `<button type="button" class="hairline-choice ${cfg.opponents.includes(m.id) ? 'is-selected' : ''}" data-pick-partner="${m.id}" data-testid="folio-rival-${m.id}">${esc(m.name.split(/\s+/)[0] ?? m.name)}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="hairline-row" data-testid="folio-setup-deck-row">
              <span class="hairline-row__label">Deck</span>
              <div class="hairline-choices hairline-choices--games">
                ${DECKS_CATALOG.filter((d) => !d.isCustomPhoto).map(
                  (d) =>
                    `<button type="button" class="hairline-choice ${d.id === canonicalDeck ? 'is-selected' : ''}" data-pick-deck="${d.id}" data-testid="folio-deck-${d.id}">${esc(shortSetupDeckChipLabel(d.name))}</button>`,
                ).join('')}
              </div>
            </div>
            ${
              gameDef.supportedPlayerCounts.length > 1
                ? `
                  <div class="hairline-row" data-launch-row="1">
                    <span class="hairline-row__label">${cfg.gameId === 'blackjack' ? 'Seats' : 'Players'}</span>
                    <div class="hairline-choices">
                      ${gameDef.supportedPlayerCounts
                        .map(
                          (pc) =>
                            `<button type="button" class="hairline-choice ${cfg.playerCount === pc ? 'is-selected' : ''}" data-pick-seats="${pc}">${cfg.gameId === 'blackjack' && pc === 1 ? 'Solo' : `${pc}P`}</button>`,
                        )
                        .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
                    </div>
                  </div>
                `
                : ''
            }
            <div class="hairline-row hairline-row--wrap" data-launch-row="2">
              <span class="hairline-row__label">Ruleset</span>
              <div class="hairline-choices">
                ${variants
                  .map(
                    (v) =>
                      `<button type="button" class="hairline-choice ${activeVariant.id === v.id ? 'is-selected' : ''}" data-pick-variant="${v.id}">${esc(shortVariantLabel(v.label))}</button>`,
                  )
                  .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
              </div>
              <p class="launch-variant-hint" data-testid="folio-variant-hint">${esc(getShortVariantHint(cfg.gameId, activeVariant.id, activeHouseRules))}</p>
              ${renderInlineHouseRulesHtml(cfg.gameId, activeHouseRules, 'folio')}
            </div>
            ${
              showAiDifficulty
                ? `
                  <div class="hairline-row" data-launch-row="3">
                    <span class="hairline-row__label">AI</span>
                    <div class="hairline-choices">
                      ${(
                        [
                          ['relaxed', 'Relaxed'],
                          ['club', 'Club'],
                          ['master', 'Master'],
                        ] as Array<[DifficultyTier, string]>
                      )
                        .map(
                          ([d, lbl]) =>
                            `<button type="button" class="hairline-choice ${cfg.difficulty === d ? 'is-selected' : ''}" data-pick-diff="${d}">${esc(lbl)}</button>`,
                        )
                        .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
                    </div>
                  </div>
                `
                : `
                  <div class="hairline-row hairline-row--meta-note" data-launch-row="3">
                    <span class="hairline-row__label">Deal</span>
                    <span class="launch-pure-rng-badge" data-testid="folio-war-rng-note">Pure Face-Down Shuffle · Equal Odds</span>
                  </div>
                `
            }
          </div>
          <div class="spatial-tray__deal-row">
            <button type="button" class="spatial-primary-btn spatial-primary-btn--wide" data-deal-now="1" data-testid="folio-deal-btn">
              Deal ${esc(gameDef.title)}
            </button>
          </div>
        </div>
      `;
    } else {
      // Unified Tactile 2-Zone Mastering & Table Console (ZERO 97px stubs, ZERO slider/button collisions!)
      trayVariantCls = 'spatial-tray--settings';
      title = 'Settings & Audio';
      const snap = ctx.audioEngine.getSnapshot();
      const recordNum = (snap.settings.currentTrackIndex ?? 0) + 1;
      const totalRecords = MUSIC_TRACKS.length;
      const partnerChimesOn = save.audio.partnerChimes !== false;
      const studioCrowdStorageKey = 'the_classics_studio_crowd_v1';
      let studioCrowdOn =
        typeof ctx.audioEngine.isStudioCrowdEnabled === 'function'
          ? ctx.audioEngine.isStudioCrowdEnabled()
          : true;
      try {
        const storedCrowd = typeof localStorage !== 'undefined' ? localStorage.getItem(studioCrowdStorageKey) : null;
        if (storedCrowd === '0' && studioCrowdOn) {
          ctx.audioEngine.setStudioCrowdEnabled?.(false);
          studioCrowdOn = false;
        } else if (storedCrowd === '1' && !studioCrowdOn && partnerChimesOn) {
          ctx.audioEngine.setStudioCrowdEnabled?.(true);
          studioCrowdOn = true;
        }
      } catch {
        // Ignore storage errors in sandboxed frames
      }
      const fmtVol = (v: number): string => {
        const p = Math.round(v * 100);
        return p >= 100 ? 'Full' : `${p}%`;
      };
      const musicPct = Math.round(save.audio.musicVolume * 100);
      const ambPct = Math.round(save.audio.ambienceVolume * 100);
      const sfxPct = Math.round(save.audio.sfxVolume * 100);
      const activeCameraView: CameraViewMode = getCameraViewMode(save);
      const isClassicCamera =
        activeCameraView === 'felt_max' || activeCameraView === 'classic_seated';
      const isTvBroadcast = !isClassicCamera;
      const activePace: 'relaxed' | 'broadcast' | 'fast' =
        gpOpts.tablePace === 'fast' || gpOpts.gamePace === 'fast' || gpOpts.pacePreset === 'snappy'
          ? 'fast'
          : gpOpts.tablePace === 'relaxed' || gpOpts.gamePace === 'relaxed' || gpOpts.pacePreset === 'cinema'
            ? 'relaxed'
            : 'broadcast';

      const renderMiniScrub = (
        id: string,
        label: string,
        key: 'musicVolume' | 'ambienceVolume' | 'sfxVolume',
        pct: number,
        rawVal: number,
      ) => {
        const ownMuted = Boolean(save.audio.ownMusicMode) && (key === 'musicVolume' || key === 'ambienceVolume');
        return `
        <div class="hairline-scrub-item ${ownMuted ? 'is-own-music-muted' : ''}">
          <span class="hairline-scrub-item__label" id="${id}">${label}</span>
          <div
            class="folio-scrub"
            role="slider"
            tabindex="0"
            aria-labelledby="${id}"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="${pct}"
            style="--slider-pct:${pct}%;"
            data-slider-track="1"
            data-vol="${key}"
            data-testid="slider-${key}"
          >
            <span class="folio-scrub__rail" aria-hidden="true">
              <span class="folio-scrub__fill"></span>
            </span>
            <span class="folio-scrub__thumb" aria-hidden="true"></span>
          </div>
          <span class="hairline-scrub-item__val" data-vol-readout="${key}">${ownMuted ? 'Own' : fmtVol(rawVal)}</span>
        </div>
      `;
      };

      if (ctx.inActiveMatch) {
        headerRightExtra = `
          <div class="hairline-choices">
            <button type="button" class="hairline-choice" data-switch-rules="1">Rules</button>
            <span class="hairline-switch__sep" aria-hidden="true">·</span>
            <button type="button" class="hairline-choice" data-return-lobby="1">Lobby</button>
          </div>
        `;
      }

      bodyHtml = `
        <div class="spatial-hairline-sheet spatial-hairline-sheet--settings" data-folio-body="1" data-testid="settings-6row-list">
          <div class="settings-console-audio">
            <!-- Row 1: Stacked Full-Width Brass Faders + Jukebox Deck -->
            <div class="settings-section-kicker" aria-hidden="true">Soundstage &amp; Jukebox</div>
            <div class="hairline-row hairline-row--audio" data-settings-row="1">
              <div class="hairline-scrub-grid">
                ${renderMiniScrub('sl-music-lbl', 'Music', 'musicVolume', musicPct, save.audio.musicVolume)}
                ${renderMiniScrub('sl-amb-lbl', 'Ambience', 'ambienceVolume', ambPct, save.audio.ambienceVolume)}
                ${renderMiniScrub('sl-sfx-lbl', 'Foley', 'sfxVolume', sfxPct, save.audio.sfxVolume)}
              </div>
              <div class="hairline-jukebox-bar">
                <div class="hairline-jukebox-head">
                  <div class="hairline-jukebox-track-wrap">
                    <span class="hairline-jukebox-bar__track" data-testid="jukebox-now-playing">
                      <span class="sr-only">Now Playing: Record ${recordNum} of ${totalRecords} — </span>${esc(snap.currentTrack.title)}
                    </span>
                    <span class="hairline-jukebox-bar__index" data-testid="jukebox-track-genre">Side ${String(recordNum).padStart(2, '0')} / ${totalRecords}${snap.currentTrack.genre ? ` · <strong class="hairline-jukebox-bar__genre">${esc(snap.currentTrack.genre)}</strong>` : ''}</span>
                  </div>
                  <div class="hairline-jukebox-transport" role="group" aria-label="Record Transport">
                    <button type="button" class="hairline-icon-btn" data-prev-track="1" data-testid="prev-record-btn" aria-label="Previous Record">◂</button>
                    <button
                      type="button"
                      class="hairline-choice hairline-choice--transport"
                      data-toggle-music-pause="1"
                      data-testid="audio-music-toggle"
                      aria-label="${snap.isMusicPaused ? 'Play Music' : 'Pause Music'}"
                      aria-pressed="${snap.isMusicPaused ? 'true' : 'false'}"
                    ><span class="hairline-transport-icon" aria-hidden="true">${snap.isMusicPaused ? '▶' : '⏸'}</span><span class="hairline-transport-label">${snap.isMusicPaused ? 'Play' : 'Pause'}</span></button>
                    <button type="button" class="hairline-icon-btn" data-next-track="1" data-testid="next-record-btn" aria-label="Next Record">▸</button>
                  </div>
                </div>
                <div class="hairline-jukebox-bar__controls">
                  <div class="hairline-jukebox-toggles" role="group" aria-label="Audio Toggles">
                    <button
                      type="button"
                      class="hairline-choice ${snap.isMasterMuted ? 'is-selected' : ''}"
                      data-toggle-master-mute="1"
                      data-testid="audio-quick-mute"
                      aria-pressed="${snap.isMasterMuted ? 'true' : 'false'}"
                    >${snap.isMasterMuted ? 'Unmute' : 'Mute'}</button>
                    <button
                      type="button"
                      class="hairline-choice ${partnerChimesOn ? 'is-selected' : ''}"
                      data-toggle-partner-chimes="1"
                      data-testid="toggle-partner-chimes"
                      aria-label="Partner Chimes: ${partnerChimesOn ? 'ON' : 'OFF'}"
                      aria-pressed="${partnerChimesOn ? 'true' : 'false'}"
                    ><span class="sr-only">Partner Chimes: ${partnerChimesOn ? 'ON' : 'OFF'}</span><span aria-hidden="true">Chimes</span></button>
                    <button
                      type="button"
                      class="hairline-choice ${studioCrowdOn ? 'is-selected' : ''}"
                      data-toggle-studio-crowd="1"
                      data-testid="toggle-studio-crowd"
                      aria-label="Studio Crowd: ${studioCrowdOn ? 'ON' : 'OFF'}"
                      aria-pressed="${studioCrowdOn ? 'true' : 'false'}"
                    ><span class="sr-only">Studio Crowd: ${studioCrowdOn ? 'ON' : 'OFF'}</span><span aria-hidden="true">Crowd</span></button>
                    <button
                      type="button"
                      class="hairline-choice ${
                        ((ctx.audioEngine as unknown as { getMusicLoopMode?: () => string }).getMusicLoopMode?.() ??
                          (snap as unknown as { musicLoopMode?: string }).musicLoopMode ??
                          'radio') === 'loop_one'
                          ? 'is-selected'
                          : ''
                      }"
                      data-toggle-music-loop="1"
                      data-testid="toggle-music-loop"
                      aria-label="Music Playback Mode"
                    >${
                      ((ctx.audioEngine as unknown as { getMusicLoopMode?: () => string }).getMusicLoopMode?.() ??
                        (snap as unknown as { musicLoopMode?: string }).musicLoopMode ??
                        'radio') === 'loop_one'
                        ? 'Loop 1'
                        : 'Radio'
                    }</button>
                    <button
                      type="button"
                      class="hairline-choice ${save.audio.ownMusicMode ? 'is-selected' : ''}"
                      data-toggle-own-music="1"
                      data-testid="toggle-own-music"
                      aria-label="Own Music Mode: ${save.audio.ownMusicMode ? 'ON' : 'OFF'}"
                      aria-pressed="${save.audio.ownMusicMode ? 'true' : 'false'}"
                    >Own Music</button>
                  </div>
                </div>
                <div class="jukebox-station-strip" data-tray-scroll-x="1" data-testid="settings-station-strip" role="listbox" aria-label="14 Radio Stations">
                  ${(
                    (ctx.audioEngine as unknown as { getTrackList?: () => readonly typeof MUSIC_TRACKS[number][] }).getTrackList?.() ??
                    MUSIC_TRACKS
                  )
                    .map((tr, idx) => {
                      const isCur = tr.id === snap.currentTrack?.id;
                      return `<button type="button" role="option" class="jukebox-station-chip ${isCur ? 'is-selected' : ''}" data-select-track="${idx}" data-testid="settings-track-${idx}" aria-selected="${isCur ? 'true' : 'false'}"><span class="jukebox-station-chip__num">${isCur ? '♪ ' : ''}${String(idx + 1).padStart(2, '0')}</span><span class="jukebox-station-chip__title">${esc(tr.title)}</span>${tr.genre ? `<span class="jukebox-station-chip__genre">${esc(tr.genre)}</span>` : ''}</button>`;
                    })
                    .join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="settings-console-prefs">
            <div class="settings-section-kicker" aria-hidden="true">Broadcast &amp; Table</div>
            <!-- Row 2: Camera Mode (Stage 14: 2 Cameras ONLY — TV Studio / Felt Max) -->
            <div class="hairline-row hairline-row--camera" data-settings-row="2">
              <span class="hairline-row__label">Camera</span>
              <div class="hairline-choices">
                <button
                  type="button"
                  class="hairline-choice ${isTvBroadcast ? 'is-selected' : ''}"
                  data-pick-camera="tv"
                  data-testid="folio-camera-eye_level"
                  aria-pressed="${isTvBroadcast ? 'true' : 'false'}"
                >TV Studio</button>
                <span class="hairline-switch__sep" aria-hidden="true">/</span>
                <button
                  type="button"
                  class="hairline-choice ${isClassicCamera ? 'is-selected' : ''}"
                  data-pick-camera="classic"
                  data-testid="folio-camera-classic"
                  aria-pressed="${isClassicCamera ? 'true' : 'false'}"
                >Felt Max</button>
              </div>
            </div>
            <p class="hairline-row--camera-note" data-testid="folio-camera-pov-note">
              ${
                isTvBroadcast
                  ? 'Multi-camera TV Studio switcher — straight-on 0° feeds, live PiP & above-table felt.'
                  : 'Felt Max overhead table view maximizing card scale and full-felt clarity.'
              }
            </p>

            <!-- Row 3: Table Pace (Relaxed / Broadcast [Default] / Fast) -->
            <div class="hairline-row" data-settings-row="3">
              <span class="hairline-row__label">Table Pace</span>
              <div class="hairline-choices" role="group" aria-label="Table Pace">
                <button
                  type="button"
                  class="hairline-choice ${activePace === 'relaxed' ? 'is-selected' : ''}"
                  data-pick-pace="relaxed"
                  data-table-pace="relaxed"
                  data-testid="folio-pace-relaxed"
                  aria-pressed="${activePace === 'relaxed' ? 'true' : 'false'}"
                >Relaxed</button>
                <span class="hairline-switch__sep" aria-hidden="true">/</span>
                <button
                  type="button"
                  class="hairline-choice ${activePace === 'broadcast' ? 'is-selected' : ''}"
                  data-pick-pace="broadcast"
                  data-table-pace="broadcast"
                  data-testid="folio-pace-normal"
                  aria-pressed="${activePace === 'broadcast' ? 'true' : 'false'}"
                >Broadcast</button>
                <span class="hairline-switch__sep" aria-hidden="true">/</span>
                <button
                  type="button"
                  class="hairline-choice ${activePace === 'fast' ? 'is-selected' : ''}"
                  data-pick-pace="fast"
                  data-table-pace="fast"
                  data-testid="folio-pace-fast"
                  aria-pressed="${activePace === 'fast' ? 'true' : 'false'}"
                >Fast</button>
              </div>
            </div>

            <!-- Row 4: Suit Ink (2-Color <-> 4-Color) + Handedness (Right <-> Left) -->
            <div class="hairline-row hairline-row--dual" data-settings-row="4">
              <div class="hairline-pair-group">
                <span class="hairline-row__label">Suit<span class="hairline-label-ext"> Ink</span></span>
                <div class="hairline-choices" role="group" aria-label="Suit Ink Palette">
                  <button
                    type="button"
                    class="hairline-choice ${!gpOpts.fourColorSuitMode ? 'is-selected' : ''}"
                    data-set-four-color="0"
                    data-testid="folio-suit-2color"
                    aria-pressed="${!gpOpts.fourColorSuitMode ? 'true' : 'false'}"
                  >2-Color</button>
                  <span class="hairline-switch__sep" aria-hidden="true">/</span>
                  <button
                    type="button"
                    class="hairline-choice ${gpOpts.fourColorSuitMode ? 'is-selected' : ''}"
                    data-set-four-color="1"
                    data-testid="folio-suit-4color"
                    aria-pressed="${gpOpts.fourColorSuitMode ? 'true' : 'false'}"
                  >4-Color</button>
                </div>
              </div>
              <div class="hairline-pair-group">
                <span class="hairline-row__label">Hand</span>
                <div class="hairline-choices" role="group" aria-label="Handedness">
                  <button
                    type="button"
                    class="hairline-choice ${gpOpts.handedness === 'right' ? 'is-selected' : ''}"
                    data-pick-handedness="right"
                    data-testid="folio-handed-right"
                    aria-pressed="${gpOpts.handedness === 'right' ? 'true' : 'false'}"
                  >Right</button>
                  <span class="hairline-switch__sep" aria-hidden="true">/</span>
                  <button
                    type="button"
                    class="hairline-choice ${gpOpts.handedness === 'left' ? 'is-selected' : ''}"
                    data-pick-handedness="left"
                    data-testid="folio-handed-left"
                    aria-pressed="${gpOpts.handedness === 'left' ? 'true' : 'false'}"
                  >Left</button>
                </div>
              </div>
            </div>

            <!-- Row 5: Legal Move Hints (On / Off) — Stage 4: Banter & Voices 100% removed -->
            <div class="hairline-row" data-settings-row="5">
              <span class="hairline-row__label">Move Hints</span>
              <div class="hairline-choices" role="group" aria-label="Legal Move Hints">
                <button
                  type="button"
                  class="hairline-choice ${gpOpts.highlightLegalMoves ? 'is-selected' : ''}"
                  data-set-hints="1"
                  data-testid="folio-hints-on"
                  aria-pressed="${gpOpts.highlightLegalMoves ? 'true' : 'false'}"
                >On</button>
                <span class="hairline-switch__sep" aria-hidden="true">/</span>
                <button
                  type="button"
                  class="hairline-choice ${!gpOpts.highlightLegalMoves ? 'is-selected' : ''}"
                  data-set-hints="0"
                  data-testid="folio-hints-off"
                  aria-pressed="${!gpOpts.highlightLegalMoves ? 'true' : 'false'}"
                >Off</button>
              </div>
            </div>

            <!-- Row 6: Player Signature + Version/Update hairline row -->
            <div class="hairline-row hairline-row--footer" data-settings-row="6">
              <label class="hairline-signature">
                <span class="hairline-row__label">Signature</span>
                <span class="hairline-signature__field">
                  <input
                    type="text"
                    maxlength="14"
                    value="${esc(save.profile.playerName)}"
                    data-player-name="1"
                    aria-label="Player Signature Name"
                    class="hairline-signature__input"
                  />
                  <svg class="hairline-signature__edit-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z"/></svg>
                </span>
              </label>
              <div class="hairline-update-group">
                <button
                  type="button"
                  class="hairline-choice hairline-choice--action"
                  data-open-quickstart-settings="1"
                  data-testid="settings-quickstart-btn"
                >15s Guide ?</button>
                <button
                  type="button"
                  class="hairline-choice hairline-choice--action"
                  data-check-updates="1"
                  data-testid="check-updates-btn"
                >${updateReady ? 'Apply Update' : 'Check Updates'}</button>
              </div>
              <span class="hairline-build-tag" data-testid="update-status-badge">${esc(updateStatusText)}</span>
            </div>
          </div>
        </div>
      `;
    }

    modalRoot.classList.add('is-open', 'is-spatial-tray');
    modalRoot.classList.remove('is-drawer-mode');
    if (typeof document !== 'undefined') {
      document.body.classList.add('has-modal-open');
    }

    modalRoot.innerHTML = `
      <div class="parlor-drawer-backdrop" data-drawer-backdrop="1" aria-hidden="true"></div>
      <section
        class="spatial-tray ${trayVariantCls}"
        role="dialog"
        aria-modal="true"
        aria-label="${esc(title)}"
        data-testid="parlor-folio"
        data-tray-kind="${trayKind}"
        data-world-id="${esc(canonicalWorld)}"
        ${trayInlineStyle ? `style="${trayInlineStyle}"` : ''}
      >
        <div class="spatial-tray__grabber" aria-hidden="true"></div>
        <header class="spatial-tray__header">
          <div class="spatial-tray__title-wrap ${titlePrefixHtml && subtitle ? 'spatial-tray__title-wrap--playbill' : ''}">
            ${titlePrefixHtml}
            ${
              titlePrefixHtml && subtitle
                ? `<div class="spatial-tray__title-col"><h2 class="spatial-tray__title">${esc(title)}</h2><span class="spatial-tray__sub">${esc(subtitle)}</span></div>`
                : `<h2 class="spatial-tray__title">${esc(title)}</h2>${subtitle ? `<span class="spatial-tray__sub">${esc(subtitle)}</span>` : ''}`
            }
          </div>
          <div class="spatial-tray__header-actions">
            ${headerRightExtra}
            <button
              type="button"
              class="spatial-tray__close"
              data-close-folio="1"
              data-testid="close-folio-btn"
              aria-label="Close ${esc(title)}"
            >${renderCloseSvg()}</button>
          </div>
        </header>
        <div class="spatial-tray__content">
          ${bodyHtml}
          ${
            trayKind === 'daily' || trayKind === 'rules' || trayKind === 'settings'
              ? '<div class="spatial-tray__scroll-fade" aria-hidden="true"><span class="spatial-tray__scroll-fade-chev">▾</span></div>'
              : ''
          }
        </div>
      </section>
    `;

    hydrateOfflineSafeImages(modalRoot);
    hydrateDeckFacePreviews(modalRoot);

    const scrollXEl = modalRoot.querySelector<HTMLElement>('[data-tray-scroll-x]');
    if (scrollXEl) {
      const railCards = Array.from(
        scrollXEl.querySelectorAll<HTMLElement>(
          ':scope > .venue-strip-item, :scope > .rival-carousel-item, :scope > .deck-strip-item',
        ),
      );
      const alignActiveCardCleanly = () => {
        const activeChip = scrollXEl.querySelector<HTMLElement>('.is-selected');
        if (!activeChip) return;
        const maxScroll = Math.max(0, scrollXEl.scrollWidth - scrollXEl.clientWidth);
        if (maxScroll <= 6) {
          scrollXEl.scrollLeft = 0;
          return;
        }
        const leftInset = railCards[0] ? Math.max(0, railCards[0].offsetLeft) : 20;
        const viewW = scrollXEl.clientWidth;
        const chipStart = activeChip.offsetLeft;
        const chipEnd = chipStart + activeChip.offsetWidth;
        // If active card already reads cleanly from scrollLeft = 0, keep card #1 flush on the left edge!
        if (chipEnd <= viewW - 24) {
          scrollXEl.scrollLeft = 0;
          return;
        }
        // Otherwise snap to a whole-card left boundary so the leftmost visible card is NEVER hard-sliced!
        const minScrollForChip = Math.max(0, chipEnd - (viewW - 44));
        const targetStartCard =
          railCards.find((card) => Math.max(0, card.offsetLeft - leftInset) >= minScrollForChip && card.offsetLeft <= chipStart) ??
          activeChip;
        scrollXEl.scrollLeft = Math.min(maxScroll, Math.max(0, targetStartCard.offsetLeft - leftInset));
      };

      if (prevScrollX > 0) {
        scrollXEl.scrollLeft = prevScrollX;
      } else {
        alignActiveCardCleanly();
      }
      const prevBtn = modalRoot.querySelector<HTMLButtonElement>('[data-rail-scroll="-1"]');
      const nextBtn = modalRoot.querySelector<HTMLButtonElement>('[data-rail-scroll="1"]');
      const syncRailArrows = () => {
        const maxScroll = Math.max(0, scrollXEl.scrollWidth - scrollXEl.clientWidth);
        const canLeft = scrollXEl.scrollLeft > 6;
        const canRight = maxScroll > 6 && scrollXEl.scrollLeft < maxScroll - 6;
        scrollXEl.dataset.canScrollLeft = canLeft ? '1' : '0';
        scrollXEl.dataset.canScrollRight = canRight ? '1' : '0';
        if (prevBtn) prevBtn.disabled = !canLeft;
        if (nextBtn) nextBtn.disabled = !canRight;
      };
      const stepRailByCards = (dir: -1 | 1) => {
        const maxScroll = Math.max(0, scrollXEl.scrollWidth - scrollXEl.clientWidth);
        if (railCards.length < 2) {
          const fallback = 240 * dir;
          scrollXEl.scrollBy?.({ left: fallback, behavior: 'smooth' });
          if (typeof scrollXEl.scrollBy !== 'function') {
            scrollXEl.scrollLeft = Math.max(0, Math.min(maxScroll, scrollXEl.scrollLeft + fallback));
          }
          return;
        }
        const leftInset = Math.max(0, railCards[0].offsetLeft);
        const stride = Math.max(110, railCards[1].offsetLeft - railCards[0].offsetLeft);
        // Step strictly <= 2 cards per tap so Card #9 (Risograph '72) is NEVER skipped on 390px mobile!
        const stepCards = Math.max(1, Math.min(2, Math.floor((scrollXEl.clientWidth - 28) / stride)));
        const curLeft = scrollXEl.scrollLeft + leftInset;
        let curIdx = 0;
        for (let i = 0; i < railCards.length; i++) {
          if (railCards[i].offsetLeft <= curLeft + stride * 0.35) {
            curIdx = i;
          }
        }
        const targetIdx = Math.max(0, Math.min(railCards.length - 1, curIdx + dir * stepCards));
        let targetX = Math.max(0, Math.min(maxScroll, railCards[targetIdx].offsetLeft - leftInset));
        if (dir > 0 && targetX <= scrollXEl.scrollLeft + 4) {
          targetX = maxScroll;
        } else if (dir < 0 && targetX >= scrollXEl.scrollLeft - 4) {
          targetX = 0;
        }
        if (typeof scrollXEl.scrollTo === 'function') {
          scrollXEl.scrollTo({ left: targetX, behavior: 'smooth' });
        } else {
          scrollXEl.scrollLeft = targetX;
        }
      };
      syncRailArrows();
      scrollXEl.addEventListener('scroll', syncRailArrows, { passive: true });
      prevBtn?.addEventListener('click', () => stepRailByCards(-1));
      nextBtn?.addEventListener('click', () => stepRailByCards(1));
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          if (prevScrollX <= 0) alignActiveCardCleanly();
          syncRailArrows();
        });
      }
    }
    const launchGamesRail = modalRoot.querySelector<HTMLElement>('[data-launch-games-rail]');
    if (launchGamesRail) {
      const syncLaunchGamesRail = () => {
        const maxX = Math.max(0, launchGamesRail.scrollWidth - launchGamesRail.clientWidth);
        launchGamesRail.dataset.canScrollLeft = launchGamesRail.scrollLeft > 4 ? '1' : '0';
        launchGamesRail.dataset.canScrollRight = maxX > 4 && launchGamesRail.scrollLeft < maxX - 4 ? '1' : '0';
      };
      const centerActiveGamePill = () => {
        const activeBtn = launchGamesRail.querySelector<HTMLElement>('.is-selected');
        if (!activeBtn) return;
        const maxX = Math.max(0, launchGamesRail.scrollWidth - launchGamesRail.clientWidth);
        if (maxX <= 4) {
          launchGamesRail.scrollLeft = 0;
          syncLaunchGamesRail();
          return;
        }
        const target = Math.max(
          0,
          Math.min(maxX, activeBtn.offsetLeft - (launchGamesRail.clientWidth - activeBtn.offsetWidth) / 2),
        );
        launchGamesRail.scrollLeft = target;
        syncLaunchGamesRail();
      };
      centerActiveGamePill();
      launchGamesRail.addEventListener('scroll', syncLaunchGamesRail, { passive: true });
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(centerActiveGamePill);
      }
    }

    // Dynamic left/right soft-edge scroll fade + interactive brass ‹ / › chevrons for 10-chip Trophy filter strip!
    const trophyFilterRail = modalRoot.querySelector<HTMLElement>('[data-testid="trophy-filter-strip"]');
    if (trophyFilterRail) {
      const prevNudge = modalRoot.querySelector<HTMLButtonElement>('[data-trophy-filter-prev]');
      const nextNudge = modalRoot.querySelector<HTMLButtonElement>('[data-trophy-filter-next]');
      const syncTrophyFilterFade = () => {
        const maxX = Math.max(0, trophyFilterRail.scrollWidth - trophyFilterRail.clientWidth);
        const canLeft = trophyFilterRail.scrollLeft > 4;
        const canRight = maxX > 4 && trophyFilterRail.scrollLeft < maxX - 4;
        trophyFilterRail.dataset.canScrollLeft = canLeft ? '1' : '0';
        trophyFilterRail.dataset.canScrollRight = canRight ? '1' : '0';
        if (prevNudge) prevNudge.hidden = !canLeft;
        if (nextNudge) nextNudge.hidden = !canRight;
      };
      const stepTrophyFilter = (dir: -1 | 1) => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        const nextLeft = trophyFilterRail.scrollLeft + dir * 168;
        if (typeof trophyFilterRail.scrollTo === 'function') {
          trophyFilterRail.scrollTo({ left: nextLeft, behavior: 'smooth' });
        } else {
          trophyFilterRail.scrollLeft = nextLeft;
        }
        syncTrophyFilterFade();
      };
      prevNudge?.addEventListener('click', () => stepTrophyFilter(-1));
      nextNudge?.addEventListener('click', () => stepTrophyFilter(1));
      syncTrophyFilterFade();
      trophyFilterRail.addEventListener('scroll', syncTrophyFilterFade, { passive: true });
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          trophyFilterRail.querySelector<HTMLElement>('.is-selected')?.scrollIntoView?.({
            inline: 'nearest',
            block: 'nearest',
          });
          syncTrophyFilterFade();
        });
      }
    }

    const scrollYEl = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
    if (scrollYEl && prevScrollY > 0) {
      scrollYEl.scrollTop = prevScrollY;
    }
    // Dynamic bottom inner-fade scroll cue on scrollable Daily, Rulebook & compact Settings trays (vanishes smoothly at bottom!)
    const trayContentEl = modalRoot.querySelector<HTMLElement>('.spatial-tray__content');
    if (trayContentEl && (trayKind === 'daily' || trayKind === 'rules' || trayKind === 'settings')) {
      const trophyScrollEl = modalRoot.querySelector<HTMLElement>('.trophy-hairline-scroll');
      const syncVerticalScrollCue = () => {
        const mainHasMore = Boolean(
          scrollYEl && scrollYEl.scrollHeight - scrollYEl.clientHeight - scrollYEl.scrollTop > 10,
        );
        const trophyHasMore = Boolean(
          trophyScrollEl && trophyScrollEl.scrollHeight - trophyScrollEl.clientHeight - trophyScrollEl.scrollTop > 10,
        );
        trayContentEl.dataset.moreBelow = mainHasMore || trophyHasMore ? '1' : '0';
      };
      syncVerticalScrollCue();
      scrollYEl?.addEventListener('scroll', syncVerticalScrollCue, { passive: true });
      trophyScrollEl?.addEventListener('scroll', syncVerticalScrollCue, { passive: true });
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(syncVerticalScrollCue);
      }
    }

    // Dismiss via close icon, tapping open 3D room backdrop, or native swipe-down on header
    modalRoot.querySelectorAll('[data-close-folio], [data-drawer-backdrop]').forEach((b) => {
      b.addEventListener('click', close);
    });
    wireTraySwipeDismiss(modalRoot, close);

    modalRoot.querySelector('[data-switch-rules]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('tray_open');
      trayKind = 'rules';
      rulesGameId = ctx.getConfig().gameId;
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-daily-subtab]').forEach((b) => {
      b.addEventListener('click', () => {
        const raw = b.dataset.dailySubtab;
        const nextTab: 'daily' | 'trophies' | 'career' | 'vault' =
          raw === 'trophies'
            ? 'trophies'
            : raw === 'career'
              ? 'career'
              : raw === 'vault'
                ? 'vault'
                : 'daily';
        if (nextTab === dailySubTab) return;
        dailySubTab = nextTab;
        vaultStatusToast = '';
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-bank-repay-amount]').forEach((b) => {
      b.addEventListener('click', () => {
        const amt = Number(b.dataset.bankRepayAmount);
        if (!Number.isFinite(amt) || amt <= 0) return;
        const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
        if (typeof bridge.applyManualBankRepayment === 'function') {
          const res = bridge.applyManualBankRepayment(amt, canonicalWorld);
          vaultStatusToast = res.receipt?.headline ?? `Paid ${formatClubUsd(amt)} toward your Club Bank Tab.`;
        } else {
          const curSave = ctx.getSave();
          const { ledger } = readStage14BankAndVault(curSave, canonicalWorld);
          const paid = repayClubBankManual(ledger, 'human', amt, { worldId: canonicalWorld });
          try {
            localStorage.setItem(FALLBACK_BANK_STORAGE_KEY, JSON.stringify(paid.ledger));
          } catch {
            // Ignore storage errors
          }
          vaultStatusToast = paid.receipt?.headline ?? `Paid ${formatClubUsd(amt)} toward your Club Bank Tab.`;
        }
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-celebration-style]').forEach((b) => {
      b.addEventListener('click', () => {
        const styleId = b.dataset.celebrationStyle as CelebrationStyleId | undefined;
        if (!styleId) return;
        const isOwned = b.dataset.celebrationOwned === '1';
        const bridge = SaveStoreApi as unknown as Stage14SaveStoreBridge;
        if (isOwned) {
          if (typeof bridge.equipAndSaveCelebrationStyle === 'function') {
            bridge.equipAndSaveCelebrationStyle(styleId);
          } else {
            const curSave = ctx.getSave();
            const { celebrationVault } = readStage14BankAndVault(curSave, canonicalWorld);
            const nextVault = equipCelebrationStyle(celebrationVault, styleId);
            try {
              localStorage.setItem(FALLBACK_CELEB_STORAGE_KEY, JSON.stringify(nextVault));
            } catch {
              // Ignore storage errors
            }
          }
          vaultStatusToast = `Equipped ${getCelebrationStyleDef(styleId).name}!`;
        } else if (typeof bridge.purchaseAndSaveCelebrationStyle === 'function') {
          const res = bridge.purchaseAndSaveCelebrationStyle(styleId, canonicalWorld);
          vaultStatusToast = res.message;
        } else {
          const curSave = ctx.getSave();
          const { ledger, celebrationVault } = readStage14BankAndVault(curSave, canonicalWorld);
          const res = purchaseCelebrationStyle(celebrationVault, ledger, styleId, {
            autoEquip: true,
            worldId: canonicalWorld,
          });
          if (res.ok) {
            try {
              localStorage.setItem(FALLBACK_CELEB_STORAGE_KEY, JSON.stringify(res.vault));
              localStorage.setItem(FALLBACK_BANK_STORAGE_KEY, JSON.stringify(res.ledger));
            } catch {
              // Ignore storage errors
            }
          }
          vaultStatusToast = res.message;
        }
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
      });
    });

    modalRoot.querySelector('[data-open-quickstart-settings]')?.addEventListener('click', () => {
      resetAllGameQuickStartsEverywhere();
      void ctx.audioEngine.playMenuUiFoley?.('tray_open');
      mountBeginnerQuickStartOverlay(ctx.getConfig().gameId);
    });

    modalRoot.querySelector('[data-career-reload]')?.addEventListener('click', () => {
      const api = SaveStoreApi as unknown as { claimDailyHouseReload?: () => unknown };
      api.claimDailyHouseReload?.();
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-trophy-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        const nextFilter = (b.dataset.trophyFilter || 'all') as GameId | 'all' | 'club';
        if (nextFilter === trophyFilter) return;
        trophyFilter = nextFilter;
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
        const tScroll = modalRoot.querySelector<HTMLElement>('.trophy-hairline-scroll');
        if (tScroll) tScroll.scrollTop = 0;
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-rules-game]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        rulesGameId = b.dataset.rulesGame as GameId;
        render();
        const body = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
        if (body) body.scrollTop = 0;
      });
    });
    modalRoot.querySelector<HTMLElement>('.rulebook-game-tab.is-selected')?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });

    modalRoot.querySelector('[data-return-lobby]')?.addEventListener('click', () => {
      modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
      modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') document.body.classList.remove('has-modal-open');
      ctx.onReturnLobby();
    });

    modalRoot.querySelector('[data-deal-now]')?.addEventListener('click', () => {
      const latestCfg = ctx.getConfig();
      const latestVariants = getVariantsForGame(latestCfg.gameId);
      const needsVariantSync = !latestVariants.some((v) => v.id === latestCfg.variantId);
      ctx.onDealGame(needsVariantSync ? { variantId: latestVariants[0].id } : undefined);
      modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
      modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') document.body.classList.remove('has-modal-open');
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
        const pc = Number(b.dataset.pickSeats) as ClubTableConfig['playerCount'];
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

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-house-rule-key]').forEach((b) => {
      b.addEventListener('click', () => {
        const hrPatch = parseHouseRulePatch(b.dataset.houseRuleKey, b.dataset.houseRuleVal);
        if (!hrPatch) return;
        const merged = { ...activeHouseRules, ...hrPatch };
        if (ctx.onUpdateHouseRules) {
          ctx.onUpdateHouseRules(hrPatch);
        } else {
          ctx.onUpdateConfig({ houseRules: merged });
        }
        render();
      });
    });

    const applyGameplayOpt = (patch: Partial<GameplayOptions>) => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      if (ctx.onUpdateGameplayOptions) {
        ctx.onUpdateGameplayOptions(patch);
      } else {
        ctx.onUpdateProfile(patch as Partial<SaveState['profile']>);
      }
      render();
    };

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-pace]').forEach((b) => {
      b.addEventListener('click', () => {
        const picked = b.dataset.pickPace;
        if (picked === 'fast') {
          applyGameplayOpt({ tablePace: 'fast', gamePace: 'fast', pacePreset: 'snappy' });
        } else if (picked === 'relaxed') {
          applyGameplayOpt({ tablePace: 'relaxed', gamePace: 'relaxed', pacePreset: 'cinema' });
        } else {
          applyGameplayOpt({ tablePace: 'broadcast', gamePace: 'normal', pacePreset: 'broadcast' });
        }
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-set-hints]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ highlightLegalMoves: b.dataset.setHints === '1' });
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-camera]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        const picked = b.dataset.pickCamera;
        const nextView: CameraViewMode =
          picked === 'classic' ? 'felt_max' : 'tv_broadcast';
        const patch = cameraViewModeToProfilePatch(nextView, gpOpts.cameraIntensity);
        ctx.onUpdateProfile({
          cameraMode: patch.cameraMode,
          cameraViewMode: patch.cameraViewMode,
        } as Partial<SaveState['profile']>);
        if (ctx.onUpdateGameplayOptions) {
          ctx.onUpdateGameplayOptions({
            cameraIntensity: patch.cameraIntensity,
            cameraViewMode: patch.cameraViewMode,
          });
        } else {
          ctx.onUpdateProfile({
            cameraIntensity: patch.cameraIntensity,
            cameraViewMode: patch.cameraViewMode,
          } as Partial<SaveState['profile']>);
        }
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-handedness]').forEach((b) => {
      b.addEventListener('click', () => {
        applyGameplayOpt({ handedness: b.dataset.pickHandedness as 'left' | 'right' });
      });
    });

    // [Stage 5 #9] Explicit Numbered Seat Slots + TRUE Tap-to-Deselect (ZERO silent Seat-1 reshuffling!)
    modalRoot.querySelectorAll<HTMLButtonElement>('[data-focus-seat]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.focusSeat);
        if (Number.isFinite(idx) && idx >= 0 && idx < partnerSeatSlots.length) {
          partnerFocusedSlotIdx = idx;
          void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
          render();
        }
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-clear-seat]').forEach((b) => {
      b.addEventListener('click', (evt) => {
        evt.stopPropagation();
        const idx = Number(b.dataset.clearSeat);
        if (Number.isFinite(idx) && idx >= 0 && idx < partnerSeatSlots.length) {
          partnerSeatSlots[idx] = null;
          partnerFocusedSlotIdx = idx;
          ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(partnerSeatSlots, cfg.opponents, false) });
          void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
          render();
        }
      });
    });

    modalRoot.querySelector('[data-randomize-seats]')?.addEventListener('click', () => {
      const needed = cfg.gameId === 'blackjack' ? Math.max(0, cfg.playerCount - 1) : Math.max(1, cfg.playerCount - 1);
      partnerSeatSlots = pickRandomSeatSlots(needed);
      partnerFocusedSlotIdx = 0;
      ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(partnerSeatSlots, cfg.opponents, true) });
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-toggle-partner]').forEach((b) => {
      b.addEventListener('click', () => {
        const pid = b.dataset.togglePartner as MascotId;
        const needed =
          cfg.gameId === 'blackjack' ? Math.max(0, cfg.playerCount - 1) : Math.max(1, cfg.playerCount - 1);
        if (needed <= 0) return;
        if (partnerSeatSlots.length !== needed) {
          partnerSeatSlots = resizeSeatSlots(partnerSeatSlots, cfg.opponents, needed);
        }
        const existingIdx = partnerSeatSlots.indexOf(pid);
        if (existingIdx >= 0) {
          // TRUE TAP-TO-DESELECT: vacates that exact seat & focuses it (ZERO moving anyone to Seat 1!)
          partnerSeatSlots[existingIdx] = null;
          partnerFocusedSlotIdx = existingIdx;
        } else {
          const firstEmpty = partnerSeatSlots.indexOf(null);
          const targetIdx =
            partnerSeatSlots[partnerFocusedSlotIdx] === null
              ? partnerFocusedSlotIdx
              : firstEmpty >= 0
                ? firstEmpty
                : Math.max(0, Math.min(needed - 1, partnerFocusedSlotIdx));
          partnerSeatSlots[targetIdx] = pid;
          const nextEmpty = partnerSeatSlots.indexOf(null);
          partnerFocusedSlotIdx = nextEmpty >= 0 ? nextEmpty : targetIdx;
        }
        ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(partnerSeatSlots, cfg.opponents, false) });
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-world]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ worldId: b.dataset.pickWorld as WorldId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pick-deck]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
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

    modalRoot.querySelector('[data-career-challenge-boss]')?.addEventListener('click', () => {
      const bossLaunch = getNextBossTourChallengeConfig(save);
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      ctx.onDealGame({
        gameId: bossLaunch.gameId,
        variantId: bossLaunch.variantId,
        worldId: bossLaunch.worldId,
        playerCount: bossLaunch.playerCount,
        opponents: [...bossLaunch.opponents],
        difficulty: bossLaunch.difficulty,
        targetMode: bossLaunch.targetMode,
      });
      modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
      modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') document.body.classList.remove('has-modal-open');
    });

    modalRoot.querySelectorAll<HTMLElement>('[data-career-boss-world]').forEach((stopEl) => {
      stopEl.addEventListener('click', () => {
        const wId = stopEl.dataset.careerBossWorld as WorldId | undefined;
        if (!wId) return;
        const bossLaunch = getNextBossTourChallengeConfig(save, wId);
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onDealGame({
          gameId: bossLaunch.gameId,
          variantId: bossLaunch.variantId,
          worldId: bossLaunch.worldId,
          playerCount: bossLaunch.playerCount,
          opponents: [...bossLaunch.opponents],
          difficulty: bossLaunch.difficulty,
          targetMode: bossLaunch.targetMode,
        });
        modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
        modalRoot.innerHTML = '';
        if (typeof document !== 'undefined') document.body.classList.remove('has-modal-open');
      });
    });

    modalRoot.querySelector('[data-start-daily]')?.addEventListener('click', () => {
      const spec = getDailyChallengeForDate();
      ctx.onDealGame({
        ...spec.tableConfig,
        opponents: [...spec.tableConfig.opponents],
      });
      modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
      modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') document.body.classList.remove('has-modal-open');
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-equip-trim]').forEach((b) => {
      b.addEventListener('click', () => {
        const trimId = b.dataset.equipTrim || undefined;
        if (trimId && !save.unlockedCollectorIds.includes(trimId)) return;
        ctx.onUpdateProfile({ equippedTrimId: trimId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLElement>('[data-slider-track="1"]').forEach((track) => {
      const key = track.dataset.vol as 'musicVolume' | 'ambienceVolume' | 'sfxVolume';
      const applyPct = (rawPct: number) => {
        const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
        track.style.setProperty('--slider-pct', `${pct}%`);
        track.setAttribute('aria-valuenow', String(pct));
        ctx.onUpdateAudio({ [key]: pct / 100 });
        const readout = modalRoot.querySelector<HTMLElement>(`[data-vol-readout="${key}"]`);
        if (readout) readout.textContent = pct >= 100 ? 'Full' : `${pct}%`;
      };
      const pctFromClientX = (clientX: number): number => {
        const rail = track.querySelector<HTMLElement>('.folio-scrub__rail');
        const railRect = rail?.getBoundingClientRect();
        const rect = railRect && railRect.width > 1 ? railRect : track.getBoundingClientRect();
        if (rect.width <= 0) return Number(track.getAttribute('aria-valuenow') ?? 50);
        return ((clientX - rect.left) / rect.width) * 100;
      };
      let dragging = false;
      track.addEventListener('pointerdown', (e) => {
        dragging = true;
        track.classList.add('is-dragging');
        track.setPointerCapture?.(e.pointerId);
        applyPct(pctFromClientX(e.clientX));
      });
      track.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        applyPct(pctFromClientX(e.clientX));
      });
      const stopDrag = () => {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('is-dragging');
      };
      track.addEventListener('pointerup', stopDrag);
      track.addEventListener('pointercancel', stopDrag);
      track.addEventListener('click', (e) => {
        applyPct(pctFromClientX(e.clientX));
      });
      track.addEventListener('keydown', (e) => {
        const cur = Number(track.getAttribute('aria-valuenow') ?? 0);
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          applyPct(cur + 5);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          applyPct(cur - 5);
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          applyPct(cur + 15);
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          applyPct(cur - 15);
        } else if (e.key === 'Home') {
          e.preventDefault();
          applyPct(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          applyPct(100);
        }
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-set-four-color]').forEach((b) => {
      b.addEventListener('click', () => {
        const wantFour = b.dataset.setFourColor === '1';
        if (typeof document !== 'undefined') document.body.dataset.fourColorSuits = wantFour ? '1' : '0';
        applyGameplayOpt({ fourColorSuitMode: wantFour });
      });
    });

    modalRoot.querySelector('[data-toggle-music-pause]')?.addEventListener('click', () => {
      ctx.audioEngine.toggleMusicPaused();
      render();
    });

    modalRoot.querySelector('[data-toggle-master-mute]')?.addEventListener('click', () => {
      ctx.audioEngine.toggleMasterMuted();
      render();
    });

    modalRoot.querySelector('[data-toggle-own-music]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      ctx.onUpdateAudio({ ownMusicMode: !save.audio.ownMusicMode });
      render();
    });

    modalRoot.querySelector('[data-toggle-partner-chimes]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      const curOn = save.audio.partnerChimes !== false;
      ctx.onUpdateAudio({ partnerChimes: !curOn });
      render();
    });

    modalRoot.querySelector('[data-toggle-studio-crowd]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      const curCrowd =
        typeof ctx.audioEngine.isStudioCrowdEnabled === 'function'
          ? ctx.audioEngine.isStudioCrowdEnabled()
          : true;
      const nextCrowd = !curCrowd;
      if (nextCrowd && save.audio.partnerChimes === false) {
        ctx.onUpdateAudio({ partnerChimes: true });
      }
      ctx.audioEngine.setStudioCrowdEnabled?.(nextCrowd);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('the_classics_studio_crowd_v1', nextCrowd ? '1' : '0');
        }
      } catch {
        // Ignore storage errors
      }
      render();
    });

    modalRoot.querySelector('[data-prev-track]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      ctx.audioEngine.prevTrack();
      ctx.onUpdateAudio({ currentTrackIndex: ctx.audioEngine.getSettings().currentTrackIndex });
      render();
    });

    modalRoot.querySelector('[data-next-track]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      ctx.audioEngine.nextTrack();
      ctx.onUpdateAudio({ currentTrackIndex: ctx.audioEngine.getSettings().currentTrackIndex });
      render();
    });

    modalRoot.querySelector('[data-toggle-music-loop]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      const ae = ctx.audioEngine as unknown as {
        getMusicLoopMode?: () => 'radio' | 'loop_one';
        setMusicLoopMode?: (m: 'radio' | 'loop_one') => void;
      };
      const cur = ae.getMusicLoopMode?.() ?? 'radio';
      ae.setMusicLoopMode?.(cur === 'loop_one' ? 'radio' : 'loop_one');
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-select-track]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.selectTrack);
        if (!Number.isFinite(idx)) return;
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.audioEngine.selectTrack?.(idx);
        ctx.onUpdateAudio({ currentTrackIndex: ctx.audioEngine.getSettings().currentTrackIndex });
        render();
      });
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
        updateStatusText = 'APPLYING UPDATE…';
        render();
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

function renderEspressoCardNotation(cardLabel: string, fourColor = false): string {
  let colorCls = 'card-notation--ink';
  if (cardLabel.includes('♥')) {
    colorCls = 'card-notation--ruby';
  } else if (cardLabel.includes('♦')) {
    colorCls = fourColor ? 'card-notation--blue' : 'card-notation--ruby';
  } else if (fourColor && cardLabel.includes('♣')) {
    colorCls = 'card-notation--emerald';
  }
  return `<span class="card-notation ${colorCls}">${esc(cardLabel)}</span>`;
}

export interface PostHandLedgerHandle {
  toggleInspectTable: () => void;
  isInspectingTable: () => boolean;
}

/**
 * 4. Frameless Matte-Espresso Post-Hand Showdown & Replay Sheet
 *    - Unobstructed 3D table spread above, hairline standings & typographic card notations below
 *    - Custom hairline brass scrubber (ZERO native <input type="range">!)
 *    - Zero `.ledger-section` boxes, zero `[9♣]` white HTML sticker pills!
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
    modalRoot.classList.remove('is-open', 'is-inspecting', 'is-drawer-mode', 'is-spatial-tray');
    modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open');
    }
  };

  const render = () => {
    modalRoot.classList.add('is-open');
    modalRoot.classList.toggle('is-inspecting', inspectingTable);
    modalRoot.classList.toggle('is-spatial-tray', !inspectingTable);
    modalRoot.classList.remove('is-drawer-mode');
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('has-modal-open', !inspectingTable);
    }

    if (inspectingTable) {
      modalRoot.innerHTML = `
        <div class="ledger-inspect-dock" data-testid="post-hand-inspect-dock">
          <button type="button" class="hairline-choice is-selected" data-return-ledger="1" data-testid="return-to-ledger-btn">
            Return to Showdown (Esc)
          </button>
          ${
            !isHandComplete
              ? `<button type="button" class="spatial-primary-btn" data-dock-return="1" data-testid="dock-return-table-btn">Return to Table</button>`
              : !summary.isMatchOver
                ? `<button type="button" class="spatial-primary-btn" data-dock-next="1" data-testid="dock-next-hand-btn">Deal Next Hand</button>`
                : `<button type="button" class="spatial-primary-btn" data-dock-rematch="1" data-testid="dock-rematch-btn">New Match</button>`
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
    const replayPct =
      replayFrames.length > 1 ? Math.round((replayIdx / (replayFrames.length - 1)) * 100) : 100;
    const gin = summary.ginShowdown;
    const useFourColor = getGameplayOptions().fourColorSuitMode;
    const cardHtml = (lbl: string) => renderEspressoCardNotation(lbl, useFourColor);
    const optimalReadsText = gf
      ? gf.totalDecisions === 0
        ? '0 / 0 (Play a turn to log table reads)'
        : gf.optimalCount === gf.totalDecisions
          ? `Sharpest Line (All ${gf.totalDecisions} / ${gf.totalDecisions} Reads)`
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
        : gf.biggestMissNote ?? 'Zero missteps — every ask hit the sharpest line!'
      : '';
    const recentTurnLog = [...(summary.recentPlays ?? [])].reverse();
    const outcomeSpec = summary.handOutcome;
    const humanWon =
      outcomeSpec?.heroOutcome === 'win' ||
      summary.standings.some((row) => row.isWinner && row.playerId === 'human');
    const heroOutcomeAttr =
      outcomeSpec?.heroOutcome ?? (humanWon ? 'win' : isHandComplete ? 'loss' : 'spectator');
    const resolvedHeading = isHandComplete
      ? (outcomeSpec?.headline || summary.headline)
      : 'LIVE HAND LEDGER & TURN LOG';
    const resolvedSubline =
      isHandComplete && outcomeSpec?.reasonLine
        ? `${summary.gameTitle} · ${outcomeSpec.reasonLine}`
        : `${summary.gameTitle} · ${summary.subheadline}`;
    const crownTag = !isHandComplete
      ? 'TABLE LEDGER'
      : heroOutcomeAttr === 'win'
        ? summary.isMatchOver
          ? 'MATCH VICTORY'
          : 'YOU WIN'
        : heroOutcomeAttr === 'push'
          ? 'PUSH'
          : 'SHOWDOWN';
    const renderShowdownMiniCard = (card: Card): string => {
      const rk = getRankShortLabel(card.rank);
      const sym = getSuitSymbol(card.suit);
      const toneCls =
        card.suit === 'hearts'
          ? 'is-red'
          : card.suit === 'diamonds'
            ? useFourColor
              ? 'is-blue'
              : 'is-red'
            : card.suit === 'clubs' && useFourColor
              ? 'is-green'
              : 'is-ink';
      return `<span class="ceremony-mini-card ${toneCls}" aria-label="${esc(`${rk}${sym}`)}"><span class="ceremony-mini-card__rank">${esc(rk)}</span><span class="ceremony-mini-card__suit">${sym}</span></span>`;
    };
    const winningCardsStripHtml =
      isHandComplete && outcomeSpec?.winningCards && outcomeSpec.winningCards.length > 0
        ? `
          <div class="showdown-winning-cards" data-testid="showdown-winning-cards" aria-label="Winning Cards">
            <span class="showdown-winning-cards__label">${esc(outcomeSpec.winnerName ? `${outcomeSpec.winnerName}'s Winning Hand` : 'Winning Hand')}</span>
            <div class="showdown-winning-cards__tray">
              ${outcomeSpec.winningCards.slice(0, 5).map(renderShowdownMiniCard).join('')}
            </div>
          </div>
        `
        : '';

    modalRoot.innerHTML = `
      <div class="parlor-drawer-backdrop" data-ledger-inspect="1" aria-hidden="true"></div>
      <section
        class="spatial-tray spatial-tray--showdown spatial-tray--outcome-${esc(heroOutcomeAttr)}"
        role="dialog"
        aria-modal="true"
        data-testid="post-hand-ledger"
        data-hand-complete="${isHandComplete ? 'true' : 'false'}"
        data-hero-outcome="${esc(heroOutcomeAttr)}"
      >
        <div class="spatial-tray__grabber" aria-hidden="true"></div>
        <header class="spatial-tray__header spatial-tray__header--ceremony">
          <div class="spatial-tray__title-wrap spatial-tray__title-wrap--stack">
            ${renderSuitCrownEyebrow(crownTag)}
            <h2 class="spatial-tray__title spatial-tray__title--monumental">${esc(resolvedHeading)}</h2>
            <span class="spatial-tray__sub">${esc(resolvedSubline)}</span>
          </div>
          <div class="spatial-tray__header-actions">
            <button type="button" class="hairline-choice" data-ledger-inspect="1" data-testid="post-hand-inspect">
              Inspect Table
            </button>
          </div>
        </header>

        ${winningCardsStripHtml}

        <div class="spatial-hairline-sheet" data-folio-body="1">
          <div class="hairline-block">
            <div class="showdown-standings-list">
              ${summary.standings
                .map((row) => {
                  const deltaLower = (row.deltaText ?? '').toLowerCase();
                  const isCashGame =
                    summary.gameId === 'poker_holdem' ||
                    summary.gameId === 'blackjack' ||
                    /hold'?em|poker|blackjack/i.test(summary.gameTitle);
                  const isLowScoreGame = !isCashGame && /hearts|old maid/i.test(summary.gameTitle);
                  const isPenaltyDelta =
                    /caught|old maid|busted|lost|bust\b/i.test(deltaLower) ||
                    (isCashGame && /(?:^|\s)-\s*\$?\d/.test(deltaLower)) ||
                    (isLowScoreGame && /\+[1-9]/.test(deltaLower));
                  // [BUG-039 & BUG-NS-SHOWDOWN-DELTA-COLOR] NEVER color cash losses (`-$50`) or `0 Gins` emerald green!
                  const isCleanDelta =
                    !isPenaltyDelta &&
                    ((isCashGame && /(?:^|\s)\+\s*\$?[1-9]/.test(deltaLower)) ||
                      (!isCashGame && /\b(?:safe|clean)\b|-\d+/i.test(deltaLower)) ||
                      (isLowScoreGame && /(?:^|\s|\()\+?0(?:\s+hand|\s+pts|\)|$)/i.test(deltaLower)));
                  const deltaCls = isPenaltyDelta ? 'is-penalty' : isCleanDelta ? 'is-clean' : '';
                  return `
                    <div class="showdown-standing-row ${row.isWinner ? 'is-winner' : ''} ${isPenaltyDelta ? 'is-loser' : ''}">
                      <span class="showdown-standing-row__name">${row.isWinner ? '★ ' : ''}${esc(row.name)}</span>
                      <span class="showdown-standing-row__detail">${esc(row.detail)}</span>
                      <span class="showdown-standing-row__delta ${deltaCls}">${esc(row.deltaText)}</span>
                      <span class="showdown-standing-row__score">${row.score}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <div class="showdown-highlights-line">
              ${summary.highlights
                .map(
                  (h) =>
                    `<span class="showdown-highlight-item">${esc(h.label)}: <strong>${esc(h.value)}</strong></span>`,
                )
                .join('<span class="hairline-switch__sep" aria-hidden="true">·</span>')}
              <span class="hairline-switch__sep" aria-hidden="true">·</span>
              <span class="showdown-highlight-item">Undos: <strong>${summary.undosUsed}</strong></span>
            </div>
          </div>

          ${
            gin
              ? `
                <div class="hairline-block" data-testid="gin-showdown-section">
                  <div class="hairline-block__heading">${esc(gin.outcome)} (+${gin.pointsAwarded} pts)</div>
                  <div class="showdown-gin-rows">
                    <div class="showdown-gin-seat">
                      <span class="showdown-gin-seat__name">Knocker: ${esc(gin.knockerName)} (${gin.knockerDeadwoodPts} DW)</span>
                      <span class="showdown-gin-seat__cards">
                        ${
                          gin.knockerMelds.length > 0
                            ? gin.knockerMelds
                                .map((m) => `<span class="showdown-meld-run">${m.map(cardHtml).join(' ')}</span>`)
                                .join('')
                            : '<em>No melds</em>'
                        }
                        <span class="showdown-deadwood-run">DW: ${
                          gin.knockerDeadwood.length > 0
                            ? gin.knockerDeadwood.map(cardHtml).join(' ')
                            : '<em>0 — Pure Gin</em>'
                        }</span>
                      </span>
                    </div>
                    <div class="showdown-gin-seat">
                      <span class="showdown-gin-seat__name">Defender: ${esc(gin.defenderName)} (${gin.defenderNetDeadwoodPts} Net DW)</span>
                      <span class="showdown-gin-seat__cards">
                        ${
                          gin.defenderMelds.length > 0
                            ? gin.defenderMelds
                                .map((m) => `<span class="showdown-meld-run">${m.map(cardHtml).join(' ')}</span>`)
                                .join('')
                            : '<em>No melds</em>'
                        }
                        ${
                          gin.defenderLayoffs.length > 0
                            ? `<span class="showdown-layoff-run">Layoffs: ${gin.defenderLayoffs.map(cardHtml).join(' ')}</span>`
                            : ''
                        }
                        <span class="showdown-deadwood-run">DW: ${
                          gin.defenderDeadwood.length > 0
                            ? gin.defenderDeadwood.map(cardHtml).join(' ')
                            : '<em>0 pts</em>'
                        }</span>
                      </span>
                    </div>
                  </div>
                </div>
              `
              : ''
          }

          ${
            gf
              ? `
                <div class="hairline-block" data-testid="gofish-coaching-section">
                  <div class="hairline-block__heading">EV Coaching &amp; Replay</div>
                  <div class="showdown-coaching-copy">
                    <div><strong>Optimal Reads:</strong> ${esc(optimalReadsText)}</div>
                    <div><strong>Best Move:</strong> ${esc(bestMoveText)}</div>
                    <div><strong>Biggest EV Miss:</strong> ${esc(biggestMissText)}</div>
                  </div>
                  ${
                    replayFrames.length > 0 && activeFrame
                      ? `
                        <div class="showdown-replay-bar">
                          <button
                            type="button"
                            class="hairline-icon-btn"
                            data-replay-prev="1"
                            aria-label="Previous replay turn"
                            ${replayIdx <= 0 ? 'disabled' : ''}
                          >◂</button>
                          <div
                            class="folio-scrub showdown-replay-scrub"
                            role="slider"
                            tabindex="0"
                            aria-label="Replay Beat"
                            aria-valuemin="0"
                            aria-valuemax="${Math.max(0, replayFrames.length - 1)}"
                            aria-valuenow="${replayIdx}"
                            style="--slider-pct:${replayPct}%;"
                            data-replay-scrubber="1"
                            data-testid="replay-scrubber"
                          >
                            <span class="folio-scrub__rail" aria-hidden="true">
                              <span class="folio-scrub__fill"></span>
                            </span>
                            <span class="folio-scrub__thumb" aria-hidden="true"></span>
                          </div>
                          <button
                            type="button"
                            class="hairline-icon-btn"
                            data-replay-next="1"
                            aria-label="Next replay turn"
                            ${replayIdx >= replayFrames.length - 1 ? 'disabled' : ''}
                          >▸</button>
                          <span class="showdown-replay-count">${replayIdx + 1} / ${replayFrames.length}</span>
                        </div>
                        <div class="showdown-replay-detail" data-testid="replay-frame-detail">
                          <div><strong>Turn ${activeFrame.turnNumber}:</strong> ${esc(activeFrame.message)}</div>
                          <div class="showdown-replay-meta">${esc(activeFrame.scoresText)} · Pond: ${activeFrame.pondCount} · Sets: ${activeFrame.meldsTotal}</div>
                          <div class="showdown-replay-hand">
                            <strong>Your Hand:</strong>
                            ${
                              activeFrame.humanHandLabels.length > 0
                                ? activeFrame.humanHandLabels.map(cardHtml).join(' ')
                                : '<em>Empty</em>'
                            }
                          </div>
                          ${
                            activeFrame.revealedTellNote
                              ? `<div class="showdown-replay-tell">★ ${esc(activeFrame.revealedTellNote)}</div>`
                              : ''
                          }
                        </div>
                      `
                      : ''
                  }
                </div>
              `
              : `
                <div class="hairline-block" data-testid="ledger-turn-log-section">
                  <div class="hairline-block__heading">Recent Table Plays</div>
                  ${
                    recentTurnLog.length > 0
                      ? `<ul class="popover-plays-list">
                           ${recentTurnLog
                             .slice(0, 5)
                             .map((rp) => {
                               const stripped = rp.summary.startsWith(`${rp.actorName} `)
                                 ? rp.summary.slice(rp.actorName.length + 1)
                                 : rp.summary;
                               const cleanSum = stripped
                                 ? stripped.charAt(0).toUpperCase() + stripped.slice(1)
                                 : stripped;
                               return `<li class="popover-plays-list__item ${rp.isHighlight ? 'is-highlight' : ''}"><strong>${esc(rp.actorName)}:</strong> ${esc(cleanSum)}</li>`;
                             })
                             .join('')}
                         </ul>`
                      : `<div class="parlor-popover__empty">Opening deal — play a turn to record table history.</div>`
                  }
                </div>
              `
          }

          ${
            newlyUnlockedAchievementIds.length > 0
              ? `
                <div class="hairline-block">
                  <div class="hairline-block__heading">Newly Unlocked Trophies</div>
                  <div class="showdown-highlights-line">
                    ${newlyUnlockedAchievementIds
                      .map((id) => {
                        const a = ACHIEVEMENTS_CATALOG.find((x) => x.id === id);
                        const fallbackTitle = /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(id)
                          ? id
                              .split('_')
                              .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
                              .join(' ')
                          : id;
                        return `<span class="showdown-trophy-line">★ ${esc(a?.title ?? fallbackTitle)}</span>`;
                      })
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
        </div>

        <footer class="spatial-tray__footer">
          <div class="hairline-choices">
            <button type="button" class="hairline-choice" data-ledger-lobby="1" data-testid="post-hand-lobby">Lobby</button>
            <span class="hairline-switch__sep" aria-hidden="true">·</span>
            <button type="button" class="hairline-choice" data-ledger-rematch="1" data-testid="post-hand-rematch">New Match</button>
          </div>
          ${
            !isHandComplete
              ? `<button type="button" class="spatial-primary-btn" data-ledger-return="1" data-testid="post-hand-return-table">Return to Table</button>`
              : !summary.isMatchOver
                ? `<button type="button" class="spatial-primary-btn" data-ledger-next="1" data-testid="post-hand-next">Deal Next Hand</button>`
                : ''
          }
        </footer>
      </section>
    `;

    modalRoot.querySelectorAll('[data-ledger-inspect]').forEach((el) => {
      el.addEventListener('click', () => {
        inspectingTable = true;
        render();
      });
    });

    modalRoot.querySelector('[data-replay-prev]')?.addEventListener('click', () => {
      replayIdx = Math.max(0, replayIdx - 1);
      render();
    });
    modalRoot.querySelector('[data-replay-next]')?.addEventListener('click', () => {
      replayIdx = Math.min(Math.max(0, replayFrames.length - 1), replayIdx + 1);
      render();
    });

    const scrubEl = modalRoot.querySelector<HTMLElement>('[data-replay-scrubber]');
    if (scrubEl && replayFrames.length > 1) {
      const applyFromClientX = (clientX: number) => {
        const rail = scrubEl.querySelector<HTMLElement>('.folio-scrub__rail');
        const railRect = rail?.getBoundingClientRect();
        const rect = railRect && railRect.width > 1 ? railRect : scrubEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const nextIdx = Math.round(frac * (replayFrames.length - 1));
        if (nextIdx !== replayIdx) {
          replayIdx = nextIdx;
          render();
        }
      };
      let dragging = false;
      scrubEl.addEventListener('pointerdown', (e) => {
        dragging = true;
        scrubEl.setPointerCapture?.(e.pointerId);
        applyFromClientX(e.clientX);
      });
      scrubEl.addEventListener('pointermove', (e) => {
        if (dragging) applyFromClientX(e.clientX);
      });
      scrubEl.addEventListener('pointerup', () => {
        dragging = false;
      });
      scrubEl.addEventListener('pointercancel', () => {
        dragging = false;
      });
      scrubEl.addEventListener('click', (e) => applyFromClientX(e.clientX));
      scrubEl.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          replayIdx = Math.max(0, replayIdx - 1);
          render();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          replayIdx = Math.min(replayFrames.length - 1, replayIdx + 1);
          render();
        }
      });
    }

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
 * 5. Compact 3-Row Frameless Lower-Table Launch Tray (KILLS the bloated 3-section numbered HTML form!)
 *    Reveals ONLY 3 ultra-clean hairline choices directly over the lower table:
 *    Players (or Stakes) · Ruleset · AI + Deal — NEVER repeating all 10 rivals or 6 venues!
 */
export function renderPregameSetupModal(
  modalRoot: HTMLElement,
  ctx: {
    getConfig: () => ClubTableConfig;
    getSave?: () => SaveState;
    audioEngine: AudioEngine;
    onUpdateConfig: (patch: Partial<ClubTableConfig> & { houseRules?: Partial<HouseRulesOptions> }) => void;
    onUpdateHouseRules?: (patch: Partial<HouseRulesOptions>) => void;
    onDeal: () => void;
    onCancel: () => void;
  },
): void {
  let showingInlineRules = false;
  let inlineRulesGameId: GameId = ctx.getConfig().gameId;
  const initCfg = ctx.getConfig();
  const initNeededSeats =
    initCfg.gameId === 'blackjack' ? Math.max(0, initCfg.playerCount - 1) : Math.max(1, initCfg.playerCount - 1);
  let setupSeatSlots: Array<MascotId | null> = buildInitialSeatSlots(initCfg.opponents, initNeededSeats);
  let setupFocusedSlotIdx = 0;
  let didInitialSetupScroll = false;
  let savedSetupStripScroll: Record<string, number> = {};
  warmVenueThumbsInBackground();
  warmDeckThumbsInBackground(true);

  let pregameEscAc: AbortController | null = null;
  const close = () => {
    if (setupSeatSlots.some((s) => s === null)) {
      const filled = materializeOpponentsFromSlots(setupSeatSlots, ctx.getConfig().opponents, true);
      ctx.onUpdateConfig({ opponents: filled });
    }
    pregameEscAc?.abort();
    pregameEscAc = null;
    modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
    modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open');
    }
    ctx.onCancel();
  };
  if (typeof window !== 'undefined') {
    pregameEscAc = new AbortController();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && modalRoot.classList.contains('is-open')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          void ctx.audioEngine.playMenuUiFoley?.('tray_close');
          close();
        }
      },
      { capture: true, signal: pregameEscAc.signal },
    );
  }

  const render = () => {
    for (const sel of ['[data-testid="setup-venue-strip"]', '[data-testid="setup-deck-strip"]', '[data-testid="setup-cast-strip"]']) {
      const el = modalRoot.querySelector<HTMLElement>(sel);
      if (el) savedSetupStripScroll[sel] = el.scrollLeft;
    }
    ensureParlorTextureVars();
    const cfg = ctx.getConfig() as ClubTableConfigWithHouseRules;
    const pregameHouseRules = resolveActiveHouseRules(cfg, ctx.getSave?.());
    const gameDef = getGameDef(cfg.gameId);
    const variants = getVariantsForGame(cfg.gameId);
    const activeVariant = variants.find((v) => v.id === cfg.variantId) ?? variants[0];
    const showAiDifficulty = cfg.gameId !== 'classic_war' || activeVariant.id === 'tactical';
    const canonicalWorld = resolveWorldId(cfg.worldId);
    const canonicalDeck = resolveDeckId(cfg.deckId);
    const neededSeats =
      cfg.gameId === 'blackjack' ? Math.max(0, cfg.playerCount - 1) : Math.max(1, cfg.playerCount - 1);
    if (setupSeatSlots.length !== neededSeats) {
      setupSeatSlots = resizeSeatSlots(setupSeatSlots, cfg.opponents, neededSeats);
    }
    if (setupFocusedSlotIdx >= Math.max(1, neededSeats)) {
      setupFocusedSlotIdx = 0;
    }
    const worldShort = shortVenueLabel(getWorldDef(canonicalWorld).name);
    const leadRival = getMascotDef(setupSeatSlots.find((s) => s !== null) ?? cfg.opponents[0] ?? 'barnaby').name;

    modalRoot.classList.add('is-open', 'is-spatial-tray');
    modalRoot.classList.remove('is-drawer-mode');
    if (typeof document !== 'undefined') {
      document.body.classList.add('has-modal-open');
    }

    if (showingInlineRules) {
      const shownGame = getGameDef(inlineRulesGameId);
      const chapter = COMPLETE_RULEBOOK[inlineRulesGameId];
      modalRoot.innerHTML = `
        <div class="parlor-drawer-backdrop" data-pregame-backdrop="1" aria-hidden="true"></div>
        <section
          class="spatial-tray spatial-tray--rulebook spatial-tray--playbill"
          role="dialog"
          aria-modal="true"
          aria-label="Rulebook"
          data-testid="parlor-folio"
          data-tray-kind="rules"
          data-world-id="${esc(canonicalWorld)}"
          style="${getPlaybillStyleAttr(inlineRulesGameId)}"
        >
          <div class="spatial-tray__grabber" aria-hidden="true"></div>
          <header class="spatial-tray__header">
            <div class="spatial-tray__title-wrap">
              <h2 class="spatial-tray__title">Rulebook</h2>
              <span class="spatial-tray__sub">Table Ready: ${esc(gameDef.title)}</span>
            </div>
            <div class="spatial-tray__header-actions">
              <button
                type="button"
                class="hairline-choice hairline-choice--action"
                data-pregame-return-setup="1"
                data-testid="rules-back-to-setup"
              >← Setup</button>
              <button
                type="button"
                class="spatial-tray__close"
                data-pregame-back="1"
                data-testid="close-folio-btn"
                aria-label="Close Rulebook"
              >${renderCloseSvg()}</button>
            </div>
          </header>
          <div class="spatial-tray__content">
            <div class="rulebook-shell">
              <div class="rulebook-game-grid" role="tablist" aria-label="Select a Game Rulebook" data-testid="rules-game-grid">
                ${GAMES_CATALOG.map((g) => {
                  const p = GAME_CREST_PALETTE[g.id];
                  const isShown = g.id === inlineRulesGameId;
                  return `
                    <button
                      type="button"
                      role="tab"
                      class="rulebook-game-tab ${isShown ? 'is-selected' : ''}"
                      data-inline-rules-game="${g.id}"
                      data-testid="rules-game-${g.id}"
                      aria-label="${esc(g.title)}"
                      aria-selected="${isShown ? 'true' : 'false'}"
                      style="--tab-enamel:${p.top};"
                    >
                      <span class="rulebook-game-tab__pip rulebook-game-tab__pip--${p.tone}" aria-hidden="true">${p.suit}</span>
                      <span class="rulebook-game-tab__label">
                        <span class="rulebook-tab-full">${esc(g.title)}</span>
                        <span class="rulebook-tab-short" aria-hidden="true">${esc(shortRulebookTabLabel(g.id))}</span>
                      </span>
                    </button>
                  `;
                }).join('')}
              </div>
              <div class="spatial-hairline-sheet spatial-hairline-sheet--rulebook" data-folio-body="1" data-testid="rulebook-body">
                <div class="rulebook-hero">
                  ${renderGameCoverThumb(inlineRulesGameId, 'sm')}
                  <div class="rulebook-hero__copy">
                    <div class="rulebook-hero__head-line">
                      <h3 class="rulebook-hero__title">${esc(shownGame.title)}</h3>
                      <span class="rulebook-hero__kicker">${esc(chapter.specs)}</span>
                    </div>
                    <p class="rulebook-hero__tagline">${esc(chapter.tagline)}</p>
                  </div>
                </div>
                ${renderRulebookDiagramHtml(inlineRulesGameId)}
                <div class="rulebook-sections">
                  ${chapter.sections
                    .map(
                      (sec) => `
                        <article class="rulebook-section">
                          <div class="rulebook-section__head">
                            <span class="rulebook-section__num" aria-hidden="true">${esc(sec.num)}</span>
                            <h4 class="rulebook-section__title">${esc(sec.heading)}</h4>
                          </div>
                          <p class="rulebook-section__body">${formatRuleInlineHtml(sec.body)}</p>
                          ${
                            sec.items && sec.items.length > 0
                              ? `<ul class="rulebook-section__list folio-rules-list">${sec.items
                                  .map((it) => `<li>${formatRuleInlineHtml(it)}</li>`)
                                  .join('')}</ul>`
                              : ''
                          }
                        </article>
                      `,
                    )
                    .join('')}
                </div>
              </div>
            </div>
            <div class="spatial-tray__scroll-fade" aria-hidden="true"><span class="spatial-tray__scroll-fade-chev">▾</span></div>
          </div>
        </section>
      `;

      modalRoot.querySelector('[data-pregame-return-setup]')?.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('tray_open');
        showingInlineRules = false;
        render();
      });
      modalRoot.querySelectorAll<HTMLButtonElement>('[data-inline-rules-game]').forEach((b) => {
        b.addEventListener('click', () => {
          void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
          inlineRulesGameId = b.dataset.inlineRulesGame as GameId;
          render();
          const body = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
          if (body) body.scrollTop = 0;
        });
      });
      modalRoot.querySelector<HTMLElement>('.rulebook-game-tab.is-selected')?.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
      });
      modalRoot.querySelectorAll('[data-pregame-back], [data-pregame-backdrop]').forEach((btn) => {
        btn.addEventListener('click', () => {
          void ctx.audioEngine.playMenuUiFoley?.('tray_close');
          close();
        });
      });
      wireTraySwipeDismiss(modalRoot, () => {
        void ctx.audioEngine.playMenuUiFoley?.('tray_close');
        close();
      });
      const trayContentEl = modalRoot.querySelector<HTMLElement>('.spatial-tray__content');
      const scrollYEl = modalRoot.querySelector<HTMLElement>('[data-folio-body]');
      if (trayContentEl && scrollYEl) {
        const syncCue = () => {
          trayContentEl.dataset.moreBelow =
            scrollYEl.scrollHeight - scrollYEl.clientHeight - scrollYEl.scrollTop > 10 ? '1' : '0';
        };
        syncCue();
        scrollYEl.addEventListener('scroll', syncCue, { passive: true });
      }
      return;
    }

    const row1Html =
      gameDef.supportedPlayerCounts.length > 1
        ? `
          <div class="hairline-row" data-launch-row="1">
            <span class="hairline-row__label">${cfg.gameId === 'blackjack' ? 'Seats' : 'Players'}</span>
            <div class="hairline-choices">
              ${gameDef.supportedPlayerCounts
                .map(
                  (pc) =>
                    `<button type="button" class="hairline-choice ${cfg.playerCount === pc ? 'is-selected' : ''}" data-pregame-seats="${pc}" data-testid="pregame-seats-${pc}">${cfg.gameId === 'blackjack' && pc === 1 ? 'Solo' : `${pc}P`}</button>`,
                )
                .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
            </div>
          </div>
        `
        : cfg.gameId !== 'classic_war'
          ? `
            <div class="hairline-row" data-launch-row="1">
              <span class="hairline-row__label">Match</span>
              <div class="hairline-choices">
                ${(
                  [
                    ['quick', 'Quick'],
                    ['standard', 'Standard'],
                    ['grand', 'Grand'],
                  ] as const
                )
                  .map(
                    ([tm, lbl]) =>
                      `<button type="button" class="hairline-choice ${cfg.targetMode === tm ? 'is-selected' : ''}" data-pregame-target="${tm}" data-testid="pregame-target-${tm}">${lbl}</button>`,
                  )
                  .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
              </div>
            </div>
          `
          : '';

    const aiRowHtml = showAiDifficulty
      ? `
          <div class="hairline-row" data-launch-row="3">
            <span class="hairline-row__label">AI</span>
            <div class="hairline-choices">
              ${(
                [
                  ['relaxed', 'Relaxed'],
                  ['club', 'Club'],
                  ['master', 'Master'],
                ] as Array<[DifficultyTier, string]>
              )
                .map(
                  ([d, lbl]) =>
                    `<button
                      type="button"
                      class="hairline-choice ${cfg.difficulty === d ? 'is-selected' : ''}"
                      data-pregame-diff="${d}"
                      data-testid="pregame-diff-${d}"
                    >${esc(lbl)}</button>`,
                )
                .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
            </div>
          </div>
        `
      : `
          <div class="hairline-row hairline-row--meta-note" data-launch-row="3">
            <span class="hairline-row__label">Deal</span>
            <span class="launch-pure-rng-badge" data-testid="pregame-war-rng-note">Pure Face-Down Shuffle · Equal Odds</span>
          </div>
        `;

    const isSoloBlackjack = cfg.gameId === 'blackjack' && cfg.playerCount === 1;
    const activeDealerMascotId: MascotId =
      (pregameHouseRules.blackjackDealerMascotId as MascotId | undefined) ?? 'bramwell';
    const setupSeatsSectionHtml = isSoloBlackjack
      ? `
        <div class="setup-unified-block" data-testid="setup-dealer-section">
          <div class="setup-section-head">
            <span class="setup-section-head__title">House Dealer</span>
            <span class="setup-section-head__meta">${esc(getMascotDef(activeDealerMascotId).name)}</span>
          </div>
          <div class="setup-cast-strip" data-tray-scroll-x="1" data-testid="setup-cast-strip">
            ${MASCOTS_CATALOG.map((m) => {
              const isSel = m.id === activeDealerMascotId;
              const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
              const cameoImg = resolveOfflineSafeImgSrc(
                withAssetVersion(resolvePublicAssetUrl(m.artPath)),
                cameoFallback,
              );
              return `
                <button
                  type="button"
                  class="setup-cast-chip ${isSel ? 'is-selected' : ''}"
                  data-setup-dealer="${m.id}"
                  data-testid="setup-dealer-${m.id}"
                  aria-pressed="${isSel ? 'true' : 'false'}"
                >
                  <span class="setup-cast-chip__img-wrap">
                    <img class="setup-cast-chip__img" src="${esc(cameoImg.src)}" data-fallback-src="${esc(cameoFallback)}" loading="eager" decoding="sync" alt="${esc(m.name)}" />
                    ${isSel ? '<span class="setup-cast-chip__badge">Dealer</span>' : ''}
                  </span>
                  <span class="setup-cast-chip__name">${esc(m.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `
      : `
        <div class="setup-unified-block" data-testid="setup-rivals-section">
          <div class="setup-section-head">
            <span class="setup-section-head__title">Table Seats <span class="setup-section-head__count">${setupSeatSlots.filter((s) => s !== null).length}/${neededSeats}</span></span>
            <button type="button" class="setup-randomize-btn" data-setup-randomize="1" data-testid="setup-randomize-seats">↻ Randomize</button>
          </div>
          ${renderSeatSlotsBarHtml(setupSeatSlots, setupFocusedSlotIdx, { compact: true, allowVacate: cfg.gameId !== 'hearts' })}
          <div class="setup-cast-strip" data-tray-scroll-x="1" data-testid="setup-cast-strip" aria-label="Tap animal to assign or swap">
            ${MASCOTS_CATALOG.map((m) => {
              const seatIdx = setupSeatSlots.indexOf(m.id);
              const isSeated = seatIdx >= 0;
              const canVacateSetupSeat = cfg.gameId !== 'hearts';
              const cameoFallback = getMascotCameoFallbackDataUri(m.name, m.accentColor);
              const cameoImg = resolveOfflineSafeImgSrc(
                withAssetVersion(resolvePublicAssetUrl(m.artPath)),
                cameoFallback,
              );
              return `
                <button
                  type="button"
                  class="setup-cast-chip ${isSeated ? 'is-selected' : ''}"
                  data-setup-pick-rival="${m.id}"
                  data-testid="setup-rival-${m.id}"
                  aria-pressed="${isSeated ? 'true' : 'false'}"
                  aria-label="${esc(m.name)}${isSeated ? ` (Seat ${seatIdx + 1}${canVacateSetupSeat ? ' — tap to deselect' : ' — tap to focus'})` : ` (tap to place in Seat ${setupFocusedSlotIdx + 1})`}"
                >
                  <span class="setup-cast-chip__img-wrap">
                    <img class="setup-cast-chip__img" src="${esc(cameoImg.src)}" data-fallback-src="${esc(cameoFallback)}" loading="eager" decoding="sync" alt="${esc(m.name)}" />
                    ${isSeated ? `<span class="setup-cast-chip__badge">S${seatIdx + 1}${canVacateSetupSeat ? ' ×' : ''}</span>` : ''}
                  </span>
                  <span class="setup-cast-chip__name">${esc(m.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;

    const setupVenuesStripHtml = `
      <div class="setup-unified-block" data-testid="setup-venues-section">
        <div class="setup-section-head">
          <span class="setup-section-head__title">Location</span>
          <span class="setup-section-head__meta">${esc(worldShort)}</span>
        </div>
        <div class="setup-venue-strip" data-tray-scroll-x="1" data-testid="setup-venue-strip">
          ${WORLDS_CATALOG.map((w) => {
            const isSel = w.id === canonicalWorld;
            const thumbFallback = getVenueThumbFallbackDataUri(w.name, w.feltHex);
            const thumbImg = resolveOfflineSafeImgSrc(
              withAssetVersion(resolvePublicAssetUrl(w.backdropPath)),
              thumbFallback,
            );
            return `
              <button
                type="button"
                class="setup-venue-chip ${isSel ? 'is-selected' : ''}"
                data-setup-world="${w.id}"
                data-testid="setup-world-${w.id}"
                aria-pressed="${isSel ? 'true' : 'false'}"
              >
                <span class="setup-venue-chip__frame">
                  <img class="setup-venue-chip__img" src="${esc(thumbImg.src)}" data-fallback-src="${esc(thumbFallback)}" loading="eager" decoding="sync" alt="${esc(w.name)}" />
                  ${isSel ? '<span class="setup-venue-chip__check" aria-hidden="true">✓</span>' : ''}
                </span>
                <span class="setup-venue-chip__name">${esc(shortSetupVenueChipLabel(w.name))}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const setupDecksStripHtml = `
      <div class="setup-unified-block" data-testid="setup-decks-section">
        <div class="setup-section-head">
          <span class="setup-section-head__title">Card Deck</span>
          <span class="setup-section-head__meta">${esc(shortDeckRailTitle(DECKS_CATALOG.find((d) => d.id === canonicalDeck)?.name ?? "Vegas '74"))}</span>
        </div>
        <div class="setup-deck-strip" data-tray-scroll-x="1" data-testid="setup-deck-strip">
          ${DECKS_CATALOG.filter((d) => !d.isCustomPhoto).map((d) => {
            const isSel = d.id === canonicalDeck;
            const queenRaw = withAssetVersion(resolvePublicAssetUrl(
              d.plateDir ? `${d.plateDir}/queen_thumb.webp` : './art/decks_v3/vegas_jumbo_1974/queen_thumb.webp',
            ));
            const backRaw = withAssetVersion(resolvePublicAssetUrl(
              d.artPath ?? (d.plateDir ? `${d.plateDir}/back.webp` : './art/decks_v3/vegas_jumbo_1974/back.webp'),
            ));
            const faceFallback = getDeckFaceFallbackDataUri(d.primaryColor, d.trimColor);
            const backFallback = getDeckThumbFallbackDataUri(d.primaryColor, d.trimColor, 'back');
            const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            const queenSrc = isOfflineNow ? resolveOfflineSafeImgSrc(queenRaw, faceFallback).src : queenRaw;
            const backSrc = isOfflineNow ? resolveOfflineSafeImgSrc(backRaw, backFallback).src : backRaw;
            return `
              <button
                type="button"
                class="setup-deck-chip ${isSel ? 'is-selected' : ''}"
                data-setup-deck="${d.id}"
                data-testid="setup-deck-${d.id}"
                aria-pressed="${isSel ? 'true' : 'false'}"
              >
                <span class="setup-deck-chip__fan" aria-hidden="true">
                  <img class="setup-deck-chip__back" src="${esc(backSrc)}" data-fallback-src="${esc(backFallback)}" style="background:url('${esc(backFallback)}') center/cover no-repeat;" loading="eager" decoding="async" alt="" />
                  <img class="setup-deck-chip__face" src="${esc(queenSrc)}" data-fallback-src="${esc(faceFallback)}" style="background:url('${esc(faceFallback)}') center/cover no-repeat;" loading="eager" decoding="async" alt="" />
                  ${isSel ? '<span class="setup-deck-chip__check">✓</span>' : ''}
                </span>
                <span class="setup-deck-chip__name">${esc(shortSetupDeckChipLabel(d.name))}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;

    modalRoot.innerHTML = `
      <div class="parlor-drawer-backdrop" data-pregame-backdrop="1" aria-hidden="true"></div>
      <section
        class="spatial-tray spatial-tray--launch spatial-tray--playbill spatial-tray--unified-setup"
        role="dialog"
        aria-modal="true"
        aria-label="${esc(gameDef.title)} Match Setup"
        data-testid="pregame-setup-modal"
        data-world-id="${esc(canonicalWorld)}"
        style="${getPlaybillStyleAttr(cfg.gameId)}"
      >
        <div class="spatial-tray__grabber" aria-hidden="true"></div>
        <header class="spatial-tray__header">
          <div class="spatial-tray__title-wrap spatial-tray__title-wrap--playbill">
            ${renderGameCoverThumb(cfg.gameId, 'sm')}
            <div class="spatial-tray__title-col">
              <h2 class="spatial-tray__title">${esc(gameDef.title)}</h2>
              <span class="spatial-tray__sub">${esc(worldShort)} · ${esc(
                cfg.gameId === 'blackjack'
                  ? (() => {
                      const dId =
                        pregameHouseRules.blackjackDealerMascotId ??
                        (cfg.opponents.includes('bramwell')
                          ? MASCOTS_CATALOG.find((m) => !cfg.opponents.includes(m.id))?.id ?? 'bramwell'
                          : 'bramwell');
                      const dName = MASCOTS_CATALOG.find((m) => m.id === dId)?.name.split(/\s+/)[0] ?? 'House';
                      return `${cfg.playerCount === 1 ? 'Solo' : `${cfg.playerCount}P`} · Dealer: ${dName}`;
                    })()
                  : cfg.gameId === 'poker_holdem'
                    ? (() => {
                        const blindTier =
                          activeVariant.id === 'turbo_blinds'
                            ? '$15/$30 Turbo'
                            : canonicalWorld === 'park_bench' || canonicalWorld === 'kitchen_morning'
                              ? '$5/$10'
                              : canonicalWorld === 'velvet_club'
                                ? '$100/$200'
                                : '$25/$50';
                        if (cfg.playerCount <= 2) {
                          return `2P vs. ${leadRival} · ${blindTier}`;
                        }
                        return `${cfg.playerCount}P · ${blindTier}${pregameHouseRules.pokerAntes ? ' + Ante' : ''}`;
                      })()
                    : leadRival,
              )}</span>
            </div>
          </div>
          <div class="spatial-tray__header-actions">
            <button
              type="button"
              class="hairline-choice hairline-choice--action setup-quickstart-pin"
              data-pregame-quickstart="1"
              data-testid="pregame-quickstart-btn"
              aria-label="How to Play ${esc(gameDef.title)} in 15 Seconds"
              title="How to Play in 15 Seconds"
            >? 15s</button>
            <button
              type="button"
              class="hairline-choice hairline-choice--action"
              data-pregame-open-rules="1"
              data-testid="pregame-rules-btn"
              aria-label="${esc(gameDef.title)} Rules"
            >Rules ▸</button>
            <button
              type="button"
              class="spatial-tray__close"
              data-pregame-back="1"
              data-testid="pregame-back-btn"
              aria-label="Back to Start Screen"
            >${renderCloseSvg()}</button>
          </div>
        </header>

        <div class="spatial-hairline-sheet spatial-hairline-sheet--compact spatial-hairline-sheet--launch spatial-hairline-sheet--unified-setup" data-folio-body="1">
          <div class="launch-rows-col launch-rows-col--unified">
            ${(() => {
              const saveObj = ctx.getSave?.();
              const stakesSpec = describeUniversalTableStakes(cfg.gameId, canonicalWorld, 'standard', cfg.playerCount);
              const buyInPrev = previewStage14BuyIn(saveObj, cfg.gameId, canonicalWorld);
              const stakesBarHtml = `
                <div class="setup-table-stakes-bar ${buyInPrev.canAffordFromCash ? 'is-cash-covered' : 'is-marker-needed'}" data-testid="setup-table-stakes-bar" role="status">
                  <div class="setup-table-stakes-bar__main">
                    <span class="setup-table-stakes-bar__purse">${esc(stakesSpec.purseTitle)} · <strong>${esc(stakesSpec.hudStakesBadge)}</strong></span>
                    <span class="setup-table-stakes-bar__status" data-testid="setup-marker-indicator">${
                      buyInPrev.canAffordFromCash
                        ? `✓ Covered from ${esc(formatClubUsd(buyInPrev.currentCash))} Cash${buyInPrev.currentDebt > 0 ? ` · Bank Tab ${esc(formatClubUsd(buyInPrev.currentDebt))}` : ''}`
                        : `⚡ Auto-Draws ${esc(formatClubUsd(buyInPrev.projectedMarkerAmount))} Club Bank Marker`
                    }</span>
                  </div>
                </div>
              `;
              const seatedForBoss = cfg.gameId === 'blackjack'
                ? Array.from(new Set([...(setupSeatSlots.filter(Boolean) as MascotId[]), pregameHouseRules.blackjackDealerMascotId ?? 'bramwell']))
                : (setupSeatSlots.filter(Boolean) as MascotId[]);
              const activeBossHere = resolveActiveBossChallenge({ worldId: canonicalWorld, opponents: seatedForBoss.length > 0 ? seatedForBoss : cfg.opponents, save: saveObj });
              const nextBoss = getNextBossTourChallengeConfig(saveObj);
              if (activeBossHere) {
                const rmShort = activeBossHere.bossMatchInfo.roomLabel.replace(/\s+(?:Amateur|Regular|Circuit|Classic|Invitational|High-Roller)$/i, '');
                const bShort = activeBossHere.bossMatchInfo.bossName.split(/\s+/)[0] ?? activeBossHere.bossMatchInfo.bossName;
                return `${stakesBarHtml}<div class="boss-tour-launch-plaque is-armed" data-testid="setup-boss-tour-plaque" role="status"><span class="boss-tour-launch-plaque__copy"><span class="boss-tour-launch-plaque__kicker">♛ Boss Table Armed · Stop ${activeBossHere.activeBossChallenge.stopNumber}/6</span><span class="boss-tour-launch-plaque__title">${esc(rmShort)} Boss (${esc(bShort)}) · +$${activeBossHere.bossMatchInfo.crownBountyDollars.toLocaleString('en-US')} Crown Bounty</span></span><span class="boss-tour-launch-plaque__cta">♛ Boss Seated</span></div>`;
              }
              const nextRmShort = nextBoss.roomTitle.replace(/\s+(?:Amateur|Regular|Circuit|Classic|Invitational|High-Roller)$/i, '');
              const nextBShort = nextBoss.bossName.split(/\s+/)[0] ?? nextBoss.bossName;
              return `${stakesBarHtml}<button type="button" class="boss-tour-launch-plaque" data-setup-arm-boss="1" data-testid="setup-boss-tour-plaque"><span class="boss-tour-launch-plaque__copy"><span class="boss-tour-launch-plaque__kicker">♛ Next Tour Stop · Stop ${nextBoss.stopNumber}/6</span><span class="boss-tour-launch-plaque__title">${esc(nextRmShort)} Boss (${esc(nextBShort)}) · +$${nextBoss.crownBountyDollars.toLocaleString('en-US')} Crown</span></span><span class="boss-tour-launch-plaque__cta">Seat Boss ▸</span></button>`;
            })()}
            ${row1Html}
            ${setupSeatsSectionHtml}
            ${setupVenuesStripHtml}
            ${setupDecksStripHtml}

            <div class="hairline-row hairline-row--wrap" data-launch-row="2">
              <span class="hairline-row__label">Ruleset</span>
              <div class="hairline-choices">
                ${variants
                  .map(
                    (v) =>
                      `<button
                        type="button"
                        class="hairline-choice ${activeVariant.id === v.id ? 'is-selected' : ''}"
                        data-pregame-variant="${esc(v.id)}"
                        data-testid="pregame-variant-${esc(v.id)}"
                      >${esc(shortVariantLabel(v.label))}</button>`,
                  )
                  .join('<span class="hairline-switch__sep" aria-hidden="true">/</span>')}
              </div>
              <p class="launch-variant-hint" data-testid="launch-variant-hint">${esc(getShortVariantHint(cfg.gameId, activeVariant.id, pregameHouseRules))}</p>
              ${renderInlineHouseRulesHtml(cfg.gameId, pregameHouseRules, 'pregame', { variantId: activeVariant.id, hideBlackjackDealerRow: cfg.gameId === 'blackjack' })}
            </div>

            ${aiRowHtml}
          </div>
        </div>

        <div class="spatial-tray__deal-row spatial-tray__deal-row--sticky">
          <button
            type="button"
            class="spatial-primary-btn spatial-primary-btn--wide"
            data-pregame-deal="1"
            data-testid="pregame-deal-btn"
          >Deal ${esc(gameDef.title)} ▸</button>
        </div>
      </section>
    `;

    modalRoot.querySelector('[data-pregame-quickstart]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('tray_open');
      mountBeginnerQuickStartOverlay(cfg.gameId);
    });

    modalRoot.querySelector('[data-pregame-open-rules]')?.addEventListener('click', () => {
      void ctx.audioEngine.playMenuUiFoley?.('tray_open');
      inlineRulesGameId = cfg.gameId;
      showingInlineRules = true;
      render();
    });

    modalRoot.querySelectorAll('[data-pregame-back], [data-pregame-backdrop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('tray_close');
        close();
      });
    });
    wireTraySwipeDismiss(modalRoot, () => {
      void ctx.audioEngine.playMenuUiFoley?.('tray_close');
      close();
    });

    modalRoot.querySelector('[data-pregame-deal]')?.addEventListener('click', () => {
      const latestCfg = ctx.getConfig();
      const latestVariants = getVariantsForGame(latestCfg.gameId);
      const patch: Partial<ClubTableConfig> = {};
      if (!latestVariants.some((v) => v.id === latestCfg.variantId)) {
        patch.variantId = latestVariants[0].id;
      }
      if (setupSeatSlots.length > 0) {
        patch.opponents = materializeOpponentsFromSlots(setupSeatSlots, latestCfg.opponents, true);
      }
      if (Object.keys(patch).length > 0) {
        ctx.onUpdateConfig(patch);
      }
      void ctx.audioEngine.play('card_riffle');
      ctx.onDeal();
      modalRoot.classList.remove('is-open', 'is-drawer-mode', 'is-spatial-tray');
      modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') {
        document.body.classList.remove('has-modal-open');
      }
    });

    // [Stage 5 #2+#9] Wire Unified Match Setup Seat Slots (True Tap-to-Deselect), Randomize, Venue, & Deck Strips
    modalRoot.querySelectorAll<HTMLButtonElement>('[data-focus-seat]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.focusSeat);
        if (Number.isFinite(idx) && idx >= 0 && idx < setupSeatSlots.length) {
          setupFocusedSlotIdx = idx;
          void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
          render();
        }
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-clear-seat]').forEach((b) => {
      b.addEventListener('click', (evt) => {
        evt.stopPropagation();
        const idx = Number(b.dataset.clearSeat);
        if (Number.isFinite(idx) && idx >= 0 && idx < setupSeatSlots.length) {
          setupSeatSlots[idx] = null;
          setupFocusedSlotIdx = idx;
          ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(setupSeatSlots, cfg.opponents, false) });
          void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
          render();
        }
      });
    });

    modalRoot.querySelector('[data-setup-randomize]')?.addEventListener('click', () => {
      setupSeatSlots = pickRandomSeatSlots(neededSeats);
      setupFocusedSlotIdx = 0;
      ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(setupSeatSlots, cfg.opponents, true) });
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      render();
    });

    if (!didInitialSetupScroll) {
      didInitialSetupScroll = true;
      const centerSelectedInStrip = (stripSel: string) => {
        const strip = modalRoot.querySelector<HTMLElement>(stripSel);
        const sel = strip?.querySelector<HTMLElement>('.is-selected');
        if (strip && sel && strip.scrollWidth > strip.clientWidth + 4) {
          strip.scrollLeft = Math.max(0, Math.round(sel.offsetLeft - (strip.clientWidth - sel.clientWidth) * 0.5));
          savedSetupStripScroll[stripSel] = strip.scrollLeft;
        }
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          const setupSheet = modalRoot.querySelector<HTMLElement>('.spatial-hairline-sheet--unified-setup');
          if (setupSheet) setupSheet.scrollTop = 0;
          centerSelectedInStrip('[data-testid="setup-venue-strip"]');
          centerSelectedInStrip('[data-testid="setup-deck-strip"]');
        });
      }
    } else {
      for (const [sel, left] of Object.entries(savedSetupStripScroll)) {
        const strip = modalRoot.querySelector<HTMLElement>(sel);
        if (strip && left > 0) strip.scrollLeft = left;
      }
    }

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-setup-pick-rival]').forEach((b) => {
      b.addEventListener('click', () => {
        const pid = b.dataset.setupPickRival as MascotId;
        if (neededSeats <= 0) return;
        const existingIdx = setupSeatSlots.indexOf(pid);
        if (existingIdx >= 0) {
          if (cfg.gameId === 'hearts') {
            // Fixed-4P Hearts requires 3 rivals: tapping a seated rival focuses their slot for 1-tap swap!
            setupFocusedSlotIdx = existingIdx;
          } else {
            // TRUE TAP-TO-DESELECT: vacates that exact seat & focuses it!
            setupSeatSlots[existingIdx] = null;
            setupFocusedSlotIdx = existingIdx;
          }
        } else {
          const firstEmpty = setupSeatSlots.indexOf(null);
          const targetIdx =
            setupSeatSlots[setupFocusedSlotIdx] === null
              ? setupFocusedSlotIdx
              : firstEmpty >= 0
                ? firstEmpty
                : Math.max(0, Math.min(neededSeats - 1, setupFocusedSlotIdx));
          setupSeatSlots[targetIdx] = pid;
          const nextEmpty = setupSeatSlots.indexOf(null);
          setupFocusedSlotIdx = nextEmpty >= 0 ? nextEmpty : targetIdx;
        }
        ctx.onUpdateConfig({ opponents: materializeOpponentsFromSlots(setupSeatSlots, cfg.opponents, false) });
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-setup-dealer]').forEach((b) => {
      b.addEventListener('click', () => {
        const did = b.dataset.setupDealer as MascotId;
        const patch = { blackjackDealerMascotId: did } as Partial<HouseRulesOptions>;
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        if (ctx.onUpdateHouseRules) {
          ctx.onUpdateHouseRules(patch);
        } else {
          ctx.onUpdateConfig({ houseRules: { ...pregameHouseRules, ...patch } });
        }
        render();
      });
    });

    modalRoot.querySelector<HTMLButtonElement>('[data-setup-arm-boss]')?.addEventListener('click', () => {
      const nextBoss = getNextBossTourChallengeConfig(ctx.getSave?.());
      void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
      if (cfg.gameId === 'blackjack') {
        const bjPatch = { blackjackDealerMascotId: nextBoss.bossMascotId } as Partial<HouseRulesOptions>;
        if (ctx.onUpdateHouseRules) ctx.onUpdateHouseRules(bjPatch);
        ctx.onUpdateConfig({ worldId: nextBoss.worldId, houseRules: { ...pregameHouseRules, ...bjPatch } });
      } else {
        const nextSlots = [...setupSeatSlots];
        if (nextSlots.length > 0) {
          const existingIdx = nextSlots.indexOf(nextBoss.bossMascotId);
          if (existingIdx > 0) nextSlots[existingIdx] = nextSlots[0];
          nextSlots[0] = nextBoss.bossMascotId;
          setupSeatSlots = nextSlots;
        }
        const nextOpps = materializeOpponentsFromSlots(setupSeatSlots, [nextBoss.bossMascotId, ...cfg.opponents], true);
        ctx.onUpdateConfig({ worldId: nextBoss.worldId, opponents: nextOpps });
      }
      render();
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-setup-world]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ worldId: b.dataset.setupWorld as WorldId });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-setup-deck]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ deckId: b.dataset.setupDeck as DeckId });
        render();
      });
    });

    hydrateOfflineSafeImages(modalRoot);

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-variant]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ variantId: b.dataset.pregameVariant! });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-house-rule-key]').forEach((b) => {
      b.addEventListener('click', () => {
        const hrPatch = parseHouseRulePatch(b.dataset.houseRuleKey, b.dataset.houseRuleVal);
        if (!hrPatch) return;
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        const merged = { ...pregameHouseRules, ...hrPatch };
        if (ctx.onUpdateHouseRules) {
          ctx.onUpdateHouseRules(hrPatch);
        } else {
          ctx.onUpdateConfig({ houseRules: merged });
        }
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-seats]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        const pc = Number(b.dataset.pregameSeats) as ClubTableConfig['playerCount'];
        const nextNeeded = cfg.gameId === 'blackjack' ? Math.max(0, pc - 1) : Math.max(1, pc - 1);
        setupSeatSlots = resizeSeatSlots(setupSeatSlots, cfg.opponents, nextNeeded);
        setupFocusedSlotIdx = Math.min(setupFocusedSlotIdx, Math.max(0, nextNeeded - 1));
        ctx.onUpdateConfig({
          playerCount: pc,
          opponents: materializeOpponentsFromSlots(setupSeatSlots, cfg.opponents, false),
        });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-diff]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ difficulty: b.dataset.pregameDiff as DifficultyTier });
        render();
      });
    });

    modalRoot.querySelectorAll<HTMLButtonElement>('[data-pregame-target]').forEach((b) => {
      b.addEventListener('click', () => {
        void ctx.audioEngine.playMenuUiFoley?.('toggle_snap');
        ctx.onUpdateConfig({ targetMode: b.dataset.pregameTarget as ClubTableConfig['targetMode'] });
        render();
      });
    });
  };

  render();
}

/**
 * 6. Home Mid-Hand Wipe Protection Prompt — clean frameless matte-espresso hairline sheet.
 */
export function renderHomeConfirmModal(
  modalRoot: HTMLElement,
  ctx: {
    gameTitle: string;
    onKeepPlaying: () => void;
    onLeaveToLobby: () => void;
  },
): void {
  const closeModal = () => {
    modalRoot.classList.remove('is-open', 'is-spatial-tray', 'is-drawer-mode');
    modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open');
    }
  };

  modalRoot.classList.remove('is-drawer-mode', 'is-spatial-tray');
  modalRoot.classList.add('is-open');
  if (typeof document !== 'undefined') {
    document.body.classList.add('has-modal-open');
  }
  modalRoot.innerHTML = `
    <div
      class="parlor-confirm-card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="home-confirm-title"
      data-testid="home-confirm-modal"
    >
      ${renderSuitCrownEyebrow('THE CLASSICS')}
      <h2 id="home-confirm-title" class="parlor-confirm-card__title">Leave ${esc(ctx.gameTitle)}?</h2>
      <p class="parlor-confirm-card__copy">Your hand stays paused so you can resume right from the Lobby.</p>
      <div class="parlor-confirm-card__actions">
        <button
          type="button"
          class="spatial-primary-btn"
          data-testid="home-confirm-keep"
        >Keep Playing</button>
        <button
          type="button"
          class="hairline-choice parlor-confirm-card__leave"
          data-testid="home-confirm-leave"
        >Leave to Lobby</button>
      </div>
    </div>
  `;

  modalRoot.querySelector('[data-testid="home-confirm-keep"]')?.addEventListener('click', () => {
    closeModal();
    ctx.onKeepPlaying();
  });
  modalRoot.querySelector('[data-testid="home-confirm-leave"]')?.addEventListener('click', () => {
    closeModal();
    ctx.onLeaveToLobby();
  });
}
