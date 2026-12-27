import type {
  ClubBankLedgerState,
  ClubBankVaultSummary,
  ClubCreditStandingId,
} from './clubBankLedger';
import type { CelebrationVaultState } from './victoryCelebrations';

export type GameId =
  | 'go_fish'
  | 'classic_war'
  | 'crazy_eights'
  | 'old_maid'
  | 'gin_rummy'
  | 'hearts'
  | 'poker_holdem'
  | 'blackjack';

export type WorldId =
  | 'park_bench'
  | 'kitchen_morning'
  | 'aquarium_slate'
  | 'conservatory_hearth'
  | 'pullman_express'
  | 'velvet_club'
  // Legacy backward-compatible aliases kept for existing saved games & unit tests:
  | 'reef'
  | 'catcafe'
  | 'conservatory'
  | 'diner';

export type CanonicalWorldId =
  | 'park_bench'
  | 'kitchen_morning'
  | 'aquarium_slate'
  | 'conservatory_hearth'
  | 'pullman_express'
  | 'velvet_club';

/** Canonical venue alias matching `CanonicalWorldId` 1:1. */
export type VenueId = CanonicalWorldId;

export type MascotId =
  | 'mochi'
  | 'barnaby'
  | 'vesper'
  | 'pip'
  | 'aldous'
  | 'bramwell'
  | 'rocco'
  | 'clover'
  | 'peacock'
  | 'chameleon';

export type DeckId =
  | 'hoyle_heritage'
  | 'tudor_tournament'
  | 'reef_menagerie'
  | 'woodland_heraldry'
  | 'pulp_comic_1962'
  | 'sailor_tattoo_flash'
  | 'oaxaca_loteria_folk'
  | 'cyanotype_blueprint_1958'
  | 'risograph_garden_1972'
  | 'mucha_nouveau_1898'
  | 'custom_photo'
  // Legacy & V3 alias IDs:
  | 'vegas_jumbo_1974'
  | 'shibuya_arcade_1989'
  | 'edo_ukiyoe_woodblock'
  | 'house_of_ten_cast'
  | 'classic_crisp'
  | 'four_color_pro'
  | 'reef_nautical'
  | 'cozy_botanical';

export type CanonicalDeckId =
  | 'hoyle_heritage'
  | 'tudor_tournament'
  | 'reef_menagerie'
  | 'woodland_heraldry'
  | 'pulp_comic_1962'
  | 'sailor_tattoo_flash'
  | 'oaxaca_loteria_folk'
  | 'cyanotype_blueprint_1958'
  | 'risograph_garden_1972'
  | 'mucha_nouveau_1898'
  | 'custom_photo';

export type LayoutMode = 'L1' | 'L2' | 'L3';
export type TableLayoutMode = 'classic_4' | 'poker_6max';
export type SeatCompass6Max =
  | 'south'
  | 'west_near'
  | 'west_far'
  | 'north'
  | 'east_far'
  | 'east_near';

export interface PokerTableAnchors {
  communitySlots: ReadonlyArray<readonly [number, number, number]>; // 5 slots: Flop1..3, Turn, River
  mainPotPos: readonly [number, number, number];
  sidePotPositions: ReadonlyArray<readonly [number, number, number]>;
  communityCardScale: number;
  holeCardSpacingM: number;
}

export interface ScreenPoint2D {
  x: number;
  y: number;
}

export interface ScreenBounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PokerSeatScreenAnchor {
  compass: SeatCompass6Max;
  seatPos: ScreenPoint2D;
  handAnchorPos: ScreenPoint2D;
  betZonePos: ScreenPoint2D;
  stackPos: ScreenPoint2D;
  dealerPuckPos?: ScreenPoint2D;
}

