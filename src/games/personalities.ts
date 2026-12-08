import type { MascotId, Rank, Suit } from '../core/types';
import type { PartnerDecisionPosture } from './adapter';

export interface HumanAiPersonalityProfile {
  id: MascotId;
  archetypeLabel: string;
  strengthSummary: string;
  blindspotSummary: string;
  /** Multiplier on thinking cadence (0.82 = snappy/impulsive, 1.24 = unhurried/deliberate) */
  paceScale: number;
  /** Public-turn memory horizon in Club difficulty (human-like bounded recall) */
  clubMemoryWindow: number;
  /** Small chance to misremember older spoken ranks under pressure */
  clubForgetProb: number;
  /** Gin Rummy: max deadwood at which this character is willing to Knock when stock >= 12 */
  ginEarlyMaxKnockDeadwood: number;
  /** Gin Rummy: late-stock (< 12 cards) max knock deadwood */
  ginLateMaxKnockDeadwood: number;
  /** 0..1 attachment to Kings/Queens/Aces (reluctance to discard or pass away royalty!) */
  faceCardAttachment: number;
  /** 0..1 stubbornness about holding 2-card pairs even when dead/costly */
  pairStubbornness: number;
  /** Weight placed on not feeding opponent pickups in Gin Rummy */
  ginDiscardSafetyWeight: number;
  /** Crazy Eights penalty against burning a Wild 8 early (low = impulsive wild burner; high = hoarder) */
  wildEightConservation: number;
  /** 0..1 tendency to target whoever wronged or led against them recently */
  grudgeFactor: number;
  /** 0..1 appetite for high-variance gambits (Shoot the Moon, Hook x2, riskyJ♦ grabs) */
  gambleAppetite: number;
  /** 0..1 probability of projecting or distrusting a bluff tell */
  bluffSavvy: number;
  /** Number of opening turns where character plays extra polite/passive */
  openingTimidityTurns: number;
  /** Old Maid slot picking habit ('center' | 'edges' | 'tell_strict' | 'contrarian') */
  oldMaidPickHabit: 'center' | 'edges' | 'tell_strict' | 'contrarian';
}

