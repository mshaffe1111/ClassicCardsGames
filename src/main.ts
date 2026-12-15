import './styles/tokens.css';
import './styles/app.css';
import './presentation/broadcast.css';

import {
  createAudioEngine,
  type AnimalVocalMood,
  type AudioEngine,
  type BroadcastMicroFoleyId,
  type SeatCompass,
} from './audio';
import {
  DECKS_CATALOG,
  WORLDS_CATALOG,
  getDeckDef,
  getGameDef,
  getRankShortLabel,
  getSuitSymbol,
} from './core/catalog';
import type {
  CameraMode,
  Card,
  DeckId,
  GameId,
  MascotId,
  PokerTableDebugState,
  Suit,
  TableLayoutMode,
  WorldId,
} from './core/types';
import type {
  ClubTableConfig,
  CompletedTrickHold,
  DirectorGameplayBeat,
  HumanQuickReactionId,
  PartnerDecisionPosture,
  SelectedCardPreview,
  StructuredCoachHint,
  TableSceneVisualState,
} from './games/adapter';
import {
  EDGE_SWIPE_SAFE_INSET_PX,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  WAR_PEEL_COMMIT_THRESHOLD,
  type BystanderReactionExpr,
  type HumanTimingDecisionSpec,
} from './games/BroadcastTelemetryContract';
import {
  MultiGameController,
  resolveSeatCompass,
  type StepExecutionResult,
} from './games/MultiGameController';
import {
  createBroadcastChrome,
  createBroadcastDirector,
  type BanterPriority,
  type BroadcastChrome,
  type BroadcastDirector,
  type BroadcastGameBugState,
  type BroadcastOrientation,
  type BroadcastShowdownGinBreakdown,
  type BroadcastShowdownRevealedHand,
  type BroadcastShowdownStanding,
  type BroadcastShowdownState,
  type TableCamSnapshot,
  type XRayBluffConfession,
  type XRayReplayStep,
  type XRayTurningPoint,
} from './presentation';
import { registerPwaServiceWorker } from './pwa/updater';
import type {
  HandCardScreenBound,
  TableStackScreenBound,
} from './scene/cards/CardInstancedPool';
import type {
  DirectorExpressionKey,
  LobbySpatialTargetKind,
} from './scene/DirectorVisualContract';
import {
  createTableStage,
  type DirectorGameplayBeatType,
  type TableStage,
} from './scene/index';
import type { LobbyUtilityId } from './scene/lobby/DiegeticLobbyStage';
import type {
  CameraFocusState,
  KeyboardFocusCue,
  StagedHandCardSelection,
} from './scene/TableStage';
import type { DiegeticControlHit } from './scene/tables/TableRegistry';
import { loadCustomPhoto } from './storage/photoStore';
import {
  SAVE_STORAGE_KEY,
  clearResumableMatchMeta,
  getBanterFrequency,
  getCameraIntensity,
  getFourColorSuitMode,
  getGamePaceMultiplier,
  getHandedness,
  getHighlightLegalMoves,
  getHouseRules,
  getManualTableReplies,
  getOddsMode,
  getPacePreset,
  getPreferredSortMode,
  getVenueColdOpensEnabled,
  getVoiceFoleyEnabled,
  loadResumableMatchMeta,
  loadSaveState,
  recordHandCompletion,
  recordUniversalMatchCompletion,
  saveResumableMatchMeta,
  scaleMsByGamePace,
  updateGameplayOptions,
  updateHouseRules,
  updateSaveAudio,
  updateSaveProfile,
  type ExtendedSaveState,
  type GameplayOptions,
  type HouseRulesOptions,
} from './storage/saveStore';
import {
  getVariantsForGame,
  renderParlorFolioModal,
  renderParlorTableChrome,
  renderPregameSetupModal,
  renderStartScreenHub,
  type FolioTabId,
  type ParlorTableChromeState,
  type PostHandLedgerHandle,
  type TableConsolePopoverId,
} from './ui';
import { renderHomeConfirmModal } from './ui/ParlorFolios';
import { syncLiveCameraProjectionChrome } from './ui/ParlorTableChrome';

type TableStageCycle2Ext = TableStage & {
  setHandVisible?: (visible: boolean) => void;
  setXRayTableSnapshot?: (snapshot: unknown) => void;
  setFourColorSuits?: (enabled: boolean) => void;
};

type ClubTableConfigWithHouseRules = ClubTableConfig & {
  houseRules?: Partial<HouseRulesOptions>;
};

const HIDDEN_INFO_NO_UNDO_GAMES = new Set<GameId>([
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
]);

type AppMode = 'lobby' | 'table';

const TABLE_PREFS_STORAGE_KEY = 'the_classics_table_prefs_v1';

interface SavedTablePrefs {
  worldId?: WorldId;
  deckId?: DeckId;
  opponents?: MascotId[];
  hasExplicitSortPref?: boolean;
  explicitAutoPond?: boolean;
}

function loadSavedTablePrefs(): SavedTablePrefs {
  try {
    const raw = globalThis.localStorage?.getItem(TABLE_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedTablePrefs;
    const validWorld = WORLDS_CATALOG.some((w) => w.id === parsed.worldId)
      ? parsed.worldId
      : undefined;
    const validDeck = DECKS_CATALOG.some((d) => d.id === parsed.deckId)
      ? parsed.deckId
      : undefined;
    return {
      worldId: validWorld,
      deckId: validDeck,
      opponents: Array.isArray(parsed.opponents) ? parsed.opponents : undefined,
      hasExplicitSortPref: Boolean(parsed.hasExplicitSortPref),
      explicitAutoPond:
        typeof parsed.explicitAutoPond === 'boolean' ? parsed.explicitAutoPond : undefined,
    };
  } catch {
    return {};
  }
}

function saveTablePrefs(prefs: SavedTablePrefs): void {
  try {
    globalThis.localStorage?.setItem(TABLE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-mode storage quota failures
  }
}

declare global {
  interface Window {
    __CLASSICS_APP__?: {
      startGame: (gameId: GameId, patch?: Partial<ClubTableConfig>) => Promise<void>;
      setWorldAndDeck: (worldId: WorldId, deckId: DeckId) => Promise<void>;
      returnToLobby: () => void;
      getVisualState: () => ReturnType<MultiGameController['getVisualState']> | null;
      openFolio: (tab: FolioTabId) => void;
      getProjectedTargets: () => Array<{ kind: string; id: string; x: number; y: number }>;
      getHandCardScreenBounds: () => HandCardScreenBound[];
      getTableStackScreenBounds: () => TableStackScreenBound[];
      getSceneVisibilitySnapshot: () => {
        seatBackCenter: boolean;
        seatBackLeft: boolean;
        seatBackRight: boolean;
        passEnvelopeVisible: boolean;
      };
      getBackdropState: () => { url: string; isFallback: boolean };
      getDecodedAudioBytes: () => number;
      getPartnerLineup: () => MascotId[];
      openPostHandPreview: (forceCompleted?: boolean) => void;
      reorderHandCard: (cardId: string, toIndex: number) => string[] | null;
      selectHandCard: (cardIdOrClickKey: string | null) => SelectedCardPreview | null;
      previewCardAction: (cardIdOrClickKey: string) => SelectedCardPreview | null;
      commitSelectedCard: () => Promise<void>;
      cycleHandSort: () => void;
      hastenCpuBeat: () => void;
      setCameraMode: (mode: CameraMode) => void;
      setTableLayoutMode: (mode: TableLayoutMode) => void;
      getTableLayoutMode: () => TableLayoutMode;
      getPokerTableDebugState: () => PokerTableDebugState;
      setCameraOrbitAndZoom: (yawRad: number, pitchRad: number, zoomFactor?: number) => void;
      resetCameraOrbitAndZoom: () => void;
      getCameraFocusState: () => CameraFocusState;
      focusSeat: (compass: SeatCompass | null) => void;
      setPartnerDebugExpression: (
        playerIdOrIndex: string | number,
        opts: {
          blink?: number | null;
          gaze?: [number, number] | null;
          posture?: PartnerDecisionPosture;
        },
      ) => void;
      triggerSlowPlayNeedle?: () => boolean;
    };
  }
}

const FALLBACK_LINEUP: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'pip',
  'mochi',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
];

function normalizePartnerLineup(
  incoming: readonly MascotId[],
  previous: readonly MascotId[] = [],
): [MascotId, MascotId, MascotId] {
  const out: MascotId[] = [];
  for (const m of [...incoming, ...previous, ...FALLBACK_LINEUP]) {
    if (!out.includes(m)) out.push(m);
    if (out.length === 3) break;
  }
  return out as [MascotId, MascotId, MascotId];
}

function estimateDealCascadeCount(gameId: GameId): number {
  switch (gameId) {
    case 'hearts':
      return 13;
    case 'gin_rummy':
      return 10;
    case 'old_maid':
      return 12;
    case 'crazy_eights':
      return 7;
    case 'classic_war':
      return 6;
    case 'go_fish':
    default:
      return 7;
  }
}

function mapBystanderExprToDirector(expr: BystanderReactionExpr): DirectorExpressionKey {
  switch (expr) {
    case 'smug_win':
      return 'smug_win';
    case 'shock_jolt':
      return 'shock_jolt';
    case 'busted_groan':
      return 'busted_groan';
    case 'suspicious_squint':
      return 'gaze_table';
    case 'ear_perk':
    case 'shell_retract':
    case 'glint':
    default:
      return 'tell_signature';
  }
}

function mapSpeechToneToVocalMood(
  tone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration',
): AnimalVocalMood {
  switch (tone) {
    case 'celebration':
      return 'cheer';
    case 'positive':
      return 'smug';
    case 'warning':
      return 'shock';
    case 'hook':
      return 'sly';
    default:
      return 'curious';
  }
}

function mapSpeechToneToBanterTone(
  tone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration',
): 'neutral' | 'positive' | 'warning' {
  if (tone === 'warning') return 'warning';
  if (tone === 'positive' || tone === 'celebration' || tone === 'hook') return 'positive';
  return 'neutral';
}

function pickTankFoleyForMascot(mascotId?: MascotId): BroadcastMicroFoleyId {
  switch (mascotId) {
    case 'barnaby':
    case 'rocco':
      return 'hoof_tap';
    case 'clover':
    case 'pip':
      return 'tail_thump';
    case 'vesper':
    case 'aldous':
    case 'mochi':
      return 'chip_riffle';
    default:
      return 'chair_creak';
  }
}

function formatShortCardChip(card: Card): string {
  return `${getRankShortLabel(card.rank)}${getSuitSymbol(card.suit)}`;
}

function detectViewportBroadcastOrientation(): {
  orientation: BroadcastOrientation;
  width: number;
  height: number;
  isMobileViewport: boolean;
} {
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const height = typeof window !== 'undefined' ? window.innerHeight : 800;
  const orientation: BroadcastOrientation = width > height && height <= 540 ? 'landscape' : 'portrait';
  const isMobileViewport = width <= 860 || height <= 540;
  return { orientation, width, height, isMobileViewport };
}

export interface ResolvedDirectorBeatDispatch {
  beatPayload: {
    type: DirectorGameplayBeatType;
    actorSeatOrId?: string;
    targetSeatOrId?: string;
    mascotId?: MascotId;
    intensity: number;
    isQueenCard?: boolean;
    allowCameraCue: boolean;
  };
  postExpressions: Array<{
    target: string;
    expr: 'shock_jolt' | 'smug_win' | 'busted_groan';
    ms: number;
  }>;
  postActions: Array<{
    target: string;
    action: 'toss_play';
    ms: number;
  }>;
}

export function resolveDirectorBeatDispatchPlan(
  beat: DirectorGameplayBeat,
  visualRivals: readonly { playerId: string }[],
): ResolvedDirectorBeatDispatch | null {
  let mappedType: DirectorGameplayBeatType | null = null;
  switch (beat.kind) {
    case 'hand_deal_shuffle':
    case 'rival_draw':
    case 'rival_play':
    case 'old_maid_hover_tell':
    case 'big_score_or_book':
    case 'caught_old_maid':
    case 'hearts_queen_drop':
    case 'gin_knock':
    case 'undercut':
    case 'shoot_the_moon':
    case 'hand_showdown_start':
    case 'match_win':
    case 'match_bust':
      mappedType = beat.kind;
      break;
    case 'old_maid_hover_tension':
      mappedType = 'old_maid_hover_tell';
      break;
    case 'war_tie_clash':
    case 'war_tie_buildup':
    case 'war_spoils_reveal':
    case 'go_fish_wish':
    case 'gofish_hook_armed':
    case 'gofish_caught_on_line':
    case 'hearts_moon_watch':
    case 'hearts_queen_danger':
    case 'match_point_tension':
    case 'lead_change':
    case 'poker_all_in_runout':
    case 'poker_river_sweat':
    case 'poker_bluff_caught':
    case 'blackjack_natural_21':
    case 'blackjack_split_spotlight':
    case 'blackjack_double_down_flip':
      mappedType = 'big_score_or_book';
      break;
    case 'gin_knock_reveal_buildup':
    case 'gin_layoff_cascade':
      mappedType = 'hand_showdown_start';
      break;
    case 'go_fish_refill':
      mappedType = beat.actorId && beat.actorId !== 'human' ? 'rival_draw' : null;
      break;
    case 'crazy_eights_recycle':
      mappedType = 'hand_deal_shuffle';
      break;
    case 'crazy_draw_chain':
    case 'crazy_eights_one_card_alert':
    case 'poker_hero_tank':
    case 'blackjack_dealer_peek_suspense':
      mappedType =
        beat.actorId && beat.actorId !== 'human' ? 'rival_play' : 'big_score_or_book';
      break;
  }
  if (!mappedType) return null;

  const numericIntensity =
    beat.intensity === 'subtle' ? 0.55 : beat.intensity === 'dramatic' ? 1.2 : 0.85;
  const rivalActorId =
    beat.actorId && beat.actorId !== 'human'
      ? beat.actorId
      : beat.actorCompass && beat.actorCompass !== 'south'
        ? beat.actorCompass
        : undefined;
  const rivalTargetId =
    beat.targetId && beat.targetId !== 'human'
      ? beat.targetId
      : beat.targetCompass && beat.targetCompass !== 'south'
        ? beat.targetCompass
        : undefined;

  // Resolve human-actor & multi-rival beats cleanly so LivingPartnerRig never skips valid rival reactions
  // or triggers inverted expressions (e.g. a dumper or CPU Moon shooter playing 'shock_jolt').
  let actorSeatOrId: string | undefined = rivalActorId ?? beat.actorCompass;
  let targetSeatOrId: string | undefined = rivalTargetId;
  const postExpressions: ResolvedDirectorBeatDispatch['postExpressions'] = [];
  const postActions: ResolvedDirectorBeatDispatch['postActions'] = [];

  if (mappedType === 'hand_deal_shuffle') {
    actorSeatOrId = undefined;
  } else if (mappedType === 'shoot_the_moon') {
    const rivalVictims = visualRivals.filter((r) => r.playerId !== beat.actorId);
    actorSeatOrId = rivalVictims[0]?.playerId;
    targetSeatOrId = rivalVictims[0]?.playerId;
    for (const rv of rivalVictims) {
      postExpressions.push({ target: rv.playerId, expr: 'shock_jolt', ms: 2200 });
    }
    if (rivalActorId) {
      postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 2200 });
    }
  } else if (mappedType === 'hearts_queen_drop') {
    if (rivalTargetId) {
      actorSeatOrId = rivalTargetId;
      targetSeatOrId = rivalTargetId;
      if (rivalActorId && rivalActorId !== rivalTargetId) {
        postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 1500 });
        postActions.push({ target: rivalActorId, action: 'toss_play', ms: 420 });
      }
    } else if (rivalActorId) {
      actorSeatOrId = rivalActorId;
      postExpressions.push({ target: rivalActorId, expr: 'smug_win', ms: 1600 });
    } else {
      actorSeatOrId = 'south';
      if (visualRivals.length > 0) {
        for (const rv of visualRivals) {
          postExpressions.push({ target: rv.playerId, expr: 'shock_jolt', ms: 1600 });
        }
      } else {
        postExpressions.push({ target: beat.mascotId ?? 'north', expr: 'shock_jolt', ms: 1600 });
      }
    }
  } else if (mappedType === 'undercut' && beat.targetId === 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: rivalActorId ?? beat.mascotId ?? 'north', expr: 'smug_win', ms: 1700 });
  } else if (mappedType === 'match_win' && beat.actorId === 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: beat.mascotId ?? 'north', expr: 'busted_groan', ms: 2400 });
  } else if (mappedType === 'match_bust' && beat.actorId && beat.actorId !== 'human') {
    actorSeatOrId = 'south';
    postExpressions.push({ target: rivalActorId ?? beat.mascotId ?? 'north', expr: 'smug_win', ms: 2400 });
  }

  return {
    beatPayload: {
      type: mappedType,
      actorSeatOrId,
      targetSeatOrId,
      mascotId: beat.mascotId,
      intensity: numericIntensity,
      isQueenCard: beat.cards?.some((c) => c.id === 'spades-12'),
      allowCameraCue: true,
    },
    postExpressions,
    postActions,
  };
}

function formatSuitUpperName(suit: Suit): string {
  switch (suit) {
    case 'spades':
      return 'SPADES';
    case 'hearts':
      return 'HEARTS';
    case 'diamonds':
      return 'DIAMONDS';
    case 'clubs':
      return 'CLUBS';
  }
}

export function buildBroadcastGameBug(
  visual: TableSceneVisualState,
  opts?: { oldMaidEyesOverCardsActive?: boolean },
): BroadcastGameBugState {
  const hasTacticalChip = Boolean(
    (visual.gameId === 'gin_rummy' &&
      ((visual.isHumanTurn && visual.ginFirstUpcardOption?.canPass) || visual.coin.enabled)) ||
      (visual.gameId === 'go_fish' && visual.coin.visible && visual.coin.enabled) ||
      visual.gameId === 'old_maid' ||
      (visual.gameId === 'crazy_eights' && visual.canHoldAndPass) ||
      (visual.gameId === 'classic_war' &&
        visual.phase !== 'match_over' &&
        visual.coin.enabled &&
        visual.humanHand.length > 1 &&
        !visual.humanHand[0]?.faceDown &&
        !visual.warTieStage?.active &&
        !visual.coin.armed),
  );

  switch (visual.gameId) {
    case 'classic_war': {
      const wt = visual.warTieStage;
      if (wt?.active) {
        const depth = Math.max(1, wt.warDepth || 1);
        const pot = Math.max(2, wt.potSizeAtStake || 0);
        return {
          gameId: 'classic_war',
          primaryText: `⚔ WAR #${depth}`,
          secondaryText: `${pot} AT STAKE`,
          isPulse: true,
          hasTacticalChip,
        };
      }
      const roundMatch = visual.tableTracker?.buttonLabel.match(/R(\d+)/i);
      const roundNum = roundMatch ? roundMatch[1] : '1';
      return {
        gameId: 'classic_war',
        primaryText: `⚔ DUEL • R${roundNum}`,
        isPulse: Boolean(visual.coin.armed),
        hasTacticalChip,
      };
    }

    case 'hearts': {
      const ht = visual.tableTracker?.heartsTracker;
      const heartsBroken = Boolean(ht?.heartsBroken);
      const queenOut = Boolean(ht?.queenTaken);
      return {
        gameId: 'hearts',
        primaryText: heartsBroken ? '♥ BROKEN' : '♥ SAFE',
        secondaryText: queenOut ? 'Q♠ OUT' : 'Q♠ LIVE',
        isPulse: heartsBroken && !queenOut,
        hasTacticalChip,
      };
    }

    case 'old_maid': {
      const laidPairs = (visual.tableTracker?.seatGroups ?? []).reduce(
        (sum, sg) => sum + sg.sets.length,
        0,
      );
      return {
        gameId: 'old_maid',
        primaryText: '♠ OLD MAID',
        secondaryText: `${laidPairs} ${laidPairs === 1 ? 'PAIR' : 'PAIRS'}`,
        focusVignette: Boolean(opts?.oldMaidEyesOverCardsActive),
        hasTacticalChip,
      };
    }

    case 'gin_rummy': {
      const dw = visual.humanHud?.ginDeadwood;
      const pts = dw?.points ?? 0;
      const isGin = dw?.status === 'gin' || (dw !== undefined && pts === 0);
      const isKnockReady = dw?.status === 'knock_ready' || isGin || (dw !== undefined && pts <= 10);
      const meterPct = Math.round(Math.max(8, Math.min(100, (1 - Math.min(pts, 40) / 40) * 100)));
      return {
        gameId: 'gin_rummy',
        primaryText: `DW ${pts}`,
        secondaryText: isGin ? 'GIN READY' : isKnockReady ? 'KNOCK READY' : undefined,
        isReady: isKnockReady,
        isPulse: isGin,
        meterPct,
        hasTacticalChip,
      };
    }

    case 'go_fish': {
      const groups = visual.tableTracker?.seatGroups ?? [];
      const humanCount = groups.find((g) => g.isHuman)?.sets.length ?? 0;
      const bestRival = groups
        .filter((g) => !g.isHuman)
        .reduce((mx, g) => Math.max(mx, g.sets.length), 0);
      const isBooks = !(visual.tableTracker?.buttonLabel ?? '').startsWith('Sets');
      return {
        gameId: 'go_fish',
        primaryText: `🐟 ${isBooks ? 'BOOKS' : 'SETS'} ${humanCount}–${bestRival}`,
        hasTacticalChip,
      };
    }

    case 'crazy_eights': {
      const wild = visual.activeWildSuit;
      const topCard = visual.centerCards[visual.centerCards.length - 1]?.card;
      const topCardSuit = topCard?.suit;
      const explicitWildDeclared = (
        visual as TableSceneVisualState & { crazyEightsWildDeclared?: boolean }
      ).crazyEightsWildDeclared;
      const isWildDeclared =
        typeof explicitWildDeclared === 'boolean'
          ? explicitWildDeclared
          : Boolean(wild && (!topCard || topCard.rank === 8 || topCard.suit !== wild));
      const activeSuit = wild ?? topCardSuit;
      const oneCardRival =
        (visual.oneCardDangerSeats && visual.oneCardDangerSeats.length > 0) ||
        visual.rivals.some((r) => r.handCount === 1);
      if (activeSuit && isWildDeclared) {
        return {
          gameId: 'crazy_eights',
          primaryText: `WILD SUIT: ${getSuitSymbol(activeSuit)} ${formatSuitUpperName(activeSuit)}`,
          alertText: oneCardRival ? '1 CARD!' : undefined,
          isPulse: true,
          isReady: true,
          hasTacticalChip,
        };
      }
      return {
        gameId: 'crazy_eights',
        primaryText: activeSuit
          ? `ACTIVE SUIT: ${getSuitSymbol(activeSuit)} ${formatSuitUpperName(activeSuit)}`
          : 'CRAZY 8s',
        alertText: oneCardRival ? '1 CARD!' : undefined,
        isPulse: oneCardRival,
        hasTacticalChip,
      };
    }
  }
}