export interface PokerTableDebugState {
  worldId: CanonicalWorldId;
  tableLayoutMode: TableLayoutMode;
  viewport: { width: number; height: number };
  drawCalls: number;
  triangles: number;
  isRealTimeLivingWorld: boolean;
  hasStaticPhotoBackdrop: boolean;
  animatedUniformTime: number;
  tableCornerScreenBounds: ScreenBounds2D & { corners?: ScreenPoint2D[] };
  chairCornerScreenBounds: ScreenBounds2D & { corners?: ScreenPoint2D[] };
  seatScreenAnchors: PokerSeatScreenAnchor[];
  communitySlotScreenAnchors: ScreenPoint2D[];
  mainPotScreenAnchor: ScreenPoint2D;
}
export type SurfaceAudioTag =
  | 'wood_plank'
  | 'linen_tablecloth'
  | 'polished_slate'
  | 'leather_inlay'
  | 'wool_felt';

export type RulePresetId = 'club' | 'classic';
export type DifficultyTier = 'relaxed' | 'club' | 'master';
export type TargetScoreMode = 'quick' | 'standard' | 'grand'; // Club: 150/300/500 pts; Classic: 1-hand/15-books/25-books
export type CameraMode = 'eye_level' | 'seated' | 'topdown' | 'head_turn_pov';
export type CameraViewMode =
  | 'tv_broadcast'
  | 'felt_max'
  | 'head_turn_pov'
  | 'overhead'
  | 'classic_seated';
export type HandednessMode = 'right' | 'left';

/** Stage 14 (Chunk 2): Upfront 15-second plain-English beginner onboarding card for each of the 8 games. */
export interface BeginnerQuickStartGuide {
  gameId: GameId;
  title: string;
  oneLineHook: string;
  goalBullet: string;
  turnBullet: string;
  winBullet: string;
  proTip: string;
  /** Ergonomic 3-bullet tuple `[goalBullet, turnBullet, winBullet]` for compact UI rendering. */
  bullets: readonly [string, string, string];
}
export type QualityTier = 'auto' | 'high' | 'balanced' | 'battery';

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A

export interface Card {
  id: string; // e.g. "spades-14"
  suit: Suit;
  rank: Rank;
}

export interface Meld {
  id: string;
  ownerId: string;
  rank: Rank;
  kind: 'trio' | 'book';
  cards: Card[];
  cappedById?: string; // player who added 4th card in Club Rules
  pointsAwarded: number;
}

export type TellKind = 'pair_bounce' | 'tilt_peek' | 'nervous_jitter' | 'glint_pulse' | 'decoy_shift';

export interface RackTell {
  playerId: string;
  kind: TellKind;
  slotIndices: number[]; // indices in that CPU's visible rack
  isBluff: boolean; // never exposed to player HUD during active hand; revealed in Post-Hand Analysis
  hintCaption: string; // e.g. "Mochi's right cards nudged together"
  turnNumber: number;
}

export interface ScoreBreakdown {
  triosOrBooks: number;
  cap4th: number;
  cleanOut: number;
  hookWagers: number;
  total: number; // Invariant: sum of above 4 === total === player.score
}

export interface PlayerState {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  hand: Card[];
  score: number;
  breakdown: ScoreBreakdown;
  meldsCount: number;
  capsCount: number;
  hooksWon: number;
  hooksLost: number;
}

export interface GoFishConfig {
  rulePreset: RulePresetId; // 'club' | 'classic'
  playerCount: 2 | 3;
  opponents: MascotId[]; // length = playerCount - 1
  difficulty: DifficultyTier;
  targetMode: TargetScoreMode; // Club: 150/300/500; Classic: 1-hand/15-books/25-books
  autoPond: boolean; // default true
  worldId: WorldId;
  deckId: DeckId;
  jumboIndex: boolean; // default true
  layoutMode?: LayoutMode; // default 'L3'
  seed?: number; // present for Daily Challenge or deterministic tests
  isDailyChallenge?: boolean;
  interactiveHuman?: boolean;
  /** Stage 6: Always pause cleanly for human `[Give]`/`[Go Fish!]` tap when a CPU asks Hero (ZERO silent card-stealing!). */
  pauseForHumanReply?: boolean;
}

