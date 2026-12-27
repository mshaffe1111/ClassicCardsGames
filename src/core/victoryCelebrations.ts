import {
  cloneClubBankLedger,
  formatClubUsd,
  getParticipantAccount,
  roundChip,
  setParticipantCash,
  VENUE_BASE_BUY_IN_BY_WORLD,
  type ClubBankLedgerState,
  type ClubMatchFeatId,
} from './clubBankLedger';
import { getGameDef, getWorldDef, resolveWorldId } from './catalog';
import type { AudioEventId, CanonicalWorldId, GameId, WorldId } from './types';

export const VICTORY_CELEBRATIONS_VERSION = 1 as const;

export type VictoryCelebrationTier =
  | 'quick_hand_spark'
  | 'club_match_ovation'
  | 'grand_marathon_spectacle';

export type CelebrationStyleId =
  | 'classic_brass_salute'
  | 'harbor_gold_fireworks'
  | 'champagne_velvet_cascade'
  | 'vintage_press_flashbulbs'
  | 'emerald_sovereign_fanfare'
  | 'grand_slam_skyline_finale';

export type VenueBackdropSpectacleKind =
  | 'lakefront_sky_fireworks'
  | 'glasshouse_exterior_fireworks'
  | 'alpine_window_flare_salute'
  | 'penthouse_skyline_fireworks'
  | 'garden_window_sunburst_sparklers'
  | 'pelagic_bioluminescent_lightshow';

export interface VenueSpectacleStagingSpec {
  worldId: CanonicalWorldId;
  backdropEffectKind: VenueBackdropSpectacleKind;
  /** True when bursts render strictly behind exterior glass/sky masks (never exploding indoors!). */
  exteriorWindowMasked: boolean;
  stageDescription: string;
  primaryGoldHex: string;
  secondaryAccentHex: string;
  /** Normalized `[x, y]` burst center(s) in backdrop UV space (`0..1`) clear of rival faces. */
  burstAnchorsUv: ReadonlyArray<readonly [number, number]>;
  /** Strictly bounded GPU instanced particle count (`<= 64`) so `60 FPS` and `<= 20` draw calls never waver. */
  maxInstancedParticles: number;
}

export type CelebrationSoundCueId =
  | 'quick_spark_chime'
  | 'natural_21_shimmer'
  | 'poker_pot_sweep'
  | 'club_ovation_fanfare'
  | 'royal_crown_fanfare';

export interface CelebrationStyleDef {
  id: CelebrationStyleId;
  name: string;
  tagline: string;
  /** Cost in Debt-Free Career Cash (`0` for starter default). */
  priceDollars: number;
  /** Optional free skill-unlock milestone alternative (`'all_six_parlor_purses' | 'out_of_the_red' | 'six_boss_crowns'`). */
  freeUnlockCondition?: 'all_six_parlor_purses' | 'out_of_the_red' | 'six_boss_crowns';
  primaryColorHex: string;
  accentColorHex: string;
  foilMotif: 'brass_pips' | 'chrysanthemum_sparks' | 'champagne_ribbons' | 'flashbulb_halos' | 'emerald_crowns' | 'skyline_starburst';
  /** Stage-7 safe `AudioEventId` (never references banned legacy `cap_fanfare`). */
  audioEvent: AudioEventId;
  /** High-level cue routing tag for `AudioEngine.playVictoryCelebration(plan)` (`boss_crown_fanfare` + exterior behind-glass fireworks). */
  celebrationSoundCue: CelebrationSoundCueId;
}

export interface CelebrationVaultState {
  version: typeof VICTORY_CELEBRATIONS_VERSION;
  equippedStyleId: CelebrationStyleId;
  ownedStyleIds: CelebrationStyleId[];
  totalSpentOnCelebrations: number;
  tier3SpectaclesExperienced: number;
}

