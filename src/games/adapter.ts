import type {
  AudioEventId,
  CanonicalDeckId,
  CanonicalWorldId,
  Card,
  DeckId,
  DifficultyTier,
  GameId,
  MascotId,
  Rank,
  Suit,
  TellKind,
  WorldId,
} from '../core/types';
import type {
  BroadcastOddsMode,
  BroadcastPacePreset,
  BroadcastPaceProfile,
  BystanderReactionSpec,
  BystanderWatchTarget,
  CamaraderieReaction,
  CrazyEightsStockRecycleBeat,
  DirectorBeatPhase,
  FeltGhostSlipSpec,
  GinShowdownSequence,
  GoFishHandoverBeat,
  LastCompletedTrick,
  MicroVictoryBeat,
  MobileBroadcastChyron,
  OldMaidHoverTensionSpec,
  PostHandBroadcastSummary,
  RivalThinkingGestureKind,
  RivalThinkingPhase,
  TableRivalryArc,
  WarChoreographyState,
  WarSpoilsRevealState,
} from './BroadcastTelemetryContract';

export * from './BroadcastTelemetryContract';

export interface ClassicHouseRules {
  /** Default 3 (Classic 3-Card War) vs 1 (Quick 1-Card War). */
  warTieBurnCount?: 3 | 1;
  /** Default false (Standard) vs true (Q♠ Breaks Hearts). */
  heartsQueenBreaks?: boolean;
  /** Default 'standard' (4-Way Pass) vs 'none' (No Pass). */
  heartsPassing?: 'standard' | 'none';
  /** Default 'unlimited' (Classic) vs 'draw_1' (Draw 1 & Pass). */
  crazyEightsDrawLimit?: 'unlimited' | 'draw_1';
  /** Default false (Standard Knock ≤ 10) vs true (Straight Gin Only, 0 DW). */
  ginStraightOnly?: boolean;
}

export interface ClubTableConfig {
  gameId: GameId;
  variantId: string;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[]; // length = playerCount - 1
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand';
  worldId: WorldId;
  deckId: DeckId;
  jumboIndex: boolean;
  autoPond: boolean;
  seed?: number;
  isDailyChallenge?: boolean;
  interactiveTableMode?: boolean;
  houseRules?: ClassicHouseRules;
}

export type GameMatchConfig = ClubTableConfig;

export type HandGroupKind = 'single' | 'pair' | 'trio' | 'set' | 'run' | 'suit_group';

export type HandSortMode = 'melds' | 'rank' | 'suit';

export type SeatCompass = 'south' | 'west' | 'north' | 'east';

/**
 * Canonical Parlor Compass Mapping:
 * - 2P: 0=South (Human), 1=North
 * - 3P: 0=South (Human), 1=West, 2=East
 * - 4P: 0=South (Human), 1=West, 2=North, 3=East
 */
export function resolveSeatCompass(seatIndex: number, playerCount: 2 | 3 | 4): SeatCompass {
  if (seatIndex <= 0) return 'south';
  if (playerCount === 2) return 'north';
  if (playerCount === 3) return seatIndex === 1 ? 'west' : 'east';
  if (seatIndex === 1) return 'west';
  if (seatIndex === 2) return 'north';
  return 'east';
}

