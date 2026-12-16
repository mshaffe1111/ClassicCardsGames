import type { MascotId, Rank, Suit } from '../core/types';
import type { PartnerDecisionPosture } from './adapter';

export type PokerArchetype =
  | 'big_stack_bully'
  | 'calling_station'
  | 'trapping_shark'
  | 'broadway_hunter'
  | 'tight_rock'
  | 'pot_odds_pro'
  | 'maniac_trickster'
  | 'honest_recreational'
  | 'flashy_bluffer'
  | 'adaptive_exploiter';

export interface HumanAiPersonalityProfile {
  id: MascotId;
  archetypeLabel: string;
  strengthSummary: string;
  blindspotSummary: string;
  /** Multiplier on thinking cadence (0.80 = hyperactive/impulsive, 1.26 = unhurried/deliberate) */
  paceScale: number;
  /** Public-turn memory horizon in Club difficulty (human-like bounded recall) */
  clubMemoryWindow: number;
  /** Small chance to misremember older spoken ranks under pressure */
  clubForgetProb: number;
  /** Gin Rummy: max deadwood at which this character is willing to Knock when stock >= 12 */
  ginEarlyMaxKnockDeadwood: number;
  /** Gin Rummy: late-stock (< 12 cards) max knock deadwood */
  ginLateMaxKnockDeadwood: number;
  /** 0..1 attachment to Kings/Queens/Jacks/Aces (reluctance to discard or pass away royalty!) */
  faceCardAttachment: number;
  /** 0..1 stubbornness about holding 2-card pairs even when dead/costly */
  pairStubbornness: number;
  /** Weight placed on not feeding opponent pickups in Gin Rummy */
  ginDiscardSafetyWeight: number;
  /** Crazy Eights penalty against burning a Wild 8 early (low = impulsive wild burner; high = hoarder) */
  wildEightConservation: number;
  /** 0..1 tendency to target whoever wronged or led against them recently */
  grudgeFactor: number;
  /** 0..1 appetite for high-variance gambits (Shoot the Moon, Hook x2, risky J♦ grabs) */
  gambleAppetite: number;
  /** 0..1 probability of projecting or distrusting a bluff tell */
  bluffSavvy: number;
  /** Number of opening turns where character plays extra polite/passive */
  openingTimidityTurns: number;
  /** Old Maid slot picking habit ('center' | 'edges' | 'tell_strict' | 'contrarian') */
  oldMaidPickHabit: 'center' | 'edges' | 'tell_strict' | 'contrarian';
  /** Day-1 Poker expansion archetype mapping */
  pokerArchetype: PokerArchetype;
  /** 0..1 Blackjack expansion hit/double-down aggression */
  blackjackGreed: number;
  /** Whether mascot can dual-tail Hollywood (dramatic pause on BOTH monster hands AND bluffs at Club/Master) */
  hollywoodCapable: boolean;
  /** 0..1 strength of adaptive mirroring toward the human player's EMA turn tempo (0.85 for Camille, 0.15 for others) */
  tempoMirrorStrength: number;
  /** 0..1 bias toward fast snap execution on forced/routine decisions */
  routineSnapBias: number;
  /** 0..1 expressiveness in parallel bystander reactions during big table moments */
  bystanderExpressiveness: number;
}

