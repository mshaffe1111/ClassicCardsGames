import {
  formatPossessive,
  getDeckDef,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
} from '../core/catalog';
import type { CameraMode, Card, HandednessMode, Rank, Suit } from '../core/types';
import type {
  CompletedTrickHold,
  HandSortMode,
  HumanQuickReactionId,
  RankDeductionCell,
  SeatCollectedSetGroup,
  SeatCompass,
  SeatRankChip,
  SeatSummary,
  SelectedCardPreview,
  StructuredCoachHint,
  TableSpotlightReveal,
  TableSceneVisualState,
  VisualHandCard,
  VisualRivalSeat,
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
import { hydrateOfflineSafeImages } from '../pwa/offlineImages';
import type { FolioTabId } from './ParlorFolios';

export type TableConsolePopoverId = 'hint' | 'log' | 'pairs' | null;

let quickReactionDrawerOpen = false;

const QUICK_REACTION_ITEMS: ReadonlyArray<{ id: HumanQuickReactionId; label: string }> = [
  { id: 'nice_play', label: 'Nice play' },
  { id: 'no_way', label: 'No way!' },
  { id: 'bluff_check', label: 'Bluff?' },
  { id: 'good_game', label: 'Good game' },
];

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
  hasCustomCameraOrbit?: boolean;
  seatProjections?: SeatScreenProjection[];
  handCardBounds?: HandCardScreenBound[];
  tableStackBounds?: TableStackScreenBound[];
  cameraFocusState?: CameraFocusState | null;
  useBroadcastHud?: boolean;
  showdownActive?: boolean;
  tableCamActive?: boolean;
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
  onCycleCameraView?: () => void;
  onResetCameraView?: () => void;
  onFocusSeatCue?: (compass: SeatCompass | null) => void;
  onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function resolveSuitHex(suit: Suit, fourColor: boolean): string {
  if (suit === 'hearts') return '#B01E23';
  if (suit === 'diamonds') return fourColor ? '#1255B8' : '#B01E23';
  if (suit === 'clubs') return fourColor ? '#0D6E3B' : '#1B1918';
  return '#1B1918';
}

function resolveWildMedallionSuitHex(suit: Suit, fourColor: boolean): string {
  if (suit === 'hearts') return '#FF5E6B';
  if (suit === 'diamonds') return fourColor ? '#66B9FF' : '#FF5E6B';
  if (suit === 'clubs') return fourColor ? '#4FE69B' : '#FFF7E4';
  return '#FFF7E4';
}

function renderCardChipHtml(card: Card, fourColor: boolean): string {
  const color = resolveSuitHex(card.suit, fourColor);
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
]);