export type DirectorBeatKind =
  | 'hand_deal_shuffle'
  | 'rival_draw'
  | 'rival_play'
  | 'old_maid_hover_tell'
  | 'big_score_or_book'
  | 'caught_old_maid'
  | 'hearts_queen_drop'
  | 'gin_knock'
  | 'undercut'
  | 'shoot_the_moon'
  | 'war_tie_clash'
  | 'go_fish_wish'
  | 'go_fish_refill'
  | 'crazy_draw_chain'
  | 'hand_showdown_start'
  | 'match_win'
  | 'match_bust'
  // Launch-game broadcast beats (Phase 0)
  | 'war_tie_buildup'
  | 'war_burn_step'
  | 'war_spoils_reveal'
  | 'war_recycle_won_pile'
  | 'gofish_hook_armed'
  | 'gofish_caught_on_line'
  | 'hearts_moon_watch'
  | 'hearts_queen_danger'
  | 'gin_knock_reveal_buildup'
  | 'gin_layoff_cascade'
  | 'old_maid_hover_tension'
  | 'crazy_eights_one_card_alert'
  | 'crazy_eights_recycle'
  | 'match_point_tension'
  | 'lead_change'
  // Day-1 Poker & Blackjack broadcast beats (Phase 0)
  | 'poker_all_in_runout'
  | 'poker_river_sweat'
  | 'poker_hero_tank'
  | 'poker_bluff_caught'
  | 'blackjack_dealer_peek_suspense'
  | 'blackjack_natural_21'
  | 'blackjack_split_spotlight'
  | 'blackjack_double_down_flip';

export interface DirectorGameplayBeat {
  seq: number;
  kind: DirectorBeatKind;
  id?: string;
  actorId?: string;
  actorCompass?: SeatCompass;
  mascotId?: MascotId;
  targetId?: string;
  targetCompass?: SeatCompass;
  cards?: Card[];
  pointsDelta?: number;
  /** Optional 1-based step index (e.g. Classic War interactive burn lay `1 | 2 | 3`). */
  stepIndex?: number;
  intensity?: 'subtle' | 'normal' | 'dramatic';
  label?: string;
  timestamp?: number;
  phase?: DirectorBeatPhase;
  bystanderReactions?: BystanderReactionSpec[];
  leaseMs?: number;
  skippable?: boolean;
}

export type HumanQuickReactionId =
  | 'nice_play'
  | 'no_way'
  | 'go_fish_taunt'
  | 'bluff_check'
  | 'good_game';

export interface RuleRejectionEvent {
  cardId?: string;
  target?: string;
  reason: string;
  timestamp: number;
}

export interface SeatSummary {
  seatIndex: number;
  playerId: string;
  isHuman: boolean;
  compass: SeatCompass;
  seatCompass: SeatCompass;
  name: string;
  mascotId?: MascotId;
  score: number;
  handCount: number;
  secondaryStatLabel: string;
  isActiveTurn: boolean;
  lastActionShort?: string;
}

export interface RecentPlayEntry {
  id: string;
  actorId?: string;
  actorCompass?: SeatCompass;
  actorName: string;
  summary: string;
  isHighlight?: boolean;
}

export interface StructuredCoachHint {
  title: string;
  recommendedLabel: string;
  reason: string;
  highlightCardId?: string;
  highlightTarget?: string;
}

export interface SelectedCardPreview {
  cardId: string;
  clickKey: string;
  card: Card;
  cardLabel: string;
  actionLabel: string;
  detailLabel: string;
  canCommit: boolean;
  illegalReason?: string;
}

export interface CompletedTrickPlayCard {
  seatIndex: number;
  compass: SeatCompass;
  playerId: string;
  playerName: string;
  card: Card;
  isWinningCard: boolean;
}

export interface CompletedTrickHold {
  trickNumber: number;
  plays: CompletedTrickPlayCard[];
  cardIds: string[];
  winnerId: string;
  winnerName: string;
  winnerSeatIndex: number;
  winnerCompass: SeatCompass;
  winningCard: Card;
  pointsInTrick: number;
  rawPenaltyPoints: number;
  hasQueenOfSpades: boolean;
  hasJackOfDiamonds: boolean;
  recommendedDwellMs: number;
}

export type WarTieStagePhase =
  | 'idle'
  | 'tie_clash'
  | 'burn_1'
  | 'burn_2'
  | 'burn_3'
  | 'awaiting_champion'
  | 'war_resolved';

export interface WarTieBeatCard {
  id: string;
  ownerId: string;
  ownerCompass: 'south' | 'north';
  card: Card;
  faceUp: boolean;
  beatIndex: number;
  beatLabel: 'TIE!' | '1' | '2' | '3' | 'FLIP!';
  revealDelayMs: number;
}