export const MASCOT_AI_PERSONALITIES: Readonly<Record<MascotId, HumanAiPersonalityProfile>> = {
  // Hank — Missouri Mule (Immovable, he/him)
  mochi: {
    id: 'mochi',
    archetypeLabel: 'Stubborn Pair-Guarding Grinder',
    strengthSummary: 'Stubborn early Gin knocks, ironclad pair protection, and immovable grit under pressure.',
    blindspotSummary:
      'Refuses to break held pairs even when matching outs are dead, and knocks at 9–10 deadwood (vulnerable to sharp undercuts).',
    paceScale: 1.04,
    clubMemoryWindow: 4,
    clubForgetProb: 0.14,
    ginEarlyMaxKnockDeadwood: 10,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.35,
    pairStubbornness: 0.88,
    ginDiscardSafetyWeight: 0.95,
    wildEightConservation: 32,
    grudgeFactor: 0.62,
    gambleAppetite: 0.48,
    bluffSavvy: 0.28,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'center',
    pokerArchetype: 'big_stack_bully',
    blackjackGreed: 0.42,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.62,
    bystanderExpressiveness: 0.64,
  },
  // Gus — Berkshire Pig (The Sloppy Gambler, he/him)
  barnaby: {
    id: 'barnaby',
    archetypeLabel: 'Sloppy Gut-Instinct Gambler',
    strengthSummary: 'Fearless Hook wagers, reckless big-pot pushes, and brisk gut-feel momentum.',
    blindspotSummary:
      'Short memory and zero poker face—forgets spoken ranks quickly, splashes loose discards, and telegraphs excitement.',
    paceScale: 0.82,
    clubMemoryWindow: 3,
    clubForgetProb: 0.22,
    ginEarlyMaxKnockDeadwood: 9,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.42,
    pairStubbornness: 0.40,
    ginDiscardSafetyWeight: 0.62,
    wildEightConservation: 18,
    grudgeFactor: 0.48,
    gambleAppetite: 0.88,
    bluffSavvy: 0.14,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'center',
    pokerArchetype: 'calling_station',
    blackjackGreed: 0.86,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.85,
    bystanderExpressiveness: 0.90,
  },
  // Cleo — Charcoal Alley Cat (Alley-Queen Shark, she/her)
  vesper: {
    id: 'vesper',
    archetypeLabel: 'Patient Trap-Setting Shark',
    strengthSummary: 'Sharp 6-turn card tracking, icy Gin discard defense, and lethal slow-played traps.',
    blindspotSummary:
      'Gin greed—passes up safe 6–10 pt knocks hunting pure Gin, and sometimes outsmarts herself suspecting honest tells are bait.',
    paceScale: 1.14,
    clubMemoryWindow: 6,
    clubForgetProb: 0.06,
    ginEarlyMaxKnockDeadwood: 5,
    ginLateMaxKnockDeadwood: 9,
    faceCardAttachment: 0.28,
    pairStubbornness: 0.30,
    ginDiscardSafetyWeight: 1.40,
    wildEightConservation: 44,
    grudgeFactor: 0.65,
    gambleAppetite: 0.62,
    bluffSavvy: 0.88,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'contrarian',
    pokerArchetype: 'trapping_shark',
    blackjackGreed: 0.56,
    hollywoodCapable: true,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.58,
    bystanderExpressiveness: 0.42,
  },
  // Glimmer — Eurasian Magpie (Royal-Card Hoarder, she/her)
  pip: {
    id: 'pip',
    archetypeLabel: 'Royal-Card Treasure Hoarder',
    strengthSummary: 'Relentless collector of Kings, Queens, Jacks, and Aces with sharp opportunistic steals.',
    blindspotSummary:
      'Shiny-card fixation—clings to unmelded royalty far too long in Gin Rummy and Hearts Pass-3, making her high cards readable.',
    paceScale: 0.92,
    clubMemoryWindow: 5,
    clubForgetProb: 0.10,
    ginEarlyMaxKnockDeadwood: 7,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.92,
    pairStubbornness: 0.45,
    ginDiscardSafetyWeight: 1.05,
    wildEightConservation: 30,
    grudgeFactor: 0.42,
    gambleAppetite: 0.58,
    bluffSavvy: 0.38,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'edges',
    pokerArchetype: 'broadway_hunter',
    blackjackGreed: 0.64,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.72,
    bystanderExpressiveness: 0.78,
  },
  // Shelldon — Galapagos Tortoise (The Iron Rock, he/him)
  aldous: {
    id: 'aldous',
    archetypeLabel: 'Knock-Shy Defensive Rock',
    strengthSummary: 'Immovable Hearts penalty dodging, stingy Gin discard safety, and unhurried endurance.',
    blindspotSummary:
      'Knock-shy caution—refuses to knock on 5–9 deadwood early out of undercut fear and holds Wild 8s too long against fast sprinters.',
    paceScale: 1.25,
    clubMemoryWindow: 5,
    clubForgetProb: 0.08,
    ginEarlyMaxKnockDeadwood: 4,
    ginLateMaxKnockDeadwood: 8,
    faceCardAttachment: 0.22,
    pairStubbornness: 0.50,
    ginDiscardSafetyWeight: 1.65,
    wildEightConservation: 46,
    grudgeFactor: 0.15,
    gambleAppetite: 0.14,
    bluffSavvy: 0.34,
    openingTimidityTurns: 1,
    oldMaidPickHabit: 'tell_strict',
    pokerArchetype: 'tight_rock',
    blackjackGreed: 0.16,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.35,
    bystanderExpressiveness: 0.55,
  },
  // Hector — African Elephant (The Iron Memory, he/him)
  bramwell: {
    id: 'bramwell',
    archetypeLabel: 'Iron-Memory Pot-Odds Shark',
    strengthSummary: 'Deepest recall in the cast—remembers nearly every ask, pass, and discard to close sets cleanly.',
    blindspotSummary:
      'Disciplined by-the-odds play—rarely bluffs wildly and can be pushed off balance early by chaotic tempo swings.',
    paceScale: 1.22,
    clubMemoryWindow: 7,
    clubForgetProb: 0.03,
    ginEarlyMaxKnockDeadwood: 6,
    ginLateMaxKnockDeadwood: 9,
    faceCardAttachment: 0.35,
    pairStubbornness: 0.42,
    ginDiscardSafetyWeight: 1.45,
    wildEightConservation: 40,
    grudgeFactor: 0.32,
    gambleAppetite: 0.36,
    bluffSavvy: 0.52,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'tell_strict',
    pokerArchetype: 'pot_odds_pro',
    blackjackGreed: 0.38,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.55,
    bystanderExpressiveness: 0.48,
  },
  // Jinx — Capuchin Monkey (Chaos Trickster, he/him)
  rocco: {
    id: 'rocco',
    archetypeLabel: 'Hyperactive Chaos Trickster',
    strengthSummary: 'Blistering turn tempo, wild-8 suit chaos, fearless Shoot-the-Moon bids, and sharp bluff calls.',
    blindspotSummary:
      'Fierce table grudges and impulsive wild burning—chases payback and risky high-variance swings just to stir trouble.',
    paceScale: 0.80,
    clubMemoryWindow: 4,
    clubForgetProb: 0.15,
    ginEarlyMaxKnockDeadwood: 9,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.25,
    pairStubbornness: 0.22,
    ginDiscardSafetyWeight: 0.68,
    wildEightConservation: 10,
    grudgeFactor: 0.88,
    gambleAppetite: 0.90,
    bluffSavvy: 0.78,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'contrarian',
    pokerArchetype: 'maniac_trickster',
    blackjackGreed: 0.92,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.90,
    bystanderExpressiveness: 0.92,
  },
  // Sunny — Golden Retriever (Zero Poker Face, he/him)
  clover: {
    id: 'clover',
    archetypeLabel: 'Joyful Zero-Poker-Face Friend',
    strengthSummary: 'Upbeat welcoming rhythm, clean honest draws, and zero table grudges.',
    blindspotSummary:
      'Zero poker face and polite opening hesitation—forgets older asks quickly, plays gently for 3 turns, and gives away strong hands.',
    paceScale: 0.88,
    clubMemoryWindow: 3,
    clubForgetProb: 0.20,
    ginEarlyMaxKnockDeadwood: 8,
    ginLateMaxKnockDeadwood: 10,
    faceCardAttachment: 0.35,
    pairStubbornness: 0.45,
    ginDiscardSafetyWeight: 0.78,
    wildEightConservation: 26,
    grudgeFactor: 0.10,
    gambleAppetite: 0.44,
    bluffSavvy: 0.08,
    openingTimidityTurns: 3,
    oldMaidPickHabit: 'edges',
    pokerArchetype: 'honest_recreational',
    blackjackGreed: 0.54,
    hollywoodCapable: false,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.80,
    bystanderExpressiveness: 0.94,
  },
  // Beau — Indian Peacock (The Vain Showboat, he/him)
  peacock: {
    id: 'peacock',
    archetypeLabel: 'Flamboyant Showboat Bluffer',
    strengthSummary: 'Grandstanding Gin sweeps, dramatic high-risk bluffs, and glamorous royalty finishes.',
    blindspotSummary:
      'Vanity and greed—snubs modest early knocks to chase theatrical sweeps and clings to flashy face cards too long.',
    paceScale: 1.12,
    clubMemoryWindow: 5,
    clubForgetProb: 0.10,
    ginEarlyMaxKnockDeadwood: 4,
    ginLateMaxKnockDeadwood: 8,
    faceCardAttachment: 0.82,
    pairStubbornness: 0.35,
    ginDiscardSafetyWeight: 0.92,
    wildEightConservation: 24,
    grudgeFactor: 0.68,
    gambleAppetite: 0.86,
    bluffSavvy: 0.82,
    openingTimidityTurns: 0,
    oldMaidPickHabit: 'edges',
    pokerArchetype: 'flashy_bluffer',
    blackjackGreed: 0.80,
    hollywoodCapable: true,
    tempoMirrorStrength: 0.15,
    routineSnapBias: 0.60,
    bystanderExpressiveness: 0.88,
  },
  // Camille — Veiled Chameleon (The Shifty Opportunist, she/her)
  chameleon: {
    id: 'chameleon',
    archetypeLabel: 'Adaptive Bluffing Opportunist',
    strengthSummary: 'Highest bluff craft in the cast, keen 6-turn tracking, and seamless mid-hand tempo pivots.',
    blindspotSummary:
      'Hangs back on Turn 1 to scan the room and occasionally over-finesses simple spots hunting a sneakier angle.',
    paceScale: 1.08,
    clubMemoryWindow: 6,
    clubForgetProb: 0.05,
    ginEarlyMaxKnockDeadwood: 6,
    ginLateMaxKnockDeadwood: 9,
    faceCardAttachment: 0.24,
    pairStubbornness: 0.30,
    ginDiscardSafetyWeight: 1.38,
    wildEightConservation: 38,
    grudgeFactor: 0.52,
    gambleAppetite: 0.66,
    bluffSavvy: 0.94,
    openingTimidityTurns: 1,
    oldMaidPickHabit: 'contrarian',
    pokerArchetype: 'adaptive_exploiter',
    blackjackGreed: 0.58,
    hollywoodCapable: true,
    tempoMirrorStrength: 0.85,
    routineSnapBias: 0.64,
    bystanderExpressiveness: 0.52,
  },
};