export type TurnPhase =
  | 'awaiting_ask'         // active player picks opponent + rank (or optional Cap 4th / Call Hook)
  | 'awaiting_pond_tap'    // active player missed ask and autoPond === false
  | 'awaiting_human_reply' // rival asked human for a rank; human hands over bundle or calls "Go Fish!"
  | 'resolving'            // animation beat in progress
  | 'hand_over'            // pond empty & hand emptied or all cards melded; ready for next deal or ceremony
  | 'match_over';          // targetScore / match condition reached

export interface GoFishAction {
  type: 'ASK' | 'CAP_FOURTH' | 'DRAW_POND' | 'HUMAN_REPLY_ASK' | 'SLAM_MELD' | 'START_NEXT_HAND';
  actorId: string;
  targetId?: string;
  rank?: Rank;
  callHook?: boolean;
  pondIndex?: number;
}

export interface MoveHint {
  recommendedAction: GoFishAction;
  estimatedHitProb: number; // 0..1
  expectedPoints: number;
  reason: string; // crisp human explanation
  alternatives: Array<{
    rank: Rank;
    targetId: string;
    estimatedHitProb: number;
    expectedPoints: number;
  }>;
}

export interface HandHistoryEvent {
  seq: number;
  handNumber: number;
  turnNumber: number;
  actorId: string;
  actorName: string;
  kind:
    | 'deal'
    | 'ask_hit'
    | 'ask_miss'
    | 'fish_draw'
    | 'fished_wish'
    | 'trio_meld'
    | 'book_meld'
    | 'cap_fourth'
    | 'clean_out'
    | 'hook_win'
    | 'hook_loss'
    | 'refill';
  targetId?: string;
  rank?: Rank;
  cardsCount?: number;
  cardsMoved?: Card[];
  pointsDelta: number;
  message: string;
  replaySnapshot: {
    pondCount: number;
    scores: Record<string, number>;
    handSizes: Record<string, number>;
    meldsTotal: number;
  };
}

export interface ReplayFrame {
  seq: number;
  event: HandHistoryEvent;
  pond: Card[];
  melds: Meld[];
  handsByPlayer: Record<string, Card[]>; // visible in post-hand Replay Scrubber
  scores: Record<string, number>;
  revealedTell?: RackTell; // exposes isBluff once hand ends
}

export interface DecisionGrade {
  turnNumber: number;
  chosenAction: GoFishAction;
  optimalAction: GoFishAction;
  chosenEv: number;
  optimalEv: number;
  chosenHitProb?: number;
  wasOptimal: boolean;
  note: string;
}

export interface PostHandAnalysis {
  handNumber: number;
  winnerId: string;
  decisionAccuracyPct: number; // 0..100
  optimalCount: number;
  totalDecisions: number;
  undosUsed: number;
  bestMove?: DecisionGrade;
  biggestMiss?: DecisionGrade;
  hookSummary: { attempted: number; won: number; netPoints: number };
  luckIndex: number; // -100..+100 based on pond hits & starting pairs
  playerBreakdowns: Array<{ playerId: string; name: string; breakdown: ScoreBreakdown }>;
}

export interface GameState {
  config: GoFishConfig;
  handNumber: number;
  turnNumber: number;
  phase: TurnPhase;
  activePlayerIndex: number;
  players: PlayerState[];
  pond: Card[];
  melds: Meld[];
  lastAskedRank?: Rank;
  lastAskedTargetId?: string;
  pendingWishBonus?: boolean;
  pendingHumanReply?: {
    askerId: string;
    askerName: string;
    rank: Rank;
    callHook: boolean;
  };
  activeTell?: RackTell;
  bannerTone: 'neutral' | 'positive' | 'warning' | 'hook' | 'celebration';
  bannerActor: string;
  bannerHeadline: string;
  bannerDetail: string; // never truncated!
  history: HandHistoryEvent[];
  replayFrames: ReplayFrame[];
  decisionGrades: DecisionGrade[];
  undosUsed: number;
  seedState: number;
}