export interface VictoryEffortContext {
  gameId: GameId;
  worldId: WorldId;
  /** True when the entire match / tournament / 52-card War / 100-pt race finished; false on a single intermediate hand. */
  isMatchOver: boolean;
  /** Actual wall-clock match or hand duration in seconds. */
  elapsedSec: number;
  /** Hands, rounds, tricks, or War duels completed in this match. */
  roundsOrTurnsPlayed?: number;
  /** Optional variant ID (e.g. `'blitz26'`, `'tactical'`, `'turbo_blinds'`, `'vegas_3_2'`). */
  variantId?: string;
  /** Optional special gameplay feat (`'shoot_the_moon'`, `'pure_gin'`, `'war_total_conquest'`, `'blackjack_natural_21'`). */
  featId?: ClubMatchFeatId | 'blackjack_natural_21';
  /** True when this victory dethroned one of the 6 Room Bosses! */
  isBossDethrone?: boolean;
  /** True when a Hold'em cash/tournament pot knocked out `>= 2` rivals or exceeded `80 BB`. */
  isMassiveTableKnockout?: boolean;
  /** Net chips won on this hand or match (`>= 0`). */
  netChipsWon?: number;
  /** Equipped celebration style from the player's Celebration Vault. */
  equippedStyleId?: CelebrationStyleId;
}

export interface VictoryCelebrationPlan {
  tier: VictoryCelebrationTier;
  styleId: CelebrationStyleId;
  styleName: string;
  gameId: GameId;
  worldId: CanonicalWorldId;
  /** Total choreographed duration (`~1.2s` Tier 1, `~2.9s` Tier 2, `~4.6s` Tier 3). */
  durationMs: number;
  /**
   * False on Tier 1 (`quick_hand_spark`) so Blackjack `"Rebet & Deal"` / Poker `"Next Hand"` is immediately clickable with 0ms friction!
   * True only during the initial `skippableAfterMs` beat of Tier 2/3 match finales.
   */
  blocksImmediateNextDeal: boolean;
  /** Milliseconds until any tap skips straight to next-deal state (`0` for Tier 1). */
  skippableAfterMs: number;
  /** `0` for Tier 1 & Tier 2; `0.75..1.0` for Tier 3 marathon background fireworks/lightshow! */
  backdropSpectacleIntensity01: number;
  /** `0..1` subtle foreground foil/glint intensity strictly behind the outcome plaque (never over cards/buttons). */
  foregroundFoilIntensity01: number;
  /** `0..1` roving warm theater spotlight intensity on the tabletop. */
  tableSpotlightIntensity01: number;
  /** Venue-authentic exterior fireworks / pelagic lightshow staging (populated for all rooms, active when `backdropSpectacleIntensity01 > 0`). */
  venueStaging: VenueSpectacleStagingSpec;
  /** House-sponsored Marathon Endurance Bonus Purse (`+$25..+$250` on Tier 3 marathons; `$0` on Tier 1/2). */
  marathonEnduranceBonusDollars: number;
  audioEvent: AudioEventId;
  celebrationSoundCue: CelebrationSoundCueId;
  primaryColorHex: string;
  accentColorHex: string;
  bannerKicker: string;
  bannerHeadline: string;
  effortSubline: string;
}

export interface PurchaseCelebrationResult {
  ok: boolean;
  reason?:
    | 'already_owned'
    | 'unknown_style'
    | 'active_bank_debt_lock'
    | 'insufficient_cash'
    | 'below_safety_reserve';
  vault: CelebrationVaultState;
  ledger: ClubBankLedgerState;
  pricePaid: number;
  message: string;
}

/**
 * Architecturally honest background celebration staging for all 6 canonical venues:
 * fireworks burst strictly OUTSIDE open lakes, glasshouse roofs, train windows, and penthouse skylines,
 * while underwater Aquarium & cozy Kitchen get authentic pelagic light-shows & sunlit garden window sparklers!
 */
export const VENUE_SPECTACLE_STAGING_BY_WORLD: Readonly<
  Record<CanonicalWorldId, VenueSpectacleStagingSpec>