export interface WarTieStageState {
  active: boolean;
  warDepth: number;
  stage: WarTieStagePhase;
  stepIndex: number;
  totalSteps: number;
  totalBurnPairs: number;
  visibleBurnPairs: number;
  chantLabel: string;
  potSizeAtStake: number;
  tiedRankLabel: string;
  beats: WarTieBeatCard[];
  cardIds: string[];
  winnerId?: string;
  winnerName?: string;
  winnerCompass?: 'south' | 'north';
  spoilsWon?: number;
  recommendedStepMs: number;
  spoilsReveal?: WarSpoilsRevealState;
  peelSqueezeProgress?: number;
  /** True when the player lays War burn cards step-by-step via taps (`1 -> 2 -> 3 -> FLIP!`) instead of auto-timer advance. */
  interactiveStepByStep?: boolean;
  /** Interactive burn cards laid so far (`0..warRequiredBurnCount`). */
  warStakesLaidCount?: number;
  /** Total burn cards required per player before the Champion Flip (`3` default, `1` quick-war, capped by deck). */
  warRequiredBurnCount?: number;
}

export interface WarVisualState {
  warStakesLaidCount: number;
  warRequiredBurnCount: number;
  awaitingBurnLay: boolean;
  awaitingChampionFlip: boolean;
  humanDrawPileCount: number;
  humanWonPileCount: number;
  cpuDrawPileCount: number;
  cpuWonPileCount: number;
  lastRoundWinnerId?: string;
  lastRoundWinnerCompass?: 'south' | 'north';
  lastRoundPotCards: Card[];
  lastRoundWasWar: boolean;
  collectPending: boolean;
  potCleared: boolean;
  recommendedCollectHoldMs: number;
  recycledWonPilePlayerIds: string[];
}

export interface VisualHandCard {
  card: Card;
  clickKey: string; // e.g. card.id across all 6 games (with legacy "rank:12" support in Go Fish)
  groupId: string;
  groupKind: HandGroupKind;
  indexInGroup: number;
  groupSize: number;
  isSelected: boolean;
  isPlayable: boolean;
  isHinted: boolean;
  hasPairMate?: boolean;
  faceDown?: boolean;
  isGoFishSetReady?: boolean;
  isGoFishCapReady?: boolean;
  badgeText?: string;
  isDangerHighlight?: boolean;
  isNewlyReceived?: boolean;
  isBaitJutted?: boolean;
  splitHandIndex?: number;
  isDoubleDownCard?: boolean;
}

export type PartnerDecisionPosture =
  | 'idle'
  | 'scanning_cards'
  | 'thinking_hard'
  | 'hesitating'
  | 'confident_lean'
  | 'surprised_jolt'
  | 'caught_groan'
  | 'speaking'
  | 'head_shake_deny'
  | 'celebrate_nod'
  | 'protective_clutch'
  | 'nervous_watch';

export interface SeatRankChip {
  label: string; // e.g. "K", "7", "8♦", "Q♠", "♥×3"
  isNew?: boolean;
  tone?: 'neutral' | 'amber' | 'danger' | 'suit_red';
}

export interface TableSpotlightReveal {
  id: string;
  actorId: string;
  actorName: string;
  actorCompass: SeatCompass;
  kickerLabel: string;
  detailLabel?: string;
  cards: Card[];
  tone: 'pair' | 'book' | 'transfer' | 'discard_snatch' | 'opening_wave';
  openingSeatsSummary?: Array<{ seatName: string; ranksLabel: string }>;
}

export interface RankDeductionCell {
  rank: Rank;
  shortLabel: string;
  outCount: number;
  totalInDeck: number;
  status: 'all_live' | 'partial_out' | 'all_out' | 'odd_queen_alert';
  heldByHumanCount: number;
  ownerTag?: string;
}

