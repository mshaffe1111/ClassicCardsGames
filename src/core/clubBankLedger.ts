import { getGameDef, getMascotDef, getWorldDef, resolveWorldId } from './catalog';
import type { CanonicalWorldId, GameId, MascotId, TargetScoreMode, WorldId } from './types';

export const CLUB_BANK_LEDGER_VERSION = 1 as const;
export const DEFAULT_HUMAN_STARTING_CASH = 1000 as const;
/** Automatic percentage of positive net winnings swept back toward an active Club Bank tab (`50%`). */
export const CLUB_BANK_AUTO_SWEEP_RATE = 0.5 as const;
/** Optional surplus sweep rate (`25%`) above a comfortable `4×` venue reserve when opted in. */
export const CLUB_BANK_SURPLUS_RESERVE_MULTIPLIER = 4 as const;
export const MAX_CLUB_BANK_TRANSACTION_LOG = 48 as const;

export type ClubBankActorId = 'human' | MascotId;

export type StakesTierInput =
  | TargetScoreMode
  | 'low'
  | 'mid'
  | 'high';

export type CanonicalStakesTier = 'quick' | 'standard' | 'grand';

export type ClubCreditStandingId =
  | 'sovereign'
  | 'sterling'
  | 'on_the_tab'
  | 'heavy_marker'
  | 'house_watch';

export interface ClubCreditStandingSpec {
  id: ClubCreditStandingId;
  badgeLabel: string;
  shortTag: string;
  summary: string;
}

export type GameClubSettlementModel =
  | 'match_escrow_pot'
  | 'survivor_forfeit_pot'
  | 'table_stack_or_pot'
  | 'house_banked_shoe';

export interface GameClubStakesProfile {
  gameId: GameId;
  settlementModel: GameClubSettlementModel;
  purseTitle: string;
  shortHudNoun: string;
  careerHook: string;
}

export type ClubBankMarkerReason =
  | 'match_buy_in_shortfall'
  | 'table_stack_shortfall'
  | 'busted_rebuy'
  | 'house_shoe_shortfall';

export interface ClubBankAccount {
  actorId: ClubBankActorId;
  displayName: string;
  isHuman: boolean;
  mascotId?: MascotId;
  /** Playable liquid chips currently held by this participant (`>= 0`). */
  ownCash: number;
  /** Principal currently owed to The Club Bank (`>= 0`, zero predatory interest). */
  bankDebt: number;
  /** Cumulative principal drawn via Club Bank Markers across the career. */
  lifetimeBorrowed: number;
  /** Cumulative principal repaid to The Club Bank (auto-sweeps + manual pay-downs). */
  lifetimeRepaid: number;
  /** Total number of Club Bank Markers drawn by this participant. */
  markersTakenCount: number;
  /** Number of times this participant paid an active Club Bank tab all the way back down to `$0`. */
  markersClearedCount: number;
  /** Number of rival Bank Markers triggered in matches/hands won by this participant. */
  markersForcedOnOthersCount: number;
  /** Number of universal match buy-ins or table sessions entered. */
  matchesEnteredCount: number;
  /** Number of match pots or positive table settlements won. */
  matchesWonCount: number;
  /** Cumulative gross prize & table winnings earned (never includes borrowed marker principal). */
  lifetimePrizeWinnings: number;
  /** Honest net career worth: `roundChip(ownCash - bankDebt)` — borrowing `$500` adds `$0` net worth. */
  netCareerWorth: number;
  creditStanding: ClubCreditStandingId;
  lastMarkerAmount: number;
  lastRepaymentAmount: number;
}

export type ClubBankTransactionKind =
  | 'marker_issued'
  | 'auto_repayment'
  | 'manual_repayment'
  | 'match_buy_in_escrow'
  | 'match_pot_payout'
  | 'match_escrow_refund'
  | 'casino_hand_delta';

export interface ClubBankTransactionEvent {
  id: string;
  seq: number;
  kind: ClubBankTransactionKind;
  actorId: ClubBankActorId;
  actorName: string;
  amount: number;
  cashAfter: number;
  debtAfter: number;
  netWorthAfter: number;
  gameId?: GameId;
  worldId?: CanonicalWorldId;
  headline: string;
  broadcastTicker: string;
  timestampIso: string;
}

export interface ClubBankLedgerState {
  version: typeof CLUB_BANK_LEDGER_VERSION;
  nextEventSeq: number;
  accounts: Record<ClubBankActorId, ClubBankAccount>;
  transactions: ClubBankTransactionEvent[];
  /** Per-game signed net chip earnings for `'human'` across all 8 games (proves kids'/parlor & casino parity!). */
  humanNetByGame: Record<GameId, number>;
  /** Earned Career financial milestones (`spotless_ledger_5`, `out_of_the_red`, `shark_breaker`, `all_six_parlor_purses`, `five_figure_vault`). */
  unlockedMilestones: ClubBankMilestoneId[];
}

export interface ClubBankMarkerReceipt {
  actorId: ClubBankActorId;
  actorName: string;
  markerIssued: boolean;
  loanAmount: number;
  cashBefore: number;
  cashAfter: number;
  debtBefore: number;
  debtAfter: number;
  creditLimitCapped: boolean;
  reason: ClubBankMarkerReason;
  headline: string;
  broadcastTicker: string;
  characterBeat: string;
}

export interface ClubBankRepaymentReceipt {
  actorId: ClubBankActorId;
  actorName: string;
  repaidAmount: number;
  cashBefore: number;
  cashAfter: number;
  debtBefore: number;
  debtAfter: number;
  clearedFullTab: boolean;
  mode: 'auto_win_sweep' | 'auto_reserve_sweep' | 'manual';
  headline: string;
  broadcastTicker: string;
}

export interface ClubMatchEscrowPot {
  escrowId: string;
  gameId: GameId;
  worldId: CanonicalWorldId;
  stakesTier: CanonicalStakesTier;
  settlementModel: GameClubSettlementModel;
  purseTitle: string;
  buyInPerSeat: number;
  participantIds: ClubBankActorId[];
  contributions: Partial<Record<ClubBankActorId, number>>;
  totalPrizePool: number;
  markersIssued: ClubBankMarkerReceipt[];
  settled: boolean;
  createdAtIso: string;
}

export type ClubMatchFeatId =
  | 'shoot_the_moon'
  | 'hearts_clean_sheet'
  | 'pure_gin'
  | 'gin_undercut'
  | 'go_fish_book_sweep'
  | 'war_total_conquest'
  | 'crazy_eights_wild_trap'
  | 'old_maid_first_safe'
  | 'blackjack_natural_21'
  | 'poker_monster_hand';

export type ClubBankMilestoneId =
  | 'spotless_ledger_5'
  | 'out_of_the_red'
  | 'shark_breaker'
  | 'all_six_parlor_purses'
  | 'five_figure_vault';

export interface ClubBankMilestoneSpec {
  id: ClubBankMilestoneId;
  title: string;
  description: string;
}

export interface LiveMidMatchPurseTension {
  gameId: GameId;
  purseTitle: string;
  totalPrizePool: number;
  buyInPerSeat: number;
  projectedLeaderId: ClubBankActorId;
  projectedLeaderName: string;
  projectedNetGain: number;
  projectedDebtRepayment: number;
  clearsLeaderFullTab: boolean;
  atRiskActorId: ClubBankActorId | null;
  midMatchChyron: string;
}

export interface BuyInAffordabilityPreview {
  actorId: ClubBankActorId;
  actorName: string;
  gameId: GameId;
  worldId: CanonicalWorldId;
  stakesTier: CanonicalStakesTier;
  buyInRequired: number;
  currentCash: number;
  currentDebt: number;
  canAffordFromCash: boolean;
  shortfall: number;
  projectedMarkerAmount: number;
  projectedCashAfterBuyIn: number;
  projectedDebtAfterBuyIn: number;
  creditLimitCapped: boolean;
  recommendedTierForBankroll: CanonicalStakesTier;
  setupCallout: string;
}

export interface OffTableCircuitMatchSummary {
  worldId: CanonicalWorldId;
  gameId: GameId;
  winnerId: MascotId;
  loserId: MascotId;
  stakePerSeat: number;
  potTotal: number;
  loserMarkerDrawn: number;
  winnerDebtRepaid: number;
  clubWireTicker: string;
}

export interface UniversalTableStakesSpec {
  gameId: GameId;
  gameTitle: string;
  worldId: CanonicalWorldId;
  worldName: string;
  stakesTier: CanonicalStakesTier;
  settlementModel: GameClubSettlementModel;
  purseTitle: string;
  buyInPerSeat: number;
  seatCount: number;
  projectedPrizePool: number;
  venueMarkerUnit: number;
  suggestedMinBet: number;
  suggestedSmallBlind: number;
  suggestedBigBlind: number;
  hudStakesBadge: string;
  careerRuleSummary: string;
}

export interface ParticipantPayoutSummary {
  actorId: ClubBankActorId;
  actorName: string;
  buyInContributed: number;
  grossPayout: number;
  houseBonusAdded: number;
  netProfitBeforeRepay: number;
  repaidToBank: number;
  netCashChangeAfterRepay: number;
  cashAfter: number;
  debtAfter: number;
  netWorthAfter: number;
  clearedFullTab: boolean;
  placementTag: 'winner' | 'tied_winner' | 'safe_survivor' | 'forfeit_loser';
}

export interface SettleMatchPrizePoolOptions {
  gameId?: GameId;
  worldId?: WorldId;
  buyInPerSeat?: number;
  participantIds?: readonly ClubBankActorId[];
  /**
   * For 3P/4P Old Maid (`survivor_forfeit_pot`): ordered list of `SAFE` finishers (`1st Safe`, `2nd Safe`, ...).
   * Every `SAFE` finisher recovers their full buy-in plus a ranked share of the stuck Old Maid loser's forfeited stake!
   */
  safeOrderIds?: readonly ClubBankActorId[];
  /** Explicit stuck Old Maid holder in 3P/4P Old Maid (inferred automatically when `safeOrderIds` leaves 1 player). */
  oldMaidLoserId?: ClubBankActorId;
  /** Optional House-sponsored bonus chips on top of the zero-sum table pot (e.g., Boss Crown Bounty `+$250..+$1,500`). */
  houseBonusByActor?: Partial<Record<ClubBankActorId, number>>;
  /** Optional skillful gameplay feat tag (`shoot_the_moon`, `pure_gin`, `gin_undercut`, `go_fish_book_sweep`, etc.) for broadcast callouts. */
  featId?: ClubMatchFeatId;
  /** Optional extra surplus sweep when winner holds > `4×` venue base buy-in after payout. */
  sweepSurplusAboveReserve?: boolean;
  timestampIso?: string;
}

export interface SettleMatchPrizePoolResult {
  ledger: ClubBankLedgerState;
  totalTablePotDistributed: number;
  totalHouseBonusDistributed: number;
  payouts: ParticipantPayoutSummary[];
  repayments: ClubBankRepaymentReceipt[];
  brokeRivalsNeedingNextMarker: ClubBankActorId[];
  headline: string;
  tickerLines: string[];
}

export interface ManualRepaymentPreset {
  id: 'pay_25' | 'pay_50' | 'clear_max';
  label: string;
  amount: number;
  clearsFullTab: boolean;
  cashRemainingAfter: number;
}

export interface ClubBankLeaderboardEntry {
  rank: number;
  actorId: ClubBankActorId;
  displayName: string;
  isHuman: boolean;
  mascotId?: MascotId;
  ownCash: number;
  bankDebt: number;
  netCareerWorth: number;
  markersTakenCount: number;
  markersClearedCount: number;
  markersForcedOnOthersCount: number;
  lifetimeBorrowed: number;
  lifetimeRepaid: number;
  creditStanding: ClubCreditStandingId;
  creditBadgeLabel: string;
  statusPill: string;
  compactMonitorPill: string;
}

export interface BroadcastDebtStoryline {
  kind:
    | 'high_debt_alert'
    | 'shark_on_marker'
    | 'tab_clear_within_reach'
    | 'david_vs_goliath'
    | 'active_tab_note'
    | 'clean_ledgers';
  priority: number;
  focusActorId: ClubBankActorId;
  chyronHeadline: string;
  lowerThirdDetail: string;
  compactBugLabel: string;
}

export interface ClubBankVaultSummary {
  humanAccount: ClubBankAccount;
  humanStanding: ClubCreditStandingSpec;
  /** Alias of `humanStanding` for `saveStore.ts` CareerSnapshot hydration. */
  humanCreditSpec: ClubCreditStandingSpec;
  manualRepaymentPresets: ManualRepaymentPreset[];
  humanNetByGame: Record<GameId, number>;
  unlockedMilestones: ClubBankMilestoneSpec[];
  totalCashInCirculation: number;
  totalRivalDebtOutstanding: number;
  totalAllDebtOutstanding: number;
  totalMarkersIssuedAcrossClub: number;
  indebtedRivalCount: number;
  topDebtorRival: ClubBankLeaderboardEntry | null;
  richestParticipant: ClubBankLeaderboardEntry;
  rivalDebtLeaderboard: ClubBankLeaderboardEntry[];
  fullNetWorthLeaderboard: ClubBankLeaderboardEntry[];
  recentTransactions: ClubBankTransactionEvent[];
}

export const ALL_CLUB_MASCOT_IDS: readonly MascotId[] = [
  'barnaby',
  'vesper',
  'bramwell',
  'clover',
  'mochi',
  'pip',
  'aldous',
  'rocco',
  'peacock',
  'chameleon',
] as const;

export const ALL_CLUB_PARTICIPANT_IDS: readonly ClubBankActorId[] = [
  'human',
  ...ALL_CLUB_MASCOT_IDS,
] as const;

/**
 * Personality-matched starting bankrolls across all 10 canonical stop-motion animal rivals.
 * Every rival begins at `bankDebt = 0` so ledger conservation (`bankDebt === lifetimeBorrowed - lifetimeRepaid`)
 * holds strictly from Turn 0, while loose/reckless gamblers (Gus `$450`, Sunny `$850`) naturally pressure
 * The Club Bank window much earlier than deep-roll Velvet sharks (Cleo `$5,000`, Hector `$3,600`).
 */
export const RIVAL_STARTING_CASH_BY_MASCOT: Readonly<Record<MascotId, number>> = {
  barnaby: 450,    // Gus — Sloppy Gambler (thin roll, chronic Club Bank marker regular)
  clover: 850,     // Sunny — Friendly Golden Retriever
  mochi: 1200,     // Hank — Stubborn Kitchen Boss
  rocco: 1450,     // Rocco — Pullman Chaos Trickster
  chameleon: 1800, // Camille — Shifty Opportunist
  pip: 2000,       // Glimmer — Royal-Card & Brass-Token Hoarder
  aldous: 2600,    // Shelldon — Cautious Aquarium Iron Rock
  peacock: 3200,   // Beau — Flashy Velvet Showboat
  bramwell: 3600,  // Hector — Disciplined Conservatory Memory Grandmaster
  vesper: 5000,    // Cleo — High-Roller Velvet Club Boss
} as const;