> = {
  park_bench: {
    worldId: 'park_bench',
    backdropEffectKind: 'lakefront_sky_fireworks',
    exteriorWindowMasked: false,
    stageDescription:
      'Golden willow & chrysanthemum fireworks bursting above the stone lake footbridge with warm water reflections.',
    primaryGoldHex: '#FFD97D',
    secondaryAccentHex: '#FF9E5E',
    burstAnchorsUv: [
      [0.22, 0.18],
      [0.78, 0.16],
      [0.5, 0.12],
    ],
    maxInstancedParticles: 56,
  },
  kitchen_morning: {
    worldId: 'kitchen_morning',
    backdropEffectKind: 'garden_window_sunburst_sparklers',
    exteriorWindowMasked: true,
    stageDescription:
      'Festive garden sparklers & golden sunbeam ribbons outside the lace-curtained kitchen window with warm copper hearth glow.',
    primaryGoldHex: '#FFE39A',
    secondaryAccentHex: '#F4A261',
    burstAnchorsUv: [
      [0.26, 0.24],
      [0.74, 0.24],
    ],
    maxInstancedParticles: 40,
  },
  aquarium_slate: {
    worldId: 'aquarium_slate',
    backdropEffectKind: 'pelagic_bioluminescent_lightshow',
    exteriorWindowMasked: true,
    stageDescription:
      'Bioluminescent golden bubble plumes, sweeping pelagic caustic shafts & schooling fish salute behind the arched gallery glass.',
    primaryGoldHex: '#7CE8FF',
    secondaryAccentHex: '#FFD479',
    burstAnchorsUv: [
      [0.24, 0.22],
      [0.76, 0.22],
      [0.5, 0.16],
    ],
    maxInstancedParticles: 48,
  },
  conservatory_hearth: {
    worldId: 'conservatory_hearth',
    backdropEffectKind: 'glasshouse_exterior_fireworks',
    exteriorWindowMasked: true,
    stageDescription:
      'Estate garden fireworks blooming above the arched glasshouse mullions while warm hearth embers shimmer indoors.',
    primaryGoldHex: '#FFD27A',
    secondaryAccentHex: '#FF7B54',
    burstAnchorsUv: [
      [0.2, 0.18],
      [0.8, 0.18],
      [0.5, 0.11],
    ],
    maxInstancedParticles: 56,
  },
  pullman_express: {
    worldId: 'pullman_express',
    backdropEffectKind: 'alpine_window_flare_salute',
    exteriorWindowMasked: true,
    stageDescription:
      'Grand station-arrival fireworks & golden alpine sky salutes bursting outside the sleeper-car windows.',
    primaryGoldHex: '#FFE08C',
    secondaryAccentHex: '#7CC6FE',
    burstAnchorsUv: [
      [0.23, 0.25],
      [0.77, 0.25],
    ],
    maxInstancedParticles: 48,
  },
  velvet_club: {
    worldId: 'velvet_club',
    backdropEffectKind: 'penthouse_skyline_fireworks',
    exteriorWindowMasked: true,
    stageDescription:
      'Manhattan penthouse skyline fireworks bursting outside the arched library windows with warm Art-Deco champagne foil.',
    primaryGoldHex: '#FFE699',
    secondaryAccentHex: '#52D19C',
    burstAnchorsUv: [
      [0.19, 0.2],
      [0.81, 0.2],
      [0.5, 0.14],
    ],
    maxInstancedParticles: 64,
  },
} as const;