export interface DailyChallengeRecord {
  dateKey: string; // YYYY-MM-DD (local date)
  seed: number;
  gameId?: GameId;
  variantId?: string;
  config?: GoFishConfig;
  completed: boolean;
  score: number;
  accuracyPct: number;
  undosUsed: number;
}

export type AchievementGameScope = GameId | 'club';
export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: string;
  gameId: AchievementGameScope;
  tier: AchievementTier;
  rewardUnlockId?: string;
}

export interface CollectorUnlockDef {
  id: string;
  kind: 'deck_trim' | 'mascot_badge' | 'table_cloth_preset' | 'emote_pack';
  name: string;
  description: string;
  requirementText: string;
}

export interface AudioSettings {
  musicVolume: number;    // 0..1 (default 0.55)
  ambienceVolume: number; // 0..1 (default 0.45)
  sfxVolume: number;      // 0..1 (default 0.85)
  ownMusicMode: boolean;  // true => Music & Ambience muted/suspended, SFX active
  currentTrackIndex: number;
  partnerChimes?: boolean; // default true => mascot signature chimes enabled
}

export type PokerStareDownTellType =
  | 'nervous_avert'
  | 'double_blink'
  | 'card_fidget'
  | 'calm_lock'
  | 'smug_slip'
  | 'hollywood_reverse_tell';

export interface RivalReadDossierEntry {
  id: string;
  tellType: PokerStareDownTellType;
  summary: string;
  verifiedCount: number;
  lastSeenAt: number;
}

export interface SaveState {
  schemaVersion: 1;
  profile: {
    playerName: string; // default "You" (1–14 chars)
    handedness: HandednessMode; // default 'right'
    cameraMode: CameraMode;     // default 'eye_level' ('head_turn_pov' = seated eye + natural head rotation)
    cameraViewMode?: CameraViewMode; // default 'tv_broadcast' (synced 1:1 with cameraMode + cameraIntensity)
    layoutMode?: LayoutMode;    // default 'L3' (Adaptive Split-Focus Smart Camera)
    qualityTier: QualityTier;   // default 'auto'
    jumboIndex: boolean;        // default true
    autoPond: boolean;          // default true
    customCardBackId?: string;  // IndexedDB key
    customTableClothId?: string;// IndexedDB key
    equippedTrimId?: string;
  };
  audio: AudioSettings;
  stats: {
    gamesPlayed: number;
    gamesWon: number;
    triosLaid: number;
    booksLaid: number;
    capsScored: number;
    hooksAttempted: number;
    hooksWon: number;
    cleanOuts: number;
    bestHandScore: number;
    bestAccuracyPct: number;
    winStreak: number;
    bestWinStreak: number;
    gamesWonByGame?: Partial<Record<GameId, number>>;
    multiplayerWins?: number; // 3P or 4P match wins across all classics
    doubleWarsWon?: number;
    warRoyalHeists?: number;
    crazyDrawDeflections?: number;
    crazyWildClosers?: number;
    oldMaidTellReads?: number;
    oldMaidFinalStandOffWins?: number;
    ginPureGins?: number;
    ginUndercuts?: number;
    heartsZeroHands?: number;
    heartsJackDiamonds?: number;
    heartsMoonsShot?: number;
    pokerHandsWon?: number;
    pokerMonsterHands?: number;
    pokerBluffsWon?: number;
    pokerHeroCalls?: number;
    blackjackNaturals?: number;
    blackjackSplitSweeps?: number;
    blackjackDoubleWins?: number;
    pokerBankroll?: number;
    pokerBankrollInitialized?: boolean;
    blackjackBankroll?: number;
  };
  unlockedAchievementIds: string[];
  unlockedCollectorIds: string[];
  dailyHistory: Record<string, DailyChallengeRecord>;
  dailyStreak: number;
  /** Persistent verified Stare-Down / bluff-read notes learned per animal rival across sessions. */
  rivalReadDossier?: Partial<Record<MascotId, RivalReadDossierEntry[]>>;
  /** Stage 5 Unified Club Career, shared Bankroll, Lifetime Earnings, Rival Records & 6-Stop Tour across ALL 8 games. */
  career?: ClubCareerState;
  /** Stage 14 (Chunk 2): Persistent 11-participant Club Bank credit, marker debt & repayment ledger. */
  clubBankLedger?: ClubBankLedgerState;
  /** Stage 14 (Chunk 2): Persistent Celebration Vault cosmetic unlocks & equipped championship celebration style. */
  celebrationVault?: CelebrationVaultState;
  /** Stage 14 (Chunk 2): Per-game upfront 15-second Beginner Quick-Start completion flags. */
  seenQuickStartByGame?: Partial<Record<GameId, boolean>>;
}