/** Rivals whose pride makes carrying a Club Bank Marker a rare TV broadcast headline moment. */
const PRIDEFUL_HIGH_ROLLER_MASCOTS = new Set<MascotId>([
  'vesper',
  'bramwell',
  'aldous',
  'peacock',
]);

/** Base per-seat buy-in (`1×` Standard tier) across the 6-Stop Club Tour rooms. */
export const VENUE_BASE_BUY_IN_BY_WORLD: Readonly<Record<CanonicalWorldId, number>> = {
  park_bench: 25,
  kitchen_morning: 50,
  aquarium_slate: 100,
  conservatory_hearth: 250,
  pullman_express: 500,
  velvet_club: 1000,
} as const;

/** Clean Club Bank Credit Marker brick sizes (`$250`–`$2,500`) scaled to each venue's stakes tier. */
export const VENUE_MARKER_UNIT_BY_WORLD: Readonly<Record<CanonicalWorldId, number>> = {
  park_bench: 250,
  kitchen_morning: 250,
  aquarium_slate: 500,
  conservatory_hearth: 1000,
  pullman_express: 1500,
  velvet_club: 2500,
} as const;

/**
 * Standard comfortable credit line per room (`10×` marker unit / high-roller tab ceiling).
 * Above this tab, markers remain available (zero soft-locks!) but cap to exact shortfall backstops (`House Watch`).
 */
export const VENUE_CREDIT_CEILING_BY_WORLD: Readonly<Record<CanonicalWorldId, number>> = {
  park_bench: 2500,
  kitchen_morning: 2500,
  aquarium_slate: 5000,
  conservatory_hearth: 10000,
  pullman_express: 15000,
  velvet_club: 25000,
} as const;

export const STAKES_TIER_MULTIPLIER: Readonly<Record<CanonicalStakesTier, number>> = {
  quick: 0.5,
  standard: 1,
  grand: 2,
} as const;

/**
 * Authentic Private-Club economic model for ALL 8 games — turning family parlor classics
 * (`Go Fish`, `Old Maid`, `Classic War`, `Crazy Eights`), skilled parlor classics (`Gin Rummy`, `Hearts`),
 * and casino table games (`Texas Hold'em`, `Blackjack`) into one unified, rule-honest Career!
 */
export const GAME_CLUB_STAKES_PROFILES: Readonly<Record<GameId, GameClubStakesProfile>> = {
  go_fish: {
    gameId: 'go_fish',
    settlementModel: 'match_escrow_pot',
    purseTitle: 'Pond Purse',
    shortHudNoun: 'Purse',
    careerHook:
      'Every seated player posts the Table Buy-In into the Pond Purse; most Books (or Club pts) claims the pot (ties split evenly).',
  },
  classic_war: {
    gameId: 'classic_war',
    settlementModel: 'match_escrow_pot',
    purseTitle: 'Duel Purse',
    shortHudNoun: 'Duel Pot',
    careerHook:
      'Head-to-head Duel Purse where both seats stake equal chips; sweeping the deck (or winning Blitz 26 / Tactical War) takes both stakes.',
  },
  crazy_eights: {
    gameId: 'crazy_eights',
    settlementModel: 'match_escrow_pot',
    purseTitle: "Shedder's Purse",
    shortHudNoun: 'Purse',
    careerHook:
      "Every seat antes into the Shedder's Purse; first player to hit the match target sweeps the center chip pool.",
  },
  old_maid: {
    gameId: 'old_maid',
    settlementModel: 'survivor_forfeit_pot',
    purseTitle: 'Safe-Out Purse',
    shortHudNoun: 'Safe Pot',
    careerHook:
      '2P: Safe winner takes the duel pot. 3P/4P: Going SAFE never loses money—only the player stuck with the Old Maid forfeits their buy-in to the SAFE survivors (weighted by escape order)!',
  },
  gin_rummy: {
    gameId: 'gin_rummy',
    settlementModel: 'match_escrow_pot',
    purseTitle: 'Match Purse',
    shortHudNoun: 'Purse',
    careerHook:
      '1-on-1 Club Match Purse; reaching the Gin target first claims both stakes and triggers automatic Bank Tab pay-down.',
  },
  hearts: {
    gameId: 'hearts',
    settlementModel: 'match_escrow_pot',
    purseTitle: 'Moonshot Purse',
    shortHudNoun: 'Purse',
    careerHook:
      'All 4 seats ante into the Moonshot Purse; lowest penalty score at match end sweeps the 4-way pot (ties split cleanly).',
  },
  poker_holdem: {
    gameId: 'poker_holdem',
    settlementModel: 'table_stack_or_pot',
    purseTitle: 'Table Buy-In Stack',
    shortHudNoun: 'Buy-In',
    careerHook:
      'Cash games fund live chip stacks straight from Own Cash (with instant Club Bank Rebuy Markers if felted); Turbo sit-and-gos escrow a championship pot.',
  },
  blackjack: {
    gameId: 'blackjack',
    settlementModel: 'house_banked_shoe',
    purseTitle: 'Shoe Bankroll Floor',
    shortHudNoun: 'Shoe Min',
    careerHook:
      'House-banked against The Club Shoe: every seat wagers their Own Cash directly vs. the Dealer (3:2 Naturals, Doubles, Splits, Pushes)—multiple seats can win on the same hand!',
  },
} as const;

const CREDIT_STANDING_SPECS: Readonly<Record<ClubCreditStandingId, ClubCreditStandingSpec>> = {
  sovereign: {
    id: 'sovereign',
    badgeLabel: 'DEBT-FREE SOVEREIGN',
    shortTag: 'CLEAR',
    summary: 'Zero Club Bank debt with a proven record of clearing markers or deep liquid reserves.',
  },
  sterling: {
    id: 'sterling',
    badgeLabel: 'GOOD STANDING',
    shortTag: 'CLEAR',
    summary: 'Clean ledger with $0 owed to The Club Bank.',
  },
  on_the_tab: {
    id: 'on_the_tab',
    badgeLabel: 'ON THE TAB',
    shortTag: 'TAB',
    summary: 'Active Club Bank marker; 50% of net winnings automatically pay down principal.',
  },
  heavy_marker: {
    id: 'heavy_marker',
    badgeLabel: 'DEEP IN THE RED',
    shortTag: 'HEAVY TAB',
    summary: 'Bank tab exceeds liquid cash on hand — net career worth is currently negative.',
  },
  house_watch: {
    id: 'house_watch',
    badgeLabel: 'HOUSE CREDIT WATCH',
    shortTag: 'WATCH',
    summary: 'High-roller credit ceiling reached; emergency markers cap to exact table buy-ins until paid down.',
  },
} as const;

const VALID_ACTOR_SET = new Set<string>(ALL_CLUB_PARTICIPANT_IDS);