export interface SeatCollectedSetGroup {
  seatId: string;
  seatName: string;
  compass: SeatCompass;
  isHuman: boolean;
  sets: Array<{
    id: string;
    label: string;
    cards: Card[];
    isRecent?: boolean;
    capActionId?: string;
    capBonusLabel?: string;
  }>;
}

export interface TableCardsTrackerModel {
  buttonLabel: string;
  buttonShortLabel: string;
  sheetTitle: string;
  sheetSubtitle: string;
  rankGrid?: RankDeductionCell[];
  seatGroups?: SeatCollectedSetGroup[];
  discardGraveyard?: Array<{
    card: Card;
    statusLabel: string;
    takenByRival?: boolean;
    isTop?: boolean;
  }>;
  heartsTracker?: {
    queenOfSpadesStatus: string;
    queenTaken: boolean;
    aceKingSpadesOut: string[];
    heartsBroken: boolean;
    heartsOutRanks: Rank[];
  };
  crazyEightsTracker?: {
    activeSuit: Suit;
    wildEightsPlayed: number;
    suitCounts: Record<Suit, number>;
    recentDiscards: Card[];
  };
  recentNotes?: string[];
}

export interface VisualRivalSeat {
  playerId: string;
  seatIndex?: number;
  seatCompass?: SeatCompass;
  compass?: SeatCompass;
  name: string;
  mascotId: MascotId;
  score: number;
  secondaryLabel: string;
  handCount: number;
  isActiveTurn: boolean;
  isTargetable: boolean;
  isSelectedTarget: boolean;
  lastActionShort?: string;
  /** True in Old Maid when human can pluck a specific blind card slot 0..handCount-1 from this rival's paws */
  allowBlindSlotPick?: boolean;
  hintedBlindSlot?: number;
  prowledBlindSlot?: number;
  activeTellKind?: TellKind;
  activeTell?: {
    kind: TellKind;
    slotIndices: number[];
    caption?: string;
  };
  decisionPosture?: PartnerDecisionPosture;
  /** Live thinking beat for physical hand tilt + hesitation card slide ('idle' | 'scanning_hand' | 'considering_card' | 'committing'). */
  thinkingPhase?: RivalThinkingPhase;
  /** Signature per-animal physical thinking gesture when actively deliberating (100% public-only). */
  thinkingGestureKind?: RivalThinkingGestureKind;
  /** Monotonic impulse token so consecutive physical reactions re-trigger crisp spring motion */
  reactionSeq?: number;
  isDeliberatingHeavy?: boolean;
  rankChipsPrefix?: string;
  rankChips?: SeatRankChip[];
  rankChipsOverflowCount?: number;
  speechSlip?: {
    headline: string;
    detail?: string;
    tone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration';
    /** Optional air-pocket 2-beat reply stagger delay in ms (e.g. 850ms) */
    staggerMs?: number;
  };
}

export interface VisualCenterCard {
  id: string;
  card: Card;
  faceUp: boolean;
  /** Optional unambiguous seat/player owner ID (e.g. 'human' vs 'cpu-1' in Classic War clashes). */
  ownerId?: string;
  /** Local offset in meters relative to table center (0, surfaceY, 0) */
  offsetX: number;
  offsetZ: number;
  offsetY?: number;
  rotY?: number;
  tiltX?: number;
  isClickable?: boolean;
  clickActionId?: string;
  highlight?: 'none' | 'playable' | 'selected' | 'winner';
  compass?: SeatCompass;
  revealDelayMs?: number;
  beatLabel?: string;
  splitHandIndex?: number;
  isDoubleDownCard?: boolean;
}

export type TableStackKind =
  | 'pair'
  | 'trio'
  | 'book'
  | 'gin_meld'
  | 'war_deck'
  | 'war_spoils';