export const MASCOT_AI_PERSONALITIES: Readonly<Record<MascotId, HumanAiPersonalityProfile>> = {
  mochi: {
    id: 'mochi',
    archetypeLabel: 'Impulsive Tempo Instigator',
    strengthSummary: 'Blazing tempo streaks, bold Hook wagers, and fast shedding sprints.',
    blindspotSummary:
      'Impatient—knocks immediately on 9–10 deadwood (vulnerable to undercuts), burns Wild 8s early, and chases shiny J♦ traps.',
    paceScale: 0.82,
    clubMemoryWindow: 4,
    clubForgetProb: 0.14,
    ginEarlyMaxKnockDeadwood: 10,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.15,
    pairStubbornness: 0.25,
    ginDiscardSafetyWeight: 0.65,
    wildEightConservation: 10,
    grudgeFactor: 0.45,
    gambleAppetite: 0.78,
    bluffSavvy: 0.20,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'edges',
  },
  barnaby: {
    id: 'barnaby',
    archetypeLabel: 'Proud Face-Card Skipper',
    strengthSummary: 'Commanding high-rank Books, fearless War leads, and honest table presence.',
    blindspotSummary:
      'Royalty pride—clings to unmelded Kings, Queens, and Aces too long in Gin Rummy and Hearts Pass-3, and fires Aces early in War.',
    paceScale: 1.0,
    clubMemoryWindow: 6,
    clubForgetProb: 0.05,
    ginEarlyMaxKnockDeadwood: 8,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.86,
    pairStubbornness: 0.50,
    ginDiscardSafetyWeight: 0.90,
    wildEightConservation: 28,
    grudgeFactor: 0.35,
    gambleAppetite: 0.52,
    bluffSavvy: 0.10,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'center',
  },
  vesper: {
    id: 'vesper',
    archetypeLabel: 'Over-Clever Trap Architect',
    strengthSummary: 'Sharp 8-turn card tracking, leader-stalking steals, and deceptive decoy tells.',
    blindspotSummary:
      'Gin greed—passes up safe 7–10 pt knocks to hunt pure Gin (+25), and occasionally outsmarts himself suspecting honest tells are traps.',
    paceScale: 1.15,
    clubMemoryWindow: 9,
    clubForgetProb: 0.0,
    ginEarlyMaxKnockDeadwood: 5,
    ginLateMaxKnockDeadwood: 9,
    faceCardAttachment: 0.30,
    pairStubbornness: 0.35,
    ginDiscardSafetyWeight: 1.35,
    wildEightConservation: 42,
    grudgeFactor: 0.62,
    gambleAppetite: 0.66,
    bluffSavvy: 0.85,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'contrarian',
  },
  pip: {
    id: 'pip',
    archetypeLabel: 'Rigid Probability Purist',
    strengthSummary: 'Exact suit/rank counting, lethal Cap-4th snipes, and disciplined deadwood math.',
    blindspotSummary:
      'Textbook predictability—never bluffs and never deviates from raw EV, making his Gin discards and Hearts ducks readable.',
    paceScale: 1.12,
    clubMemoryWindow: 12,
    clubForgetProb: 0.0,
    ginEarlyMaxKnockDeadwood: 7,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.05,
    pairStubbornness: 0.15,
    ginDiscardSafetyWeight: 1.25,
    wildEightConservation: 36,
    grudgeFactor: 0.05,
    gambleAppetite: 0.30,
    bluffSavvy: 0.45,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'tell_strict',
  },
  aldous: {
    id: 'aldous',
    archetypeLabel: 'Knock-Shy Attrition Magistrate',
    strengthSummary: 'Immovable defensive play in Hearts and War; starves opponents of Gin pickups.',
    blindspotSummary:
      'Knock-shy caution—fears undercuts so much he refuses to knock on 5–9 deadwood until the stock runs low, letting bold rivals strike first.',
    paceScale: 1.24,
    clubMemoryWindow: 7,
    clubForgetProb: 0.02,
    ginEarlyMaxKnockDeadwood: 4,
    ginLateMaxKnockDeadwood: 8,
    faceCardAttachment: 0.40,
    pairStubbornness: 0.55,
    ginDiscardSafetyWeight: 1.65,
    wildEightConservation: 45,
    grudgeFactor: 0.15,
    gambleAppetite: 0.14,
    bluffSavvy: 0.35,
    openingTimidityTurns: 1,
    oldMaidPickHabit: 'center',
  },
  bramwell: {
    id: 'bramwell',
    archetypeLabel: 'Stubborn Pair-Hoarding Steward',
    strengthSummary: 'Ironclad pair retention in Go Fish and Old Maid; deep single-suit fortification.',
    blindspotSummary:
      'Sunk-cost pair stubbornness—refuses to break held 2-card pairs in Gin Rummy even when matching outs are dead in the discard pile.',
    paceScale: 1.08,
    clubMemoryWindow: 6,
    clubForgetProb: 0.04,
    ginEarlyMaxKnockDeadwood: 8,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.45,
    pairStubbornness: 0.92,
    ginDiscardSafetyWeight: 1.10,
    wildEightConservation: 34,
    grudgeFactor: 0.40,
    gambleAppetite: 0.34,
    bluffSavvy: 0.25,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'tell_strict',
  },
  rocco: {
    id: 'rocco',
    archetypeLabel: 'Sleeper-Car Wildcard & Grudge Gambler',
    strengthSummary: 'Hoards Wild 8s & action cards for haymakers; fearless Shoot-the-Moon & Hook gambler.',
    blindspotSummary:
      'Tilt & grudges—fixates on paying back whoever stole from him last turn and over-commits to risky Moon runs and hero bluffs.',
    paceScale: 0.94,
    clubMemoryWindow: 6,
    clubForgetProb: 0.08,
    ginEarlyMaxKnockDeadwood: 9,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.50,
    pairStubbornness: 0.35,
    ginDiscardSafetyWeight: 0.75,
    wildEightConservation: 50,
    grudgeFactor: 0.92,
    gambleAppetite: 0.90,
    bluffSavvy: 0.80,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'contrarian',
  },
  clover: {
    id: 'clover',
    archetypeLabel: 'Quiet Listener & Late-Deck Closer',
    strengthSummary: 'Remembers every spoken rank and passed suit, unleashing razor-sharp endgame sweeps.',
    blindspotSummary:
      'Opening timidity—plays overly polite and passive during the first 4 turns, passing up early pressure and plucking outer fan edges when nervous.',
    paceScale: 1.03,
    clubMemoryWindow: 11,
    clubForgetProb: 0.01,
    ginEarlyMaxKnockDeadwood: 6,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.25,
    pairStubbornness: 0.40,
    ginDiscardSafetyWeight: 1.20,
    wildEightConservation: 38,
    grudgeFactor: 0.12,
    gambleAppetite: 0.28,
    bluffSavvy: 0.55,
    openingTimidityTurns: 4,
    oldMaidPickHabit: 'edges',
  },
};