export interface ClubTourStopDef {
  index: number;
  worldId: CanonicalWorldId;
  title: string;
  subtitle: string;
  minEarnings: number;
}

export interface RivalCareerRecord {
  rivalId: MascotId;
  wins: number;
  losses: number;
  netChips: number;
}

export interface GameCareerRecord {
  gameId: GameId;
  played: number;
  wins: number;
  losses: number;
  netChips: number;
  bestPayday: number;
}

export type PlayerTableEmoteId = 'tap_felt' | 'tip_hat' | 'bluff_stare' | 'chip_riffle';

export type RivalTemperamentState = 'calm' | 'tilted' | 'ice_cold';

export type RivalActiveVisualTell =
  | 'ear_perk'
  | 'shell_duck'
  | 'hue_shift'
  | 'slow_fan'
  | 'sweat_spike';

/** Stage 13 Chunk 1: Canonical 6-state stop-motion rival reaction & gaze state across PiP Studio Monitors & 1v1 tables. */
export type RivalEmotionalReactionId =
  | 'neutral'
  | 'shock_jolt'
  | 'smug_win'
  | 'sweat_pressure'
  | 'busted_groan'
  | 'study_cards';

export interface RivalEmotionalReactionSpec {
  reaction: RivalEmotionalReactionId;
  /** 0..1 intensity modulating micro-motion, brow/jaw tension & BPM tie-in. */
  intensity01: number;
  /** Optional wall-clock expiry (`Date.now() + holdMs`) for transient jolt/smug/busted beats. */
  expiresAtMs?: number;
  /** Gaze vector target so Beat-1 `study_cards` looks down at hand instead of dead-staring into camera. */
  gazeTarget?: 'own_cards' | 'table_center' | 'player' | 'target_rival';
  /** Concise rule-grounded trigger tag (e.g. `'cpu_thinking_beat1'`, `'hearts_ate_qspade'`, `'bj_stiff_vs_ace'`). */
  reason?: string;
}

/** Stage 13 Chunk 1: Active 6-Room Boss Tour table state whenever facing a room's reigning Boss mascot in their home room. */
export interface ActiveBossChallengeSpec {
  roomId: CanonicalWorldId;
  roomTitle: string;
  bossMascotId: MascotId;
  bossName: string;
  bossTitle: string;
  /** 0-based stop index (`0..5`). */
  stopIndex: number;
  /** 1-based display stop number (`1..6`). */
  stopNumber: number;
  /** First-time Crown Victory bounty (`$250..$1,500` scaled across stops `1..6`). */
  crownBountyDollars: number;
  /** True when this room's Boss Crown was already earned prior to this match. */
  alreadyCrowned: boolean;
  /** True at match victory when this match just dethroned the room Boss for the first time! */
  justDefeatedBoss?: boolean;
  unlockedNextRoomId?: CanonicalWorldId | null;
  unlockedNextRoomTitle?: string | null;
}