export interface VisualTableStack {
  id: string;
  ownerId: string;
  ownerCompass?: SeatCompass;
  ownerName?: string;
  stackKind?: TableStackKind;
  side: 'left' | 'right';
  cards: Card[];
  faceUp: boolean;
  sealLabel?: string; // e.g. "Q", "7", "×2", "GIN"
  sealColor?: string;
  isClickable?: boolean;
  clickActionId?: string;
  shimmer?: boolean;
}

export type CardFlightEndpoint =
  | 'pond'
  | { pondSlot: number }
  | 'discard'
  | 'human'
  | 'war_cpu_deck'
  | 'meld_left'
  | 'meld_right'
  | { rivalId: string; slotIndex?: number }
  | { tableStackId: string }
  | { centerCardId: string };

export interface CardFlightSpec {
  card: Card;
  faceUp: boolean;
  startFaceUp?: boolean;
  from: CardFlightEndpoint;
  fromWorldPos?: [number, number, number];
  to: CardFlightEndpoint;
  delayMs?: number;
  durationMs?: number;
  peekPoise?: boolean;
  holdDestinationUntilLand?: boolean;
}

export interface VisualCoinControl {
  visible: boolean;
  topLabel: string;    // e.g. "HOOK", "KNOCK", "GIN!", "FLIP", "PASS 3", "SHUFFLE"
  subLabel: string;    // e.g. "×2", "≤10", "+25", "WAR", "3/3", "FAN"
  armed: boolean;
  enabled: boolean;
  accentHex?: string;
}

export interface VisualScorepadModel {
  gameTitle: string;
  subtitle: string;
  rows: Array<{
    name: string;
    scoreText: string;
    detailText: string;
    isLeader: boolean;
    isActive: boolean;
  }>;
  footerPrompt: string;
}

export interface FlightBeatSpec {
  id: string;
  card?: Card;
  faceUp: boolean;
  from: 'pond' | 'discard' | 'human' | { rivalId: string };
  to: 'pond' | 'discard' | 'human' | 'meld_left' | 'meld_right' | { rivalId: string };
  audio?: AudioEventId;
  durationMs?: number;
}