/** Exact `$0.50` half-dollar chip rounding (`$37.50` Natural 21 safe, zero IEEE-754 drift). */
export function roundChip(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round(amount * 2) / 2;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function isClubBankActorId(value: unknown): value is ClubBankActorId {
  return typeof value === 'string' && VALID_ACTOR_SET.has(value);
}

export function getParticipantDisplayName(actorId: ClubBankActorId): string {
  if (actorId === 'human') return 'You';
  return getMascotDef(actorId).name;
}

export function normalizeStakesTier(stakesTier?: StakesTierInput | string | null): CanonicalStakesTier {
  switch (stakesTier) {
    case 'quick':
    case 'low':
      return 'quick';
    case 'grand':
    case 'high':
      return 'grand';
    case 'standard':
    case 'mid':
    default:
      return 'standard';
  }
}

export function formatClubUsd(
  amount: number,
  options?: { signed?: boolean; compactK?: boolean },
): string {
  const safe = roundChip(amount);
  const abs = Math.abs(safe);
  const signPrefix =
    safe < 0 ? '-' : options?.signed && safe > 0 ? '+' : '';

  if (options?.compactK && abs >= 10_000) {
    const kVal = Math.round((abs / 1000) * 10) / 10;
    const kText = Number.isInteger(kVal) ? `${kVal}K` : `${kVal.toFixed(1)}K`;
    return `${signPrefix}$${kText}`;
  }

  const body = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${signPrefix}$${body}`;
}

export function resolveCreditStanding(
  ownCash: number,
  bankDebt: number,
  markersClearedCount = 0,
  worldId: WorldId = 'velvet_club',
): ClubCreditStandingSpec {
  const cleanCash = Math.max(0, roundChip(ownCash));
  const cleanDebt = Math.max(0, roundChip(bankDebt));
  const canonicalWorld = resolveWorldId(worldId);
  const ceiling = VENUE_CREDIT_CEILING_BY_WORLD[canonicalWorld] ?? 10_000;

  if (cleanDebt <= 0) {
    if (markersClearedCount >= 1 || cleanCash >= 2500) {
      return CREDIT_STANDING_SPECS.sovereign;
    }
    return CREDIT_STANDING_SPECS.sterling;
  }
  if (cleanDebt >= ceiling) {
    return CREDIT_STANDING_SPECS.house_watch;
  }
  if (cleanDebt > cleanCash) {
    return CREDIT_STANDING_SPECS.heavy_marker;
  }
  return CREDIT_STANDING_SPECS.on_the_tab;
}

function recomputeAccountDerived(
  account: ClubBankAccount,
  worldId: WorldId = 'velvet_club',
): ClubBankAccount {
  account.ownCash = Math.max(0, roundChip(account.ownCash));
  account.bankDebt = Math.max(0, roundChip(account.bankDebt));
  account.lifetimeBorrowed = Math.max(account.bankDebt, roundChip(account.lifetimeBorrowed));
  account.lifetimeRepaid = Math.max(0, roundChip(account.lifetimeRepaid));
  account.lifetimePrizeWinnings = Math.max(0, roundChip(account.lifetimePrizeWinnings));
  account.netCareerWorth = roundChip(account.ownCash - account.bankDebt);
  account.creditStanding = resolveCreditStanding(
    account.ownCash,
    account.bankDebt,
    account.markersClearedCount,
    worldId,
  ).id;
  return account;
}

function buildInitialAccount(
  actorId: ClubBankActorId,
  startingCash: number,
  startingDebt = 0,
): ClubBankAccount {
  const isHuman = actorId === 'human';
  const cleanCash = Math.max(0, roundChip(startingCash));
  const cleanDebt = Math.max(0, roundChip(startingDebt));
  const account: ClubBankAccount = {
    actorId,
    displayName: getParticipantDisplayName(actorId),
    isHuman,
    ...(isHuman ? {} : { mascotId: actorId }),
    ownCash: cleanCash,
    bankDebt: cleanDebt,
    lifetimeBorrowed: cleanDebt,
    lifetimeRepaid: 0,
    markersTakenCount: cleanDebt > 0 ? 1 : 0,
    markersClearedCount: 0,
    markersForcedOnOthersCount: 0,
    matchesEnteredCount: 0,
    matchesWonCount: 0,
    lifetimePrizeWinnings: 0,
    netCareerWorth: roundChip(cleanCash - cleanDebt),
    creditStanding: resolveCreditStanding(cleanCash, cleanDebt, 0).id,
    lastMarkerAmount: 0,
    lastRepaymentAmount: 0,
  };
  return recomputeAccountDerived(account);
}

export function createInitialClubBankLedger(options?: {
  humanStartingCash?: number;
  humanExistingDebt?: number;
}): ClubBankLedgerState {
  const humanCash =
    typeof options?.humanStartingCash === 'number' && Number.isFinite(options.humanStartingCash)
      ? Math.max(0, roundChip(options.humanStartingCash))
      : DEFAULT_HUMAN_STARTING_CASH;
  const humanDebt =
    typeof options?.humanExistingDebt === 'number' && Number.isFinite(options.humanExistingDebt)
      ? Math.max(0, roundChip(options.humanExistingDebt))
      : 0;

  const accounts = {} as Record<ClubBankActorId, ClubBankAccount>;
  accounts.human = buildInitialAccount('human', humanCash, humanDebt);
  for (const mascotId of ALL_CLUB_MASCOT_IDS) {
    accounts[mascotId] = buildInitialAccount(mascotId, RIVAL_STARTING_CASH_BY_MASCOT[mascotId], 0);
  }

  return {
    version: CLUB_BANK_LEDGER_VERSION,
    nextEventSeq: 1,
    accounts,
    transactions: [],
    humanNetByGame: createEmptyHumanNetByGame(),
    unlockedMilestones: [],
  };
}

export function cloneClubBankLedger(ledger: ClubBankLedgerState): ClubBankLedgerState {
  const accounts = {} as Record<ClubBankActorId, ClubBankAccount>;
  for (const actorId of ALL_CLUB_PARTICIPANT_IDS) {
    const src = ledger.accounts[actorId];
    accounts[actorId] = src
      ? recomputeAccountDerived({ ...src, displayName: getParticipantDisplayName(actorId) })
      : buildInitialAccount(
          actorId,
          actorId === 'human' ? DEFAULT_HUMAN_STARTING_CASH : RIVAL_STARTING_CASH_BY_MASCOT[actorId],
        );
  }
  const humanNetByGame = createEmptyHumanNetByGame();
  if (ledger.humanNetByGame && typeof ledger.humanNetByGame === 'object') {
    for (const gid of ALL_CLUB_GAME_IDS) {
      const v = ledger.humanNetByGame[gid];
      if (typeof v === 'number' && Number.isFinite(v)) {
        humanNetByGame[gid] = roundChip(v);
      }
    }
  }
  const unlockedMilestones = Array.isArray(ledger.unlockedMilestones)
    ? ledger.unlockedMilestones.filter((m): m is ClubBankMilestoneId => m in CLUB_BANK_MILESTONE_SPECS)
    : [];
  return {
    version: CLUB_BANK_LEDGER_VERSION,
    nextEventSeq: Math.max(1, Math.floor(ledger.nextEventSeq || 1)),
    accounts,
    transactions: Array.isArray(ledger.transactions)
      ? ledger.transactions.slice(-MAX_CLUB_BANK_TRANSACTION_LOG).map((t) => ({ ...t }))
      : [],
    humanNetByGame,
    unlockedMilestones: Array.from(new Set(unlockedMilestones)),
  };
}

function nonNegInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : fallback;
}

function nonNegChip(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, roundChip(val)) : fallback;
}

/**
 * Bulletproof save-hydration & migration guard for `saveStore.ts` in Chunk 2.
 * Never drops existing player `clubBankroll`, repairs missing mascot accounts, and enforces all invariants.
 */
export function normalizeClubBankLedger(
  raw: unknown,
  fallbackHumanCash: number = DEFAULT_HUMAN_STARTING_CASH,
): ClubBankLedgerState {
  const base = createInitialClubBankLedger({ humanStartingCash: fallbackHumanCash });
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const rec = raw as Record<string, unknown>;
  const rawAccounts =
    rec.accounts && typeof rec.accounts === 'object'
      ? (rec.accounts as Record<string, unknown>)
      : {};

  for (const actorId of ALL_CLUB_PARTICIPANT_IDS) {
    const defaultStart =
      actorId === 'human'
        ? Math.max(0, roundChip(fallbackHumanCash))
        : RIVAL_STARTING_CASH_BY_MASCOT[actorId];
    const candidate = rawAccounts[actorId];
    if (!candidate || typeof candidate !== 'object') {
      base.accounts[actorId] = buildInitialAccount(actorId, defaultStart);
      continue;
    }
    const c = candidate as Record<string, unknown>;
    const ownCash = nonNegChip(c.ownCash, defaultStart);
    const bankDebt = nonNegChip(c.bankDebt, 0);
    const lifetimeRepaid = nonNegChip(c.lifetimeRepaid, 0);
    const minConsistentBorrowed = roundChip(bankDebt + lifetimeRepaid);
    const lifetimeBorrowed = Math.max(
      minConsistentBorrowed,
      nonNegChip(c.lifetimeBorrowed, minConsistentBorrowed),
    );
    const markersTakenCount = Math.max(
      bankDebt > 0 ? 1 : 0,
      nonNegInt(c.markersTakenCount, bankDebt > 0 ? 1 : 0),
    );
    const hydrated: ClubBankAccount = {
      actorId,
      displayName: getParticipantDisplayName(actorId),
      isHuman: actorId === 'human',
      ...(actorId === 'human' ? {} : { mascotId: actorId }),
      ownCash,
      bankDebt,
      lifetimeBorrowed,
      lifetimeRepaid,
      markersTakenCount,
      markersClearedCount: nonNegInt(c.markersClearedCount, 0),
      markersForcedOnOthersCount: nonNegInt(c.markersForcedOnOthersCount, 0),
      matchesEnteredCount: nonNegInt(c.matchesEnteredCount, 0),
      matchesWonCount: nonNegInt(c.matchesWonCount, 0),
      lifetimePrizeWinnings: nonNegChip(c.lifetimePrizeWinnings, 0),
      netCareerWorth: roundChip(ownCash - bankDebt),
      creditStanding: 'sterling',
      lastMarkerAmount:
        typeof c.lastMarkerAmount === 'number' && c.lastMarkerAmount > 0
          ? roundChip(c.lastMarkerAmount)
          : 0,
      lastRepaymentAmount:
        typeof c.lastRepaymentAmount === 'number' && c.lastRepaymentAmount > 0
          ? roundChip(c.lastRepaymentAmount)
          : 0,
    };
    base.accounts[actorId] = recomputeAccountDerived(hydrated);
  }

  const validTransactions: ClubBankTransactionEvent[] = [];
  if (Array.isArray(rec.transactions)) {
    for (const item of rec.transactions.slice(-MAX_CLUB_BANK_TRANSACTION_LOG)) {
      if (!item || typeof item !== 'object') continue;
      const t = item as Record<string, unknown>;
      if (!isClubBankActorId(t.actorId) || typeof t.kind !== 'string') continue;
      validTransactions.push({
        id: typeof t.id === 'string' ? t.id : `tx_${validTransactions.length + 1}`,
        seq: nonNegInt(t.seq, validTransactions.length + 1),
        kind: t.kind as ClubBankTransactionKind,
        actorId: t.actorId,
        actorName: getParticipantDisplayName(t.actorId),
        amount: nonNegChip(t.amount, 0),
        cashAfter: nonNegChip(t.cashAfter, 0),
        debtAfter: nonNegChip(t.debtAfter, 0),
        netWorthAfter: roundChip(typeof t.netWorthAfter === 'number' ? t.netWorthAfter : 0),
        ...(typeof t.gameId === 'string' ? { gameId: t.gameId as GameId } : {}),
        ...(typeof t.worldId === 'string' ? { worldId: resolveWorldId(t.worldId as WorldId) } : {}),
        headline: typeof t.headline === 'string' ? t.headline : '',
        broadcastTicker: typeof t.broadcastTicker === 'string' ? t.broadcastTicker : '',
        timestampIso:
          typeof t.timestampIso === 'string' ? t.timestampIso : new Date(0).toISOString(),
      });
    }
  }
  base.transactions = validTransactions;
  const maxSeq = validTransactions.reduce((m, t) => Math.max(m, t.seq), 0);
  base.nextEventSeq = Math.max(maxSeq + 1, nonNegInt(rec.nextEventSeq, maxSeq + 1) || 1);

  if (rec.humanNetByGame && typeof rec.humanNetByGame === 'object') {
    const rawByGame = rec.humanNetByGame as Record<string, unknown>;
    for (const gid of ALL_CLUB_GAME_IDS) {
      if (typeof rawByGame[gid] === 'number' && Number.isFinite(rawByGame[gid] as number)) {
        base.humanNetByGame[gid] = roundChip(rawByGame[gid] as number);
      }
    }
  }
  if (Array.isArray(rec.unlockedMilestones)) {
    base.unlockedMilestones = Array.from(
      new Set(
        rec.unlockedMilestones.filter(
          (m): m is ClubBankMilestoneId => typeof m === 'string' && m in CLUB_BANK_MILESTONE_SPECS,
        ),
      ),
    );
  }
  refreshUnlockedBankMilestones(base);
  return base;
}

/** Keeps `human.ownCash` 1:1 synchronized when Daily House Reload or external Career bankroll sync runs. */
export function syncHumanCashWithCareerBankroll(
  ledger: ClubBankLedgerState,
  externalClubBankroll: number,
  worldId: WorldId = 'velvet_club',
): ClubBankLedgerState {
  return setParticipantCash(ledger, 'human', externalClubBankroll, worldId);
}

/** Safely sets any participant's liquid `ownCash` (`>= 0`) while keeping `netCareerWorth` & `creditStanding` synchronized. */
export function setParticipantCash(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  cashAmount: number,
  worldId: WorldId = 'velvet_club',
): ClubBankLedgerState {
  const next = cloneClubBankLedger(ledger);
  const acc = next.accounts[actorId];
  acc.ownCash = Math.max(0, roundChip(cashAmount));
  recomputeAccountDerived(acc, worldId);
  return next;
}

export function getParticipantAccount(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
): ClubBankAccount {
  const found = ledger.accounts[actorId];
  if (found) return { ...found };
  return buildInitialAccount(
    actorId,
    actorId === 'human' ? DEFAULT_HUMAN_STARTING_CASH : RIVAL_STARTING_CASH_BY_MASCOT[actorId],
  );
}

function appendTransaction(
  ledger: ClubBankLedgerState,
  entry: Omit<ClubBankTransactionEvent, 'id' | 'seq'>,
): ClubBankTransactionEvent {
  const seq = ledger.nextEventSeq++;
  const full: ClubBankTransactionEvent = {
    ...entry,
    id: `cb_${seq}`,
    seq,
  };
  ledger.transactions.push(full);
  if (ledger.transactions.length > MAX_CLUB_BANK_TRANSACTION_LOG) {
    ledger.transactions.splice(0, ledger.transactions.length - MAX_CLUB_BANK_TRANSACTION_LOG);
  }
  return full;
}

export function resolveVenueMarkerDenomination(worldId: WorldId = 'park_bench'): number {
  const canonical = resolveWorldId(worldId);
  return VENUE_MARKER_UNIT_BY_WORLD[canonical] ?? 250;
}

function buildMarkerCharacterBeat(
  actorId: ClubBankActorId,
  loanText: string,
  debtAfterText: string,
): string {
  if (actorId === 'human') {
    return `You signed a ${loanText} Club Bank marker (Total Tab ${debtAfterText}).`;
  }
  const name = getParticipantDisplayName(actorId);
  switch (actorId) {
    case 'barnaby':
      return `${name} brushed off donut crumbs and signed another ${loanText} Club Bank marker (Owes ${debtAfterText}).`;
    case 'vesper':
      return `RARE SIGHT: ${name} quietly slid a ${loanText} marker across the velvet cage (Owes ${debtAfterText}).`;
    case 'bramwell':
      return `${name} logged a ${loanText} Club Bank advance in his memory ledger (Owes ${debtAfterText}).`;
    case 'mochi':
      return `${name} grumbled at the cashier cage and stamped a ${loanText} marker (Owes ${debtAfterText}).`;
    case 'rocco':
      return `${name} grinned and snatched a fresh ${loanText} marker stack from the cage (Owes ${debtAfterText}).`;
    case 'peacock':
      return `${name} fanned his feathers and charged a ${loanText} VIP marker to his tab (Owes ${debtAfterText}).`;
    case 'aldous':
      return `${name} reluctantly drew a conservative ${loanText} reserve marker (Owes ${debtAfterText}).`;
    case 'pip':
      return `${name} hated borrowing shiny chips — ${loanText} marker drawn (Owes ${debtAfterText}).`;
    case 'clover':
      return `${name} wagged apologetically at the cage for a ${loanText} Club Bank boost (Owes ${debtAfterText}).`;
    case 'chameleon':
      return `${name} quietly blended by the cage window for a ${loanText} marker (Owes ${debtAfterText}).`;
  }
}

export interface IssueBankMarkerOptions {
  /** Minimum cash the seat MUST hold after the marker (`>= 0`). If `0` and `ownCash === 0`, still draws 1 venue marker brick. */
  requiredCash: number;
  worldId?: WorldId;
  gameId?: GameId;
  reason?: ClubBankMarkerReason;
  /** When true (default), ensures at least 1 clean venue marker brick (`$250..$2,500`) unless capped by `House Watch`. */
  roundToVenueUnit?: boolean;
  /** Optional winning opponent who busted this seat and forced the trip to The Club Bank cage. */
  forcedByActorId?: ClubBankActorId;
  timestampIso?: string;
}

export interface IssueBankMarkerResult {
  ledger: ClubBankLedgerState;
  receipt: ClubBankMarkerReceipt;
}

/**
 * Automatically issues a zero-interest Club Bank Credit Marker whenever `You` or any AI Rival
 * lacks the required cash for a buy-in (`ownCash < requiredCash`) or busts out (`ownCash <= 0`).
 */
export function issueAutomaticBankMarker(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  options: IssueBankMarkerOptions,
): IssueBankMarkerResult {
  const next = cloneClubBankLedger(ledger);
  const account = next.accounts[actorId];
  const canonicalWorld = resolveWorldId(options.worldId ?? 'park_bench');
  const unit = resolveVenueMarkerDenomination(canonicalWorld);
  const ceiling = VENUE_CREDIT_CEILING_BY_WORLD[canonicalWorld] ?? 10_000;
  const required = Math.max(0, roundChip(options.requiredCash));
  const reason = options.reason ?? 'match_buy_in_shortfall';
  const nowIso = options.timestampIso ?? new Date().toISOString();

  const needsBustedReload = account.ownCash <= 0 && (required > 0 || reason === 'busted_rebuy');
  const shortfall = roundChip(Math.max(0, required - account.ownCash));

  if (shortfall <= 0 && !needsBustedReload) {
    return {
      ledger: next,
      receipt: {
        actorId,
        actorName: account.displayName,
        markerIssued: false,
        loanAmount: 0,
        cashBefore: account.ownCash,
        cashAfter: account.ownCash,
        debtBefore: account.bankDebt,
        debtAfter: account.bankDebt,
        creditLimitCapped: false,
        reason,
        headline: `${account.displayName} is funded (${formatClubUsd(account.ownCash)} cash).`,
        broadcastTicker: '',
        characterBeat: '',
      },
    };
  }

  const overCreditCeiling = account.bankDebt >= ceiling;
  const roundToUnit = options.roundToVenueUnit !== false && !overCreditCeiling;
  let loanAmount: number;
  let creditLimitCapped = false;

  if (overCreditCeiling) {
    // House Credit Watch: never soft-lock play, but cap emergency marker cleanly to exact `$5`-rounded shortfall!
    const exactNeed = shortfall > 0 ? shortfall : Math.min(unit, VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] * 2);
    loanAmount = Math.max(5, Math.ceil(exactNeed / 5) * 5);
    creditLimitCapped = true;
  } else if (roundToUnit) {
    const baseNeed = shortfall > 0 ? shortfall : unit;
    loanAmount = Math.max(unit, Math.ceil(baseNeed / unit) * unit);
  } else {
    const baseNeed = shortfall > 0 ? shortfall : unit;
    loanAmount = Math.max(5, Math.ceil(baseNeed / 5) * 5);
  }

  loanAmount = roundChip(loanAmount);
  const cashBefore = account.ownCash;
  const debtBefore = account.bankDebt;

  account.ownCash = roundChip(account.ownCash + loanAmount);
  account.bankDebt = roundChip(account.bankDebt + loanAmount);
  account.lifetimeBorrowed = roundChip(account.lifetimeBorrowed + loanAmount);
  account.markersTakenCount += 1;
  account.lastMarkerAmount = loanAmount;
  recomputeAccountDerived(account, canonicalWorld);

  if (options.forcedByActorId && options.forcedByActorId !== actorId) {
    const enforcer = next.accounts[options.forcedByActorId];
    if (enforcer) {
      enforcer.markersForcedOnOthersCount += 1;
      if (
        options.forcedByActorId === 'human' &&
        account.mascotId &&
        PRIDEFUL_HIGH_ROLLER_MASCOTS.has(account.mascotId)
      ) {
        unlockMilestoneIfMissing(next, 'shark_breaker');
      }
    }
  }
  refreshUnlockedBankMilestones(next);

  const loanText = formatClubUsd(loanAmount);
  const debtAfterText = formatClubUsd(account.bankDebt);
  const headline = account.isHuman
    ? `You drew a ${loanText} Club Bank advance (Owes ${debtAfterText})`
    : `${account.displayName} took a ${loanText} marker from The Club Bank (Owes ${debtAfterText})`;
  const broadcastTicker = creditLimitCapped
    ? `HOUSE WATCH · ${account.displayName} drew an exact ${loanText} buy-in backstop (Tab ${debtAfterText})`
    : `CLUB BANK · ${headline}`;
  const characterBeat = buildMarkerCharacterBeat(actorId, loanText, debtAfterText);

  appendTransaction(next, {
    kind: 'marker_issued',
    actorId,
    actorName: account.displayName,
    amount: loanAmount,
    cashAfter: account.ownCash,
    debtAfter: account.bankDebt,
    netWorthAfter: account.netCareerWorth,
    ...(options.gameId ? { gameId: options.gameId } : {}),
    worldId: canonicalWorld,
    headline,
    broadcastTicker,
    timestampIso: nowIso,
  });

  return {
    ledger: next,
    receipt: {
      actorId,
      actorName: account.displayName,
      markerIssued: true,
      loanAmount,
      cashBefore,
      cashAfter: account.ownCash,
      debtBefore,
      debtAfter: account.bankDebt,
      creditLimitCapped,
      reason,
      headline,
      broadcastTicker,
      characterBeat,
    },
  };
}

function computeCleanRepaymentRounding(
  rawDesiredSweep: number,
  bankDebt: number,
  availableCash: number,
): number {
  const maxPossible = roundChip(Math.min(bankDebt, availableCash));
  if (maxPossible <= 0 || rawDesiredSweep <= 0) return 0;
  if (rawDesiredSweep >= bankDebt && availableCash >= bankDebt) {
    return roundChip(bankDebt);
  }
  // Keep whole-dollar ledgers crisp ($1 integer chips) unless fractional $0.50 chips are involved or < $1 remains.
  const hasHalfDollar = !Number.isInteger(bankDebt) || !Number.isInteger(availableCash);
  const rounded =
    !hasHalfDollar && rawDesiredSweep >= 1
      ? Math.round(rawDesiredSweep)
      : roundChip(rawDesiredSweep);
  return roundChip(Math.max(0, Math.min(maxPossible, rounded)));
}

export interface SweepWinningsOptions {
  worldId?: WorldId;
  gameId?: GameId;
  /** Sweep rate on positive `netGain` (defaults to `CLUB_BANK_AUTO_SWEEP_RATE = 0.5`). */
  sweepRate?: number;
  /**
   * When true, even if `netGain <= 0` (or after the `50%` profit sweep), also sweeps `25%` of excess cash
   * sitting above a comfortable `4×` venue base buy-in reserve so flush accounts naturally retire old tabs.
   */
  sweepSurplusAboveReserve?: boolean;
  /** Minimum playable cash reserve to protect during automatic sweeps (`0` by default on pure profit sweeps). */
  protectCashFloor?: number;
  timestampIso?: string;
}

export interface SweepWinningsResult {
  ledger: ClubBankLedgerState;
  receipt: ClubBankRepaymentReceipt | null;
}

/**
 * Automatically sweeps `50%` of positive net winnings (`netGain > 0`) back to The Club Bank
 * whenever any participant (`human` or AI rival) carries `bankDebt > 0`.
 */
export function sweepWinningsToClubBank(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  netGain: number,
  options?: SweepWinningsOptions,
): SweepWinningsResult {
  const next = cloneClubBankLedger(ledger);
  const account = next.accounts[actorId];
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'park_bench');
  const nowIso = options?.timestampIso ?? new Date().toISOString();

  if (account.bankDebt <= 0 || account.ownCash <= 0) {
    return { ledger: next, receipt: null };
  }

  const protectFloor = Math.max(0, roundChip(options?.protectCashFloor ?? 0));
  const spendableCash = Math.max(0, roundChip(account.ownCash - protectFloor));
  if (spendableCash <= 0) {
    return { ledger: next, receipt: null };
  }

  const sweepRate =
    typeof options?.sweepRate === 'number' && Number.isFinite(options.sweepRate)
      ? Math.max(0, Math.min(1, options.sweepRate))
      : CLUB_BANK_AUTO_SWEEP_RATE;

  const cleanGain = Number.isFinite(netGain) ? roundChip(netGain) : 0;
  let desiredSweep = cleanGain > 0 ? cleanGain * sweepRate : 0;
  let mode: 'auto_win_sweep' | 'auto_reserve_sweep' = 'auto_win_sweep';

  if (options?.sweepSurplusAboveReserve) {
    const comfortableReserve =
      (VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] ?? 100) * CLUB_BANK_SURPLUS_RESERVE_MULTIPLIER;
    const cashAfterWinSweepEst = account.ownCash - Math.min(account.bankDebt, desiredSweep);
    if (cashAfterWinSweepEst > comfortableReserve) {
      const surplus = (cashAfterWinSweepEst - comfortableReserve) * 0.25;
      if (desiredSweep <= 0 && surplus > 0) {
        mode = 'auto_reserve_sweep';
      }
      desiredSweep += surplus;
    }
  }

  const repaidAmount = computeCleanRepaymentRounding(desiredSweep, account.bankDebt, spendableCash);
  if (repaidAmount <= 0) {
    return { ledger: next, receipt: null };
  }

  const cashBefore = account.ownCash;
  const debtBefore = account.bankDebt;
  account.ownCash = roundChip(account.ownCash - repaidAmount);
  account.bankDebt = roundChip(account.bankDebt - repaidAmount);
  account.lifetimeRepaid = roundChip(account.lifetimeRepaid + repaidAmount);
  account.lastRepaymentAmount = repaidAmount;
  const clearedFullTab = debtBefore > 0 && account.bankDebt === 0;
  if (clearedFullTab) {
    account.markersClearedCount += 1;
  }
  recomputeAccountDerived(account, canonicalWorld);
  refreshUnlockedBankMilestones(next);

  const repaidText = formatClubUsd(repaidAmount);
  const debtLeftText = formatClubUsd(account.bankDebt);
  const headline = clearedFullTab
    ? account.isHuman
      ? `You paid off your final ${repaidText} Club Bank marker — DEBT-FREE!`
      : `${account.displayName} paid off their final ${repaidText} Club Bank marker!`
    : account.isHuman
      ? `You repaid ${repaidText} to The Club Bank (${debtLeftText} owed)`
      : `${account.displayName} repaid ${repaidText} to The Club Bank (${debtLeftText} owed)`;
  const broadcastTicker = clearedFullTab
    ? `TAB CLEARED · ${headline}`
    : `BANK SWEEP · ${headline}`;

  appendTransaction(next, {
    kind: 'auto_repayment',
    actorId,
    actorName: account.displayName,
    amount: repaidAmount,
    cashAfter: account.ownCash,
    debtAfter: account.bankDebt,
    netWorthAfter: account.netCareerWorth,
    ...(options?.gameId ? { gameId: options.gameId } : {}),
    worldId: canonicalWorld,
    headline,
    broadcastTicker,
    timestampIso: nowIso,
  });

  return {
    ledger: next,
    receipt: {
      actorId,
      actorName: account.displayName,
      repaidAmount,
      cashBefore,
      cashAfter: account.ownCash,
      debtBefore,
      debtAfter: account.bankDebt,
      clearedFullTab,
      mode,
      headline,
      broadcastTicker,
    },
  };
}

export interface ManualRepayOptions {
  worldId?: WorldId;
  /** Optional minimum cash to keep in pocket (defaults to `0` so player can voluntarily clear every dollar they hold). */
  minRemainingCash?: number;
  timestampIso?: string;
}

export interface ManualRepayResult {
  ledger: ClubBankLedgerState;
  receipt: ClubBankRepaymentReceipt | null;
}

/**
 * Allows `You` (or any participant) with extra cash to manually pay down their Club Bank tab anytime.
 * Safely clamps `amount` against `bankDebt` and `ownCash - minRemainingCash`, rejecting `<= 0` or `NaN`.
 */
export function repayClubBankManual(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  amount: number,
  options?: ManualRepayOptions,
): ManualRepayResult {
  const next = cloneClubBankLedger(ledger);
  const account = next.accounts[actorId];
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'park_bench');
  const nowIso = options?.timestampIso ?? new Date().toISOString();

  if (!Number.isFinite(amount) || amount <= 0 || account.bankDebt <= 0 || account.ownCash <= 0) {
    return { ledger: next, receipt: null };
  }

  const floor = Math.max(0, roundChip(options?.minRemainingCash ?? 0));
  const available = Math.max(0, roundChip(account.ownCash - floor));
  const repaidAmount = roundChip(Math.min(account.bankDebt, available, roundChip(amount)));
  if (repaidAmount <= 0) {
    return { ledger: next, receipt: null };
  }

  const cashBefore = account.ownCash;
  const debtBefore = account.bankDebt;
  account.ownCash = roundChip(account.ownCash - repaidAmount);
  account.bankDebt = roundChip(account.bankDebt - repaidAmount);
  account.lifetimeRepaid = roundChip(account.lifetimeRepaid + repaidAmount);
  account.lastRepaymentAmount = repaidAmount;
  const clearedFullTab = debtBefore > 0 && account.bankDebt === 0;
  if (clearedFullTab) {
    account.markersClearedCount += 1;
  }
  recomputeAccountDerived(account, canonicalWorld);
  refreshUnlockedBankMilestones(next);

  const repaidText = formatClubUsd(repaidAmount);
  const debtLeftText = formatClubUsd(account.bankDebt);
  const headline = clearedFullTab
    ? account.isHuman
      ? `You cleared your full ${repaidText} Club Bank tab!`
      : `${account.displayName} cleared their ${repaidText} Club Bank tab!`
    : account.isHuman
      ? `You paid down ${repaidText} on your Club Bank tab (${debtLeftText} left)`
      : `${account.displayName} paid down ${repaidText} (${debtLeftText} left)`;
  const broadcastTicker = clearedFullTab
    ? `DEBT-FREE · ${headline}`
    : `CLUB CAGE · ${headline}`;

  appendTransaction(next, {
    kind: 'manual_repayment',
    actorId,
    actorName: account.displayName,
    amount: repaidAmount,
    cashAfter: account.ownCash,
    debtAfter: account.bankDebt,
    netWorthAfter: account.netCareerWorth,
    worldId: canonicalWorld,
    headline,
    broadcastTicker,
    timestampIso: nowIso,
  });

  return {
    ledger: next,
    receipt: {
      actorId,
      actorName: account.displayName,
      repaidAmount,
      cashBefore,
      cashAfter: account.ownCash,
      debtBefore,
      debtAfter: account.bankDebt,
      clearedFullTab,
      mode: 'manual',
      headline,
      broadcastTicker,
    },
  };
}

/** Pre-computes 1-tap manual repayment buttons (`25%`, `50%`, `Clear Tab / Max`) for `The Club` Vault UI. */
export function getManualRepaymentPresets(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId = 'human',
  worldId: WorldId = 'park_bench',
): ManualRepaymentPreset[] {
  const acc = getParticipantAccount(ledger, actorId);
  if (acc.bankDebt <= 0 || acc.ownCash <= 0) return [];

  const reserveSuggestion = VENUE_BASE_BUY_IN_BY_WORLD[resolveWorldId(worldId)] ?? 25;
  // Keep at least 1 base Park/room buy-in for 25%/50% partial taps when possible; allow full cash on Clear/Max!
  const safePartialMax =
    acc.ownCash > reserveSuggestion ? roundChip(acc.ownCash - reserveSuggestion) : acc.ownCash;
  const fullMax = roundChip(Math.min(acc.bankDebt, acc.ownCash));
  if (fullMax <= 0) return [];

  const presets: ManualRepaymentPreset[] = [];
  const seenAmounts = new Set<number>();

  const quarter = computeCleanRepaymentRounding(acc.bankDebt * 0.25, acc.bankDebt, safePartialMax);
  if (quarter >= 5 && quarter < fullMax) {
    seenAmounts.add(quarter);
    presets.push({
      id: 'pay_25',
      label: `Pay ${formatClubUsd(quarter)}`,
      amount: quarter,
      clearsFullTab: quarter >= acc.bankDebt,
      cashRemainingAfter: roundChip(acc.ownCash - quarter),
    });
  }

  const half = computeCleanRepaymentRounding(acc.bankDebt * 0.5, acc.bankDebt, safePartialMax);
  if (half >= 5 && half < fullMax && !seenAmounts.has(half)) {
    seenAmounts.add(half);
    presets.push({
      id: 'pay_50',
      label: `Pay ${formatClubUsd(half)}`,
      amount: half,
      clearsFullTab: half >= acc.bankDebt,
      cashRemainingAfter: roundChip(acc.ownCash - half),
    });
  }

  const clearsAll = fullMax >= acc.bankDebt;
  presets.push({
    id: 'clear_max',
    label: clearsAll ? `Clear Tab (${formatClubUsd(fullMax)})` : `Pay Max (${formatClubUsd(fullMax)})`,
    amount: fullMax,
    clearsFullTab: clearsAll,
    cashRemainingAfter: roundChip(acc.ownCash - fullMax),
  });

  return presets;
}

/**
 * Resolves the universal per-seat chip buy-in across ALL 8 games, ALL 6 venues, and ALL 3 stakes tiers:
 * - Standard (`1×`): `$25` Park · `$50` Kitchen · `$100` Aquarium · `$250` Conservatory · `$500` Pullman · `$1,000` Velvet
 * - Quick (`0.5×`):  `$15` Park (rounded to clean `$5` clay chip) · `$25` Kitchen · `$50` Aquarium · `$125` Conservatory · `$250` Pullman · `$500` Velvet
 * - Grand (`2×`):    `$50` Park · `$100` Kitchen · `$200` Aquarium · `$500` Conservatory · `$1,000` Pullman · `$2,000` Velvet
 */
export function resolveUniversalTableBuyIn(
  _gameId: GameId,
  worldId: WorldId,
  stakesTier: StakesTierInput = 'standard',
): number {
  const canonicalWorld = resolveWorldId(worldId);
  const tier = normalizeStakesTier(stakesTier);
  const base = VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] ?? 25;
  const raw = base * STAKES_TIER_MULTIPLIER[tier];
  return Math.max(5, Math.round(raw / 5) * 5);
}

export function describeUniversalTableStakes(
  gameId: GameId,
  worldId: WorldId,
  stakesTier: StakesTierInput = 'standard',
  seatCount = 2,
): UniversalTableStakesSpec {
  const canonicalWorld = resolveWorldId(worldId);
  const tier = normalizeStakesTier(stakesTier);
  const buyInPerSeat = resolveUniversalTableBuyIn(gameId, canonicalWorld, tier);
  const profile = GAME_CLUB_STAKES_PROFILES[gameId];
  const gameDef = getGameDef(gameId);
  const worldDef = getWorldDef(canonicalWorld);
  const clampedSeats = Math.max(1, Math.min(6, Math.floor(seatCount || 2)));
  const projectedPrizePool =
    profile.settlementModel === 'house_banked_shoe'
      ? buyInPerSeat
      : buyInPerSeat * clampedSeats;
  const suggestedMinBet = Math.max(5, Math.round(buyInPerSeat / 5 / 5) * 5);
  const suggestedSmallBlind = Math.max(1, Math.round(buyInPerSeat / 50));
  const suggestedBigBlind = suggestedSmallBlind * 2;
  const hudStakesBadge =
    profile.settlementModel === 'house_banked_shoe'
      ? `${formatClubUsd(suggestedMinBet)} Min · ${formatClubUsd(buyInPerSeat)} Shoe Floor`
      : profile.settlementModel === 'table_stack_or_pot'
        ? `${formatClubUsd(buyInPerSeat)} Buy-In · ${formatClubUsd(projectedPrizePool)} Table`
        : `${formatClubUsd(buyInPerSeat)} Ante · ${formatClubUsd(projectedPrizePool)} ${profile.shortHudNoun}`;

  return {
    gameId,
    gameTitle: gameDef.title,
    worldId: canonicalWorld,
    worldName: worldDef.name,
    stakesTier: tier,
    settlementModel: profile.settlementModel,
    purseTitle: profile.purseTitle,
    buyInPerSeat,
    seatCount: clampedSeats,
    projectedPrizePool,
    venueMarkerUnit: resolveVenueMarkerDenomination(canonicalWorld),
    suggestedMinBet,
    suggestedSmallBlind,
    suggestedBigBlind,
    hudStakesBadge,
    careerRuleSummary: profile.careerHook,
  };
}

function dedupeParticipants(participantIds: readonly ClubBankActorId[]): ClubBankActorId[] {
  const out: ClubBankActorId[] = [];
  const seen = new Set<ClubBankActorId>();
  for (const id of participantIds) {
    if (isClubBankActorId(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export interface EscrowMatchOptions {
  gameId?: GameId;
  worldId?: WorldId;
  stakesTier?: StakesTierInput;
  timestampIso?: string;
}

export interface EscrowMatchResult {
  ledger: ClubBankLedgerState;
  escrow: ClubMatchEscrowPot;
  markersIssued: ClubBankMarkerReceipt[];
  tickerLines: string[];
}

/**
 * Deducts `buyIn` from every seated participant (`['human', ...rivalMascotIds]`),
 * automatically issuing a venue-scaled Club Bank Marker to any broke rival or user first,
 * and forms the live Match Prize Pool (`buyIn × seatCount`).
 */
export function escrowMatchBuyIns(
  ledger: ClubBankLedgerState,
  participantIds: readonly ClubBankActorId[],
  buyIn: number,
  options?: EscrowMatchOptions,
): EscrowMatchResult {
  let working = cloneClubBankLedger(ledger);
  const seats = dedupeParticipants(participantIds);
  const gameId = options?.gameId ?? 'go_fish';
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'park_bench');
  const stakesTier = normalizeStakesTier(options?.stakesTier);
  const cleanBuyIn = Math.max(0, roundChip(buyIn));
  const nowIso = options?.timestampIso ?? new Date().toISOString();
  const profile = GAME_CLUB_STAKES_PROFILES[gameId];

  if (seats.length === 0) {
    throw new Error('escrowMatchBuyIns requires at least 1 valid ClubBankActorId.');
  }

  const markersIssued: ClubBankMarkerReceipt[] = [];
  const tickerLines: string[] = [];
  const contributions: Partial<Record<ClubBankActorId, number>> = {};

  for (const actorId of seats) {
    if (cleanBuyIn > 0 && working.accounts[actorId].ownCash < cleanBuyIn) {
      const markerRes = issueAutomaticBankMarker(working, actorId, {
        requiredCash: cleanBuyIn,
        worldId: canonicalWorld,
        gameId,
        reason: 'match_buy_in_shortfall',
        timestampIso: nowIso,
      });
      working = markerRes.ledger;
      if (markerRes.receipt.markerIssued) {
        markersIssued.push(markerRes.receipt);
        tickerLines.push(markerRes.receipt.broadcastTicker);
      }
    }

    const acc = working.accounts[actorId];
    acc.ownCash = roundChip(acc.ownCash - cleanBuyIn);
    acc.matchesEnteredCount += 1;
    recomputeAccountDerived(acc, canonicalWorld);
    contributions[actorId] = cleanBuyIn;

    if (cleanBuyIn > 0) {
      appendTransaction(working, {
        kind: 'match_buy_in_escrow',
        actorId,
        actorName: acc.displayName,
        amount: cleanBuyIn,
        cashAfter: acc.ownCash,
        debtAfter: acc.bankDebt,
        netWorthAfter: acc.netCareerWorth,
        gameId,
        worldId: canonicalWorld,
        headline: `${acc.displayName} posted ${formatClubUsd(cleanBuyIn)} into the ${profile.purseTitle}`,
        broadcastTicker: '',
        timestampIso: nowIso,
      });
    }
  }

  const totalPrizePool = roundChip(cleanBuyIn * seats.length);
  if (totalPrizePool > 0) {
    tickerLines.unshift(
      `${profile.purseTitle.toUpperCase()} · ${formatClubUsd(totalPrizePool)} staked (${seats.length} seats × ${formatClubUsd(cleanBuyIn)})`,
    );
  }

  const escrow: ClubMatchEscrowPot = {
    escrowId: `escrow_${working.nextEventSeq}_${gameId}`,
    gameId,
    worldId: canonicalWorld,
    stakesTier,
    settlementModel: profile.settlementModel,
    purseTitle: profile.purseTitle,
    buyInPerSeat: cleanBuyIn,
    participantIds: seats,
    contributions,
    totalPrizePool,
    markersIssued,
    settled: false,
    createdAtIso: nowIso,
  };

  return {
    ledger: working,
    escrow,
    markersIssued,
    tickerLines,
  };
}

/** Splits `totalAmount` across `recipientIds` in exact whole `$1` (or `$0.50`) chips with zero lost pennies! */
function splitChipPoolExact(
  totalAmount: number,
  recipientIds: readonly ClubBankActorId[],
  weights?: readonly number[],
): Map<ClubBankActorId, number> {
  const map = new Map<ClubBankActorId, number>();
  const cleanTotal = Math.max(0, roundChip(totalAmount));
  if (recipientIds.length === 0 || cleanTotal <= 0) {
    for (const id of recipientIds) map.set(id, 0);
    return map;
  }
  if (recipientIds.length === 1) {
    map.set(recipientIds[0], cleanTotal);
    return map;
  }

  // Work in integer `$0.50` half-dollar ticks (or whole `$1` ticks when totalAmount is integer) so sum is 100% exact!
  const useWholeDollars = Number.isInteger(cleanTotal);
  const unitScale = useWholeDollars ? 1 : 2;
  const totalUnits = Math.round(cleanTotal * unitScale);
  const normWeights =
    weights && weights.length === recipientIds.length && weights.some((w) => w > 0)
      ? weights.map((w) => Math.max(0, w))
      : recipientIds.map(() => 1);
  const weightSum = normWeights.reduce((s, w) => s + w, 0);

  let allocatedUnits = 0;
  const rawShares = normWeights.map((w) => (totalUnits * w) / weightSum);
  const floorUnits = rawShares.map((s) => {
    const f = Math.floor(s);
    allocatedUnits += f;
    return f;
  });

  // Distribute remaining odd units by largest fractional remainder (ties broken by earlier seat/finish order).
  let remainder = totalUnits - allocatedUnits;
  const indicesByFraction = recipientIds
    .map((_, idx) => ({ idx, frac: rawShares[idx] - floorUnits[idx] }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));

  for (let i = 0; i < indicesByFraction.length && remainder > 0; i++) {
    floorUnits[indicesByFraction[i].idx] += 1;
    remainder -= 1;
  }

  for (let i = 0; i < recipientIds.length; i++) {
    map.set(recipientIds[i], roundChip(floorUnits[i] / unitScale));
  }
  return map;
}

/**
 * Settles a universal 8-game Match Prize Pool:
 * - Standard 1-winner or N-way tie: distributes `100%` of `totalPrizePool` across `winnerIds` (`sum === totalPrizePool`).
 * - 3P/4P Old Maid (`safeOrderIds` provided): every `SAFE` survivor recovers their full `buyIn` PLUS a ranked share
 *   (`50% / 50%` in 3P; `50% / 30% / 20%` in 4P) of the stuck Old Maid holder's forfeited stake!
 * - Automatically sweeps `50%` of every winner's positive net profit (`grossPayout + houseBonus - buyIn`) back toward `bankDebt`.
 */
export function settleMatchPrizePool(
  ledger: ClubBankLedgerState,
  escrowOrPool: ClubMatchEscrowPot | number,
  winnerIds: readonly ClubBankActorId[],
  options?: SettleMatchPrizePoolOptions,
): SettleMatchPrizePoolResult {
  const isEscrowObj = typeof escrowOrPool === 'object' && escrowOrPool !== null;
  if (isEscrowObj && escrowOrPool.settled) {
    throw new Error(`Match escrow ${escrowOrPool.escrowId} has already been settled.`);
  }

  let working = cloneClubBankLedger(ledger);
  const gameId = options?.gameId ?? (isEscrowObj ? escrowOrPool.gameId : 'go_fish');
  const canonicalWorld = resolveWorldId(
    options?.worldId ?? (isEscrowObj ? escrowOrPool.worldId : 'park_bench'),
  );
  const profile = GAME_CLUB_STAKES_PROFILES[gameId];
  const nowIso = options?.timestampIso ?? new Date().toISOString();

  const totalPrizePool = Math.max(
    0,
    roundChip(isEscrowObj ? escrowOrPool.totalPrizePool : escrowOrPool),
  );
  const cleanWinners = dedupeParticipants(winnerIds);
  const cleanSafeOrder = options?.safeOrderIds ? dedupeParticipants(options.safeOrderIds) : [];
  const allParticipants = dedupeParticipants(
    isEscrowObj
      ? escrowOrPool.participantIds
      : options?.participantIds ?? [...cleanSafeOrder, ...cleanWinners],
  );
  const buyInPerSeat = Math.max(
    0,
    roundChip(
      options?.buyInPerSeat ??
        (isEscrowObj
          ? escrowOrPool.buyInPerSeat
          : allParticipants.length > 0
            ? totalPrizePool / allParticipants.length
            : 0),
    ),
  );

  if (cleanWinners.length === 0 && cleanSafeOrder.length === 0) {
    throw new Error('settleMatchPrizePool requires at least 1 winning or SAFE ClubBankActorId.');
  }

  const grossPayoutMap = new Map<ClubBankActorId, number>();
  const placementMap = new Map<ClubBankActorId, ParticipantPayoutSummary['placementTag']>();

  // Special 3P/4P Old Maid Survivor-Split Rule: SAFE players never lose money; stuck Old Maid forfeits stake!
  const useOldMaidSurvivorSplit =
    gameId === 'old_maid' &&
    allParticipants.length >= 3 &&
    cleanSafeOrder.length >= 2 &&
    cleanSafeOrder.length < allParticipants.length;

  if (useOldMaidSurvivorSplit) {
    let refundedTotal = 0;
    for (const safeId of cleanSafeOrder) {
      const contributed = isEscrowObj
        ? (escrowOrPool.contributions[safeId] ?? buyInPerSeat)
        : buyInPerSeat;
      const refund = Math.min(contributed, Math.max(0, roundChip(totalPrizePool - refundedTotal)));
      grossPayoutMap.set(safeId, refund);
      refundedTotal = roundChip(refundedTotal + refund);
    }
    const forfeitedPool = Math.max(0, roundChip(totalPrizePool - refundedTotal));
    // Ranked escape bonus weights: 1st Safe gets 50%, 2nd Safe 30%, 3rd Safe 20% (or 60% / 40% in 3P).
    const weights =
      cleanSafeOrder.length === 2
        ? [60, 40]
        : cleanSafeOrder.length === 3
          ? [50, 30, 20]
          : cleanSafeOrder.map((_, idx) => Math.max(1, cleanSafeOrder.length - idx));
    const bonusShares = splitChipPoolExact(forfeitedPool, cleanSafeOrder, weights);
    cleanSafeOrder.forEach((safeId, idx) => {
      grossPayoutMap.set(
        safeId,
        roundChip((grossPayoutMap.get(safeId) ?? 0) + (bonusShares.get(safeId) ?? 0)),
      );
      placementMap.set(safeId, idx === 0 ? 'winner' : 'safe_survivor');
    });
    for (const pid of allParticipants) {
      if (!grossPayoutMap.has(pid)) {
        grossPayoutMap.set(pid, 0);
        placementMap.set(pid, 'forfeit_loser');
      }
    }
  } else {
    const activeWinners = cleanWinners.length > 0 ? cleanWinners : cleanSafeOrder;
    const shares = splitChipPoolExact(totalPrizePool, activeWinners);
    const tag: ParticipantPayoutSummary['placementTag'] =
      activeWinners.length > 1 ? 'tied_winner' : 'winner';
    for (const wid of activeWinners) {
      grossPayoutMap.set(wid, shares.get(wid) ?? 0);
      placementMap.set(wid, tag);
    }
    for (const pid of allParticipants) {
      if (!grossPayoutMap.has(pid)) {
        grossPayoutMap.set(pid, 0);
        placementMap.set(pid, 'forfeit_loser');
      }
    }
  }

  if (isEscrowObj) {
    escrowOrPool.settled = true;
  }

  const payouts: ParticipantPayoutSummary[] = [];
  const repayments: ClubBankRepaymentReceipt[] = [];
  const tickerLines: string[] = [];
  let totalHouseBonusDistributed = 0;

  const orderedSeats = dedupeParticipants([
    ...allParticipants,
    ...Array.from(grossPayoutMap.keys()),
  ]);

  for (const actorId of orderedSeats) {
    const acc = working.accounts[actorId];
    const contributed = isEscrowObj
      ? roundChip(escrowOrPool.contributions[actorId] ?? buyInPerSeat)
      : allParticipants.includes(actorId)
        ? buyInPerSeat
        : 0;
    const grossPayout = roundChip(grossPayoutMap.get(actorId) ?? 0);
    const houseBonus = Math.max(0, roundChip(options?.houseBonusByActor?.[actorId] ?? 0));
    totalHouseBonusDistributed = roundChip(totalHouseBonusDistributed + houseBonus);

    const totalCredit = roundChip(grossPayout + houseBonus);
    const netProfitBeforeRepay = roundChip(totalCredit - contributed);

    if (totalCredit > 0) {
      acc.ownCash = roundChip(acc.ownCash + totalCredit);
      if (netProfitBeforeRepay > 0) {
        acc.matchesWonCount += 1;
        acc.lifetimePrizeWinnings = roundChip(acc.lifetimePrizeWinnings + netProfitBeforeRepay);
      }
      recomputeAccountDerived(acc, canonicalWorld);

      appendTransaction(working, {
        kind: 'match_pot_payout',
        actorId,
        actorName: acc.displayName,
        amount: totalCredit,
        cashAfter: acc.ownCash,
        debtAfter: acc.bankDebt,
        netWorthAfter: acc.netCareerWorth,
        gameId,
        worldId: canonicalWorld,
        headline: `${acc.displayName} collected ${formatClubUsd(totalCredit)} (${formatClubUsd(netProfitBeforeRepay, { signed: true })} net)`,
        broadcastTicker: '',
        timestampIso: nowIso,
      });
    }

    let repaidToBank = 0;
    let clearedFullTab = false;
    if (netProfitBeforeRepay > 0 && working.accounts[actorId].bankDebt > 0) {
      const sweepRes = sweepWinningsToClubBank(working, actorId, netProfitBeforeRepay, {
        worldId: canonicalWorld,
        gameId,
        sweepSurplusAboveReserve: options?.sweepSurplusAboveReserve,
        timestampIso: nowIso,
      });
      working = sweepRes.ledger;
      if (sweepRes.receipt) {
        repaidToBank = sweepRes.receipt.repaidAmount;
        clearedFullTab = sweepRes.receipt.clearedFullTab;
        repayments.push(sweepRes.receipt);
      }
    }

    const finalAcc = working.accounts[actorId];
    if (actorId === 'human' && netProfitBeforeRepay !== 0) {
      working.humanNetByGame[gameId] = roundChip(
        (working.humanNetByGame[gameId] ?? 0) + netProfitBeforeRepay,
      );
    }
    payouts.push({
      actorId,
      actorName: finalAcc.displayName,
      buyInContributed: contributed,
      grossPayout,
      houseBonusAdded: houseBonus,
      netProfitBeforeRepay,
      repaidToBank,
      netCashChangeAfterRepay: roundChip(totalCredit - contributed - repaidToBank),
      cashAfter: finalAcc.ownCash,
      debtAfter: finalAcc.bankDebt,
      netWorthAfter: finalAcc.netCareerWorth,
      clearedFullTab,
      placementTag: placementMap.get(actorId) ?? 'forfeit_loser',
    });
  }

  // Detect rivals knocked below the next buy-in threshold so Career tracks financial dominance!
  const nextBuyInFloor = Math.max(buyInPerSeat, VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] ?? 25);
  const brokeRivalsNeedingNextMarker: ClubBankActorId[] = [];
  const primaryWinnerId =
    payouts.find((p) => p.placementTag === 'winner' || p.placementTag === 'tied_winner')?.actorId ??
    orderedSeats[0];

  for (const p of payouts) {
    if (p.placementTag === 'forfeit_loser' && p.cashAfter < nextBuyInFloor) {
      brokeRivalsNeedingNextMarker.push(p.actorId);
      if (primaryWinnerId && primaryWinnerId !== p.actorId && p.cashAfter === 0) {
        working.accounts[primaryWinnerId].markersForcedOnOthersCount += 1;
        if (
          primaryWinnerId === 'human' &&
          p.actorId !== 'human' &&
          PRIDEFUL_HIGH_ROLLER_MASCOTS.has(p.actorId)
        ) {
          unlockMilestoneIfMissing(working, 'shark_breaker');
        }
      }
    }
  }

  // Personality-aware voluntary AI cage payoff when a winning AI rival is now flush with cash!
  working = settleFlushAiRivalTabs(working, canonicalWorld).ledger;
  refreshUnlockedBankMilestones(working);

  const positiveWinners = payouts.filter((p) => p.grossPayout > 0 || p.houseBonusAdded > 0);
  const featPrefix = options?.featId ? `${FEAT_HEADLINE_PREFIX[options.featId]} · ` : '';
  let headline: string;
  if (useOldMaidSurvivorSplit) {
    const stuckLoser = payouts.find((p) => p.placementTag === 'forfeit_loser');
    const firstSafe = payouts[0];
    headline = `${featPrefix}${firstSafe?.actorName ?? 'You'} led the Safe-Out split (${formatClubUsd(totalPrizePool)} pot) · ${stuckLoser?.actorName ?? 'Rival'} stuck with the Old Maid (-${formatClubUsd(buyInPerSeat)})`;
  } else if (positiveWinners.length > 1) {
    const names = positiveWinners.map((w) => w.actorName).join(' & ');
    headline = `${featPrefix}${names} split the ${formatClubUsd(totalPrizePool)} ${profile.purseTitle}`;
  } else {
    const champ = positiveWinners[0];
    const bonusSuffix =
      champ && champ.houseBonusAdded > 0
        ? ` + ${formatClubUsd(champ.houseBonusAdded)} Bonus`
        : '';
    headline = champ
      ? `${featPrefix}${champ.actorName} won the ${formatClubUsd(totalPrizePool)} ${profile.purseTitle}${bonusSuffix} (${formatClubUsd(champ.netProfitBeforeRepay, { signed: true })} net)`
      : `${featPrefix}${profile.purseTitle} settled (${formatClubUsd(totalPrizePool)})`;
  }

  tickerLines.push(`PURSE SETTLED · ${headline}`);
  for (const rep of repayments) {
    tickerLines.push(rep.broadcastTicker);
  }
  for (const brokeId of brokeRivalsNeedingNextMarker) {
    const bAcc = working.accounts[brokeId];
    tickerLines.push(
      `SHORT STACK · ${bAcc.displayName} is down to ${formatClubUsd(bAcc.ownCash)} — next buy-in goes on The Club Bank tab`,
    );
  }

  return {
    ledger: working,
    totalTablePotDistributed: totalPrizePool,
    totalHouseBonusDistributed,
    payouts,
    repayments,
    brokeRivalsNeedingNextMarker,
    headline,
    tickerLines,
  };
}

/** Cleanly refunds an unplayed/aborted Match Escrow Pot 1:1 with zero bogus profit or debt-sweep triggers. */
export function refundMatchEscrowPot(
  ledger: ClubBankLedgerState,
  escrow: ClubMatchEscrowPot,
  timestampIso = new Date().toISOString(),
): ClubBankLedgerState {
  if (escrow.settled) return cloneClubBankLedger(ledger);
  const next = cloneClubBankLedger(ledger);
  for (const actorId of escrow.participantIds) {
    const refund = Math.max(0, roundChip(escrow.contributions[actorId] ?? 0));
    if (refund <= 0) continue;
    const acc = next.accounts[actorId];
    acc.ownCash = roundChip(acc.ownCash + refund);
    acc.matchesEnteredCount = Math.max(0, acc.matchesEnteredCount - 1);
    recomputeAccountDerived(acc, escrow.worldId);
    appendTransaction(next, {
      kind: 'match_escrow_refund',
      actorId,
      actorName: acc.displayName,
      amount: refund,
      cashAfter: acc.ownCash,
      debtAfter: acc.bankDebt,
      netWorthAfter: acc.netCareerWorth,
      gameId: escrow.gameId,
      worldId: escrow.worldId,
      headline: `${acc.displayName} refunded ${formatClubUsd(refund)} (${escrow.purseTitle} cancelled)`,
      broadcastTicker: '',
      timestampIso,
    });
  }
  escrow.settled = true;
  return next;
}

export interface EnsureTableStacksResult {
  ledger: ClubBankLedgerState;
  markersIssued: ClubBankMarkerReceipt[];
  tickerLines: string[];
}

/**
 * Turnkey pre-hand stack check for **Texas Hold'em** cash sessions & **Blackjack** shoes:
 * guarantees `You` and every seated AI rival hold at least `requiredStackPerSeat` in `ownCash`,
 * issuing an automatic Club Bank Marker to anyone short before cards deal.
 */
export function ensureTableReadyStacks(
  ledger: ClubBankLedgerState,
  participantIds: readonly ClubBankActorId[],
  requiredStackPerSeat: number,
  options?: { gameId?: GameId; worldId?: WorldId; timestampIso?: string },
): EnsureTableStacksResult {
  let working = cloneClubBankLedger(ledger);
  const seats = dedupeParticipants(participantIds);
  const gameId = options?.gameId ?? 'poker_holdem';
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'park_bench');
  const required = Math.max(0, roundChip(requiredStackPerSeat));
  const reason: ClubBankMarkerReason =
    gameId === 'blackjack' ? 'house_shoe_shortfall' : 'table_stack_shortfall';
  const markersIssued: ClubBankMarkerReceipt[] = [];
  const tickerLines: string[] = [];

  for (const actorId of seats) {
    if (working.accounts[actorId].ownCash < required) {
      const res = issueAutomaticBankMarker(working, actorId, {
        requiredCash: required,
        worldId: canonicalWorld,
        gameId,
        reason,
        timestampIso: options?.timestampIso,
      });
      working = res.ledger;
      if (res.receipt.markerIssued) {
        markersIssued.push(res.receipt);
        tickerLines.push(res.receipt.broadcastTicker);
      }
    }
  }

  return { ledger: working, markersIssued, tickerLines };
}

export interface SettleTableDeltasOptions {
  gameId?: GameId;
  worldId?: WorldId;
  /** When true (default for Hold'em/Blackjack), any participant who hits `$0` immediately draws a rebuy marker! */
  autoRebuyOnBust?: boolean;
  rebuyTargetStack?: number;
  timestampIso?: string;
}

export interface SettleTableDeltasResult {
  ledger: ClubBankLedgerState;
  repayments: ClubBankRepaymentReceipt[];
  rebuyMarkers: ClubBankMarkerReceipt[];
  tickerLines: string[];
}

/**
 * Settles signed hand-by-hand cash deltas for **Blackjack** (`3:2` `$37.50` Naturals, Doubles, Pushes vs. House)
 * and **Texas Hold'em** cash hands — sweeping `50%` of positive net wins toward any active `bankDebt`
 * and optionally issuing instant Club Bank Rebuy Markers to anyone felted at `$0`!
 */
export function settleTableNetDeltas(
  ledger: ClubBankLedgerState,
  netDeltasByActor: Partial<Record<ClubBankActorId, number>>,
  options?: SettleTableDeltasOptions,
): SettleTableDeltasResult {
  let working = cloneClubBankLedger(ledger);
  const gameId = options?.gameId ?? 'blackjack';
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'park_bench');
  const nowIso = options?.timestampIso ?? new Date().toISOString();
  const repayments: ClubBankRepaymentReceipt[] = [];
  const rebuyMarkers: ClubBankMarkerReceipt[] = [];
  const tickerLines: string[] = [];

  const entries = Object.entries(netDeltasByActor) as Array<[ClubBankActorId, number | undefined]>;
  const topWinnerId = entries
    .filter(([id, d]) => isClubBankActorId(id) && typeof d === 'number' && d > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0];

  for (const [actorId, rawDelta] of entries) {
    if (!isClubBankActorId(actorId) || typeof rawDelta !== 'number' || !Number.isFinite(rawDelta)) {
      continue;
    }
    const delta = roundChip(rawDelta);
    if (delta === 0) continue;

    // If a loss exceeds current liquid `ownCash` (e.g., Double Down / Split exposure), bridge shortfall cleanly via marker first.
    if (delta < 0 && working.accounts[actorId].ownCash < Math.abs(delta)) {
      const bridgeNeed = roundChip(Math.abs(delta));
      const bridge = issueAutomaticBankMarker(working, actorId, {
        requiredCash: bridgeNeed,
        worldId: canonicalWorld,
        gameId,
        reason: 'busted_rebuy',
        forcedByActorId: gameId === 'poker_holdem' ? topWinnerId : undefined,
        timestampIso: nowIso,
      });
      working = bridge.ledger;
      if (bridge.receipt.markerIssued) {
        rebuyMarkers.push(bridge.receipt);
        tickerLines.push(bridge.receipt.broadcastTicker);
      }
    }

    const acc = working.accounts[actorId];
    acc.ownCash = Math.max(0, roundChip(acc.ownCash + delta));
    if (actorId === 'human') {
      working.humanNetByGame[gameId] = roundChip((working.humanNetByGame[gameId] ?? 0) + delta);
    }
    if (delta > 0) {
      acc.matchesWonCount += 1;
      acc.lifetimePrizeWinnings = roundChip(acc.lifetimePrizeWinnings + delta);
    }
    recomputeAccountDerived(acc, canonicalWorld);

    appendTransaction(working, {
      kind: 'casino_hand_delta',
      actorId,
      actorName: acc.displayName,
      amount: Math.abs(delta),
      cashAfter: acc.ownCash,
      debtAfter: acc.bankDebt,
      netWorthAfter: acc.netCareerWorth,
      gameId,
      worldId: canonicalWorld,
      headline: `${acc.displayName} ${delta > 0 ? 'won' : 'lost'} ${formatClubUsd(Math.abs(delta))}`,
      broadcastTicker: '',
      timestampIso: nowIso,
    });

    if (delta > 0 && working.accounts[actorId].bankDebt > 0) {
      const sweep = sweepWinningsToClubBank(working, actorId, delta, {
        worldId: canonicalWorld,
        gameId,
        timestampIso: nowIso,
      });
      working = sweep.ledger;
      if (sweep.receipt) {
        repayments.push(sweep.receipt);
        tickerLines.push(sweep.receipt.broadcastTicker);
      }
    }

    if (options?.autoRebuyOnBust && working.accounts[actorId].ownCash <= 0) {
      const targetStack =
        options.rebuyTargetStack ?? resolveUniversalTableBuyIn(gameId, canonicalWorld, 'standard');
      const rebuy = issueAutomaticBankMarker(working, actorId, {
        requiredCash: targetStack,
        worldId: canonicalWorld,
        gameId,
        reason: 'busted_rebuy',
        forcedByActorId: gameId === 'poker_holdem' ? topWinnerId : undefined,
        timestampIso: nowIso,
      });
      working = rebuy.ledger;
      if (rebuy.receipt.markerIssued) {
        rebuyMarkers.push(rebuy.receipt);
        tickerLines.push(rebuy.receipt.broadcastTicker);
      }
    }
  }

  working = settleFlushAiRivalTabs(working, canonicalWorld).ledger;
  refreshUnlockedBankMilestones(working);
  return { ledger: working, repayments, rebuyMarkers, tickerLines };
}

export interface SeatBankPillOptions {
  /** Ultra-tight `<= 22 char` format engineered for `390×844` 2-Up / 3-Up Studio Monitor footers! */
  compact?: boolean;
  /** Include actor name prefix (`"Gus owes Bank $1,250"` / `"You: $2,400 Cash · $0 Owed"`). */
  includeName?: boolean;
  /** When true in compact HUDs, omits `"· CLEAR"` when `bankDebt === 0` (`"$2,400"` vs `"$650 · TAB $1,250"`). */
  hideClearTag?: boolean;
}

/**
 * Formats crisp, zero-clip bank status callouts for `390×844` Studio Monitors, TV Chyrons & `The Club` Career cards:
 * - Standard named: `"You: $2,400 Cash · $0 Owed"` / `"Gus: $450 Cash · Owes Bank $1,250"`
 * - Debt-only callout (`compact + includeName` when indebted): `"Gus owes Bank $1,250"`
 * - Monitor footer (`compact`): `"$450 · TAB $1,250"` / `"$2,400 · CLEAR"`
 */
export function formatSeatBankStatusPill(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  options?: SeatBankPillOptions,
): string {
  const acc = getParticipantAccount(ledger, actorId);
  const compact = options?.compact === true;
  const includeName = options?.includeName === true;

  if (compact) {
    const cashTxt = formatClubUsd(acc.ownCash, { compactK: true });
    if (acc.bankDebt > 0) {
      const debtTxt = formatClubUsd(acc.bankDebt, { compactK: true });
      if (includeName) {
        return acc.isHuman ? `You owe Bank ${debtTxt}` : `${acc.displayName} owes Bank ${debtTxt}`;
      }
      return `${cashTxt} · TAB ${debtTxt}`;
    }
    if (includeName) {
      return `${acc.displayName} · ${cashTxt}`;
    }
    return options?.hideClearTag ? cashTxt : `${cashTxt} · CLEAR`;
  }

  const cashTxt = formatClubUsd(acc.ownCash);
  const debtTxt = formatClubUsd(acc.bankDebt);
  if (acc.bankDebt > 0) {
    if (includeName) {
      return acc.isHuman
        ? `You: ${cashTxt} Cash · Owes Bank ${debtTxt}`
        : `${acc.displayName}: ${cashTxt} Cash · Owes Bank ${debtTxt}`;
    }
    return `${cashTxt} Cash · Owes Bank ${debtTxt}`;
  }
  if (includeName) {
    return `${acc.displayName}: ${cashTxt} Cash · $0 Owed`;
  }
  return `${cashTxt} Cash · $0 Owed`;
}

export interface DebtLeaderboardOptions {
  includeHuman?: boolean;
  sortBy?: 'debt_desc' | 'net_worth_desc' | 'net_worth_asc';
  worldId?: WorldId;
}

export function getRivalDebtLeaderboard(
  ledger: ClubBankLedgerState,
  options?: DebtLeaderboardOptions,
): ClubBankLeaderboardEntry[] {
  const ids: readonly ClubBankActorId[] = options?.includeHuman
    ? ALL_CLUB_PARTICIPANT_IDS
    : ALL_CLUB_MASCOT_IDS;
  const sortBy = options?.sortBy ?? 'debt_desc';
  const worldId = options?.worldId ?? 'velvet_club';

  const entries = ids.map((actorId) => {
    const acc = getParticipantAccount(ledger, actorId);
    const standing = resolveCreditStanding(
      acc.ownCash,
      acc.bankDebt,
      acc.markersClearedCount,
      worldId,
    );
    return {
      rank: 0,
      actorId,
      displayName: acc.displayName,
      isHuman: acc.isHuman,
      ...(acc.mascotId ? { mascotId: acc.mascotId } : {}),
      ownCash: acc.ownCash,
      bankDebt: acc.bankDebt,
      netCareerWorth: acc.netCareerWorth,
      markersTakenCount: acc.markersTakenCount,
      markersClearedCount: acc.markersClearedCount,
      markersForcedOnOthersCount: acc.markersForcedOnOthersCount,
      lifetimeBorrowed: acc.lifetimeBorrowed,
      lifetimeRepaid: acc.lifetimeRepaid,
      creditStanding: standing.id,
      creditBadgeLabel: standing.badgeLabel,
      statusPill: formatSeatBankStatusPill(ledger, actorId, { includeName: true }),
      compactMonitorPill: formatSeatBankStatusPill(ledger, actorId, { compact: true }),
    };
  });

  entries.sort((a, b) => {
    if (sortBy === 'net_worth_desc') {
      if (b.netCareerWorth !== a.netCareerWorth) return b.netCareerWorth - a.netCareerWorth;
      return b.ownCash - a.ownCash;
    }
    if (sortBy === 'net_worth_asc') {
      if (a.netCareerWorth !== b.netCareerWorth) return a.netCareerWorth - b.netCareerWorth;
      return b.bankDebt - a.bankDebt;
    }
    // Default `debt_desc`: biggest active debtor first, then lifetime markers taken, then lowest net worth.
    if (b.bankDebt !== a.bankDebt) return b.bankDebt - a.bankDebt;
    if (b.markersTakenCount !== a.markersTakenCount) return b.markersTakenCount - a.markersTakenCount;
    return a.netCareerWorth - b.netCareerWorth;
  });

  return entries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export interface BroadcastDebtStorylineContext {
  seatedActors?: readonly ClubBankActorId[];
  worldId?: WorldId;
  gameId?: GameId;
  stakesTier?: StakesTierInput;
  prizePoolOverride?: number;
}

/**
 * Selects the highest-drama, non-repetitive TV Broadcast financial storyline for the seated table
 * (ready for Chunk 2 `BroadcastDirector` / `BroadcastChrome` lower-thirds & pre-match intros).
 */
export function getBroadcastDebtStoryline(
  ledger: ClubBankLedgerState,
  context?: BroadcastDebtStorylineContext,
): BroadcastDebtStoryline {
  const seated = dedupeParticipants(context?.seatedActors ?? ['human', 'barnaby']);
  const activeSeats = seated.length > 0 ? seated : (['human', 'barnaby'] as ClubBankActorId[]);
  const gameId = context?.gameId ?? 'go_fish';
  const canonicalWorld = resolveWorldId(context?.worldId ?? 'park_bench');
  const buyIn = resolveUniversalTableBuyIn(gameId, canonicalWorld, context?.stakesTier);
  const profile = GAME_CLUB_STAKES_PROFILES[gameId];
  const prizePool =
    typeof context?.prizePoolOverride === 'number' && context.prizePoolOverride > 0
      ? roundChip(context.prizePoolOverride)
      : profile.settlementModel === 'house_banked_shoe'
        ? buyIn
        : roundChip(buyIn * activeSeats.length);
  const potentialNetWin = Math.max(0, roundChip(prizePool - buyIn));

  const accounts = activeSeats.map((id) => getParticipantAccount(ledger, id));

  // Priority 1: Prideful High-Roller Shark (`Cleo`, `Hector`, `Shelldon`, `Beau`) forced onto a Club Bank Marker!
  const indebtedShark = accounts.find(
    (a) => a.mascotId && PRIDEFUL_HIGH_ROLLER_MASCOTS.has(a.mascotId) && a.bankDebt > 0,
  );
  if (indebtedShark) {
    const debtTxt = formatClubUsd(indebtedShark.bankDebt);
    return {
      kind: 'shark_on_marker',
      priority: 100,
      focusActorId: indebtedShark.actorId,
      chyronHeadline: `RARE MARKER · ${indebtedShark.displayName} owes The Club Bank ${debtTxt}`,
      lowerThirdDetail: `Normally debt-free ${indebtedShark.displayName} is playing on a ${debtTxt} House tab (${formatClubUsd(indebtedShark.ownCash)} cash).`,
      compactBugLabel: `${indebtedShark.displayName.toUpperCase()} TAB ${formatClubUsd(indebtedShark.bankDebt, { compactK: true })}`,
    };
  }

  // Priority 2: Tab-Breaker Opportunity — winning this pot sweeps >= remaining `bankDebt`!
  const tabBreaker = accounts.find(
    (a) =>
      a.bankDebt > 0 &&
      potentialNetWin * CLUB_BANK_AUTO_SWEEP_RATE >= a.bankDebt &&
      profile.settlementModel !== 'house_banked_shoe',
  );
  if (tabBreaker) {
    const debtTxt = formatClubUsd(tabBreaker.bankDebt);
    const potTxt = formatClubUsd(prizePool);
    const who = tabBreaker.isHuman ? 'your' : `${tabBreaker.displayName}'s`;
    return {
      kind: 'tab_clear_within_reach',
      priority: 90,
      focusActorId: tabBreaker.actorId,
      chyronHeadline: `TAB BREAKER · Winning this ${potTxt} ${profile.purseTitle} clears ${who} ${debtTxt} marker!`,
      lowerThirdDetail: `50% automatic win-sweep (${formatClubUsd(potentialNetWin * 0.5)}) wipes out ${who} remaining ${debtTxt} Club Bank debt.`,
      compactBugLabel: `WIN CLEARS ${debtTxt} TAB`,
    };
  }

  // Priority 3: Heavy Debt Alert (`>= $1,000` owed or negative net worth).
  const topDebtorAtTable = [...accounts]
    .filter((a) => a.bankDebt > 0)
    .sort((a, b) => b.bankDebt - a.bankDebt)[0];
  if (topDebtorAtTable && (topDebtorAtTable.bankDebt >= 1000 || topDebtorAtTable.netCareerWorth < 0)) {
    const debtTxt = formatClubUsd(topDebtorAtTable.bankDebt);
    const subject = topDebtorAtTable.isHuman
      ? `You owe Bank ${debtTxt}`
      : `${topDebtorAtTable.displayName} owes Bank ${debtTxt}`;
    return {
      kind: 'high_debt_alert',
      priority: 80,
      focusActorId: topDebtorAtTable.actorId,
      chyronHeadline: `DEBT WATCH · ${subject} (${formatClubUsd(topDebtorAtTable.netCareerWorth, { signed: true })} Net)`,
      lowerThirdDetail: `50% of any profit at this table automatically sweeps back to The Club Bank cage.`,
      compactBugLabel: `TAB ${formatClubUsd(topDebtorAtTable.bankDebt, { compactK: true })}`,
    };
  }

  // Priority 4: Any active Club Bank tab at the table.
  if (topDebtorAtTable) {
    const debtTxt = formatClubUsd(topDebtorAtTable.bankDebt);
    const subject = topDebtorAtTable.isHuman
      ? `You carry a ${debtTxt} marker`
      : `${topDebtorAtTable.displayName} carries a ${debtTxt} marker`;
    return {
      kind: 'active_tab_note',
      priority: 65,
      focusActorId: topDebtorAtTable.actorId,
      chyronHeadline: `CLUB LEDGER · ${subject}`,
      lowerThirdDetail: `${formatClubUsd(topDebtorAtTable.ownCash)} cash in hand · 50% of net wins repay The Club Bank.`,
      compactBugLabel: `TAB ${formatClubUsd(topDebtorAtTable.bankDebt, { compactK: true })}`,
    };
  }

  // Priority 5: Big Bankroll Contrast (`>= 3×` gap between richest and tightest stack at table).
  if (accounts.length >= 2) {
    const byWorth = [...accounts].sort((a, b) => b.netCareerWorth - a.netCareerWorth);
    const richest = byWorth[0];
    const underdog = byWorth[byWorth.length - 1];
    if (richest.netCareerWorth >= Math.max(1500, underdog.netCareerWorth * 3)) {
      return {
        kind: 'david_vs_goliath',
        priority: 50,
        focusActorId: underdog.actorId,
        chyronHeadline: `BANKROLL DUEL · ${richest.displayName} (${formatClubUsd(richest.netCareerWorth)}) vs. ${underdog.displayName} (${formatClubUsd(underdog.netCareerWorth)})`,
        lowerThirdDetail: `${formatClubUsd(buyIn)} per-seat stakes give ${underdog.displayName} a live shot at ${richest.displayName}'s roll.`,
        compactBugLabel: `${formatClubUsd(prizePool, { compactK: true })} ${profile.shortHudNoun.toUpperCase()}`,
      };
    }
  }

  return {
    kind: 'clean_ledgers',
    priority: 30,
    focusActorId: activeSeats[0],
    chyronHeadline: `CLEAN LEDGERS · All ${activeSeats.length} seats debt-free for ${formatClubUsd(prizePool)} ${profile.purseTitle}`,
    lowerThirdDetail: profile.careerHook,
    compactBugLabel: `${formatClubUsd(prizePool, { compactK: true })} ${profile.shortHudNoun.toUpperCase()}`,
  };
}