/** Ergonomic UI alias mirrored 1:1 with `ActiveBossChallengeSpec` for Mobile UI table crest & ceremony banners. */
export interface BossMatchInfoSpec {
  isBossMatch: boolean;
  worldId: CanonicalWorldId;
  roomLabel: string;
  bossMascotId: MascotId;
  bossName: string;
  bossTitle: string;
  stopIndex: number;
  crownBountyDollars: number;
  alreadyDefeated: boolean;
  justDefeatedBoss: boolean;
  unlockedNextRoomLabel?: string;
}

/** Pre-populated 1-tap launch config for Mobile UI's `"👑 Challenge Room Boss"` button. */
export interface BossTourChallengeLaunchConfig {
  stopIndex: number;
  stopNumber: number;
  roomId: CanonicalWorldId;
  worldId: CanonicalWorldId;
  roomTitle: string;
  bossMascotId: MascotId;
  bossName: string;
  bossTitle: string;
  signatureGameId: GameId;
  gameId: GameId;
  variantId: string;
  playerCount: 2 | 3 | 4;
  opponents: MascotId[];
  difficulty: DifficultyTier;
  targetMode: TargetScoreMode;
  crownBountyDollars: number;
  alreadyCrowned: boolean;
}

export interface ClubCareerState {
  /** Unified Club Bankroll across all 8 games (starts at 1000, synced with Poker/Blackjack). */
  clubBankroll: number;
  /** Cumulative positive Club & Casino chips earned across career. */
  lifetimeEarnings: number;
  /** Signed cumulative net profit across all 8 games. */
  netCareerProfit: number;
  /** Largest single-hand or single-match chip payday. */
  bestSinglePayday: number;
  /** Largest single Texas Hold'em / Casino pot won. */
  biggestPotWon: number;
  /** Current 6-Stop Club Circuit index (0..5). */
  careerTierIndex: number;
  /** Pillar 3: Consecutive human hand/match wins across ANY of the 8 games (holds on push, resets on loss). */
  hotStreakCount: number;
  /** Pillar 3: Active Club Bankroll payout multiplier (`1` for 0-1, `1.5` for 2, `2` for 3, `3` for 4+). */
  hotStreakMultiplier: number;
  /** Pillar 3: Venues where the player has defeated the reigning animal champion (unlocks 6-Venue Club Boss Trophies). */
  defeatedVenueBosses: CanonicalWorldId[];
  /** Local YYYY-MM-DD key of the last claimed free Daily House Reload. */
  lastDailyReloadDateKey?: string;
  /** Most recent hand/match chip delta (drives #15 Result Strip Career Tick). */
  lastHandCareerDelta?: number;
  /** Short human label for most recent Career payout (e.g. 'Gin Victory +$180'). */
  lastHandCareerLabel?: string;
  /** Per-rival lifetime head-to-head records across all 8 games. */
  rivalRecords: Partial<Record<MascotId, { wins: number; losses: number; netChips: number }>>;
  /** Per-game lifetime play/win/profit records across all 8 games. */
  gameRecords: Partial<
    Record<GameId, { played: number; wins: number; losses: number; netChips: number; bestPayday: number }>
  >;
}

export interface ClubTourStopStatus extends ClubTourStopDef {
  unlocked: boolean;
  isCurrent: boolean;
  bossMascotId?: MascotId;
  bossName?: string;
  bossTitle?: string;
  signatureGameId?: GameId;
  crownBountyDollars?: number;
  bossDefeated?: boolean;
}