/**
 * Guarantees spoken broadcast banter is ALWAYS a complete grammatical sentence <= 52 chars
 * (ZERO mid-clause truncation on Desktop OR Mobile, whether raw > 52 chars or upstream-clamped!).
 */
export function ensureCompleteBanterSentence(rawHeadline: string, maxChars = 52): string {
  const clean = rawHeadline.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const needsSentenceSnap =
    clean.length > maxChars || (clean.length >= Math.max(36, maxChars - 6) && !/[.!?…"”'’)]$/.test(clean));
  if (!needsSentenceSnap) return clean;

  const windowSlice = clean.slice(0, maxChars).trimEnd();
  // 1. Prefer snapping to the last complete sentence boundary (. ! ?) inside maxChars
  const sentenceMatches = Array.from(windowSlice.matchAll(/[.!?](?=\s|$)/g));
  const lastSentence = sentenceMatches.length > 0 ? sentenceMatches[sentenceMatches.length - 1] : null;
  if (lastSentence && typeof lastSentence.index === 'number' && lastSentence.index >= 14) {
    return windowSlice.slice(0, lastSentence.index + 1).trim();
  }

  // 2. Fall back to the last clean clause boundary (— , ; :) >= 18 chars and punctuate cleanly
  const clauseMatches = Array.from(windowSlice.matchAll(/[—,:;](?=\s|$)/g));
  const lastClause = clauseMatches.length > 0 ? clauseMatches[clauseMatches.length - 1] : null;
  if (lastClause && typeof lastClause.index === 'number' && lastClause.index >= 18) {
    const stem = windowSlice
      .slice(0, lastClause.index)
      .replace(/[\s,—:;–-]+$/, '')
      .trim();
    if (stem.length >= 14) {
      return /[.!?]$/.test(stem) ? stem : `${stem}!`;
    }
  }

  // 3. Single-clause > maxChars fallback: snap cleanly to the last complete word boundary (never mid-word!)
  const wordBudget = Math.max(8, maxChars - 1);
  let candidate = clean.slice(0, wordBudget);
  if (clean.length > wordBudget && !/\s/.test(clean[wordBudget])) {
    const lastSpace = candidate.lastIndexOf(' ');
    if (lastSpace >= 10) {
      candidate = candidate.slice(0, lastSpace);
    }
  }
  candidate = candidate.replace(/[\s,—:;–-]+$/, '').trim();
  const danglingTail = /\s+(?:a|an|the|to|of|in|on|at|for|with|and|or|but|by|from|my|your|our|that|this|across|over|under|i'm|you're|we're|it's)$/i;
  while (danglingTail.test(candidate) && candidate.length > 14) {
    candidate = candidate.replace(danglingTail, '').replace(/[\s,—:;–-]+$/, '').trim();
  }
  if (!candidate) return windowSlice;
  return /[.!?]$/.test(candidate) ? candidate : `${candidate}.`;
}

export class ClassicsApp {
  private readonly appShell = document.getElementById('app') as HTMLElement;
  private readonly stageRoot = document.getElementById('stage-root') as HTMLElement;
  private readonly uiRoot = document.getElementById('ui-root') as HTMLElement;
  private readonly modalRoot = document.getElementById('modal-root') as HTMLElement;
  private readonly broadcastRoot: HTMLElement;

  private save: ExtendedSaveState;
  private config: ClubTableConfigWithHouseRules;
  private audioEngine: AudioEngine;
  private tableStage: TableStage;
  private broadcastDirector: BroadcastDirector;
  private broadcastChrome: BroadcastChrome;

  private mode: AppMode = 'lobby';
  private controller: MultiGameController | null = null;
  private stagedFolioConfig: ClubTableConfigWithHouseRules | null = null;
  private partnerLineup: [MascotId, MascotId, MascotId] = ['barnaby', 'vesper', 'pip'];
  private hasExplicitPreferredSort = false;
  private explicitAutoPondPref?: boolean;
  private activeCpuBeatWakeup: (() => void) | null = null;
  private activeCpuBeatStartMs = 0;
  private postHandHandle: PostHandLedgerHandle | null = null;

  private stagedHandCard: StagedHandCardSelection | null = null;
  private hoveredHandCard: StagedHandCardSelection | null = null;
  private activePopover: TableConsolePopoverId = null;
  private activeStructuredHint: StructuredCoachHint | null = null;
  private lastCompletedTrickSnapshot: CompletedTrickHold | null = null;
  private lastHandledRejectionTs = 0;

  private isResolving = false;
  private cpuLoopActive = false;
  private cpuLoopOwnerToken = 0;
  private cpuStepSeq = 0;
  private lastCpuProgressAtMs = 0;
  private cpuAutoKickTimer: ReturnType<typeof setTimeout> | null = null;
  private isFolioOpen = false;
  private runToken = 0;
  private recordedHandKeys = new Set<string>();
  private customCardBackUrl?: string;
  private slowPlayNeedleTimer: ReturnType<typeof setTimeout> | null = null;
  private ephemeralChromeTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastTickTimer: ReturnType<typeof setInterval> | null = null;

  private seenColdOpenWorlds = new Set<WorldId>();
  private humanTurnStartedAtMs = 0;
  private lastBroadcastBanterKey = '';
  private lastBroadcastLayoutKey = '';
  private lastBroadcastChyronKey = '';
  private lastGhostSlipId = '';
  private lastWarSpoilsKey = '';
  private lastGoFishHandoverKey = '';
  private lastCrazyRecycleKey = '';
  private activeShowdownSummary: ReturnType<MultiGameController['getPostHandSummary']> | null = null;
  private activePileSplayTimer: ReturnType<typeof setTimeout> | null = null;
  private pileSplayActive = false;
  private ginShowdownTimers: Array<ReturnType<typeof setTimeout>> = [];
  private oldMaidEyesOverCardsDonor: string | null = null;
  private pausedMatchSession: {
    controller: MultiGameController;
    config: ClubTableConfig;
    lastCompletedTrickSnapshot: CompletedTrickHold | null;
    handReplaySnapshots: Array<{
      turn: number;
      hands: BroadcastShowdownRevealedHand[];
      snapshot: unknown;
    }>;
  } | null = null;
  private handReplaySnapshots: Array<{
    turn: number;
    hands: BroadcastShowdownRevealedHand[];
    snapshot: unknown;
  }> = [];

  private getTableStageExt(): TableStageCycle2Ext {
    return this.tableStage as TableStageCycle2Ext;
  }

  private recordTurnReplaySnapshot(visual: TableSceneVisualState): void {
    if (visual.phase === 'hand_over' || visual.phase === 'match_over') return;
    const humanCards = visual.humanHand.map((h) => formatShortCardChip(h.card));
    const humanKey = humanCards.join(',');
    const prev = this.handReplaySnapshots[this.handReplaySnapshots.length - 1];
    const centerIds = visual.centerCards.map((c) => c.card.id).join(',');
    const prevSnap = prev?.snapshot as { humanKey?: string; centerIds?: string } | undefined;
    if (prevSnap && prevSnap.humanKey === humanKey && prevSnap.centerIds === centerIds) {
      return;
    }
    const turnNum = this.handReplaySnapshots.length + 1;
    const hands: BroadcastShowdownRevealedHand[] = [
      {
        seatName: this.save.profile.playerName || 'You',
        cards: humanCards,
      },
    ];
    const humanCardsRaw = visual.humanHand.map((h) => h.card);
    const discardTop =
      visual.centerCards.length > 0
        ? visual.centerCards[visual.centerCards.length - 1]?.card ?? null
        : null;
    this.handReplaySnapshots.push({
      turn: turnNum,
      hands,
      snapshot: {
        turnNumber: turnNum,
        humanKey,
        centerIds,
        discardTop,
        deadwoodBySeat: humanCardsRaw.length > 0 ? { south: humanCardsRaw } : undefined,
        humanHand: humanCardsRaw,
        centerCards: visual.centerCards.map((c) => ({
          id: c.id,
          card: c.card,
          faceUp: c.faceUp,
          compass: c.compass,
        })),
        pondCount: visual.pond.count,
      },
    });
    if (this.handReplaySnapshots.length > 48) {
      this.handReplaySnapshots.shift();
    }
  }

  constructor() {
    this.save = loadSaveState();
    const prefs = loadSavedTablePrefs();
    if (prefs.opponents && prefs.opponents.length > 0) {
      this.partnerLineup = normalizePartnerLineup(prefs.opponents);
    }
    this.hasExplicitPreferredSort = Boolean(prefs.hasExplicitSortPref);
    this.explicitAutoPondPref = prefs.explicitAutoPond;

    // Check if localStorage already contained an explicit preferredSortMode from saveStore
    try {
      const rawSave = globalThis.localStorage?.getItem(SAVE_STORAGE_KEY);
      if (rawSave && rawSave.includes('"preferredSortMode"')) {
        // Keep user's explicit sort preference if they set it previously
      }
    } catch {
      // Ignore storage access errors
    }

    const defaultDeck: DeckId = prefs.deckId ?? 'hoyle_heritage';

    this.config = {
      gameId: 'go_fish',
      variantId: 'classic',
      playerCount: 2,
      opponents: [...this.partnerLineup],
      difficulty: 'club',
      targetMode: 'standard',
      worldId: prefs.worldId ?? 'park_bench',
      deckId: defaultDeck,
      jumboIndex: this.save.profile.jumboIndex,
      // Default to tactile manual Pond picking in live play unless player explicitly enabled Auto-Draw Pond!
      autoPond: this.explicitAutoPondPref ?? false,
      interactiveTableMode: getManualTableReplies(this.save),
      houseRules: getHouseRules(this.save),
    };
    this.audioEngine = createAudioEngine(this.save.audio);
    this.tableStage = createTableStage();

    // Mount dedicated sibling #broadcast-root inside #app so ParlorTableChrome re-renders NEVER destroy Table-Cam or riffle capture!
    let bcRoot = document.getElementById('broadcast-root');
    if (!bcRoot) {
      bcRoot = document.createElement('div');
      bcRoot.id = 'broadcast-root';
      bcRoot.className = 'broadcast-root';
      if (this.appShell && this.modalRoot && this.modalRoot.parentNode === this.appShell) {
        this.appShell.insertBefore(bcRoot, this.modalRoot);
      } else if (this.appShell) {
        this.appShell.appendChild(bcRoot);
      }
    }
    this.broadcastRoot = bcRoot;

    this.broadcastDirector = createBroadcastDirector({
      preferences: {
        cameraIntensity: getCameraIntensity(this.save),
        oddsMode: getOddsMode(this.save),
        pacePreset: getPacePreset(this.save),
        handedness: getHandedness(this.save),
      },
      audioBridge: this.audioEngine,
      onBeatLeaseExpired: () => this.handleBroadcastWatchdogExpired(),
    });
    this.broadcastDirector.setVoiceFoleyEnabled(getVoiceFoleyEnabled(this.save));
    const vp = detectViewportBroadcastOrientation();
    this.broadcastDirector.setOrientation(vp.orientation, { width: vp.width, height: vp.height });
    if (typeof document !== 'undefined') {
      this.broadcastDirector.watchdog.attachDocumentVisibility(document, () => performance.now());
    }

    this.broadcastChrome = createBroadcastChrome({
      onTableCamPointerDown: (nowMs: number) => {
        const snap = this.broadcastDirector.onTableCamPointerDown(nowMs);
        this.applyTableCamSnapshotToStage(snap);
        this.renderBroadcastHud();
      },
      onTableCamPointerUp: (nowMs: number) => {
        const snap = this.broadcastDirector.onTableCamPointerUp(nowMs);
        this.applyTableCamSnapshotToStage(snap);
        this.renderBroadcastHud();
      },
      onTableCamPointerCancel: () => {
        const snap = this.broadcastDirector.onTableCamPointerCancel();
        this.applyTableCamSnapshotToStage(snap);
        this.renderBroadcastHud();
      },
      onTableCamToggleLock: () => {
        const snap = this.broadcastDirector.onTableCamToggleLock();
        this.applyTableCamSnapshotToStage(snap);
        this.renderBroadcastHud();
      },
      onDealNextHand: () => this.handleShowdownNextHand(),
      onToggleXRay: () => {
        const next = this.broadcastDirector.toggleShowdownXRay();
        if (next?.xrayOpen) {
          void this.audioEngine.play('xray_sting');
          const curStep = next.replaySteps[next.selectedReplayIndex];
          this.getTableStageExt().setXRayTableSnapshot?.(curStep?.tableSnapshot ?? null);
        } else {
          void this.audioEngine.play('ui_click');
          this.getTableStageExt().setXRayTableSnapshot?.(null);
        }
        // Keep overhead 3D splayed table camera locked cleanly on Portrait & Desktop while X-Ray is inspected!
        if (this.activeShowdownSummary) {
          const director = this.tableStage.getDirectorApi?.();
          director?.setShot?.({
            preset: 'table_cam',
            blendMs: 280,
            holdMs: 0,
          });
          director?.setFeltTacticalBloom?.(true);
        }
        this.renderBroadcastHud();
      },
      onScrubReplayTurn: (stepIndex: number) => {
        const next = this.broadcastDirector.scrubShowdownReplay(stepIndex);
        const curStep = next?.replaySteps[next.selectedReplayIndex];
        this.getTableStageExt().setXRayTableSnapshot?.(curStep?.tableSnapshot ?? null);
        void this.audioEngine.playMicroTactileTick('scrub_detent');
        this.renderBroadcastHud();
      },
      onRematch: () => {
        void this.audioEngine.play('leather_box_open');
        this.clearGinShowdownTimers();
        this.broadcastDirector.setShowdownState(null);
        this.activeShowdownSummary = null;
        this.getTableStageExt().setXRayTableSnapshot?.(null);
        this.getTableStageExt().setHandVisible?.(true);
        this.tableStage.getDirectorApi?.()?.setFeltTacticalBloom?.(false);
        this.tableStage.getDirectorApi?.()?.releaseCamera(220);
        void this.startMatch(
          {
            ...this.config,
            seed: undefined,
            isDailyChallenge: false,
          },
          { skipColdOpen: true },
        );
      },
      onReturnLobby: () => {
        void this.audioEngine.play('ui_click');
        this.returnToLobby();
      },
    });
    this.broadcastChrome.mount(this.broadcastRoot);
    this.broadcastChrome.setVisible(false);
  }

  public async init(): Promise<void> {
    this.syncShellAttributes();
    registerPwaServiceWorker();

    this.customCardBackUrl = await loadCustomPhoto('card_back');

    await this.tableStage.init(
      this.stageRoot,
      this.config.worldId,
      this.config.deckId,
      {
        onLobbySelectGame: (gameId: GameId) => {
          void this.audioEngine.play('leather_box_open');
          void this.startGameById(gameId);
        },
        onLobbyOpenUtility: (utilityId: LobbyUtilityId) => {
          void this.audioEngine.play('ui_click');
          const tabMap: Record<LobbyUtilityId, FolioTabId> = {
            worlds: 'worlds_decks',
            partners: 'partners',
            rules_daily: 'rules_daily',
            audio: 'audio',
          };
          this.openParlorFolio(tabMap[utilityId]);
        },
        onHandCardClick: (clickKey: string) =>
          void this.handleUserResult(this.controller?.handleHandCardClick(clickKey) ?? null),
        onHandCardPlayCommit: (cardId: string) =>
          void this.handleUserResult(this.commitHandCardImmediate(cardId)),
        onPairOrSlamHandCards: (cardIdA, cardIdB, rank) => {
          if (!this.controller) return;
          if (this.config.gameId === 'old_maid') {
            void this.handleUserResult(this.controller.handleLayOldMaidPairs(cardIdA, cardIdB));
          } else if (this.config.gameId === 'go_fish') {
            void this.handleUserResult(this.controller.handleGoFishSlamMeld(rank));
          }
        },
        onStagedHandCardChange: (staged) => {
          this.notifyPlayerCameraYield();
          this.stagedHandCard = staged;
          if (this.controller) {
            this.controller.selectHandCard(staged ? staged.cardId : null);
          }
          if (this.mode === 'table' && this.controller) {
            const vis = this.controller.getVisualState();
            this.tableStage.syncVisualState(vis);
            this.renderTableChromeOnly(vis);
          }
        },
        onHoverHandCardChange: (hovered) => {
          this.hoveredHandCard = hovered;
          if (this.mode === 'table' && this.controller) {
            this.renderTableChromeOnly(this.controller.getVisualState());
          }
        },
        onHandOrderChange: (orderedCardIds) => {
          if (!this.controller) return;
          this.controller.setCustomHandOrder(orderedCardIds);
          if (this.mode === 'table') {
            this.renderScreen();
          }
        },
        onHandReorderSlide: () => {
          void this.audioEngine.playSeatedCardAction('slide', 'south');
        },
        onHandCardDropOnRival: (clickKey: string, rivalPlayerId: string) => {
          this.handleGoFishDragAsk(clickKey, rivalPlayerId);
        },
        onHandCardDropOnKnock: (clickKey: string) => {
          void this.handleUserResult(this.controller?.handleKnockWithCard(clickKey) ?? null);
        },
        onRivalSeatClick: (playerId: string) =>
          void this.handleUserResult(this.controller?.handleRivalSeatClick(playerId) ?? null),
        onRivalBlindSlotClick: (rivalId: string, slotIndex: number, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(rivalId, slotIndex, insertSlot) ?? null,
          ),
        onPondClick: (pondSlot?: number, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handlePondClick(pondSlot, insertSlot) ?? null,
          ),
        onCenterCardClick: (actionId: string, insertSlot?: number) =>
          void this.handleUserResult(
            this.controller?.handleCenterCardClick(actionId, insertSlot) ?? null,
          ),
        onTableStackClick: (actionId: string) => {
          if (actionId.startsWith('inspect:')) {
            this.handleTogglePairsPopover();
            return;
          }
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null);
        },
        onWildSuitClick: (suit: Suit) =>
          void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
        onPassEnvelopeClick: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onDiegeticControlClick: (control: DiegeticControlHit) =>
          this.handleDiegeticControl(control),
        onBaizeTapDuringCpuTurn: () => {
          this.hastenActiveCpuBeat();
          if (
            this.mode === 'table' &&
            !this.isFolioOpen &&
            !this.cpuLoopActive &&
            !this.isResolving &&
            this.controller?.isCpuTurn()
          ) {
            void this.driveCpuTurnsIfNeeded(this.runToken);
          }
        },
      },
    );

    this.tableStage.setQualityTier(this.save.profile.qualityTier);
    this.tableStage.setCameraMode(this.save.profile.cameraMode);
    this.tableStage.setLayoutMode(this.save.profile.layoutMode ?? 'L3');
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    this.tableStage.setOnCameraProjectionChange(() => {
      if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
        this.syncLiveCameraChrome(this.controller.getVisualState());
      }
    });

    // Phase 2 Living Lobby Spatial Taps (Rival Chair / Collector Tuck Box / Window Venue)
    const directorApi = this.tableStage.getDirectorApi?.();
    directorApi?.setLobbyPreviewRival?.(this.partnerLineup[0]);
    directorApi?.onLobbySpatialTap?.((kind: LobbySpatialTargetKind) => {
      if (this.mode !== 'lobby' || this.isFolioOpen) return;
      void this.audioEngine.play('ui_click');
      if (kind === 'rival') {
        this.openParlorFolio('partners');
      } else if (kind === 'deck_tuck_box') {
        this.openParlorFolio('decks');
      } else {
        this.openParlorFolio('worlds_decks');
      }
    });

    this.getTableStageExt().setFourColorSuits?.(getFourColorSuitMode(this.save));
    await this.tableStage.applyTheme({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId: this.partnerLineup[0],
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
      fourColorSuits: getFourColorSuitMode(this.save),
    });

    void this.audioEngine.setWorld(this.config.worldId);
    void this.audioEngine.preloadCore();

    this.bindGlobalEvents();
    this.bindBroadcastTouchGestures();
    this.installWindowDebugApi();
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private persistTablePreferences(): void {
    saveTablePrefs({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      opponents: [...this.partnerLineup],
      hasExplicitSortPref: this.hasExplicitPreferredSort,
      explicitAutoPond: this.explicitAutoPondPref,
    });
  }

  private commitHandCardImmediate(cardIdOrClickKey: string): StepExecutionResult | null {
    if (!this.controller) return null;
    return this.controller.directPlayOrAskHandCard(cardIdOrClickKey);
  }

  private flushInterruptedTableHolds(): void {
    if (!this.controller) return;
    const hold = this.controller.getCompletedTrickHold();
    if (hold) {
      this.lastCompletedTrickSnapshot = hold;
      this.controller.clearCompletedTrickHold();
    }
    const warStage = this.controller.getWarTieStage();
    if (warStage?.active) {
      if (warStage.stage === 'war_resolved') {
        this.controller.clearWarTieStage();
      } else {
        let safety = 0;
        while (safety < 6) {
          safety += 1;
          const cur = this.controller.getWarTieStage();
          if (!cur || cur.stage === 'awaiting_champion' || cur.stage === 'war_resolved') break;
          this.controller.advanceWarTieStage();
        }
      }
    }
  }

  private handleGoFishDragAsk(clickKey: string, rivalPlayerId: string): void {
    if (!this.controller || this.config.gameId !== 'go_fish') {
      void this.handleUserResult(this.controller?.handleRivalSeatClick(rivalPlayerId) ?? null);
      return;
    }
    const vis = this.controller.getVisualState();
    const draggedEntry = vis.humanHand.find(
      (h) => h.clickKey === clickKey || h.card.id === clickKey,
    );
    if (draggedEntry) {
      // Select dragged card/rank cleanly without prematurely firing ask against old target!
      this.controller.selectHandCard(draggedEntry.card.id);
    }
    void this.handleUserResult(this.controller.handleRivalSeatClick(rivalPlayerId));
  }

  private installWindowDebugApi(): void {
    window.__CLASSICS_APP__ = {
      startGame: async (gameId: GameId, patch?: Partial<ClubTableConfig>) => {
        await this.startGameById(gameId, patch, { skipColdOpen: true });
      },
      setWorldAndDeck: async (worldId: WorldId, deckId: DeckId) => {
        this.config = { ...this.config, worldId, deckId };
        this.persistTablePreferences();
        this.controller?.updateThemePreferences({ worldId, deckId });
        void this.audioEngine.setWorld(worldId);
        await this.tableStage.applyTheme({
          worldId,
          deckId,
          jumboIndex: this.config.jumboIndex,
          partnerPreviewId: this.config.opponents[0],
          customBackDataUrl: this.customCardBackUrl,
          equippedTrimId: this.save.profile.equippedTrimId,
          fourColorSuits: getFourColorSuitMode(this.save),
        });
        this.renderScreen();
      },
      returnToLobby: () => this.returnToLobby(),
      getVisualState: () => (this.controller ? this.controller.getVisualState() : null),
      openFolio: (tab: FolioTabId) => this.openParlorFolio(tab),
      getProjectedTargets: () => this.tableStage.getProjectedTargets(),
      getHandCardScreenBounds: (): HandCardScreenBound[] =>
        this.tableStage.getHandCardScreenBounds(),
      getTableStackScreenBounds: (): TableStackScreenBound[] =>
        this.tableStage.getTableStackScreenBounds(),
      getSceneVisibilitySnapshot: () => this.tableStage.getSceneVisibilitySnapshot(),
      getBackdropState: () => this.tableStage.getBackdropState(),
      getDecodedAudioBytes: () => this.audioEngine.getDecodedPcmBytes(),
      getPartnerLineup: () => [...this.partnerLineup],
      openPostHandPreview: (forceCompleted?: boolean) =>
        this.openPostHandCeremony({ forceCompleted }),
      reorderHandCard: (cardId: string, toIndex: number) => {
        if (!this.controller) return null;
        const next = this.controller.reorderHandCard(cardId, toIndex);
        this.tableStage.setCustomHandOrder(next);
        this.renderScreen();
        return next;
      },
      selectHandCard: (cardIdOrClickKey: string | null) => {
        if (!this.controller) return null;
        const preview = this.controller.selectHandCard(cardIdOrClickKey);
        this.renderScreen();
        return preview;
      },
      previewCardAction: (cardIdOrClickKey: string) =>
        this.controller ? this.controller.previewCardAction(cardIdOrClickKey) : null,
      commitSelectedCard: async () => {
        await this.handleUserResult(this.controller?.commitSelectedCard() ?? null);
      },
      cycleHandSort: () => this.handleCycleSort(),
      hastenCpuBeat: () => this.hastenActiveCpuBeat(),
      setCameraMode: (mode: CameraMode) => {
        this.handleUpdateProfile({ cameraMode: mode });
        if (this.mode === 'table') this.renderScreen();
      },
      setTableLayoutMode: (mode: TableLayoutMode) => {
        this.tableStage.setTableLayoutMode(mode);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      getTableLayoutMode: () => this.tableStage.getTableLayoutMode(),
      getPokerTableDebugState: () => this.tableStage.getPokerTableDebugState(),
      setCameraOrbitAndZoom: (yawRad: number, pitchRad: number, zoomFactor?: number) => {
        this.tableStage.setCameraOrbitAndZoom(yawRad, pitchRad, zoomFactor);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      resetCameraOrbitAndZoom: () => {
        this.tableStage.resetCameraOrbitAndZoom();
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      getCameraFocusState: () => this.tableStage.getCameraFocusState(),
      focusSeat: (compass: SeatCompass | null) => {
        this.tableStage.focusSeatCompass(compass);
        if (this.mode === 'table' && this.controller) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      },
      setPartnerDebugExpression: (
        playerIdOrIndex: string | number,
        opts: {
          blink?: number | null;
          gaze?: [number, number] | null;
          posture?: PartnerDecisionPosture;
        },
      ) => {
        this.tableStage.setPartnerDebugExpression(playerIdOrIndex, opts);
        if (opts.posture && this.controller) {
          const vis = this.controller.getVisualState();
          const rv =
            typeof playerIdOrIndex === 'number'
              ? vis.rivals[playerIdOrIndex]
              : vis.rivals.find(
                  (r) => r.playerId === playerIdOrIndex || r.mascotId === playerIdOrIndex,
                );
          if (rv) {
            this.controller.triggerPartnerReaction(rv.playerId, opts.posture, 3600);
            this.tableStage.syncVisualState(this.controller.getVisualState());
          }
        }
      },
      triggerSlowPlayNeedle: () => {
        if (!this.controller || this.mode !== 'table') return false;
        const fired = this.controller.triggerSlowPlayNeedle();
        if (fired) {
          const nextVis = this.controller.getVisualState();
          this.tableStage.syncVisualState(nextVis);
          this.renderTableChromeOnly(nextVis);
          this.armEphemeralChromeTimer(nextVis);
        }
        return fired;
      },
    };
  }

  private syncShellAttributes(): void {
    this.appShell.dataset.mode = this.mode;
    this.appShell.dataset.handed = getHandedness(this.save);
    this.appShell.dataset.game = this.config.gameId;
  }

  private bindGlobalEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.modalRoot.classList.contains('is-open')) {
          if (this.postHandHandle && !this.isFolioOpen) {
            this.postHandHandle.toggleInspectTable();
            return;
          }
          const closingFolio = this.isFolioOpen;
          this.isFolioOpen = false;
          this.stagedFolioConfig = null;
          this.modalRoot.classList.remove('is-open', 'is-inspecting');
          this.modalRoot.innerHTML = '';
          if (typeof document !== 'undefined') {
            document.body.classList.remove('has-modal-open');
          }
          if (closingFolio) {
            this.flushInterruptedTableHolds();
          }
          this.renderScreen();
          if (closingFolio && this.mode === 'table' && this.controller) {
            if (this.controller.isRoundOrMatchOver()) {
              this.openPostHandCeremony();
            } else if (!this.cpuLoopActive && !this.isResolving && this.controller.isCpuTurn()) {
              void this.driveCpuTurnsIfNeeded(this.runToken);
            }
          }
          return;
        }
        if (this.activePopover !== null) {
          this.activePopover = null;
          this.renderScreen();
          return;
        }
      }
      if (this.mode !== 'table' || !this.controller) return;
      if (this.modalRoot.classList.contains('is-open')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();
      if (key === 'u') {
        this.handleUndo();
        return;
      }
      if (this.isResolving) return;
      if (key === 'h') {
        this.handleToggleHintPopover();
      } else if (key === 'p') {
        this.handleTogglePairsPopover();
      } else if (key === 's') {
        this.handleCycleSort();
      } else if (key === 'c' || key === 'v') {
        const nextMode = this.tableStage.cycleCameraMode();
        this.handleUpdateProfile({ cameraMode: nextMode });
        if (this.mode === 'table') this.renderScreen();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (
        !document.hidden &&
        this.mode === 'table' &&
        !this.isFolioOpen &&
        this.controller?.isCpuTurn()
      ) {
        if ((this.cpuLoopActive || this.isResolving) && this.activeCpuBeatWakeup) {
          const elapsed = performance.now() - this.activeCpuBeatStartMs;
          if (elapsed > 2200) {
            const wake = this.activeCpuBeatWakeup;
            this.activeCpuBeatWakeup = null;
            wake();
          }
        } else if (!this.cpuLoopActive && !this.isResolving) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      }
    });

    const onViewportSync = () => this.syncViewportOrientation();
    window.addEventListener('resize', onViewportSync);
    window.addEventListener('orientationchange', onViewportSync);
  }

  private syncViewportOrientation(): void {
    const vp = detectViewportBroadcastOrientation();
    const snap = this.broadcastDirector?.setOrientation(vp.orientation, {
      width: vp.width,
      height: vp.height,
    });
    // Always use 'mobile_active' complete <=52-char grammatical sentences across Mobile AND Desktop
    // so BroadcastDirector's 52-char toast budget NEVER slices a 66-char Desktop line mid-clause!
    this.controller?.setBanterViewportMode('mobile_active');
    if (snap && this.mode === 'table') {
      this.applyTableCamSnapshotToStage(snap);
      this.renderBroadcastHud();
    }
  }

  private applyTableCamSnapshotToStage(snap: TableCamSnapshot): void {
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-table-cam-active', snap.active);
      document.body.classList.toggle('is-hand-hidden-table-cam', snap.active);
    }
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;
    if (!snap.active && this.activeShowdownSummary) {
      // Preserve locked overhead Showdown / X-Ray table framing across resizes & toggles!
      director.setShot({ preset: 'table_cam', blendMs: 240, holdMs: 0 });
      director.setFeltTacticalBloom(true);
    } else if (!snap.active && this.oldMaidEyesOverCardsDonor) {
      director.setTableCamActive(false, false, 240);
      const compass = this.oldMaidEyesOverCardsDonor.split(':')[1] || 'north';
      director.setShot({
        preset: 'eyes_over_cards',
        focusSeatOrId: compass,
        blendMs: 320,
        holdMs: 0,
      });
    } else {
      director.setTableCamActive(snap.active, snap.isLocked, 240);
      director.setFeltTacticalBloom(snap.active);
    }
    if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
      this.renderTableChromeOnly(this.controller.getVisualState());
      requestAnimationFrame(() => {
        if (this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      });
    }
  }

  private notifyPlayerCameraYield(): void {
    if (!this.broadcastDirector) return;
    const dec = this.broadcastDirector.notifyPlayerInteraction(performance.now());
    const director = this.tableStage.getDirectorApi?.();
    const tcActive = this.broadcastDirector.tableCam.getSnapshot().active;
    const keepOldMaidFaceOff =
      this.oldMaidEyesOverCardsDonor !== null &&
      director?.getShotState?.().activePreset === 'eyes_over_cards';
    if (
      !tcActive &&
      !this.activeShowdownSummary &&
      !keepOldMaidFaceOff &&
      (dec.accepted || director?.getShotState?.().isDirectorOwned)
    ) {
      director?.releaseCamera(180);
    }
  }

  private syncBroadcastChromeLayoutIfChanged(
    state: ReturnType<BroadcastDirector['tick']>,
  ): void {
    const bug = state.gameBug;
    const ch = state.chyron;
    const layoutKey = `${state.banter?.id ?? 0}|${bug ? `${bug.gameId}:${bug.primaryText}:${bug.secondaryText ?? ''}:${bug.hasTacticalChip ? 1 : 0}` : '0'}|${ch ? `${ch.badge}:${ch.startedAtMs}` : '0'}|${state.tableCam.active ? 1 : 0}|${state.showdown?.active ? 1 : 0}`;
    if (layoutKey !== this.lastBroadcastLayoutKey) {
      this.lastBroadcastLayoutKey = layoutKey;
      if (this.controller && !this.isFolioOpen) {
        this.syncLiveCameraChrome(this.controller.getVisualState());
      }
    }
  }

  private renderBroadcastHud(): void {
    if (!this.broadcastDirector || !this.broadcastChrome) return;
    if (this.mode !== 'table') {
      this.broadcastChrome.setVisible(false);
      this.lastBroadcastLayoutKey = '';
      return;
    }
    this.broadcastChrome.setVisible(true);
    const state = this.broadcastDirector.tick(performance.now());
    this.broadcastChrome.render(state);
    this.syncBroadcastChromeLayoutIfChanged(state);
  }

  private startBroadcastTickLoop(): void {
    this.stopBroadcastTickLoop();
    this.broadcastTickTimer = setInterval(() => {
      if (this.mode !== 'table' || !this.broadcastDirector || !this.broadcastChrome) return;
      const before = this.broadcastDirector.getCameraState(performance.now());
      const state = this.broadcastDirector.tick(performance.now());
      this.broadcastChrome.render(state);
      this.syncBroadcastChromeLayoutIfChanged(state);
      // Release camera cleanly when a director-owned shot hold expires
      const after = this.broadcastDirector.getCameraState(performance.now());
      if (before.directorOwned && !after.directorOwned && !state.tableCam.active && !state.showdown?.active) {
        this.tableStage.getDirectorApi?.()?.releaseCamera(260);
      }
    }, 140);
  }

  private stopBroadcastTickLoop(): void {
    if (this.broadcastTickTimer !== null) {
      clearInterval(this.broadcastTickTimer);
      this.broadcastTickTimer = null;
    }
  }

  private handleBroadcastWatchdogExpired(): void {
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      !this.controller ||
      this.controller.isRoundOrMatchOver() ||
      !this.controller.isCpuTurn()
    ) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if ((this.cpuLoopActive || this.isResolving) && this.activeCpuBeatWakeup) {
      const wake = this.activeCpuBeatWakeup;
      this.activeCpuBeatWakeup = null;
      this.lastCpuProgressAtMs = performance.now();
      this.broadcastDirector?.watchdog.startBeat(`cpu-wake-${this.runToken}`, 2400, performance.now());
      wake();
      return;
    }
    if (!this.cpuLoopActive && !this.isResolving) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
      return;
    }
    console.warn('[ClassicsApp] BeatLeaseWatchdog expired — forcing safe CPU turn recovery.');
    this.runToken += 1;
    const recoveryToken = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    const cpuCompass = this.resolveActiveCpuCompass();
    const recovered = this.controller.recoverStuckCpuTurnFallback();
    if (recovered.completedTrickHold) {
      this.isResolving = true;
    }
    this.playStepAudioAndFlight(recovered, cpuCompass);
    this.dispatchDirectorBeats(recovered.directorBeats);
    this.renderScreen();
    void (async () => {
      try {
        if (recovered.completedTrickHold) {
          await this.resolveCompletedTrickHoldIfNeeded(recovered, recoveryToken);
        }
      } finally {
        if (recovered.completedTrickHold && recoveryToken === this.runToken) {
          this.isResolving = false;
        }
      }
      if (recoveryToken !== this.runToken || !this.controller || this.isFolioOpen) return;
      if (this.controller.isRoundOrMatchOver()) {
        this.openPostHandCeremony();
      } else if (this.controller.isCpuTurn()) {
        await this.driveCpuTurnsIfNeeded(recoveryToken);
      }
    })();
  }

  private clearGinShowdownTimers(): void {
    for (const t of this.ginShowdownTimers) {
      clearTimeout(t);
    }
    this.ginShowdownTimers = [];
  }

  private clearActivePileSplay(): void {
    if (this.activePileSplayTimer !== null) {
      clearTimeout(this.activePileSplayTimer);
      this.activePileSplayTimer = null;
    }
    if (this.pileSplayActive) {
      this.pileSplayActive = false;
      this.tableStage.getDirectorApi?.()?.setPileSplayInspect(null);
    }
  }

  private bindBroadcastTouchGestures(): void {
    if (!this.stageRoot) return;

    let warPeelActive = false;
    let warPeelPointerId: number | null = null;
    let warPeelEngaged = false;
    let warCommitFired = false;
    let warStartY = 0;
    let warMidTickFired = false;
    let warPeakTickFired = false;
    let warPeelCardId: string | null = null;

    let omScrubActive = false;
    let omScrubPointerId: number | null = null;
    let omScrubEngaged = false;
    let omDonorId: string | null = null;
    let omDonorCount = 0;
    let omFanMinX = EDGE_SWIPE_SAFE_INSET_PX;
    let omFanMaxX = 368;
    let omStartX = 0;
    let omStartY = 0;
    let omLastSlot = -1;
    let omLeanRequested = false;

    let heartsHoldPointerId: number | null = null;
    let heartsHoldStartX = 0;
    let heartsHoldStartY = 0;
    let swallowNextUpPointerId: number | null = null;
    let ignoringSyntheticCancel = false;

    const cancelCanvasGesture = (pointerId: number) => {
      const canvas = this.stageRoot.querySelector('canvas');
      if (!canvas) return;
      ignoringSyntheticCancel = true;
      try {
        const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : Event;
        const cancelEv =
          EvCtor === PointerEvent
            ? new PointerEvent('pointercancel', { pointerId, bubbles: false })
            : new Event('pointercancel', { bubbles: false });
        canvas.dispatchEvent(cancelEv);
      } catch {
        // Ignore synthetic event fallback errors
      } finally {
        ignoringSyntheticCancel = false;
      }
    };

    const resetWarPeel = () => {
      if (!warPeelActive) return;
      warPeelActive = false;
      warPeelPointerId = null;
      warPeelEngaged = false;
      warCommitFired = false;
      warMidTickFired = false;
      warPeakTickFired = false;
      warPeelCardId = null;
      this.tableStage.getDirectorApi?.()?.clearHoleCardSqueezes();
      if (this.controller && this.config.gameId === 'classic_war') {
        this.controller.setWarPeelSqueezeProgress(0);
      }
    };

    const resetOmScrub = () => {
      if (!omScrubActive) return;
      omScrubActive = false;
      omScrubPointerId = null;
      omScrubEngaged = false;
      omDonorId = null;
      omDonorCount = 0;
      omLastSlot = -1;
      omLeanRequested = false;
      this.controller?.setOldMaidHoverTension(null, null);
    };

    const resolveOldMaidDonorFanBounds = (
      donorId: string,
      vw: number,
    ): { minX: number; maxX: number } => {
      const targets = this.tableStage.getProjectedTargets?.() ?? [];
      const slotXs = targets
        .filter((t) => t.kind === 'rival_blind_slot' && t.id.startsWith(`${donorId}:`))
        .map((t) => t.x)
        .filter((x) => Number.isFinite(x));
      if (slotXs.length >= 2) {
        const minX = Math.max(EDGE_SWIPE_SAFE_INSET_PX, Math.min(...slotXs) - 18);
        const maxX = Math.min(vw - EDGE_SWIPE_SAFE_INSET_PX, Math.max(...slotXs) + 18);
        if (maxX - minX >= 48) {
          return { minX, maxX };
        }
      }
      const seatProj = this.tableStage
        .getSeatScreenProjections?.()
        .find((p) => p.playerId === donorId);
      if (seatProj) {
        const span = Math.max(120, seatProj.headBounds.maxX - seatProj.headBounds.minX + 48);
        const minX = Math.max(EDGE_SWIPE_SAFE_INSET_PX, seatProj.anchorX - span * 0.5);
        const maxX = Math.min(vw - EDGE_SWIPE_SAFE_INSET_PX, seatProj.anchorX + span * 0.5);
        if (maxX - minX >= 60) {
          return { minX, maxX };
        }
      }
      return {
        minX: EDGE_SWIPE_SAFE_INSET_PX,
        maxX: Math.max(EDGE_SWIPE_SAFE_INSET_PX + 80, vw - EDGE_SWIPE_SAFE_INSET_PX),
      };
    };

    // Capture-phase arbitration on #stage-root prevents TableStage's camera orbit / blind-pull
    // from fighting War touch-peel, Old Maid tell-scrubbing, or Hearts elbow splay hold!
    this.stageRoot.addEventListener(
      'pointerdown',
      (e) => {
        if (this.mode !== 'table' || !this.controller || this.isFolioOpen) return;
        const vw = window.innerWidth || 390;
        const vh = window.innerHeight || 844;

        // Ignore OS edge-swipe back zone (< 22px from left/right screen edge)
        if (e.clientX < EDGE_SWIPE_SAFE_INSET_PX || e.clientX > vw - EDGE_SWIPE_SAFE_INSET_PX) {
          return;
        }

        // Instant 1-frame player yield the millisecond the player touches their foreground hand!
        const handBoundsNow = this.tableStage.getHandCardScreenBounds?.() ?? [];
        if (handBoundsNow.length > 0) {
          const minHandYNow = Math.min(...handBoundsNow.map((b) => b.minY));
          if (e.clientY >= minHandYNow - 12) {
            this.notifyPlayerCameraYield();
          }
        }

        const vis = this.controller.getVisualState();

        // 1. Hearts Tap-and-Hold Elbow Stack -> Pile Splay Inspect (>= 180ms)
        if (this.config.gameId === 'hearts' && vis.lastCompletedTrick) {
          const stackBounds = this.tableStage.getTableStackScreenBounds?.() ?? [];
          const hitTrickStack = stackBounds.some(
            (b) =>
              /trick/i.test(b.stackId) &&
              e.clientX >= b.minX - 18 &&
              e.clientX <= b.maxX + 18 &&
              e.clientY >= b.minY - 18 &&
              e.clientY <= b.maxY + 18,
          );
          const inElbowBand =
            hitTrickStack ||
            (e.clientY >= vh * 0.42 &&
              e.clientY <= vh * 0.78 &&
              (e.clientX <= vw * 0.28 || e.clientX >= vw * 0.72));
          if (inElbowBand) {
            this.clearActivePileSplay();
            heartsHoldPointerId = e.pointerId;
            heartsHoldStartX = e.clientX;
            heartsHoldStartY = e.clientY;
            const heldPid = e.pointerId;
            this.activePileSplayTimer = setTimeout(() => {
              this.activePileSplayTimer = null;
              if (this.mode === 'table' && this.config.gameId === 'hearts' && heartsHoldPointerId === heldPid) {
                this.pileSplayActive = true;
                swallowNextUpPointerId = heldPid;
                cancelCanvasGesture(heldPid);
                this.tableStage.getDirectorApi?.()?.setPileSplayInspect('last_trick');
                void this.audioEngine.playMicroTactileTick('scrub_detent');
              }
            }, PILE_SPLAY_HOLD_MS);
          }
        }

        // 2. Classic War Touch-Peel Gesture (only on War Tie awaiting champion or face-down War deck — NEVER hijack Tactical 3-card hand drags!)
        const isFaceDownClassicWar =
          this.config.gameId === 'classic_war' &&
          (vis.warTieStage?.stage === 'awaiting_champion' ||
            (vis.humanHand.length <= 1 && vis.humanHand.every((h) => h.faceDown)));
        if (
          isFaceDownClassicWar &&
          !this.isResolving &&
          vis.isHumanTurn &&
          (vis.warTieStage?.stage === 'awaiting_champion' || vis.coin.enabled) &&
          e.clientY >= vh * 0.42
        ) {
          warPeelActive = true;
          warPeelPointerId = e.pointerId;
          warPeelEngaged = false;
          warCommitFired = false;
          warStartY = e.clientY;
          warMidTickFired = false;
          warPeakTickFired = false;
          // Match exact CardInstancedPool `holeCardSqueezes.get(cc.card.id)` lookup key!
          const decidingCenterCard = [...vis.centerCards]
            .reverse()
            .find((cc) => !cc.faceUp && cc.compass !== 'north');
          warPeelCardId =
            decidingCenterCard?.card.id ??
            vis.humanHand[0]?.card.id ??
            vis.centerCards[vis.centerCards.length - 1]?.card.id ??
            null;
        }

        // 3. Old Maid Rival Blind-Fan Touch Scrub + Downward Pull-to-Pluck (>= 36px)
        if (this.config.gameId === 'old_maid' && !this.isResolving && vis.isHumanTurn) {
          const donor = vis.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
          if (donor && e.clientY >= vh * 0.14 && e.clientY <= vh * 0.56) {
            const bounds = resolveOldMaidDonorFanBounds(donor.playerId, vw);
            if (e.clientX >= bounds.minX - 24 && e.clientX <= bounds.maxX + 24) {
              omScrubActive = true;
              omScrubPointerId = e.pointerId;
              omScrubEngaged = false;
              omDonorId = donor.playerId;
              omDonorCount = donor.handCount;
              omFanMinX = bounds.minX;
              omFanMaxX = bounds.maxX;
              omStartX = e.clientX;
              omStartY = e.clientY;
              omLastSlot = -1;
              omLeanRequested = false;
            }
          }
        }
      },
      { capture: true },
    );

    this.stageRoot.addEventListener(
      'pointermove',
      (e) => {
        if (this.mode !== 'table' || !this.controller || this.isFolioOpen) return;

        // Cancel pending Hearts elbow hold if user starts dragging (> 10px)
        if (
          heartsHoldPointerId === e.pointerId &&
          this.activePileSplayTimer !== null &&
          Math.hypot(e.clientX - heartsHoldStartX, e.clientY - heartsHoldStartY) > 10
        ) {
          clearTimeout(this.activePileSplayTimer);
          this.activePileSplayTimer = null;
          heartsHoldPointerId = null;
        }

        if (warPeelActive && warPeelPointerId === e.pointerId) {
          const dragUpPx = Math.max(0, warStartY - e.clientY);
          const progress = Math.max(0, Math.min(1, dragUpPx / 120));
          if (dragUpPx >= 10) {
            if (!warPeelEngaged) {
              warPeelEngaged = true;
              swallowNextUpPointerId = e.pointerId;
              cancelCanvasGesture(e.pointerId);
            }
            e.stopPropagation();
            if (warPeelCardId) {
              this.tableStage.getDirectorApi?.()?.setHoleCardSqueeze(warPeelCardId, progress);
            }
            if (progress >= 0.35 && !warMidTickFired) {
              warMidTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_mid');
            }
            if (progress >= 0.62 && !warPeakTickFired) {
              warPeakTickFired = true;
              void this.audioEngine.playMicroTactileTick('peel_peak');
            }
            if (progress >= WAR_PEEL_COMMIT_THRESHOLD && !warCommitFired) {
              warCommitFired = true;
              this.broadcastDirector?.triggerClimaxSilenceDrop(260);
              void this.audioEngine.playMicroTactileTick('snap_commit');
            }
            const peelRes = this.controller.setWarPeelSqueezeProgress(progress);
            if (peelRes.committed && peelRes.result) {
              warPeelActive = false;
              warPeelPointerId = null;
              warPeelEngaged = false;
              warPeelCardId = null;
              this.tableStage.getDirectorApi?.()?.clearHoleCardSqueezes();
              void this.handleUserResult(peelRes.result);
            }
          }
          return;
        }

        if (omScrubActive && omScrubPointerId === e.pointerId && omDonorId && omDonorCount > 0) {
          const dx = e.clientX - omStartX;
          const dy = e.clientY - omStartY;
          if (!omScrubEngaged && (Math.abs(dx) >= 8 || dy >= 12)) {
            omScrubEngaged = true;
            swallowNextUpPointerId = e.pointerId;
            cancelCanvasGesture(e.pointerId);
          }
          if (!omScrubEngaged) return;
          e.stopPropagation();

          const usableW = Math.max(48, omFanMaxX - omFanMinX);
          const normX = Math.max(0, Math.min(1, (e.clientX - omFanMinX) / usableW));
          const slotIndex = Math.min(omDonorCount - 1, Math.floor(normX * omDonorCount));
          if (slotIndex !== omLastSlot) {
            omLastSlot = slotIndex;
            const hoverSpec = this.controller.setOldMaidHoverTension(omDonorId, slotIndex, normX, true);
            void this.audioEngine.playMicroTactileTick('scrub_detent');
            const director = this.tableStage.getDirectorApi?.();
            if (hoverSpec && director) {
              // Convert controller [0..1] slotNormX -> LivingPartnerRig [-1..+1] gaze sweep
              const signedSlotNormX = (hoverSpec.slotNormX - 0.5) * 2;
              director.triggerOldMaidHoverTell(
                omDonorId,
                hoverSpec.intensity >= 0.72,
                hoverSpec.intensity,
                signedSlotNormX,
              );
              if (!omLeanRequested) {
                omLeanRequested = true;
                const nowMs = performance.now();
                const dec = this.broadcastDirector?.requestCameraShot(
                  {
                    tier: 2,
                    cutawayKind: 'eyes_over_cards',
                    focusSeatOrId: omDonorId,
                    holdMs: 1200,
                  },
                  nowMs,
                );
                if (dec?.accepted && dec.shotRequest) {
                  director.setShot(dec.shotRequest);
                }
              }
            }
          }
          if (dy >= OLD_MAID_PULL_PLUCK_PX && omLastSlot >= 0) {
            const donorId = omDonorId;
            const slot = omLastSlot;
            resetOmScrub();
            void this.audioEngine.playMicroTactileTick('snap_commit');
            void this.handleUserResult(this.controller.handleRivalBlindSlotClick(donorId, slot));
          }
        }
      },
      { capture: true },
    );

    const onCaptureEnd = (e: PointerEvent) => {
      if (ignoringSyntheticCancel) return;
      if (swallowNextUpPointerId !== null && e.pointerId === swallowNextUpPointerId) {
        swallowNextUpPointerId = null;
        e.stopPropagation();
      }
      if (heartsHoldPointerId === e.pointerId) {
        heartsHoldPointerId = null;
      }
      this.clearActivePileSplay();
      if (warPeelPointerId === e.pointerId) resetWarPeel();
      if (omScrubPointerId === e.pointerId) resetOmScrub();
    };
    this.stageRoot.addEventListener('pointerup', onCaptureEnd, { capture: true });
    this.stageRoot.addEventListener('pointercancel', onCaptureEnd, { capture: true });

    const onWindowPointerEnd = () => {
      heartsHoldPointerId = null;
      swallowNextUpPointerId = null;
      this.clearActivePileSplay();
      resetWarPeel();
      resetOmScrub();
    };
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
  }

  private handleShowdownNextHand(): void {
    this.clearGinShowdownTimers();
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.handReplaySnapshots = [];
    this.broadcastDirector?.setShowdownState(null);
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.tableStage.getDirectorApi?.()?.setFeltTacticalBloom?.(false);
    this.tableStage.getDirectorApi?.()?.releaseCamera(220);
    this.lastCompletedTrickSnapshot = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();
    if (!this.controller) return;
    if (!this.controller.isRoundOrMatchOver()) {
      this.renderScreen();
      return;
    }
    if (this.controller.isMatchOver()) {
      void this.startMatch(
        {
          ...this.config,
          seed: undefined,
          isDailyChallenge: false,
        },
        { skipColdOpen: true },
      );
      return;
    }
    this.runToken += 1;
    const token = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    const res = this.controller.startNextHand();
    this.playStepAudioAndFlight(res, 'south');
    this.dispatchDirectorBeats(res.directorBeats);
    this.renderScreen();
    void this.driveCpuTurnsIfNeeded(token);
  }

  private handleDiegeticControl(control: DiegeticControlHit): void {
    if (control === 'scorepad') {
      this.handleToggleLogPopover();
    } else if (control === 'eraser_undo') {
      this.handleUndo();
    } else if (control === 'brass_loupe') {
      this.handleToggleHintPopover();
    } else if (control === 'hook_coin') {
      void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null);
    }
  }

  private handleCycleSort(): void {
    if (!this.controller || this.isResolving) return;
    this.tableStage.setCustomHandOrder(null);
    this.controller.cycleHandSort();
    void this.audioEngine.playSeatedCardAction('slide', 'south');
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleUndo(): void {
    if (HIDDEN_INFO_NO_UNDO_GAMES.has(this.config.gameId)) return;
    if (!this.controller || !this.controller.canUndo()) return;
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.activePopover = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.tableStage.clearStagedHandCard();
    void this.audioEngine.play('eraser_undo');
    this.tableStage.setDiegeticCoachHint(null);
    this.controller.undo();
    this.renderScreen();
    void this.driveCpuTurnsIfNeeded(this.runToken);
  }

  private handleToggleHintPopover(): void {
    if (!this.controller || this.isResolving) return;
    if (this.activePopover === 'hint') {
      this.activePopover = null;
      this.renderScreen();
      return;
    }
    if (this.stagedHandCard) {
      this.stagedHandCard = null;
      this.tableStage.clearStagedHandCard();
      this.controller.selectHandCard(null);
    }
    this.hoveredHandCard = null;
    const structured = this.controller.requestStructuredHint();
    this.activeStructuredHint = structured;
    this.activePopover = 'hint';
    void this.audioEngine.play('loupe_chime');
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleToggleLogPopover(): void {
    if (!this.controller) return;
    if (this.activePopover === 'log') {
      this.activePopover = null;
    } else {
      this.activePopover = 'log';
      void this.audioEngine.play('scorepad_pencil');
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private handleTogglePairsPopover(): void {
    if (!this.controller) return;
    if (this.activePopover === 'pairs') {
      this.activePopover = null;
    } else {
      this.activePopover = 'pairs';
      void this.audioEngine.play('scorepad_pencil');
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private async startGameById(
    gameId: GameId,
    override?: Partial<ClubTableConfig>,
    options?: { skipColdOpen?: boolean },
  ): Promise<void> {
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const defaultVariant = variants[0].id;
    const validCurrent =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : defaultVariant;
    const nextCount = def.supportedPlayerCounts.includes(this.config.playerCount)
      ? this.config.playerCount
      : def.supportedPlayerCounts[0];

    const merged: ClubTableConfig = {
      ...this.config,
      gameId,
      variantId: validCurrent,
      playerCount: nextCount,
      isDailyChallenge: false,
      seed: undefined,
      ...override,
    };

    if (this.mode === 'lobby') {
      await this.tableStage.triggerLobbyDealFlight(gameId);
    }
    await this.startMatch(merged, options);
  }

  private async runVenueColdOpenIfEligible(token: number): Promise<void> {
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;
    if (!getVenueColdOpensEnabled(this.save)) return;
    if (getCameraIntensity(this.save) === 'steady') return;

    const vp = detectViewportBroadcastOrientation();
    if (vp.width < vp.height) {
      // Brief ~0.9s Portrait establishing shot showing the full table & seated cast,
      // then smoothly gliding straight into the tight Hero Table view!
      this.seenColdOpenWorlds.add(this.config.worldId);
      director.setShot?.({
        preset: 'establishing',
        blendMs: 180,
        holdMs: 900,
      });
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.removeEventListener('pointerdown', onSkip, true);
          window.removeEventListener('touchstart', onSkip, true);
          clearTimeout(timer);
          resolve();
        };
        const onSkip = () => {
          finish();
        };
        const timer = setTimeout(finish, 900);
        window.addEventListener('pointerdown', onSkip, { capture: true, once: true });
        window.addEventListener('touchstart', onSkip, { capture: true, once: true });
      });
      if (token !== this.runToken) return;
      director.releaseCamera?.(360);
      return;
    }

    if (!director.triggerVenueColdOpen) return;
    if (this.seenColdOpenWorlds.has(this.config.worldId)) return;

    this.seenColdOpenWorlds.add(this.config.worldId);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('pointerdown', onSkip, true);
        window.removeEventListener('touchstart', onSkip, true);
        clearTimeout(safetyTimer);
        resolve();
      };
      const onSkip = () => {
        director.cancelVenueColdOpen?.();
        finish();
      };
      const safetyTimer = setTimeout(() => {
        director.cancelVenueColdOpen?.();
        finish();
      }, 2400);
      window.addEventListener('pointerdown', onSkip, { capture: true, once: true });
      window.addEventListener('touchstart', onSkip, { capture: true, once: true });
      director.triggerVenueColdOpen(this.config.worldId, finish);
    });
    if (token !== this.runToken) return;
    director.triggerRiffleShuffleCut?.(420);
  }

  private async startMatch(
    matchConfig: ClubTableConfigWithHouseRules,
    options?: { skipColdOpen?: boolean },
  ): Promise<void> {
    this.runToken += 1;
    const token = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    this.clearGinShowdownTimers();
    this.clearActivePileSplay();
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.oldMaidEyesOverCardsDonor = null;
    this.pausedMatchSession = null;
    this.handReplaySnapshots = [];
    clearResumableMatchMeta();
    if (typeof document !== 'undefined') {
      document.body.classList.remove(
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
        'has-modal-open',
        'has-popover-open',
      );
    }
    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.stagedFolioConfig = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.lastCompletedTrickSnapshot = null;
    this.lastBroadcastBanterKey = '';
    this.lastBroadcastChyronKey = '';
    this.lastGhostSlipId = '';
    this.lastWarSpoilsKey = '';
    this.lastGoFishHandoverKey = '';
    this.lastCrazyRecycleKey = '';
    this.humanTurnStartedAtMs = 0;

    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setCustomHandOrder(null);
    this.tableStage.clearStagedHandCard();

    const director = this.tableStage.getDirectorApi?.();
    director?.setCrazyEightsBaizeWatermark?.(null);
    director?.setRivalTurnHandDip?.(false);
    director?.setFeltTacticalBloom?.(false);
    director?.clearHoleCardSqueezes?.();
    director?.setPileSplayInspect?.(null);
    director?.resetAtmosphereMood?.();
    director?.releaseCamera?.(160);
    this.broadcastDirector?.resetMatchPresentation();

    if (!matchConfig.isDailyChallenge) {
      this.partnerLineup = normalizePartnerLineup(matchConfig.opponents, this.partnerLineup);
    }
    const rosterForConfig = matchConfig.isDailyChallenge
      ? [...matchConfig.opponents]
      : [...this.partnerLineup];

    this.config = {
      ...matchConfig,
      opponents: rosterForConfig,
      interactiveTableMode:
        matchConfig.interactiveTableMode ?? getManualTableReplies(this.save),
      houseRules: {
        ...getHouseRules(this.save),
        ...(matchConfig.houseRules ?? {}),
      },
    };
    this.persistTablePreferences();
    this.mode = 'table';
    this.recordedHandKeys.clear();
    this.controller = new MultiGameController(this.config, this.save.profile.playerName);
    this.controller.setBanterFrequency(getBanterFrequency(this.save));
    this.controller.setHighlightLegalMoves(getHighlightLegalMoves(this.save));
    this.controller.setBroadcastPacePreset(getPacePreset(this.save));
    this.controller.setBroadcastOddsMode(getOddsMode(this.save));
    // Always enforce complete <=52-char 'mobile_active' lines so Desktop banter NEVER chops mid-clause!
    this.controller.setBanterViewportMode('mobile_active');
    if (this.hasExplicitPreferredSort) {
      this.controller.setHandSortMode(getPreferredSortMode(this.save));
    }

    this.tableStage.setLobbyMode(false);
    this.tableStage.setDimUnplayableCards(getHighlightLegalMoves(this.save));
    this.getTableStageExt().setFourColorSuits?.(getFourColorSuitMode(this.save));
    await this.tableStage.applyTheme({
      worldId: this.config.worldId,
      deckId: this.config.deckId,
      jumboIndex: this.config.jumboIndex,
      partnerPreviewId: this.partnerLineup[0],
      customBackDataUrl: this.customCardBackUrl,
      equippedTrimId: this.save.profile.equippedTrimId,
      fourColorSuits: getFourColorSuitMode(this.save),
    });
    await this.audioEngine.setWorld(this.config.worldId);
    if (token !== this.runToken) return;

    // Sync initial seated rivals BEFORE Venue Cold Open so TableStage reads accurate rival count!
    const preOpenVis = this.controller.getVisualState();
    this.tableStage.syncVisualState(preOpenVis);
    this.startBroadcastTickLoop();

    if (!options?.skipColdOpen) {
      await this.runVenueColdOpenIfEligible(token);
      if (token !== this.runToken) return;
    }

    void this.audioEngine.playDealCascade(
      estimateDealCascadeCount(this.config.gameId),
      scaleMsByGamePace(46, this.save),
    );

    const openingRes = this.controller.triggerOpeningDealBeat();
    const cpuOpensFirst = this.controller.isCpuTurn();
    if (cpuOpensFirst) {
      this.isResolving = true;
    }
    try {
      this.renderScreen();
      this.dispatchDirectorBeats(openingRes.directorBeats);
      for (const ev of openingRes.audioEvents) {
        if (ev === 'card_riffle') continue;
        void this.audioEngine.play(ev);
      }
      const openingFlights = openingRes.flights ?? this.controller.getOpeningDealFlights();
      const paceMult = getGamePaceMultiplier(this.save);
      for (const df of openingFlights) {
        this.tableStage.triggerCardFlightSpec(df, paceMult);
      }
      this.renderScreen();
      requestAnimationFrame(() => {
        if (token === this.runToken && this.mode === 'table' && this.controller && !this.isFolioOpen) {
          this.syncLiveCameraChrome(this.controller.getVisualState());
        }
      });
      if (cpuOpensFirst && this.controller.isCpuTurn()) {
        await this.awaitCpuBeat(scaleMsByGamePace(520, this.save), token);
      }
    } finally {
      if (cpuOpensFirst && token === this.runToken) {
        this.isResolving = false;
      }
    }
    if (token !== this.runToken) return;
    if (!this.controller.isCpuTurn()) {
      this.humanTurnStartedAtMs = performance.now();
    }
    await this.driveCpuTurnsIfNeeded(token);
  }

  private clearSlowPlayNeedleTimer(): void {
    if (this.slowPlayNeedleTimer !== null) {
      clearTimeout(this.slowPlayNeedleTimer);
      this.slowPlayNeedleTimer = null;
    }
  }

  private clearEphemeralChromeTimer(): void {
    if (this.ephemeralChromeTimer !== null) {
      clearTimeout(this.ephemeralChromeTimer);
      this.ephemeralChromeTimer = null;
    }
  }

  private armEphemeralChromeTimer(visual: ReturnType<MultiGameController['getVisualState']>): void {
    this.clearEphemeralChromeTimer();
    const hasEphemeral =
      Boolean(visual.activeSpotlightReveal) ||
      visual.rivals.some((r) => Boolean(r.speechSlip?.headline));
    if (!hasEphemeral || this.mode !== 'table') return;
    const armedToken = this.runToken;
    const delayMs = this.controller?.getNextEphemeralExpiryDelayMs?.() ?? 2600;
    this.ephemeralChromeTimer = setTimeout(() => {
      this.ephemeralChromeTimer = null;
      if (armedToken !== this.runToken || this.mode !== 'table' || !this.controller || this.isFolioOpen) {
        return;
      }
      const nextVis = this.controller.getVisualState();
      this.tableStage.syncVisualState(nextVis);
      this.renderTableChromeOnly(nextVis);
      this.armEphemeralChromeTimer(nextVis);
    }, delayMs);
  }

  private armSlowPlayNeedleTimer(): void {
    this.clearSlowPlayNeedleTimer();
    if (
      this.mode !== 'table' ||
      !this.controller ||
      this.isFolioOpen ||
      this.activePopover !== null ||
      this.isResolving ||
      this.controller.isRoundOrMatchOver() ||
      this.controller.isCpuTurn()
    ) {
      return;
    }
    const armedToken = this.runToken;
    const armedWallClock = performance.now();
    this.slowPlayNeedleTimer = setTimeout(() => {
      this.slowPlayNeedleTimer = null;
      // Guard against synthetic fast-timer harnesses: require real >= 8s wall-clock idle time!
      if (performance.now() - armedWallClock < 8000) return;
      if (
        armedToken !== this.runToken ||
        this.mode !== 'table' ||
        !this.controller ||
        this.isFolioOpen ||
        this.activePopover !== null ||
        this.isResolving ||
        this.controller.isRoundOrMatchOver() ||
        this.controller.isCpuTurn()
      ) {
        return;
      }
      if (this.controller.triggerSlowPlayNeedle()) {
        this.renderScreen();
      }
    }, 12500);
  }

  private clearCpuWatchdogTimer(): void {
    if (this.cpuAutoKickTimer !== null) {
      clearTimeout(this.cpuAutoKickTimer);
      this.cpuAutoKickTimer = null;
    }
  }

  private cancelActiveCpuLoopAndDeliberation(): void {
    this.clearCpuWatchdogTimer();
    this.broadcastDirector?.watchdog.completeBeat();
    this.cpuLoopActive = false;
    this.cpuLoopOwnerToken = 0;
    this.isResolving = false;
    this.lastCpuProgressAtMs = 0;
    if (this.activeCpuBeatWakeup) {
      const wake = this.activeCpuBeatWakeup;
      this.activeCpuBeatWakeup = null;
      wake();
    }
    this.tableStage?.getDirectorApi?.()?.setRivalTurnHandDip?.(false);
    this.controller?.setCpuDeliberationState(null);
    this.controller?.setOldMaidProwlSlot(null);
  }

  private markCpuLoopProgress(leaseMs?: number): void {
    this.lastCpuProgressAtMs = performance.now();
    this.armCpuTurnWatchdog(leaseMs);
  }

  private armCpuTurnWatchdog(leaseMs?: number): void {
    this.clearCpuWatchdogTimer();
    if (
      this.mode !== 'table' ||
      this.isFolioOpen ||
      !this.controller ||
      this.controller.isRoundOrMatchOver() ||
      !this.controller.isCpuTurn()
    ) {
      this.lastCpuProgressAtMs = 0;
      this.broadcastDirector?.watchdog.completeBeat();
      return;
    }
    const armedToken = this.runToken;
    if (!this.cpuLoopActive && !this.isResolving) {
      this.cpuAutoKickTimer = setTimeout(() => {
        this.cpuAutoKickTimer = null;
        if (
          armedToken === this.runToken &&
          this.mode === 'table' &&
          !this.isFolioOpen &&
          !this.cpuLoopActive &&
          !this.isResolving &&
          this.controller?.isCpuTurn()
        ) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      }, 45);
    }
    const nowMs = performance.now();
    if (this.lastCpuProgressAtMs <= 0) {
      this.lastCpuProgressAtMs = nowMs;
    }
    // Single canonical lease-based BeatLeaseWatchdog (visibility-paused via BroadcastDirector.watchdog)
    const plannedMs = Math.max(900, leaseMs ?? 2400);
    const curStatus = this.broadcastDirector?.watchdog.getStatus(nowMs);
    if (curStatus?.active && curStatus.beatId) {
      this.broadcastDirector?.watchdog.renewHeartbeat(curStatus.beatId, plannedMs, nowMs);
    } else {
      this.broadcastDirector?.watchdog.startBeat(`cpu-turn-${armedToken}`, plannedMs, nowMs);
    }
  }

  private requestReturnToLobbyFromTable(): void {
    const inMidHand =
      this.mode === 'table' &&
      Boolean(this.controller) &&
      !this.controller!.isRoundOrMatchOver() &&
      !this.activeShowdownSummary;
    if (!inMidHand) {
      this.returnToLobby({ stashResumable: false });
      return;
    }

    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = true;
    this.activePopover = null;
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-popover-open');
    }

    const gameDef = getGameDef(this.config.gameId);
    renderHomeConfirmModal(this.modalRoot, {
      gameTitle: gameDef.title,
      onKeepPlaying: () => {
        void this.audioEngine.play('ui_click');
        this.isFolioOpen = false;
        this.renderScreen();
        if (this.mode === 'table' && this.controller && this.controller.isCpuTurn()) {
          void this.driveCpuTurnsIfNeeded(this.runToken);
        }
      },
      onLeaveToLobby: () => {
        void this.audioEngine.play('ui_click');
        this.returnToLobby({ stashResumable: true });
      },
    });
  }

  private async resumePausedMatch(): Promise<void> {
    if (this.pausedMatchSession) {
      const saved = this.pausedMatchSession;
      this.pausedMatchSession = null;
      clearResumableMatchMeta();
      this.runToken += 1;
      const token = this.runToken;
      this.isFolioOpen = false;
      this.activePopover = null;
      this.activeShowdownSummary = null;
      this.config = { ...saved.config };
      this.controller = saved.controller;
      this.lastCompletedTrickSnapshot = saved.lastCompletedTrickSnapshot;
      this.handReplaySnapshots = [...saved.handReplaySnapshots];
      this.mode = 'table';
      this.modalRoot.classList.remove('is-open', 'is-inspecting');
      this.modalRoot.innerHTML = '';
      if (typeof document !== 'undefined') {
        document.body.classList.remove('has-modal-open', 'has-popover-open', 'is-table-cam-active');
      }
      this.tableStage.setLobbyMode(false);
      this.getTableStageExt().setXRayTableSnapshot?.(null);
      this.getTableStageExt().setHandVisible?.(true);
      this.getTableStageExt().setFourColorSuits?.(getFourColorSuitMode(this.save));
      await this.tableStage.applyTheme({
        worldId: this.config.worldId,
        deckId: this.config.deckId,
        jumboIndex: this.config.jumboIndex,
        partnerPreviewId: this.partnerLineup[0],
        customBackDataUrl: this.customCardBackUrl,
        equippedTrimId: this.save.profile.equippedTrimId,
        fourColorSuits: getFourColorSuitMode(this.save),
      });
      await this.audioEngine.setWorld(this.config.worldId);
      if (token !== this.runToken) return;
      this.startBroadcastTickLoop();
      this.renderScreen();
      if (this.controller.isCpuTurn()) {
        void this.driveCpuTurnsIfNeeded(token);
      }
      return;
    }

    const meta = loadResumableMatchMeta();
    clearResumableMatchMeta();
    if (meta) {
      await this.startGameById(meta.gameId);
    }
  }

  private returnToLobby(opts?: { stashResumable?: boolean }): void {
    this.clearSlowPlayNeedleTimer();
    this.clearEphemeralChromeTimer();
    this.clearGinShowdownTimers();
    this.stopBroadcastTickLoop();
    this.clearActivePileSplay();
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();

    if (opts?.stashResumable && this.controller && !this.controller.isRoundOrMatchOver()) {
      this.pausedMatchSession = {
        controller: this.controller,
        config: { ...this.config, opponents: [...this.config.opponents] },
        lastCompletedTrickSnapshot: this.lastCompletedTrickSnapshot,
        handReplaySnapshots: [...this.handReplaySnapshots],
      };
      const def = getGameDef(this.config.gameId);
      saveResumableMatchMeta({
        gameId: this.config.gameId,
        gameTitle: def.title,
        savedAtMs: Date.now(),
      });
    } else {
      this.pausedMatchSession = null;
      clearResumableMatchMeta();
    }

    this.config = {
      ...this.config,
      seed: undefined,
      isDailyChallenge: false,
    };
    this.isFolioOpen = false;
    this.postHandHandle = null;
    this.activeShowdownSummary = null;
    this.oldMaidEyesOverCardsDonor = null;
    if (typeof document !== 'undefined') {
      document.body.classList.remove(
        'is-table-cam-active',
        'is-hand-hidden-table-cam',
        'has-modal-open',
        'has-popover-open',
      );
    }
    this.stagedFolioConfig = null;
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.activePopover = null;
    this.activeStructuredHint = null;
    this.lastCompletedTrickSnapshot = null;
    this.handReplaySnapshots = [];
    this.controller = null;
    this.mode = 'lobby';
    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';

    const director = this.tableStage.getDirectorApi?.();
    director?.setCrazyEightsBaizeWatermark?.(null);
    director?.setRivalTurnHandDip?.(false);
    director?.setFeltTacticalBloom?.(false);
    director?.clearHoleCardSqueezes?.();
    director?.setPileSplayInspect?.(null);
    director?.resetAtmosphereMood?.();
    director?.releaseCamera?.(160);
    director?.setLobbyPreviewRival?.(this.partnerLineup[0]);
    this.broadcastDirector?.resetMatchPresentation();
    this.broadcastChrome?.setVisible(false);

    this.getTableStageExt().setXRayTableSnapshot?.(null);
    this.getTableStageExt().setHandVisible?.(true);
    this.tableStage.setDiegeticCoachHint(null);
    this.tableStage.setKeyboardFocusCue(null);
    this.tableStage.setLobbyMode(true);
    this.renderScreen();
  }

  private handleRejectionIfAny(): void {
    if (!this.controller) return;
    const rej = this.controller.getLastRejection();
    if (!rej) return;
    if (rej.cardId) {
      this.stagedHandCard = null;
      this.hoveredHandCard = null;
      this.tableStage.clearStagedHandCard();
    }
    if (rej.timestamp !== this.lastHandledRejectionTs) {
      this.lastHandledRejectionTs = rej.timestamp;
      void this.audioEngine.playInvalidTapReject();
      if (rej.cardId) {
        this.tableStage.triggerCardRejectShake(rej.cardId);
      }
    }
    this.renderScreen();
    if (
      this.mode === 'table' &&
      !this.isFolioOpen &&
      !this.cpuLoopActive &&
      !this.isResolving &&
      this.controller?.isCpuTurn()
    ) {
      void this.driveCpuTurnsIfNeeded(this.runToken);
    }
  }

  private async resolveCompletedTrickHoldIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const hold = res.completedTrickHold;
    if (!hold || !this.controller) return;

    this.lastCompletedTrickSnapshot = hold;
    this.renderScreen();

    if (hold.hasQueenOfSpades) {
      void this.audioEngine.playShowdownStinger('queen_spades');
      const director = this.tableStage.getDirectorApi?.();
      director?.triggerCameraMicroJolt?.(5, 130);
      const qPlay = hold.plays.find((p) => p.card.id === 'spades-12');
      const dumperId = qPlay?.playerId;
      const victimId = hold.winnerId;
      if (this.broadcastDirector && director && victimId && victimId !== 'human') {
        const dec = this.broadcastDirector.requestCameraShot(
          {
            tier: 2,
            priority: 'P0',
            cutawayKind: 'whip_pan_chain',
            focusSeatOrId: victimId,
            holdMs: 900,
          },
          performance.now(),
        );
        if (dec.accepted && dec.shotRequest) {
          director.setShot(dec.shotRequest);
        }
        director.triggerRivalExpression(victimId, 'shock_jolt', 1500);
        if (dumperId && dumperId !== victimId && dumperId !== 'human') {
          setTimeout(() => {
            if (token !== this.runToken || this.mode !== 'table') return;
            director.triggerRivalExpression(dumperId, 'smug_win', 1500);
            const dec2 = this.broadcastDirector?.requestCameraShot(
              {
                tier: 2,
                priority: 'P0',
                cutawayKind: 'whip_pan_chain',
                focusSeatOrId: dumperId,
                holdMs: 760,
              },
              performance.now(),
            );
            if (dec2?.accepted && dec2.shotRequest) {
              director.setShot(dec2.shotRequest);
            }
          }, 280);
        }
      }
    }

    const dwellMs = scaleMsByGamePace(700, this.save);
    this.isResolving = true;
    await this.delay(dwellMs);
    if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

    const sweepMs = Math.max(200, scaleMsByGamePace(400, this.save));
    this.tableStage.triggerTrickSweepToSeat(hold.cardIds, hold.winnerCompass, sweepMs);
    void this.audioEngine.playSeatedCardAction('sweep', hold.winnerCompass);
    this.controller.clearCompletedTrickHold();
    this.renderScreen();

    await this.delay(Math.max(140, scaleMsByGamePace(220, this.save)));
  }

  private async resolveWarTieStageIfNeeded(
    res: StepExecutionResult,
    token: number,
  ): Promise<void> {
    const initial = res.warTieStage;
    if (!initial || !initial.active || !this.controller) return;
    const director = this.tableStage.getDirectorApi?.();

    if (initial.stage === 'tie_clash') {
      this.isResolving = true;
      this.broadcastDirector?.setTension(0.84, 340);
      const camDec = this.broadcastDirector?.requestCameraShot(
        {
          tier: 2,
          priority: 'P0',
          cutawayKind: 'macro_felt',
          holdMs: 1600,
        },
        performance.now(),
      );
      if (camDec?.accepted && camDec.shotRequest) {
        director?.setShot(camDec.shotRequest);
      }

      let safety = 0;
      while (
        safety < 6 &&
        this.controller &&
        token === this.runToken &&
        !this.isFolioOpen
      ) {
        safety += 1;
        const cur = this.controller.getWarTieStage();
        if (
          !cur ||
          !cur.active ||
          cur.stage === 'awaiting_champion' ||
          cur.stage === 'war_resolved' ||
          cur.stage === 'idle'
        ) {
          break;
        }
        const stepMs = Math.max(110, scaleMsByGamePace(cur.recommendedStepMs || 220, this.save));
        await this.delay(stepMs);
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

        const next = this.controller.advanceWarTieStage();
        if (next && next.stage !== 'awaiting_champion') {
          void this.audioEngine.playSeatedCardAction(
            'slide',
            next.stepIndex % 2 === 1 ? 'south' : 'north',
          );
        }
        this.renderScreen();
        if (!next || next.stage === 'awaiting_champion') break;
      }
      if (token === this.runToken) {
        this.isResolving = false;
      }
      return;
    }

    if (initial.stage === 'war_resolved' && !this.controller.isRoundOrMatchOver()) {
      this.isResolving = true;
      this.broadcastDirector?.setTension(0.25, 420);
      const holdMs = scaleMsByGamePace(initial.recommendedStepMs || 700, this.save);
      await this.delay(holdMs);
      if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

      const winnerCompass: SeatCompass = initial.winnerCompass ?? 'south';
      const sweepMs = Math.max(200, scaleMsByGamePace(420, this.save));
      this.tableStage.triggerTrickSweepToSeat(initial.cardIds, winnerCompass, sweepMs);
      void this.audioEngine.playSeatedCardAction('sweep', winnerCompass);
      this.controller.clearWarTieStage();
      this.renderScreen();

      await this.delay(Math.max(140, scaleMsByGamePace(220, this.save)));
      if (token === this.runToken) {
        this.isResolving = false;
      }
    }
  }

  private async handleUserResult(res: StepExecutionResult | null): Promise<void> {
    if (!this.controller || this.isFolioOpen) return;
    if (!res) {
      this.handleRejectionIfAny();
      return;
    }

    // 1-frame player yield + human decision latency EMA tracking
    this.notifyPlayerCameraYield();
    if (this.humanTurnStartedAtMs > 0 && !res.isPassiveDuringCpuTurn) {
      const deltaMs = performance.now() - this.humanTurnStartedAtMs;
      this.controller.recordHumanActionLatency(deltaMs);
      this.broadcastDirector?.recordHumanLatency(deltaMs);
      this.humanTurnStartedAtMs = 0;
    }

    if (res.isPassiveDuringCpuTurn && this.cpuLoopActive && this.controller.isCpuTurn()) {
      this.stagedHandCard = null;
      this.hoveredHandCard = null;
      this.tableStage.clearStagedHandCard();
      this.playStepAudioAndFlight(res, 'south');
      this.dispatchDirectorBeats(res.directorBeats);
      this.renderScreen();
      return;
    }

    this.runToken += 1;
    const token = this.runToken;
    this.cancelActiveCpuLoopAndDeliberation();
    if (this.activePopover === 'hint') {
      this.activePopover = null;
    }
    this.stagedHandCard = null;
    this.hoveredHandCard = null;
    this.tableStage.clearStagedHandCard();
    this.tableStage.setDiegeticCoachHint(null);
    this.playStepAudioAndFlight(res, 'south');
    this.dispatchDirectorBeats(res.directorBeats);
    const willPreCpuDwell =
      !this.controller.isRoundOrMatchOver() &&
      !res.completedTrickHold &&
      !res.warTieStage?.active &&
      Boolean(res.recommendedDwellMs && res.flights && res.flights.length > 0 && this.controller.isCpuTurn());
    if (res.completedTrickHold || res.warTieStage?.active || willPreCpuDwell) {
      this.isResolving = true;
    }
    this.renderScreen();

    try {
      if (res.completedTrickHold) {
        await this.resolveCompletedTrickHoldIfNeeded(res, token);
        if (token !== this.runToken || !this.controller) return;
        this.isResolving = false;
      }

      if (res.warTieStage?.active) {
        await this.resolveWarTieStageIfNeeded(res, token);
        if (token !== this.runToken || !this.controller) return;
        this.isResolving = false;
      }

      if (this.controller.isRoundOrMatchOver()) {
        this.isResolving = true;
        await this.delay(scaleMsByGamePace(620, this.save));
        if (token !== this.runToken) return;
        this.isResolving = false;
        if (!this.isFolioOpen && this.controller?.isRoundOrMatchOver()) {
          this.openPostHandCeremony();
        }
        return;
      }

      if (willPreCpuDwell && res.recommendedDwellMs) {
        const dwellMs = Math.min(720, scaleMsByGamePace(res.recommendedDwellMs, this.save));
        if (dwellMs > 0) {
          this.isResolving = true;
          await this.awaitCpuBeat(dwellMs, token, 180);
          if (token !== this.runToken || !this.controller) return;
        }
        this.isResolving = false;
      }
    } finally {
      if (token === this.runToken) {
        this.isResolving = false;
      }
    }

    if (token === this.runToken && !this.cpuLoopActive && !this.isFolioOpen && this.controller) {
      if (!this.controller.isCpuTurn()) {
        this.humanTurnStartedAtMs = performance.now();
      }
      await this.driveCpuTurnsIfNeeded(token);
    }
  }

  private dispatchDirectorBeats(beats?: DirectorGameplayBeat[]): void {
    if (!beats || beats.length === 0) return;
    const director = this.tableStage.getDirectorApi?.();
    if (!director) return;

    const visualRivals = this.controller?.getVisualState().rivals ?? [];
    const nowMs = performance.now();
    const cameraIntensity = this.save ? getCameraIntensity(this.save) : 'balanced';
    const tableCamActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);

    for (const beat of beats) {
      const resolved = resolveDirectorBeatDispatchPlan(beat, visualRivals);
      if (!resolved) continue;
      // Avoid double camera conflict when BroadcastDirector directly drives a v2.0 cutaway below
      const handledByBroadcastCamera =
        beat.kind === 'war_tie_buildup' ||
        beat.kind === 'crazy_draw_chain' ||
        (beat.kind === 'rival_play' &&
          Boolean(beat.cards?.some((c) => c.rank === 11)) &&
          this.config?.gameId === 'crazy_eights');
      resolved.beatPayload.allowCameraCue =
        !handledByBroadcastCamera && cameraIntensity !== 'steady' && !tableCamActive;
      director.dispatchBeat(resolved.beatPayload);
      for (const pe of resolved.postExpressions) {
        director.triggerRivalExpression(pe.target, pe.expr, pe.ms);
      }
      for (const pa of resolved.postActions) {
        director.triggerRivalAction?.(pa.target, pa.action, pa.ms);
      }

      // Parallel bystander reactions carried on beat
      if (beat.bystanderReactions && beat.bystanderReactions.length > 0) {
        for (const br of beat.bystanderReactions) {
          director.triggerBystanderReaction?.(
            br.seatId,
            mapBystanderExprToDirector(br.expr),
            br.delayMs,
            br.durationMs,
          );
        }
      }

      // Per-game signature tactile & camera choreography
      if (beat.kind === 'gin_knock') {
        director.triggerTabletopSlamImpulse?.(0.95);
        director.triggerCameraMicroJolt?.(4, 120);
      } else if (beat.kind === 'crazy_eights_recycle') {
        director.triggerRiffleShuffleCut?.(450);
      } else if (
        beat.kind === 'crazy_draw_chain' ||
        (beat.kind === 'rival_play' &&
          beat.cards?.some((c) => c.rank === 11) &&
          this.config?.gameId === 'crazy_eights')
      ) {
        const dirSign: -1 | 1 = beat.actorCompass === 'east' ? -1 : 1;
        const dec = this.broadcastDirector?.requestCameraShot(
          {
            tier: 2,
            priority: 'P1',
            cutawayKind: 'whip_pan_chain',
            focusSeatOrId: beat.targetId ?? beat.actorId,
            leanDirection: dirSign,
            holdMs: 780,
          },
          nowMs,
        );
        if (dec?.accepted && dec.shotRequest) {
          director.setShot?.(dec.shotRequest);
        }
      } else if (
        beat.kind === 'crazy_eights_one_card_alert' ||
        beat.kind === 'gofish_hook_armed' ||
        beat.kind === 'hearts_queen_danger'
      ) {
        this.broadcastDirector?.setTension(0.72, 380);
      } else if (beat.kind === 'gofish_caught_on_line') {
        void this.audioEngine?.play?.('stolen_royal_chime');
        this.broadcastDirector?.showChyron(
          {
            badge: 'CAUGHT!',
            detail: 'On the Line!',
            tone: 'gold',
            priority: 'P0',
            durationMs: 2400,
          },
          nowMs,
        );
      } else if (beat.kind === 'hearts_moon_watch') {
        this.broadcastDirector?.setTension(0.86, 450);
        const mood = {
          tensionVignette: 0.55,
          spotlightFocus: 1.42,
          rainIntensity: 1.45,
          hearthFlare: 1.35,
          durationMs: 2800,
        };
        director.setAtmosphereMood?.(mood);
        this.broadcastDirector?.syncAtmosphere(mood);
      } else if (beat.kind === 'war_tie_buildup') {
        this.broadcastDirector?.setTension(0.82, 340);
        const dec = this.broadcastDirector?.requestCameraShot(
          { tier: 2, priority: 'P0', cutawayKind: 'macro_felt', holdMs: 1400 },
          nowMs,
        );
        if (dec?.accepted && dec.shotRequest) {
          director.setShot?.(dec.shotRequest);
        }
      } else if (beat.kind === 'war_spoils_reveal') {
        director.triggerCameraMicroJolt?.(4, 110);
      } else if (beat.kind === 'hearts_queen_drop') {
        director.triggerCameraMicroJolt?.(5, 130);
      }
    }
  }

  private syncBroadcastVisualTelemetry(visual: TableSceneVisualState): void {
    const director = this.tableStage.getDirectorApi?.();
    const nowMs = performance.now();

    // 1. Crazy Eights Baize Watermark (strictly cleared outside Crazy Eights!)
    if (director?.setCrazyEightsBaizeWatermark) {
      director.setCrazyEightsBaizeWatermark(
        this.config.gameId === 'crazy_eights' ? (visual.activeWildSuit ?? null) : null,
      );
    }

    // 2. Gin Rummy / Go Fish Felt Ghost Slips
    if (visual.feltGhostSlip && visual.feltGhostSlip.id !== this.lastGhostSlipId) {
      this.lastGhostSlipId = visual.feltGhostSlip.id;
      director?.triggerFeltGhostSlip?.({
        card: visual.feltGhostSlip.visibleCards[0],
        label: visual.feltGhostSlip.label,
        durationMs: visual.feltGhostSlip.ttlMs,
      });
    }

    // 3. Classic War Spoils Domino Burn-Card Flip + Stolen Royal Chime
    if (visual.warSpoilsReveal) {
      const ws = visual.warSpoilsReveal;
      const wsKey = `${ws.winnerId}:${ws.warDepth}:${ws.spoilsCount}:${ws.burnedCardsRevealed.map((c) => c.id).join(',')}`;
      if (wsKey !== this.lastWarSpoilsKey) {
        this.lastWarSpoilsKey = wsKey;
        const stolenIds = ws.stolenFromLoserRoyals.map((c) => c.id);
        director?.triggerWarSpoilsDominoFlip?.(ws.burnedCardsRevealed, stolenIds, 950);
        director?.triggerCameraMicroJolt?.(4, 110);
        if (stolenIds.length > 0) {
          void this.audioEngine.play('stolen_royal_chime');
        }
      }
    }

    // 4. Go Fish Staggered 130ms One-by-One Heist Peels + "Caught on the Line!" Chime
    if (visual.goFishHandoverBeat) {
      const hb = visual.goFishHandoverBeat;
      const hbKey = `${hb.askerId}:${hb.targetId}:${hb.rank}:${hb.cards.map((c) => c.id).join(',')}:${hb.caughtOnTheLine}`;
      if (hbKey !== this.lastGoFishHandoverKey) {
        this.lastGoFishHandoverKey = hbKey;
        const stepMs = Math.max(80, hb.staggerMs || 130);
        hb.cards.forEach((_card, idx) => {
          setTimeout(() => {
            if (this.mode !== 'table') return;
            void this.audioEngine.play('card_slide', {
              gain: 0.72 + Math.min(0.22, idx * 0.08),
              pitchJitter: 0.04 + idx * 0.05,
            });
          }, idx * stepMs);
        });
        if (hb.caughtOnTheLine) {
          void this.audioEngine.play('stolen_royal_chime');
          this.broadcastDirector?.showChyron(
            {
              badge: 'CAUGHT!',
              detail: 'On the Line!',
              tone: 'gold',
              priority: 'P0',
              durationMs: 2400,
            },
            nowMs,
          );
        }
      }
    }

    // 5. Crazy Eights Stock Recycle Riffle
    if (visual.crazyEightsRecycleBeat) {
      const rb = visual.crazyEightsRecycleBeat;
      const rbKey = `${rb.recycledCount}:${rb.keptTopCardId}:${rb.newStockCount}`;
      if (rbKey !== this.lastCrazyRecycleKey) {
        this.lastCrazyRecycleKey = rbKey;
        director?.triggerRiffleShuffleCut?.(440);
      }
    }

    // 6. Active Broadcast Chyron (priority-filtered & oddsMode-filtered inside BroadcastDirector)
    if (visual.activeBroadcastChyron) {
      const ch = visual.activeBroadcastChyron;
      const chKey = `${ch.id}:${ch.badge}:${ch.detail ?? ''}`;
      if (chKey !== this.lastBroadcastChyronKey) {
        this.lastBroadcastChyronKey = chKey;
        this.broadcastDirector?.showChyron(
          {
            badge: ch.badge,
            detail: ch.detail ?? '',
            tone: ch.tone === 'slate' ? 'neutral' : ch.tone,
            priority: ch.priority,
            durationMs: ch.ttlMs,
            analystOnly: ch.analystOnly,
            isOdds: Boolean(ch.analystOnly),
          },
          nowMs,
        );
      }
    }

    // 7. Single-Slot Broadcast Banter Rail + Cross-Seat 850ms Air-Pocket Exchanges + Real Studio-Orchestra Animal Vocals
    //    NEVER concatenate archetype tags (`— Reckless`, `— Cunning`) onto spoken dialogue text!
    const speakingRivals = visual.rivals.filter((r) => Boolean(r.speechSlip?.headline));
    if (speakingRivals.length > 0) {
      const primaryRival =
        speakingRivals.find((r) => r.speechSlip?.staggerMs === undefined) ?? speakingRivals[0];
      const replyRival = speakingRivals.find(
        (r) => r !== primaryRival && r.speechSlip?.staggerMs !== undefined,
      );
      const extractArchetypeBadge = (
        rv: typeof primaryRival,
        detail: string | undefined,
      ): string | null => {
        if (!detail) return null;
        const clean = detail.trim();
        if (!clean || clean.length > 16 || /[.!?—]/.test(clean)) return null;
        if (clean.toLowerCase() === rv.name.trim().toLowerCase()) return null;
        return clean;
      };
      const buildCandidate = (rv: typeof primaryRival) => {
        const slip = rv.speechSlip!;
        const priority: BanterPriority =
          slip.tone === 'celebration' || slip.tone === 'warning'
            ? 'P0'
            : slip.tone === 'hook' || slip.tone === 'positive'
              ? 'P1'
              : 'P2';
        return {
          seatId: rv.playerId,
          mascotId: rv.mascotId,
          speakerName: rv.name,
          speakerBadge: extractArchetypeBadge(rv, slip.detail),
          text: ensureCompleteBanterSentence(slip.headline),
          priority,
          tone: mapSpeechToneToBanterTone(slip.tone),
          vocalMood: mapSpeechToneToVocalMood(slip.tone),
          seatCompass: rv.seatCompass ?? rv.compass ?? 'north',
        };
      };
      const pCand = buildCandidate(primaryRival);
      const rCand = replyRival ? buildCandidate(replyRival) : undefined;
      const bKey = `${pCand.seatId}:${pCand.text}|${rCand ? `${rCand.seatId}:${rCand.text}` : ''}`;
      if (bKey !== this.lastBroadcastBanterKey) {
        this.lastBroadcastBanterKey = bKey;
        if (rCand) {
          this.broadcastDirector?.enqueueBanterExchange(pCand, rCand, nowMs);
        } else {
          this.broadcastDirector?.enqueueBanter(pCand, nowMs);
        }
      }
    }

    // 8. Crazy Eights 1-card danger tension pulse
    if (visual.oneCardDangerSeats && visual.oneCardDangerSeats.length > 0) {
      this.broadcastDirector?.setTension(0.65, 420);
    }

    // 9. Old Maid Auto `eyes_over_cards` Psychological Close-Up on Human Pluck Turn
    const tcActive = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
    const cameraIntensity = getCameraIntensity(this.save);
    const omPluckDonor =
      this.config.gameId === 'old_maid' &&
      visual.phase === 'playing' &&
      visual.isHumanTurn &&
      !this.activeShowdownSummary &&
      !(visual.holdableOldMaidPairCount && visual.holdableOldMaidPairCount > 0)
        ? visual.rivals.find((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0) ?? null
        : null;
    if (omPluckDonor && !tcActive && cameraIntensity !== 'steady') {
      const donorCompass = omPluckDonor.seatCompass ?? omPluckDonor.compass ?? 'north';
      const donorKey = `${omPluckDonor.playerId}:${donorCompass}`;
      const alreadyFramingDonor =
        this.oldMaidEyesOverCardsDonor === donorKey &&
        director?.getShotState?.().activePreset === 'eyes_over_cards';
      if (!alreadyFramingDonor) {
        this.oldMaidEyesOverCardsDonor = donorKey;
        director?.setShot?.({
          preset: 'eyes_over_cards',
          focusSeatOrId: donorCompass,
          blendMs: 360,
          holdMs: 0,
        });
      }
    } else if (this.oldMaidEyesOverCardsDonor !== null) {
      this.oldMaidEyesOverCardsDonor = null;
      if (
        !tcActive &&
        !this.activeShowdownSummary &&
        director?.getShotState?.().activePreset === 'eyes_over_cards'
      ) {
        director.releaseCamera(320);
      }
    }

    // 10. Distinct Per-Game TV Show Broadcast Bug & Vibe Identity
    this.broadcastDirector?.setGameBug(
      buildBroadcastGameBug(visual, {
        oldMaidEyesOverCardsActive: Boolean(omPluckDonor && !tcActive),
      }),
    );

    this.renderBroadcastHud();
  }

  private resolveActiveCpuCompass(): SeatCompass {
    if (!this.controller) return 'north';
    const seats = this.controller.getSeats();
    const activeCpu = seats.find((s) => !s.isHuman && s.isActiveTurn);
    return activeCpu?.seatCompass ?? resolveSeatCompass(1, this.config.playerCount);
  }

  private playStepAudioAndFlight(res: StepExecutionResult, seatCompass: SeatCompass): void {
    const hasMeldThump = res.audioEvents.includes('book_thump');
    if (hasMeldThump) {
      void this.audioEngine.playSeatedCardAction('meld', seatCompass);
    } else if (res.useSurfaceCardSlap) {
      void this.audioEngine.playSeatedCardAction('slap', seatCompass);
    } else if (res.useSurfaceCardSlide) {
      void this.audioEngine.playSeatedCardAction('slide', seatCompass);
    }

    if (res.warTieStage?.stage === 'tie_clash') {
      void this.audioEngine.playShowdownStinger('war_tie');
    } else if (res.audioEvents.includes('hook_win')) {
      void this.audioEngine.playShowdownStinger('hook_win');
    }

    for (const ev of res.audioEvents) {
      if (ev === 'book_thump') continue;
      if (ev === 'card_riffle') {
        void this.audioEngine.playDealCascade(
          estimateDealCascadeCount(this.config.gameId),
          scaleMsByGamePace(46, this.save),
        );
        continue;
      }
      void this.audioEngine.play(ev);
    }

    const paceMult = getGamePaceMultiplier(this.save);
    const director = this.tableStage.getDirectorApi?.();
    if (res.flights && res.flights.length > 0) {
      let heroPeelTriggered = false;
      for (const spec of res.flights) {
        this.tableStage.triggerCardFlightSpec(spec, paceMult);
        // Universal Hero Pickup Peel on human stock/pond/blind draws!
        if (!heroPeelTriggered && spec.to === 'human' && spec.from !== 'human') {
          heroPeelTriggered = true;
          director?.triggerHeroPickupPeel?.(
            spec.card,
            spec.from,
            Math.max(220, scaleMsByGamePace(340, this.save)),
          );
        }
      }
    } else if (res.flight) {
      this.tableStage.triggerCardFlight(
        res.flight.card,
        res.flight.faceUp,
        res.flight.from,
        res.flight.to,
        Math.max(220, scaleMsByGamePace(440, this.save)),
      );
      if (res.flight.to === 'human' && res.flight.from !== 'human') {
        director?.triggerHeroPickupPeel?.(
          res.flight.card,
          res.flight.from,
          Math.max(220, scaleMsByGamePace(340, this.save)),
        );
      }
    }
  }

  private activeCpuBeatFloorMs = 260;

  private hastenActiveCpuBeat(): void {
    if (!this.activeCpuBeatWakeup) return;
    // Enforce minimum physical flight floor (>= 260ms on flight beats, 60ms on pre-wake) so tap-to-hasten speeds up dead dwell without 0ms teleport!
    const wake = this.activeCpuBeatWakeup;
    const elapsed = performance.now() - this.activeCpuBeatStartMs;
    const remainingFloor = Math.max(0, this.activeCpuBeatFloorMs - elapsed);
    if (remainingFloor <= 0) {
      this.activeCpuBeatWakeup = null;
      wake();
    } else {
      setTimeout(() => {
        if (this.activeCpuBeatWakeup === wake) {
          this.activeCpuBeatWakeup = null;
          wake();
        }
      }, remainingFloor);
    }
  }

  private awaitCpuBeat(ms: number, token: number, minFloorMs = 260): Promise<void> {
    if (ms <= 0 || token !== this.runToken) return Promise.resolve();
    return new Promise((resolve) => {
      this.activeCpuBeatStartMs = performance.now();
      this.activeCpuBeatFloorMs = minFloorMs;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (this.activeCpuBeatWakeup === finish) {
          this.activeCpuBeatWakeup = null;
        }
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.activeCpuBeatWakeup = finish;
    });
  }

  private async driveCpuTurnsIfNeeded(token: number): Promise<void> {
    if (
      !this.controller ||
      token !== this.runToken ||
      this.cpuLoopActive ||
      this.isResolving ||
      this.isFolioOpen
    ) {
      return;
    }

    if (this.controller.isRoundOrMatchOver()) {
      this.openPostHandCeremony();
      return;
    }

    this.cpuLoopActive = true;
    this.cpuLoopOwnerToken = token;
    this.markCpuLoopProgress();
    const director = this.tableStage.getDirectorApi?.();
    if (this.controller.isCpuTurn()) {
      director?.setRivalTurnHandDip?.(true);
    }

    try {
      // Give human player's own flight a clean beat to land before the first CPU wakes up!
      if (this.controller.isCpuTurn()) {
        this.isResolving = true;
        const openingWaitMs = scaleMsByGamePace(this.controller.getRecommendedCpuPreLeadMs(), this.save);
        await this.awaitCpuBeat(openingWaitMs, token, 90);
        this.markCpuLoopProgress();
        if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
      }

      let safetyIterations = 0;
      while (
        this.controller &&
        token === this.runToken &&
        !this.isFolioOpen &&
        this.controller.isCpuTurn()
      ) {
        safetyIterations += 1;
        this.cpuStepSeq += 1;
        const currentStepSeq = this.cpuStepSeq;
        if (safetyIterations > 96) {
          console.warn('[ClassicsApp] CPU turn loop exceeded safety iteration bound — forcing recovery.');
          this.controller.recoverStuckCpuTurnFallback();
          break;
        }
        this.isResolving = true;
        this.clearSlowPlayNeedleTimer();
        director?.setRivalTurnHandDip?.(true);

        let stepRes: StepExecutionResult;
        const cpuCompass = this.resolveActiveCpuCompass();
        let timing: HumanTimingDecisionSpec | null = null;
        try {
          // Beat 1: Human-like Entropy-Driven Deliberation, Thinking Fidgets, Motivated Camera & Parallel Bystanders
          const activeCpuId = this.controller.getActiveCpuPlayerId() ?? null;
          const activeMascotId = this.controller.getActiveCpuMascotId();
          const pacePreset = getPacePreset(this.save);
          timing = this.controller.evaluateHumanTimingDecision(
            pacePreset,
            this.controller.getHumanTempoEmaMs(),
          );
          const drama = this.controller.evaluateActiveCpuDecisionDrama();
          const nowMs = performance.now();

          this.broadcastDirector?.watchdog.startBeat(
            `cpu-${token}-${safetyIterations}`,
            timing.leaseMs,
            nowMs,
          );
          this.markCpuLoopProgress(timing.leaseMs);
          this.broadcastDirector?.banterQueue.advanceTurn();

          // Dispatch parallel bystander micro-reactions while active rival deliberates
          if (timing.bystanderReactions.length > 0 && director?.triggerBystanderReaction) {
            for (const br of timing.bystanderReactions) {
              director.triggerBystanderReaction(
                br.seatId,
                mapBystanderExprToDirector(br.expr),
                br.delayMs,
                br.durationMs,
              );
            }
          }

          // Drive physical thinking fidgets + studio foley on dramatic tanks
          if (activeCpuId) {
            director?.setRivalThinkingFidget?.(
              activeCpuId,
              timing.decisionEntropy,
              timing.falsePull,
            );
          }

          // Active Portrait TV Camera Storytelling vs. Landscape CinemaScope Framing:
          // - Portrait: actively glides onto the thinking/bantering rival (`eyes_over_cards`, 360ms)
          //   in 'balanced' & 'cinema' modes (anti-nausea hold guarded; calm in 'steady').
          // - Landscape: preserves wide CinemaScope view with subtle Tier 1 lateral leans (dramatic close-in only on tanks).
          if (activeCpuId && this.broadcastDirector && director) {
            if (timing.tier === 'dramatic') {
              const tankFoley = pickTankFoleyForMascot(activeMascotId);
              void this.audioEngine.play(tankFoley, { gain: 0.78 });
            }
            const dec = this.broadcastDirector.requestPortraitRivalFocus(
              {
                focusSeatOrId: activeCpuId,
                seatCompass: cpuCompass,
                isDramatic: timing.tier === 'dramatic',
                blendMs: 360,
                holdMs: Math.min(1800, Math.max(920, timing.thinkMs + 480)),
              },
              nowMs,
            );
            if (dec.accepted && dec.shotRequest) {
              director.setShot(dec.shotRequest);
            }
          }

          const omProwlTarget =
            this.config.gameId === 'old_maid' ? this.controller.getOldMaidCpuPreviewTarget() : null;
          const effectiveThinkMs = Number.isFinite(timing.thinkMs)
            ? timing.thinkMs
            : Number.isFinite(drama.thinkMs)
              ? drama.thinkMs
              : 420;

          if (
            timing.tier === 'dramatic' ||
            drama.tier === 'big_decision' ||
            (omProwlTarget && omProwlTarget.donorHandCount > 1)
          ) {
            if (omProwlTarget) {
              const decoySlot =
                omProwlTarget.donorHandCount > 1
                  ? (omProwlTarget.chosenSlot +
                      Math.max(1, Math.floor(omProwlTarget.donorHandCount / 2))) %
                    omProwlTarget.donorHandCount
                  : omProwlTarget.chosenSlot;
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, decoySlot);
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.initialPosture,
              true,
              false,
            );
            this.renderScreen();
            const rawSplit = Number.isFinite(drama.glanceUpSplitFrac)
              ? Math.max(0.25, Math.min(0.75, drama.glanceUpSplitFrac))
              : 0.52;
            const phase1Ms = Math.max(160, Math.round(effectiveThinkMs * rawSplit));
            await this.awaitCpuBeat(phase1Ms, token, 70);
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;

            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
              void this.audioEngine.playSeatedCardAction('slide', this.resolveActiveCpuCompass());
            }
            this.controller.setCpuDeliberationState(
              activeCpuId,
              drama.hesitationPosture,
              true,
              false,
            );
            this.renderScreen();
            const phase2Ms = Math.max(120, Math.round(effectiveThinkMs * (1 - rawSplit)));
            await this.awaitCpuBeat(phase2Ms, token, 60);
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          } else {
            if (omProwlTarget) {
              this.controller.setOldMaidProwlSlot(omProwlTarget.donorId, omProwlTarget.chosenSlot);
            }
            this.controller.setCpuDeliberationState(activeCpuId, drama.initialPosture, false, false);
            this.renderScreen();
            const preWakeMs = Math.max(110, Math.round(effectiveThinkMs));
            await this.awaitCpuBeat(preWakeMs, token, 60);
            this.markCpuLoopProgress(timing.leaseMs);
            if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          }

          // Beat 2: Execute single distinct tabletop beat + launch physical 3D card flights
          if (activeCpuId) {
            director?.setRivalThinkingFidget?.(activeCpuId, 0, false);
          }
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.stepCpuTurn({ splitLiveBeats: true });
        } catch (err) {
          console.error('[ClassicsApp] CPU turn step error — recovering safely:', err);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          this.controller.setOldMaidProwlSlot(null);
          this.controller.setCpuDeliberationState(null);
          stepRes = this.controller.recoverStuckCpuTurnFallback();
        }

        this.markCpuLoopProgress(timing?.leaseMs);
        this.playStepAudioAndFlight(stepRes, cpuCompass);
        this.dispatchDirectorBeats(stepRes.directorBeats);
        this.renderScreen();

        // Card-Landing Camera Handoff: glide smoothly from the releasing rival straight onto the felt
        // (`macro_felt` on high-impact clashes/steals/books/tricks, or Hero Table on routine landings)!
        if (this.broadcastDirector && director) {
          const isHighImpactLanding = Boolean(
            stepRes.completedTrickHold ||
              stepRes.warTieStage?.active ||
              stepRes.audioEvents.includes('book_thump') ||
              stepRes.directorBeats?.some(
                (b) =>
                  b.kind === 'hearts_queen_drop' ||
                  b.kind === 'war_tie_buildup' ||
                  b.kind === 'war_spoils_reveal' ||
                  b.kind === 'gofish_caught_on_line' ||
                  b.kind === 'gin_knock',
              ),
          );
          const landingToken = token;
          const landingStepSeq = currentStepSeq;
          setTimeout(() => {
            if (
              landingToken !== this.runToken ||
              landingStepSeq !== this.cpuStepSeq ||
              this.mode !== 'table' ||
              this.isFolioOpen ||
              this.activeShowdownSummary ||
              this.oldMaidEyesOverCardsDonor !== null ||
              !this.broadcastDirector
            ) {
              return;
            }
            const landDec = this.broadcastDirector.requestCardLandingFocus(
              {
                isHighImpact: isHighImpactLanding,
                blendMs: isHighImpactLanding ? 280 : 320,
                holdMs: isHighImpactLanding ? 840 : 0,
              },
              performance.now(),
            );
            if (!landDec.accepted) return;
            if (isHighImpactLanding && landDec.shotRequest) {
              director.setShot(landDec.shotRequest);
            } else {
              director.releaseCamera(320);
            }
          }, Math.min(160, Math.max(90, scaleMsByGamePace(140, this.save))));
        }

        if (stepRes.completedTrickHold) {
          // Wait for 4th trick card flight to land on the compass diamond before starting trick-read hold!
          await this.awaitCpuBeat(Math.max(240, scaleMsByGamePace(360, this.save)), token);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
          await this.resolveCompletedTrickHoldIfNeeded(stepRes, token);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        } else {
          // Beat 3: Overlapped Snap-Flow — low-entropy forced moves trim dead trailing dwell cleanly!
          const rawDwell = stepRes.recommendedDwellMs ?? 820;
          const overlapTrim = timing?.tier === 'snap' ? timing.overlapTailMs : Math.round((timing?.overlapTailMs ?? 0) * 0.45);
          const minFloor = timing?.tier === 'snap' ? 300 : 480;
          const dwellMs = Math.max(
            minFloor,
            scaleMsByGamePace(Math.max(260, rawDwell - overlapTrim), this.save),
          );
          await this.awaitCpuBeat(dwellMs, token);
          this.markCpuLoopProgress(timing?.leaseMs);
          if (!this.controller || token !== this.runToken || this.isFolioOpen) return;
        }

        if (this.controller.isRoundOrMatchOver()) {
          this.isResolving = true;
          await this.delay(scaleMsByGamePace(640, this.save));
          if (token === this.runToken) {
            this.isResolving = false;
            if (!this.isFolioOpen) {
              this.openPostHandCeremony();
            }
          }
          return;
        }
      }
    } finally {
      if (this.cpuLoopOwnerToken === token) {
        this.cpuLoopActive = false;
        this.cpuLoopOwnerToken = 0;
        this.isResolving = false;
        this.broadcastDirector?.watchdog.completeBeat();
        director?.setRivalTurnHandDip?.(false);
        if (!this.controller || !this.controller.isCpuTurn()) {
          this.lastCpuProgressAtMs = 0;
          this.humanTurnStartedAtMs = performance.now();
          const tcNow = Boolean(this.broadcastDirector?.tableCam.getSnapshot().active);
          if (
            !tcNow &&
            !this.activeShowdownSummary &&
            !this.oldMaidEyesOverCardsDonor &&
            director?.getShotState?.().isDirectorOwned
          ) {
            director.releaseCamera(280);
          }
        }
        this.controller?.setOldMaidProwlSlot(null);
        this.controller?.setCpuDeliberationState(null);
        if (token === this.runToken && !this.isFolioOpen && this.mode === 'table') {
          this.renderScreen();
        }
      }
    }
  }

  private openPostHandCeremony(options?: { forceCompleted?: boolean }): void {
    if (!this.controller) return;
    this.activePopover = null;
    this.clearActivePileSplay();
    const summary = this.controller.getPostHandSummary(options);
    this.activeShowdownSummary = summary;
    const isComplete = Boolean(summary.isHandComplete);

    if (isComplete) {
      const ginOutcome = summary.ginShowdown?.outcome ?? '';
      if (/undercut/i.test(ginOutcome)) {
        void this.audioEngine.playShowdownStinger('undercut');
      } else if (/gin/i.test(ginOutcome)) {
        void this.audioEngine.playShowdownStinger('gin');
      } else if (
        summary.gameId === 'hearts' &&
        /moon/i.test(`${summary.headline} ${summary.subheadline}`)
      ) {
        void this.audioEngine.playShowdownStinger('shoot_moon');
      } else {
        void this.audioEngine.playShowdownStinger('hand_win');
      }
    } else {
      void this.audioEngine.play('scorepad_pencil');
    }

    const recordKey = `${summary.gameId}-${summary.handNumber}-${summary.isMatchOver}`;
    let newlyUnlocked: string[] = [];

    if (isComplete && !this.recordedHandKeys.has(recordKey)) {
      this.recordedHandKeys.add(recordKey);
      const gfPair = this.controller.getGoFishAnalyticsPair();
      if (gfPair) {
        const outcome = recordHandCompletion(gfPair.state, gfPair.analysis, 'human');
        this.save = outcome.save;
        newlyUnlocked = outcome.newlyUnlockedAchievements;
      } else if (summary.isMatchOver) {
        const outcome = recordUniversalMatchCompletion(
          summary.gameId,
          summary.winnerId === 'human',
          this.config.playerCount,
        );
        this.save = outcome.save;
        newlyUnlocked = outcome.newlyUnlockedAchievements;
      }
    }

    // Retire the cream HTML parchment spreadsheet! Keep live 3D table & splayed cards 100% visible,
    // and hide foreground hand completely so ZERO old hand tops peek beneath the Showdown dock!
    this.clearGinShowdownTimers();
    this.getTableStageExt().setHandVisible?.(false);
    const visual = this.controller.getVisualState();
    const director = this.tableStage.getDirectorApi?.();
    const ginSeq =
      summary.gameId === 'gin_rummy' && isComplete ? visual.ginShowdownSequence : null;
    director?.setRivalTurnHandDip?.(false);
    if (ginSeq) {
      // Gin Rummy 3-Beat Tabletop Showdown Sequence in overhead `table_cam`!
      director?.setShot?.({
        preset: 'table_cam',
        blendMs: 380,
        holdMs: 0,
      });
      director?.setFeltTacticalBloom?.(true);
      const sdToken = this.runToken;
      const nowMs = performance.now();
      const beat1Badge =
        ginSeq.outcome === 'big_gin'
          ? 'BIG GIN!'
          : ginSeq.outcome === 'gin'
            ? 'GIN!'
            : 'KNOCK!';
      this.broadcastDirector?.showChyron(
        {
          badge: beat1Badge,
          detail: `${ginSeq.knockerName}: ${ginSeq.knockerDwPts} DW`,
          tone: 'gold',
          priority: 'P0',
          durationMs: 1400,
        },
        nowMs,
      );
      void this.audioEngine.play('card_slide');

      this.ginShowdownTimers.push(
        setTimeout(() => {
          if (sdToken !== this.runToken || this.mode !== 'table') return;
          const layoffChips = ginSeq.defenderLayoffs
            .slice(0, 4)
            .map((l) => formatShortCardChip(l.card))
            .join(' ');
          this.broadcastDirector?.showChyron(
            {
              badge: ginSeq.defenderLayoffs.length > 0 ? 'LAYOFFS' : 'DEFENDER',
              detail:
                ginSeq.defenderLayoffs.length > 0
                  ? `${ginSeq.defenderName}: ${layoffChips}`
                  : `${ginSeq.defenderName}: ${ginSeq.defenderFinalDwPts} DW`,
              tone: ginSeq.defenderLayoffs.length > 0 ? 'emerald' : 'neutral',
              priority: 'P0',
              durationMs: 1400,
            },
            performance.now(),
          );
          void this.audioEngine.play('card_slide', { pitchJitter: 0.08 });
          this.renderBroadcastHud();
        }, scaleMsByGamePace(560, this.save)),
      );

      this.ginShowdownTimers.push(
        setTimeout(() => {
          if (sdToken !== this.runToken || this.mode !== 'table') return;
          const isUndercut = ginSeq.outcome === 'undercut';
          this.broadcastDirector?.showChyron(
            {
              badge: isUndercut ? 'UNDERCUT!' : beat1Badge,
              detail: `+${ginSeq.netPointsAwarded} pts awarded`,
              tone: isUndercut ? 'crimson' : 'gold',
              priority: 'P0',
              durationMs: 2200,
            },
            performance.now(),
          );
          if (isUndercut || ginSeq.outcome === 'gin' || ginSeq.outcome === 'big_gin') {
            director?.triggerCameraMicroJolt?.(4, 120);
          }
          this.renderBroadcastHud();
        }, scaleMsByGamePace(1120, this.save)),
      );
    } else {
      director?.setShot?.({
        preset: 'table_cam',
        blendMs: 420,
        holdMs: 0,
      });
      director?.setFeltTacticalBloom?.(true);
    }
    this.broadcastDirector?.setTension(0, 320);

    const bcSummary =
      visual.postHandBroadcastSummary ?? this.controller.getPostHandBroadcastSummary();

    const standings: BroadcastShowdownStanding[] = summary.standings.map((st) => ({
      name: st.name,
      score: st.score,
      deltaText: st.deltaText || undefined,
      isWinner: st.isWinner,
    }));

    const curve = bcSummary?.winProbCurve ?? [];
    const goFishFrames = summary.goFishCoaching?.replayFrames ?? [];

    let turningPoint: XRayTurningPoint | null = null;
    if (bcSummary?.turningPoint) {
      const tp = bcSummary.turningPoint;
      const tpIdx = curve.findIndex((c) => c.isTurningPoint);
      const afterPct =
        tpIdx >= 0
          ? Math.round(curve[tpIdx].humanWinPct)
          : Math.min(99, Math.max(1, 50 + Math.round(tp.swingPct)));
      const beforePct =
        tpIdx > 0
          ? Math.round(curve[tpIdx - 1].humanWinPct)
          : Math.min(99, Math.max(1, afterPct - Math.round(tp.swingPct)));
      const actorStanding = summary.standings.find((s) => s.playerId === tp.actorId);
      const actorRival = visual.rivals.find((r) => r.playerId === tp.actorId);
      turningPoint = {
        turnNumber: Math.max(1, tp.seq || tpIdx + 1),
        beforeWinPct: beforePct,
        afterWinPct: afterPct,
        actorName: actorStanding?.name ?? actorRival?.name ?? 'Table',
        actorMascotId: actorRival?.mascotId,
        summary: `${tp.headline} — ${tp.subline}`,
      };
    }

    const bluffConfessions: XRayBluffConfession[] = (bcSummary?.bluffConfessions ?? []).map(
      (bc) => ({
        mascotId: bc.mascotId,
        speakerName: bc.actorName,
        wasBluff: true,
        caption: bc.line,
      }),
    );

    const revealedHands: BroadcastShowdownRevealedHand[] = [];
    const meldGroupsBySeat = (
      bcSummary as
        | (typeof bcSummary & {
            meldGroupsBySeat?: Record<
              string,
              {
                melds?: Card[][];
                layoffs?: Card[];
                deadwood?: Card[];
                deadwoodPts?: number;
              }
            >;
          })
        | null
        | undefined
    )?.meldGroupsBySeat;

    const calcDeadwoodPts = (cards: Card[] | undefined): number | undefined => {
      if (!cards) return undefined;
      return cards.reduce((acc, c) => acc + (c.rank === 14 ? 1 : Math.min(10, c.rank)), 0);
    };

    if (bcSummary?.revealedHands) {
      for (const [seatId, cards] of Object.entries(bcSummary.revealedHands)) {
        if (!cards || cards.length === 0) continue;
        const rival = visual.rivals.find((r) => r.playerId === seatId);
        const st = summary.standings.find((s) => s.playerId === seatId);
        const seatName = rival?.name ?? st?.name ?? seatId;
        const mg = meldGroupsBySeat?.[seatId];

        let meldGroups: string[][] | undefined = mg?.melds?.map((g) => g.map(formatShortCardChip));
        let layoffs: string[] | undefined = mg?.layoffs?.map(formatShortCardChip);
        let deadwood: string[] | undefined = mg?.deadwood?.map(formatShortCardChip);
        let deadwoodPts: number | undefined = mg?.deadwoodPts ?? calcDeadwoodPts(mg?.deadwood);

        // Fallback to `summary.ginShowdown` meld/deadwood groupings when `meldGroupsBySeat` isn't attached
        if (!meldGroups && summary.ginShowdown) {
          const gs = summary.ginShowdown;
          const seatNorm = seatName.trim().toLowerCase();
          if (seatNorm === gs.knockerName.trim().toLowerCase()) {
            meldGroups = gs.knockerMelds;
            deadwood = gs.knockerDeadwood;
            deadwoodPts = gs.knockerDeadwoodPts;
          } else if (seatNorm === gs.defenderName.trim().toLowerCase()) {
            meldGroups = gs.defenderMelds;
            layoffs = gs.defenderLayoffs;
            deadwood = gs.defenderDeadwood;
            deadwoodPts = gs.defenderNetDeadwoodPts;
          }
        }

        revealedHands.push({
          seatName,
          mascotId: rival?.mascotId,
          cards: cards.map(formatShortCardChip),
          meldGroups,
          layoffs,
          deadwood,
          deadwoodPts,
        });
      }
    }

    const resolveSeatCompassKey = (seatId: string): 'south' | 'north' | 'west' | 'east' => {
      const low = seatId.trim().toLowerCase();
      if (low === 'human' || low === 'south' || low === 'you') return 'south';
      if (low === 'west' || low === 'east' || low === 'north') return low;
      const rival = visual.rivals.find((r) => r.playerId === seatId || r.name.toLowerCase() === low);
      return rival?.compass ?? 'north';
    };

    // Build per-step revealedHands + Graphics-compatible XRayTableSnapshot for live Turn-by-Turn X-Ray rewind!
    const extractSnapshotData = (
      snap: unknown,
      isFinalStep: boolean,
    ): { hands?: BroadcastShowdownRevealedHand[]; xraySnap?: Record<string, unknown> } => {
      if (!snap || typeof snap !== 'object') return {};
      const rec = snap as {
        humanHand?: Card[];
        rivalHands?: Record<string, Card[]>;
        discardTop?: Card | null;
        meldsBySeat?: Record<string, Card[][]>;
        deadwoodBySeat?: Record<string, Card[]>;
        layoffCardIds?: string[];
        revealedHands?: Record<string, Array<Card | string>>;
        hands?: Record<string, Array<Card | string>>;
        handsBySeat?: Record<string, Array<Card | string>>;
      };

      const outHands: BroadcastShowdownRevealedHand[] = [];
      const meldsByCompass: Record<string, Card[][]> = {};
      const deadwoodByCompass: Record<string, Card[]> = {};
      const layoffCardIds: string[] = Array.isArray(rec.layoffCardIds) ? [...rec.layoffCardIds] : [];

      const pushSeatCards = (seatId: string, cards: Card[]) => {
        const comp = resolveSeatCompassKey(seatId);
        const rival = visual.rivals.find((r) => r.playerId === seatId);
        const st = summary.standings.find((s) => s.playerId === seatId);
        const seatName =
          seatId === 'human'
            ? this.save.profile.playerName || 'You'
            : rival?.name ?? st?.name ?? seatId;
        const rawMelds =
          rec.meldsBySeat?.[seatId] ??
          rec.meldsBySeat?.[comp] ??
          (isFinalStep ? meldGroupsBySeat?.[seatId]?.melds : undefined);
        const rawLayoffs = isFinalStep ? meldGroupsBySeat?.[seatId]?.layoffs : undefined;
        const meldedIds = new Set<string>();
        if (rawMelds && rawMelds.length > 0) {
          meldsByCompass[comp] = rawMelds;
          for (const grp of rawMelds) {
            for (const c of grp) meldedIds.add(c.id);
          }
        }
        if (rawLayoffs && rawLayoffs.length > 0) {
          for (const c of rawLayoffs) {
            meldedIds.add(c.id);
            layoffCardIds.push(c.id);
          }
        }
        const dwCards =
          (isFinalStep ? meldGroupsBySeat?.[seatId]?.deadwood : undefined) ??
          cards.filter((c) => !meldedIds.has(c.id));
        if (dwCards.length > 0) {
          deadwoodByCompass[comp] = dwCards;
        }
        outHands.push({
          seatName,
          mascotId: rival?.mascotId,
          cards: cards.map(formatShortCardChip),
          meldGroups: rawMelds && rawMelds.length > 0 ? rawMelds.map((g) => g.map(formatShortCardChip)) : undefined,
          layoffs: rawLayoffs && rawLayoffs.length > 0 ? rawLayoffs.map(formatShortCardChip) : undefined,
          deadwood: rawMelds && rawMelds.length > 0 ? dwCards.map(formatShortCardChip) : undefined,
          deadwoodPts: rawMelds && rawMelds.length > 0 ? calcDeadwoodPts(dwCards) : undefined,
        });
      };

      if (Array.isArray(rec.humanHand) || (rec.rivalHands && typeof rec.rivalHands === 'object')) {
        if (Array.isArray(rec.humanHand) && rec.humanHand.length > 0) {
          pushSeatCards('human', rec.humanHand);
        }
        if (rec.rivalHands && typeof rec.rivalHands === 'object') {
          for (const [seatId, cards] of Object.entries(rec.rivalHands)) {
            if (Array.isArray(cards) && cards.length > 0) {
              pushSeatCards(seatId, cards);
            }
          }
        }
      } else {
        const rawMap = rec.revealedHands ?? rec.hands ?? rec.handsBySeat;
        if (rawMap && typeof rawMap === 'object') {
          for (const [seatId, rawCards] of Object.entries(rawMap)) {
            if (!Array.isArray(rawCards)) continue;
            const rival = visual.rivals.find((r) => r.playerId === seatId);
            const st = summary.standings.find((s) => s.playerId === seatId);
            outHands.push({
              seatName: rival?.name ?? st?.name ?? seatId,
              mascotId: rival?.mascotId,
              cards: rawCards.map((c) => (typeof c === 'string' ? c : formatShortCardChip(c))),
            });
          }
        }
      }

      const hasXrayFields =
        rec.discardTop !== undefined ||
        Object.keys(meldsByCompass).length > 0 ||
        Object.keys(deadwoodByCompass).length > 0 ||
        Boolean(rec.deadwoodBySeat);

      const xraySnap = hasXrayFields
        ? {
            discardTop: rec.discardTop,
            meldsBySeat: Object.keys(meldsByCompass).length > 0 ? meldsByCompass : undefined,
            deadwoodBySeat:
              Object.keys(deadwoodByCompass).length > 0
                ? deadwoodByCompass
                : rec.deadwoodBySeat,
            layoffCardIds: layoffCardIds.length > 0 ? layoffCardIds : undefined,
          }
        : undefined;

      return {
        hands: outHands.length > 0 ? outHands : undefined,
        xraySnap,
      };
    };

    const recordedSnaps = this.handReplaySnapshots;
    const mapRecordedForStep = (
      idx: number,
      totalSteps: number,
    ): { hands?: BroadcastShowdownRevealedHand[]; snapshot?: unknown } => {
      if (recordedSnaps.length === 0) return {};
      if (idx === totalSteps - 1 && revealedHands.length > 0) {
        return {
          hands: revealedHands,
          snapshot: recordedSnaps[recordedSnaps.length - 1]?.snapshot,
        };
      }
      const mappedIdx =
        totalSteps <= 1
          ? recordedSnaps.length - 1
          : Math.min(
              recordedSnaps.length - 1,
              Math.floor((idx / Math.max(1, totalSteps - 1)) * (recordedSnaps.length - 1)),
            );
      const rec = recordedSnaps[mappedIdx];
      return rec ? { hands: rec.hands, snapshot: rec.snapshot } : {};
    };

    const replaySteps: XRayReplayStep[] =
      curve.length > 0
        ? curve.map((pt, idx) => {
            const isFinal = idx === curve.length - 1;
            const ptSnap = (pt as typeof pt & { tableSnapshot?: unknown }).tableSnapshot;
            const snapData = extractSnapshotData(ptSnap, isFinal);
            const fallbackRec = snapData.hands ? {} : mapRecordedForStep(idx, curve.length);
            return {
              turnNumber: pt.step || idx + 1,
              label: pt.label ?? `Turn ${pt.step || idx + 1}`,
              winPct: Math.round(pt.humanWinPct),
              isTurningPoint: pt.isTurningPoint,
              revealedHands:
                isFinal && revealedHands.length > 0
                  ? revealedHands
                  : snapData.hands ?? fallbackRec.hands,
              tableSnapshot: snapData.xraySnap ?? fallbackRec.snapshot,
            };
          })
        : goFishFrames.map((f, idx) => ({
            turnNumber: f.turnNumber || idx + 1,
            label: f.message,
            winPct: 50,
            isTurningPoint: idx === goFishFrames.length - 1,
            revealedHands:
              f.humanHandLabels && f.humanHandLabels.length > 0
                ? [
                    {
                      seatName: this.save.profile.playerName || 'You',
                      cards: f.humanHandLabels,
                    },
                  ]
                : undefined,
            tableSnapshot: mapRecordedForStep(idx, goFishFrames.length).snapshot,
          }));

    let ginBreakdown: BroadcastShowdownGinBreakdown | null = null;
    if (summary.ginShowdown) {
      const gs = summary.ginShowdown;
      ginBreakdown = {
        outcome: gs.outcome,
        knockerLabel: `${gs.knockerName}: ${gs.knockerDeadwoodPts} DW`,
        defenderLabel: `${gs.defenderName}: ${gs.defenderNetDeadwoodPts} DW`,
        layoffsLabel:
          gs.defenderLayoffs.length > 0 ? gs.defenderLayoffs.join(' ') : undefined,
      };
    }

    const showdownState: BroadcastShowdownState = {
      active: true,
      winnerLabel: summary.headline,
      scoreSummary: summary.subheadline,
      canDealNextHand: isComplete,
      xrayOpen: false,
      turningPoint,
      bluffConfessions,
      replaySteps,
      selectedReplayIndex: Math.max(0, replaySteps.length - 1),
      isMatchOver: Boolean(summary.isMatchOver),
      showMatchActions: true,
      fourColorSuits: getFourColorSuitMode(this.save) || getDeckDef(this.config.deckId).fourColor,
      standings,
      revealedHands,
      ginBreakdown,
      newlyUnlockedTitles: newlyUnlocked,
    };

    this.modalRoot.classList.remove('is-open', 'is-inspecting');
    this.modalRoot.innerHTML = '';
    if (typeof document !== 'undefined') {
      document.body.classList.remove('has-modal-open', 'has-popover-open');
    }
    this.postHandHandle = null;
    this.broadcastDirector?.setShowdownState(showdownState);
    this.renderBroadcastHud();
    this.renderTableChromeOnly(visual);
  }

  private handleTableKeyboardFocus(cue: KeyboardFocusCue | null): void {
    this.tableStage.setKeyboardFocusCue(cue);
    if (this.mode !== 'table' || !this.controller) return;
    const pill = this.uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
    if (!pill || pill.classList.contains('is-rejection')) return;
    if (cue?.scope === 'table' && cue.cardTarget?.kind === 'hand_card') {
      const preview = this.controller.previewCardAction(cue.cardTarget.key);
      if (preview) {
        pill.textContent = preview.canCommit
          ? `${preview.actionLabel} — ${preview.detailLabel}`
          : `${preview.actionLabel}: ${preview.detailLabel}`;
        pill.dataset.selectedCardId = preview.cardId;
        pill.dataset.previewAction = preview.actionLabel;
        return;
      }
    }
    const vis = this.controller.getVisualState();
    const fallback = vis.diegeticPrompt || vis.scorepad.footerPrompt || '';
    if (fallback) {
      pill.textContent = fallback;
    }
  }

  private buildTableChromeState(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): ParlorTableChromeState {
    const hoverPreview =
      this.hoveredHandCard && this.controller
        ? this.controller.previewCardAction(this.hoveredHandCard.cardId)
        : null;
    const showdownActive = Boolean(
      this.activeShowdownSummary ||
        this.broadcastDirector?.getRenderState(performance.now()).showdown?.active,
    );
    const directorPreset = this.tableStage.getDirectorApi?.()?.getShotState?.().activePreset;
    const camMode = this.tableStage.getCameraMode();
    const camFocus = this.tableStage.getCameraFocusState();
    const tableCamActive = Boolean(
      this.broadcastDirector?.tableCam.getSnapshot().active ||
        (!showdownActive &&
          (directorPreset === 'table_cam' ||
            directorPreset === 'showdown_overhead' ||
            directorPreset === 'macro_felt' ||
            (camFocus?.cameraMode as string | undefined) === 'table_cam')),
    );
    const isOverheadOrTableCam = Boolean(
      tableCamActive ||
        (!showdownActive && (camMode === 'topdown' || camFocus?.cameraMode === 'topdown')),
    );
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-table-cam-active', isOverheadOrTableCam);
      document.body.classList.toggle('is-hand-hidden-table-cam', tableCamActive);
    }
    return {
      visual,
      stagedCard: this.stagedHandCard,
      hoverPreview,
      activePopover: this.activePopover,
      activeHint: this.activeStructuredHint,
      lastCompletedTrick: this.lastCompletedTrickSnapshot,
      handedness: getHandedness(this.save),
      fourColorSuits: getFourColorSuitMode(this.save),
      cameraMode: camMode,
      hasCustomCameraOrbit: this.tableStage.hasCustomCameraOrbit(),
      seatProjections: this.tableStage.getSeatScreenProjections(),
      handCardBounds: this.tableStage.getHandCardScreenBounds(),
      tableStackBounds: this.tableStage.getTableStackScreenBounds(),
      cameraFocusState: camFocus,
      useBroadcastHud: Boolean(this.broadcastChrome),
      showdownActive,
      tableCamActive,
    };
  }

  private syncLiveCameraChrome(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): void {
    syncLiveCameraProjectionChrome(this.uiRoot, this.buildTableChromeState(visual));
  }

  private renderTableChromeOnly(
    visual: ReturnType<MultiGameController['getVisualState']>,
  ): void {
    renderParlorTableChrome(
      this.uiRoot,
      this.buildTableChromeState(visual),
      {
        onReturnLobby: () => {
          void this.audioEngine.play('ui_click');
          this.requestReturnToLobbyFromTable();
        },
        onOpenFolio: (tab) => {
          void this.audioEngine.play('scorepad_pencil');
          this.openParlorFolio(tab);
        },
        onCycleSort: () => this.handleCycleSort(),
        onTogglePairsPopover: () => this.handleTogglePairsPopover(),
        onToggleHintPopover: () => this.handleToggleHintPopover(),
        onUndo: () => this.handleUndo(),
        onToggleLogPopover: () => this.handleToggleLogPopover(),
        onClosePopover: () => {
          this.activePopover = null;
          this.renderScreen();
        },
        onClaimTram: () =>
          void this.handleUserResult(this.controller?.claimRemainingTricks() ?? null),
        onHandCard: (key) =>
          void this.handleUserResult(this.controller?.handleHandCardClick(key) ?? null),
        onCommitHandCard: (key) =>
          void this.handleUserResult(this.commitHandCardImmediate(key)),
        onPond: () => void this.handleUserResult(this.controller?.handlePondClick() ?? null),
        onPrimaryCoin: () =>
          void this.handleUserResult(this.controller?.handlePrimaryCoinClick() ?? null),
        onRivalSeat: (id) =>
          void this.handleUserResult(this.controller?.handleRivalSeatClick(id) ?? null),
        onRivalBlindSlot: (id, slot) =>
          void this.handleUserResult(
            this.controller?.handleRivalBlindSlotClick(id, slot) ?? null,
          ),
        onWildSuit: (suit) =>
          void this.handleUserResult(this.controller?.handleWildSuitClick(suit) ?? null),
        onCenterCard: (actionId) =>
          void this.handleUserResult(this.controller?.handleCenterCardClick(actionId) ?? null),
        onTableStack: (actionId) => {
          if (actionId.startsWith('inspect:')) {
            this.handleTogglePairsPopover();
            return;
          }
          void this.handleUserResult(this.controller?.handleTableStackClick(actionId) ?? null);
        },
        onPassEnvelope: () =>
          void this.handleUserResult(this.controller?.handlePassEnvelopeClick() ?? null),
        onHoldAndPass: () =>
          void this.handleUserResult(this.controller?.handleHoldAndPassAfterDraw() ?? null),
        onLayOldMaidPairs: () =>
          void this.handleUserResult(this.controller?.handleLayOldMaidPairs() ?? null),
        onMixOldMaidHand: () =>
          void this.handleUserResult(this.controller?.handleOldMaidDefensiveMix() ?? null),
        onGoFishReply: () =>
          void this.handleUserResult(this.controller?.handleGoFishHumanReply() ?? null),
        onGoFishSlamMeld: (rk) =>
          void this.handleUserResult(this.controller?.handleGoFishSlamMeld(rk) ?? null),
        onWarShuffleDeck: () =>
          void this.handleUserResult(this.controller?.handleWarShuffleDeck() ?? null),
        onGinPassUpcard: () =>
          void this.handleUserResult(this.controller?.handleGinPassUpcard() ?? null),
        onQuickReaction: (reaction: HumanQuickReactionId) => {
          const res = this.controller?.triggerHumanQuickReaction(reaction) ?? null;
          if (!res) return;
          this.playStepAudioAndFlight(res, 'south');
          this.dispatchDirectorBeats(res.directorBeats);
          this.renderScreen();
        },
        onCycleCameraView: () => {
          void this.audioEngine.play('ui_click');
          const nextMode = this.tableStage.cycleCameraMode();
          this.handleUpdateProfile({ cameraMode: nextMode });
          if (this.mode === 'table') this.renderScreen();
        },
        onResetCameraView: () => {
          void this.audioEngine.play('ui_click');
          this.tableStage.resetCameraView();
          if (this.mode === 'table' && this.controller) {
            this.syncLiveCameraChrome(this.controller.getVisualState());
          }
        },
        onFocusSeatCue: (compass) => {
          void this.audioEngine.play('ui_click');
          this.tableStage.focusSeatCompass(compass);
          if (this.mode === 'table' && this.controller) {
            this.syncLiveCameraChrome(this.controller.getVisualState());
          }
        },
        onKeyboardFocus: (cue) => this.handleTableKeyboardFocus(cue),
      },
    );
  }

  private renderScreen(): void {
    this.syncShellAttributes();

    if (this.mode === 'lobby' || !this.controller) {
      this.broadcastChrome?.setVisible(false);
      const savedResume = this.pausedMatchSession
        ? {
            gameId: this.pausedMatchSession.config.gameId,
            gameTitle: getGameDef(this.pausedMatchSession.config.gameId).title,
          }
        : loadResumableMatchMeta();
      const audioSnap = this.audioEngine.getSnapshot();
      renderStartScreenHub(
        this.uiRoot,
        {
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          leadPartnerId: this.partnerLineup[0],
          dailyStreak: this.save.dailyStreak,
          featuredGameId: this.config.gameId,
          resumableMatch: savedResume,
          isMusicPaused: audioSnap.isMusicPaused,
          isMasterMuted: audioSnap.isMasterMuted,
        },
        {
          onSelectGame: (gameId) => {
            void this.audioEngine.play('leather_box_open');
            this.openPregameSetup(gameId);
          },
          onQuickDeal: (gameId) => {
            void this.audioEngine.play('leather_box_open');
            void this.startGameById(gameId);
          },
          onResumeMatch: () => {
            void this.audioEngine.play('leather_box_open');
            void this.resumePausedMatch();
          },
          onToggleMute: () => {
            const muted = this.audioEngine.toggleMasterMuted();
            if (!muted) void this.audioEngine.play('ui_click');
            return muted;
          },
          onToggleMusicPause: () => {
            void this.audioEngine.play('ui_click');
            return this.audioEngine.toggleMusicPaused();
          },
          onOpenFolio: (tab) => {
            void this.audioEngine.play('ui_click');
            this.openParlorFolio(tab);
          },
          onKeyboardFocus: (cue) => this.tableStage.setKeyboardFocusCue(cue),
        },
      );
      return;
    }

    const visual = this.controller.getVisualState();
    this.recordTurnReplaySnapshot(visual);
    this.tableStage.setCustomHandOrder(this.controller.getCustomHandOrder());
    this.tableStage.syncVisualState(visual);
    this.stagedHandCard = this.tableStage.getStagedHandCard();
    this.syncBroadcastVisualTelemetry(visual);
    this.renderTableChromeOnly(visual);
    this.armSlowPlayNeedleTimer();
    this.armEphemeralChromeTimer(visual);
    this.armCpuTurnWatchdog();
  }

  private handleUpdateConfig(patch: Partial<ClubTableConfigWithHouseRules>): void {
    const inLiveMatch = this.mode === 'table' && Boolean(this.controller);

    const normalizedPatch = patch.opponents
      ? { ...patch, opponents: normalizePartnerLineup(patch.opponents, this.partnerLineup) }
      : patch;
    if (normalizedPatch.opponents) {
      this.partnerLineup = normalizedPatch.opponents as [MascotId, MascotId, MascotId];
    }
    if (normalizedPatch.houseRules) {
      this.save = updateHouseRules(normalizedPatch.houseRules);
    }

    if (inLiveMatch) {
      const base = this.stagedFolioConfig ?? this.config;
      this.stagedFolioConfig = {
        ...base,
        ...normalizedPatch,
        opponents: [...this.partnerLineup],
      };
    } else {
      this.config = { ...this.config, ...normalizedPatch, opponents: [...this.partnerLineup] };
    }

    const cosmeticPatch: Partial<
      Pick<ClubTableConfig, 'worldId' | 'deckId' | 'jumboIndex' | 'autoPond'>
    > = {};
    if (normalizedPatch.worldId !== undefined) cosmeticPatch.worldId = normalizedPatch.worldId;
    if (normalizedPatch.deckId !== undefined) cosmeticPatch.deckId = normalizedPatch.deckId;
    if (normalizedPatch.jumboIndex !== undefined)
      cosmeticPatch.jumboIndex = normalizedPatch.jumboIndex;
    if (normalizedPatch.autoPond !== undefined) {
      cosmeticPatch.autoPond = normalizedPatch.autoPond;
      this.explicitAutoPondPref = normalizedPatch.autoPond;
      this.save = updateSaveProfile({ autoPond: normalizedPatch.autoPond });
    }

    if (Object.keys(cosmeticPatch).length > 0) {
      this.config = { ...this.config, ...cosmeticPatch };
      if (this.controller) {
        this.controller.updateThemePreferences(cosmeticPatch);
      }
    }

    this.persistTablePreferences();

    if (
      normalizedPatch.worldId ||
      normalizedPatch.deckId ||
      normalizedPatch.jumboIndex !== undefined ||
      normalizedPatch.opponents
    ) {
      if (normalizedPatch.opponents) {
        this.tableStage.getDirectorApi?.()?.setLobbyPreviewRival?.(this.partnerLineup[0]);
      }
      void this.tableStage.applyTheme({
        worldId: this.config.worldId,
        deckId: this.config.deckId,
        jumboIndex: this.config.jumboIndex,
        partnerPreviewId: this.partnerLineup[0],
        customBackDataUrl: this.customCardBackUrl,
        equippedTrimId: this.save.profile.equippedTrimId,
        fourColorSuits: getFourColorSuitMode(this.save),
      });
      if (normalizedPatch.deckId) {
        const curShowdown = this.broadcastDirector?.getRenderState(performance.now()).showdown;
        if (curShowdown?.active) {
          this.broadcastDirector?.setShowdownState({
            ...curShowdown,
            fourColorSuits:
              getFourColorSuitMode(this.save) || getDeckDef(this.config.deckId).fourColor,
          });
        }
      }
      if (this.mode === 'lobby') {
        this.renderScreen();
      }
    }
    if (normalizedPatch.worldId) {
      void this.audioEngine.setWorld(normalizedPatch.worldId);
    }
  }

  private handleUpdateHouseRules(patch: Partial<HouseRulesOptions>): void {
    this.save = updateHouseRules(patch);
    const nextHouseRules = getHouseRules(this.save);
    this.config = { ...this.config, houseRules: nextHouseRules };
    if (this.stagedFolioConfig) {
      this.stagedFolioConfig = { ...this.stagedFolioConfig, houseRules: nextHouseRules };
    }
  }

  private handleUpdateGameplayOptions(patch: Partial<GameplayOptions>): void {
    this.save = updateGameplayOptions(patch);
    this.syncShellAttributes();

    if (patch.highlightLegalMoves !== undefined) {
      const enabled = getHighlightLegalMoves(this.save);
      this.tableStage.setDimUnplayableCards(enabled);
      this.controller?.setHighlightLegalMoves(enabled);
    }

    if (patch.banterFrequency !== undefined) {
      this.controller?.setBanterFrequency(getBanterFrequency(this.save));
    }

    if (patch.manualTableReplies !== undefined) {
      this.config = { ...this.config, interactiveTableMode: getManualTableReplies(this.save) };
    }

    if (patch.preferredSortMode !== undefined) {
      this.hasExplicitPreferredSort = true;
      this.persistTablePreferences();
      this.tableStage.setCustomHandOrder(null);
      this.controller?.setHandSortMode(patch.preferredSortMode);
    }

    if (patch.fourColorSuitMode !== undefined) {
      const want4Color = getFourColorSuitMode(this.save);
      this.getTableStageExt().setFourColorSuits?.(want4Color);
      // Sync live Showdown X-Ray card ink palette immediately if Showdown is open
      const curShowdown = this.broadcastDirector?.getRenderState(performance.now()).showdown;
      if (curShowdown?.active) {
        this.broadcastDirector?.setShowdownState({
          ...curShowdown,
          fourColorSuits: want4Color || getDeckDef(this.config.deckId).fourColor,
        });
      }
    }

    // Wire all 5 Broadcast Presentation settings cleanly into BroadcastDirector, MultiGameController & AudioEngine
    if (patch.cameraIntensity !== undefined) {
      const ci = getCameraIntensity(this.save);
      this.broadcastDirector?.updatePreferences({ cameraIntensity: ci });
      if (ci === 'steady') {
        this.tableStage.getDirectorApi?.()?.releaseCamera?.(200);
      }
    }
    if (patch.oddsMode !== undefined) {
      const om = getOddsMode(this.save);
      this.broadcastDirector?.updatePreferences({ oddsMode: om });
      this.controller?.setBroadcastOddsMode(om);
    }
    if (patch.pacePreset !== undefined) {
      const pp = getPacePreset(this.save);
      this.broadcastDirector?.updatePreferences({ pacePreset: pp });
      this.controller?.setBroadcastPacePreset(pp);
    }
    if (patch.handedness !== undefined) {
      this.broadcastDirector?.updatePreferences({ handedness: getHandedness(this.save) });
    }
    if (patch.voiceFoleyEnabled !== undefined) {
      this.broadcastDirector?.setVoiceFoleyEnabled(getVoiceFoleyEnabled(this.save));
    }

    if (this.mode === 'table') {
      this.renderBroadcastHud();
    }
    if (!this.isFolioOpen) {
      this.renderScreen();
    }
  }

  private handleUpdateProfile(patch: Partial<ExtendedSaveState['profile']>): void {
    this.save = updateSaveProfile(patch);
    if (patch.playerName !== undefined) {
      this.controller?.updatePlayerName(this.save.profile.playerName);
    }
    this.syncShellAttributes();
    if (patch.qualityTier) {
      this.tableStage.setQualityTier(patch.qualityTier);
    }
    if (patch.cameraMode) {
      this.tableStage.setCameraMode(patch.cameraMode);
    }
    if (patch.layoutMode) {
      this.tableStage.setLayoutMode(patch.layoutMode);
    }
    if ('equippedTrimId' in patch) {
      void this.tableStage.applyTheme({
        worldId: this.config.worldId,
        deckId: this.config.deckId,
        jumboIndex: this.config.jumboIndex,
        customBackDataUrl: this.customCardBackUrl,
        equippedTrimId: this.save.profile.equippedTrimId,
        fourColorSuits: getFourColorSuitMode(this.save),
      });
    }
  }

  private handleUpdateAudio(patch: Partial<ExtendedSaveState['audio']>): void {
    this.save = updateSaveAudio(patch);
    this.audioEngine.applySettings(this.save.audio);
  }

  private openPregameSetup(gameId: GameId): void {
    const def = getGameDef(gameId);
    const variants = getVariantsForGame(gameId);
    const validVariant =
      gameId === this.config.gameId && variants.some((v) => v.id === this.config.variantId)
        ? this.config.variantId
        : variants[0].id;
    const nextCount = def.supportedPlayerCounts.includes(this.config.playerCount)
      ? this.config.playerCount
      : def.supportedPlayerCounts[0];

    this.config = {
      ...this.config,
      gameId,
      variantId: validVariant,
      playerCount: nextCount,
      opponents: [...this.partnerLineup],
      isDailyChallenge: false,
      seed: undefined,
    };
    this.isFolioOpen = true;
    this.stagedFolioConfig = null;

    renderPregameSetupModal(this.modalRoot, {
      getConfig: () => this.config,
      getSave: () => this.save,
      audioEngine: this.audioEngine,
      onUpdateConfig: (patch) => this.handleUpdateConfig(patch),
      onUpdateHouseRules: (patch) => this.handleUpdateHouseRules(patch),
      onDeal: () => {
        this.isFolioOpen = false;
        void this.startGameById(this.config.gameId);
      },
      onCancel: () => {
        this.isFolioOpen = false;
        this.renderScreen();
      },
    });
  }

  private openParlorFolio(initialTab: FolioTabId): void {
    const inActiveMatch = this.mode === 'table' && Boolean(this.controller);
    this.runToken += 1;
    this.cancelActiveCpuLoopAndDeliberation();
    this.isFolioOpen = true;
    this.activePopover = null;
    this.postHandHandle = null;
    this.flushInterruptedTableHolds();
    this.stagedFolioConfig = inActiveMatch
      ? { ...this.config, opponents: [...this.partnerLineup] }
      : null;

    renderParlorFolioModal(this.modalRoot, initialTab, {
      getConfig: () => this.stagedFolioConfig ?? this.config,
      getSave: () => this.save,
      audioEngine: this.audioEngine,
      inActiveMatch,
      onUpdateConfig: (patch) => this.handleUpdateConfig(patch),
      onUpdateProfile: (patch) => this.handleUpdateProfile(patch),
      onUpdateGameplayOptions: (patch) => this.handleUpdateGameplayOptions(patch),
      onUpdateHouseRules: (patch) => this.handleUpdateHouseRules(patch),
      onUpdateAudio: (patch) => this.handleUpdateAudio(patch),
      getCustomCardBackUrl: () => this.customCardBackUrl,
      onCustomCardBackChanged: (dataUrl) => {
        this.customCardBackUrl = dataUrl;
        void this.tableStage.applyTheme({
          worldId: this.config.worldId,
          deckId: this.config.deckId,
          jumboIndex: this.config.jumboIndex,
          customBackDataUrl: this.customCardBackUrl,
          equippedTrimId: this.save.profile.equippedTrimId,
          fourColorSuits: getFourColorSuitMode(this.save),
        });
      },
      onDealGame: (override) => {
        const dealBase = this.stagedFolioConfig ?? this.config;
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        const nextMatchConfig: ClubTableConfig = override?.isDailyChallenge
          ? { ...dealBase, ...override, isDailyChallenge: true }
          : {
              ...dealBase,
              ...override,
              seed: override?.seed,
              isDailyChallenge: false,
            };
        void this.startMatch(nextMatchConfig);
      },
      onReturnLobby: () =>
        this.returnToLobby({
          stashResumable: Boolean(
            this.controller && !this.controller.isRoundOrMatchOver() && !this.activeShowdownSummary,
          ),
        }),
      onClose: () => {
        this.isFolioOpen = false;
        this.stagedFolioConfig = null;
        this.flushInterruptedTableHolds();
        this.renderScreen();
        if (this.mode === 'table' && this.controller) {
          if (this.controller.isRoundOrMatchOver()) {
            this.openPostHandCeremony();
          } else if (!this.cpuLoopActive && !this.isResolving && this.controller.isCpuTurn()) {
            void this.driveCpuTurnsIfNeeded(this.runToken);
          }
        }
      },
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

if (
  typeof document !== 'undefined' &&
  document.getElementById('app') &&
  document.getElementById('stage-root')
) {
  const app = new ClassicsApp();
  void app.init();
}