/** Complete executive data snapshot for `The Club` Vault & Career Ledger UI in Chunk 2. */
export function getClubBankVaultSummary(
  ledger: ClubBankLedgerState,
  worldId: WorldId = 'park_bench',
): ClubBankVaultSummary {
  const humanAccount = getParticipantAccount(ledger, 'human');
  const humanStanding = resolveCreditStanding(
    humanAccount.ownCash,
    humanAccount.bankDebt,
    humanAccount.markersClearedCount,
    worldId,
  );
  const manualRepaymentPresets = getManualRepaymentPresets(ledger, 'human', worldId);
  const rivalDebtLeaderboard = getRivalDebtLeaderboard(ledger, {
    includeHuman: false,
    sortBy: 'debt_desc',
    worldId,
  });
  const fullNetWorthLeaderboard = getRivalDebtLeaderboard(ledger, {
    includeHuman: true,
    sortBy: 'net_worth_desc',
    worldId,
  });

  let totalCashInCirculation = 0;
  let totalRivalDebtOutstanding = 0;
  let totalMarkersIssuedAcrossClub = 0;
  let indebtedRivalCount = 0;

  for (const actorId of ALL_CLUB_PARTICIPANT_IDS) {
    const acc = getParticipantAccount(ledger, actorId);
    totalCashInCirculation = roundChip(totalCashInCirculation + acc.ownCash);
    totalMarkersIssuedAcrossClub += acc.markersTakenCount;
    if (!acc.isHuman && acc.bankDebt > 0) {
      totalRivalDebtOutstanding = roundChip(totalRivalDebtOutstanding + acc.bankDebt);
      indebtedRivalCount += 1;
    }
  }

  const totalAllDebtOutstanding = roundChip(totalRivalDebtOutstanding + humanAccount.bankDebt);
  const topDebtorCandidate = rivalDebtLeaderboard[0];
  const topDebtorRival =
    topDebtorCandidate && topDebtorCandidate.bankDebt > 0 ? topDebtorCandidate : null;

  return {
    humanAccount,
    humanStanding,
    humanCreditSpec: humanStanding,
    manualRepaymentPresets,
    humanNetByGame: { ...ledger.humanNetByGame },
    unlockedMilestones: ledger.unlockedMilestones.map((id) => CLUB_BANK_MILESTONE_SPECS[id]),
    totalCashInCirculation,
    totalRivalDebtOutstanding,
    totalAllDebtOutstanding,
    totalMarkersIssuedAcrossClub,
    indebtedRivalCount,
    topDebtorRival,
    richestParticipant: fullNetWorthLeaderboard[0],
    rivalDebtLeaderboard,
    fullNetWorthLeaderboard,
    recentTransactions: ledger.transactions.slice().reverse(),
  };
}