export interface CareerSnapshot {
  clubBankroll: number;
  lifetimeEarnings: number;
  netCareerProfit: number;
  bestSinglePayday: number;
  /** Ergonomic alias of `bestSinglePayday` for Career Folio UI. */
  bestPayday: number;
  biggestPotWon: number;
  careerTier: string;
  /** Ergonomic alias of `careerTier` for Career Folio UI. */
  tourTier: string;
  tourIndex: number;
  /** Ergonomic alias of `careerTier` for Career Folio UI. */
  tourStopName: string;
  tourWorldId: CanonicalWorldId;
  nextTourStopName: string | null;
  nextTourTarget: number | null;
  /** Cumulative progress (`lifetimeEarnings / nextTourTarget`, 0..1) matching `($earned / $target)` 1:1. */
  tourProgress01: number;
  /** Floor threshold (`minEarnings`) of the current tour stop. */
  currentStopMinEarnings?: number;
  /** Tier-relative span progress `(lifetimeEarnings - currentStopMin) / (nextTarget - currentStopMin)` (0..1). */
  tierSpanProgress01?: number;
  allTourStops: ClubTourStopStatus[];
  perGameStats: GameCareerRecord[];
  rivalRecords: RivalCareerRecord[];
  rivalRecordMap: Record<MascotId, { wins: number; losses: number; netChips: number }>;
  canClaimDailyReload: boolean;
  dailyReloadAmount: number;
  hotStreakCount: number;
  hotStreakMultiplier: number;
  defeatedVenueBosses: CanonicalWorldId[];
  /** Next uncrowned (or current) 6-Room Boss Tour challenge launch spec for 1-tap `"👑 Challenge Room Boss"`. */
  nextBossChallenge?: BossTourChallengeLaunchConfig;
  lastHandCareerDelta?: number;
  lastHandCareerLabel?: string;
  /** Stage 14 (Chunk 2): Active Club Bank marker debt owed by `You` (`$0` when debt-free). */
  bankDebt?: number;
  /** Stage 14 (Chunk 2): Honest net career worth (`clubBankroll - bankDebt`). */
  netCareerWorth?: number;
  /** Stage 14 (Chunk 2): Live Club Bank credit standing tier & badge label. */
  creditStanding?: ClubCreditStandingId;
  creditBadgeLabel?: string;
  /** Stage 14 (Chunk 2): Complete Club Bank Vault & 11-participant debt leaderboard snapshot. */
  clubBankVault?: ClubBankVaultSummary;
  /** Stage 14 (Chunk 2): Synced Celebration Vault cosmetic unlocks & equipped celebration style. */
  celebrationVault?: CelebrationVaultState;
}

export type AudioEventId =
  | 'card_slide'
  | 'card_snap'
  | 'card_riffle'
  | 'felt_tap'
  | 'chip_clink'
  | 'pond_splash'
  | 'trio_chime'
  | 'cap_fanfare'
  | 'hook_call'
  | 'hook_win'
  | 'hook_miss'
  | 'mascot_mochi'
  | 'mascot_barnaby'
  | 'mascot_vesper'
  | 'mascot_pip'
  | 'mascot_aldous'
  | 'mascot_bramwell'
  | 'mascot_rocco'
  | 'mascot_clover'
  | 'mascot_peacock'
  | 'mascot_chameleon'
  | 'leather_box_open'
  | 'book_thump'
  | 'brass_coin'
  | 'scorepad_pencil'
  | 'eraser_undo'
  | 'loupe_chime'
  | 'ui_click'
  | 'win_ceremony'
  | 'chip_bet_single'
  | 'chip_stack_push'
  | 'chip_all_in_shove'
  | 'chip_pot_sweep'
  | 'poker_check_tap'
  | 'poker_hole_squeeze'
  | 'poker_muck_fold'
  | 'blackjack_shoe_slide'
  | 'blackjack_natural_21'
  | 'blackjack_dealer_bust';

/**
 * Honest CPU AI Public View — strictly forbids exposing opponent Card[] hands.
 * TypeScript enforces compile-time separation between GameState and CpuPublicView.
 */
export interface CpuPublicPlayerView {
  id: string;
  name: string;
  isHuman: boolean;
  mascotId?: MascotId;
  handCount: number;
  score: number;
  breakdown: ScoreBreakdown;
  meldsCount: number;
  capsCount: number;
}