export const CLUB_CELEBRATION_VAULT_CATALOG: readonly CelebrationStyleDef[] = [
  {
    id: 'classic_brass_salute',
    name: 'Heirloom Brass & Gold Foil',
    tagline: 'Warm antique-brass glint and embossed gilded suit foil.',
    priceDollars: 0,
    primaryColorHex: '#F2C96B',
    accentColorHex: '#FFF3D1',
    foilMotif: 'brass_pips',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'club_ovation_fanfare',
  },
  {
    id: 'harbor_gold_fireworks',
    name: 'Lakefront Chrysanthemum Fireworks',
    tagline: 'Long-hang golden willow shells bursting outside marathon tables.',
    priceDollars: 750,
    primaryColorHex: '#FFD97D',
    accentColorHex: '#FF8C42',
    foilMotif: 'chrysanthemum_sparks',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'royal_crown_fanfare',
  },
  {
    id: 'champagne_velvet_cascade',
    name: '1920s Penthouse Champagne Ribbon',
    tagline: 'Silky champagne-gold streamers and warm club spotlight sweep.',
    priceDollars: 1500,
    freeUnlockCondition: 'all_six_parlor_purses',
    primaryColorHex: '#FFE8A3',
    accentColorHex: '#D4A359',
    foilMotif: 'champagne_ribbons',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'club_ovation_fanfare',
  },
  {
    id: 'vintage_press_flashbulbs',
    name: 'Championship Press-Row Flashbulbs',
    tagline: 'Classic broadcast camera flash pops and crisp trophy brass.',
    priceDollars: 2500,
    primaryColorHex: '#FFF8E7',
    accentColorHex: '#E6BE6C',
    foilMotif: 'flashbulb_halos',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'royal_crown_fanfare',
  },
  {
    id: 'emerald_sovereign_fanfare',
    name: 'Emerald & Antique-Gold Royal Salute',
    tagline: 'Racing-emerald & 24k gold bursts reserved for Debt-Free Sovereigns.',
    priceDollars: 5000,
    freeUnlockCondition: 'out_of_the_red',
    primaryColorHex: '#52D19C',
    accentColorHex: '#FFD97D',
    foilMotif: 'emerald_crowns',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'royal_crown_fanfare',
  },
  {
    id: 'grand_slam_skyline_finale',
    name: 'Grand Tour Crown Finale',
    tagline: 'Multi-burst skyline finale celebrating 6-Room Boss Tour mastery.',
    priceDollars: 10000,
    freeUnlockCondition: 'six_boss_crowns',
    primaryColorHex: '#FFE699',
    accentColorHex: '#FF6B6B',
    foilMotif: 'skyline_starburst',
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'royal_crown_fanfare',
  },
] as const;

const STYLE_MAP = new Map<CelebrationStyleId, CelebrationStyleDef>(
  CLUB_CELEBRATION_VAULT_CATALOG.map((s) => [s.id, s]),
);

export function getCelebrationStyleDef(styleId?: CelebrationStyleId | string | null): CelebrationStyleDef {
  if (styleId && STYLE_MAP.has(styleId as CelebrationStyleId)) {
    return STYLE_MAP.get(styleId as CelebrationStyleId)!;
  }
  return CLUB_CELEBRATION_VAULT_CATALOG[0];
}

export function createInitialCelebrationVaultState(): CelebrationVaultState {
  return {
    version: VICTORY_CELEBRATIONS_VERSION,
    equippedStyleId: 'classic_brass_salute',
    ownedStyleIds: ['classic_brass_salute'],
    totalSpentOnCelebrations: 0,
    tier3SpectaclesExperienced: 0,
  };
}

export function normalizeCelebrationVaultState(raw: unknown): CelebrationVaultState {
  const base = createInitialCelebrationVaultState();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;

  if (Array.isArray(rec.ownedStyleIds)) {
    const valid = rec.ownedStyleIds.filter(
      (id): id is CelebrationStyleId => typeof id === 'string' && STYLE_MAP.has(id as CelebrationStyleId),
    );
    base.ownedStyleIds = Array.from(new Set<CelebrationStyleId>(['classic_brass_salute', ...valid]));
  }
  if (
    typeof rec.equippedStyleId === 'string' &&
    base.ownedStyleIds.includes(rec.equippedStyleId as CelebrationStyleId)
  ) {
    base.equippedStyleId = rec.equippedStyleId as CelebrationStyleId;
  }
  if (typeof rec.totalSpentOnCelebrations === 'number' && Number.isFinite(rec.totalSpentOnCelebrations)) {
    base.totalSpentOnCelebrations = Math.max(0, roundChip(rec.totalSpentOnCelebrations));
  }
  if (typeof rec.tier3SpectaclesExperienced === 'number' && Number.isFinite(rec.tier3SpectaclesExperienced)) {
    base.tier3SpectaclesExperienced = Math.max(0, Math.floor(rec.tier3SpectaclesExperienced));
  }
  return base;
}

export interface CareerCelebrationUnlockContext {
  defeatedVenueBosses?: readonly string[];
  unlockedAchievementIds?: readonly string[];
  ledger?: ClubBankLedgerState;
}

function isClubBankLedgerArg(
  arg: ClubBankLedgerState | CareerCelebrationUnlockContext,
): arg is ClubBankLedgerState {
  return Boolean(arg && typeof arg === 'object' && 'accounts' in arg && arg.accounts);
}

