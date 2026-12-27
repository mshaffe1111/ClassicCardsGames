import type {
  ActiveBossChallengeSpec,
  AudioEventId,
  BossMatchInfoSpec,
  BossTourChallengeLaunchConfig,
  CanonicalDeckId,
  CanonicalWorldId,
  Card,
  DeckId,
  DifficultyTier,
  GameId,
  MascotId,
  PlayerTableEmoteId,
  PokerStareDownTellType,
  Rank,
  RivalActiveVisualTell,
  RivalEmotionalReactionId,
  RivalEmotionalReactionSpec,
  RivalTemperamentState,
  SeatCompass6Max,
  Suit,
  TellKind,
  VenueId,
  WorldId,
} from '../core/types';
import type {
  ActionStatementSpec,
  BroadcastOddsMode,
  BroadcastPacePreset,
  BroadcastPaceProfile,
  BystanderReactionSpec,
  BystanderWatchTarget,
  CamaraderieReaction,
  ClutchDramaReason,
  ClutchDramaSpec,
  CrazyEightsStockRecycleBeat,
  DirectorBeatPhase,
  FeltGhostSlipSpec,
  GinShowdownRevealBeat,
  GinShowdownSequence,
  GoFishHandoverBeat,
  HandOutcomeCeremonySpec,
  HeartRatePulseTone,
  HeroParticipationState,
  LastCompletedTrick,
  LaydownRevealBeatSpec,
  MicroVictoryBeat,
  TableEventPopSpec,
  MobileBroadcastChyron,
  NorthStarBroadcastTelemetry,
  OldMaidHoverTensionSpec,
  PostHandBroadcastSummary,
  RivalThinkingGestureKind,
  RivalThinkingPhase,
  SeatDepartureEvent,
  SilentReactionTelemetry,
  SpectatorFlowState,
  TablePaceSetting,
  TableRivalryArc,
  TvBroadcastDirectorSpec,
  WarChoreographyState,
  WarFourthCardRevealSpec,
  WarSpoilsRevealState,
} from './BroadcastTelemetryContract';
import type {
  BlackjackBroadcastSnapshot,
  BlackjackDealerPeekBeat,
  PokerBlackjackSceneVisualBridge,
  PokerBroadcastSnapshot,
  PokerSidePotSpec,
  PokerStreet,
  RivalHandPose,
} from './PokerBlackjackContract';

export * from './BroadcastTelemetryContract';
export {
  POKER_CHIP_DENOMINATIONS,
  POKER_SEAT_COMPASS_6MAX,
  snapChipBetAmount,
  type BlackjackBroadcastSnapshot,
  type BlackjackDealerPeekBeat,
  type BlackjackHandOutcome,
  type BlackjackHandStatus,
  type BlackjackLegalActions,
  type BlackjackPayoutRatio,
  type BlackjackShoeSceneState,
  type BlackjackShoeTelemetry,
  type BlackjackSplitHandSceneState,
  type BlackjackSplitHandTelemetry,
  type BlackjackTablemateHandSceneState,
  type BlackjackTablemateSeatTelemetry,
  type BlackjackTablemateSingleHandSceneState,
  type RivalHandPose,
  type PokerActionBeatKind,
  type PokerAllInRunoutTelemetry,
  type PokerBlackjackSceneVisualBridge,
  type PokerBluffConfession,
  type PokerBluffConfessionKind,
  type PokerBroadcastBeat,
  type PokerBroadcastSnapshot,
  type PokerChipDenomination,
  type PokerHeroGestureContract,
  type PokerPostHandXRaySummary,
  type PokerShowdownSeatRanking,
  type PokerSidePotSpec,
  type PokerStreet,
  type PokerXRayCurvePoint,
} from './PokerBlackjackContract';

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
  /** Blackjack dealer rule: false = Stand on Soft 17 (S17), true = Hit Soft 17 (H17). */
  blackjackDealerHitsSoft17?: boolean;
  /** Blackjack natural payout: '3:2' (Vegas Classic) or '6:5'. */
  blackjackPayout?: '3:2' | '6:5';
  /** Blackjack Late Surrender toggle (default true). */
  blackjackLateSurrender?: boolean;
  /** Optional House Dealer mascot host for Blackjack (defaults to neutral House Dealer). */
  blackjackDealerMascotId?: MascotId;
  /** Hold'em ante toggle for Turbo / Club action. */
  pokerAntes?: boolean;
}

export interface ClubTableConfig {
  gameId: GameId;
  variantId: string;
  playerCount: 1 | 2 | 3 | 4 | 5 | 6;
  opponents: MascotId[]; // length = playerCount - 1 (or 0..3 tablemates in Blackjack)
  difficulty: DifficultyTier;
  targetMode: 'quick' | 'standard' | 'grand';
  worldId: WorldId;
  deckId: DeckId;
  jumboIndex: boolean;
  autoPond: boolean;
  seed?: number;
  isDailyChallenge?: boolean;
  interactiveTableMode?: boolean;
  /** Optional persisted club bankroll carried over for Texas Hold'em & Blackjack (falls back to venue/mode default when undefined or busted <= 0). */
  startingBankroll?: number;
  houseRules?: ClassicHouseRules;
}

export type GameMatchConfig = ClubTableConfig;

export type HandGroupKind = 'single' | 'pair' | 'trio' | 'set' | 'run' | 'suit_group';

export type HandSortMode = 'melds' | 'rank' | 'suit';

export type SeatCompass = 'south' | 'west' | 'north' | 'east';

/**
 * Canonical Parlor Compass Mapping:
 * - 1P..2P: 0=South (Human), 1=North
 * - 3P: 0=South (Human), 1=West, 2=East
 * - 4P: 0=South (Human), 1=West, 2=North, 3=East
 * - 5P..6P: 0=South, 1..2=West, 3=North, 4..5=East (coarse 4-way fallback; use resolveSeatCompass6Max for exact 6-Max slots)
 */
export function resolveSeatCompass(
  seatIndex: number,
  playerCount: 1 | 2 | 3 | 4 | 5 | 6,
): SeatCompass {
  if (seatIndex <= 0) return 'south';
  if (playerCount <= 2) return 'north';
  if (playerCount === 3) return seatIndex === 1 ? 'west' : 'east';
  if (playerCount === 4) {
    if (seatIndex === 1) return 'west';
    if (seatIndex === 2) return 'north';
    return 'east';
  }
  if (playerCount === 5) {
    if (seatIndex === 1 || seatIndex === 2) return 'west';
    if (seatIndex === 3) return 'north';
    return 'east';
  }
  if (seatIndex === 1 || seatIndex === 2) return 'west';
  if (seatIndex === 3) return 'north';
  return 'east';
}

/**
 * Exact 6-Max Seat Compass Mapping (`SeatCompass6Max`):
 * - 2P: south, north
 * - 3P: south, west_near, east_near
 * - 4P: south, west_near, north, east_near
 * - 5P: south, west_near, west_far, east_far, east_near
 * - 6P: south, west_near, west_far, north, east_far, east_near
 */
