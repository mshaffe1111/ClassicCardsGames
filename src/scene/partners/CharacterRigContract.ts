import type { CanonicalWorldId, MascotId, TellKind } from '../../core/types';
import type { PartnerDecisionPosture } from '../../games/adapter';
import type { HumanAiPersonalityProfile } from '../../games/personalities';

export type CharacterId =
  | 'sloppy_pig'
  | 'sly_cat'
  | 'elephant'
  | 'golden_retriever'
  | 'mule'
  | 'magpie'
  | 'tortoise'
  | 'monkey'
  | 'peacock'
  | 'chameleon';

export type CharacterExpressionKey =
  | 'idle'
  | 'blink'
  | 'gaze_hand'
  | 'gaze_table'
  | 'tell_signature'
  | 'smug_win'
  | 'busted_groan'
  | 'shock_jolt';

export type CharacterActionKey =
  | 'reach_draw'
  | 'toss_play'
  | 'poker_peek'
  | 'poker_check'
  | 'poker_bet'
  | 'poker_fold'
  | 'tense_clutch'
  | 'win_cheer';

export type AtlasSheetId =
  | 'expr_core'
  | 'expr_react'
  | 'actions_core'
  | 'actions_drama';

export interface AtlasCellRef {
  sheet: AtlasSheetId;
  col: 0 | 1;
  row: 0 | 1;
  /** Normalized UV rect [u0, v0, u1, v1] in top-left image space */
  uvRect: [number, number, number, number];
}

export interface PawSandwichSeatSpec {
  /** Strictly bottom-edge or side-bottom grip — cards NEVER pass through anatomy */
  gripStyle: 'bottom_cradle_paws' | 'bottom_trunk_cradle' | 'one_paw_bottom_hold';
  /** Normalized [x, y] pivot for the bottom-center of the fanned hand inside the character plate */
  cardFanPivotNorm: [number, number];
  /** Card width as fraction of character plate width */
  cardWidthNorm: number;
  /** Total angular fan spread in degrees for a 5-card hand */
  fanSpreadDeg: number;
  /** Fan arc curvature radius (normalized) */
  fanArcRadiusNorm: number;
  /** 0.0 = surgical neatness (Cat), 0.9 = crooked sloppy fan (Pig) */
  irregularity: number;
  /** Optional index bias for a stray sticking-up card (Sloppy Pig signature) */
  strayCardLiftNorm?: number;
  styleNote?: string;
}

export interface CharacterQaMetrics {
  width: number;
  height: number;
  border4pxMaxAlpha: number;
  foregroundCoveragePct: number;
  enclosedLargeHoleCount: number;
  pass: boolean;
}

export interface CharacterScaleLockMetrics {
  /** Canonical head-top & shoulder-width anchor shared across EVERY expression & action cell */
  canonicalEyeLineYNorm: number;
  canonicalHeadWidthNorm: number;
  canonicalWaistBaselineYNorm: number;
  maxHeadScaleDriftPct: number;
  maxHeadCenterDriftPx: number;
}

export interface CharacterMetaV3 {
  schemaVersion: 3;
  id: CharacterId;
  legacyAlias?: MascotId;
  displayName: string;
  title: string;
  species: string;
  badge: string;
  tier: 'starter' | 'unlockable';
  status: 'game_ready' | 'batch_2_pending';
  homeWorldId: CanonicalWorldId;
  accentColor: string;
  primaryTell: TellKind;
  archetype: string;
  pokerArchetype: string;
  files: {
    /** 1024x1024 RGBA whole waist-up idle base (Layer 1) */
    northBase: string;
    /** 1024x1024 RGBA material-gated bottom grip cap (Layer 3) */
    northGripCap: string;
    /** 768x1024 RGBA dedicated chair-free ~55deg 3/4 West seat (mirrors for East) */
    westSeat: string;
    /** 768x1024 RGBA side-seat bottom grip cap */
    westGripCap: string;
    /** 1536x1536 (2x2 of 768x768) full waist-up locked core expressions: idle, blink, gaze_hand, gaze_table */
    exprCoreAtlas: string;
    /** 1536x1536 (2x2 of 768x768) full waist-up locked reactions: tell_signature, smug_win, busted_groan, shock_jolt */
    exprReactAtlas: string;
    /** 1536x1536 (2x2 of 768x768) scale-locked actions: reach_draw, toss_play, poker_peek, poker_check */
    actionsCoreAtlas: string;
    /** 1536x1536 (2x2 of 768x768) scale-locked actions: poker_bet, poker_fold, tense_clutch, win_cheer */
    actionsDramaAtlas: string;
    /** 256x256 RGBA soft-edged portrait bust */
    avatar: string;
  };
  atlases: {
    sheetSize: [number, number];
    cellSize: [number, number];
    stopMotionFps: number;
    expressions: Record<CharacterExpressionKey, AtlasCellRef>;
    actions: Record<CharacterActionKey, AtlasCellRef>;
  };
  scaleLock: CharacterScaleLockMetrics;
  pawSandwich: {
    north: PawSandwichSeatSpec;
    west: PawSandwichSeatSpec;
  };
  eyeCentersNorm: {
    left: [number, number];
    right: [number, number];
  };
  aiProfile: Omit<HumanAiPersonalityProfile, 'id' | 'archetypeLabel' | 'strengthSummary' | 'blindspotSummary'>;
  quips: {
    ask: string;
    draw: string;
    meld: string;
  };
  bundleSizeKb: number;
  fileBytes: Record<string, number>;
  qa: Record<string, CharacterQaMetrics>;
}