/**
 * Automatically grants milestone-earned celebration styles (`champagne_velvet_cascade` on `all_six_parlor_purses`,
 * `emerald_sovereign_fanfare` on `out_of_the_red`, `grand_slam_skyline_finale` when all 6 Room Bosses are defeated).
 * Supports both `(vault, ledger, bossCount) -> { vault, newlyUnlocked }` AND `(vault, { defeatedVenueBosses, unlockedAchievementIds }) -> CelebrationVaultState`.
 */
export function syncCelebrationUnlocksWithCareer(
  vault: CelebrationVaultState,
  careerContext: CareerCelebrationUnlockContext,
): CelebrationVaultState;
export function syncCelebrationUnlocksWithCareer(
  vault: CelebrationVaultState,
  ledger: ClubBankLedgerState,
  defeatedVenueBossCount?: number,
): { vault: CelebrationVaultState; newlyUnlocked: CelebrationStyleDef[] };
export function syncCelebrationUnlocksWithCareer(
  vault: CelebrationVaultState,
  ledgerOrContext: ClubBankLedgerState | CareerCelebrationUnlockContext,
  defeatedVenueBossCount = 0,
): { vault: CelebrationVaultState; newlyUnlocked: CelebrationStyleDef[] } | CelebrationVaultState {
  const next = normalizeCelebrationVaultState(vault);
  const newlyUnlocked: CelebrationStyleDef[] = [];
  const isLedgerCall = isClubBankLedgerArg(ledgerOrContext);
  const unlockedMilestones: readonly string[] = isLedgerCall
    ? Array.isArray(ledgerOrContext.unlockedMilestones)
      ? ledgerOrContext.unlockedMilestones
      : []
    : [
        ...(Array.isArray(ledgerOrContext.ledger?.unlockedMilestones)
          ? ledgerOrContext.ledger.unlockedMilestones
          : []),
        ...(ledgerOrContext.unlockedAchievementIds ?? []),
      ];
  const bossCount = isLedgerCall
    ? defeatedVenueBossCount
    : (ledgerOrContext.defeatedVenueBosses?.length ?? 0);

  for (const style of CLUB_CELEBRATION_VAULT_CATALOG) {
    if (next.ownedStyleIds.includes(style.id) || !style.freeUnlockCondition) continue;
    const earned =
      (style.freeUnlockCondition === 'all_six_parlor_purses' &&
        unlockedMilestones.includes('all_six_parlor_purses')) ||
      (style.freeUnlockCondition === 'out_of_the_red' &&
        unlockedMilestones.includes('out_of_the_red')) ||
      (style.freeUnlockCondition === 'six_boss_crowns' && bossCount >= 6);

    if (earned) {
      next.ownedStyleIds.push(style.id);
      newlyUnlocked.push(style);
    }
  }
  return isLedgerCall ? { vault: next, newlyUnlocked } : next;
}

/**
 * Purchases a Celebration Style using **Debt-Free Earned Career Cash** from `ClubBankLedgerState`.
 * Enforces the Club Vault Rule: players carrying active `bankDebt > 0` must clear their Club Bank marker
 * before spending chips on luxury cosmetics (giving debt payoff a tangible, joyful Career reward!).
 */