function resolveHeartsHumanHandPenaltyPts(visual: TableSceneVisualState): number {
  if (visual.gameId !== 'hearts') return 0;
  const direct = (visual as TableSceneVisualState & { humanHandPenaltyPts?: number })
    .humanHandPenaltyPts;
  if (typeof direct === 'number' && Number.isFinite(direct)) {
    return direct;
  }
  const humanSeat = (visual.seats ?? []).find((s) => s.isHuman);
  const seatDeltaMatch = humanSeat?.secondaryStatLabel.match(/\(([+-]\d+)[♥♦♠♣]?\)/);
  if (seatDeltaMatch) {
    const parsed = Number(seatDeltaMatch[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  const humanGroup = visual.tableTracker?.seatGroups?.find((g) => g.isHuman);
  if (humanGroup && humanGroup.sets.length > 0) {
    const isJackBonus = /jack of diamonds|j♦/i.test(visual.scorepad?.subtitle ?? '');
    let total = 0;
    for (const s of humanGroup.sets) {
      for (const c of s.cards) {
        if (c.suit === 'hearts') total += 1;
        else if (c.suit === 'spades' && c.rank === 12) total += 13;
        else if (isJackBonus && c.suit === 'diamonds' && c.rank === 11) total -= 10;
      }
    }
    return total;
  }
  return 0;
}

function formatHeartsPenaltyTag(pts: number): string {
  if (!Number.isFinite(pts) || pts === 0) return '';
  return pts > 0 ? `(+${pts})` : `(${pts})`;
}

function formatSeatStatLine(
  visual: TableSceneVisualState,
  rival: VisualRivalSeat,
  seatMeta?: SeatSummary,
): { text: string; penaltyTag?: string; isOneCardAlert: boolean } {
  const isOneCardAlert = visual.gameId === 'crazy_eights' && rival.handCount === 1;

  if (visual.gameId === 'hearts') {
    const heartDeltaMatch = seatMeta?.secondaryStatLabel.match(/\([+-]\d+[♥♦♠♣]?\)/);
    const deltaTag = heartDeltaMatch ? heartDeltaMatch[0] : '';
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
    return {
      text: `${rival.secondaryLabel} • ${rival.handCount}c`,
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
        compactLabel: `Pass 3 ▸`,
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
      const plural = getRankPluralLabel(rep.rank);
      if (rep.matchingCount > 0) {
        return {
          label: `Hand Over ${rep.matchingCount} ${plural} ▸`,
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
      if (visual.structuredHint?.highlightTarget === 'pond') {
        return {
          label: 'Draw Pond ▸',
          compactLabel: 'Draw Pond ▸',
          enabled: true,
          armed: true,
          onTrigger: (cb) => cb.onPond(),
        };
      }
      return {
        label: isDesktopPointerViewport() ? 'Click Center Pond' : 'Tap Center Pond',
        compactLabel: 'Draw Pond',
        enabled: false,
        armed: false,
        onTrigger: () => {},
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
    const focalPreview = hoverPreview ?? (stagedEntry ? visual.selectedCardPreview : undefined);
    if (focalPreview && focalPreview.canCommit) {
      const plural = getRankPluralLabel(focalPreview.card.rank);
      const isCapAction = focalPreview.actionLabel.startsWith('Cap 4th');
      const isLayAction = focalPreview.actionLabel.startsWith('Lay ');
      const rkShort = getRankShortLabel(focalPreview.card.rank);
      return {
        label: `${focalPreview.actionLabel} ▸`,
        compactLabel: isCapAction
          ? `Cap 4th ${rkShort} ▸`
          : isLayAction
            ? `Lay ${rkShort}s ▸`
            : `Ask ${plural} ▸`,
        enabled: true,
        armed: isCapAction || isLayAction || visual.coin.armed,
        onTrigger: (cb) =>
          isCapAction
            ? cb.onTableStack(`cap:${focalPreview.card.rank}`)
            : isLayAction
              ? cb.onGoFishSlamMeld?.(focalPreview.card.rank)
              : (cb.onCommitHandCard ?? cb.onHandCard)(focalPreview.cardId),
      };
    }
    const selCard = stagedEntry ?? visual.humanHand.find((h) => h.isSelected);
    const targetRival =
      visual.rivals.find((r) => r.isSelectedTarget) ??
      visual.rivals.find((r) => r.isTargetable) ??
      visual.rivals[0];
    if (selCard) {
      const plural = getRankPluralLabel(selCard.card.rank);
      const rShort = targetRival ? firstWordName(targetRival.name) : 'Rival';
      const actLabel = visual.selectedActionLabel ?? `Ask ${rShort} for ${plural}`;
      return {
        label: `${actLabel} ▸`,
        compactLabel: `Ask ${plural} ▸`,
        enabled: true,
        armed: visual.coin.armed,
        onTrigger: (cb) => (cb.onCommitHandCard ?? cb.onHandCard)(selCard.card.id),
      };
    }
    return {
      label: isDesktopPointerViewport() ? 'Click a card to Ask' : 'Touch Card to Ask',
      compactLabel: 'Pick Card',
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

function compactDiegeticPrompt(visual: TableSceneVisualState, rawPrompt: string): string {
  const trimmed = rawPrompt.trim();
  if (!trimmed) return '';

  if (visual.gameId === 'classic_war') {
    if (/^Tap Flip Card or your (?:Left Deck to battle|face-down top card!?)$/i.test(trimmed)) {
      return 'Tap Flip Card or Left Deck';
    }
    if (/^Choose 1 of your 3 Reserve Cards to duel$/i.test(trimmed)) {
      return 'Pick a reserve card to duel';
    }
    if (/^WAR!\s*Tap Flip War! or your face-down card$/i.test(trimmed)) {
      return 'WAR! Tap Flip War or Left Deck';
    }
    if (/^WAR!\s*Tap a Reserve Soldier or Flip War!$/i.test(trimmed)) {
      return 'WAR! Pick a reserve card';
    }
    return trimmed;
  }

  if (visual.gameId === 'hearts') {
    const leadMatch = trimmed.match(
      /^Follow\s+([♠♥♦♣])(?:\s+(?:spades|hearts|diamonds|clubs)\s+if held)?\s*•\s*(.+)$/i,
    );
    if (leadMatch) {
      const leadTail = leadMatch[2]
        .trim()
        .replace(/\b(?:leads|lead)\s*\(([^)]+)\)/i, 'led $1');
      return `Follow ${leadMatch[1]} • ${leadTail}`;
    }
    const bareSuitMatch = trimmed.match(
      /^Follow\s+([♠♥♦♣])\s+(?:spades|hearts|diamonds|clubs)\s+if held$/i,
    );
    if (bareSuitMatch) {
      return `Follow ${bareSuitMatch[1]} if held`;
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
): { text: string; isRejection: boolean; cardId?: string; actionLabel?: string; hookBadgeText?: string } {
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
    return {
      text: `${askerLabel} ${asksVerb}: “Got any ${getRankPluralLabel(rep.rank)}?”`,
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
          text: activePreview.detailLabel,
          isRejection: false,
          cardId: activePreview.cardId,
          actionLabel: activePreview.actionLabel,
        };
      }
      const isTouchStagedOnly = Boolean(stagedEntry && !hoverPreview);
      return {
        text: isTouchStagedOnly
          ? `${activePreview.actionLabel} — tap ${activePreview.actionLabel} ▸ or drag onto table`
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

  if (visual.warTieStage?.active) {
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
    return {
      text: activeRival.isDeliberatingHeavy
        ? `${compactName(activeRival.name)} is studying their cards closely`
        : `${compactName(activeRival.name)} is considering the table`,
      isRejection: false,
    };
  }

  return {
    text: visual.scorepad.footerPrompt || '',
    isRejection: false,
  };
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

  const renderSeatMedallion = (rival: VisualRivalSeat): string => {
    const compass: SeatCompass = rival.seatCompass ?? rival.compass ?? 'north';
    const seatMeta = seatByPlayerId.get(rival.playerId);
    const stat = formatSeatStatLine(visual, rival, seatMeta);
    const isDropTarget = visual.gameId === 'go_fish' && rival.isTargetable;
    const proj = projectionByPlayerId.get(rival.playerId);
    const viewportW = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
    const isOffscreen = Boolean(
      proj &&
        (proj.isOffscreenLeft ||
          proj.isOffscreenRight ||
          (viewportW > 0 && (proj.anchorX < 14 || proj.anchorX > viewportW - 14))),
    );

    const cls = [
      'seat-medallion',
      `seat-medallion--${compass}`,
      hasNorthRival && (compass === 'west' || compass === 'east') ? 'seat-medallion--4p-side' : '',
      rival.isActiveTurn ? 'is-active-turn' : '',
      rival.isTargetable ? 'is-targetable' : '',
      rival.isSelectedTarget ? 'is-selected-target' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <div
        class="seat-medallion-anchor seat-medallion-anchor--${compass} ${hasNorthRival ? 'has-north' : ''} ${hasSideRivals ? 'has-side-rivals' : ''} ${isOffscreen ? 'is-offscreen' : ''}"
        data-seat-compass="${compass}"
        data-seat-player-id="${esc(rival.playerId)}"
      >
        <button
          type="button"
          class="${cls}"
          data-testid="seat-medallion-${compass}"
          data-rival-seat="${esc(rival.playerId)}"
          ${isDropTarget ? `data-drop-rival="${esc(rival.playerId)}"` : ''}
          aria-label="${esc(rival.name)} (${compass} seat): ${esc(stat.text)}"
        >
          <span class="seat-medallion__plate">
            <span class="seat-medallion__turn-dot" aria-hidden="true"></span>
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

  const westRival = visual.rivals.find((r) => (r.seatCompass ?? r.compass) === 'west');
  const eastRival = visual.rivals.find((r) => (r.seatCompass ?? r.compass) === 'east');
  const renderEdgeSeatCue = (
    compass: 'west' | 'east',
    rival: VisualRivalSeat | undefined,
  ): string => {
    if (!rival) return '';
    const isManualFocused = state.cameraFocusState?.manualFocusSeat === compass;
    const isTargetable = Boolean(rival.isTargetable || rival.allowBlindSlotPick);
    const shortName = esc(firstWordName(rival.name));
    const seatMeta = seatByPlayerId.get(rival.playerId);
    const countTag =
      visual.gameId === 'old_maid' && rival.handCount === 0 ? 'SAFE' : `${rival.handCount}c`;
    const heartDeltaMatch =
      visual.gameId === 'hearts'
        ? seatMeta?.secondaryStatLabel.match(/\([+-]\d+[♥♦♠♣]?\)/)
        : null;
    const penaltyHtml = heartDeltaMatch
      ? ` <span class="seat-edge-cue__penalty">${esc(heartDeltaMatch[0])}</span>`
      : '';
    const countMetaHtml = `<span class="seat-edge-cue__meta">· ${esc(countTag)}${penaltyHtml}</span>`;
    const labelHtml =
      compass === 'west'
        ? `◄ ${shortName} ${countMetaHtml}`
        : `${shortName} ${countMetaHtml} ►`;
    const ariaCount = heartDeltaMatch ? `${countTag} ${heartDeltaMatch[0]}` : countTag;
    return `
      <button
        type="button"
        class="seat-edge-cue seat-edge-cue--${compass} ${isManualFocused ? 'is-focused' : ''} ${isTargetable ? 'is-targetable' : ''} is-hidden"
        data-testid="seat-cue-${compass}"
        data-seat-cue="${compass}"
        aria-pressed="${isManualFocused ? 'true' : 'false'}"
        aria-label="Focus ${compass} seat (${esc(compactName(rival.name))}, ${esc(ariaCount)})"
        title="Pan camera to ${esc(compactName(rival.name))} (${compass})"
      ><span class="seat-edge-cue__plate">${labelHtml}</span></button>
    `;
  };
  const edgeSeatCuesHtml = `${renderEdgeSeatCue('west', westRival)}${renderEdgeSeatCue('east', eastRival)}`;

  // Centered, Frameless Parlor Cinema Subtitles (replaces off-to-the-side yellow speech boxes!)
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
              return `
                <div
                  class="parlor-dialogue-line parlor-dialogue-line--${tone}"
                  data-testid="seat-speech-${spCompass}"
                >
                  <span class="parlor-dialogue-line__speaker">${esc(compactName(rv.name))}:</span>
                  <span class="parlor-dialogue-line__quote">“${esc(rv.speechSlip!.headline)}”</span>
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
  const showGinPassUpcardChip =
    visual.gameId === 'gin_rummy' &&
    visual.isHumanTurn &&
    Boolean(visual.ginFirstUpcardOption?.canPass);
  const ginPassUpcardHtml = showGinPassUpcardChip
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--mix"
        data-gin-pass-upcard="1"
        data-testid="gin-pass-upcard"
        aria-label="Pass Opening Upcard"
      >
        <span>Pass Upcard</span>
      </button>
    `
    : '';

  const showGinKnockTarget = visual.gameId === 'gin_rummy' && visual.coin.enabled;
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

  const showMixHandChip = visual.gameId === 'old_maid';
  const canMixHandLive =
    visual.gameId === 'old_maid' && visual.phase === 'playing' && visual.humanHand.length > 1;
  const mixHandHtml = showMixHandChip
    ? `
      <button
        type="button"
        class="console-tactical-chip console-tactical-chip--mix"
        data-console-mix="1"
        data-testid="console-mix-hand"
        ${canMixHandLive ? '' : 'disabled'}
        aria-label="Mix Your Hand Defensively"
      >
        <span>Mix Hand</span>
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
    showMixHandChip ||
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

  const whisper = resolveWhisperPillContent(visual, stagedEntry, hoverPreview);
  const isCompactPrompt =
    !whisper.isRejection && !whisper.hookBadgeText && whisper.text.length <= 35;
  const whisperHookBadgeHtml = whisper.hookBadgeText
    ? `<span class="nowrap-phrase" data-testid="gofish-reply-hook-badge" style="display:inline-block;margin-left:7px;padding:1px 7px;border-radius:3px;background:rgba(164,112,26,0.34);border:1px solid rgba(242,199,98,0.78);color:#FFE299;font-weight:700;font-size:14px;letter-spacing:0.02em;">${esc(whisper.hookBadgeText)}</span>`
    : '';
  const whisperHtml =
    !showdownActive && !showWildPetals && activePopover === null && whisper.text
      ? `
      <div
        class="turn-whisper-pill ${whisper.isRejection ? 'is-rejection' : ''} ${isCompactPrompt ? 'is-compact-prompt' : ''}"
        data-testid="turn-whisper-pill"
        ${isCompactPrompt ? 'data-compact-candidate="1"' : ''}
        ${whisper.cardId ? `data-selected-card-id="${esc(whisper.cardId)}"` : ''}
        ${whisper.actionLabel ? `data-preview-action="${esc(whisper.actionLabel)}"` : ''}
        role="${whisper.isRejection ? 'alert' : 'status'}"
      >
        ${esc(whisper.text).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}${whisperHookBadgeHtml}
      </div>
    `
      : '';

  // Structured Coach Reasoning Popover OR Standings / Trick / Recent-Plays Popover (>= 14px everywhere!)
  const popoverSeatModifiers = [
    hasWestRival ? 'parlor-popover--has-west' : '',
    hasNorthRival ? 'parlor-popover--has-north' : '',
  ]
    .filter(Boolean)
    .join(' ');
  let popoverHtml = '';
  if (activePopover === 'hint') {
    const hint = activeHint ?? visual.structuredHint;
    if (hint) {
      popoverHtml = `
        <aside class="parlor-popover parlor-popover--hint ${popoverSeatModifiers}" role="dialog" aria-label="Parlor Coach Reasoning" data-testid="coach-hint-popover">
          <div class="parlor-popover__head">
            <span class="parlor-popover__kicker">${esc(hint.title)}</span>
            <button type="button" class="parlor-popover__close" data-close-popover="1" aria-label="Close Coach Hint">Close</button>
          </div>
          <div class="parlor-popover__scroll">
            <div class="parlor-popover__rec">${esc(hint.recommendedLabel)}</div>
            <p class="parlor-popover__body-text">${esc(hint.reason)}</p>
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
                    return `
                    <div class="popover-standing-row ${s.isActiveTurn ? 'is-active' : ''}">
                      <span class="popover-standing-row__compass">${s.seatCompass.charAt(0).toUpperCase()}</span>
                      <span class="popover-standing-row__name">${esc(rowName)}</span>
                      <span class="popover-standing-row__detail">${esc(s.secondaryStatLabel)}</span>
                      <span class="popover-standing-row__score">${s.score}</span>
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

        <div class="parlor-popover__foot parlor-popover__foot--split">
          <button type="button" class="parlor-popover__secondary-btn" data-open-rules-folio="1">
            Rules &amp; Trophies ▸
          </button>
          <button type="button" class="parlor-popover__return-btn" data-return-table="1" data-testid="popover-return-table">
            RETURN TO TABLE
          </button>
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
      const humanSuffix = isHeartsTracker
        ? '(You)'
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
          <strong>${sg.isHuman ? `${esc(compactName(sg.seatName))} ${humanSuffix}` : esc(compactName(sg.seatName))}</strong>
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
      <aside class="parlor-popover parlor-popover--pairs ${popoverSeatModifiers}" role="dialog" aria-label="Pairs and Table Cards Tracker" data-testid="table-pairs-popover">
        <div class="parlor-popover__head">
          <span class="parlor-popover__kicker" data-testid="table-pairs-title">${esc(tr.sheetTitle)}</span>
          <button type="button" class="parlor-popover__close" data-close-popover="1" aria-label="Close Pairs Tracker">Close</button>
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
                  <div class="parlor-popover__section-title">Recent Asks &amp; Clues</div>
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

        <div class="parlor-popover__foot">
          <button type="button" class="parlor-popover__return-btn" data-return-table="1" data-testid="popover-return-table">
            RETURN TO TABLE
          </button>
        </div>
      </aside>
    `;
  }

  const primaryCta = resolvePrimaryActionBlade(visual, stagedEntry, hoverPreview);
  const isFaceDownWarHand =
    visual.gameId === 'classic_war' && Boolean(visual.humanHand[0]?.faceDown);
  const hideHandForTableCam = Boolean(
    state.tableCamActive ||
      (!showdownActive &&
        (state.cameraFocusState?.cameraMode as string | undefined) === 'table_cam'),
  );
  const tableCamActive = Boolean(
    hideHandForTableCam ||
      (!showdownActive &&
        (state.cameraMode === 'topdown' || state.cameraFocusState?.cameraMode === 'topdown')),
  );
  const showSortBtn =
    !hideHandForTableCam &&
    !isFaceDownWarHand &&
    (visual.humanHand.length > 3 || Boolean(visual.hasCustomHandOrder));
  const showUndoBtn =
    !HIDDEN_INFO_NO_UNDO_GAMES.has(visual.gameId) && Boolean(visual.canUndo);
  const showPrimaryCta =
    primaryCta.enabled ||
    (visual.gameId === 'hearts' && visual.phase === 'passing_cards');
  const hasVisibleBottomControls =
    showSortBtn || showUndoBtn || hasTacticalChip || showPrimaryCta;
  const sortLabel = formatSortModeLabel(visual.handSortMode, visual.hasCustomHandOrder);
  const trackerFullLabel = visual.tableTracker?.buttonLabel ?? 'Pairs';
  const trackerShortLabel =
    visual.gameId === 'old_maid'
      ? 'Pairs'
      : visual.gameId === 'go_fish'
        ? visual.tableTracker?.buttonLabel.startsWith('Books')
          ? 'Books'
          : 'Sets'
        : visual.gameId === 'classic_war'
          ? 'Duels'
          : 'Cards';
  const rawHumanSummary = visual.humanHud?.summaryLabel ?? 'You';
  const heartsHandPenaltyPts = resolveHeartsHumanHandPenaltyPts(visual);
  const humanSummaryHtml = (() => {
    const escaped = esc(rawHumanSummary);
    const existingPenaltyRegex = /\(([+-]\d+[♥♦♠♣]?)\)/;
    if (visual.gameId === 'hearts' && existingPenaltyRegex.test(rawHumanSummary)) {
      return escaped.replace(
        existingPenaltyRegex,
        (match, inner) =>
          `<span class="human-ledger-pill__penalty ${String(inner).startsWith('+') ? 'is-ruby' : 'is-bonus'}" data-testid="human-hearts-penalty">${match}</span>`,
      );
    }
    if (visual.gameId === 'hearts' && heartsHandPenaltyPts !== 0) {
      const tag = formatHeartsPenaltyTag(heartsHandPenaltyPts);
      const cls = heartsHandPenaltyPts > 0 ? 'is-ruby' : 'is-bonus';
      const badge = `<span class="human-ledger-pill__penalty ${cls}" data-testid="human-hearts-penalty">${esc(tag)}</span>`;
      if (/\bpts\b/.test(escaped)) {
        return escaped.replace(/\bpts\b/, `pts ${badge}`);
      }
      return `${escaped} ${badge}`;
    }
    return escaped;
  })();
  const ginDeadwood = visual.humanHud?.ginDeadwood;
  const humanLedgerHtml = `
    <div class="human-ledger-pill ${hasTacticalChip ? 'has-tactical-chip' : ''} ${!hasVisibleBottomControls ? 'has-minimal-console' : ''}" data-testid="human-ledger-pill" role="status" aria-label="Your Live Score">
      <span class="human-ledger-pill__score">${humanSummaryHtml}</span>
      ${
        ginDeadwood
          ? `<span class="human-ledger-pill__deadwood human-ledger-pill__deadwood--${ginDeadwood.status}" data-testid="gin-deadwood-badge">${esc(ginDeadwood.badgeLabel)}</span>`
          : ''
      }
    </div>
  `;

  const hasResettableView = Boolean(
    state.hasCustomCameraOrbit || state.cameraFocusState?.manualFocusSeat,
  );
  const camMode = state.cameraMode ?? 'eye_level';
  const camShortLabel = hasResettableView
    ? 'Reset View'
    : camMode === 'eye_level'
      ? '⌖ Table'
      : camMode === 'seated'
        ? '⌖ Close'
        : '⌖ Overhead';
  const camTinyLabel = hasResettableView
    ? 'Reset'
    : camMode === 'eye_level'
      ? 'View'
      : camMode === 'seated'
        ? 'Close'
        : 'Top';
  const cameraSwitchHtml = `
    <button
      type="button"
      class="camera-view-btn"
      data-testid="camera-view-btn"
      data-custom-orbit="${hasResettableView ? '1' : '0'}"
      aria-label="Switch Camera View (${camShortLabel.replace(/^⌖\s*/, '')})"
      title="Cycle Camera View (Table / Close / Overhead) or drag room to look around &amp; scroll to zoom"
    >
      <span class="camera-view-btn__plate">
        <span class="camera-view-btn__label camera-view-btn__label--full">${esc(camShortLabel)}</span>
        <span class="camera-view-btn__label camera-view-btn__label--compact">${esc(camTinyLabel)}</span>
      </span>
    </button>
  `;

  const prevPopoverEl = uiRoot.querySelector<HTMLElement>('.parlor-popover');
  const prevPopoverTestId = prevPopoverEl?.dataset.testid ?? null;
  const prevPopoverScrollTop =
    prevPopoverEl?.querySelector<HTMLElement>('.parlor-popover__scroll')?.scrollTop ?? 0;

  const showQuickReactControl =
    Boolean(callbacks.onQuickReaction) && visual.phase === 'playing' && !showdownActive;
  if (!showQuickReactControl || activePopover !== null) {
    quickReactionDrawerOpen = false;
  }
  const isPortraitQuickReactPos =
    typeof window !== 'undefined' &&
    window.innerWidth > 0 &&
    window.innerWidth < 760 &&
    window.innerHeight >= 540;
  const isCompactLandscapeQuickPos =
    typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 540;
  const isLeftHandedPortraitQuick = isPortraitQuickReactPos && handedness === 'left';
  const quickReactTogglePosCss = isPortraitQuickReactPos
    ? isLeftHandedPortraitQuick
      ? 'top:calc(96px + var(--safe-top, 0px));left:auto;right:max(10px,var(--safe-right,0px));bottom:auto;'
      : 'top:calc(96px + var(--safe-top, 0px));left:max(10px,var(--safe-left,0px));right:auto;bottom:auto;'
    : isCompactLandscapeQuickPos
      ? 'top:calc(max(6px,var(--safe-top,0px)) + 50px);left:max(8px,var(--safe-left,0px));right:auto;bottom:auto;'
      : 'top:auto;left:max(8px,var(--safe-left,0px));right:auto;bottom:calc(max(12px,var(--safe-bottom,0px)) + 60px);';
  const quickReactDrawerPosCss = isPortraitQuickReactPos
    ? isLeftHandedPortraitQuick
      ? 'top:calc(144px + var(--safe-top, 0px));bottom:auto;left:auto;right:max(10px,var(--safe-right,0px));'
      : 'top:calc(144px + var(--safe-top, 0px));bottom:auto;left:max(10px,var(--safe-left,0px));right:auto;'
    : isCompactLandscapeQuickPos
      ? 'top:calc(max(6px,var(--safe-top,0px)) + 98px);bottom:auto;left:max(8px,var(--safe-left,0px));right:auto;'
      : 'top:auto;bottom:calc(max(12px,var(--safe-bottom,0px)) + 112px);left:max(8px,var(--safe-left,0px));right:auto;';
  const quickReactToggleHtml = showQuickReactControl
    ? `
      <button
        type="button"
        class="quick-react-toggle ${quickReactionDrawerOpen ? 'is-active' : ''}"
        data-quick-react-toggle="1"
        data-testid="quick-react-toggle"
        aria-expanded="${quickReactionDrawerOpen ? 'true' : 'false'}"
        aria-label="Quick Table Reactions"
        title="Send a quick table reaction"
        style="position:fixed;${quickReactTogglePosCss}z-index:12;"
      >
        <span class="quick-react-toggle__coin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        </span>
      </button>
    `
    : '';
  const quickReactDrawerHtml = showQuickReactControl
    ? `
      <div
        class="quick-react-bar"
        data-testid="quick-react-bar"
        role="group"
        aria-label="Quick Table Reactions"
        ${quickReactionDrawerOpen ? '' : 'hidden'}
        style="position:fixed;${quickReactDrawerPosCss}z-index:13;display:${quickReactionDrawerOpen ? 'flex' : 'none'};"
      >
        ${QUICK_REACTION_ITEMS.map(
          (item) => `
            <button
              type="button"
              class="quick-react-chip"
              data-quick-react="${item.id}"
              data-testid="quick-react-${item.id}"
            >${esc(item.label)}</button>
          `,
        ).join('')}
      </div>
    `
    : '';

  const trackerBadgeCount = (() => {
    const tr = visual.tableTracker;
    if (!tr) return 0;
    if (tr.seatGroups && tr.seatGroups.length > 0) {
      return tr.seatGroups.reduce((acc, g) => acc + g.sets.length, 0);
    }
    const m = tr.buttonLabel.match(/(\d+)/);
    return m ? Number(m[1]) : 0;
  })();
  // Matches CardInstancedPool Portrait 2-tier threshold (>= 8 cards) so 7-card 1-tier hands never push whisper into table stacks!
  const handTiers = visual.humanHand.length >= 8 ? '2' : '1';
  uiRoot.innerHTML = `
    <div class="parlor-table-chrome ${showdownActive ? 'is-showdown-active' : ''} ${tableCamActive ? 'is-table-cam-active' : ''} ${hideHandForTableCam ? 'is-hand-hidden-table-cam' : ''}" data-handed="${handedness}" data-game="${visual.gameId}" data-hand-tiers="${handTiers}" data-face-down-war="${isFaceDownWarHand ? '1' : '0'}" data-has-north="${hasNorthRival ? '1' : '0'}">
      <button
        type="button"
        class="brass-pin brass-pin--top-left"
        data-testid="pin-home"
        aria-label="Return to Start Screen"
        title="Start Screen"
      >
        <span class="brass-pin__coin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 10.5L12 3l9 7.5" />
            <path d="M5.5 9.5V20h13V9.5" />
            <path d="M10 20v-5.5h4V20" />
          </svg>
        </span>
      </button>

      ${humanLedgerHtml}

      ${cameraSwitchHtml}

      <button
        type="button"
        class="brass-pin brass-pin--top-right"
        data-testid="pin-folio"
        aria-label="Open Parlor Folio and Settings"
        title="Parlor Folio"
      >
        <span class="brass-pin__coin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3.2" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </span>
      </button>

      ${visual.rivals.map(renderSeatMedallion).join('')}

      ${edgeSeatCuesHtml}

      ${dialogueStageHtml}

      ${wildPetalsHtml}

      ${spotlightHtml}

      <div class="table-above-hand-stack">
        ${whisperHtml}
      </div>

      ${popoverHtml}

      <footer
        class="parlor-thumb-console ${handedness === 'left' ? 'is-left-handed' : ''} ${showPrimaryCta ? '' : 'has-no-primary-cta'} ${hasVisibleBottomControls ? '' : 'is-console-empty'}"
        aria-label="Table Action Console"
        data-testid="parlor-thumb-console"
      >
        <div class="parlor-thumb-console__tools">
          ${
            showSortBtn
              ? `<button
                  type="button"
                  class="console-tool-btn console-tool-btn--bottom"
                  data-console-sort="1"
                  data-testid="console-sort"
                  aria-label="Sort Hand (Current: ${sortLabel})"
                  title="Cycle Sort: Melds / Rank / Suit"
                >
                  <span class="console-tool-btn__short">Sort</span>
                  <span class="console-tool-btn__full">Sort • ${sortLabel}</span>
                </button>`
              : ''
          }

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

          <div class="parlor-utility-tray" data-testid="parlor-utility-tray">
            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'pairs' ? 'is-active' : ''}"
              data-console-pairs="1"
              data-testid="console-pairs-tracker"
              aria-label="${esc(trackerFullLabel)}"
              title="${esc(trackerFullLabel)} — View Pairs, Sets, and Cards Out"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3.5" y="5.5" width="11.5" height="15" rx="2" />
                  <path d="M9 5.5V4a2 2 0 0 1 2-2h7.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H15" />
                </svg>
                ${
                  trackerBadgeCount > 0
                    ? `<span class="console-tool-btn__badge">${trackerBadgeCount}</span>`
                    : ''
                }
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">${esc(trackerShortLabel)}</span>
              <span class="console-tool-btn__full">${esc(trackerFullLabel)}</span>
            </button>

            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'hint' ? 'is-active' : ''}"
              data-console-hint="1"
              data-testid="console-hint"
              aria-label="Coach Hint and Reasoning"
              title="Coach Hint and Reasoning"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="M15.4 15.4L20.5 20.5" />
                  <path d="M10.5 7.5v3l2 1.2" />
                </svg>
              </span>
              <span class="console-tool-btn__short console-tool-btn__rail-sr">Hint</span>
              <span class="console-tool-btn__full">Hint</span>
            </button>

            <button
              type="button"
              class="console-tool-btn console-tool-btn--top-rail ${activePopover === 'log' ? 'is-active' : ''}"
              data-console-log="1"
              data-testid="console-log"
              aria-label="Standings and Recent Plays Log"
              title="Standings and Recent Plays Log"
            >
              <span class="console-tool-btn__coin" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M8 6h12M8 12h12M8 18h12" />
                  <circle cx="4.5" cy="6" r="1.1" fill="currentColor" stroke="none" />
                  <circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
                  <circle cx="4.5" cy="18" r="1.1" fill="currentColor" stroke="none" />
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
                 ${mixHandHtml}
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
          ${primaryCta.enabled ? '' : 'disabled'}
          ${showPrimaryCta ? '' : 'hidden aria-hidden="true"'}
        >
          <span class="console-primary-blade__short">${esc(primaryCta.compactLabel).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}</span>
          <span class="console-primary-blade__full">${esc(primaryCta.label).replace(/(\(Hook ×2\)|Hook ×2)/g, '<span class="nowrap-phrase">$1</span>')}</span>
        </button>
      </footer>

      ${quickReactToggleHtml}
      ${quickReactDrawerHtml}

      <div class="sr-only" aria-label="Active 3D Card Table Controls">
        ${visual.humanHand
          .map(
            (hc, ix) =>
              `<button type="button" data-testid="sr-hand-${ix}" data-hand-key="${esc(hc.clickKey)}" data-card-id="${esc(hc.card.id)}" aria-pressed="${hc.isSelected ? 'true' : 'false'}">Card ${esc(hc.faceDown ? 'Face-Down Top Card' : formatCardBadge(hc.card))}</button>`,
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
        ${
          showGinPassUpcardChip
            ? `<button type="button" data-testid="sr-gin-pass-upcard">Pass Opening Upcard</button>`
            : ''
        }
        ${showUndoBtn ? `<button type="button" data-testid="sr-undo">Undo</button>` : ''}
        ${visual.canHint ? `<button type="button" data-testid="sr-hint">Hint</button>` : ''}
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
    ?.addEventListener('click', () => callbacks.onOpenFolio('games_setup'));

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-rival-seat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rid = btn.dataset.rivalSeat;
      if (rid) callbacks.onRivalSeat(rid);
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
  quickReactToggleBtn?.addEventListener('click', () => {
    quickReactionDrawerOpen = !quickReactionDrawerOpen;
    quickReactToggleBtn.setAttribute('aria-expanded', quickReactionDrawerOpen ? 'true' : 'false');
    quickReactToggleBtn.classList.toggle('is-active', quickReactionDrawerOpen);
    if (quickReactBarEl) {
      quickReactBarEl.hidden = !quickReactionDrawerOpen;
      quickReactBarEl.style.display = quickReactionDrawerOpen ? 'flex' : 'none';
    }
  });
  uiRoot.querySelectorAll<HTMLButtonElement>('[data-quick-react]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reactionId = btn.dataset.quickReact as HumanQuickReactionId | undefined;
      quickReactionDrawerOpen = false;
      if (quickReactToggleBtn) {
        quickReactToggleBtn.setAttribute('aria-expanded', 'false');
        quickReactToggleBtn.classList.remove('is-active');
      }
      if (quickReactBarEl) {
        quickReactBarEl.hidden = true;
        quickReactBarEl.style.display = 'none';
      }
      if (reactionId) {
        callbacks.onQuickReaction?.(reactionId);
      }
    });
  });

  uiRoot.querySelector('[data-console-sort]')?.addEventListener('click', callbacks.onCycleSort);
  uiRoot
    .querySelector('[data-console-pairs]')
    ?.addEventListener('click', () => callbacks.onTogglePairsPopover?.());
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
  uiRoot.querySelector('[data-open-rules-folio]')?.addEventListener('click', () => {
    callbacks.onClosePopover();
    callbacks.onOpenFolio('rules_daily');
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

export function syncLiveCameraProjectionChrome(
  uiRoot: HTMLElement,
  state: ParlorTableChromeState,
): void {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 0;

  // 1. Keep Reset View / Camera Mode label live without full DOM teardown
  const camBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="camera-view-btn"]');
  if (camBtn) {
    const hasResettableView = Boolean(
      state.hasCustomCameraOrbit || state.cameraFocusState?.manualFocusSeat,
    );
    const camMode = state.cameraMode ?? 'eye_level';
    const camShortLabel = hasResettableView
      ? 'Reset View'
      : camMode === 'eye_level'
        ? '⌖ Table'
        : camMode === 'seated'
          ? '⌖ Close'
          : '⌖ Overhead';
    const camTinyLabel = hasResettableView
      ? 'Reset'
      : camMode === 'eye_level'
        ? 'View'
        : camMode === 'seated'
          ? 'Close'
          : 'Top';
    camBtn.dataset.customOrbit = hasResettableView ? '1' : '0';
    camBtn.setAttribute('aria-label', `Switch Camera View (${camShortLabel.replace(/^⌖\s*/, '')})`);
    const fullLbl = camBtn.querySelector('.camera-view-btn__label--full');
    const tinyLbl = camBtn.querySelector('.camera-view-btn__label--compact');
    if (fullLbl) fullLbl.textContent = camShortLabel;
    if (tinyLbl) tinyLbl.textContent = camTinyLabel;
  }

  // 1.5. Keep Quick-Reaction button & drawer clear of human-ledger-pill on Portrait phones vs Landscape/Desktop
  const isPortraitQuickPos = vw > 0 && vw < 760 && vh >= 540;
  const isCompactLandscapeQuickPos = vh > 0 && vh < 540;
  const isDesktopScreen = vw >= 960 && vh >= 540;
  const isShowdown = Boolean(state.showdownActive);
  const hideHandForTableCam = Boolean(
    state.tableCamActive ||
      (!isShowdown &&
        (state.cameraFocusState?.cameraMode as string | undefined) === 'table_cam'),
  );
  const isTableCam = Boolean(
    hideHandForTableCam ||
      (!isShowdown &&
        (state.cameraMode === 'topdown' || state.cameraFocusState?.cameraMode === 'topdown')),
  );
  const chromeRootEl = uiRoot.querySelector<HTMLElement>('.parlor-table-chrome');
  chromeRootEl?.classList.toggle('is-table-cam-active', isTableCam);
  chromeRootEl?.classList.toggle('is-hand-hidden-table-cam', hideHandForTableCam);
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('is-table-cam-active', isTableCam);
    document.body.classList.toggle('is-hand-hidden-table-cam', hideHandForTableCam);
  }

  const validHandRects = (state.handCardBounds ?? [])
    .filter((b) => Number.isFinite(b.minY) && Number.isFinite(b.maxY) && b.maxY > b.minY + 10)
    .map((b) => ({ left: b.minX, top: b.minY, right: b.maxX, bottom: b.maxY }));
  const minHandY =
    validHandRects.length > 0 ? Math.min(...validHandRects.map((r) => r.top)) : vh;

  const isLeftHandedPortrait = isPortraitQuickPos && state.handedness === 'left';
  const qrToggle = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
  if (qrToggle) {
    if (isPortraitQuickPos) {
      qrToggle.style.top = 'calc(96px + var(--safe-top, 0px))';
      qrToggle.style.bottom = 'auto';
      qrToggle.style.left = isLeftHandedPortrait ? 'auto' : 'max(10px, var(--safe-left, 0px))';
      qrToggle.style.right = isLeftHandedPortrait ? 'max(10px, var(--safe-right, 0px))' : 'auto';
    } else if (isCompactLandscapeQuickPos) {
      qrToggle.style.top = 'calc(max(6px, var(--safe-top, 0px)) + 50px)';
      qrToggle.style.bottom = 'auto';
      qrToggle.style.left = 'max(8px, var(--safe-left, 0px))';
      qrToggle.style.right = 'auto';
    } else {
      qrToggle.style.top = 'auto';
      qrToggle.style.bottom = 'calc(max(12px, var(--safe-bottom, 0px)) + 60px)';
      qrToggle.style.left = 'max(8px, var(--safe-left, 0px))';
      qrToggle.style.right = 'auto';
    }
  }
  const qrDrawer = uiRoot.querySelector<HTMLElement>('[data-testid="quick-react-bar"]');
  if (qrDrawer) {
    if (isPortraitQuickPos) {
      qrDrawer.style.top = 'calc(144px + var(--safe-top, 0px))';
      qrDrawer.style.bottom = 'auto';
      qrDrawer.style.left = isLeftHandedPortrait ? 'auto' : 'max(10px, var(--safe-left, 0px))';
      qrDrawer.style.right = isLeftHandedPortrait ? 'max(10px, var(--safe-right, 0px))' : 'auto';
    } else if (isCompactLandscapeQuickPos) {
      qrDrawer.style.top = 'calc(max(6px, var(--safe-top, 0px)) + 98px)';
      qrDrawer.style.bottom = 'auto';
      qrDrawer.style.left = 'max(8px, var(--safe-left, 0px))';
      qrDrawer.style.right = 'auto';
    } else {
      qrDrawer.style.top = 'auto';
      qrDrawer.style.bottom = 'calc(max(12px, var(--safe-bottom, 0px)) + 112px)';
      qrDrawer.style.left = 'max(8px, var(--safe-left, 0px))';
      qrDrawer.style.right = 'auto';
    }
  }

  // 1.75. Position `.bc-game-bug` BEFORE seat medallions & edge cues so Step 2/3 ALWAYS see its final bounding rect
  //       (eliminates Portrait `ACTIVE SUIT` kissing Cleo, Landscape `♥ SAFE` smashing prompt/A♥, and Desktop `♥ SAFE` covering A♥!)
  const gameBugEl =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('[data-testid="bc-game-bug"]')
      : null;
  if (gameBugEl && vw > 0 && vh > 0) {
    gameBugEl.style.top = '';
    gameBugEl.style.bottom = '';
    gameBugEl.style.left = '';
    gameBugEl.style.right = '';
    gameBugEl.style.transform = '';
    if (!isTableCam && !isShowdown) {
      const gbRect = gameBugEl.getBoundingClientRect();
      const hasValidGb = gbRect.width > 1 && gbRect.height > 1;
      const hitsHand =
        hasValidGb &&
        validHandRects.length > 0 &&
        validHandRects.some((hr) => rectsOverlap(gbRect, hr, 3));
      const whisperElPre = uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
      const whisperRectPre = whisperElPre?.getBoundingClientRect();
      const hitsPrompt =
        hasValidGb &&
        Boolean(
          whisperRectPre &&
            whisperRectPre.width > 1 &&
            whisperRectPre.height > 1 &&
            rectsOverlap(gbRect, whisperRectPre, 4),
        );
      if ((hitsHand || hitsPrompt) && isCompactLandscapeQuickPos) {
        // Relocate cleanly below top-right [Table | Studio] buttons so Row 1 sky stays 100% open for West / North / East medallions AND 0px hits A♥ or prompt!
        gameBugEl.style.top = '56px';
        gameBugEl.style.right = '8px';
        gameBugEl.style.left = 'auto';
        gameBugEl.style.bottom = 'auto';
        gameBugEl.style.transform = 'none';
      } else if ((hitsHand || hitsPrompt) && isDesktopScreen) {
        // Desktop 1280x800: tuck cleanly in bottom-right floor corridor when no CTA/tactical/left-handed tools occupy it, else upper-left sky beside You ledger!
        const ctaEl = uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
        const tactEl = uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tactical');
        const toolsEl = uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tools');
        const isBottomRightOccupied = (el: HTMLElement | null): boolean => {
          if (!el || el.hidden) return false;
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1 && r.right >= vw * 0.55 && r.bottom >= vh - 96;
        };
        const hasBottomRightCtrl =
          isBottomRightOccupied(ctaEl) ||
          isBottomRightOccupied(tactEl) ||
          isBottomRightOccupied(toolsEl);
        if (!hasBottomRightCtrl) {
          gameBugEl.style.bottom = '16px';
          gameBugEl.style.right = '18px';
          gameBugEl.style.left = 'auto';
          gameBugEl.style.top = 'auto';
          gameBugEl.style.transform = 'none';
        } else {
          const ledgerRect = uiRoot
            .querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')
            ?.getBoundingClientRect();
          const skyLeft = Math.max(252, Math.ceil(ledgerRect ? ledgerRect.right + 12 : 252));
          gameBugEl.style.top = '18px';
          gameBugEl.style.left = `${skyLeft}px`;
          gameBugEl.style.right = 'auto';
          gameBugEl.style.bottom = 'auto';
          gameBugEl.style.transform = 'none';
        }
      } else if (hitsHand && isPortraitQuickPos && !gameBugEl.classList.contains('has-tactical-chip')) {
        const handOvArea = validHandRects.reduce((sum, hr) => {
          const ox = Math.max(0, Math.min(gbRect.right, hr.right) - Math.max(gbRect.left, hr.left));
          const oy = Math.max(0, Math.min(gbRect.bottom, hr.bottom) - Math.max(gbRect.top, hr.top));
          return sum + ox * oy;
        }, 0);
        if (handOvArea > 120) {
          // Relocate cleanly beneath top utility rail with >= 6px breathing gap below yellow count badge!
          gameBugEl.style.top = 'calc(54px + var(--bc-safe-top, 0px))';
          gameBugEl.style.left = '50%';
          gameBugEl.style.right = 'auto';
          gameBugEl.style.bottom = 'auto';
          gameBugEl.style.transform = 'translateX(-50%)';
        }
      }
    }
  }

  // 2. Sync .seat-medallion positions using live headBounds (0px overlap with heads, top pins, or other medallions; clamped to [12px, vw-12px])
  const projections = state.seatProjections ?? [];
  const projByPlayerId = new Map(projections.map((p) => [p.playerId, p]));
  const projByCompass = new Map(projections.map((p) => [p.compass, p]));

  if (vw > 0 && vh > 0 && projections.length > 0) {
    const edgeMarginX = vw < 440 ? 4 : 10;
    const isShortLandscape = vh < 540 && vw > vh;
    const isPortraitView = vw < 760 && vh >= 540;
    const minTop = isShortLandscape ? 4 : 4;
    const maxMedallionBottom = isPortraitView
      ? Math.floor(vh * 0.44)
      : isShortLandscape
        ? Math.min(92, Math.floor(vh * 0.24))
        : Math.floor(vh * 0.54);
    const topBarMaxY = isShortLandscape ? 46 : isPortraitView ? 88 : 56;

    type ScreenRect = { left: number; top: number; right: number; bottom: number };
    const topBarObstacles: ScreenRect[] = [];
    const uiObstacles: ScreenRect[] = [];
    const pushDomObstacle = (sel: string, includeInTopBar = true, searchGlobal = false) => {
      const el = searchGlobal
        ? document.querySelector<HTMLElement>(sel)
        : uiRoot.querySelector<HTMLElement>(sel);
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) {
        const rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        uiObstacles.push(rect);
        // Only treat genuine top-row controls as topBarObstacles (prevents mid-screen Table-Cam at y=171 or lower-row Show Bug at y=56 on 844x390 from poisoning topClearY/safeTopFloor!)
        if (includeInTopBar && r.top < topBarMaxY) {
          topBarObstacles.push(rect);
        }
      }
    };
    pushDomObstacle('[data-testid="pin-home"]', true);
    pushDomObstacle('[data-testid="quick-react-toggle"]', !isShortLandscape);
    pushDomObstacle('[data-testid="console-pairs-tracker"]', true);
    pushDomObstacle('[data-testid="console-hint"]', true);
    pushDomObstacle('[data-testid="console-log"]', true);
    pushDomObstacle('[data-testid="camera-view-btn"]', true);
    pushDomObstacle('[data-testid="pin-folio"]', true);
    pushDomObstacle('[data-testid="human-ledger-pill"]', true);
    pushDomObstacle('[data-testid="parlor-thumb-console"]', false);
    pushDomObstacle('[data-testid="bc-table-cam-tally"]', false, true);
    pushDomObstacle('[data-testid="bc-table-cam-btn"]', false, true);
    pushDomObstacle('[data-testid="bc-climax-chyron"]', !isShortLandscape, true);
    pushDomObstacle('[data-testid="bc-game-bug"]', !isShortLandscape, true);
    const activeChyronRect =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-climax-chyron"]')?.getBoundingClientRect()
        : null;
    const hasTopChyron = Boolean(
      activeChyronRect && activeChyronRect.width > 1 && activeChyronRect.height > 1,
    );
    const portraitTableCamNorthMaxTop =
      isTableCam && hasTopChyron
        ? Math.min(116, Math.max(88, Math.ceil(activeChyronRect!.bottom) + 6))
        : 76;
    const chromeRootForObs = uiRoot.querySelector<HTMLElement>('.parlor-table-chrome');
    if (isShortLandscape && chromeRootForObs?.dataset.hasNorth !== '1') {
      pushDomObstacle('[data-testid="turn-whisper-pill"]', true);
    }

    if (topBarObstacles.length === 0) {
      topBarObstacles.push(
        { left: 6, top: 6, right: 54, bottom: 52 },
        { left: vw - 130, top: 6, right: vw - 6, bottom: 52 },
      );
      uiObstacles.push(...topBarObstacles);
    }

    const allHeadRects: Array<{ compass: SeatCompass; rect: ScreenRect }> = projections
      .filter((p) => !p.isOffscreenLeft && !p.isOffscreenRight)
      .map((p) => ({
        compass: p.compass,
        rect: {
          left: p.headBounds.minX,
          top: p.headBounds.minY,
          right: p.headBounds.maxX,
          bottom: p.headBounds.maxY,
        },
      }));

    interface MedallionItem {
      anchor: HTMLElement;
      compass: SeatCompass;
      proj: SeatScreenProjection;
      w: number;
      h: number;
      visualH: number;
    }

    const items: MedallionItem[] = [];
    uiRoot.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anchor) => {
      const pid = anchor.dataset.seatPlayerId;
      const compass = (anchor.dataset.seatCompass ?? 'north') as SeatCompass;
      const proj = (pid ? projByPlayerId.get(pid) : undefined) ?? projByCompass.get(compass);
      if (!proj) return;

      const isEdgeClippedPortraitTableCam =
        isPortraitView &&
        isTableCam &&
        compass !== 'north' &&
        (proj.anchorX < 54 ||
          proj.anchorX > vw - 54 ||
          proj.headBounds.minX < -12 ||
          proj.headBounds.maxX > vw + 12);
      const isOffscreen =
        proj.isOffscreenLeft || proj.isOffscreenRight || isEdgeClippedPortraitTableCam;
      anchor.classList.toggle('is-offscreen', isOffscreen);
      if (isOffscreen) return;

      anchor.style.maxWidth = 'none';
      anchor.style.alignItems = 'flex-start';
      const btn = anchor.querySelector<HTMLElement>('.seat-medallion');
      const btnRect = btn?.getBoundingClientRect();
      const w = Math.max(
        60,
        Math.ceil(btnRect && btnRect.width > 1 ? btnRect.width : btn?.offsetWidth || anchor.offsetWidth || 150),
      );
      const h = Math.max(
        44,
        Math.ceil(btnRect && btnRect.height > 1 ? btnRect.height : btn?.offsetHeight || anchor.offsetHeight || 44),
      );
      const plateEl = btn?.querySelector<HTMLElement>('.seat-medallion__plate');
      const metaEl = btn?.querySelector<HTMLElement>('.seat-medallion__meta');
      const measuredPlateH = plateEl
        ? Math.ceil(plateEl.getBoundingClientRect().height)
        : metaEl
          ? Math.ceil(metaEl.getBoundingClientRect().height) + 6
          : 28;
      const visualH = Math.max(24, Math.min(h, measuredPlateH > 1 ? measuredPlateH : 28));
      items.push({ anchor, compass, proj, w, h, visualH });
    });

    // Deterministic compass order: north first, then west, then east
    const orderRank: Record<SeatCompass, number> = { north: 0, west: 1, east: 2, south: 3 };
    items.sort((a, b) => orderRank[a.compass] - orderRank[b.compass]);

    const clampX = (x: number, w: number): number =>
      Math.max(edgeMarginX, Math.min(vw - edgeMarginX - w, Math.round(x)));
    const clampY = (y: number, h: number): number =>
      Math.max(minTop, Math.min(Math.max(minTop, maxMedallionBottom - h), Math.round(y)));

    const rectOverlapArea = (a: ScreenRect, b: ScreenRect, pad = 0): number => {
      const ox = Math.max(0, Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad));
      const oy = Math.max(0, Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad));
      return ox * oy;
    };

    const isCandidateValid = (
      left: number,
      top: number,
      w: number,
      h: number,
      visualH: number,
      compass: SeatCompass,
      placedRects: ScreenRect[],
    ): boolean => {
      if (left < edgeMarginX || left + w > vw - edgeMarginX) return false;
      if (top < minTop || top + h > maxMedallionBottom) return false;
      // On Compact Landscape (844x390), lock ALL THREE seat medallions (North, West, East) strictly inside Row 1 upper sky (visual bottom <= 56px)
      // AND strictly within their own compass horizontal lane (generous enough for 14-char human names + Hearts penalties without pushing West onto Home/You!)
      if (isShortLandscape) {
        if (top + visualH > 56) return false;
        if (compass === 'west' && left + w > vw * 0.56) return false;
        if (compass === 'north' && (left < vw * 0.26 || left + w > vw * 0.78)) return false;
        if (compass === 'east' && left < vw * 0.46) return false;
      }
      // On Portrait (390x844), lock North medallion strictly in the upper crown band above forehead/ears:
      // <= 76px during overhead Table-Cam/Showdown (or directly below active top chyron like Q♠ DANGER!), and <= 116px during seated play
      if (isPortraitView && compass === 'north') {
        const northMaxTop = isTableCam || isShowdown ? portraitTableCamNorthMaxTop : 116;
        if (top > northMaxTop) return false;
      }
      const placedPad = vw < 520 ? 2 : 4;
      const obstaclePad = vw < 520 ? 2 : 4;
      const topAlignedMed = isShortLandscape || isPortraitView;
      const vPadTop = topAlignedMed ? 0 : Math.max(0, Math.floor((h - visualH) * 0.5));
      const cand: ScreenRect = { left, top, right: left + w, bottom: top + h };
      const visualCand: ScreenRect = {
        left,
        top: top + vPadTop,
        right: left + w,
        bottom: top + vPadTop + visualH,
      };
      for (const pr of placedRects) {
        if (rectsOverlap(cand, pr, placedPad)) return false;
      }
      // Check against top/UI obstacles using visual plate height on Portrait/Landscape where `.seat-medallion` hugs top edge (`align-items: flex-start`)
      // while enforcing >= 6px vertical breathing gap below Show Bug / Climax Chyron so `ACTIVE SUIT` NEVER kisses `Cleo`!
      for (const ob of uiObstacles) {
        const obPad = isPortraitView ? (isTableCam && hasTopChyron ? 3 : 6) : obstaclePad;
        if (rectsOverlap(topAlignedMed ? visualCand : cand, ob, obPad)) return false;
      }
      for (const hr of allHeadRects) {
        // On short Mobile Landscape (844x390), allow a gentle top ear/crest-tip margin (strictly above eyes & beak!)
        // so tall rivals like Hector (elephant crown y=6..42, eyes y>=54) stay proudly centered over their OWN crown in Row 1 sky!
        if (isShortLandscape && hr.compass === compass) {
          const earMargin = compass === 'north' ? 46 : 26;
          const faceSafeRect: ScreenRect = {
            left: hr.rect.left,
            top: hr.rect.top + earMargin,
            right: hr.rect.right,
            bottom: hr.rect.bottom,
          };
          if (rectsOverlap(visualCand, faceSafeRect, 0)) return false;
          continue;
        }
        // On Portrait (390x844), allow North medallion to sit cleanly in the upper crown/ear-tip band (above forehead/eyes)
        // so tall-eared Hank & Cleo stay in the upper crown band (y <= 116px) and NEVER plunge onto their chin/mouth!
        if (isPortraitView && compass === 'north' && hr.compass === 'north') {
          if (isTableCam || isShowdown) continue;
          const faceSafeRect: ScreenRect = {
            left: hr.rect.left,
            top: hr.rect.top + 68,
            right: hr.rect.right,
            bottom: hr.rect.bottom,
          };
          if (rectsOverlap(visualCand, faceSafeRect, 0)) return false;
          continue;
        }
        const pad = hr.compass === compass ? 1 : 0;
        if (rectsOverlap(visualCand, hr.rect, pad)) return false;
      }
      return true;
    };

    const buildCandidates = (
      item: MedallionItem,
      placedRects: ScreenRect[],
      preferHighNorth = false,
    ): Array<{ left: number; top: number }> => {
      const { compass, proj, w, h, visualH } = item;
      const topAlignedMed = isShortLandscape || isPortraitView;
      const vPad = topAlignedMed ? 0 : Math.max(0, Math.floor((h - visualH) * 0.5));
      const hb = proj.headBounds;
      const out: Array<{ left: number; top: number }> = [];
      const seen = new Set<string>();
      const push = (lx: number, ty: number) => {
        const l = clampX(lx, w);
        const clampedT =
          isPortraitView && compass === 'north'
            ? Math.max(minTop, Math.min(isTableCam || isShowdown ? portraitTableCamNorthMaxTop : 116, Math.round(ty)))
            : isShortLandscape
              ? Math.max(minTop, Math.min(Math.max(minTop, 56 - visualH), Math.round(ty)))
              : clampY(ty, h);
        const key = `${l},${clampedT}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ left: l, top: clampedT });
        }
      };

      const topClearY = topBarObstacles.reduce(
        (mx, o) => Math.max(mx, Math.ceil(o.bottom) + 6),
        isShortLandscape ? 38 : 50,
      );
      const getLocalTopClearY = (lx: number): number => {
        const clampedL = clampX(lx, w);
        return topBarObstacles.reduce((mx, o) => {
          // Ignore lower-band buttons like Quick-React (top >= 90) when computing upper-crown clearance for centered North!
          if (isPortraitView && compass === 'north' && o.top >= 90) return mx;
          const horizOverlap = clampedL < o.right + 4 && clampedL + w > o.left - 4;
          // Give 6px extra breathing room below the top utility cluster & yellow count badge (`o.top < 50`) on Portrait!
          const topGap = isPortraitView
            ? o.top < 50
              ? 12
              : isTableCam && hasTopChyron
                ? 4
                : 6
            : vw < 520
              ? 4
              : 5;
          return horizOverlap ? Math.max(mx, Math.ceil(o.bottom) + topGap) : mx;
        }, isShortLandscape ? 4 : 8);
      };
      const leftObsRight = topBarObstacles
        .filter((o) => o.right < vw * 0.44)
        .reduce((mx, o) => Math.max(mx, Math.ceil(o.right) + 6), edgeMarginX);
      const rightObsLeft = topBarObstacles
        .filter((o) => o.left > vw * 0.62)
        .reduce((mn, o) => Math.min(mn, Math.floor(o.left) - 6), vw - edgeMarginX);
      const canUseTopPocket = (lx: number): boolean =>
        lx >= leftObsRight && lx + w <= rightObsLeft;

      if (compass === 'north') {
        const cx = proj.anchorX - w * 0.5;
        const centerVw = (vw - w) * 0.5;
        const topPocketY = isShortLandscape ? 4 : 8;
        const isNarrowPortraitNorth = isPortraitView;

        if (isNarrowPortraitNorth) {
          // Overhead Table-Cam / Showdown on Portrait: tuck strictly at the very top rim (<= 76px, or cleanly beneath active top chyron!)
          if (isTableCam || isShowdown) {
            const rimY = Math.min(
              portraitTableCamNorthMaxTop,
              Math.max(54, getLocalTopClearY(centerVw)),
            );
            push(centerVw, rimY);
            push(cx, rimY);
            push(centerVw, 54);
            push(centerVw, 58);
            push(centerVw, 68);
            return out;
          }
          // Seated Portrait play: lock strictly in the upper crown band (y <= 116px) with >= 12px gap below top utility badge & >= 6px below Show Bug / Chyron!
          const localCenterClear = Math.min(116, Math.max(60, getLocalTopClearY(centerVw)));
          const localAnchorClear = Math.min(116, Math.max(60, getLocalTopClearY(cx)));
          const crownAboveHead = Math.max(localAnchorClear, Math.min(116, hb.minY - 6 - visualH - vPad));
          push(centerVw, localCenterClear);
          push(cx, localAnchorClear);
          push(cx, crownAboveHead);
          push(centerVw, Math.min(116, localCenterClear + 4));
          for (let ty = localCenterClear; ty <= 116; ty += 8) {
            push(centerVw, ty);
            push(cx, ty);
          }
          return out;
        }

        if (isShortLandscape) {
          // Compact Landscape (844x390): lock North strictly in the center sky lane (NEVER stealing West's left flank or East's right flank!)
          const minCenterX = Math.max(leftObsRight, Math.floor(vw * 0.30));
          const maxCenterX = Math.min(rightObsLeft - w, Math.ceil(vw * 0.72 - w));
          for (const ty of [6, 10, 4, 14, 18, 24]) {
            for (const lx of [cx, centerVw, cx - 18, cx + 18, cx - 36, cx + 36, cx - 54, cx + 54]) {
              if (lx >= minCenterX && lx <= maxCenterX && canUseTopPocket(lx)) push(lx, ty);
            }
            for (let lx = minCenterX; lx <= maxCenterX; lx += 14) {
              push(lx, ty);
            }
          }
          return out;
        }

        if (preferHighNorth) {
          if (canUseTopPocket(cx)) push(cx, topPocketY);
          if (canUseTopPocket(centerVw)) push(centerVw, topPocketY);
          push(cx, topClearY);
          push(centerVw, topClearY);
        }
        // 1b. Centered over North head (8-14px above crown; strictly preferred BEFORE any flank shove!)
        push(cx, Math.max(canUseTopPocket(cx) ? topPocketY : topClearY, hb.minY - 14 - h));
        push(cx, Math.max(canUseTopPocket(cx) ? topPocketY : topClearY, hb.minY - 8 - h));
        // 2. Centered in open top lane on short viewports (844x390)
        if (canUseTopPocket(cx)) push(cx, topPocketY);
        if (canUseTopPocket(centerVw)) push(centerVw, topPocketY);
        push(cx, topClearY);
        push(centerVw, topClearY);
        // 3. Flank North head only as fallback if top-center is genuinely blocked
        if (canUseTopPocket(hb.maxX + 10)) push(hb.maxX + 10, topPocketY);
        push(hb.maxX + 10, topClearY);
        if (canUseTopPocket(hb.minX - 10 - w)) push(hb.minX - 10 - w, topPocketY);
        push(hb.minX - 10 - w, topClearY);
        // 4. Open top pocket scan between left & right top-bar obstacles
        if (leftObsRight + w <= rightObsLeft) {
          push(leftObsRight, 8);
          push(rightObsLeft - w, 8);
        }
        push(leftObsRight, topClearY);
        push(rightObsLeft - w, topClearY);
        for (const ty of [8, 24, topClearY, topClearY + 26, topClearY + 52]) {
          for (let lx = leftObsRight; lx <= rightObsLeft - w; lx += 32) {
            if (ty >= topClearY || canUseTopPocket(lx)) push(lx, ty);
          }
        }
        for (let ty = topClearY; ty <= maxMedallionBottom - h; ty += 24) {
          push(cx, ty);
          push(centerVw, ty);
          push(edgeMarginX, ty);
          push(vw - edgeMarginX - w, ty);
        }
      } else if (compass === 'west') {
        // Strictly outer-left or above West head (NEVER inward hb.maxX + 10 or over card fans!)
        const isNarrowPortrait = vw < 640;
        const cx = proj.anchorX - w * 0.5;
        const westXs = isNarrowPortrait ? [edgeMarginX, cx, hb.minX] : [cx, edgeMarginX, hb.minX];
        if (leftObsRight + w <= vw * 0.48) westXs.push(leftObsRight);
        const outerLeftX = hb.minX - 10 - w;

        const pushAboveWest = () => {
          if (isShortLandscape) {
            // Lock West medallion into upper-left sky flank (top 4..24px, visual bottom <= 56px, strictly clear of pin-home & rival head!)
            for (const ty of [4, 8, 12, 18, 26]) {
              for (const lx of [leftObsRight, cx, hb.minX, leftObsRight + 14, leftObsRight + 28]) {
                push(lx, ty);
              }
              const maxSkyX = Math.max(leftObsRight, Math.floor(vw * 0.44 - w));
              for (let lx = leftObsRight; lx <= maxSkyX; lx += 16) {
                push(lx, ty);
              }
            }
          }
          // Prioritize tight proximity directly above West rival's OWN head FIRST (using local top clearance + visual text height so West never drops onto hands/table!)
          for (const gapY of [10, 6, 16, 24]) {
            for (const lx of westXs) {
              const minAllowedY = getLocalTopClearY(lx);
              push(lx, Math.max(minAllowedY, hb.minY - gapY - visualH - vPad));
            }
          }
          for (const lx of westXs) {
            const minAllowedY = getLocalTopClearY(lx);
            push(lx, minAllowedY);
            if (canUseTopPocket(lx)) push(lx, 8);
            for (const pr of placedRects) {
              if (pr.top - 3 - h >= minAllowedY) push(lx, pr.top - 3 - h);
              push(lx, Math.max(minAllowedY, pr.bottom + 4));
            }
          }
        };
        const pushOuterLeftCheek = () => {
          if (outerLeftX >= edgeMarginX) {
            push(outerLeftX, Math.max(topClearY, proj.anchorY - h * 0.5));
            push(outerLeftX, Math.max(topClearY, hb.minY - 12 - h));
            push(outerLeftX, topClearY);
            for (const pr of placedRects) {
              push(outerLeftX, Math.max(topClearY, pr.bottom + 5));
              if (pr.top - 5 - h >= topClearY) push(outerLeftX, pr.top - 5 - h);
            }
          }
        };

        if (isNarrowPortrait) {
          pushAboveWest();
          pushOuterLeftCheek();
          for (let ty = topClearY; ty <= maxMedallionBottom - h; ty += 24) {
            push(edgeMarginX, ty);
            push(cx, ty);
          }
        } else {
          // Prioritize clean symmetric placement directly ABOVE West rival's head FIRST (matches Sunny & Cleo on 844x390 Landscape!)
          pushAboveWest();
          pushOuterLeftCheek();
          for (let ty = topClearY; ty <= maxMedallionBottom - h; ty += 36) {
            push(edgeMarginX, ty);
            if (leftObsRight + w <= vw * 0.48) push(leftObsRight, ty);
          }
          push(edgeMarginX, Math.max(topClearY, hb.maxY + 8));
        }
      } else {
        // east: strictly outer-right or above East head (NEVER inward hb.minX - 10 - w or over card fans!)
        const isNarrowPortrait = vw < 640;
        const cx = proj.anchorX - w * 0.5;
        const rightFlushX = vw - edgeMarginX - w;
        const eastXs = isNarrowPortrait
          ? [rightFlushX, cx, hb.maxX - w]
          : [cx, rightFlushX, hb.maxX - w];
        if (rightObsLeft - w >= vw * 0.52) eastXs.push(rightObsLeft - w);
        const outerRightX = hb.maxX + 10;

        const pushAboveEast = () => {
          if (isShortLandscape) {
            // Lock East medallion into upper-right sky flank (top 4..24px, visual bottom <= 56px, strictly clear of View/Studio & rival head!)
            for (const ty of [4, 8, 12, 18, 26]) {
              for (const lx of [rightObsLeft - w, cx, hb.maxX - w, rightObsLeft - w - 14, rightObsLeft - w - 28]) {
                push(lx, ty);
              }
              const minSkyX = Math.min(rightObsLeft - w, Math.ceil(vw * 0.56));
              for (let lx = rightObsLeft - w; lx >= minSkyX; lx -= 16) {
                push(lx, ty);
              }
            }
          }
          // Prioritize tight proximity directly above East rival's OWN head FIRST (using local top clearance + visual text height so East never drops onto hands/table!)
          for (const gapY of [10, 6, 16, 24]) {
            for (const lx of eastXs) {
              const minAllowedY = getLocalTopClearY(lx);
              push(lx, Math.max(minAllowedY, hb.minY - gapY - visualH - vPad));
            }
          }
          for (const lx of eastXs) {
            const minAllowedY = getLocalTopClearY(lx);
            push(lx, minAllowedY);
            if (canUseTopPocket(lx)) push(lx, 8);
            for (const pr of placedRects) {
              if (pr.top - 3 - h >= minAllowedY) push(lx, pr.top - 3 - h);
              push(lx, Math.max(minAllowedY, pr.bottom + 4));
            }
          }
        };
        const pushOuterRightCheek = () => {
          if (outerRightX + w <= vw - edgeMarginX) {
            push(outerRightX, Math.max(topClearY, proj.anchorY - h * 0.5));
            push(outerRightX, Math.max(topClearY, hb.minY - 12 - h));
            push(outerRightX, topClearY);
            for (const pr of placedRects) {
              push(outerRightX, Math.max(topClearY, pr.bottom + 5));
              if (pr.top - 5 - h >= topClearY) push(outerRightX, pr.top - 5 - h);
            }
          }
        };

        if (isNarrowPortrait) {
          pushAboveEast();
          pushOuterRightCheek();
          for (let ty = topClearY; ty <= maxMedallionBottom - h; ty += 24) {
            push(rightFlushX, ty);
            push(cx, ty);
          }
        } else {
          // Prioritize clean symmetric placement directly ABOVE East rival's head FIRST
          pushAboveEast();
          pushOuterRightCheek();
          for (let ty = topClearY; ty <= maxMedallionBottom - h; ty += 36) {
            push(rightFlushX, ty);
            if (rightObsLeft - w >= vw * 0.52) push(rightObsLeft - w, ty);
          }
          push(rightFlushX, Math.max(topClearY, hb.maxY + 8));
        }
      }
      return out;
    };

    const solvePlacements = (preferHighNorth: boolean) => {
      const placedRects: ScreenRect[] = [];
      const chosen = new Map<MedallionItem, { left: number; top: number; valid: boolean }>();
      for (const item of items) {
        const candidates = buildCandidates(item, placedRects, preferHighNorth);
        let picked: { left: number; top: number } | null = null;
        for (const c of candidates) {
          if (isCandidateValid(c.left, c.top, item.w, item.h, item.visualH, item.compass, placedRects)) {
            picked = c;
            break;
          }
        }
        if (picked) {
          chosen.set(item, { left: picked.left, top: picked.top, valid: true });
          placedRects.push({
            left: picked.left,
            top: picked.top,
            right: picked.left + item.w,
            bottom: picked.top + item.h,
          });
        } else {
          // Scored minimum-overlap fallback (zero placed/obstacle/head overlap preferred; else strictly lowest penalty)
          const idealX =
            item.compass === 'west'
              ? edgeMarginX
              : item.compass === 'east'
                ? vw - edgeMarginX - item.w
                : item.proj.anchorX - item.w * 0.5;
          const idealY = item.proj.headBounds.minY - 12 - item.h;
          let bestFb = candidates[0] ?? {
            left: clampX(idealX, item.w),
            top: clampY(62, item.h),
          };
          let bestScore = Infinity;
          for (const c of candidates) {
            const cand: ScreenRect = {
              left: c.left,
              top: c.top,
              right: c.left + item.w,
              bottom: c.top + item.h,
            };
            const topAlignedFb = isShortLandscape || isPortraitView;
            const fbVisualCand: ScreenRect = topAlignedFb
              ? { left: c.left, top: c.top, right: c.left + item.w, bottom: c.top + item.visualH }
              : cand;
            let ovPlaced = 0;
            for (const pr of placedRects) ovPlaced += rectOverlapArea(cand, pr, 4);
            let ovTopBar = 0;
            for (const ob of uiObstacles) {
              ovTopBar += rectOverlapArea(fbVisualCand, ob, isPortraitView ? 6 : 4);
            }
            let ovHeads = 0;
            for (const hr of allHeadRects) {
              if (isPortraitView && item.compass === 'north' && hr.compass === 'north') {
                if (isTableCam || isShowdown) continue;
                const faceOnly: ScreenRect = {
                  left: hr.rect.left,
                  top: hr.rect.top + 68,
                  right: hr.rect.right,
                  bottom: hr.rect.bottom,
                };
                ovHeads += rectOverlapArea(fbVisualCand, faceOnly, 0);
              } else if (isShortLandscape && hr.compass === item.compass) {
                const earMargin = item.compass === 'north' ? 46 : 26;
                const faceOnly: ScreenRect = {
                  left: hr.rect.left,
                  top: hr.rect.top + earMargin,
                  right: hr.rect.right,
                  bottom: hr.rect.bottom,
                };
                ovHeads += rectOverlapArea(fbVisualCand, faceOnly, 0);
              } else {
                ovHeads += rectOverlapArea(fbVisualCand, hr.rect, hr.compass === item.compass ? 1 : 0);
              }
            }
            const distFromIdeal = Math.hypot(c.left - idealX, c.top - idealY);
            const skyFlankPenalty =
              isShortLandscape && c.top + item.visualH > 56
                ? 500_000 * (c.top + item.visualH - 56)
                : 0;
            const lanePenalty = isShortLandscape
              ? item.compass === 'west' && c.left + item.w > vw * 0.56
                ? 800_000 * (c.left + item.w - vw * 0.56)
                : item.compass === 'north' && (c.left < vw * 0.26 || c.left + item.w > vw * 0.78)
                  ? 800_000 * Math.max(vw * 0.26 - c.left, c.left + item.w - vw * 0.78)
                  : item.compass === 'east' && c.left < vw * 0.46
                    ? 800_000 * (vw * 0.46 - c.left)
                    : 0
              : 0;
            const portraitNorthCap = isTableCam || isShowdown ? portraitTableCamNorthMaxTop : 116;
            const portraitNorthPenalty =
              isPortraitView && item.compass === 'north' && c.top > portraitNorthCap
                ? 1_000_000 * (c.top - portraitNorthCap)
                : 0;
            const score =
              ovPlaced * 2_000_000 +
              ovTopBar * 2_500_000 +
              ovHeads * 2_000_000 +
              skyFlankPenalty +
              lanePenalty +
              portraitNorthPenalty +
              distFromIdeal * 0.01;
            if (score < bestScore) {
              bestScore = score;
              bestFb = c;
            }
          }
          chosen.set(item, { left: bestFb.left, top: bestFb.top, valid: false });
          placedRects.push({
            left: bestFb.left,
            top: bestFb.top,
            right: bestFb.left + item.w,
            bottom: bestFb.top + item.h,
          });
        }
      }
      return chosen;
    };

    let solution = solvePlacements(false);
    const hasInvalid = Array.from(solution.values()).some((v) => !v.valid);
    if (hasInvalid && items.some((i) => i.compass === 'north')) {
      const highNorthSol = solvePlacements(true);
      const invalidCountDefault = Array.from(solution.values()).filter((v) => !v.valid).length;
      const invalidCountHigh = Array.from(highNorthSol.values()).filter((v) => !v.valid).length;
      if (invalidCountHigh < invalidCountDefault) {
        solution = highNorthSol;
      }
    }

    // Pairwise collision resolution pass across ALL visible medallions (north, west, east)
    // Guarantees 0px overlap even when wide badges like `Glimmer • 0 pts • 10c ◄ Pick 1` appear on 390px Portrait!
    const topAlignedPair = isShortLandscape || isPortraitView;
    const clampEntryTop = (item: MedallionItem, ty: number): number => {
      if (isShortLandscape) {
        return Math.max(minTop, Math.min(Math.max(minTop, 56 - item.visualH), Math.round(ty)));
      }
      if (isPortraitView && item.compass === 'north') {
        return Math.max(
          minTop,
          Math.min(isTableCam || isShowdown ? portraitTableCamNorthMaxTop : 116, Math.round(ty)),
        );
      }
      return clampY(ty, item.h);
    };
    const safeTopFloor = isShortLandscape
      ? minTop
      : topBarObstacles.reduce((mx, o) => Math.max(mx, Math.ceil(o.bottom) + 6), 54);
    const resolvedEntries = Array.from(solution.entries()).map(([item, pos]) => ({
      item,
      left: pos.left,
      top: clampEntryTop(item, pos.top),
    }));
    const entryVisualH = (item: MedallionItem) => (topAlignedPair ? item.visualH : item.h);
    const collidesAnyObstacle = (rect: ScreenRect, visualRect: ScreenRect, ignoreIdx: number): boolean => {
      for (const ob of uiObstacles) {
        if (rectsOverlap(visualRect, ob, 3)) return true;
      }
      for (let k = 0; k < resolvedEntries.length; k += 1) {
        if (k === ignoreIdx) continue;
        const other = resolvedEntries[k];
        const oRect: ScreenRect = {
          left: other.left,
          top: other.top,
          right: other.left + other.item.w,
          bottom: other.top + other.item.h,
        };
        if (rectsOverlap(rect, oRect, 5)) return true;
      }
      return false;
    };
    const leftSkyEdge = topBarObstacles
      .filter((o) => o.right < vw * 0.44)
      .reduce((mx, o) => Math.max(mx, Math.ceil(o.right) + 6), edgeMarginX);
    const rightSkyEdge = topBarObstacles
      .filter((o) => o.left > vw * 0.62)
      .reduce((mn, o) => Math.min(mn, Math.floor(o.left) - 6), vw - edgeMarginX);

    // Compact Landscape Row-1 hard guarantee: if ANY medallion still overlaps a top-bar obstacle (e.g. 14-char human ledger pill!),
    // distribute [west, north, east] evenly across [leftSkyEdge, rightSkyEdge] at y=6 with ZERO overlap!
    if (isShortLandscape && resolvedEntries.length > 0) {
      const anyTopBarHit = resolvedEntries.some((ent) => {
        const vr: ScreenRect = {
          left: ent.left,
          top: ent.top,
          right: ent.left + ent.item.w,
          bottom: ent.top + ent.item.visualH,
        };
        return topBarObstacles.some((ob) => rectsOverlap(vr, ob, 2));
      });
      if (anyTopBarHit) {
        const ordered = [...resolvedEntries].sort((e1, e2) => {
          const r: Record<SeatCompass, number> = { west: 0, north: 1, east: 2, south: 3 };
          return r[e1.item.compass] - r[e2.item.compass];
        });
        const totalW = ordered.reduce((s, e) => s + e.item.w, 0);
        const availW = Math.max(0, rightSkyEdge - leftSkyEdge);
        const gap =
          ordered.length > 1
            ? Math.max(4, Math.min(18, Math.floor((availW - totalW) / (ordered.length - 1))))
            : 0;
        let cursorX = leftSkyEdge;
        for (const ent of ordered) {
          ent.left = Math.max(leftSkyEdge, Math.min(Math.max(leftSkyEdge, rightSkyEdge - ent.item.w), Math.round(cursorX)));
          ent.top = clampEntryTop(ent.item, 6);
          cursorX = ent.left + ent.item.w + gap;
        }
      }
    }
    for (let pass = 0; pass < 4; pass += 1) {
      let moved = false;
      for (let i = 0; i < resolvedEntries.length; i += 1) {
        for (let j = i + 1; j < resolvedEntries.length; j += 1) {
          const a = resolvedEntries[i];
          const b = resolvedEntries[j];
          const aH = a.item.h;
          const bH = b.item.h;
          const rectA: ScreenRect = {
            left: a.left,
            top: a.top,
            right: a.left + a.item.w,
            bottom: a.top + aH,
          };
          const rectB: ScreenRect = {
            left: b.left,
            top: b.top,
            right: b.left + b.item.w,
            bottom: b.top + bH,
          };
          if (!rectsOverlap(rectA, rectB, 5)) continue;

          // Try separating B cleanly while staying strictly inside safe sky/crown bounds
          const sepGap = 6;
          const trySlots: Array<{ left: number; top: number }> = isShortLandscape
            ? [
                { left: clampX(rectA.right + sepGap, b.item.w), top: clampEntryTop(b.item, b.top) },
                { left: clampX(rectA.left - b.item.w - sepGap, b.item.w), top: clampEntryTop(b.item, b.top) },
                { left: clampX(rightSkyEdge - b.item.w, b.item.w), top: clampEntryTop(b.item, 6) },
                { left: clampX(leftSkyEdge, b.item.w), top: clampEntryTop(b.item, 6) },
                { left: clampX(rectA.right + sepGap, b.item.w), top: clampEntryTop(b.item, 10) },
                { left: clampX(rectA.left - b.item.w - sepGap, b.item.w), top: clampEntryTop(b.item, 10) },
              ]
            : [
                { left: clampX(b.left, b.item.w), top: clampEntryTop(b.item, rectA.top - bH - sepGap) },
                { left: clampX(b.left, b.item.w), top: clampEntryTop(b.item, rectA.bottom + sepGap) },
                { left: clampX(vw - edgeMarginX - b.item.w, b.item.w), top: clampEntryTop(b.item, safeTopFloor) },
                { left: clampX(edgeMarginX, b.item.w), top: clampEntryTop(b.item, safeTopFloor) },
                { left: clampX(rectA.right + sepGap, b.item.w), top: clampEntryTop(b.item, b.top) },
                { left: clampX(rectA.left - b.item.w - sepGap, b.item.w), top: clampEntryTop(b.item, b.top) },
              ];
          let placedClean = false;
          for (const cand of trySlots) {
            const candRect: ScreenRect = {
              left: cand.left,
              top: cand.top,
              right: cand.left + b.item.w,
              bottom: cand.top + bH,
            };
            const candVisualRect: ScreenRect = {
              left: cand.left,
              top: cand.top,
              right: cand.left + b.item.w,
              bottom: cand.top + entryVisualH(b.item),
            };
            if (!collidesAnyObstacle(candRect, candVisualRect, j)) {
              b.left = cand.left;
              b.top = cand.top;
              moved = true;
              placedClean = true;
              break;
            }
          }
          if (!placedClean) {
            if (isShortLandscape) {
              // Compact Landscape Row-1 sky: distribute horizontally across [leftSkyEdge, rightSkyEdge] so NO medallion EVER drops below y=56!
              const ordered = [...resolvedEntries].sort((e1, e2) => {
                const r: Record<SeatCompass, number> = { west: 0, north: 1, east: 2, south: 3 };
                return r[e1.item.compass] - r[e2.item.compass];
              });
              const totalW = ordered.reduce((s, e) => s + e.item.w, 0);
              const availW = Math.max(totalW, rightSkyEdge - leftSkyEdge);
              const gap = ordered.length > 1 ? Math.max(4, Math.floor((availW - totalW) / (ordered.length - 1))) : 0;
              let cursorX = leftSkyEdge;
              for (const ent of ordered) {
                ent.left = clampX(cursorX, ent.item.w);
                ent.top = clampEntryTop(ent.item, 8);
                cursorX = ent.left + ent.item.w + gap;
              }
              moved = true;
              break;
            }
            // Stack cleanly below/above A while respecting ceiling/floor caps — never overlap two medallions!
            const belowTop = rectA.bottom + sepGap;
            const aboveTop = rectA.top - bH - sepGap;
            if (aboveTop >= safeTopFloor) {
              b.top = clampEntryTop(b.item, aboveTop);
              moved = true;
            } else if (belowTop + bH <= maxMedallionBottom) {
              b.top = clampEntryTop(b.item, belowTop);
              moved = true;
            } else {
              a.top = clampEntryTop(a.item, Math.max(safeTopFloor, a.top - (bH + sepGap)));
              b.top = clampEntryTop(b.item, a.top + aH + sepGap);
              moved = true;
            }
          }
        }
      }
      if (!moved) break;
    }

    for (const entry of resolvedEntries) {
      entry.item.anchor.style.left = `${entry.left}px`;
      entry.item.anchor.style.top = `${entry.top}px`;
      entry.item.anchor.style.right = 'auto';
      entry.item.anchor.style.bottom = 'auto';
      entry.item.anchor.style.maxWidth = 'none';
      entry.item.anchor.style.alignItems = 'flex-start';
      entry.item.anchor.style.margin = '0';
      entry.item.anchor.style.transform = 'none';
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

  // 3. Sync Edge Seat Cues (◄ West / East ►) & yield cleanly on popovers, speech, spotlight, or lower hand zone
  const showWildPetals =
    state.visual.gameId === 'crazy_eights' && state.visual.phase === 'choosing_wild_suit';
  const manualSeat = state.cameraFocusState?.manualFocusSeat ?? null;
  const speechRects: DOMRect[] = [];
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

  // Compute per-side safe vertical floor so edge seat cues NEVER collide with MOON WATCH / FINAL SHOWDOWN / Show Bug / [◎] Table-Cam on Portrait, Landscape, OR Desktop!
  const computeEdgeCueTop = (side: 'west' | 'east'): number => {
    const isPortraitCue = vw < 760 && vh >= 540;
    const isLandscapeCue = vh < 540 && vw > vh;
    let minTop = isPortraitCue ? 156 : 54;
    if (vw <= 0 || vh <= 0 || typeof document === 'undefined') return minTop;

    const upperCeiling = isLandscapeCue ? Math.round(vh * 0.36) : Math.round(vh * 0.34);
    const sameSideCheck = (r: DOMRect): boolean => {
      if (isPortraitCue) return true;
      return side === 'east' ? r.right >= vw * 0.62 : r.left <= vw * 0.38;
    };
    const sels = [
      '[data-testid="bc-climax-chyron"]',
      '[data-testid="bc-game-bug"]',
      '[data-testid="bc-table-cam-btn"]',
      '[data-testid="quick-react-toggle"]',
      '[data-testid="pin-home"]',
      '[data-testid="camera-view-btn"]',
      '[data-testid="pin-folio"]',
    ];
    for (const sel of sels) {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      if (r.top < upperCeiling && sameSideCheck(r)) {
        // On Landscape 844x390, Table-Cam is centered vertically at y=169 — never push East cue below Table-Cam when it fits cleanly above at y=84!
        if (isLandscapeCue && sel === '[data-testid="bc-table-cam-btn"]') continue;
        minTop = Math.max(minTop, Math.ceil(r.bottom) + 8);
      }
    }
    if (isPortraitCue) {
      // Also clear North medallion cleanly on Portrait
      const northAnc = uiRoot.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]');
      if (northAnc && !northAnc.classList.contains('is-offscreen')) {
        const nr = northAnc.querySelector<HTMLElement>('.seat-medallion__plate')?.getBoundingClientRect();
        if (nr && nr.width > 1 && nr.height > 1 && nr.top < vh * 0.3) {
          minTop = Math.max(minTop, Math.ceil(nr.bottom) + 8);
        }
      }
    }
    return Math.min(Math.round(vh * 0.36), minTop);
  };

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-seat-cue]').forEach((cue) => {
    const compass = cue.dataset.seatCue as 'west' | 'east';
    const proj = projByCompass.get(compass);
    const trulyOffscreen = Boolean(
      proj &&
        (proj.isOffscreenLeft ||
          proj.isOffscreenRight ||
          (vw > 0 && (proj.anchorX < 14 || proj.anchorX > vw - 14))),
    );
    const shouldShowForViewport = Boolean(
      !isTableCam && !isShowdown && (trulyOffscreen || manualSeat === compass),
    );
    const isFocused = manualSeat === compass;
    cue.classList.toggle('is-focused', isFocused);
    cue.setAttribute('aria-pressed', isFocused ? 'true' : 'false');

    if (!shouldShowForViewport) {
      cue.classList.add('is-hidden');
      cue.classList.remove('is-yielded');
      return;
    }
    cue.classList.remove('is-hidden');
    cue.style.top = `${computeEdgeCueTop(compass)}px`;

    if (state.activePopover !== null || showWildPetals) {
      cue.classList.add('is-yielded');
      return;
    }

    cue.classList.remove('is-yielded');
    if (vw > 0 && vh > 0) {
      const cueRect = cue.getBoundingClientRect();
      if (cueRect.width > 1 && cueRect.height > 1) {
        const exceedsMidBand = cueRect.bottom > vh * 0.56;
        const hitsSpeech = speechRects.some((r) => rectsOverlap(cueRect, r, 3));
        const hitsMedallion = medallionRects.some((r) => rectsOverlap(cueRect, r, 2));
        if (exceedsMidBand || hitsSpeech || hitsMedallion) {
          cue.classList.add('is-yielded');
        }
      }
    }
  });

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
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('[data-testid="console-primary-cta"]'));
        considerBottomObstacle(uiRoot.querySelector<HTMLElement>('.parlor-thumb-console__tactical'));
        considerBottomObstacle(gameBugEl);
        const clampedLeft = Math.min(Math.round(vw * 0.44), leftUsedPx);
        const clampedRight = Math.min(Math.round(vw * 0.44), rightUsedPx);
        const availW = Math.max(160, vw - clampedLeft - clampedRight);
        aboveStack.style.left = `${clampedLeft}px`;
        aboveStack.style.right = `${clampedRight}px`;
        aboveStack.style.width = 'auto';
        aboveStack.style.maxWidth = `${availW}px`;
        aboveStack.style.transform = 'none';
        aboveStack.style.alignItems = 'center';
      } else if (!isLandscapeScreen && !isDesktopScreen && !isTableCam && !isShowdown) {
        // Center Portrait prompt strictly within viewport bounds [12px, vw - 12px] without CSS left:50%+width:auto 50vw shrink-to-fit clamp!
        aboveStack.style.left = '50%';
        aboveStack.style.right = 'auto';
        aboveStack.style.width = `${Math.min(340, Math.max(240, vw - 24))}px`;
        aboveStack.style.maxWidth = 'calc(100vw - 24px)';
        aboveStack.style.transform = 'translateX(-50%)';
        aboveStack.style.alignItems = 'center';
        // Guard against wide-glyph <=35-char strings (e.g. wide uppercase custom names) bleeding past the pill border under white-space: nowrap
        const whisperPill = aboveStack.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
        if (whisperPill?.dataset.compactCandidate === '1') {
          whisperPill.classList.add('is-compact-prompt');
          if (whisperPill.clientWidth > 1 && whisperPill.scrollWidth > whisperPill.clientWidth + 1) {
            whisperPill.classList.remove('is-compact-prompt');
          }
        }
        if (validHandRects.length > 0 && minHandY < vh) {
          // Portrait ALWAYS anchors `.table-above-hand-stack` cleanly just above foreground hand top (`minHandY - handGapPx`)
          // so it NEVER floats up over center trick cards (`Q♠` during `macro_felt` or `2♣ 3♣ 7♣` mid-trick)!
          // In Old Maid with 1-tier hand & laid human pairs, reserve extra band above the pair piles sitting just above the hand.
          // In Tactical 3-Card War, tuck tightly right above the 3 reserve cards (clear of BOTH lower felt medallions!).
          const stRect = aboveStack.getBoundingClientRect();
          const stackHeight = stRect.height > 1 ? stRect.height : 34;
          const isOldMaidSingleTierWithPairs =
            state.visual.gameId === 'old_maid' &&
            state.visual.humanHand.length < 8 &&
            (state.visual.tableTracker?.seatGroups?.some((g) => g.isHuman && g.sets.length > 0) ?? false);
          const isTacticalWarHand =
            state.visual.gameId === 'classic_war' && !Boolean(state.visual.humanHand[0]?.faceDown);
          const handGapPx = isOldMaidSingleTierWithPairs ? 36 : isTacticalWarHand ? 10 : 12;
          const minTopAllowed = Math.max(84, Math.round(vh * 0.24));
          const maxBottomPx = Math.max(72, Math.round(vh - minTopAllowed - stackHeight));
          const neededBottomPx = Math.max(72, Math.ceil(vh - minHandY + handGapPx));
          aboveStack.style.bottom = `${Math.min(maxBottomPx, neededBottomPx)}px`;
        } else {
          // During Classic Face-Down War or `macro_felt` (empty validHandRects),
          // park centered in the lower floor apron (bottom: 84px) completely BELOW center cards & strictly within [12px, vw-12px]!
          aboveStack.style.bottom = '84px';
        }
      }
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

    // 4c. Dock `.bc-banter` in the safe upper-mid broadcast corridor — HARD 0px overlap with hand cards, medallions, rival card fans & Wild-8 compass!
    const banterEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-testid="bc-banter-rail"]')
        : null;
    if (banterEl) {
      banterEl.style.top = '';
      banterEl.style.bottom = '';
      banterEl.style.left = '';
      banterEl.style.right = '';
      banterEl.style.maxWidth = '';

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
        if (r.width > 1 && r.height > 1 && r.top < vh * 0.35 && r.bottom < vh * 0.4) {
          topObs.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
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
      const headObs: BoxRect[] = visibleProjs.map((p) => ({
        left: p.headBounds.minX,
        top: p.headBounds.minY,
        right: p.headBounds.maxX,
        bottom: p.headBounds.maxY,
      }));
      // Protect rival torso & held card fan directly below each visible rival's head!
      const rivalHandObs: BoxRect[] = visibleProjs.map((p) => ({
        left: p.headBounds.minX - 24,
        top: p.headBounds.maxY,
        right: p.headBounds.maxX + 24,
        bottom: p.headBounds.maxY + Math.round(vh * 0.17),
      }));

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
      // On Portrait Classic War, guard BOTH War draw decks & their circular counter medallions
      // (left human `pond` stack + green badge, and right CPU `war-draw-cpu` stack + crimson badge hovering north)
      // so banter NEVER touches either deck or counter medallion even during opening riffle settle!
      if (isPortraitScreen && state.visual.gameId === 'classic_war') {
        centerStackObs.push(
          {
            left: 6,
            top: Math.round(vh * 0.515),
            right: Math.round(vw * 0.36),
            bottom: Math.round(vh * 0.63),
          },
          {
            left: Math.round(vw * 0.72),
            top: Math.round(vh * 0.43),
            right: vw - 6,
            bottom: Math.round(vh * 0.56),
          },
        );
      }

      const whisperObs: BoxRect[] = [];
      if (!isTableCam && !isShowdown) {
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]'));
        addRectIfVisible(whisperObs, uiRoot.querySelector<HTMLElement>('[data-testid="wild-suit-petals"]'));
      }
      const camBtnObs: BoxRect[] = [];
      addRectIfVisible(camBtnObs, tableCamBtn);
      addRectIfVisible(
        camBtnObs,
        typeof document !== 'undefined'
          ? document.querySelector<HTMLElement>('[data-testid="bc-table-cam-tally"]')
          : null,
      );

      const defaultTopFloor = isPortraitScreen || isLandscapeScreen ? 46 : 58;
      const safeTopFloor = Math.min(
        Math.round(vh * 0.25),
        topObs.reduce((mx, o) => Math.max(mx, Math.ceil(o.bottom) + 6), defaultTopFloor),
      );
      const padX = isPortraitScreen ? 10 : 16;

      const speakerCompass = (banterEl.dataset.seatCompass ?? 'north') as SeatCompass;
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

      const solveBanterSlot = (boxW: number, boxH: number) => {
        const viewportBottomCap = Math.max(safeTopFloor, vh - boxH - 12);
        const maxAllowedTop = Math.min(
          viewportBottomCap,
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
          if (westMed) addCand(leftCorridorX, westMed.bottom + 8, 6);
          if (eastMed) addCand(rightCorridorX, eastMed.bottom + 8, 8);
          if (hasActiveChyron) {
            addCand(leftCorridorX, Math.min(Math.round(vh * 0.24), maxAllowedTop), 10);
            addCand(rightCorridorX, Math.min(Math.round(vh * 0.24), maxAllowedTop), 11);
          }
          addCand(leftCorridorX, Math.min(Math.round(vh * 0.36), maxAllowedTop), 14);
          addCand(rightCorridorX, Math.min(Math.round(vh * 0.36), maxAllowedTop), 18);
        } else if (isLandscapeScreen) {
          // Mobile Landscape (844x390): open upper-center or upper-left/right sky corridor below top bar
          addCand((vw - boxW) * 0.5, safeTopFloor, 0);
          addCand(14, safeTopFloor, 2);
          addCand(vw - boxW - 14, safeTopFloor, 4);
          if (westMed) addCand(14, westMed.bottom + 6, 8);
          if (eastMed) addCand(vw - boxW - 14, eastMed.bottom + 6, 10);
        } else {
          // Mobile Portrait (390x844): STRICTLY prefer the safe upper-mid broadcast corridor FIRST
          // (beneath top rail / opposite open sky / under speaker nameplate), NEVER dropping onto lower cards unless upper band is blocked!
          const oppositeSideX =
            speakerCompass === 'west'
              ? vw - padX - boxW
              : speakerCompass === 'east'
                ? padX
                : padX;
          addCand(oppositeSideX, safeTopFloor, 0);
          addCand(padX, safeTopFloor, 1);
          addCand(vw - padX - boxW, safeTopFloor, 2);
          addCand((vw - boxW) * 0.5, safeTopFloor, 3);
          if (speakerMed) {
            const sx =
              speakerCompass === 'east'
                ? vw - padX - boxW
                : speakerCompass === 'west'
                  ? padX
                  : (vw - boxW) * 0.5;
            addCand(sx, speakerMed.bottom + 6, 2);
          }
          // Scan upper-sky corridor cleanly below edge cues & medallions (y = 48..220px)
          for (let ty = safeTopFloor; ty <= Math.min(maxAllowedTop, Math.round(vh * 0.34)); ty += 24) {
            addCand(oppositeSideX, ty, 5 + Math.round((ty - safeTopFloor) * 0.03));
            addCand(padX, ty, 6 + Math.round((ty - safeTopFloor) * 0.03));
            addCand(vw - padX - boxW, ty, 7 + Math.round((ty - safeTopFloor) * 0.03));
            addCand((vw - boxW) * 0.5, ty, 8 + Math.round((ty - safeTopFloor) * 0.03));
          }
          if (northMed) {
            addCand((vw - boxW) * 0.5, northMed.bottom + 6, 6);
          }
          // Mid-table fallback strictly above center felt discard/pair piles, whisper pill & foreground hand cards
          if (centerStackObs.length > 0) {
            const minCenterStackY = Math.min(...centerStackObs.map((s) => s.top));
            const aboveStackY = minCenterStackY - boxH - 6;
            if (aboveStackY >= safeTopFloor) {
              addCand(padX, aboveStackY, 18);
              addCand((vw - boxW) * 0.5, aboveStackY, 20);
            }
          }
          const midBandStart = Math.max(safeTopFloor, Math.round(vh * 0.36));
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
        for (const c of candidates) {
          const box: BoxRect = { left: c.left, top: c.top, right: c.left + boxW, bottom: c.top + boxH };
          const stackOv = ovArea(box, centerStackObs, 4);
          const cost =
            ovArea(box, validHandRects, 6) * 10_000_000 +
            ovArea(box, chyronObs, 8) * 8_000_000 +
            ovArea(box, topObs, 4) * 2_000_000 +
            ovArea(box, medObs, 4) * 1_500_000 +
            ovArea(box, whisperObs, 4) * 1_200_000 +
            ovArea(box, camBtnObs, 4) * 1_000_000 +
            stackOv * 950_000 +
            ovArea(box, headObs, 2) * 800_000 +
            ovArea(box, rivalHandObs, 2) * 450_000 +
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
    }
  }
}