const ALL_CLUB_GAME_IDS: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
] as const;

const SIX_PARLOR_CLASSIC_GAME_IDS: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
] as const;

export const CLUB_BANK_MILESTONE_SPECS: Readonly<
  Record<ClubBankMilestoneId, ClubBankMilestoneSpec>
> = {
  spotless_ledger_5: {
    id: 'spotless_ledger_5',
    title: 'Spotless Club Patron',
    description: 'Win 5 or more Club purses while carrying $0 in Club Bank markers.',
  },
  out_of_the_red: {
    id: 'out_of_the_red',
    title: 'Out of the Red',
    description: 'Repay $1,000+ in lifetime Club Bank markers and clear your active tab down to $0.',
  },
  shark_breaker: {
    id: 'shark_breaker',
    title: 'High-Roller Shark Breaker',
    description: 'Felt a prideful high-roller (Cleo, Hector, Shelldon, or Beau) and force them onto a Club Bank marker.',
  },
  all_six_parlor_purses: {
    id: 'all_six_parlor_purses',
    title: 'All-Around Parlor Tycoon',
    description: 'Hold positive career chip earnings across all 6 parlor classics (Go Fish, War, Old Maid, Eights, Gin, Hearts).',
  },
  five_figure_vault: {
    id: 'five_figure_vault',
    title: 'Five-Figure Sovereign Vault',
    description: 'Reach $10,000+ true Net Career Worth with $0 owed to The Club Bank.',
  },
} as const;