export function purchaseCelebrationStyle(
  vault: CelebrationVaultState,
  ledger: ClubBankLedgerState,
  styleId: CelebrationStyleId,
  options?: {
    autoEquip?: boolean;
    minCashReserveAfter?: number;
    worldId?: WorldId;
    defeatedVenueBosses?: readonly string[];
    unlockedAchievementIds?: readonly string[];
  },
): PurchaseCelebrationResult {
  const preSyncedVault =
    options?.defeatedVenueBosses || options?.unlockedAchievementIds
      ? syncCelebrationUnlocksWithCareer(vault, {
          defeatedVenueBosses: options.defeatedVenueBosses,
          unlockedAchievementIds: options.unlockedAchievementIds,
          ledger,
        })
      : normalizeCelebrationVaultState(vault);
  const nextVault = normalizeCelebrationVaultState(preSyncedVault);
  const nextLedger = cloneClubBankLedger(ledger);

  if (!STYLE_MAP.has(styleId)) {
    return {
      ok: false,
      reason: 'unknown_style',
      vault: nextVault,
      ledger: nextLedger,
      pricePaid: 0,
      message: 'Unknown celebration style.',
    };
  }

  const def = STYLE_MAP.get(styleId)!;
  if (nextVault.ownedStyleIds.includes(styleId)) {
    if (options?.autoEquip !== false) {
      nextVault.equippedStyleId = styleId;
    }
    return {
      ok: true,
      reason: 'already_owned',
      vault: nextVault,
      ledger: nextLedger,
      pricePaid: 0,
      message: `${def.name} equipped.`,
    };
  }

  const human = getParticipantAccount(nextLedger, 'human');
  if (human.bankDebt > 0) {
    return {
      ok: false,
      reason: 'active_bank_debt_lock',
      vault: nextVault,
      ledger: nextLedger,
      pricePaid: 0,
      message: `Clear your ${formatClubUsd(human.bankDebt)} Club Bank marker first to unlock Celebration Vault purchases.`,
    };
  }

  if (human.ownCash < def.priceDollars) {
    return {
      ok: false,
      reason: 'insufficient_cash',
      vault: nextVault,
      ledger: nextLedger,
      pricePaid: 0,
      message: `Need ${formatClubUsd(def.priceDollars)} cash (${formatClubUsd(def.priceDollars - human.ownCash)} more).`,
    };
  }

  const minReserve = Math.max(0, roundChip(options?.minCashReserveAfter ?? 0));
  if (roundChip(human.ownCash - def.priceDollars) < minReserve) {
    return {
      ok: false,
      reason: 'below_safety_reserve',
      vault: nextVault,
      ledger: nextLedger,
      pricePaid: 0,
      message: `Keep at least ${formatClubUsd(minReserve)} table buy-in reserve after purchase.`,
    };
  }

  const updatedLedger = setParticipantCash(
    nextLedger,
    'human',
    roundChip(human.ownCash - def.priceDollars),
    options?.worldId,
  );
  nextVault.ownedStyleIds.push(styleId);
  nextVault.totalSpentOnCelebrations = roundChip(
    nextVault.totalSpentOnCelebrations + def.priceDollars,
  );
  if (options?.autoEquip !== false) {
    nextVault.equippedStyleId = styleId;
  }

  return {
    ok: true,
    vault: nextVault,
    ledger: updatedLedger,
    pricePaid: def.priceDollars,
    message: `Unlocked & equipped ${def.name} (${formatClubUsd(def.priceDollars)})!`,
  };
}

export function equipCelebrationStyle(
  vault: CelebrationVaultState,
  styleId: CelebrationStyleId,
): CelebrationVaultState {
  const next = normalizeCelebrationVaultState(vault);
  if (next.ownedStyleIds.includes(styleId)) {
    next.equippedStyleId = styleId;
  }
  return next;
}

/** Computes a room-scaled House Endurance Bonus (`+$25` Park -> `+$250` Velvet) for Tier-3 marathon triumphs! */
export function computeMarathonEnduranceBonus(
  worldId: WorldId,
  elapsedSec: number,
  isBossDethrone = false,
): number {
  const canonicalWorld = resolveWorldId(worldId);
  const baseBuyIn = VENUE_BASE_BUY_IN_BY_WORLD[canonicalWorld] ?? 25;
  // 1x base venue buy-in ($25..$1,000 capped cleanly at $250 endurance bonus, or $50 min on 12+ min epics)
  const raw = Math.min(250, Math.max(25, Math.round((baseBuyIn * 0.5) / 5) * 5));
  if (elapsedSec >= 720 || isBossDethrone) {
    return Math.min(250, raw * 2);
  }
  return raw;
}

function formatDurationBadge(elapsedSec: number): string {
  const cleanSec = Math.max(1, Math.round(elapsedSec));
  if (cleanSec < 60) return `${cleanSec}s hand`;
  const mins = Math.floor(cleanSec / 60);
  const secs = cleanSec % 60;
  return secs >= 10 ? `${mins}m ${secs}s battle` : `${mins}-min battle`;
}