export function getPersonalityProfile(mascotId?: MascotId): HumanAiPersonalityProfile | undefined {
  return mascotId ? MASCOT_AI_PERSONALITIES[mascotId] : undefined;
}

export interface MascotPronouns {
  subject: 'he' | 'she' | 'they';
  object: 'him' | 'her' | 'them';
  possessive: 'his' | 'her' | 'their';
}

const SHE_HER_MASCOTS: ReadonlySet<MascotId> = new Set<MascotId>([
  'vesper',
  'pip',
  'chameleon',
]);

/**
 * Canonical character pronouns across all 10 cast members:
 * - Cleo (vesper), Glimmer (pip), Camille (chameleon): she / her / her
 * - Hank (mochi), Gus (barnaby), Shelldon (aldous), Hector (bramwell),
 *   Jinx (rocco), Sunny (clover), Beau (peacock): he / him / his
 */
export function getMascotPronouns(mascotId?: MascotId): MascotPronouns {
  if (!mascotId) {
    return { subject: 'they', object: 'them', possessive: 'their' };
  }
  if (SHE_HER_MASCOTS.has(mascotId)) {
    return { subject: 'she', object: 'her', possessive: 'her' };
  }
  return { subject: 'he', object: 'him', possessive: 'his' };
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
  const clampedJit = Number.isFinite(jitter01) ? Math.max(0, Math.min(1, jitter01)) : 0.5;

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
    case 'chameleon':
      return 'spades';
    case 'vesper':
    case 'mochi':
      return 'hearts';
    case 'rocco':
    case 'pip':
    case 'peacock':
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