function createEmptyHumanNetByGame(): Record<GameId, number> {
  return {
    go_fish: 0,
    classic_war: 0,
    crazy_eights: 0,
    old_maid: 0,
    gin_rummy: 0,
    hearts: 0,
    poker_holdem: 0,
    blackjack: 0,
  };
}

function unlockMilestoneIfMissing(ledger: ClubBankLedgerState, id: ClubBankMilestoneId): void {
  if (!ledger.unlockedMilestones.includes(id)) {
    ledger.unlockedMilestones.push(id);
  }
}

function refreshUnlockedBankMilestones(ledger: ClubBankLedgerState): void {
  const human = ledger.accounts.human;
  if (!human) return;
  if (human.matchesWonCount >= 5 && human.bankDebt === 0 && human.markersTakenCount === 0) {
    unlockMilestoneIfMissing(ledger, 'spotless_ledger_5');
  }
  if (human.lifetimeRepaid >= 1000 && human.bankDebt === 0) {
    unlockMilestoneIfMissing(ledger, 'out_of_the_red');
  }
  if (human.netCareerWorth >= 10_000 && human.bankDebt === 0) {
    unlockMilestoneIfMissing(ledger, 'five_figure_vault');
  }
  if (SIX_PARLOR_CLASSIC_GAME_IDS.every((gid) => (ledger.humanNetByGame?.[gid] ?? 0) > 0)) {
    unlockMilestoneIfMissing(ledger, 'all_six_parlor_purses');
  }
}