/**
 * Resolves the exact 3-Tier Effort-Scaled Victory Celebration Plan across ALL 8 games:
 * - **Tier 1 (`quick_hand_spark`, `1.15–1.35s`, `0ms` button block):** Blackjack hands, single Hold'em pots, & mid-match hands!
 * - **Tier 2 (`club_match_ovation`, `2.8s`):** Standard `3–8 min` full match wins (Go Fish, Old Maid, Crazy Eights, Blitz 26 War).
 * - **Tier 3 (`grand_marathon_spectacle`, `4.6s` + venue-authentic exterior fireworks/lightshow + Endurance Bonus):**
 *   Full 52-card Classic War conquests, 100-pt Hearts/Moonshot, 100-pt Gin Rummy, Hold'em full-table sweeps, Boss dethrones, or any `>= 8 min` epic!
 */
export function resolveVictoryCelebrationPlan(
  ctx: VictoryEffortContext,
): VictoryCelebrationPlan {
  const canonicalWorld = resolveWorldId(ctx.worldId);
  const venueStaging = VENUE_SPECTACLE_STAGING_BY_WORLD[canonicalWorld];
  const style = getCelebrationStyleDef(ctx.equippedStyleId);
  const gameDef = getGameDef(ctx.gameId);
  const worldDef = getWorldDef(canonicalWorld);
  const elapsedSec = Number.isFinite(ctx.elapsedSec) ? Math.max(0, ctx.elapsedSec) : 0;
  const rounds = Number.isFinite(ctx.roundsOrTurnsPlayed)
    ? Math.max(0, Math.floor(ctx.roundsOrTurnsPlayed!))
    : 0;
  const netWon = Number.isFinite(ctx.netChipsWon) ? Math.max(0, roundChip(ctx.netChipsWon!)) : 0;
  const variantNorm = (ctx.variantId ?? '').toLowerCase();

  // 1. Fast Casino Hands (Blackjack & Non-Finale Hold'em Pots) + Any Intermediate Non-Match-Ending Hand -> TIER 1 QUICK SPARK!
  const isSingleBlackjackHand = ctx.gameId === 'blackjack' && !ctx.isBossDethrone;
  const isRoutineSingleHand = !ctx.isMatchOver && !ctx.isBossDethrone && !ctx.isMassiveTableKnockout;

  if (isSingleBlackjackHand || isRoutineSingleHand) {
    const isNatural21 = ctx.featId === 'blackjack_natural_21';
    const audioEvent: AudioEventId = isNatural21
      ? 'blackjack_natural_21'
      : ctx.gameId === 'poker_holdem'
        ? 'chip_pot_sweep'
        : 'trio_chime';
    const celebrationSoundCue: CelebrationSoundCueId = isNatural21
      ? 'natural_21_shimmer'
      : ctx.gameId === 'poker_holdem'
        ? 'poker_pot_sweep'
        : 'quick_spark_chime';
    const payoutSuffix = netWon > 0 ? ` +${formatClubUsd(netWon)}` : '';
    return {
      tier: 'quick_hand_spark',
      styleId: style.id,
      styleName: style.name,
      gameId: ctx.gameId,
      worldId: canonicalWorld,
      durationMs: isNatural21 ? 1380 : 1150,
      blocksImmediateNextDeal: false,
      skippableAfterMs: 0,
      backdropSpectacleIntensity01: 0,
      foregroundFoilIntensity01: isNatural21 ? 0.35 : 0.18,
      tableSpotlightIntensity01: isNatural21 ? 0.4 : 0.22,
      venueStaging,
      marathonEnduranceBonusDollars: 0,
      audioEvent,
      celebrationSoundCue,
      primaryColorHex: style.primaryColorHex,
      accentColorHex: style.accentColorHex,
      bannerKicker: isNatural21 ? 'NATURAL 21 · 3:2 PAYOUT' : `${gameDef.title.toUpperCase()} HAND WIN`,
      bannerHeadline: `YOU WIN${payoutSuffix}`,
      effortSubline: 'Instant felt settlement — tap Deal anytime.',
    };
  }

  // 2. Detect True Marathon / Landmark Epic Triumph -> TIER 3 GRAND MARATHON SPECTACLE (Exterior Fireworks / Lightshow!)
  const isFullDeckClassicWar =
    ctx.gameId === 'classic_war' &&
    (ctx.featId === 'war_total_conquest' ||
      (!variantNorm.includes('blitz') && (rounds >= 32 || elapsedSec >= 300)) ||
      rounds >= 45);
  const isEpicHeartsOrGinMatch =
    (ctx.gameId === 'hearts' || ctx.gameId === 'gin_rummy') &&
    (elapsedSec >= 360 ||
      rounds >= 4 ||
      ctx.featId === 'shoot_the_moon' ||
      ctx.featId === 'pure_gin');
  const isPokerTableSweep =
    ctx.gameId === 'poker_holdem' && (ctx.isMatchOver || Boolean(ctx.isMassiveTableKnockout));
  const isEightMinuteMarathonAnyGame = elapsedSec >= 480;

  const isTier3Marathon =
    Boolean(ctx.isBossDethrone) ||
    isFullDeckClassicWar ||
    isEpicHeartsOrGinMatch ||
    isPokerTableSweep ||
    isEightMinuteMarathonAnyGame;

  if (isTier3Marathon) {
    const enduranceBonus = computeMarathonEnduranceBonus(
      canonicalWorld,
      elapsedSec,
      Boolean(ctx.isBossDethrone),
    );
    const totalDisplayWin = roundChip(netWon + enduranceBonus);
    const winSuffix = totalDisplayWin > 0 ? ` · +${formatClubUsd(totalDisplayWin)}` : '';
    const kicker = ctx.isBossDethrone
      ? `♛ ROOM BOSS DETHRONED · ${worldDef.name.toUpperCase()}`
      : isFullDeckClassicWar
        ? '52-CARD TOTAL CONQUEST · MARATHON VICTORY'
        : ctx.featId === 'shoot_the_moon'
          ? 'MOONSHOT CHAMPIONSHIP · GRAND FINALE'
          : `${gameDef.title.toUpperCase()} MARATHON CHAMPION`;

    return {
      tier: 'grand_marathon_spectacle',
      styleId: style.id,
      styleName: style.name,
      gameId: ctx.gameId,
      worldId: canonicalWorld,
      durationMs: 4600,
      blocksImmediateNextDeal: true,
      skippableAfterMs: 850,
      backdropSpectacleIntensity01: 1.0,
      foregroundFoilIntensity01: 0.85,
      tableSpotlightIntensity01: 0.95,
      venueStaging,
      marathonEnduranceBonusDollars: enduranceBonus,
      audioEvent: style.audioEvent,
      celebrationSoundCue: 'royal_crown_fanfare',
      primaryColorHex: style.primaryColorHex,
      accentColorHex: style.accentColorHex,
      bannerKicker: kicker,
      bannerHeadline: `CHAMPIONSHIP VICTORY${winSuffix}`,
      effortSubline: `${formatDurationBadge(Math.max(elapsedSec, 480))}${rounds > 0 ? ` · ${rounds} rounds` : ''} · Includes +${formatClubUsd(enduranceBonus)} Marathon Endurance Bonus!`,
    };
  }

  // 3. Standard Full Match Win (Go Fish 13 Books, Old Maid Safe-Out, Crazy Eights Target, Blitz 26 War) -> TIER 2 CLUB OVATION!
  const payoutSuffix = netWon > 0 ? ` · +${formatClubUsd(netWon)}` : '';
  return {
    tier: 'club_match_ovation',
    styleId: style.id,
    styleName: style.name,
    gameId: ctx.gameId,
    worldId: canonicalWorld,
    durationMs: 2850,
    blocksImmediateNextDeal: true,
    skippableAfterMs: 600,
    backdropSpectacleIntensity01: 0,
    foregroundFoilIntensity01: 0.55,
    tableSpotlightIntensity01: 0.72,
    venueStaging,
    marathonEnduranceBonusDollars: 0,
    audioEvent: 'win_ceremony',
    celebrationSoundCue: 'club_ovation_fanfare',
    primaryColorHex: style.primaryColorHex,
    accentColorHex: style.accentColorHex,
    bannerKicker: `${gameDef.title.toUpperCase()} MATCH WINNER`,
    bannerHeadline: `YOU WIN THE MATCH${payoutSuffix}`,
    effortSubline:
      elapsedSec >= 60
        ? `Completed ${formatDurationBadge(elapsedSec)} at ${worldDef.name}.`
        : `Clean table victory at ${worldDef.name}.`,
  };
}