export interface TableSceneVisualState {
  gameId: GameId;
  worldId: CanonicalWorldId;
  deckId: CanonicalDeckId;
  isHumanTurn: boolean;
  isHandFocusReady: boolean; // Drives Option L3 Adaptive Split-Focus zoom
  phase: 'playing' | 'choosing_wild_suit' | 'passing_cards' | 'hand_over' | 'match_over';
  pond: {
    visible: boolean;
    count: number;
    style: 'fanned_pond' | 'neat_stock';
    isClickable: boolean;
    shimmer: boolean;
    pebbleLabel: string;
  };
  activeWildSuit?: Suit;
  passEnvelope?: {
    directionLabel: string; // "PASS LEFT", "PASS RIGHT", "PASS ACROSS"
    selectedCount: number;
    requiredCount: number;
    readyToSend: boolean;
    passTrayCards?: Card[];
    recipientName?: string;
  };
  ginDefenderLayoff?: {
    knockerName: string;
    knockerDeadwoodPts: number;
    defenderDeadwoodPts: number;
    legalLayoffCardIds: string[];
    isUndercut: boolean;
  };
  centerCards: VisualCenterCard[];
  tableStacks: VisualTableStack[];
  rivals: VisualRivalSeat[];
  humanHand: VisualHandCard[];
  scorepad: VisualScorepadModel;
  coin: VisualCoinControl;
  canUndo: boolean;
  canHint: boolean;
  hintCaption?: string;
  diegeticPrompt?: string;
  statusRibbon?: {
    actor: string;
    headline: string;
    detail: string;
    tone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration';
  };
  dimUnplayableCards?: boolean;
  handSortMode?: HandSortMode;
  availableHandSortModes?: readonly HandSortMode[];
  hasCustomHandOrder?: boolean;
  customHandOrder?: readonly string[];
  selectedCardId?: string;
  selectedActionLabel?: string;
  previewActionLabel?: string;
  selectedCardPreview?: SelectedCardPreview;
  canClaimTram?: boolean;
  canHoldAndPass?: boolean;
  holdableOldMaidPairCount?: number;
  pendingGoFishReply?: {
    askerId: string;
    askerName: string;
    rank: Rank;
    matchingCount: number;
    callHook?: boolean;
    /** Bespoke species-voiced rival ask line (<= 52 chars, zero generic "Got any...?" boilerplate). */
    headline?: string;
  };
  lastDirectorBeat?: DirectorGameplayBeat;
  ginFirstUpcardOption?: {
    upcard: Card;
    isDealerOption: boolean;
    canPass: boolean;
    mustDrawStock: boolean;
  };
  blackjackShoe?: {
    totalCards: number;
    remainingCards: number;
    cutCardDepthCards: number;
    dealerPeekingHoleCard?: boolean;
  };
  pokerPotChips?: number;
  seatBetChips?: Record<string, number>;
  dealerSeat?: SeatCompass;
  communityCards?: Card[];
  slammableGoFishRanks?: Rank[];
  capableGoFishRanks?: Rank[];
  seatCompass?: SeatCompass;
  seats?: SeatSummary[];
  recentPlays?: RecentPlayEntry[];
  structuredHint?: StructuredCoachHint;
  lastRejection?: RuleRejectionEvent;
  completedTrickHold?: CompletedTrickHold;
  warTieStage?: WarTieStageState;
  warVisualState?: WarVisualState;
  activeSpotlightReveal?: TableSpotlightReveal;
  tableTracker?: TableCardsTrackerModel;
  humanProbedSlot?: number;
  humanHud?: {
    summaryLabel: string;
    rankChipsPrefix?: string;
    rankChips?: SeatRankChip[];
    rankChipsOverflowCount?: number;
    ginDeadwood?: {
      points: number;
      status: 'normal' | 'knock_ready' | 'gin';
      badgeLabel: string;
    };
  };
  // Mobile-First Broadcast Telemetry (Phase 0 — 100% additive)
  activeBroadcastChyron?: MobileBroadcastChyron | null;
  feltGhostSlip?: FeltGhostSlipSpec | null;
  postHandBroadcastSummary?: PostHandBroadcastSummary | null;
  warSpoilsReveal?: WarSpoilsRevealState | null;
  goFishHandoverBeat?: GoFishHandoverBeat | null;
  ginShowdownSequence?: GinShowdownSequence | null;
  /** Optional 3D tabletop showdown meld/deadwood/layoff groups (Gin Rummy). */
  showdownCards?: {
    northMelds: Card[][];
    northDeadwood: Card[];
    southMelds: Card[][];
    southDeadwood: Card[];
    layoffCardIds: string[];
  } | null;
  /** Live current-hand penalty points taken by Human in Hearts (e.g. 13 after taking Q♠, -10 after J♦). */
  humanHandPenaltyPts?: number;
  /** Live score delta for Human during the active hand (matches humanHandPenaltyPts in Hearts). */
  humanScoreDelta?: number;
  /** Hearts: player who actually led the first card of the active trick (never confused with current high card!). */
  trickLeaderName?: string;
  /** Hearts: exact card that led the active trick (e.g. '2♣'). */
  trickLeadCard?: string;
  /** Hearts: currently winning/highest card of the led suit in the active trick (e.g. '7♣'). */
  trickHighCard?: string;
  /** Hearts: player currently holding the highest card of the led suit in the active trick. */
  trickHighHolderName?: string;
  /** Hearts: true ONLY on the exact play/beat when Hearts broke (clears on next play/hand/undo). */
  heartsJustBroken?: boolean;
  /** Old Maid: revealed lone unpairable Queen at hand_over/match_over showdown for face-up camera spotlight. */
  loserRevealedQueenCard?: Card;
  /** Old Maid: seat id of the player caught with the lone Queen at showdown. */
  loserRevealedQueenOwnerId?: string;
  /** Gin Rummy: live formed melds in Human's hand from the exact DFS optimal meld solver for tactile fan clustering. */
  humanFormedMelds?: Array<{ kind: 'set' | 'run'; cardIds: string[] }>;
  /** Gin Rummy: live unmelded deadwood card IDs in Human's hand (exact complement of humanFormedMelds). */
  humanDeadwoodCardIds?: string[];
  /** True ONLY when Crazy Eights' current suit change was declared by an actual Wild 8 (false after normal plays). */
  crazyEightsWildDeclared?: boolean;
  lastCompletedTrick?: LastCompletedTrick | null;
  oldMaidHoverTension?: OldMaidHoverTensionSpec | null;
  crazyEightsRecycleBeat?: CrazyEightsStockRecycleBeat | null;
  oneCardDangerSeats?: string[];
  publicVoidSuits?: Record<string, Suit[]>;
  broadcastPacePreset?: BroadcastPacePreset;
  broadcastPaceProfile?: BroadcastPaceProfile;
  broadcastOddsMode?: BroadcastOddsMode;
  /** Live thinking phase of the active AI rival ('idle' | 'scanning_hand' | 'considering_card' | 'committing'). */
  rivalThinkingPhase?: RivalThinkingPhase;
  /** Player ID of the currently thinking AI rival (when rivalThinkingPhase !== 'idle'). */
  thinkingRivalId?: string;
  /** Where non-active seated animals should glance (active speaker, freshly landed card, or Human's turn). */
  bystanderWatchTarget?: BystanderWatchTarget;
  /** Recommended physical settle beat (350–480ms) after Human lays a card before the next AI begins thinking. */
  postHumanSettleMs?: number;
  /** Classic War: staged 1-2-3-FLIP stakes + captured spoils face-up reveal fan with highlighted royals. */
  warChoreography?: WarChoreographyState | null;
  /** Mid-hand physical micro-victory card beat across Go Fish, Old Maid, Hearts, Gin Rummy & Crazy Eights. */
  microVictoryBeat?: MicroVictoryBeat | null;
  /** Synchronized cross-table camaraderie reactions so all seated friends react to each other & the felt. */
  camaraderieReactions?: CamaraderieReaction[];
  /** Live 0..1 public table tension dial for dynamic lighting, ambient audio stems & camera breathing. */
  tableHeat?: number;
  /** Active session-persistent rivalry story beat (hot streak, double war, repeat Q♠, tell read, final standoff). */
  rivalryArc?: TableRivalryArc | null;
}