/**
 * Personality-driven voluntary cashier pay-off for AI rivals who are flush with liquid cash:
 * disciplined sharks (`Cleo`, `Hector`, `Shelldon`) wipe lingering tabs once holding `2×` room buy-in + full debt,
 * while loose credit-riders (`Gus`, `Beau`, `Rocco`) wait until holding `5×` room buy-in + full debt.
 */
export function settleFlushAiRivalTabs(
  ledger: ClubBankLedgerState,
  worldId: WorldId = 'park_bench',
): { ledger: ClubBankLedgerState; receipts: ClubBankRepaymentReceipt[] } {
  let working = cloneClubBankLedger(ledger);
  const canonicalWorld = resolveWorldId(worldId);
  const baseBuyIn = VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] ?? 50;
  const receipts: ClubBankRepaymentReceipt[] = [];

  for (const mascotId of ALL_CLUB_MASCOT_IDS) {
    const acc = working.accounts[mascotId];
    if (acc.bankDebt <= 0) continue;
    const cushionMult =
      mascotId === 'barnaby' || mascotId === 'peacock' || mascotId === 'rocco'
        ? 5
        : PRIDEFUL_HIGH_ROLLER_MASCOTS.has(mascotId)
          ? 2
          : 3;
    const requiredFlushCash = roundChip(acc.bankDebt + baseBuyIn * cushionMult);
    if (acc.ownCash >= requiredFlushCash) {
      const paid = repayClubBankManual(working, mascotId, acc.bankDebt, {
        worldId: canonicalWorld,
      });
      working = paid.ledger;
      if (paid.receipt) {
        receipts.push(paid.receipt);
      }
    }
  }
  return { ledger: working, receipts };
}