export function resolveSeatCompass6Max(
  seatIndex: number,
  playerCount: 1 | 2 | 3 | 4 | 5 | 6,
): SeatCompass6Max {
  if (seatIndex <= 0) return 'south';
  if (playerCount <= 2) return 'north';
  if (playerCount === 3) return seatIndex === 1 ? 'west_near' : 'east_near';
  if (playerCount === 4) {
    if (seatIndex === 1) return 'west_near';
    if (seatIndex === 2) return 'north';
    return 'east_near';
  }
  if (playerCount === 5) {
    const order: readonly SeatCompass6Max[] = ['south', 'west_near', 'west_far', 'east_far', 'east_near'];
    return order[Math.min(seatIndex, order.length - 1)];
  }
  const order6: readonly SeatCompass6Max[] = ['south', 'west_near', 'west_far', 'north', 'east_far', 'east_near'];
  return order6[Math.min(seatIndex, order6.length - 1)];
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
  | 'poker_stare_down'
  | 'poker_rabbit_hunt'
  | 'blackjack_dealer_peek_suspense'
  | 'blackjack_natural_21'
  | 'blackjack_split_spotlight'
  | 'blackjack_double_down_flip'
  | 'seat_departed';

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
  /** Stage 3 P0 #2: Explicit character hand pose (`'table_rest'` for BJ dealer/tablemates & folded/0-card seats; `'holding_cards'` only when holding cards). */
  handPose?: RivalHandPose;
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
  /** Stage 5 C4 Pillar 2: Living session rival psychology state (`calm` | `tilted` | `ice_cold`). */
  temperament?: RivalTemperamentState;
  /** Stage 5 C4 Pillar 2: Crisp nameplate footer tag (`TILTED` | `LOCKED IN` | null). */
  temperamentLabel?: string | null;
  /** Stage 5 C4 Pillar 2: Species-authentic visual shader tell cue (`ear_perk` | `shell_duck` | `hue_shift` | `slow_fan` | `sweat_spike`). */
  activeVisualTell?: RivalActiveVisualTell | null;
  /** Stage 13 Chunk 1: Canonical 6-state rival emotional reaction & gaze state mirrored 1:1 with `visual.rivalReactions[playerId]`. */
  emotionalReaction?: RivalEmotionalReactionSpec;
  /** Monotonic impulse token so consecutive physical reactions re-trigger crisp spring motion */
  reactionSeq?: number;
  isDeliberatingHeavy?: boolean;
  rankChipsPrefix?: string;
  rankChips?: SeatRankChip[];
  rankChipsOverflowCount?: number;
  seatCompass6Max?: SeatCompass6Max;
  isDealer?: boolean;
  isSmallBlind?: boolean;
  isBigBlind?: boolean;
  isFolded?: boolean;
  isAllIn?: boolean;
  isEliminated?: boolean;
  /** True once a rival busts out ($0 in Poker) or clears out safely (Old Maid) so Graphics vacates their chair cleanly. */
  seatDeparted?: boolean;
  /** Dynamic species-authentic Heart Rate BPM for live UI pulse badges & Audio heartbeat sync. */
  heartRateBpm?: number;
  heartRateBaselineBpm?: number;
  heartRateTone?: HeartRatePulseTone;
  /** Pure public-memory list of ranks recently requested by this rival in Go Fish (zero peeking). */
  lastSoughtRanks?: Rank[];
  /** Direct UI micro-tag aliases (`Asked: 8` / `Last Asked: 8s`), synced 1:1 with `lastSoughtRanks`. */
  lastAskedRank?: Rank;
  lastAskedLabel?: string;
  askedRanks?: Rank[];
  betChips?: number;
  stackChips?: number;
  /** Strictly undefined mid-hand! Populated ONLY during legally tabled All-In Runout or non-mucked Showdown. */
  revealedHoleCards?: [Card, Card] | null;
  /** Showdown / All-In Runout hand category label (e.g. 'Flush', 'Two Pair', 'Mucked'). */
  showdownRankLabel?: string;
  /** Strictly undefined unless Hold'em `all_in_runout` is active with cards legally face-up! */
  allInEquityPct?: number;
  /** Human-readable ESPN/PokerGO live outs summary during `all_in_runout` (e.g. '11 outs · Any ♥ or 9'). */
  allInOutsSummary?: string;
  /** Ultra-scannable 0.1s Poker action tag for 6-Max mobile nameplates. */
  lastActionTag?: PokerLastActionTag;
  /** Numeric chip amount paired with `lastActionTag` (when applicable). */
  lastActionAmount?: number;
  /** Stage 9 persistent street-scoped Hold'em action pill (cleared cleanly on new street; keeps FOLD & ALL-IN). */
  streetLastAction?: PokerStreetLastActionSpec | null;
  /** Stage 10 typed Blackjack seat action/settlement tag for Rock-Steady Studio Monitors (cleared per hand). */
  blackjackLastActionTag?: BlackjackSeatActionTag | null;
  /** Session count of caught bluffs on this rival (inline "Caught bluffing ×2" read badge). */
  caughtBluffCount?: number;
  /** Live text-free physical chip push tell style (never leaks hidden cards!). */
  chipSplashStyle?: PokerChipSplashStyle;
  /** True when Sunny (`clover`) hits a big flop/turn monster — triggers muffled under-chair tail-thump audio cue! */
  tailThumpAudio?: boolean;
  /** True when this rival is currently on 5-hand AI Tilt (drives fuming expr + sloppy chips, zero RPG badge!). */
  isTilted?: boolean;
  /** Remaining tilted hands (0..5) when on AI Tilt. */
  tiltedHandsRemaining?: number;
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

export type PokerRivalActionKey = 'poker_peek' | 'poker_check' | 'poker_bet' | 'poker_fold';

export interface RivalActionBeat {
  seatId: string;
  compass: SeatCompass6Max;
  actionKey: PokerRivalActionKey;
  durationMs: number;
}

export type ChipTransferKind =
  | 'blind'
  | 'ante'
  | 'bet'
  | 'call'
  | 'raise'
  | 'all_in'
  | 'pot_sweep'
  | 'refund'
  | 'bj_wager'
  | 'bj_payout'
  | 'bj_insurance'
  | 'bj_loss';

export type PokerLastActionTag = 'CHECK' | 'CALL' | 'BET' | 'RAISE' | 'ALL-IN' | 'FOLD';

/** Stage 9 persistent street-scoped Hold'em seat action residue (cleared cleanly on Flop/Turn/River deal). */
export interface PokerStreetLastActionSpec {
  kind: PokerLastActionTag;
  label: string;
  amountChips?: number;
  raiseToChips?: number;
  betDeltaChips: number;
  street: PokerStreet;
}

/** Stage 9 monotonic chip-launch event carrying exact incremental `betDeltaChips` from acting monitor to Pot. */
export interface PokerChipLaunchEvent {
  seq: number;
  seatId: string;
  compass: SeatCompass6Max;
  kind: ChipTransferKind;
  betDeltaChips: number;
  streetTotalChips: number;
  potAfterChips: number;
  splashStyle?: PokerChipSplashStyle;
}

/** Stage 9 monotonic fold-muck event launching 2 face-down cards from folding monitor bezel into muck pile. */
export interface PokerFoldMuckEvent {
  seq: number;
  seatId: string;
  compass: SeatCompass6Max;
  street: PokerStreet;
}

/** Stage 9 ordered 1-by-1 WSOP Showdown reveal step for staggered rival card flips & winner lock. */
export interface PokerShowdownRevealQueueStep {
  stepIndex: number;
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass6Max;
  cards: [Card, Card] | null;
  mucked: boolean;
  handRankLabel: string;
  bestFiveCardIds: string[];
  isWinner: boolean;
  becomesCurrentLeader: boolean;
  revealDelayMs: number;
  holdMs: number;
}
export type PokerChipSplashStyle = 'sloppy_bluff' | 'measured_value' | 'confident_snap';
export type PokerStareDownAudioTellKind = 'nervous_bluff' | 'calm_monster' | 'neutral';

export interface PokerStareDownResult {
  seq: number;
  targetSeatId: string;
  targetName: string;
  targetMascotId: MascotId;
  targetCompass: SeatCompass6Max;
  tellType: PokerStareDownTellType;
  audioTellKind: PokerStareDownAudioTellKind;
  /** Subtle physical-behavior cue only (strictly zero hidden cards, zero percentages, zero "seems nervous!" slop). */
  captionHint: string;
  durationMs: number;
}

export interface PokerRabbitHuntResult {
  cards: Card[];
  burnedCount: number;
  wouldHaveMadeLabel?: string;
  headline: string;
  rivalQuip?: string;
  speakerMascotId?: MascotId;
}

export interface PokerFlashedBluffResult {
  cards: [Card, Card];
  wasTrueBluff: boolean;
  headline: string;
  rivalQuip?: string;
  speakerMascotId?: MascotId;
  tiltedSeatIds: string[];
  tiltedSeatNames: string[];
}

export interface PokerLiveHandRankBadge {
  madeLabel: string;
  /** Compatibility alias synced 1:1 with `madeLabel` for UI chrome. */
  label?: string;
  kickerLabel?: string;
  drawLabel?: string;
  outsCount: number;
  tier: 'high' | 'pair' | 'strong' | 'monster';
  /** Compatibility alias synced 1:1 with `tier` for UI chrome. */
  tone?: 'high' | 'pair' | 'strong' | 'monster';
  justImproved: boolean;
  liveBestFiveCardIds: string[];
  /** Stage 9 alias synced 1:1 with `liveBestFiveCardIds` for golden Best-5 Hand-Ignition wave. */
  bestFiveCardIds?: string[];
  /** Stage 9 street-persistent upgrade flag (stays true across the whole street — fixes 1-frame wipe!). */
  handUpgradedThisStreet?: boolean;
  /** Stage 9 upgrade trajectory label (e.g. 'High Card → Pair of Queens'). */
  upgradedFromLabel?: string;
  /** Stage 9 crisp uppercase draw kicker (e.g. 'FLUSH DRAW · 9 OUTS', null on River or < 4 outs). */
  drawAlert?: string | null;
}

export interface PokerDossierUnlockNote {
  mascotId: MascotId;
  speakerName: string;
  tellType: PokerStareDownTellType;
  note: string;
  verifiedCount: number;
}

export interface BlackjackSideBet21Plus3Result {
  wagerChips: number;
  outcome: 'suited_trips' | 'straight_flush' | 'three_of_a_kind' | 'straight' | 'flush' | 'lose';
  label: string;
  multiplier: number;
  netPayoutChips: number;
  winningCards: Card[];
}

export interface ChipTransferEvent {
  id: string;
  fromSeat: SeatCompass6Max | 'pot' | 'house';
  toSeatOrPot: SeatCompass6Max | 'pot' | 'house';
  amountChips: number;
  kind: ChipTransferKind;
  /** 0.0 = laser-neat stack push (Hector/Shelldon), 1.0 = messy sloppy splash (Gus/Jinx bluff). */
  tellSloppiness01?: number;
}

export interface StreetDealEvent {
  seq: number;
  street: 'flop' | 'turn' | 'river';
  cards: Card[];
  /** Physical WSOP burn card count tucked before dealing this street (always 1). */
  burnedCount?: number;
}

export interface PokerAllInEquityRow {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass6Max;
  equityPct: number;
  handLabel: string;
  outCards: Card[];
  outsSummary: string;
  isFavorite: boolean;
}

export interface PokerAllInEquityHud {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  exact: boolean;
  boardsEvaluated: number;
  rows: PokerAllInEquityRow[];
}

export interface PokerShowdownRevealEntry {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass6Max;
  /** Non-null when legally shown; strictly null when a beaten seat mucks at Showdown! */
  cards: [Card, Card] | null;
  handRankLabel: string;
  mucked: boolean;
  isWinner: boolean;
  wonChips: number;
  /** 1-based WSOP aggressor-first reveal order. */
  revealOrder: number;
}

export interface PokerShowdownRevealHud {
  /** Exact best 5-card winning hand IDs across board + winner hole cards (empty on uncontested fold pot). */
  winningCardIds: string[];
  winnerSeatIds: string[];
  potChips: number;
  winningHandLabel: string;
  /** Best beaten non-folded Showdown hand with kicker detail (e.g. "Flush (Q♥ high)"). */
  runnerUpHandLabel?: string;
  /** Instant 0.2s tiebreak clarity line (e.g. "Flush (A♥ high) beats Flush (Q♥ high)"). */
  whatBeatWhatSummary?: string;
  /** Verified post-hand Rival Read Dossier entry learned from Stare-Down this hand. */
  rivalReadNote?: PokerDossierUnlockNote | null;
  /** All non-folded Showdown seats in WSOP aggressor-first reveal order. */
  revealedRivalHands: PokerShowdownRevealEntry[];
  /** Stage 9 ordered 1-by-1 WSOP Showdown reveal timeline for Graphics/Broadcast/Audio sync. */
  revealQueue?: PokerShowdownRevealQueueStep[];
  /** Stage 9 total Showdown reveal duration (ms) before final pot sweep. */
  totalRevealDurationMs?: number;
}

export interface PokerHudSeatSnapshot {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass6Max;
  stack: number;
  streetBet: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  lastActionLabel?: string;
  lastActionTag?: PokerLastActionTag;
  lastActionAmount?: number;
  /** Stage 9 persistent street-scoped Hold'em seat action (cleared cleanly on new street; keeps FOLD & ALL-IN). */
  streetLastAction?: PokerStreetLastActionSpec | null;
  caughtBluffCount?: number;
  chipSplashStyle?: PokerChipSplashStyle;
  tailThumpAudio?: boolean;
  isTilted?: boolean;
  tiltedHandsRemaining?: number;
  /** Strictly null/undefined mid-hand; populated ONLY when legally tabled in All-In Runout or non-mucked Showdown. */
  revealedHoleCards?: [Card, Card] | null;
  showdownRankLabel?: string;
  /** Street on which a folded seat exited the hand (`'preflop' | 'flop' | 'turn' | 'river'`). */
  foldedStreet?: 'preflop' | 'flop' | 'turn' | 'river';
  /** Plate 13 broadcast monitor chyron sublabel (`HOLDING A♠ Q♦`, `OUT ON TURN`, `MUCKED`, or winner hand rank). */
  showdownStatusSubLabel?: string;
  allInEquityPct?: number;
  allInOutsSummary?: string;
}

export interface PokerHudTelemetry {
  phase: 'betting' | 'all_in_runout' | 'hand_over' | 'match_over';
  street: PokerStreet;
  streetLabel: string;
  blindsLabel: string;
  potSize: number;
  sidePots: PokerSidePotSpec[];
  toCall: number;
  minRaise: number;
  maxRaise: number;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  canBetOrRaise: boolean;
  canAllIn: boolean;
  isBetNotRaise: boolean;
  suggestedRaiseChips: readonly number[];
  potOddsPct: number | null;
  /** Subtle 1-line odds cue for `.poker-btn--call` (e.g. "3:1 odds") — undefined in `pure_felt` mode or when Check is free. */
  callPotOddsLabel?: string;
  bestHandRankLabel: string;
  humanStack: number;
  humanStreetBet: number;
  holeCardSqueeze: number;
  dealerSeatId: string;
  dealerSeatCompass: SeatCompass6Max;
  activeSeatId: string | null;
  isAllInRunout: boolean;
  canRebuy: boolean;
  /** Table starting-stack rebuy amount matching `MultiGameController.pokerRebuy()` (`$500`, `$1,000`, `$2,500`, etc.). */
  rebuyAmountChips?: number;
  seatStacks: PokerHudSeatSnapshot[];
  /** Strictly null whenever any opponent hole card is hidden! Populated ONLY during legally tabled All-In Runout. */
  allInEquity: PokerAllInEquityHud | null;
  /** Strictly null until hand_over / match_over! Contains exact 5 winning card IDs & WSOP aggressor-first reveals. */
  showdownReveal: PokerShowdownRevealHud | null;
  /** Venue stakes tier or Sit-and-Go level label (e.g. "Pullman Mid-Stakes · $25/$50"). */
  stakeTierLabel?: string;
  /** Turbo Sit-and-Go blind level (1+) & countdown to next escalation. */
  blindLevel?: number;
  handsUntilBlindUp?: number;
  /** True when Check is free (`toCall === 0 && canCheck`) to prevent accidental mis-tap Folds. */
  freeCheckGuard: boolean;
  /** True after Human folds while CPUs are still playing -> 1-tap `pokerSkipToNextHand()` kills Fold-Jail! */
  canSkipToNextHand: boolean;
  /** Rival seat IDs eligible for 1-per-orbit big-pot `pokerStareDown(seatId)`. */
  canStareDownSeatIds: string[];
  stareDownUsedThisHand: boolean;
  stareDownCooldownHands: number;
  /** Live made-hand + draw-outs badge using strictly Hero's own hole cards + public board. */
  liveHandRank: PokerLiveHandRankBadge | null;
  /** True during All-In Runout right before River reveal so Hero can swipe-peel the River! */
  canSweatRiver: boolean;
  riverSweatPending: boolean;
  riverSweatProgress: number;
  /** True after an early fold (`communityCards.length < 5`) for 1-tap `pokerRabbitHunt()`. */
  canRabbitHunt: boolean;
  rabbitHuntCards?: Card[];
  rabbitHuntResult?: PokerRabbitHuntResult | null;
  /** True after Hero wins an uncontested fold pot — optional `pokerFlashBluff()` triggers real 5-hand AI Tilt! */
  canFlashBluff: boolean;
  flashedBluffResult?: PokerFlashedBluffResult | null;
  /** Verified post-hand Rival Read Dossier unlock note (mirrors `showdownReveal.rivalReadNote`). */
  dossierUnlockNote?: PokerDossierUnlockNote | null;
  /** Stage 9 Rock-Steady Stage lock: true on ALL active & post-fold routine Hold'em turns. */
  rockSteadyStage?: boolean;
  /** Stage 9 monotonic incremental chip-launch event (`betDeltaChips`) from acting monitor bezel to Pot. */
  lastChipLaunch?: PokerChipLaunchEvent | null;
  /** Stage 9 monotonic fold-muck event launching folded rival's 2 cards face-down from bezel to muck. */
  lastFoldMuck?: PokerFoldMuckEvent | null;
}

export type GinRivalMoveKind =
  | 'draw_stock'
  | 'draw_discard'
  | 'discard'
  | 'pass_upcard'
  | 'knock'
  | 'gin'
  | 'big_gin'
  | 'wall_draw';

export interface GinRivalMoveEvent {
  seq: number;
  actorId: string;
  actorName: string;
  kind: GinRivalMoveKind;
  /** Strictly null on blind `draw_stock` — ZERO hidden-hand leaks! */
  card: Card | null;
  label: string;
  isPublicDiscardSnatch: boolean;
}

export interface GinLayoffFlightVisual {
  seq: number;
  card: Card;
  fromSeat: string;
  targetMeldIndex: number;
}

export interface GinHudTelemetry {
  phase: 'drawing' | 'discarding' | 'hand_over' | 'match_over';
  mode: 'standard' | 'oklahoma';
  handNumber: number;
  targetScore: number;
  knockLimit: number;
  isSpadeDouble: boolean;
  scoreMultiplier: number;
  stockRemaining: number;
  cardsUntilWall: number;
  wallAlert: 'none' | 'low' | 'critical' | 'wall';
  humanDeadwoodPts: number;
  deadwoodDelta: number;
  projectedDeadwoodAfterDiscard?: number | null;
  canKnockAfterDiscard?: boolean;
  canGinAfterDiscard?: boolean;
  knockReady: boolean;
  ginReady: boolean;
  bigGinReady: boolean;
  meldCount: number;
  /** Ordered array of card ID arrays for each formed Hero meld (drives 3D clasps/glows). */
  meldGroups: string[][];
  /** True when the face-up top Discard card immediately forms or extends a Hero meld. */
  upcardExtendsMeld: boolean;
  meldJustCompleted: boolean;
  meldCompletedSeq: number;
  newlyFormedMeldCardIds: string[];
  newlyFormedMeldKind?: 'set' | 'run' | null;
  lastRivalMove?: GinRivalMoveEvent | null;
  /** Crisp single-line rival turn summary (e.g. "Cleo took 7♥ • discarded K♣"), cleared on new hand. */
  lastRivalTurnSummary?: string | null;
  /** Pure public-only history of face-up Discard cards rival actually snatched this hand (zero hidden cards!). */
  lastRivalPickMemory: Card[];
  showdownRevealQueue?: GinShowdownRevealBeat[] | null;
  totalRevealDurationMs?: number;
  rockSteadyStage: boolean;
}

export type BlackjackSeatActionTag =
  | 'BET'
  | 'HIT'
  | 'STAND'
  | 'DOUBLE'
  | 'SPLIT'
  | 'SURRENDER'
  | 'INSURANCE'
  | 'NO_INSURANCE'
  | 'EVEN_MONEY'
  | 'BUST'
  | 'BLACKJACK'
  | 'PEEK'
  | 'REVEAL'
  | 'WIN'
  | 'LOSS'
  | 'PUSH';

export type BlackjackDealerRevealStep = 'hidden' | 'hole_flip' | 'hitting' | 'settled';

export interface BlackjackSeatSnapshot {
  seatId: string;
  role: 'dealer' | 'human' | 'tablemate';
  name: string;
  mascotId?: MascotId;
  isActiveTurn: boolean;
  totalLabel: string;
  isSoft: boolean;
  betChips: number;
  bankrollChips?: number;
  lastActionTag: BlackjackSeatActionTag | null;
  lastActionShort: string | null;
  outcome?: string | null;
  netPayoutChips?: number | null;
  handsCount: number;
  activeHandIndex: number;
}

export interface BlackjackCardFlightEvent {
  seq: number;
  from: 'shoe';
  toSeatId: 'dealer' | 'human' | string;
  handIndex: number;
  /** Strictly null when face-down (Dealer hole card or unpeeled Double-Down card). */
  card: Card | null;
  faceUp: boolean;
  isDoublePeel?: boolean;
  isDealerHoleFlip?: boolean;
}

export type BlackjackChipSettlementKind =
  | 'blackjack_3to2'
  | 'blackjack_6to5'
  | 'win_1to1'
  | 'push'
  | 'loss'
  | 'bust'
  | 'surrender'
  | 'insurance_win'
  | 'side_bet_21plus3';

export interface BlackjackChipSettlementEvent {
  seq: number;
  handNumber: number;
  kind: BlackjackChipSettlementKind;
  from: 'house' | 'south' | 'split_pot';
  to: 'south' | 'house';
  amountChips: number;
  netPayoutChips: number;
  headline: string;
}

export interface BlackjackHudHandTotal {
  handIndex: 0 | 1 | 2 | 3;
  totalLabel: string;
  betChips: number;
  status: string;
  outcome?: string;
  netPayoutChips?: number;
  isActive: boolean;
  /** Stage 10 additive: true when total includes an active 11-point Ace (`Soft 17`, `Soft 18`). */
  isSoft?: boolean;
  /** Stage 10 additive: compact Split hand badge (`'H1' | 'H2' | 'H3' | 'H4'`). */
  handBadgeLabel?: string;
  /** Stage 10 additive: card count in this hand box. */
  cardsCount?: number;
  isDoubled?: boolean;
  isNaturalBlackjack?: boolean;
}

export interface BlackjackHudTelemetry {
  phase: 'betting' | 'insurance_offer' | 'dealer_peek' | 'player_turn' | 'tablemate_turn' | 'hand_over';
  ruleLabel: string;
  bankroll: number;
  currentBet: number;
  minBet: number;
  maxBet: number;
  canPlaceBet: boolean;
  canDeal: boolean;
  canHit: boolean;
  canStand: boolean;
  canDouble: boolean;
  canSplit: boolean;
  canInsure: boolean;
  canTakeEvenMoney: boolean;
  canSurrender: boolean;
  canRebuy: boolean;
  insuranceCost: number;
  activeSplitHandIndex: 0 | 1 | 2 | 3;
  dealerTotalLabel: string;
  dealerUpcardBustPct?: number;
  dealerPeekBeat: BlackjackDealerPeekBeat;
  shoeRemaining: number;
  shoeTotal: number;
  cutCardReached: boolean;
  playerHandTotals: BlackjackHudHandTotal[];
  /** True on Hard 18..20 so raw felt-tap Hit is guarded against mis-taps (explicit Hit button still works). */
  isHighRiskHit: boolean;
  /** True when `blackjackRebetAndDeal(1 | 2)` is ready for instant 0.3s next-hand flow. */
  canRebetAndDeal: boolean;
  lastBetChips: number;
  /** Previous hand's optional `21+3` side bet carried on `Rebet & Deal` (displayed explicitly as `+$X (21+3)`!). */
  lastSideBetChips: number;
  /** Convenience aliases synced 1:1 with `lastBetChips` / `lastSideBetChips`. */
  lastMainBet?: number;
  lastSideBet21Plus3?: number;
  /** True while Hero's sideways 90-deg Double-Down 3rd card is held face-down waiting for squeeze/tap peel. */
  canPeelDoubleDown: boolean;
  doubleDownSqueezePending: boolean;
  doubleDownPeelPending: boolean;
  doubleDownSqueezeProgress: number;
  doubleDownCardId?: string;
  /** Consecutive wins vs House (`>= 3` drives `🔥 3× HOT SHOE`). */
  hotStreakCount: number;
  /** Optional `21+3` side bet wager & immediate opening-deal evaluation result. */
  sideBet21Plus3Chips: number;
  canPlaceSideBet: boolean;
  sideBet21Plus3Result?: BlackjackSideBet21Plus3Result | null;
  /** Optional House Dealer mascot host (defaults to "House Dealer"). */
  dealerMascotId?: MascotId;
  dealerName: string;
  /** Stage 10 Rock-Steady Stage lock (`true` on routine turns, `false` only on genuine climaxes). */
  rockSteadyStage?: boolean;
  /** Stage 10 progressive compact Dealer total (`"10 + ?"` / `"A + ?"` -> `"Soft 17"` / `"16"` -> `"24 BUST"` / `"BJ 21"`). */
  dealerCompactTotalLabel?: string;
  dealerIsSoft?: boolean;
  /** Stage 10 step-by-step Dealer reveal state (`hidden` -> `hole_flip` -> `hitting` -> `settled`). */
  dealerRevealStep?: BlackjackDealerRevealStep;
  dealerCardsVisibleCount?: number;
  /** Stage 10 ordered per-seat action & settlement snapshots (Dealer + Hero + Tablemates, cleared cleanly per hand). */
  seatSnapshots?: BlackjackSeatSnapshot[];
  /** Stage 10 monotonic shoe-to-box card flight event (null face-down cards). */
  lastCardFlight?: BlackjackCardFlightEvent | null;
  /** Stage 10 monotonic chip settlement event (`3:2`, `6:5`, `1:1`, `push`, `loss`, `surrender`, `21+3`). */
  lastChipSettlement?: BlackjackChipSettlementEvent | null;
  /** Stage 10 fire-once monotonic counter incrementing ONLY when a `21+3` side bet wins on deal. */
  sideBetCelebrationSeq?: number;
}

export type HeartsPassDirectionLabel = 'PASS LEFT' | 'PASS RIGHT' | 'PASS ACROSS' | 'HOLD HAND';

export interface HeartsSeatSnapshot {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass;
  isHuman: boolean;
  isActiveTurn: boolean;
  matchScore: number;
  handPenaltyPts: number;
  tricksWonCount: number;
  handCount: number;
  isMoonThreat: boolean;
  /** Strictly public: true ONLY after Q♠ is actually played & captured in a visible trick. */
  hasQueenOfSpades: boolean;
  /** Strictly public: true ONLY after J♦ is actually played & captured in a visible trick. */
  hasJackOfDiamonds: boolean;
  /** Strictly public: suits proven void from failing to follow suit on played tricks. */
  voidSuits: Suit[];
  /** Concise per-seat play tag (e.g. 'LEADS 2♣', 'PLAYS A♠', 'TAKES Q♠ +13', 'TAKES TRICK', 'BREAKS ♥'). */
  lastActionTag: string | null;
}

export interface HeartsCompletedTrickSummary {
  seq: number;
  trickNumber: number;
  winnerId: string;
  winnerName: string;
  winnerCompass: SeatCompass;
  ledSuit: Suit;
  winningCard: Card;
  pointsInTrick: number;
  rawPenaltyPoints: number;
  hasQueenOfSpades: boolean;
  hasJackOfDiamonds: boolean;
  /** Plain-English broadcast summary of WHO won the trick & WHY (e.g. "Glimmer wins Trick 4 (Q♠ +13 pts!)"). */
  reasonLine: string;
  dwellMs: number;
}

export interface HeartsHudTelemetry {
  rockSteadyStage: boolean;
  phase: 'passing' | 'playing' | 'trick_hold' | 'hand_over' | 'match_over';
  handNumber: number;
  trickNumber: number;
  targetLimit: number;
  jackOfDiamondsEnabled: boolean;
  passDirection: 'left' | 'right' | 'across' | 'hold';
  passDirectionLabel: HeartsPassDirectionLabel;
  passRecipientSeatId: string | null;
  passRecipientName: string | null;
  passSelectedCount: number;
  passRequiredCount: number;
  /** Pass-3 Arrival Reveal: exact card IDs received from neighbor after Pass-3 confirm (clears on Hero's first Trick-1 play). */
  receivedPassCardIds: string[];
  /** Pass-3 Arrival Reveal human-readable badges (e.g. `['K♣', '10♦', 'A♠']`). */
  receivedPassLabels?: string[];
  /** Pass-3 Arrival Reveal concise banner (e.g. `'RECEIVED FROM CAMILLE: K♣ 10♦ A♠'`). */
  receivedPassBanner?: string | null;
  receivedFromSeatId: string | null;
  receivedFromName: string | null;
  /** Complete 4-seat Hearts Round-End score ledger (hand delta + cumulative total + Q♠/J♦/Moon badge). */
  roundScoreLedger?: Array<{
    seatId: string;
    name: string;
    mascotId?: MascotId;
    handDelta: number;
    totalScore: number;
    badge: string | null;
  }>;
  heartsBroken: boolean;
  heartsJustBroken: boolean;
  queenOfSpadesPlayed: boolean;
  queenOfSpadesHolderName: string | null;
  jackOfDiamondsPlayed: boolean;
  ledSuit: Suit | null;
  trickLeaderSeatId: string | null;
  trickLeaderName: string | null;
  trickHighCardLabel: string | null;
  trickHighHolderSeatId: string | null;
  trickHighHolderName: string | null;
  moonThreatSeatId: string | null;
  moonThreatName: string | null;
  /** Stage 11 Round 2: Active Shoot-the-Moon alert seat when 1 seat holds >= 18 raw penalty pts & all other seats hold 0. */
  moonWatchSeatId?: string | null;
  /** Stage 11 Round 2: Exact raw penalty pts (18..26) of the active Moon Watch seat (0 when inactive). */
  moonWatchPts?: number;
  /** Stage 11 Round 2: True whenever Q♠ is currently visible face-up on the live trick felt (including Trick-Complete Hold). */
  qSpadeOnTable?: boolean;
  /** Plain-English top status pill (e.g. "PASS 3 LEFT → GLIMMER", "♥ LOCKED · Q♠ IN PLAY", "♥ BROKEN · Q♠ TAKEN"). */
  topStatusLabel: string;
  /** Honest Turn-0 & HUD stakes string (e.g. "HEARTS · TO 100" or "HEARTS · J♦ -10 · TO 50"). */
  stakesLabel: string;
  completedTrickSummary: HeartsCompletedTrickSummary | null;
  seatSnapshots: HeartsSeatSnapshot[];
}

export interface CrazyEightsSeatSnapshot {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass;
  isHuman: boolean;
  isActiveTurn: boolean;
  matchScore: number;
  handCount: number;
  isOneCardDanger: boolean;
  /** Concise per-seat play tag (e.g. 'PLAYS 7♦', 'WILD 8 → ♥', 'DRAWS 1', 'DRAWS +2', 'SKIPPED!', 'REVERSES ↺', 'PASSES', 'LAST CARD!'). */
  lastActionTag: string | null;
}

export type CrazyEightsLastMoveKind =
  | 'play'
  | 'wild_8'
  | 'draw'
  | 'draw_penalty'
  | 'pass'
  | 'skip'
  | 'reverse';

export interface CrazyEightsActionClubBeat {
  kind: 'draw_two_stack' | 'skip' | 'reverse' | 'stock_recycle';
  actorSeatId: string;
  victimSeatId?: string | null;
  stackTotal?: number;
  seq?: number;
}

export interface CrazyEightsHudTelemetry {
  rockSteadyStage: boolean;
  phase: 'playing' | 'choosing_wild_suit' | 'hand_over' | 'match_over';
  variantId: 'classic' | 'countdown_club';
  isActionClub: boolean;
  handNumber: number;
  targetScore: number;
  activeSuit: Suit;
  activeSuitLabel: string;
  activeSuitSymbol: string;
  topDiscardLabel: string;
  wildDeclared: boolean;
  direction: 1 | -1;
  directionLabel: 'CLOCKWISE' | 'REVERSED';
  pendingDrawCount: number;
  stockCount: number;
  discardCount: number;
  /** True when Hero has no legal play and must draw/pass from Stock (drives crisp `[Draw Card ▸]` CTA). */
  mustDrawFromStock: boolean;
  canPlayAnyCard: boolean;
  /** Plain-English primary CTA label when Hero must draw/pass (e.g. "Draw Card ▸", "Draw +2 ▸", "Pass Turn ▸"). */
  drawActionLabel: string | null;
  /** Honest draw rule label ("Draw until playable" in Classic vs "Draw 1 card" in Action Club). */
  drawRuleLabel: string;
  /** Honest Turn-0 & HUD stakes string ("CLASSIC · WILD 8s · TO 100" vs "ACTION CLUB · +2 / SKIP / REV"). */
  stakesLabel: string;
  /** Clean top status pill (e.g. "♦ DIAMONDS" or "♣ CLUBS · +2 STACK"). */
  topStatusLabel: string;
  /** Seat IDs currently down to 1 card ("LAST CARD!"). */
  oneCardWarningSeatIds: string[];
  oneCardWarningNames: string[];
  /** Monotonic stock-recycle riffle telemetry (discard reshuffled into stock). */
  lastRecycleSeq: number;
  lastRecycledCount: number;
  /** Monotonic last draw/play move telemetry for 3D + monitor storytelling. */
  lastMoveSeq: number;
  lastMoveSeatId: string | null;
  lastMoveKind: CrazyEightsLastMoveKind | null;
  lastMoveSummary: string | null;
  /** Stage 11 Round 2: Live per-suit non-8 card counts in Hero's hand (drives Wild-8 Suit Picker medallion badges). */
  heldSuitCounts?: Record<Suit, number>;
  /** Stage 11 Round 2: Structured Action Club / Stock Recycle choreography beat for Broadcast, Graphics & Audio. */
  lastActionClubBeat?: CrazyEightsActionClubBeat | null;
  seatSnapshots: CrazyEightsSeatSnapshot[];
}

/**
 * Stage 12 — Public-Only Old Maid (2P/3P/4P) HUD, Donor/Drawer & Non-Spoiler Tell Telemetry.
 * ZERO hidden-card peeking: NEVER exposes donor card identities or tell `isBluff` during active play!
 */
export type OldMaidHudPhase = 'opening_pairs' | 'drawing' | 'final_two' | 'game_over';

export interface OldMaidSeatSnapshot {
  seatId: string;
  name: string;
  mascotId?: MascotId;
  compass: SeatCompass;
  isHuman: boolean;
  /** Strictly `0` whenever `isSafe === true` (guarantees zero ghost cards on departed SAFE seats!). */
  handCount: number;
  pairsCount: number;
  isSafe: boolean;
  /** True for the seat currently offering its blind fan to the active drawer. */
  isDonor: boolean;
  /** True for the active turn seat drawing clockwise from the donor. */
  isDrawer: boolean;
  /** True ONLY when `phase === 'game_over'` on the seat caught holding the lone unpairable Queen. */
  isOldMaidLoser: boolean;
  lastActionTag: string | null;
}

export interface OldMaidLastDrawnEvent {
  seq: number;
  kind: 'opening_pairs' | 'pair_matched' | 'no_match' | 'old_maid_drawn' | 'safe_out';
  actorSeatId: string;
  actorName: string;
  donorSeatId: string | null;
  donorName: string | null;
  /** Publicly laid pair rank (`pair_matched`/`opening_pairs`) or null; NEVER leaks hidden Q♠ mid-hand! */
  rank: Rank | null;
  pairsLaidCount: number;
}

export interface OldMaidHoverTellState {
  active: boolean;
  donorSeatId: string;
  slotIndex: number;
  tellKind: OldMaidHoverTensionSpec['tellKind'] | null;
  intensity01: number;
  /** Strictly non-spoiler behavioral caption (never reveals `isBluff` or whether slot holds Q♠). */
  caption: string | null;
}

export interface OldMaidHudTelemetry {
  rockSteadyStage: boolean;
  mode: 'classic' | 'tell_hunter';
  phase: OldMaidHudPhase;
  donorSeatId: string | null;
  donorName: string | null;
  drawerSeatId: string | null;
  drawerName: string | null;
  donorCardCount: number;
  pairsLaidTotal: number;
  safeSeatIds: string[];
  isFinalTwo: boolean;
  /** Public non-spoiler Bluff Index (0..100) for the active donor (matches Plate 06). */
  bluffIndexPct: number;
  /**
   * Stage 12 [CRITIC-S12-GP-01]: Exact lone Old Maid card badge (`'Q♠'`, `'Q♦'`, `'Q♥'`, etc.).
   * Strictly `'Q♠'` in `tell_hunter`, and populated with the actual loser's Queen at `phase === 'game_over'`
   * in `classic` (`null` mid-hand in Classic so hidden Queen suit is NEVER leaked!).
   */
  oldMaidCardBadge?: string | null;
  lastDrawnEvent: OldMaidLastDrawnEvent | null;
  hoverTellState: OldMaidHoverTellState | null;
  /** Honest mode stakes badge (`OLD MAID · CLASSIC` vs `OLD MAID · TELL HUNTER`). */
  stakesLabel: string;
  /** Clean top status pill (`FINAL TWO · 50/50`, `DRAW FROM CLEO (5)`, `18 PAIRS LAID`). */
  topStatusLabel: string;
  seatSnapshots: OldMaidSeatSnapshot[];
}

/**
 * Stage 12 — Public-Only Classic War (2P: Classic / Blitz 26 / Tactical War) HUD & Duel Telemetry.
 */
export type ClassicWarHudPhase =
  | 'idle'
  | 'duel'
  | 'war_burn'
  | 'war_flip'
  | 'spoils_collect'
  | 'game_over';

export interface ClassicWarHudTelemetry {
  rockSteadyStage: boolean;
  mode: 'classic' | 'blitz26' | 'tactical';
  roundNumber: number;
  maxRounds: number;
  humanCards: number;
  rivalCards: number;
  rivalName: string;
  rivalMascotId?: MascotId;
  warState: ClassicWarHudPhase;
  warDepth: number;
  warBurnsLaid: number;
  warBurnsRequired: number;
  potAtStake: number;
  humanFlipCard: Card | null;
  rivalFlipCard: Card | null;
  duelWinner: 'human' | 'rival' | 'tie' | null;
  awaitingSpoilsCollect: boolean;
  spoilsCollectLabel: string | null;
  /** Number of playable face-up Reserve cards in Tactical War (`0..3`), `0` in Classic/Blitz. */
  tacticalChoicesRemaining: number;
  /** Strictly public unseen Royals remaining in the current 52-card deck cycle (zero hidden-card peeking!). */
  royalsRemaining?: { aces: number; kings: number; queens: number };
  /** Stage 13 (`[PROPOSAL-TESTER-22]`): Crisp settled-flip winner / royal-capture / streak callout (`YOU TOOK K♥!`, `HECTOR 3× STREAK!`, `HECTOR +2 (3♦>2♥)`). */
  lastDuelCallout?: string | null;
  /** Active consecutive duel win streak count & seat ID in Classic War (`>= 1`). */
  winStreakCount?: number;
  winStreakSeatId?: string | null;
  /** Honest mode stakes badge (`CLASSIC WAR · 26v26`, `BLITZ 26 · R1/26`, `TACTICAL WAR · 3-CARD`). */
  stakesLabel: string;
  /** Clean top status pill (`WAR! BURN 2/3 · 8 POT`, `ROUND 7/26 · 29–23`, `28–24 CARDS`). */
  topStatusLabel: string;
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
    askerMascotId?: MascotId;
    rank: Rank;
    matchingCount: number;
    /** Stage 6 exact Hero hand card IDs matching the asked rank (lifted + golden rim glow!). */
    matchingCardIds?: string[];
    /** Stage 6 crisp card labels (e.g. `['7♥', '7♠']`) for `[Hand Over 7♥ 7♠]` CTA! */
    matchingCardLabels?: string[];
    /** Stage 6 convenience flag (`matchingCount > 0`). */
    hasMatch?: boolean;
    callHook?: boolean;
    /** Crisp Stage 6 ask callout (`GUS ▸ YOU: "GOT ANY 7s?"`). */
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
  /** Stage 10 Graphics 1:1 mirror: flat card IDs inside formed Hero melds. */
  ginMeldCardIds?: string[];
  /** Stage 10 Graphics 1:1 mirror: grouped Hero meld card IDs. */
  ginMeldGroups?: string[][];
  /** Stage 10 Graphics 1:1 mirror: true when top Discard upcard completes or extends a Hero meld. */
  ginUpcardExtendsMeld?: boolean;
  /** Stage 10 Graphics 1:1 mirror: defender layoff card flight cues at Knock showdown. */
  ginLayoffFlights?: GinLayoffFlightVisual[];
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
  /** Discrete venue heat tier (`0`=Cool, `1`=Warm, `2`=Hot, `3`=Molten) synced across Graphics, Broadcast & Audio. */
  tableHeatTier?: 0 | 1 | 2 | 3;
  /** Active Casino Royale Stare-Down read result (strictly zero hidden cards / cheat leak!). */
  pokerStareDown?: PokerStareDownResult | null;
  /** Active session-persistent rivalry story beat (hot streak, double war, repeat Q♠, tell read, final standoff). */
  rivalryArc?: TableRivalryArc | null;
  /** 1:1 structural bridge to `PokerBlackjackVisualState` in `src/scene/DirectorVisualContract.ts:206`. */
  pokerBlackjackState?: PokerBlackjackSceneVisualBridge | null;
  /** Live Texas Hold'em HUD telemetry (legal actions, blinds, pot/side pots, pot odds, best hand label, 6-Max stacks). */
  pokerHud?: PokerHudTelemetry | null;
  /** Live Casino Blackjack HUD telemetry (shoe, dealer total/peek beat, split hands, legal actions, bankroll). */
  blackjackHud?: BlackjackHudTelemetry | null;
  /** Stage 10 Live Gin Rummy HUD telemetry (meld ignition, deadwood countdown, rival pick memory, showdown reveal queue). */
  ginHud?: GinHudTelemetry | null;
  /** Stage 11 Live Hearts (4P) HUD telemetry (Pass-3 arrival reveal, trick-winner reason, public Q♠/J♦/voids, rockSteadyStage). */
  heartsHud?: HeartsHudTelemetry | null;
  /** Stage 11 Live Crazy Eights (2P/3P/4P) HUD telemetry (honest Classic vs Action Club stakes, draw CTA, LAST CARD!, stock recycle). */
  crazyEightsHud?: CrazyEightsHudTelemetry | null;
  /** Stage 12 Live Old Maid (2P/3P/4P) HUD telemetry (clockwise donor/drawer spotlight, zero-spoiler tells, Final-2 50/50, zero ghost cards). */
  oldMaidHud?: OldMaidHudTelemetry | null;
  /** Stage 12 Live Classic War (2P: Classic / Blitz 26 / Tactical) HUD telemetry (war burn cadence, 4th-card reveal, spoils collect, Blitz R1/26). */
  classicWarHud?: ClassicWarHudTelemetry | null;
  /** Full canonical Hold'em broadcast snapshot (side pots, honest all-in runout equities, X-Ray confessions). */
  pokerBroadcastSnapshot?: PokerBroadcastSnapshot | null;
  /** Full canonical Blackjack broadcast snapshot (shoe telemetry, tablemates, dealer bust %). */
  blackjackBroadcastSnapshot?: BlackjackBroadcastSnapshot | null;
  /** Most recent Poker/Blackjack stop-motion rival action cue (`poker_peek`, `poker_check`, `poker_bet`, `poker_fold`). */
  rivalAction?: RivalActionBeat | null;
  /** Physical chip-arc / pot-sweep animation events emitted by the most recent Poker or Blackjack action. */
  chipTransferEvents?: ChipTransferEvent[];
  /** Physical sequential community-card deal event (`flop` = 3 cards, `turn` = 1 card, `river` = 1 card). */
  streetDealEvent?: StreetDealEvent | null;
  /** Number of physical cards dealt from the Blackjack shoe on the most recent step (`0` when no card dealt). */
  blackjackShoeDealCount?: number;
  /** Canonical Table Pace setting (`'relaxed' | 'broadcast' | 'fast'`, default `'broadcast'`). */
  tablePace?: TablePaceSetting;
  /** Universal unmistakable Win/Loss/Push/Match-Winner ceremony across ALL 8 games (holds until tapped). */
  handOutcome?: HandOutcomeCeremonySpec | null;
  /** Bust-out ($0 Poker) or clear-out (Old Maid) departure events so rivals physically vacate chairs with a quip. */
  seatDepartedEvents?: SeatDepartureEvent[];
  /** Readable spectator flow state when Human folded in Poker or cleared out early in Old Maid. */
  spectatorFlow?: SpectatorFlowState | null;
  /** Unified North Star Vertical Slice #1 + Stage 4 TV Broadcast Telemetry (`05`–`09`, species BPM, Action Statement, Diagonal Split). */
  northStarTelemetry?: NorthStarBroadcastTelemetry | null;
  /** Stage 4/6 Crisp 2–6 Word Hero Action Statement (mirrored 1:1 with `northStarTelemetry.actionStatement`). */
  actionStatement?: ActionStatementSpec | null;
  /** Stage 6 exact card IDs just played / transferred / winning (mirrored from `actionStatement.highlightCardIds`). */
  highlightCardIds?: string[];
  /** Stage 6 floating felt event pop (`+1 BOOK!`, `PAIR OF 9s!`, `Q♠ +13!`, `WILD ♠`, `YOU WIN +$100`). */
  tableEventPop?: TableEventPopSpec | null;
  /** Stage 4 Silent Non-Verbal Reaction Telemetry (mirrored 1:1 with `northStarTelemetry.silentReactions`, ZERO voice!). */
  silentReactions?: SilentReactionTelemetry[];
  /** Wave 4.5 Creative Multi-Style Live-TV Broadcast Director Spec (mirrored 1:1 with `northStarTelemetry.tvBroadcastDirector`). */
  tvBroadcastDirector?: TvBroadcastDirectorSpec | null;
  /** Stage 5 #7: Unified Hero participation state (`active` vs `spectating_*`). */
  heroParticipationState?: HeroParticipationState;
  /** Stage 5 #12: Physical card-laydown overhead reveal beat (Old Maid pair, Go Fish book, Gin melds, etc.). */
  laydownRevealBeat?: LaydownRevealBeatSpec | null;
  /** Stage 5 #13: Classic War 4th-card split reveal + face-up spoils tap-to-collect hold. */
  warFourthCardReveal?: WarFourthCardRevealSpec | null;
  /** Stage 5 #13 convenience flag for Chrome CTA (`Collect +N Cards ▸`). */
  awaitingWarCollect?: boolean;
  /** Stage 5 #13 convenience spoils card count while `awaitingWarCollect === true`. */
  pendingWarCollectCount?: number;
  /** Stage 5 C4 Pillar 1: Unified Clutch Drama telemetry (room dim, golden spotlight, slow-mo card flip & chip sweep). */
  clutchDrama?: ClutchDramaSpec | null;
  /** Stage 13 Chunk 1: Canonical 6-state live rival emotional reaction & gaze map (`playerId -> RivalEmotionalReactionSpec`). */
  rivalReactions?: Readonly<Record<string, RivalEmotionalReactionSpec>>;
  /** Stage 13 Chunk 1: Active 6-Room Boss Tour challenge state when facing a room's reigning Boss mascot in their home room. */
  activeBossChallenge?: ActiveBossChallengeSpec | null;
  /** Stage 13 Chunk 1: Mobile UI ergonomic alias mirrored 1:1 with `activeBossChallenge`. */
  bossMatchInfo?: BossMatchInfoSpec | null;
  /** Stage 14 (Chunk 2): Universal 8-game Club table buy-in & purse stakes metadata for the active room/tier. */
  clubTableStakes?: import('../core/clubBankLedger').UniversalTableStakesSpec | null;
  /** Stage 14 (Chunk 2): Active escrowed prize pool across seated participants for parlor match games. */
  activeMatchEscrow?: import('../core/clubBankLedger').ClubMatchEscrowPot | null;
  /** Stage 14 (Chunk 2): Live mid-match purse tension & projected Bank Debt payoff delta. */
  livePurseTension?: import('../core/clubBankLedger').LiveMidMatchPurseTension | null;
  /** Stage 14 (Chunk 2): Broadcast storyline chyron tracking human & seated rival Club Bank markers. */
  debtStoryline?: import('../core/clubBankLedger').BroadcastDebtStoryline | null;
  /** Stage 14 (Chunk 2): Per-seat compact & named bank/debt status pills (`seatId -> pill`). */
  seatBankPills?: Readonly<
    Record<
      string,
      {
        compactPill: string;
        namedPill: string;
        ownCash: number;
        bankDebt: number;
        creditStanding: import('../core/clubBankLedger').ClubCreditStandingId;
      }
    >
  >;
  /** Stage 14 (Chunk 2): Upfront 15-second plain-English Beginner Quick-Start guide for the active game. */
  quickStartGuide?: import('../core/types').BeginnerQuickStartGuide | null;
  /** Stage 14 (Chunk 2): True when the player has not yet dismissed the upfront 15-second Quick-Start for this game. */
  shouldShowQuickStart?: boolean;
}

export type {
  ActiveBossChallengeSpec,
  BossMatchInfoSpec,
  BossTourChallengeLaunchConfig,
  ClutchDramaReason,
  ClutchDramaSpec,
  PlayerTableEmoteId,
  RivalActiveVisualTell,
  RivalEmotionalReactionId,
  RivalEmotionalReactionSpec,
  RivalTemperamentState,
  VenueId,
};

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
  /** Universal unmistakable Win/Loss/Push/Match-Winner ceremony metadata mirrored 1:1 with VisualState.handOutcome. */
  handOutcome?: HandOutcomeCeremonySpec;
  accuracyPct?: number;
  undosUsed: number;
  recentPlays?: RecentPlayEntry[];
  standings: Array<{
    playerId: string;
    name: string;
    score: number;
    scoreText?: string;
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