export type TableSceneState = TableSceneVisualState;

export interface UniversalPostHandSummary {
  gameId: GameId;
  gameTitle: string;
  handNumber: number;
  isHandComplete?: boolean;
  isMatchOver: boolean;
  winnerId: string;
  winnerName: string;
  headline: string;
  subheadline: string;
  accuracyPct?: number;
  undosUsed: number;
  recentPlays?: RecentPlayEntry[];
  standings: Array<{
    playerId: string;
    name: string;
    score: number;
    deltaText: string;
    detail: string;
    isWinner: boolean;
  }>;
  highlights: Array<{ label: string; value: string }>;
  goFishCoaching?: {
    decisionAccuracyPct: number;
    optimalCount: number;
    totalDecisions: number;
    luckIndex: number;
    bestMoveNote?: string;
    biggestMissNote?: string;
    replayFrames: Array<{
      seq: number;
      turnNumber: number;
      message: string;
      pondCount: number;
      meldsTotal: number;
      scoresText: string;
      humanHandLabels: string[];
      revealedTellNote?: string;
    }>;
  };
  ginShowdown?: {
    outcome: string;
    knockerName: string;
    defenderName: string;
    knockerMelds: string[][];
    knockerDeadwood: string[];
    knockerDeadwoodPts: number;
    defenderMelds: string[][];
    defenderLayoffs: string[];
    defenderDeadwood: string[];
    defenderNetDeadwoodPts: number;
    pointsAwarded: number;
  };
}