/**
 * Live mid-match broadcast storyline bridge for multi-round/multi-turn parlor matches (`Hearts`, `Gin`, `Go Fish`, `Old Maid`, `Crazy Eights`, `War`):
 * connects the live in-game scoreboard directly to the staked Purse & active Bank Tabs!
 */
export function computeLiveMidMatchPurseTension(
  ledger: ClubBankLedgerState,
  escrow: Pick<ClubMatchEscrowPot, 'gameId' | 'worldId' | 'purseTitle' | 'buyInPerSeat' | 'totalPrizePool' | 'participantIds'>,
  orderedStandings: readonly ClubBankActorId[],
): LiveMidMatchPurseTension {
  const leaderId = orderedStandings.find((id) => isClubBankActorId(id)) ?? escrow.participantIds[0] ?? 'human';
  const trailerId =
    orderedStandings.length >= 2
      ? orderedStandings[orderedStandings.length - 1]
      : null;
  const leaderAcc = getParticipantAccount(ledger, leaderId);
  const projectedNetGain = Math.max(0, roundChip(escrow.totalPrizePool - escrow.buyInPerSeat));
  const projectedDebtRepayment =
    leaderAcc.bankDebt > 0
      ? computeCleanRepaymentRounding(
          projectedNetGain * CLUB_BANK_AUTO_SWEEP_RATE,
          leaderAcc.bankDebt,
          roundChip(leaderAcc.ownCash + escrow.totalPrizePool),
        )
      : 0;
  const clearsLeaderFullTab = leaderAcc.bankDebt > 0 && projectedDebtRepayment >= leaderAcc.bankDebt;

  let atRiskActorId: ClubBankActorId | null = null;
  if (trailerId && isClubBankActorId(trailerId) && trailerId !== leaderId) {
    const trailerAcc = getParticipantAccount(ledger, trailerId);
    if (trailerAcc.ownCash < escrow.buyInPerSeat || trailerAcc.bankDebt > 0) {
      atRiskActorId = trailerId;
    }
  }

  const potTxt = formatClubUsd(escrow.totalPrizePool);
  const netTxt = formatClubUsd(projectedNetGain, { signed: true });
  let midMatchChyron: string;
  if (escrow.gameId === 'old_maid' && orderedStandings.length === 2 && escrow.participantIds.length >= 3) {
    midMatchChyron = `FINAL TWO (${potTxt} ${escrow.purseTitle.toUpperCase()}) · Escape SAFE or forfeit ${formatClubUsd(escrow.buyInPerSeat)}!`;
  } else if (clearsLeaderFullTab) {
    const who = leaderAcc.isHuman ? 'your' : `${leaderAcc.displayName}'s`;
    midMatchChyron = `${escrow.purseTitle.toUpperCase()} (${potTxt}) · ${leaderAcc.displayName} leads for ${netTxt} (clears ${who} ${formatClubUsd(leaderAcc.bankDebt)} Bank tab!)`;
  } else if (projectedDebtRepayment > 0) {
    midMatchChyron = `${escrow.purseTitle.toUpperCase()} (${potTxt}) · ${leaderAcc.displayName} leads for ${netTxt} (${formatClubUsd(projectedDebtRepayment)} Bank sweep)`;
  } else {
    midMatchChyron = `${escrow.purseTitle.toUpperCase()} (${potTxt}) · ${leaderAcc.displayName} leads for ${netTxt} net`;
  }

  return {
    gameId: escrow.gameId,
    purseTitle: escrow.purseTitle,
    totalPrizePool: escrow.totalPrizePool,
    buyInPerSeat: escrow.buyInPerSeat,
    projectedLeaderId: leaderId,
    projectedLeaderName: leaderAcc.displayName,
    projectedNetGain,
    projectedDebtRepayment,
    clearsLeaderFullTab,
    atRiskActorId,
    midMatchChyron,
  };
}

const FEAT_HEADLINE_PREFIX: Readonly<Record<ClubMatchFeatId, string>> = {
  shoot_the_moon: 'MOONSHOT SWEEP',
  hearts_clean_sheet: '0-PT CLEAN SHEET',
  pure_gin: 'PURE GIN',
  gin_undercut: 'UNDERCUT STEAL',
  go_fish_book_sweep: 'POND SWEEP',
  war_total_conquest: '52-CARD CONQUEST',
  crazy_eights_wild_trap: 'WILD-8 TRAP',
  old_maid_first_safe: 'FIRST SAFE OUT',
  blackjack_natural_21: 'NATURAL 21',
  poker_monster_hand: 'MONSTER HAND',
};

/**
 * Pre-deal Table Setup cashier preview: shows whether a seat covers the buy-in from liquid cash
 * or will automatically draw a Club Bank Marker, plus recommends a healthy bankroll stakes tier (`<= 20%` of cash).
 */
export function evaluateBuyInAffordability(
  ledger: ClubBankLedgerState,
  actorId: ClubBankActorId,
  gameId: GameId,
  worldId: WorldId,
  stakesTier: StakesTierInput = 'standard',
): BuyInAffordabilityPreview {
  const canonicalWorld = resolveWorldId(worldId);
  const tier = normalizeStakesTier(stakesTier);
  const buyInRequired = resolveUniversalTableBuyIn(gameId, canonicalWorld, tier);
  const acc = getParticipantAccount(ledger, actorId);
  const canAffordFromCash = acc.ownCash >= buyInRequired;

  // Dry-run marker projection without mutating caller's ledger
  let projectedMarkerAmount = 0;
  let creditLimitCapped = false;
  let projectedCashAfterBuyIn = roundChip(acc.ownCash - buyInRequired);
  let projectedDebtAfterBuyIn = acc.bankDebt;

  if (!canAffordFromCash) {
    const sim = issueAutomaticBankMarker(ledger, actorId, {
      requiredCash: buyInRequired,
      worldId: canonicalWorld,
      gameId,
    });
    projectedMarkerAmount = sim.receipt.loanAmount;
    creditLimitCapped = sim.receipt.creditLimitCapped;
    projectedCashAfterBuyIn = roundChip(sim.receipt.cashAfter - buyInRequired);
    projectedDebtAfterBuyIn = sim.receipt.debtAfter;
  }

  const grandBuyIn = resolveUniversalTableBuyIn(gameId, canonicalWorld, 'grand');
  const standardBuyIn = resolveUniversalTableBuyIn(gameId, canonicalWorld, 'standard');
  const recommendedTierForBankroll: CanonicalStakesTier =
    acc.ownCash >= grandBuyIn * 5
      ? 'grand'
      : acc.ownCash >= standardBuyIn * 4
        ? 'standard'
        : 'quick';

  const setupCallout = canAffordFromCash
    ? `${formatClubUsd(buyInRequired)} Buy-In covered from ${formatClubUsd(acc.ownCash)} Cash`
    : `Auto-draws ${formatClubUsd(projectedMarkerAmount)} Club Bank Marker (${formatClubUsd(projectedCashAfterBuyIn)} cash left after buy-in)`;

  return {
    actorId,
    actorName: acc.displayName,
    gameId,
    worldId: canonicalWorld,
    stakesTier: tier,
    buyInRequired,
    currentCash: acc.ownCash,
    currentDebt: acc.bankDebt,
    canAffordFromCash,
    shortfall: Math.max(0, roundChip(buyInRequired - acc.ownCash)),
    projectedMarkerAmount,
    projectedCashAfterBuyIn,
    projectedDebtAfterBuyIn,
    creditLimitCapped,
    recommendedTierForBankroll,
    setupCallout,
  };
}

/**
 * Deterministic, 100% zero-sum background Club Circuit match between two unseated AI rivals!
 * Keeps the 10-Rival Debt Leaderboard alive across a multi-hour career without touching `'human'` or seated opponents.
 */
export interface AdvanceOffTableRivalLedgersOptions {
  excludeActors?: readonly ClubBankActorId[];
  worldId?: WorldId;
  seed?: number;
  timestampIso?: string;
}

export function advanceOffTableRivalLedgers(
  ledger: ClubBankLedgerState,
  options?: AdvanceOffTableRivalLedgersOptions,
): { ledger: ClubBankLedgerState; matchSummary: OffTableCircuitMatchSummary | null };
export function advanceOffTableRivalLedgers(
  ledger: ClubBankLedgerState,
  excludeActors: readonly ClubBankActorId[],
  options?: Omit<AdvanceOffTableRivalLedgersOptions, 'excludeActors'>,
): { ledger: ClubBankLedgerState; matchSummary: OffTableCircuitMatchSummary | null };
export function advanceOffTableRivalLedgers(
  ledger: ClubBankLedgerState,
  excludeOrOptions?: readonly ClubBankActorId[] | AdvanceOffTableRivalLedgersOptions,
  maybeOptions?: Omit<AdvanceOffTableRivalLedgersOptions, 'excludeActors'>,
): { ledger: ClubBankLedgerState; matchSummary: OffTableCircuitMatchSummary | null } {
  const options: AdvanceOffTableRivalLedgersOptions | undefined = Array.isArray(excludeOrOptions)
    ? { ...(maybeOptions ?? {}), excludeActors: excludeOrOptions }
    : (excludeOrOptions as AdvanceOffTableRivalLedgersOptions | undefined);
  const excluded = new Set<ClubBankActorId>(['human', ...(options?.excludeActors ?? [])]);
  const eligible = ALL_CLUB_MASCOT_IDS.filter((id) => !excluded.has(id));
  if (eligible.length < 2) {
    return { ledger: cloneClubBankLedger(ledger), matchSummary: null };
  }

  const rawSeed = Math.abs(Math.floor(options?.seed ?? ledger.nextEventSeq * 2654435761)) >>> 0;
  const s1 = (Math.imul(rawSeed ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
  const s2 = (Math.imul(s1, 1664525) + 1013904223) >>> 0;
  const s3 = (Math.imul(s2, 1664525) + 1013904223) >>> 0;

  const idxA = s1 % eligible.length;
  const idxB = (idxA + 1 + (s2 % (eligible.length - 1))) % eligible.length;
  const winnerId = eligible[idxA];
  const loserId = eligible[idxB];

  const offTableGames: readonly GameId[] = [
    'gin_rummy',
    'go_fish',
    'classic_war',
    'crazy_eights',
    'old_maid',
  ];
  const gameId = offTableGames[s3 % offTableGames.length];
  const canonicalWorld = resolveWorldId(options?.worldId ?? 'kitchen_morning');
  const stakePerSeat = resolveUniversalTableBuyIn(gameId, canonicalWorld, 'quick');

  const esc = escrowMatchBuyIns(ledger, [winnerId, loserId], stakePerSeat, {
    gameId,
    worldId: canonicalWorld,
    stakesTier: 'quick',
    timestampIso: options?.timestampIso,
  });
  const settled = settleMatchPrizePool(esc.ledger, esc.escrow, [winnerId], {
    gameId,
    worldId: canonicalWorld,
    timestampIso: options?.timestampIso,
  });

  const loserMarkerDrawn =
    esc.markersIssued.find((m) => m.actorId === loserId)?.loanAmount ?? 0;
  const winnerDebtRepaid =
    settled.repayments.find((r) => r.actorId === winnerId)?.repaidAmount ?? 0;
  const winnerName = getParticipantDisplayName(winnerId);
  const loserName = getParticipantDisplayName(loserId);
  const potTotal = esc.escrow.totalPrizePool;
  const repayNote =
    winnerDebtRepaid > 0
      ? ` and paid ${formatClubUsd(winnerDebtRepaid)} off their Bank tab`
      : loserMarkerDrawn > 0
        ? ` (forcing ${loserName} onto a ${formatClubUsd(loserMarkerDrawn)} marker)`
        : '';

  return {
    ledger: settled.ledger,
    matchSummary: {
      worldId: canonicalWorld,
      gameId,
      winnerId,
      loserId,
      stakePerSeat,
      potTotal,
      loserMarkerDrawn,
      winnerDebtRepaid,
      clubWireTicker: `AROUND THE CLUB · ${winnerName} topped ${loserName} for a ${formatClubUsd(potTotal)} ${GAME_CLUB_STAKES_PROFILES[gameId].purseTitle}${repayNote}`,
    },
  };
}
