import type {
  AudioEventId,
  CanonicalDeckId,
  CanonicalWorldId,
  Card,
  DeckId,
  DifficultyTier,
  GameId,
  MascotId,
  Suit,
  TellKind,
  WorldId,
} from '../core/types';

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
}

export type HandGroupKind = 'single' | 'pair' | 'trio' | 'set' | 'run' | 'suit_group';

export interface VisualHandCard {
  card: Card;
  clickKey: string; // e.g. "rank:12" in Go Fish or card.id in Gin/Hearts/Crazy8s/War
  groupId: string;
  groupKind: HandGroupKind;
  indexInGroup: number;
  groupSize: number;
  isSelected: boolean;
  isPlayable: boolean;
  isHinted: boolean;
}

export interface VisualRivalSeat {
  playerId: string;
  name: string;
  mascotId: MascotId;
  score: number;
  secondaryLabel: string;
  handCount: number;
  isActiveTurn: boolean;
  isTargetable: boolean;
  isSelectedTarget: boolean;
  /** True in Old Maid when human can pluck a specific blind card slot 0..handCount-1 from this rival's paws */
  allowBlindSlotPick?: boolean;
  hintedBlindSlot?: number;
  activeTellKind?: TellKind;
  activeTell?: {
    kind: TellKind;
    slotIndices: number[];
    caption?: string;
  };
  speechSlip?: {
    headline: string;
    detail?: string;
    tone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration';
  };
}

export interface VisualCenterCard {
  id: string;
  card: Card;
  faceUp: boolean;
  /** Local offset in meters relative to table center (0, surfaceY, 0) */
  offsetX: number;
  offsetZ: number;
  offsetY?: number;
  rotY?: number;
  tiltX?: number;
  isClickable?: boolean;
  clickActionId?: string;
  highlight?: 'none' | 'playable' | 'selected' | 'winner';
}

export interface VisualTableStack {
  id: string;
  ownerId: string;
  side: 'left' | 'right';
  cards: Card[];
  faceUp: boolean;
  sealLabel?: string; // e.g. "Q", "7", "×2", "GIN"
  sealColor?: string;
  isClickable?: boolean;
  clickActionId?: string;
  shimmer?: boolean;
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
}

export interface UniversalPostHandSummary {
  gameId: GameId;
  gameTitle: string;
  handNumber: number;
  isMatchOver: boolean;
  winnerId: string;
  winnerName: string;
  headline: string;
  subheadline: string;
  accuracyPct?: number;
  undosUsed: number;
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