export interface RosterManifestEntry {
  id: CharacterId;
  legacyAlias?: MascotId;
  displayName: string;
  title: string;
  species: string;
  archetype: string;
  pokerArchetype: string;
  homeWorldId: CanonicalWorldId;
  status: 'game_ready' | 'batch_2_pending';
  metaPath?: string;
  bundleSizeKb?: number;
}

export interface CharacterRosterManifestV3 {
  schemaVersion: 3;
  generatedBy: string;
  verticalSliceBatch1Ready: CharacterId[];
  batch2Pending: CharacterId[];
  characters: RosterManifestEntry[];
}

export interface DynamicFanCardTransform {
  index: number;
  /** Offset relative to character plate normalized [0..1] */
  xNorm: number;
  yNorm: number;
  /** Clockwise rotation in degrees */
  rotDeg: number;
  widthNorm: number;
  heightNorm: number;
}

export const STOP_MOTION_ACTION_FPS = 11;

const LEGACY_MASCOT_MAP: Readonly<Record<MascotId, CharacterId>> = {
  mochi: 'mule',
  barnaby: 'sloppy_pig',
  vesper: 'sly_cat',
  pip: 'magpie',
  aldous: 'tortoise',
  bramwell: 'elephant',
  rocco: 'monkey',
  clover: 'golden_retriever',
  peacock: 'peacock',
  chameleon: 'chameleon',
};

export function resolveLegacyMascotToCharacterId(mascotId: MascotId): CharacterId {
  return LEGACY_MASCOT_MAP[mascotId];
}

/**
 * Deterministic 1:1 mapping from the game engine's existing PartnerDecisionPosture
 * (src/games/adapter.ts) to our full-waist-up locked 8-state expression contract.
 */
export function mapPostureToExpression(
  posture: PartnerDecisionPosture,
  isBlinking: boolean,
): CharacterExpressionKey {
  if (isBlinking && (posture === 'idle' || posture === 'speaking')) {
    return 'blink';
  }
  switch (posture) {
    case 'scanning_cards':
    case 'thinking_hard':
      return 'gaze_hand';
    case 'hesitating':
    case 'nervous_watch':
      return 'gaze_table';
    case 'confident_lean':
    case 'protective_clutch':
      return 'tell_signature';
    case 'celebrate_nod':
      return 'smug_win';
    case 'caught_groan':
    case 'head_shake_deny':
      return 'busted_groan';
    case 'surprised_jolt':
      return 'shock_jolt';
    case 'speaking':
    case 'idle':
    default:
      return 'idle';
  }
}

/**
 * Computes deterministic, personality-driven card positions for 1..13+ live engine cards
 * cradled from the BOTTOM inside the 3-Layer Paw Sandwich (Layer 2 between northBase & northGripCap).
 */
export function computeDynamicFanLayout(
  spec: PawSandwichSeatSpec,
  cardCount: number,
  seed = 1337,
): DynamicFanCardTransform[] {
  const n = Math.max(0, Math.min(15, Math.floor(cardCount)));
  if (n === 0) return [];
  const cardW = spec.cardWidthNorm;
  const cardH = cardW * (7.0 / 5.0);
  // Scale fan spread naturally for 1..13 cards while staying inside grip bounds
  const countFactor = n <= 1 ? 0 : Math.min(1.28, (n - 1) / 4.0);
  const totalSpread = spec.fanSpreadDeg * countFactor;
  const out: DynamicFanCardTransform[] = [];

  for (let i = 0; i < n; i += 1) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5; // -0.5 .. +0.5
    // Deterministic lightweight PRNG per card slot
    const h = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    const u1 = h - Math.floor(h) - 0.5;
    const h2 = Math.sin((i + 7) * 39.346 + seed * 11.135) * 24634.6345;
    const u2 = h2 - Math.floor(h2) - 0.5;

    const rotDeg = t * totalSpread + u1 * 11.0 * spec.irregularity;
    const strayLift =
      spec.strayCardLiftNorm && n >= 3 && i === Math.floor(n * 0.65)
        ? -spec.strayCardLiftNorm
        : 0;
    const xStep = Math.min(cardW * 0.42, (cardW * 1.55) / Math.max(1, n - 1));
    const xNorm = spec.cardFanPivotNorm[0] + t * xStep * (n - 1);
    // Arch cards upward from bottom pivot so bottom edge sits cleanly INSIDE the bottom grip cap!
    const archDrop = t * t * cardW * 0.42;
    const yNorm =
      spec.cardFanPivotNorm[1] - cardH * 0.48 + archDrop + u2 * 0.022 * spec.irregularity + strayLift;

    out.push({
      index: i,
      xNorm,
      yNorm,
      rotDeg,
      widthNorm: cardW,
      heightNorm: cardH,
    });
  }
  return out;
}

export async function loadCharacterRosterManifest(
  baseUrl = './art/characters/roster_manifest.json',
): Promise<CharacterRosterManifestV3> {
  const res = await fetch(baseUrl);
  if (!res.ok) {
    throw new Error(`Failed to load character roster manifest (${res.status}): ${baseUrl}`);
  }
  return (await res.json()) as CharacterRosterManifestV3;
}

export async function loadCharacterMeta(
  characterId: CharacterId,
  baseDir = './art/characters',
): Promise<CharacterMetaV3> {
  const url = `${baseDir}/${characterId}/meta.json`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load character meta (${res.status}): ${url}`);
  }
  return (await res.json()) as CharacterMetaV3;
}