export function getPersonalityProfile(mascotId?: MascotId): HumanAiPersonalityProfile | undefined {
  return mascotId ? MASCOT_AI_PERSONALITIES[mascotId] : undefined;
}

export type CpuDecisionDramaTier = 'snap' | 'consider' | 'big_decision';

export interface CpuDecisionDramaSpec {
  tier: CpuDecisionDramaTier;
  /** Total pre-play deliberation duration before pace multiplier */
  thinkMs: number;
  /** First phase: studying cards in hand; second phase: brief glance up / hesitation before playing */
  glanceUpSplitFrac: number;
  initialPosture: PartnerDecisionPosture;
  hesitationPosture: PartnerDecisionPosture;
  isHeavy: boolean;
  reasonTag: string;
}

export function buildDecisionDramaSpec(
  tier: CpuDecisionDramaTier,
  mascotId: MascotId | undefined,
  reasonTag: string,
  jitter01 = 0.5,
): CpuDecisionDramaSpec {
  const profile = getPersonalityProfile(mascotId);
  const pace = profile?.paceScale ?? 1.0;
  const clampedJit = Math.max(0, Math.min(1, jitter01));

  if (tier === 'snap') {
    return {
      tier: 'snap',
      thinkMs: Math.round((270 + clampedJit * 120) * Math.min(1.08, pace)),
      glanceUpSplitFrac: 1.0,
      initialPosture: 'scanning_cards',
      hesitationPosture: 'scanning_cards',
      isHeavy: false,
      reasonTag,
    };
  }

  if (tier === 'consider') {
    return {
      tier: 'consider',
      thinkMs: Math.round((640 + clampedJit * 290) * pace),
      glanceUpSplitFrac: 0.78,
      initialPosture: 'scanning_cards',
      hesitationPosture: 'idle',
      isHeavy: false,
      reasonTag,
    };
  }

  return {
    tier: 'big_decision',
    thinkMs: Math.round((1360 + clampedJit * 680) * pace),
    glanceUpSplitFrac: 0.62,
    initialPosture: 'thinking_hard',
    hesitationPosture: 'hesitating',
    isHeavy: true,
    reasonTag,
  };
}

/**
 * Helper to pick preferred suit bias when tying in Crazy Eights / Hearts
 */
export function getMascotFavoriteSuit(mascotId?: MascotId): Suit {
  switch (mascotId) {
    case 'barnaby':
    case 'aldous':
      return 'spades';
    case 'vesper':
    case 'mochi':
      return 'hearts';
    case 'rocco':
    case 'pip':
      return 'diamonds';
    case 'bramwell':
    case 'clover':
    default:
      return 'clubs';
  }
}

export function isRoyaltyRank(rank: Rank): boolean {
  return rank >= 11;
}