export interface CpuPublicView {
  config: GoFishConfig;
  handNumber: number;
  turnNumber: number;
  phase: TurnPhase;
  myPlayerId: string;
  myHand: Card[];
  players: CpuPublicPlayerView[];
  pondCount: number;
  melds: Meld[];
  lastAskedRank?: Rank;
  lastAskedTargetId?: string;
  activeTell?: Omit<RackTell, 'isBluff'>;
  recentHistory: HandHistoryEvent[];
}

export interface RankBelief {
  rank: Rank;
  turnObserved: number;
  confidence: number; // 0..1
}

export interface CpuMemory {
  ownerId: string;
  difficulty: DifficultyTier;
  handNumber: number;
  /** Publicly inferred ranks held by each opponent (rank -> belief) */
  certainRanks: Record<string, Partial<Record<Rank, RankBelief>>>;
  /** Ranks an opponent is publicly known NOT to hold (positive turnObserved; never negated) */
  eliminatedRanks: Record<string, Partial<Record<Rank, number>>>;
  /** Number of hidden Pond cards drawn by an opponent since each rank elimination */
  drawsSinceElimination?: Record<string, Partial<Record<Rank, number>>>;
  /** Remaining unmelded cards in play per rank (0..4) */
  remainingByRank: Record<Rank, number>;
  /** Last observed event sequence */
  lastSeenSeq: number;
  /** Recent tells observed on opponents (rank-agnostic timing cues) */
  recentTellTurns: Record<string, number>;
}

export interface GameVariantMeta {
  id: string;
  label: string;
  summary: string;
}

export interface GameCatalogEntry {
  id: GameId;
  numberBadge: string;
  title: string;
  tagline: string;
  status: 'playable' | 'upcoming_gate4';
  playerCounts: string;
  supportedPlayerCounts: readonly (1 | 2 | 3 | 4 | 5 | 6)[];
  hookSummary: string;
  plannedModes: string[];
  targetMilestone: string;
  accentColor: string;
  charmLabel: string;
  coverArt?: string;
  variants?: readonly GameVariantMeta[];
}

export interface WorldDef {
  id: CanonicalWorldId;
  name: string;
  subtitle: string;
  tableShapeLabel: string;
  surfaceMaterialLabel: string;
  isFelt: boolean;
  audioSurfaceTag: SurfaceAudioTag;
  artPath: string;
  backdropPath: string;
  modelPath: string;
  feltHex: string;
  feltAccentHex: string;
  rimHex: string;
  ambientSkyHex: string;
  ambientGroundHex: string;
  keyLightHex: string;
  keyLightIntensity: number;
  accentLightHex: string;
  bounceHex: string;
  fogHex: string;
  ambienceDescription: string;
}

export interface MascotDef {
  id: MascotId;
  name: string;
  title: string;
  badge: string;
  tier: 'starter' | 'unlockable';
  unlockRequirement?: string;
  homeWorldId: CanonicalWorldId;
  species: string;
  bio: string;
  playStyle: string;
  tellSignature: string;
  primaryTell: TellKind;
  canBluffAtMaster: boolean;
  hookThresholdBias: number;
  accentColor: string;
  artPath: string;
  bustPath: string;
  normalPath?: string;
  depthPath?: string;
  seatedBodyPath?: string;
  seatedNormalPath?: string;
  seatedDepthPath?: string;
  forearmsPath?: string;
  v3CharDir?: string;
  v3HasWestSeat?: boolean;
  v3HasExprSheets?: boolean;
  audioEvent: AudioEventId;
  quips: {
    ask: string;
    draw: string;
    meld: string;
  };
}

export interface DeckDef {
  id: CanonicalDeckId;
  name: string;
  subtitle: string;
  stockHex: string;
  stockEdgeHex: string;
  redInkHex: string;
  blackInkHex: string;
  diamondInkHex?: string;
  clubInkHex?: string;
  foilHex: string;
  fourColor: boolean;
  doubleHeadedCourts?: boolean;
  artPath?: string;
  plateDir?: string;
  primaryColor: string;
  trimColor: string;
  isCustomPhoto?: boolean;
}
