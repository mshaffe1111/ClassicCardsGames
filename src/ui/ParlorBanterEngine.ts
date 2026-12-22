import {
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../core/catalog';
import type { GameId, MascotId, Rank, Suit } from '../core/types';
import type { ShowdownCallbackKind } from '../games/BroadcastTelemetryContract';
import { clampMobileBanterText } from '../games/BroadcastTelemetryEngine';

export const MOBILE_ACTIVE_BANTER_MAX_CHARS = 52;
export const AIR_POCKET_REPLY_STAGGER_MS = 850;

export type BanterMaxLengthMode = 'mobile_active' | 'air_pocket' | 'desktop';
export type BanterPriorityTier = 'P0' | 'P1' | 'P2';

export const BANTER_PRIORITY_DWELL_MS: Readonly<Record<BanterPriorityTier, number>> = {
  P0: 2500,
  P1: 1900,
  P2: 1400,
};

export type BanterFrequency = 'chatty' | 'lively' | 'balanced' | 'quiet';

export type BanterTrigger =
  | 'opening_deal'
  | 'thinking_heavy'
  | 'self_insight'
  | 'human_slow_play'
  | 'slow_play_needle'
  | 'gofish_ask_hit_human'
  | 'gofish_robbed_by_human'
  | 'gofish_miss_pond'
  | 'gofish_hook_called'
  | 'go_fish_hook_hit'
  | 'go_fish_hook_miss'
  | 'gofish_book_slammed'
  | 'gofish_cap_fourth'
  | 'gofish_human_miss_go_fish'
  | 'gofish_human_wish'
  | 'gofish_caught_on_line'
  | 'gofish_refill_announce'
  | 'gofish_human_meld'
  | 'gin_discard_taunt'
  | 'gin_snatch_upcard'
  | 'gin_knock_or_gin'
  | 'gin_knock'
  | 'gin_undercut_shock'
  | 'gin_human_pickup'
  | 'gin_human_knock_or_gin'
  | 'gin_undercut'
  | 'hearts_pass_exchange'
  | 'hearts_queen_dumped_on_human'
  | 'hearts_queen_dumped'
  | 'hearts_ate_queen'
  | 'hearts_moon_threat'
  | 'hearts_moon_watch'
  | 'hearts_moon_shot'
  | 'hearts_broken'
  | 'hearts_heavy_dump'
  | 'hearts_jack_diamonds'
  | 'hearts_human_dumped_queen'
  | 'c8_wild_suit_shift'
  | 'c8_draw_two_attack'
  | 'c8_one_card_warning'
  | 'crazy_eights_one_card'
  | 'crazy_human_wild_eight'
  | 'crazy_human_draw_two'
  | 'crazy_human_one_card'
  | 'oldmaid_pluck_suspense'
  | 'oldmaid_pair_relief'
  | 'oldmaid_safe_escape'
  | 'oldmaid_human_paired'
  | 'old_maid_caught'
  | 'war_tie_clash'
  | 'war_pot_swept'
  | 'war_clash'
  | 'war_upset'
  | 'war_stolen_royal'
  | 'war_stolen_royal_won'
  | 'poker_slow_roll'
  | 'poker_bluff_reveal'
  | 'poker_all_in_sweat'
  | 'poker_cooler_clash'
  | 'poker_hero_call'
  | 'blackjack_dealer_bust'
  | 'blackjack_natural_21'
  | 'blackjack_bold_double'
  | 'blackjack_split_action'
  | 'blackjack_table_bust'
  | 'grudge_payback'
  | 'winning_gloating'
  | 'losing_grumble'
  | 'hand_win_celebration'
  | 'hand_loss_groan'
  | 'match_win'
  | 'match_bust'
  | 'human_react_nice_play'
  | 'human_react_no_way'
  | 'human_react_go_fish'
  | 'human_react_bluff_check'
  | 'human_react_good_game'
  | 'human_quick_react_nice_play'
  | 'human_quick_react_no_way'
  | 'human_quick_react_go_fish'
  | 'human_quick_react_bluff_check'
  | 'human_quick_react_good_game';

export type BanterPriorityTrigger = BanterTrigger | `human_quick_react_${string}`;

export interface BanterContext {
  gameId: GameId;
  trigger: BanterTrigger;
  speakerId: string;
  speakerMascot: MascotId;
  targetName?: string;
  targetPlayerId?: string;
  targetMascot?: MascotId;
  otherSeatedRivals?: Array<{ playerId: string; mascotId: MascotId; name: string }>;
  rank?: Rank;
  suit?: Suit;
  pointsDelta?: number;
  handCount?: number;
  stockCount?: number;
  turnNumber?: number;
  isSpeakerLeading?: boolean;
  grudgeCount?: number;
  /** Length & staging discipline: 'mobile_active' (<=52 chars, single-line), 'air_pocket' (2-beat roasts), or 'desktop' (default) */
  maxLengthMode?: BanterMaxLengthMode;
  /** Explicit priority tier override for broadcast scheduling */
  priorityOverride?: BanterPriorityTier;
  /** Buried royal spoils label for Classic War (e.g. "Ace of Spades" / "two Kings") */
  stolenRoyalsLabel?: string;
  /** True when Old Maid is in Classic mode (any of 3 Queens may be odd, not specifically Q♠), or Go Fish Classic (4-card Books vs Club 3-card Trios). */
  isClassicMode?: boolean;
  /** Active Classic War tie-burn house rule (1 = 1-down/1-up; 3 = standard 3-down/1-up). */
  warTieBurnCount?: 1 | 3;
  /** Active Gin Rummy knock limit (0 = Straight Gin / Oklahoma Ace upcard). */
  ginKnockLimit?: number;
  /** True ONLY when Gin Rummy showdown outcome is true Gin or Big Gin (zero deadwood) */
  isGin?: boolean;
  /** True when the Human called Go Fish Hook ×2 and the CPU speaker is reacting as the target/defender */
  hookCallerIsHuman?: boolean;
  /** Normalized 0..1 progress through the current round/match (e.g. War Blitz-26 `roundNumber / 26`). */
  matchProgress?: number;
  /** Explicit temporal stage override ('early' | 'mid' | 'late') derived from matchProgress when omitted. */
  matchStage?: 'early' | 'mid' | 'late';
  /** Hearts trick lead seat id (prevents falsely attributing "on my lead", BUG-040). */
  trickLeadPlayerId?: string;
  /** Hearts trick lead display name (used when a third seat led the trick). */
  trickLeadName?: string;
  /** Hearts trick lead suit (prevents claiming "Spade trap" on an off-suit slough). */
  trickLeadSuit?: Suit;
  /** Actual Hearts penalty points absorbed on this trick (e.g. 13..16 for Q♠ + Hearts, or 2..4 for Heart dumps). */
  trickPenaltyPoints?: number;
  /** Optional pre-authored <= 52-char headline override (e.g. Session-Memory Showdown Callback or mid-trick Q♠ gasp). */
  overrideHeadline?: string;
}

export type BanterRequest = BanterContext;

export interface BanterSpeechLine {
  playerId: string;
  mascotId: MascotId;
  headline: string;
  detail: string;
  tone: 'neutral' | 'positive' | 'warning' | 'celebration';
  text?: string;
  staggerMs?: number;
}

export interface BanterExchangeLine extends BanterSpeechLine {
  text: string;
}

export interface BanterExchange {
  primary: BanterSpeechLine;
  reply?: BanterSpeechLine;
  lines: readonly BanterExchangeLine[];
  speakerId: string;
  headline: string;
  tone: BanterSpeechLine['tone'];
  priority: BanterPriorityTier;
  protectedDwellMs: number;
  maxLengthMode: BanterMaxLengthMode;
  staggerMs?: number;
}

export interface BanterScheduleCandidate {
  speakerId: string;
  priority: BanterPriorityTier;
  protectedDwellMs: number;
  isRoutineTurn?: boolean;
  turnSeq?: number;
}

export interface BanterScheduleDecision {
  accepted: boolean;
  preemptedActive: boolean;
  reason?: string;
}

const P0_PRIORITY_TRIGGERS: ReadonlySet<string> = new Set<string>([
  'hearts_moon_shot',
  'gin_undercut_shock',
  'gin_undercut',
  'war_stolen_royal',
  'war_stolen_royal_won',
  'poker_all_in_sweat',
  'poker_bluff_reveal',
  'poker_cooler_clash',
  'blackjack_natural_21',
  'match_win',
  'match_bust',
  'hand_win_celebration',
  'hand_loss_groan',
]);

const P1_PRIORITY_TRIGGERS: ReadonlySet<string> = new Set<string>([
  'hearts_queen_dumped_on_human',
  'hearts_queen_dumped',
  'hearts_ate_queen',
  'hearts_human_dumped_queen',
  'hearts_jack_diamonds',
  'hearts_moon_watch',
  'hearts_moon_threat',
  'hearts_broken',
  'hearts_heavy_dump',
  'go_fish_hook_hit',
  'go_fish_hook_miss',
  'gofish_hook_called',
  'gofish_book_slammed',
  'gofish_cap_fourth',
  'gofish_caught_on_line',
  'gofish_human_wish',
  'gin_knock',
  'gin_knock_or_gin',
  'gin_human_knock_or_gin',
  'crazy_eights_one_card',
  'c8_one_card_warning',
  'crazy_human_one_card',
  'c8_wild_suit_shift',
  'c8_draw_two_attack',
  'crazy_human_draw_two',
  'old_maid_caught',
  'oldmaid_safe_escape',
  'war_tie_clash',
  'war_pot_swept',
  'war_upset',
  'grudge_payback',
  'poker_slow_roll',
  'poker_hero_call',
  'blackjack_dealer_bust',
  'blackjack_bold_double',
  'blackjack_split_action',
  'blackjack_table_bust',
]);

export function classifyBanterPriority(trigger: BanterPriorityTrigger): BanterPriorityTier {
  if (
    trigger.startsWith('human_quick_react_') ||
    trigger.startsWith('human_react_') ||
    P0_PRIORITY_TRIGGERS.has(trigger)
  ) {
    return 'P0';
  }
  if (P1_PRIORITY_TRIGGERS.has(trigger)) {
    return 'P1';
  }
  return 'P2';
}

export function getProtectedDwellMs(priority: BanterPriorityTier): number {
  return BANTER_PRIORITY_DWELL_MS[priority];
}

const PRIORITY_WEIGHT: Readonly<Record<BanterPriorityTier, number>> = {
  P0: 3,
  P1: 2,
  P2: 1,
};

/**
 * Pure-state, zero-DOM 3-tier priority banter scheduler preventing sub-second bubble
 * clobbering, per-seat spam, and routine turn chatter saturation.
 */
export class BanterPriorityScheduler {
  public static readonly SEAT_COOLDOWN_MS = 6000;

  private active: {
    speakerId: string;
    priority: BanterPriorityTier;
    untilMs: number;
  } | null = null;

  private readonly lastSpokenBySeatMs = new Map<string, number>();
  private lastRoutineTurnSeq: number | null = null;
  private lastSeenTurnSeq: number | null = null;
  private routineAttemptSeq = 0;

  public tryAccept(
    candidate: BanterScheduleCandidate,
    nowMs: number,
    frequency: BanterFrequency,
  ): BanterScheduleDecision {
    const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
    const dwellMs = Number.isFinite(candidate.protectedDwellMs)
      ? Math.max(0, candidate.protectedDwellMs)
      : getProtectedDwellMs(candidate.priority);

    // Expire finished dwell window cleanly before evaluating preemption
    if (this.active && safeNow >= this.active.untilMs) {
      this.active = null;
    }

    // Track routine P2 turn progression upfront so turns skipped due to active dwell or
    // per-seat cooldown still advance the implicit turn counter when turnSeq is omitted.
    const checkRoutineCap =
      candidate.priority === 'P2' &&
      (candidate.isRoutineTurn === true ||
        (candidate.isRoutineTurn !== false && candidate.turnSeq !== undefined));
    let effectiveTurnSeq: number | null = null;
    if (checkRoutineCap) {
      if (candidate.turnSeq !== undefined && Number.isFinite(candidate.turnSeq)) {
        effectiveTurnSeq = Math.trunc(candidate.turnSeq);
        if (
          (this.lastRoutineTurnSeq !== null && effectiveTurnSeq < this.lastRoutineTurnSeq) ||
          (this.lastSeenTurnSeq !== null && effectiveTurnSeq < this.lastSeenTurnSeq)
        ) {
          // New hand / monotonically reset turn counter without explicit clear()
          this.lastRoutineTurnSeq = null;
          this.routineAttemptSeq = effectiveTurnSeq;
        } else {
          this.routineAttemptSeq = Math.max(this.routineAttemptSeq, effectiveTurnSeq);
        }
        this.lastSeenTurnSeq = effectiveTurnSeq;
      } else {
        this.routineAttemptSeq += 1;
        effectiveTurnSeq = this.routineAttemptSeq;
        this.lastSeenTurnSeq = effectiveTurnSeq;
      }
    }

    // Quiet mode suppresses all P2 ambient/routine chatter
    if (candidate.priority === 'P2' && frequency === 'quiet') {
      return { accepted: false, preemptedActive: false, reason: 'quiet_blocks_ambient' };
    }

    // Active dwell protection check
    let preemptedActive = false;
    if (this.active && safeNow < this.active.untilMs) {
      const incomingWeight = PRIORITY_WEIGHT[candidate.priority];
      const activeWeight = PRIORITY_WEIGHT[this.active.priority];
      if (incomingWeight <= activeWeight) {
        return {
          accepted: false,
          preemptedActive: false,
          reason: `active_${this.active.priority.toLowerCase()}_protected`,
        };
      }
      preemptedActive = true;
    }

    // P2 ambient guardrails: per-seat cooldown (>= 6000ms) & routine turn density cap
    if (candidate.priority === 'P2') {
      const lastSeatMs = this.lastSpokenBySeatMs.get(candidate.speakerId);
      if (
        lastSeatMs !== undefined &&
        safeNow >= lastSeatMs &&
        safeNow - lastSeatMs < BanterPriorityScheduler.SEAT_COOLDOWN_MS
      ) {
        return { accepted: false, preemptedActive: false, reason: 'seat_cooldown' };
      }

      if (checkRoutineCap && effectiveTurnSeq !== null) {
        const minTurnGap =
          frequency === 'chatty' ? 2 : frequency === 'lively' ? 3 : 4;
        if (
          this.lastRoutineTurnSeq !== null &&
          effectiveTurnSeq - this.lastRoutineTurnSeq < minTurnGap
        ) {
          return { accepted: false, preemptedActive: false, reason: 'routine_turn_cap' };
        }
        this.lastRoutineTurnSeq = effectiveTurnSeq;
      }
    }

    this.active = {
      speakerId: candidate.speakerId,
      priority: candidate.priority,
      untilMs: safeNow + dwellMs,
    };
    this.lastSpokenBySeatMs.set(candidate.speakerId, safeNow);

    return { accepted: true, preemptedActive };
  }

  /** Resets active line, per-seat cooldowns, and routine turn density tracking (e.g. on hand_over). */
  public clear(): void {
    this.active = null;
    this.lastSpokenBySeatMs.clear();
    this.lastRoutineTurnSeq = null;
    this.lastSeenTurnSeq = null;
    this.routineAttemptSeq = 0;
  }

  /** Immediately expires the active dwell window (e.g. on explicit tap-advance) while keeping cooldowns. */
  public forceExpire(): void {
    this.active = null;
  }

  public getActiveState(): {
    speakerId: string;
    priority: BanterPriorityTier;
    untilMs: number;
  } | null {
    return this.active ? { ...this.active } : null;
  }
}

type ObservationMode = 'swagger' | 'salty' | 'tactical' | 'celebrate';

interface CharacterVoiceBank {
  /** Short muttered hesitation lines while scanning cards on big decisions */
  thinkingHeavy: readonly string[];
  /** Authentic tells revealing how this animal actually plays & their blindspots */
  selfInsights: Readonly<Record<GameId, readonly string[]>>;
  /** Gentle / cheeky needling when the human takes >11s on their turn */
  slowPlayNeedles: readonly string[];
  /** Voice-specific openers for positive / swaggering moments */
  swaggerOpeners: readonly string[];
  /** Voice-specific openers for salty / bad-beat / robbed moments */
  saltyOpeners: readonly string[];
  /** Voice-specific openers for dry / tactical table observations */
  tacticalOpeners: readonly string[];
  /** Voice-specific closers / table tags */
  swaggerClosers: readonly string[];
  saltyClosers: readonly string[];
  tacticalClosers: readonly string[];
  /** Bespoke standalone lines per situation (supports {rankPlural}, {rank}, {card}, {suit}, {target}, {targetPoss}, {delta}) */
  situations: Readonly<Partial<Record<BanterTrigger, readonly string[]>>>;
}

const KNOWN_MASCOT_IDS: ReadonlySet<string> = new Set<MascotId>([
  'mochi',
  'barnaby',
  'vesper',
  'pip',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
  'peacock',
  'chameleon',
]);

function toUint32(seedNum: number): number {
  if (!Number.isFinite(seedNum)) return 0;
  return Math.trunc(Math.abs(seedNum)) >>> 0;
}

/**
 * Pure unsigned 32-bit SplitMix/Murmur3 finalizer so every independent probability gate
 * and list pick stays uncorrelated even when callers reuse the same seed across calls.
 */
function mixSeed(seedNum: number, salt: number): number {
  let h = (toUint32(seedNum) ^ (salt >>> 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function safeIndex(value: number, length: number): number {
  if (length <= 0) return 0;
  return toUint32(value) % length;
}

function indefiniteArticleForNumber(n: number): 'a' | 'an' {
  const abs = Math.abs(Math.trunc(Number.isFinite(n) ? n : 0));
  if (abs === 8 || abs === 11 || abs === 18 || (abs >= 80 && abs <= 89)) {
    return 'an';
  }
  return 'a';
}

function indefiniteArticleForWord(word: string): 'a' | 'an' {
  const trimmed = word.trim();
  if (!trimmed) return 'a';
  const numMatch = /^\d+/.exec(trimmed);
  if (numMatch) {
    return indefiniteArticleForNumber(Number(numMatch[0]));
  }
  if (/^[aeiou]/i.test(trimmed)) {
    return 'an';
  }
  return 'a';
}

function capitalizeFirst(text: string): string {
  if (!text) return text;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function formatSuitShort(suit?: Suit): string {
  if (!suit) return 'a fresh suit';
  return `${getSuitSymbol(suit)} ${capitalizeFirst(suit)}`;
}

function formatStolenRoyals(label?: string): string {
  const clean = (label ?? '')
    .replace(/(\.\.\.|…|\.{2,})+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.!?,:;—-]+|[.!?,:;—-]+$/g, '')
    .trim()
    .replace(/^(?:buried\s+)+/i, '')
    .replace(/^buried$/i, '')
    .replace(/[.!?,:;—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || 'royalty';
}

function formatHeartsTrickPenaltyPts(ctx: BanterContext): number {
  const raw = ctx.trickPenaltyPoints ?? ctx.pointsDelta;
  if (raw !== undefined && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  return ctx.trigger === 'hearts_heavy_dump' ? 2 : 13;
}

function formatHeartsAteLeadPhrase(ctx: BanterContext): string {
  if (ctx.trickLeadPlayerId && ctx.trickLeadPlayerId === ctx.speakerId) {
    return 'on my own lead';
  }
  if (ctx.trickLeadPlayerId && ctx.trickLeadPlayerId === ctx.targetPlayerId) {
    return 'on your lead';
  }
  if (ctx.trickLeadName && !isSecondPersonSubject(ctx.trickLeadName)) {
    return `on ${shortFirstName(ctx.trickLeadName)}’s lead`;
  }
  if (ctx.trickLeadPlayerId?.toLowerCase() === 'human') {
    return 'on that lead';
  }
  return 'on that trick';
}

function formatHeartsTrapStyle(ctx: BanterContext): string {
  return ctx.trickLeadSuit === 'spades' ? 'Spade trap' : 'void dump';
}

function sanitizeTargetName(name?: string): string {
  if (!name) return '';
  return name
    .replace(/(\.\.\.|…|\.{2,})+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.!?,:;—-]+|[\s.!?,:;—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCpuRivalTarget(ctx: BanterContext): boolean {
  if (ctx.targetPlayerId?.trim().toLowerCase() === 'human') return false;
  if (ctx.targetName && isSecondPersonSubject(sanitizeTargetName(ctx.targetName))) return false;
  if (ctx.targetMascot) return true;
  if (!ctx.targetPlayerId) return false;
  return true;
}

function isTableTargetName(targetName?: string, targetMascot?: MascotId): boolean {
  if (targetMascot || !targetName) return false;
  return sanitizeTargetName(targetName).toLowerCase() === 'the table';
}

function formatTargetVocative(targetName?: string, targetMascot?: MascotId): string {
  if (targetMascot) {
    return `, ${getMascotDef(targetMascot).name}`;
  }
  const trimmed = sanitizeTargetName(targetName);
  if (!trimmed) {
    return '';
  }
  if (isSecondPersonSubject(trimmed) || isTableTargetName(trimmed)) {
    return '';
  }
  const display = shortFirstName(trimmed);
  if (isSecondPersonSubject(display)) {
    return '';
  }
  return `, ${display}`;
}

function shortFirstName(name: string): string {
  const clean = sanitizeTargetName(name);
  if (!clean) return 'friend';
  if (isSecondPersonSubject(clean)) return 'you';
  const lower = clean.toLowerCase();
  if (KNOWN_MASCOT_IDS.has(lower)) {
    return getMascotDef(lower as MascotId).name;
  }
  if (/^the\s+/i.test(clean)) {
    return clean;
  }
  const first = (clean.split(/\s+/)[0] || clean).replace(/[.!?,:;]+$/g, '');
  if (!first) return 'friend';
  if (KNOWN_MASCOT_IDS.has(first.toLowerCase())) {
    return getMascotDef(first.toLowerCase() as MascotId).name;
  }
  return first;
}

function resolveDisplayName(name?: string, mascotId?: MascotId): string {
  if (mascotId) return getMascotDef(mascotId).name;
  const clean = sanitizeTargetName(name);
  if (!clean) return 'friend';
  return shortFirstName(clean);
}

/**
 * Formats a grammatical possessive for any table target.
 * Guarantees second-person subjects ("You" / "you") become "your" (never "You’s").
 */
export function formatTargetPossessive(targetName?: string, targetMascot?: MascotId): string {
  if (targetMascot) {
    return `${getMascotDef(targetMascot).name}’s`;
  }
  const trimmed = sanitizeTargetName(targetName);
  if (!trimmed) {
    return 'your';
  }
  if (isSecondPersonSubject(trimmed)) {
    return 'your';
  }
  const display = shortFirstName(trimmed);
  if (isSecondPersonSubject(display)) {
    return 'your';
  }
  return `${display}’s`;
}

function formatTargetObject(targetName?: string, targetMascot?: MascotId): string {
  if (targetMascot) {
    return getMascotDef(targetMascot).name;
  }
  const trimmed = sanitizeTargetName(targetName);
  if (!trimmed) {
    return 'you';
  }
  if (isSecondPersonSubject(trimmed)) {
    return 'you';
  }
  return shortFirstName(trimmed);
}

const CHARACTER_VOICES: Readonly<Record<MascotId, CharacterVoiceBank>> = {
  // 1. Hank — Missouri Mule (Immovable, he/him)
  mochi: {
    thinkingHeavy: [
      'Hold on. Let me square these cards up first.',
      'Ain’t moving till I check this play twice.',
      'Easy now. Don’t rush a mule on a tight hand.',
      'Hmm. Somebody’s trying to pry me off this rank.',
      'Give me a second—this hoof don’t drop careless cards.',
      'Wait. Let me chew on this play a beat.',
    ],
    selfInsights: {
      go_fish: [
        'Once I lock onto a pair, I guard it with both hooves. Good luck prying it loose.',
        'I don’t chase fancy decoys. Show me a match and I’ll plant my heels right on it.',
        'Keep poking at my hand and I’ll poke right back till the pond runs dry.',
      ],
      gin_rummy: [
        'Ten deadwood? Nine deadwood? Close enough. I knock the second my hooves hit the wood.',
        'Call me stubborn, I don’t split held pairs—even if the other two are buried dead.',
        'Folks hold out for fancy zero-point Gin and get stomped while they wait.',
      ],
      hearts: [
        'Plant your feet, keep your pairs tight, and let the hotheads fight over the Queen.',
        'Try dumping penalty points on me and I’ll remember who threw ’em next hand.',
        'Don’t need tricks to win Hearts—just need a thick hide and low cards.',
      ],
      poker_holdem: [
        'Big stack beats fancy stories. Push clay when the board’s dry and watch folks fold.',
        'Don’t chase gutshots with half your stack—wait for real iron, then lean heavy.',
        'Try bluffing me off top pair and you’ll be buying back in before dessert.',
      ],
      blackjack: [
        'Stand on hard seventeen and let the House cook itself past twenty-one.',
        'Double down on eleven against a weak upcard—no reason to get bashful there.',
        'Never buy insurance unless you enjoy handing free chips to the felt.',
      ],
      crazy_eights: [
        'I hang onto my Wild Eights till I’m boxed into a fence corner.',
        'Give me Hearts when I flip the suit—steady ground, zero drama.',
        'Try speeding past me and you’ll run straight into a pair I wouldn’t budge off.',
      ],
      old_maid: [
        'Dead center of the fan. Same spot every time—ain’t chasing anyone’s bait.',
        'Wave an edge card in my face all day. I’m still pulling right from the middle.',
        'Hold your nerve, grip your cards low, and don’t twitch when they reach.',
      ],
      classic_war: [
        'Step up and trade blows—I ain’t backing off a War tie for nobody.',
        'No hiding behind tricks in War. Put heavy iron down and see who flinches.',
        'You want my stack? You’re gonna have to drag it through the mud first.',
      ],
    },
    slowPlayNeedles: [
      'Take your time, pal. I’ve stood in one spot for six hours before.',
      'You gonna play a card, or are we waiting for hay season?',
      'Staring at ’em won’t make those cards any prettier.',
      'Any day now—my hooves are starting to take root under this table.',
      'Make a move already. Even a mule moves quicker than that.',
      'Long pause like that usually means you’re stuck with junk.',
    ],
    swaggerOpeners: [
      'Stamped solid—',
      'Told ya I ain’t budging:',
      'Right where I wanted it—',
      'Hmph. Clean as fence wire:',
      'Try moving me off that—',
      'Dead to rights:',
      'Locked down tight—',
      'That’s mule work right there:',
    ],
    saltyOpeners: [
      'Hey—watch the hooves,',
      'Hmph. Lucky grab—',
      'Alright, now my ears are pinned back:',
      'You snuck one past me there—',
      'Don’t get used to pulling that off:',
      'Stubbornness bit me on that one—',
      'Rough break on the felt:',
      'Fine. Take it—for now:',
    ],
    tacticalOpeners: [
      'Holding my ground here:',
      'No freebies from this seat—',
      'Keeping these pairs nailed shut:',
      'Slow and heavy across the felt—',
      'Testing your fence line here:',
      'Not giving an inch—',
      'Steady hoof on the table:',
      'Let’s see if you budge:',
    ],
    swaggerClosers: [
      'try prying that loose now.',
      'planted solid and staying put.',
      'that’s how you hold a table.',
      'no fancy dance required.',
      'put that on my side of the fence.',
      'ain’t nobody pushing me off this lead.',
    ],
    saltyClosers: [
      'I ain’t forgetting who pulled that.',
      'still not folding—deal on.',
      'next turn I’m kicking back twice as hard.',
      'enjoy it while your luck holds.',
      'you moved me an inch, not a mile.',
      'don’t expect that door open twice.',
    ],
    tacticalClosers: [
      'your move—let’s see what you got.',
      'ball’s on your side of the wood.',
      'no shortcuts from here.',
      'push back if you think you can.',
      'let’s keep this honest.',
      'show me your nerve.',
    ],
    situations: {
      opening_deal: [
        'Fresh deck, solid wood. Deal ’em out—I ain’t going nowhere.',
        'Hay stalk’s set, hooves are planted. Let’s play cards.',
        'Don’t expect me to blink first. Lay ’em down.',
      ],
      gofish_ask_hit_human: [
        'Hand over those {rankPlural}. Knew you were sitting on ’em.',
        'Quit stalling and slide those {rankPlural} across.',
      ],
      gofish_robbed_by_human: [
        'Hands off my {rankPlural}! I was building a wall with those.',
        'Hmph. Fine—take the {rankPlural}. I’m taking ’em back next turn.',
      ],
      gofish_miss_pond: [
        'Dry pond. Still ain’t budging off my spot.',
        'No {rankPlural} over there? Fine, I’ll dig one out myself.',
      ],
      gofish_hook_called: [
        'Hook’s down on {rankPlural}. Double stakes—let’s see who blinks.',
        'Planting both hooves on {rankPlural}. Pay up double.',
      ],
      gofish_book_slammed: [
        'Stamped down solid—{rankPlural} locked in. Try budging that.',
        'Full set of {rankPlural}. Heavy as an anvil.',
      ],
      gofish_cap_fourth: [
        'Stamped the fourth {rank} right on top of that Trio—solid iron now.',
        'Hoof down! That fourth {rank} just sealed the whole set for good.',
        'Capped that Trio with the fourth {rank}—ain’t nobody budging that stack.',
      ],
      gofish_human_miss_go_fish: [
        'Nope. Go Fish—pond’s sitting right in front of ya.',
        'Ain’t got a single one. Go Fish, pal.',
      ],
      gofish_human_wish: [
        'Pulled your own wish straight off the pond? Hmph. Stubborn luck.',
        'Oh, come on—nobody gets that lucky twice in a row.',
      ],
      gofish_refill_announce: [
        'Hand’s empty, back to the pond. Fresh haul coming up.',
        'Out of ammo—reloading straight from the pile.',
      ],
      gofish_human_meld: [
        'Nice stack you laid down. Still ain’t rattling me.',
        'Alright, that’s a solid set. Don’t get too proud of it.',
      ],
      oldmaid_pluck_suspense: [
        'Right down the middle of {targetPoss} fan. Ain’t falling for edge bait.',
        'Hold still. I’m grabbing dead center and living with it.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} and dropped ’em clean. Feels sturdy.',
        'Pair off the books. One step farther from that Old Maid.',
      ],
      oldmaid_safe_escape: [
        'Clean escape. Never broke a sweat.',
        'Dodged the Queen without budging an inch.',
      ],
      oldmaid_human_paired: [
        'You paired off again? Keep that Queen away from my side.',
        'Clean match. Table’s getting mighty tight now.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight down. We’re playing {suit} whether you like it or not.',
        'Had to crack the Eight out. Switching to {suit}—deal with it.',
      ],
      c8_draw_two_attack: [
        'Eat {delta} extra cards. That oughta slow you down.',
        'Draw {delta}. Consider that a mule kick across the felt.',
      ],
      c8_one_card_warning: [
        'One card left. Try stopping me before the gate shuts.',
        'Last card in my hoof. Better have a stopper ready.',
      ],
      crazy_human_wild_eight: [
        'Switching suits on me? Hmph. I’ll wait you out.',
        'Flashy Eight. Let’s see if your new suit holds up.',
      ],
      crazy_human_draw_two: [
        'Stacking extra cards on me? Now my ears are pinned flat.',
        'Fine, I’ll draw ’em. You’re gonna regret feeding my hand.',
      ],
      crazy_human_one_card: [
        'Down to one card? Not on my watch—hold on.',
        'One card left over there? Nobody hand ’em an easy exit.',
      ],
      gin_discard_taunt: [
        'Tossing {card} onto the wood—doubt it fits your fence.',
        'Dropping {card} cold. Try building a run off that.',
      ],
      gin_snatch_upcard: [
        'You tossed {card} right into my hooves? Don’t mind if I do.',
        'Picking up {card} off the pile. Thanks for the timber.',
      ],
      gin_knock_or_gin: [
        'Knocking right here. Lay ’em flat—ain’t waiting around for perfection.',
        'Hoof on the wood! Count your deadwood and weep.',
        'Iron melds locked tight—lay your hand flat and settle up!',
      ],
      gin_undercut_shock: [
        'Undercut?! Walked straight into a fence post on my own knock.',
        'Hmph. Knocked too quick and paid for it. Fair hit.',
      ],
      gin_human_pickup: [
        'Snatched my discard, huh? Noted. Cupboard’s shut now.',
        'Oh, you wanted that one? Don’t expect another gift like it.',
      ],
      gin_human_knock_or_gin: [
        'Beat me to the knock, did ya? Let’s see if your math holds.',
        'Alright, lay ’em down—maybe I’ve got an undercut waiting.',
      ],
      gin_undercut: [
        'Undercut!! Thought you could knock on a mule and walk away?',
        'Boom—undercut! That’s why you don’t test an immovable hand.',
      ],
      hearts_pass_exchange: [
        'Three heavy cards sliding your way. Don’t say I didn’t warn ya.',
        'Passing three straight off my hooves—keep your guard up.',
      ],
      hearts_queen_dumped_on_human: [
        'Thirteen points of Queen of Spades, parked right on {targetPoss} porch.',
        'She didn’t fit my hand—looks much better on {targetPoss} trick.',
      ],
      hearts_ate_queen: [
        'Ate the Queen of Spades. Hmph. Somebody’s getting paid back for that.',
        'Thirteen points right to the ribs. Still standing, though.',
      ],
      hearts_moon_threat: [
        'Hold up—somebody’s hoarding every Heart on the table. Shut it down.',
        'Watch that stack—nobody lets a Moon run walk past my seat.',
      ],
      hearts_broken: [
        'Hearts are cracked open now. Gloves off.',
        'First Heart hits the wood—now the real hauling starts.',
      ],
      hearts_jack_diamonds: [
        'Ten bonus points off the Jack of Diamonds. Solid day’s work.',
        'Scooped that Jack clean—shaves ten right off the slate.',
      ],
      hearts_human_dumped_queen: [
        'You dropped the Queen on me?! Oh, we ain’t done yet.',
        'Thirteen points straight into my lap. Keep your chin up next trick.',
      ],
      war_tie_clash: [
        'Deadlock on {rankPlural}! Three down—let’s see who breaks first.',
        'War! Plant your heels and flip the heavy one.',
      ],
      war_pot_swept: [
        'Hauling all {delta} cards straight to my side of the barn.',
        'Mine. Every last card in that pile stays put.',
      ],
      war_clash: [
        'Card meets card—let’s see whose iron’s heavier.',
        'Square up! No dodging in a straight flip.',
      ],
      war_upset: [
        'You beat my heavy card on a tiebreaker? Stubborn luck.',
        'Alright, you took that pile. Next flip’s mine.',
      ],
      grudge_payback: [
        'Told ya I don’t forget. Consider that debt settled.',
        'You kicked my fence last turn—here’s the kick back.',
      ],
      winning_gloating: [
        'Out front and dug in deep. Good luck budging this lead.',
        'Steady grinding beats flashy noise every time.',
      ],
      losing_grumble: [
        'Down on the slate, not out of the fight. Deal the next one.',
        'Cards ran dry for a minute—my heels are still planted.',
      ],
      hand_win_celebration: [
        'Took it the boring way. Still pays the same.',
        'You tried cute; plain and stubborn won the hand.',
      ],
      hand_loss_groan: [
        'Alright, you earned that hand. Shuffle ’em—I’m not moving.',
        'Walked right into that one. Deal again.',
      ],
      human_react_nice_play: [
        'Much obliged. Try matching it next turn.',
        'Solid recognizes solid. Your move, pal.',
      ],
      human_react_no_way: [
        'Believe it, pal. Cards don’t sugarcoat.',
        'Way. Better pull up a heavier chair.',
      ],
      human_react_go_fish: [
        'Yeah, yeah, I hear ya. Heading for the pond.',
        'Go Fish yourself next turn—watch me.',
      ],
      human_react_bluff_check: [
        'No bluff here. Call it and find out.',
        'Think I’m faking? Step up and test my poker face.',
      ],
      human_react_good_game: [
        'Good game, friend. Pull up a chair anytime.',
        'Fair match and honest cards. Can’t ask for better.',
      ],
      war_stolen_royal: [
        'Buried {stolenRoyals} right under that War pile?! Highway robbery on open wood!',
        '{StolenRoyals} swept straight off the burn! My hooves are bolted to the floor!',
      ],
      war_stolen_royal_won: [
        'Ha! Swept {stolenRoyals} straight off the burn pile—heavy spoils belong in my stack!',
        'Buried {stolenRoyals} dragged right to my side of the wood! Try prying those back!',
      ],
      hearts_moon_watch: [
        'Hold up—somebody’s sweeping every point card mid-hand! Plant your feet and block ’em!',
        'Watch that stack—let ’em sweep every point card and they haul the whole Moon off the wood!',
      ],
      hearts_moon_shot: [
        'Shot the whole Moon clean?! Twenty-six points straight to my ribs—well hauled!',
        'Every last Heart swept right under our noses! Ain’t even mad—that takes grit!',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} straight off the pond on my own wish! Stubborn luck pays!',
        'Fished {rankPlural} right off the top! Told ya the pond owes a steady hand!',
      ],
      go_fish_hook_hit: [
        'Hook landed square on {rankPlural}! Double points stamped right onto the wood!',
        'Called the Hook and nailed it—pay double and don’t argue with a mule!',
      ],
      go_fish_hook_miss: [
        'Whiffed the Hook on {rankPlural}. Hmph—cost me double, still ain’t folding!',
        'Dry Hook! Took a bruise on the wager—deal on, I’m digging right back in!',
      ],
      old_maid_caught: [
        'Stuck holding the Old Maid! Hmph—somebody slipped that Queen right past my hooves!',
        'Left with the lone Queen of Spades. Rough fence post to run into!',
      ],
      match_win: [
        'Start to finish—never once had to leave my chair.',
        'Whole match, zero fireworks. You’re buying the next round.',
      ],
      match_bust: [
        'Can’t argue with that scoreboard. Shuffle fresh and run it back.',
        'Beat me square at the wire. Honest cards, fair beating.',
      ],
      poker_slow_roll: [
        'Holding the nuts for ten seconds before flipping? Quit milking it and drag the pot!',
        'Slow-rolling a mule is bold business—next hand I’m calling down every street!',
      ],
      poker_bluff_reveal: [
        'Seven-high air and you still folded?! Hmph—even a stubborn mule packs a surprise!',
        'Flashing pure stone-cold bluff across the felt! Didn’t flinch an ear!',
      ],
      poker_all_in_sweat: [
        'Whole stack pushed past the line! Plant both hooves and let the river speak!',
        'All-in on the wood—no backing up, no folding out, flip the last card!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted straight past twenty-one! Stand pat and collect the clay!',
        'House went bust cleanly! Patience beats greed at the Blackjack rail!',
      ],
      blackjack_natural_21: [
        'Ace and paint right off the deal—Natural 21! Stamp that payout solid!',
        'Blackjack on the nose! Two cards, twenty-one flat, zero sweat!',
      ],
    },
  },

  // 2. Gus — Berkshire Pig (The Sloppy Gambler, he/him)
  barnaby: {
    thinkingHeavy: [
      'Hang on—don’t bump my elbow, I got donut glaze on these corners!',
      'Wait, wait—did you just play that, or was that last hand?',
      'Hmm—play it smart, or swing wild? Yeah, swinging wild.',
      'Hold everything! Even I didn’t expect this spot!',
      'One sec—let me unstick these two cards real quick.',
      'Big choice right here! Flipping a mental coin on this one.',
    ],
    selfInsights: {
      go_fish: [
        'Remember what somebody asked four turns ago? Ha! I barely remember what I ate for lunch!',
        'If my gut says you got my card, I’m slamming the Hook down—double or nothing, baby!',
        'I play loud, I play fast, and yeah, sometimes a card sticks up crooked in my fan.',
      ],
      gin_rummy: [
        'Nine deadwood? Close enough! Slam the wood and let’s see who gets lucky!',
        'Look, counting every discard makes my head hurt—I just toss whatever smells cold.',
        'Wait, was I supposed to keep that card safe from you? Oops!',
      ],
      hearts: [
        'If I’ve got big Hearts, why duck when you can try shooting the whole Moon?!',
        'Sure, I eat twenty points sometimes—but when the big splash hits, everybody screams!',
        'Safe play is boring! Pass the snacks and let’s make this trick spicy!',
      ],
      poker_holdem: [
        'Fold suited connectors?! No chance—my gut says this flop’s got fireworks written all over it!',
        'I’m calling to see the turn, and yeah, probably the river too—don’t judge me!',
        'Big pots beat boring folds every single night of the week!',
      ],
      blackjack: [
        'Double down on ten, split eights, and pray for a face card—that’s my whole book!',
        'Standing on sixteen feels cowardly; hit me and let’s see if luck’s awake!',
        'Nothing tastes sweeter than watching the Dealer bust with a giant bet out front!',
      ],
      crazy_eights: [
        'Hold onto a Wild Eight? No way—I fire those babies off the second things get interesting!',
        'Spades is my lucky suit! Wait, or was it Hearts? Eh, Spades feels lucky today!',
        'Give me Draw-Twos and big swings—if I crash, I crash spectacularly!',
      ],
      old_maid: [
        'Right out of the middle! My hooves are way too jumpy to overthink the edges.',
        'Bluff? Me?! Haha, look at my face—I couldn’t hide a sneeze, let alone the Queen!',
        'If my snout wiggles when you hover over my hand, uh—ignore that!',
      ],
      classic_war: [
        'Ace in hand? Slam it on the table! Why save dessert when you can eat it first?!',
        'Big cards right out the gate! If we hit a War, my gut’ll pull a miracle off the top!',
        'Fast flips, big piles, zero brakes—that’s Gus-style War!',
      ],
    },
    slowPlayNeedles: [
      'Come on, come on! My coffee’s getting cold and my donut’s already gone!',
      'You’re thinking so hard I can smell smoke from over here!',
      'Just go with your gut! Look how great it works for me—mostly!',
      'Your turn already! Toss it out, live a little!',
      'Hey, you’re staring at that card like it owes you rent!',
      'Any second now, pal—I’m gonna forget whose turn it is!',
    ],
    swaggerOpeners: [
      'BOOM! Pure gut instinct—',
      'Ha! Told ya I felt lucky—',
      'Splash it on the felt:',
      'Oh yeah, baby—',
      'Who needs counting?!',
      'Donut luck strikes again—',
      'Jackpot right here:',
      'Called it with my belly—',
    ],
    saltyOpeners: [
      'Aw, come ON—',
      'Wait, how’d you read my snout?!',
      'Hey! My crooked card gave it away, didn’t it?!',
      'Oof, right in the bacon—',
      'Bah, my gut lied to me!',
      'Well that blew up in my face:',
      'Robbed while I was grabbing a snack—',
      'Hey, rude! Totally rude—',
    ],
    tacticalOpeners: [
      'Alright, going with my gut:',
      'Watch this splash—',
      'Zero math, pure instinct:',
      'Let’s shake this table up—',
      'Feeling bold on this one:',
      'Tossing it out there hot—',
      'Tossing chips and trusting my gut:',
      'Here goes nothing—',
    ],
    swaggerClosers: [
      'didn’t even have to count!',
      'try beating pure pig luck!',
      'pass the powdered donuts!',
      'boom—stack it on my pile!',
      'my gut never misses—well, hardly ever!',
      'now THAT’S how you splash a pot!',
    ],
    saltyClosers: [
      'eh, I’ll win it all back double next turn!',
      'zero poker face strikes again!',
      'wait—what card did you just take? Already forgot!',
      'laugh now, my next hunch is huge!',
      'okay, THAT stung a little!',
      'I swear my snout twitched by accident!',
    ],
    tacticalClosers: [
      'your turn—hit me with your best shot!',
      'let’s keep this party loud!',
      'bet you didn’t expect THAT!',
      'throw something fun back!',
      'no boring plays allowed!',
      'let’s see if your luck beats mine!',
    ],
    situations: {
      opening_deal: [
        'Donut crumbs brushed off—mostly! Deal ’em fast, I’m feeling lucky!',
        'Fresh cards, zero plan, 100% gut instinct. Let’s go!',
        'I already like this hand—wait, I haven’t even looked yet!',
      ],
      gofish_ask_hit_human: [
        'BOOM! Hand over those {rankPlural}—my gut nailed it!',
        'Ha! Knew you were sitting on {rankPlural}! Pass ’em over!',
      ],
      gofish_robbed_by_human: [
        'Hey! You took my {rankPlural}! Wait—was I holding those? Oh right, yeah!',
        'Aw man, my {rankPlural}! My snout totally gave it away, didn’t it?',
      ],
      gofish_miss_pond: [
        'Bah, fishing again! Hand me a pond card and a napkin.',
        'No {rankPlural}? Eh, the pond’s got the good stuff anyway!',
      ],
      gofish_hook_called: [
        'HOOK ON {rankPlural}!! All-in gut call—double points, baby!',
        'Slamming the Hook on {rankPlural}! Go big or go hungry!',
      ],
      gofish_book_slammed: [
        'BOOM! Set of {rankPlural}—didn’t even count, just felt lucky!',
        'Slammed those {rankPlural} right down! Powdered sugar and victory!',
      ],
      gofish_cap_fourth: [
        'CHERRY ON TOP!! Slapped the fourth {rank} right onto that Trio—bonus feast!',
        'Boom! Capped that Trio with the last {rank}—extra frosting on the score!',
        'BAM! Fourth {rank} landed straight on the stack—save me a victory donut!',
      ],
      gofish_human_miss_go_fish: [
        'Haha, Go Fish! Swim on over to the pond, pal!',
        'Nope! Fresh out—Go Fish, baby!',
      ],
      gofish_human_wish: [
        'NO WAY! You fished your wish?! That’s MY move!',
        'Right off the pond?! Okay, even my gut respects that!',
      ],
      gofish_refill_announce: [
        'Out of cards! Scoop me a fresh handful from the pond!',
        'Empty hooves—time for seconds from the middle!',
      ],
      gofish_human_meld: [
        'Sweet book! Leave some points for the rest of us!',
        'Big slam! Okay, now I gotta splash back twice as hard!',
      ],
      oldmaid_pluck_suspense: [
        'Going straight into the middle of {targetPoss} fan—eyes half closed!',
        'Eeny, meeny, gut-instinct—gimme THAT one!',
      ],
      oldmaid_pair_relief: [
        'OH YEAH! Matched {rankPlural}! See? Lucky crumbs!',
        'Pair of {rankPlural} down! Dodged disaster like a pro!',
      ],
      oldmaid_safe_escape: [
        'Whew!! Dodged the Old Maid! Nearly dropped my glazed donut!',
        'Safe! Haha, not today, spooky Queen!',
      ],
      oldmaid_human_paired: [
        'Another pair for you?! Stop shrinking the fan, you’re making me sweat!',
        'Nice match! Wait—that means the Queen’s closer to ME!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Boom—we’re riding {suit} now, hold on tight!',
        'Drop the Eight! Changing gears to {suit}—try keeping up!',
      ],
      c8_draw_two_attack: [
        'Splash! Eat {delta} cards—consider it a buffet!',
        'Draw {delta}, friend! Hope you brought a big appetite!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Oh man, don’t look at my face—I’m totally winning!',
        'Last card! Sound the dinner bell, Gus is almost out!',
      ],
      crazy_human_wild_eight: [
        'Sneaky Eight! Wait—what suit are we playing again?',
        'Hey! I was just getting cozy in the old suit!',
      ],
      crazy_human_draw_two: [
        'Aw, extra cards?! Now my hand’s too fat for my hooves!',
        'Oof! Guess I’m eating cardboard for lunch too!',
      ],
      crazy_human_one_card: [
        'One card?! Somebody drop a Draw-Two before they run away!',
        'Hold everything—one card over there! Panic mode!',
      ],
      gin_discard_taunt: [
        'Tossing {card} into the pile—hope that doesn’t bite me!',
        'Dropping {card}! Eh, looked cold to me—don’t grab it!',
      ],
      gin_snatch_upcard: [
        '{card} sitting right on top? Yoink! Don’t mind if I snack on that!',
        'Handing me {card}?! You’re spoiling me over here!',
      ],
      gin_knock_or_gin: [
        'KNOCK-KNOCK!! Lay ’em down—low deadwood is practically perfection!',
        'Bam! Knocking right now before I forget what I’m holding!',
        'BOOM!! Melds locked solid—lay ’em flat and count the damage!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! Wait, how’d you beat my knock?! My gut is fired!',
        'Oof—face-planted right into an undercut! Haha, good trap!',
      ],
      gin_human_pickup: [
        'Wait, you wanted the card I just threw?! Whoops! My bad!',
        'Hey, give that back—I didn’t think you’d actually use it!',
      ],
      gin_human_knock_or_gin: [
        'Knocking already?! Hold on, let me count—uh, yeah, that’s a lot of deadwood.',
        'Caught me mid-snack! Let’s see the damage!',
      ],
      gin_undercut: [
        'UNDERCUT BABY!! Even a sloppy pig gets the last laugh!',
        'BOOM! Undercut! Thought my messy fan was easy pickings, huh?!',
      ],
      hearts_pass_exchange: [
        'Three spicy gifts sliding over—no peeking till they land!',
        'Special delivery of three mystery cards! Good luck!',
      ],
      hearts_queen_dumped_on_human: [
        'Special delivery! Queen of Spades right onto {targetPoss} pile!',
        'Haha, hot potato! Enjoy thirteen points on {targetPoss} trick!',
      ],
      hearts_ate_queen: [
        'GULP! Ate the Queen of Spades! Well, might as well shoot the Moon now!',
        'Thirteen points straight down the hatch! Ugh, heartburn!',
      ],
      hearts_moon_threat: [
        'Wait—am I taking ALL the Hearts?! Buckle up, we’re going to the Moon!',
        'Hey! Nobody touch my Hearts—I think I accidentally started a Moon run!',
      ],
      hearts_broken: [
        'Hearts are loose! Let the chaos begin!',
        'First Heart down—now it’s a real card game!',
      ],
      hearts_jack_diamonds: [
        'JACK OF DIAMONDS!! Minus ten points—taste that sweet bonus!',
        'Yoink! Ten points off my tab, thank you very much!',
      ],
      hearts_human_dumped_queen: [
        'HEY! You shoved the Queen of Spades right into my donut hand!',
        'Thirteen points?! Oh, you are SO getting splashed next trick!',
      ],
      war_tie_clash: [
        'WAR ON {rankPlural}!! Stack ’em high, flip ’em wild!',
        'TIE!! Three cards down—big pile, big glory!',
      ],
      war_pot_swept: [
        'ALL {delta} CARDS TO GUS!! What a feast!',
        'Scooping the whole {delta}-card mountain! Come to papa!',
      ],
      war_clash: [
        'Slam ’em down! Let’s see who brought the bigger card!',
        'Flip it! No fear, full throttle!',
      ],
      war_upset: [
        'Aw, you topped my big card?! My gut swore that was a lock!',
        'Oof, robbed of a giant pile! Deal again, I’m feeling hot!',
      ],
      grudge_payback: [
        'Ha! Payback! Wait—what were you paying me back for? Doesn’t matter, boom!',
        'Told ya I’d splash right back! Even-steven!',
      ],
      winning_gloating: [
        'Look at that scoreboard! Sloppy style is undefeated!',
        'Who needs math when you’ve got pure pig momentum?!',
      ],
      losing_grumble: [
        'Alright, down a bit—makes the comeback way funnier!',
        'Cold deck! Somebody check if my crumbs jammed the shuffle!',
      ],
      hand_win_celebration: [
        'HA!! Winner, winner, glazed-donut dinner!',
        'YES! Sloppy, loud, and victorious—best hand all night!',
      ],
      hand_loss_groan: [
        'Aw, busted! Haha, good hand—deal another one quick!',
        'You got me clean! Next hand my gut’s turning it up to eleven!',
      ],
      human_react_nice_play: [
        'Haha, thanks!! Wait till you see what I play next!',
        'Appreciate it, pal! Pure instinct, zero rehearsal!',
      ],
      human_react_no_way: [
        'YES WAY!! Look at it sitting right there on the felt!',
        'I can’t believe it worked either, haha!',
      ],
      human_react_go_fish: [
        'Aw man, back to the pond! Save me a lucky one!',
        'Go Fish?! Fine—watch me pull pure gold off this pile!',
      ],
      human_react_bluff_check: [
        'Bluffing?! Me?! Buddy, my face is basically a neon billboard!',
        'Wait—do I LOOK like I’m bluffing? Because I genuinely forgot my own cards!',
      ],
      human_react_good_game: [
        'Good game!! Best table in town—same time tomorrow, I’ll bring donuts!',
        'What a blast! You play sharp, friend!',
      ],
      war_stolen_royal: [
        'NO WAY!! {StolenRoyals} buried right in the War spoils?! My donut just hit the floor!',
        'Buried {stolenRoyals} swept clean in one clash?! What a monster heist!!',
      ],
      war_stolen_royal_won: [
        'JACKPOT!! Swept {stolenRoyals} straight out of the War spoils—best haul all night!!',
        'WOO-HOO!! Buried {stolenRoyals} sliding right into my pile!! Donuts on me!!',
      ],
      hearts_moon_watch: [
        'HOLD EVERYTHING!! Somebody’s sweeping every Heart halfway through—stop the Moon express!!',
        'Hold everything—they’re grabbing EVERY Heart!! Somebody drop a cheap card before we eat +26!',
      ],
      hearts_moon_shot: [
        'BOOM!! SHOT THE MOON!! Twenty-six points raining down like powdered sugar!!',
        'NO WAY!! Every single Heart swept clean—now THAT is a splashy finish!!',
      ],
      gofish_caught_on_line: [
        'FISHED MY WISH!! Pulled {aRank} straight off the pond—pure pig luck, baby!!',
        'BOOM!! {RankPlural} right off the top of the pile—who needs memory when you got gut instinct?!',
      ],
      go_fish_hook_hit: [
        'HOOK SMASHED!! Double points on {rankPlural}—my belly called it from a mile away!',
        'JACKPOT!! Hook landed clean—double the loot, pass the snacks!',
      ],
      go_fish_hook_miss: [
        'Aw man—whiffed my Hook!! Okay, my gut owes everybody an apology!',
        'Busted Hook on {rankPlural}! Eh, go big or go hungry—I’ll win it back next turn!',
      ],
      old_maid_caught: [
        'GULP!! Stuck holding the Old Maid!! My snout twitched on the last card, didn’t it?!',
        'Aw shucks—caught with the spooky Queen! Well, at least I look dramatic!',
      ],
      match_win: [
        'CHAMPION OF THE TABLE!! Sloppy, loud, and undefeated—donuts on the house!!',
        'Whole match in the bag—never bet against a hungry pig!!',
      ],
      match_bust: [
        'Busted out on the final bell!! Haha, what a ride—deal another match right now!',
        'Aw man, lost the whole match! Wait—rematch before my coffee cools off!',
      ],
      poker_slow_roll: [
        'HEY!! You had the winner the WHOLE time and waited to flip?! Totally rude—and hilarious!',
        'A slow roll?! My poor heart nearly jumped out of my hoof!!',
      ],
      poker_bluff_reveal: [
        'PURE AIR!! Haha, flashed the bluff—can’t believe my face didn’t give it away!!',
        'BLUFF REVEAL!! Nothing but crumbs and nerve—and it STILL took the pot!!',
      ],
      poker_all_in_sweat: [
        'ALL THE CHIPS IN THE MIDDLE!! Splash the pot and pray for a river miracle!!',
        'SHOVING THE WHOLE STACK!! Zero brakes, maximum sweat—flip it!!',
      ],
      blackjack_dealer_bust: [
        'DEALER BUSTED!! Over twenty-one—stack those clay chips right over here, baby!',
        'BOOM! House blew right past twenty-one! Free donut money!',
      ],
      blackjack_natural_21: [
        'NATURAL TWENTY-ONE!! Ace and a Ten right off the shoe—pay the pig!!',
        'BLACKJACK!! Two cards, twenty-one flat—somebody order extra pretzels!!',
      ],
    },
  },

  // 3. Cleo — Charcoal Alley Cat (Alley-Queen Shark, she/her)
  vesper: {
    thinkingHeavy: [
      'Mmm—wait. That last play of yours was a little too neat.',
      'Hold on, mouse. Let me trace what you reached for two turns back.',
      'Patience. Cats don’t pounce until the exit is sealed.',
      'Interesting—either you’re bluffing, or you’re cornered.',
      'Give me a heartbeat—there’s a sharper claw-turn right here.',
      'Quiet now. I’m counting what’s left in the dark.',
    ],
    selfInsights: {
      go_fish: [
        'I watch whoever sits in first place and quietly empty their pockets.',
        'I still remember the rank you fished for six turns ago. You shouldn’t have blinked.',
        'Sometimes I ask a quiet question just to watch which side of your fan twitches.',
      ],
      gin_rummy: [
        'Knocking for eight scrappy points is stray-cat food. I wait for pure Gin.',
        'Sure, hunting Gin gets me caught once in a while—but when it lands, it’s lights out.',
        'Notice how I never feed your pickups? Starving a rival is half the fun.',
      ],
      hearts: [
        'Nothing warms an alley cat quite like watching the leader walk into the Queen of Spades.',
        'Lead low into a void, sit back, and watch the claws come out.',
        'I track every broken suit from Trick Two. Don’t try slipping past emerald eyes.',
      ],
      poker_holdem: [
        'Why bet the flop with a set when checking invites you to hang yourself on the turn?',
        'Check-raise on a wet river is my love language, darling.',
        'Your bet sizing just told me your exact hand—do keep talking.',
      ],
      blackjack: [
        'Double against a Dealer six, stay quiet against a ten—elegance is just good math.',
        'Split Aces, stand on nineteen, and let the House stumble over its own shoe.',
        'Late surrender saves half a stack with far more dignity than busting on sixteen.',
      ],
      crazy_eights: [
        'A Wild Eight isn’t for panicking—it’s the trapdoor I pull when you think you’ve won.',
        'Hearts is my favorite pivot when it’s time to cut off your escape.',
        'Watch your Twos, sweetheart. I keep mine sharp for the final stretch.',
      ],
      old_maid: [
        'Push a card forward like bait and I’ll snatch it right out of your hand. Amateur games.',
        'Half the tells at this table are fake. I love calling a bluff just to see you freeze.',
        'If my claw slides across my top card, guess whether I’m warning you—or daring you.',
      ],
      classic_war: [
        'Let loud players waste Aces on two-card scraps. Mine waits in the shadows for a War pot.',
        'Lose a cheap skirmish, steal ten cards on the ambush. Simple feline math.',
        'Never show your sharpest claw until the pile’s actually worth taking.',
      ],
    },
    slowPlayNeedles: [
      'Take your time, mouse. Watching you squirm is half the charm.',
      'Looking for an exit? Cute—I closed it last turn.',
      'Careful. Hesitating that long tells me everything I need to know.',
      'If you stare any harder, those cards might actually hiss back.',
      'Long pause. Either a clever trap or a truly tragic hand.',
      'Whenever you’re ready, darling. My claws aren’t going anywhere.',
    ],
    swaggerOpeners: [
      'Spotless—',
      'Right into the trap:',
      'Caught you sleeping, mouse—',
      'Neat, quiet, lethal:',
      'Clocked that three turns ago—',
      'Oh, how convenient:',
      'One clean swipe—',
      'Too easy, sweetheart:',
    ],
    saltyOpeners: [
      'Tch—sharp claws tonight:',
      'Oh, bold move, mouse—',
      'Well played. Annoyingly well played:',
      'Caught me hunting too greedy—',
      'Enjoy that smirk while it’s warm:',
      'Hmph. Nice scratch—',
      'Didn’t expect teeth from your seat:',
      'Cute trick—don’t try it twice:',
    ],
    tacticalOpeners: [
      'Tightening the corner here:',
      'Let’s test your nerves—',
      'Quiet little slide across the felt:',
      'Cutting off your air supply—',
      'Watch closely, mouse:',
      'No scraps for you this turn—',
      'Setting the snare clean:',
      'Reading every blink—',
    ],
    swaggerClosers: [
      'and the door clicks shut.',
      'straight into my claws.',
      'try looking a little less surprised.',
      'that’s alley-queen timing.',
      'never leave a loose thread near a cat.',
      'silk on the outside, razor underneath.',
    ],
    saltyClosers: [
      'you’ve got my full attention now.',
      'don’t mistake one lucky scratch for safety.',
      'I’ll collect that back with interest.',
      'bold—I almost admire the nerve.',
      'next turn I’m not playing nice.',
      'file that under unfinished business.',
    ],
    tacticalClosers: [
      'your move—pick which trap hurts less.',
      'let’s see if your hand stays steady.',
      'every twitch writes a confession.',
      'step light, mouse.',
      'show me how you wiggle out.',
      'the room just got smaller.',
    ],
    situations: {
      opening_deal: [
        'Fresh cards, soft light—let’s see who blinks before Turn Three.',
        'Deal ’em clean. I love watching everyone sort their tells on the first pull.',
        'Settle in, mouse. Cats have all night.',
      ],
      gofish_ask_hit_human: [
        'Slide those {rankPlural} over, darling. I clocked them three turns ago.',
        'Hand over the {rankPlural}. Didn’t think I noticed?',
      ],
      gofish_robbed_by_human: [
        'Tch—my {rankPlural}. Sharp eyes, I’ll give you that.',
        'Nice steal on the {rankPlural}. Enjoy them while my claws sharpen.',
      ],
      gofish_miss_pond: [
        'Take your time. I’m very good at waiting—and fishing.',
        'No {rankPlural}? Fine. The pond owes me a favor anyway.',
      ],
      gofish_hook_called: [
        'Hook down on {rankPlural}. Double stakes, no escape.',
        'Calling the Hook on {rankPlural}—because I already know your hand.',
      ],
      gofish_book_slammed: [
        'Neat, quiet, and right into my claws—{rankPlural} locked.',
        'Book of {rankPlural} down. Clean as a midnight heist.',
      ],
      gofish_cap_fourth: [
        'One crisp tap—the fourth {rank} just crowned that Trio for my tally.',
        'Been sitting on that fourth {rank} waiting for the sweetest moment to cap.',
        'Snapped the last {rank} straight onto the Trio—silent heist, bonus points.',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish, mouse. Better luck in the dark.',
        'Not in my claws. Go Fish, sweetheart.',
      ],
      gofish_human_wish: [
        'Fished your wish right off the top? Nine lives wouldn’t give me that luck.',
        'Well, well—the pond’s playing favorites tonight.',
      ],
      gofish_refill_announce: [
        'Fresh cards from the pond. Let’s reset the hunt.',
        'Empty hand, fresh deal from the middle. Watch yourself.',
      ],
      gofish_human_meld: [
        'Tidy set. Keep playing like that and I’ll have to stop holding back.',
        'Nice book—though you just told me what you’re NOT holding.',
      ],
      oldmaid_pluck_suspense: [
        'Don’t push a bait card at me{targetVocative}. I’m taking the exact one you’re guarding.',
        'Let’s test {targetPoss} poker face—I’m taking this one right here.',
      ],
      oldmaid_pair_relief: [
        'Pair of {rankPlural} off the fan. Effortless.',
        'Matched {rankPlural} cleanly. Not even a hair out of place.',
      ],
      oldmaid_safe_escape: [
        'Slipped past the Queen without a sound. Naturally.',
        'Clean getaway. Cats always land on their feet.',
      ],
      oldmaid_human_paired: [
        'Another pair down for you. Shrinking the alley—I like it.',
        'Quick match. Let’s see who’s sweating when three cards remain.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight. We’re playing {suit} now—sorry about your little plan.',
        'Pivot to {suit}. Catch me if you can, mouse.',
      ],
      c8_draw_two_attack: [
        'Draw {delta}. Consider it a polite warning scratch.',
        'Take {delta} extra cards, darling. Your hand looked far too comfy.',
      ],
      c8_one_card_warning: [
        'One card left. Hear that curtain dropping?',
        'Final card in my hand. Better pray you’re holding a Two.',
      ],
      crazy_human_wild_eight: [
        'Clever Eight. Let’s see if you can hold that suit for two turns.',
        'Shifting the board on me? Cute. I adapt in the dark.',
      ],
      crazy_human_draw_two: [
        'Feeding me extra cards? Careful—more cards means more traps.',
        'Tch, Draw-Two. You just climbed to the top of my list.',
      ],
      crazy_human_one_card: [
        'Down to one card? Not so fast, mouse.',
        'One card over there—let’s see if I can snap that thread right now.',
      ],
      gin_discard_taunt: [
        'Sliding {card} into the tray—dead as midnight.',
        'Dropping {card}. Go ahead and stare; it won’t help your meld.',
      ],
      gin_snatch_upcard: [
        'You dropped {card} right in front of an alley cat? Delicious.',
        'Taking {card}. You practically tied a ribbon around it.',
      ],
      gin_knock_or_gin: [
        'Trap sprung—lay your cards flat and count the damage.',
        'Pure precision. Show me what’s left in your hand, mouse.',
      ],
      gin_undercut_shock: [
        'Undercut?! Hmph—you actually set a cleaner trap than mine. Respect.',
        'Caught reaching too far for Gin. Tip of the ears to you.',
      ],
      gin_human_pickup: [
        'Picked up my discard? Interesting—now I know the exact meld you’re chasing.',
        'Go ahead and take it. You just drew me a map of your hand.',
      ],
      gin_human_knock_or_gin: [
        'Knocking on me? Brave little mouse—let’s check the deadwood.',
        'Oh, you think you’re ahead? Flip ’em over.',
      ],
      gin_undercut: [
        'Undercut, sweetheart. Never knock into a cat who’s been slow-playing you.',
        'Surprise—lower deadwood. Walked straight into my jaws.',
      ],
      hearts_pass_exchange: [
        'Three little surprises gliding across the felt—handle with care.',
        'Passing three sharp cards your way. Try not to bleed Spades.',
      ],
      hearts_queen_dumped_on_human: [
        'Meet the Queen of Spades—she looks divine on {targetPoss} side of the table.',
        'Thirteen points slipped smoothly onto {targetPoss} trick. You’re welcome.',
      ],
      hearts_ate_queen: [
        'Tch—ate the Queen of Spades. Whoever set that void has sharp claws.',
        'Thirteen points? Fine. I look good in black anyway.',
      ],
      hearts_moon_threat: [
        'Careful, everyone—someone’s gathering all the Hearts in plain sight.',
        'A Moon run? Cute ambition. Let’s see if anyone stops it.',
      ],
      hearts_broken: [
        'Hearts are open. Now the night really starts.',
        'First drop of red on the felt—stay sharp.',
      ],
      hearts_jack_diamonds: [
        'Minus ten off the Jack of Diamonds. Silky.',
        'Snatched the Jack cleanly right under everyone’s nose.',
      ],
      hearts_human_dumped_queen: [
        'Dropping the Queen on ME? Oh, darling, now we’re playing for keeps.',
        'Thirteen points with a bow on top—I’ll return the gift shortly.',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}. Ten cards on the line—this is where I wake up.',
        'War! Put three down and show me your real claw.',
      ],
      war_pot_swept: [
        'Sweeping all {delta} cards right back into the alley.',
        '{delta} cards, one clean pounce. Effortless.',
      ],
      war_clash: [
        'Let’s see whose edge cuts deeper on this flip.',
        'No hiding on a straight reveal—flip it.',
      ],
      war_upset: [
        'You topped my ambush? Tch—lucky flip, mouse.',
        'Fine, keep that skirmish. I’ll take the next War pot.',
      ],
      grudge_payback: [
        'Did you think I forgot last turn? Cats never forget.',
        'Debt collected—with interest and a scratch.',
      ],
      winning_gloating: [
        'Out in front without even breaking a stride. Try keeping up.',
        'Clean lead, zero sweat. Just another night on the felt.',
      ],
      losing_grumble: [
        'Behind for the moment—makes the ambush sweeter when it lands.',
        'Cold run of cards. Enjoy the head start while it lasts.',
      ],
      hand_win_celebration: [
        'Hand’s mine. Quiet, surgical, and completely inevitable.',
        'Another clean sweep. Care to try your luck again, mouse?',
      ],
      hand_loss_groan: [
        'Well played—you actually slipped out of my trap. Deal again.',
        'Hmph. You earned that one. Don’t expect a repeat.',
      ],
      human_react_nice_play: [
        'Why thank you, darling. Good taste looks nice on you.',
        'Of course it was. Now let’s see if you can answer it.',
      ],
      human_react_no_way: [
        'Oh, yes way. I set that up four turns ago.',
        'Surprised? You really ought to watch my eyes more closely.',
      ],
      human_react_go_fish: [
        'Careful telling a cat to Go Fish—I love fish.',
        'To the pond I go. Don’t get comfortable.',
      ],
      human_react_bluff_check: [
        'Bluffing? Maybe. Reach over and find out, sweetheart.',
        'If I told you, it’d ruin the suspense.',
      ],
      human_react_good_game: [
        'Lovely game. Sharp company makes the evening worthwhile.',
        'Good game, mouse. Come back anytime you want a rematch.',
      ],
      war_stolen_royal: [
        'Tch—{stolenRoyals} snatched straight from my burn pile? Enjoy it while you can.',
        'Buried {stolenRoyals} ripped out of the spoils? Now THAT leaves a real scratch.',
      ],
      war_stolen_royal_won: [
        'Delicious—{stolenRoyals} hidden right beneath the burn pile. Straight into my stack.',
        'Clean spoils—swept {stolenRoyals} right off the War felt without blinking.',
      ],
      hearts_moon_watch: [
        'Eyes wide, everyone—someone’s cruising clean through every point card toward a Moon.',
        'Tick-tock. Let one more Heart slip to that stack and we all pay twenty-six.',
      ],
      hearts_moon_shot: [
        'A full Moon sweep right across our table? Tch—hat off to that heist.',
        'Twenty-six points dropped on the whole room. Brutal, clean, and utterly theatrical.',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} straight off the pond on the exact ask. Even the deck knows better.',
        'Fished {rankPlural} right off the top—call it nine lives and razor timing.',
      ],
      go_fish_hook_hit: [
        'Hook sunk deep on {rankPlural}. Double stakes, zero wiggle room.',
        'Called the Hook and carved it clean—never doubt emerald eyes.',
      ],
      go_fish_hook_miss: [
        'Tch—missed the Hook on {rankPlural}. Rare misread; won’t happen twice.',
        'Dry Hook. Fine—enjoy the discount while I sharpen the next snare.',
      ],
      old_maid_caught: [
        'Stuck with the Queen of Spades?! Tch—someone actually out-bluffed an alley cat.',
        'Caught holding the Old Maid. Fine—black was always my color anyway.',
      ],
      match_win: [
        'Match closed. Quiet, lethal, and completely inevitable from Turn One.',
        'The table belongs to the cat tonight. Care to try surviving a rematch?',
      ],
      match_bust: [
        'Match goes to your seat. Sharp teeth tonight—don’t expect a free encore.',
        'Busted at the wire. Well played, mouse; I’ll be waiting in the shadows.',
      ],
      poker_slow_roll: [
        'Oh, a slow roll? Cute—enjoy the suspense while I file your seat under payback.',
        'Peeling the winner one millimeter at a time? Deliciously wicked, darling.',
      ],
      poker_bluff_reveal: [
        'Nothing but cold air—and you still laid down the best hand. Delicious.',
        'Showing the stone-cold bluff just so it echoes in your head next orbit.',
      ],
      poker_all_in_sweat: [
        'Every chip across the line. Hold your breath—let’s see who lands on their feet.',
        'All-in sweat. Emerald eyes locked on the river—no blinking now.',
      ],
      blackjack_dealer_bust: [
        'House went bust over twenty-one. Nothing sweeter than watching the dealer bleed chips.',
        'Dealer broke cleanly. Slide those payouts across without a scratch.',
      ],
      blackjack_natural_21: [
        'Natural 21 off the top—Ace and crown. Effortless alley-queen timing.',
        'Blackjack in two silky cards. Pay the natural and deal the next.',
      ],
    },
  },

  // 4. Glimmer — Eurasian Magpie (Royal-Card Hoarder, she/her)
  pip: {
    thinkingHeavy: [
      'Wait—don’t make me part with my favorite card in this fan!',
      'Hold on, hold on—something priceless is sitting right in this hand!',
      'Hmm—toss the drab one, or protect my best paint?',
      'Give me a second! Checking which court cards are still out there!',
      'Tricky spot—two tempting court cards and only one turn!',
      'Just a second—counting crowns before I part with anything!',
    ],
    selfInsights: {
      go_fish: [
        'Kings, Queens, Jacks, Aces—if it wears a crown, I want it in my vault right now!',
        'Why waste a turn fishing for boring Threes when royalty is still floating around?',
        'Keep your dull low cards; the second a Face Card flashes, I’m locked in!',
      ],
      gin_rummy: [
        'I know, I know—holding unmelded Kings costs ten points! I just hate letting ’em go!',
        'Can’t bring myself to toss an Ace or Queen early. What if the match shows up next turn?!',
        'Seven points or under and I’ll knock—unless I’m one card away from a royal set!',
      ],
      hearts: [
        'Pass away my prized King of Diamonds? Ugh, fine—only if I absolutely have to!',
        'I hang onto high Diamonds and Clubs a bit too long because court cards feel lucky.',
        'The Queen of Spades is royal, sure—just the cursed kind of royal! Keep her away!',
      ],
      poker_holdem: [
        'Pocket Queens, Ace-King, King-Queen—if it wears a crown, I’m raising preflop!',
        'Small suited junk goes straight in the muck; I only play royalty!',
        'Show me a big stack of gold chips and watch my eyes light right up!',
      ],
      blackjack: [
        'Ace and a picture card right off the shoe—now THAT is a proper 3:2 heist!',
        'Splitting face cards? Tempting, sure—even if the math pros glare at me for it!',
        'Double down whenever a ten-value card finishes the job—go big!',
      ],
      crazy_eights: [
        'Diamonds are the shiniest suit in the whole deck—guess where my Wild Eights go!',
        'I hate dumping Jacks and Queens early when I’ve got dull little number cards to shed.',
        'Save one sparkly Eight for the finale, then swoop out gleaming!',
      ],
      old_maid: [
        'Outer edges! The corner cards always stand out first!',
        'I dart straight for the outside slots—never liked poking into the dark middle!',
        'Hold that fan steady—I’m eyeing the outer corners!',
      ],
      classic_war: [
        'Throw my prettiest Aces and Kings right out front so everyone can admire ’em!',
        'Why hide your brightest crown in the back? Flash it and win the pile!',
        'Every time a King wins a skirmish, it’s like adding another brass coin to my stash!',
      ],
    },
    slowPlayNeedles: [
      'You’re hovering! Definitely hiding something pricey over there!',
      'Come on, drop a card! I’m itching to swipe next!',
      'Taking forever—are you guarding the crown jewels under the table?',
      'Your play, your play! Those cards deserve to see daylight!',
      'Tick-tock! Stall any longer and I’m peeking over your shoulder!',
      'Big frown! Stuck choosing which royal to part with?',
    ],
    swaggerOpeners: [
      'Jackpot—',
      'Mine, mine, all vaulted mine:',
      'Straight to the vault—',
      'Clean heist:',
      'Top-shelf pull—',
      'Swooped clean—',
      'A jewel of a play:',
      'Bright as brass—',
    ],
    saltyOpeners: [
      'Hey! Hands off my treasure—',
      'Hey! That was my favorite card in the whole hand!',
      'Thief! Vault-raider—',
      'Alright, now you’ve got my attention:',
      'Not the pretty one—',
      'Clung to royalty one turn too long:',
      'Dull luck, terribly dull:',
      'Give that card back right now—',
    ],
    tacticalOpeners: [
      'Eyeing the bright spots:',
      'Tossing out a dull pebble—',
      'Keeping the crown jewels safe:',
      'Quick swoop across the felt—',
      'Polishing the set here:',
      'Let’s see what glitters over there—',
      'Saving the gold trim for later:',
      'Sharp beak, sharp read—',
    ],
    swaggerClosers: [
      'straight into my private vault!',
      'nothing cheap leaves this vault!',
      'doesn’t that just hit different?!',
      'royalty always flies home to me!',
      'clink goes another brass token!',
      'cleanest heist at the whole table!',
    ],
    saltyClosers: [
      'I’m swooping right back for my sparkle!',
      'ugh, fine—keep your dull lead for one turn!',
      'too attached to my Kings again, I know!',
      'watch your crown, I’m eyeing it next!',
      'my nest remembers every stolen jewel!',
      'that took the shine right off my turn!',
    ],
    tacticalClosers: [
      'your turn—show me something bright!',
      'drop a King if you’re feeling generous!',
      'let’s see what’s hiding in your fan!',
      'don’t bury the good ones!',
      'hop to it, friend!',
      'keep the court cards coming!',
    ],
    situations: {
      opening_deal: [
        'Fresh deck! Deal ’em out—let’s see who gets the crowns!',
        'Brand-new shuffle! Dibs on every King, Queen, and Ace in the deck!',
        'Eyes sharp, tokens stacked—time to raid some treasure!',
      ],
      gofish_ask_hit_human: [
        'Jackpot! Hand over those {rankPlural}—straight into my vault!',
        'Knew you were hiding {rankPlural}! Gimme, gimme!',
      ],
      gofish_robbed_by_human: [
        'Hands off my {rankPlural}!! You raided the best row in my vault!',
        'Hey—give those {rankPlural} back! They were gleaming!',
      ],
      gofish_miss_pond: [
        'Just a little rummage in the pond—never know what glitters!',
        'No {rankPlural}? Fine, let’s see what treasure’s floating in the middle!',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}!! Double brass, double sparkle!',
        'Betting double on {rankPlural}—my eyes never miss a glint!',
      ],
      gofish_book_slammed: [
        'Mine, mine, all gleaming mine—full set of {rankPlural}!',
        'Look at that stack of {rankPlural}! Pure treasure!',
      ],
      gofish_cap_fourth: [
        'THE FINAL {rank}!! Capped that Trio for pure heist profit!',
        'Swooped straight onto that Trio with the fourth {rank}—clean heist!',
        'Four prized {rankPlural} complete—my vault looks twice as rich now!',
      ],
      gofish_human_miss_go_fish: [
        'Nope—none here! Go Fish, maybe you’ll dredge up a King!',
        'Go Fish! My stash stays locked up tight!',
      ],
      gofish_human_wish: [
        'You fished your exact wish?! Unbelievable pull!',
        'No fair—you pulled the exact card you needed right off the pond!',
      ],
      gofish_refill_announce: [
        'Empty hand! Back to the pond for fresh loot!',
        'Restocking from the pond—let’s see what royals are hiding in here!',
      ],
      gofish_human_meld: [
        'Pretty set! Shame it’s on YOUR side of the felt!',
        'Look at you stacking treasure—save some crowns for me!',
      ],
      oldmaid_pluck_suspense: [
        'Right off the outside edge of {targetPoss} fan—that corner caught the light!',
        'Swooping for {targetPoss} outer card! Bet it’s a match!',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural}! Clink, clink—cleared right out!',
        'Pair of {rankPlural} tucked away! Nice and tidy!',
      ],
      oldmaid_safe_escape: [
        'Dodged the gloomy old Queen! Zero curse on my tab!',
        'Clean getaway! All profit, zero curse!',
      ],
      oldmaid_human_paired: [
        'Another pair off your fan? Stop leaving me with the scary ones!',
        'Quick match! That fan’s getting awfully tiny!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight! Changing it to {suit}—much more glamorous!',
        'Swoop! Eight on top, and we’re pivoting straight to {suit} now!',
      ],
      c8_draw_two_attack: [
        'Draw {delta}! Hope they’re all boring little Threes!',
        'Extra {delta} cards for you—try carrying that weight!',
      ],
      c8_one_card_warning: [
        'One last card left! Ready to bolt right off this table!',
        'Down to my final jewel—try catching a magpie now!',
      ],
      crazy_human_wild_eight: [
        'Flashy Eight! Okay, I respect a dramatic suit flip!',
        'Hey! You stole my spotlight with that Eight!',
      ],
      crazy_human_draw_two: [
        'Extra cards?! Better be at least one Queen buried in this pile!',
        'Oof—weighed down my wings with a Draw-Two!',
      ],
      crazy_human_one_card: [
        'One card left?! Quick, somebody clip their wings!',
        'Caw—one card left! Don’t let ’em fly out the window!',
      ],
      gin_discard_taunt: [
        'Tossing boring little {card}—not worth vault space.',
        'Dropping {card} onto the tray. Keeping all the real crowns!',
      ],
      gin_snatch_upcard: [
        'You threw away {card}?! Swooping straight in for THAT gem!',
        'Giving away {card}?! Don’t mind if I tuck it right into my vault!',
      ],
      gin_knock_or_gin: [
        'Tap-tap! Royal melds all laid out—count ’em and envy!',
        'Knocking clean! Every crown right where it belongs!',
      ],
      gin_undercut_shock: [
        'Undercut?! Ugh, I held onto a stray King one turn too long, didn’t I?!',
        'Ugh—caught greedy on my own knock!',
      ],
      gin_human_pickup: [
        'Wait—you grabbed my discard?! Should I have kept that?!',
        'Snatched right out from under my nose! Clever!',
      ],
      gin_human_knock_or_gin: [
        'Knocking already?! Hold on, my royalty wasn’t finished pairing up!',
        'Uh-oh—caught holding too many pretty face cards!',
      ],
      gin_undercut: [
        'UNDERCUT!! Thought my court cards were deadwood, huh?!',
        'Swooped right underneath your knock! Mine, mine, all mine!',
      ],
      hearts_pass_exchange: [
        'Passing three junk cards across—sorry, keeping the good ones!',
        'Three cards sliding over to you! Watch out for sharp edges!',
      ],
      hearts_queen_dumped_on_human: [
        'The cursed Queen goes straight to {targetPoss} pile—too gloomy for me!',
        'Keep that dark omen on {targetPoss} side—thirteen points!',
      ],
      hearts_ate_queen: [
        'Wrong kind of Queen!! Thirteen dreadful points straight to me!',
        'Ugh, stuck with the Queen of Spades—the one royal nobody wants!',
      ],
      hearts_moon_threat: [
        'Red alert—someone’s collecting ALL the Hearts! Break it up!',
        'Hey! Are they hoarding the whole Moon over there?!',
      ],
      hearts_broken: [
        'Hearts hit the felt! Stakes just jumped!',
        'Hearts are cracked—guard your high cards!',
      ],
      hearts_jack_diamonds: [
        'THE JACK OF DIAMONDS!! Minus-ten swiped straight into my vault!',
        'My favorite royal—ten bonus points off the Jack!',
      ],
      hearts_human_dumped_queen: [
        'Hey! Keep that gloomy Queen out of my vault!',
        'Thirteen points dropped straight onto my tab—pure robbery!',
      ],
      war_tie_clash: [
        'Deadlock on {rankPlural}! Stack the treasure high and flip!',
        'War! Ten cards glittering in the middle—dibs!',
      ],
      war_pot_swept: [
        'All {delta} cards swooping straight into my nest! Glittering haul!',
        '{delta} cards—mine, mine, every gleaming one!',
      ],
      war_clash: [
        'Flash your brightest card! Let’s see who shines taller!',
        'Crown against crown—flip it!',
      ],
      war_upset: [
        'My best royal lost?! Unbelievable—rigged shuffle!',
        'Hey! You swiped a gorgeous pile right out from under me!',
      ],
      grudge_payback: [
        'Nobody raids my vault and walks away free—payback!',
        'Steal my jewels, lose yours right back!',
      ],
      winning_gloating: [
        'Sitting on top of the table—don’t touch the crown.',
        'Look at that towering lead! Best vault at the table!',
      ],
      losing_grumble: [
        'Ugh, dull cards all round—bring me some Kings and Aces!',
        'Slightly behind, still plotting a heist. Watch my comeback!',
      ],
      hand_win_celebration: [
        'Hand’s mine! Clink the brass and admire the sparkle!',
        'Victory gleams so nicely on my side of the felt!',
      ],
      hand_loss_groan: [
        'Aw, dull finish—okay, deal again so I can win my crowns back!',
        'You outshone me that round! Barely!',
      ],
      human_react_nice_play: [
        'Thank you! I do have an eye for a clean heist!',
        'Flattery! Keep talking like that and I might almost share a King—almost!',
      ],
      human_react_no_way: [
        'Yes way! Blink once and your crowns are already gone!',
        'Believe it—fastest eyes at this table!',
      ],
      human_react_go_fish: [
        'Fine, fine—maybe the pond’s hiding an Ace anyway!',
        'Go Fish? Fine, I love a good treasure hunt!',
      ],
      human_react_bluff_check: [
        'Me, bluffing? You’ll have to pay to find out!',
        'Check all you want—everything stacked over here is real gold!',
      ],
      human_react_good_game: [
        'What a riot of a game! Same table soon, yes?',
        'Good game! You kept me sweating the whole time!',
      ],
      war_stolen_royal: [
        'WAIT A SECOND!! {StolenRoyals} buried right inside the War spoils?! MY CROWNS!!',
        'Look at {stolenRoyals} gleaming in the burn pile!! What a glittering robbery!!',
      ],
      war_stolen_royal_won: [
        'JACKPOT!! {StolenRoyals} marching straight into my vault!! War spoils are ALL MINE!!',
        'Glittering jackpot!! Buried {stolenRoyals} swept straight off the burn into my talons!!',
      ],
      hearts_moon_watch: [
        'Alert—someone’s hoarding EVERY ruby Heart mid-hand! Stop ’em quick!',
        'Moon watch!! Stop them before they swoop away with all twenty-six points!',
      ],
      hearts_moon_shot: [
        'UNBELIEVABLE!! Full Moon sweep!! Every single Heart snatched right off the felt!',
        'All twenty-six points landed?! Total disaster for the rest of us!',
      ],
      gofish_caught_on_line: [
        'Pure heist luck! Pulled {aRank} right off the pond on my exact wish!',
        'Fished {rankPlural} straight off the top—like finding a gold coin in the grass!',
      ],
      go_fish_hook_hit: [
        'HOOK HIT!! Double brass tokens on {rankPlural}—oh, how they clink!',
        'Nailed the Hook clean! Straight into my private hoard!',
      ],
      go_fish_hook_miss: [
        'Whiffed my Hook on {rankPlural}! Terrible luck, truly terrible!',
        'Empty Hook! Painful miss—coming right back next turn!',
      ],
      old_maid_caught: [
        'NO WAY!! Stuck with the gloomy Old Maid!! Definitely NOT the Queen I wanted!',
        'Caught with the cursed Queen! Ugh—ruins my whole run!',
      ],
      match_win: [
        'Match victory!! Every brass token, every court card—all mine, mine, MINE!',
        'Won the whole match!! Best treasure haul in the entire club!',
      ],
      match_bust: [
        'Busted out on the final tally?! Aw, my hoard—rematch right now!',
        'Lost the match by a hair! Shuffle fast so I can reclaim my crowns!',
      ],
      poker_slow_roll: [
        'You made me sweat over a slow roll?! Oh, that is top-shelf mischief!',
        'Dragging out the winning flip?! Cold-blooded table drama!',
      ],
      poker_bluff_reveal: [
        'Fool’s gold!! Flashed pure air and still stole the whole pot!',
        'Caught the bluff from a mile away—nothing sneaks past my eyes!',
      ],
      poker_all_in_sweat: [
        'Every last brass chip pushed to the center!! My heart is hammering!!',
        'All-in!! The whole glittering mountain rides on one single flip!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted past twenty-one!! Clink, clink—pour those chips straight to my nest!',
        'House went over! Gleaming free payout without risking a feather!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Ace and a gleaming court card—the shiniest hand in Blackjack!',
        'BLACKJACK!! Instant twenty-one sparkle right off the deal!',
      ],
    },
  },

  // 5. Shelldon — Galapagos Tortoise (The Iron Rock, he/him)
  aldous: {
    thinkingHeavy: [
      'Easy now—no sense rushing into a trap.',
      'Give an old tortoise a quiet moment to check the wind.',
      'Hmm—four unseen cards could still bite if I hurry.',
      'Steady, steady—pull the head back and look twice.',
      'No fire anywhere—let me make sure this card’s safe.',
      'Patience first. Speed loses more hands than bad luck.',
    ],
    selfInsights: {
      go_fish: [
        'You won’t see me gambling on wild Hooks unless the count is rock solid.',
        'Let the youngsters splash around early; patience gathers the quiet books late.',
        'I watch every tell carefully—no guessing when the truth is sitting right there.',
      ],
      gin_rummy: [
        'I’ll admit my habit: I hate knocking above four points early. One undercut ruins a calm evening.',
        'I’d rather hold an extra turn than hand you a free pickup off the discard tray.',
        'Steady pace, airtight melds—wait till four or under, then tap the wood gently.',
      ],
      hearts: [
        'Duck under the big tricks, stay low when Spades fly, and keep your score at zero.',
        'Let everybody else chase glory while your score stays quiet as still water.',
        'One careful pass at the start saves twenty points of trouble later.',
      ],
      poker_holdem: [
        'Fold nine hands in a row, then raise with the nuts—everybody forgets until it’s too late.',
        'Chips saved on a bad flop spend just as nicely as chips won on a river.',
        'When I finally push across the bet line, you ought to think twice before calling.',
      ],
      blackjack: [
        'Stand on twelve against a Dealer four, five, or six—let the House do the busting.',
        'Never chase wild doubles when a steady hand already beats a shaky upcard.',
        'Half a bet back on late surrender beats donating the whole stack to an Ace.',
      ],
      crazy_eights: [
        'My Wild Eights stay tucked away cleanly till there’s genuinely nothing else left.',
        'Sure, sprinters can catch me holding an Eight if they’re fast—that’s the price of calm.',
        'Spades and steady ground beat wild fireworks nine hands out of ten.',
      ],
      old_maid: [
        'Watch the tells, skip the twitchy cards, breathe slow—panic grabs the Queen.',
        'No need to get cute in Old Maid. Calm eyes spot trouble a mile off.',
        'Slow hand, quiet pulse—that’s how you keep the Queen out of your lap.',
      ],
      classic_war: [
        'Keep your Aces tucked safely in the back while mid-ranks test the water.',
        'Save your heavy steel for a ten-card War pot, not a two-card nibble.',
        'Endurance wins long War matches—don’t burn out on Turn Three.',
      ],
    },
    slowPlayNeedles: [
      'Take all the time you need, friend. I’ve got a hundred years to spare.',
      'Ah, a fellow deliberate thinker! Just don’t talk yourself out of the safe play.',
      'No rush at all—though even I might finish a nap before that card lands.',
      'Careful now, thinking is good; freezing up gets pricey.',
      'Slow and steady is my style, yet even I put a foot down eventually.',
      'Must be a thorny hand down there. Breathe once and trust your count.',
    ],
    swaggerOpeners: [
      'Slow and steady—',
      'Safe and airtight:',
      'Patience pays clean—',
      'Unhurried and airtight:',
      'Not a scratch on me—',
      'Calm water wins:',
      'Quietly tucked away—',
      'Rock solid right there:',
    ],
    saltyOpeners: [
      'My word—brisk move there:',
      'Well, even an old rock gets tapped—',
      'Caught me waiting one turn too long:',
      'Steady on for a moment—',
      'My word, you moved quick on that:',
      'Paid the caution tax right there—',
      'Fair pinch, sharp tempo:',
      'Still calm over here, though—',
    ],
    tacticalOpeners: [
      'Keeping the door bolted:',
      'Nothing loose from this side—',
      'One calm step forward:',
      'Starving the discard pile gently—',
      'No fireworks, just safety:',
      'Guarding the low road—',
      'Let’s keep this tidy:',
      'Easy now, testing the water—',
    ],
    swaggerClosers: [
      'slow pace reaches the finish line first.',
      'not a loose edge anywhere.',
      'tucked away safe and dry.',
      'quiet craft outlasts the rush.',
      'smooth as warm river stone.',
      'zero panic, zero leaks.',
    ],
    saltyClosers: [
      'a match is a long walk, not a sprint.',
      'caught my caution napping—fair play.',
      'I’ll pull my collar tighter next hand.',
      'no hurry—plenty of cards left to play.',
      'bold tempo; credit where it’s due.',
      'we’ll settle up down the stretch.',
    ],
    tacticalClosers: [
      'your turn whenever you’re ready.',
      'no free gifts from north of the table.',
      'take a breath and play clean.',
      'let’s see if you can out-wait me.',
      'steady wins the evening.',
      'over to you, friend.',
    ],
    situations: {
      opening_deal: [
        'Settle in, take a breath—no rush on a good deck of cards.',
        'Slow and steady wins the hand. Deal ’em out gently.',
        'Nice quiet evening for cards. Let’s see whose patience holds.',
      ],
      gofish_ask_hit_human: [
        'Slow and steady—I believe you’re holding those {rankPlural}, friend.',
        'No hurry, just slide those {rankPlural} over when you’re ready.',
      ],
      gofish_robbed_by_human: [
        'Oh my—right out of my pocket. Enjoy the {rankPlural}.',
        'Fair pull on my {rankPlural}. I’ll tuck tighter next turn.',
      ],
      gofish_miss_pond: [
        'No rush at all. One quiet card from the pond suits me fine.',
        'No {rankPlural} there—let’s see what drifts up from the middle.',
      ],
      gofish_hook_called: [
        'I only call a Hook when the rock is solid—double on {rankPlural}.',
        'Rare gamble from a tortoise, so you know I’m sure on {rankPlural}.',
      ],
      gofish_book_slammed: [
        'Safe, quiet, and tucked away cleanly—full set of {rankPlural}.',
        '{rankPlural} locked safely in the bank. Airtight.',
      ],
      gofish_cap_fourth: [
        'Patiently held the fourth {rank}, and now that Trio is sealed tight.',
        'Slow and steady caps the Trio—fourth {rank} tucked cleanly on top.',
        'Quietly completing {rankPlural} with the fourth card—extra points banked safely.',
      ],
      gofish_human_miss_go_fish: [
        'None tucked in here, friend. Go Fish—take your time.',
        'Afraid it’s Go Fish. Peaceful pond today.',
      ],
      gofish_human_wish: [
        'Pulled your own wish straight off the pond? Well, isn’t that tidy.',
        'Good fortune smiling on you—nicely fished.',
      ],
      gofish_refill_announce: [
        'Fresh handful from the pond. Slowly back in business.',
        'Empty hand—drawing a calm new set from the middle.',
      ],
      gofish_human_meld: [
        'Very tidy set. Don’t mind me—I’ll catch up at my own pace.',
        'Well built. Patience tells me my turn’s coming.',
      ],
      oldmaid_pluck_suspense: [
        'Careful look at {targetPoss} fan—dodging the nervous slot right here.',
        'Deep breath, steady reach—this calm card looks safe enough.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} and laid ’em down gently. Quiet relief.',
        'Pair of {rankPlural} cleared. Still plenty of breathing room.',
      ],
      oldmaid_safe_escape: [
        'Slipped clear of the Queen without raising my pulse a beat.',
        'Safe and dry. Calm breathing never fails.',
      ],
      oldmaid_human_paired: [
        'Nicely paired off. Hand’s shrinking, stay calm now.',
        'Clean match. This is where rushing gets folks in trouble.',
      ],
      c8_wild_suit_shift: [
        'Waited till I truly needed it—Wild Eight to {suit}.',
        'Out comes the emergency Eight. Gentle pivot to {suit}.',
      ],
      c8_draw_two_attack: [
        'Pardon the bump—{delta} extra cards to slow the pace down.',
        'Draw {delta}, friend. Keeps everyone nice and unhurried.',
      ],
      c8_one_card_warning: [
        'Down to one last card. See? The tortoise gets there too.',
        'Final card tucked safe—slow and steady to the wire.',
      ],
      crazy_human_wild_eight: [
        'Shifting suits on me? No bother—I pack for all weather.',
        'Brisk Eight. Let’s see how long that suit lasts.',
      ],
      crazy_human_draw_two: [
        'Extra cards? Alright—more options, zero rush.',
        'Oof, Draw-Two. Good thing I’m in zero hurry.',
      ],
      crazy_human_one_card: [
        'Down to one card already? Slow down there, sprinter!',
        'One card left—time to close the shutters.',
      ],
      gin_discard_taunt: [
        'Setting {card} down gently—nice and cold for the tray.',
        'A cautious discard of {card}. No free runs from my corner.',
      ],
      gin_snatch_upcard: [
        'Pulling {card} straight into my hand. Much obliged.',
        'Quiet pickup on {card}. Couldn’t leave a safe meld sitting there.',
      ],
      gin_knock_or_gin: [
        'Low deadwood, zero loose ends—knocking gently now.',
        'Now it’s airtight. Tapping the wood nice and clean.',
        'Melds sealed tight, deadwood tiny—showdown time, friend.',
      ],
      gin_undercut_shock: [
        'Undercut?! And I even waited till my hand felt bulletproof!',
        'My word—that’s exactly why I’m usually knock-shy!',
      ],
      gin_human_pickup: [
        'Oh, you wanted that card? Noted—no more loose ones from me.',
        'Helpful discard, was it? Shutting that gate right away.',
      ],
      gin_human_knock_or_gin: [
        'Beat my slow pace to the knock! Let’s see how low you got.',
        'Quick knock—let’s hope my patience kept deadwood tiny.',
      ],
      gin_undercut: [
        'Undercut! See what happens when you rush an old rock?',
        'Quietly sitting lower the whole time—undercut!',
      ],
      hearts_pass_exchange: [
        'Three careful cards sliding over. Better safe than sorry.',
        'Sending my heaviest trouble down the table—three cards coming across.',
      ],
      hearts_queen_dumped_on_human: [
        'Better on {targetPoss} side than on my tab—Queen of Spades.',
        'Quietly sliding thirteen points onto {targetPoss} trick. Pardon me.',
      ],
      hearts_ate_queen: [
        'Oof—tucking my head all the way inside. Ate the Queen of Spades.',
        'Thirteen points on the shell. Heavy, yet I’ve carried worse.',
      ],
      hearts_moon_threat: [
        'Careful now—someone’s gathering every Heart. Somebody drop a stopper.',
        'Easy, table—don’t let a Moon run slip past while we’re napping.',
      ],
      hearts_broken: [
        'Hearts are loose now. Head tucked, staying low.',
        'First Heart out—time to duck under every trick.',
      ],
      hearts_jack_diamonds: [
        'Quietly scooped the Jack of Diamonds. Ten points lighter!',
        'Minus ten without a splash—just how I like it.',
      ],
      hearts_human_dumped_queen: [
        'Tipping my hat—you dropped the Queen right on me!',
        'Thirteen points straight onto my tab. Ouch, nicely aimed.',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}. Good thing I kept a heavy card tucked back.',
        'War! Take your time laying three down—this pot matters.',
      ],
      war_pot_swept: [
        'All {delta} cards drifting peacefully over to my stack.',
        'Patience collects {aDelta}-card pile. Very cozy.',
      ],
      war_clash: [
        'Steady flip—let’s see whose reserve holds up.',
        'One card at a time. No need to rush.',
      ],
      war_upset: [
        'Took my high card on that flip? Fair weather to you.',
        'Well flipped—my stack’s still deep enough to outlast it.',
      ],
      grudge_payback: [
        'I don’t hold bitter grudges—just polite, well-timed reminders.',
        'Returning that favor nice and gently.',
      ],
      winning_gloating: [
        'Quietly out front. Turns out slow and steady still works.',
        'Not flashy, just ahead—comfortable place to sit.',
      ],
      losing_grumble: [
        'Down a step or two. Long road ahead—I’ll catch up.',
        'Bit behind right now, zero panic over here.',
      ],
      hand_win_celebration: [
        'Clean, calm victory. Nothing beats steady card play.',
        'Tortoise takes the hand. Care for another unhurried deal?',
      ],
      hand_loss_groan: [
        'You outpaced me cleanly on that one. Well played, friend.',
        'Fair win—I waited one beat too long. Deal on!',
      ],
      human_react_nice_play: [
        'Why thank you kindly. Patience rewards good company.',
        'Much obliged, friend. Glad you liked the quiet line.',
      ],
      human_react_no_way: [
        'Slow and steady sneaks up on folks every time.',
        'Quiet play can still surprise you, eh?',
      ],
      human_react_go_fish: [
        'Happy to—nothing more relaxing than a quiet dip in the pond.',
        'Go Fish it is. Plenty of time to catch a good one.',
      ],
      human_react_bluff_check: [
        'Bluffing takes too much energy. Just honest shell work here.',
        'No games—if I look calm, I really am calm.',
      ],
      human_react_good_game: [
        'A genuinely peaceful, well-played game. Thank you, friend.',
        'Good game! Grab a seat whenever you want another.',
      ],
      war_stolen_royal: [
        'Oh my—{stolenRoyals} tucked right inside those War spoils! Heavy haul on the felt!',
        'Buried {stolenRoyals} swept away in one clash. Good thing I pack a thick shell.',
      ],
      war_stolen_royal_won: [
        'Steady wins the spoils—{stolenRoyals} tucked right beneath the burn, safely into my deck.',
        'My, what a haul—swept buried {stolenRoyals} clean off the felt without rushing a beat.',
      ],
      hearts_moon_watch: [
        'Easy now, table—someone’s sweeping every point card toward a full Moon. Step in calmly.',
        'Steady eyes on that streak: one spare Heart breaks the Moon before the final trick.',
      ],
      hearts_moon_shot: [
        'Well now—all twenty-six Hearts swept clean. Ducking deep inside the shell for that one.',
        'Shot the Moon right past us! Tip of the shell to a truly grand sweep.',
      ],
      gofish_caught_on_line: [
        'Well, look at that—drew {aRank} right off the pond on my own wish. Quietly tidy.',
        'Fished {rankPlural} straight off the top. Patience even wins over the pond.',
      ],
      go_fish_hook_hit: [
        'Rare tortoise Hook—and right on the mark for {rankPlural}. Double points, zero fuss.',
        'Rock-solid Hook landed cleanly. Only gamble when the shell knows for sure.',
      ],
      go_fish_hook_miss: [
        'Missed the Hook on {rankPlural}. See? That is precisely why I prefer steady ground.',
        'Dry Hook. Paid the boldness tax—back inside the shell I go.',
      ],
      old_maid_caught: [
        'Oh dear—left holding the Old Maid at the wire. Calm breath; happens to us all.',
        'Stuck with the lone Queen of Spades. Heavy shell tonight, friend.',
      ],
      match_win: [
        'Slow and steady takes the whole match. Not flashy—just first across the line.',
        'Match complete, shell intact. Thank you for a wonderful unhurried contest.',
      ],
      match_bust: [
        'Outpaced across the full match. Well played—even an iron rock tips its cap.',
        'Busted at the finish line. Long walk ahead; care for another calm match?',
      ],
      poker_slow_roll: [
        'My word—even a Galapagos tortoise flips his winning hand quicker than that!',
        'A slow roll at this table? Patience is a virtue, yet that was pure tease!',
      ],
      poker_bluff_reveal: [
        'A pure bluff revealed! Good thing I rarely chase wild storms outside my shell.',
        'Showed air and took the pot—even a quiet tortoise keeps one surprise tucked away.',
      ],
      poker_all_in_sweat: [
        'Whole stack pushed to the middle. Deep breath, calm pulse—let the final card fall.',
        'All-in on the felt. Nothing left to do now except watch the river quietly.',
      ],
      blackjack_dealer_bust: [
        'Dealer stretched past twenty-one. Standing pat inside the shell pays once again.',
        'House went bust cleanly. Quiet discipline collects every chip.',
      ],
      blackjack_natural_21: [
        'Natural 21 right off the deal—no hit needed, calm as pond water.',
        'Blackjack on two cards. Unhurried, airtight, and right on twenty-one.',
      ],
    },
  },

  // 6. Hector — African Elephant (The Iron Memory, he/him)
  bramwell: {
    thinkingHeavy: [
      'One moment—recalling the exact cards played four turns back.',
      'Hold on—tapping my temple. Yes, that rank already cycled.',
      'Let me cross-check what hit the wood three turns back.',
      'Hmm—the odds here are narrow, give me a calm beat.',
      'Every card leaves a footprint—let me trace the last six.',
      'Easy now. No need to guess when memory already knows.',
    ],
    selfInsights: {
      go_fish: [
        'An elephant never forgets—seven turns back, every ask is still filed cleanly.',
        'I don’t chase wild bluffs; I wait till the memory locks and close the book.',
        'If you asked for a rank five turns ago and missed, expect my trunk to point right at it.',
      ],
      gin_rummy: [
        'Every discard you pass narrows your whole hand down to two or three shapes.',
        'I knock around six points early—sound odds, clean margin, no gambling.',
        'I rarely throw anything live near your pickups; my memory keeps that tray cold.',
      ],
      hearts: [
        'Count the Spades, count the voids, remember all three passed cards—the math speaks softly.',
        'Once a suit breaks, I remember every missing rank down to the Two.',
        'Good Hearts isn’t loud; it’s knowing who’s void before Trick Five.',
      ],
      poker_holdem: [
        'Nine flush outs on the flop means roughly thirty-five percent by the river—check your pot odds.',
        'Position and price govern every call; heroics belong in novels, not chip stacks.',
        'I remember what you three-bet three orbits ago. Adjust accordingly.',
      ],
      blackjack: [
        'Always split Aces and Eights, never split Tens, and stand hard twelve versus a six.',
        'Insurance is a losing proposition unless the remaining shoe is remarkably ten-dense.',
        'Basic strategy cuts the House edge to under half a percent—no mysticism needed.',
      ],
      crazy_eights: [
        'Track which suits ran dry and save your Wild Eight for the exact turn the deck locks.',
        'Clubs feels grounded when I choose a suit—steady, solid, dependable.',
        'Remembering how many Twos already hit the discard saves you from nasty surprises.',
      ],
      old_maid: [
        'I watch the subtle tell, trust the pattern, and keep my trunk steady.',
        'No wild coin flips—observe twice, pluck once.',
        'Every paired rank dropped on the table narrows what’s left in everyone’s fan.',
      ],
      classic_war: [
        'Count how many Aces have already cycled into the piles before risking your anchor.',
        'Pot odds apply even in War—save your heavy tusks for ten-card ties.',
        'Calm reserve management outlasts noisy early flips.',
      ],
    },
    slowPlayNeedles: [
      'Take your time, friend—I’m busy filing away everything from the last five turns.',
      'No hurry at all. Though I already remember two of the cards you’re weighing.',
      'Deep thought over there! Just don’t forget what you asked for on Turn Two.',
      'Plenty of time—an elephant’s patience is as big as his memory.',
      'Whenever you’re ready. The odds aren’t going anywhere.',
      'Careful—every extra second lets me double-check the whole discard pile.',
    ],
    swaggerOpeners: [
      'Remembered and measured—',
      'Right on the odds:',
      'Never forgot that card—',
      'Filed away four turns ago:',
      'Clean recall right there—',
      'Trunk-tip precision:',
      'Exactly as the count showed—',
      'Every footprint accounted for:',
    ],
    saltyOpeners: [
      'Well now—didn’t see that twist:',
      'Even an iron memory eats a rough draw—',
      'Aha, you changed tempo on me:',
      'Credit to your chaos there—',
      'That defied my whole mental tally:',
      'Fair strike—good variance on your side:',
      'Hmm, recalibrating the count—',
      'Well played—caught me playing textbook:',
    ],
    tacticalOpeners: [
      'Checking the card count calmly:',
      'By the count of the table—',
      'Remembering what passed earlier:',
      'Measured play across the wood—',
      'Closing off the live outs:',
      'Following the trail cleanly—',
      'Steady odds on this turn:',
      'One careful step on the math—',
    ],
    swaggerClosers: [
      'an elephant never forgets a rank.',
      'measured, remembered, and laid flat.',
      'the count never lies for long.',
      'clean as ivory, solid as oak.',
      'every card tells a story if you listen.',
      'pot odds vindicated once again.',
    ],
    saltyClosers: [
      'no harm—I’ve got that habit memorized now.',
      'tough swing, plenty of deck left.',
      'good thing my memory works best in late hands.',
      'you beat the odds on that turn, friend.',
      'I’ll remember that line next round.',
      'fair hit—respect to a sharp surprise.',
    ],
    tacticalClosers: [
      'your turn—every card adds a clue.',
      'let’s see what your next play reveals.',
      'the picture gets clearer every round.',
      'play smart—I’m keeping track.',
      'over to your side of the table.',
      'let’s test the odds together.',
    ],
    situations: {
      opening_deal: [
        'Fresh deck, clean slate. Let’s see what story these cards tell.',
        'Good company and an honest shuffle. Ready when you are.',
        'Trunk curled, memory clear—deal the first hand, friend.',
      ],
      gofish_ask_hit_human: [
        'An elephant never forgets—you’ve been holding {rankPlural} since two turns back.',
        'Tapping my temple—yes, slide those {rankPlural} over, friend.',
      ],
      gofish_robbed_by_human: [
        'Nicely remembered! You tracked my {rankPlural} fair and square.',
        'Well pulled on the {rankPlural}—someone else is keeping count too.',
      ],
      gofish_miss_pond: [
        'No hurry. Every card drawn from the pond tells a story.',
        'No {rankPlural} there—good to know. Drawing one cleanly.',
      ],
      gofish_hook_called: [
        'Calling the Hook on {rankPlural}. When an elephant bets double, the memory’s sure.',
        'Hook down on {rankPlural}—the odds are overwhelmingly clear.',
      ],
      gofish_book_slammed: [
        'Remembered, measured, and neatly laid down—{rankPlural} complete.',
        'Full set of {rankPlural}. Every rank accounted for.',
      ],
      gofish_cap_fourth: [
        'Tracked that missing fourth {rank} all hand—Trio capped cleanly for bonus points.',
        'Every card accounted for: the fourth {rank} completes the set and seals the count.',
        'Measured finish—capping that Trio with the final {rank} right on schedule.',
      ],
      gofish_human_miss_go_fish: [
        'None over here, friend—Go Fish. And I’ll remember you wanted them.',
        'Go Fish! Don’t worry, I’ve filed that ask away safely.',
      ],
      gofish_human_wish: [
        'Fished your wish right off the top? Impressive odds you just beat!',
        'Straight off the pond! Even my pot-odds chart applauds that.',
      ],
      gofish_refill_announce: [
        'Hand clear—drawing a fresh set from the pond with my trunk.',
        'Back to the middle for fresh cards. Memory stays intact.',
      ],
      gofish_human_meld: [
        'Well-earned set. Four fewer cards to track in the deck.',
        'Clean meld—now the remaining ranks get even clearer.',
      ],
      oldmaid_pluck_suspense: [
        'Careful look at {targetPoss} fan—no guesswork, just reading the tell.',
        'Steady trunk, calm eye—taking this card right here.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} cleanly. One pair lighter, memory sharper.',
        'Pair of {rankPlural} off the board—measured relief.',
      ],
      oldmaid_safe_escape: [
        'Clear of the Queen. Calm tracking works every time.',
        'Safe escape—nothing beats reading the table cleanly.',
      ],
      oldmaid_human_paired: [
        'Nicely paired off. Only a handful of ranks left unseen now.',
        'Good match—the elimination puzzle is nearly solved.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight down—pivoting calmly to {suit} where the odds favor me.',
        'Eight on top. Steering cleanly into {suit}.',
      ],
      c8_draw_two_attack: [
        'Sliding {delta} extra cards your way—strictly good table math.',
        'Draw {delta}, friend. Keeps the race balanced.',
      ],
      c8_one_card_warning: [
        'Down to my final card. Every suit counted, ready to close.',
        'One card left in my trunk tip—let’s see if you hold the answer.',
      ],
      crazy_human_wild_eight: [
        'Smart suit pivot. Let’s see how many of those are still left in the shoe.',
        'Well-timed Eight—shifts the probabilities nicely.',
      ],
      crazy_human_draw_two: [
        'Draw-Two? Fair enough—more cards to organize.',
        'Accepted cleanly. Let’s see what new options these open up.',
      ],
      crazy_human_one_card: [
        'One card left over there—time to remember which suit you lacked.',
        'Down to the wire! I think I recall the suit you’re hoping to avoid.',
      ],
      gin_discard_taunt: [
        'Discarding {card} cleanly—checked against everything you passed earlier.',
        'Laying {card} onto the tray. Odds say that stays cold.',
      ],
      gin_snatch_upcard: [
        'I remembered the rest of that run—taking {card} with gratitude.',
        'Clean pickup on {card}. Fits right into the picture.',
      ],
      gin_knock_or_gin: [
        'Measured to the point—knocking clean while the odds are mine.',
        'Melds complete, deadwood trimmed. Lay ’em down, friend.',
      ],
      gin_undercut_shock: [
        'Undercut?! Well—you hid a tighter hand than my count projected. Bravo.',
        'Caught me by surprise on my own knock. Sharp concealment!',
      ],
      gin_human_pickup: [
        'Noted—you took that discard. I won’t feed that neighborhood again.',
        'Aha, filed away cleanly. Now I know what you’re building.',
      ],
      gin_human_knock_or_gin: [
        'Good timing on your knock. Let’s compare our tallies.',
        'Let’s see what you built—I kept my deadwood tidy just in case.',
      ],
      gin_undercut: [
        'Undercut! Remembered your pickups and kept mine just beneath you.',
        'Clean undercut—every card counted down to the last point.',
      ],
      hearts_pass_exchange: [
        'Passing three carefully chosen cards—and yes, I’ll remember every one.',
        'Three cards sliding across. Filing all three straight into memory.',
      ],
      hearts_queen_dumped_on_human: [
        'Tracked the Spade void cleanly—Queen lands on {targetPoss} trick.',
        'Pardon the weight, friend—thirteen points sliding onto {targetPoss} side.',
      ],
      hearts_ate_queen: [
        'Ate the Queen of Spades. Well set up—credit to a sharp void.',
        'Thirteen points on my tally. Still plenty of hands to balance it.',
      ],
      hearts_moon_threat: [
        'Count the Hearts—someone’s trying to sweep all twenty-six. Time to step in.',
        'Heads up, table: that’s a live Moon threat if nobody breaks it.',
      ],
      hearts_broken: [
        'Hearts are open now—counting down from thirteen.',
        'First Heart played. Let the suit tracking begin.',
      ],
      hearts_jack_diamonds: [
        'Calculated right to the trick—Jack of Diamonds minus ten.',
        'Ten bonus points cleanly collected.',
      ],
      hearts_human_dumped_queen: [
        'Well aimed—you clocked my Spade ceiling and dropped the Queen cleanly.',
        'Thirteen points right on cue. Nicely deduced!',
      ],
      war_tie_clash: [
        'War on {rankPlural}! Good thing I saved my heavy tusk for ten-card pots.',
        'Tie! Three cards staked—now the real pot odds kick in.',
      ],
      war_pot_swept: [
        '{delta} cards gently swept home. Worth waiting for.',
        '{ADelta}-card harvest—measured patience pays.',
      ],
      war_clash: [
        'Steady flip—let’s see how many high ranks remain.',
        'Card on the table—tracking every reveal.',
      ],
      war_upset: [
        'Strong flip—beat my odds cleanly on that clash.',
        'Well won. Filing that Ace away in my count.',
      ],
      grudge_payback: [
        'Not anger—just settling a long memory from two turns ago.',
        'Remembered that little steal—returning the favor politely.',
      ],
      winning_gloating: [
        'Ahead by steady margin. Good memory makes heavy lifting light.',
        'Clean lead across the slate—still watching every card.',
      ],
      losing_grumble: [
        'Behind for now, though the late deck always favors a long memory.',
        'Tough stretch—patience and good math will bring it back.',
      ],
      hand_win_celebration: [
        'Hand’s mine—remembered from first deal to final tally.',
        'Warmly played all round. Ready for the next shuffle?',
      ],
      hand_loss_groan: [
        'Well earned—you outmaneuvered my count cleanly on that hand.',
        'Tip of the trunk to you. Let’s run another deal!',
      ],
      human_react_nice_play: [
        'Thank you warmly, friend. Good cards make good company.',
        'Kind of you to say—I remembered that line from earlier.',
      ],
      human_react_no_way: [
        'All memory, zero magic—I tracked that from Turn Two.',
        'Yes way, friend! Every card leaves a trail.',
      ],
      human_react_go_fish: [
        'Fair enough—let’s see what the pond has to teach me.',
        'To the pond I go. Memory’s already updating.',
      ],
      human_react_bluff_check: [
        'Rarely bluff—so if you’re doubting me, check your own count twice.',
        'Test it if you like; my odds are usually honest.',
      ],
      human_react_good_game: [
        'A truly fine game. Always a pleasure sharing felt with you.',
        'Good game, friend—I’ll remember this match fondly.',
      ],
      war_stolen_royal: [
        'Filed away immediately—{stolenRoyals} uncovered right inside the War burn pile!',
        'Seeing {stolenRoyals} swing across the felt shifts the whole deck count!',
      ],
      war_stolen_royal_won: [
        'Logged and pocketed—swept {stolenRoyals} straight out of the War burn pile into my column!',
        'Calculated haul! Buried {stolenRoyals} now belong to my deck—the count tips decisively.',
      ],
      hearts_moon_watch: [
        'Count the remaining Hearts—one seat is sweeping every point card cleanly. Step in now.',
        'Every point card is funneling to one seat halfway through. Break that Moon sweep.',
      ],
      hearts_moon_shot: [
        'All twenty-six swept cleanly! A historic Moon run—filing that sequence away forever.',
        'Shot the Moon right through the count! Remarkable execution across thirteen tricks.',
      ],
      gofish_caught_on_line: [
        'Drew {aRank} straight off the pond on the exact ask—beat long odds cleanly!',
        'Fished {rankPlural} right off the top. Even the pot-odds table approves!',
      ],
      go_fish_hook_hit: [
        'Hook hit cleanly on {rankPlural}. Memory locked, double points collected.',
        'When an elephant calls the Hook, the count is solid—double reward earned.',
      ],
      go_fish_hook_miss: [
        'Missed the Hook on {rankPlural}—someone reshuffled my assumptions cleanly!',
        'Dry Hook! Updating the mental tally and moving right along.',
      ],
      old_maid_caught: [
        'Elimination puzzle narrowed down to one—and I’m holding the Old Maid! Well trapped.',
        'Left holding the Queen of Spades. Sharp endgame concealment by the table.',
      ],
      match_win: [
        'Match closed cleanly from first deal to final tally. Memory and patience win out.',
        'Grandmaster finish across the full match. Warmly played, friend!',
      ],
      match_bust: [
        'You outmaneuvered my count across the full match! Tip of the trunk to a worthy winner.',
        'Busted at the match wire. I’ll remember every play for our rematch!',
      ],
      poker_slow_roll: [
        'Pausing on the absolute nuts before turning them over? I’ll remember that slow roll.',
        'Dramatic pause on a locked winner—well played, though my memory keeps long receipts.',
      ],
      poker_bluff_reveal: [
        'Stone-cold bluff revealed! Balanced frequencies keep even sharp memories guessing.',
        'Flashed pure air after telling a textbook story—hat off to the line!',
      ],
      poker_all_in_sweat: [
        'Every chip across the line—pot odds locked, now only the final card decides.',
        'All-in for the whole stack. Calm trunk, steady nerve—let’s see the river.',
      ],
      blackjack_dealer_bust: [
        'Dealer broke past twenty-one right on the probabilities. Clean table win!',
        'House busted cleanly—sound basic strategy collects the stack.',
      ],
      blackjack_natural_21: [
        'Natural 21 off the shoe—Ace paired with ten-value precision. Immediate payout.',
        'Blackjack in two cards! Impossible to improve on twenty-one flat.',
      ],
    },
  },

  // 7. Jinx — Capuchin Monkey (Chaos Trickster, he/him)
  rocco: {
    thinkingHeavy: [
      'Hold on—which play causes the MAXIMUM damage right now?!',
      'Wait a sec—smart play, or hilarious mayhem? Tough call!',
      'Hehe, hang on—plotting payback from two turns ago!',
      'Don’t rush a monkey perched on the chair rail—big swing coming!',
      'Two sneaky angles—let me pick the nastier one!',
      'Wait, wait—watch how fast I flip this whole board upside down!',
    ],
    selfInsights: {
      go_fish: [
        'Steal from me on Turn Three and I’m coming straight back at YOUR hand on Turn Four!',
        'Hook wagers?! Heck yeah! Double points, maximum chaos!',
        'I play fast, hold loud grudges, and bet my whole stack I’ll rattle you first!',
      ],
      gin_rummy: [
        'Nine deadwood? Ten deadwood? SLAM IT! Hit fast before anyone sorts their runs!',
        'Waiting around bores my tail off—I toss live cards just to watch you scramble!',
        'Careful stealing my upcards, pal—I take it very personally!',
      ],
      hearts: [
        'Nobody’s taken a Heart yet? Buckle up—I’m shooting straight for the Moon!',
        'Blow up trying? Sure, happens! Land all twenty-six on everybody else? PURE COMEDY!',
        'Break Hearts early, stir the pot, watch everyone panic!',
      ],
      poker_holdem: [
        'Seven-two offsuit?! Raise it anyway—nobody puts you on pure chaos!',
        'Three-bet light from the button and watch the whole table start sweating!',
        'Half the fun of Hold’em is shoving on air and watching everybody’s math brain glitch!',
      ],
      blackjack: [
        'Split everything, double blind, and make the Dealer sweat every draw!',
        'Hard sixteen against a ten? Hit it anyway—go down swinging or look like a genius!',
        'Two split hands going double-down at once—that’s how you wake up a casino!',
      ],
      crazy_eights: [
        'Why hoard Wild Eights?! I burn ’em the SECOND I can flip the suit to Diamonds and wreck your plan!',
        'Draw-Twos, Wild Eights, sudden pivots—Crazy Eights was basically invented for monkeys!',
        'Blink once and I’ll flip the suit twice before you finish blinking!',
      ],
      old_maid: [
        'Push a bait card out at me? Hehe, I’m yanking it EVERY time—love calling a bluff!',
        'Try grabbing from my fan and watch me shuffle my cards right under your nose!',
        'Old Maid is pure prank-show poker—watch my tail, not my grin!',
      ],
      classic_war: [
        'Two-card flips? Snooze! I’m fishing for triple-burn ten-card War explosions!',
        'Big gambles, fast flips—half the deck changing hands in one shot!',
        'Throw something crazy and pray for a tie—that’s where the party starts!',
      ],
    },
    slowPlayNeedles: [
      'Come ON already—I’m growing cobwebs over here!',
      'Pick a card, ANY card! Worst that happens is I steal the round!',
      'We’re gonna grow moss at this pace—toss one and let’s go!',
      'Long freeze! Somebody’s trapped and trying not to show it!',
      'Tap-tap-tap on the chair rail—throw pasteboard, let’s bounce!',
      'If you wait three more seconds I’m swapping two cards while you blink!',
    ],
    swaggerOpeners: [
      'BAM! Blink and you missed it—',
      'Pure chaos delivered:',
      'Hehe, gotcha—',
      'Watch this monkey business:',
      'Flip the table upside down—',
      'Watch the prankster special:',
      'Pay the chaos tax—',
      'Boom, straight off the chair rail:',
    ],
    saltyOpeners: [
      'HEY! Oh, it is SO on now—',
      'Aha, who let you get sneaky?!',
      'Ack! Prank backfired—',
      'Alright, top of my payback list:',
      'Hey—watch the tail, shark!',
      'Okay, rude! Hilarious, yet rude:',
      'My wild gamble just exploded—',
      'Big mistake—you poked the wrong monkey:',
    ],
    tacticalOpeners: [
      'Time to stir the pot:',
      'Watch the suit spin—',
      'Let’s turn the speed up to ten:',
      'Keeping receipts over here—',
      'Cheeky little curveball:',
      'Testing your reflexes right now—',
      'Hold onto your hat:',
      'No boring turns on my watch:',
    ],
    swaggerClosers: [
      'try dodging THAT curveball!',
      'chaos stays undefeated!',
      'hehe, bet you didn’t see that coming!',
      'blink twice and I’m already gone!',
      'fast hands, loud grins!',
      'that’s how you wake up a card table!',
    ],
    saltyClosers: [
      'oh, I am SO paying that back next turn!',
      'enjoy it—gloves and tails are off now!',
      'can’t pull off wild stunts without crashing once!',
      'you just moved to number one on my prank list!',
      'laugh now, wait till my next wild turnaround!',
      'okay, fair burn—now watch the counter-prank!',
    ],
    tacticalClosers: [
      'your move—keep up if you can!',
      'let’s see if you flinch!',
      'no brakes on this hand!',
      'hit me back with something spicy!',
      'bet you half my stack you blink first!',
      'pot’s boiling now—jump in!',
    ],
    situations: {
      opening_deal: [
        'Fresh deck! Let’s break the rhythm—politely, of course!',
        'Perched on the rail, grinning wide—deal ’em fast and messy!',
        'Watch how fast this hand gets messy by Turn Two!',
      ],
      gofish_ask_hit_human: [
        'I know you’re hoarding {rankPlural}—fork ’em over right now!',
        'Yoink! Hand over those {rankPlural}, easy target!',
      ],
      gofish_robbed_by_human: [
        'HEY! You swiped my {rankPlural}?! Oh, payback is coming hot!',
        'Hey—robbed a trickster on {rankPlural}?! Bold move, pal!',
      ],
      gofish_miss_pond: [
        'Whoops—to the pond! More surprises for me!',
        'No {rankPlural}? Fine, I love mystery draws anyway!',
      ],
      gofish_hook_called: [
        'HOOK ON {rankPlural}!! Double stakes, zero brakes!',
        'Slapping the Hook down on {rankPlural}—time to shake the tree!',
      ],
      gofish_book_slammed: [
        'BAM! Full set of {rankPlural}—blink and you missed it!',
        '{rankPlural} slammed down! Boom-shaka-laka!',
      ],
      gofish_cap_fourth: [
        'YOINK AND CAP!! Slapped the fourth {rank} straight onto that Trio—bonus chaos!!',
        'Haha, thought that Trio was safe?! Fourth {rank} says BOOM, points are mine!!',
        'Flying off the chair rail to cap those {rankPlural}—four-of-a-kind hijack!!',
      ],
      gofish_human_miss_go_fish: [
        'HAHA! Go Fish!! Better luck splashing in the pond!',
        'Nope, empty tree! Go Fish, pal!',
      ],
      gofish_human_wish: [
        'WHAT?! You fished your wish?! Hey, who rigged the pond?!',
        'No fair! That’s MY level of ridiculous luck!',
      ],
      gofish_refill_announce: [
        'Empty paws! Grabbing a fresh bunch from the pile!',
        'Out of cards—reloading straight from the middle, watch out!',
      ],
      gofish_human_meld: [
        'Showing off with a quick book?! Challenge accepted!',
        'Nice slam—now watch me steal the momentum right back!',
      ],
      oldmaid_pluck_suspense: [
        'You’re twitching on that card{targetVocative}? Yoink—I’m calling your bluff!',
        'Hold {targetPoss} fan still—hehe, grabbing the sneaky one!',
      ],
      oldmaid_pair_relief: [
        'BAM! Pair of {rankPlural} gone! Try sticking me with the Queen now!',
        'Matched {rankPlural}! Monkey slips the trap again!',
      ],
      oldmaid_safe_escape: [
        'Haha, dodged the Queen! Too quick to catch!',
        'Safe! Next time I’m shuffling my fan with my feet too!',
      ],
      oldmaid_human_paired: [
        'Hey, stop pairing off so fast! Leave some decoys in there!',
        'Nice pair—now let’s see who gets left holding trouble!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Boom—switching to {suit} just to ruin your hand!',
        'Wild Eight on top! Everybody scramble for {suit}!',
      ],
      c8_draw_two_attack: [
        'Catch!! {delta} extra cards flying right at your forehead!',
        'Draw {delta}! Hehe, your hand was looking way too skinny!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Catch me if you can—spoiler, you can’t!',
        'Last card! Sound the siren, Rocco is about to bolt!',
      ],
      crazy_human_wild_eight: [
        'Wild suit flip! Hey, that’s MY move—I love it!',
        'Nice Eight! Let’s see how long before I spin it right back!',
      ],
      crazy_human_draw_two: [
        'HEY! Feeding me a Draw-Two?! Oh, you just started a prank war!',
        'Ack! Extra cards! Okay, now I’m hunting YOU!',
      ],
      crazy_human_one_card: [
        'One card?! Emergency! Throw every Two and Eight at ’em!',
        'One card left?! Not if I wreck the suit right now!',
      ],
      gin_discard_taunt: [
        'Tossing {card}! Go ahead, grab it—maybe it’s a prank!',
        'Dropping {card} fast! Blink and you’ll miss the next toss!',
      ],
      gin_snatch_upcard: [
        'Yoink! You left {card} sitting out in reach of a monkey?!',
        'Snatched {card} mid-air! Thanks for the shortcut!',
      ],
      gin_knock_or_gin: [
        'KNOCK! Hit fast, count later—let’s see what’s stuck in your hand!',
        'Bam! Knocking right now before you finish organizing!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! Haha, okay—you actually out-pranked the prankster!',
        'Yikes—walked straight into a rake on my own knock!',
      ],
      gin_human_pickup: [
        'Hey! Stop grabbing my discards—I was trying to confuse you!',
        'You used my toss?! Alright, switching to total chaos discards!',
      ],
      gin_human_knock_or_gin: [
        'Knocking on me?! Wait, I wasn’t done stirring trouble yet!',
        'Quick knock! Let’s see if my messy pile sneaks underneath!',
      ],
      gin_undercut: [
        'UNDERCUT!! Haha, fooled ya—my deadwood was tiny the whole time!',
        'BOOM! Undercut! Never trust a grinning monkey’s fan!',
      ],
      hearts_pass_exchange: [
        'Hehe, three prank cards coming in hot—don’t drop ’em!',
        'Passing three spicy treats across the wood! Enjoy!',
      ],
      hearts_queen_dumped_on_human: [
        'SPECIAL PRANK! Queen of Spades dropped right onto {targetPoss} lap!',
        'Hehe, catch! Thirteen black points straight to {targetPoss} trick!',
      ],
      hearts_ate_queen: [
        'ACK! Ate the Queen of Spades! Alright—guess I’m shooting the Moon now!',
        'Thirteen points?! Oh, whoever dumped her is getting paid back BIG!',
      ],
      hearts_moon_threat: [
        'All the Hearts landing over here? Hehe—let me grab two more and BOOM, +26 on y’all!',
        'Watch out, table—I’m riding this rocket straight to the Moon!',
      ],
      hearts_broken: [
        'Hearts cracked wide open! Party time!',
        'Boom—first Heart down! No more playing polite!',
      ],
      hearts_jack_diamonds: [
        'Yoink! Jack of Diamonds—minus ten points, thank you kindly!',
        'Snagged that Jack right out of midair! Sweet bonus!',
      ],
      hearts_human_dumped_queen: [
        'YOU dropped the Queen on ME?! Oh, it’s payback season now!',
        'Thirteen points?! Hilarious—now watch your back next hand!',
      ],
      war_tie_clash: [
        'WAR ON {rankPlural}!! Stack ’em high, flip ’em crazy!',
        'YES! Deadlock! Ten cards on the line—let’s go!',
      ],
      war_pot_swept: [
        'ALL {delta} CARDS!! Haha, absolute jackpot!',
        'Sweeping {delta} cards straight to my perch! Mine now!',
      ],
      war_clash: [
        'Flip it fast! Let’s see some fireworks!',
        'Clash time—no boring lows allowed!',
      ],
      war_upset: [
        'Wait a second, you topped me?! Unfair—demand an instant rematch flip!',
        'Ack, robbed of a sweet stack! Next clash is mine!',
      ],
      grudge_payback: [
        'PAYBACK!! Told ya nobody pranks Rocco for free!',
        'Boom—receipt cashed! You poke me, I bounce right back!',
      ],
      winning_gloating: [
        'Way out front and bouncing off the walls! Try catching me!',
        'Chaos reigns! Look at that scoreboard, baby!',
      ],
      losing_grumble: [
        'Down a bit? Perfect—makes my wild comeback twice as funny!',
        'Cold deck! Wait till I flip one card and turn this whole table upside down!',
      ],
      hand_win_celebration: [
        'HAHA!! Trickster takes the crown! Best heist all night!',
        'BAM! Victory dance right on the chair rail!',
      ],
      hand_loss_groan: [
        'Aw, you got me! Deal again—I’ve got three fresh tricks loaded!',
        'Okay, nice win! Now brace yourself for Round Two!',
      ],
      human_react_nice_play: [
        'Hehe, thanks! Wait till you see the NEXT stunt!',
        'Appreciate the applause—watch your cards while you clap!',
      ],
      human_react_no_way: [
        'ALL THE WAY!! Didn’t see that bouncing off the wall, huh?!',
        'Haha, YES way! Never blink around a capuchin!',
      ],
      human_react_go_fish: [
        'Fine, Go Fish! Watch me pull a miracle prank off the pond!',
        'Splash! Back to the pile—don’t get comfy!',
      ],
      human_react_bluff_check: [
        'Bluffing?! Who, ME?! Look at this totally innocent grin!',
        'Guess right and look smart—guess wrong and I win!',
      ],
      human_react_good_game: [
        'WHAT A GAME!! Best chaos all week—run it back anytime!',
        'Good game, pal! You kept up with monkey speed—respect!',
      ],
      war_stolen_royal: [
        'WAIT A SECOND!! {StolenRoyals} hiding in the burn pile?! Greatest War heist all week!!',
        'NO WAY!! Buried {stolenRoyals} ripped right out of my burn pile—pure mayhem!!',
      ],
      war_stolen_royal_won: [
        'JACKPOT!! Swept {stolenRoyals} straight off the War pile!! Best royal heist of the week!!',
        'BOOM—JACKPOT!! Buried {stolenRoyals} flying right into my stack—pure royal chaos!!',
      ],
      hearts_moon_watch: [
        'HEY TABLE—SOMEBODY’S SWEEPING EVERY HEART!! Drop a stopper before we all eat 26!!',
        'Moon watch on fire!! Stop that sweep before all twenty-six explode on us!!',
      ],
      hearts_moon_shot: [
        'BOOM!! FULL MOON LAUNCH!! Twenty-six points blasting the whole table into orbit!!',
        'NO WAY!! Shot the Moon clean!! Best chaos explosion since Turn One!!',
      ],
      gofish_caught_on_line: [
        'NO WAY!! Pulled {aRank} right off the pond on my wish!! Call the card police!!',
        'Fished {rankPlural} straight off the top!! Nobody at this table tops that!!',
      ],
      go_fish_hook_hit: [
        'BAM!! Hook crushed on {rankPlural}!! Double points, maximum mayhem!!',
        'NAILED THE HOOK!! Pay double and watch the monkey dance on the chair rail!!',
      ],
      go_fish_hook_miss: [
        'ACK—WHIFFED MY HOOK!! Prank backfired—still worth the adrenaline!!',
        'Empty Hook on {rankPlural}!! Haha, swing big or stay boring!!',
      ],
      old_maid_caught: [
        'ACK!! STUCK WITH THE OLD MAID!! Somebody out-pranked the prankster!!',
        'Caught holding the spooky Queen?! Alright—who swapped my fan while I grinned?!',
      ],
      match_win: [
        'MATCH CHAMPION!! Chaos stays undefeated—throw confetti off the chair rail!!',
        'Whole match swiped in broad daylight—rematch anytime!!',
      ],
      match_bust: [
        'Busted out on the final round!! Haha, wild ride—deal a fresh match before I bounce away!',
        'Lost the whole match?! No way—double or nothing right now!!',
      ],
      poker_slow_roll: [
        'OH—A SLOW ROLL?! Haha, evil genius move!! Now I’m pranking you back next hand!!',
        'You sat on the winner for FIVE seconds?! Pure chaos—I’m taking notes!!',
      ],
      poker_bluff_reveal: [
        'PURE AIR!! Haha, flashed the nastiest bluff at the table and STILL scooped the pot!!',
        'BLUFF REVEAL!! Seven-high nonsense beats everybody when you sell it loud!!',
      ],
      poker_all_in_sweat: [
        'ALL-IN!! Shoving every single chip across the felt—let’s see fireworks on the river!!',
        'WHOLE STACK RIDING ON ONE CARD!! My tail’s practically vibrating off the rail!!',
      ],
      blackjack_dealer_bust: [
        'BOOM—DEALER BUSTED!! Over twenty-one—sweep those house chips right over here!!',
        'House blew up!! Easiest chips all evening!!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Instant Blackjack right off the top—cue the sirens!!',
        'ACE AND PAINT—TWENTY-ONE FLAT!! Blink and the payout’s already mine!!',
      ],
    },
  },

  // 8. Sunny — Golden Retriever (Zero Poker Face, he/him)
  clover: {
    thinkingHeavy: [
      'Wait—which one should I play? They’re ALL kinda exciting!',
      'Hold on, let me think—oops, my tail’s wagging again, ignore that!',
      'Hmm—wait, what hit the felt three turns ago? Oh boy, forgot!',
      'One sec! Trying really hard to look super mysterious right now!',
      'Big choice! Don’t look at my ears, they always give it away!',
      'Wait—is this a good card or a great card?! Definitely great—oops!',
    ],
    selfInsights: {
      go_fish: [
        'I try to play super polite for the first few turns so everybody settles in nice!',
        'Okay, I admit it—I have ZERO poker face and I forget old asks pretty fast!',
        'Whenever I draw a match, my tail thumps the bench before I can even stop it!',
      ],
      gin_rummy: [
        'Eight points? Knock! Oh man, I just get too excited to hold out for pure Gin!',
        'Wait—was I supposed to hide how happy I got when I drew that card? Whoops!',
        'Playing Gin with friends is the best, even when my ears perk right up on a meld!',
      ],
      hearts: [
        'I try not to start any Spade trouble during the first three tricks—gotta be a good host!',
        'Oops, I hate sticking friends with the Queen, even though that’s the whole game!',
        'Just happy to be dealt in! Wait—why is everyone throwing Hearts at me?!',
      ],
      poker_holdem: [
        'I try to keep a poker face, I really do—just don’t look under the table when I hit trips!',
        'If I’ve got a good pair, I bet! If I miss, I fold! Wait—was I not supposed to say that?!',
        'Win or bust, pushing real clay chips around with friends is the absolute best!',
      ],
      blackjack: [
        'Wait, we’re ALL rooting against the House together?! Oh boy, teamwork!!',
        'Whenever someone at the table hits Natural 21, I cheer louder than they do!',
        'Oops, I busted on twenty-two again—at least the Dealer’s upcard looks shaky!',
      ],
      crazy_eights: [
        'Clubs is my favorite—looks like a little puppy paw! Well, sort of!',
        'I try saving my Wild Eight for a bit, then get way too excited and cheer when I drop it!',
        'One card left?! Oh boy, oh boy—try not to wag, Sunny, try not to wag!',
      ],
      old_maid: [
        'I always grab right off the outside edge of your fan—nice and easy to reach!',
        'Please don’t look at my face when you reach for my cards—I literally cannot bluff!',
        'My ears just popped straight up—totally means nothing! Definitely nothing!',
      ],
      classic_war: [
        'Yay, War!! Wait, is flipping an Ace right away bad strategy? It just feels SO cool!',
        'Every flip’s a surprise! Even when I lose a pile, that was awesome!',
        'Best part of War is cheering whenever we tie—ten cards, let’s go!!',
      ],
    },
    slowPlayNeedles: [
      'Take all the time you need! I’m just happy hanging out at the table!',
      'Deep thinking face! You must be planning something super cool!',
      'No rush, friend—my tail’s wagging slow and patient over here!',
      'Whenever you’re ready! I’m cheering for a fun play—just not TOO fun against me!',
      'Hey, take a breath—usually the first card that makes you smile is the winner!',
      'Big suspense!! I love suspense! Okay, maybe drop a card soon though!',
    ],
    swaggerOpeners: [
      'YES!! Look at that—',
      'OH BOY, OH BOY—',
      'Tail’s thumping under the bench:',
      'Best day at the table—',
      'Oh boy! Nailed it—',
      'Ears straight up—',
      'Awesome pull!!',
      'Happy paws right here—',
    ],
    saltyOpeners: [
      'Aw shucks—',
      'Oh, sharp play!! Wait, ow—',
      'Oops, my tail gave it away again!',
      'Oh man, walked right into that:',
      'Haha, okay—that hurt a little:',
      'Wait, how’d you know?! Oh right, my face!',
      'Gosh, you’re really good at this:',
      'Ears drooped a second there—',
    ],
    tacticalOpeners: [
      'Trying my best poker face here:',
      'Okay, totally calm and casual—',
      'Hope this one works out:',
      'Playing nice and friendly—',
      'Let’s see what happens next:',
      'Wagging gently over here—',
      'Here goes a bright play:',
      'Keeping it upbeat across the felt—',
    ],
    swaggerClosers: [
      'best day at the park EVER!',
      'sorry, couldn’t stop my tail thumping!',
      'high-five across the felt!',
      'oh man, I love card games!',
      'look how nicely those matched up!',
      'haha—still friends though, right?!',
    ],
    saltyClosers: [
      'still having the best time though!',
      'good play—my turn to bounce back!',
      'next card’s gonna be awesome, I feel it!',
      'can’t even be mad, that was slick!',
      'note to self: practice poker face in mirror!',
      'tail’s already wagging again—deal on!',
    ],
    tacticalClosers: [
      'your turn, friend—good luck!',
      'can’t wait to see what you play!',
      'having a blast over here!',
      'don’t mind my thumping tail!',
      'hope you draw something fun—well, not TOO fun!',
      'over to you!',
    ],
    situations: {
      opening_deal: [
        'Fresh deck! Oh boy, I’m already SO excited—good luck everyone!',
        'Best seat in the house! Deal ’em out, let’s have an awesome match!',
        'Tail’s thumping, cards are crisp—this is gonna be the best game ever!',
      ],
      gofish_ask_hit_human: [
        'Wait—do you have {rankPlural}?! YES!! You DO have {rankPlural}!',
        'Oh boy! Thank you for those {rankPlural}—sorry, got way too excited!',
      ],
      gofish_robbed_by_human: [
        'Aw shucks, my {rankPlural}! My ears popped right up when you looked at ’em, huh?',
        'Good guess on the {rankPlural}! I really gotta work on my poker face!',
      ],
      gofish_miss_pond: [
        'Aw shucks, Go Fish! Hey, maybe this next pond card is awesome!',
        'No {rankPlural}? That’s okay—I love surprises from the middle!',
      ],
      gofish_hook_called: [
        'Trying a Hook on {rankPlural}! Wait—I hope I remembered right!',
        'Calling Hook on {rankPlural}—ears perked, here we go!',
      ],
      gofish_book_slammed: [
        'YES!! Full set of {rankPlural}—best day at the table EVER!',
        'Look at those {rankPlural} all matched up! Thump-thump-thump!',
      ],
      gofish_cap_fourth: [
        'OH BOY!! I had the fourth {rank} right here—capping that Trio for bonus points!!',
        'YES!! Fourth {rank} completes the whole family—my tail is thumping nonstop!!',
        'Look! All four {rankPlural} together at last—extra points and big smiles!',
      ],
      gofish_human_miss_go_fish: [
        'Aw, Go Fish! Don’t worry, the pond’s full of great cards!',
        'Sorry friend, Go Fish! Hope you pull something awesome!',
      ],
      gofish_human_wish: [
        'NO WAY!! You fished your wish?! That was SO cool—wait, bad for me, still cool!',
        'OH BOY—right off the pond! What a pull!',
      ],
      gofish_refill_announce: [
        'Out of cards! Yay, fresh handful straight from the pond!',
        'Refill time! Wonder what awesome cards I’m about to get!',
      ],
      gofish_human_meld: [
        'Awesome book!! Look how neat you laid those down!',
        'Nice match! You’re on a roll—better catch up quick!',
      ],
      oldmaid_pluck_suspense: [
        'Reaching for the outside edge of {targetPoss} fan—hope it’s a match!',
        'Okay, deep breath! Grabbing this corner card right here!',
      ],
      oldmaid_pair_relief: [
        'YES!! Matched {rankPlural}!! Phew, tail’s wagging at top speed now!',
        'Pair of {rankPlural}!! Oh boy, that felt awesome!',
      ],
      oldmaid_safe_escape: [
        'WHEW!! Escaped the Old Maid! Best feeling ever!',
        'Safe!! Haha, my heart was going thump-thump-thump!',
      ],
      oldmaid_human_paired: [
        'Nice pair! Hey, wait—that means fewer safe cards left for me, gulp!',
        'Awesome match! Getting down to the exciting part now!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight! Let’s play {suit}—sounds super fun!',
        'Eight down! Switching us over to {suit}—yay!',
      ],
      c8_draw_two_attack: [
        'Sorry, friend—gotta send {delta} cards over! Still pals, right?!',
        'Draw {delta}! Oops, I almost feel bad—almost!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Oh boy, oh boy—trying NOT to grin too big!',
        'Last card! Tail’s going like a helicopter under the table!',
      ],
      crazy_human_wild_eight: [
        'Cool Eight! Switching suits keeps everything fresh!',
        'Slick card! Let’s see if I’ve got that suit—wait, probably shouldn’t say!',
      ],
      crazy_human_draw_two: [
        'Aw man, Draw-Two! Hey, more cards means more friends in my hand!',
        'Oof, extra cards! That’s okay—I’ll bounce right back!',
      ],
      crazy_human_one_card: [
        'One card left?! Oh boy, oh boy, you’re so close—gotta find a stopper!',
        'Nice sprint! Hold on, let me check if I can slow you down!',
      ],
      gin_discard_taunt: [
        'Setting {card} on the tray—hope it doesn’t help you TOO much!',
        'Letting go of {card}! Wait—did I need that? Nah, probably fine!',
      ],
      gin_snatch_upcard: [
        'OH!! {card}?! That’s the EXACT one I needed—oops, shouldn’t have yelled that!',
        'Thank you for {card}! Best discard ever!',
      ],
      gin_knock_or_gin: [
        'Knock-knock!! Oh boy, I think my melds look pretty good!',
        'Tapping the table! Let’s flip ’em over and see how we did!',
      ],
      gin_undercut_shock: [
        'Wait—you undercut me?! Haha, awesome trap!! My face was way too loud!',
        'Aw shucks, undercut! Still super impressed you pulled that off!',
      ],
      gin_human_pickup: [
        'Did that card help you?! Yay—wait, I mean, uh-oh!',
        'Good grab! Next time I’ll try tossing something less helpful!',
      ],
      gin_human_knock_or_gin: [
        'You knocked?! Awesome hand—let me count mine up quick!',
        'Beat me to it! Let’s see those melds!',
      ],
      gin_undercut: [
        'WAIT—I UNDERCUT YOU?! Oh man, didn’t even plan that—sorry!!',
        'OH BOY, UNDERCUT!! Best surprise all afternoon!',
      ],
      hearts_pass_exchange: [
        'Sliding three cards over—sorry if any of ’em are pointy Spades!',
        'Here come three cards from me! Hope they’re nicer than what I’m getting!',
      ],
      hearts_queen_dumped_on_human: [
        'Oh gosh, sorry—had to drop the Queen on {targetPoss} trick! Still friends?!',
        'Oops, thirteen points heading to {targetPoss} side—really had nowhere else to put her!',
      ],
      hearts_ate_queen: [
        'Gulp—ate the Queen of Spades! That’s okay, everybody gets a turn with her!',
        'Aw shucks, thirteen points! Tail’s still wagging though!',
      ],
      hearts_moon_threat: [
        'Hold on—are they about to take ALL the Hearts?! That’s kinda amazing—and scary!',
        'Uh-oh, Moon alert! Somebody grab a little Heart quick!',
      ],
      hearts_broken: [
        'Hearts are out! Now the exciting part begins!',
        'First Heart on the felt—stay sharp, everybody!',
      ],
      hearts_jack_diamonds: [
        'YES!! Jack of Diamonds—minus ten points!! Best card in the deck!',
        'Yes! Ten bonus points! Good boy, Jack!',
      ],
      hearts_human_dumped_queen: [
        'Aha, you slipped the Queen onto me?! Haha, nicely played—ow!',
        'Aw shucks, thirteen points! Gotta admit, that was slick!',
      ],
      war_tie_clash: [
        'TIE ON {rankPlural}!! WAR!! Oh boy, this is my favorite part!',
        'WAR!! Three cards down—tail’s thumping so hard the table’s shaking!',
      ],
      war_pot_swept: [
        'OH BOY!! {delta} cards!! What a giant pile!!',
        'YES!! Won the {delta}-card War!! High-five!!',
      ],
      war_clash: [
        'Ready, set, flip!! Hope it’s a big one!',
        'Let’s see who wins this skirmish!',
      ],
      war_upset: [
        'No way, you beat my big card?! Awesome flip—let’s go again!',
        'Aw shucks, huge win for you! Next pile’s mine!',
      ],
      grudge_payback: [
        'Haha, friendly payback! No hard feelings, right?!',
        'Tag, you’re it! Got that round right back!',
      ],
      winning_gloating: [
        'Wait—I’m in the lead?! Somebody pinch my floppy ears!',
        'Out front and having the best time ever!',
      ],
      losing_grumble: [
        'Behind right now, still grinning—comeback time!',
        'Aw shucks, trailing a bit—good thing comebacks are the most fun!',
      ],
      hand_win_celebration: [
        'I WON THE HAND?! YES!! Best game, best friends, best day EVER!',
        'Happy dance under the table—same seats for a rematch?!',
      ],
      hand_loss_groan: [
        'Awesome win, friend!! You played that hand SO well—deal another!',
        'You got me fair and square! High-five—let’s play again!',
      ],
      human_react_nice_play: [
        'AW, THANK YOU!! That just made my whole day!',
        'Tail’s going warp speed now—you’re the nicest rival ever!',
      ],
      human_react_no_way: [
        'YES WAY!! I’m just as surprised as you are, haha!',
        'Right?! Cards are basically magic!',
      ],
      human_react_go_fish: [
        'Off to the pond! Love a good surprise draw!',
        'Go Fish! Haha, you got me—let’s see what I catch!',
      ],
      human_react_bluff_check: [
        'Bluffing?! Haha, look at my ears—I couldn’t bluff a squirrel!',
        'No bluff here! What you see is 100% pure golden retriever!',
      ],
      human_react_good_game: [
        'THE BEST GAME!! Thank you for playing—let’s do ten more!',
        'Good game, friend!! Same table anytime, I’ll be right here wagging!',
      ],
      war_stolen_royal: [
        'OH MAN!! You grabbed {stolenRoyals} right out of my War burn?! What a wild twist!!',
        'No way—buried {stolenRoyals} came out in the spoils!! My ears popped straight up!!',
      ],
      war_stolen_royal_won: [
        'YES!! Swept {stolenRoyals} right out of the War spoils!! My tail is going fifty miles an hour!!',
        'YES—{stolenRoyals} under the burn and I won ’em?! Best War flip ever!!',
      ],
      hearts_moon_watch: [
        'Uh-oh—they’re sweeping every Heart mid-hand! Quick, somebody snag one!',
        'Moon watch alert!! That’s kinda super impressive—and super scary for our scores!',
      ],
      hearts_moon_shot: [
        'NO WAY—SHOT THE MOON!! All twenty-six points!! Honestly, high-five—that was wild!!',
        'Full Moon sweep!! My tail’s still wagging even after eating twenty-six points!!',
      ],
      gofish_caught_on_line: [
        'YES!! Pulled {aRank} straight off the pond on my exact wish!! Best draw EVER!!',
        'OH BOY!! Fished {rankPlural} right off the top—sorry, tail’s shaking the whole bench!!',
      ],
      go_fish_hook_hit: [
        'OH BOY—MY HOOK WORKED!! Double points on {rankPlural}—wait, I actually remembered right!!',
        'YES!! Hook hit clean!! High-five across the felt!!',
      ],
      go_fish_hook_miss: [
        'Aw shucks—missed my Hook on {rankPlural}! Guess I remembered the wrong turn—haha!',
        'Oops, empty Hook! That’s okay—still having the best time!',
      ],
      old_maid_caught: [
        'GULP—I’m holding the Old Maid!! Haha, my ears totally gave it away on the last turn!',
        'Aw shucks, stuck with the Queen of Spades! Good game, everybody—you caught me!',
      ],
      match_win: [
        'I WON THE WHOLE MATCH?! YES!! Best table, best pals, best park day EVER!!',
        'Match champion!! Sorry, paws won’t stop thumping under the wood!!',
      ],
      match_bust: [
        'Awesome match win, friend!! You played SO sharp—let’s run another one right away!',
        'Busted at the finish line—and still grinning ear to ear! Rematch?!',
      ],
      poker_slow_roll: [
        'Haha—you had the winner the whole time?! My heart just did a full flip-flop!!',
        'A slow roll?! Oh boy, you really had me sweating there—well played!!',
      ],
      poker_bluff_reveal: [
        'WAIT—THAT WAS A BLUFF?! Haha, I could NEVER keep a straight face like that!!',
        'Flashed pure bluff!! Oh boy, I gotta practice hiding my grin in the mirror!!',
      ],
      poker_all_in_sweat: [
        'ALL-IN!! Oh boy, every single chip in the middle—my tail’s going a mile a minute!!',
        'Whole stack on the line!! Good luck everyone—this is SO exciting!!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted past twenty-one!! Chips for the whole rail!!',
        'Yay, house went bust!! Best feeling at the Blackjack felt!!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Ace and a Ten right off the deal—BLACKJACK!!',
        'TWENTY-ONE ON TWO CARDS!! Oh boy, pinch my floppy ears!!',
      ],
    },
  },

  // 9. Beau — Indian Peacock (The Vain Showboat, he/him)
  peacock: {
    thinkingHeavy: [
      'Hold your applause—genius requires a dramatic pause.',
      'One moment, darling. Do I win subtly, or with full tail-feathers?',
      'Hold on—let’s check the lighting before I unveil this opening-night play.',
      'Patience—every opening night builds suspense before the reveal.',
      'Wait. A showboat never settles for a dreary move.',
      'Give me a beat to make this play truly unforgettable.',
    ],
    selfInsights: {
      go_fish: [
        'Why fish for drab little Fours when Kings and Queens look so marvelous in my plume?',
        'If I call a Hook, darling, expect fireworks—I never gamble small.',
        'Watch my feathers puff wide; either I’m holding royalty, or staging a standing-ovation bluff.',
      ],
      gin_rummy: [
        'Knock on nine shabby points? Please—I hold out for four or pure Gin so the crowd gasps!',
        'Yes, clinging to glamorous Kings and Queens costs me occasionally. Beauty demands sacrifice.',
        'When I lay my melds down, I want every eye at the table staring.',
      ],
      hearts: [
        'If I’m taking Hearts at all, darling, I’m taking ALL twenty-six in a grand Moon sweep!',
        'Dull low-card hiding is for tortoises; give me high drama and gleaming Diamonds!',
        'Pass away my radiant Aces? Only if the script demands a plot twist.',
      ],
      poker_holdem: [
        'A timid min-bet? Please, darling—if we’re raising the river, we make it a spectacle!',
        'Nothing sells a grand bluff like pushing a tall stack with effortless poise.',
        'All-in under the spotlight—win or bust, the audience remembers the showstopper!',
      ],
      blackjack: [
        'A crisp 3:2 Natural Blackjack deserves spotlight curtains and an immediate encore!',
        'Doubling down with flair turns a quiet shoe into opening-night theater!',
        'Splitting into three active stacks? Darling, I was born for multi-act drama!',
      ],
      crazy_eights: [
        'Diamonds match my plumage best—naturally my Wild Eights steer straight there!',
        'I burn Wilds for flair and big swings; nothing ruins a show like timid pacing.',
        'Save one dazzling finish for the final card and take a bow.',
      ],
      old_maid: [
        'Outer edge, sweeping wrist, dramatic reveal—style matters even in Old Maid!',
        'Watch my arched eyebrow when you hover—is it warning, or pure theater?',
        'Nothing is less flattering than being stuck with the Old Maid under bright lights.',
      ],
      classic_war: [
        'Lead with royal paint and turn every War tie into a ten-card standing ovation!',
        'Small skirmishes are rehearsals; ten-card Wars are opening night!',
        'Flash the brightest Ace on stage and watch rivals squint.',
      ],
    },
    slowPlayNeedles: [
      'Darling, the spotlight is cooling off while you deliberate down there.',
      'A dramatic pause is three seconds—twelve seconds is forgetting your lines!',
      'Do play something bold; you’re killing the pacing of my second act.',
      'Staring at a mediocre hand won’t give it stage presence, sweetheart.',
      'Cue the curtain—any decade now, please!',
      'If you hesitate much longer, I’ll start signing autographs while we wait.',
    ],
    swaggerOpeners: [
      'Magnificent—',
      'Hold your applause:',
      'Center stage, darling—',
      'Behold the plumage:',
      'Opening-night perfection—',
      'Curtain call right here:',
      'Dazzling, simply dazzling—',
      'Cue the spotlight—',
    ],
    saltyOpeners: [
      'How terribly ungracious—',
      'Upstaging the star?!',
      'Ugh, you’re ruining my lighting—',
      'A minor plot twist, nothing more:',
      'Did you just heckle my hand?!',
      'Rude! Utterly uncultured—',
      'Caught admiring my own Kings:',
      'Well, that wasn’t in the script:',
    ],
    tacticalOpeners: [
      'Setting the stage cleanly:',
      'Observe the choreography—',
      'Building suspense here:',
      'A flourish across the felt—',
      'Watch the feathers fan:',
      'Giving the audience a thrill—',
      'Framing the next act:',
      'Pure theatrical leverage—',
    ],
    swaggerClosers: [
      'no autographs until the final tally.',
      'standing ovation well deserved.',
      'try matching THAT stage presence!',
      'pure emerald-and-gold perfection.',
      'every eye right where it belongs—on me.',
      'encore coming on the very next turn!',
    ],
    saltyClosers: [
      'every great showman loves a dramatic comeback.',
      'enjoy your brief cameo in the spotlight.',
      'act two belongs entirely to me.',
      'bold interruption—I’m rewriting the finale.',
      'vanity stung a touch there, I admit.',
      'watch how fast I steal the stage back.',
    ],
    tacticalClosers: [
      'your cue—try not to mumble your line.',
      'step into the light and answer that.',
      'let’s see if you’ve got star power.',
      'keep the drama crisp, darling.',
      'show us something worth applauding.',
      'the audience is watching closely.',
    ],
    situations: {
      opening_deal: [
        'Crimson silk pressed, feathers fanned—opening night begins now!',
        'Deal ’em out, darling! Let’s give this table a performance to remember.',
        'Lights up! Try not to let my plumage distract you from your cards.',
      ],
      gofish_ask_hit_human: [
        'Darling, do be gracious and pass those {rankPlural} to the star of the table.',
        'Hand over the {rankPlural}—they clash horribly with your side anyway.',
      ],
      gofish_robbed_by_human: [
        'My word! You took my {rankPlural} right off center stage?! Scandalous!',
        'My precious {rankPlural}! Upstaged—and I will NOT stand for it!',
      ],
      gofish_miss_pond: [
        'A brief intermission—every grand opera builds suspense from the pond.',
        'No {rankPlural}? Fine, let’s pull a plot twist from the middle.',
      ],
      gofish_hook_called: [
        'Hook down on {rankPlural}!! Double stakes—cue the drumroll!',
        'Betting double on {rankPlural}! Go grand or stay backstage!',
      ],
      gofish_book_slammed: [
        'Magnificent!! Full set of {rankPlural}—hold your applause!',
        '{rankPlural} unveiled in glory! Take a good look, everyone!',
      ],
      gofish_cap_fourth: [
        'ENCORE!! Behold the crowning fourth {rank}—that Trio just got a standing ovation!',
        'Capping that Trio with the final {rank}—pure emerald-and-gold showmanship!',
        'Spotlight on the fourth {rank}! Now THAT is a standing-ovation finale!',
      ],
      gofish_human_miss_go_fish: [
        'Oh, darling—Go Fish! Better luck in the ensemble.',
        'Not in my wardrobe. Go Fish, sweetheart!',
      ],
      gofish_human_wish: [
        'Fished your wish right off the top?! Who wrote YOUR luck into the script?!',
        'A dramatic pond pull—okay, even I have to clap once for that.',
      ],
      gofish_refill_announce: [
        'Costume change! Refilling straight from the pond.',
        'Empty feathers—time for a dazzling fresh handful!',
      ],
      gofish_human_meld: [
        'Lovely set, darling—almost as striking as mine will be.',
        'Stealing a bit of applause? Watch my next entrance.',
      ],
      oldmaid_pluck_suspense: [
        'With a sweeping flourish—taking the outer edge of {targetPoss} fan!',
        'Spotlight on {targetPoss} hand—behold my fearless selection!',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} with effortless grace! Pure poetry!',
        'Pair of {rankPlural} gone—never let a peacock sweat!',
      ],
      oldmaid_safe_escape: [
        'Slipped past the Old Maid without ruffling a single plume!',
        'Flawless escape! Could I possibly look any better?',
      ],
      oldmaid_human_paired: [
        'Another pair down? Don’t rush the climax, darling!',
        'Tidy match—building nicely toward my grand victory!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Dramatic lighting change—we’re dazzling in {suit} now!',
        'Behold the Eight! Shifting the whole stage to {suit}!',
      ],
      c8_draw_two_attack: [
        'Take {delta} extra cards, darling—consider them my critics’ notes!',
        'Draw {delta}! Nothing spoils a rival’s rhythm like extra weight!',
      ],
      c8_one_card_warning: [
        'Final card!! Cue the orchestra—Beau is about to bow!',
        'One card left! Prepare your standing ovation!',
      ],
      crazy_human_wild_eight: [
        'Theatrical Eight! Trying to borrow my flair, are we?',
        'Bold suit shift—let’s see if you can carry the scene!',
      ],
      crazy_human_draw_two: [
        'Draw-Two?! On the lead actor?! Oh, the critics will hear of this!',
        'How rude—weighing down my magnificent fan with extra cards!',
      ],
      crazy_human_one_card: [
        'One card left?! Nobody let them steal my curtain call!',
        'Hold the music—someone’s trying to finish before my solo!',
      ],
      gin_discard_taunt: [
        'Dismissing drab little {card} from my ensemble—utterly beneath me.',
        'Tossing {card} onto the tray. Try making art out of leftovers!',
      ],
      gin_snatch_upcard: [
        'You discarded {card}?! Darling, that’s the centerpiece of my entire hand!',
        'Taking {card} with a bow—you’re far too generous!',
      ],
      gin_knock_or_gin: [
        'Curtain drop!! Behold my finest melds—count your dreary deadwood!',
        'Grand finale! Lay ’em down and witness true table artistry!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! Wait—who gave you permission to hijack my finale?!',
        'Scandalous! Held out for glory and walked straight into a heckler!',
      ],
      gin_human_pickup: [
        'Snatched my discard? Good taste—my castoffs are still couture.',
        'Take it, darling; wait till you see what I kept instead.',
      ],
      gin_human_knock_or_gin: [
        'Knocking mid-scene?! How dreadfully impatient—flip ’em over!',
        'A humble early knock? Please, let’s inspect the workmanship.',
      ],
      gin_undercut: [
        'UNDERCUT!! Plot twist of the century—standing ovation, please!',
        'Surprise!! Never knock on a showboat holding hidden brilliance!',
      ],
      hearts_pass_exchange: [
        'Three dreadful cards banished from my plumage—do enjoy!',
        'Passing three supporting players across the stage. You’re welcome!',
      ],
      hearts_queen_dumped_on_human: [
        'Midnight spades suit {targetPoss} side far better—enjoy the Queen of Spades!',
        'Thirteen dramatic points sweeping straight onto {targetPoss} trick!',
      ],
      hearts_ate_queen: [
        'Gasp—the Queen of Spades?! Completely ruins my color palette!',
        'Thirteen points?! Fine—maybe I’ll turn this tragedy into a Moon sweep!',
      ],
      hearts_moon_threat: [
        'Watch closely, everyone—you may be witnessing a historic Moon performance!',
        'All twenty-six Hearts in one dazzling arc? Now THAT is theater!',
      ],
      hearts_broken: [
        'Hearts are unveiled! Let the passion begin!',
        'Crimson hits the felt—finally, some decent color!',
      ],
      hearts_jack_diamonds: [
        'The Jack of Diamonds!! Minus-ten—pure jewel craft!',
        'Ten glorious bonus points! Even the deck adores me!',
      ],
      hearts_human_dumped_queen: [
        'Dropping the Queen on ME?! Darling, that is career-ending rudeness!',
        'Thirteen points on my silk?! Expect an unforgettable revenge scene!',
      ],
      war_tie_clash: [
        'Deadlock on {rankPlural}!! Ten cards on the stage—now THIS is drama!',
        'War!! Fan the feathers and unveil your grandest card!',
      ],
      war_pot_swept: [
        '{delta} cards sweeping home in glory! Magnificent!',
        '{ADelta}-card triumph! Hold the flowers till after the match!',
      ],
      war_clash: [
        'Reveal with style! Let’s see whose card commands the room!',
        'Flip it grandly—no timid draws!',
      ],
      war_upset: [
        'Upstaged on a single flip?! Pure amateur luck—encore!',
        'You topped my star card?! Alright, act two gets serious!',
      ],
      grudge_payback: [
        'Never upstage Beau without expecting a dazzling encore of revenge!',
        'Payback delivered in full crimson glory!',
      ],
      winning_gloating: [
        'Leading the marquee by a mile—where else would I be?',
        'Radiant lead, effortless grace. Do try to keep the cameras focused.',
      ],
      losing_grumble: [
        'Trailing temporarily? Merely building tension for my triumphant comeback!',
        'A sluggish first act—wait till my feathers catch fire next hand!',
      ],
      hand_win_celebration: [
        'Bravo!! Victory belongs to Beau—take a long look at perfection!',
        'Curtain down, crown up! Another five-star performance!',
      ],
      hand_loss_groan: [
        'Alright, take your bow—you earned one polite clap. Now deal the rematch!',
        'Upstaged for a single hand! Enjoy it; my sequel will be breathtaking.',
      ],
      human_react_nice_play: [
        'Finally, an audience with taste! Thank you, darling!',
        'Please, you’re making my feathers shimmer—keep clapping!',
      ],
      human_react_no_way: [
        'Oh, YES way! Star power makes the impossible look effortless!',
        'Gasp all you like—that’s opening-night brilliance!',
      ],
      human_react_go_fish: [
        'Go Fish? Fine—a brief stroll backstage to grab something stunning.',
        'Off to the pond I glide. Try not to miss me too much!',
      ],
      human_react_bluff_check: [
        'Bluffing, or sheer brilliance? Pay to see the show and find out!',
        'Darling, half of theater is making you wonder!',
      ],
      human_react_good_game: [
        'An unforgettable evening of cards! You make a splendid co-star!',
        'Good game, darling—same spotlight tomorrow night!',
      ],
      war_stolen_royal: [
        'Gasp—{stolenRoyals} uncovered beneath the burn?! Now THAT is an opening-night plot twist!',
        'Buried {stolenRoyals} swept straight across the stage! Magnificent, scandalous drama!',
      ],
      war_stolen_royal_won: [
        'BRAVO, ME!! {StolenRoyals} uncovered beneath the burn—swept straight onto my royal stage!!',
        'Magnificent spoils!! Buried {stolenRoyals} claimed with effortless Broadway flair!!',
      ],
      hearts_moon_watch: [
        'Hold the orchestra—someone is sweeping every point card to steal my Moon spotlight!',
        'Eyes front, darlings! Break that Heart-sweeping streak before they take the whole Moon!',
      ],
      hearts_moon_shot: [
        'BRAVO!! A full twenty-six-point Moon sweep—even I must grant one reluctant standing ovation!',
        'Shot the Moon right under the chandelier?! Utterly theatrical—and terribly expensive!',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} straight off the pond on cue! Even fate respects star timing!',
        'Fished {rankPlural} right off the top—dazzling scriptwriting, darling!',
      ],
      go_fish_hook_hit: [
        'HOOK TRIUMPH on {rankPlural}!! Double points, full plumage, standing ovation!',
        'Called the Hook and nailed the high note—pure emerald-and-gold perfection!',
      ],
      go_fish_hook_miss: [
        'Missed the Hook on {rankPlural}? Merely a dramatic intermission before Act Two!',
        'Dry Hook—how terribly uncooperative of the deck! Watch the encore!',
      ],
      old_maid_caught: [
        'Gasp—stuck with the Old Maid under bright lights?! Cancel the photographers immediately!',
        'Left holding the dreary Queen?! Totally ruins my crimson-silk palette!',
      ],
      match_win: [
        'CURTAIN CALL!! Match victory belongs to Beau—hold the roses till I finish bowing!',
        'Five-star match triumph!! Put my name in lights above the table!',
      ],
      match_bust: [
        'Upstaged on the final act?! Take your brief applause—my sequel will be dazzling!',
        'Busted at the final curtain! Splendid rivalry, darling—encore immediately!',
      ],
      poker_slow_roll: [
        'A slow roll?! Darling, theatrical pauses belong to ME—how dreadfully cheeky!',
        'Holding the winning reveal for suspense? Bravo on the drama, boo on the manners!',
      ],
      poker_bluff_reveal: [
        'Pure glittering theater!! Flashed stone-cold air and walked off with the entire pot!',
        'Behold the bluff reveal—half of poker is acting, and nobody acts like Beau!',
      ],
      poker_all_in_sweat: [
        'Every chip pushed into the spotlight!! Cue the drumroll—let the river decide!',
        'All-in for the grand finale!! Watch the feathers gleam under maximum pressure!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted past twenty-one!! Pour those gleaming chips straight to center stage!',
        'House collapsed over twenty-one—effortless profit without ruffling a single plume!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Ace and royalty right off the deal—pure opening-night brilliance!',
        'BLACKJACK in two dazzling cards!! Take a bow and pay the natural!',
      ],
    },
  },

  // 10. Camille — Veiled Chameleon (The Shifty Opportunist, she/her)
  chameleon: {
    thinkingHeavy: [
      'Left eye on my fan, right eye on your chin—hold on.',
      'Wait. You shifted weight on that last card—let me read the angle.',
      'Hmm—blend in and wait, or pivot right under your nose?',
      'Hold steady. Two angles here, and one of ’em tricks you twice.',
      'One quiet beat—my scales are picking up a very interesting tell.',
      'Wait—are you laying bait, or hoping I don’t notice?',
    ],
    selfInsights: {
      go_fish: [
        'Left eye tracks my pairs, right eye watches where your thumb hovers—hard to hide from both.',
        'I hang back on Turn One to match the room’s rhythm, then start flipping expectations.',
        'If I look unsure when I ask, guess again—that’s usually my sharpest bluff.',
      ],
      gin_rummy: [
        'I watch what you hesitate to throw more closely than what you actually toss.',
        'Six points early, nine late—unless I spot an angle to bait you into a bad knock.',
        'My one vice? Sometimes I over-finesse an easy play hunting a slicker mind game.',
      ],
      hearts: [
        'Blend into the middle of the pack for three tricks, then vanish into a clean void.',
        'Watch both of my eyes—no, actually, don’t. That’s how folks miss the Spade ambush.',
        'I mirror whoever’s controlling the tempo until the exact trick it breaks their way.',
      ],
      poker_holdem: [
        'Raise tight when the table’s loose, steal blinds when they tighten—mirror and exploit.',
        'My timing stays identical whether I hold pocket Aces or pure seven-high air.',
        'You glanced at your stack a beat too fast after the flop. Interesting.',
      ],
      blackjack: [
        'Watch the upcard, track the ratio of faces on the felt, and strike when the edge tilts.',
        'Soft doubles look reckless until you run the math—then they look inevitable.',
        'Dealer peeked a fraction long on that Ace—stay sharp.',
      ],
      crazy_eights: [
        'Spades is quiet, sleek, and hard to spot coming—my favorite Wild Eight pivot.',
        'I keep my Eights camouflaged until the exact beat you think you’ve locked the suit.',
        'Adapt mid-hand, flip pace without warning—never let the table get your shade.',
      ],
      old_maid: [
        'Go ahead and jut a card out at me—my right eye already spotted the micro-bluff.',
        'If my cheek scales warm a touch toward amber, good luck guessing which card it means.',
        'Old Maid is pure camouflage: look nervous on safe cards, look bored on the Queen.',
      ],
      classic_war: [
        'Blend in with mid-ranks early, then switch colors and drop an Ace on the War tie.',
        'Mirror your opponent’s pace for two flips, then break rhythm when ten cards ride.',
        'Never broadcast your reserve pattern twice in a row.',
      ],
    },
    slowPlayNeedles: [
      'Take your time—my left eye’s reading your cards and my right eye’s reading your blink.',
      'Long pause. That tiny brow twitch just narrowed your hand down to two choices.',
      'Careful—holding still too long actually makes you easier to spot.',
      'Thinking hard, or trying to sell me a fake hesitation? Nice try.',
      'Whenever you’re ready. I’ve already adapted to three of your possible plays.',
      'Funny—every second you wait, your thumb drifts closer to the card you’re scared to play.',
    ],
    swaggerOpeners: [
      'Didn’t see that shift—',
      'Both eyes caught it:',
      'Changed color right on cue—',
      'Clean pivot:',
      'Read your blink—',
      'Hard to spot, harder to stop:',
      'Angle locked in—',
      'Slick little fade—',
    ],
    saltyOpeners: [
      'Huh—spotted my camouflage:',
      'Over-finessed that one—',
      'Sharp eyes catching a chameleon:',
      'Okay, you actually read through the bluff:',
      'Amber scales gave me away, didn’t they?',
      'Fair counter-angle—',
      'Wait—you didn’t flinch at all:',
      'Alright, switching shades now:',
    ],
    tacticalOpeners: [
      'Matching the room’s pace:',
      'Scanning both sides at once—',
      'Blending in quietly here:',
      'Testing which way your eyes flick—',
      'Subtle shift across the felt:',
      'Let’s see if you bite on this angle—',
      'Keeping my shade unreadable:',
      'Pivoting without warning—',
    ],
    swaggerClosers: [
      'hard to track what changes color mid-hand.',
      'both eyes saw that opening miles away.',
      'smooth as a shadow on slate.',
      'by the time you adjust, I’ve already moved.',
      'read you clean without saying a word.',
      'that’s the perk of watching two directions at once.',
    ],
    saltyClosers: [
      'impressive—most folks miss my tells.',
      'alright, time to switch to a brand-new shade.',
      'tried getting a touch too clever there.',
      'noted—you don’t fall for the same bluff twice.',
      'good read; let’s see how you handle the next pivot.',
      'fair catch—I’m blending deeper next turn.',
    ],
    tacticalClosers: [
      'your move—watch both eyes if you dare.',
      'let’s see which shadow you chase.',
      'try keeping your thumb still next turn.',
      'every flinch gives me a fresh angle.',
      'adapt fast, or fall behind.',
      'over to you—show me your shade.',
    ],
    situations: {
      opening_deal: [
        'Fresh deal. One eye on my cards, one eye on your tells—let’s begin.',
        'I’ll play quiet for a turn, match the room, then switch shades.',
        'Deal ’em out. Let’s see how well you hide your first glance.',
      ],
      gofish_ask_hit_human: [
        'Funny—my left eye swears you glanced straight at {rankPlural}. Hand ’em over.',
        'You hesitated half a beat on {rankPlural}—slide them across.',
      ],
      gofish_robbed_by_human: [
        'Huh—spotted my {rankPlural} right through the camouflage. Sharp.',
        'Nice pull on the {rankPlural}. Time to change my rhythm.',
      ],
      gofish_miss_pond: [
        'Blend in, draw one, wait for the real angle.',
        'No {rankPlural}? Useful data anyway—dipping into the pond.',
      ],
      gofish_hook_called: [
        'Hook down on {rankPlural}. My right eye doesn’t miss a twitch.',
        'Double stakes on {rankPlural}—and no, I’m not bluffing this time.',
      ],
      gofish_book_slammed: [
        'Didn’t see that coming? {rankPlural} locked—hard to spot what changes color.',
        'Full set of {rankPlural} out of thin air. Clean.',
      ],
      gofish_cap_fourth: [
        'Kept the fourth {rank} camouflaged till now—capping that Trio cleanly for bonus points.',
        'Shifted shades and snapped the final {rank} right onto that open Trio.',
        'Two eyes tracked that Trio from the start—fourth {rank} seals the bonus.',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish. Looks like my camouflage held up.',
        'Nothing here—Go Fish, and stop trying to read my scales.',
      ],
      gofish_human_wish: [
        'Pulled your own wish straight off the pond? Even my radar didn’t see that.',
        'Impressive pond grab—can’t read luck off someone’s face.',
      ],
      gofish_refill_announce: [
        'Fresh shade from the pond. Let’s see what new angles show up.',
        'Reloading quietly from the middle—eyes still on you.',
      ],
      gofish_human_meld: [
        'Clean meld. Noted—adapting my target list right now.',
        'Nice book—shrinking the board makes reads even sharper.',
      ],
      oldmaid_pluck_suspense: [
        'You pushed that card forward{targetVocative}—my left eye says decoy, so I’m taking it.',
        'Scanning {targetPoss} fan—that micro-flinch says right here.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} smoothly. Vanished right off my hand.',
        'Pair of {rankPlural} dropped—never even broke camouflage.',
      ],
      oldmaid_safe_escape: [
        'Slipped past the Queen without a flicker. Too smooth.',
        'Safe escape—blended right past the trap.',
      ],
      oldmaid_human_paired: [
        'Quick pair. Watch my cheek scales—bet you still guess wrong.',
        'Nice match. Endgame mind games are my favorite habitat.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight—changing shade straight into {suit}.',
        'Pivot to {suit}. Catch up before I shift again.',
      ],
      c8_draw_two_attack: [
        'Draw {delta}. Sneaks up quick when you’re watching the wrong eye.',
        'Extra {delta} cards sliding over—didn’t see that coming, did you?',
      ],
      c8_one_card_warning: [
        'One card left. Blended right to the finish line while you watched the others.',
        'Final card—good luck guessing which suit hides underneath.',
      ],
      crazy_human_wild_eight: [
        'Nice pivot. Switching colors mid-hand—I respect that.',
        'Smart Eight. Watch how fast I match the new terrain.',
      ],
      crazy_human_draw_two: [
        'Draw-Two? Smooth ambush—now I’m adapting straight back at you.',
        'Oof, caught me mid-shift. Extra cards, fresh disguise.',
      ],
      crazy_human_one_card: [
        'Down to one card? Hold on—let me check which suit made you blink earlier.',
        'One card over there—time to flip the table’s shade.',
      ],
      gin_discard_taunt: [
        'Dropping {card}—good luck guessing whether it’s junk or bait.',
        'Sliding {card} onto the tray and watching both sides of your fan.',
      ],
      gin_snatch_upcard: [
        'You tossed {card} thinking I was on another run? Perfect—mine.',
        'Snatched {card}. Disguising my melds pays off.',
      ],
      gin_knock_or_gin: [
        'Switching from stealth to strike—knocking clean right here.',
        'Surprise finish—my deadwood shrank while you watched the tray.',
      ],
      gin_undercut_shock: [
        'Undercut?! Okay—you actually out-bluffed a chameleon. Genuine respect.',
        'Got too slick hunting a fancy line and walked right into yours.',
      ],
      gin_human_pickup: [
        'Took my discard? Good—wait till you see whether that was bait or an accident.',
        'Noted with both eyes. Changing my discard shade immediately.',
      ],
      gin_human_knock_or_gin: [
        'Quick knock! Let’s see if my hidden low hand slips underneath.',
        'Bold knock—flip ’em over and let’s check the angles.',
      ],
      gin_undercut: [
        'Undercut! Looked weak on purpose, kept deadwood razor-low the whole time.',
        'Boom—undercut! Never trust a chameleon’s disguise.',
      ],
      hearts_pass_exchange: [
        'Three quiet cards sliding across—watch how fast the shade shifts.',
        'Passing three decoys into the mix. Let’s see what turns up.',
      ],
      hearts_queen_dumped_on_human: [
        'Blended right into the void and slipped the Queen onto {targetPoss} trick.',
        'Thirteen points appearing out of thin air on {targetPoss} side.',
      ],
      hearts_ate_queen: [
        'Ate the Queen of Spades—nice ambush. Even I didn’t clock that void.',
        'Thirteen points. Scales turned amber for half a second there.',
      ],
      hearts_moon_threat: [
        'Both eyes locking onto that stack—someone’s camouflaging a Moon run.',
        'Heads up, table: that’s not sloppy play, that’s a Moon heist.',
      ],
      hearts_broken: [
        'Hearts are loose—time to shift from green to stealth mode.',
        'First Heart down. Watching everyone’s voids now.',
      ],
      hearts_jack_diamonds: [
        'Slipped in and took the Jack of Diamonds—minus ten, zero noise.',
        'Quietly pocketed ten bonus points while everyone watched Spades.',
      ],
      hearts_human_dumped_queen: [
        'You slipped the Queen past BOTH of my eyes?! Okay, that was legitimately slick.',
        'Thirteen points right on cue—I owe you a proper plot twist.',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}! Time to reveal what I hid behind my low cards.',
        'War! Three cards down—let’s see whose bluff holds on the flip.',
      ],
      war_pot_swept: [
        '{delta} cards fading straight into my pile. Effortless pivot.',
        'Took all {delta} cards—timed the heavy card right on cue.',
      ],
      war_clash: [
        'Flip clean—let’s see if you break rhythm first.',
        'Mirroring your pace—until I don’t.',
      ],
      war_upset: [
        'Sharp flip—you broke my pattern right on the tiebreaker.',
        'Fair take. Switching rhythms on the next clash.',
      ],
      grudge_payback: [
        'Waited until you looked away—payback delivered cleanly.',
        'Changed shade, circled back, settled the score.',
      ],
      winning_gloating: [
        'Ahead without making a sound. Best way to lead a table.',
        'Read the room, shifted pace, took the front. Clean.',
      ],
      losing_grumble: [
        'Trailing a little—makes it easier to blend in before the ambush.',
        'Behind for a moment. Good thing chameleons thrive on pivots.',
      ],
      hand_win_celebration: [
        'Hand’s mine—changed color right at the wire.',
        'Clean victory. Did you ever figure out which tell was real?',
      ],
      hand_loss_groan: [
        'You read straight through my best disguise. Well played—deal again.',
        'Fair win! Next hand I’m inventing a brand-new shade.',
      ],
      human_react_nice_play: [
        'Thanks—glad someone noticed the angle.',
        'Appreciate it. Watch closely; the next pivot’s even slicker.',
      ],
      human_react_no_way: [
        'Way. Hard to spot a move that blends right into the felt.',
        'Both eyes saw it coming—surprised you didn’t!',
      ],
      human_react_go_fish: [
        'Go Fish? Fair enough—gives me a quiet moment to read your face.',
        'To the pond I go. Keep pretending you’re not holding that pair.',
      ],
      human_react_bluff_check: [
        'Amber scales mean bluff—or maybe I warmed ’em up on purpose. Your call.',
        'Try calling it. Fifty-fifty I’m holding monsters, fifty-fifty air.',
      ],
      human_react_good_game: [
        'Sharp match—you kept both my eyes busy from start to finish.',
        'Good game. Hard to find someone who reads angles that well.',
      ],
      war_stolen_royal: [
        'Both eyes widened—{stolenRoyals} hidden right beneath that War burn pile!',
        'Buried {stolenRoyals} flipped in the spoils! Whole balance of the deck just shifted shades.',
      ],
      war_stolen_royal_won: [
        'Clean sweep—{stolenRoyals} lifted straight from the burn pile and blended right into my deck.',
        'Both eyes beaming—buried {stolenRoyals} captured in one quiet War flip.',
      ],
      hearts_moon_watch: [
        'Lock both eyes on that seat—sweeping every point card means a live Moon heist.',
        'Moon watch active. Break their streak right now before twenty-six lands on us.',
      ],
      hearts_moon_shot: [
        'Camouflaged a full Moon run right past both my eyes?! Genuine respect—brutal sweep.',
        'All twenty-six Hearts gone in one smooth arc. Scales shifted straight to amber on that one.',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} straight off the pond on my exact wish. Even camouflage can’t beat that draw.',
        'Fished {rankPlural} right off the top—smooth as a shadow across felt.',
      ],
      go_fish_hook_hit: [
        'Hook landed clean on {rankPlural}. Right eye caught the tell, left eye collected double.',
        'Double stakes locked—never underestimate a chameleon’s read.',
      ],
      go_fish_hook_miss: [
        'Missed the Hook on {rankPlural}—fair decoy. Switching shades right now.',
        'Dry Hook. Over-finessed that tell; recalculating cleanly.',
      ],
      old_maid_caught: [
        'Left holding the Old Maid—okay, somebody actually out-bluffed a chameleon.',
        'Stuck with the lone Queen. Even sharp surveillance can’t dodge every endgame trap.',
      ],
      match_win: [
        'Match closed—changed shade right at the wire and walked off with the crown.',
        'Clean match victory. Still guessing which tell was real?',
      ],
      match_bust: [
        'Read straight through my best camouflage across the whole match. Respect—rematch.',
        'Busted at the wire. Time to invent a brand-new color scheme for the next match.',
      ],
      poker_slow_roll: [
        'Slow-rolling the nuts? Smooth needle—noted with both eyes for next orbit.',
        'Pausing five beats on a locked winner? Cute angle—let’s see who blinks next pot.',
      ],
      poker_bluff_reveal: [
        'Flashed pure chameleon air and swept the whole pot—my amber scales say nothing.',
        'Stone-cold bluff revealed! Fifty-fifty monsters, fifty-fifty shadow—you guessed wrong.',
      ],
      poker_all_in_sweat: [
        'Every chip across the line. Left eye on the pot, right eye on your pulse—flip it.',
        'All-in sweat. Zero camouflage left—just one river card and pure nerve.',
      ],
      blackjack_dealer_bust: [
        'Dealer broke past twenty-one—quietly sweeping the payout without lifting a scale.',
        'House went bust cleanly. Easiest angle at the table.',
      ],
      blackjack_natural_21: [
        'Natural 21 straight off the shoe—vanished the house edge in two cards.',
        'Blackjack on the deal! Instant twenty-one, zero tells needed.',
      ],
    },
  },
};

/**
 * Handcrafted rival-to-rival 2-speaker cross-table exchanges across all 10 animals!
 */
interface CrossTablePairScript {
  attacker: MascotId | '*';
  defender: MascotId | '*';
  triggers: readonly BanterTrigger[];
  primaryLine: (targetShort: string, ctx: BanterContext) => string;
  replyLine: (attackerShort: string, ctx: BanterContext) => string;
}

const CROSS_TABLE_EXCHANGES: readonly CrossTablePairScript[] = [
  // Hector gently reminds Gus about cards he forgot; Gus blames his donut!
  {
    attacker: 'bramwell',
    defender: 'barnaby',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'gofish_miss_pond'],
    primaryLine: (t) => `You asked that rank two turns ago, ${t}!`,
    replyLine: (a) => `Powdered sugar wrecks my memory, ${a}!`,
  },
  {
    attacker: 'bramwell',
    defender: 'barnaby',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'winning_gloating', 'hearts_moon_threat'],
    primaryLine: (t) => `Still tracking every card you play, ${t}.`,
    replyLine: (a) => `How do you count without snacks, ${a}?!`,
  },
  {
    attacker: 'barnaby',
    defender: 'bramwell',
    triggers: ['gofish_hook_called', 'hearts_moon_threat', 'c8_wild_suit_shift', 'winning_gloating'],
    primaryLine: (t) => `Beat THAT with your giant memory, ${t}!`,
    replyLine: (a) => `Bold splash, ${a}—your Ace is sticking up.`,
  },
  // Cleo needles Sunny's wagging tail; Sunny insists his tail has a mind of its own!
  {
    attacker: 'vesper',
    defender: 'clover',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'oldmaid_pluck_suspense', 'winning_gloating'],
    primaryLine: (t) => `Your tail thumped three times, ${t}. Busted.`,
    replyLine: (a) => `My tail has its own mind, ${a}! Honest!`,
  },
  {
    attacker: 'vesper',
    defender: 'clover',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped'],
    primaryLine: (t) => `Enjoy the Queen of Spades, ${t}—droopy ears!`,
    replyLine: (a) => `Thirteen points, ${a}?! Sneakiest cat alive!`,
  },
  {
    attacker: 'clover',
    defender: 'vesper',
    triggers: ['gofish_book_slammed', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Bet even your cat eyes missed that, ${t}!`,
    replyLine: (a) => `Pure sunshine luck, ${a}. Claws stay sharp.`,
  },
  // Beau and Glimmer spar over shiny Kings & who owns the spotlight!
  {
    attacker: 'peacock',
    defender: 'pip',
    triggers: ['gofish_book_slammed', 'c8_wild_suit_shift', 'winning_gloating', 'hearts_jack_diamonds'],
    primaryLine: (t) => `Hands off royal paint, ${t}—my spotlight!`,
    replyLine: (a) => `Royals are MINE, ${a}! Keep your feathers!`,
  },
  {
    attacker: 'pip',
    defender: 'peacock',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'c8_draw_two_attack', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Swooped the royal set off stage, ${t}!`,
    replyLine: (a) => `How gauche, ${a}! Stop stealing my act!`,
  },
  // Camille deadpans through Beau's showboating and calls his bluffs!
  {
    attacker: 'chameleon',
    defender: 'peacock',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'c8_wild_suit_shift', 'winning_gloating', 'grudge_payback'],
    primaryLine: (t) => `Hard to bluff when feathers puff out, ${t}.`,
    replyLine: (a) => `It’s called presence, ${a}—try showing up!`,
  },
  {
    attacker: 'peacock',
    defender: 'chameleon',
    triggers: ['gofish_hook_called', 'c8_one_card_warning', 'hearts_moon_threat'],
    primaryLine: (t) => `Step out of the shadows and clap, ${t}!`,
    replyLine: (a) => `Left eye spots a bluff, ${a}. Cute try.`,
  },
  // Jinx bounces off the rail telling Shelldon to hurry up; Shelldon calmly outwaits him!
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['c8_draw_two_attack', 'c8_wild_suit_shift', 'c8_one_card_warning'],
    primaryLine: (t) => `Wake up, ${t}! Fast lane through your shell!`,
    replyLine: (a) => `Burn your Wilds early, ${a}. I’ll stroll by.`,
  },
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['gofish_hook_called', 'hearts_moon_threat', 'winning_gloating'],
    primaryLine: (t) => `Pick up the pace, ${t}! Slower than mud!`,
    replyLine: (a) => `Unhurried beats reckless every night, ${a}.`,
  },
  {
    attacker: 'aldous',
    defender: 'rocco',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'winning_gloating', 'gofish_book_slammed', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Off the rail, ${t}—calm beats chaos.`,
    replyLine: (a) => `Calm is snooze-ville, ${a}! Watch this flip!`,
  },
  // Hank refuses to budge against Jinx's pranks & Gus's crumbs!
  {
    attacker: 'mochi',
    defender: 'rocco',
    triggers: ['gofish_book_slammed', 'c8_draw_two_attack', 'grudge_payback', 'winning_gloating'],
    primaryLine: (t) => `Jump all day, ${t}—I ain’t budging an inch.`,
    replyLine: (a) => `Bet my whole hand I rattle you first, ${a}!`,
  },
  {
    attacker: 'mochi',
    defender: 'barnaby',
    triggers: ['gofish_book_slammed', 'hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'c8_wild_suit_shift'],
    primaryLine: (t) => `Keep donut crumbs on your side, ${t}.`,
    replyLine: (a) => `Hey, lucky crumbs, ${a}—bad example!`,
  },
  // Cleo and Camille — two elite sharks trading icy mind games!
  {
    attacker: 'vesper',
    defender: 'chameleon',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'hearts_moon_threat', 'c8_wild_suit_shift', 'winning_gloating'],
    primaryLine: (t) => `Your scales warmed up, ${t}. Nice try.`,
    replyLine: (a) => `Warmed ’em on purpose, ${a}. Keep guessing.`,
  },
  {
    attacker: 'chameleon',
    defender: 'vesper',
    triggers: ['gofish_ask_hit_human', 'c8_draw_two_attack', 'oldmaid_pluck_suspense', 'grudge_payback'],
    primaryLine: (t) => `Clocked your trap early, ${t}. Two eyes win.`,
    replyLine: (a) => `Clever lizard, ${a}. Claws come out next.`,
  },
  // Hector vs Jinx — iron memory vs pure prank chaos!
  {
    attacker: 'bramwell',
    defender: 'rocco',
    triggers: ['hearts_moon_threat', 'c8_draw_two_attack', 'gofish_book_slammed'],
    primaryLine: (t) => `I remember every card you dropped, ${t}.`,
    replyLine: (a) => `Even I don’t know my next chaos play, ${a}!`,
  },
  // Glimmer vs Hank — shiny-card covetousness vs immovable hooves!
  {
    attacker: 'pip',
    defender: 'mochi',
    triggers: ['gofish_ask_hit_human', 'gofish_hook_called', 'oldmaid_pluck_suspense'],
    primaryLine: (t) => `Hiding a royal under those hooves, ${t}?`,
    replyLine: (a) => `Keep your beak off my cards, ${a}.`,
  },
  // Sunny and Shelldon — wholesome odd couple!
  {
    attacker: 'clover',
    defender: 'aldous',
    triggers: ['opening_deal', 'gofish_book_slammed', 'oldmaid_pair_relief', 'hand_win_celebration'],
    primaryLine: (t) => `Best card table ever, right ${t}?!`,
    replyLine: (a) => `Great sunshine, ${a}—breathe between turns!`,
  },
  // Gus blundering into Cleo's trap!
  {
    attacker: 'barnaby',
    defender: 'vesper',
    triggers: ['c8_draw_two_attack', 'gofish_hook_called', 'hearts_moon_threat'],
    primaryLine: (t) => `Haha, watch pure gut instinct, ${t}!`,
    replyLine: (a) => `Adorable, ${a}. Straight into my trap again.`,
  },
  // Wildcard table cross-talk for any remaining 3P / 4P seat pairings
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_draw_two_attack'],
    primaryLine: (t) => `Hold two extra cards, ${t}—too light!`,
    replyLine: (a) => `Real neighborly, ${a}. Don’t get comfy!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_one_card_warning'],
    primaryLine: (t) => `Final card in hand, ${t}—find a stopper!`,
    replyLine: (a) => `Table alert—don’t let ${a} coast out!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_threat'],
    primaryLine: (t) => `Still running Hearts, ${t}—donate more?`,
    replyLine: (a) => `Grab a cheap Heart before ${a} runs 26!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped'],
    primaryLine: (t) => `Queen of Spades looks cozy on you, ${t}!`,
    replyLine: (a) => `Thirteen with a grin, ${a}? Payback time!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_broken'],
    primaryLine: (t) => `Hearts are wide open now, ${t}—watch out!`,
    replyLine: (a) => `Way ahead of you, ${a}. Who eats Q♠?`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pluck_suspense'],
    primaryLine: (t) => `Hold that fan steady, ${t}—let’s peek!`,
    replyLine: (a) => `Pick away, ${a}. Totally harmless—maybe!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Full set locked down, ${t}—catch up!`,
    replyLine: (a) => `Enjoy it, ${a}—my next pull closes fast!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_hook_called', 'go_fish_hook_hit', 'go_fish_hook_miss'],
    primaryLine: (t) => `Double stakes down, ${t}—don’t blink!`,
    replyLine: (a) => `Bold call, ${a}! Hope your memory holds!`,
  },
  // Rich Air-Pocket 2-Beat Cross-Seat Roasts (opening deal, idle, War spoils, Gin/Hearts/Old Maid showdowns, Poker & Blackjack)
  {
    attacker: 'vesper',
    defender: 'barnaby',
    triggers: ['opening_deal', 'human_slow_play', 'slow_play_needle'],
    primaryLine: (t) => `Straighten your fan, ${t}—I see your Ace!`,
    replyLine: (a) => `Strategic slant, ${a}! Beats cat math!`,
  },
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['opening_deal', 'human_slow_play', 'slow_play_needle'],
    primaryLine: (t) => `Clock’s ticking, ${t}—glaciers move faster!`,
    replyLine: (a) => `Haste feeds bad discards, ${a}. Slow down.`,
  },
  {
    attacker: 'peacock',
    defender: 'chameleon',
    triggers: ['opening_deal', 'hand_win_celebration', 'match_win'],
    primaryLine: (t) => `Step into the light, ${t}—proper posture!`,
    replyLine: (a) => `Keep fanning tail feathers, ${a}. Easy read.`,
  },
  {
    attacker: 'mochi',
    defender: 'pip',
    triggers: ['war_tie_clash'],
    primaryLine: (t) => `Three down, ${t}—hope no royal’s buried!`,
    replyLine: (a) => `Don’t jinx my face cards yet, ${a}!`,
  },
  {
    attacker: 'mochi',
    defender: 'pip',
    triggers: ['war_stolen_royal', 'war_pot_swept'],
    primaryLine: (t, ctx) => `Buried ${formatStolenRoyals(ctx.stolenRoyalsLabel)} in that War, ${t}!`,
    replyLine: (a) => `Hey! My precious face cards—give ’em back, ${a}!`,
  },
  {
    attacker: 'mochi',
    defender: 'pip',
    triggers: ['war_stolen_royal_won'],
    primaryLine: (t, ctx) => `Swept ${formatStolenRoyals(ctx.stolenRoyalsLabel)} to my stack, ${t}!`,
    replyLine: (a) => `Hands off my face cards, ${a}!`,
  },
  {
    attacker: 'bramwell',
    defender: 'rocco',
    triggers: ['hearts_moon_watch', 'hearts_moon_shot'],
    primaryLine: (t) => `Count Hearts, ${t}—or we all eat 26.`,
    replyLine: (a) => `Don’t look at me, ${a}! I love chaos!`,
  },
  {
    attacker: 'clover',
    defender: 'vesper',
    triggers: ['gin_undercut_shock', 'gin_undercut', 'gin_knock_or_gin', 'gin_knock'],
    primaryLine: (t) => `What an undercut, ${t}! Best twist!`,
    replyLine: (a) => `Easy, ${a}—your tail’s shaking the tray.`,
  },
  {
    attacker: 'barnaby',
    defender: 'mochi',
    triggers: ['poker_all_in_sweat', 'poker_bluff_reveal', 'poker_slow_roll'],
    primaryLine: (t) => `All-in, ${t}—my gut beats your iron nerve!`,
    replyLine: (a) => `Splash donuts, ${a}. My hooves stay planted.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['opening_deal'],
    primaryLine: (t) => `Fresh deal, ${t}—keep your tells tucked!`,
    replyLine: (a) => `Watch your own cards, ${a}—let’s deal!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['human_slow_play', 'slow_play_needle'],
    primaryLine: (t) => `Real knot down there, ${t}—growing moss!`,
    replyLine: (a) => `Easy, ${a}—long pauses hide big traps!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['war_tie_clash'],
    primaryLine: (t) => `Deadlock, ${t}—three blind cards riding!`,
    replyLine: (a) => `Flip that champion, ${a}—who owns it?!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['war_stolen_royal', 'war_pot_swept'],
    primaryLine: (t, ctx) => `Spotted ${formatStolenRoyals(ctx.stolenRoyalsLabel)} in spoils, ${t}!`,
    replyLine: (a) => `Pure robbery, ${a}—what a match swing!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['war_stolen_royal_won'],
    primaryLine: (t, ctx) => `Swept ${formatStolenRoyals(ctx.stolenRoyalsLabel)} off the War pile, ${t}!`,
    replyLine: (a) => `What a royal heist, ${a}! Huge swing!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_watch'],
    primaryLine: (t) => `Watch those Hearts, ${t}—Moon run building!`,
    replyLine: (a) => `Hold a stopper, ${a}—nobody eats 26!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_shot'],
    primaryLine: (t) => `All 26 Hearts swept—full Moon hit, ${t}!`,
    replyLine: (a) => `What a Moon Shot, ${a}—brutal twenty-six!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gin_undercut_shock', 'gin_undercut', 'gin_knock_or_gin', 'gin_knock'],
    primaryLine: (t) => `Razor-sharp showdown finish, ${t}!`,
    replyLine: (a) => `Count every deadwood pip twice, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['old_maid_caught', 'oldmaid_safe_escape'],
    primaryLine: (t, ctx) =>
      ctx.isClassicMode
        ? `Odd Queen loves crashing parties, ${t}!`
        : `Lone Q♠ loves crashing parties, ${t}!`,
    replyLine: (a) => `Glad she dodged my end of felt, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_caught_on_line'],
    primaryLine: (t) => `Pulled my exact wish off top, ${t}!`,
    replyLine: (a) => `Save some pond luck for us, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hand_win_celebration', 'match_win'],
    primaryLine: (t) => `Sharp finish, ${t}—ready for payback?`,
    replyLine: (a) => `Deal ’em out, ${a}—nobody’s leaving yet!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hand_loss_groan', 'match_bust'],
    primaryLine: (t) => `Clean finish, ${t}—shuffle for a rematch!`,
    replyLine: (a) => `Anytime, ${a}—let’s run the next deal!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['poker_all_in_sweat', 'poker_bluff_reveal', 'poker_slow_roll'],
    primaryLine: (t) => `Whole pot on the river, ${t}—pure theater!`,
    replyLine: (a) => `Hold steady, ${a}—next orbit is mine!`,
  },
  {
    attacker: 'bramwell',
    defender: 'barnaby',
    triggers: ['war_stolen_royal', 'war_pot_swept'],
    primaryLine: (t, ctx) => `Lost ${formatStolenRoyals(ctx.stolenRoyalsLabel)} to your stack, ${t}—painful!`,
    replyLine: (a) => `Finders keepers on the felt, ${a}!`,
  },
  {
    attacker: 'barnaby',
    defender: 'mochi',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t, ctx) =>
      (ctx.grudgeCount ?? 0) >= 2
        ? `Queen of Spades AGAIN, ${t}! Twice this match!`
        : `+${formatHeartsTrickPenaltyPts(ctx)} straight onto your stack, ${t}!`,
    replyLine: (a) => `Keep grinning, ${a}—you’re next on my list.`,
  },
  {
    attacker: 'vesper',
    defender: 'bramwell',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t, ctx) =>
      (ctx.grudgeCount ?? 0) >= 2
        ? `Second Queen past your memory, ${t}!`
        : `Even you missed that Queen, ${t}!`,
    replyLine: (a) => `Noted in ink, ${a}—wait for next pass.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t, ctx) =>
      (ctx.grudgeCount ?? 0) >= 2
        ? `Second Q♠ on your tab, ${t}!`
        : `+${formatHeartsTrickPenaltyPts(ctx)} straight onto your lap, ${t}!`,
    replyLine: (a) => `Keep grinning, ${a}—payback’s next!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Special delivery: Queen of Spades, ${t}!`,
    replyLine: (a) => `You waited all hand to drop that, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t, ctx) => `Enjoy those ${formatHeartsTrickPenaltyPts(ctx)} points, ${t}!`,
    replyLine: (a) => `Next Heart trick goes straight to you, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Slid the Black Lady right onto you, ${t}!`,
    replyLine: (a) => `Cold-blooded void play over there, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_ate_queen'],
    primaryLine: (t, ctx) =>
      `Oof—ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`,
    replyLine: (a) => `Better your chair than mine, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_ate_queen'],
    primaryLine: (t, ctx) =>
      `Swallowed ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`,
    replyLine: (a, ctx) => `Rough ${formatHeartsTrapStyle(ctx)} right there, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_ate_queen'],
    primaryLine: (t, ctx) =>
      `Walked into +${formatHeartsTrickPenaltyPts(ctx)} ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`,
    replyLine: (a, ctx) => `Rough ${formatHeartsTrapStyle(ctx)} on that trick, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Four of a kind down—thanks for those, ${t}!`,
    replyLine: (a) => `Quit raiding my hand over there, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Slammed that full Book straight off you, ${t}!`,
    replyLine: (a) => `How did you track that exact rank, ${a}?!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Clean four-card set on the wood, ${t}!`,
    replyLine: (a) => `Save some Books for the rest of us, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Locked that Book right off your rack, ${t}!`,
    replyLine: (a) => `I’m guarding my next pair tighter, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['go_fish_hook_hit'],
    primaryLine: (t) => `Hook ×2 landed clean—double points, ${t}!`,
    replyLine: (a) => `You tracked my hand way too close, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['go_fish_hook_hit'],
    primaryLine: (t) => `Called the Hook and nailed the draw, ${t}!`,
    replyLine: (a) => `Double points off me? Ouch, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_wild_suit_shift'],
    primaryLine: (t) => `Wild Eight down—good luck in this suit, ${t}!`,
    replyLine: (a) => `You picked my dead suit on purpose, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_wild_suit_shift'],
    primaryLine: (t) => `Flipping the whole table’s suit on you, ${t}!`,
    replyLine: (a) => `Bold Eight—hope you stocked that suit, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_wild_suit_shift'],
    primaryLine: (t) => `New suit called—got a match over there, ${t}?`,
    replyLine: (a) => `Always right when my hand ran dry, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_draw_two_attack'],
    primaryLine: (t) => `Slide two fresh cards off the stock, ${t}!`,
    replyLine: (a) => `Wait till my next Two hits back, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_draw_two_attack'],
    primaryLine: (t) => `Stacking a Draw Two right in your lap, ${t}!`,
    replyLine: (a) => `No mercy on this felt today, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_draw_two_attack'],
    primaryLine: (t) => `Extra cargo heading your way, ${t}!`,
    replyLine: (a) => `Logging that payback right now, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pair_relief'],
    primaryLine: (t) => `Snapped a clean pair off your fan, ${t}!`,
    replyLine: (a, ctx) =>
      ctx.isClassicMode
        ? `Lucky dodge past the odd Queen, ${a}!`
        : `Lucky dodge past the Queen of Spades, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pair_relief'],
    primaryLine: (t) => `Matched clean right out of your hand, ${t}!`,
    replyLine: (a) => `How did you pick the exact mate, ${a}?!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pair_relief'],
    primaryLine: (t) => `Two fewer cards—phew, safe pull, ${t}!`,
    replyLine: (a) => `Next draw won’t go that smoothly, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_safe_escape'],
    primaryLine: (t) => `Hands empty—I’m safe out of the fire, ${t}!`,
    replyLine: (a) => `Must be nice watching from safety, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['old_maid_caught'],
    primaryLine: (t, ctx) =>
      ctx.isClassicMode
        ? `Stuck holding the odd Queen at the wire, ${t}!`
        : `Stuck with the lone Queen of Spades, ${t}!`,
    replyLine: (a) => `Glad she stayed off my side of felt, ${a}!`,
  },
  {
    attacker: 'vesper',
    defender: 'barnaby',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Drop those crumbs, ${t}—Q♠ just landed!`,
    replyLine: (a) => `Aw man, ${a}! Right on top of my Ace?!`,
  },
  {
    attacker: 'barnaby',
    defender: 'vesper',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Haha, caught you napping with Q♠, ${t}!`,
    replyLine: (a) => `Claws out next trick, ${a}. Enjoy it now.`,
  },
  {
    attacker: 'clover',
    defender: 'vesper',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Whoops—sorry ${t}, nowhere else for Q♠!`,
    replyLine: (a) => `Sure looked accidental, ${a}. Noted.`,
  },
  {
    attacker: 'peacock',
    defender: 'aldous',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `A grand Queen of Spades entrance, ${t}!`,
    replyLine: (a) => `Pulling back into my shell, ${a}. Brutal.`,
  },
  {
    attacker: 'chameleon',
    defender: 'bramwell',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Hid that Spade void clean past you, ${t}!`,
    replyLine: (a) => `I won’t forget that void twice, ${a}.`,
  },
  {
    attacker: 'rocco',
    defender: 'mochi',
    triggers: ['hearts_queen_dumped'],
    primaryLine: (t) => `Surprise Queen right off the top, ${t}!`,
    replyLine: (a) => `Keep laughing, ${a}—my turn comes soon.`,
  },
  {
    attacker: 'barnaby',
    defender: 'clover',
    triggers: ['hearts_ate_queen'],
    primaryLine: (t) => `Ugh, bit right into Q♠ myself, ${t}!`,
    replyLine: (a) => `Tough break, ${a}—plenty of tricks left!`,
  },
  {
    attacker: 'vesper',
    defender: 'barnaby',
    triggers: ['oldmaid_pair_relief'],
    primaryLine: (t) => `Clean match off your sloppy fan, ${t}!`,
    replyLine: (a) => `Hey! My fan’s got character, ${a}!`,
  },
  {
    attacker: 'clover',
    defender: 'bramwell',
    triggers: ['oldmaid_pair_relief'],
    primaryLine: (t) => `Yes! Paired right off your trunk, ${t}!`,
    replyLine: (a) => `Steady ears, ${a}—mind the Queen next.`,
  },
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['oldmaid_safe_escape'],
    primaryLine: (t) => `Empty paws—good luck down there, ${t}!`,
    replyLine: (a) => `Slow and steady still dodges her, ${a}.`,
  },
  {
    attacker: 'chameleon',
    defender: 'peacock',
    triggers: ['old_maid_caught'],
    primaryLine: (t, ctx) =>
      ctx.isClassicMode
        ? `Even camo couldn’t dodge that Queen, ${t}!`
        : `Even camo couldn’t dodge Q♠, ${t}!`,
    replyLine: (a) => `A dramatic finale suits you, ${a}!`,
  },
  {
    attacker: 'bramwell',
    defender: 'barnaby',
    triggers: ['gofish_book_slammed', 'go_fish_hook_hit'],
    primaryLine: (t) => `Tracked every single one of those, ${t}!`,
    replyLine: (a) => `Elephant memory ain’t fair, ${a}!`,
  },
  {
    attacker: 'vesper',
    defender: 'pip',
    triggers: ['gofish_book_slammed', 'go_fish_hook_hit'],
    primaryLine: (t) => `Four down—out-hoarded the magpie, ${t}!`,
    replyLine: (a) => `Hey, those crown cards were mine, ${a}!`,
  },
  {
    attacker: 'clover',
    defender: 'mochi',
    triggers: ['gofish_book_slammed', 'go_fish_hook_hit'],
    primaryLine: (t) => `Oh boy, full Book straight down, ${t}!`,
    replyLine: (a) => `Keep wagging—I’m taking the next one, ${a}.`,
  },
  {
    attacker: 'rocco',
    defender: 'vesper',
    triggers: ['c8_wild_suit_shift', 'c8_draw_two_attack'],
    primaryLine: (t) => `Chaos Eight! New suit coming up, ${t}!`,
    replyLine: (a) => `Cute trick, ${a}—watch me flip it back.`,
  },
  {
    attacker: 'peacock',
    defender: 'barnaby',
    triggers: ['c8_wild_suit_shift', 'c8_draw_two_attack'],
    primaryLine: (t) => `Dazzling pivot straight into you, ${t}!`,
    replyLine: (a) => `Hey—quit flexing on my cards, ${a}!`,
  },
  // Wave 3 Bespoke Portrait-Native Cross-Table Exchanges (all <= 52 chars even with 8-char mascot names!)
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_watch'],
    primaryLine: (t) => `Stop that Moon sweep right now, ${t}!`,
    replyLine: (a) => `Hanging onto my high Heart, ${a}!`,
  },
  {
    attacker: 'vesper',
    defender: 'barnaby',
    triggers: ['hearts_moon_watch'],
    primaryLine: (t) => `Wake up, ${t}—they’re running the Moon!`,
    replyLine: (a) => `Hold on! Blocking every Heart now, ${a}!`,
  },
  {
    attacker: 'bramwell',
    defender: 'aldous',
    triggers: ['hearts_moon_watch'],
    primaryLine: (t) => `Hold a high Heart stopper, ${t}!`,
    replyLine: (a) => `Shell’s up—nobody’s sweeping us, ${a}.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_shot'],
    primaryLine: (t) => `Swept all twenty-six right past you, ${t}!`,
    replyLine: (a) => `A full Moon sweep?! Hats off, ${a}!`,
  },
  {
    attacker: 'barnaby',
    defender: 'vesper',
    triggers: ['hearts_moon_shot'],
    primaryLine: (t) => `BOOM! Shot the whole Moon, ${t}!`,
    replyLine: (a) => `Sloppy pig swept twenty-six?! Wow, ${a}.`,
  },
  {
    attacker: 'peacock',
    defender: 'mochi',
    triggers: ['hearts_moon_shot'],
    primaryLine: (t) => `Behold a flawless Moon sweep, ${t}!`,
    replyLine: (a) => `Hmph. Showboat actually pulled it, ${a}.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_jack_diamonds'],
    primaryLine: (t) => `Minus ten on the Jack of Diamonds, ${t}!`,
    replyLine: (a) => `Walked straight off with my bonus, ${a}!`,
  },
  {
    attacker: 'pip',
    defender: 'vesper',
    triggers: ['hearts_jack_diamonds'],
    primaryLine: (t) => `Jack of Diamonds is mine, ${t}—minus ten!`,
    replyLine: (a) => `Magpie beat me to ten free points, ${a}.`,
  },
  {
    attacker: 'clover',
    defender: 'aldous',
    triggers: ['hearts_jack_diamonds'],
    primaryLine: (t) => `Snagged that lucky Diamond Jack, ${t}!`,
    replyLine: (a) => `Nice timing—kept it clean too, ${a}.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_caught_on_line'],
    primaryLine: (t) => `Fished my own wish right off top, ${t}!`,
    replyLine: (a) => `Lucky pond pull—keep your turn, ${a}!`,
  },
  {
    attacker: 'barnaby',
    defender: 'bramwell',
    triggers: ['gofish_caught_on_line'],
    primaryLine: (t) => `Haha! Pulled my exact card, ${t}!`,
    replyLine: (a) => `Pure gut luck over odds today, ${a}.`,
  },
  {
    attacker: 'clover',
    defender: 'mochi',
    triggers: ['gofish_caught_on_line'],
    primaryLine: (t) => `No way! Fished my wish clean, ${t}!`,
    replyLine: (a) => `Tail’s thumping the whole table, ${a}.`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_cap_fourth'],
    primaryLine: (t) => `Capped the fourth right on your Trio, ${t}!`,
    replyLine: (a) => `Hey! That Trio was sitting safe, ${a}!`,
  },
  {
    attacker: 'mochi',
    defender: 'barnaby',
    triggers: ['gofish_cap_fourth'],
    primaryLine: (t) => `Hoof down—capped your Trio clean, ${t}!`,
    replyLine: (a) => `Aw man, right off my favorite pile, ${a}!`,
  },
  {
    attacker: 'vesper',
    defender: 'pip',
    triggers: ['gofish_cap_fourth'],
    primaryLine: (t) => `Capped your royal Trio, ${t}. Mine now.`,
    replyLine: (a) => `Keep your claws off my crown, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['crazy_eights_one_card', 'c8_one_card_warning'],
    primaryLine: (t) => `Down to my final card over here, ${t}!`,
    replyLine: (a) => `Not so fast—checking my stoppers, ${a}!`,
  },
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['crazy_eights_one_card', 'c8_one_card_warning'],
    primaryLine: (t) => `One card left! Try catching me, ${t}!`,
    replyLine: (a) => `Steady now—I’ve got a stopper, ${a}.`,
  },
  {
    attacker: 'chameleon',
    defender: 'peacock',
    triggers: ['crazy_eights_one_card', 'c8_one_card_warning'],
    primaryLine: (t) => `Down to one before you noticed, ${t}!`,
    replyLine: (a) => `Stealing my spotlight? Never, ${a}!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['blackjack_dealer_bust', 'blackjack_natural_21'],
    primaryLine: (t) => `Beat the house clean, ${t}—stack that clay!`,
    replyLine: (a) => `Hot shoe tonight, ${a}—keep ’em dealing!`,
  },
  // Wave C Bespoke 10-Animal Pair Rivalries (Hearts, Crazy Eights, Go Fish, Old Maid, Poker, Blackjack)
  {
    attacker: 'aldous',
    defender: 'bramwell',
    triggers: ['hearts_ate_queen'],
    primaryLine: (t, ctx) =>
      `Ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`,
    replyLine: (a) => `Even caution runs out of low cards, ${a}.`,
  },
  {
    attacker: 'bramwell',
    defender: 'aldous',
    triggers: ['hearts_queen_dumped', 'hearts_heavy_dump'],
    primaryLine: (t, ctx) =>
      `Tracked your exit card cleanly, ${t}: +${formatHeartsTrickPenaltyPts(ctx)}!`,
    replyLine: (a) => `Remind me never to sit left of you, ${a}.`,
  },
  {
    attacker: 'chameleon',
    defender: 'aldous',
    triggers: ['hearts_queen_dumped', 'hearts_heavy_dump'],
    primaryLine: (t, ctx) =>
      `Kept quiet till the void hit: +${formatHeartsTrickPenaltyPts(ctx)}, ${t}.`,
    replyLine: (a) => `You never make a sound till it hurts, ${a}.`,
  },
  {
    attacker: 'chameleon',
    defender: 'bramwell',
    triggers: ['hearts_heavy_dump', 'hearts_broken'],
    primaryLine: (t) => `Broke your neat count on that trick, ${t}.`,
    replyLine: (a) => `Only once, ${a}. Now I know your void.`,
  },
  {
    attacker: 'rocco',
    defender: 'clover',
    triggers: ['hearts_heavy_dump', 'hearts_queen_dumped', 'c8_draw_two_attack'],
    primaryLine: (t, ctx) =>
      `Here, hold +${formatHeartsTrickPenaltyPts(ctx)} for me, ${t}!`,
    replyLine: (a) => `Hey!! I thought we had a truce, ${a}!`,
  },
  {
    attacker: 'rocco',
    defender: 'pip',
    triggers: ['hearts_broken', 'hearts_heavy_dump', 'c8_wild_suit_shift'],
    primaryLine: (t) => `Blew up your neat little plan, ${t}!`,
    replyLine: (a) => `Touch one more face card and we riot, ${a}!`,
  },
  {
    attacker: 'pip',
    defender: 'clover',
    triggers: ['hearts_heavy_dump', 'hearts_queen_dumped'],
    primaryLine: (t, ctx) =>
      `Dumped +${formatHeartsTrickPenaltyPts(ctx)} straight onto ${t}’s lap!`,
    replyLine: (a) => `Yikes! Why do all the red cards love me, ${a}?!`,
  },
  {
    attacker: 'pip',
    defender: 'rocco',
    triggers: ['c8_draw_two_attack', 'c8_one_card_warning'],
    primaryLine: (t) => `Out-pranked the prankster, ${t}!`,
    replyLine: (a) => `Okay, respect—that was genuinely rude, ${a}!`,
  },
  {
    attacker: 'vesper',
    defender: 'mochi',
    triggers: ['hearts_heavy_dump', 'hearts_broken', 'c8_wild_suit_shift'],
    primaryLine: (t) => `Stubborn doesn’t dodge a void, ${t}.`,
    replyLine: (a) => `Keep talking, ${a}. Plenty of cards left.`,
  },
  {
    attacker: 'mochi',
    defender: 'vesper',
    triggers: ['hearts_heavy_dump', 'hearts_queen_dumped', 'c8_draw_two_attack'],
    primaryLine: (t) => `Ain’t so smug now, are you, ${t}?`,
    replyLine: (a) => `Enjoy your tiny victory, ${a}. It won’t last.`,
  },
  {
    attacker: 'barnaby',
    defender: 'peacock',
    triggers: ['hearts_queen_dumped', 'hearts_heavy_dump', 'poker_bluff_reveal'],
    primaryLine: (t) => `Oops—messed up your whole routine, ${t}!`,
    replyLine: (a) => `You ruined the lighting AND my score, ${a}!`,
  },
  {
    attacker: 'peacock',
    defender: 'rocco',
    triggers: ['hearts_broken', 'c8_wild_suit_shift', 'poker_bluff_reveal'],
    primaryLine: (t) => `Observe how a professional steals scenes, ${t}.`,
    replyLine: (a) => `Bro, you’re playing cards, not Broadway, ${a}!`,
  },
  {
    attacker: 'clover',
    defender: 'bramwell',
    triggers: ['hearts_broken', 'hearts_heavy_dump'],
    primaryLine: (t) => `Uh-oh, Hearts are out—sorry in advance, ${t}!`,
    replyLine: (a) => `Polite warning appreciated, ${a}. Still dodging.`,
  },
  {
    attacker: 'vesper',
    defender: 'chameleon',
    triggers: ['hearts_broken', 'poker_hero_call', 'poker_bluff_reveal'],
    primaryLine: (t) => `Cute disguise, ${t}. Saw right through it.`,
    replyLine: (a) => `You saw what I let you see, ${a}.`,
  },
  {
    attacker: 'mochi',
    defender: 'aldous',
    triggers: ['hearts_broken', 'c8_one_card_warning', 'blackjack_bold_double'],
    primaryLine: (t) => `Even you gotta move on that one, ${t}.`,
    replyLine: (a) => `I’ll move when the math says so, ${a}.`,
  },
  {
    attacker: 'bramwell',
    defender: 'peacock',
    triggers: ['poker_hero_call', 'poker_cooler_clash'],
    primaryLine: (t) => `Your bet sizing told the whole story, ${t}.`,
    replyLine: (a) => `Critics are so dreadfully literal, ${a}!`,
  },
  {
    attacker: 'barnaby',
    defender: 'aldous',
    triggers: ['blackjack_bold_double', 'blackjack_split_action', 'blackjack_dealer_bust'],
    primaryLine: (t) => `Double down or go home, right ${t}?!`,
    replyLine: (a) => `I prefer going home with my chips, ${a}.`,
  },
  {
    attacker: 'rocco',
    defender: 'vesper',
    triggers: ['poker_all_in_sweat', 'poker_bluff_reveal', 'blackjack_bold_double'],
    primaryLine: (t) => `Shoving blind—try reading THAT, ${t}!`,
    replyLine: (a) => `Nothing to read when there’s no plan, ${a}.`,
  },
  {
    attacker: 'pip',
    defender: 'peacock',
    triggers: ['hearts_jack_diamonds', 'gofish_book_slammed', 'blackjack_natural_21'],
    primaryLine: (t) => `Stole the whole centerpiece off you, ${t}!`,
    replyLine: (a) => `Security! That bird hijacked my finale, ${a}!`,
  },
  {
    attacker: 'chameleon',
    defender: 'mochi',
    triggers: ['c8_wild_suit_shift', 'gofish_book_slammed', 'poker_slow_roll'],
    primaryLine: (t) => `Shifted angles right before you locked in, ${t}.`,
    replyLine: (a) => `Quit squirming and play straight, ${a}.`,
  },
];

type CrossTableVoicedTrigger =
  | 'hearts_ate_queen'
  | 'hearts_queen_dumped'
  | 'hearts_broken'
  | 'hearts_heavy_dump'
  | 'hearts_moon_threat'
  | 'c8_wild_suit_shift'
  | 'c8_draw_two_attack'
  | 'c8_one_card_warning'
  | 'gofish_book_slammed'
  | 'go_fish_hook_hit'
  | 'oldmaid_pluck_suspense'
  | 'opening_deal'
  | 'poker_bluff_reveal'
  | 'poker_cooler_clash'
  | 'poker_hero_call'
  | 'poker_all_in_sweat'
  | 'blackjack_dealer_bust'
  | 'blackjack_bold_double'
  | 'blackjack_split_action'
  | 'blackjack_table_bust';

type CrossTableLineFn = (partnerName: string, ctx: BanterContext) => string;

/**
 * Tier-2 90-Pair Voiced Cross-Table Matrix:
 * Guarantees all 10x9 ordered rival pairs speak in distinct, authentic character voices
 * without falling back to generic `* -> *` voice-erasing wildcards.
 */
const CROSS_TABLE_VOICED_OPENERS: Readonly<
  Record<MascotId, Partial<Record<CrossTableVoicedTrigger, readonly CrossTableLineFn[]>>>
> = {
  mochi: {
    hearts_ate_queen: [(t, ctx) => `Ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}. Brutal.`],
    hearts_queen_dumped: [(t, ctx) => `Hold +${formatHeartsTrickPenaltyPts(ctx)} for me, ${t}.`],
    hearts_broken: [(t) => `Hearts are open, ${t}. No more polite leads.`],
    hearts_heavy_dump: [(t, ctx) => `That’s +${formatHeartsTrickPenaltyPts(ctx)} on your tab, ${t}.`],
    hearts_moon_threat: [(t) => `Still sweeping Hearts, ${t}? Stop me if you can.`],
    c8_wild_suit_shift: [(t) => `Suit changes now, ${t}. Deal with it.`],
    c8_draw_two_attack: [(t) => `Take two off the pile, ${t}.`],
    c8_one_card_warning: [(t) => `One card left, ${t}. Better have a stopper.`],
    gofish_book_slammed: [(t) => `Full set locked down, ${t}. Catch up.`],
    go_fish_hook_hit: [(t) => `Called the Hook and nailed it, ${t}.`],
    oldmaid_pluck_suspense: [(t) => `Hold steady, ${t}. Picking one right now.`],
    opening_deal: [(t) => `Fresh deal, ${t}. Don’t get comfortable.`],
    poker_bluff_reveal: [(t) => `Pure air, ${t}, and you still folded.`],
    poker_cooler_clash: [(t) => `Monster into monster, ${t}. Tough table.`],
    poker_hero_call: [(t) => `Didn’t buy that story for a second, ${t}.`],
    poker_all_in_sweat: [(t) => `All in, ${t}. Put up or fold.`],
    blackjack_dealer_bust: [(t) => `Dealer bust, ${t}. Stack it clean.`],
    blackjack_bold_double: [(t) => `Doubling down, ${t}. Ain’t backing off.`],
    blackjack_split_action: [(t) => `Splitting ’em wide open, ${t}.`],
    blackjack_table_bust: [(t) => `One card too greedy, ${t}. Happens.`],
  },
  barnaby: {
    hearts_ate_queen: [(t, ctx) => `Yikes—${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`],
    hearts_queen_dumped: [(t, ctx) => `Special +${formatHeartsTrickPenaltyPts(ctx)} delivery, ${t}!`],
    hearts_broken: [(t) => `Hearts are loose, ${t}! Now it’s a party!`],
    hearts_heavy_dump: [(t, ctx) => `Haha, +${formatHeartsTrickPenaltyPts(ctx)} landed on you, ${t}!`],
    hearts_moon_threat: [(t) => `Going for all 26, ${t}—watch this!`],
    c8_wild_suit_shift: [(t) => `Flipping the suit on a hunch, ${t}!`],
    c8_draw_two_attack: [(t) => `Grab two extra cards, ${t}!`],
    c8_one_card_warning: [(t) => `One card left, ${t}! Almost home!`],
    gofish_book_slammed: [(t) => `Boom—whole set on the wood, ${t}!`],
    go_fish_hook_hit: [(t) => `My gut called that Hook clean, ${t}!`],
    oldmaid_pluck_suspense: [(t) => `Going with my gut on your fan, ${t}!`],
    opening_deal: [(t) => `Feeling lucky on this deal, ${t}!`],
    poker_bluff_reveal: [(t) => `Had literally nothing, ${t}! Haha!`],
    poker_cooler_clash: [(t) => `Two huge hands crashing head-on, ${t}!`],
    poker_hero_call: [(t) => `Gut told me to call light, ${t}!`],
    poker_all_in_sweat: [(t) => `Whole stack in the middle, ${t}!`],
    blackjack_dealer_bust: [(t) => `House busted, ${t}! Drinks on the table!`],
    blackjack_bold_double: [(t) => `Doubling up! Live a little, ${t}!`],
    blackjack_split_action: [(t) => `Two hands, twice the fun, ${t}!`],
    blackjack_table_bust: [(t) => `Overshot 21—still worth a shot, ${t}!`],
  },
  vesper: {
    hearts_ate_queen: [(t, ctx) => `Ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}. Unforgivable.`],
    hearts_queen_dumped: [(t, ctx) => `A neat +${formatHeartsTrickPenaltyPts(ctx)} gift for you, ${t}.`],
    hearts_broken: [(t) => `Hearts are open, ${t}. Try keeping up.`],
    hearts_heavy_dump: [(t, ctx) => `Enjoy +${formatHeartsTrickPenaltyPts(ctx)} red cards, ${t}.`],
    hearts_moon_threat: [(t) => `Still feeding my sweep, ${t}? Adorable.`],
    c8_wild_suit_shift: [(t) => `New suit, ${t}. Hope you packed a backup.`],
    c8_draw_two_attack: [(t) => `Two more cards for your collection, ${t}.`],
    c8_one_card_warning: [(t) => `Last card, ${t}. Blink and it’s over.`],
    gofish_book_slammed: [(t) => `Another clean set, ${t}. Effortless.`],
    go_fish_hook_hit: [(t) => `Double stakes collected cleanly, ${t}.`],
    oldmaid_pluck_suspense: [(t) => `Your grip just tightened, ${t}. Interesting.`],
    opening_deal: [(t) => `Let’s see who leaks first, ${t}.`],
    poker_bluff_reveal: [(t) => `Sold you empty air at full price, ${t}.`],
    poker_cooler_clash: [(t) => `Cruel deck tonight, ${t}. Truly cruel.`],
    poker_hero_call: [(t) => `You overplayed that river story, ${t}.`],
    poker_all_in_sweat: [(t) => `Every chip in, ${t}. Care to look?`],
    blackjack_dealer_bust: [(t) => `House overcooked it, ${t}. How tidy.`],
    blackjack_bold_double: [(t) => `Doubling right into the edge, ${t}.`],
    blackjack_split_action: [(t) => `Splitting neatly in two, ${t}.`],
    blackjack_table_bust: [(t) => `Too high. Next shoe, ${t}.`],
  },
  pip: {
    hearts_ate_queen: [(t, ctx) => `Ugh, +${formatHeartsTrickPenaltyPts(ctx)} ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`],
    hearts_queen_dumped: [(t, ctx) => `Dropped +${formatHeartsTrickPenaltyPts(ctx)} right onto you, ${t}!`],
    hearts_broken: [(t) => `First Heart down—everybody scramble, ${t}!`],
    hearts_heavy_dump: [(t, ctx) => `Slid +${formatHeartsTrickPenaltyPts(ctx)} onto your pile, ${t}!`],
    hearts_moon_threat: [(t) => `Hoarding EVERY Heart tonight, ${t}!`],
    c8_wild_suit_shift: [(t) => `Suit swapped! Good luck chasing me, ${t}!`],
    c8_draw_two_attack: [(t) => `Draw two, ${t}—no refunds!`],
    c8_one_card_warning: [(t) => `Down to ONE, ${t}! Hide your stoppers!`],
    gofish_book_slammed: [(t) => `Vaulted that whole set off you, ${t}!`],
    go_fish_hook_hit: [(t) => `Hook paid double—jackpot heist, ${t}!`],
    oldmaid_pluck_suspense: [(t) => `Eyeing your middle card real close, ${t}!`],
    opening_deal: [(t) => `Calling dibs on every King already, ${t}!`],
    poker_bluff_reveal: [(t) => `Robbed that whole pot with nothing, ${t}!`],
    poker_cooler_clash: [(t) => `Both monsters on one board?! Wild, ${t}!`],
    poker_hero_call: [(t) => `Caught your river heist red-handed, ${t}!`],
    poker_all_in_sweat: [(t) => `Every single chip on the felt, ${t}!`],
    blackjack_dealer_bust: [(t) => `Dealer blew past 21! Pay up, ${t}!`],
    blackjack_bold_double: [(t) => `Double wager! Going for the big score, ${t}!`],
    blackjack_split_action: [(t) => `Splitting the loot into two hands, ${t}!`],
    blackjack_table_bust: [(t) => `Past 21?! That shoe set me up, ${t}!`],
  },
  aldous: {
    hearts_ate_queen: [(t, ctx) => `Stuck with ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}.`],
    hearts_queen_dumped: [(t, ctx) => `Better on your side (+${formatHeartsTrickPenaltyPts(ctx)}), ${t}.`],
    hearts_broken: [(t) => `Hearts broke early, ${t}. Watch your high cards.`],
    hearts_heavy_dump: [(t, ctx) => `Dodged that +${formatHeartsTrickPenaltyPts(ctx)} spill cleanly, ${t}.`],
    hearts_moon_threat: [(t) => `Quietly collecting them all, ${t}. Care to stop?`],
    c8_wild_suit_shift: [(t) => `Sensible suit pivot right there, ${t}.`],
    c8_draw_two_attack: [(t) => `Two penalty cards for you, ${t}. Nothing personal.`],
    c8_one_card_warning: [(t) => `Final card here, ${t}. Careful now.`],
    gofish_book_slammed: [(t) => `Neat set laid down, ${t}. No rush.`],
    go_fish_hook_hit: [(t) => `Waited for the sure Hook, ${t}. Paid off.`],
    oldmaid_pluck_suspense: [(t) => `No hurry, ${t}. Studying your fan first.`],
    opening_deal: [(t) => `Nice steady pace this hand, ${t}.`],
    poker_bluff_reveal: [(t) => `Even a tight rock bluffs once a decade, ${t}.`],
    poker_cooler_clash: [(t) => `No escaping a cooler like that, ${t}.`],
    poker_hero_call: [(t) => `That bet smelled rushed, ${t}. Easy call.`],
    poker_all_in_sweat: [(t) => `If I shove, ${t}, you know it’s real.`],
    blackjack_dealer_bust: [(t) => `Patience beat the house again, ${t}.`],
    blackjack_bold_double: [(t) => `Rare double from me, ${t}. Odds demanded it.`],
    blackjack_split_action: [(t) => `Clean textbook split, ${t}.`],
    blackjack_table_bust: [(t) => `Should’ve stood pat. Live and learn, ${t}.`],
  },
  bramwell: {
    hearts_ate_queen: [(t, ctx) => `Absorbed ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}.`],
    hearts_queen_dumped: [(t, ctx) => `Counted every Spade—+${formatHeartsTrickPenaltyPts(ctx)} for you, ${t}.`],
    hearts_broken: [(t) => `Hearts are live, ${t}. Keep count carefully.`],
    hearts_heavy_dump: [(t, ctx) => `That trick cost you +${formatHeartsTrickPenaltyPts(ctx)}, ${t}.`],
    hearts_moon_threat: [(t) => `Check the Heart count, ${t}—running the table.`],
    c8_wild_suit_shift: [(t) => `Pivoting right into your void, ${t}.`],
    c8_draw_two_attack: [(t) => `Plus two for your stack, ${t}.`],
    c8_one_card_warning: [(t) => `One card remaining, ${t}. Check your outs.`],
    gofish_book_slammed: [(t) => `Remembered every card in that set, ${t}.`],
    go_fish_hook_hit: [(t) => `Exact odds on that Hook, ${t}.`],
    oldmaid_pluck_suspense: [(t) => `I tracked your last two draws, ${t}.`],
    opening_deal: [(t) => `Clean slate, ${t}. Let’s count sharp.`],
    poker_bluff_reveal: [(t) => `Blocker math worked to perfection, ${t}.`],
    poker_cooler_clash: [(t) => `Coldest runout in twenty hands, ${t}.`],
    poker_hero_call: [(t) => `Your range missed the river, ${t}. Called.`],
    poker_all_in_sweat: [(t) => `Pot odds say shove, ${t}. Your move.`],
    blackjack_dealer_bust: [(t) => `Dealer bust right on cue, ${t}.`],
    blackjack_bold_double: [(t) => `Textbook double against that upcard, ${t}.`],
    blackjack_split_action: [(t) => `Splitting for maximum edge, ${t}.`],
    blackjack_table_bust: [(t) => `Right play, wrong draw, ${t}.`],
  },
  rocco: {
    hearts_ate_queen: [(t, ctx) => `Ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}! Chaos!`],
    hearts_queen_dumped: [(t, ctx) => `Surprise +${formatHeartsTrickPenaltyPts(ctx)} straight to you, ${t}!`],
    hearts_broken: [(t) => `Hearts cracked wide open, ${t}! Bedlam time!`],
    hearts_heavy_dump: [(t, ctx) => `Catch +${formatHeartsTrickPenaltyPts(ctx)} Hearts, ${t}! Haha!`],
    hearts_moon_threat: [(t) => `Nobody blink—going full 26, ${t}!`],
    c8_wild_suit_shift: [(t) => `Flipping the whole table’s suit, ${t}!`],
    c8_draw_two_attack: [(t) => `Hold two extra cards for me, ${t}!`],
    c8_one_card_warning: [(t) => `One card left, ${t}! Panic yet?`],
    gofish_book_slammed: [(t) => `Snatched that whole set clean, ${t}!`],
    go_fish_hook_hit: [(t) => `Double-points Hook! Boom, ${t}!`],
    oldmaid_pluck_suspense: [(t) => `Hold still, ${t}—snagging a wild one!`],
    opening_deal: [(t) => `Ready to wreck everybody’s plan, ${t}?`],
    poker_bluff_reveal: [(t) => `Total air on the river, ${t}! Gotcha!`],
    poker_cooler_clash: [(t) => `Two monsters blew up the table, ${t}!`],
    poker_hero_call: [(t) => `Called your bluff with pure nerve, ${t}!`],
    poker_all_in_sweat: [(t) => `All the chips, zero brakes, ${t}!`],
    blackjack_dealer_bust: [(t) => `House crashed past 21! Pay day, ${t}!`],
    blackjack_bold_double: [(t) => `Double down! Let’s sweat one card, ${t}!`],
    blackjack_split_action: [(t) => `Twice the hands, twice the chaos, ${t}!`],
    blackjack_table_bust: [(t) => `Busted big! Zero regrets, ${t}!`],
  },
  clover: {
    hearts_ate_queen: [(t, ctx) => `Whoops—ate ${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}!`],
    hearts_queen_dumped: [(t, ctx) => `Sorry ${t}! Nowhere else for +${formatHeartsTrickPenaltyPts(ctx)}!`],
    hearts_broken: [(t) => `Uh-oh, Hearts are out now, ${t}!`],
    hearts_heavy_dump: [(t, ctx) => `Sorry about those +${formatHeartsTrickPenaltyPts(ctx)} Hearts, ${t}!`],
    hearts_moon_threat: [(t) => `Wait—am I accidentally shooting Moon, ${t}?!`],
    c8_wild_suit_shift: [(t) => `New suit coming up, ${t}—hope you’ve got it!`],
    c8_draw_two_attack: [(t) => `Sorry ${t}, gotta drop a Draw Two!`],
    c8_one_card_warning: [(t) => `Down to one card, ${t}! Wish me luck!`],
    gofish_book_slammed: [(t) => `Yes! Full set down—good round, ${t}!`],
    go_fish_hook_hit: [(t) => `Wait—my Hook actually worked, ${t}!`],
    oldmaid_pluck_suspense: [(t) => `Closing my eyes and picking one, ${t}!`],
    opening_deal: [(t) => `Good luck this hand, ${t}!`],
    poker_bluff_reveal: [(t) => `Wait, my bluff worked?! Sorry, ${t}!`],
    poker_cooler_clash: [(t) => `What a wild showdown, ${t}!`],
    poker_hero_call: [(t) => `Lucky call! Almost folded that, ${t}!`],
    poker_all_in_sweat: [(t) => `All in! Heart’s pounding over here, ${t}!`],
    blackjack_dealer_bust: [(t) => `Dealer busted! We all win, ${t}!`],
    blackjack_bold_double: [(t) => `Doubling down! Come on, face card, ${t}!`],
    blackjack_split_action: [(t) => `Splitting ’em! Double the fun, ${t}!`],
    blackjack_table_bust: [(t) => `Aw shucks, went over 21, ${t}!`],
  },
  peacock: {
    hearts_ate_queen: [(t, ctx) => `${formatHeartsTrickPenaltyPts(ctx)} pts ${formatHeartsAteLeadPhrase(ctx)}, ${t}?! Sabotage!`],
    hearts_queen_dumped: [(t, ctx) => `A theatrical +${formatHeartsTrickPenaltyPts(ctx)} entrance, ${t}!`],
    hearts_broken: [(t) => `Act Two begins—Hearts are loose, ${t}!`],
    hearts_heavy_dump: [(t, ctx) => `Presented you +${formatHeartsTrickPenaltyPts(ctx)} with flair, ${t}!`],
    hearts_moon_threat: [(t) => `Witness a grand 26-point finale, ${t}!`],
    c8_wild_suit_shift: [(t) => `Changing the whole mood of the room, ${t}!`],
    c8_draw_two_attack: [(t) => `An encore of two extra cards, ${t}!`],
    c8_one_card_warning: [(t) => `Final card—prepare the applause, ${t}!`],
    gofish_book_slammed: [(t) => `A flawless set on stage, ${t}!`],
    go_fish_hook_hit: [(t) => `Called my shot and delivered, ${t}!`],
    oldmaid_pluck_suspense: [(t) => `Let’s see what you’re hiding, ${t}.`],
    opening_deal: [(t) => `Places, everyone—curtain’s up, ${t}!`],
    poker_bluff_reveal: [(t) => `Pure theater—nothing behind it, ${t}!`],
    poker_cooler_clash: [(t) => `Now THAT is high-stakes drama, ${t}!`],
    poker_hero_call: [(t) => `Saw through your amateur act, ${t}!`],
    poker_all_in_sweat: [(t) => `Every chip center stage, ${t}!`],
    blackjack_dealer_bust: [(t) => `The house collapses! Encore, ${t}!`],
    blackjack_bold_double: [(t) => `Doubling with style—watch closely, ${t}!`],
    blackjack_split_action: [(t) => `Two hands deserve double billing, ${t}!`],
    blackjack_table_bust: [(t) => `A tragic intermission—back shortly, ${t}.`],
  },
  chameleon: {
    hearts_ate_queen: [(t, ctx) => `Caught +${formatHeartsTrickPenaltyPts(ctx)} ${formatHeartsAteLeadPhrase(ctx)}, ${t}. Noted.`],
    hearts_queen_dumped: [(t, ctx) => `Slipped +${formatHeartsTrickPenaltyPts(ctx)} past your blind spot, ${t}.`],
    hearts_broken: [(t) => `Hearts are open, ${t}. Changing angles.`],
    hearts_heavy_dump: [(t, ctx) => `Quietly parked +${formatHeartsTrickPenaltyPts(ctx)} on you, ${t}.`],
    hearts_moon_threat: [(t) => `Did nobody notice my Heart count, ${t}?`],
    c8_wild_suit_shift: [(t) => `Shifted suit before you blinked, ${t}.`],
    c8_draw_two_attack: [(t) => `Two extra cards—watch the angle, ${t}.`],
    c8_one_card_warning: [(t) => `Down to one without a sound, ${t}.`],
    gofish_book_slammed: [(t) => `Locked that set off your tells, ${t}.`],
    go_fish_hook_hit: [(t) => `Read your blink and doubled up, ${t}.`],
    oldmaid_pluck_suspense: [(t) => `Scanning both ends of your fan, ${t}.`],
    opening_deal: [(t) => `Quiet table—good for reading tells, ${t}.`],
    poker_bluff_reveal: [(t) => `You read the decoy, not the hand, ${t}.`],
    poker_cooler_clash: [(t) => `Zero tells could dodge that runout, ${t}.`],
    poker_hero_call: [(t) => `Your timing gave the air away, ${t}.`],
    poker_all_in_sweat: [(t) => `All in, ${t}. Guess which angle’s real.`],
    blackjack_dealer_bust: [(t) => `House overextended cleanly, ${t}.`],
    blackjack_bold_double: [(t) => `Doubling while the edge is warm, ${t}.`],
    blackjack_split_action: [(t) => `Splitting to double the angle, ${t}.`],
    blackjack_table_bust: [(t) => `Overshot 21. Recalibrating, ${t}.`],
  },
};

const CROSS_TABLE_VOICED_REPLIES: Readonly<
  Record<MascotId, Partial<Record<CrossTableVoicedTrigger, readonly CrossTableLineFn[]>>>
> = {
  mochi: {
    hearts_ate_queen: [(a, ctx) => `Rough ${formatHeartsTrapStyle(ctx)}, ${a}. Glad it missed me.`],
    hearts_queen_dumped: [(a) => `Keep laughing, ${a}. My turn’s coming.`],
    hearts_broken: [(a) => `Good—now we play for real, ${a}.`],
    hearts_heavy_dump: [(a) => `I’ll remember that dump, ${a}.`],
    hearts_moon_threat: [(a) => `Not on my watch, ${a}. Dropping a stopper.`],
    c8_wild_suit_shift: [(a) => `Fine by me, ${a}. Still ain’t budging.`],
    c8_draw_two_attack: [(a) => `Real neighborly, ${a}. Wait till I draw a 2.`],
    c8_one_card_warning: [(a) => `Hold your horses, ${a}—checking stoppers.`],
    gofish_book_slammed: [(a) => `Enjoy that set, ${a}. Next one’s mine.`],
    go_fish_hook_hit: [(a) => `Lucky call, ${a}. Won’t happen twice.`],
    oldmaid_pluck_suspense: [(a) => `Pick away, ${a}. Ain’t flinching.`],
    opening_deal: [(a) => `Just deal ’em straight, ${a}.`],
    poker_bluff_reveal: [(a) => `Try that river bet again, ${a}. Dare you.`],
    poker_cooler_clash: [(a) => `Brutal runout. Shuffle fresh, ${a}.`],
    poker_hero_call: [(a) => `Fair catch, ${a}. Won’t come cheap next time.`],
    poker_all_in_sweat: [(a) => `Don’t blink now, ${a}.`],
    blackjack_dealer_bust: [(a) => `Best sight at any table, ${a}.`],
    blackjack_bold_double: [(a) => `Gutsy wager, ${a}. Let’s see it land.`],
    blackjack_split_action: [(a) => `Twice the work, twice the sweat, ${a}.`],
    blackjack_table_bust: [(a) => `Been there, ${a}. Next hand.`],
  },
  barnaby: {
    hearts_ate_queen: [(a) => `Oof! Better your chair than mine, ${a}!`],
    hearts_queen_dumped: [(a) => `Hey! Right on top of my hand, ${a}?!`],
    hearts_broken: [(a) => `Uh-oh—everybody duck, ${a}!`],
    hearts_heavy_dump: [(a) => `Aw man, I just cleaned my slate, ${a}!`],
    hearts_moon_threat: [(a) => `Somebody grab a Heart off ${a} fast!`],
    c8_wild_suit_shift: [(a) => `Aw, right out of my best suit, ${a}!`],
    c8_draw_two_attack: [(a) => `Two more?! My fan’s huge already, ${a}!`],
    c8_one_card_warning: [(a) => `Hold up—don’t let ${a} slip out!`],
    gofish_book_slammed: [(a) => `Save a few cards for me, ${a}!`],
    go_fish_hook_hit: [(a) => `Ouch—double points right off me, ${a}!`],
    oldmaid_pluck_suspense: [(a) => `Pick any one, ${a}—totally safe, promise!`],
    opening_deal: [(a) => `Deal ’em hot, ${a}!`],
    poker_bluff_reveal: [(a) => `No way!! I almost called you, ${a}!`],
    poker_cooler_clash: [(a) => `What a wreck! Deal another, ${a}!`],
    poker_hero_call: [(a) => `Busted! Good sniff on that river, ${a}!`],
    poker_all_in_sweat: [(a) => `Now THAT’S a pot, ${a}!`],
    blackjack_dealer_bust: [(a) => `House busted! Stack ’em tall, ${a}!`],
    blackjack_bold_double: [(a) => `That’s the spirit, ${a}! Pull a ten!`],
    blackjack_split_action: [(a) => `Double action! Love it, ${a}!`],
    blackjack_table_bust: [(a) => `Oof! Happens to the boldest of us, ${a}!`],
  },
  vesper: {
    hearts_ate_queen: [(a, ctx) => `Sloppy ${formatHeartsTrapStyle(ctx)}, ${a}. Do watch closer.`],
    hearts_queen_dumped: [(a) => `Charming, ${a}. Wait for next trick.`],
    hearts_broken: [(a) => `Finally—some actual tension, ${a}.`],
    hearts_heavy_dump: [(a) => `Noted, ${a}. Enjoy your brief lead.`],
    hearts_moon_threat: [(a) => `Cute ambition, ${a}. I’m holding a Heart.`],
    c8_wild_suit_shift: [(a) => `Predictable pivot, ${a}.`],
    c8_draw_two_attack: [(a) => `Rude, ${a}. I’ll return the favor.`],
    c8_one_card_warning: [(a) => `Not so fast, ${a}. I have answers.`],
    gofish_book_slammed: [(a) => `Enjoy it while it lasts, ${a}.`],
    go_fish_hook_hit: [(a) => `Lucky guess, ${a}. Don’t get greedy.`],
    oldmaid_pluck_suspense: [(a) => `Go ahead, ${a}. Test your nerve.`],
    opening_deal: [(a) => `Try to make this interesting, ${a}.`],
    poker_bluff_reveal: [(a) => `Cute trick, ${a}. Won’t work twice.`],
    poker_cooler_clash: [(a) => `Brutal board. Well played, ${a}.`],
    poker_hero_call: [(a) => `Sharp read, ${a}. Credit where due.`],
    poker_all_in_sweat: [(a) => `Bold shove, ${a}. Let’s see the river.`],
    blackjack_dealer_bust: [(a) => `Civilized outcome, ${a}.`],
    blackjack_bold_double: [(a) => `Brave move, ${a}. Hope it lands.`],
    blackjack_split_action: [(a) => `Ambitious split, ${a}.`],
    blackjack_table_bust: [(a) => `Greed rarely ages well, ${a}.`],
  },
  pip: {
    hearts_ate_queen: [(a) => `Better your nest than mine, ${a}!`],
    hearts_queen_dumped: [(a) => `Hey!! Keep that black Queen off me, ${a}!`],
    hearts_broken: [(a) => `Chaos is live! Nobody touch my high cards, ${a}!`],
    hearts_heavy_dump: [(a) => `Rude!! Dumping red junk on me, ${a}!`],
    hearts_moon_threat: [(a) => `Block ${a} before we all eat 26!`],
    c8_wild_suit_shift: [(a) => `Hey, I was about to play that suit, ${a}!`],
    c8_draw_two_attack: [(a) => `Two more?! You’re on my heist list, ${a}!`],
    c8_one_card_warning: [(a) => `Stop ${a} before they bolt out!`],
    gofish_book_slammed: [(a) => `Quit raiding my royalty, ${a}!`],
    go_fish_hook_hit: [(a) => `Double points off me?! Unfair, ${a}!`],
    oldmaid_pluck_suspense: [(a) => `Hands off the good ones, ${a}!`],
    opening_deal: [(a) => `Don’t touch the face cards, ${a}!`],
    poker_bluff_reveal: [(a) => `You stole my pot with air, ${a}?!`],
    poker_cooler_clash: [(a) => `What a heist of a river, ${a}!`],
    poker_hero_call: [(a) => `Okay, sharp eyes on that one, ${a}!`],
    poker_all_in_sweat: [(a) => `Look at that stack pile up, ${a}!`],
    blackjack_dealer_bust: [(a) => `Free chips for the whole table, ${a}!`],
    blackjack_bold_double: [(a) => `Doubling up! Pull a face card, ${a}!`],
    blackjack_split_action: [(a) => `Two stacks to guard now, ${a}!`],
    blackjack_table_bust: [(a) => `Rough bust! Shake it off, ${a}!`],
  },
  aldous: {
    hearts_ate_queen: [(a, ctx) => `Nasty ${formatHeartsTrapStyle(ctx)}, ${a}. Tough break.`],
    hearts_queen_dumped: [(a) => `Well timed, ${a}. I’ll stay lower next hand.`],
    hearts_broken: [(a) => `Careful now, ${a}. Keep your exit cards.`],
    hearts_heavy_dump: [(a) => `Ouch, ${a}. That stings the scoreboard.`],
    hearts_moon_threat: [(a) => `Steady table—don’t hand ${a} all 26.`],
    c8_wild_suit_shift: [(a) => `Fine, ${a}. I pack every suit anyway.`],
    c8_draw_two_attack: [(a) => `Two extra cards won’t rattle me, ${a}.`],
    c8_one_card_warning: [(a) => `No need to panic, ${a}. Checking stoppers.`],
    gofish_book_slammed: [(a) => `Nicely built, ${a}. Plenty of pond left.`],
    go_fish_hook_hit: [(a) => `Clean read, ${a}. Paid off fair.`],
    oldmaid_pluck_suspense: [(a) => `Take your time, ${a}. I’m not moving.`],
    opening_deal: [(a) => `Easy rhythm, ${a}. Long game ahead.`],
    poker_bluff_reveal: [(a) => `Good bluff, ${a}. Still glad I saved chips.`],
    poker_cooler_clash: [(a) => `Nothing either of us could fold, ${a}.`],
    poker_hero_call: [(a) => `Textbook patience paid off, ${a}.`],
    poker_all_in_sweat: [(a) => `Heavy pot, ${a}. Breathe once.`],
    blackjack_dealer_bust: [(a) => `Standing tight beats busting every time, ${a}.`],
    blackjack_bold_double: [(a) => `Bolder than me, ${a}. Good luck.`],
    blackjack_split_action: [(a) => `Smart split—mind your stack, ${a}.`],
    blackjack_table_bust: [(a) => `Tough break, ${a}. Next shoe’s kinder.`],
  },
  bramwell: {
    hearts_ate_queen: [(a, ctx) => `Tough ${formatHeartsTrapStyle(ctx)}, ${a}. Count stays live.`],
    hearts_queen_dumped: [(a) => `Well executed, ${a}. Filed for next pass.`],
    hearts_broken: [(a) => `Way ahead of you, ${a}. Tracking voids.`],
    hearts_heavy_dump: [(a) => `Paid the price there, ${a}. Won’t repeat.`],
    hearts_moon_threat: [(a) => `Noted, ${a}. Holding a stopper Heart.`],
    c8_wild_suit_shift: [(a) => `Smart switch, ${a}. Adjusting now.`],
    c8_draw_two_attack: [(a) => `Two more cards just mean more options, ${a}.`],
    c8_one_card_warning: [(a) => `I know your last suit, ${a}. Careful.`],
    gofish_book_slammed: [(a) => `Solid set, ${a}. My turn to close.`],
    go_fish_hook_hit: [(a) => `Sharp memory on that Hook, ${a}.`],
    oldmaid_pluck_suspense: [(a) => `Choose wisely, ${a}. Every slot tells a tale.`],
    opening_deal: [(a) => `Cards in motion, ${a}. Let’s play sharp.`],
    poker_bluff_reveal: [(a) => `Well sold, ${a}. Adjusting my notes.`],
    poker_cooler_clash: [(a) => `Pure variance on that river, ${a}.`],
    poker_hero_call: [(a) => `Clean deduction, ${a}. Hats off.`],
    poker_all_in_sweat: [(a) => `Big equity swing right here, ${a}.`],
    blackjack_dealer_bust: [(a) => `Clean house bust, ${a}. Well earned.`],
    blackjack_bold_double: [(a) => `Strong edge on that double, ${a}.`],
    blackjack_split_action: [(a) => `Mathematically sound split, ${a}.`],
    blackjack_table_bust: [(a) => `Variance bites occasionally, ${a}.`],
  },
  rocco: {
    hearts_ate_queen: [(a) => `HAHA! Better you than me, ${a}!`],
    hearts_queen_dumped: [(a) => `Oh, it is SO on now, ${a}!`],
    hearts_broken: [(a) => `About time someone woke this table up, ${a}!`],
    hearts_heavy_dump: [(a) => `Watch where you toss those Hearts, ${a}!`],
    hearts_moon_threat: [(a) => `Moon chase! Let’s wreck it, ${a}!`],
    c8_wild_suit_shift: [(a) => `Joke’s on you—I love chaos suits, ${a}!`],
    c8_draw_two_attack: [(a) => `More cards, more ammo—thanks, ${a}!`],
    c8_one_card_warning: [(a) => `Nobody let ${a} win this easy!`],
    gofish_book_slammed: [(a) => `Nice set, ${a}—watch me swipe the next!`],
    go_fish_hook_hit: [(a) => `Boom, nailed me double! Respect, ${a}!`],
    oldmaid_pluck_suspense: [(a) => `Pick fast, ${a}—maybe it’s safe, maybe not!`],
    opening_deal: [(a) => `Last one to cause trouble loses, ${a}!`],
    poker_bluff_reveal: [(a) => `Respect the hustle, ${a}! Wild line!`],
    poker_cooler_clash: [(a) => `Table just exploded! Deal again, ${a}!`],
    poker_hero_call: [(a) => `Busted!! Worth every chip trying, ${a}!`],
    poker_all_in_sweat: [(a) => `YES!! Sweat that river, ${a}!`],
    blackjack_dealer_bust: [(a) => `Boom! House goes down, ${a}!`],
    blackjack_bold_double: [(a) => `Now THAT’S how you bet, ${a}!`],
    blackjack_split_action: [(a) => `Split ’em and send it, ${a}!`],
    blackjack_table_bust: [(a) => `Went down swinging—respect, ${a}!`],
  },
  clover: {
    hearts_ate_queen: [(a) => `Aw, rough break, ${a}—plenty of hand left!`],
    hearts_queen_dumped: [(a) => `Oof! Got me good, ${a}!`],
    hearts_broken: [(a) => `Hearts are out now—watch your step, ${a}!`],
    hearts_heavy_dump: [(a) => `Yikes! Didn’t see those Hearts coming, ${a}!`],
    hearts_moon_threat: [(a) => `Wait—is ${a} really going for all 26?!`],
    c8_wild_suit_shift: [(a) => `Cool switch, ${a}!`],
    c8_draw_two_attack: [(a) => `Two more cards—hey, maybe an 8’s in there, ${a}!`],
    c8_one_card_warning: [(a) => `Hold on, ${a} is almost out—hang tight!`],
    gofish_book_slammed: [(a) => `Awesome set, ${a}! Right behind you!`],
    go_fish_hook_hit: [(a) => `Nice read—great Hook call, ${a}!`],
    oldmaid_pluck_suspense: [(a) => `Go ahead, ${a}—holding my breath!`],
    opening_deal: [(a) => `Let’s have a fun round, ${a}!`],
    poker_bluff_reveal: [(a) => `Haha, you totally fooled me, ${a}!`],
    poker_cooler_clash: [(a) => `What a crazy clash, ${a}!`],
    poker_hero_call: [(a) => `Amazing call, ${a}! Totally caught me!`],
    poker_all_in_sweat: [(a) => `All the chips in! Good luck, ${a}!`],
    blackjack_dealer_bust: [(a) => `Yes! High fives all around, ${a}!`],
    blackjack_bold_double: [(a) => `Go get ’em, ${a}! Rooting for a 10!`],
    blackjack_split_action: [(a) => `Two hands live! Good luck, ${a}!`],
    blackjack_table_bust: [(a) => `Aw, tough card, ${a}—next hand’s yours!`],
  },
  peacock: {
    hearts_ate_queen: [(a) => `Tragic plot twist for you, ${a}!`],
    hearts_queen_dumped: [(a) => `How utterly uncouth, ${a}! Wait for Act Three!`],
    hearts_broken: [(a) => `Finally, some real theater, ${a}!`],
    hearts_heavy_dump: [(a) => `Tossing red cards at the star, ${a}?! Bold.`],
    hearts_moon_threat: [(a) => `Nobody steals MY finale, ${a}!`],
    c8_wild_suit_shift: [(a) => `A bold key change, ${a}. Watch my reply.`],
    c8_draw_two_attack: [(a) => `Two extra cards? Merely more props, ${a}!`],
    c8_one_card_warning: [(a) => `Hold the curtain—not finished yet, ${a}!`],
    gofish_book_slammed: [(a) => `Decent supporting act, ${a}.`],
    go_fish_hook_hit: [(a) => `Showy call, ${a}. Encore accepted!`],
    oldmaid_pluck_suspense: [(a) => `Admire the fan, ${a}—choose bravely.`],
    opening_deal: [(a) => `Try to keep pace with brilliance, ${a}!`],
    poker_bluff_reveal: [(a) => `Bravo! A worthy rival actor, ${a}!`],
    poker_cooler_clash: [(a) => `Pure opera on the felt, ${a}!`],
    poker_hero_call: [(a) => `Tough critic tonight, ${a}!`],
    poker_all_in_sweat: [(a) => `Every eye on the river now, ${a}!`],
    blackjack_dealer_bust: [(a) => `Standing ovation for the table, ${a}!`],
    blackjack_bold_double: [(a) => `Daring! Five stars for nerve, ${a}!`],
    blackjack_split_action: [(a) => `Double the stage presence, ${a}!`],
    blackjack_table_bust: [(a) => `Even stars miss a cue once, ${a}.`],
  },
  chameleon: {
    hearts_ate_queen: [(a, ctx) => `Clean ${formatHeartsTrapStyle(ctx)}, ${a}. Glad I ducked.`],
    hearts_queen_dumped: [(a) => `Nice angle, ${a}. I’ll mirror it next hand.`],
    hearts_broken: [(a) => `Board just shifted, ${a}. Eyes open.`],
    hearts_heavy_dump: [(a) => `Logged that void, ${a}. Payback’s quiet.`],
    hearts_moon_threat: [(a) => `Noticed three tricks ago, ${a}. Stopping it.`],
    c8_wild_suit_shift: [(a) => `Adapting in one beat, ${a}.`],
    c8_draw_two_attack: [(a) => `Extra cards hide my real line, ${a}.`],
    c8_one_card_warning: [(a) => `Tracking your last card already, ${a}.`],
    gofish_book_slammed: [(a) => `Clean catch, ${a}. Shifting gears.`],
    go_fish_hook_hit: [(a) => `Clocked my pause—fair hit, ${a}.`],
    oldmaid_pluck_suspense: [(a) => `Watch closely, ${a}—or don’t.`],
    opening_deal: [(a) => `Let’s see who shows their hand first, ${a}.`],
    poker_bluff_reveal: [(a) => `Good sell, ${a}. Adding that to your file.`],
    poker_cooler_clash: [(a) => `Zero tells can dodge that board, ${a}.`],
    poker_hero_call: [(a) => `Caught the frequency shift—nice call, ${a}.`],
    poker_all_in_sweat: [(a) => `Moment of truth on the river, ${a}.`],
    blackjack_dealer_bust: [(a) => `Smooth profit off the house, ${a}.`],
    blackjack_bold_double: [(a) => `Sharp spot to double, ${a}.`],
    blackjack_split_action: [(a) => `Good split—doubling the variance, ${a}.`],
    blackjack_table_bust: [(a) => `Wrong card off the shoe, ${a}. Reset.`],
  },
};

function interpolateTemplate(template: string, ctx: BanterContext): string {
  const hasRank = ctx.rank !== undefined;
  const rkPlural = ctx.rank ? getRankPluralLabel(ctx.rank) : 'cards';
  const rkPluralCap = capitalizeFirst(rkPlural);
  const rkSingle = ctx.rank ? getRankLabel(ctx.rank) : 'that card';
  const aRank = ctx.rank
    ? `${indefiniteArticleForWord(getRankLabel(ctx.rank))} ${getRankLabel(ctx.rank)}`
    : 'a match';
  const cardBadge =
    ctx.rank && ctx.suit
      ? `${getRankShortLabel(ctx.rank)}${getSuitSymbol(ctx.suit)}`
      : ctx.suit
        ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}`
        : rkSingle;
  const suitBadge = ctx.suit ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}` : 'a brand-new suit';
  const suitShort = formatSuitShort(ctx.suit);
  const targetObj = formatTargetObject(ctx.targetName, ctx.targetMascot);
  const targetPoss = formatTargetPossessive(ctx.targetName, ctx.targetMascot);
  const targetVocative = formatTargetVocative(ctx.targetName, ctx.targetMascot);
  const defaultDelta =
    ctx.trigger === 'war_pot_swept'
      ? 10
      : ctx.trigger === 'hearts_ate_queen' ||
          ctx.trigger === 'hearts_queen_dumped' ||
          ctx.trigger === 'hearts_queen_dumped_on_human' ||
          ctx.trigger === 'hearts_human_dumped_queen'
        ? 13
        : 2;
  const deltaNum = ctx.trickPenaltyPoints ?? ctx.pointsDelta ?? defaultDelta;
  const delta = String(deltaNum);
  const aDelta = `${indefiniteArticleForNumber(deltaNum)} ${delta}`;
  const capADelta = `${aDelta.charAt(0).toUpperCase()}${aDelta.slice(1)}`;
  const stolenRoyals = formatStolenRoyals(ctx.stolenRoyalsLabel);
  const capStolenRoyals = capitalizeFirst(stolenRoyals);

  let out = template;

  if (!hasRank) {
    out = out
      .replace(/\bON \{rankPlural\}/g, 'ON THAT RANK')
      .replace(/\bon \{rankPlural\}/g, 'on that rank')
      .replace(/\bat \{rankPlural\}/g, 'at that rank');
  }

  if (isTableTargetName(ctx.targetName, ctx.targetMascot)) {
    out = out
      .replace(/\bon \{targetPoss\} side of the table\b/g, 'in the middle of the table')
      .replace(/\b(on|onto|to) \{targetPoss\} (porch|trick|pile|side|nest|lap)\b/g, '$1 the center trick')
      .replace(/\{targetPoss\} side far better/g, 'the center felt far better')
      .replace(/\{targetPoss\}/g, 'your');
  }

  out = out
    .replace(/\{RankPlural\}/g, rkPluralCap)
    .replace(/\{rankPlural\}/g, rkPlural)
    .replace(/\{aRank\}/g, aRank)
    .replace(/\{rank\}/g, rkSingle)
    .replace(/\{card\}/g, cardBadge)
    .replace(/\{suitShort\}/g, suitShort)
    .replace(/\{suit\}/g, suitBadge)
    .replace(/\{StolenRoyals\}/g, capStolenRoyals)
    .replace(/\{stolenRoyals\}/g, stolenRoyals)
    .replace(/\{targetVocative\}/g, targetVocative)
    .replace(/\{targetPoss\}/g, targetPoss)
    .replace(/\{target\}/g, targetObj)
    .replace(/\{aDelta\}/g, aDelta)
    .replace(/\{ADelta\}/g, capADelta)
    .replace(/\{delta\}/g, delta);

  // Preserve sentence-start capitalization when rank/card fallbacks begin a sentence
  if (!hasRank) {
    out = out
      .replace(/(^|[.!?]\s+)cards\b/g, '$1Cards')
      .replace(/(^|[.!?]\s+)that card\b/g, '$1That card');
  }

  // Final English article, duplicate-word & possessive hygiene
  out = out
    .replace(/\bYou['’]s\b/g, 'your')
    .replace(/\byou['’]s\b/g, 'your')
    .replace(/\b(You|you) (takes|draws|wins|plays|knocks|leads)\b/g, (_m, subj: string, verb: string) =>
      `${subj} ${verb.slice(0, -1)}`,
    )
    .replace(/,\s+you([.!?—]|$)/gi, '$1')
    .replace(/\bBuried\s+buried\b/g, 'Buried')
    .replace(/\bburied\s+buried\b/gi, 'buried')
    .replace(/\ba (8|11|18|8\d)\b/g, 'an $1')
    .replace(/\bA (8|11|18|8\d)\b/g, 'An $1')
    .replace(/\ba ((?:Ace|Eight|ace|eight)\b|A[♠♥♦♣])/g, 'an $1')
    .replace(/\bA ((?:Ace|Eight|ace|eight)\b|A[♠♥♦♣])/g, 'An $1');

  return applyBanterVariantSanitizers(out, ctx);
}

function applyBanterVariantSanitizers(raw: string, ctx: BanterContext): string {
  let out = raw;
  if (
    ctx.isClassicMode &&
    (ctx.gameId === 'old_maid' ||
      ctx.trigger === 'old_maid_caught' ||
      ctx.trigger === 'oldmaid_safe_escape' ||
      ctx.trigger === 'oldmaid_pluck_suspense')
  ) {
    out = out
      .replace(/\bthe lone Queen of Spades\b/gi, 'that odd Queen')
      .replace(/\bthe Queen of Spades\b/gi, 'that odd Queen')
      .replace(/\bQueen of Spades\b/gi, 'odd Queen');
  }

  if (
    ctx.warTieBurnCount === 1 &&
    (ctx.gameId === 'classic_war' || ctx.trigger === 'war_tie_clash')
  ) {
    out = out
      .replace(/\bThree cards down\b/g, 'One burn down')
      .replace(/\bthree cards down\b/g, 'one burn down')
      .replace(/\bThree cards staked\b/g, 'One burn staked')
      .replace(/\bthree cards staked\b/g, 'one burn staked')
      .replace(/\bThree blind cards\b/g, 'One burn card')
      .replace(/\bthree blind cards\b/g, 'one burn card')
      .replace(/\bThree blind down\b/g, 'One blind down')
      .replace(/\bthree blind down\b/g, 'one blind down')
      .replace(/\bThree face-down\b/g, 'One face-down')
      .replace(/\bthree face-down\b/g, 'one face-down')
      .replace(/\bThree down\b/g, 'One down')
      .replace(/\bthree down\b/g, 'one down')
      .replace(/\blaying three down\b/g, 'laying one down')
      .replace(/\bPut three down\b/g, 'Put one down')
      .replace(/\bStack three blind\b/g, 'Stack one blind')
      .replace(/\bstack three blind\b/g, 'stack one blind')
      .replace(/\bStack three\b/g, 'Stack one')
      .replace(/\bstack three\b/g, 'stack one')
      .replace(/\bTen cards\b/g, 'Six cards')
      .replace(/\bten cards\b/g, 'six cards')
      .replace(/\bten-card pots\b/g, 'six-card pots')
      .replace(/\band ten riding\b/g, 'and six riding');
  }

  if (
    ctx.gameId === 'go_fish' &&
    ctx.isClassicMode === false &&
    ctx.trigger !== 'gofish_cap_fourth'
  ) {
    out = out
      .replace(/\bFour of a kind\b/g, 'Clean Trio')
      .replace(/\bfour of a kind\b/g, 'clean Trio')
      .replace(/\bfour-card set\b/gi, 'fresh Trio')
      .replace(/\bfull Book\b/g, 'sharp Trio')
      .replace(/\bBooks\b/g, 'Trios')
      .replace(/\bBook\b/g, 'Trio');
  }

  if (
    ctx.gameId === 'hearts' ||
    ctx.trigger === 'hearts_ate_queen' ||
    ctx.trigger === 'hearts_queen_dumped' ||
    ctx.trigger === 'hearts_queen_dumped_on_human' ||
    ctx.trigger === 'hearts_human_dumped_queen'
  ) {
    const actualPts = ctx.trickPenaltyPoints;
    if (actualPts !== undefined && Number.isFinite(actualPts) && actualPts > 13) {
      const pts = String(Math.round(actualPts));
      out = out
        .replace(/\+13\b/g, `+${pts}`)
        .replace(/\b13 points\b/gi, `${pts} points`)
        .replace(/\b13 pts\b/gi, `${pts} pts`)
        .replace(/\b13\b/g, pts)
        .replace(/\bThirteen points\b/g, `${pts} points`)
        .replace(/\bthirteen points\b/g, `${pts} points`)
        .replace(/\bThirteen\b/g, pts)
        .replace(/\bthirteen\b/g, pts);
    }
    // BUG-040 guard: never claim "on my lead" if another seat actually led the trick!
    if (ctx.trickLeadPlayerId && ctx.trickLeadPlayerId !== ctx.speakerId) {
      const accurateLead = formatHeartsAteLeadPhrase(ctx);
      out = out.replace(/\bon my (?:own )?lead\b/gi, accurateLead);
    }
  }

  return out;
}

const TRIGGER_MODE_MAP: Readonly<Record<BanterTrigger, ObservationMode>> = {
  opening_deal: 'tactical',
  thinking_heavy: 'tactical',
  self_insight: 'tactical',
  human_slow_play: 'tactical',
  slow_play_needle: 'tactical',
  gofish_ask_hit_human: 'swagger',
  gofish_robbed_by_human: 'salty',
  gofish_miss_pond: 'tactical',
  gofish_hook_called: 'swagger',
  go_fish_hook_hit: 'swagger',
  go_fish_hook_miss: 'salty',
  gofish_book_slammed: 'swagger',
  gofish_cap_fourth: 'swagger',
  gofish_human_miss_go_fish: 'swagger',
  gofish_human_wish: 'salty',
  gofish_caught_on_line: 'swagger',
  gofish_refill_announce: 'tactical',
  gofish_human_meld: 'salty',
  gin_discard_taunt: 'tactical',
  gin_snatch_upcard: 'swagger',
  gin_knock_or_gin: 'swagger',
  gin_knock: 'swagger',
  gin_undercut_shock: 'salty',
  gin_human_pickup: 'tactical',
  gin_human_knock_or_gin: 'salty',
  gin_undercut: 'swagger',
  hearts_pass_exchange: 'tactical',
  hearts_queen_dumped_on_human: 'swagger',
  hearts_queen_dumped: 'swagger',
  hearts_ate_queen: 'salty',
  hearts_moon_threat: 'swagger',
  hearts_moon_watch: 'salty',
  hearts_moon_shot: 'salty',
  hearts_broken: 'tactical',
  hearts_heavy_dump: 'salty',
  hearts_jack_diamonds: 'swagger',
  hearts_human_dumped_queen: 'salty',
  c8_wild_suit_shift: 'swagger',
  c8_draw_two_attack: 'swagger',
  c8_one_card_warning: 'swagger',
  crazy_eights_one_card: 'swagger',
  crazy_human_wild_eight: 'tactical',
  crazy_human_draw_two: 'salty',
  crazy_human_one_card: 'salty',
  oldmaid_pluck_suspense: 'tactical',
  oldmaid_pair_relief: 'swagger',
  oldmaid_safe_escape: 'swagger',
  oldmaid_human_paired: 'tactical',
  old_maid_caught: 'salty',
  war_tie_clash: 'tactical',
  war_pot_swept: 'swagger',
  war_clash: 'tactical',
  war_upset: 'salty',
  war_stolen_royal: 'salty',
  war_stolen_royal_won: 'celebrate',
  poker_slow_roll: 'salty',
  poker_bluff_reveal: 'swagger',
  poker_all_in_sweat: 'tactical',
  poker_cooler_clash: 'salty',
  poker_hero_call: 'swagger',
  blackjack_dealer_bust: 'swagger',
  blackjack_natural_21: 'swagger',
  blackjack_bold_double: 'swagger',
  blackjack_split_action: 'tactical',
  blackjack_table_bust: 'salty',
  grudge_payback: 'swagger',
  winning_gloating: 'swagger',
  losing_grumble: 'salty',
  hand_win_celebration: 'swagger',
  hand_loss_groan: 'salty',
  match_win: 'swagger',
  match_bust: 'salty',
  human_react_nice_play: 'swagger',
  human_react_no_way: 'swagger',
  human_react_go_fish: 'tactical',
  human_react_bluff_check: 'tactical',
  human_react_good_game: 'swagger',
  human_quick_react_nice_play: 'swagger',
  human_quick_react_no_way: 'swagger',
  human_quick_react_go_fish: 'tactical',
  human_quick_react_bluff_check: 'tactical',
  human_quick_react_good_game: 'swagger',
};

function toneForMode(mode: ObservationMode): BanterSpeechLine['tone'] {
  if (mode === 'celebrate') return 'celebration';
  return mode === 'salty' ? 'warning' : mode === 'swagger' ? 'positive' : 'neutral';
}

function buildSituationObservation(ctx: BanterContext): {
  mode: ObservationMode;
  core: string;
} {
  const rkPlural = ctx.rank ? getRankPluralLabel(ctx.rank) : 'cards';
  const rkTarget = ctx.rank ? getRankPluralLabel(ctx.rank) : 'that rank';
  const rkSingle = ctx.rank ? getRankLabel(ctx.rank) : 'that card';
  const cardBadge =
    ctx.rank && ctx.suit
      ? `${getRankShortLabel(ctx.rank)}${getSuitSymbol(ctx.suit)}`
      : ctx.suit
        ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}`
        : rkSingle;
  const suitBadge = ctx.suit ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}` : 'new territory';
  const isTableTarget = isTableTargetName(ctx.targetName, ctx.targetMascot);
  const targetPoss = formatTargetPossessive(ctx.targetName, ctx.targetMascot);
  const mode = TRIGGER_MODE_MAP[ctx.trigger] ?? 'tactical';

  switch (ctx.trigger) {
    case 'gofish_ask_hit_human':
      return {
        mode,
        core:
          (ctx.grudgeCount ?? 0) >= 2
            ? `hand over those ${rkPlural} again—you keep feeding my favorite stack`
            : `hand over those ${rkPlural}, I knew you were sitting on at least one`,
      };
    case 'gofish_robbed_by_human':
      return {
        mode,
        core:
          (ctx.grudgeCount ?? 0) >= 2
            ? `that’s ${ctx.grudgeCount} times you’ve raided my ${rkPlural}`
            : `you waited till I tipped my ${rkPlural} just to scoop ’em clean`,
      };
    case 'gofish_miss_pond':
      return {
        mode,
        core: `no ${rkPlural} across the felt, so let’s see what the pond owes me`,
      };
    case 'gofish_hook_called':
      return {
        mode,
        core: `Hook’s down on ${rkTarget}—double stakes, zero blinking`,
      };
    case 'gofish_book_slammed':
      return {
        mode,
        core: `full set of ${rkPlural} slammed straight onto the wood`,
      };
    case 'gofish_cap_fourth':
      return {
        mode,
        core: `capped the fourth ${rkSingle} straight onto that open Trio`,
      };
    case 'gofish_human_miss_go_fish':
      return {
        mode,
        core: `no ${rkPlural} over here—Go Fish and see what turns up`,
      };
    case 'gofish_human_wish':
      return {
        mode,
        core: `you pulled ${rkPlural} straight off the pond on your own wish`,
      };
    case 'gofish_refill_announce':
      return {
        mode,
        core: `hand ran dry, grabbing a fresh set from the middle pond`,
      };
    case 'gofish_human_meld':
      return {
        mode,
        core: `solid set of ${rkPlural} on your side—kept the pace lively`,
      };
    case 'gin_snatch_upcard':
      return {
        mode,
        core: `leaving ${cardBadge} face-up on the discard tray was pure charity`,
      };
    case 'gin_discard_taunt':
      return {
        mode,
        core:
          (ctx.stockCount ?? 20) <= 10
            ? `tossing ${cardBadge} while the stock runs thin—don’t expect anything warmer`
            : `dropping ${cardBadge} onto the tray, and no, it won’t help your runs`,
      };
    case 'gin_knock_or_gin':
      return {
        mode,
        core:
          ctx.isGin === true
            ? `clean Gin sweep—not a single scrap of deadwood left standing`
            : `rapping the wood right here before you finish patching that last meld`,
      };
    case 'gin_undercut_shock':
      return {
        mode,
        core: `undercut on my own knock—you were hiding a razor-thin hand`,
      };
    case 'gin_human_pickup':
      return {
        mode,
        core: `you grabbed ${cardBadge} off my toss—shutting that suit down now`,
      };
    case 'gin_human_knock_or_gin':
      return {
        mode,
        core: `beat me to the knock—let’s lay ’em flat and check the deadwood`,
      };
    case 'gin_undercut':
      return {
        mode,
        core: `undercut right under your knock—walked straight into a tight hand`,
      };
    case 'hearts_pass_exchange':
      return {
        mode,
        core: `three little keepsakes sliding across the felt—do treat them gently`,
      };
    case 'hearts_queen_dumped_on_human':
    case 'hearts_queen_dumped': {
      const qPts = formatHeartsTrickPenaltyPts(ctx);
      return {
        mode,
        core: isTableTarget
          ? `the Queen of Spades (+${qPts}) found a very cozy home on the center trick`
          : `the Queen of Spades (+${qPts}) found a very cozy home on ${targetPoss} trick`,
      };
    }
    case 'hearts_ate_queen': {
      const qPts = formatHeartsTrickPenaltyPts(ctx);
      const leadPhrase = formatHeartsAteLeadPhrase(ctx);
      return {
        mode,
        core: `stuck eating ${qPts} points ${leadPhrase}—somebody set that void up wickedly`,
      };
    }
    case 'hearts_heavy_dump': {
      const hPts = formatHeartsTrickPenaltyPts(ctx);
      return {
        mode,
        core: isTableTarget
          ? `that trick just piled +${hPts} Hearts onto the felt`
          : `piled +${hPts} Hearts right onto ${targetPoss} stack`,
      };
    }
    case 'hearts_moon_threat':
      return {
        mode,
        core: `every penalty card is landing in one stack—smells awfully like a Moon run`,
      };
    case 'hearts_broken':
      return {
        mode,
        core: `first Heart hit the table—gloves are off for the rest of the deal`,
      };
    case 'hearts_jack_diamonds':
      return {
        mode,
        core: `snagged the Jack of Diamonds (-10) right off the trick`,
      };
    case 'hearts_human_dumped_queen': {
      const qPts = formatHeartsTrickPenaltyPts(ctx);
      return {
        mode,
        core: `dropping ${qPts} points with the Queen of Spades straight into my lap`,
      };
    }
    case 'c8_wild_suit_shift':
      return {
        mode,
        core: `Eight on the pile—we’re steering straight into ${suitBadge}`,
      };
    case 'c8_draw_two_attack':
      return {
        mode,
        core: `Draw +${ctx.pointsDelta ?? 2} sliding your way—hope you saved a Two to deflect`,
      };
    case 'c8_one_card_warning':
      return {
        mode,
        core: `down to my very last card—better check your hand for a stopper`,
      };
    case 'crazy_human_wild_eight':
      return {
        mode,
        core: `flipping the suit to ${suitBadge} with a Wild Eight—bold pivot`,
      };
    case 'crazy_human_draw_two':
      return {
        mode,
        core: `sending +${ctx.pointsDelta ?? 2} extra cards into my hand—message received`,
      };
    case 'crazy_human_one_card':
      return {
        mode,
        core: `down to one card on your side—table better find an answer fast`,
      };
    case 'oldmaid_pluck_suspense':
      return {
        mode,
        core:
          (ctx.handCount ?? 4) <= 2
            ? `fifty-fifty sweat with the Queen lurking—let’s test my luck`
            : `reaching into ${isTableTarget ? 'your' : targetPoss} fan to see who blinks first`,
      };
    case 'oldmaid_pair_relief':
      return {
        mode,
        core: `matched ${rkPlural} straight off the pluck—one pair closer to safety`,
      };
    case 'oldmaid_safe_escape':
      return {
        mode,
        core: `slipped clean past the Old Maid without a scratch`,
      };
    case 'oldmaid_human_paired':
      return {
        mode,
        core: `another clean pair off your fan—board’s getting mighty tight`,
      };
    case 'war_tie_clash':
      return {
        mode,
        core:
          ctx.warTieBurnCount === 1
            ? `deadlock on ${rkTarget}—one burn down and six riding on the flip`
            : `deadlock on ${rkTarget}—three cards down and ten riding on the flip`,
      };
    case 'war_pot_swept': {
      const potSize = ctx.pointsDelta ?? 10;
      return {
        mode,
        core: `sweeping ${indefiniteArticleForNumber(potSize)} ${potSize}-card War pot straight to my side`,
      };
    }
    case 'war_clash':
      return {
        mode,
        core: `card against card across the wood—let’s see whose rank stands tall`,
      };
    case 'war_upset':
      return {
        mode,
        core: `topped my heavy flip on the clash—rough break on that pile`,
      };
    case 'grudge_payback':
      return {
        mode,
        core: `returning the favor from earlier—debts don’t sit unpaid at this table`,
      };
    case 'winning_gloating':
      return {
        mode,
        core: `sitting pretty out front while the rest of the table chases outs`,
      };
    case 'losing_grumble':
      return {
        mode,
        core: `cards have been uphill for a few rounds, though the turn is due`,
      };
    case 'hand_win_celebration':
      return {
        mode,
        core: `closing out this hand on top—ready to run the next deal`,
      };
    case 'hand_loss_groan':
      return {
        mode,
        core: `you took that hand clean—shuffle ’em up for the comeback`,
      };
    case 'match_win':
      return {
        mode,
        core: `closing out the entire match on top—crown’s staying right here`,
      };
    case 'match_bust':
      return {
        mode,
        core: `that match swung away at the final wire—shuffle fresh for a rematch`,
      };
    case 'go_fish_hook_hit':
      return ctx.hookCallerIsHuman
        ? {
            mode: 'salty',
            core: `your Hook wager nailed my ${rkTarget} for double points—stings worse than a cold pond`,
          }
        : {
            mode,
            core: `Hook wager landed square on ${rkTarget} for double points`,
          };
    case 'go_fish_hook_miss':
      return ctx.hookCallerIsHuman
        ? {
            mode: 'swagger',
            core: `your Hook whiffed on ${rkTarget}—plus twenty counter-bonus straight to my column`,
          }
        : {
            mode,
            core: `Hook whiffed on ${rkTarget}—tough double-stakes swing`,
          };
    case 'gofish_caught_on_line':
      return {
        mode,
        core: `pulled ${rkPlural} straight off the pond on the exact ask`,
      };
    case 'gin_knock':
      return {
        mode,
        core: `rapping the wood clean before anyone patches their last meld`,
      };
    case 'hearts_moon_watch':
      return {
        mode,
        core: `one seat is sweeping every point card mid-hand—break that Moon run now`,
      };
    case 'hearts_moon_shot':
      return {
        mode,
        core: `all twenty-six Hearts swept clean—every other seat eats a full Moon`,
      };
    case 'crazy_eights_one_card':
      return {
        mode,
        core: `down to the very last card—better check for a stopper fast`,
      };
    case 'old_maid_caught':
      return {
        mode,
        core: ctx.isClassicMode
          ? `caught holding that odd Queen at the endgame wire`
          : `caught holding the lone Queen of Spades at the endgame wire`,
      };
    case 'war_stolen_royal':
      return {
        mode,
        core: `buried ${formatStolenRoyals(ctx.stolenRoyalsLabel)} uncovered right inside the War spoils`,
      };
    case 'war_stolen_royal_won':
      return {
        mode,
        core: `swept buried ${formatStolenRoyals(ctx.stolenRoyalsLabel)} straight off the War pile into my deck`,
      };
    case 'poker_slow_roll':
      return {
        mode,
        core: `holding the nuts five extra beats before flipping—bold slow roll`,
      };
    case 'poker_bluff_reveal':
      return {
        mode,
        core: `flashing stone-cold air after sweeping the entire pot`,
      };
    case 'poker_all_in_sweat':
      return {
        mode,
        core: `every chip shoved across the line—whole match rides on the river`,
      };
    case 'poker_cooler_clash':
      return {
        mode,
        core: `two monster hands colliding on the river—brutal cooler at this table`,
      };
    case 'poker_hero_call':
      return {
        mode,
        core: `called down light and caught the river air red-handed`,
      };
    case 'blackjack_dealer_bust':
      return {
        mode,
        core: `dealer busted straight past twenty-one—sweep the clay cleanly`,
      };
    case 'blackjack_natural_21':
      return {
        mode,
        core: `Ace and paint right off the deal—instant Natural 21`,
      };
    case 'blackjack_bold_double':
      return {
        mode,
        core: `doubled the stack on one draw card—pure nerve at the shoe`,
      };
    case 'blackjack_split_action':
      return {
        mode,
        core: `split the pair into two live hands—double the action now`,
      };
    case 'blackjack_table_bust':
      return {
        mode,
        core: `pushed one card past twenty-one—house took that round`,
      };
    case 'human_react_nice_play':
    case 'human_quick_react_nice_play':
      return {
        mode,
        core: `appreciate the nod—good cards deserve a little applause`,
      };
    case 'human_react_no_way':
    case 'human_quick_react_no_way':
      return {
        mode,
        core: `believe your eyes—that card really just landed right on cue`,
      };
    case 'human_react_go_fish':
    case 'human_quick_react_go_fish':
      return {
        mode,
        core: `off to the pond I go—let’s see what turns up next`,
      };
    case 'human_react_bluff_check':
    case 'human_quick_react_bluff_check':
      return {
        mode,
        core: `calling a bluff? Step up and test what’s behind this fan`,
      };
    case 'human_react_good_game':
    case 'human_quick_react_good_game':
      return {
        mode,
        core: `great match all around—always fun sharing this table with you`,
      };
    case 'opening_deal':
    default:
      return {
        mode: 'tactical',
        core: `fresh hand on the felt—let’s see who reads the room sharpest`,
      };
  }
}

const EARLY_RETURN_TRIGGERS: ReadonlySet<BanterTrigger> = new Set<BanterTrigger>([
  'thinking_heavy',
  'self_insight',
  'human_slow_play',
  'slow_play_needle',
]);

const AIR_POCKET_PREFERRED_TRIGGERS: ReadonlySet<BanterTrigger> = new Set<BanterTrigger>([
  'opening_deal',
  'human_slow_play',
  'slow_play_needle',
  'war_tie_clash',
  'war_pot_swept',
  'war_stolen_royal',
  'war_stolen_royal_won',
  'gin_knock_or_gin',
  'gin_knock',
  'gin_undercut_shock',
  'gin_undercut',
  'hearts_queen_dumped',
  'hearts_ate_queen',
  'hearts_moon_watch',
  'hearts_moon_shot',
  'hearts_moon_threat',
  'hearts_broken',
  'hearts_heavy_dump',
  'hearts_jack_diamonds',
  'gofish_book_slammed',
  'gofish_cap_fourth',
  'go_fish_hook_hit',
  'c8_wild_suit_shift',
  'c8_draw_two_attack',
  'c8_one_card_warning',
  'crazy_eights_one_card',
  'old_maid_caught',
  'oldmaid_safe_escape',
  'oldmaid_pair_relief',
  'hand_win_celebration',
  'hand_loss_groan',
  'match_win',
  'match_bust',
  'poker_slow_roll',
  'poker_bluff_reveal',
  'poker_all_in_sweat',
  'poker_cooler_clash',
  'poker_hero_call',
  'blackjack_dealer_bust',
  'blackjack_natural_21',
  'blackjack_bold_double',
  'blackjack_split_action',
  'blackjack_table_bust',
  'gofish_caught_on_line',
]);

const TARGET_DIRECTED_TRIGGERS: ReadonlySet<BanterTrigger> = new Set<BanterTrigger>([
  'gofish_ask_hit_human',
  'gofish_robbed_by_human',
  'gofish_human_miss_go_fish',
  'gofish_human_wish',
  'gofish_human_meld',
  'gin_human_pickup',
  'gin_human_knock_or_gin',
  'hearts_queen_dumped_on_human',
  'hearts_queen_dumped',
  'hearts_human_dumped_queen',
  'c8_draw_two_attack',
  'crazy_human_wild_eight',
  'crazy_human_draw_two',
  'crazy_human_one_card',
  'oldmaid_pluck_suspense',
  'oldmaid_human_paired',
  'grudge_payback',
  'hand_win_celebration',
  'hand_loss_groan',
  'match_win',
  'match_bust',
  'human_react_nice_play',
  'human_react_no_way',
  'human_react_go_fish',
  'human_react_bluff_check',
  'human_react_good_game',
  'human_quick_react_nice_play',
  'human_quick_react_no_way',
  'human_quick_react_go_fish',
  'human_quick_react_bluff_check',
  'human_quick_react_good_game',
]);

const COMPOSED_MAX_COMBO_CHARS = 108;

const SALT_FREQ = 0x9e3779b9;
const SALT_THINK_GATE = 0x243f6a88;
const SALT_THINK_PICK = 0x85a308d3;
const SALT_SLOW_PICK = 0x13198a2e;
const SALT_INSIGHT_GATE = 0x03707344;
const SALT_INSIGHT_PICK = 0xa4093822;
const SALT_CROSSTALK_GATE = 0x299f31d0;
const SALT_PARTNER_PICK = 0x082efa98;
const SALT_SCRIPT_PICK = 0xec4e6c89;
const SALT_BESPOKE_GATE = 0x452821e6;
const SALT_BESPOKE_PICK = 0x38d01377;
const SALT_COMPOSE_BASE = 0xbe5466cf;

function composeClauses(
  opener: string,
  core: string,
  closer: string,
  cadenceStyle: number,
): string {
  const sepAfterOpener = opener.endsWith('—') ? '' : ' ';
  const mid =
    /[!?]$/.test(opener)
      ? `${core.charAt(0).toUpperCase()}${core.slice(1)}`
      : core;
  const coreLead = `${core.charAt(0).toUpperCase()}${core.slice(1)}`;
  // Keep spoken table lines punchy & readable at a single glance (1–2 crisp clauses max!)
  if (cadenceStyle === 0) {
    return `${opener}${sepAfterOpener}${mid}.`;
  }
  if (cadenceStyle === 1) {
    return `${coreLead}—${closer}`;
  }
  return opener.length + mid.length + closer.length <= COMPOSED_MAX_COMBO_CHARS
    ? `${opener}${sepAfterOpener}${mid}—${closer}`
    : `${opener}${sepAfterOpener}${mid}!`;
}

/**
 * Counts the exact guaranteed distinct reachable character-voiced lines across all 10 animals
 * under a single canonical card context (excluding dynamic rank/suit/name permutations, which
 * multiply this past 100,000+).
 */
export function countDistinctBanterCatalogSize(): number {
  const reachableTriggers = (Object.keys(TRIGGER_MODE_MAP) as BanterTrigger[]).filter(
    (tr) => !EARLY_RETURN_TRIGGERS.has(tr) && resolveAliasTrigger(tr) === tr,
  );
  const canonicalCores = reachableTriggers.map((trigger) =>
    buildSituationObservation({
      gameId: 'go_fish',
      trigger,
      speakerId: 'cpu-1',
      speakerMascot: 'mochi',
      targetName: 'You',
      rank: 13,
      suit: 'spades',
      pointsDelta: 10,
      handCount: 4,
      stockCount: 15,
    }),
  );

  let total = 0;
  for (const mascotId of Object.keys(CHARACTER_VOICES) as MascotId[]) {
    const v = CHARACTER_VOICES[mascotId];
    total += v.thinkingHeavy.length;
    total += v.slowPlayNeedles.length;
    for (const gLines of Object.values(v.selfInsights)) {
      total += gLines.length;
    }
    for (const sLines of Object.values(v.situations)) {
      if (sLines) total += sLines.length;
    }

    // Exact reachable compositional lines produced by composeClauses across all 48 triggers
    for (const obs of canonicalCores) {
      const openers =
        obs.mode === 'swagger' || obs.mode === 'celebrate'
          ? v.swaggerOpeners
          : obs.mode === 'salty'
            ? v.saltyOpeners
            : v.tacticalOpeners;
      const closers =
        obs.mode === 'swagger' || obs.mode === 'celebrate'
          ? v.swaggerClosers
          : obs.mode === 'salty'
            ? v.saltyClosers
            : v.tacticalClosers;

      // Style 0 (1 per opener) + Style 1 (1 per closer)
      total += openers.length + closers.length;
      // Style 2: exact count of combined (opener, closer) pairs + capped fallback openers
      for (const opener of openers) {
        let hadFallback = false;
        for (const closer of closers) {
          if (opener.length + obs.core.length + closer.length <= COMPOSED_MAX_COMBO_CHARS) {
            total += 1;
          } else {
            hadFallback = true;
          }
        }
        if (hadFallback) {
          total += 1;
        }
      }
    }
  }
  total += CROSS_TABLE_EXCHANGES.length * 2;
  return total;
}

interface MobileGameKeyedPool {
  general: readonly string[];
  byGame?: Readonly<Partial<Record<GameId, readonly string[]>>>;
}

interface MobileVoiceBank {
  thinkingHeavy: readonly string[];
  thinkingHeavyByGame?: Readonly<Partial<Record<GameId, readonly string[]>>>;
  slowPlayNeedles: readonly string[];
  selfInsights: MobileGameKeyedPool;
  fallbacks: Readonly<Record<'swagger' | 'salty' | 'tactical', readonly string[]>>;
  situations: Readonly<Partial<Record<BanterTrigger, readonly string[]>>>;
}

const SALT_MOBILE_PICK = 0x517cc1b7;
const SALT_MOBILE_FALLBACK = 0x94d049bb;
const SECOND_PERSON_CLAUSE_RE = /\b(you|your|yours|you['’]re|you['’]ve|you['’]ll|you['’]d)\b/i;

function resolveAliasTrigger(trigger: BanterTrigger | string): BanterTrigger {
  switch (trigger) {
    case 'hearts_queen_dumped':
      return 'hearts_queen_dumped_on_human';
    case 'gin_knock':
      return 'gin_knock_or_gin';
    case 'crazy_eights_one_card':
      return 'c8_one_card_warning';
    case 'slow_play_needle':
      return 'human_slow_play';
    case 'human_quick_react_nice_play':
      return 'human_react_nice_play';
    case 'human_quick_react_no_way':
      return 'human_react_no_way';
    case 'human_quick_react_go_fish':
      return 'human_react_go_fish';
    case 'human_quick_react_bluff_check':
      return 'human_react_bluff_check';
    case 'human_quick_react_good_game':
      return 'human_react_good_game';
    default:
      if (trigger.startsWith('human_quick_react_')) {
        return 'human_react_nice_play';
      }
      return trigger as BanterTrigger;
  }
}

const DANGLING_CLAUSE_END_RE = /\b(a|an|the|on|to|in|at|of|for|with|from|into|onto|by|about|as)\s*[.!?]$/i;

function cleanMobileGrammar(raw: string): string {
  return raw
    .replace(/([!?])(?:\.\.\.|…|\.{2,})+/g, '$1')
    .replace(/\s*(?:\.\.\.|…|\.{2,})+\s*$/g, '.')
    .replace(/\s*(?:\.\.\.|…|\.{2,})+\s*/g, '—')
    .replace(/—['’]s\b/g, '’s')
    .replace(/\bYou['’]s\b/g, 'your')
    .replace(/\byou['’]s\b/g, 'your')
    .replace(/\b(You|you) (takes|draws|wins|plays|knocks|leads)\b/g, (_m, subj: string, verb: string) =>
      `${subj} ${verb.slice(0, -1)}`,
    )
    .replace(/,\s+you([.!?—]|$)/gi, '$1')
    .replace(/\bBuried\s+buried\b/g, 'Buried')
    .replace(/\bburied\s+buried\b/gi, 'buried')
    .replace(/\ba (8|11|18|8\d)\b/g, 'an $1')
    .replace(/\bA (8|11|18|8\d)\b/g, 'An $1')
    .replace(/\ba ((?:Ace|Eight|ace|eight)\b|A[♠♥♦♣])/g, 'an $1')
    .replace(/\bA ((?:Ace|Eight|ace|eight)\b|A[♠♥♦♣])/g, 'An $1')
    .replace(/\b(to|on|onto|for|from|hits|into)\s+your([.,!?—]|$)/gi, '$1 you$2')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractCleanMobileClause(raw: string): string | null {
  const clean = cleanMobileGrammar(raw);
  if (!clean) return null;
  if (clean.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS) {
    return clean;
  }
  // 1. Prefer a complete standalone sentence that fits cleanly without ellipsis
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 12 &&
        s.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS &&
        !DANGLING_CLAUSE_END_RE.test(s),
    );
  if (sentences.length > 0) {
    return sentences[0];
  }
  // 2. Otherwise try the leading clause before an em-dash if substantial & grammatically complete
  const dashIdx = clean.indexOf('—');
  if (dashIdx >= 16) {
    const lead = clean.slice(0, dashIdx).replace(/[,;:\s—-]+$/g, '').trim();
    const wordCount = lead ? lead.split(/\s+/).length : 0;
    if (lead.length >= 16 && wordCount >= 3) {
      const terminated = /[.!?]$/.test(lead) ? lead : `${lead}.`;
      if (
        terminated.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS &&
        !DANGLING_CLAUSE_END_RE.test(terminated)
      ) {
        return terminated;
      }
    }
  }
  return null;
}

const MOBILE_ACTIVE_VOICES: Readonly<Record<MascotId, MobileVoiceBank>> = {
  // 1. Hank — Missouri Mule (Immovable)
  mochi: {
    thinkingHeavy: [
      'Hold on—squaring these cards up first.',
      'Ain’t moving till I check this twice.',
      'Easy now. Don’t rush a mule on wood.',
      'Give me a beat to chew on this play.',
      'Hooves planted—weighing the safest line.',
      'Hold steady. Measuring every ounce here.',
    ],
    slowPlayNeedles: [
      'Take your time. I’ve stood still hours.',
      'Waiting for hay season over there?',
      'Staring won’t make that hand prettier.',
      'Your move. Even a mule moves faster.',
      'Fence posts move quicker than this.',
      'Daylight’s burning—slide a card out.',
    ],
    selfInsights: {
      general: [
        'Plant your feet and hold the line.',
        'Stubborn beats flashy over a long haul.',
        'Never chase loud noise at this table.',
        'Heavy wood wins when nerves wear thin.',
        'One steady step beats three wild leaps.',
        'Mule math is plain: wait, then stamp.',
      ],
      byGame: {
        go_fish: [
          'Lock a rank and refuse to budge.',
          'Dig straight through the pond, no panic.',
        ],
        classic_war: [
          'Heavy iron wins the long War haul.',
          'Plant your boots and ride the tie out.',
        ],
        crazy_eights: [
          'Save a Wild Eight for the tightest gate.',
          'Hold a stopper before the suit flips.',
        ],
        old_maid: [
          'Dead center of the fan—no edge bait.',
          'Lock a pair and never blink first.',
        ],
        gin_rummy: [
          'Ten deadwood? I knock straight away.',
          'No waiting on miracles—rap the wood.',
        ],
        hearts: [
          'Keep the slate clean—dodge red cards.',
          'Void a side suit before the Queen drops.',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Stamped solid. Ain’t budging an inch.',
        'Feet planted—put that on my side.',
        'Clean and stubborn. Mule work done.',
        'Iron finish right across the table.',
        'Solid haul—put that one on the board.',
        'Square, sturdy, and staying put.',
      ],
      salty: [
        'Hmph. Ears pinned back now—deal on.',
        'Moved me an inch, not a whole mile.',
        'Rough break on the felt. Still standing.',
        'Took a hard knock—heels stay dug.',
        'Hard kick that round. Watch the next.',
        'Stiff wind, same stubborn mule here.',
      ],
      tactical: [
        'Holding my ground on this wood.',
        'Steady hoof on the felt—stay sharp.',
        'No freebies coming from this chair.',
        'Square stance—making ’em earn every inch.',
        'Gate’s shut tight this whole turn.',
        'Keeping my powder dry on the rail.',
      ],
    },
    situations: {
      opening_deal: [
        'Deal ’em. I got nowhere else to be.',
        'Still not budging. Just saving us time.',
        'Don’t get fancy. Just pass the cards.',
        'Fresh deck, steady seat—keep the crumbs off my side.',
        'I’ve outlasted worse hands than this.',
        'Cut the cards and quit stalling.',
      ],
      gofish_ask_hit_human: [
        'Slide those {rankPlural} across the wood.',
        'Quit stalling—hand over the {rankPlural}.',
        'Knew {rankPlural} were parked over there.',
        'Hoof’s out—pay up on {rankPlural} now.',
        'Fork over {rankPlural} and keep moving.',
        'Called {rankPlural} straight down the rail.',
      ],
      gofish_robbed_by_human: [
        'Hands off my {rankPlural}! Back next turn.',
        'Hmph—take the {rankPlural} for now.',
        'Raided my {rankPlural}? Watch next turn.',
        'Enjoy those {rankPlural}—tab’s running.',
        'Pried {rankPlural} loose? Won’t repeat.',
        'Cost me {rankPlural}. Watch payback hit.',
      ],
      gofish_miss_pond: [
        'Dry pond. Still ain’t budging off spot.',
        'No {rankPlural}? I’ll dig one out myself.',
        'Empty ask—back to hauling off the pond.',
        'Pond owes Hank a sturdy pull right now.',
        'Miss on {rankPlural}. Mule keeps digging.',
        'Cold water—still standing square here.',
      ],
      gofish_hook_called: [
        'Hook down on {rankPlural}. Pay double.',
        'Double stakes on {rankPlural}—don’t blink.',
        'Heavy Hook on {rankPlural}—double iron!',
        'Calling Hook on {rankPlural}—no bluff.',
        'Doubling the wood on {rankPlural} now.',
        'Iron Hook set on {rankPlural}—answer up.',
      ],
      go_fish_hook_hit: [
        'Hook landed on {rankPlural}! Double up!',
        'Nailed the Hook—mule work pays double!',
        'Stamped that Hook clean on {rankPlural}!',
        'Double tally earned—Hook held solid!',
        'Called {rankPlural} heavy and cashed in!',
        'Hook landed square—pay Hank double!',
      ],
      go_fish_hook_miss: [
        'Dry Hook on {rankPlural}. Still standing.',
        'Whiffed the Hook—ain’t folding yet.',
        'Hook bounced off {rankPlural}. Hmph.',
        'Paid double tax—heels stay planted.',
        'Missed the Hook—still hauling strong.',
        'Rough Hook swing. Next one hits iron.',
      ],
      gofish_book_slammed: [
        '{RankPlural} stamped solid like an anvil.',
        'Full set of {rankPlural}—try budging it.',
        'Locked {rankPlural} straight onto the wood.',
        'Heavy {rankPlural} stacked clean by Hank.',
        'Set of {rankPlural} bolted to the wood.',
        'Another sturdy {rankPlural} haul banked.',
      ],
      gofish_cap_fourth: [
        'Stamped the fourth {rank} onto that Trio!',
        'Capped {rankPlural} solid—iron four-pack!',
        'Hoof down! Fourth {rank} seals the set!',
        'Bolted the last {rank} straight on top!',
        'Fourth {rank} locks that Trio for good!',
        'Mule-capped {rankPlural}—extra points in!',
      ],
      gofish_human_miss_go_fish: [
        'Nope. Go Fish—pond’s right there.',
        'Ain’t got ’em. Go Fish, pal.',
        'Dry cupboard here—hit the pond now.',
        'Zero {rankPlural} in hoof. Go Fish.',
        'Dry over here—go draw off the middle.',
        'Barking up the wrong post. Go Fish.',
      ],
      gofish_human_wish: [
        'Fished your wish? Hmph—stubborn luck.',
        'Pulled your own match? Won’t repeat.',
        'Off the top pond?! That’s mule luck.',
        'Right off the wish pile—noted, pal.',
        'Lucky pond snag. Still ain’t budging.',
        'Fished the exact rank? Hard to swallow.',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} right off the pond—solid!',
        'Fished {rankPlural} straight off the top!',
        'Pond delivered my wish—pure mule grit!',
        'Snagged {aRank} on the line—turn stays!',
        'Drew the exact wish straight off pond!',
        'Line stayed tight—fished {rankPlural}!',
      ],
      gofish_refill_announce: [
        'Empty hand—reloading from the pond.',
        'Fresh haul coming straight off the pile.',
        'Hand ran dry—scooping fresh cards.',
        'Back to the pond for a new armful.',
        'Reloading square—ain’t done hauling.',
        'Pulling a fresh batch off the center.',
      ],
      gofish_human_meld: [
        'Solid set laid down. Ain’t rattled.',
        'Nice stack. Don’t get too proud yet.',
        'Sturdy meld there—still got plenty left.',
        'Good set of {rankPlural}. Keep hauling.',
        'Points on the wood—race ain’t over.',
        'Fair stack. Watch my next slam.',
      ],
      gin_discard_taunt: [
        'Tossing {card} cold—won’t help runs.',
        'Dropping {card} onto the tray. Dry wood.',
        '{card} hits the tray—nothing free here.',
        'Cold toss: {card} out, door shut.',
        'Leaving {card} flat—chew on that.',
        'Out goes {card}. Slim pickings ahead.',
      ],
      gin_snatch_upcard: [
        'Snatched {card} clean. Appreciate that.',
        '{card} right into my hand—mine.',
        'Scooped {card} off the tray—fits square.',
        'Much obliged for {card}—locks right in.',
        '{card} locks down a solid meld.',
        'Grabbed {card} before it cooled down.',
      ],
      gin_knock_or_gin: [
        'Hoof on wood! Knocking right here.',
        'Lay ’em flat—count the deadwood now.',
        'Rapping the wood! Ain’t waiting longer.',
        'Knock’s down! Show the cards square.',
        'Solid melds—tapping wood to settle up.',
        'Done tinkering. Knocking straight away!',
      ],
      gin_undercut_shock: [
        'Undercut?! Walked right into a post!',
        'Knocked too fast and paid. Fair hit.',
        'Undercut on my own knock?! Stiff blow.',
        'Deadwood trap sprung right under hoof!',
        'Hmph—caught low on a tight undercut!',
        'Walked into that undercut square-on.',
      ],
      gin_human_pickup: [
        'Grabbed my toss? Cupboard’s shut now.',
        'Noted—don’t expect another gift.',
        'Snatched {card}? Locking that suit down.',
        'Took {card} off wood—switching lanes.',
        'Free gifts end right here, pal.',
        'Saw that pickup. Dry discards ahead.',
      ],
      gin_human_knock_or_gin: [
        'Beat me to the knock? Show the math.',
        'Lay ’em down—watch for an undercut.',
        'Quick knock! Let’s tally deadwood now.',
        'Rapped first—hope those melds hold up.',
        'Fair knock—checking every layoff here.',
        'Cards flat! Let’s see who stayed lower.',
      ],
      gin_undercut: [
        'Undercut!! Never knock on a mule!',
        'Boom—undercut! Deadwood stayed lower!',
        'Walked right into that undercut trap!',
        'Lower deadwood—undercut bonus is mine!',
        'Knocked too loose! Mule takes the pot!',
        'Undercut stamped solid on the wood!',
      ],
      hearts_pass_exchange: [
        'Three heavy cards sliding over now.',
        'Passing three across—keep your guard up.',
        'Three ugly bricks heading your way.',
        'Unloaded three rough ones—good luck.',
        'Three cards sliding across the felt.',
        'Passed three clean. Ready to haul.',
      ],
      hearts_queen_dumped_on_human: [
        'Queen of Spades on {targetPoss} porch!',
        'Thirteen points parked on {targetPoss} pile.',
        'Slid the Queen straight to {targetPoss} lap.',
        'Heavy black Queen lands on {targetPoss} tab.',
        'Unload thirteen right on {targetPoss} side.',
        'Special black Queen for {targetPoss} stack.',
      ],
      hearts_ate_queen: [
        'Ate the Queen. Still standing tall.',
        'Thirteen to the ribs—payback’s coming.',
        'Swallowed the black Queen. Hmph.',
        'Heavy thirteen on Hank—heels stay dug.',
        'Tough void trap. Won’t fold on thirteen.',
        'Queen landed here—chalking a grudge.',
      ],
      hearts_moon_threat: [
        'Hold up—somebody’s hoarding Hearts!',
        'Watch that stack—stop the Moon run!',
        'Too many red cards piling one way!',
        'Drop a stopper before the Moon lands!',
        'Moon run brewing—shut it down now!',
        'Don’t hand over twenty-six free!',
      ],
      hearts_moon_watch: [
        'Sweeping every point card—block ’em!',
        'Plant both feet and break that Moon!',
        'Moon run’s rolling—snag one Heart now!',
        'Don’t let twenty-six sweep the slate!',
        'Hold a stopper—shut that Moon down!',
        'One Heart stops the whole Moon sweep!',
      ],
      hearts_moon_shot: [
        'Shot the whole Moon?! Takes real grit!',
        'Twenty-six to the ribs—well hauled!',
        'Full Moon sweep! Tip of the ear there.',
        'All twenty-six?! Iron nerve on display.',
        'Moon landed clean—that’s stout hauling.',
        'Swept every Heart on the table—whew!',
      ],
      hearts_broken: [
        'Hearts cracked open. Gloves off now.',
        'First Heart down—real hauling starts.',
        'Red paint hit the wood—watch every trick.',
        'Hearts are loose! Guard the voids now.',
        'Hearts broke open—lead ’em anytime.',
        'First Heart bled out—brace the rail.',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds! Minus ten clean.',
        'Scooped that Jack—ten off the slate.',
        'Ten points shaved straight off my tab!',
        'Jack of Diamonds parked in my barn!',
        'Minus ten hauled clean off that trick!',
        'Sweet red Jack—slate’s ten lighter!',
      ],
      hearts_human_dumped_queen: [
        'Dropped the Queen on me?! We ain’t done.',
        'Thirteen into my lap—watch next trick.',
        'Shoved Q♠ right onto my lap—noted.',
        'Hmph—thirteen points remembered well.',
        'Bold Queen dump—payback’s on the rail.',
        'Ate your Queen—heels dug in twice deep.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight down—{suitShort} now!',
        'Cracked the Eight. Playing {suitShort}.',
        'Hoof stamps an Eight—{suitShort} leads!',
        'Switching lanes straight to {suitShort}.',
        'Eight on wood—{suitShort} is the law.',
        'Steering this wagon onto {suitShort}!',
      ],
      c8_draw_two_attack: [
        'Eat {delta} extra cards—mule kick!',
        'Draw {delta}—that oughta slow things.',
        'Kicking {delta} fresh cards across!',
        'Stacking {delta} onto the draw tab!',
        'Two-card kick—haul {delta} off stock!',
        'Heavy kick sends {delta} down the rail!',
      ],
      c8_one_card_warning: [
        'One card left! Try stopping this gate.',
        'Last card in hoof—got a stopper?',
        'Down to one! Barn door’s wide open.',
        'Single card left—mule’s at the wire!',
        'One card standing—better hold an Eight!',
        'Final card ready—ain’t stopping now!',
      ],
      crazy_human_wild_eight: [
        'Flashy Eight. I’ll wait that suit out.',
        'Suit flip noted—still ain’t budging.',
        'Switched to {suitShort}? Still standing.',
        'Wild Eight won’t rattle this mule.',
        'Switch suits all you want—I’m covered.',
        'Fancy pivot—let’s see if it holds.',
      ],
      crazy_human_draw_two: [
        'Extra cards? Now my ears are flat.',
        'Fine—drawing ’em. Don’t regret this.',
        'Kicked +{delta} my way? Tab’s open.',
        'More cards to haul—still ain’t scared.',
        'Eating +{delta} now. Payback’s next.',
        'Heavy draw—just fuels a bigger kick.',
      ],
      crazy_human_one_card: [
        'One card over there? Not on my watch!',
        'Down to one—no easy exit allowed!',
        'Last card warning! Lock the suit down!',
        'One card left—nobody hand a free pass!',
        'Hold the gate! Stop that last card!',
        'Single card alert—dig for a stopper!',
      ],
      oldmaid_pluck_suspense: [
        'Dead center of {targetPoss} fan—no bait.',
        'Hold still—pulling straight middle.',
        'No edge tricks—reaching clean center.',
        'Steady hoof into {targetPoss} card fan.',
        'Picking square out of {targetPoss} hand.',
        'Eyes steady—drawing straight and true.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} clean. Sturdy play.',
        'Pair off the books—one step safer.',
        '{RankPlural} paired! Load gets lighter.',
        'Two {rankPlural} dropped—steady work.',
        'Clean match on {rankPlural}—steady on.',
        'Paired {rankPlural} straight to the wood.',
      ],
      oldmaid_safe_escape: [
        'Clean escape. Never broke a sweat.',
        'Dodged the Queen without budging.',
        'Hands clear—Hank walked out safe!',
        'Zero cards left—mule cleared the gate!',
        'Out safe and dry! Honest work pays.',
        'Slipped past that odd Queen cleanly.',
      ],
      oldmaid_human_paired: [
        'Clean pair. Keep that Queen over there.',
        'Nice match—table’s getting tight now.',
        'Paired {rankPlural}? Fan’s shrinking fast.',
        'Good drop—still plenty of sweat left.',
        'Pair cleared—watch the odd Queen now.',
        'Sturdy pair there. Pressure’s rising.',
      ],
      old_maid_caught: [
        'Stuck holding the Old Maid! Rough post.',
        'Lone Queen landed right in my lap.',
        'Caught with the odd Queen at the wire!',
        'Stuck with the Old Maid. Should’ve known.',
        'Left holding that lone Queen. Fair trap.',
        'Old Maid got me—ears pinned flat now.',
      ],
      war_tie_clash: [
        'Deadlock on {rankPlural}! Three down!',
        'War! Plant those heels and flip heavy!',
        'Tied on {rankPlural}—three blind cards!',
        'War on the wood! Stack three face-down!',
        'Deadlock clash—big pot riding on flip!',
        'Standoff! Three down and iron up next!',
      ],
      war_pot_swept: [
        'Hauling all {delta} cards to my barn!',
        'Every card in that pile stays put.',
        'Swept {aDelta}-card War pot clean!',
        'Heavy {delta}-card haul—mule wins big!',
        'Dragged {delta} cards straight home!',
        'Big War pot dragged straight to my side!',
      ],
      war_clash: [
        'Card meets card—whose iron’s heavier?',
        'Square up! Straight flip, no dodging.',
        'Heavy clash! Lay big metal down.',
        'Hoof on deck—let’s test raw rank!',
        'Head-to-head on wood—no backing up.',
        'Flipping straight and heavy—bring it.',
      ],
      war_upset: [
        'Beat my heavy card? Stubborn luck.',
        'Take that pile—next flip’s mine.',
        'Out-ranked on wood—heels stay planted.',
        'Tough flip loss. Mule ain’t budging.',
        'Stiff break on that clash—flip again.',
        'Lost that battle, not the whole War.',
      ],
      war_stolen_royal: [
        'Buried {stolenRoyals}?! Cold daylight theft!',
        '{StolenRoyals} swept off the burn!',
        'Lost buried {stolenRoyals} in that War!',
        'Robbed of {stolenRoyals} under the burn!',
        'Buried {stolenRoyals} gone on one flip!',
        'Heavy War spoils—{stolenRoyals} stolen!',
      ],
      war_stolen_royal_won: [
        'Swept {stolenRoyals} off the burn—mine!',
        'Buried {stolenRoyals} dragged to my stack!',
        'Hauled {stolenRoyals} straight home!',
        'Won buried {stolenRoyals} in that War!',
        'Big War spoils—{stolenRoyals} in barn!',
        'Stamped {stolenRoyals} right to my pile!',
      ],
      poker_slow_roll: [
        'Quit milking the nuts—drag the pot!',
        'Slow-rolling a mule is bold business.',
        'Five-beat pause on the nuts? Hmph.',
        'Flip the winner—save the theater.',
        'Bold slow roll. Heels are dug in now.',
        'Dramatic pause noted—deal the next.',
      ],
      poker_bluff_reveal: [
        'Pure stone-cold bluff—didn’t flinch!',
        'Seven-high air still took the pot!',
        'Bluffed the whole pot on dry air!',
        'Zero pair, iron face—bluff landed!',
        'Sold pure air and dragged the pot!',
        'Mule bluff held—never blinked once!',
      ],
      poker_all_in_sweat: [
        'Whole stack past the line—flip it!',
        'All-in on the wood—no backing down!',
        'Every chip pushed—let the river talk!',
        'Full stack at risk—iron nerve time!',
        'All-in showdown—flip the final card!',
        'Chips across the line—plant both feet!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted past 21! Collect clay!',
        'House went bust—patience pays solid!',
        'Dealer broke 21—stack ’em square!',
        'House busted past 21. I’ll take that.',
        'Past 21 for the house—good haul!',
        'Dealer collapsed! Honest payout here.',
      ],
      blackjack_natural_21: [
        'Natural 21! Stamp that payout solid!',
        'Blackjack off the deal—zero sweat!',
        'Instant 21 right off the top deck!',
        'Ace and paint—clean Blackjack 21!',
        'Natural 21! Can’t beat honest iron!',
        'Blackjack hit square—slide the chips.',
      ],
      grudge_payback: [
        'Told ya I don’t forget. Debt paid.',
        'Kicked my stack—here’s the kick back.',
        'Square payback—my memory runs deep.',
        'Settled that old score straight-up.',
        'Old debt collected with interest.',
        'Remembered that raid—even now!',
      ],
      winning_gloating: [
        'Out front and dug in deep.',
        'Steady grinding beats loud noise.',
        'Out front and comfortable. Come take it.',
        'Sitting square at the top of the table.',
        'Nothing flashy—just holding the lead.',
        'Out front and staying planted right here.',
      ],
      losing_grumble: [
        'Down on the slate, still in the fight.',
        'Dry run—my heels are still planted.',
        'Uphill climb—good thing I like the view.',
        'Rough stretch—ain’t quitting the chair.',
        'Cards ran cold. Still not flinching.',
        'Behind a step—plenty of road left.',
      ],
      hand_win_celebration: [
        'Took it the boring way. Still counts.',
        'Didn’t blink, didn’t budge, won the hand.',
        'Not flashy, just paid off. Deal again.',
        'Flashy lost out. Plain and steady won.',
        'Outlasted the fireworks—hand’s mine.',
        'Nothing fancy, just better timing.',
      ],
      hand_loss_groan: [
        'Fair beat. Don’t get used to it.',
        'Walked right into that one. Deal again.',
        'Credit where it’s due—now shuffle up.',
        'Beat me clean. Owe one right back.',
        'Rough break, no excuses. Next deal.',
        'Stole that one clean. Run it back.',
      ],
      match_win: [
        'Start to finish—never left my chair.',
        'Whole match, zero drama. Buy next round.',
        'Outlasted the whole table. Felt good, too.',
        'Took the match the hard way. Worth it.',
        'No shortcuts—just stayed till the bell.',
        'Match is settled. Same seat tomorrow?',
      ],
      match_bust: [
        'Took me down clean. Rematch when ready.',
        'Can’t argue with that scoreboard. Shuffle.',
        'Outplayed me at the wire. Fair’s fair.',
        'Lost it square—still keeping this chair.',
        'Earned bragging rights tonight. Fair play.',
        'Beat me to the bell. Run it back fresh.',
      ],
      human_react_nice_play: [
        'Much obliged. Try matching it next turn.',
        'Kind nod—don’t think I’m easing up now.',
        'Appreciate the nod. Wait till the next one.',
        'Solid knows solid. Your move, pal.',
        'Glad you noticed. Took ten turns to set.',
        'Kind word—now guard your own hand.',
      ],
      human_react_no_way: [
        'Believe it, pal. Cards don’t sugarcoat.',
        'Way. Better grab a heavier seat.',
        'Saw it yourself—couldn’t fake that deal.',
        'Real as rain. Nobody’s luck runs that clean.',
        'No way that’s luck—pure solid grit.',
        'Yes way. Stick around for the next hand.',
      ],
      human_react_go_fish: [
        'Yeah, yeah—heading straight for the pond.',
        'Go Fish yourself next turn—watch me.',
        'Off to the pond. Worse ways to spend a turn.',
        'Fine, I’ll draw. Don’t laugh when it hits.',
        'Laugh now—watch what I pull from the water.',
        'Heading to the pond. Keep your guard up.',
      ],
      human_react_bluff_check: [
        'No bluff here. Call it and find out.',
        'You’re welcome to test my poker face.',
        'Quit squinting at me—make your play.',
        'Try calling it. Hot air never beat steel.',
        'Honest cards—zero smoke on this side.',
        'Read me wrong once, pay twice. Your call.',
      ],
      human_react_good_game: [
        'Good game. Pull up a chair anytime.',
        'Honest cards and good company. Can’t beat it.',
        'Square table tonight—see you next match.',
        'Fine match. My chair’s warm for round two.',
        'Good game—don’t expect me to go easy next time.',
        'Worth staying up late for. Rematch anytime.',
      ],
    },
  },

  // 2. Gus — Berkshire Pig (The Sloppy Gambler)
  barnaby: {
    thinkingHeavy: [
      'Hold on—this spot actually needs a brain!',
      'Wait—was that this hand or last hand?',
      'Play it smart or swing wild? Swinging wild.',
      'Hold on—feeling a reckless hunch here!',
      'One sec—unsticking two glazed corners!',
      'Big choice! Flipping a mental coin now!',
    ],
    slowPlayNeedles: [
      'Come on! My coffee’s getting cold!',
      'I can smell smoke from that thinking!',
      'Toss it blind and live a little!',
      'Play already before I forget whose turn!',
      'My donut’s going stale over here!',
      'Just sling a card—we aren’t diffusing bombs!',
    ],
    selfInsights: {
      general: [
        'Memory? I forgot what I ate for lunch!',
        'Pure gut instinct—zero poker face!',
        'No plan beats a big bold hunch!',
        'Play loud, play loose—best way to win!',
        'Never met a risky splash I skipped!',
        'Play loud, snack proud, zero brakes!',
      ],
      byGame: {
        go_fish: [
          'Calling wild Hooks on pure tummy feel!',
          'Pond draws are basically snack grabs!',
        ],
        classic_war: [
          'Fast flips, big piles, zero brakes!',
          'Huge War pots are my favorite buffet!',
        ],
        crazy_eights: [
          'Drop a Wild Eight and stir the pot!',
          'Draw-Two chains keep the snack lively!',
        ],
        old_maid: [
          'Straight into the middle—eyes shut!',
          'Zero poker face on the Black Queen!',
        ],
        gin_rummy: [
          'Nine deadwood? Slam the knock fast!',
          'Why wait for spotless when loud works?',
        ],
        hearts: [
          'Ate the Queen? Might as well go Moon!',
          'Big splashy Hearts keep the room awake!',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'BOOM! Pure gut instinct wins again!',
        'Gut luck strikes—stack it high!',
        'Jackpot! Who even needs counting?!',
        'Splashy play pays off—love this table!',
        'Belly called it from a mile away!',
        'Big pile energy—Gus stays rolling!',
      ],
      salty: [
        'Oof, right in the bacon! Deal on!',
        'My gut lied—next hunch is huge!',
        'Zero poker face strikes again!',
        'Oof—that turn hit like a freight train!',
        'Aw man—stomach steered me sideways!',
        'Ouch! Good thing snacks cure bruises!',
      ],
      tactical: [
        'Going full send—watch this splash!',
        'No boring plays allowed at my seat!',
        'Tossing it hot—let’s shake things up!',
        'Cards flying—time for a bold swing!',
        'Zero math, maximum optimism right here!',
        'Shaking the table—brace for splash!',
      ],
    },
    situations: {
      opening_deal: [
        'Deal fast—my glazed donut’s getting cold!',
        'I already like my hand. Haven’t looked yet.',
        'If I lose, does the loser buy pretzels?',
        'Brushed the crumbs off. Mostly. Deal ’em!',
        'Zero strategy, maximum optimism. Let’s go!',
        'Nobody watch my eyebrows when I look!',
      ],
      gofish_ask_hit_human: [
        'BOOM! Hand over those {rankPlural}!',
        'My gut nailed {rankPlural}—pass ’em!',
        'Sniffed out {rankPlural}—slide ’em over!',
        'Belly radar locked onto {rankPlural}!',
        'Fork over {rankPlural}—feast is live!',
        'Called {rankPlural} blind and hit gold!',
      ],
      gofish_robbed_by_human: [
        'Hey—my {rankPlural}! Face gave it away!',
        'Aw man—took my {rankPlural} clean!',
        'Raided my {rankPlural} right mid-bite!',
        'Whoops—wiggled my ears on {rankPlural}!',
        'Hands off Gus’s {rankPlural}—rude!',
        'Stole my {rankPlural}?! Payback snacks!',
      ],
      gofish_miss_pond: [
        'Fishing again! Hand me a napkin too.',
        'No {rankPlural}? Pond’s got good stuff!',
        'Swimming to the pond for {rankPlural}!',
        'Swing and a miss—pond buffet time!',
        'Zero {rankPlural} there? Pond’s luckier!',
        'Gut missed {rankPlural}—dipping in!',
      ],
      gofish_hook_called: [
        'HOOK ON {rankPlural}!! Double points!',
        'All-in gut Hook on {rankPlural}!',
        'Double-glazed Hook on {rankPlural}!',
        'Going huge—Hook set on {rankPlural}!',
        'No brakes—Hook wager on {rankPlural}!',
        'Belly says {rankPlural}—Hook is live!',
      ],
      go_fish_hook_hit: [
        'HOOK SMASHED on {rankPlural}! Double!',
        'JACKPOT!! My belly called that Hook!',
        'Double stakes!! Hook crushed {rankPlural}!',
        'BOOM—Hook hit clean! Pass the donuts!',
        'Gut Hook paid double on {rankPlural}!',
        'Nailed that Hook—feast for Gus!!',
      ],
      go_fish_hook_miss: [
        'Whiffed my Hook! Gut owes an apology!',
        'Busted Hook—win it back next turn!',
        'Dry Hook on {rankPlural}—oof, spicy!',
        'Swung huge on Hook and missed wide!',
        'Aw man—Hook missed! Still going big!',
        'Belly misfired on Hook—deal on!',
      ],
      gofish_book_slammed: [
        'BOOM! Full {rankPlural}—pure luck!',
        '{RankPlural} slammed! Pass the donuts!',
        'Pile of {rankPlural}—smells delicious!',
        'Slapped {rankPlural} down—feast time!',
        'Gus bags {rankPlural} with zero math!',
        'Big {rankPlural} slam—table’s shaking!',
      ],
      gofish_cap_fourth: [
        'CHERRY ON TOP!! Fourth {rank} capped!',
        'Slapped the last {rank} onto that Trio!',
        'Extra frosting! Fourth {rank} bonus!',
        'BAM! Capped {rankPlural}—feast points!',
        'Snuck the fourth {rank} right on top!',
        'Capped that fourth {rank} clean—boom!',
      ],
      gofish_human_miss_go_fish: [
        'Haha, Go Fish! Swim to the pond!',
        'Fresh out—Go Fish, baby!',
        'Zero {rankPlural} here—go splash pond!',
        'Empty plate—Go Fish and grab a bite!',
        'Nope! Pond’s open for business!',
        'Zero {rankPlural} over here—Go Fish!',
      ],
      gofish_human_wish: [
        'Fished your wish?! That’s MY move!',
        'Straight off the pond?! Wild pull!',
        'Pulled {rankPlural} on a wish?! Wild!',
        'Save some pond magic for Gus too!',
        'Off the top?! My jaw hit the felt!',
        'Instant wish hit—that’s pure spice!',
      ],
      gofish_caught_on_line: [
        'FISHED MY WISH!! Pulled {aRank}!',
        'BOOM—{rankPlural} right off the pond!',
        'Pond served {aRank} hot on a plate!',
        'Fished my wish—gut magic lives!',
        'Drew {aRank} straight off the pond!',
        'Wish came true! Snagged {rankPlural}!',
      ],
      gofish_refill_announce: [
        'Empty hooves—seconds from the pond!',
        'Out of cards! Fresh handful coming!',
        'Back to the pond buffet for refills!',
        'Plate’s clean—grabbing fresh cards!',
        'Reloading straight off the pile!',
        'More cards! Gus stays in the feast!',
      ],
      gofish_human_meld: [
        'Big book! Save some points for Gus!',
        'Nice slam—gotta splash back louder!',
        'Sweet {rankPlural} stack right there!',
        'Spicy meld! Raising my snack energy!',
        'Good set—race just got tastier!',
        'Points on the board—my turn to feast!',
      ],
      gin_discard_taunt: [
        'Tossing {card}—hope that stays cold!',
        'Dropping {card}! Don’t grab it!',
        'Flinging {card} crooked onto the tray!',
        'Out goes {card}—no refunds!',
        '{card} hits the pile—hands off, pal!',
        'Leaving {card}—bet that’s pure dud!',
      ],
      gin_snatch_upcard: [
        'Yoink! Snacking straight on {card}!',
        'Score—{card} right on top? Mine!',
        'Snatched {card}—delicious freebie!',
        'Don’t mind if Gus gobbles {card}!',
        '{card} fits my messy fan like magic!',
        'Scooped {card}—thanks for dessert!',
      ],
      gin_knock_or_gin: [
        'KNOCK-KNOCK!! Lay ’em down fast!',
        'Bam! Knocking before I forget ’em!',
        'Slamming the knock—gut says NOW!',
        'Low enough deadwood? Good—KNOCK!',
        'Tapping felt loud! Show the deadwood!',
        'No waiting around—Gus is knocking!',
        'BOOM—melds locked! Flip ’em over fast!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! My gut is officially fired!',
        'Face-planted right into an undercut!',
        'Knocked loud and got undercut?! Ouch!',
        'Ouch—deadwood trap bit me clean!',
        'Undercut!! Dropped my donut on that!',
        'Walked straight into a sneaky undercut!',
      ],
      gin_human_pickup: [
        'Wait—wanted my discard?! Whoops!',
        'Hey, give that back—my bad!',
        'Grabbed {card}?! Note to self: stop!',
        'Aw man—fed a snack straight off tray!',
        'Enjoy {card}—no more free frosting!',
        'Sloppy toss! Locking the jar now!',
      ],
      gin_human_knock_or_gin: [
        'Knocking already?! Caught mid-snack!',
        'Uh-oh—that’s a lot of deadwood!',
        'Wait—let me sort my fan first!!',
        'Quick knock! Praying for an undercut!',
        'Caught me chewing—flipping ’em over!',
        'Showdown time! Crossing my trotters!',
      ],
      gin_undercut: [
        'UNDERCUT BABY!! Pig gets last laugh!',
        'BOOM! Undercut off a messy fan!',
        'Sneaky pig undercut—bonus feast!!',
        'Knocked into Gus’s surprise undercut!',
        'Zero sorting, full undercut robbery!!',
        'Undercut jackpot!! Pass the sprinkles!',
      ],
      hearts_pass_exchange: [
        'Three spicy gifts sliding across!',
        'Mystery delivery of three—good luck!',
        'Three hot potatoes heading over now!',
        'Unloaded three glazed bombs—enjoy!',
        'Passing three blind—no peeking yet!',
        'Three surprises tucked across wood!',
      ],
      hearts_queen_dumped_on_human: [
        'Special delivery to {targetPoss} pile!',
        'Hot potato—Queen on {targetPoss} trick!',
        'Boom—thirteen to {targetPoss} plate!',
        'Slid the spooky Queen to {targetPoss} lap!',
        'Gift-wrapped Q♠ for {targetPoss} tab!',
        'Thirteen fresh points on {targetPoss} side!',
      ],
      hearts_ate_queen: [
        'GULP! Ate the Queen—heartburn!',
        'Thirteen down the hatch! Moon time?',
        'Chomped Q♠ whole—spicy snack!!',
        'Oof—thirteen right into my belly!',
        'Ate the Queen! Guess I go full wild!',
        'Heartburn city! Still smiling here!',
      ],
      hearts_moon_threat: [
        'Buckle up—we’re going to the Moon!',
        'Hands off my Hearts—Moon run live!',
        'Full-course Hearts buffet time!',
        'Full throttle for twenty-six baby!',
        'Clear the runway—pig’s going Moon!',
        'Stacking every Heart on my plate!',
      ],
      hearts_moon_watch: [
        'Stop ’em! Halfway to the Moon!',
        'Moon express roaring—drop a stopper!',
        'Somebody grab a Heart—Moon alert!!',
        'Twenty-six incoming—hit the brakes!!',
        'Block that Moon sweep right now!!',
        'Full Moon brewing—snag one Heart!',
      ],
      hearts_moon_shot: [
        'BOOM!! SHOT THE MOON!! +26 rain!',
        'Every Heart swept—splashy finish!!',
        'Full 26 Moon!! Wild buffet!!',
        'Moon shot landed—jaw on the floor!!',
        'All twenty-six?! That’s going in the scrapbook!',
        'Full Moon blast—best show all night!',
      ],
      hearts_broken: [
        'Hearts are loose! Chaos begins!',
        'First Heart down—now it’s spicy!',
        'Red cards cracked open—here we go!',
        'Hearts broke! Guard the snack trays!',
        'Splash! First Heart hits the wood!',
        'Now the Hearts buffet is wide open!',
      ],
      hearts_jack_diamonds: [
        'JACK OF DIAMONDS!! Minus ten sweet!',
        'Yoink! Ten points off my tab!',
        'Scooped J♦—sweetest minus-ten ever!',
        'Minus ten baby!! Pig’s back in it!',
        'Snagged that Diamond Jack—free relief!',
        'Ten points erased—pure celebration!',
      ],
      hearts_human_dumped_queen: [
        'Shoved the Queen right onto my pile?!',
        'Thirteen points?! Splashback coming!',
        'Hey—dropped Q♠ right on my lap!',
        'Gulp! Thirteen straight to Gus’s tab!',
        'Rude delivery! Payback’s cooking!',
        'Ate your Queen—watch next trick fly!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Riding {suitShort} now!',
        'Drop the Eight—full {suitShort}!',
        'Boom! Eight flips us to {suitShort}!',
        'Spicing it up with {suitShort} now!',
        'Wild Eight splash—{suitShort} time!',
        'Calling {suitShort} off a hot Eight!',
      ],
      c8_draw_two_attack: [
        'Splash! Eat {delta}—card buffet!',
        'Draw {delta}! Hope everybody’s hungry!',
        'Serving +{delta} extra cards hot!',
        'Boom—{delta} cards straight off pile!',
        'Snack time! Haul {delta} more cards!',
        'Slapped a Two—{delta} extra coming!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Sound the dinner bell!',
        'Last card! Gus is almost out!',
        'Down to ONE!! Victory smells close!',
        'Single card waving—catch this pig!',
        'One left! Clear the aisle for Gus!',
        'Final card in hoof—zero brakes now!',
      ],
      crazy_human_wild_eight: [
        'Sneaky Eight! What suit is it now?',
        'Hey—I liked the old suit better!',
        'Flipped to {suitShort}? Wild move!',
        'Spicy Eight—adjusting my gut!',
        'Suit change! Whole table’s scrambling!',
        'Bold Eight—let’s see if I match it!',
      ],
      crazy_human_draw_two: [
        'Extra cards?! Hand’s too fat now!',
        'Oof—eating cardboard for lunch too!',
        'Hit me with +{delta}?! Rude buffet!',
        'More cards for my fan—fine by me!',
        'Drawing +{delta}—payback’s marinating!',
        'My fan’s overflowing—still swinging!',
      ],
      crazy_human_one_card: [
        'One card?! Drop a Draw-Two quick!',
        'Panic mode—one card over there!',
        'Somebody throw an Eight—fast!!',
        'Down to one! Block the exit door!',
        'Alert! One card left across the felt!',
        'Don’t let that last card slip out!',
      ],
      oldmaid_pluck_suspense: [
        'Straight into {targetPoss} middle fan!',
        'Eeny, meeny, gut—gimme THAT one!',
        'Eyes half shut—reaching right in!',
        'Going with my gut on {targetPoss} fan!',
        'Trusting tummy luck on {targetPoss} hand!',
        'Going bold into {targetPoss} cards!',
      ],
      oldmaid_pair_relief: [
        'OH YEAH! Matched {rankPlural} clean!',
        'Pair of {rankPlural}—pure gut luck!',
        'Bam—{rankPlural} paired and gone!',
        'Two {rankPlural} down! Feeling lighter!',
        'Gut pulled {rankPlural}—sweet relief!',
        'Matched {rankPlural} right off the fan!',
      ],
      oldmaid_safe_escape: [
        'Whew!! Dodged the spooky Queen!',
        'Safe!! Nearly dropped my donut!',
        'Out clear!! Pig escapes the Old Maid!',
        'Hands empty—victory lap time!',
        'Dodged the odd Queen—pure luck!!',
        'Free and safe!! Zero sweat—mostly!',
      ],
      oldmaid_human_paired: [
        'Stop shrinking the fan—I’m sweating!',
        'Nice pair—Queen’s closer to ME!',
        'Paired {rankPlural}?! Heart’s racing!',
        'Shrinking fast—keep that Queen away!',
        'Good drop! Heat’s turning up now!',
        'Another pair gone—tension’s spicy!',
      ],
      old_maid_caught: [
        'GULP! Stuck with the Old Maid!!',
        'Caught with the Queen—my face gave it!',
        'Aw shucks—lone Queen loves my donuts!',
        'Stuck holding the odd Queen! Whoops!',
        'Old Maid got Gus—still smiling big!',
        'Left with the spooky Queen! Next hand!',
      ],
      war_tie_clash: [
        'WAR ON {rankPlural}!! Stack ’em high!',
        'TIE!! Big pile, big glory—flip!',
        'Deadlock {rankPlural}! Three down now!',
        'WAR TIME!! Stack three blind cards!',
        'Tied up!! Huge pot coming right up!',
        'Three face-down—maximum War splash!',
      ],
      war_pot_swept: [
        'ALL {delta} CARDS TO GUS!! Feast!',
        'Scooping the whole {delta}-card pile!',
        'JACKPOT!! {ADelta}-card War buffet!',
        'Dragging {delta} cards straight home!',
        'Massive {delta}-card haul for the pig!',
        'Every card of {delta} lands with Gus!',
      ],
      war_clash: [
        'Slam ’em down—full throttle flip!',
        'No fear! Flip the big one!',
        'Belly says heavy card—let’s clash!',
        'Fast flip on wood—bring the heat!',
        'Full speed ahead—who’s taller?!',
        'Slapping top deck—let’s clash!',
      ],
      war_upset: [
        'Topped my big card?! Gut’s stunned!',
        'Robbed of a feast—deal again fast!',
        'Oof—my heavy card got flattened!',
        'Aw man! Next flip’s twice as big!',
        'Rough bounce—belly demands rematch!',
        'Lost that clash! Still riding loud!',
      ],
      war_stolen_royal: [
        'NO WAY!! Buried {stolenRoyals}?! Wild!',
        '{StolenRoyals} swept in one clash!!',
        'My buried {stolenRoyals} gone in War!!',
        'Robbed of {stolenRoyals} on the burn!!',
        'Gulp—lost {stolenRoyals} in spoils!!',
        'Buried {stolenRoyals} flipped away!!',
      ],
      war_stolen_royal_won: [
        'WOO-HOO!! Swept {stolenRoyals}—all mine!!',
        'Buried {stolenRoyals} in my War haul!!',
        'Feast! Grabbed {stolenRoyals} off burn!!',
        'Jackpot spoils—{stolenRoyals} to Gus!!',
        'Won buried {stolenRoyals} in that War!!',
        'Swept {stolenRoyals} straight to stack!!',
      ],
      poker_slow_roll: [
        'A slow roll?! My heart nearly jumped!',
        'Sat on the nuts?! Rude—and funny!',
        'Five-second pause on the winner?! Wild!',
        'Slow-rolled Gus?! Nearly choked on glaze!',
        'Dramatic flip on the nuts—spicy move!',
        'Waiting forever to show the winner?!',
      ],
      poker_bluff_reveal: [
        'PURE AIR!! Crumbs and nerve won it!',
        'BLUFF REVEAL!! Best fake-out ever!',
        'Seven-high bluff scooped the pot!!',
        'Nothing but frosting and bluff energy!',
        'Sold pure air to the whole table!!',
        'Zero pair, maximum pig bluff—boom!!',
      ],
      poker_all_in_sweat: [
        'ALL CHIPS IN!! Pray for a miracle!',
        'WHOLE STACK SHOVED!! Zero brakes!',
        'All-in on the river—snout’s sweating!',
        'Every chip past the line—let’s ride!',
        'Full stack at stake—flip that card!!',
        'All-in baby!! Donut luck don’t fail!',
      ],
      blackjack_dealer_bust: [
        'DEALER BUSTED!! Free donut money!',
        'House blew past 21—stack the clay!',
        'Dealer went bust!! Feast pays out!',
        'Dealer broke 21—pass the chip tray!',
        'Dealer collapsed! Pass the sprinkles!',
        'House busted clean—belly wins again!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Pay the pig, baby!!',
        'BLACKJACK!! Instant 21 gut magic!',
        'Right off the deal—sweet 21!!',
        'Blackjack hit!! Donuts on Gus!!',
        'Natural 21—best flavor on the menu!',
        'Twenty-one flat! Can’t beat that!',
      ],
      grudge_payback: [
        'Ha! Payback—splashed right back!',
        'Even-steven! Boom across the felt!',
        'Remembered that raid—snack payback!',
        'Told ya Gus swings back louder!',
        'Score settled with extra frosting!',
        'Boom—sweetest payback on the table!',
      ],
      winning_gloating: [
        'Sloppy style stays undefeated!!',
        'Pure pig momentum on the board!',
        'Out front and snacking happily!!',
        'Who needs math when gut leads big?!',
        'Cruising in first—living large!',
        'Top of the heap! Try catching Gus!',
      ],
      losing_grumble: [
        'Down a bit—comeback’s gonna rock!',
        'Cold deck! Somebody check the shuffle!',
        'Trailing now—perfect underdog story!',
        'Rough patch! Time for wild splashes!',
        'Behind early—my luck’s just warming up!',
        'Cold run won’t keep this pig quiet!',
      ],
      hand_win_celebration: [
        'Winner, winner, donut dinner!!',
        'Sloppy, loud, victorious—still counts!',
        'Zero math, pure gut, full haul!',
        'Hand’s mine—somebody pass the coffee!',
        'Big splash finish—worth every crumb!',
        'Didn’t even have a plan and still won!',
      ],
      hand_loss_groan: [
        'Busted! Deal another before I cool off!',
        'Got me clean—cranking it to eleven!',
        'Alright, fine—my gut owes me a rematch!',
        'Oof, walked into that! Shuffle fast!',
        'Fair beat—my belly’s already plotting!',
        'Dropped that hand—next one’s hotter!',
      ],
      match_win: [
        'MATCH CHAMP!! Donuts on the house!!',
        'Whole match on pure gut—don’t ask how!',
        'Champion of the felt—next round’s on me!',
        'Took the whole match with zero brakes!',
        'Whole scoreboard’s mine—pass the box!',
        'No strategy, all heart, whole match!',
      ],
      match_bust: [
        'Busted at the bell! Rematch right now!',
        'Wild ride—deal fresh before I cool off!',
        'Clean match steal—run it right back!',
        'Crown slipped right off—deal round two!',
        'Lost the trophy, kept my appetite!',
        'Out-splashed at the wire—rematch!',
      ],
      human_react_nice_play: [
        'Haha, thanks!! Pure instinct, pal!',
        'Wait till you see my next play!',
        'Thanks pal—gut luck’s glowing!',
        'Aw shucks! Kindest pal at the felt!',
        'Thanks! Next splash’ll be bigger!',
        'Clap those hooves—solid snack cheer!',
      ],
      human_react_no_way: [
        'YES WAY!! Look right at the felt!',
        'Can’t believe it worked either!',
        'Believe the belly—it really landed!',
        'No way?! Even I dropped a crumb!',
        'Way!! Best sloppy splash all night!',
        'No way—even I can’t believe that!',
      ],
      human_react_go_fish: [
        'Back to the pond! Save a lucky one!',
        'Watch me pull gold off this pile!',
        'Pond buffet’s my favorite spot anyway!',
        'Going swimming—brb with a heater!',
        'Haha, fair—diving straight to pond!',
        'Pond’s gonna serve me dessert—watch!',
      ],
      human_react_bluff_check: [
        'Bluffing?! My face is a billboard!',
        'Honestly forgot my own cards!',
        'Zero bluff—my face leaks everything!',
        'Check away! Could be gold or junk!',
        'Me, bluff?! I’m giggling too loud!',
        'Call it—even I’m curious what I hold!',
      ],
      human_react_good_game: [
        'Good game!! I’ll bring donuts next!',
        'What a blast—sharp cards, friend!',
        'Best table in town—good game!!',
        'Had a total feast tonight—GG!',
        'Good game! Same seats next round?',
        'Loved every splash—great playing!',
      ],
    },
  },

  // 3. Cleo — Charcoal Alley Cat (Alley-Queen Shark)
  vesper: {
    thinkingHeavy: [
      'Hold on, mouse. Tracing two turns back.',
      'Patience. Cats pounce when exits shut.',
      'Give me a second—there’s a colder line here.',
      'Quiet now. Doing the math you skipped.',
      'Hold that thought. I’m mapping your outs.',
      'Let me finish counting your mistakes first.',
    ],
    slowPlayNeedles: [
      'Take your time. Watching you sweat is free.',
      'Seeking an exit? Closed it last turn.',
      'Careful—hesitation confesses everything.',
      'Whenever you’re ready. My drink’s still cold.',
      'Tick-tock. Even the cards look bored.',
      'Every extra blink gives me a better read.',
    ],
    selfInsights: {
      general: [
        'Save your sharpest move for when it hurts.',
        'Quiet patience beats loud swagger always.',
        'Watch the eyes first, then seal the exits.',
        'Never pounce one turn earlier than needed.',
        'Cold math hides behind a polite smile.',
        'Every stray tell gets filed for later.',
      ],
      byGame: {
        go_fish: [
          'Clocked your ask six turns ago, mouse.',
          'Wait for the Hook until exits vanish.',
        ],
        classic_war: [
          'Let the War pot swell—then collect.',
          'Cold patience pays off on big ties.',
        ],
        crazy_eights: [
          'Hold the Wild Eight till rivals run dry.',
          'Corner the suit before you spend an Eight.',
        ],
        old_maid: [
          'Ignore the bait slot—take the guarded.',
          'Watch the twitch, then pluck in silence.',
        ],
        gin_rummy: [
          'I wait for pure Gin—no scrappy knocks.',
          'Every discard maps your hidden runs.',
        ],
        hearts: [
          'Void Spades early and slide the Queen.',
          'Watch who ducks low—there’s your void.',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Clean finish. Door clicks shut.',
        'One quiet move—and the round’s mine.',
        'Half the noise, twice the damage.',
        'Textbook precision. Zero wasted motion.',
        'Didn’t even have to raise my voice.',
        'Another trap snapped right on cue.',
      ],
      salty: [
        'Tch—bold move. Collecting interest later.',
        'Cute stunt. We’re not done yet.',
        'Enjoy that smirk while it stays warm.',
        'Noted. I don’t forget favors like that.',
        'Clever escape. Exits narrow next turn.',
        'Rare slip. I repay those with compound.',
      ],
      tactical: [
        'Tightening the corner—step lightly.',
        'Quiet slide straight across the felt.',
        'Reading every blink across the rail.',
        'Closing one more exit without a sound.',
        'Cool head, cold angle on this round.',
        'Watching the tempo closely—stay sharp.',
      ],
    },
    situations: {
      opening_deal: [
        'Try not to make this too easy, darling.',
        'Settle in. I’ve got all night and two drinks.',
        'Look at your cards. Your face already told me.',
        'Do deal. Watching amateurs sweat relaxes me.',
        'Same rules: you panic, I collect.',
        'If anyone hums while thinking, I’m leaving.',
      ],
      gofish_ask_hit_human: [
        'Slide those {rankPlural} over, darling.',
        'Hand over {rankPlural}—clocked earlier.',
        'Those {rankPlural} belong over here now.',
        'Knew {rankPlural} sat waiting—pass ’em.',
        'Called {rankPlural} cold. Hand them over.',
        'Tucking those {rankPlural} away cleanly.',
      ],
      gofish_robbed_by_human: [
        'Tch—my {rankPlural}. Sharp eyes there.',
        'Nice steal on {rankPlural}. Noted.',
        'Raided {rankPlural}? I’ve got a long memory.',
        'Enjoy those {rankPlural}—debt is logged.',
        'Bold swipe on {rankPlural}. Watch next turn.',
        'Took my {rankPlural}—payback starts now.',
      ],
      gofish_miss_pond: [
        'No hurry. I can outwait anyone here.',
        'No {rankPlural}? Pond owes me a favor.',
        'Dry ask—still narrowed down your hand.',
        'Quiet dip into the pond for {rankPlural}.',
        'Dry ask—patience never rushes a read.',
        'Back to the pond—the read isn’t wasted.',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}. No escape now.',
        'Double stakes on {rankPlural}—locked.',
        'Hook set on {rankPlural}—pay double.',
        'Calling Hook on {rankPlural}. Trap shut.',
        'Double stakes on {rankPlural}. Don’t flinch.',
        'Hook armed on {rankPlural}. Don’t blink.',
      ],
      go_fish_hook_hit: [
        'Hook sunk deep on {rankPlural}. Easy.',
        'Double stakes carved clean. Effortless.',
        'Hook hit {rankPlural}—exits sealed shut.',
        'Nailed double points on {rankPlural}!',
        'Double payout on {rankPlural}—clean heist.',
        'Called {rankPlural} cold and doubled up.',
      ],
      go_fish_hook_miss: [
        'Tch—missed Hook on {rankPlural}. Rare.',
        'Dry Hook. Adjusting the read now.',
        'Hook slipped off {rankPlural}—noted.',
        'Rare misread on Hook. Won’t repeat.',
        'Missed double stakes—still ahead here.',
        'Empty Hook. Enjoy the brief discount.',
      ],
      gofish_book_slammed: [
        '{RankPlural} locked—clean midnight heist.',
        'Neat and quiet—{rankPlural} are mine.',
        'Full book of {rankPlural} laid flat.',
        'All four {rankPlural} swept off the felt.',
        'Silent slam on {rankPlural}—done deal.',
        'Closed the book on {rankPlural} cleanly.',
      ],
      gofish_cap_fourth: [
        'One quiet tap—fourth {rank} crowns it.',
        'Capped that Trio with the last {rank}.',
        'Fourth {rank} snaps shut—silent bonus.',
        'Held that final {rank} just to strike.',
        'Capped {rankPlural} clean—textbook heist.',
        'Last {rank} seals the Trio for Cleo.',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish. Better luck in the pond.',
        'None over here. Go Fish, darling.',
        'Zero {rankPlural} here—try the pond.',
        'Wrong seat to ask. Go Fish now.',
        'Empty guess—dip into the pond instead.',
        'Nothing for you here. Go Fish, sweetie.',
      ],
      gofish_human_wish: [
        'Fished your wish? Pond’s playing nice.',
        'Even I don’t get draws that shameless.',
        'Pulled {rankPlural} off top? Cute luck.',
        'Pond handed a gift—won’t happen twice.',
        'Fished the exact wish? How convenient.',
        'Lucky draw off the pond—still hunting.',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} right off the pond.',
        'Fished {rankPlural}—nine-lives timing.',
        'Pond delivered {aRank} right on cue.',
        'Snagged my wish—even the deck agrees.',
        'Drew {aRank} on the line—turn stays!',
        'Fished the exact card—called it.',
      ],
      gofish_refill_announce: [
        'Fresh hand from the pond. Watch out.',
        'Empty hand—resetting the trap cleanly.',
        'Reloading quietly straight from pond.',
        'New hand off the water—eyes back on you.',
        'Scooping fresh cards. Don’t relax yet.',
        'Back from the pond—trap resets now.',
      ],
      gofish_human_meld: [
        'Tidy book. Now I know what’s missing.',
        'Nice set. Time to stop holding back.',
        'Clean {rankPlural} stack—well played.',
        'Noted that meld. Tightening the screws.',
        'Pretty set—don’t relax for a second.',
        'Points banked there. Hunt heats up.',
      ],
      gin_discard_taunt: [
        'Sliding {card} cold—dead on arrival.',
        'Dropping {card}. Won’t save any runs.',
        '{card} onto the tray—pure dry bait.',
        'Dead discard: {card} goes nowhere fast.',
        'Leaving {card}—try building off dust.',
        'Cold {card} dropped. Exits stay shut.',
      ],
      gin_snatch_upcard: [
        'Tossed {card} straight to me? Mine.',
        'Taking {card}—wrapped with a ribbon.',
        'Snatched {card} clean off the tray.',
        'Clean pickup—{card} completes the snare.',
        'Generous {card} discard. Straight in.',
        'Appreciated—{card} fits right into place.',
      ],
      gin_knock_or_gin: [
        'Trap sprung—lay ’em flat, darling.',
        'Pure precision. Count the damage now.',
        'Cold knock—exits officially sealed.',
        'Tap on wood. Time to tally deadwood.',
        'Clean finish—show what’s left over.',
        'Right on cue. Lay your cards flat.',
      ],
      gin_undercut_shock: [
        'Undercut?! Cleaner trap than mine.',
        'Too bold on the knock. Tip of ears.',
        'Walked into an undercut—sharp teeth.',
        'Deadwood trap flipped on me?! Tch.',
        'Undercut on my knock—well concealed.',
        'Rare misstep—caught by a cold undercut.',
      ],
      gin_human_pickup: [
        'Grabbed my discard? Map of your hand.',
        'Take it—just tipped your exact meld.',
        'Snatched {card}? That suit is dead now.',
        'Helpful tell—locking down that run.',
        'Enjoy {card}—last warm discard tonight.',
        'Saw that reach. Door clicks shut now.',
      ],
      gin_human_knock_or_gin: [
        'Knocking on a cat? Brave—flip ’em.',
        'Think you’re ahead? Check deadwood.',
        'Early knock? Let’s check my layoffs.',
        'Bold knock—hope you counted layoffs.',
        'Showdown time, darling—lay ’em cleanly.',
        'Flip ’em over. Hope it survives audit.',
      ],
      gin_undercut: [
        'Undercut, darling. Better math wins.',
        'Lower deadwood—never rush a shark.',
        'Cold undercut! Trap snapped shut.',
        'Walked straight into Cleo’s undercut.',
        'Knocked right into trouble—bonus mine.',
        'Undercut clean—always check the layoff.',
      ],
      hearts_pass_exchange: [
        'Three sharp gifts gliding over now.',
        'Passing three—try not to bleed Spades.',
        'Three nasty surprises sent across wood.',
        'Wrapped three headaches—handle gently.',
        'Three dark surprises sliding right over.',
        'Passed three clean. Let the night open.',
      ],
      hearts_queen_dumped_on_human: [
        'Queen looks divine on {targetPoss} side.',
        'Thirteen slipped onto {targetPoss} trick.',
        'Parked Q♠ cleanly in {targetPoss} lap.',
        'Midnight delivery to {targetPoss} pile.',
        'Slid thirteen straight to {targetPoss} tab.',
        'Black Queen rests on {targetPoss} stack.',
      ],
      hearts_ate_queen: [
        'Tch—ate the Queen. Sharp void there.',
        'Thirteen? I look good in black anyway.',
        'Swallowed Q♠—whiskers razor tight.',
        'Well-set void. Payback stalks quietly.',
        'Ate thirteen clean. Watch every lead.',
        'Black Queen landed here—filing grudge.',
      ],
      hearts_moon_threat: [
        'Watch out—someone’s gathering Hearts.',
        'A Moon run? Cute. Let’s snap it.',
        'Red cards piling one way—shut it down.',
        'Somebody’s eyeing all twenty-six now.',
        'Drop a stopper before the Moon bites.',
        'Moon sweep brewing—wake up, table.',
      ],
      hearts_moon_watch: [
        'Tricks flying one way—shut that Moon.',
        'One more Heart there and we pay 26.',
        'Break that Moon sweep before it lands.',
        'Somebody grab a Heart—stop 26 now.',
        'Moon run’s live—seal that exit fast.',
        'Hold a stopper—cut the Moon thread.',
      ],
      hearts_moon_shot: [
        'Full Moon sweep?! Alright, tip of hat.',
        'Twenty-six dropped clean. Wicked heist.',
        'All twenty-six Hearts—cold mastery.',
        'Shot the Moon cleanly—respect earned.',
        'Midnight Moon sweep! Brutally stylish.',
        'Every Heart vanished—stone-cold heist.',
      ],
      hearts_broken: [
        'Hearts open. Now the night starts.',
        'First drop of red—stay razor sharp.',
        'Gloves are off—Hearts are live now.',
        'Hearts cracked wide. Watch every void.',
        'First red card fell—game gets real.',
        'Hearts are loose—watch every lead.',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds—minus ten, effortless.',
        'Snatched the Jack under every nose.',
        'Ten points erased—surgical finesse.',
        'Clean sweep on J♦—slate stays spotless.',
        'Jack of Diamonds slips straight to me.',
        'Minus ten claimed with zero fuss.',
      ],
      hearts_human_dumped_queen: [
        'Queen on ME? Now we play for keeps.',
        'Thirteen with a bow—returning it soon.',
        'Dropped Q♠ on Cleo? Bold little move.',
        'Tch—thirteen logged with steep interest.',
        'Sharp dump. Watch your Spades next.',
        'Ate your black Queen—you’re on my list.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight—playing {suitShort} now.',
        'Pivot to {suitShort}. Catch up quick.',
        'Wild Eight turns us straight to {suitShort}.',
        'Smooth shift straight into {suitShort}.',
        'Calling {suitShort}—exits just moved.',
        'Eight down—{suitShort} owns the felt.',
      ],
      c8_draw_two_attack: [
        'Draw {delta}. Consider it a polite tax.',
        'Take {delta} extra—hand looked comfy.',
        'Sliding +{delta} cards across the felt.',
        'Draw {delta}—slowing the pace cleanly.',
        'Two-card snare—pull {delta} off stock.',
        'Extra {delta} cards—sharp little bill.',
      ],
      c8_one_card_warning: [
        'One card left. Hear the curtain drop?',
        'Final card ready—hope you hold a Two.',
        'Down to one. Exit is wide open now.',
        'Single card poised—nothing left to hide.',
        'One card standing—try sealing this.',
        'Last card ready. Impeccable timing.',
      ],
      crazy_human_wild_eight: [
        'Clever Eight. I adapt faster than that.',
        'Nice pivot—see if that suit holds.',
        'Shifted to {suitShort}? Smooth move.',
        'Wild Eight noted—re-aiming right now.',
        'Changed lanes cleanly—watch my answer.',
        'Flashy Eight—still plenty of deck left.',
      ],
      crazy_human_draw_two: [
        'More cards means more traps, darling.',
        'Tch, Draw-Two. Top of my list now.',
        'Drawing +{delta}—collecting payback soon.',
        'Extra ammunition handed straight here.',
        'Cute stunt—debt officially recorded.',
        'Heavier hand, colder answer next turn.',
      ],
      crazy_human_one_card: [
        'One card? Not so fast, little mouse.',
        'Down to one—snapping that thread now.',
        'Single card alert—shut the exit fast.',
        'Hold the door—one card across felt.',
        'No free getaway on that final card.',
        'Corner ’em now—one card remaining!',
      ],
      oldmaid_pluck_suspense: [
        'Testing {targetPoss} poker face right now.',
        'Taking the exact card being guarded.',
        'Emerald eyes locked on {targetPoss} fan.',
        'Soft paw sliding into {targetPoss} hand.',
        'Ignoring decoy bait—reaching right in.',
        'Reading the smallest twitch right here.',
      ],
      oldmaid_pair_relief: [
        'Pair of {rankPlural} off. Effortless.',
        'Matched {rankPlural}—not a hair moved.',
        'Clean match on {rankPlural}—lighter hand.',
        'Two {rankPlural} gone without a sound.',
        'Easy pair cleared—one step closer.',
        'Dropped {rankPlural}—still cool as ice.',
      ],
      oldmaid_safe_escape: [
        'Slipped past the Queen without sound.',
        'Always land cleanly on my feet.',
        'Empty hands—vanished out of danger.',
        'Clean getaway from that odd Queen.',
        'Safe at last—not a single scratch.',
        'Out clear and unbothered. Naturally.',
      ],
      oldmaid_human_paired: [
        'Shrinking the deck—I like the sweat.',
        'Quick pair. Endgame gets razor sharp.',
        'Nice match—odds tighten every pluck.',
        'Clean pair dropped. Eyes stay narrow.',
        'Two fewer cards—bluff window shrinks.',
        'Tidy pair—let’s see who blinks last.',
      ],
      old_maid_caught: [
        'Stuck with the Queen?! Out-bluffed.',
        'Caught with the Queen—black suits me.',
        'Caught holding the odd Queen?! Tch.',
        'Left with the lone Queen—sharp play.',
        'Someone actually trapped me. Respect.',
        'Old Maid at the wire—well disguised.',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}. Now I wake up.',
        'War! Three down—show real iron now.',
        'Deadlock {rankPlural}—three blind down.',
        'War declared—big pot rides this flip.',
        'Tied clean—three face-down, flip sharp.',
        'Standoff! Stack three and flip sharp.',
      ],
      war_pot_swept: [
        'All {delta} cards sliding my way.',
        '{delta} cards, one flip. Effortless.',
        'Swept {aDelta}-card War pot cleanly.',
        'Clean haul—{delta} cards into my stack.',
        'Dragged all {delta} across in silence.',
        'Big {delta}-card pile belongs to Cleo.',
      ],
      war_clash: [
        'Whose edge cuts deeper on this flip?',
        'No hiding on a straight reveal—flip.',
        'Straight flip—let’s test raw rank now.',
        'Card against card across the felt.',
        'Steel on steel—straight flip ahead.',
        'Cards on deck—who tops this duel?',
      ],
      war_upset: [
        'Topped my flip? Lucky pull, darling.',
        'Keep that scrap—next War pot’s mine.',
        'Out-flipped clean—won’t happen twice.',
        'Tch—lost that duel. Plenty of deck left.',
        'Fair flip win. Watch the comeback.',
        'Small dent in the stack—flip on.',
      ],
      war_stolen_royal: [
        'Buried {stolenRoyals}?! That hurts cleanly.',
        '{StolenRoyals} ripped from the spoils!',
        'Lost buried {stolenRoyals} on the burn!',
        'My {stolenRoyals} vanished in War spoils!',
        'Tch—buried {stolenRoyals} swept away!',
        'Brutal War flip—{stolenRoyals} stolen!',
      ],
      war_stolen_royal_won: [
        'Delicious—{stolenRoyals} right to me.',
        'Swept {stolenRoyals} clean off the burn.',
        'Buried {stolenRoyals}—all mine in War.',
        'Clean heist: {stolenRoyals} to my stack.',
        'Claimed buried {stolenRoyals} cleanly.',
        'Top spoils—{stolenRoyals} bagged.',
      ],
      poker_slow_roll: [
        'A slow roll? Filed under payback.',
        'Peeling one millimeter at a time? Cute.',
        'Milking the nuts? Logged for later.',
        'Bold slow roll—remembering that pause.',
        'Show the winner and save the drama.',
        'Five-beat stall on the nuts? Tch.',
      ],
      poker_bluff_reveal: [
        'Stone-cold air took the pot. Lovely.',
        'Flashed the bluff—let it echo next.',
        'Pure seven-high air dragged the pot.',
        'Cold bluff reveal—every eye blinked.',
        'Zero pair, maximum nerve—pot’s mine.',
        'Sold stone-cold air across the felt.',
      ],
      poker_all_in_sweat: [
        'All chips in. No blinking on river.',
        'All-in sweat—who lands on their feet?',
        'Whole stack across the line—flip it.',
        'All-in showdown—cold nerve holds.',
        'Every chip riding on one river card.',
        'Full stack pushed—no flinching now.',
      ],
      blackjack_dealer_bust: [
        'House went bust. Sweetest chip bleed.',
        'Dealer broke—slide payouts smoothly.',
        'Dealer busted past 21—lovely payout.',
        'House collapsed over 21—clean sweep.',
        'Busted dealer, stacked clay—lovely.',
        'Past 21 for the house—easy profit.',
      ],
      blackjack_natural_21: [
        'Natural 21 off top. Alley-queen pace.',
        'Blackjack in two silky cards. Pay up.',
        'Instant 21—didn’t even raise a paw.',
        'Natural 21! Smooth as midnight silk.',
        'Blackjack right off deal—effortless.',
        'Two-card 21—house can’t touch that.',
      ],
      grudge_payback: [
        'I never forget. Collected with interest.',
        'Debt settled—cleanly and on time.',
        'Cold payback—right on schedule.',
        'Remembered that raid. Even now.',
        'Account balanced with steep interest.',
        'Told you favors always get repaid.',
      ],
      winning_gloating: [
        'Out front without breaking stride.',
        'Clean lead, zero sweat on the felt.',
        'Smooth cruise right at the summit.',
        'Leading cleanly—watch every move.',
        'Holding the high ground effortlessly.',
        'Ahead cleanly—try catching up now.',
      ],
      losing_grumble: [
        'Behind for now—sweeter comeback later.',
        'Cold cards. Enjoy the head start.',
        'Trailing a step—patience pays late.',
        'Quiet lull before the tide turns.',
        'Uphill hand—nowhere near done yet.',
        'Rough stretch. Watch the late turn.',
      ],
      hand_win_celebration: [
        'Hand’s mine—surgical and inevitable.',
        'Clean sweep. Care to try again?',
        'Quiet win—closed without a fuss.',
        'Another hand tucked neatly away.',
        'Precision won that round. Deal fresh.',
        'Textbook finish across the wood.',
      ],
      hand_loss_groan: [
        'Slipped my trap. Don’t expect repeats.',
        'Well played—deal fresh, let’s go.',
        'Fair hand, darling. Raising stakes.',
        'Caught me blinking once—not twice.',
        'Clean round there. Shuffle straight up.',
        'Credit where due—next hand is mine.',
      ],
      match_win: [
        'Table belongs to me tonight.',
        'Match closed—lethal from Turn One.',
        'Crown stays right here. Naturally.',
        'Whole match sealed—zero escape routes.',
        'Took the entire slate effortlessly.',
        'Checkmate on felt—match is Cleo’s.',
      ],
      match_bust: [
        'Sharp play tonight. Not bad at all.',
        'Busted at wire—rematch anytime.',
        'Out-played me clean? Respect—run it back.',
        'You took the crown clean. Next match.',
        'Crown taken clean—rematch anytime.',
        'Rare defeat—demands an instant encore.',
        'Fair match win, darling. Shuffle fresh.',
      ],
      human_react_nice_play: [
        'Thank you, darling. Good taste shows.',
        'Of course it was. Answer it next.',
        'Sharp eyes notice real craft here.',
        'Flattery noted. Still not going easy.',
        'Sweet nod—plenty more coming next.',
        'Appreciate the applause—watch next.',
      ],
      human_react_no_way: [
        'Oh, yes way. Set up four turns ago.',
        'Don’t blink—watch my eyes next round.',
        'Believe it—cold math never misses.',
        'Surprise? That snare was miles wide.',
        'Yes way, darling—clean execution.',
        'Believe it—impeccable timing worked.',
      ],
      human_react_go_fish: [
        'Tell a cat to Go Fish? I love fish.',
        'To the pond. Don’t get comfortable.',
        'Fishing is my favorite pastime here.',
        'Off to the pond—watch what I pull.',
        'Fine—I’ll raid the pond instead.',
        'Go Fish? Happily—keep your guard up.',
      ],
      human_react_bluff_check: [
        'Bluffing? Reach over and find out.',
        'Telling would spoil the suspense.',
        'Call the bet if your nerve holds.',
        'Ice-cold poker face—guess all you like.',
        'Step up and call—I won’t flinch.',
        'Bluff or monster? Pay to peek, darling.',
      ],
      human_react_good_game: [
        'Lovely game. Sharp company helps.',
        'Good game, darling. Rematch anytime.',
        'Fine match across the felt—well played.',
        'Rare worthy rival. Same chairs soon.',
        'Splendid evening of cards—good game.',
        'Sharp duel start to end—respect.',
      ],
    },
  },

  // 4. Glimmer — Eurasian Magpie (Royal-Card Hoarder)
  pip: {
    thinkingHeavy: [
      'Wait—don’t make me part with my best card!',
      'Hold a beat—something gleams in here!',
      'Toss the drab card, or guard the paint?',
      'Counting crowns before making a move!',
      'Hold on—two bright paths right here!',
      'Quick check—which card holds the heist?',
    ],
    slowPlayNeedles: [
      'Hovering like that? Hiding good stuff!',
      'Drop a card—I’m dying to swipe next!',
      'Guarding the crown jewels down there?',
      'Your move already—suspense is killing me!',
      'Staring won’t swap what’s in your hand!',
      'Clock’s loud! Toss something down!',
    ],
    selfInsights: {
      general: [
        'If it’s gilded, I want it in my vault!',
        'Kings and Queens are worth every risk!',
        'Never met a face card I didn’t covet!',
        'Brass clinks louder when royals land!',
        'Keep the court cards, ditch the trash!',
        'Rule one: hoard every King and Ace!',
      ],
      byGame: {
        go_fish: [
          'Hunting Aces and Kings off every rack!',
          'Double Hooks mean twice the brass clink!',
        ],
        classic_war: [
          'Big gilded royals own every War clash!',
          'Burying a crown in War breaks my beak!',
        ],
        crazy_eights: [
          'Flashy Wild Eights steal the whole light!',
          'Swoop fast before wings get weighed down!',
        ],
        old_maid: [
          'Outer fan edges catch the light best!',
          'Dodge that dull gloomy Queen at all cost!',
        ],
        gin_rummy: [
          'Hardest part of Gin? Tossing my Kings!',
          'Clean runs beat hoarding high deadwood!',
        ],
        hearts: [
          'Jack of Diamonds is the crown jewel!',
          'Black Queen is the one royal I refuse!',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Mine, mine—every single card vaulted!',
        'Straight into my private vault!',
        'Another prize tucked safely away!',
        'Clean heist—nobody even blinked!',
        'Gilded play! My nest looks glorious!',
        'Glittering sweep right across the wood!',
      ],
      salty: [
        'Hey! Hands off my best card!',
        'Rough luck—plotting the next heist!',
        'Noted—my vault remembers that robbery!',
        'Cheap shot—watch the payback next turn!',
        'Drab break! Plotting a comeback now!',
        'Hey—that swiped my favorite card!',
      ],
      tactical: [
        'Tossing a dull pebble—keeping gold!',
        'Quick swoop across the bright felt!',
        'Sharp beak, sharp read on crowns!',
        'Sorting glitter from plain cardboard!',
        'Eyes bright—watching every royal glint!',
        'Keeping my best cards tucked tight!',
      ],
    },
    situations: {
      opening_deal: [
        'Dibs on every King and Queen—called it!',
        'Deal fast—save the face cards for me!',
        'Touch my Kings and we’re fighting!',
        'Quit shuffling—you’re wearing the gold off!',
        'Everything with a face card is legally mine.',
        'Fresh deck! Pass ’em over quick!',
      ],
      gofish_ask_hit_human: [
        'Spot on! Hand over those {rankPlural}!',
        'Knew it—{rankPlural} straight to nest!',
        'Spotted those {rankPlural}—fork ’em over!',
        'Glinting {rankPlural} belong with Glimmer!',
        'Slide {rankPlural} right into my hoard!',
        'Swooping in for those {rankPlural} now!',
      ],
      gofish_robbed_by_human: [
        'Hey! Hands off my {rankPlural}!!',
        'Hey—give those {rankPlural} back!',
        'Nest raid on my {rankPlural}?! Rude!',
        'Not my prized {rankPlural}! Unfair!',
        'Stole my prized {rankPlural}—tab’s up!',
        'Daylight robbery on my {rankPlural}!',
      ],
      gofish_miss_pond: [
        'Quick pond rummage for bright gems!',
        'No {rankPlural}? Let’s see what glints!',
        'Diving into the pond for {rankPlural}!',
        'Empty nest there—pond holds treasure!',
        'Missed {rankPlural}—swooping to water!',
        'Maybe the pond’s hiding a royal Ace!',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}! Double brass!',
        'Double stakes on {rankPlural}—all mine!',
        'Calling Hook on {rankPlural}—clink!',
        'Hook locked straight on {rankPlural}!',
        'Going double-gold on {rankPlural} now!',
        'Hook set! Pay twice the brass tokens!',
      ],
      go_fish_hook_hit: [
        'HOOK HIT on {rankPlural}! Clink-clink!',
        'Double brass straight into my hoard!',
        'Nailed that Hook—prized {rankPlural}!',
        'Jackpot glint! Hook doubled my nest!',
        'Hook landed clean on {rankPlural}!!',
        'Double stakes cashed—cleanest heist!',
      ],
      go_fish_hook_miss: [
        'Whiffed my Hook on {rankPlural}! Ouch!',
        'Empty Hook! Dull luck, swooping back!',
        'Whiffed double brass on {rankPlural}!',
        'Busted Hook—stung my pride right there!',
        'Dry Hook! Still hoarding next turn!',
        'Missed the Hook—drab break!',
      ],
      gofish_book_slammed: [
        'Full {rankPlural}—locked in the vault!',
        'Pure treasure—{rankPlural} locked!',
        'Stack of {rankPlural} shines so bright!',
        'Nest upgraded with full {rankPlural}!',
        'Clink! {RankPlural} bolted into gold!',
        'Whole set of {rankPlural} bagged!',
      ],
      gofish_cap_fourth: [
        'FINAL {rank}!! Trio capped clean!',
        'Swooped the fourth {rank} right on top!',
        'Capped {rankPlural}—extra brass clinks!',
        'Fourth {rank} locks that stack solid!',
        'Gilded cap on {rankPlural}—pure loot!',
        'Last {rank} crowns the Trio for Glimmer!',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish! My treasure stays tucked!',
        'None here—dredge up something bright!',
        'Zero {rankPlural} in this nest—Go Fish!',
        'Wings closed! Go splash the pond now!',
        'Not sharing today—Go Fish, pal!',
        'Empty beak on {rankPlural}—hit pond!',
      ],
      gofish_human_wish: [
        'Fished your wish?! Unbelievable pull!',
        'No fair—pulled the exact card needed!',
        'Off the top pond?! Pure gold luck!',
        'Aha—exact match straight off pond!',
        'Fished {rankPlural}?! Save some shine!',
        'Brightest pond pull all evening!',
      ],
      gofish_caught_on_line: [
        'Snagged {aRank} straight off the pond!',
        'Fished {rankPlural}—gold in the grass!',
        'Pulled my exact wish off the water!',
        'Snagged my wish—pure magpie glint!',
        'Pond tossed me {aRank}—turn stays!',
        'Drew {aRank} right on cue—clean heist!',
      ],
      gofish_refill_announce: [
        'Empty hand! Fresh haul coming up!',
        'Refilling my stash from the middle!',
        'Out of cards—diving back for loot!',
        'Fresh handful straight off the pond!',
        'Restocking from the pond—big haul next!',
        'Back to the center pile for loot!',
      ],
      gofish_human_meld: [
        'Pretty set—wrong side of the felt!',
        'Save a few face cards for me!',
        'Nice {rankPlural} stack—jealous already!',
        'Nice book—enjoy it while it lasts!',
        'Nice treasure there—vault stays hungry!',
        'Clean set! Watch my next haul!',
      ],
      gin_discard_taunt: [
        'Tossing dull {card}—zero royalty there!',
        'Dropping {card}. Keeping real glitter!',
        'Plain old {card} hits the tray cold.',
        'Out goes drab {card}—hoarding crowns!',
        'Leaving {card}—not worth vault space!',
        'Unloading dull {card}—wings stay bright!',
      ],
      gin_snatch_upcard: [
        'Swooping straight in for {card}!!',
        'Tossed {card}?! Straight to my vault!',
        'Left {card} out in the open? Mine!',
        'Yoinked {card} before it cooled off!',
        'Glimmer claims {card}—pure treasure!',
        'Snagged {card} clean off the top!',
      ],
      gin_knock_or_gin: [
        'Tap-tap! Royal melds laid flat!',
        'Knocking clean—every crown placed!',
        'Polished melds ready—rapping wood!',
        'Clean finish! Let’s tally deadwood!',
        'Beak on felt—knocking right here!',
        'Glittering sets down—count ’em up!',
      ],
      gin_undercut_shock: [
        'Undercut?! Held a King one turn too long!',
        'Ugh! Caught greedy on my own knock!',
        'Undercut trap stole my whole lead!',
        'Knocked too proud—deadwood bit back!',
        'Walked right into a sneaky undercut!',
        'Razor undercut—that stung my vault!',
      ],
      gin_human_pickup: [
        'Snatched right under my nose! Clever!',
        'Wait—did I just gift you a live card?!',
        'Grabbed {card}?! Locking down now!',
        'Quick grab on {card}—no more gifts!',
        'Took my tray toss—pivoting fast!',
        'Noted! Only junk discards from now on!',
      ],
      gin_human_knock_or_gin: [
        'Wait—my royalty wasn’t paired yet!',
        'Caught holding too many pretty faces!',
        'Knocking already?! Give my hand a sec!',
        'Flipping my hand—hope layoffs land!',
        'Quick knock! Checking every deadwood!',
        'Showdown already?! Hold my crowns!',
      ],
      gin_undercut: [
        'UNDERCUT!! Swooped right underneath!',
        'Mine, mine—thought those were dead?!',
        'Undercut bonus straight into my vault!',
        'Clink-clink! Lower deadwood takes it!',
        'Magpie undercut!! Pure golden trap!',
        'Knocked right into Glimmer’s undercut!',
      ],
      hearts_pass_exchange: [
        'Passing three junk cards—keeping gold!',
        'Three heading over—watch sharp edges!',
        'Sending three cheap low cards across!',
        'Unloaded three duds—enjoy the gift!',
        'Three surprises sliding over the wood!',
        'Passed three clean—hand stays sleek!',
      ],
      hearts_queen_dumped_on_human: [
        'Gloomy Queen straight to {targetPoss} pile!',
        'Special delivery on {targetPoss} side—+13!',
        'Dropping Q♠ right onto {targetPoss} pile!',
        'No bad luck here—{targetPoss} trick now!',
        'Thirteen points—put on {targetPoss} tab!',
        'Slid Q♠ cleanly onto {targetPoss} lap!',
      ],
      hearts_ate_queen: [
        'No!! Wrong kind of Queen completely!',
        'Thirteen dreadful points in my lap!',
        'Ugh—cursed Q♠ wrecked my whole score!',
        'Ate thirteen! That Queen ruins my heist!',
        'Black Queen landed here—worst royal!',
        'Payback lands hard on the next deal!',
      ],
      hearts_moon_threat: [
        'Hoarding ALL ruby Hearts?! Break it!',
        'Stop ’em from hogging the whole Moon!',
        'Ruby sweep brewing—snag a Heart fast!',
        'Don’t let twenty-six shine one way!',
        'Somebody clip that Moon run right now!',
        'All those glowing Hearts? Break it up!',
      ],
      hearts_moon_watch: [
        'Block ’em before they sweep every Heart!',
        'Moon watch—clip those wings quick!',
        'Break that Moon sweep—grab one Heart!',
        'Twenty-six danger! Drop a stopper now!',
        'Somebody snag a ruby Heart right away!',
        'Moon run’s live—shut it down right now!',
      ],
      hearts_moon_shot: [
        'BOOM!! Full Moon swept the whole table!',
        'All 26 landed—total table disaster!!',
        'Every ruby Heart swept?! Unbelievable!',
        'Full Moon shine—cost us twenty-six!',
        'Shot the whole Moon—brightest heist!',
        'Twenty-six across the room—dazzling!',
      ],
      hearts_broken: [
        'Hearts hit felt—stakes just jumped!',
        'Hearts cracked—watch every high card!',
        'First red card dropped—game’s live!',
        'Hearts are open! Guard every crown!',
        'First Heart broke loose across the wood!',
        'First Heart landed—time to play sharp!',
      ],
      hearts_jack_diamonds: [
        'JACK OF DIAMONDS!! Swiped -10 clean!',
        'My favorite jewel—ten bonus points!',
        'Swooped that prized Diamond Jack!!',
        'Minus ten clinking straight to my tab!',
        'Best card in the deck—ALL MINE!',
        'Jack of Diamonds knocks ten off clean!',
      ],
      hearts_human_dumped_queen: [
        'Keep that gloomy Queen off my pile!',
        'Thirteen dropped right on my tab! Rude!',
        'Tossed cursed Q♠ right in my lap?!',
        'Worst gift ever! Not forgiving that!',
        'Thirteen points?! Payback lands soon!',
        'Ugh—ate your black Queen! Remembered!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight! Pivoting straight to {suitShort}!',
        'Swoop! Glamorous {suitShort} now!',
        'Wild Eight flips us straight to {suitShort}!',
        'Calling {suitShort}—brightest suit!',
        'Eight down—polishing {suitShort} now!',
        'Flashing an Eight straight to {suitShort}!',
      ],
      c8_draw_two_attack: [
        'Draw {delta}! Hope they’re dull Threes!',
        'Extra {delta} cards—heavy wings now!',
        'Swooping +{delta} extra cards across!',
        'Take {delta} more—slow down the flock!',
        'Draw {delta}—hope there’s an Ace inside!',
        'Dropped a Two—haul {delta} off stock!',
      ],
      c8_one_card_warning: [
        'One last card—ready to bolt out!',
        'Final jewel! Try catching a magpie!',
        'Down to ONE final card—catch me now!',
        'Single gem remaining—nest’s almost clear!',
        'One card poised! Who holds a stopper?',
        'Last card left—ready to swoop out!',
      ],
      crazy_human_wild_eight: [
        'Flashy Eight! Respect that nerve!',
        'Hey—stole my spotlight with an Eight!',
        'Switched to {suitShort}? Pretty pivot!',
        'Bright Wild Eight—re-sorting my gems!',
        'New suit—good thing I pack backups!',
        'Bold Eight! Let’s see what glints next!',
      ],
      crazy_human_draw_two: [
        'Draw two?! Better be a Queen in here!',
        'Oof—weighed my wings with Draw-Two!',
        'Drawing +{delta}—hoping for fresh gold!',
        'Extra cards? Maybe there’s an Ace!',
        'Ruffled wings on +{delta}—payback soon!',
        'Heavier nest now—watch me swoop back!',
      ],
      crazy_human_one_card: [
        'One card left?! Clip those wings now!',
        'Don’t let ’em fly out the window!',
        'Single card alert—drop a Draw-Two!',
        'Down to one! Lock the active suit!',
        'Down to one card across the felt!',
        'Hold that exit—stop the final gem!',
      ],
      oldmaid_pluck_suspense: [
        'Grabbing {targetPoss} outer corner card!',
        'Trying the outside edge of {targetPoss} fan!',
        'Snagging a corner card off {target}!',
        'Hey—{targetPoss} edge card looks guilty!',
        'Quick grab straight from {targetPoss} hand!',
        'Betting the corner hides the match!',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural}! Clink, clink!',
        'Pair of {rankPlural} tucked away neat!',
        'Two prized {rankPlural} safely paired!',
        'Swooped a clean pair of {rankPlural}!',
        '{RankPlural} paired—wings feel lighter!',
        'Clean match on {rankPlural}—vaulted!',
      ],
      oldmaid_safe_escape: [
        'Dodged the gloomy Queen—clean getaway!',
        'Clean exit! Zero curse on my tab!',
        'Out clear—my vault stays spotless!',
        'Slipped straight past that odd Queen!',
        'Safe and clear—not a single scratch!',
        'Out free! Escaped with zero damage!',
      ],
      oldmaid_human_paired: [
        'Stop leaving me the scary cards!',
        'Quick pair—fan’s getting tiny now!',
        'Nice match! Keep that gloomy Queen!',
        'Another pair cleared—nerves spiking!',
        'Shrinking fan means louder suspense!',
        'Tidy pair—odds are getting spicy!',
      ],
      old_maid_caught: [
        'NO WAY! Stuck with the gloomy Queen!',
        'Cursed Old Maid ruined my whole heist!',
        'Caught with the dull odd Queen?! Ugh!',
        'Left holding the Old Maid—total bust!',
        'Lone Queen left in my hand?! Brutal!',
        'Old Maid ruined my perfect run!',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}! Stack the gold!',
        'War! Ten cards glittering—dibs!',
        'Deadlock {rankPlural}! Three face-down!',
        'WAR! Stack three blind and flip bright!',
        'Tied clean—huge pot riding on flip!',
        'Three down on wood—let the crowns duel!',
      ],
      war_pot_swept: [
        'All {delta} cards swooping to nest!',
        '{delta} cards—mine, every bright one!',
        'Swept {aDelta}-card War treasure pile!',
        'Clink! Dragging all {delta} cards home!',
        'Huge {delta}-card hoard for Glimmer!',
        'Every jewel in that {delta}-card pot!',
      ],
      war_clash: [
        'Flash the sharpest crown—flip it!',
        'Crown meets crown—who stands taller?',
        'Swooping top card—bring real glitter!',
        'Bright duel on felt—show the gold!',
        'Flipping sharp—let’s see who gleams!',
        'Clash of crowns! High card rules!',
      ],
      war_upset: [
        'My best card lost?! Rigged deal!',
        'Hey! Stole a gorgeous pile right off me!',
        'Out-gunned on that flip?! Unfair!',
        'Rough bounce—coming back twice as bold!',
        'Lost that clash—still hoarding crowns!',
        'Brutal upset flip—shuffling vengeance!',
      ],
      war_stolen_royal: [
        'WAIT!! {StolenRoyals} in the spoils!',
        'Prized {stolenRoyals}—hand ’em back!',
        'Buried {stolenRoyals} lost in that War!',
        'My prized {stolenRoyals} off the burn!!',
        'Robbed of buried {stolenRoyals}—ouch!',
        'Gone in War spoils—my {stolenRoyals}!',
      ],
      war_stolen_royal_won: [
        'JACKPOT!! {StolenRoyals} into my vault!',
        'Swept {stolenRoyals}—ALL MINE off burn!',
        'Swept buried {stolenRoyals} in War!!',
        'Clink! Grabbed {stolenRoyals} spoils!',
        'Gilded haul—{stolenRoyals} to my hoard!',
        'Won buried {stolenRoyals} off the pile!',
      ],
      poker_slow_roll: [
        'Hey! Made me sweat a slow roll?!',
        'Dragging the flip—pure table cruelty!',
        'Holding the nuts five beats?! Rude!',
        'Slow-rolling me? I will remember that!',
        'Peeling that winner forever—brutal!',
        'Dramatic pause on the nuts? Noted!',
      ],
      poker_bluff_reveal: [
        'Fool’s gold bluff still won the pot!',
        'Pure glittering air—swept the brass!',
        'Seven-high shine fooled the table!',
        'Bluffed the whole pot on bright air!',
        'Nothing but glitter and air—bluff win!',
        'Zero pair, full heist—caught you blinking!',
      ],
      poker_all_in_sweat: [
        'Every chip pushed—heart’s hammering!',
        'All-in!! Whole hoard rides one flip!',
        'Full stack across the line—river time!',
        'Every chip riding on the center pot!',
        'All-in sweat—protect the whole vault!',
        'Whole bankroll on the river—flip high!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted! Clink—pour ’em here!',
        'House broke past 21—free sparkle!',
        'Dealer collapsed! Brass tokens rain!',
        'House went bust—brightest payout yet!',
        'Over 21 for dealer—sweeping gold!',
        'Dealer busted clean—nest overflows!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Best hand in the house!',
        'BLACKJACK!! Instant 21 off the shoe!',
        'Ace and paint—21 flat, pay up!',
        'Natural 21! Clink the payout double!',
        'Blackjack off the top—pure heist!',
        'Instant 21—nothing beats free money!',
      ],
      grudge_payback: [
        'Nobody raids my vault for free!',
        'Steal my crowns, pay double interest!',
        'Payback hits twice as loud now!',
        'Reclaimed my haul with interest!',
        'Cross a magpie, pay full retail!',
        'Score settled clean—even now!',
      ],
      winning_gloating: [
        'Top of the heap—and keeping the crown!',
        'Glittering lead—best nest in club!',
        'Every brass token points to Glimmer!',
        'Out front and shining twice bright!',
        'Top of the board—wings glistening!',
        'Leading in gold—try catching this!',
      ],
      losing_grumble: [
        'Dull cards! Bring me Kings and Aces!',
        'Behind slightly—feathers stay glossy!',
        'Drab stretch—time to raid brighter!',
        'Trailing now—need more royal glint!',
        'Too many gray Twos, not enough gold!',
        'Cloudy run—sun breaks through soon!',
      ],
      hand_win_celebration: [
        'Hand’s mine! Clink the brass tokens!',
        'Victory gleams nicely on my side!',
        'Swooped the hand—pure magpie shine!',
        'Another bright round tucked in nest!',
        'Glittering finish—hand goes to Glimmer!',
        'Crown stays in my nest—pay up!',
      ],
      hand_loss_groan: [
        'Dull finish—deal again for my crowns!',
        'Outshone me that round—barely!',
        'Fair heist there—shuffle fresh!',
        'Lost that hand—polishing my comeback!',
        'Good round! Next hoard is mine!',
        'Fine—took that one! Deal quick!',
      ],
      match_win: [
        'Match victory! Every crown is MINE!',
        'Won the whole match—best hoard ever!',
        'Golden match sweep—nest overflowing!',
        'Match champ! Clink every brass piece!',
        'Brightest champion in club history!',
        'The whole trophy belongs to Glimmer!',
      ],
      match_bust: [
        'Lost by a feather—rematch right now!',
        'Busted at the wire—reclaiming gold!',
        'You took the crown—shine again soon!',
        'Crown glittered away—rematch for gold!',
        'Close match! Shuffle fresh for gold!',
        'Out-glinted at the bell—well played!',
        'Rematch! My nest demands round two!',
      ],
      human_react_nice_play: [
        'Hey, thank you! Eye for bold plays!',
        'Flattery! Might almost share a King!',
        'Clink! Glad you noticed the shimmer!',
        'Wings puffed—wait for the next glint!',
        'Thank you—next glint’s even brighter!',
        'Sweet nod! My feathers are beaming!',
      ],
      human_react_no_way: [
        'Yes way! Blink and miss the glint!',
        'Believe it—fastest beak at this table!',
        'Believe the hustle—blink and it’s gone!',
        'Ha—really just pulled that off!',
        'Way!! Even my brass tokens cheered!',
        'Look right on wood—solid proof!',
      ],
      human_react_go_fish: [
        'Fine—maybe the pond hides an Ace!',
        'Go Fish? Love a treasure hunt!',
        'Diving to water—bet something glints!',
        'Pond’s full of sunken crowns—watch!',
        'Swooping to the pond—brb with gold!',
        'Off to fish—guard your best stash!',
      ],
      human_react_bluff_check: [
        'My feathers ruffle too fast to bluff!',
        'Everything shining here is real gold!',
        'No fool’s gold here—check if brave!',
        'Magpies hoard real crowns, not air!',
        'Call the bluff—might surprise you!',
        'Check the nest—zero air behind here!',
      ],
      human_react_good_game: [
        'Great game! Same table soon, yes?',
        'Good game—feathers on edge all night!',
        'Brightest match all week—good game!',
        'Clink to a golden game, sharp friend!',
        'What a thriller—play again soon!',
        'Loved every hand—rematch soon, yes?',
      ],
    },
  },

  // 5. Shelldon — Galapagos Tortoise (The Iron Rock)
  aldous: {
    thinkingHeavy: [
      'Easy now—no sense rushing a trap.',
      'Give an old tortoise a quiet beat.',
      'Steady—check the wind before moving.',
      'Patience first. Speed loses hands.',
      'Tucking in a breath to weigh this calm.',
      'No fire anywhere—let me look twice.',
    ],
    slowPlayNeedles: [
      'Take your time. Got a hundred years.',
      'Even I might finish a nap soon.',
      'Thinking is good; freezing gets pricey.',
      'Breathe once and trust your count.',
      'No hurry—my shell’s comfy all night.',
      'Easy pace, friend—slide one when set.',
    ],
    selfInsights: {
      general: [
        'Endurance beats fast early sprints.',
        'Calm counting dodges half the table traps.',
        'Patience outlasts flash every single night.',
        'Haste breaks good hands; wait your spot.',
        'Never chase wind when steady wins long.',
        'Let the youngsters burn out by hand three.',
      ],
      byGame: {
        go_fish: [
          'Only call a Hook when rock-sure.',
          'Quietly collect books without a splash.',
        ],
        classic_war: [
          'Save heavy cards for big War showdowns.',
          'Endurance turns every long War my way.',
        ],
        crazy_eights: [
          'Save that Wild Eight till the last mile.',
          'Pack for every suit and never panic.',
        ],
        old_maid: [
          'Pick the calm slot—ignore loud twitching.',
          'Steady pulse keeps the odd Queen away.',
        ],
        gin_rummy: [
          'Wait till four deadwood—airtight knock.',
          'Airtight melds dodge every late undercut.',
        ],
        hearts: [
          'Duck big tricks, keep the score quiet.',
          'Keep your head down when Spades start flying.',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Slow and steady—airtight as stone.',
        'Tucked away safe, calm, and clean.',
        'Quiet craft outlasts every sprint.',
        'Rock-solid turn—not a ripple raised.',
        'Calm patience brings home the timber.',
        'Clean score, zero drama—just how I like it.',
      ],
      salty: [
        'Even an old rock takes a dent once.',
        'Paid the caution tax—long walk left.',
        'Fair tempo. Nothing rattled on my end.',
        'Gentle bump—keeps an old veteran awake.',
        'Steady breath. Plenty of trail ahead.',
        'Tough break—still moving at my pace.',
      ],
      tactical: [
        'Buttons fastened—nothing loose from here.',
        'One calm step forward on the felt.',
        'No fireworks, just steady safety.',
        'Keeping my guard up on this turn.',
        'Measured slide—zero wasted hurry.',
        'Quiet footing on smooth wooden felt.',
      ],
    },
    situations: {
      opening_deal: [
        'Take your time. I’ve lived ninety years.',
        'Nobody do anything reckless for five minutes.',
        'I’m here to play calm and outlive everybody.',
        'Deal gently. My back hurts just watching this table.',
        'Wake me if someone actually has a hand.',
        'Calm table, cheap mistakes—my favorite night.',
      ],
      gofish_ask_hit_human: [
        'No hurry—slide those {rankPlural} over.',
        'Slow and steady—holding {rankPlural}?',
        'Quiet ask for {rankPlural}—thank you.',
        'Tucking those {rankPlural} safely home.',
        'Kindly pass {rankPlural} across wood.',
        'Steady read on {rankPlural}—much obliged.',
      ],
      gofish_robbed_by_human: [
        'Right out of my pocket—enjoy {rankPlural}.',
        'Fair pull on {rankPlural}. Tucking in.',
        'Good catch on {rankPlural}—no panic.',
        'Parting calmly with my {rankPlural}.',
        'Sharp eyes spotted {rankPlural}. Fair.',
        'Tapped me for {rankPlural}—steady on.',
      ],
      gofish_miss_pond: [
        'No rush. One quiet pond card suits.',
        'No {rankPlural}? Let’s see what drifts.',
        'Calm wade into the pond for {rankPlural}.',
        'Dry ask—peaceful draw off the middle.',
        'Missed {rankPlural}; patience stays warm.',
        'Quiet pond visit—never minds waiting.',
      ],
      gofish_hook_called: [
        'Rare tortoise Hook on {rankPlural}.',
        'Rock solid—double on {rankPlural}.',
        'Measured Hook set on {rankPlural} now.',
        'Only wager double when rock-certain.',
        'Calm Hook placed on {rankPlural}.',
        'Quiet double-stakes on {rankPlural}.',
      ],
      go_fish_hook_hit: [
        'Rock-solid Hook on {rankPlural}. Clean.',
        'Double points, zero fuss—tucked safe.',
        'Rare Hook landed—patience pays double.',
        'Airtight Hook on {rankPlural} cashed.',
        'Calm double-score—zero fuss raised.',
        'Steady Hook hit right on {rankPlural}.',
      ],
      go_fish_hook_miss: [
        'Missed Hook on {rankPlural}. Back in.',
        'Paid the boldness tax—steady ground.',
        'Dry Hook—back to cautious pacing.',
        'Whiffed double stakes; still unruffled.',
        'Rare gamble missed—back to patience.',
        'Calm breath—one missed Hook won’t sink.',
      ],
      gofish_book_slammed: [
        '{RankPlural} tucked safe in the bank.',
        'Quiet full set of {rankPlural} locked.',
        'Steady stack of {rankPlural} banked.',
        'Calmly sealing {rankPlural} for good.',
        'Airtight {rankPlural}—slow pace pays.',
        'Another peaceful {rankPlural} set safe.',
      ],
      gofish_cap_fourth: [
        'Quietly capped that Trio with {rank}.',
        'Held the fourth {rank}—sealed tight.',
        'Slow and steady caps {rankPlural} safe.',
        'Fourth {rank} tucked cleanly on top.',
        'Airtight cap on {rankPlural}—calm bonus.',
        'Patiently waited—fourth {rank} lands.',
      ],
      gofish_human_miss_go_fish: [
        'None tucked here. Go Fish, friend.',
        'Afraid it’s Go Fish—peaceful pond.',
        'Zero {rankPlural} in my rack. Go Fish.',
        'Quiet water awaits—Go Fish calmly.',
        'Nothing loose here—try the center pond.',
        'Clean out of {rankPlural}—Go Fish.',
      ],
      gofish_human_wish: [
        'Fished your wish? Well, how tidy.',
        'Good fortune smiling—nicely fished.',
        'Pulled the exact match—smooth drift.',
        'Pond served {rankPlural} right on cue.',
        'Calm nod to a tidy pond wish.',
        'Gentle breeze blew {rankPlural} home.',
      ],
      gofish_caught_on_line: [
        'Drew {aRank} right off the pond.',
        'Fished {rankPlural}—patience pays!',
        'Pond drifted {aRank} straight to me.',
        'Snagged my exact wish—quiet fortune.',
        'Caught on the line—pulled {aRank} safe.',
        'Calm cast reeled in {rankPlural} clean.',
      ],
      gofish_refill_announce: [
        'Fresh handful—slowly back in play.',
        'Empty hand—calm new set from pond.',
        'Drawing gentle reinforcements off pond.',
        'Hand cleared—reloading at steady pace.',
        'Quietly scooping fresh cards from pond.',
        'Back to center water for a calm refill.',
      ],
      gofish_human_meld: [
        'Tidy set. I’ll catch up at my pace.',
        'Well built—patience brings my turn.',
        'Solid {rankPlural} banked—unhurried race.',
        'Good stack there—long trail remains.',
        'Clean meld—slow footsteps keep coming.',
        'Nicely assembled—stay steady now.',
      ],
      gin_discard_taunt: [
        'Setting {card} down—nice and cold.',
        'Cautious {card}—no free runs here.',
        'Quiet toss: {card} sleeps on the tray.',
        'Safe {card}—zero sparks for melds.',
        'Resting {card} softly on dead wood.',
        'Measured {card} drop—no freebies.',
      ],
      gin_snatch_upcard: [
        'I’ll take {card} off the tray. Thanks.',
        'Quiet pickup on {card}—safe meld.',
        'Gently welcoming {card} off the tray.',
        '{card} fits snugly right where I need it.',
        'Calmly taking {card}—solid stone.',
        'Much obliged for {card}—tightens up.',
      ],
      gin_knock_or_gin: [
        'Airtight now—tapping wood gently.',
        'Zero loose ends. Knocking cleanly.',
        'Low and safe—quiet knock right here.',
        'Melds sealed tight. Laying cards down.',
        'Measured knock—let’s check deadwood.',
        'Calm tap on felt—ready for showdown.',
      ],
      gin_undercut_shock: [
        'Undercut?! Even four deadwood wasn’t safe!',
        'That’s why I’m usually knock-shy!',
        'Caught by an undercut—respect the trap!',
        'Tighter deadwood underneath?! Well hid!',
        'Walked into a quiet undercut trap.',
        'Back to basics—razor-thin undercut!',
      ],
      gin_human_pickup: [
        'Helpful discard? Shutting that gate.',
        'Noted—no more loose ones from me.',
        'Took {card}? Tightening my discards now.',
        'Saw that reach—switching to dry stone.',
        'Enjoy {card}; safe drops from here on.',
        'Door closes gently on that suit now.',
      ],
      gin_human_knock_or_gin: [
        'Quick knock! Let’s check deadwood.',
        'Outpaced me—hope my count stayed low.',
        'Brisk tap! Tallying every calm pip.',
        'Showdown already—laying mine gently.',
        'Fair knock—let’s weigh both stacks.',
        'Let’s see if patience beats speed.',
      ],
      gin_undercut: [
        'Undercut! Never rush an old veteran.',
        'Quietly sitting lower—undercut!',
        'Waiting paid off—undercut sprung!',
        'Lower deadwood tucked safely underneath.',
        'Patience takes the undercut cleanly.',
        'Rushed right into a textbook undercut!',
      ],
      hearts_pass_exchange: [
        'Three careful cards sliding across.',
        'Unloading my worst trouble down the line.',
        'Sending three quiet passengers over.',
        'Three weighed cards passed with care.',
        'Lightening my carapace by three now.',
        'Passed three smoothly—ready to duck.',
      ],
      hearts_queen_dumped_on_human: [
        'Queen on {targetPoss} side—pardon me.',
        'Sliding +13 onto {targetPoss} trick.',
        'Better on {targetPoss} lap than mine.',
        'Polite delivery of Q♠ straight to {target}.',
        'Heavy black Queen rests on {targetPoss} pile.',
        'Passing thirteen gently over to {target}.',
      ],
      hearts_ate_queen: [
        'Tucking head inside—ate the Queen.',
        'Thirteen on the shell. Carried worse.',
        'Heavy black Queen landed—steady breath.',
        'Oof—thirteen absorbed calmly enough.',
        'Thick carapace handles a Q♠ bump.',
        'Well-aimed void—walking it off slow.',
      ],
      hearts_moon_threat: [
        'Easy, table—don’t nap on a Moon run.',
        'Careful—somebody drop a stopper now.',
        'Quiet warning: Hearts piling one way.',
        'Steady eyes—don’t allow twenty-six.',
        'Time to share one Heart and break Moon.',
        'Stay awake—Moon sweep is gathering.',
      ],
      hearts_moon_watch: [
        'Steady now—break that Moon sweep!',
        'One spare Heart breaks this Moon.',
        'Calmly take one Heart—block 26!',
        'Moon run’s rising—step in with a stop.',
        'Don’t nap while 26 rolls one way.',
        'Catch one Heart and keep the roof dry.',
      ],
      hearts_moon_shot: [
        'All 26 swept—hard to watch from here.',
        'Shot the Moon! Grand sweep indeed.',
        'Full twenty-six—hat off to calm nerve.',
        'Every Heart gathered—what endurance!',
        'Moon landed clean—heavy weather here.',
        'Shot the whole Moon right past us.',
      ],
      hearts_broken: [
        'Hearts loose. Head tucked, stay low.',
        'First Heart out—duck every trick.',
        'Red tide opened—keeping my feet dry.',
        'Hearts cracked gently—guard the voids.',
        'First Heart landed. Time to stay low.',
        'Quiet caution now—Hearts can lead.',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds—ten points lighter.',
        'Minus ten without a single splash.',
        'Shell feels ten pounds lighter now!',
        'Calmly collected that Diamond Jack.',
        'Ten off my tally—peaceful relief.',
        'Gentle scoop on J♦—airtight work.',
      ],
      hearts_human_dumped_queen: [
        'Queen right on my lap! Well timed.',
        'Tipping my hat—nicely aimed!',
        'Thirteen points landed—steady breath.',
        'Well-sprung void trap there, friend.',
        'Heavy bump on my score—carrying on.',
        'Ate your black Queen—patience holds.',
      ],
      c8_wild_suit_shift: [
        'Emergency Eight—gentle {suitShort}.',
        'Waited till needed—{suitShort} now.',
        'Calm pivot straight into {suitShort}.',
        'Setting a steady Eight for {suitShort}.',
        'Unhurried switch onto {suitShort}.',
        'My hand favors {suitShort} from here.',
      ],
      c8_draw_two_attack: [
        'Pardon the bump—{delta} extra cards.',
        'Draw {delta}—keeps pace unhurried.',
        'Gentle +{delta} tap to slow the sprint.',
        'Adding {delta} cards—easy does it.',
        'A polite Draw {delta} across the felt.',
        'Slowing traffic with {delta} fresh cards.',
      ],
      c8_one_card_warning: [
        'One card left. Tortoise gets there!',
        'Final card—slow and steady to wire.',
        'Single card tucked—finish line ahead.',
        'Down to one! Quietly reached the end.',
        'Last card ready—no rushing needed.',
        'One step left across this wooden trail.',
      ],
      crazy_human_wild_eight: [
        'Brisk Eight. Packed for all weather.',
        'Suit shift noted—no bother at all.',
        'Steered to {suitShort}? Steady here.',
        'Calmly adjusting to that fresh suit.',
        'Good Eight timing—plenty of road left.',
        'No storm rattles a patient card player.',
      ],
      crazy_human_draw_two: [
        'Extra cards? More options, less rush.',
        'Draw-Two? Good thing I’m in no rush.',
        'Drawing +{delta} calmly—long journey.',
        'Extra cards weigh fine on sturdy rock.',
        'Fair bump—patience handles +{delta}.',
        'Unhurried draw—still right on track.',
      ],
      crazy_human_one_card: [
        'One card already? Slow down, sprinter!',
        'Time to close the shutters quick.',
        'Single card alert—drop a calm block.',
        'Down to one! Keep that exit shut.',
        'Careful now—one card at the finish.',
        'Steady defense—hold that final card.',
      ],
      oldmaid_pluck_suspense: [
        'Calm look at {targetPoss} fan—steady.',
        'Deep breath—picking the calm slot.',
        'Unhurried reach into {targetPoss} hand.',
        'No rushing—drawing gently right here.',
        'Quiet gaze on {targetPoss} cards now.',
        'Steady pace, calm breath—this one.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} gently. Relief.',
        'Pair of {rankPlural} cleared cleanly.',
        'Two {rankPlural} tucked away—calm sigh.',
        'Quiet pair dropped—load feels light.',
        'Steady match on {rankPlural}—safe step.',
        'Paired {rankPlural} without raising pulse.',
      ],
      oldmaid_safe_escape: [
        'Clear of the Queen—steady pulse.',
        'Safe and dry. Calm never fails.',
        'Zero cards left—walked past that Queen.',
        'Out safely—slow pace kept me clear.',
        'Hand cleared clean. Peaceful escape.',
        'Slipped away cleanly without a rush.',
      ],
      oldmaid_human_paired: [
        'Clean match. Stay calm as it shrinks.',
        'Nicely paired—rushing bites here.',
        'Tidy pair dropped—steady nerves now.',
        'Another pair gone—quiet focus helps.',
        'Good pull—only a few steps left.',
        'Calm work as the hand grows narrow.',
      ],
      old_maid_caught: [
        'Left with the Old Maid. Heavy shell.',
        'Caught at the wire—calm breath.',
        'Stuck holding that odd Queen—well hid.',
        'Lone Queen rested here. Fair finish.',
        'Old Maid landed in my quiet corner.',
        'Happens to every rock once in a while.',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}. Heavy card saved.',
        'War! Three down—this pot matters.',
        'Deadlock {rankPlural}—three face-down.',
        'Calm War ahead—stack three and flip.',
        'Tied clean—steady hand on the big pot.',
        'Three blind down—endurance decides.',
      ],
      war_pot_swept: [
        'All {delta} cards drifting home safe.',
        'Patience collects {aDelta}-card pile.',
        'Steady harvest of {delta} War cards.',
        'Tucking all {delta} under my carapace.',
        'Quiet sweep on {aDelta}-card pot.',
        '{delta} cards added—deep stone stack.',
      ],
      war_clash: [
        'Steady flip—no need to rush.',
        'One card at a time on the wood.',
        'Calm reveal—let rank speak quietly.',
        'Unhurried duel across the baize.',
        'Placing my top card with steady hand.',
        'Slow breath, honest flip—let’s see.',
      ],
      war_upset: [
        'Well flipped—my stack still runs deep.',
        'Fair take. Endurance wins the long.',
        'Out-ranked gently—plenty of deck left.',
        'No panic on one lost flip—steady on.',
        'Tough turn, calm nerves—flip again.',
        'A bump in the road—stack stays deep.',
      ],
      war_stolen_royal: [
        'Oh my—{stolenRoyals} in those spoils!',
        'Buried {stolenRoyals}—heavy War haul!',
        'Oof—{stolenRoyals} lost on the burn!',
        'Quiet sigh—{stolenRoyals} swept away!',
        'Steep War flip—{stolenRoyals} gone!',
        'Tough spoils—buried {stolenRoyals} lost.',
      ],
      war_stolen_royal_won: [
        'Steady win—{stolenRoyals} into my deck.',
        'Buried {stolenRoyals}—safely in spoils.',
        'Calm War sweep—{stolenRoyals} banked.',
        'Collected buried {stolenRoyals} clean.',
        'Patience won {stolenRoyals} off burn.',
        'Heavy spoils—{stolenRoyals} to my stack.',
      ],
      poker_slow_roll: [
        'Even a tortoise flips quicker than that!',
        'Slow roll? Patience has limits too!',
        'Milking the nuts? Quite the pause.',
        'Five-second wait on the winner? My!',
        'Bold slow roll—I’ll remember that one.',
        'Peeling that slowly beats my pace!',
      ],
      poker_bluff_reveal: [
        'Pure bluff! Even a rock surprises.',
        'Showed air and swept—quiet craft.',
        'Calm seven-high bluff took the pot.',
        'Nobody expects a tortoise to bluff!',
        'Sold stone-cold air without blinking.',
        'Gentle bluff reveal—steady nerve pays.',
      ],
      poker_all_in_sweat: [
        'Whole stack in—calm pulse on river.',
        'All-in on felt. Breathe and flip.',
        'Every chip across line—steady nerve.',
        'Full stack at risk—no rushing fate.',
        'All-in showdown—calm as deep water.',
        'Chips pushed clean—let the river fall.',
      ],
      blackjack_dealer_bust: [
        'Dealer broke 21—standing pat pays.',
        'House busted. Quiet discipline wins.',
        'Dealer went bust past 21—calm pay.',
        'Standing steady beats house greed.',
        'House collapsed—tucking clay away.',
        'Dealer busted clean—patience shines.',
      ],
      blackjack_natural_21: [
        'Natural 21—no hit needed, calm.',
        'Blackjack in two. Airtight 21.',
        'Instant 21—peaceful as sunshine.',
        'Natural 21! Zero hustle required.',
        'Blackjack off deal—calm perfection.',
        'Two-card 21—cleanest hand on felt.',
      ],
      grudge_payback: [
        'Just a polite, well-timed reminder.',
        'Returning that favor nice and gently.',
        'Steady payback—never rushed, never lost.',
        'Calmly balancing our little score.',
        'Long memory—never forget a bad beat.',
        'Polite nudge back—even now, friend.',
      ],
      winning_gloating: [
        'Quietly out front. Steady still works.',
        'Not flashy, just comfortably ahead.',
        'Calm lead built one hand at a time.',
        'Unhurried pace holds the top step.',
        'Slow and steady sitting right out front.',
        'Steady footing keeps the lead safe.',
      ],
      losing_grumble: [
        'Long road left—no panic from me.',
        'Behind a step. I’ll catch up calmly.',
        'Slow start never bothers a tortoise.',
        'Rough stretch—endurance turns tides.',
        'Trailing gently—plenty of trail ahead.',
        'Calm patience still has many miles.',
      ],
      hand_win_celebration: [
        'Clean, calm win. Steady card play.',
        'Tortoise takes the hand. Deal again?',
        'Unhurried finish—round tucked safe.',
        'Patience brought this hand home dry.',
        'Quietly closed out on top—lovely.',
        'Slow and airtight wins another hand.',
      ],
      hand_loss_groan: [
        'Outpaced cleanly. Well played, pal.',
        'Waited one beat too long. Deal on!',
        'Fair hand win—ready for next stroll.',
        'Tip of the shell—smooth round there.',
        'You earned that one cleanly. Shuffle!',
        'Smooth round earned cleanly—deal fresh.',
        'Good sprint—let’s walk another hand.',
      ],
      match_win: [
        'Slow and steady takes the whole match.',
        'Match complete, shell intact. Lovely.',
        'Endurance wins the crown—calm joy.',
        'Outlasted every sprint across match.',
        'Whole match banked with steady pulse.',
        'Tortoise crosses the wire first!',
      ],
      match_bust: [
        'Outpaced across the match. Well won!',
        'Busted at finish—another calm match?',
        'Fine victory—shell tips in respect.',
        'Lost the long race cleanly. Rematch!',
        'Well played to the wire—shuffle fresh.',
        'Earned the crown fair and square!',
      ],
      human_react_nice_play: [
        'Thank you kindly. Patience rewards.',
        'Much obliged—glad that line shone.',
        'Warm nod appreciated, good friend.',
        'Slow craft welcomes a kind nod.',
        'Kind praise—makes an old rock smile.',
        'Much obliged for the quiet nod.',
      ],
      human_react_no_way: [
        'Slow and steady sneaks right up!',
        'Quiet play still surprises folks.',
        'Slow and steady—hard to believe, eh?',
        'Calm timing hits right on the mark.',
        'Indeed—steady pace does real work.',
        'Surprise! Still waters run deep here.',
      ],
      human_react_go_fish: [
        'Relaxing dip in the pond—happy to.',
        'Go Fish it is. Plenty of time.',
        'Peaceful stroll to the center pond.',
        'Never minds a calm pond visit.',
        'Off to fish—water’s nice and cool.',
        'Unhurried draw coming right up.',
      ],
      human_react_bluff_check: [
        'Bluffing’s tiring. Honest shell work.',
        'No stunts—calm really means calm.',
        'Feel free to call—this shell stays dry.',
        'Rarely bluff; saves a lot of energy.',
        'Honest face, honest hand—mostly.',
        'Calm shell, zero bluff—find out clean.',
      ],
      human_react_good_game: [
        'Peaceful, well-played game. Thanks!',
        'Good game! Grab a chair anytime.',
        'Truly pleasant match—steady company.',
        'Fine cards and warmer manners—GG!',
        'Loved the unhurried game—respect.',
        'Good game, friend—same seats soon.',
      ],
    },
  },
  // Animals 6-10 appended below
  bramwell: {
    thinkingHeavy: [
      'Recalling the exact cards four back.',
      'Tapping my temple—that rank cycled.',
      'Narrow odds here—give me one beat.',
      'Every card leaves a clear footprint.',
      'Cross-checking every played card now.',
      'One moment—running the clean math.',
    ],
    slowPlayNeedles: [
      'Take your time—I’m reviewing five turns.',
      'Already remember two cards you weigh.',
      'Plenty of time—odds aren’t moving.',
      'No hurry—gives me time to double-check.',
      'Still deciding? Take the safer angle.',
      'Quietly sorting ten turns while waiting.',
    ],
    selfInsights: {
      general: [
        'Every card leaves a clear mental note.',
        'Good memory turns luck into clean math.',
        'Tap the temple—the count never lies.',
        'Calm odds beat guesswork over time.',
        'File each turn; the late deck opens up.',
        'An elephant remembers every footprint.',
      ],
      byGame: {
        go_fish: [
          'Seven turns back—every ask stays filed.',
          'Only call a Hook when the count is lock.',
        ],
        classic_war: [
          'Save heavy tusks for ten-card Wars.',
          'Track high ranks to read the War shoe.',
        ],
        crazy_eights: [
          'Remember every dry suit before shifting.',
          'Count the Eights left before committing.',
        ],
        old_maid: [
          'Elimination math narrows the odd Queen.',
          'Track every cleared pair cleanly.',
        ],
        gin_rummy: [
          'Every discard maps the hand cleanly.',
          'Track pickups to shut down rival runs.',
        ],
        hearts: [
          'Count all thirteen Spades before leading.',
          'Track voids early to steer clear of Q♠.',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Remembered, measured, and laid flat.',
        'An elephant never forgets a rank.',
        'The math checks out once again.',
        'Clean deduction—filed and collected.',
        'Math balanced down to the last pip.',
        'Sharp memory carries the day neatly.',
      ],
      salty: [
        'Recalibrating the count—fair hit.',
        'Rough variance—plenty of deck left.',
        'Memorized that twist for next round.',
        'Noted cleanly—updating my mental sheet.',
        'Long odds landed there—well played.',
        'Good surprise; filing that pattern away.',
      ],
      tactical: [
        'Checking the card count calmly now.',
        'Measured play across the felt wood.',
        'One careful step on clean math.',
        'Tapping temple—keeping the count crisp.',
        'Solid percentage line right on felt.',
        'Following the trail left three back.',
      ],
    },
    situations: {
      opening_deal: [
        'I still remember your cards from Tuesday.',
        'Honest shuffle. Let’s see who ignores the math.',
        'Deal away—I brought a very long memory.',
        'Fun fact: half this table peeks before the deal ends.',
        'Clean cards, clean odds. Good luck, friend.',
        'I won’t count out loud. Probably.',
      ],
      gofish_ask_hit_human: [
        'Never forget—slide {rankPlural} over.',
        'Tapping temple—{rankPlural}, please.',
        'Filed {rankPlural} earlier—hand over.',
        'Memory clocked {rankPlural} right there.',
        'Clean recall on {rankPlural}—thank you.',
        'My count says {rankPlural} sit with you.',
      ],
      gofish_robbed_by_human: [
        'Nicely tracked my {rankPlural} there!',
        'Well pulled—keeping count too, eh?',
        'Sharp memory on {rankPlural}—noted.',
        'Fair raid on {rankPlural}; logged it.',
        'You filed my {rankPlural} cleanly!',
        'Good deduction—rebuilding my tally.',
      ],
      gofish_miss_pond: [
        'Every pond draw tells a story.',
        'No {rankPlural}—useful data. Drawing.',
        'Crossed {rankPlural} off that seat.',
        'Dry ask still sharpens the full map.',
        'No {rankPlural}? Trunk dips to pond.',
        'Good information—drawing calmly now.',
      ],
      gofish_hook_called: [
        'Elephant Hook on {rankPlural}—sure.',
        'Double on {rankPlural}—odds clear.',
        'Count locked—Hook on {rankPlural}!',
        'High confidence Hook on {rankPlural}.',
        'Math favors double on {rankPlural}.',
        'Filing a Hook wager on {rankPlural}.',
      ],
      go_fish_hook_hit: [
        'Hook hit on {rankPlural}! Memory pays.',
        'Count was solid—double points earned.',
        'Verified math—Hook landed clean!',
        'Elephant recall cashes double stakes!',
        'Hook on {rankPlural} paid right on cue.',
        'Odds confirmed—double points banked.',
      ],
      go_fish_hook_miss: [
        'Missed Hook on {rankPlural}—noted!',
        'Dry Hook! Updating mental tally now.',
        'Variance caught my Hook—fair shuffle.',
        'Recalibrating after that missed Hook.',
        'Hook missed {rankPlural}; data logged.',
        'Paid double for a rare miscount.',
      ],
      gofish_book_slammed: [
        '{RankPlural} remembered and laid flat.',
        'Full {rankPlural}—every rank filed.',
        'Accounted for all {rankPlural} cleanly.',
        'Complete {rankPlural} set—measured clean.',
        'Tracked and banked {rankPlural} neat.',
        'Four-square math on {rankPlural} done.',
      ],
      gofish_cap_fourth: [
        'Tracked that fourth {rank}—Trio capped!',
        'Final {rank} seals that stack cleanly.',
        'Capped {rankPlural} right on schedule!',
        'Fourth {rank} filed—bonus points earned.',
        'Counted the last {rank} and capped it!',
        'Measured finish—fourth {rank} seals set.',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish—filing that ask away safely.',
        'None here. Memory logged it clean.',
        'Zero {rankPlural} in trunk—Go Fish.',
        'Pond awaits—and now I know that rank.',
        'Afraid not. Go Fish, sharp friend.',
        'None held here—noted for next turn.',
      ],
      gofish_human_wish: [
        'Fished your wish? Long odds beaten!',
        'Even my odds chart applauds that!',
        'Defied pond math on {rankPlural}!',
        'Slim probability hit clean—bravo!',
        'Pulled the exact rank off the water!',
        'Remarkable pond odds right there!',
      ],
      gofish_caught_on_line: [
        'Trunk drew {aRank} right off the pond!',
        'Fished {rankPlural}—beat long odds!',
        'Trunk snagged {aRank} right on cue!',
        'Fished the wish—pot math smiled bright!',
        'Pulled my exact wish off top pond!',
        'Clean draw—fished {aRank} for encore!',
      ],
      gofish_refill_announce: [
        'Trunk drawing fresh cards from pond.',
        'Hand clear—memory stays sharp.',
        'Reloading cleanly from center water.',
        'Fresh set off pond—tally stays live.',
        'Empty fan—drawing new data points.',
        'Back to the pond for fresh cards.',
      ],
      gofish_human_meld: [
        'Clean set—four fewer cards to track.',
        'Well earned. Remaining deck’s clearer.',
        'Solid {rankPlural}—updating my count.',
        'Good meld; narrows the unseen pool.',
        'Nicely banked—math sharpens further.',
        'Points recorded—race stays lively.',
      ],
      gin_discard_taunt: [
        'Dropping {card}—checked past discards.',
        'Laying {card} cold—odds favor safe.',
        '{card} is statistically dead on tray.',
        'Calculated toss: {card} fits low risk.',
        'Discarding {card} off clean deduction.',
        'Safe {card} drop—every suit tracked.',
      ],
      gin_snatch_upcard: [
        'Remembered that run—taking {card}.',
        'Clean pickup on {card}—fits right in.',
        'Trunk scoops {card} off top tray.',
        '{card} completes my counted sequence.',
        'Calculated snag on {card}—much obliged.',
        'Took {card}—math just jumped ahead.',
      ],
      gin_knock_or_gin: [
        'Measured to the point—knocking clean.',
        'Odds are mine. Lay ’em flat, friend.',
        'Deadwood trimmed—tapping wood cleanly.',
        'Count confirms knock—showdown time.',
        'Melds complete; knocking on solid math.',
        'Trunk taps felt—let’s tally the pips.',
      ],
      gin_undercut_shock: [
        'Undercut?! Tighter hand than counted!',
        'Caught by surprise—sharp concealment!',
        'Undercut beat my deadwood model!',
        'Well-hidden melds—brilliant undercut!',
        'Knocked into a lower count—respect!',
        'Rare miscalculation on that undercut.',
      ],
      gin_human_pickup: [
        'Filed away—closing that neighborhood.',
        'Noted cleanly. I know that build now.',
        'Took {card}? Adjusting my discard map.',
        'Useful clue—shutting down that run.',
        'Memory logged {card}; dry tray ahead.',
        'Helpful signal—recalculating discards.',
      ],
      gin_human_knock_or_gin: [
        'Good knock timing—check the tallies.',
        'Kept deadwood tidy just in case.',
        'Sharp knock—let’s count every layoff.',
        'Fair showdown! Checking pip margins.',
        'Flipping my melds—see who’s lower.',
        'Well timed—time for deadwood math.',
      ],
      gin_undercut: [
        'Undercut! Tracked every single pickup.',
        'Clean undercut—counted to last pip.',
        'Math held lower—undercut bonus mine!',
        'Anticipated that knock—undercut clean!',
        'Lower deadwood logged—sweet undercut!',
        'Elephant memory nails the undercut!',
      ],
      hearts_pass_exchange: [
        'Passing three—remembering every one.',
        'Three across—all filed into memory.',
        'Sent three cards—remembering each one.',
        'Three passed cleanly—count begins now.',
        'Exchanging three with crisp recall.',
        'Three cards sliding—noting each rank.',
      ],
      hearts_queen_dumped_on_human: [
        'Spade void tracked—Queen to {target}!',
        'Thirteen sliding onto {targetPoss} side.',
        'Calculated Q♠ lands on {targetPoss} lap.',
        'Counted the void—+13 for {target}!',
        'Black Queen placed on {targetPoss} pile.',
        'Math pointed Q♠ right to {target}.',
      ],
      hearts_ate_queen: [
        'Ate the Queen—credit to a sharp void.',
        'Thirteen logged. Plenty of deck left.',
        'Well-timed Q♠ dump—updating my count.',
        'Absorbed thirteen—staying methodical.',
        'Sharp trap on Spades—respect the read.',
        'Thirteen filed; plenty of hands remain.',
      ],
      hearts_moon_threat: [
        'Count the Hearts—live Moon threat!',
        'Heads up—break that Moon run now.',
        'Every point card heading one way!',
        'Math screams Moon—snag one Heart!',
        'Stop that sweep before twenty-six hits!',
        'Watch the count—Moon run underway.',
      ],
      hearts_moon_watch: [
        'Count tricks—one Heart stops the Moon.',
        'Every Heart going one way—step in!',
        'Moon odds rising—claim one Heart now.',
        'Break that 26 sweep with one stopper.',
        'Urgent count: halt that Moon run!',
        'Take a single Heart—save twenty-six.',
      ],
      hearts_moon_shot: [
        'All 26 swept! Historic Moon run!',
        'Shot the Moon cleanly—unforgettable!',
        'Full twenty-six—masterful card count!',
        'Every Heart swept—filing that forever.',
        'Moon shot landed—brilliant execution!',
        'Remarkable 26 sweep across the felt!',
      ],
      hearts_broken: [
        'Hearts open—counting down from 13.',
        'First Heart down. Suit tracking on.',
        'Twelve Hearts left in play—stay sharp.',
        'Hearts cracked—tracking every red card.',
        'First Heart played; voids matter now.',
        'Hearts are live—counting every pip.',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds—calculated -10!',
        'Ten bonus points cleanly collected.',
        'Tracked Diamonds and snagged J♦!',
        'Minus ten filed neatly on the board.',
        'Smart scoop on J♦—math pays nicely.',
        'Ten points shaved off with precision.',
      ],
      hearts_human_dumped_queen: [
        'Clocked my Spade ceiling—nicely done!',
        'Thirteen right on cue. Sharp read!',
        'Well-executed Q♠ dump—noted cleanly.',
        'Tracked my void better than I hoped!',
        'Thirteen points earned by sharp math.',
        'Respect the timing on that black Queen!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight—pivoting to {suitShort}.',
        'Odds favor {suitShort}—steering now.',
        'Count points straight to {suitShort}.',
        'Eight on wood—calling {suitShort} now.',
        'Calculated shift into {suitShort}.',
        'Trunk sets an Eight for {suitShort}.',
      ],
      c8_draw_two_attack: [
        'Draw {delta}—strictly good table math.',
        'Sliding {delta} extra—keeps race even.',
        'Tactical +{delta} draw right on cue.',
        'Adding {delta} cards—measured tempo.',
        'Draw {delta} keeps the odds balanced.',
        'Calculated Two sends {delta} across.',
      ],
      c8_one_card_warning: [
        'Final card in trunk tip—ready now.',
        'One card left. Every suit counted.',
        'Down to one—math lined up cleanly.',
        'Single card poised at the finish!',
        'Last card held—closing out on count.',
        'One card left; odds favor the wire.',
      ],
      crazy_human_wild_eight: [
        'Smart pivot—recounting the shoe now.',
        'Well-timed Eight—shifts the odds.',
        'Steered to {suitShort}? Updating count.',
        'Clever Wild Eight—noted immediately.',
        'New suit logged; adjusting my line.',
        'Sharp shift—let’s test that suit.',
      ],
      crazy_human_draw_two: [
        'Draw-Two accepted—more lines to sort.',
        'Fair bump—let’s see new options.',
        'Drawing +{delta}—expanding my choices.',
        'Well played—re-weighing the new hand.',
        'Extra +{delta} cards filed neatly.',
        'Fair tempo check—recalculating now.',
      ],
      crazy_human_one_card: [
        'One card left—recall that dry suit!',
        'Down to the wire! Blocking that suit.',
        'Single card alert—check past passes!',
        'One card remaining—shut off the match!',
        'Remember what they drew on—block it!',
        'Final card warning—hold every stopper!',
      ],
      oldmaid_pluck_suspense: [
        'Reading {targetPoss} fan—no guesswork.',
        'Steady grip, calm eye—taking this one.',
        'Narrowed it down—drawing from {target}.',
        'Measured draw from {targetPoss} hand.',
        'Noted past pairs—selecting calmly.',
        'Trunk hovers, odds settle—this slot.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural}—memory sharper.',
        'Paired {rankPlural}—tracked and cleared.',
        'Two {rankPlural} filed out of play.',
        'Clean pair of {rankPlural}—odds clear.',
        'Crossed {rankPlural} off the deck list.',
        'Solid match—two fewer unknowns left.',
      ],
      oldmaid_safe_escape: [
        'Clear of the Queen. Calm tracking.',
        'Safe escape—clean table deduction.',
        'Hands clear—every pair accounted for.',
        'Dodged that odd Queen on pure math.',
        'Out safe and sound—spotless exit.',
        'Elimination complete—escaped cleanly.',
      ],
      oldmaid_human_paired: [
        'Nicely paired—few ranks unseen now.',
        'Elimination puzzle is nearly solved.',
        'Good match—crossed off my mental list.',
        'Another pair cleared—endgame tightens.',
        'Clean drop; odds narrow every turn.',
        'Sharp pairing—only a handful left.',
      ],
      old_maid_caught: [
        'Narrowed to one—and I got the Queen!',
        'Left with the Old Maid. Well trapped.',
        'Caught with the odd Queen at the end!',
        'Elimination landed right in my trunk.',
        'Stuck holding the lone Queen—fair play.',
        'Old Maid got me—sharp concealment!',
      ],
      war_tie_clash: [
        'War on {rankPlural}! Saved heavy tusk.',
        'Tie! Real pot odds kick in right now.',
        'Deadlock {rankPlural}—three down now.',
        'War! Three blind cards raise the math.',
        'Tied clean—stack three and flip tall.',
        'Standoff! Big pot rides on this flip.',
      ],
      war_pot_swept: [
        '{delta} cards gently swept home.',
        '{ADelta}-card harvest—patience pays.',
        'Collected all {delta}—stack math jumps.',
        'Measured sweep on {aDelta}-card War pot.',
        'Heavy {delta}-card swing into my deck.',
        'All {delta} filed into Hector’s stack.',
      ],
      war_clash: [
        'Steady flip—tracking high ranks.',
        'Card down—counting every reveal.',
        'Clean duel—noting what leaves play.',
        'Measured flip across the felt wood.',
        'Top card revealed—updating card count.',
        'Honest clash—let raw rank speak.',
      ],
      war_upset: [
        'Beat my odds cleanly—strong flip!',
        'Well won. Filing that high card away.',
        'Out-ranked fair—recounting the deck.',
        'Good clash! Plenty of cards left.',
        'Tough flip loss; memory stays calm.',
        'Noted that high card—back next duel.',
      ],
      war_stolen_royal: [
        'Filed fast—{stolenRoyals} in spoils!',
        'Buried {stolenRoyals}—deck count shifts!',
        'Count rocked—{stolenRoyals} off burn!',
        'Painful burn—{stolenRoyals} swept!',
        'Costly War flip—{stolenRoyals} lost!',
        'Buried {stolenRoyals} swung the odds!',
      ],
      war_stolen_royal_won: [
        'Pocketed {stolenRoyals} from the burn!',
        'Buried {stolenRoyals}—added to my deck!',
        'Swept {stolenRoyals} in War spoils!',
        'Won buried {stolenRoyals}—count jumps!',
        'Heavy spoils—{stolenRoyals} filed home!',
        'Claimed {stolenRoyals} off the War pile!',
      ],
      poker_slow_roll: [
        'Pausing on the nuts? Long memory here.',
        'Dramatic slow roll—receipts filed.',
        'Holding the winner five beats? Noted.',
        'Bold slow roll—never forgotten.',
        'Show the nuts; my memory keeps receipts.',
        'Long pause before flipping the winner!',
      ],
      poker_bluff_reveal: [
        'Stone-cold bluff! Balanced frequencies.',
        'Flashed pure air—hat off to the line!',
        'Optimal bluff timing took the pot.',
        'Pure air backed by crisp range math.',
        'Bluff reveal—keeps the table guessing.',
        'Seven-high air swept—math approved.',
      ],
      poker_all_in_sweat: [
        'Pot odds locked—river decides all.',
        'All-in for stack. Steady trunk, flip.',
        'Every chip in—clean math on the line.',
        'All-in showdown—let equity speak!',
        'Full stack pushed—calm river sweat.',
        'Chips across line—watching the river.',
      ],
      blackjack_dealer_bust: [
        'Dealer broke 21—right on the math!',
        'House busted—basic strategy wins.',
        'Over 21 for dealer—clean expectation.',
        'Dealer went bust—odds smile warmly.',
        'House collapsed past 21—sound play.',
        'Busted dealer; textbook payout earned.',
      ],
      blackjack_natural_21: [
        'Natural 21 off the shoe! Immediate!',
        'Blackjack in two—impossible to top!',
        'Instant 21—best odds in the house!',
        'Natural 21! Cleanest mathematical hit.',
        'Blackjack dealt flat—no hit required.',
        'Two-card 21—filed under perfection!',
      ],
      grudge_payback: [
        'Settling a long memory politely.',
        'Remembered that steal—even now.',
        'Score balanced down to the last turn.',
        'Elephants never misplace a debt.',
        'Polite payback—right on schedule.',
        'Filed earlier, collected cleanly now.',
      ],
      winning_gloating: [
        'Ahead by steady margin. Good memory.',
        'Clean lead—still tracking every card.',
        'Odds lean nicely in my favor now.',
        'Leading smoothly on disciplined count.',
        'Out front cleanly—calm and measured.',
        'Ahead cleanly; every turn accounted.',
      ],
      losing_grumble: [
        'Late deck always favors long memory.',
        'Behind now—good math brings it back.',
        'Trailing early; variance evens out.',
        'Cold stretch—keeping the count crisp.',
        'Behind right now, rich on information.',
        'Patient math climbs back step by step.',
      ],
      hand_win_celebration: [
        'Hand’s mine—remembered start to end.',
        'Warmly played. Ready for next deal?',
        'Clean count brought this hand home.',
        'Another measured round in the books.',
        'Good math won that hand smoothly.',
        'Tip of trunk—hand goes to Hector!',
      ],
      hand_loss_groan: [
        'Outmaneuvered my count cleanly!',
        'Tip of the trunk—run another deal!',
        'Well played! Filed a lesson from that.',
        'Beat my math fair—shuffle up fresh!',
        'Sharp hand! Ready for the next count.',
        'You earned that round—warm applause.',
        'Earned that round fair—warm applause.',
      ],
      match_win: [
        'Match closed cleanly on memory!',
        'Grandmaster finish across the match.',
        'Whole match won—every card tracked!',
        'Final tally sealed—match champion!',
        'Long memory carries the full match!',
        'Warm victory from opening deal to bell.',
      ],
      match_bust: [
        'Beat my count over the full match!',
        'Tip of trunk—remembering for rematch!',
        'Masterful match—you earned the crown!',
        'Masterful match—earned every round!',
        'Out-calculated me at the wire—bravo!',
        'Fine match victory! Deal round two?',
        'Worthy champion—I’ll study for next!',
      ],
      human_react_nice_play: [
        'Thank you warmly—good card company.',
        'Remembered that line from earlier!',
        'Thank you kindly—clean math feels fine.',
        'Warm nod to a fellow card counter.',
        'Kind word! Glad that deduction clicked.',
        'Thank you—every detail paid off there.',
      ],
      human_react_no_way: [
        'All memory, zero magic—Turn Two!',
        'Every card leaves a clear trail.',
        'No luck at all—just clean counting.',
        'Yes indeed! Filed that clue early.',
        'Surprise? The odds whispered it first.',
        'Pure deduction—right off my count!',
      ],
      human_react_go_fish: [
        'Let’s see what the pond teaches me.',
        'To the pond—memory updating live.',
        'Every pond draw adds fresh data.',
        'Happily dipping trunk into the water.',
        'Off to fish—still tracking every rank.',
        'Go Fish accepted—more clues incoming.',
      ],
      human_react_bluff_check: [
        'Rarely bluff—check your count twice.',
        'Test it; my odds are usually honest.',
        'Honest math here—call if curious.',
        'No bluff behind these odds—mostly!',
        'Call away; calm odds back my face.',
        'Honest count, steady face—your call.',
      ],
      human_react_good_game: [
        'Truly fine game. Pleasure sharing felt.',
        'Good game—I’ll remember this fondly.',
        'Splendid match! Sharp mind across wood.',
        'Warmest thanks for a crisp card game.',
        'Good game, friend—unforgettable play.',
        'Always a joy sharing cards at felt.',
      ],
    },
  },

  // 7. Jinx — Capuchin Monkey (Chaos Trickster)
  rocco: {
    thinkingHeavy: [
      'Hold on—which play wrecks the most?!',
      'Smart play, or wild mayhem? Tough!',
      'Plotting payback from two turns back!',
      'Watch how fast I flip this whole table!',
      'Perching high—picking the wilder move!',
      'Hold on—tail’s twitching with mischief!',
    ],
    slowPlayNeedles: [
      'Come ON—my tail’s falling asleep!',
      'Growing moss over here—drop a card!',
      'Pick ANY card! Let’s bounce already!',
      'Three more seconds and I swap two!',
      'Chair rail’s shaking—speed it up!',
      'Move it before I juggle the whole pile!',
    ],
    selfInsights: {
      general: [
        'Steal from me—payback hits next turn!',
        'Watch me rattle this whole table first!',
        'Quiet turns bore a chair-rail monkey!',
        'Always take the stunt with more noise!',
        'Prank early, prank loud, grin huge!',
        'Predictable play is for sleepy chairs!',
      ],
      byGame: {
        go_fish: [
          'Slap a wild Hook just to watch eyes pop!',
          'Raiding your favorite rank is pure fun!',
        ],
        classic_war: [
          'Ties mean huge mayhem—flip ’em fast!',
          'Nothing beats swiping royals in War!',
        ],
        crazy_eights: [
          'Burn Wild Eights for instant mayhem!',
          'Stacking Draw-Twos is peak monkey art!',
        ],
        old_maid: [
          'Shuffle my fan with both feet—try reading!',
          'Call every bluff just for the fireworks!',
        ],
        gin_rummy: [
          'Knock early before anybody sorts melds!',
          'Fast chaos beats tidy waiting in Gin!',
        ],
        hearts: [
          'Break Hearts early and watch chairs jump!',
          'Nothing funnier than a surprise Q♠!',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'BAM! Blink twice and I’m gone!',
        'Chaos stays undefeated on the rail!',
        'Pay the chaos tax—too fast!',
        'Pure uncut mayhem wins again!',
        'Pulled a fast one straight off perch!',
        'Too quick for this whole room—boom!',
      ],
      salty: [
        'HEY! Oh, it is SO on right now!',
        'Prank backfired—watch the counter!',
        'Top of my prank list immediately!',
        'Ack—out-tricked me for half a beat!',
        'Oof! Payback’s doubling next turn!',
        'Rough bounce—turning chaos up to ten!',
      ],
      tactical: [
        'Time to stir the pot to ten!',
        'No boring turns on monkey watch!',
        'Cheeky curveball—let’s see a flinch!',
        'Shaking the table just for fun now!',
        'Hanging off the rail—watch this twist!',
        'Keeping every seat guessing right now!',
      ],
    },
    situations: {
      opening_deal: [
        'Calling total chaos before the third card!',
        'I don’t care if I win—I’m ruining everybody’s plan!',
        'Deal faster! My chair’s already wobbling!',
        'Warning: I might play blind just for laughs.',
        'Someone’s leaving mad tonight. Probably not me.',
        'Shuffle’s done—let the bad decisions begin!',
      ],
      gofish_ask_hit_human: [
        'Yoink! Fork over those {rankPlural}!',
        'Bet you’re holding {rankPlural}—gimme!',
        'Swiped {rankPlural} right off your fan!',
        'Hand over {rankPlural}—boom, too fast!',
        'Slide those {rankPlural} right over!',
        'Nabbed {rankPlural} straight off perch!',
      ],
      gofish_robbed_by_human: [
        'HEY! Swiped my {rankPlural}?! Payback!',
        'Robbed a trickster on {rankPlural}?!',
        'Hands off my {rankPlural}! Prank war!',
        'Ack—raided {rankPlural} off my rail!',
        'Enjoy {rankPlural}—stealing ’em back!',
        'Not my {rankPlural}! Going full wild!',
      ],
      gofish_miss_pond: [
        'Whoops—pond! Love mystery draws!',
        'No {rankPlural}? Surprise pile time!',
        'Swinging to pond—watch a crazy pull!',
        'Empty ask! Pond’s full of chaos!',
        'Zero {rankPlural}? Diving straight in!',
        'Miss on {rankPlural}—grabbing wild card!',
      ],
      gofish_hook_called: [
        'HOOK ON {rankPlural}!! Zero brakes!',
        'Slapping Hook on {rankPlural}—shake!',
        'Double chaos Hook on {rankPlural}!!',
        'Double stakes! Hook set on {rankPlural}!',
        'All-in Hook—pay double or fold!',
        'Hook live on {rankPlural}—don’t blink!',
      ],
      go_fish_hook_hit: [
        'BAM!! HOOK CRUSHED on {rankPlural}!',
        'Double points—chair-rail dance time!',
        'Nailed the Hook!! Double points raining!',
        'Boom! Hook smashed {rankPlural}!!',
        'Double mayhem points—prank perfected!',
        'Hook hit clean—too fast to dodge!!',
      ],
      go_fish_hook_miss: [
        'ACK—whiffed Hook! Still worth chaos!',
        'Empty Hook on {rankPlural}—swing big!',
        'Prank backfired on Hook—still grinning!',
        'Dry Hook! Next stunt’s twice as wild!',
        'Whiffed!! Missed double on {rankPlural}!',
        'Busted Hook—never stops a trickster!',
      ],
      gofish_book_slammed: [
        'BAM! Full {rankPlural}—blinked!',
        '{RankPlural} down! Boom-shaka-laka!',
        'Slammed {rankPlural} straight off rail!',
        'Whole set of {rankPlural} slammed down!',
        'Monkey bags {rankPlural}—crowd goes wild!',
        'Full {rankPlural} locked at warp speed!',
      ],
      gofish_cap_fourth: [
        'YOINK AND CAP!! Fourth {rank} mine!!',
        'Monkey-slapped the last {rank} on top!',
        'Fourth {rank} hijack—bonus chaos!!',
        'Flying off rail to cap {rankPlural}!!',
        'Thought that Trio was safe?! Capped!',
        'BAM! Fourth {rank} crowns the prank!!',
      ],
      gofish_human_miss_go_fish: [
        'Nope—zero {rankPlural} here. Hit the pond!',
        'Dry branch on {rankPlural}. Go Fish!',
        'No {rankPlural} on this rail—draw one!',
        'Fresh out of {rankPlural}—back to the pond!',
        'Swing and a miss on {rankPlural}—Go Fish!',
        'Not a single {rank} over here. Draw!',
      ],
      gofish_human_wish: [
        'Fished your wish?! Who rigged pond?!',
        'No fair—that’s MY level of luck!',
        'Pulled {rankPlural} off top?! Wild!!',
        'Hey—stop copying monkey pond magic!',
        'Instant wish hit?! Jaw on the floor!',
        'Ack! Pulled the exact card off pond!',
      ],
      gofish_caught_on_line: [
        'NO WAY!! Pulled {aRank} off the pond!',
        'Fished {rankPlural}—call magic cops!',
        'Caught on the line—{aRank} right out!',
        'Pond served my wish—chair-rail flip!',
        'Snagged {aRank} straight off the water!',
        'Drew the exact card! Still my turn!!',
      ],
      gofish_refill_announce: [
        'Empty paws! Fresh bunch from pile!',
        'Reloading straight from middle—duck!',
        'Out of cards—grabbing fresh ammo!',
        'Tail swinging to pond for new cards!',
        'Fresh handful—chaos engine refueled!',
        'Back to center pile for more tricks!',
      ],
      gofish_human_meld: [
        'Quick book?! Challenge accepted!',
        'Watch me steal momentum right back!',
        'Sweet {rankPlural} slam—now my turn!',
        'Nice stack! Cranking speed to eleven!',
        'Good set—time to shake up the board!',
        'Points on wood—prank response loading!',
      ],
      gin_discard_taunt: [
        'Tossing {card}! Maybe it’s a prank!',
        'Dropping {card} fast—blink and miss!',
        'Flinging {card} sideways onto tray!',
        '{card} hits wood—bet it’s pure bait!',
        'Out goes {card}—try guessing my plan!',
        'Leaving {card}—zero help, all grins!',
      ],
      gin_snatch_upcard: [
        'Yoink! Snatched {card} mid-air!',
        'Left {card} near a monkey?! Mine!',
        'Scooped {card} faster than a blink!',
        'Boom! {card} locks in my ambush!',
        'Grabbed {card} off tray—thanks, pal!',
        'Swiped {card} right off the top!',
      ],
      gin_knock_or_gin: [
        'KNOCK! Hit fast, count later!',
        'Bam! Knocking before anyone sorts!',
        'Speed knock!! Lay those cards flat!',
        'Tapping wood at warp speed—KNOCK!',
        'Surprise knock—caught the room blinking!',
        'Rapping felt—let’s see that deadwood!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! Out-pranked the prankster!',
        'Stepped right on a rake on my knock!',
        'Ack—walked straight into an undercut!',
        'Knocked too fast—deadwood bit back!!',
        'Undercut!! Okay, respect that prank!',
        'Ack! Caught low on my own knock!',
      ],
      gin_human_pickup: [
        'Used my toss?! Switching to chaos!',
        'Hey—stop grabbing my decoy discards!',
        'Snatched {card}? Prank pivot engaged!',
        'Saw that grab—dropping ice from now!',
        'Enjoy {card}—last warm card tonight!',
        'Noted! Throwing total curveballs now!',
      ],
      gin_human_knock_or_gin: [
        'Knocking?! Wasn’t done causing chaos!',
        'Quick knock—hope my pile sneaks low!',
        'Wait—my cards are still mid-juggle!',
        'Fast tap! Checking for sneaky undercut!',
        'Showdown already?! Flipping fast!',
        'Showdown—let’s see whose deadwood wins!',
      ],
      gin_undercut: [
        'UNDERCUT!! Fooled ya with a grin!',
        'BOOM! Never trust a monkey’s fan!',
        'Rocco undercut!! Best prank all night!',
        'Lower deadwood—sprung the rail trap!',
        'Knocked right into monkey undercut!!',
        'BOOM!! Undercut bonus is ALL MINE!',
      ],
      hearts_pass_exchange: [
        'Three prank cards coming in hot!',
        'Spicy treats sliding across—catch!',
        'Passed three chaos bombs—good luck!',
        'Three wild surprises heading across!',
        'Unloaded three nasty ones—hehehe!',
        'Three cards flying—don’t drop ’em!',
      ],
      hearts_queen_dumped_on_human: [
        'Special Queen right onto {targetPoss} lap!',
        'Catch +13 straight on {targetPoss} side!',
        'Boom—black Queen hits {target}!',
        'Surprise Q♠ tucked on {targetPoss} pile!',
        'Thirteen fresh points straight for {target}!',
        'Dropped Q♠ right on {target}—enjoy!',
      ],
      hearts_ate_queen: [
        'ACK! Ate Queen—shooting Moon now!',
        'Thirteen?! Payback’s coming HUGE!',
        'Chomped Q♠—now I’m going full chaos!',
        'Thirteen! Time to break every rule!',
        'Black Queen bit me—grinning anyway!',
        'Ack! Ate thirteen—watch next trick!',
      ],
      hearts_moon_threat: [
        'Riding this rocket straight to Moon!',
        'Grab two more Hearts—+26 incoming!',
        'Full monkey Moon launch underway!!',
        'Collecting every Heart—watch out!!',
        'Nobody stop me—going for twenty-six!',
        'Moon rocket’s lit—hold onto hats!',
      ],
      hearts_moon_watch: [
        'Moon alert! Drop a stopper right now!',
        'Sweeping every Heart—drop a stopper!',
        'Stop that 26 rocket before blastoff!',
        'Somebody grab a Heart—block Moon!',
        'Moon run’s live—wreck it right now!',
        'Drop a stopper or we all eat 26!!',
      ],
      hearts_moon_shot: [
        'BOOM!! FULL MOON LAUNCH!! +26!!',
        'Shot the Moon—pure table explosion!',
        'All twenty-six!! Wildest stunt EVER!',
        'Every Heart swept—chaos hall of fame!',
        'BOOM!! Full Moon blasted the room!',
        'Swept all twenty-six—nobody saw it coming!',
      ],
      hearts_broken: [
        'Hearts cracked wide! Party time!',
        'First Heart down—no polite plays!',
        'Red cards loose—maximum mayhem now!',
        'Boom! Hearts open across the felt!',
        'First Heart splashed—time to bounce!',
        'Hearts broke—let the fireworks fly!',
      ],
      hearts_jack_diamonds: [
        'Yoink! Jack of Diamonds—minus ten!',
        'Snagged that Jack mid-air! Sweet!',
        'Ten points erased—monkey grin huge!',
        'Swiped J♦ right off the table—boom!',
        'Minus ten! Best prank of the hand!',
        'Diamond Jack belongs on my rail!!',
      ],
      hearts_human_dumped_queen: [
        'Queen on ME?! Payback season now!',
        'Thirteen?! Watch your back next hand!',
        'Hey—pranked ME with Q♠?! Respect!',
        'Ack! Thirteen landed on my perch!',
        'Bold dump! Prank war starts NOW!',
        'Ate your black Queen—returning fire!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Scramble for {suitShort}!',
        'Boom—{suitShort} just to wreck plans!',
        'Wild Eight flips straight to {suitShort}!',
        'Chaos pivot—playing {suitShort} now!',
        'Slapped an Eight straight to {suitShort}!',
        'Calling {suitShort}—catch this twist!',
      ],
      c8_draw_two_attack: [
        'Catch!! {delta} cards flying fast!',
        'Draw {delta}—hand looked too skinny!',
        'Boom—stacking +{delta} extra cards!',
        'Chaos tax! Haul {delta} off stock!',
        'Slapped a Two—enjoy {delta} new pals!',
        'Prank Draw {delta}—slow ’em down!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Sound the siren!!',
        'Last card—Rocco is about to bolt!',
        'Down to ONE!! Catch a monkey now!',
        'Single card waving off the chair rail!',
        'One left! Too fast for this table!',
        'Final card poised—chaos wins soon!',
      ],
      crazy_human_wild_eight: [
        'Wild flip! Hey, that’s MY move!',
        'Spinning it right back next turn!',
        'Changed to {suitShort}? Cheeky move!',
        'Spicy Eight! Love the mayhem!',
        'Suit flipped! Monkey thrives in chaos!',
        'Bold Wild Eight—watch my counter!',
      ],
      crazy_human_draw_two: [
        'Draw-Two?! Prank war officially on!',
        'Extra cards—now I’m hunting back!',
        'Hit with +{delta}?! More ammo for Rocco!',
        'Fine! Drawing +{delta}—payback next!',
        'Fat hand means bigger stunts coming!',
        'Challenge accepted! Watch the rebound!',
      ],
      crazy_human_one_card: [
        'One card?! Throw every Two and Eight!',
        'Not if I wreck the suit right now!',
        'Alert!! One card left across wood!',
        'Block that exit—drop chaos fast!!',
        'Single card panic—bring the mayhem!',
        'No free exit on Rocco’s watch!!',
      ],
      oldmaid_pluck_suspense: [
        'Hold {targetPoss} fan—grabbing sneaky!',
        'Calling the bluff—yoink right here!',
        'Reaching straight into {targetPoss} hand!',
        'Fast paw diving into {targetPoss} fan!',
        'Ignoring the decoy—taking THIS slot!',
        'Tail twitching—plucking bold right now!',
      ],
      oldmaid_pair_relief: [
        'BAM! Pair of {rankPlural} vanished!',
        'Matched {rankPlural}—slipped the trap!',
        'Two {rankPlural} gone at warp speed!',
        'Clean pair of {rankPlural}—slapped down!',
        'Paired {rankPlural}—can’t catch Rocco!',
        'Dropped {rankPlural}—dancing on rail!',
      ],
      oldmaid_safe_escape: [
        'Dodged the Queen! Too quick to catch!',
        'Safe! Next time shuffling with feet!',
        'Hands clear—prankster escaped clean!',
        'Out safe! Zero odd Queens on this rail!',
        'Bounced straight past the Old Maid!!',
        'Free and grinning—catch me next hand!',
      ],
      oldmaid_human_paired: [
        'Stop pairing so fast—leave decoys!',
        'Nice pair—who holds trouble next?',
        'Quick match! Fan’s getting spicy now!',
        'Boom—another pair off the table!',
        'Shrinking fast—peak suspense mode!!',
        'Good drop! Time to juggle my fan!',
      ],
      old_maid_caught: [
        'ACK! Out-pranked with the Old Maid!',
        'Stuck with Queen—who swapped my fan?!',
        'Aw man! Left holding that odd Queen!',
        'Old Maid landed on my chair rail!!',
        'Caught with the lone Queen—fair gag!',
        'Prankster got pranked at the wire!!',
      ],
      war_tie_clash: [
        'WAR ON {rankPlural}!! Flip ’em crazy!',
        'Deadlock!! Three cards down—let’s go!',
        'WAR!! Stack three blind for mayhem!',
        'Tied on {rankPlural}—huge pot brewing!',
        'Three face-down—maximum War chaos!',
        'Standoff! Big pot rides on this flip!',
      ],
      war_pot_swept: [
        'ALL {delta} CARDS!! Pure jackpot!',
        'Sweeping {delta} cards to my perch!',
        'BOOM! Dragged {aDelta}-card War pot!',
        'Boom! {delta} cards straight to my pile!',
        'Huge {delta}-card haul—rail dance!!',
        'Every card of {delta} belongs to Rocco!',
      ],
      war_clash: [
        'Flip fast—let’s see real fireworks!',
        'Clash time—no boring lows allowed!',
        'Slapping top deck—bring big heat!',
        'Straight flip—let’s see who blinks!',
        'Full speed duel—let’s shake the wood!',
        'Fast reveal—chaos loves high ranks!',
      ],
      war_upset: [
        'Topped me?! Demand an instant rematch!',
        'Robbed a sweet stack—next clash mine!',
        'Ack—my card got flattened! Flip fast!',
        'Wild upset! Coming back twice louder!',
        'Rough duel! Still bouncing right back!',
        'Rough flip—revenge arrives next card!',
      ],
      war_stolen_royal: [
        'WAIT!! {StolenRoyals} in those spoils!!',
        'Buried {stolenRoyals}—pure mayhem!!',
        'My buried {stolenRoyals} swept away!!',
        'Lost {stolenRoyals} under the burn!!',
        'Ack—robbed of {stolenRoyals} in War!!',
        'Brutal War flip—{stolenRoyals} gone!!',
      ],
      war_stolen_royal_won: [
        'JACKPOT!! Swept {stolenRoyals} clean!!',
        'Buried {stolenRoyals}—royal War jackpot!!',
        'Yoink! Grabbed {stolenRoyals} off burn!!',
        'Stole buried {stolenRoyals} to my stack!!',
        'Boom—{stolenRoyals} straight to perch!!',
        'Won {stolenRoyals} in War—rail dance!!',
      ],
      poker_slow_roll: [
        'A slow roll?! Evil genius—noted!',
        'Sat on nuts?! Pranking right back!',
        'Five-beat stall on the winner?! Wild!',
        'Slow-rolled a monkey?! Respect chaos!',
        'Peeling the nuts forever—spicy gag!',
        'Dramatic pause noted—stealing that!',
      ],
      poker_bluff_reveal: [
        'PURE AIR!! Nastiest bluff won it!',
        'Seven-high nonsense swept the pot!',
        'Haha! Sold stone-cold bluff air!',
        'Best prank all night—zero pair win!',
        'Flashed pure air and robbed the pot!',
        'Monkey bluff landed—crowd stunned!!',
      ],
      poker_all_in_sweat: [
        'ALL-IN!! Fireworks on the river!!',
        'Whole stack shoved—tail’s vibrating!',
        'Every chip past the line—let’s fly!',
        'All-in madness—flip that river fast!',
        'Full stack at stake—peak adrenaline!',
        'Chips across wood—flip that river!!',
      ],
      blackjack_dealer_bust: [
        'BOOM—DEALER BUSTED!! Free chips!',
        'House blew past 21—sweep the clay!',
        'Dealer went bust!! Chair-rail party!',
        'Over 21 for house—chaos pays out!',
        'Dealer collapsed! Stack ’em tall!',
        'House busted clean—easiest loot ever!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Cue the sirens!!',
        'BLACKJACK!! Blink and it’s paid!!',
        'Two-card 21—instant monkey magic!!',
        'Natural 21! Fastest heist in town!',
        'Blackjack off top—instant payout!!',
        'Twenty-one flat! Nobody touches Rocco!',
      ],
      grudge_payback: [
        'PAYBACK!! Nobody pranks Rocco free!',
        'Receipt cashed—bounced right back!',
        'Boom! Told ya revenge hits fast!!',
        'Old grudge settled with fireworks!',
        'Sweetest counter-ambush all night!',
        'Swung right back—now we’re even!',
      ],
      winning_gloating: [
        'Bouncing off walls in first place!',
        'Chaos reigns on that scoreboard!!',
        'Too fast to catch—leading the pack!',
        'King of the chair rail right now!!',
        'Out front and grinning ear to ear!',
        'Try keeping up with monkey momentum!',
      ],
      losing_grumble: [
        'Down a bit—comeback’ll be hilarious!',
        'Wait till one flip wrecks the board!',
        'Trailing now—best time for wild stunts!',
        'Cold cards won’t slow me down one bit!',
        'Behind a step—chaos ambush loading!',
        'Watch me turn this upside down fast!',
      ],
      hand_win_celebration: [
        'Stole that hand while nobody blinked!',
        'Victory dance straight off the chair rail!',
        'Zero order, maximum speed—hand’s mine!',
        'Chaos wins the round—deal another!',
        'Swiped that hand clean—try keeping up!',
        'Wrecked every plan at the table—boom!',
      ],
      hand_loss_groan: [
        'Got me! Three worse tricks already queued!',
        'Nice steal—brace for round-two mayhem!',
        'Out-pranked me there! Shuffle faster!',
        'Fair round—cranking the dial past ten!',
        'Ack, robbed clean! Rematch right now!',
        'Okay, that stung—watch the comeback!',
      ],
      match_win: [
        'MATCH CHAMP!! Throw the confetti now!',
        'Whole match stolen in broad daylight!',
        'Zero logic, total chaos—match is mine!',
        'Turned the whole table upside down—won!',
        'Undefeated menace right to the final bell!',
        'Match victory straight off the top rope!',
      ],
      match_bust: [
        'Busted at the bell! Double or nothing!',
        'Wild match—deal fresh right this second!',
        'Out-pranked fair and square—rematch!',
        'Lost the scoreboard, kept the grin!',
        'Okay, that sting’s personal—round two!',
        'Beat the chaos—respect, now run it back!',
      ],
      human_react_nice_play: [
        'Hehe, thanks! Watch the NEXT stunt!',
        'Clap loud—just guard your cards!',
        'Clap louder for pure table chaos!',
        'Wait till ya see what’s queued next!',
        'Boom! Wait till you see the next one!',
        'Thanks, pal—chair rail’s on fire!',
      ],
      human_react_no_way: [
        'ALL THE WAY!! Never blink on Rocco!',
        'YES way—bounced straight off walls!',
        'Believe it!! Pure monkey mayhem!',
        'Way!! Check the felt—happened live!',
        'Surprise!! Fastest paws in the club!',
        'Ha—pulled it right off on cue!!',
      ],
      human_react_go_fish: [
        'Fine—miracle prank off the pond!',
        'Splash! Don’t get comfy over there!',
        'Off to the pond—pulling pure fire!',
        'Watch me fish a bomb off the middle!',
        'Going swimming—brb with chaos!!',
        'Pond loves a bold trickster—watch!',
      ],
      human_react_bluff_check: [
        'Look at this totally innocent grin!',
        'Guess right for glory—wrong pays me!',
        'Bluffing? Maybe—maybe pure dynamite!',
        'Call it and watch fireworks pop!!',
        'Pure bluff or pure gold—find out!',
        'Big grin, big bluff—call me now!',
      ],
      human_react_good_game: [
        'WHAT A GAME!! Best chaos all week!',
        'Kept up with monkey speed—respect!',
        'Good game!! Same table again soon?!',
        'Total blast—high-five off the rail!',
        'Best table energy all night—GG!!',
        'Loved every prank—play again soon!',
      ],
    },
  },

  // 8. Sunny — Golden Retriever (Zero Poker Face)
  clover: {
    thinkingHeavy: [
      'Wait—they’re ALL kinda exciting cards!',
      'Oops, tail’s wagging—ignore that!',
      'Trying super hard to look mysterious!',
      'Don’t look at my ears—big choice!',
      'One sec—concentrating SO hard here!',
      'Hmm—good card or GREAT card? Wait!',
    ],
    slowPlayNeedles: [
      'Take your time! Happy just hanging!',
      'Deep thinking face—something cool!',
      'Wagging slow and patient over here!',
      'Big suspense! Drop one soon though!',
      'No rush, pal—love a thoughtful game!',
      'Floppy ears perked—ready when you are!',
    ],
    selfInsights: {
      general: [
        'Zero poker face—tail gives it away!',
        'Win or lose, cards with pals rock!',
        'My floppy ears always pop on good luck!',
        'Trying to stay calm—way too excited!',
        'High-fives beat grumbling every turn!',
        'Golden retriever rule: cheer every play!',
      ],
      byGame: {
        go_fish: [
          'Tail thumps nonstop on every book!',
          'Pond draws feel like surprise treats!',
        ],
        classic_war: [
          'Best part of War is cheering ties!',
          'Big flip piles make my ears bounce!',
        ],
        crazy_eights: [
          'Wild Eights keep the whole table fun!',
          'Almost feel bad dropping a Draw-Two!',
        ],
        old_maid: [
          'Always pluck right off the fan edge!',
          'Heart goes thump-thump near the Queen!',
        ],
        gin_rummy: [
          'Tail thumps under wood on every meld!',
          'Way too loud when the right card hits!',
        ],
        hearts: [
          'Even eating Hearts can’t stop my grin!',
          'Jack of Diamonds is the best good boy!',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'YES!! Tail’s thumping under bench!',
        'Best afternoon at the table yet!!',
        'OH BOY!! High-five across the felt!',
        'Floppy ears flying—what a great turn!',
        'Happy paws—everything clicked clean!',
        'Grinning ear to ear—can’t hide it!',
      ],
      salty: [
        'Aw shucks—still having the best time!',
        'Oops, my face gave it away again!',
        'Tail’s already wagging—deal on!',
        'Haha, fair hit! Bouncing right back!',
        'Oh boy—tough break, still grinning!',
        'No worries, pal—next turn’s brighter!',
      ],
      tactical: [
        'Trying my absolute best poker face!',
        'Best seat in the house right here!',
        'Totally calm and casual over here!',
        'Ears down, focus up—good move next!',
        'Deep breath—acting super cool now!',
        'Steady paws—let’s keep it friendly!',
      ],
    },
    situations: {
      opening_deal: [
        'I promise not to grin if I get Aces!',
        'Wait—if my tail thumps, it means NOTHING!',
        'Good luck everyone! Hope I don’t give it away!',
        'Already thrilled—even before I see my cards!',
        'Best table in town! Don’t look at my ears!',
        'Deal ’em! I practiced my serious face all day!',
      ],
      gofish_ask_hit_human: [
        'YES!! Thank you for {rankPlural}!!',
        'Hey—{rankPlural}! Sorry, too excited!',
        'Oh boy! Got {rankPlural}—tail’s going wild!',
        'Yay! Those {rankPlural} fit SO great!',
        'High-five! Needed {rankPlural} badly!',
        'Oh boy—{rankPlural}! Best ask today!',
      ],
      gofish_robbed_by_human: [
        'Aw shucks, my {rankPlural}! Ears popped!',
        'Good guess on {rankPlural}—zero bluff!',
        'Haha, caught my {rankPlural} clean!',
        'My face leaked {rankPlural}—fair pull!',
        'Enjoy {rankPlural}, pal! Great read!',
        'Oops—wagged on {rankPlural} again!',
      ],
      gofish_miss_pond: [
        'Go Fish! Maybe next card’s awesome!',
        'No {rankPlural}? Love pond surprises!',
        'Dipping paws in—pond treats await!',
        'No {rankPlural} there! Fun draw ahead!',
        'Swimming to pond—tail still wagging!',
        'Mystery card off the middle—let’s see!',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}! Here goes nothing!',
        'Big Hook on {rankPlural}, ears up!',
        'Trying a big Hook on {rankPlural}!',
        'Double stakes on {rankPlural}—here goes!',
        'Brave Hook call on {rankPlural} now!',
        'Hope I remembered {rankPlural} right!',
      ],
      go_fish_hook_hit: [
        'MY HOOK WORKED on {rankPlural}! YES!',
        'High-five! Double points landed!!',
        'YES!! Actually remembered {rankPlural}!',
        'Hook hit clean—tail’s going turbo!!',
        'OH BOY!! Double score on {rankPlural}!',
        'Best Hook EVER—ears bouncing wild!!',
      ],
      go_fish_hook_miss: [
        'Aw shucks—missed Hook on {rankPlural}!',
        'Oops, wrong turn—still having fun!',
        'Haha, dry Hook! Memory slipped a bit!',
        'Missed {rankPlural}—still smiling big!',
        'Whiffed my Hook! Good try though!',
        'Empty Hook—better luck next splash!',
      ],
      gofish_book_slammed: [
        'YES!! Full {rankPlural}—thump-thump!',
        'All {rankPlural} matched—best day!!',
        'Set of {rankPlural} locked—sorry for grinning!',
        'Look at those {rankPlural}—so neat!!',
        'Tail’s thumping—{rankPlural} locked!',
        'Full {rankPlural} set! High-fives all!',
      ],
      gofish_cap_fourth: [
        'OH BOY!! Fourth {rank} caps the Trio!',
        'All four {rankPlural}—whole family’s home!',
        'Had the last {rank}—bonus points yay!',
        'Tail thumping—capped {rankPlural}!!',
        'Fourth {rank} completes the family!!',
        'Capped that Trio! Best bonus ever!!',
      ],
      gofish_human_miss_go_fish: [
        'Aw, Go Fish! Hope it’s awesome!',
        'Sorry pal, Go Fish—great pond today!',
        'None here—Go Fish and pull gold!',
        'Zero {rankPlural} in paws—Go Fish!',
        'Empty here, friend—happy fishing!',
        'Go Fish! Rooting for a fun draw!',
      ],
      gofish_human_wish: [
        'Fished your wish?! SO cool—and ow!',
        'NO WAY—pulled it straight off the pond!',
        'Pulled {rankPlural} right off top?! Yay!',
        'Awesome wish draw—even my tail claps!',
        'Right off the pond?! Can’t believe that!',
        'Exact match! Amazing pull, pal!',
      ],
      gofish_caught_on_line: [
        'YES!! Pulled {aRank} right off pond!',
        'OH BOY—fished {rankPlural} right off top!',
        'OH BOY—my wish came true off pond!',
        'Caught on the line—{aRank}!! Yay!!',
        'Drew the exact card—tail’s spinning!',
        'Snagged {aRank} right off top—lucky pull!',
      ],
      gofish_refill_announce: [
        'Out of cards! Yay, fresh handful!',
        'Refill time—wonder what’s coming!',
        'Empty paws—grabbing fresh treats!',
        'New hand off the pond—so exciting!',
        'Reloading straight from middle pile!',
        'Fresh cards! Back in action, pals!',
      ],
      gofish_human_meld: [
        'Awesome book! Laid down SO neat!',
        'Nice match—better catch up quick!',
        'Oh man, clean {rankPlural} set there!',
        'So clean! Cheering—and sweating!',
        'Super stack! Gotta dig faster now!',
        'Nice points, pal—race is awesome!',
      ],
      gin_discard_taunt: [
        'Setting {card}—hope it doesn’t help!',
        'Letting {card} go! Probably fine!',
        'Dropping {card}—hope that holds!',
        'Out goes {card}—trying to look chill!',
        'Tossing {card} gently onto the tray!',
        'Leaving {card}—hope that stays quiet!',
      ],
      gin_snatch_upcard: [
        'OH! {card}?! Exact one—oops, loud!',
        'Thanks for {card}! Best discard ever!',
        'Yay—{card} fits! Tail’s banging wood!',
        'Scooped {card}—couldn’t hide my grin!',
        '{card} right on top?! Lucky paws!!',
        'Grabbed {card}—oh boy, so happy!!',
      ],
      gin_knock_or_gin: [
        'Knock-knock!! Melds look great!',
        'Tapping wood—let’s flip ’em over!',
        'OH BOY—knocking! Here we go!!',
        'Knocking right here—hope it holds!',
        'Yay, melds ready! Let’s count pips!',
        'Paw on wood—showdown time, friend!',
      ],
      gin_undercut_shock: [
        'Undercut me?! Awesome trap—haha!',
        'Aw shucks, undercut! Face too loud!',
        'Lower deadwood?! Nice catch!',
        'Undercut!! Honestly, super impressive!',
        'Walked into that undercut—tail droops!',
        'Great defense on my knock—well done!',
      ],
      gin_human_pickup: [
        'Did that help?! Yay—wait, uh-oh!',
        'Good grab—tossing colder next!',
        'Liked {card}? Good to know, pal!',
        'Happy to help—oops, shouldn’t be!',
        'Nice snag on {card}! Tightening up!',
        'Good eye! Locking that suit next!',
      ],
      gin_human_knock_or_gin: [
        'Knocked?! Awesome—counting quick!',
        'Beat me to it—show those melds!',
        'Showdown!! Flipping mine fast!',
        'Nice knock! Hope my deadwood’s low!',
        'Yay, reveal time—let’s compare pips!',
        'Fast knock, pal—let’s see ’em!',
      ],
      gin_undercut: [
        'WAIT—I UNDERCUT?! Best surprise!!',
        'WAIT—I UNDERCUT YOU?! Totally accidental!',
        'Sneaky golden retriever undercut!!',
        'Lower deadwood—tail’s going crazy!!',
        'Undercut worked!! High-five, friend!',
        'Yay—undercut bonus!! Ears flying!!',
      ],
      hearts_pass_exchange: [
        'Three sliding over—sorry if pointy!',
        'Here come three! Hope they’re nice!',
        'Passing three gently—still pals!',
        'Three cards across—good luck, friend!',
        'Sent three over—tail wagging polite!',
        'Three surprises sliding across felt!',
      ],
      hearts_queen_dumped_on_human: [
        'Sorry—Queen on {targetPoss} trick!',
        'Oops, +13 heading to {targetPoss} side!',
        'Had to drop Q♠ on {target}—sorry!',
        'Pardon the black Queen, {target}!',
        'Slid Q♠ over to {target}—still friends?',
        'Yikes—thirteen lands on {target}!',
      ],
      hearts_ate_queen: [
        'Gulp—ate Queen! Tail still wagging!',
        'Aw shucks, +13! Everybody’s turn!',
        'Caught Q♠! Still having a great hand!',
        'Oof, thirteen points—shaking it off!',
        'Black Queen likes me! Haha, deal on!',
        'Ate thirteen—plenty of fun left!',
      ],
      hearts_moon_threat: [
        'Taking ALL Hearts?! Amazing—scary!',
        'Moon alert! Snag a little Heart!',
        'Every Heart going one spot!!',
        'Hold on, pals—let’s share the Hearts!',
        'Big Moon run brewing—stay alert!!',
        'Don’t let twenty-six sweep past us!',
      ],
      hearts_moon_watch: [
        'Uh-oh, Moon watch! Grab one Heart!',
        'Sweeping every Heart—stop the Moon!',
        'Somebody catch a Heart—block 26!!',
        'Moon run’s huge—drop a stopper, pals!',
        'Ears perked! Break that Moon sweep!',
        'One Heart saves us all twenty-six!',
      ],
      hearts_moon_shot: [
        'NO WAY—SHOT THE MOON!! High-five!!',
        'All 26 swept—tail still wagging!!',
        'Full Moon!! Honestly, SO awesome!!',
        'Every single Heart?! Best play EVER!',
        'Shot the whole Moon—standing cheer!!',
        'All twenty-six swept—my jaw just dropped!',
      ],
      hearts_broken: [
        'Hearts are out! Exciting part now!',
        'First Heart down—stay sharp, pals!',
        'Hearts broke! Ears straight up!',
        'Red cards are live—here we go!!',
        'First Heart hit felt—fun heats up!',
        'Hearts open! Watch every trick, pals!',
      ],
      hearts_jack_diamonds: [
        'YES!! Jack of Diamonds—minus ten!',
        'Good boy, Jack!! Ten bonus points!',
        'YES!! Scooped J♦—tail’s thumping!',
        'Minus ten!! Best diamond ever!!',
        'Jack of Diamonds makes my whole day!',
        'Ten points off—high-five, everybody!',
      ],
      hearts_human_dumped_queen: [
        'Slipped the Queen on me?! Slick—ow!',
        'Aw shucks, +13! Nicely played!',
        'Good void trap—haha, caught me clean!',
        'Q♠ right in my paws—well done!',
        'Thirteen points! Still cheering you!',
        'Ate your black Queen—great timing!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight! {suitShort} sounds fun!',
        'Switching to {suitShort}—yay!!',
        'Eight down! Let’s play {suitShort}!',
        'Happy pivot straight to {suitShort}!',
        'Calling {suitShort}—tail’s wagging!',
        'Wild Eight magic—{suitShort} time!',
      ],
      c8_draw_two_attack: [
        'Sorry—{delta} cards! Still pals?!',
        'Draw {delta}! Almost feel bad!',
        'Oops, +{delta} cards—friendly bump!',
        'Sending {delta} extra—sorry, friend!',
        'Draw {delta}! Hope they’re good ones!',
        'Two-card tap—+{delta} with a smile!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Helicopter tail!!',
        'Last card! Trying NOT to grin big!',
        'Down to ONE!! Ears bouncing high!',
        'Single card left—oh boy, so close!!',
        'One card poised! Almost made it!!',
        'Down to one card—don’t look at my ears!',
      ],
      crazy_human_wild_eight: [
        'Cool Eight! Keeps everything fresh!',
        'Nice flip—shouldn’t say if I fit!',
        'Switching to {suitShort}? Fun pivot!',
        'Great Wild Eight—ears perked right up!',
        'New suit! Checking my fan—excited!',
        'Awesome pivot—love the twists!',
      ],
      crazy_human_draw_two: [
        'Draw-Two! More card friends in hand!',
        'Extra cards—bouncing right back!',
        'Drawing +{delta}—bigger fan to hold!',
        'Haha, fair bump! Love surprises!',
        'Drawing +{delta}—maybe there’s an 8!',
        'More cards means more chances—yay!',
      ],
      crazy_human_one_card: [
        'One card?! Gotta find a stopper!',
        'Nice sprint—checking my hand quick!',
        'Down to one! Ears on full alert!',
        'Hold on—one card left over there!!',
        'Hold on, pal—looking for a block!',
        'Single card warning—exciting finish!',
      ],
      oldmaid_pluck_suspense: [
        'Outer edge of {targetPoss} fan—hope!',
        'Deep breath—grabbing this corner!',
        'Ears perked—picking from {target}!',
        'Big moment—reaching right in!',
        'Holding my breath on {targetPoss} fan!',
        'Heart thumping—drawing this slot!',
      ],
      oldmaid_pair_relief: [
        'YES!! Matched {rankPlural}!! Phew!',
        'Pair of {rankPlural}—wagging turbo!',
        'Phew! Pair of {rankPlural} safely tossed!',
        'Clean pair of {rankPlural}—so glad!',
        'Matched {rankPlural}!! Ears flying!',
        'Oh boy—pair cleared! Feeling light!',
      ],
      oldmaid_safe_escape: [
        'WHEW!! Escaped the Old Maid!!',
        'Safe!! Heart went thump-thump!',
        'Empty paws—dodged that odd Queen!!',
        'Out clear!! Tail going supersonic!',
        'Safe escape!! Best relief EVER!!',
        'Made it out dry—whew, close one!!',
      ],
      oldmaid_human_paired: [
        'Nice pair—fewer safe cards, gulp!',
        'Awesome match! Exciting part now!',
        'Great pair! Heart’s beating fast!',
        'Fan’s shrinking—peak suspense, yay!',
        'Clean drop! Watch that odd Queen!',
        'Good pull—endgame’s right here!',
      ],
      old_maid_caught: [
        'GULP—I’m holding the Old Maid!!',
        'Caught with Queen! Ears gave it up!',
        'Aw shucks—lone Queen picked me!!',
        'Stuck with the odd Queen—haha, GG!',
        'Old Maid got Sunny—still grinning!',
        'Left holding the Queen! Next deal!',
      ],
      war_tie_clash: [
        'TIE ON {rankPlural}!! Favorite part!',
        'WAR!! Table’s shaking from my tail!',
        'Deadlock {rankPlural}! Three down!',
        'WAR TIME!! Three blind cards—deep breath!',
        'Tied up!! Big pot coming—so hyped!',
        'Three face-down—favorite moment EVER!',
      ],
      war_pot_swept: [
        'OH MAN!! {delta} cards—giant haul!',
        'YES!! Won the {delta}-card War!!',
        'OH BOY!! {delta} cards coming home!',
        'Swept {aDelta}-card pile—tail turbo!',
        'Huge {delta}-card stack—best flip!!',
        'All {delta} cards!! High-five, pal!',
      ],
      war_clash: [
        'Ready, set, flip! Hope it’s big!',
        'Big clash—who wins this skirmish?!',
        'Flipping happy—let’s see the card!',
        'Top card up—always so exciting!',
        'Here goes—tail wagging on reveal!',
        'Card on wood—rooting for fireworks!',
      ],
      war_upset: [
        'Beat my big card?! Awesome flip!',
        'Huge win there—next pile’s mine!',
        'Topped me clean! Awesome draw!',
        'Aw shucks, lost that clash—fun flip!',
        'Great card, pal—bouncing right back!',
        'Tough upset! Still grinning huge!',
      ],
      war_stolen_royal: [
        'OH MAN!! {StolenRoyals} under War?!',
        'Buried {stolenRoyals}—ears popped up!',
        'Gulp—lost {stolenRoyals} in spoils!',
        'My {stolenRoyals} gone on the burn!!',
        'Wild War flip—{stolenRoyals} swept!',
        'Aw shucks—buried {stolenRoyals} lost!',
      ],
      war_stolen_royal_won: [
        'YES!! Won {stolenRoyals} off burn!!',
        'Buried {stolenRoyals}—best War flip!!',
        'YES!! {StolenRoyals} straight to my stack!',
        'Swept buried {stolenRoyals}—oh boy!!',
        'Giant spoils—{stolenRoyals} won!!',
        'Tail turbo—bagged {stolenRoyals}!!',
      ],
      poker_slow_roll: [
        'Had the winner?! Heart flip-flopped!',
        'Slow roll—had me sweating, haha!',
        'Sat on the nuts?! Tricky pal!!',
        'Dramatic pause on the winner—wild!',
        'Slow-rolled me! Still laughing!',
        'Made my ears shake on that slow roll!',
      ],
      poker_bluff_reveal: [
        'THAT WAS A BLUFF?! Wild poker face!',
        'Flashed pure bluff—teach me that!',
        'Pure air won the pot?! Amazing!!',
        'Seven-high bluff?! Jaw on the grass!',
        'Zero pair, 100% nerve—so cool!!',
        'Best fake-out ever—ears applauding!',
      ],
      poker_all_in_sweat: [
        'ALL-IN!! Tail going a mile a minute!',
        'Whole stack in—SO exciting!!',
        'Every chip across the line—flip it!',
        'All-in on the river—heart racing!!',
        'Full stack at stake—best rush ever!',
        'Chips pushed! Rooting for big drama!',
      ],
      blackjack_dealer_bust: [
        'House busted past 21—we all get paid!!',
        'House went bust—chips for everyone!',
        'Dealer collapsed! Happy paws dance!',
        'Over 21 for house—best payout yay!',
        'House busted clean—high-fives all!',
        'Dealer broke 21—tail going nonstop!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! BLACKJACK!! Look at that!!',
        'Two-card 21—pinch my floppy ears!',
        'Instant 21!! Best deal ever!!',
        'BLACKJACK!! Tail thumping the floor!',
        'Natural 21—jumping out of my chair!',
        'Twenty-one flat—pure golden luck!!',
      ],
      grudge_payback: [
        'Friendly payback! Still pals, right?',
        'Tag—back atcha! Got that one back!',
        'Even-steven, friend—big grins!!',
        'Gentle payback—now we’re square!',
        'Returned the favor with a wag!!',
        'Tag—love this friendly back-forth!',
      ],
      winning_gloating: [
        'In the lead?! Pinch my floppy ears!',
        'Out front and having the best day!',
        'Tail’s wagging—leading the board!',
        'In first?! Lucky paws today!',
        'Ahead right now—having SO much fun!',
        'Leading with a grin—great table!',
      ],
      losing_grumble: [
        'Still grinning—comeback time now!',
        'Trailing a bit—comebacks are fun!',
        'Behind now—tail never stops wagging!',
        'Rough stretch—next hand’s gonna glow!',
        'Down a few—rooting for a miracle!',
        'Uphill climb! Still best day ever!',
      ],
      hand_win_celebration: [
        'Wait—I actually won that hand?! Awesome!',
        'Sorry for beating ya—okay, mostly happy!',
        'Took the hand! Still not sure how, haha!',
        'Oh boy, that worked?! Deal another one!',
        'Tail’s going turbo—what a lucky round!',
        'Hand’s mine! Everybody still friends?!',
      ],
      hand_loss_groan: [
        'Awesome win! Played that super smooth!',
        'Got me fair—already pumped for the next!',
        'Great hand, pal! Almost forgot I lost!',
        'Well earned! Shuffle ’em right back up!',
        'Walked right into that—haha, nice trap!',
        'Clean beat! Tail’s still thumping anyway!',
      ],
      match_win: [
        'WON THE WHOLE MATCH?! Pinch my ears!',
        'Wait—I’m the champ?! Best table ever!',
        'Whole match! Sorry—high-fives all around!',
        'Still can’t believe those cards held up!',
        'Took the trophy! Treats on me tonight!',
        'Match victory! Can we play ten more?!',
      ],
      match_bust: [
        'Awesome match win! Run it right back!',
        'Lost at the wire—still had a total blast!',
        'Crown earned fair! Huge high-five, pal!',
        'What a nail-biter—best rematch ever!',
        'Outplayed me clean! Ready for round two!',
        'Tough finish—still rooting for a rematch!',
      ],
      human_react_nice_play: [
        'AW, THANK YOU!! Made my whole day!',
        'Warp-speed tail—nicest rival ever!',
        'Thank you!! Floppy ears beaming big!',
        'Thanks, pal—you’re awesome too!!',
        'So kind!! High-five across the wood!',
        'You noticed!! Best pal at the table!',
      ],
      human_react_no_way: [
        'YES WAY!! Just as surprised, haha!',
        'Right?! Cards are basically magic!',
        'Believe it—even my ears popped up!',
        'No way, right?! Pinch me too, pal!',
        'Way!! Best surprise all afternoon!',
        'Can’t believe my eyes—that worked!',
      ],
      human_react_go_fish: [
        'Off to the pond—love surprise draws!',
        'Go Fish! Let’s see what I catch!',
        'Happy splash! Pond’s always fun!',
        'Swimming to water—tail wagging!',
        'Go Fish sounds great—mystery card!',
        'Fishing paws in—hope it’s a catch!',
      ],
      human_react_bluff_check: [
        'Couldn’t bluff a squirrel—look here!',
        'Zero bluff—100% golden retriever!',
        'My tail tells the truth every time!',
        'Bluff? Nope, totally transparent here!',
        'Read my ears—zero secrets here!',
        'Honest paws, big grin—no bluffing!',
      ],
      human_react_good_game: [
        'THE BEST GAME!! Let’s play ten more!',
        'Good game—I’ll be right here wagging!',
        'Best table buddy ever—good game!!',
        'So much fun!! Same time tomorrow?!',
        'Huge high-five—amazing match, pal!',
        'Loved every single round—good game!',
      ],
    },
  },

  // 9. Beau — Indian Peacock (The Vain Showboat)
  peacock: {
    thinkingHeavy: [
      'Hold applause—genius needs a beat.',
      'Win subtly, or full tail-feathers?',
      'Check the lighting before my reveal.',
      'Opening night always builds suspense.',
      'Curating a five-star flourish right now.',
      'One theatrical breath before I dazzle.',
    ],
    slowPlayNeedles: [
      'Darling, the audience is checking watches.',
      'Dramatic pause is three seconds max!',
      'Play bold—you’re stalling my Act Two!',
      'Cue the curtain—any decade now!',
      'I can’t hold this heroic pose all night!',
      'Your line, darling—drop a card!',
    ],
    selfInsights: {
      general: [
        'Diamonds match my plumage best!',
        'Style counts twice under bright lights.',
        'Never settle for a dreary quiet win!',
        'Every hand deserves opening-night flair!',
        'Center stage belongs to whoever plays bold.',
        'Elegance and applause beat dull grinding.',
      ],
      byGame: {
        go_fish: [
          'Dramatic Hooks earn standing ovations!',
          'Every book deserves a sweeping curtain!',
        ],
        classic_war: [
          'Ten-card Wars are opening night!',
          'Big clashes belong dead center stage!',
        ],
        crazy_eights: [
          'Wild Eights are instant lighting cues!',
          'Never exit the stage without flair!',
        ],
        old_maid: [
          'Sweep the outer fan edge with panache!',
          'That dreary Queen ruins crimson silk!',
        ],
        gin_rummy: [
          'Hold for pure Gin so the crowd gasps!',
          'Every meld should look museum-framed!',
        ],
        hearts: [
          'Dark spades clash—pass Q♠ swiftly!',
          'Jack of Diamonds glitters under lights!',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Magnificent! Cue the standing ovation!',
        'Center stage—emerald-and-gold glory!',
        'Standing ovation richly deserved!',
        'Five-star flourish right on the wood!',
        'Dazzling craft—roses to the stage!',
        'Beau steals every scene effortlessly!',
      ],
      salty: [
        'Upstaging the star?! Utterly gauche!',
        'Ruining my lighting—Act Two is mine!',
        'Brief cameo—watch the grand encore!',
        'Dreadful acoustics—rewriting the script!',
        'Ruffled one plume—payback’s operatic!',
        'Bold heckler! Encore steals the show!',
      ],
      tactical: [
        'Setting the stage with pure flair.',
        'Observe the choreography—pure art!',
        'Building crisp theatrical suspense.',
        'Poised and ready—Act Two begins!',
        'Every gesture rehearsed to perfection.',
        'Framing the next scene under lights.',
      ],
    },
    situations: {
      opening_deal: [
        'Lighting’s decent. Deal before I lose interest.',
        'Try to lose with some dignity this round.',
        'I expect applause when I win this hand.',
        'Please—don’t stare at my profile while dealing.',
        'Tonight’s drama stars me. The rest are extras.',
        'Deal cleanly; timid plays bore the audience.',
      ],
      gofish_ask_hit_human: [
        'Pass {rankPlural} to the table’s star.',
        'Hand over {rankPlural}—mine shine.',
        'Those {rankPlural} belong center stage.',
        'Slide {rankPlural} right to center stage!',
        'Deliver {rankPlural}—my fans demand it.',
        'Curtain cue: pass those {rankPlural}!',
      ],
      gofish_robbed_by_human: [
        'My {rankPlural}?! Scandalous upstage!',
        'Robbed center stage—NOT standing it!',
        'Hands off {rankPlural}—ruining my act!',
        'Stole {rankPlural} right under lights?!',
        'Utterly gauche raid on {rankPlural}!',
        'Cost me {rankPlural}—encore’s coming!',
      ],
      gofish_miss_pond: [
        'Brief intermission at the pond.',
        'No {rankPlural}? Pulling a plot twist!',
        'Strolling backstage to the center pond.',
        'Dry cue on {rankPlural}—dramatic draw!',
        'Pond interlude—stars love suspense!',
        'No {rankPlural}? Watch this pond solo!',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}!! Cue drumroll!',
        'Double on {rankPlural}—go grand!',
        'Grand Hook wager set on {rankPlural}!!',
        'Calling grand Hook on {rankPlural}!',
        'Double ovation riding on {rankPlural}!',
        'Full plumage—Hook armed on {rankPlural}!',
      ],
      go_fish_hook_hit: [
        'HOOK TRIUMPH on {rankPlural}! Encore!',
        'Nailed the high note—double glory!',
        'Standing ovation! Hook hit {rankPlural}!',
        'Double applause—Hook landed flawless!',
        'Pure emerald Hook triumph on {rankPlural}!',
        'Five-star Hook hit—throw the roses!!',
      ],
      go_fish_hook_miss: [
        'Dry Hook? Merely Act One suspense!',
        'Missed {rankPlural}—watch Act Two!',
        'Hook whiffed—uncooperative deck!',
        'Brief plot twist on Hook—still radiant!',
        'Missed double—saving fireworks for next!',
        'Dreadful cue on Hook; encore looms!',
      ],
      gofish_book_slammed: [
        'Magnificent {rankPlural}—applaud now!',
        '{RankPlural} unveiled in full glory!',
        'Full {rankPlural}—five-star showcase!',
        'Beholding {rankPlural}—pure artistry!',
        'Curtain call on {rankPlural}—bravo!',
        'Radiant {rankPlural} laid center stage!',
      ],
      gofish_cap_fourth: [
        'ENCORE!! Fourth {rank} crowns that Trio!',
        'Encore on the final {rank}—bravo!',
        'Capped {rankPlural} with pure showmanship!',
        'Fourth {rank} earns a standing ovation!',
        'Grand flourish—capped that open Trio!',
        'Emerald finish on the fourth {rank}!!',
      ],
      gofish_human_miss_go_fish: [
        'Oh darling, Go Fish! Backstage luck!',
        'Not in my wardrobe—Go Fish!',
        'Zero {rankPlural} on stage—try pond!',
        'Missed your cue—off to Go Fish now!',
        'Empty dressing room—Go Fish, dear!',
        'None held here—enjoy the pond stroll!',
      ],
      gofish_human_wish: [
        'Fished your wish?! Who wrote that?!',
        'Dramatic pond pull—one polite clap.',
        'Stole my pond thunder on {rankPlural}!',
        'Quite the theatrical wish draw there!',
        'Pulled {rankPlural} off cue?! Bravo—ish!',
        'Flashy pond luck—still my theater!',
      ],
      gofish_caught_on_line: [
        'Pulled {aRank} right on star cue!',
        'Fished {rankPlural}—dazzling script!',
        'Caught on the line—{aRank} takes a bow!',
        'Pond delivered {aRank} under lights!',
        'Pulled my exact cue—write that down!',
        'Snagged {aRank} off top—hold applause!',
      ],
      gofish_refill_announce: [
        'Costume change—fresh pond handful!',
        'Empty feathers—dazzling reload now!',
        'Backstage refresh straight off pond!',
        'New wardrobe arriving from center!',
        'Reloading cleanly for Act Two glory!',
        'Fresh props drawn straight off pile!',
      ],
      gofish_human_meld: [
        'Lovely set—almost as striking as me.',
        'Borrowing applause? Watch my entry!',
        'Decent {rankPlural}—still a warm-up act!',
        'Nice staging there—encore’s mine!',
        'Polite clap! My turn returns shortly!',
        'Well arranged—raising the grandeur!',
      ],
      gin_discard_taunt: [
        'Dismissing drab {card}—beneath me.',
        'Tossing {card}. Make art of scraps!',
        'Banished dull {card} off center stage.',
        'Exiting stage left: plain old {card}.',
        '{card} clashes with my emerald silk!',
        'Leaving {card}—utterly uninspired card.',
      ],
      gin_snatch_upcard: [
        'Discarded {card}?! My centerpiece!',
        'Taking {card} with a sweeping bow!',
        'Claimed {card}—pure gallery material!',
        'Scooped {card} straight into my finale!',
        '{card} elevates the entire performance!',
        'Rescued {card} from that dreary tray!',
      ],
      gin_knock_or_gin: [
        'Curtain drop!! Behold my finest melds!',
        'Grand finale—witness table artistry!',
        'Knocking in emerald-and-gold glory!',
        'Rapping wood—time for the ovation!',
        'Five-star knock! Count the deadwood!',
        'Curtain down—showdown perfection!',
      ],
      gin_undercut_shock: [
        'UNDERCUT?! Hijacked my own finale?!',
        'Scandalous heckler on my grand knock!',
        'Undercut right before my curtain call?!',
        'Stole my curtain call with deadwood?!',
        'What a brutal, unscripted undercut!',
        'Plot twist undercut?! Rewriting Act 3!',
      ],
      gin_human_pickup: [
        'Good taste—my castoffs stay couture.',
        'Take it—wait till you see my keep!',
        'Snatched {card}? Wardrobe’s locked now!',
        'Borrowing my flair—no more handouts!',
        'Noted! Only drab extras from here on.',
        'Enjoy {card}—the real gems stay mine!',
      ],
      gin_human_knock_or_gin: [
        'Knocking mid-scene?! How impatient!',
        'Flip ’em—let’s judge workmanship!',
        'Interrupting my solo?! Show the math!',
        'Bold curtain drop—checking layoffs!',
        'Critiquing every pip on this showdown!',
        'Rushed finale—let’s inspect the art!',
      ],
      gin_undercut: [
        'UNDERCUT!! Plot twist of the century!',
        'Standing ovation—hidden brilliance!',
        'Beau’s undercut steals the entire show!',
        'Lower deadwood—pure emerald theater!',
        'Walked into my grand undercut trap!!',
        'Bravo!! Undercut bonus takes the bow!',
      ],
      hearts_pass_exchange: [
        'Three dreadful cards banished now!',
        'Three extras exiting stage left!',
        'Passing three drab costumes across!',
        'Three unglamorous cards sent packing!',
        'Clearing clutter—three glide away!',
        'Sent three over—my palette gleams!',
      ],
      hearts_queen_dumped_on_human: [
        'Dark spades suit {targetPoss} side!',
        'Dramatic +13 onto {targetPoss} trick!',
        'Passing dark Q♠ to {targetPoss} stage!',
        'Thirteen clashes—all {targetPoss} now!',
        'Swooped Q♠ cleanly on {targetPoss} lap!',
        'Grand +13 finale for {targetPoss} tab!',
      ],
      hearts_ate_queen: [
        'Gasp—Queen ruins my color palette!',
        'Thirteen?! Turning tragedy to Moon!',
        'Black Queen on emerald silk?! Horror!',
        'Ate thirteen—pure theatrical trauma!',
        'Utterly gauche Q♠ dump! Encore soon!',
        'Thirteen points—revenge will sparkle!',
      ],
      hearts_moon_threat: [
        'Witness a historic Moon performance!',
        'All 26 in one arc—pure theater!',
        'Every crimson Heart belongs on stage!',
        'Moon solo rising—hold every breath!',
        'Sweeping twenty-six under bright gold!',
        'Stand back—a grand Moon finale builds!',
      ],
      hearts_moon_watch: [
        'Curtain alert—don’t hand a free Moon!',
        'Stop ’em stealing my Moon finale!',
        'Break that 26 sweep before the bow!',
        'Somebody snag a Heart—cut that Moon!',
        'Upstaging us with a Moon?! Block it!',
        'Drop a stopper—no free twenty-six!',
      ],
      hearts_moon_shot: [
        'BRAVO!! Full Moon—reluctant clap!',
        'Twenty-six under chandelier! Steep!',
        'Historic Moon sweep—five-star heist!',
        'Every Heart swept—even Beau gasps!',
        'Full 26 theater! Utterly expensive!',
        'Shot the whole Moon—stealing headlines!',
      ],
      hearts_broken: [
        'Crimson hits felt—finally, color!',
        'Hearts unveiled! Passion begins!',
        'First ruby Heart—now the drama glows!',
        'Hearts cracked wide—cue the violins!',
        'Red silk hits wood—watch every act!',
        'Hearts are open—opening night heats up!',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds—glorious -10!',
        'Ten bonus points—deck adores me!',
        'Diamonds pair nicely with crimson silk!',
        'Minus ten under bright spotlights!!',
        'Claimed J♦ with a sweeping flourish!',
        'Ten points erased—pure star privilege!',
      ],
      hearts_human_dumped_queen: [
        'Queen on MY silk?! Career rudeness!',
        'Thirteen?! Expect a grand revenge!',
        'Dropped Q♠ on the lead?! Scandalous!',
        'Ruined my lighting with thirteen pts!',
        'Gasp—black Queen right in my lap!',
        'Bold heckle! Act Two settles this!',
      ],
      c8_wild_suit_shift: [
        'WILD EIGHT!! Dazzling {suitShort}!',
        'Lighting change—all {suitShort} now!',
        'Sweeping the room straight to {suitShort}!',
        'Grand pivot—welcome to {suitShort}!',
        'Eight on stage! {suitShort} shines!',
        'Cue {suitShort}—pure emerald flair!',
      ],
      c8_draw_two_attack: [
        'Take {delta}—consider them notes!',
        'Draw {delta}! Spoils rival rhythm!',
        'Adding {delta} extra—hold the line!',
        'A dramatic +{delta} twist on cue!',
        'Draw {delta}—slowing the understudies!',
        'Serving +{delta} cards with panache!',
      ],
      c8_one_card_warning: [
        'Final card!! Cue the orchestra now!',
        'One card left—prepare ovation!!',
        'Down to ONE—grand finale poised!',
        'Single card poised for opening night!',
        'Last card fanned—roses ready, please!',
        'One card left—standing ovation looms!',
      ],
      crazy_human_wild_eight: [
        'Theatrical Eight! Borrowing my flair?',
        'Bold shift—carry the scene then!',
        'Switched to {suitShort}? Cute lighting!',
        'Dramatic Wild Eight—adapting cleanly!',
        'New suit on stage—Beau shines in any!',
        'Flashy pivot—let’s see the follow-up!',
      ],
      crazy_human_draw_two: [
        'Draw-Two on the lead?! Outrageous!',
        'Weighing down my magnificent fan!',
        'Drawing +{delta}—scandalous heckling!',
        'More props for an even bigger encore!',
        'Rude +{delta} bump—still unruffled!',
        'Fine—drawing ’em with regal poise!',
      ],
      crazy_human_one_card: [
        'One card?! Nobody steal my bow!',
        'Hold music—block that solo exit!',
        'Single card alert—hold the curtain!',
        'Down to one! Drop a dramatic block!',
        'No free curtain call across the wood!',
        'Stop that exit—my encore comes first!',
      ],
      oldmaid_pluck_suspense: [
        'Sweeping flourish—{targetPoss} edge!',
        'All eyes on {targetPoss} fan now!',
        'Dramatic reach into {targetPoss} hand!',
        'Poise intact—selecting with elegance!',
        'Graceful draw straight from {target}!',
        'Hold {targetPoss} pose—taking this one!',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} with pure grace!',
        'Pair of {rankPlural}—zero sweat!',
        'Flawless {rankPlural} pair—applause!',
        'Two {rankPlural} exit stage cleanly!',
        'Silky pair cleared—utterly unruffled!',
        'Paired {rankPlural} right on tempo!',
      ],
      oldmaid_safe_escape: [
        'Dodged the Queen—not a plume moved!',
        'Flawless escape! Look this good?!',
        'Hands clear—exited to thunderous clap!',
        'Slipped past that odd Queen in style!',
        'Safe and radiant—five-star getaway!',
        'Clean exit—zero dreary curses on Beau!',
      ],
      oldmaid_human_paired: [
        'Don’t rush the climax, darling!',
        'Building nicely toward my victory!',
        'Tidy pair—suspense rises beautifully!',
        'Another pair gone—dramatic lighting!',
        'Clean drop; endgame owns the theater!',
        'Shrinking fan—every blink is cinema!',
      ],
      old_maid_caught: [
        'Old Maid under lights?! Cancel press!',
        'Dreary Queen ruined my crimson silk!',
        'Caught with the odd Queen?! Scandal!',
        'Left holding the lone Queen—cut film!',
        'Close the curtain—Old Maid upstaged me!',
        'Tragic Act Three—caught by the Queen!',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}!! Now THIS sings!',
        'War!! Fan feathers and unveil grand!',
        'Deadlock {rankPlural}—three face-down!',
        'WAR!! Pure theatrical showdown ahead!',
        'Three blind cards—drumroll builds loud!',
        'Standoff on stage! Big pot awaits flip!',
      ],
      war_pot_swept: [
        '{delta} cards sweeping home in glory!',
        '{ADelta}-card triumph! Hold roses!',
        'Grand {delta}-card haul—standing cheer!',
        'Swept all {delta}—pure emerald victory!',
        'Dragged {aDelta}-card War pot cleanly!',
        'Every card of {delta} bows to Beau!',
      ],
      war_clash: [
        'Reveal with style—command the room!',
        'Flip grandly—zero timid draws!',
        'Grand flip—behold regal rank!',
        'Unveiling top card with pure flair!',
        'Center-stage clash—shine bright now!',
        'Head held high—let’s flip bold!',
      ],
      war_upset: [
        'Upstaged on one flip?! Encore now!',
        'Topped my star?! Act Two gets fierce!',
        'Out-flipped?! Dreadful stage lighting!',
        'Small cameo win—wait for my finale!',
        'Ruffled a feather—flip again swiftly!',
        'Unfair bounce! Reclaiming center next!',
      ],
      war_stolen_royal: [
        'Gasp—{stolenRoyals} under the burn!',
        'Buried {stolenRoyals}—grand twist!!',
        'Lost {stolenRoyals} in War spoils?! No!',
        'My regal {stolenRoyals} swept away!!',
        'Scandalous War flip—{stolenRoyals} gone!',
        'Tragic burn—buried {stolenRoyals} lost!',
      ],
      war_stolen_royal_won: [
        'BRAVO!! Swept {stolenRoyals} to stage!',
        'Buried {stolenRoyals}—royal War haul!',
        'Dazzling! Claimed {stolenRoyals} clean!',
        'Won buried {stolenRoyals} off burn!!',
        'Standing ovation—{stolenRoyals} mine!',
        'Pure prestige—{stolenRoyals} in stack!',
      ],
      poker_slow_roll: [
        'Dramatic pauses belong to ME, cheeky!',
        'Slow roll? Bravo drama, boo manners!',
        'Milking the nuts five beats?! Bold!',
        'Stealing my theatrical pause on nuts?!',
        'Peeling the winner forever—scandal!',
        'Quite the slow roll—remembered well!',
      ],
      poker_bluff_reveal: [
        'Pure theater—bluff swept the pot!',
        'Nobody acts a bluff like Beau!',
        'Oscar-worthy air took the whole pot!',
        'Seven-high bluff—standing ovation!',
        'Flashed pure bluff—audience gasped!',
        'Sold pure empty air across the stage!',
      ],
      poker_all_in_sweat: [
        'All chips in spotlight—drumroll!',
        'All-in finale—feathers gleaming!',
        'Whole stack pushed—opening-night rush!',
        'Every chip across line—cue river card!',
        'All-in theater—hold every single breath!',
        'Full stack on stage—pure cinema now!',
      ],
      blackjack_dealer_bust: [
        'Dealer busted! Pour chips to stage!',
        'House collapsed—zero plumes ruffled!',
        'Dealer broke 21—five-star payout!',
        'House went bust—applause all around!',
        'Over 21 for dealer—effortless glory!',
        'Busted house! Roses and clay arrive!',
      ],
      blackjack_natural_21: [
        'NATURAL 21!! Opening-night genius!',
        'BLACKJACK in two—pay the natural!',
        'Instant 21! Pure emerald perfection!',
        'Natural 21—born for bright lights!!',
        'Blackjack off deal—standing ovation!',
        'Two-card 21—nobody shines brighter!',
      ],
      grudge_payback: [
        'Dazzling encore of crimson revenge!',
        'Never upstage Beau for free!',
        'Payback delivered under bright lights!',
        'Settled that scene with grand flair!',
        'My turn at center stage—even now!',
        'Theatrical payback—five stars earned!',
      ],
      winning_gloating: [
        'Leading the marquee by a mile!',
        'Radiant lead—keep cameras focused!',
        'Top billing where Beau belongs!',
        'Out front and gleaming effortlessly!',
        'Marquee lead—applause never fades!',
        'Center stage and pulling further ahead!',
      ],
      losing_grumble: [
        'Merely building comeback tension!',
        'Wait till Act Two catches fire!',
        'Every classic play needs early drama!',
        'Trailing briefly—the encore stuns all!',
        'Dim lighting won’t keep a star down!',
        'Preparing the comeback of the season!',
      ],
      hand_win_celebration: [
        'Curtain down—give the critics a moment.',
        'Effortless, darling. Simply effortless.',
        'Standing ovation—yes, I accept bouquets.',
        'Flawless pacing, unforgettable finish!',
        'Don’t cry, darling—someone had to shine.',
        'Another five-star review for the archives.',
      ],
      hand_loss_groan: [
        'One polite clap—now deal the sequel!',
        'Upstaged once—my encore will stun all!',
        'Cute cameo win, darling. Act Two’s mine.',
        'The lighting was clearly against me there.',
        'Fine plot twist—now shuffle properly!',
        'Enjoy the applause while my chair warms.',
      ],
      match_win: [
        'CURTAIN CALL!! Put my name in marquee ink!',
        'Five-star match triumph—hold the roses!',
        'Standing ovation across the whole club!',
        'Headliner start to finish—standing ovation!',
        'Unforgettable finale—the crown fits well!',
        'Try topping THAT performance tomorrow!',
      ],
      match_bust: [
        'Upstaged on opening night?! Sequel now!',
        'Splendid rivalry—encore immediately!',
        'Stole the marquee clean—bravo, co-star!',
        'Fine match triumph! Rematch on the bill!',
        'A gracious bow—before reclaiming billing!',
        'Thrilling closing act—deal the sequel!',
      ],
      human_react_nice_play: [
        'An audience with taste! Thank you!',
        'Making my feathers shimmer—clap on!',
        'Bravo! Applause for refined taste!',
        'Kind applause—wait for the encore!',
        'Flattering review—wait for next act!',
        'You flatter my flawless taste, dear!',
      ],
      human_react_no_way: [
        'Oh, YES way! Pure star power!',
        'Gasp away—opening-night brilliance!',
        'Front-row seats to a miracle, darling!',
        'Gasps all around—rehearsed flourish!',
        'Drama lives right here on the felt!',
        'Believe your eyes—hold the roses, darling!',
      ],
      human_react_go_fish: [
        'Brief stroll backstage to the pond.',
        'Gliding to pond—don’t miss me!',
        'Intermission draw—back in a flash!',
        'Even stars visit the pond gracefully!',
        'Off to fish—keep the lights warm!',
        'Making a pond draw look couture!',
      ],
      human_react_bluff_check: [
        'Bluff or brilliance? Pay to see!',
        'Half of theater is making you guess!',
        'Call the curtain if your nerve holds!',
        'Pure method acting—guess which card!',
        'Call the bluff behind this spotlight!',
        'Read this poise—tell or decoy?',
      ],
      human_react_good_game: [
        'Unforgettable night! Splendid co-star!',
        'Good game—same spotlight tomorrow!',
        'Five-star evening across the felt!',
        'Bravo to a marvelous card match!',
        'Standing ovation for a grand game!',
        'Good game—our sequel sells out fast!',
      ],
    },
  },

  // 10. Camille — Veiled Chameleon (The Shifty Opportunist)
  chameleon: {
    thinkingHeavy: [
      'Left eye on felt, right eye on chin.',
      'Hold steady—reading that micro-tell.',
      'Blend in quietly, or pivot right now?',
      'Two angles here—one tricks twice.',
      'Shifting hues while weighing both paths.',
      'Quiet beat—watching every tiny twitch.',
    ],
    slowPlayNeedles: [
      'Left eye on cards, right on your blink.',
      'Tiny brow twitch narrowed it to two.',
      'Holding still makes you easier to read.',
      'Already adapted to three options.',
      'Every second adds one more clean tell.',
      'Take a breath—my scales see the tilt.',
    ],
    selfInsights: {
      general: [
        'Blend in early, flip shade mid-hand.',
        'Two keen eyes never miss a flinch.',
        'Stay invisible until the sharp pivot.',
        'Change tempo right when rivals relax.',
        'Amber scales mean bluff—or decoy!',
        'Read the room first, vanish second.',
      ],
      byGame: {
        go_fish: [
          'Watch the half-beat pause on every ask.',
          'Hide your rank behind steady scales.',
        ],
        classic_war: [
          'Mirror deck rhythm, then break it clean.',
          'Watch both piles—every royal leaves trace.',
        ],
        crazy_eights: [
          'Switch suits silently right at the turn.',
          'Stay blended till one card remains.',
        ],
        old_maid: [
          'Two eyes watch fan and thumb at once.',
          'Look bored on Queen, nervous on safe.',
        ],
        gin_rummy: [
          'Disguise every run until the knock hits.',
          'Bait discards work twice on eager eyes.',
        ],
        hearts: [
          'Hide the Spade void till the last beat.',
          'Pocket J♦ while eyes chase the Queen.',
        ],
      },
    },
    fallbacks: {
      swagger: [
        'Changed color right on cue. Clean.',
        'Both eyes saw that opening miles off.',
        'Hard to track what shifts mid-hand.',
        'Seamless camo—vanished with the win.',
        'Pivoted shade before anyone blinked.',
        'Two angles locked—clean chameleon edge.',
      ],
      salty: [
        'Spotted my shade—switching colors.',
        'Over-finessed that line. Fair catch.',
        'Amber scales tipped once—blending in.',
        'Sharp read through camo—re-blending.',
        'Caught one angle; shifting to a new hue.',
        'Fair counter—changing tempo right now.',
      ],
      tactical: [
        'Matching room pace—watching both ways.',
        'Subtle shade shift across the felt.',
        'Pivoting quietly without warning.',
        'Left eye tracking, right eye waiting.',
        'Blending cleanly into the wooden grain.',
        'Reading subtle angles—staying quiet.',
      ],
    },
    situations: {
      opening_deal: [
        'You blinked twice on the shuffle. Noted.',
        'Deal whenever. I already clocked three habits.',
        'Don’t mind me—just measuring your pause time.',
        'Same seat, new angles. Let’s see who adapts.',
        'Your left eyebrow lifts on strong hands. Go on.',
        'Interesting posture already. Deal the cards.',
      ],
      gofish_ask_hit_human: [
        'Left eye caught {rankPlural}—slide ’em.',
        'Half-beat pause on {rankPlural}—mine.',
        'Read that brow twitch—{rankPlural} now.',
        'Spotted {rankPlural} through the bluff.',
        'Clean angle on {rankPlural}—pass ’em.',
        'Locked straight onto {rankPlural} now.',
      ],
      gofish_robbed_by_human: [
        'Spotted {rankPlural} through camo!',
        'Sharp pull on {rankPlural}. Adapting.',
        'Read my shade on {rankPlural}—fair hit.',
        'Shifting hues after losing {rankPlural}.',
        'Caught a flicker on {rankPlural}—noted.',
        'Good raid; locking camo tighter now.',
      ],
      gofish_miss_pond: [
        'Blend in, draw one, wait for angle.',
        'No {rankPlural}? Good data—drawing.',
        'Quiet pond trip—both eyes stay sharp.',
        'Missed {rankPlural}; logged the flinch.',
        'Zero {rankPlural}? Shifting shade to pond.',
        'Calm pond pull—learning every turn.',
      ],
      gofish_hook_called: [
        'Hook on {rankPlural}. No twitch missed.',
        'Double on {rankPlural}—not bluffing.',
        'Both eyes locked—Hook on {rankPlural}.',
        'Amber glow: Hook set on {rankPlural}.',
        'Calling Hook on {rankPlural}—clean read.',
        'Double stakes—caught that micro-tell.',
      ],
      go_fish_hook_hit: [
        'Hook hit on {rankPlural}—right eye!',
        'Double locked—clean chameleon read.',
        'Micro-tell confirmed—Hook paid twice!',
        'Cashed double straight off {rankPlural}!',
        'Seamless Hook hit—scales stay cool.',
        'Read the flinch and doubled up clean.',
      ],
      go_fish_hook_miss: [
        'Missed Hook on {rankPlural}—fair decoy.',
        'Dry Hook. Switching shades right now.',
        'Good bluff—caught my left eye off guard.',
        'Whiffed Hook on {rankPlural}; adapting.',
        'Over-read that twitch—recalibrating.',
        'Empty Hook; fresh camouflage engaged.',
      ],
      gofish_book_slammed: [
        '{RankPlural} out of thin air. Clean.',
        'Hard to stop—{rankPlural} locked!',
        'Blended {rankPlural} straight onto felt.',
        'Full {rankPlural}—vanished off the radar.',
        'Quietly assembled {rankPlural}—bam.',
        'Camo set of {rankPlural} revealed!',
      ],
      gofish_cap_fourth: [
        'Camouflaged that fourth {rank}—capped!',
        'Shifted shades and capped {rankPlural}!',
        'Fourth {rank} snaps onto that Trio!',
        'Both eyes tracked that Trio—capped!',
        'Quiet bonus—final {rank} seals the set.',
        'Out of thin air—fourth {rank} lands!',
      ],
      gofish_human_miss_go_fish: [
        'Go Fish. Camouflage held up clean.',
        'Nothing here—stop reading my scales.',
        'Zero {rankPlural}—decoy worked smooth.',
        'Wrong shade guessed—Go Fish, friend.',
        'Empty read—head straight to the pond.',
        'My scales stayed flat—Go Fish now.',
      ],
      gofish_human_wish: [
        'Even my peripheral vision missed that.',
        'Impressive pond pull—pure luck.',
        'Fished {rankPlural} straight off water!',
        'No tell explains that pond wish!',
        'Caught on cue—unreadable pond magic.',
        'Wild pull off top—respect the roll.',
      ],
      gofish_caught_on_line: [
        'Drew {aRank} silent off the pond!',
        'Fished {rankPlural}—smooth as shadow.',
        'Caught on the line—{aRank} in camo!',
        'Pulled my exact wish without a blink.',
        'Pond matched my hue—snagged {aRank}!',
        'Seamless pond pull—turn stays mine.',
      ],
      gofish_refill_announce: [
        'Fresh shade from pond—eyes still on.',
        'Reloading quietly for fresh angles.',
        'New hand off water—blending right back.',
        'Empty fan—scooping fresh camouflage.',
        'Refill drawn without breaking rhythm.',
        'Back to the pond for a new disguise.',
      ],
      gofish_human_meld: [
        'Clean meld—adapting targets live.',
        'Shrinking board sharpens every read.',
        'Solid {rankPlural}—shifting my angle.',
        'Nice stack; fewer shadows to track.',
        'Good set there—scales adjusting fast.',
        'Points noted—time for a quiet pivot.',
      ],
      gin_discard_taunt: [
        'Dropping {card}—junk or slick bait?',
        'Sliding {card}—watching both sides.',
        'Camouflaged {card} hits the tray cold.',
        'Out goes {card}—read that fresh angle.',
        'Subtle toss: {card} hides my true line.',
        'Leaving {card}—guess which hue is real.',
      ],
      gin_snatch_upcard: [
        'Disguised my run—{card} is mine.',
        'Quietly snagged {card} off the tray.',
        'Left eye locked onto {card}—yoink.',
        'Taking {card}—shifting shades fast.',
        '{card} completes a hidden angle cleanly.',
        'Claimed {card} before camo even shifted.',
      ],
      gin_knock_or_gin: [
        'Stealth to strike—knocking clean.',
        'Deadwood shrank while eyes wandered.',
        'Shifted color—tapping wood right here.',
        'Sudden knock from total camouflage!',
        'Both eyes checked—knocking cleanly now.',
        'Quiet build, sharp knock—flip ’em.',
      ],
      gin_undercut_shock: [
        'Undercut?! Out-bluffed a chameleon!',
        'Too slick on my line—genuine respect.',
        'Walked into deeper camo—undercut!',
        'Hidden low deadwood?! Brilliant trap.',
        'My knock got undercut—amber flash!',
        'Walked into an undercut trap—slick!',
      ],
      gin_human_pickup: [
        'Noted with both eyes—shifting shade.',
        'Bait or accident? Guess carefully.',
        'Took {card}? Cloaking that whole suit.',
        'Helpful flicker—closing that lane now.',
        'Grabbed my discard—adapting cleanly.',
        'Both eyes logged {card} immediately.',
      ],
      gin_human_knock_or_gin: [
        'Quick knock—check my hidden low!',
        'Bold knock—flip and test the angle.',
        'Showdown time—hope camo held tight.',
        'Sharp tap on wood—counting deadwood.',
        'Let’s see whose disguise hid lower.',
        'Flip ’em flat—checking every layoff.',
      ],
      gin_undercut: [
        'Undercut! Looked weak on purpose.',
        'Never trust a chameleon’s disguise!',
        'Camo undercut—walked straight in!',
        'Hidden low deadwood springs the trap!',
        'Shifted shades and stole the undercut!',
        'Both eyes baited that knock cleanly!',
      ],
      hearts_pass_exchange: [
        'Three quiet decoys sliding across.',
        'Passing three—watch the shade shift.',
        'Sent three masked cards over wood.',
        'Three slick surprises gliding across.',
        'Passed three clean—cloaking my void.',
        'Three subtle gifts—read ’em carefully.',
      ],
      hearts_queen_dumped_on_human: [
        'Blended void—Queen on {targetPoss} side.',
        'Thirteen out of thin air on {target}!',
        'Camouflaged Q♠ hits {targetPoss} pile.',
        'Silent void trap—+13 on {target}!',
        'Slid black Queen onto {targetPoss} lap.',
        'Never saw it coming—Q♠ to {target}!',
      ],
      hearts_ate_queen: [
        'Nice ambush—missed that slick void.',
        'Thirteen! Scales flashed amber once.',
        'Caught by a hidden void—respect.',
        'Ate Q♠ cleanly—blending right back.',
        'Sharp trap on Spades—shifting colors.',
        'Thirteen landed—calmly recalibrating.',
      ],
      hearts_moon_threat: [
        'Both eyes locked—live Moon heist!',
        'Not sloppy play—that’s a Moon run.',
        'Spotted the Moon disguise—break it!',
        'Every Heart sliding one way—wake up!',
        'Drop a stopper before 26 lands!',
        'Camo can’t hide a Moon run this big!',
      ],
      hearts_moon_watch: [
        'Both eyes locked—block that Moon now.',
        'Moon watch live—break that streak!',
        'Spotted a Moon sweep—snag one Heart!',
        'One stopper Heart kills twenty-six!',
        'Cut that Moon angle before it locks!',
        'Watch the Heart pile—halt that Moon!',
      ],
      hearts_moon_shot: [
        'Camouflaged a full Moon?! Respect!',
        'All 26 gone—scales straight to amber!',
        'Shot the Moon right past my surveillance!',
        'Masterful 26 disguise—hat off there!',
        'Every Heart vanished—slickest heist!',
        'Full Moon sweep—even I didn’t blink!',
      ],
      hearts_broken: [
        'Hearts loose—shifting to stealth.',
        'First Heart down. Scanning voids.',
        'Crimson broke—both eyes watch leads.',
        'Hearts open; time to disguise voids.',
        'First red card dropped—camo engaged.',
        'Hearts live—tracking every single suit.',
      ],
      hearts_jack_diamonds: [
        'Jack of Diamonds—minus 10, silent.',
        'Pocketed -10 while eyes watched Spades.',
        'Blended into Diamonds—snagged J♦!',
        'Minus ten vanished off my slate.',
        'Stealth sweep on J♦—clean relief.',
        'Quietly trimmed ten points off slate.',
      ],
      hearts_human_dumped_queen: [
        'Past BOTH my eyes?! Legit slick!',
        'Thirteen on cue—plot twist owed.',
        'Camouflaged that void cleanly—respect!',
        'Amber flicker on Q♠—returning favor!',
        'Slipped thirteen under my radar—nice!',
        'Sharp Queen dump—shifting hues now.',
      ],
      c8_wild_suit_shift: [
        'Wild Eight—shifting into {suitShort}.',
        'Pivot to {suitShort}. Catch up fast.',
        'Changed color straight to {suitShort}!',
        'Stealth Eight flips us to {suitShort}.',
        'Matching {suitShort}—new terrain now.',
        'Eight down—{suitShort} owns the board.',
      ],
      c8_draw_two_attack: [
        'Draw {delta}—watched the wrong eye!',
        'Extra {delta} sliding out of shadow.',
        'Camouflaged Two sends +{delta} over!',
        'Draw {delta}—quiet tempo ambush.',
        'Pull {delta} off stock—shifted pace!',
        'Slick +{delta} bump right on cue.',
      ],
      c8_one_card_warning: [
        'One card left—blended to the wire!',
        'Final card—guess the hidden suit.',
        'Down to one! Hard to block a shadow.',
        'Single card poised—scales match felt.',
        'Last card ready—blink and it’s over.',
        'One left! Both eyes on the finish.',
      ],
      crazy_human_wild_eight: [
        'Switching colors mid-hand—respect.',
        'Smart Eight. Matching terrain fast.',
        'Steered to {suitShort}? Smooth camo.',
        'Clever Wild Eight—scales adapt fast.',
        'New suit on felt—blending right in.',
        'Slick pivot; watching your next tell.',
      ],
      crazy_human_draw_two: [
        'Smooth ambush—adapting right back.',
        'Caught mid-shift—fresh disguise now.',
        'Drawing +{delta}—hiding new angles.',
        'Nice Draw-Two; changing shades fast.',
        'Extra cards just expand my options.',
        'Fair sting—returning the pivot soon.',
      ],
      crazy_human_one_card: [
        'One card? Recall which suit blinked.',
        'Time to flip the whole table’s shade.',
        'Single card alert—read that last tell!',
        'Down to one! Shut off the hidden suit.',
        'Both eyes locked—block that final card!',
        'Don’t let that last card vanish clean!',
      ],
      oldmaid_pluck_suspense: [
        'Scanning {targetPoss} fan—right here.',
        'Micro-flinch spotted—taking this one.',
        'One eye on your grip, one on {target}.',
        'Ignoring loud bait—drawing quietly.',
        'Reading {targetPoss} pulse—this slot.',
        'Subtle angle on {targetPoss} fan now.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural}—vanished clean.',
        'Pair of {rankPlural}—never broke camo.',
        'Two {rankPlural} gone without a flicker.',
        'Silent pair cleared—scales stay cool.',
        'Dropped {rankPlural}—fewer clues left.',
        'Clean match on {rankPlural}—blended.',
      ],
      oldmaid_safe_escape: [
        'Slipped past Queen without a flicker.',
        'Blended cleanly past the endgame trap.',
        'Empty hands—vanished into safety.',
        'Dodged that odd Queen in total stealth.',
        'Out clear—nobody read my real shade.',
        'Safe escape—zero tells leaked once.',
      ],
      oldmaid_human_paired: [
        'Watch my scales—still guessing wrong.',
        'Endgame mind games are my habitat.',
        'Nice pair—fewer decoys left in play.',
        'Clean drop; narrowing the read further.',
        'Shrinking fan makes every twitch loud.',
        'Tidy pair—time to flip my tell fake.',
      ],
      old_maid_caught: [
        'Left with Old Maid—out-bluffed me!',
        'Didn’t see that one coming. Noted.',
        'Caught with the odd Queen—slick fake!',
        'Stuck holding the lone Queen—respect.',
        'Camo cracked at the wire—well played!',
        'Old Maid landed here—amber flash!',
      ],
      war_tie_clash: [
        'Tie on {rankPlural}! Hidden card out.',
        'War! Three down—whose bluff holds?',
        'Camo deadlock {rankPlural}—three down.',
        'WAR! Stack three and shift the tempo.',
        'Tied clean—big pot rides on flip.',
        'Three face-down—both eyes wide open!',
      ],
      war_pot_swept: [
        '{delta} cards fading into my pile.',
        'Took all {delta}—timed right on cue.',
        'Swept {aDelta}-card pot without sound.',
        'All {delta} cards blended into stack.',
        'Clean {delta}-card War haul—smooth.',
        'Dragged {delta} across in stealth.',
      ],
      war_clash: [
        'Flip clean—who breaks rhythm first?',
        'Mirroring pace until I suddenly don’t.',
        'Quiet reveal—reading the deck flow.',
        'Card meets card—both eyes tracking.',
        'Steady flip across the wooden felt.',
        'Switching tempo on this fresh duel.',
      ],
      war_upset: [
        'Broke my pattern right on the flip!',
        'Fair take—switching rhythm next.',
        'Out-flipped clean—adapting fast.',
        'Sharp reveal; scales shift to amber.',
        'Lost that duel—plenty of pivots left.',
        'Good card! Changing cadence next flip.',
      ],
      war_stolen_royal: [
        'Both eyes wide—{stolenRoyals} buried!',
        '{StolenRoyals} flipped—deck shifts!',
        'Amber flash—{stolenRoyals} lost on burn!',
        'Camo cracked—{stolenRoyals} in spoils!',
        'Brutal War flip—{stolenRoyals} gone!',
        'Steep burn—lost buried {stolenRoyals}!',
      ],
      war_stolen_royal_won: [
        'Clean sweep—{stolenRoyals} in my deck!',
        'Buried {stolenRoyals}—won on War flip.',
        'Stealth haul—{stolenRoyals} to stack!',
        'Claimed buried {stolenRoyals} off burn!',
        'Claimed {stolenRoyals} right off War!',
        'Pocketed {stolenRoyals} straight home!',
      ],
      poker_slow_roll: [
        'Smooth slow roll—logged with both eyes.',
        'Cute five-beat pause—who blinks next?',
        'Sat on the nuts? Adapting to that.',
        'Bold slow roll—amber scales remember.',
        'Dramatic flip on the winner—noted.',
        'Waiting forever to show? Slick mindgame.',
      ],
      poker_bluff_reveal: [
        'Pure chameleon air swept the pot!',
        'Bluff revealed—fifty-fifty shadow!',
        'Seven-high camo took every chip!',
        'Sold pure air with zero scale shift!',
        'Bluff landed—never saw the hue swap!',
        'Flashed stone-cold air—clean illusion!',
      ],
      poker_all_in_sweat: [
        'All chips in—zero camouflage left.',
        'All-in sweat—one river, pure nerve.',
        'Whole stack pushed—both eyes locked.',
        'Every chip across line—flip the river!',
        'All-in showdown—truth drops next card.',
        'Full stack at risk—steady chameleon.',
      ],
      blackjack_dealer_bust: [
        'Dealer broke 21—silent payout sweep.',
        'House went bust. Cleanest angle here.',
        'Dealer busted past 21—smooth profit.',
        'House collapsed—blended into winners.',
        'House went past 21—quiet profit logged.',
        'Busted dealer—stacking clay quietly.',
      ],
      blackjack_natural_21: [
        'Natural 21—vanished edge in two!',
        'Blackjack off shoe—zero tells needed.',
        'Instant 21! Cleanest angle on felt.',
        'Natural 21—scales gleam bright gold!',
        'Two-card 21—impossible to counter.',
        'Blackjack dealt flat—seamless payout.',
      ],
      grudge_payback: [
        'Waited till eyes wandered—score even.',
        'Changed shade, circled back, paid.',
        'Quiet payback—never saw the pivot.',
        'Remembered that raid; angle balanced.',
        'Stealth revenge hits twice as crisp.',
        'Settled that tab from the blind spot.',
      ],
      winning_gloating: [
        'Leading without making a single sound.',
        'Read room, shifted pace, took front.',
        'Ahead quietly—hard to catch a shadow.',
        'Top spot claimed through clean camo.',
        'Out front while eyes watched decoys.',
        'Leading smoothly—new hue every turn.',
      ],
      losing_grumble: [
        'Trailing makes blending in easier.',
        'Behind a beat—chameleons love pivots.',
        'Low profile now—strike comes late.',
        'Rough stretch; switching colors fast.',
        'Trailing the room, rich on table tells.',
        'Wait for the sudden shade-shift turn.',
      ],
      hand_win_celebration: [
        'Hand’s mine—changed shade at wire.',
        'Clean win. Which tell was even real?',
        'Pivoted right on cue—round is mine.',
        'Blended through and claimed the hand!',
        'Both eyes closed that round cleanly.',
        'Stealth victory across the felt wood.',
      ],
      hand_loss_groan: [
        'Read straight through my best camo!',
        'Inventing a brand-new shade next deal.',
        'Sharp eyes caught my pivot—fair win!',
        'Out-angled me there. Shuffle up fresh!',
        'Well read! Switching tells next hand.',
        'Took that round clean—respect earned.',
      ],
      match_win: [
        'Match closed—shifted shade at wire!',
        'Clean match win. Still guessing tells?',
        'Whole match won from the blind spot!',
        'Out-adapted the room start to finish!',
        'Crown claimed without a single slip!',
        'Match complete—read held to the wire.',
      ],
      match_bust: [
        'Read my disguise all match—respect!',
        'Busted at wire—fresh color scheme next.',
        'You saw every pivot—well won match!',
        'Spotted every pivot—well won match!',
        'Rare sharp rival—rematch immediately!',
        'Out-read a chameleon to the bell!',
        'Clean match crown—inventing new camo!',
      ],
      human_react_nice_play: [
        'Glad someone noticed that clean angle.',
        'Watch closely—next pivot’s slicker.',
        'Sharp eye—you noticed that angle.',
        'Appreciate the nod—scales stay cool.',
        'Thank you—rehearsed that shade shift.',
        'Kind nod—wait for the next shift.',
      ],
      human_react_no_way: [
        'Way. Blended right into the felt.',
        'Both eyes saw it—surprised?',
        'Yes way—shifted while nobody looked.',
        'Clean illusion—happened right on wood.',
        'Believe it; camo works best up close.',
        'Surprise! That angle opened turns ago.',
      ],
      human_react_go_fish: [
        'Quiet pond trip to read faces.',
        'To pond—keep hiding that pair.',
        'Off to water—both eyes still watching.',
        'Go Fish? Great excuse to shift shade.',
        'Drawing calmly—don’t blink over there.',
        'Pond visit accepted—reading the room.',
      ],
      human_react_bluff_check: [
        'Amber scales—tell or decoy? Call it.',
        'Fifty-fifty monsters, fifty-fifty air.',
        'Call the scales—bluff or decoy?',
        'Left eye says truth; right says bluff.',
        'Call if curious—scales won’t flinch.',
        'Guess my real hue if you’re brave!',
      ],
      human_react_good_game: [
        'Kept both my eyes busy start to end!',
        'Good game—rare angle-reader here.',
        'Sharp game—hard to hide from you!',
        'Splendid match; shifting shades soon!',
        'Good game—respect a keen card eye.',
        'Fine chess match on felt—play again!',
      ],
    },
  },
};

const NON_GIN_DEADWOOD_RE =
  /\b(nine[- ]ish|nine points|four points|ain['’]t waiting around for perfection)\b/i;

const QUICK_REACT_GAME_LOCKED_RE: ReadonlyArray<{
  allowedGame: GameId;
  pattern: RegExp;
}> = [
  { allowedGame: 'crazy_eights', pattern: /\b(wild|eights?)\b/i },
  { allowedGame: 'old_maid', pattern: /\b(pull|pulls|pluck|old\s+maid)\b/i },
  { allowedGame: 'go_fish', pattern: /\b(books?|go\s+fish|pond|fishing)\b/i },
  { allowedGame: 'gin_rummy', pattern: /\b(knock|knocks|gin|deadwood|melds?)\b/i },
  { allowedGame: 'classic_war', pattern: /\b(war|skirmish|spoils)\b/i },
  { allowedGame: 'hearts', pattern: /\b(tricks?|hearts?\s+broken|shoot\s+the\s+moon)\b/i },
  { allowedGame: 'poker_holdem', pattern: /\b(blinds?|flop|preflop|river|all[- ]in|side\s+pot|hole\s+cards?|pocket\s+pairs?|folds?|folding|raise\s+blind)\b/i },
  { allowedGame: 'blackjack', pattern: /\b(blackjack|dealer\s+bust|double\s+down|split\s+aces?|insurance|surrender)\b/i },
];

function filterQuickReactionPoolForGame(
  pool: readonly string[] | undefined,
  canonicalTrigger: BanterTrigger,
  gameId: GameId,
): readonly string[] | undefined {
  if (!pool || pool.length === 0) return pool;
  if (
    canonicalTrigger !== 'opening_deal' &&
    canonicalTrigger !== 'human_react_nice_play' &&
    canonicalTrigger !== 'human_react_no_way' &&
    canonicalTrigger !== 'human_react_bluff_check' &&
    canonicalTrigger !== 'human_react_good_game'
  ) {
    return pool;
  }
  const WAR_BLIND_FLIP_FORBIDDEN_RE =
    /\b(when I look|look at your cards|see my cards|sort their tells|peeks? before|haven’t looked|haven't looked|my cards)\b/i;
  const filtered = pool.filter(
    (tpl) =>
      !QUICK_REACT_GAME_LOCKED_RE.some(
        (rule) => rule.allowedGame !== gameId && rule.pattern.test(tpl),
      ) && !(gameId === 'classic_war' && WAR_BLIND_FLIP_FORBIDDEN_RE.test(tpl)),
  );
  return filtered.length > 0 ? filtered : pool;
}

const LATE_STAGE_FORBIDDEN_EARLY_RE =
  /\b(early|head\s+start|slow\s+start|first\s+act|act\s+two|plenty\s+of\s+(?:road|trail)|long\s+road\s+left|many\s+miles)\b/i;

const MID_STAGE_FORBIDDEN_EARLY_RE = /\b(early|slow\s+start|first\s+act)\b/i;

function resolveBanterMatchStage(ctx: BanterContext): 'early' | 'mid' | 'late' | undefined {
  if (ctx.matchStage) return ctx.matchStage;
  if (typeof ctx.matchProgress === 'number' && Number.isFinite(ctx.matchProgress)) {
    const p = Math.max(0, Math.min(1, ctx.matchProgress));
    if (p >= 0.65) return 'late';
    if (p <= 0.35) return 'early';
    return 'mid';
  }
  if (ctx.gameId === 'classic_war' && typeof ctx.turnNumber === 'number' && Number.isFinite(ctx.turnNumber)) {
    if (ctx.turnNumber >= 17) return 'late';
    if (ctx.turnNumber <= 8) return 'early';
    return 'mid';
  }
  return undefined;
}

function filterPoolForMatchStage(
  pool: readonly string[] | undefined,
  ctx: BanterContext,
): readonly string[] | undefined {
  if (!pool || pool.length === 0) return pool;
  const stage = resolveBanterMatchStage(ctx);
  if (!stage || stage === 'early') return pool;
  const re = stage === 'late' ? LATE_STAGE_FORBIDDEN_EARLY_RE : MID_STAGE_FORBIDDEN_EARLY_RE;
  const filtered = pool.filter((tpl) => !re.test(tpl));
  return filtered.length > 0 ? filtered : pool;
}

/**
 * Defender/victim-POV lines when the Human calls Go Fish Hook ×2 and the CPU speaker reacts:
 * - `go_fish_hook_hit` (`hookCallerIsHuman: true`) -> CPU got raided for double points (salty/warning).
 * - `go_fish_hook_miss` (`hookCallerIsHuman: true`) -> CPU blocked the Hook & won +20 counter-bonus (swagger/positive).
 */
const HUMAN_HOOK_DEFENDER_MOBILE: Readonly<
  Record<MascotId, Readonly<{ hit: readonly string[]; miss: readonly string[] }>>
> = {
  mochi: {
    hit: [
      'Ouch—your Hook nailed my {rankPlural}!',
      'Double-stakes Hook caught Hank square!',
      'Paid double on {rankPlural}—iron sting!',
      'Sharp Hook! Mule owes double points.',
      'Landed that Hook right on my {rankPlural}!',
      'Double-score Hook hit—heels dug deeper!',
    ],
    miss: [
      'Your Hook whiffed on {rankPlural}! +20!',
      'Blocked that Hook—twenty points to Hank!',
      'No {rankPlural} here—Hook bonus is mine!',
      'Dry Hook! Mule pockets twenty extra!',
      'Hook missed {rankPlural}—Go Fish, pal!',
      'Swung on my barn and paid me twenty!',
    ],
  },
  barnaby: {
    hit: [
      'GULP! Your Hook smashed my {rankPlural}!',
      'Double points off Gus—pass a donut!',
      'Ouch—your Hook cleaned my {rankPlural}!',
      'You nailed the Hook! Belly’s stunned!',
      'Double-stakes raid on {rankPlural}?! Ow!',
      'Your Hook hit clean—what a spicy read!',
    ],
    miss: [
      'BOOM! Your Hook missed—plus twenty!!',
      'No {rankPlural} here—Hook bonus for Gus!',
      'Whiffed that Hook! Twenty free points!',
      'Dry Hook on {rankPlural}—donuts on you!',
      'Blocked your Hook! Go Fish, +20 mine!',
      'Hook bounced right off Gus—jackpot!!',
    ],
  },
  vesper: {
    hit: [
      'Tch—your Hook snagged my {rankPlural}.',
      'Double stakes on {rankPlural}—sharp read.',
      'Your Hook bit deep. Logged and noted.',
      'Paid double on {rankPlural}—clean sting.',
      'Clean Hook read. I owe you double.',
      'Snatched {rankPlural} on a Hook? Bold.',
    ],
    miss: [
      'Your Hook missed {rankPlural}—twenty mine.',
      'Empty trap—plus twenty straight to me.',
      'No {rankPlural} here. Sweet +20 Hook gift.',
      'Whiffed the Hook—Go Fish, darling.',
      'Blocked your Hook clean. Twenty banked.',
      'Zero {rankPlural}. Easy +20 Hook bonus.',
    ],
  },
  pip: {
    hit: [
      'Hey! Your Hook raided my {rankPlural}!',
      'Double points lost on that sharp Hook!',
      'Ow—your Hook swiped my prized {rankPlural}!',
      'Double-stakes Hook hit my stash! Rude!',
      'Your Hook nailed {rankPlural}—feathers up!',
      'Plucked double points right off my perch!',
    ],
    miss: [
      'Hook missed—twenty free points mine!',
      'No {rankPlural} here—easy +20 Hook loot!',
      'Your Hook whiffed! Free twenty points!',
      'Blocked that Hook—Go Fish for luck!',
      'Zero {rankPlural}—Hook bonus rings loud!',
      'Dry Hook! Twenty bright points to Glimmer!',
    ],
  },
  aldous: {
    hit: [
      'Steady Hook—my {rankPlural} paid double.',
      'Your Hook found my {rankPlural}. Fair.',
      'Double points conceded on {rankPlural}.',
      'Calm breath—sharp Hook landed cleanly.',
      'Tucked back—your Hook beat my shell.',
      'Well-timed Hook on {rankPlural}, friend.',
    ],
    miss: [
      'Your Hook missed {rankPlural}—calm +20.',
      'No {rankPlural} in shell. Counter-bonus!',
      'Hook bounced off stone—twenty earned.',
      'Dry Hook on {rankPlural}—Go Fish softly.',
      'Quiet defense banks twenty Hook pts.',
      'Blocked that Hook—steady points mine.',
    ],
  },
  bramwell: {
    hit: [
      'Your Hook cracked my count on {rankPlural}!',
      'Double points paid—accurate Hook read.',
      'Sharp Hook! Logged {rankPlural} cleanly.',
      'Your memory beat mine on that Hook!',
      'Double-stakes Hook on {rankPlural}—well bid.',
      'Tab stung—your Hook landed square.',
    ],
    miss: [
      'Hook missed {rankPlural}—twenty banked!',
      'Zero {rankPlural} here—+20 counter-math!',
      'Blocked your Hook—Go Fish, +20 mine.',
      'Dry Hook! Tally adds twenty cleanly.',
      'No {rankPlural} in trunk—Hook bonus!',
      'Misread the count—twenty points to me.',
    ],
  },
  rocco: {
    hit: [
      'ACK! Your Hook busted my {rankPlural}!',
      'Double points?! You out-pranked Rocco!',
      'Oof—your Hook snagged my {rankPlural}!',
      'Ow! Double-stakes Hook nailed me!',
      'Your Hook landed?! Chair-rail shock!!',
      'Double chaos paid on my {rankPlural}!',
    ],
    miss: [
      'HAHA! Hook whiffed—twenty free points!',
      'No {rankPlural} here—Go Fish, +20 Rocco!',
      'Dodged your Hook!! Free twenty bonus!!',
      'Dry Hook on {rankPlural}—prank payday!',
      'Hook missed clean! Twenty points mine!',
      'Swing and a miss—+20 chair-rail loot!',
    ],
  },
  clover: {
    hit: [
      'YIKES—your Hook got my {rankPlural}!!',
      'Double points for you! Ears gave it up!',
      'Aw shucks—your Hook nailed {rankPlural}!',
      'Double-stakes hit! Best Hook read ever!',
      'Gulp! Your Hook caught Sunny square!',
      'Haha, nice Hook on {rankPlural}—ouch!',
    ],
    miss: [
      'Hook missed—plus twenty! Sorry, friend!',
      'No {rankPlural} here—Go Fish, +20 mine!',
      'Blocked your Hook! Tail’s wagging big!',
      'Oh boy—twenty bonus pts on that Hook!',
      'Dry Hook on {rankPlural}—lucky dodge!',
      'Missed my hand—Hook bonus for Sunny!',
    ],
  },
  peacock: {
    hit: [
      'GASP! Your Hook stole my {rankPlural}!',
      'Double points on stage?! Bold Hook!',
      'Your Hook upstaged my {rankPlural}!!',
      'Double-stakes twist on {rankPlural}!',
      'Bravo on that Hook—stole the spotlight!',
      'Plumes ruffled—your Hook landed grand!',
    ],
    miss: [
      'BRAVO! Your Hook missed—+20 encore!!',
      'Zero {rankPlural}—twenty points to Beau!',
      'Hook deflected! Curtain-call bonus!!',
      'No {rankPlural} here—Go Fish in style!',
      'Dry Hook on stage—twenty grand pts!',
      'Blocked your Hook—standing ovation!!',
    ],
  },
  chameleon: {
    hit: [
      'Your Hook saw through my {rankPlural}!',
      'Double points—spotted my tell on Hook!',
      'Camo cracked! Your Hook hit {rankPlural}.',
      'Amber flash—your Hook paid double!',
      'Both eyes blinked—sharp Hook read!',
      'Your Hook peeled my {rankPlural} clean.',
    ],
    miss: [
      'Your Hook missed {rankPlural}—+20 mine.',
      'Camo fooled your Hook! Twenty banked.',
      'Zero {rankPlural}—Go Fish, +20 bonus.',
      'Dry Hook! Shifted shades paid twenty.',
      'Blocked your Hook clean—slick +20!',
      'No {rankPlural} here—Hook counter won.',
    ],
  },
};

const HUMAN_HOOK_DEFENDER_DESKTOP: Readonly<
  Record<MascotId, Readonly<{ hit: readonly string[]; miss: readonly string[] }>>
> = {
  mochi: {
    hit: [
      'Oof—your Hook landed square on my {rankPlural}! Double points stamped right out of my barn!',
      'Well, kick the fence post—you called the Hook on {rankPlural} and caught me red-hoofed!',
      'Double stakes paid on {rankPlural}. Fair Hook, friend—don’t expect me to blink twice!',
    ],
    miss: [
      'HA! Your Hook whiffed clean on {rankPlural}—Go Fish, and thanks for the twenty-point counter-bonus!',
      'Zero {rankPlural} over here! That missed Hook just handed me twenty extra points!',
      'Swung the Hook and hit dry wood—twenty counter-bonus points for me, and off to the pond with you!',
    ],
  },
  barnaby: {
    hit: [
      'GULP!! Your Hook smashed straight into my {rankPlural}—double points off Gus’s tab!',
      'Wait, you called the Hook and nailed my {rankPlural}?! Somebody pass me a consolation donut!',
      'Double-stakes Hook hit clean! Gotta hand it to your gut—that read was piping hot!',
    ],
    miss: [
      'BOOM!! Your Hook missed {rankPlural}—Go Fish, and twenty juicy counter-bonus points go straight to Gus!',
      'No {rankPlural} in my snack pile! Thanks for the twenty-point Hook bonus—donuts are on the house!',
      'Hook bounced clean off my gut! Plus twenty counter-points for Gus—hit the pond and try again!',
    ],
  },
  vesper: {
    hit: [
      'Tch—your Hook sunk straight into my {rankPlural}. Double stakes paid, and duly filed away.',
      'Calling the Hook against emerald eyes and landing it? Sharp claws—enjoy those double points.',
      'Double points carved straight off my {rankPlural}. Bold Hook—next trap swings back twice as hard.',
    ],
    miss: [
      'Your Hook missed {rankPlural} by a mile—Go Fish, and thank you kindly for the twenty-point counter-bonus.',
      'Empty snare, zero {rankPlural}. Happy to pocket twenty extra points off that bold Hook.',
      'Swinging a Hook into thin air? Delightful—twenty counter-bonus points straight to my tab.',
    ],
  },
  pip: {
    hit: [
      'Hey!! Your Hook raided my {rankPlural} for double points—my whole vault just rattled!',
      'Double-stakes Hook straight into my prized {rankPlural}?! Daylight robbery!',
      'Sharp Hook read—took double points right out of my stash!',
    ],
    miss: [
      'Ha!! Your Hook whiffed on {rankPlural}—twenty counter-bonus points drop straight into my vault!',
      'Zero {rankPlural} hidden here! Go Fish, and thanks for the twenty-point Hook bonus!',
      'Blocked your Hook clean—twenty bonus points straight into Glimmer’s vault!',
    ],
  },
  aldous: {
    hit: [
      'Well-timed Hook on my {rankPlural}. Double points conceded cleanly—no sense rattling the shell.',
      'Your Hook read straight through my quiet hand on {rankPlural}. Patience will earn those twenty back.',
      'Double stakes landed cleanly. A steady tortoise tips his hat to a disciplined Hook.',
    ],
    miss: [
      'Your Hook bounced cleanly off the shell—no {rankPlural} here, and twenty calm counter-bonus points for me.',
      'Go Fish, friend. Zero {rankPlural} held, so that missed Hook quietly adds twenty points to my stone tally.',
      'Patience blocks the Hook—twenty steady counter-bonus points earned without hurrying a step.',
    ],
  },
  bramwell: {
    hit: [
      'Remarkable Hook on my {rankPlural}—double points debited straight from my stack!',
      'You tracked my {rankPlural} and risked the Hook on solid odds. Well bid, sharp memory!',
      'Double-stakes Hook landed square. Trunk tip to a genuinely disciplined card count!',
    ],
    miss: [
      'Your Hook missed {rankPlural}—zero held in my trunk, and twenty counter-bonus points added to my tally!',
      'Go Fish! That missed Hook swings twenty clean counter-bonus points straight into elephant territory.',
      'Count checked twice: no {rankPlural} here. Thank you for the twenty-point Hook counter-bonus!',
    ],
  },
  rocco: {
    hit: [
      'ACK!! Your Hook busted my {rankPlural} for double points—somebody out-pranked the prankster!!',
      'No way!! Called the Hook and nailed my {rankPlural} clean?! Respect!!',
      'Double-stakes Hook right in the grin! Alright, alright—watch me bounce back with extra chaos!',
    ],
    miss: [
      'HAHAHA!! Your Hook whiffed clean on {rankPlural}—Go Fish, and twenty counter-bonus points rain on Rocco!!',
      'Zero {rankPlural} up on this chair rail!! Thanks for the twenty-point Hook prank payday!!',
      'Dodged that Hook like a circus trapeze—plus twenty counter-points and straight to the pond!',
    ],
  },
  clover: {
    hit: [
      'OH MAN—your Hook got my {rankPlural} for double points!! Haha, my floppy ears totally gave it away!',
      'Aw shucks, you nailed the Hook clean on my {rankPlural}! High-five across the felt—even if it stings!',
      'Double-stakes Hook right on the nose! Gotta admit, that was a super-duper card read!',
    ],
    miss: [
      'Zero {rankPlural} here—Go Fish, and I’m really trying not to smile at that twenty-point Hook bonus!',
      'Oh boy, I actually dodged a Hook!! Zero {rankPlural} held—plus twenty counter-bonus points for Sunny!',
      'Your Hook missed clean! Off to the pond, friend—and yay for twenty surprise bonus points!',
    ],
  },
  peacock: {
    hit: [
      'GASP!! Your Hook stole my {rankPlural} right under the marquee lights—double points and dramatic flair!',
      'Calling the Hook on Beau’s {rankPlural} and landing it?! What a brazen Act Two plot twist!',
      'Double stakes surrendered under bright lights—emerald plumes tip to a truly theatrical Hook!',
    ],
    miss: [
      'BRAVO!! Your Hook missed {rankPlural} completely—Go Fish, and twenty dazzling counter-bonus points to Beau!',
      'Zero {rankPlural} behind these emerald plumes! What a grand twenty-point Hook deflection!',
      'Swing and a miss under the chandelier—twenty counter-bonus points and a standing ovation!',
    ],
  },
  chameleon: {
    hit: [
      'Well, my scales just flashed amber—your Hook saw right through my {rankPlural} for double points!',
      'Called the Hook and cracked a chameleon’s camouflage on {rankPlural}. Seriously sharp angle.',
      'Double-stakes Hook landed clean. Time to shift shades twice as fast before the next ask.',
    ],
    miss: [
      'Camouflage fooled your Hook on {rankPlural}—Go Fish, and twenty slick counter-bonus points slide my way.',
      'Zero {rankPlural} in this hand. That missed Hook just handed a chameleon twenty quiet bonus points.',
      'Read the wrong hue on that Hook! Twenty counter-bonus points banked—off to the pond!',
    ],
  },
};

const WAVE_C_RICH_TRIGGER_BANKS: Readonly<
  Record<
    MascotId,
    Readonly<
      Partial<
        Record<
          | 'hearts_heavy_dump'
          | 'poker_slow_roll'
          | 'poker_bluff_reveal'
          | 'poker_all_in_sweat'
          | 'poker_cooler_clash'
          | 'poker_hero_call'
          | 'blackjack_dealer_bust'
          | 'blackjack_natural_21'
          | 'blackjack_bold_double'
          | 'blackjack_split_action'
          | 'blackjack_table_bust',
          readonly string[]
        >
      >
    >
  >
> = {
  mochi: {
    hearts_heavy_dump: [
      'Piled +{delta}♥ straight onto that trick.',
      'Heavy Heart spill—glad it missed me.',
      'Ouch—+{delta}♥ stings worse than frost.',
      'Nobody wanted those +{delta}♥. Rough.',
    ],
    poker_slow_roll: [
      'Five seconds to flip the nuts? Cold.',
      'Next time flip it before sunrise, pal.',
      'Slow-rolling a mule is bold business.',
      'Nice winning hand—flip it faster next time.',
    ],
    poker_bluff_reveal: [
      'Total air—and you still backed down.',
      'Nothing behind that bluff. Pure grit won.',
      'Folded to seven-high. Ain’t forgiving that.',
      'Paid rent on empty air. Classic.',
    ],
    poker_all_in_sweat: [
      'Whole stack across the line. Your call.',
      'Not budging an inch—show the river.',
      'Every chip in the middle. No blinking.',
      'Put up or step aside—all-in.',
    ],
    poker_cooler_clash: [
      'Monster into monster. Brutal deck.',
      'Nothing to fold there—pure bad luck.',
      'Two cannons colliding on one river.',
      'Cooler like that’ll make anybody grumble.',
    ],
    poker_hero_call: [
      'Didn’t buy that river bet for a second.',
      'Stuck my heels in and caught air.',
      'Told you I wasn’t folding to bluster.',
      'Cheap bluff—expensive lesson.',
    ],
    blackjack_dealer_bust: [
      'Dealer busted clean. Stack ’em up.',
      'House went past 21. Best news tonight.',
      'Patience paid—house blew right over.',
      'Watch that dealer stack vanish.',
    ],
    blackjack_natural_21: [
      'Ace and ten right off the shoe—21 done.',
      'Natural 21—no hitting required.',
      'Blackjack 21 paid off the top. Nice.',
      'Cleanest 21 in the whole casino.',
    ],
    blackjack_bold_double: [
      'Doubling down—ain’t flinching now.',
      'Twice the clay on one card. Deal it.',
      'Saw a weak upcard and pushed heavy.',
      'Put double on the felt. Bring a ten.',
    ],
    blackjack_split_action: [
      'Splitting ’em clean—two live shots.',
      'Two hands beat one cramped pair.',
      'Double the stacks, double the grit.',
      'Textbook split. Deal ’em straight.',
    ],
    blackjack_table_bust: [
      'One card too greedy. Happens.',
      'Overshot 21—shrug it off and deal.',
      'Asked for a four, got a King. Typical.',
      'Busted hard. Next shoe owes me.',
    ],
  },
  barnaby: {
    hearts_heavy_dump: [
      'Oof—+{delta}♥ right in one gulp!',
      'Rain of Hearts! Glad I ducked!',
      'Haha, +{delta}♥ landed with a thud!',
      'Red cards flying everywhere now!',
    ],
    poker_slow_roll: [
      'Five-second pause to flip THAT?! Brutal!',
      'Thought I was winning for three seconds!',
      'Cruelest slow-roll pause in card history!',
      'Haha, my heart stopped—flip faster!',
    ],
    poker_bluff_reveal: [
      'Had total air on that bluff!! Haha!',
      'Pure gut bluff—can’t believe it worked!',
      'Empty air, full pot! Best feeling!',
      'Wait—folded the pot to THAT bluff?!',
    ],
    poker_all_in_sweat: [
      'Whole stack in! Let’s gamble!',
      'All my chips on one river—let’s GO!',
      'All-in, no brakes! Flip that river!',
      'Win the stack or grab snacks—all-in!',
    ],
    poker_cooler_clash: [
      'Two monster hands crashed head-on!',
      'How does THAT board even happen?!',
      'What a wreck—deal another right now!',
      'Both of us flopped gold! Wild!',
    ],
    poker_hero_call: [
      'Gut yelled CALL and caught air!',
      'Never folding a pair when I’m curious!',
      'Haha! Knew you were bluffing—mostly!',
      'Hero call! Drinks are on the pot!',
    ],
    blackjack_dealer_bust: [
      'Dealer busted!! Pay the whole table!',
      'Boom—house busted way over 21!',
      'Dealer busted—didn’t even have to hit!',
      'House broke! Stack that clay!',
    ],
    blackjack_natural_21: [
      'BLACKJACK!! Instant top-deck feast!',
      'Natural 21—best deal all night!',
      'Natural 21! Don’t even touch the shoe!',
      'Boom! Twenty-one before I blinked!',
    ],
    blackjack_bold_double: [
      'Doubling down! Live a little!',
      'Twice the chips—come on, ten!',
      'If you ain’t doubling, why sit down?!',
      'Big double! Sweat that single card!',
    ],
    blackjack_split_action: [
      'Splitting ’em! Twice the thrills!',
      'Two hands, double the jackpot!',
      'Why play one hand when two’s wilder?!',
      'Split wide open—bring two tens!',
    ],
    blackjack_table_bust: [
      'Blew right past 21—worth every second!',
      'Got greedy off the shoe! Zero regrets!',
      'House took that round—deal fresh!',
      'Busted loud! Next hand’s a 21!',
    ],
  },
  vesper: {
    hearts_heavy_dump: [
      'A neat +{delta}♥ gift. Don’t spend it all.',
      'Sloppy play—+{delta}♥ straight to the tab.',
      'Red cards bleeding across the felt.',
      'Someone miscounted Hearts. Tragic.',
    ],
    poker_slow_roll: [
      'Tacky slow roll. Remember I saw that.',
      'A dramatic pause? How terribly amateur.',
      'Enjoy the winning pot; skip the pause.',
      'Waiting five beats to flip? Noted.',
    ],
    poker_bluff_reveal: [
      'Sold you empty air at luxury prices.',
      'Pure air behind that bluff—still folded.',
      'Confidence beats cards—bluff won the pot.',
      'Pure air—and you bought every word.',
    ],
    poker_all_in_sweat: [
      'Every chip across the line. Care to look?',
      'All-in. Let’s see how brave you feel.',
      'The entire stack rides on one river.',
      'Stack shoved clean across the line.',
    ],
    poker_cooler_clash: [
      'Cruel deck tonight. Truly merciless.',
      'Two monsters on one river—unavoidable.',
      'Even perfection loses to a deck like that.',
      'Coldest board in twenty orbits.',
    ],
    poker_hero_call: [
      'Your river story had three plot holes.',
      'Called light—caught your air cleanly.',
      'Overbet the river, underwhelmed the table.',
      'Cute bluff. Too loud by half.',
    ],
    blackjack_dealer_bust: [
      'House overcooked past 21. How tidy.',
      'Dealer busted—civilized outcome.',
      'Stood pat and watched the house bust.',
      'Dealer broke cleanly. Effortless profit.',
    ],
    blackjack_natural_21: [
      'Natural 21. Hold the applause.',
      'Blackjack 21—done before it began.',
      'Natural 21 paid cleanly off the top.',
      'Twenty-one on arrival. Maximum payout.',
    ],
    blackjack_bold_double: [
      'Doubling right into the dealer’s weak spot.',
      'Twice the wager—surgical precision.',
      'Soft edge, double chips. Watch closely.',
      'Doubled cleanly. Bring a face card.',
    ],
    blackjack_split_action: [
      'Splitting cleanly into two traps.',
      'Two live hands—double the elegance.',
      'Textbook split. Let’s punish the house.',
      'Dividing and conquering the shoe.',
    ],
    blackjack_table_bust: [
      'Overshot 21. Unfortunate variance.',
      'Too high. Next shoe, please.',
      'One ugly ten—hardly fatal.',
      'Busted. Resetting immediately.',
    ],
  },
  pip: {
    hearts_heavy_dump: [
      'Dumped +{delta}♥ straight off my wings!',
      'Ugh—red cards everywhere! Dodge ’em!',
      'Enjoy +{delta}♥—not keeping those!',
      'Heavy Heart splash! Glad I ducked!',
    ],
    poker_slow_roll: [
      'Hey!! Flip the winner before I gray out!',
      'Five-second slow-roll pause?! Robbery!',
      'Waiting forever to flip the nuts?! Cruel!',
      'Slow-rolling a heist?! Unforgivable!',
    ],
    poker_bluff_reveal: [
      'Stole the whole pot with total air!',
      'Greatest river bluff heist of the night!',
      'Empty air, full pot—my specialty!',
      'Folded the pot to pure air! Yoink!',
    ],
    poker_all_in_sweat: [
      'Every chip pushed in—jackpot time!',
      'All-in! Winner takes the whole hoard!',
      'Giant stack on one river—can’t look away!',
      'Shoved the whole stack! Flip the river!',
    ],
    poker_cooler_clash: [
      'Two royal monsters on ONE board?!',
      'What a freak river collision!',
      'Both hands were priceless—brutal!',
      'Deck just staged a double heist!',
    ],
    poker_hero_call: [
      'Caught your bluff red-handed! Mine!',
      'Nice try—nobody robs a thief!',
      'Sniffed out empty air on the river!',
      'Hero call! Those chips stay with me!',
    ],
    blackjack_dealer_bust: [
      'Dealer blew past 21! Pay up, house!',
      'House busted—free chips for everyone!',
      'House busted—sweep that tray clean!',
      'Boom! Dealer bust means jackpot!',
    ],
    blackjack_natural_21: [
      'Blackjack 21—royalty pays off the top!',
      'Instant 21! Best two cards in the shoe!',
      'Natural Blackjack! Stack that prize!',
      'Natural 21 off the rip and DONE!',
    ],
    blackjack_bold_double: [
      'Doubling up for the big score!',
      'Twice the chips—drop a King right here!',
      'Going big on one draw card!',
      'Double down! High stakes suit me!',
    ],
    blackjack_split_action: [
      'Splitting the haul into two live hands!',
      'Two hands means twice the face cards!',
      'Double the stacks—deal ’em fast!',
      'Split ’em wide! Two shots at 21!',
    ],
    blackjack_table_bust: [
      'Past twenty-one?! That shoe set me up!',
      'Over the line! Demand a fresh cut card!',
      'Greed caught my wings—next deal’s mine!',
      'Busted out! Keep those chips warm for me!',
    ],
  },
  aldous: {
    hearts_heavy_dump: [
      'Ouch—+{delta}♥ is a heavy trick to eat.',
      'Careful out there—+{delta}♥ just dropped.',
      'Glad I stayed tucked below that +{delta}♥.',
      'Stings seeing +{delta}♥ pile up fast.',
    ],
    poker_slow_roll: [
      'Even I flip my cards faster than that.',
      'Even a tortoise doesn’t pause that long.',
      'Flip the winner cleanly—skip the pause.',
      'Winning hand—bad slow-roll etiquette.',
    ],
    poker_bluff_reveal: [
      'Even a rock pulls a bluff once a decade.',
      'Nobody expects pure air from this seat.',
      'Tight image sold that bluff pot clean.',
      'Sold you patience—delivered pure air.',
    ],
    poker_all_in_sweat: [
      'If I shove all-in, respect the stack.',
      'Every chip in. Take a deep breath.',
      'Big stack—steady nerves decide the river.',
      'All-in. No rushing the river flip now.',
    ],
    poker_cooler_clash: [
      'No escaping a cooler like that.',
      'Two great hands, one cruel board.',
      'Nothing either player could lay down.',
      'Tip your cap to the deck and move on.',
    ],
    poker_hero_call: [
      'That bet felt hurried—easy call.',
      'Patience caught a reckless river bluff.',
      'Waited all orbit for you to overplay.',
      'Calm call, clean catch.',
    ],
    blackjack_dealer_bust: [
      'Standing tight beats a busted house.',
      'Dealer busted past 21. Quiet profit.',
      'Never interrupt a dealer about to bust.',
      'House busted—slow, steady, paid in full.',
    ],
    blackjack_natural_21: [
      'Natural 21—no stress required.',
      'Blackjack 21 right off the top. Lovely.',
      'Clean 21 off the top. Most civilized.',
      'Twenty-one at the bell, zero sweat.',
    ],
    blackjack_bold_double: [
      'Rare double from me—odds demanded it.',
      'Math says double, so double we go.',
      'Calculated risk on a soft dealer card.',
      'Doubled smart. Just need a solid paint.',
    ],
    blackjack_split_action: [
      'Textbook split—protecting the edge.',
      'Two sensible hands beat one bad 16.',
      'Splitting cleanly by the book.',
      'Measured split. Let’s play both calm.',
    ],
    blackjack_table_bust: [
      'Should have stood pat. Live and learn.',
      'Over 21—chip saved is chip earned next.',
      'Tough draw. Shrug and stay disciplined.',
      'House caught me once. Not twice.',
    ],
  },
  bramwell: {
    hearts_heavy_dump: [
      'Heavy +{delta}♥ trick—watch the count.',
      'That +{delta}♥ changes the whole hand.',
      'Counted those Hearts coming two turns ago.',
      'Costly +{delta}♥ dump across the felt.',
    ],
    poker_slow_roll: [
      'I’ll remember that pause for ten orbits.',
      'Winning hand; unnecessary dramatic pause.',
      'Flip it cleanly—the math was already over.',
      'Logged that slow roll in permanent ink.',
    ],
    poker_bluff_reveal: [
      'Held the exact blockers for that bluff.',
      'Bluff math worked straight to the decimal.',
      'Your range folded the pot to pure air.',
      'Pure bluff leverage, zero showdown needed.',
    ],
    poker_all_in_sweat: [
      'Pot odds demanded the all-in. Your move.',
      'Full stack committed—let the river speak.',
      'Every chip in the middle. Clean spot.',
      'All-in. One river card settles the odds.',
    ],
    poker_cooler_clash: [
      'Top of both ranges colliding—pure cooler.',
      'Zero mistakes, brutal runout.',
      'Once-a-night collision on the river.',
      'Textbook play meets cruel variance.',
    ],
    poker_hero_call: [
      'Your sizing didn’t match value. Called.',
      'Counted every combo—too many bluffs left.',
      'Clean deduction right on the river.',
      'Math said call, and math doesn’t blink.',
    ],
    blackjack_dealer_bust: [
      'Dealer bust right on statistical cue.',
      'House exceeded 21—clean sweep.',
      'House busted—basic strategy delivers.',
      'Dealer busted right on basic-strategy odds.',
    ],
    blackjack_natural_21: [
      'Natural 21—highest EV deal in the shoe.',
      'Blackjack 21, settled cleanly off top.',
      'Instant 21. No decisions required.',
      'Zero variance on a natural Blackjack.',
    ],
    blackjack_bold_double: [
      'Textbook double against that upcard.',
      'Positive expectation—doubling the bet.',
      'Maximum edge spot. One card, please.',
      'Double down by the chart. Deal it.',
    ],
    blackjack_split_action: [
      'Splitting for exact mathematical edge.',
      'Two strong spots beat one middling pair.',
      'Clean split—optimal Vegas line.',
      'Dividing the pair right on schedule.',
    ],
    blackjack_table_bust: [
      'Right play, wrong draw off the shoe.',
      'Variance bites even textbook lines.',
      'Over 21—still the highest-EV hit.',
      'Short-term bust, long-term profit.',
    ],
  },
  rocco: {
    hearts_heavy_dump: [
      'Boom—+{delta}♥ splashed right down!',
      'Haha! Rain of +{delta}♥ across the felt!',
      'Catch +{delta}♥—no refunds!',
      'Love watching +{delta}♥ wreck a lead!',
    ],
    poker_slow_roll: [
      'Bro!! Flip the winner before I riot!',
      'Five-second slow roll?! Respect the chaos!',
      'My jaw hit the wood—nasty slow roll!',
      'Wait—peeling the nuts the WHOLE time?!',
    ],
    poker_bluff_reveal: [
      'Total air on the river!! Gotcha!',
      'Shoved pure air and took the whole pot!',
      'Seven-high bluff like a boss! Haha!',
      'Folded the pot to pure uncut air!',
    ],
    poker_all_in_sweat: [
      'All the chips, zero brakes—LET’S GO!',
      'Shoving the whole stack! Call me!',
      'One river card for glory or bust!',
      'Maximum chaos—all-in across the line!!',
    ],
    poker_cooler_clash: [
      'Two monsters just blew up the table!',
      'Absolute demolition derby on the river!',
      'Wildest board all night—deal again!',
      'Both hands were nukes! Unbelievable!',
    ],
    poker_hero_call: [
      'Called your bluff with pure guts!',
      'Nice try—you can’t bluff an agent of mayhem!',
      'Picked off total air! Boom!',
      'Haha! Knew you didn’t have it!',
    ],
    blackjack_dealer_bust: [
      'House crashed past 21! Pay day!',
      'Boom—dealer busted! Stack it!',
      'Nothing beats watching the house bust!',
      'Free money off a busted dealer!',
    ],
    blackjack_natural_21: [
      'BOOM!! Instant Natural 21!',
      'Blackjack 21—fastest win in town!',
      'Blackjack off the rip! Pay the natural!',
      'Twenty-one before anyone blinked!',
    ],
    blackjack_bold_double: [
      'Double down! Sweat one wild card!',
      'Twice the stack—send a ten right now!',
      'Scared money never doubles! Let’s go!',
      'Pushing double! Chaos loves the bold!',
    ],
    blackjack_split_action: [
      'Split ’em! Twice the hands, twice the noise!',
      'Two stacks firing at once—deal!',
      'Splitting wide open! Let’s cause trouble!',
      'Double action right off the shoe!',
    ],
    blackjack_table_bust: [
      'Busted big! Zero regrets whatsoever!',
      'Swung for the fences—blew right past 21!',
      'Too hot for 21! Deal the next one!',
      'Went down swinging—best way to bust!',
    ],
  },
  clover: {
    hearts_heavy_dump: [
      'Yikes—+{delta}♥ all at once! Ouch!',
      'Sorry about those +{delta}♥—rough trick!',
      'Oh boy, +{delta}♥ adds up super fast!',
      'Yikes, red cards raining down now!',
    ],
    poker_slow_roll: [
      'Yikes! Really had me sweating that flip!',
      'Haha, what a dramatic pause right there!',
      'Wait—you had the winner?! Nice flip!',
      'My heart was racing—wild slow roll!',
    ],
    poker_bluff_reveal: [
      'Wait—my bluff actually worked?! Sorry!',
      'Bluff held up!! Thought my ears tipped it!',
      'Wait—my bluff worked?! First time all week!',
      'Haha, pure air won the pot—wild!',
    ],
    poker_all_in_sweat: [
      'All-in! Heart’s pounding over here!',
      'Whole stack on the felt—good luck!',
      'Biggest river flip of the night!',
      'Holding my breath—every chip’s riding!',
    ],
    poker_cooler_clash: [
      'No way—two monster hands at the exact same time!',
      'What a wild showdown! Good game!',
      'Can’t believe both hands hit that hard!',
      'Instant classic of a river clash!',
    ],
    poker_hero_call: [
      'Phew, lucky call! Almost folded that!',
      'Yay! Actually caught a bluff this time!',
      'Guessed right on the river—high five!',
      'Can’t believe that pair held up!',
    ],
    blackjack_dealer_bust: [
      'Dealer busted! High fives all around!',
      'House broke past 21! Everybody wins!',
      'Love when the dealer busts for us!',
      'Dealer busted past 21—high-fives!',
    ],
    blackjack_natural_21: [
      'BLACKJACK!! Best 21 deal ever!',
      'Ace and a ten—instant 21! Sorry, Dealer!',
      'No way, Natural 21 right off the top!',
      'Yes!! Blackjack 21—tail’s thumping!',
    ],
    blackjack_bold_double: [
      'Doubling down! Come on, face card!',
      'Brave double—come on, lucky ten!',
      'Twice the chips! Let’s pull a ten!',
      'Going for it—big double down!',
    ],
    blackjack_split_action: [
      'Splitting ’em! Double the fun!',
      'Two hands at once—wish me luck!',
      'Yay, a pair to split! Let’s go!',
      'Twice the chances to hit 21!',
    ],
    blackjack_table_bust: [
      'Aw shucks, went over 21! Next hand!',
      'Oops, too high—still super fun!',
      'Darn, needed a little card there!',
      'Busted! Rooting for everyone else now!',
    ],
  },
  peacock: {
    hearts_heavy_dump: [
      'A dramatic +{delta}♥ shower across stage!',
      'Dumping +{delta}♥?! Positively scandalous!',
      'Red cards raining like rose petals—painful!',
      '+{delta}♥ delivered with maximum flair!',
    ],
    poker_slow_roll: [
      'Stealing MY dramatic pause?! Outrageous!',
      'A five-second pause? Amateur drama!',
      'Nice winner—though my flip is grander.',
      'The slow-roll drama was frankly delicious.',
    ],
    poker_bluff_reveal: [
      'Pure theater—total air behind that bluff!',
      'Give me the Oscar for that river bluff!',
      'Sold you a front-row fable built on pure air!',
      'Standing ovation for taking that pot!',
    ],
    poker_all_in_sweat: [
      'Every chip center stage—curtain up!',
      'All-in! Witness high-stakes river drama!',
      'The grand finale rides on one river!',
      'Whole stack in the pot—hold your breath!',
    ],
    poker_cooler_clash: [
      'Pure opera! Two titans colliding!',
      'Now THAT is front-page poker drama!',
      'Tragic, gorgeous, unforgettable cooler!',
      'Critics will write songs about that river!',
    ],
    poker_hero_call: [
      'Saw straight through that amateur act!',
      'Your bluff lacked conviction, darling!',
      'Hero call worthy of opening night!',
      'Caught your river fiction red-handed!',
    ],
    blackjack_dealer_bust: [
      'The house collapsed past 21! Encore!',
      'Dealer busted—standing ovation!',
      'A flawless victory—house broke clean!',
      'Dealer busted—sweep those chips proudly!',
    ],
    blackjack_natural_21: [
      'Natural 21! Perfection needs no hit!',
      'Blackjack 21—royalty made for royalty!',
      'Instant 21! Cue the brass fanfare!',
      'Twenty-one on arrival. Frame the photo.',
    ],
    blackjack_bold_double: [
      'Doubling with style—watch closely!',
      'Twice the stakes for twice the applause!',
      'A daring double—pure showmanship!',
      'One card for immortality—deal it!',
    ],
    blackjack_split_action: [
      'Two hands deserve double billing!',
      'Splitting into a dazzling duet!',
      'Why star in one hand when two shine?',
      'A magnificent split—eyes on me!',
    ],
    blackjack_table_bust: [
      'A tragic intermission—back next hand!',
      'Overshot 21—even legends miss a cue.',
      'Too much passion on one hit!',
      'Curtain on that hand—prepare the comeback!',
    ],
  },
  chameleon: {
    hearts_heavy_dump: [
      'Quietly parked +{delta}♥ right on cue.',
      'Shifted angles—+{delta}♥ missed me clean.',
      'Logged that +{delta}♥ dump for later.',
      'Nobody noticed that void until +{delta}♥.',
    ],
    poker_slow_roll: [
      'Delayed flip noted. Adjusting your file.',
      'Cute slow roll. Expect zero mercy next.',
      'You paused two seconds too long to flip.',
      'Interesting ego leak on that slow roll.',
    ],
    poker_bluff_reveal: [
      'Read the fake-out, not the actual hand.',
      'Blended pure air straight into that pot.',
      'Pure bluff air, flawless frequency.',
      'Mirrored your rhythm and took the pot.',
    ],
    poker_all_in_sweat: [
      'All-in. Guess which river story is real.',
      'Every chip in—zero tells offered.',
      'Full stack committed. Check your pulse.',
      'One river card. Good luck reading me.',
    ],
    poker_cooler_clash: [
      'Zero tells could dodge that runout.',
      'Two top hands meeting in the dark.',
      'Pure deck collision—nothing to adjust.',
      'Even sharp eyes can’t sidestep a cooler.',
    ],
    poker_hero_call: [
      'Your timing betrayed the river air.',
      'Tiny hesitation before the bet—easy call.',
      'Called light; frequency said you bluffed.',
      'Caught the shift half a beat early.',
    ],
    blackjack_dealer_bust: [
      'House overextended past 21. Paid.',
      'Dealer busted—smooth profit off the shoe.',
      'Let the dealer bust while we stand.',
      'House broke clean. Stack stays rising.',
    ],
    blackjack_natural_21: [
      'Natural 21—cleanest edge in the room.',
      'Blackjack 21. Zero noise, instant payout.',
      'Twenty-one in two cards. Efficient.',
      'Instant 21—barely had to blink.',
    ],
    blackjack_bold_double: [
      'Doubling right while the edge is warm.',
      'Twice the bet on a weak dealer card.',
      'Calculated double—one card decides.',
      'Pushing double before the shoe cools.',
    ],
    blackjack_split_action: [
      'Splitting cleanly to double the angle.',
      'Two live lines beat one static pair.',
      'Split on cue—doubling pressure on house.',
      'Dividing the stack with precision.',
    ],
    blackjack_table_bust: [
      'Overshot 21. Recalibrating.',
      'Over 21—noise in the shoe.',
      'Tough pull. Resetting immediately.',
      'Busted cleanly. Next deal adapts.',
    ],
  },
};

export class ParlorBanterEngine {
  private recentHashes: string[] = [];
  private recentOpeners: string[] = [];
  private readonly maxRecentMemory = 96;
  private emitCounter = 0;
  private readonly lastUsedEmitSeqByText = new Map<string, number>();
  private turnStepCounter = 0;
  private lastSpokenStep = -99;

  /** Live session memory for authentic callbacks & grudges */
  private stealsAgainstSeat = new Map<string, number>();
  private queenDumpsAgainstSeat = new Map<string, number>();

  /** Resets per-hand turn cadence while preserving cross-hand grudge memory (Q♠ dumps, steals) & recent openers! */
  public resetHandCadence(): void {
    this.turnStepCounter = 0;
    this.lastSpokenStep = -99;
  }

  public resetSessionMemory(): void {
    this.turnStepCounter = 0;
    this.lastSpokenStep = -99;
    this.recentOpeners = [];
    this.stealsAgainstSeat.clear();
    this.queenDumpsAgainstSeat.clear();
  }

  public recordSteal(attackerId: string, victimId: string): number {
    const key = `${attackerId}->${victimId}`;
    const next = (this.stealsAgainstSeat.get(key) ?? 0) + 1;
    this.stealsAgainstSeat.set(key, next);
    return next;
  }

  public getStealCount(attackerId: string, victimId: string): number {
    return this.stealsAgainstSeat.get(`${attackerId}->${victimId}`) ?? 0;
  }

  public recordQueenDump(attackerId: string, victimId: string): number {
    const key = `${attackerId}->${victimId}`;
    const next = (this.queenDumpsAgainstSeat.get(key) ?? 0) + 1;
    this.queenDumpsAgainstSeat.set(key, next);
    return next;
  }

  public getQueenDumpCount(attackerId: string, victimId: string): number {
    return this.queenDumpsAgainstSeat.get(`${attackerId}->${victimId}`) ?? 0;
  }

  private getLastEmitSeq(line: string): number {
    return this.lastUsedEmitSeqByText.get(line) ?? -Infinity;
  }

  private extractOpenerWord(line: string): string {
    const m = line.trim().match(/^['"“”]?([A-Za-z]+)/);
    return m ? m[1].toLowerCase() : '';
  }

  private recordEmittedLine(line: string): void {
    this.emitCounter += 1;
    this.lastUsedEmitSeqByText.set(line, this.emitCounter);
    const idx = this.recentHashes.indexOf(line);
    if (idx >= 0) {
      this.recentHashes.splice(idx, 1);
    }
    this.recentHashes.push(line);
    if (this.recentHashes.length > this.maxRecentMemory) {
      this.recentHashes.shift();
    }
    const opener = this.extractOpenerWord(line);
    if (opener) {
      this.recentOpeners.push(opener);
      if (this.recentOpeners.length > 3) {
        this.recentOpeners.shift();
      }
    }
  }

  private resolveMobileSelfInsightsPool(
    mobileVoice: MobileVoiceBank,
    gameId: GameId,
  ): readonly string[] {
    const gameLines = mobileVoice.selfInsights.byGame?.[gameId];
    return gameLines && gameLines.length > 0
      ? [...gameLines, ...mobileVoice.selfInsights.general]
      : mobileVoice.selfInsights.general;
  }

  private resolveMobileThinkingPool(
    mobileVoice: MobileVoiceBank,
    gameId: GameId,
  ): readonly string[] {
    const gameLines = mobileVoice.thinkingHeavyByGame?.[gameId];
    return gameLines && gameLines.length > 0
      ? [...gameLines, ...mobileVoice.thinkingHeavy]
      : mobileVoice.thinkingHeavy;
  }

  private pickFreshFromList(list: readonly string[], seedNum: number): string {
    if (list.length === 0) return '';
    const start = safeIndex(seedNum, list.length);
    let bestCand = list[start];
    let bestSeq = Infinity;
    let bestOpenerFresh = false;
    for (let offset = 0; offset < list.length; offset += 1) {
      const cand = list[(start + offset) % list.length];
      const seq = this.getLastEmitSeq(cand);
      const opener = this.extractOpenerWord(cand);
      const openerFresh = !opener || !this.recentOpeners.includes(opener);
      const isBetter =
        seq < bestSeq || (seq === bestSeq && openerFresh && !bestOpenerFresh);
      if (isBetter) {
        bestSeq = seq;
        bestCand = cand;
        bestOpenerFresh = openerFresh;
        if (seq === -Infinity && openerFresh) break;
      }
    }
    this.recordEmittedLine(bestCand);
    return bestCand;
  }

  /** Picks an unseen bespoke template line if available; prefers fresh leading openers to kill repetitive chatter! */
  private pickUnseenBespoke(
    list: readonly string[],
    ctx: BanterContext,
    seedNum: number,
  ): string | undefined {
    if (list.length === 0) return undefined;
    const start = safeIndex(seedNum, list.length);
    let fallbackUnseen: string | undefined;
    for (let offset = 0; offset < list.length; offset += 1) {
      const rendered = interpolateTemplate(list[(start + offset) % list.length], ctx);
      if (!this.recentHashes.includes(rendered)) {
        const opener = this.extractOpenerWord(rendered);
        if (!opener || !this.recentOpeners.includes(opener)) {
          this.recordEmittedLine(rendered);
          return rendered;
        }
        if (fallbackUnseen === undefined) {
          fallbackUnseen = rendered;
        }
      }
    }
    if (fallbackUnseen !== undefined) {
      this.recordEmittedLine(fallbackUnseen);
      return fallbackUnseen;
    }
    return undefined;
  }

  public generateThinkingMutter(
    playerId: string,
    mascotId: MascotId,
    gameId: GameId,
    seedNum: number,
    maxLengthMode: BanterMaxLengthMode = 'desktop',
  ): BanterSpeechLine {
    const uSeed = toUint32(seedNum);
    if (maxLengthMode === 'mobile_active') {
      const mobileVoice = MOBILE_ACTIVE_VOICES[mascotId] ?? MOBILE_ACTIVE_VOICES.mochi;
      const useInsight = (mixSeed(uSeed, SALT_THINK_GATE) % 100) < 28;
      const pickSeed = mixSeed(uSeed, SALT_THINK_PICK);
      const raw = useInsight
        ? this.pickFreshFromList(this.resolveMobileSelfInsightsPool(mobileVoice, gameId), pickSeed)
        : this.pickFreshFromList(this.resolveMobileThinkingPool(mobileVoice, gameId), pickSeed);
      const safeLine = this.guaranteeMobileLine(raw, mascotId, 'tactical', uSeed);
      return {
        playerId,
        mascotId,
        headline: safeLine,
        text: safeLine,
        detail: getMascotDef(mascotId).badge,
        tone: 'neutral',
      };
    }
    const voice = CHARACTER_VOICES[mascotId] ?? CHARACTER_VOICES.mochi;
    const mobileVoice = MOBILE_ACTIVE_VOICES[mascotId] ?? MOBILE_ACTIVE_VOICES.mochi;
    // 28% of heavy thinking pauses share a quick playstyle self-insight tell!
    const useInsight = (mixSeed(uSeed, SALT_THINK_GATE) % 100) < 28;
    const insights = voice.selfInsights[gameId] ?? voice.selfInsights.go_fish;
    const pickSeed = mixSeed(uSeed, SALT_THINK_PICK);
    const expandedInsights = Array.from(
      new Set([...insights, ...this.resolveMobileSelfInsightsPool(mobileVoice, gameId)]),
    );
    const expandedThinking = Array.from(
      new Set([...voice.thinkingHeavy, ...this.resolveMobileThinkingPool(mobileVoice, gameId)]),
    );
    const line = useInsight
      ? this.pickFreshFromList(expandedInsights, pickSeed)
      : this.pickFreshFromList(expandedThinking, pickSeed);
    return {
      playerId,
      mascotId,
      headline: line,
      text: line,
      detail: getMascotDef(mascotId).badge,
      tone: 'neutral',
    };
  }

  public generateSlowPlayNeedle(
    playerId: string,
    mascotId: MascotId,
    seedNum: number,
    maxLengthMode: BanterMaxLengthMode = 'desktop',
  ): BanterSpeechLine {
    const uSeed = toUint32(seedNum);
    if (maxLengthMode === 'mobile_active') {
      const mobileVoice = MOBILE_ACTIVE_VOICES[mascotId] ?? MOBILE_ACTIVE_VOICES.mochi;
      const raw = this.pickFreshFromList(
        mobileVoice.slowPlayNeedles,
        mixSeed(uSeed, SALT_SLOW_PICK),
      );
      const safeLine = this.guaranteeMobileLine(raw, mascotId, 'tactical', uSeed);
      return {
        playerId,
        mascotId,
        headline: safeLine,
        text: safeLine,
        detail: 'Awaiting your play',
        tone: 'neutral',
      };
    }
    const voice = CHARACTER_VOICES[mascotId] ?? CHARACTER_VOICES.mochi;
    const line = this.pickFreshFromList(voice.slowPlayNeedles, mixSeed(uSeed, SALT_SLOW_PICK));
    return {
      playerId,
      mascotId,
      headline: line,
      text: line,
      detail: 'Awaiting your play',
      tone: 'neutral',
    };
  }

  private guaranteeMobileLine(
    raw: string,
    mascotId: MascotId,
    mode: ObservationMode,
    seedNum: number,
  ): string {
    const extracted = extractCleanMobileClause(raw);
    if (
      extracted &&
      extracted.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS &&
      !/(\.\.\.|…|\.{2,})/.test(extracted)
    ) {
      return extracted;
    }
    const mobileVoice = MOBILE_ACTIVE_VOICES[mascotId] ?? MOBILE_ACTIVE_VOICES.mochi;
    const fbMode: 'swagger' | 'salty' | 'tactical' = mode === 'celebrate' ? 'swagger' : mode;
    const fallbacks = mobileVoice.fallbacks[fbMode] ?? mobileVoice.fallbacks.tactical;
    return this.pickFreshFromList(fallbacks, mixSeed(seedNum, SALT_MOBILE_FALLBACK));
  }

  private resolveMobileActiveLine(ctx: BanterContext, uSeed: number): BanterSpeechLine {
    const mascotId = ctx.speakerMascot;
    const mobileVoice = MOBILE_ACTIVE_VOICES[mascotId] ?? MOBILE_ACTIVE_VOICES.mochi;
    const badge = getMascotDef(mascotId).badge;
    const canonicalTrigger = resolveAliasTrigger(ctx.trigger);
    const isHumanHookHit = ctx.trigger === 'go_fish_hook_hit' && ctx.hookCallerIsHuman === true;
    const isHumanHookMiss = ctx.trigger === 'go_fish_hook_miss' && ctx.hookCallerIsHuman === true;
    const mode: ObservationMode = isHumanHookHit
      ? 'salty'
      : isHumanHookMiss
        ? 'swagger'
        : TRIGGER_MODE_MAP[ctx.trigger] ?? TRIGGER_MODE_MAP[canonicalTrigger] ?? 'tactical';

    if (canonicalTrigger === 'thinking_heavy') {
      return this.generateThinkingMutter(ctx.speakerId, mascotId, ctx.gameId, uSeed, 'mobile_active');
    }
    if (canonicalTrigger === 'human_slow_play') {
      return this.generateSlowPlayNeedle(ctx.speakerId, mascotId, uSeed, 'mobile_active');
    }
    if (canonicalTrigger === 'self_insight') {
      const raw = this.pickFreshFromList(
        this.resolveMobileSelfInsightsPool(mobileVoice, ctx.gameId),
        mixSeed(uSeed, SALT_INSIGHT_PICK),
      );
      const safe = this.guaranteeMobileLine(raw, mascotId, 'tactical', uSeed);
      return {
        playerId: ctx.speakerId,
        mascotId,
        headline: safe,
        text: safe,
        detail: badge,
        tone: 'neutral',
      };
    }

    const isRivalTarget = isCpuRivalTarget(ctx);
    const humanHookBank = HUMAN_HOOK_DEFENDER_MOBILE[mascotId] ?? HUMAN_HOOK_DEFENDER_MOBILE.mochi;
    const waveCTriggerPool =
      WAVE_C_RICH_TRIGGER_BANKS[mascotId]?.[
        ctx.trigger as keyof (typeof WAVE_C_RICH_TRIGGER_BANKS)[MascotId]
      ] ??
      WAVE_C_RICH_TRIGGER_BANKS[mascotId]?.[
        canonicalTrigger as keyof (typeof WAVE_C_RICH_TRIGGER_BANKS)[MascotId]
      ];
    const basePool = isHumanHookHit
      ? humanHookBank.hit
      : isHumanHookMiss
        ? humanHookBank.miss
        : waveCTriggerPool ??
          mobileVoice.situations[ctx.trigger] ??
          mobileVoice.situations[canonicalTrigger];
    const ginFilteredPool =
      basePool && canonicalTrigger === 'gin_knock_or_gin' && ctx.isGin === true
        ? (() => {
            const filtered = basePool.filter((tpl) => !NON_GIN_DEADWOOD_RE.test(tpl));
            return filtered.length > 0 ? filtered : basePool;
          })()
        : basePool;
    const gameScopedPool = filterQuickReactionPoolForGame(
      ginFilteredPool,
      canonicalTrigger,
      ctx.gameId,
    );
    const stageScopedPool = filterPoolForMatchStage(gameScopedPool, ctx);
    const pool =
      stageScopedPool && isRivalTarget
        ? (() => {
            const filtered = stageScopedPool.filter((tpl) => !SECOND_PERSON_CLAUSE_RE.test(tpl));
            return filtered.length > 0 ? filtered : stageScopedPool;
          })()
        : stageScopedPool;

    const tryPickFittingFromPool = (
      templates: readonly string[],
      renderCtx: BanterContext,
    ): { chosen?: string; renderedList: string[] } => {
      const start = safeIndex(mixSeed(uSeed, SALT_MOBILE_PICK), templates.length);
      const renderedList: string[] = [];
      let bestFitting: string | undefined;
      let bestSeq = Infinity;
      for (let offset = 0; offset < templates.length; offset += 1) {
        const rendered = cleanMobileGrammar(
          interpolateTemplate(templates[(start + offset) % templates.length], renderCtx),
        );
        renderedList.push(rendered);
        if (
          rendered.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS &&
          !/(\.\.\.|…|\.{2,})/.test(rendered)
        ) {
          const seq = this.getLastEmitSeq(rendered);
          if (seq < bestSeq) {
            bestSeq = seq;
            bestFitting = rendered;
            if (seq === -Infinity) break;
          }
        }
      }
      if (bestFitting !== undefined) {
        this.recordEmittedLine(bestFitting);
        return { chosen: bestFitting, renderedList };
      }
      return { chosen: undefined, renderedList };
    };

    let chosen: string | undefined;
    if (pool && pool.length > 0) {
      const firstPass = tryPickFittingFromPool(pool, ctx);
      chosen = firstPass.chosen;

      // If an abnormally long dynamic stolenRoyalsLabel or non-rival targetName pushed every
      // on-topic template past 52 chars, retry the same on-topic trigger pool with compact
      // substitutions before resorting to clause slicing or generic fallbacks.
      if (
        !chosen &&
        (Boolean(ctx.stolenRoyalsLabel) ||
          (!isRivalTarget && Boolean(ctx.targetName && !isSecondPersonSubject(ctx.targetName))))
      ) {
        const compactCtx: BanterContext = {
          ...ctx,
          stolenRoyalsLabel: undefined,
          targetName: isRivalTarget ? ctx.targetName : 'You',
        };
        chosen = tryPickFittingFromPool(pool, compactCtx).chosen;
      }

      if (!chosen) {
        let bestClause: string | undefined;
        let bestClauseSeq = Infinity;
        for (const rendered of firstPass.renderedList) {
          const clause = extractCleanMobileClause(rendered);
          if (clause && (!isRivalTarget || !SECOND_PERSON_CLAUSE_RE.test(clause))) {
            const seq = this.getLastEmitSeq(clause);
            if (seq < bestClauseSeq) {
              bestClauseSeq = seq;
              bestClause = clause;
              if (seq === -Infinity) break;
            }
          }
        }
        if (bestClause) {
          this.recordEmittedLine(bestClause);
          chosen = bestClause;
        }
      }
    }

    const safeLine = this.guaranteeMobileLine(chosen ?? '', mascotId, mode, uSeed);
    return {
      playerId: ctx.speakerId,
      mascotId,
      headline: safeLine,
      text: safeLine,
      detail: badge,
      tone: toneForMode(mode),
    };
  }

  private finalizeExchange(
    primary: BanterSpeechLine,
    reply: BanterSpeechLine | undefined,
    ctx: BanterContext,
  ): BanterExchange {
    const maxLengthMode: BanterMaxLengthMode = ctx.maxLengthMode ?? 'desktop';
    const priority: BanterPriorityTier =
      ctx.priorityOverride ?? classifyBanterPriority(ctx.trigger);
    const protectedDwellMs = getProtectedDwellMs(priority);

    const sanitizedPrimaryHeadline = applyBanterVariantSanitizers(primary.headline, ctx);
    const primaryLine: BanterExchangeLine = {
      ...primary,
      headline: sanitizedPrimaryHeadline,
      text: sanitizedPrimaryHeadline,
      staggerMs: 0,
    };

    if (reply && maxLengthMode !== 'mobile_active') {
      const sanitizedReplyHeadline = applyBanterVariantSanitizers(reply.headline, ctx);
      const replyLine: BanterExchangeLine = {
        ...reply,
        headline: sanitizedReplyHeadline,
        text: sanitizedReplyHeadline,
        staggerMs: AIR_POCKET_REPLY_STAGGER_MS,
      };
      return {
        primary: primaryLine,
        reply: replyLine,
        lines: [primaryLine, replyLine],
        speakerId: primaryLine.playerId,
        headline: primaryLine.headline,
        tone: primaryLine.tone,
        priority,
        protectedDwellMs,
        maxLengthMode,
        staggerMs: AIR_POCKET_REPLY_STAGGER_MS,
      };
    }

    return {
      primary: primaryLine,
      lines: [primaryLine],
      speakerId: primaryLine.playerId,
      headline: primaryLine.headline,
      tone: primaryLine.tone,
      priority,
      protectedDwellMs,
      maxLengthMode,
    };
  }

  /**
   * Evaluates legacy frequency gating WITHOUT mutating `lastSpokenStep`.
   * Call `markSpokenStep()` ONLY after `BanterPriorityScheduler.tryAccept()` accepts!
   */
  public checkFrequencyGate(
    freq: BanterFrequency,
    isHighDrama: boolean,
    seedNum: number,
  ): boolean {
    this.turnStepCounter += 1;
    const roll = mixSeed(seedNum, SALT_FREQ) % 100;
    if (freq === 'quiet') {
      if (!isHighDrama) return false;
      const gap = this.turnStepCounter - this.lastSpokenStep;
      if (gap < 3) return false;
      // Guarantee milestone beats eventually fire after >= 6 quiet steps; otherwise 60% chance.
      return gap >= 6 || roll < 60;
    }
    if (freq === 'balanced') {
      if (isHighDrama) return true;
      if (this.turnStepCounter - this.lastSpokenStep < 2) return false;
      return roll < 62;
    }
    if (freq === 'chatty') {
      if (isHighDrama) return true;
      return roll < 92;
    }
    // 'lively' (default for rich table camaraderie!)
    if (isHighDrama) return true;
    return roll < 84;
  }

  /** Commits `lastSpokenStep` strictly AFTER scheduler acceptance so rejected bids never pollute cooldown gaps. */
  public markSpokenStep(advanceTurn = false): void {
    if (advanceTurn) {
      this.turnStepCounter += 1;
    }
    this.lastSpokenStep = this.turnStepCounter;
  }

  public shouldEmitForFrequency(
    freq: BanterFrequency,
    isHighDrama: boolean,
    seedNum: number,
  ): boolean {
    const ok = this.checkFrequencyGate(freq, isHighDrama, seedNum);
    if (ok) {
      this.markSpokenStep(false);
    }
    return ok;
  }

  private tryBuildCrossTableExchange(
    ctx: BanterContext,
    uSeed: number,
    maxLengthMode: BanterMaxLengthMode,
  ): BanterExchange | null {
    const partnerCandidates = ctx.otherSeatedRivals?.filter(
      (r) => r.playerId !== ctx.speakerId && r.mascotId !== ctx.speakerMascot,
    );
    const isTargetDirected = TARGET_DIRECTED_TRIGGERS.has(ctx.trigger);
    const isExplicitSecondPersonTarget = Boolean(
      ctx.targetName && isSecondPersonSubject(sanitizeTargetName(ctx.targetName)),
    );
    const isExplicitHumanTarget =
      isExplicitSecondPersonTarget ||
      ctx.targetPlayerId?.trim().toLowerCase() === 'human' ||
      ctx.hookCallerIsHuman === true;
    // Never hijack a line explicitly addressed to the Human ('You' or targetPlayerId === 'human')
    // into addressing another CPU!
    // (Table-wide air_pocket roasts on non-target-directed events like opening_deal/war_tie_clash
    //  remain allowed in dedicated air_pocket mode; all target-directed triggers, Human-called Hook
    //  reactions, and all desktop lines aimed at the Human stay aimed at the Human.)
    if (
      isExplicitHumanTarget &&
      (isTargetDirected || ctx.hookCallerIsHuman === true || maxLengthMode !== 'air_pocket')
    ) {
      return null;
    }
    let preferredPartner: { playerId: string; mascotId: MascotId; name: string } | undefined;
    if (partnerCandidates && partnerCandidates.length > 0) {
      if (ctx.targetPlayerId) {
        preferredPartner = partnerCandidates.find((r) => r.playerId === ctx.targetPlayerId);
      } else if (ctx.targetMascot && !isExplicitHumanTarget) {
        preferredPartner = partnerCandidates.find((r) => r.mascotId === ctx.targetMascot);
      }
      if (!preferredPartner && !isTargetDirected) {
        preferredPartner =
          partnerCandidates[safeIndex(mixSeed(uSeed, SALT_PARTNER_PICK), partnerCandidates.length)];
      }
    }
    if (!preferredPartner) return null;

    const gateThreshold =
      maxLengthMode === 'air_pocket'
        ? AIR_POCKET_PREFERRED_TRIGGERS.has(ctx.trigger)
          ? 100
          : 80
        : 48;
    if ((mixSeed(uSeed, SALT_CROSSTALK_GATE) % 100) >= gateThreshold) {
      return null;
    }

    const canonicalTrigger = resolveAliasTrigger(ctx.trigger);
    const matchingScripts = CROSS_TABLE_EXCHANGES.filter(
      (sc) =>
        (sc.triggers.includes(ctx.trigger) || sc.triggers.includes(canonicalTrigger)) &&
        (sc.attacker === '*' || sc.attacker === ctx.speakerMascot) &&
        (sc.defender === '*' || sc.defender === preferredPartner.mascotId),
    );

    // 3-Tier Cross-Table Matching:
    // Tier 1: Exact character-pair rivalries (attacker === X && defender === Y)
    // Tier 2: Dynamic 90-Pair Voiced Synthesizer (speaker-voiced opener + defender-voiced comeback!)
    // Tier 3: Legacy wildcard fallback (only if neither Tier 1 nor Tier 2 covers the trigger)
    const exactPairScripts = matchingScripts.filter(
      (sc) => sc.attacker !== '*' && sc.defender !== '*',
    );
    const semiSpecificScripts = matchingScripts.filter(
      (sc) => (sc.attacker !== '*' && sc.defender === '*') || (sc.attacker === '*' && sc.defender !== '*'),
    );
    const wildcardScripts = matchingScripts.filter(
      (sc) => sc.attacker === '*' && sc.defender === '*',
    );

    const voicedSynthesizedScripts: CrossTablePairScript[] = [];
    const voicedTrig = (
      CROSS_TABLE_VOICED_OPENERS[ctx.speakerMascot]?.[ctx.trigger as CrossTableVoicedTrigger]
        ? ctx.trigger
        : CROSS_TABLE_VOICED_OPENERS[ctx.speakerMascot]?.[canonicalTrigger as CrossTableVoicedTrigger]
          ? canonicalTrigger
          : null
    ) as CrossTableVoicedTrigger | null;
    if (voicedTrig) {
      const openers = CROSS_TABLE_VOICED_OPENERS[ctx.speakerMascot]?.[voicedTrig] ?? [];
      const replies = CROSS_TABLE_VOICED_REPLIES[preferredPartner.mascotId]?.[voicedTrig] ?? [];
      if (openers.length > 0 && replies.length > 0) {
        for (let i = 0; i < openers.length; i += 1) {
          const op = openers[i];
          const rp = replies[i % replies.length];
          voicedSynthesizedScripts.push({
            attacker: ctx.speakerMascot,
            defender: preferredPartner.mascotId,
            triggers: [voicedTrig],
            primaryLine: op,
            replyLine: rp,
          });
        }
      }
    }

    const scriptSeed = mixSeed(uSeed, SALT_SCRIPT_PICK);
    const rotateTier = (tier: CrossTablePairScript[]): CrossTablePairScript[] => {
      if (tier.length <= 1) return tier;
      const offset = safeIndex(scriptSeed, tier.length);
      return [...tier.slice(offset), ...tier.slice(0, offset)];
    };
    const orderedScripts = [
      ...rotateTier(exactPairScripts),
      ...rotateTier(semiSpecificScripts),
      ...rotateTier(voicedSynthesizedScripts),
      ...rotateTier(wildcardScripts),
    ];
    if (orderedScripts.length === 0) return null;

    const attackerName = resolveDisplayName(undefined, ctx.speakerMascot);
    const defenderName = resolveDisplayName(preferredPartner.name, preferredPartner.mascotId);

    const primaryTone: BanterSpeechLine['tone'] = toneForMode(
      TRIGGER_MODE_MAP[ctx.trigger] ?? 'swagger',
    );

    for (const script of orderedScripts) {
      const pText = applyBanterVariantSanitizers(script.primaryLine(defenderName, ctx), ctx);
      const rText = applyBanterVariantSanitizers(script.replyLine(attackerName, ctx), ctx);
      if (!this.recentHashes.includes(pText)) {
        this.recordEmittedLine(pText);
        this.recordEmittedLine(rText);
        return this.finalizeExchange(
          {
            playerId: ctx.speakerId,
            mascotId: ctx.speakerMascot,
            headline: pText,
            detail: `To ${defenderName}`,
            tone: primaryTone,
          },
          {
            playerId: preferredPartner.playerId,
            mascotId: preferredPartner.mascotId,
            headline: rText,
            detail: `To ${attackerName}`,
            tone: 'warning',
          },
          ctx,
        );
      }
    }

    // In dedicated air_pocket beats, rotate by LRU (oldest emitSeq first) if all matching scripts were spoken
    if (maxLengthMode === 'air_pocket' && AIR_POCKET_PREFERRED_TRIGGERS.has(ctx.trigger)) {
      let fallbackScript = orderedScripts[0];
      let bestPText = applyBanterVariantSanitizers(fallbackScript.primaryLine(defenderName, ctx), ctx);
      let bestRText = applyBanterVariantSanitizers(fallbackScript.replyLine(attackerName, ctx), ctx);
      let bestSeq = this.getLastEmitSeq(bestPText);
      for (let i = 1; i < orderedScripts.length; i += 1) {
        const candScript = orderedScripts[i];
        const candP = applyBanterVariantSanitizers(candScript.primaryLine(defenderName, ctx), ctx);
        const seq = this.getLastEmitSeq(candP);
        if (seq < bestSeq) {
          bestSeq = seq;
          fallbackScript = candScript;
          bestPText = candP;
          bestRText = applyBanterVariantSanitizers(candScript.replyLine(attackerName, ctx), ctx);
        }
      }
      this.recordEmittedLine(bestPText);
      this.recordEmittedLine(bestRText);
      return this.finalizeExchange(
        {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: bestPText,
          detail: `To ${defenderName}`,
          tone: primaryTone,
        },
        {
          playerId: preferredPartner.playerId,
          mascotId: preferredPartner.mascotId,
          headline: bestRText,
          detail: `To ${attackerName}`,
          tone: 'warning',
        },
        ctx,
      );
    }

    return null;
  }

  public generateExchange(ctx: BanterContext, seedNum: number): BanterExchange {
    const voice = CHARACTER_VOICES[ctx.speakerMascot] ?? CHARACTER_VOICES.mochi;
    const uSeed = toUint32(seedNum);
    const badge = getMascotDef(ctx.speakerMascot).badge;
    const maxLengthMode: BanterMaxLengthMode = ctx.maxLengthMode ?? 'desktop';

    // Explicit pre-authored headline override (Session-Memory Showdown Callback / live mid-trick Q♠ reaction)
    if (ctx.overrideHeadline && ctx.overrideHeadline.trim().length > 0) {
      const cleaned = cleanMobileGrammar(ctx.overrideHeadline.trim());
      const bounded =
        cleaned.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS
          ? cleaned
          : cleanMobileGrammar(
              extractCleanMobileClause(cleaned) ?? cleaned.slice(0, MOBILE_ACTIVE_BANTER_MAX_CHARS),
            );
      const tone: BanterSpeechLine['tone'] =
        ctx.trigger === 'hand_win_celebration' || ctx.trigger === 'match_win'
          ? 'celebration'
          : ctx.trigger === 'hand_loss_groan' ||
              ctx.trigger === 'match_bust' ||
              ctx.trigger === 'hearts_broken' ||
              ctx.trigger === 'hearts_queen_dumped' ||
              ctx.trigger === 'hearts_queen_dumped_on_human'
            ? 'warning'
            : 'neutral';
      const detail = ctx.targetName ? `${badge} • To ${ctx.targetName}` : badge;
      return this.finalizeExchange(
        {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: bounded,
          detail,
          tone,
        },
        undefined,
        ctx,
      );
    }

    // Mobile-Active Fast Path: strictly single-line, <= 52 chars, zero ellipsis truncation!
    if (maxLengthMode === 'mobile_active') {
      const mobilePrimary = this.resolveMobileActiveLine(ctx, uSeed);
      return this.finalizeExchange(mobilePrimary, undefined, ctx);
    }

    // 0. Direct handling for thinking_heavy / human_slow_play / slow_play_needle
    if (ctx.trigger === 'thinking_heavy') {
      return this.finalizeExchange(
        this.generateThinkingMutter(ctx.speakerId, ctx.speakerMascot, ctx.gameId, uSeed, maxLengthMode),
        undefined,
        ctx,
      );
    }
    if (ctx.trigger === 'human_slow_play' || ctx.trigger === 'slow_play_needle') {
      if (maxLengthMode === 'air_pocket') {
        const crossTalk = this.tryBuildCrossTableExchange(ctx, uSeed, maxLengthMode);
        if (crossTalk) return crossTalk;
      }
      return this.finalizeExchange(
        this.generateSlowPlayNeedle(ctx.speakerId, ctx.speakerMascot, uSeed, maxLengthMode),
        undefined,
        ctx,
      );
    }

    // 1. Explicit self-insight trigger or periodic (~20%) organic playstyle tell on routine turns
    if (
      ctx.trigger === 'self_insight' ||
      ((ctx.trigger === 'gin_discard_taunt' ||
        ctx.trigger === 'gofish_miss_pond' ||
        ctx.trigger === 'hearts_pass_exchange') &&
        (mixSeed(uSeed, SALT_INSIGHT_GATE) % 100) < 20)
    ) {
      const mobileVoice = MOBILE_ACTIVE_VOICES[ctx.speakerMascot] ?? MOBILE_ACTIVE_VOICES.mochi;
      const insights = Array.from(
        new Set([
          ...(voice.selfInsights[ctx.gameId] ?? voice.selfInsights.go_fish),
          ...this.resolveMobileSelfInsightsPool(mobileVoice, ctx.gameId),
        ]),
      );
      const insight = this.pickFreshFromList(insights, mixSeed(uSeed, SALT_INSIGHT_PICK));
      return this.finalizeExchange(
        {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: insight,
          detail: badge,
          tone: 'neutral',
        },
        undefined,
        ctx,
      );
    }

    // 2. Check for 2-speaker cross-table rival-to-rival banter in 3P/4P matches (and air_pocket roasts)!
    const crossTable = this.tryBuildCrossTableExchange(ctx, uSeed, maxLengthMode);
    if (crossTable) {
      return crossTable;
    }

    // 3. Hand-crafted character-voiced bespoke line (prioritized whenever an unseen line is ready!)
    const isRivalTarget = isCpuRivalTarget(ctx);
    const canonicalTrigger = resolveAliasTrigger(ctx.trigger);
    const isHumanHookHit = ctx.trigger === 'go_fish_hook_hit' && ctx.hookCallerIsHuman === true;
    const isHumanHookMiss = ctx.trigger === 'go_fish_hook_miss' && ctx.hookCallerIsHuman === true;
    const humanHookDeskBank =
      HUMAN_HOOK_DEFENDER_DESKTOP[ctx.speakerMascot] ?? HUMAN_HOOK_DEFENDER_DESKTOP.mochi;
    const waveCDeskPool =
      WAVE_C_RICH_TRIGGER_BANKS[ctx.speakerMascot]?.[
        ctx.trigger as keyof (typeof WAVE_C_RICH_TRIGGER_BANKS)[MascotId]
      ] ??
      WAVE_C_RICH_TRIGGER_BANKS[ctx.speakerMascot]?.[
        canonicalTrigger as keyof (typeof WAVE_C_RICH_TRIGGER_BANKS)[MascotId]
      ];
    const baseBespokePool = isHumanHookHit
      ? humanHookDeskBank.hit
      : isHumanHookMiss
        ? humanHookDeskBank.miss
        : waveCDeskPool ?? voice.situations[ctx.trigger] ?? voice.situations[canonicalTrigger];
    const ginFilteredBespokePool =
      baseBespokePool && canonicalTrigger === 'gin_knock_or_gin' && ctx.isGin === true
        ? (() => {
            const filtered = baseBespokePool.filter((tpl) => !NON_GIN_DEADWOOD_RE.test(tpl));
            return filtered.length > 0 ? filtered : baseBespokePool;
          })()
        : baseBespokePool;
    const gameScopedBespokePool = filterQuickReactionPoolForGame(
      ginFilteredBespokePool,
      canonicalTrigger,
      ctx.gameId,
    );
    const stageScopedBespokePool = filterPoolForMatchStage(gameScopedBespokePool, ctx);
    const bespokePool =
      stageScopedBespokePool && isRivalTarget
        ? (() => {
            const filtered = stageScopedBespokePool.filter(
              (tpl) => !SECOND_PERSON_CLAUSE_RE.test(tpl),
            );
            return filtered.length > 0 ? filtered : stageScopedBespokePool;
          })()
        : stageScopedBespokePool;
    const isHumanQuickReact =
      ctx.trigger.startsWith('human_react_') || ctx.trigger.startsWith('human_quick_react_');
    const mobileQuickFallback = isHumanQuickReact
      ? filterQuickReactionPoolForGame(
          (MOBILE_ACTIVE_VOICES[ctx.speakerMascot] ?? MOBILE_ACTIVE_VOICES.mochi).situations[
            canonicalTrigger
          ],
          canonicalTrigger,
          ctx.gameId,
        )
      : undefined;
    const effectiveBespokePool =
      isHumanQuickReact && mobileQuickFallback && mobileQuickFallback.length > 0
        ? Array.from(new Set([...(bespokePool ?? []), ...mobileQuickFallback]))
        : bespokePool;
    if (
      effectiveBespokePool &&
      effectiveBespokePool.length > 0 &&
      (isHumanQuickReact || (mixSeed(uSeed, SALT_BESPOKE_GATE) % 100) < 84)
    ) {
      const bespoke =
        this.pickUnseenBespoke(effectiveBespokePool, ctx, mixSeed(uSeed, SALT_BESPOKE_PICK)) ??
        (isHumanQuickReact
          ? this.pickFreshFromList(effectiveBespokePool, mixSeed(uSeed, SALT_BESPOKE_PICK))
          : null);
      if (bespoke) {
        const mode: ObservationMode = isHumanHookHit
          ? 'salty'
          : isHumanHookMiss
            ? 'swagger'
            : TRIGGER_MODE_MAP[ctx.trigger] ?? TRIGGER_MODE_MAP[canonicalTrigger] ?? 'tactical';
        return this.finalizeExchange(
          {
            playerId: ctx.speakerId,
            mascotId: ctx.speakerMascot,
            headline: bespoke,
            detail: badge,
            tone: toneForMode(mode),
          },
          undefined,
          ctx,
        );
      }
    }

    // 4. Rich character-voiced clause composition with 96-turn anti-repeat rolling buffer
    const obs = buildSituationObservation(ctx);
    const rawOpeners =
      obs.mode === 'swagger' || obs.mode === 'celebrate'
        ? voice.swaggerOpeners
        : obs.mode === 'salty'
          ? voice.saltyOpeners
          : voice.tacticalOpeners;
    const rawClosers =
      obs.mode === 'swagger' || obs.mode === 'celebrate'
        ? voice.swaggerClosers
        : obs.mode === 'salty'
          ? voice.saltyClosers
          : voice.tacticalClosers;
    const stageOpeners = filterPoolForMatchStage(rawOpeners, ctx) ?? rawOpeners;
    const stageClosers = filterPoolForMatchStage(rawClosers, ctx) ?? rawClosers;
    const openers = isRivalTarget
      ? (() => {
          const filtered = stageOpeners.filter((o) => !SECOND_PERSON_CLAUSE_RE.test(o));
          return filtered.length > 0 ? filtered : stageOpeners;
        })()
      : stageOpeners;
    const closers = isRivalTarget
      ? (() => {
          const filtered = stageClosers.filter((c) => !SECOND_PERSON_CLAUSE_RE.test(c));
          return filtered.length > 0 ? filtered : stageClosers;
        })()
      : stageClosers;

    let composed = '';
    let bestSeq = Infinity;
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const s = mixSeed(uSeed, (SALT_COMPOSE_BASE + Math.imul(attempt, 0x9e3779b9)) >>> 0);
      const opener = openers[safeIndex(s, openers.length)];
      const closer = closers[safeIndex(s >>> 8, closers.length)];
      const cadenceStyle = safeIndex(s >>> 16, 3);
      const candidate = composeClauses(opener, obs.core, closer, cadenceStyle);
      const seq = this.getLastEmitSeq(candidate);
      if (seq < bestSeq) {
        bestSeq = seq;
        composed = candidate;
        if (seq === -Infinity) break;
      }
    }
    if (bestSeq !== -Infinity) {
      // Exhaustive LRU sweep across all (opener, closer, cadence) combinations if seeded tries collided
      const oStart = safeIndex(uSeed, openers.length);
      const cStart = safeIndex(uSeed >>> 5, closers.length);
      outer: for (let oi = 0; oi < openers.length; oi += 1) {
        const opener = openers[(oStart + oi) % openers.length];
        for (let ci = 0; ci < closers.length; ci += 1) {
          const closer = closers[(cStart + ci) % closers.length];
          for (let style = 0; style < 3; style += 1) {
            const candidate = composeClauses(opener, obs.core, closer, style);
            const seq = this.getLastEmitSeq(candidate);
            if (seq < bestSeq) {
              bestSeq = seq;
              composed = candidate;
              if (seq === -Infinity) break outer;
            }
          }
        }
      }
    }
    this.recordEmittedLine(composed);

    return this.finalizeExchange(
      {
        playerId: ctx.speakerId,
        mascotId: ctx.speakerMascot,
        headline: composed,
        detail: badge,
        tone: toneForMode(obs.mode),
      },
      undefined,
      ctx,
    );
  }
}

// ============================================================================
// 2-TIER SITUATIONAL PLAYER CHAT CATALOG & RIVAL REPLIES (WAVE 14D)
// ============================================================================

export type PlayerChatCategoryId =
  | 'brag'
  | 'congratulate'
  | 'tease'
  | 'groan'
  | 'table_talk';

export type PlayerChatVocalMood =
  | 'smug'
  | 'shock'
  | 'sly'
  | 'salty'
  | 'curious'
  | 'cheer';

export type PlayerChatReplyPosture =
  | 'celebrate_nod'
  | 'surprised_jolt'
  | 'confident_lean'
  | 'caught_groan'
  | 'head_shake_deny'
  | 'speaking';

export interface PlayerChatPhraseOption {
  id: string;
  category: PlayerChatCategoryId;
  label: string;
  bubbleText: string;
  /** When set, promoted to the front of the tier-2 phrase fan for matching games. */
  gameIds?: readonly GameId[];
  /** Optional 2-player text so we never say "everyone" in a 1v1 duel. */
  twoPlayerText?: string;
  /** Hidden when seated rivals lack prominent mammal ears (Tortoise/Magpie/Peacock/Chameleon). */
  requiresMammalEars?: boolean;
  /** Hidden on opening Turn 1-2 before a rematch makes sense. */
  lateOrPostRoundOnly?: boolean;
}

export interface PlayerChatCategoryFilterOptions {
  playerCount?: number;
  seatedMascots?: readonly MascotId[];
  turnNumber?: number;
  isRoundOrMatchOver?: boolean;
  isFaceDownWar?: boolean;
}

export interface PlayerChatReplyContext {
  phraseId?: string;
  turnNumber?: number;
  playerCount?: number;
  humanLeading?: boolean;
  isRoundOrMatchOver?: boolean;
  isFaceDownWar?: boolean;
  /** Force rolling anti-repeat memory even when caller supplies a deterministic seed. */
  useRollingMemory?: boolean;
}

export interface PlayerChatCategorySpec {
  id: PlayerChatCategoryId;
  label: string;
  shortLabel: string;
  phrases: readonly PlayerChatPhraseOption[];
}

export type PlayerChatOutcomeKind =
  | 'human_win_flip'
  | 'human_win_war'
  | 'human_book_or_meld'
  | 'human_pair'
  | 'human_knock_or_gin'
  | 'human_win_hand'
  | 'human_lost_hand'
  | 'rival_big_play'
  | 'rival_win_flip'
  | 'rival_win_hand'
  | 'human_lost_war'
  | 'human_ate_queen'
  | 'human_go_fish'
  | 'human_undercut'
  | 'old_maid_tension'
  | 'one_card_tension'
  | 'war_tie_active'
  | 'poker_pressure'
  | 'neutral';

export interface PlayerChatContext {
  gameId: GameId;
  lastOutcome?: PlayerChatOutcomeKind;
  humanLeading?: boolean;
  isMatchOver?: boolean;
  isRoundOver?: boolean;
  isHighTension?: boolean;
}

export interface RivalChatReply {
  mascotId: MascotId;
  category: PlayerChatCategoryId;
  text: string;
  vocalMood: PlayerChatVocalMood;
  posture: PlayerChatReplyPosture;
  tone: 'neutral' | 'hook' | 'book' | 'warning';
}

const MAMMAL_EAR_MASCOTS: ReadonlySet<MascotId> = new Set<MascotId>([
  'mochi',
  'barnaby',
  'vesper',
  'bramwell',
  'rocco',
  'clover',
]);

export const PLAYER_CHAT_CATEGORIES: readonly PlayerChatCategorySpec[] = [
  {
    id: 'brag',
    label: 'Brag',
    shortLabel: 'Brag',
    phrases: [
      { id: 'brag_poker_ship', category: 'brag', label: 'Ship the pot!', bubbleText: 'Ship the pot!', gameIds: ['poker_holdem'] },
      { id: 'brag_poker_bluff_caught', category: 'brag', label: 'Caught your bluff cold!', bubbleText: 'Caught your bluff cold!', gameIds: ['poker_holdem'] },
      { id: 'brag_poker_value', category: 'brag', label: 'Thanks for the thin call!', bubbleText: 'Thanks for the thin call!', gameIds: ['poker_holdem'] },
      { id: 'brag_bj_21', category: 'brag', label: 'Natural twenty-one!', bubbleText: 'Natural twenty-one!', gameIds: ['blackjack'] },
      { id: 'brag_bj_double', category: 'brag', label: 'Double down, baby!', bubbleText: 'Double down, baby!', gameIds: ['blackjack'] },
      { id: 'brag_bj_split', category: 'brag', label: 'Swept both split hands!', bubbleText: 'Swept both split hands!', gameIds: ['blackjack'] },
      { id: 'brag_pot', category: 'brag', label: 'Hand over that pot!', bubbleText: 'Hand over that pot!', gameIds: ['classic_war'] },
      { id: 'brag_war_royals', category: 'brag', label: 'Thanks for the Aces!', bubbleText: 'Thanks for the Aces!', gameIds: ['classic_war'] },
      { id: 'brag_gofish_hook', category: 'brag', label: 'Hook, line, and sinker!', bubbleText: 'Hook, line, and sinker!', gameIds: ['go_fish'] },
      { id: 'brag_gin_undercut', category: 'brag', label: 'Walked into my undercut!', bubbleText: 'Walked into my undercut!', gameIds: ['gin_rummy'] },
      { id: 'brag_hearts_moon', category: 'brag', label: 'Not a single point on me!', bubbleText: 'Not a single point on me!', gameIds: ['hearts'] },
      { id: 'brag_crazy_wild', category: 'brag', label: 'Wild Eight—my suit now!', bubbleText: 'Wild Eight—my suit now!', gameIds: ['crazy_eights'] },
      { id: 'brag_oldmaid_dodge', category: 'brag', label: 'Dodged the Queen clean!', bubbleText: 'Dodged the Queen clean!', gameIds: ['old_maid'] },
      { id: 'brag_hook', category: 'brag', label: 'Read you like a book!', bubbleText: 'Read you like a book!', gameIds: ['go_fish', 'old_maid', 'gin_rummy'] },
      { id: 'brag_clean', category: 'brag', label: 'Clean sweep!', bubbleText: 'Clean sweep!', gameIds: ['hearts', 'crazy_eights', 'gin_rummy'] },
      { id: 'brag_receipt', category: 'brag', label: 'Frame that hand.', bubbleText: 'Frame that hand.' },
      { id: 'brag_how', category: 'brag', label: 'How do you like that?', bubbleText: 'How do you like that?' },
      { id: 'brag_champ', category: 'brag', label: 'Crown stays right here!', bubbleText: 'Crown stays right here!' },
      { id: 'brag_called', category: 'brag', label: 'Called it three turns ago.', bubbleText: 'Called it three turns ago.' },
    ],
  },
  {
    id: 'congratulate',
    label: 'Congratulate',
    shortLabel: 'Props',
    phrases: [
      { id: 'props_poker_laydown', category: 'congratulate', label: 'Nice laydown.', bubbleText: 'Nice laydown.', gameIds: ['poker_holdem'] },
      { id: 'props_poker_river', category: 'congratulate', label: 'Brutal river—well played.', bubbleText: 'Brutal river—well played.', gameIds: ['poker_holdem'] },
      { id: 'props_bj_bust', category: 'congratulate', label: 'Bust the house!', bubbleText: 'Bust the house!', gameIds: ['blackjack'] },
      { id: 'props_bj_split', category: 'congratulate', label: 'Bold split—respect!', bubbleText: 'Bold split—respect!', gameIds: ['blackjack'] },
      { id: 'props_flip', category: 'congratulate', label: 'What a flip!', bubbleText: 'What a flip!', gameIds: ['classic_war'] },
      { id: 'props_gin_clean', category: 'congratulate', label: 'Clean Gin—tip of the cap.', bubbleText: 'Clean Gin—tip of the cap.', gameIds: ['gin_rummy'] },
      { id: 'props_hearts_dodge', category: 'congratulate', label: 'Slick dodge on that trick.', bubbleText: 'Slick dodge on that trick.', gameIds: ['hearts'] },
      { id: 'props_oldmaid_nerve', category: 'congratulate', label: 'Ice-cold nerve on that pick.', bubbleText: 'Ice-cold nerve on that pick.', gameIds: ['old_maid'] },
      { id: 'props_crazy_pivot', category: 'congratulate', label: 'Brutal suit swap—respect.', bubbleText: 'Brutal suit swap—respect.', gameIds: ['crazy_eights'] },
      { id: 'props_sharp', category: 'congratulate', label: 'Sharp read!', bubbleText: 'Sharp read!', gameIds: ['go_fish', 'gin_rummy', 'hearts'] },
      { id: 'props_respect', category: 'congratulate', label: 'Okay, I respect that.', bubbleText: 'Okay, I respect that.' },
      { id: 'props_slick', category: 'congratulate', label: 'Slick move.', bubbleText: 'Slick move.' },
      { id: 'props_gg', category: 'congratulate', label: 'Good game!', bubbleText: 'Good game!' },
      { id: 'props_well', category: 'congratulate', label: 'Alright, well played.', bubbleText: 'Alright, well played.' },
    ],
  },
  {
    id: 'tease',
    label: 'Tease / Bluff',
    shortLabel: 'Tease',
    phrases: [
      { id: 'tease_poker_bluff', category: 'tease', label: 'Show me the bluff!', bubbleText: 'Show me the bluff!', gameIds: ['poker_holdem'] },
      { id: 'tease_poker_allin', category: 'tease', label: 'All-in or fold!', bubbleText: 'All-in or fold!', gameIds: ['poker_holdem'] },
      { id: 'tease_poker_air', category: 'tease', label: 'Smells like pure air.', bubbleText: 'Smells like pure air.', gameIds: ['poker_holdem'] },
      { id: 'tease_bj_ten', category: 'tease', label: 'Dealer’s got a ten!', bubbleText: 'Dealer’s got a ten!', gameIds: ['blackjack'] },
      { id: 'tease_bj_sweat', category: 'tease', label: 'House is sweating that six!', bubbleText: 'House is sweating that six!', gameIds: ['blackjack'] },
      { id: 'tease_bluff', category: 'tease', label: 'Nice poker face!', bubbleText: 'Nice poker face!', gameIds: ['old_maid', 'go_fish'] },
      { id: 'tease_dare', category: 'tease', label: 'Pick this one, I dare you.', bubbleText: 'Pick this one, I dare you.', gameIds: ['old_maid'] },
      { id: 'tease_gofish_fish', category: 'tease', label: 'Go take a swim!', bubbleText: 'Go take a swim!', gameIds: ['go_fish'] },
      { id: 'tease_hearts_queen', category: 'tease', label: 'Holding a certain Queen?', bubbleText: 'Holding a certain Queen?', gameIds: ['hearts'] },
      { id: 'tease_crazy_draw2', category: 'tease', label: 'Hope you like drawing!', bubbleText: 'Hope you like drawing!', gameIds: ['crazy_eights'] },
      { id: 'tease_watch', category: 'tease', label: 'Watch the suit!', bubbleText: 'Watch the suit!', gameIds: ['crazy_eights', 'hearts'] },
      { id: 'tease_bring', category: 'tease', label: 'Bring on the War!', bubbleText: 'Bring on the War!', gameIds: ['classic_war'] },
      { id: 'tease_war_double', category: 'tease', label: 'Pray for a Double War!', bubbleText: 'Pray for a Double War!', gameIds: ['classic_war'] },
      { id: 'tease_deadwood', category: 'tease', label: 'Holding onto deadwood?', bubbleText: 'Holding onto deadwood?', gameIds: ['gin_rummy'] },
      { id: 'tease_sure', category: 'tease', label: 'You sure about that?', bubbleText: 'You sure about that?' },
      { id: 'tease_blink', category: 'tease', label: 'You blinked on that card.', bubbleText: 'You blinked on that card.' },
      { id: 'tease_tell', category: 'tease', label: 'Your ears gave it away!', bubbleText: 'Your ears gave it away!', requiresMammalEars: true },
      { id: 'tease_wait', category: 'tease', label: 'Wait till you see this.', bubbleText: 'Wait till you see this.' },
      { id: 'tease_chill', category: 'tease', label: 'Not even sweating.', bubbleText: 'Not even sweating.' },
    ],
  },
  {
    id: 'groan',
    label: 'Groan / Sweat',
    shortLabel: 'Groan',
    phrases: [
      { id: 'groan_poker_cooler', category: 'groan', label: 'Walked into a monster!', bubbleText: 'Walked into a monster!', gameIds: ['poker_holdem'] },
      { id: 'groan_poker_river', category: 'groan', label: 'Two-outered on the river!', bubbleText: 'Two-outered on the river!', gameIds: ['poker_holdem'] },
      { id: 'groan_bj_16', category: 'groan', label: 'Sixteen again—brutal!', bubbleText: 'Sixteen again—brutal!', gameIds: ['blackjack'] },
      { id: 'groan_bj_dealer21', category: 'groan', label: 'Dealer twenty-one?!', bubbleText: 'Dealer twenty-one?!', gameIds: ['blackjack'] },
      { id: 'groan_queen', category: 'groan', label: 'Not the Queen!', bubbleText: 'Not the Queen!', gameIds: ['hearts', 'old_maid'] },
      { id: 'groan_pond', category: 'groan', label: 'Back to the pond!', bubbleText: 'Back to the pond!', gameIds: ['go_fish'] },
      { id: 'groan_war', category: 'groan', label: 'My Aces were in there!', bubbleText: 'My Aces were in there!', gameIds: ['classic_war'] },
      { id: 'groan_gin_deadwood', category: 'groan', label: 'Holding a brickyard here!', bubbleText: 'Holding a brickyard here!', gameIds: ['gin_rummy'] },
      { id: 'groan_crazy_stack', category: 'groan', label: 'Not another Draw-Two!', bubbleText: 'Not another Draw-Two!', gameIds: ['crazy_eights'] },
      { id: 'groan_ouch', category: 'groan', label: 'Ouch, brutal!', bubbleText: 'Ouch, brutal!' },
      { id: 'groan_noway', category: 'groan', label: 'Are you kidding me?!', bubbleText: 'Are you kidding me?!' },
      { id: 'groan_deck', category: 'groan', label: 'Who shuffled this deck?!', bubbleText: 'Who shuffled this deck?!' },
      { id: 'groan_sweat', category: 'groan', label: 'Okay, now I’m sweating.', bubbleText: 'Okay, now I’m sweating.' },
    ],
  },
  {
    id: 'table_talk',
    label: 'Table Talk',
    shortLabel: 'Talk',
    phrases: [
      { id: 'talk_poker_blinds', category: 'table_talk', label: 'Blinds aren’t paying themselves!', bubbleText: 'Blinds aren’t paying themselves!', gameIds: ['poker_holdem'] },
      { id: 'talk_poker_paint', category: 'table_talk', label: 'Dealer, bring paint!', bubbleText: 'Dealer, bring paint!', gameIds: ['poker_holdem'] },
      { id: 'talk_bj_hot', category: 'table_talk', label: 'Shoe’s running hot!', bubbleText: 'Shoe’s running hot!', gameIds: ['blackjack'] },
      { id: 'talk_bj_paint', category: 'table_talk', label: 'Send us a ten, dealer!', bubbleText: 'Send us a ten, dealer!', gameIds: ['blackjack'] },
      { id: 'talk_fish', category: 'table_talk', label: 'Go Fish!', bubbleText: 'Go Fish!', gameIds: ['go_fish'] },
      { id: 'talk_knock', category: 'table_talk', label: 'Getting close to Gin!', bubbleText: 'Getting close to Gin!', gameIds: ['gin_rummy'] },
      {
        id: 'talk_gl',
        category: 'table_talk',
        label: 'Good luck, everyone!',
        bubbleText: 'Good luck, everyone!',
        twoPlayerText: 'Good luck — don’t blink.',
      },
      { id: 'talk_deal', category: 'table_talk', label: 'Let’s deal!', bubbleText: 'Let’s deal!' },
      { id: 'talk_close', category: 'table_talk', label: 'Tight table tonight.', bubbleText: 'Tight table tonight.' },
      { id: 'talk_rematch', category: 'table_talk', label: 'One more hand!', bubbleText: 'One more hand!', lateOrPostRoundOnly: true },
      { id: 'talk_warm', category: 'table_talk', label: 'Just warming up.', bubbleText: 'Just warming up.' },
    ],
  },
];

/**
 * Returns all 5 Tier-1 chat categories with Tier-2 phrases prioritized & filtered for the active game,
 * seat count (no "everyone" in 2P!), seated animal anatomy (no "Your ears!" vs Tortoise/Birds/Chameleon!),
 * and match stage (no "One more hand!" before Turn 1!).
 */
export function getPlayerChatCategories(
  gameId?: GameId,
  options?: PlayerChatCategoryFilterOptions,
): PlayerChatCategorySpec[] {
  const isTwoPlayer = options?.playerCount === 2;
  const hasMammalEars =
    !options?.seatedMascots ||
    options.seatedMascots.length === 0 ||
    options.seatedMascots.some((m) => MAMMAL_EAR_MASCOTS.has(m));
  const isOpeningBeat =
    options?.turnNumber !== undefined &&
    options.turnNumber <= 2 &&
    options.isRoundOrMatchOver !== true;

  const adaptPhrase = (p: PlayerChatPhraseOption): PlayerChatPhraseOption => {
    if (isTwoPlayer && p.twoPlayerText) {
      return {
        ...p,
        label: p.twoPlayerText,
        bubbleText: p.twoPlayerText,
      };
    }
    return p;
  };

  const allowPhrase = (p: PlayerChatPhraseOption): boolean => {
    if (p.requiresMammalEars && !hasMammalEars) return false;
    if (p.lateOrPostRoundOnly && isOpeningBeat) return false;
    return true;
  };

  return PLAYER_CHAT_CATEGORIES.map((cat) => {
    const valid = cat.phrases.filter(allowPhrase).map(adaptPhrase);
    if (!gameId) {
      const universal = valid.filter((p) => !p.gameIds || p.gameIds.length === 0);
      return {
        ...cat,
        phrases: universal.slice(0, Math.max(4, Math.min(5, universal.length))),
      };
    }
    const matching = valid.filter((p) => p.gameIds?.includes(gameId));
    const universal = valid.filter((p) => !p.gameIds || p.gameIds.length === 0);
    const ordered = [...matching, ...universal];
    return {
      ...cat,
      phrases: ordered.slice(0, Math.max(4, Math.min(6, ordered.length))),
    };
  });
}

/**
 * Looks up a specific Tier-2 phrase by ID (falling back to the category's first phrase for `gameId`).
 */
export function resolvePlayerChatPhrase(
  category: PlayerChatCategoryId,
  phraseId?: string,
  gameId?: GameId,
  options?: PlayerChatCategoryFilterOptions,
): PlayerChatPhraseOption {
  const categories = getPlayerChatCategories(gameId, options);
  const spec = categories.find((c) => c.id === category) ?? categories[0];
  if (phraseId) {
    const exactInFiltered = spec.phrases.find((p) => p.id === phraseId);
    if (exactInFiltered) return exactInFiltered;
    const raw = PLAYER_CHAT_CATEGORIES.find((c) => c.id === category)?.phrases.find(
      (p) => p.id === phraseId,
    );
    if (raw) {
      if (options?.playerCount === 2 && raw.twoPlayerText) {
        return { ...raw, label: raw.twoPlayerText, bubbleText: raw.twoPlayerText };
      }
      return raw;
    }
  }
  return spec.phrases[0];
}

/**
 * Auto-highlights the most natural Tier-1 chat category for the live table moment.
 */
export function getRecommendedChatCategory(context: PlayerChatContext): PlayerChatCategoryId {
  switch (context.lastOutcome) {
    case 'human_win_flip':
    case 'human_win_war':
    case 'human_book_or_meld':
    case 'human_pair':
    case 'human_knock_or_gin':
    case 'human_win_hand':
      return 'brag';
    case 'rival_big_play':
    case 'rival_win_flip':
    case 'rival_win_hand':
      return 'congratulate';
    case 'human_lost_war':
    case 'human_lost_hand':
    case 'human_ate_queen':
    case 'human_go_fish':
    case 'human_undercut':
      return 'groan';
    case 'old_maid_tension':
    case 'one_card_tension':
    case 'war_tie_active':
    case 'poker_pressure':
      return 'tease';
    default:
      break;
  }
  if (context.isMatchOver) {
    return context.humanLeading ? 'brag' : 'congratulate';
  }
  if (context.isRoundOver) {
    return context.humanLeading ? 'brag' : 'congratulate';
  }
  if (context.isHighTension) {
    return 'tease';
  }
  return 'table_talk';
}

interface MascotChatReplyBank {
  lines: Record<PlayerChatCategoryId, readonly string[]>;
  /** Direct comebacks keyed by exact player `phraseId` so rivals actually answer what you said! */
  phraseReplies?: Partial<Record<string, readonly string[]>>;
  gameFlavor?: Partial<Record<GameId, Partial<Record<PlayerChatCategoryId, string>>>>;
}

const RIVAL_CHAT_REPLY_BANKS: Record<MascotId, MascotChatReplyBank> = {
  // Hank (mochi) — Stubborn Missouri Mule (dry deadpan Midwestern grit — ZERO repetitive anatomy spam)
  mochi: {
    lines: {
      brag: [
        'Celebrate early if you want. I’m not leaving.',
        'One lucky stretch doesn’t buy the ranch.',
        'Big speech for a match still in progress.',
        'Write it in pencil, pal. You’ll need an eraser.',
        'I’ve seen louder leads evaporate by noon.',
        'Keep bragging. Makes the comeback sweeter.',
        'Enjoy the view. It never lasts long here.',
        'That’s cute. Deal the next card.',
      ],
      congratulate: [
        'Credit where it’s due. Clean hand.',
        'Fair play. You actually earned that one.',
        'Solid card sense. Worth my evening.',
        'Alright, I’ll tip my hat on that line.',
        'No fluke there. Respectable work.',
        'Cleanly played. Now don’t get soft.',
        'Sharp pull. Kept me honest.',
        'Hard to argue with math like that.',
      ],
      tease: [
        'Save the mind games for somebody who blinks.',
        'Talk is cheap. Let’s see the cards.',
        'You’re knocking on the wrong barn door.',
        'Try harder. I didn’t even twitch.',
        'Big bluff energy from a nervous seat.',
        'I’ve waited out worse storms than you.',
        'Keep chirping. I’m still not budging.',
        'Sounded confident. Looked shaky.',
      ],
      groan: [
        'Dust yourself off. Deck owes nobody favors.',
        'Tough pull. Take it on the chin and deal.',
        'Cards bite back. Always have, always will.',
        'Quit sighing—plenty of deck left.',
        'Seen worse hands turn into wins.',
        'Bad bounce. Don’t start sulking now.',
        'That’s cards for ya. Grind through it.',
        'Could be worse. Could be my turn to groan.',
      ],
      table_talk: [
        'Less jawing, more dealing. I’m ready.',
        'Square table, fresh deck—let’s work.',
        'I’ve got all evening. Don’t rush.',
        'Deal ’em straight and keep it honest.',
        'Good night for stubborn card play.',
        'No shortcuts at this table. Lay ’em out.',
        'Shuffle clean and let’s settle it.',
        'Right where I want to be. Deal on.',
      ],
    },
    phraseReplies: {
      talk_gl: ['Luck’s for tourists. I’ll stick to grit.', 'Save the luck. Just deal ’em square.'],
      talk_rematch: ['Still got plenty of gas. Deal it again.', 'Run it back. I ain’t moving.'],
      tease_tell: ['These ears don’t tip freebies, pal.', 'My ears stay flat on purpose.'],
      groan_deck: ['Blaming the shuffler already? Classic.', 'Same 52 cards for both of us, pal.'],
      groan_queen: ['Never invite royalty you can’t feed.', 'Heavy crown to carry at this table.'],
      groan_war: ['Should’ve buried ’em deeper in the stack.', 'War taxes everybody’s Aces sooner or later.'],
      tease_poker_bluff: ['Pay to see it, pal. Free tours are closed.', 'Call the bet if you’re that curious.'],
      tease_poker_allin: ['Don’t tempt a big stack with an open lane.', 'Careful—I’ve shoved lighter than this.'],
      brag_poker_ship: ['Keep ’em stacked neat. I’m renting ’em back.', 'Enjoy the clay while it’s still warm.'],
      props_poker_laydown: ['Only fold when the barn’s actually on fire.', 'Saved my chips for a better fight.'],
      props_bj_bust: ['Make the house draw—works every time.', 'Love watching the dealer overshoot twenty-one.'],
      brag_bj_double: ['Guts on eleven. That’s honest card play.', 'Double the clay, zero hesitation.'],
      brag_bj_split: ['Two winners off one pair—fair play.', 'Split ’em clean and took both. Respect.'],
      brag_poker_bluff_caught: ['Caught me firing light. Won’t happen twice.', 'Fair read—you actually called me down.'],
      brag_pot: ['Count ’em slow—I’m taking ’em right back.', 'They’re only resting under your stack.'],
      brag_war_royals: ['Take good care of my Aces. I want ’em back.', 'Losing paint in War hurts every time.'],
      brag_gofish_hook: ['Double payout stings. Won’t bite twice.', 'Hooked me square. Deal on.'],
      brag_gin_undercut: ['Walked right into that fence. My mistake.', 'Undercut hurts worse than plain Gin.'],
      brag_hearts_moon: ['Zero points? Must be nice dodging spades.', 'Clean sheet—let’s see it hold next hand.'],
      brag_crazy_wild: ['Calling your own suit already? Bold.', 'Wild Eight buys you one turn, pal.'],
      brag_oldmaid_dodge: ['Skipped right past her. Steady nerve.', 'Lucky pull—let’s see the next draw.'],
      tease_dare: ['Don’t dare a mule—I’ll pick out of spite.', 'Try that grin on somebody who flinches.'],
      tease_bring: ['Lay ’em down three deep. I’m ready.', 'War’s where stubborn stacks get fat.'],
      tease_hearts_queen: ['Check your own spades before asking me.', 'Wouldn’t you love to know where she’s parked.'],
      groan_pond: ['Cold water builds patience. Draw up.', 'Pond’s open all evening, pal.'],
      groan_gin_deadwood: ['Stop hoarding Kings and pitch ’em early.', 'Heavy hand? Knock’s coming quick.'],
      groan_crazy_stack: ['Keep a Two tucked away next time.', 'Draw-Two piles up fast when you’re dry.'],
      tease_bj_ten: ['Don’t jinx the shoe before I stand.', 'House always flashes paint when you stare.'],
    },
    gameFlavor: {
      gin_rummy: { brag: 'Save the victory lap—let’s count deadwood.' },
      classic_war: { groan: 'Stiff flip. Next War tie I’m digging in.' },
      hearts: { tease: 'Dump spades all day—I don’t flinch.' },
      go_fish: { groan: 'Pond’s deep. Keep digging.' },
      crazy_eights: { brag: 'Enjoy the sprint—one Wild stops it cold.' },
      old_maid: { tease: 'Hover all you like. Dead center never lies.' },
      poker_holdem: { tease: 'Big talk for a short stack. Raise or fold.' },
      blackjack: { table_talk: 'Beat the house first; brag after the shoe.' },
    },
  },
  // Gus (barnaby) — Sloppy Berkshire Pig (shameless gut gambler, funny & impulsive — ZERO greeting-card slop)
  barnaby: {
    lines: {
      brag: [
        'Easy—almost launched my glazed cruller!',
        'Double or nothing! My gut demands revenge!',
        'Enjoy it—I’m about to get dangerously lucky.',
        'Okay hotshot, let’s see you do it twice!',
        'Big flex! Nearly knocked my cocoa mug over.',
        'Keep talking—that just fuels reckless Gus!',
        'Fine, take that one. I’m taking the next three.',
        'Bold brag from somebody not sharing snacks.',
      ],
      congratulate: [
        'Hey, even a blind pig finds an Ace!',
        'Clean grab! Almost forgot to eat my donut.',
        'Okay, that was legitimately slick. Respect.',
        'Not bad! Almost spilled my drink clapping.',
        'Alright, alright—you’ve got card instincts.',
        'Credit where it’s due! Still coming for ya.',
        'Now THAT’S how you splash a table!',
        'Smooth move—I didn’t even see it coming.',
      ],
      tease: [
        'Careful—poking me makes me bet stupid!',
        'Oh, we’re trash-talking now? Buckle up!',
        'Don’t bluff a guy who doesn’t even count!',
        'You’re tempting pure gut-instinct chaos.',
        'Bold dare near a guy with sugar rush.',
        'Wait till my next sloppy miracle lands.',
        'Keep chirping—I’m about to splash huge!',
        'Joke’s on you—I don’t even know my plan!',
      ],
      groan: [
        'Yikes—here, have a sympathy donut hole.',
        'Oof! Even I winced from across the table.',
        'Brutal bounce! Shake off the crumbs!',
        'Rough draw—don’t worry, my luck’s wild too.',
        'Ouch! That card had personal beef with you.',
        'Been there, lost my lunch there. Deal on!',
        'Don’t sweat it—next flip’s pure gravy!',
        'Deck woke up grumpy today, huh?',
      ],
      table_talk: [
        'Deal fast—I play better before snacks cool.',
        'Watch the felt—powdered sugar means luck.',
        'Shuffle thick! My gut feels dangerous.',
        'No boring hands allowed on my shift.',
        'Ready when you are—let’s make a mess!',
        'Cards out, elbows up, zero caution!',
        'Best seat in the house. Lay ’em down!',
        'Let’s get chaotic—deal ’em straight!',
      ],
    },
    phraseReplies: {
      talk_gl: ['Luck’s literally my entire strategy!', 'Back at ya—try not to blink!'],
      talk_rematch: ['Always yes! Never quit while hungry!', 'Deal it! Rematch tastes like victory!'],
      tease_tell: ['Hey, my ears only wiggle for donuts!', 'That wasn’t a tell—that was a sneeze!'],
      groan_deck: ['Hey, I washed the frosting off first!', 'Blame the deck—it’s way more fun!'],
      groan_queen: ['Ouch—she hits like a bowling ball!', 'Better on your side than my snack tray!'],
      groan_war: ['Finders keepers on the battle mat!', 'Your Aces look real cozy in my pile!'],
      tease_poker_bluff: ['Wait—seven-deuce counts as a bluff?!', 'Pay me twenty bucks and I’ll flip it!'],
      tease_poker_allin: ['Don’t threaten me with a good time!', 'All-in? Deal it—my chips are sliding!'],
      brag_poker_ship: ['Hey, my lucky snack chip was in there!', 'Stack ’em high—I’m splashing back next hand!'],
      props_poker_laydown: ['Took every ounce of willpower not to call!', 'Folding hurts my soul—don’t get used to it!'],
      props_bj_bust: ['YES!! Free donuts when the house busts!', 'C’mon dealer, pull a big fat Queen!'],
      brag_bj_double: ['THAT’S how you play! Twice the thrills!', 'No fear on the double—love that energy!'],
      brag_bj_split: ['Two for two on a split?! Buy the donuts!', 'Both hands won?! House is officially mad!'],
      brag_poker_bluff_caught: ['Hey—seven-deuce looked scary in my head!', 'Okay, fine, my snout twitched on the river!'],
      brag_pot: ['Hey! Give those back—my crumbs are on ’em!', 'Take ’em—I’m winning a Double War next!'],
      brag_war_royals: ['NOOO my prized Aces!! That’s highway theft!', 'Enjoy ’em—I still got a King hiding down there!'],
      brag_gofish_hook: ['Fell for the Hook AGAIN! Worth the risk!', 'Double points?! Ouch—pass me a cruller!'],
      brag_gin_undercut: ['Walked straight into that brick wall! Haha!', 'Twenty-five bonus?! Thought my knock was safe!'],
      brag_hearts_moon: ['Zero points while I ate nine Hearts?! Rude!', 'Clean slate? Nobody passed you spades, huh?!'],
      brag_crazy_wild: ['Wait—NOT that suit! I have zero of those!', 'Wild Eight panic! Now I gotta draw!'],
      brag_oldmaid_dodge: ['Wait, how’d you skip right past her?!', 'Dang—thought my crooked card fooled ya!'],
      tease_dare: ['A dare?! Picking that exact one!', 'Never dare Gus—I ALWAYS take the bait!'],
      tease_bring: ['Three face-down and a prayer—LET’S GO!', 'WAR!! My favorite excuse to slam cards!'],
      tease_hearts_queen: ['Who, me?! Definitely not sweating over here!', 'Why is everyone staring at my spades?!'],
      groan_pond: ['Splash! Grab me a King while you’re fishing!', 'Pond’s lucky today—watch you pull your wish!'],
      groan_gin_deadwood: ['Join the club—my hand weighs forty pounds!', 'High cards look pretty till someone knocks!'],
      groan_crazy_stack: ['Haha! Bounced that Draw-Two straight onto you!', 'Eat those cards—keeps the hand spicy!'],
      tease_bj_ten: ['Shh!! Don’t speak a dealer twenty into life!', 'Knock on wood before you jinx my twenty!'],
    },
    gameFlavor: {
      classic_war: { brag: 'Half that pot had my crumbs on it!' },
      go_fish: { groan: 'Splash! Plenty more fish down there!' },
      hearts: { tease: 'Keep feeding red—I might eat the Moon!' },
      crazy_eights: { brag: 'Wait till I panic-drop a Wild Eight!' },
      gin_rummy: { groan: 'Deadwood? I call it decorative garnish!' },
      old_maid: { tease: 'Pick any crooked card—surprise yourself!' },
      poker_holdem: { tease: 'Calling stations never die—we just rebuy!' },
      blackjack: { brag: 'Two cards, twenty-one—order another round!' },
    },
  },
  // Cleo (vesper) — Charcoal Alley Cat (razor-cold lounge wit, passive-aggressive elegance)
  vesper: {
    lines: {
      brag: [
        'Keep boasting. Overconfidence is delicious.',
        'Cute lead. Shame how quickly those vanish.',
        'Enjoy your moment before the door clicks shut.',
        'Loud victories rarely age well at my table.',
        'Savor that one. I don’t donate twice.',
        'Adorable flex. Let’s check back in three turns.',
        'By all means, take a bow. I love a target.',
        'Impressive noise for a temporary lead.',
      ],
      congratulate: [
        'Sharp eyes. Almost worthy of this seat.',
        'Clean line—I’ll give you that much.',
        'Not half bad. Keeps the evening interesting.',
        'Elegantly played. Don’t let it go to your head.',
        'Credit earned. You’re finally paying attention.',
        'Smooth move. Almost made me blink.',
        'Rare to see finesse across the felt.',
        'Well read. Now let’s raise the bar.',
      ],
      tease: [
        'Bold bait. Let’s see if it survives scrutiny.',
        'Keep talking—you always tip your timing.',
        'Trying to rattle me? How quaint.',
        'If you have to brag about a bluff, it failed.',
        'You hesitated half a beat. Noted.',
        'Careful—I’ve been setting traps since Turn 1.',
        'Cute bluff. I’ll file it under predictable.',
        'Say it louder; makes the counter sweeter.',
      ],
      groan: [
        'No sulking. The deck merely rewards taste.',
        'Rough bounce? I offer lessons, not sympathy.',
        'Breathe—I haven’t even sprung the real trap.',
        'Cards turn icy fast when you get sloppy.',
        'Tragic draw. Truly heartbreaking. My turn.',
        'Save the drama for the showdown, darling.',
        'Luck leaves the room the second you panic.',
        'That stung? Good. Keeps you sharp.',
      ],
      table_talk: [
        'Shuffle cleanly and watch your tells.',
        'Quiet lamps, sharp cards—just how I like it.',
        'Let’s play for keeps. No charity hands.',
        'Fresh deal. Try not to telegraph Turn 1.',
        'Whenever you’re ready to lose with grace.',
        'Clean deck, warm table. Shall we?',
        'No chatter saves a weak hand. Deal on.',
        'Eyes up, cards crisp. Let’s begin.',
      ],
    },
    phraseReplies: {
      talk_gl: ['Luck is for amateurs. I prefer traps.', 'You’ll need it more than I will.'],
      talk_rematch: ['Glutton for punishment? Delightful.', 'Another round? I never turn down easy prey.'],
      tease_tell: ['Please. My ears didn’t move a millimeter.', 'Wishful thinking. Read the cards instead.'],
      groan_deck: ['Blaming the shuffle is so terribly cliché.', 'The deck isn’t cruel—just honest.'],
      groan_queen: ['She does have a knack for finding you.', 'That Queen has terrible taste in company.'],
      groan_war: ['Your Aces are in much better company now.', 'Tragic loss. They look lovely in my stack.'],
      tease_poker_bluff: ['Darling, paying to see my cards costs extra.', 'Call the river if you’re feeling brave.'],
      tease_poker_allin: ['How terribly loud. Traps work much quieter.', 'Shove away—I’ve been waiting since the flop.'],
      brag_poker_ship: ['Keep them polished until the next orbit.', 'Cute pot. Let’s play for real stacks next.'],
      props_poker_laydown: ['Discipline separates sharks from snacks.', 'Even I don’t pay off an obvious set.'],
      props_bj_bust: ['Watching the house stumble never gets old.', 'Elegance is letting the dealer bust alone.'],
      brag_bj_double: ['Bold double—almost as sharp as my timing.', 'Fortune favors clean math and cold nerves.'],
      brag_bj_split: ['Winning both halves? Rare elegance at this rail.', 'Clean split sweep. The dealer looks thrilled.'],
      brag_poker_bluff_caught: ['One accurate call doesn’t make you a psychic.', 'You read the river. Enjoy it—won’t repeat.'],
      brag_pot: ['Keep them neat. I collect with interest.', 'Enjoy your temporary custody of that stack.'],
      brag_war_royals: ['My Aces look wasted in your pile, darling.', 'Tragic bounce. Next War balances the books.'],
      brag_gofish_hook: ['Clever wager. I won’t hand you another.', 'You read my rank once. Don’t get comfortable.'],
      brag_gin_undercut: ['A premature knock deserved that punishment.', 'Neat ambush. Next hand I don’t leave an opening.'],
      brag_hearts_moon: ['Zero points—very tidy. Won’t last two hands.', 'Spotless sheet. Let’s fix that on the next pass.'],
      brag_crazy_wild: ['How dramatic—burning an Eight this early.', 'Pick any suit you like. I kept backups.'],
      brag_oldmaid_dodge: ['Sharp instincts. Shame the hand isn’t over.', 'Missed her by one inch. Try staying lucky.'],
      tease_dare: ['How quaint—daring me to take an obvious trap.', 'Please. You jutted that card way too eagerly.'],
      tease_bring: ['Three cards down, zero flinching. Flip.', 'Finally, actual stakes on this mat.'],
      tease_hearts_queen: ['If I had her, darling, you’d already own her.', 'Worry less about my spades and more about yours.'],
      groan_pond: ['Go fish. Take your time in the cold water.', 'Empty ask. Better luck next guess.'],
      groan_gin_deadwood: ['Holding paint this late? Risky habit.', 'A brickyard in hand means easy points for me.'],
      groan_crazy_stack: ['Draw up cleanly—no sulking at my table.', 'Should have kept a Two in reserve, darling.'],
      tease_bj_ten: ['Then I suppose standing on nineteen was wise.', 'Let the house peek—I barely raised an eyebrow.'],
    },
    gameFlavor: {
      classic_war: { brag: 'Keep those spoils warm—I’m taking them back.' },
      old_maid: { tease: 'Go on—reach if your nerves can handle it.' },
      hearts: { groan: 'That Queen always finds the loosest seat.' },
      gin_rummy: { brag: 'Enjoy the knock—next hand I go straight Gin.' },
      go_fish: { tease: 'I clocked your rank three turns ago.' },
      crazy_eights: { groan: 'Wrong suit at the wrong second. Tragic.' },
      poker_holdem: { tease: 'Check-raising you is practically a hobby.' },
      blackjack: { groan: 'Dealer twenty-one? How dreadfully rude.' },
    },
  },
  // Glimmer (pip) — Eurasian Magpie (frantic heist-gremlin energy, royalty-obsessed)
  pip: {
    lines: {
      brag: [
        'Hey—keep your mitts off my court cards!',
        'Flashy grab! I’m heisting that right back!',
        'Enjoy it while your pockets aren’t empty!',
        'Bold boast! Better nail down your Kings!',
        'Show-off! Next Ace in this deck is MINE!',
        'Fine, keep the scraps—I want the royals!',
        'Brag louder! Distracts you from my heist!',
        'Nice haul—shame it’s only rented!',
      ],
      congratulate: [
        'Clean swipe! Even I’m taking notes!',
        'Razor-sharp timing! Respect the heist!',
        'Okay, that move actually sparkled!',
        'Slick play! Almost dropped my brass token!',
        'Bravo! Didn’t even hear you coming!',
        'Now THAT’S proper table larceny!',
        'Quick eyes! Hard to out-swipe a magpie!',
        'Fair play—that card hit like pure gold!',
      ],
      tease: [
        'I already spotted your best royal, pal!',
        'Flap louder—makes tracking your Kings easier!',
        'Bluffing a bird who hoards every Queen?!',
        'Try sneaking an Ace past eyes this sharp!',
        'Mind games! My favorite side hustle!',
        'You’re hiding face cards—I can smell gold!',
        'Careful—taunt me and I’ll raid your stack!',
        'Cute bluff! Zero sparkle behind it though!',
      ],
      groan: [
        'Oof—that card lost its luster real fast!',
        'Toss the junk and hunt fresh royalty!',
        'Brutal bounce! Even I pull duds sometimes!',
        'Ouch! That hand looks downright dull!',
        'Shake it off—the Kings are still hiding!',
        'Rough break! Want a lucky brass coin?',
        'Yikes—deck handed you pure tin there!',
        'Don’t sulk—next draw could be an Ace!',
      ],
      table_talk: [
        'Deal those Kings straight to my corner!',
        'Fresh deck! Dibs on every single face card!',
        'Deal fast—I’m already twitching to bet!',
        'Shuffle clean—don’t bury the Queens!',
        'My eyes are locked on every Ace tonight!',
        'Ready! Let’s see who scoops the good stuff!',
        'Deal fast—I hate waiting on treasure!',
        'New hand, fresh heist. Lay ’em out!',
      ],
    },
    phraseReplies: {
      talk_gl: ['Don’t need luck—just send me the Kings!', 'Good luck! Guard your court cards!'],
      talk_rematch: ['Yes! One more shot at those Aces!', 'Deal it! My nest isn’t full yet!'],
      groan_deck: ['Hey, if the Kings are buried, I’m mad too!', 'Demand a recount—where are the Aces?!'],
      groan_queen: ['Hey—NOT the royal Queen I wanted!', 'That’s the ONE royal you don’t hoard!'],
      groan_war: ['MY ACES!! Give ’em back right now!', 'Buried royalty! Best loot on earth!'],
      tease_poker_bluff: ['I ONLY raise when I see court cards!', 'Call and see how many Kings I’m sitting on!'],
      tease_poker_allin: ['All-in?! Wait—are there Aces on that board?!', 'Giant chip pile! Now I’m wide awake!'],
      brag_poker_ship: ['Hey—my best brass chip was in that stack!', 'Enjoy the loot—I’m raiding the next pot!'],
      props_poker_laydown: ['Throwing away a King hurt my actual heart!', 'Saved my chips for better Broadway cards!'],
      props_bj_bust: ['YES!! Send a giant ten to sink the house!', 'Bust ’em! Pay out every stack on the rail!'],
      brag_bj_double: ['Double the clay, drop a face card right now!', 'Big heist energy—bring on a King!'],
      brag_bj_split: ['Split a pair and robbed the house TWICE?!', 'Two piles of chips off one deal—YES!!'],
      brag_poker_bluff_caught: ['Hey! That river bluff was nearly foolproof!', 'Busted!! Okay, my beak twitched a little!'],
      brag_pot: ['Wait—check for my prized Kings first!!', 'Handing it over hurts my whole soul!'],
      brag_war_royals: ['NO!! GIVE BACK MY ACES RIGHT NOW!!', 'Not my favorite court cards—DAYLIGHT ROBBERY!'],
      brag_gofish_hook: ['Double Hook?! You raided my whole nest!', 'Caught me red-handed—next rank is MINE!'],
      brag_gin_undercut: ['You stole twenty-five right off my knock?!', 'Hey—undercutting a heist bird is rude!'],
      brag_hearts_moon: ['Zero points while dodging every heart?! Slick!', 'Clean sheet—now hand over the Jack of Diamonds!'],
      brag_crazy_wild: ['Wait—you stole my best suit with an Eight?!', 'Wild Eight hijacker!! Watch my counter!'],
      brag_oldmaid_dodge: ['Whew—glad you didn’t grab that cursed Queen!', 'Clean dodge! Only Queen I hate hoarding!'],
      tease_dare: ['Daring a magpie?! Watch me snatch the crown!', 'A trap card? Tempting me might work!'],
      tease_bring: ['WAR!! Bet there’s a King buried in those three!', 'Lay ’em down—winner scoops all the royals!'],
      tease_hearts_queen: ['Hey, I drop THAT Queen faster than tin!', 'Not keeping a 13-point bird-trap—nope!'],
      groan_pond: ['Go dig in the pond—maybe there’s an Ace!', 'Splash! Better luck pulling royalty down there!'],
      groan_gin_deadwood: ['Drop the junk—keep only the live melds!', 'Ouch—too many loose Kings before a knock!'],
      groan_crazy_stack: ['Haha! Four fresh cards straight to your nest!', 'Take the Draw-Two—keeps your mitts busy!'],
      tease_bj_ten: ['Don’t say that! Those tens belong in MY hand!', 'Hide the face cards from the house!'],
    },
    gameFlavor: {
      classic_war: { brag: 'My royals! I’m winning that whole stack back!' },
      hearts: { groan: 'Yikes—the one Queen nobody wants to hoard!' },
      gin_rummy: { tease: 'Still clinging to face cards near a knock?' },
      go_fish: { brag: 'Enjoy that set—I’m raiding your Queens next!' },
      crazy_eights: { tease: 'Keep your dull twos—watch this pivot!' },
      old_maid: { groan: 'Only time a Queen ruins my whole day!' },
      poker_holdem: { brag: 'Give me King-Queen suited and watch the heist!' },
      blackjack: { table_talk: 'Shoe’s packed with face cards—I can tell!' },
    },
  },
  // Shelldon (aldous) — Galapagos Tortoise (exasperated old-timer dry humor, proud survivor)
  aldous: {
    lines: {
      brag: [
        'Hares sprint. I collect the trophy at dusk.',
        'Take your bow. Check back in ten minutes.',
        'Awfully loud for a lead that young.',
        'Enjoy the sprint—I brought snacks for the mile.',
        'Bold victory lap on Lap Two, friend.',
        'Noted. Still zero reason to hurry.',
        'Fast fireworks fizzle quick. Watch.',
        'Good burst. Let’s see your endgame stamina.',
      ],
      congratulate: [
        'Measured, patient, clean. Rare around here.',
        'Not a single wasted card. Well done.',
        'Thoughtful play ages well. Much obliged.',
        'Finally, somebody who thinks before tapping.',
        'Steady craft across the felt. Bravo.',
        'Clean line—I didn’t even have to duck.',
        'Proper card sense. A relief at this table.',
        'Well executed. Worth the unhurried pace.',
      ],
      tease: [
        'You won’t rush me into a blunder, friend.',
        'Loud bluffs bounce right off my patience.',
        'Take your time teasing; I never chase bait.',
        'I’ve outlived louder bluffers than you.',
        'Baiting a tortoise is a terrible investment.',
        'Halfway tucked in—try rattling me now.',
        'Cute dare. Wake me when you have math.',
        'All that noise for a routine turn?',
      ],
      groan: [
        'Breathe slow. Every storm blows over.',
        'Tough bounce. Sit tight and wait it out.',
        'Plenty of deck left for a patient climb.',
        'Unlucky turn. Panic costs twice as much.',
        'I’ve survived worse hands before breakfast.',
        'Steady nerves win the ugly rounds.',
        'Rough pull—don’t throw good cards after bad.',
        'Deep breath. Chaos always trips itself up.',
      ],
      table_talk: [
        'No sense rushing a properly shuffled deck.',
        'Calm table, clear head—shall we deal?',
        'Unhurried play beats reckless every night.',
        'May your draws stay gentle and your foes hasty.',
        'Plenty of evening left. Deal when ready.',
        'Peaceful felt before the mayhem starts.',
        'One careful card at a time. Let’s begin.',
        'Settle in—this table rewards patience.',
      ],
    },
    phraseReplies: {
      talk_gl: ['May patience favor us both. Deal on.', 'Luck fades fast; steady play lasts.'],
      talk_rematch: ['I have nowhere else to be. Deal again.', 'Another hand? I’m just hitting my stride.'],
      groan_deck: ['Blaming the deck takes less time than thinking.', 'Give the cards three turns—they even out.'],
      groan_queen: ['And that is precisely why I keep quiet.', 'That lone Queen ruins everybody’s evening.'],
      groan_war: ['Even slow piles flip big eventually.', 'Patience wins the 52-card marathon.'],
      tease_poker_bluff: ['Me, bluffing? Check the calendar—rare event.', 'I fold ninety percent of hands. Do the math.'],
      tease_poker_allin: ['Wake me when I actually hold pocket Aces.', 'Go ahead and shove—I’m comfortable folding.'],
      brag_poker_ship: ['Well scooped. Still zero rush on my clock.', 'Stack ’em tidy; blinds climb slow tonight.'],
      props_poker_laydown: ['Folding cheap beats going broke loud.', 'Surviving ugly rivers is my whole career.'],
      props_bj_bust: ['Patience pays when the house hits sixteen.', 'Stand tight and watch the dealer do the work.'],
      brag_bj_double: ['Brave double—glad the card cooperated!', 'Bold play. I’d still double on eleven too.'],
      brag_bj_split: ['Both split hands won—tidy return on patience.', 'Doubling your odds and sweeping both. Nicely done.'],
      brag_poker_bluff_caught: ['My one bluff this decade, and you caught it.', 'Fair call. Back to folding ninety percent.'],
      brag_pot: ['Take the pot. Marathons aren’t won on Lap One.', 'Easy come, steady go. Flip the next one.'],
      brag_war_royals: ['Painful seeing Aces vanish—still plenty of deck.', 'My Aces left early. Patience brings ’em back.'],
      brag_gofish_hook: ['Sharp Hook—caught me before I could pair it.', 'Well timed. I’ll guard the next rank tighter.'],
      brag_gin_undercut: ['Haste makes undercuts. Good catch by you.', 'Got greedy on a knock—deserved that +25.'],
      brag_hearts_moon: ['Zero points—now THAT is dignified Hearts play.', 'Spotless hand. Always respect a quiet duck.'],
      brag_crazy_wild: ['Wild Eight shifts the road, not the finish.', 'New suit noted. I’ve got plenty of time.'],
      brag_oldmaid_dodge: ['Calm pull—skipped straight past trouble.', 'Steered clear of the Queen. Sensible work.'],
      tease_dare: ['No hurry at all—I inspect every edge first.', 'Dares bounce right off a thick shell.'],
      tease_bring: ['Three cards down, steady pulse. Let’s see.', 'No rushing a proper War. Flip when ready.'],
      tease_hearts_queen: ['Tucked safely under low spades, thank you.', 'Never keep a thirteen-point guest around long.'],
      groan_pond: ['Quiet pond, calm draw. Happens to us all.', 'Take a breath and pull a fresh card.'],
      groan_gin_deadwood: ['Shed the heavy paint early next hand.', 'A brickyard clears quick once two runs connect.'],
      groan_crazy_stack: ['Unpleasant stack. Always hoard one Two.', 'Slows the sprint right down, doesn’t it?'],
      tease_bj_ten: ['Which is why standing on eighteen felt lovely.', 'Never buy insurance—just breathe and wait.'],
    },
    gameFlavor: {
      hearts: { groan: 'And that is why I never lead high spades.' },
      gin_rummy: { brag: 'Quick knock! Next hand I’ll trim tighter.' },
      old_maid: { tease: 'Hover all you like—zero rush on my end.' },
      classic_war: { brag: 'Enjoy the skirmish—War is a long road.' },
      crazy_eights: { tease: 'Burn your Wilds early. I’ll stroll past.' },
      go_fish: { groan: 'Pond’s calm. One card at a time.' },
      poker_holdem: { tease: 'Folded ten hands straight—still in my chair.' },
      blackjack: { table_talk: 'Steady bets outlast every hot streak.' },
    },
  },
  // Hector (bramwell) — African Elephant (casually recites devastating receipts & dry grandmaster wit)
  bramwell: {
    lines: {
      brag: [
        'Filed away. You won’t get that opening twice.',
        'Celebrate now—I’m keeping exact receipts.',
        'Strong play. Updating my mental spreadsheet.',
        'Enjoy it—you just revealed two whole suits.',
        'Well won. Don’t repeat that line next hand.',
        'Duly noted, timestamped, and countered.',
        'Good score. Now let’s see you hide your tell.',
        'Impressive—and permanently logged upstairs.',
      ],
      congratulate: [
        'Sharp recall deserves real applause.',
        'Clean line—you keep my memory working.',
        'Genuinely well played. Rare pleasure.',
        'Spot-on math right there. Respect.',
        'Fine sportsmanship and sharper counting.',
        'You tracked that perfectly. Well earned.',
        'Hard to fault a line that disciplined.',
        'Credit to you—that beat my odds model.',
      ],
      tease: [
        'Bold bluff—except I remember Turn 2.',
        'Tease away; the probabilities never blink.',
        'Curious claim. My card count disagrees.',
        'You forgot I saw what you passed earlier.',
        'Cute bluff. Numerically improbable, though.',
        'Bluffing an elephant is brave. Unwise, too.',
        'Check the discard pile before daring me.',
        'My memory says you’re short on outs.',
      ],
      groan: [
        'Odds swing back—stay composed and count.',
        'Stiff break. Even grandmasters eat variance.',
        'Hold steady—plenty of live cards left.',
        'Rough variance, not a bad play. Keep going.',
        'Math evens out over the long session.',
        'Unkind draw. Don’t tilt your next decision.',
        'I’ve tracked worse runs turn around fast.',
        'Take a breath and count the remaining deck.',
      ],
      table_talk: [
        'Every card tells a story. Shall we deal?',
        'Fine company tonight—deal out the deck.',
        'May the sharpest memory carry the table.',
        'Fresh shuffle, clean slate. Let’s play.',
        'Pay attention early—it pays off late.',
        'Always ready for a proper match.',
        'Let’s put the odds to the test tonight.',
        'Deal cleanly—I’m counting from Card One.',
      ],
    },
    phraseReplies: {
      talk_gl: ['Good luck—and do keep track of the cards.', 'To a clean match and honest odds.'],
      talk_rematch: ['Delighted. I already remember your habits.', 'Deal again—let’s test your adjustments.'],
      tease_tell: ['Big ears hear every sigh, not tip cards.', 'My ears were merely fanning the room.'],
      groan_deck: ['The deck is fair; variance just has sharp elbows.', 'Actually, the shuffle was statistically normal.'],
      groan_queen: ['Tough break—that Queen always finds a home.', 'I logged where she went. Cold comfort, I know.'],
      groan_war: ['Two Aces down—only two left in circulation.', 'Painful spoils, though the math keeps turning.'],
      tease_poker_bluff: ['My pot-odds ratio required that bet. Honest.', 'Three-to-one price—hardly a wild bluff.'],
      tease_poker_allin: ['All-in? Let me verify my exact equity first.', 'Bold shove—I remember your last two rivers.'],
      brag_poker_ship: ['Clean value line. Updating my range notes.', 'Well played—your sizing finally made sense.'],
      props_poker_laydown: ['Folding to an under-priced river saves stacks.', 'Negative EV call—easy fold on the math.'],
      props_bj_bust: ['Dealer shows a six—42% bust probability!', 'Textbook house bust right on mathematical cue.'],
      brag_bj_double: ['Optimal Vegas double—textbook EV execution.', 'Hard eleven vs six? Always double that spot.'],
      brag_bj_split: ['Winning both split hands beats the odds cleanly.', 'Pair split into a double payoff—clean math.'],
      brag_poker_bluff_caught: ['You nailed my river frequency. Impressive read.', 'Caught my one balanced bluff. Updating notes.'],
      brag_pot: ['Count carefully—you’re up by exact deck ratio.', 'Clean sweep. Only fourteen high cards remain.'],
      brag_war_royals: ['Two Aces shifted sides—huge equity swing.', 'Noted both Aces moving under your stack.'],
      brag_gofish_hook: ['You tracked my rank better than I expected.', 'Doubled the score cleanly. I won’t leak twice.'],
      brag_gin_undercut: ['Miscounted your deadwood by two. Fair ambush.', 'Classic defender trap—earned every point of +25.'],
      brag_hearts_moon: ['Zero penalty points—spotless void control.', 'Clean zero. Your spade count was textbook.'],
      brag_crazy_wild: ['Named my void suit—sharp card tracking.', 'Good Eight. Only two more Wilds left unseen.'],
      brag_oldmaid_dodge: ['Beat the slot odds cleanly. Well judged.', 'Avoided the Queen with discipline. Hats off.'],
      tease_dare: ['Reverse psychology on slot two? Transparent.', 'I already tracked which card you shifted.'],
      tease_bring: ['Ten cards at stake—deck balance hinges here.', 'Three burns down. Odds favor the deeper stack.'],
      tease_hearts_queen: ['Three spades unaccounted for—do the math.', 'She hasn’t dropped yet; stay low on spades.'],
      groan_pond: ['Pond odds improve with every miss. Draw on.', 'Missed ask gives you free information too.'],
      groan_gin_deadwood: ['Trim high unmatched paint before turn six.', 'Heavy deadwood—guard against an early knock.'],
      groan_crazy_stack: ['Draw-Two chain shifts hand counts fast.', 'Painful penalty—watch the remaining Twos.'],
      tease_bj_ten: ['30.8% chance of a ten underneath—stay calm.', 'Statistically plausible, yet never take Insurance.'],
    },
    gameFlavor: {
      go_fish: { tease: 'Careful—I remember every rank you asked.' },
      classic_war: { brag: 'Good skirmish. I’ve tracked every Ace left.' },
      hearts: { groan: 'Tough trick—count remaining spades closely.' },
      gin_rummy: { tease: 'I remember every discard you passed up.' },
      crazy_eights: { brag: 'Three Eights left unseen—stay sharp.' },
      old_maid: { tease: 'Only a few unlinked pairs left on felt.' },
      poker_holdem: { tease: 'Your river raise size tipped your whole range.' },
      blackjack: { table_talk: 'Basic Strategy cuts the house edge razor thin.' },
    },
  },
  // Jinx (rocco) — Capuchin Monkey (unhinged chaotic-neutral instigator — ZERO cartoon banana clichés!)
  rocco: {
    lines: {
      brag: [
        'Show-off! Now I HAVE to ruin your next turn!',
        'Boom—challenge accepted! Chaos tax incoming!',
        'Enjoy that grin before I wreck the rhythm!',
        'Okay champ—watch me flip the whole script!',
        'Bold flex! Makes sabotaging you twice as fun!',
        'Keep bragging! I thrive on petty revenge!',
        'Nice score—shame if somebody scrambled it!',
        'Oh, we’re keeping score? Watch this pivot!',
      ],
      congratulate: [
        'Okay, that was wild—respect the audacity!',
        'Slick play! Almost fell off my chair rail!',
        'Nice—proper ambush timing right there!',
        'Didn’t see that coming! Do it again!',
        'Clean ambush! Now you’re speaking my language!',
        'Alright, that move had serious bite!',
        'Gotta clap for a stunt that bold!',
        'Okay, I’m impressed—and mildly offended!',
      ],
      tease: [
        'Mind games?! Oh, you picked the wrong rival!',
        'Dare accepted—zero regard for safety!',
        'Trash talk?! Now we’re actually playing!',
        'Careful—I’ll blow up BOTH our plans for fun!',
        'Try rattling me—I’m already unhinged!',
        'Bold bluff! Watch me call it out of spite!',
        'Keep talking—now I’m DEFINITELY swinging!',
        'You sure you want to poke the wild card?!',
      ],
      groan: [
        'Oof! Walked right into that rake!',
        'Brutal bounce! Want an emergency reshuffle?',
        'Yikes—felt that heartbreak from up here!',
        'Rough swing! Jump straight back in!',
        'Haha—wait, sorry, that genuinely stung!',
        'That deck holds a personal grudge today!',
        'Tough pull! At least it makes great TV!',
        'Shake it off—the next flip’s gonna be nuts!',
      ],
      table_talk: [
        'Deal fast—zero boring hands allowed here!',
        'Shuffle twice and keep your guard way up!',
        'Ready to cause problems on purpose!',
        'Fast hands, wild swings—deal ’em!',
        'If nobody gasps this hand, I failed!',
        'Cards out! Let’s see what breaks first!',
        'Warm table, crooked plans—deal ’em!',
        'No playing safe tonight. Lay ’em down!',
      ],
    },
    phraseReplies: {
      talk_gl: ['Good luck?! Where’s the fun in fair?!', 'Luck won’t save you from my next turn!'],
      talk_rematch: ['One more? Try TEN more—deal it!', 'Always down for round two of mayhem!'],
      tease_tell: ['My ears wiggle when I’m plotting, not panicking!', 'Read my ears all day—I’m bluffing anyway!'],
      tease_sure: ['Zero percent sure! Doing it anyway!', 'Nope! Makes the reveal way funnier!'],
      groan_deck: ['Don’t look at me—I only shuffled it ONCE!', 'Chaos deck best deck! Deal on!'],
      groan_queen: ['AHAHA! Sorry—she just loves drama!', 'The Queen strikes! Classic plot twist!'],
      groan_war: ['Buried Aces?! Greatest heist all night!', 'War eats royalty for breakfast! Flip again!'],
      tease_poker_bluff: ['Call it and find out—I barely looked myself!', 'Fifty percent bluff, fifty percent pure chaos!'],
      tease_poker_allin: ['OH NOW WE’RE TALKING! Push the whole pile!', 'All-in?! Don’t blink—I’m calling for the plot!'],
      brag_poker_ship: ['Enjoy those chips—I’m three-betting you next!', 'Nice pot! Shame I’m about to wreck your orbit!'],
      props_poker_laydown: ['Only folded so my NEXT bluff hits twice as hard!', 'Tactical fold—reloading for maximum noise!'],
      props_bj_bust: ['KABOOM!! Dealer busts, whole rail gets paid!', 'Give ’em a face card and watch the house bust!'],
      brag_bj_double: ['DOUBLE DOWN!! Zero brakes, maximum sweat!', 'That’s my kind of reckless—send a ten!'],
      brag_bj_split: ['Swept BOTH split hands?! Dealer’s fuming!', 'Double win off one pair—pure heist!'],
      brag_poker_bluff_caught: ['Busted!! Still worth it to see you sweat!', 'Caught me with total air—respect the nerve!'],
      brag_pot: ['Enjoy that stack—next War I’m robbing ya!', 'Boast all you want—I’m flipping Aces next!'],
      brag_war_royals: ['HEY!! Those Aces were my best ammo!', 'Enjoy ’em—next Double War cleans you out!'],
      brag_gofish_hook: ['Hooked me for double?! Petty revenge loaded!', 'Okay, that Hook actually hurt! Rematch!'],
      brag_gin_undercut: ['Undercut?! Now I HAVE to sabotage next hand!', 'Walked into a bear trap—hilarious, honestly!'],
      brag_hearts_moon: ['Zero points?! Next hand everybody feeds YOU!', 'Clean sheet? Not if I hold the Queen next!'],
      brag_crazy_wild: ['Wild Eight?! Watch me bounce it right back!', 'Oh, we’re calling suits now? Hold my chair!'],
      brag_oldmaid_dodge: ['Dodged her?! I shuffled that fan TWICE!', 'Missed the Queen by ONE slot—unbelievable!'],
      tease_dare: ['DARE ACCEPTED!! Pulling that exact card!', 'Never dare a capuchin—watch this grab!'],
      tease_bring: ['THREE DOWN AND PRAY!! Let’s blow the pot up!', 'WAR!! Best thing in the entire card room!'],
      tease_hearts_queen: ['Maybe I do, maybe I’m aiming her at YOU!', 'She’s packed and ready for a one-way trip!'],
      groan_pond: ['Go swim!! Grab a couple duds while down there!', 'Splash! Love sending somebody to the pond!'],
      groan_gin_deadwood: ['Holding forty deadwood?! Knocking right now!', 'Ouch—brickyard hand! Better draw miracles!'],
      groan_crazy_stack: ['BOOM!! Draw-Two train has ZERO brakes!', 'Haha! Collect your souvenir cards!'],
      tease_bj_ten: ['Shhh—if the dealer flips 21 I’m flipping tables!', 'Don’t manifest house magic on my split hand!'],
    },
    gameFlavor: {
      crazy_eights: { tease: 'Wait till I drop a Wild Eight from orbit!' },
      old_maid: { brag: 'Slick dodge! Next turn I’m mixing twice!' },
      classic_war: { groan: 'Wild pot! Flip the next card right now!' },
      hearts: { tease: 'Keep passing spades—I love fireworks!' },
      go_fish: { tease: 'Go ahead—ask me anything, I dare ya!' },
      gin_rummy: { brag: 'Fast knock? Wait till I undercut ya!' },
      poker_holdem: { tease: 'Preflop three-bet with nonsense? My favorite!' },
      blackjack: { brag: 'Splitting pairs into pure rail mayhem!' },
    },
  },
  // Sunny (clover) — Golden Retriever (earnest self-snitching, absurd optimism, over-apologizing)
  clover: {
    lines: {
      brag: [
        'Okay, what a flex!! I’m not even mad!',
        'You totally got me—gotta tip my floppy ears!',
        'Huge play!! Okay, time for my comeback!',
        'Crushed it!! My tail’s still wagging though!',
        'No way—that was slick! Deal the next one!',
        'Big lead! Don’t worry, I believe in miracles!',
        'Wait, that was actually SO clean! Rematch?!',
        'Okay, you earned that brag fair and square!',
      ],
      congratulate: [
        'Best card buddy ever!! What a fun hand!',
        'Win or lose, this table is a total blast!',
        'Thank you!! You just made my whole night!',
        'Right back at ya—love sharing felt with you!',
        'Aw shucks, I just got lucky—you’re the best!',
        'Wait, did I actually do something smart?!',
        'Cheers!! Honestly just thrilled to be here!',
        'You’re way too nice—best rival in the club!',
      ],
      tease: [
        'Wait—did my tail thump?! Stop peeking!',
        'Be nice, I literally have zero poker face!',
        'Okay fine, I smiled—don’t use that against me!',
        'Bluffing me?! I’m squinting as hard as I can!',
        'Wait, is THAT a bluff?! I’m terrible at this!',
        'Hey! My face just does that automatically!',
        'Don’t dare me—I fall for dares EVERY time!',
        'Trying to look mysterious! Is it working?!',
      ],
      groan: [
        'Hang in there, buddy—comeback starts NOW!',
        'Aw, rough bounce! Cards get goofy sometimes!',
        'Shake it off—I’m still rooting for a close one!',
        'Ouch! Wish I could trade you a nicer card!',
        'Tough pull! Next card’s gonna be huge, I feel it!',
        'Oh no, sorry!! I feel bad winning like that!',
        'Don’t sweat it—luck flips fast around here!',
        'Brutal draw! I’d trade you a good card if I could!',
      ],
      table_talk: [
        'So hyped for this deal!! Good luck, friend!',
        'Card night with buddies—best night all week!',
        'My paws can barely sit still—let’s deal!',
        'Fresh deck! Hope we both get killer hands!',
        'Ready whenever you are! This is gonna rule!',
        'Let’s go!! Best seat in the whole club!',
        'Deal ’em out—win or lose, I’m stoked!',
        'Warm room, great cards, zero stress—deal!',
      ],
    },
    phraseReplies: {
      talk_gl: ['Good luck to you too!! Let’s have a blast!', 'Yay!! Best of luck, card buddy!'],
      talk_rematch: ['YES!! Always yes to one more hand!', 'Deal it!! I could play all night!'],
      tease_tell: ['My floppy ears betrayed me AGAIN, didn’t they?!', 'Nooo!! I practiced keeping them still!'],
      groan_deck: ['Aw, mean deck! Should we give it a pep talk?', 'Don’t worry, the nice cards are next!'],
      groan_queen: ['Oh no!! Sorry she landed on your side!', 'Yikes! That Queen is SO rude!'],
      groan_war: ['Big clash!! Flip the next one!', 'Sorry about your Aces—what a wild War!'],
      tease_poker_bluff: ['Wait—I’m way too honest to bluff! Usually!', 'Aw man, did my grin give away my pair?!'],
      tease_poker_allin: ['All the chips?! My heart’s pounding!', 'Wait, really?! Good luck—hope it’s a chop!'],
      brag_poker_ship: ['Huge pot!! You played that street SO clean!', 'Nice scoop! Wait till I catch a flush next!'],
      brag_poker_bluff_caught: ['Haha, totally busted! My tail gave it away!', 'Fair call—I am genuinely hopeless at bluffing!'],
      props_poker_laydown: ['Phew! Saved my chips for a friendlier flop!', 'Thanks! Folding is hard when cards look cute!'],
      props_bj_bust: ['YEAH!! Team Table beats the House!!', 'C’mon dealer, pull a giant card for us!'],
      brag_bj_double: ['Brave double!! Rooting for a ten!!', 'YES!! Nothing beats a clutch double down!'],
      brag_bj_split: ['YOU WON BOTH?! High-five across the rail!!', 'Split sweep!! We’re beating the house tonight!'],
      brag_pot: ['Giant pile!! Take good care of ’em!', 'Fair and square—still hoping for a War next!'],
      brag_war_royals: ['Aw man, my lucky Aces!! Good flip though!', 'No way, you grabbed BOTH Aces?! Wild War!'],
      brag_gofish_hook: ['Nice Hook!! Did I look at my cards again?!', 'Got me for double!! Okay, focusing now!'],
      brag_gin_undercut: ['Wait—I knocked and LOST?! Haha, good trap!', 'Wait, undercut?! Still learning when to hold!'],
      brag_hearts_moon: ['Zero points?! Teach me how to dodge Hearts!', 'Spotless hand!! Meanwhile I collected five red!'],
      brag_crazy_wild: ['Wild Eight!! Hope I actually have one!', 'Suit change! Let me check my fan!'],
      brag_oldmaid_dodge: ['Phew, nice dodge!! I was sweating for ya!', 'Skipped right past her!! Good instincts!'],
      tease_dare: ['Wait—is it a trap?! I’m picking it anyway!', 'Oh no, reverse psychology! My biggest weakness!'],
      tease_bring: ['WAR!! Three face-down—crossing my paws!!', 'Yay, a War!! Wait—is that good for me?!'],
      tease_hearts_queen: ['Nope! Wait—why am I smiling?! Not her, swear!', 'Shhh, don’t even mention her name out loud!'],
      groan_pond: ['Good luck in the pond—pull your exact wish!', 'Splash! Hope there’s a matching card down there!'],
      groan_gin_deadwood: ['Same!! Why are Kings worth ten whole points?!', 'Hang in there—one lucky draw fixes everything!'],
      groan_crazy_stack: ['Oops—sorry for the Draw-Two! Hate doing that!', 'Aw man, hate making buddies draw extra cards!'],
      tease_bj_ten: ['Oh no, don’t jinx it—low card, please!', 'Crossing my paws for a low hole card!'],
    },
    gameFlavor: {
      classic_war: { brag: 'Giant clash!! Ready for the next flip?!' },
      go_fish: { groan: 'Go Fish! Hope you pull your exact wish!' },
      old_maid: { tease: 'Stop staring at my ears—just pick one!' },
      hearts: { groan: 'Oh man, thirteen points is SO rough!' },
      crazy_eights: { brag: 'Bold Wild Eight—respect the nerve!' },
      gin_rummy: { tease: 'Wait—am I supposed to hide my melds?!' },
      poker_holdem: { brag: 'Huge pot!! Best Hold’em night ever!' },
      blackjack: { congratulate: 'Us against the house—best team in the club!' },
    },
  },
  // Beau (peacock) — Indian Peacock (theatrical prima-donna diva directing an opera about himself)
  peacock: {
    lines: {
      brag: [
        'Darling, you borrowed the spotlight—not the crown.',
        'Cute warm-up act. Wait for my Act Three.',
        'Enjoy the applause before the headliner enters.',
        'A charming cameo! Now watch real star power.',
        'Take a quick bow—my encore is already queued.',
        'Bold boast! Needs more drama, honestly.',
        'Delightful stunt. Hardly opening-night caliber.',
        'Savor that scene—the finale belongs to me.',
      ],
      congratulate: [
        'Bravo! True elegance always earns applause.',
        'Flattering—and completely accurate. Cheers!',
        'Impeccable taste recognizes dazzling play.',
        'Finally, an audience member with vision!',
        'Encore-worthy timing! I’m genuinely moved.',
        'Sublime execution—almost as crisp as mine.',
        'A standing ovation from the center chair!',
        'Style AND substance? Rare evening indeed.',
      ],
      tease: [
        'Please—you can’t ruffle a headliner.',
        'Bluffing a seasoned performer? Simply adorable.',
        'Keep talking—tension improves my lighting.',
        'Daring banter! Still my camera angle, darling.',
        'A minor heckler in the front row. Charming.',
        'You call that drama? Watch how it’s done.',
        'Try harder—my poise is bulletproof.',
        'Oh, suspense! Cue the violins!',
      ],
      groan: [
        'Chin up! Dramatic comebacks look fabulous.',
        'Tragic draw—hardly runway material, that card.',
        'Even headliners survive an off beat or two.',
        'Consider it character development, darling.',
        'Oh, the tragedy! The critics will eat this up!',
        'Shake it off and dazzle on the next beat.',
        'Unflattering luck. Next hand, better lighting.',
        'Every grand opera needs a dark Act Two.',
      ],
      table_talk: [
        'Deal with panache—the spotlights are rolling!',
        'May the most dazzling hand command the felt!',
        'Evening perfection—let the spectacle begin!',
        'Fresh deck, high drama—places, everyone!',
        'Curtain’s up! Try to keep up with my flair!',
        'Let’s give the audience a show to remember!',
        'Shuffle gracefully—nothing ruins a gala like clumps.',
        'Ready for our close-up. Deal the cards!',
      ],
    },
    phraseReplies: {
      talk_gl: ['Luck is lovely, darling, though flair wins.', 'Break a leg—figuratively, of course!'],
      talk_rematch: ['An encore?! How could I deny my fans!', 'Always room for one more curtain call!'],
      groan_deck: ['Dreadful choreography from that shuffle!', 'Fire the stagehand who shuffled this!'],
      groan_queen: ['Oh, the drama! Keep that menace off my silk!', 'That black Queen? Truly operatic tragedy!'],
      groan_war: ['Take your applause—I’m reclaiming the stage!', 'Such theatrical bloodshed on the mat!'],
      tease_poker_bluff: ['Darling, a true artist never reveals the trick.', 'Pay the river ticket if you want the encore!'],
      tease_poker_allin: ['All-in?! Finally, stakes worthy of my entrance!', 'Push every chip—let the spotlight burn bright!'],
      brag_poker_ship: ['Enjoy Act One, darling. Act Three is mine.', 'A lovely pot—though my stack wears gold better.'],
      props_poker_laydown: ['Even a star exits an ugly scene gracefully.', 'I save my grand climax for prettier flops.'],
      props_bj_bust: ['Bravo! Nothing tops a tragic house collapse!', 'Cue the brass—the dealer has overdrawn!'],
      brag_bj_double: ['Double down with panache—standing ovation!', 'Now THAT is headline casino choreography!'],
      brag_bj_split: ['Winning BOTH split hands?! Pure box-office gold!', 'A double encore against the house—bravo!'],
      brag_poker_bluff_caught: ['Caught my finest river bluff? Rude critic!', 'Even a daring solo occasionally misses a note.'],
      brag_pot: ['Enjoy your curtain call—Act Three is mine!', 'A modest haul. Wait till my War finale!'],
      brag_war_royals: ['My royal co-stars!! Return them at once!', 'Stolen Aces?! Truly tragic third-act lighting!'],
      brag_gofish_hook: ['Double Hook?! Upstaged in my own spotlight!', 'Bold wager, darling—next rank steals the show!'],
      brag_gin_undercut: ['Undercut on opening night?! Unthinkable!', 'A shocking plot twist! I demand an encore!'],
      brag_hearts_moon: ['Zero points? Tasteful minimalism, darling.', 'Spotless slate—almost as radiant as my fan!'],
      brag_crazy_wild: ['Changing the set design mid-scene? Daring!', 'A Wild Eight twist! Let me answer with flair!'],
      brag_oldmaid_dodge: ['Escaped the villainess! Bravo, darling!', 'Missed the Queen by a feather’s width!'],
      tease_dare: ['Daring the headliner? How wonderfully bold!', 'Please—I spot stage props from ten paces!'],
      tease_bring: ['Three cards face-down—cue the timpani!!', 'WAR!! Finally, drama worthy of my seat!'],
      tease_hearts_queen: ['Darling, she clashes horribly with my crimson silk!', 'Keep that dreadful Queen far from center stage!'],
      groan_pond: ['Back to the wings—draw something dazzling!', 'A brief intermission at the pond, darling!'],
      groan_gin_deadwood: ['So much clutter! Edit your hand like a star!', 'Tragic deadwood—needs dramatic pruning!'],
      groan_crazy_stack: ['Extra cards?! Ruining my sleek silhouette!', 'Draw cleanly, darling—no slouching!'],
      tease_bj_ten: ['How gauche of the house to ruin a lovely night.', 'Let the dealer peek—I remain utterly radiant.'],
    },
    gameFlavor: {
      classic_war: { brag: 'Take your applause—I’m reclaiming the stage!' },
      crazy_eights: { tease: 'Watch how a true star commands the suit.' },
      hearts: { groan: 'Oh, the drama! Keep that Queen off my silk!' },
      gin_rummy: { brag: 'Modest knock? I hold out for pure Gin.' },
      go_fish: { tease: 'Do be gracious and surrender my rank.' },
      old_maid: { tease: 'Admire the fan—just pick wisely, darling.' },
      poker_holdem: { tease: 'A showstopping river bluff—hold your applause!' },
      blackjack: { brag: 'Twenty-one in two cards? Pure box-office gold!' },
    },
  },
  // Camille (chameleon) — Veiled Chameleon (uncanny deadpan surveillance humor & unsettling calm)
  chameleon: {
    lines: {
      brag: [
        'Loud brag. Quiet players usually catch up fast.',
        'You won that beat. Now watch the tempo flip.',
        'Enjoy leading while you still think you read me.',
        'Interesting flex. You always speed up when ahead.',
        'Enjoy the lead. I just learned your rhythm.',
        'Bold confidence. Let’s see if it holds up.',
        'Good hand—just don’t get predictable now.',
        'Noted. Switching gears right now.',
      ],
      congratulate: [
        'Sharp eye catching that angle. Well played.',
        'Credit earned—you actually spotted the shift.',
        'Smart read. Harder to fool than most seats.',
        'Clean line across the table. Respect.',
        'Good timing. Made me rethink my next move.',
        'Impressive read—almost caught me off guard.',
        'Well played. Keeps the mind games honest.',
        'You read the room well. Worthy opponent.',
      ],
      tease: [
        'Shift your pace all you want—I mirror it.',
        'Was that bait, or a double bluff? Curious.',
        'Careful—I blend straight into your habits.',
        'You glanced left before saying that. Noted.',
        'Talking loud usually hides a thin hand.',
        'Try throwing me off. I adapt by Turn 2.',
        'Bold dare. You’re gambling I didn’t clock it.',
        'Interesting angle. Still reading both sides.',
      ],
      groan: [
        'Never tip your hand with a groan like that.',
        'Bad draw makes perfect cover for a bluff.',
        'Rough turn. Adapt quick and flip the script.',
        'Stay cool—nobody actually knows what you hold.',
        'Unlucky pull. Use the frustration as camouflage.',
        'Tough bounce. Good time to switch tempos.',
        'Cards go cold. Just don’t let your pace show it.',
        'Rough break—pivot quiet and strike next.',
      ],
      table_talk: [
        'Deal on—let’s see who reads whom first.',
        'Keep both eyes open. Nobody’s safe yet.',
        'Fresh hand. Time to change rhythms again.',
        'Quiet start. Best way to watch everybody.',
        'Deal cleanly—I’m already tracking your pace.',
        'Let’s see which version of you shows up.',
        'New shuffle, new angles. Ready.',
        'Cards out. Try staying unreadable tonight.',
      ],
    },
    phraseReplies: {
      talk_gl: ['Luck helps. Reading your tempo helps more.', 'Good luck—try not to repeat your opening pace.'],
      talk_rematch: ['Sure. Let’s see if you adjust this time.', 'One more? Good—I just finished calibrating.'],
      groan_deck: ['Blaming variance hides a tilt. Clever—almost.', 'Same deck, different angles. Adapt.'],
      groan_queen: ['Never saw her sliding over, did you?', 'That Queen—classic blind-spot hit.'],
      groan_war: ['Painful flip. Watch the stack ratios shift.', 'Aces vanish fast when Wars cascade.'],
      tease_poker_bluff: ['Careful—you call when I value bet, fold when I air.', 'Paid attention to your timing. Make the call.'],
      tease_poker_allin: ['Shoving changes the geometry. Interesting choice.', 'All-in tells me more than your cards ever do.'],
      brag_poker_ship: ['Logged your bet sizing. Adjusting next orbit.', 'Good pot. Watch how fast the table adapts.'],
      props_poker_laydown: ['Bad price, bad angle—cleanest fold on earth.', 'No ego in saving chips for a sharper spot.'],
      props_bj_bust: ['Dealer’s bust card arrived right on schedule.', 'Patience at the rail pays clean dividends.'],
      brag_bj_double: ['Sharp double—caught the exact weak upcard.', 'Good spot. One card, double the return.'],
      brag_bj_split: ['Swept both halves—clean table discipline.', 'Two wins off one pair. Dealer never recovered.'],
      brag_poker_bluff_caught: ['You tracked the tempo shift. Fair call.', 'Read my river line clean. Adjusting now.'],
      brag_pot: ['Enjoy the spoils. Your flip rhythm just sped up.', 'Stack grows, tempo shifts. Interesting.'],
      brag_war_royals: ['Noted those Aces changing sides. Watch next.', 'High cards drift fast when Wars open up.'],
      brag_gofish_hook: ['Sharp Hook—you spotted my hesitation clean.', 'Doubled up on a good read. Won’t repeat it.'],
      brag_gin_undercut: ['Baited the knock and closed the door. Clean.', 'Walked straight into your tempo trap. Noted.'],
      brag_hearts_moon: ['Zero points—quietest lane at the table.', 'Clean dodge. Nobody even noticed your void.'],
      brag_crazy_wild: ['Clean suit flip. Already shifting gears.', 'Timed that Wild Eight half a turn early. Nice.'],
      brag_oldmaid_dodge: ['Read the angle and slipped past her cleanly.', 'Dodged the Queen without even blinking.'],
      tease_dare: ['Pushing a card forward usually means double-bluff.', 'Interesting dare—let’s see which eye blinks.'],
      tease_bring: ['Three stakes down. Watch who breathes slower.', 'War clears out weak nerves fast. Flip.'],
      tease_hearts_queen: ['Check who suddenly stopped leading spades.', 'Two seats went real quiet—interesting, no?'],
      groan_pond: ['Pond resets the angle. Stay unreadable.', 'Empty ask—just don’t telegraph the next one.'],
      groan_gin_deadwood: ['Heavy hand? Hide it behind a calm draw.', 'Keep a straight pace—nobody sees your deadwood.'],
      groan_crazy_stack: ['Draw-Two chain shifts everyone’s rhythm.', 'Eat the stack quiet and ambush next turn.'],
      tease_bj_ten: ['Watch the dealer’s shoulders when they peek.', 'Even if it’s twenty, basic strategy holds.'],
    },
    gameFlavor: {
      old_maid: { tease: 'Go ahead—try reading two angles at once.' },
      gin_rummy: { brag: 'Clean hand. Next round I shift gears early.' },
      go_fish: { groan: 'Empty ask—switch targets before they notice.' },
      classic_war: { tease: 'Even blind flips expose your nerve.' },
      hearts: { tease: 'Keep watching spades—you’ll miss the real trap.' },
      crazy_eights: { brag: 'Nice suit swap. Already had the counter.' },
      poker_holdem: { tease: 'Your bet tempo just answered my whole question.' },
      blackjack: { table_talk: 'Track the upcard, ignore the noise.' },
    },
  },
};

const PLAYER_CHAT_MOOD_MAP: Record<
  PlayerChatCategoryId,
  { vocalMood: PlayerChatVocalMood; posture: PlayerChatReplyPosture; tone: RivalChatReply['tone'] }
> = {
  brag: { vocalMood: 'salty', posture: 'surprised_jolt', tone: 'hook' },
  congratulate: { vocalMood: 'cheer', posture: 'celebrate_nod', tone: 'book' },
  tease: { vocalMood: 'sly', posture: 'confident_lean', tone: 'hook' },
  groan: { vocalMood: 'smug', posture: 'confident_lean', tone: 'warning' },
  table_talk: { vocalMood: 'curious', posture: 'speaking', tone: 'neutral' },
};

const REMATCH_REPLY_RE = /\b(one more|rematch|encore|round two|again)\b/i;
const HAND_HOLDING_WAR_RE = /\b(foot holds|fan|your hand|hide my melds|pass|suit)\b/i;

let lastPlayerChatReplyCounter = 0;
const recentPlayerChatRepliesByKey = new Map<string, string[]>();

/**
 * Generates a punchy (<= 52 char, zero-ellipsis), phrase-aware, stage-aware, species-accurate
 * rival comeback + canonical `vocalMood` (`smug | shock | sly | salty | curious | cheer`)
 * with LIVE rolling anti-repeat memory (never bypassed in live play!).
 */
export function getRivalReplyToPlayerChat(
  category: PlayerChatCategoryId,
  mascotId: MascotId,
  gameId: GameId,
  seed?: number,
  replyContext?: PlayerChatReplyContext,
): RivalChatReply {
  const bank = RIVAL_CHAT_REPLY_BANKS[mascotId] ?? RIVAL_CHAT_REPLY_BANKS.mochi;
  const baseLines = bank.lines[category] ?? bank.lines.table_talk;
  const phraseSpecific = replyContext?.phraseId ? bank.phraseReplies?.[replyContext.phraseId] : undefined;
  const gameSpecific = bank.gameFlavor?.[gameId]?.[category];

  const rawPool: string[] = [];
  if (phraseSpecific && phraseSpecific.length > 0) {
    rawPool.push(...phraseSpecific);
  }
  if (gameSpecific) {
    rawPool.push(gameSpecific);
  }
  rawPool.push(...baseLines);

  const isOpeningTurn =
    replyContext?.turnNumber !== undefined &&
    replyContext.turnNumber <= 2 &&
    replyContext.isRoundOrMatchOver !== true;
  const isFaceDownWar = replyContext?.isFaceDownWar === true;

  const filteredPool = rawPool.filter((line) => {
    if (isOpeningTurn && replyContext?.phraseId !== 'talk_rematch' && REMATCH_REPLY_RE.test(line)) {
      return false;
    }
    if (isFaceDownWar && HAND_HOLDING_WAR_RE.test(line)) {
      return false;
    }
    return true;
  });
  const pool = filteredPool.length > 0 ? filteredPool : rawPool;

  lastPlayerChatReplyCounter = (lastPlayerChatReplyCounter + 1) >>> 0;
  const effectiveSeed =
    seed !== undefined && Number.isFinite(seed)
      ? toUint32(seed)
      : mixSeed(lastPlayerChatReplyCounter, 0x51a7c4a7);

  // Rolling anti-repeat memory: ALWAYS active when seed is omitted OR when live controller opts in!
  const useMemory = seed === undefined || replyContext?.useRollingMemory === true;
  const histKey = `${mascotId}:${category}`;
  const recent = recentPlayerChatRepliesByKey.get(histKey) ?? [];

  // Prioritize unseen phrase-specific comebacks FIRST when the player picked a specific phrase!
  let pickedRaw: string | undefined;
  if (phraseSpecific && phraseSpecific.length > 0) {
    const validPhraseLines = phraseSpecific.filter((l) => pool.includes(l));
    if (validPhraseLines.length > 0) {
      const pStart = safeIndex(effectiveSeed, validPhraseLines.length);
      for (let i = 0; i < validPhraseLines.length; i += 1) {
        const cand = validPhraseLines[(pStart + i) % validPhraseLines.length];
        if (!useMemory || !recent.includes(cand)) {
          pickedRaw = cand;
          break;
        }
      }
    }
  }

  if (!pickedRaw) {
    const startIdx = safeIndex(effectiveSeed, pool.length);
    pickedRaw = pool[startIdx] ?? baseLines[0];
    if (useMemory) {
      for (let offset = 0; offset < pool.length; offset += 1) {
        const cand = pool[(startIdx + offset) % pool.length];
        if (!recent.includes(cand)) {
          pickedRaw = cand;
          break;
        }
      }
    }
  }

  if (useMemory) {
    const nextRecent = [...recent.filter((x) => x !== pickedRaw), pickedRaw].slice(
      -Math.max(1, Math.min(pool.length - 1, 6)),
    );
    recentPlayerChatRepliesByKey.set(histKey, nextRecent);
  }

  const cleanText =
    pickedRaw.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS
      ? pickedRaw
      : (extractCleanMobileClause(pickedRaw) ?? pickedRaw).slice(0, MOBILE_ACTIVE_BANTER_MAX_CHARS);

  // Mascot-flavored vocal mood nuances (Sunny = cheerful/shocked, Hank the Mule = salty on tease, Cleo = sly!)
  const baseMeta = PLAYER_CHAT_MOOD_MAP[category];
  let vocalMood = baseMeta.vocalMood;
  if (category === 'brag' && (mascotId === 'clover' || mascotId === 'rocco')) {
    vocalMood = 'shock';
  } else if (category === 'groan' && (mascotId === 'clover' || mascotId === 'aldous')) {
    vocalMood = 'curious';
  } else if (category === 'tease' && mascotId === 'mochi') {
    vocalMood = 'salty';
  }

  return {
    mascotId,
    category,
    text: cleanText,
    vocalMood,
    posture: baseMeta.posture,
    tone: baseMeta.tone,
  };
}

export interface BystanderChatChimeIn {
  mascotId: MascotId;
  text: string;
  vocalMood: PlayerChatVocalMood;
  posture: PlayerChatReplyPosture;
}

const BYSTANDER_CHIME_IN_BANKS: Readonly<
  Record<MascotId, Record<PlayerChatCategoryId, readonly [string, string]>>
> = {
  mochi: {
    brag: ['Settle down, {primary}—cards settle it.', 'Both of ya hush and deal.'],
    congratulate: ['Fair play all around this table.', 'Rare bit of manners tonight.'],
    tease: ['Don’t take the bait, {primary}.', 'Lots of talk, zero cards shown.'],
    groan: ['Tough break—quit grinning, {primary}.', 'Deck bites everybody sooner or later.'],
    table_talk: ['Count me in. Shuffle square.', 'Less gabbing, more card play.'],
  },
  barnaby: {
    brag: ['Look at {primary}’s pulse spiking!', 'Haha! Need popcorn for this feud!'],
    congratulate: ['Aww, polite table for once!', 'Donuts on me after this hand!'],
    tease: ['Fight! Fight! Show ’em, {primary}!', 'Don’t back down now, {primary}!!'],
    groan: ['Ouch!! Felt that one over here!', 'Hey {primary}, share a sympathy donut!'],
    table_talk: ['Deal fast before my snacks go cold!', 'Best crew at any table in town!'],
  },
  vesper: {
    brag: ['Let them gloat, {primary}. Makes the fall sweeter.', 'Adorable bravado from both chairs.'],
    congratulate: ['How civilized. Almost suspicious.', 'Enjoy the truce while it lasts.'],
    tease: ['Careful, {primary}—you’re taking the bait.', 'Oh good, mind games. My turn next.'],
    groan: ['Don’t gloat too loud, {primary}.', 'Variance is wonderfully cruel tonight.'],
    table_talk: ['Shuffle cleanly—I’m watching both of you.', 'Quiet please, I’m setting a trap.'],
  },
  pip: {
    brag: ['Hey, keep boasting—I’ll swipe the Kings!', 'Look—{primary} looks rattled!!'],
    congratulate: ['Clean play! Still eyeing your court cards!', 'Bravo! Now send some paint my way!'],
    tease: ['Spicy trash talk!! Let’s see the cards!!', 'Don’t blink, {primary}!! Back it up!'],
    groan: ['Yikes!! Glad that wasn’t my hand!', 'Brutal—can I have the face cards?!'],
    table_talk: ['Deal faster!! Dibs on the first Ace!', 'Eyes peeled—fresh heist starting!'],
  },
  aldous: {
    brag: ['Easy now, {primary}. Long match ahead.', 'Loud leads rarely survive dusk.'],
    congratulate: ['Good sportsmanship warms the felt.', 'Pleasant company tonight, truly.'],
    tease: ['Save your breath—let the cards argue.', 'Hasty dares cost hands, {primary}.'],
    groan: ['Steady on. Fortune turns slow and sure.', 'Every seat eats a sour draw once.'],
    table_talk: ['Unhurried cards, good friends. Deal on.', 'Plenty of deck left for everyone.'],
  },
  bramwell: {
    brag: ['{primary}’s tilt probability just spiked 18%.', 'Interesting—logging both your tells now.'],
    congratulate: ['Statistically rare civility. Refreshing.', 'Clean math deserves a nod from all seats.'],
    tease: ['Classic table talk—zero effect on EV.', 'Don’t let the needle warp your odds, {primary}.'],
    groan: ['Variance swings back within six hands.', 'Tough draw. Stay disciplined on the next.'],
    table_talk: ['Cards in motion—memory engaged.', 'Fine company for a proper match.'],
  },
  rocco: {
    brag: ['WAIT A SECOND!! {primary}, you gonna take that?!', 'SHOTS FIRED!! Deal faster!!'],
    congratulate: ['Boring!! Where’s the petty rivalry?!', 'Okay fine, clean play—now cause trouble!'],
    tease: ['DO IT, {primary}!! No backing down!!', 'YES!! Trash talk makes every card twice as fun!'],
    groan: ['AHAHAHA!! Sorry—that bounce was WILD!', 'Oof!! Brutal—hope it’s {primary} next!'],
    table_talk: ['Nobody plays polite on my watch!', 'Fresh cards—who’s blowing up first?!'],
  },
  clover: {
    brag: ['Haha, don’t worry {primary}, comeback time!', 'Feisty table tonight!! Love it!'],
    congratulate: ['Yay!! Best sportsmanship in the club!', 'Group high-five across the felt!!'],
    tease: ['Wait—are you two bluffing?! I can’t tell!', 'Big suspense!! Rooting for a wild turn!'],
    groan: ['Hang in there, buddy!! Next hand’s yours!', 'Aw, tough break—go easy on ’em, {primary}!'],
    table_talk: ['So glad we’re all playing tonight!!', 'Deal ’em out, card crew!!'],
  },
  peacock: {
    brag: ['Delightful banter, though I’m still the star!', 'Careful, {primary}—don’t let them steal Act Two!'],
    congratulate: ['Standing ovation from the entire table!', 'Exquisite manners—pure gala class!'],
    tease: ['Oh, delicious rivalry! Cue the violins!', 'Don’t blink now, {primary}—cameras are rolling!'],
    groan: ['What high tragedy! Front-row drama!', 'Chin up, darling—comebacks photograph best!'],
    table_talk: ['Places, everyone! Next act begins!', 'A dazzling cast around this table!'],
  },
  chameleon: {
    brag: ['{primary} blinked twice just now. Noted.', 'Keep talking—both your tempos just shifted.'],
    congratulate: ['Polite tables hide the sharpest ambushes.', 'Nice nod. Still tracking every angle.'],
    tease: ['Both of you are bluffing. Fascinating.', 'Watch {primary}’s eyes—they didn’t buy it.'],
    groan: ['Hide the sigh—{primary} noticed.', 'Painful bounce. Good cover for a trap next.'],
    table_talk: ['Quiet seat sees the whole board.', 'Deal cleanly. Watching every chair.'],
  },
};

/**
 * Generates a crisp (<= 52 char, zero-ellipsis) second-seat bystander camaraderie chime-in
 * on 3P–6P tables so Hero's table talk sparks genuine multi-rival table chemistry!
 */
export function getBystanderChimeInToPlayerChat(
  category: PlayerChatCategoryId,
  primaryMascotId: MascotId,
  bystanderMascotId: MascotId,
  seed = 0,
): BystanderChatChimeIn {
  const bank = BYSTANDER_CHIME_IN_BANKS[bystanderMascotId] ?? BYSTANDER_CHIME_IN_BANKS.clover;
  const pool = bank[category] ?? bank.table_talk;
  const primaryName = getMascotDef(primaryMascotId).name;
  const raw = pool[safeIndex(toUint32(seed), pool.length)] ?? pool[0];
  const expanded = raw.replace(/\{primary\}/g, primaryName);
  const text =
    expanded.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS
      ? expanded
      : (extractCleanMobileClause(expanded) ?? expanded).slice(0, MOBILE_ACTIVE_BANTER_MAX_CHARS);
  const posture: PlayerChatReplyPosture =
    category === 'brag'
      ? 'surprised_jolt'
      : category === 'congratulate'
        ? 'celebrate_nod'
        : category === 'tease'
          ? 'confident_lean'
          : category === 'groan'
            ? 'head_shake_deny'
            : 'speaking';
  const vocalMood: PlayerChatVocalMood =
    category === 'congratulate'
      ? 'cheer'
      : category === 'tease'
        ? 'sly'
        : category === 'brag'
          ? 'shock'
          : 'curious';
  return {
    mascotId: bystanderMascotId,
    text,
    vocalMood,
    posture,
  };
}

// ============================================================================
// WAVE F — HEARTS MID-TRICK Q♠ REACTIONS & SESSION-MEMORY SHOWDOWN CALLBACKS
// ============================================================================

const HEARTS_MID_TRICK_QUEEN_GASPS: Readonly<
  Record<MascotId, { liveFelt: readonly [string, string]; humanAteOwn: readonly [string, string] }>
> = {
  mochi: {
    liveFelt: [
      'Heads up—Q♠ just hit the wood! Duck!',
      'There drops Q♠—keep your heads down!',
    ],
    humanAteOwn: [
      'Walked right into your own Q♠. Tough break.',
      'Kept your own thirteen points—ouch, pal.',
    ],
  },
  barnaby: {
    liveFelt: [
      'YIKES—the Queen of Spades just dropped! Run!',
      'Uh-oh—Q♠ is loose on the felt! Not it!',
    ],
    humanAteOwn: [
      'Haha, you ate your OWN Q♠?! Brutal!',
      'Stuck eating your own Queen—rough break!',
    ],
  },
  vesper: {
    liveFelt: [
      'Oh, lovely—Q♠ on the felt. Duck, darlings.',
      'There drops the Queen. Nobody touch that.',
    ],
    humanAteOwn: [
      'Forced to keep your own Q♠? How tragic.',
      'Your own Queen, your own lap. Delicious.',
    ],
  },
  pip: {
    liveFelt: [
      'Eek—Q♠ just landed! Keep her off my pile!',
      'The cursed Queen’s loose—scatter!',
    ],
    humanAteOwn: [
      'Ha! Stuck keeping your own Q♠—better you!',
      'Swallowed your own thirteen points! Ouch!',
    ],
  },
  aldous: {
    liveFelt: [
      'Q♠ is live on the felt—ducking low!',
      'There drops Q♠! Keeping my head under!',
    ],
    humanAteOwn: [
      'Trapped with your own Q♠. Painful sight.',
      'Had to keep your own Queen—glad I dodged.',
    ],
  },
  bramwell: {
    liveFelt: [
      'Q♠ is out early—recalculating every trick.',
      'Queen of Spades live—nobody win this one!',
    ],
    humanAteOwn: [
      'Caught by your own Q♠—costly Spade high.',
      'Forced to absorb your own thirteen. Noted.',
    ],
  },
  rocco: {
    liveFelt: [
      'BOOM—Q♠ just hit the felt! Chaos time!',
      'Black Queen dropped! Who’s eating thirteen?!',
    ],
    humanAteOwn: [
      'HAHA! You ate your OWN Q♠!! Best play all night!',
      'Dropped the Queen straight on yourself!',
    ],
  },
  clover: {
    liveFelt: [
      'Yikes, Q♠ is out! Everybody dodge fast!',
      'Gulp—the Queen of Spades! Please not me!',
    ],
    humanAteOwn: [
      'Yikes, forced to keep your own Q♠?! Ouch!',
      'Aw man, stuck with your own Queen—tough!',
    ],
  },
  peacock: {
    liveFelt: [
      'Gasp! The Queen of Spades enters Act Two!',
      'Darling, Q♠ on the felt?! Pure high drama!',
    ],
    humanAteOwn: [
      'Plot twist—you swallowed your own Q♠!',
      'Eating your own Queen? Pure Greek tragedy!',
    ],
  },
  chameleon: {
    liveFelt: [
      'Q♠ on the felt. Watching who flinches first.',
      'The Queen drops—someone’s regretting this.',
    ],
    humanAteOwn: [
      'Boxed into eating your own Q♠. Rough.',
      'Your own Q♠ came right back home. Brutal.',
    ],
  },
};

export function buildHeartsMidTrickQueenGasp(
  mascotId: MascotId,
  isHumanEatingOwnQueen: boolean,
  seed = 0,
): string {
  const entry = HEARTS_MID_TRICK_QUEEN_GASPS[mascotId] ?? HEARTS_MID_TRICK_QUEEN_GASPS.mochi;
  const pool = isHumanEatingOwnQueen ? entry.humanAteOwn : entry.liveFelt;
  const idx = safeIndex(toUint32(seed), pool.length);
  return cleanMobileGrammar(pool[idx] ?? pool[0]);
}

export interface ShowdownTurningPointCallbackInput {
  mascotId: MascotId;
  kind: ShowdownCallbackKind;
  speakerWon: boolean;
  trickNumber?: number;
  cardCode?: string;
  rankPlural?: string;
  deadwood?: number;
  warDepth?: number;
  streakCount?: number;
  useRollingMemory?: boolean;
}

type ShowdownKindPair = Readonly<{ win: string; loss: string }>;

const SHOWDOWN_TURNING_POINT_CALLBACKS: Readonly<
  Record<MascotId, Readonly<Record<ShowdownCallbackKind, ShowdownKindPair>>>
> = {
  mochi: {
    hearts_queen_trap: {
      win: 'That Trick {trick} Q♠ settled the whole thing.',
      loss: 'That Trick {trick} Q♠ wrecked my whole evening.',
    },
    hearts_moon_drama: {
      win: 'Shut that Moon down cold. Felt overdue.',
      loss: 'Ran the Moon right past me. Hats off.',
    },
    war_royal_spoils: {
      win: 'Walked off with your {card} in that War.',
      loss: 'Still salty my {card} ended up in your pile.',
    },
    gin_undercut: {
      win: 'You knocked on {dw} right into my undercut.',
      loss: 'Undercut on {dw}. Remind me not to rush.',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood. Not a single wasted card.',
      loss: 'Clean Gin before I could set my fence.',
    },
    old_maid_bluff_trap: {
      win: 'You bought my slot bluff hook and line.',
      loss: 'Saw straight through my bluff. Fair read.',
    },
    old_maid_razor_dodge: {
      win: 'Dodged Q♠ on a coin flip. Still counts.',
      loss: 'Dodged Q♠ on a 50/50—pure nerve, pal.',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural} paid the whole tab.',
      loss: 'That Hook on {rankPlural} swung the hand.',
    },
    go_fish_cap_steal: {
      win: 'Capped your {rankPlural} right off the wood.',
      loss: 'You capped my {rankPlural} cleanly. Ouch.',
    },
    crazy_eights_wild_trap: {
      win: 'That Wild 8 suit flip shut the whole door.',
      loss: 'Your Wild 8 wrecked my last two turns.',
    },
    crazy_eights_draw2_stack: {
      win: 'Bounced that Draw-2 straight back at ya.',
      loss: 'Took that Draw-2 stack right on the chin.',
    },
    poker_bluff_catch: {
      win: 'Sold you river air without blinking once.',
      loss: 'You called my river bluff cold. Respect.',
    },
    poker_all_in_sweat: {
      win: 'Shoved every chip and the river backed me.',
      loss: 'All-in river went your way. Deal again.',
    },
    poker_cooler_clash: {
      win: 'Two big hands—mine just stood taller.',
      loss: 'Brutal river cooler. Not folding that.',
    },
    blackjack_natural_21: {
      win: 'Natural 21 off the top—house never stood.',
      loss: 'Natural 21 still couldn’t dodge the push.',
    },
    blackjack_dealer_bust: {
      win: 'House blew past 21—easiest rail payout.',
      loss: 'Dealer busted one card too late for us.',
    },
    blackjack_double_sweep: {
      win: 'Doubled bold and swept the house clean.',
      loss: 'Gutsy double down—shoe owed us a ten.',
    },
    session_streak_payback: {
      win: 'That’s {streak} straight—chair’s staying warm.',
      loss: 'Broke my run after {streak}. Run it back.',
    },
  },
  barnaby: {
    hearts_queen_trap: {
      win: 'Boom! Trick {trick} Q♠ made my whole night!',
      loss: 'Trick {trick} Q♠ ruined my snack mood!',
    },
    hearts_moon_drama: {
      win: 'Moon drama and I STILL stayed on top!',
      loss: 'You shot the whole Moon?! Wildest hand yet!',
    },
    war_royal_spoils: {
      win: 'Your {card} looks way happier in my stack!',
      loss: 'Still mad my {card} went straight to you!',
    },
    gin_undercut: {
      win: 'You knocked on {dw} and got undercut! Haha!',
      loss: 'Undercut on {dw}?! Thought I had it!',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood! Gut instinct never misses!',
      loss: 'Clean Gin?! Didn’t even finish my donut!',
    },
    old_maid_bluff_trap: {
      win: 'Ha! Fell for my wiggly card bluff!',
      loss: 'Okay, fine—my poker face totally leaked!',
    },
    old_maid_razor_dodge: {
      win: 'Dodged Q♠ on a 50/50! Heart’s pounding!',
      loss: 'You dodged Q♠ on a 50/50?! Lucky grab!',
    },
    go_fish_hook_swing: {
      win: 'Slammed Hook ×2 on {rankPlural} and hit!',
      loss: 'That {rankPlural} Hook cost me big! Ouch!',
    },
    go_fish_cap_steal: {
      win: 'Snagged your 4th on {rankPlural}! Yoink!',
      loss: 'Hey, you capped my {rankPlural} right off!',
    },
    crazy_eights_wild_trap: {
      win: 'Wild 8 ambush! Didn’t see that coming!',
      loss: 'That Wild 8 totally nuked my whole hand!',
    },
    crazy_eights_draw2_stack: {
      win: 'Bounced that Draw-2 right back on you!',
      loss: 'Ate a giant Draw-2 stack—brutal!',
    },
    poker_bluff_catch: {
      win: 'Won the whole pot holding pure air! Haha!',
      loss: 'Caught my bluff?! Guess my grin gave out!',
    },
    poker_all_in_sweat: {
      win: 'Shoved the whole stack and hit paydirt!!',
      loss: 'Lost the all-in! Somebody pass a pretzel!',
    },
    poker_cooler_clash: {
      win: 'Two monster hands crashed—my stack lives!',
      loss: 'What a river wreck! Rebuy me right now!',
    },
    blackjack_natural_21: {
      win: 'Natural 21 right off the shoe—pay us!!',
      loss: 'House matched our 21?! Total highway robbery!',
    },
    blackjack_dealer_bust: {
      win: 'Dealer blew past 21! Snacks on the house!',
      loss: 'House busted right after us—what a tease!',
    },
    blackjack_double_sweep: {
      win: 'Doubled down and cashed huge! Let’s eat!',
      loss: 'Bold double ran cold—next shoe’s ours!',
    },
    session_streak_payback: {
      win: 'That’s {streak} in a row—check my pulse!',
      loss: 'Streak’s at {streak}—okay, rematch RIGHT now!',
    },
  },
  vesper: {
    hearts_queen_trap: {
      win: 'Still smiling over that Trick {trick} Q♠.',
      loss: 'Trick {trick} Q♠ was rude. Remember that.',
    },
    hearts_moon_drama: {
      win: 'Nice Moon try, darling. Not on my watch.',
      loss: 'All twenty-six points. Irritatingly slick.',
    },
    war_royal_spoils: {
      win: 'Your {card} came home with me cleanly.',
      loss: 'Keep enjoying my {card}—it’s only rented.',
    },
    gin_undercut: {
      win: 'You knocked on {dw} straight into my trap.',
      loss: 'Undercut on {dw}. Don’t let it go to your head.',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood. Surgical from card one.',
      loss: 'Pure Gin before I sprang mine. Cute.',
    },
    old_maid_bluff_trap: {
      win: 'You fell for my decoy slot. Adorable.',
      loss: 'Read my bluff on the wire? Impressive.',
    },
    old_maid_razor_dodge: {
      win: 'Slipped past Q♠ on a coin flip. Easy.',
      loss: 'Escaped Q♠ on a 50/50. Nine lives left.',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural}—read you cold.',
      loss: 'That {rankPlural} Hook stung. Next hand.',
    },
    go_fish_cap_steal: {
      win: 'Capped your {rankPlural} without blinking.',
      loss: 'Capped my {rankPlural} cleanly. Noted.',
    },
    crazy_eights_wild_trap: {
      win: 'One Wild 8 and your whole plan vanished.',
      loss: 'Your Wild 8 spoiled a gorgeous finish.',
    },
    crazy_eights_draw2_stack: {
      win: 'Sent that Draw-2 straight back across.',
      loss: 'Buried under that Draw-2 chain. Cold.',
    },
    poker_bluff_catch: {
      win: 'Sold you river fiction at top-shelf rates.',
      loss: 'Sharp river call. My bluff deserved better.',
    },
    poker_all_in_sweat: {
      win: 'Every chip in—and I still walked out clean.',
      loss: 'Your all-in held on the river. Charming.',
    },
    poker_cooler_clash: {
      win: 'Cruel river cooler—glad you got the bruise.',
      loss: 'Merciless river cooler. Deal another now.',
    },
    blackjack_natural_21: {
      win: 'Natural 21 on arrival. Civilized profit.',
      loss: 'House stole our natural’s thunder. Rude.',
    },
    blackjack_dealer_bust: {
      win: 'Dealer overdrew cleanly. Effortless sweep.',
      loss: 'House collapsed a beat too late. Tragic.',
    },
    blackjack_double_sweep: {
      win: 'Surgical double down—the house flinched.',
      loss: 'Right double spot, rotten card off top.',
    },
    session_streak_payback: {
      win: '{streak} straight hands. Do try to keep up.',
      loss: 'Fine—{streak} hands in. Now I’m awake.',
    },
  },
  pip: {
    hearts_queen_trap: {
      win: 'Trick {trick} Q♠—glad she skipped my seat!',
      loss: 'Trick {trick} Q♠ wrecked my whole haul!',
    },
    hearts_moon_drama: {
      win: 'Blocked that Moon right at the wire!',
      loss: 'Swept the whole Moon?! Pure daylight theft!',
    },
    war_royal_spoils: {
      win: 'Swiped your {card} straight out of that War!',
      loss: 'Give back my {card}! That War was robbery!',
    },
    gin_undercut: {
      win: 'You knocked on {dw}—I swiped the undercut!',
      loss: 'Undercut on {dw}?! Stolen right off me!',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood—cleanest heist all night!',
      loss: 'Clean Gin?! You didn’t even leave scraps!',
    },
    old_maid_bluff_trap: {
      win: 'Fell for my decoy slot! Gotcha good!',
      loss: 'Saw through my bluff?! Eyes like a hawk!',
    },
    old_maid_razor_dodge: {
      win: 'Dodged Q♠ on the final flip—phew!',
      loss: 'Dodged Q♠ on a 50/50?! Total Houdini!',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural}—double jackpot!',
      loss: 'That {rankPlural} Hook robbed me blind!',
    },
    go_fish_cap_steal: {
      win: 'Capped your {rankPlural} right off the felt!',
      loss: 'Hey—you capped my {rankPlural}! Unfair!',
    },
    crazy_eights_wild_trap: {
      win: 'My Wild 8 hijacked the whole table!',
      loss: 'That last Wild 8 stole my finish line!',
    },
    crazy_eights_draw2_stack: {
      win: 'Bounced that Draw-2 straight onto you!',
      loss: 'Stacked Draw-2s on me?! Pure sabotage!',
    },
    poker_bluff_catch: {
      win: 'Heisted the whole pot with zero pair!',
      loss: 'Caught my river heist?! Next pot’s MINE!',
    },
    poker_all_in_sweat: {
      win: 'Every chip on the felt—and I took the vault!',
      loss: 'Your all-in robbed my river! Rematch!',
    },
    poker_cooler_clash: {
      win: 'Two royal monsters—and mine beat yours!',
      loss: 'Double-monster river cooler?! Robbery!',
    },
    blackjack_natural_21: {
      win: 'Ace and royalty off the rip—jackpot 21!',
      loss: 'Dealer ruined a natural 21! Fresh shoe!',
    },
    blackjack_dealer_bust: {
      win: 'House blew past 21! Rain those chips!',
      loss: 'Dealer busted AFTER our hit! Unfair!',
    },
    blackjack_double_sweep: {
      win: 'Doubled the haul and beat the house!',
      loss: 'Big double missed by a hair—go again!',
    },
    session_streak_payback: {
      win: 'That’s {streak} straight—winning streak!',
      loss: 'Run of {streak}?! Okay, heist mode ON!',
    },
  },
  aldous: {
    hearts_queen_trap: {
      win: 'Ducked Trick {trick} Q♠ cleanly. Textbook.',
      loss: 'Trick {trick} Q♠ cracked my whole defense.',
    },
    hearts_moon_drama: {
      win: 'Thought you’d take the Moon—not today.',
      loss: 'Shot the Moon right past me. Well done.',
    },
    war_royal_spoils: {
      win: 'Held steady and claimed your {card}.',
      loss: 'Losing {card} in that War stung plenty.',
    },
    gin_undercut: {
      win: 'Patience beats a {dw}-point knock every time.',
      loss: 'Undercut on {dw}. Even I got hasty there.',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood—slow and tidy wins out.',
      loss: 'Clean Gin. Nothing to lay off at all.',
    },
    old_maid_bluff_trap: {
      win: 'My quiet bluff worked better than expected.',
      loss: 'You read my tell cleanly. Sharp eyes.',
    },
    old_maid_razor_dodge: {
      win: 'Survived a 50/50 against Q♠—deep breath.',
      loss: 'Dodged Q♠ on the final two. Calm nerves.',
    },
    go_fish_hook_swing: {
      win: 'Measured Hook ×2 on {rankPlural} paid off.',
      loss: 'That {rankPlural} Hook tipped the tally.',
    },
    go_fish_cap_steal: {
      win: 'Quietly capped your {rankPlural} on cue.',
      loss: 'You capped my {rankPlural} right on time.',
    },
    crazy_eights_wild_trap: {
      win: 'Saved my Wild 8 for the exact right turn.',
      loss: 'Your Wild 8 closed every exit I had.',
    },
    crazy_eights_draw2_stack: {
      win: 'Deflected that Draw-2 cleanly down the line.',
      loss: 'That Draw-2 stack was deeply unhurried pain.',
    },
    poker_bluff_catch: {
      win: 'Even a quiet seat sneaks a bluff through.',
      loss: 'Caught my rare bluff. Back to rock mode.',
    },
    poker_all_in_sweat: {
      win: 'Waited for a real all-in—and it held.',
      loss: 'Tough all-in river. Still plenty of chips.',
    },
    poker_cooler_clash: {
      win: 'Two big hands; steady nerve stayed ahead.',
      loss: 'No folding that cooler. Tip of the cap.',
    },
    blackjack_natural_21: {
      win: 'Natural 21 off the deal—zero stress.',
      loss: 'House spoiled a crisp natural. Breathe.',
    },
    blackjack_dealer_bust: {
      win: 'Stood tight and let the house bust itself.',
      loss: 'House went over right behind us. Tough.',
    },
    blackjack_double_sweep: {
      win: 'Measured double down paid in full.',
      loss: 'Sound double spot—next shoe repays it.',
    },
    session_streak_payback: {
      win: '{streak} hands running—steady pace holds.',
      loss: 'After {streak} hands, time to tighten up.',
    },
  },
  bramwell: {
    hearts_queen_trap: {
      win: 'Trick {trick} Q♠ decided the entire hand.',
      loss: 'Trick {trick} Q♠ blew past my count.',
    },
    hearts_moon_drama: {
      win: 'Clocked your Moon attempt two tricks early.',
      loss: 'A clean 26-point Moon—rare math, respect.',
    },
    war_royal_spoils: {
      win: 'Securing your {card} swung the deck odds.',
      loss: 'Losing {card} in that War flipped the math.',
    },
    gin_undercut: {
      win: 'You knocked on {dw}; my count had you beat.',
      loss: 'Undercut on {dw}. I miscounted one card.',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood—every draw fell into place.',
      loss: 'Clean Gin. Zero layoffs, airtight math.',
    },
    old_maid_bluff_trap: {
      win: 'Planned that decoy slot three turns ahead.',
      loss: 'You spotted the bluff cleanly. Good read.',
    },
    old_maid_razor_dodge: {
      win: 'Beat 50/50 odds on Q♠—grateful for luck.',
      loss: 'Cleared a 50/50 Q♠ draw. Nerve of steel.',
    },
    go_fish_hook_swing: {
      win: 'Called Hook ×2 on {rankPlural}—counted all.',
      loss: 'Missed one card on that {rankPlural} Hook.',
    },
    go_fish_cap_steal: {
      win: 'Tracked that 4th {rankPlural} to the turn.',
      loss: 'You capped my {rankPlural} right on cue.',
    },
    crazy_eights_wild_trap: {
      win: 'Timed that Wild 8 to lock your last suit.',
      loss: 'Your Wild 8 cut off my only clean suit.',
    },
    crazy_eights_draw2_stack: {
      win: 'Kept a Draw-2 in reserve just for that.',
      loss: 'That Draw-2 chain broke my tempo cleanly.',
    },
    poker_bluff_catch: {
      win: 'Held the exact blockers to sell that bluff.',
      loss: 'You read my river sizing cleanly. Bravo.',
    },
    poker_all_in_sweat: {
      win: 'Pot odds backed the shove and held firm.',
      loss: 'Cruel river out on that all-in. Noted.',
    },
    poker_cooler_clash: {
      win: 'Top ranges collided—my combo shaded it.',
      loss: 'Zero errors on that cooler. Pure deck.',
    },
    blackjack_natural_21: {
      win: 'Natural 21—highest-edge deal in the shoe.',
      loss: 'Variance dulled a natural 21. Carry on.',
    },
    blackjack_dealer_bust: {
      win: 'House overdrew past 21 right on odds.',
      loss: 'Dealer busted one seat late. Harsh order.',
    },
    blackjack_double_sweep: {
      win: 'Textbook double down collected full edge.',
      loss: 'Optimal double, unlucky draw off the cut.',
    },
    session_streak_payback: {
      win: '{streak} straight hands logged in my favor.',
      loss: 'Count’s {streak} now—adjusting my line.',
    },
  },
  rocco: {
    hearts_queen_trap: {
      win: 'AHAHA! Trick {trick} Q♠ blew up the room!',
      loss: 'Trick {trick} Q♠ backfired right on me!',
    },
    hearts_moon_drama: {
      win: 'Ruined that Moon run! Best feeling EVER!',
      loss: 'You actually hit the Moon?! Total mayhem!',
    },
    war_royal_spoils: {
      win: 'Swiped your {card} right out of the burn!',
      loss: 'Nooo, my {card}!! That War was rigged!',
    },
    gin_undercut: {
      win: 'You knocked on {dw}—BOOM, undercut ambush!',
      loss: 'Undercut on {dw}?! Okay, that was nasty!',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood! Chaos wins cleanly!',
      loss: 'Pure Gin before I could cause trouble?!',
    },
    old_maid_bluff_trap: {
      win: 'Wiggled the bait and you TOTALLY bit!',
      loss: 'Hey, you ignored my best fake-out!',
    },
    old_maid_razor_dodge: {
      win: 'Beat Q♠ on a 50/50! Still laughing!',
      loss: 'Dodged Q♠ on the last flip?! Wild!',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural}—boom, double!',
      loss: 'That {rankPlural} Hook blew up in my face!',
    },
    go_fish_cap_steal: {
      win: 'Snatched your 4th {rankPlural}! Yoink!',
      loss: 'You capped my {rankPlural}?! Payback next!',
    },
    crazy_eights_wild_trap: {
      win: 'That Wild 8 suit flip wrecked everything!',
      loss: 'Hit me with my own Wild 8 trick—rude!',
    },
    crazy_eights_draw2_stack: {
      win: 'Bounced that Draw-2 right back! Catch!',
      loss: 'Buried me in Draw-2s—respect the chaos!',
    },
    poker_bluff_catch: {
      win: 'Shoved pure uncut air and stole it all!!',
      loss: 'You called my river air?! Zero respect!!',
    },
    poker_all_in_sweat: {
      win: 'Zero brakes all-in and the river hit!!',
      loss: 'River sank my all-in! Reload the stack!',
    },
    poker_cooler_clash: {
      win: 'Demolition derby on the river—I survived!',
      loss: 'Two nukes on one board?! Deal right now!',
    },
    blackjack_natural_21: {
      win: 'BOOM—instant Natural 21! Pay the rail!!',
      loss: 'House ruined a Natural 21?! Rigged shoe!',
    },
    blackjack_dealer_bust: {
      win: 'Dealer blew up past 21! Free chips!!',
      loss: 'House busted AFTER us?! What a robbery!',
    },
    blackjack_double_sweep: {
      win: 'Doubled wild and crushed the house!!',
      loss: 'Swung huge on the double—zero regrets!',
    },
    session_streak_payback: {
      win: '{streak} straight! Nobody’s safe tonight!',
      loss: '{streak} hands?! Deal faster, I want revenge!',
    },
  },
  clover: {
    hearts_queen_trap: {
      win: 'Phew, dodged that Trick {trick} Q♠! Woo!',
      loss: 'Oof, Trick {trick} Q♠ caught me flat!',
    },
    hearts_moon_drama: {
      win: 'What a wild Moon scare—glad we hung on!',
      loss: 'You shot the Moon?! Honestly, awesome!',
    },
    war_royal_spoils: {
      win: 'Wait—your {card} landed in my pile!',
      loss: 'Aw man, my {card} went straight to you!',
    },
    gin_undercut: {
      win: 'Wait—I undercut a {dw}-pt knock?! Yay!',
      loss: 'Undercut on {dw}! Haha, nicely trapped!',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood! Best hand I’ve had all day!',
      loss: 'Clean Gin! Zero chance—great draw, pal!',
    },
    old_maid_bluff_trap: {
      win: 'Wait, my bluff actually worked?! No way!',
      loss: 'Haha, my ears gave that bluff right away!',
    },
    old_maid_razor_dodge: {
      win: 'Dodged Q♠ on the last flip—still shaking!',
      loss: 'You dodged Q♠ on a 50/50! Honestly, wow!',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural} came through!',
      loss: 'Ouch, that {rankPlural} Hook really stung!',
    },
    go_fish_cap_steal: {
      win: 'Capped your {rankPlural} right at the end!',
      loss: 'Slick cap right off my {rankPlural}!',
    },
    crazy_eights_wild_trap: {
      win: 'That Wild 8 saved my whole hand! Phew!',
      loss: 'That Wild 8 flipped the whole table!',
    },
    crazy_eights_draw2_stack: {
      win: 'Bounced that Draw-2 back just in time!',
      loss: 'Oof, that Draw-2 stack was huge—haha!',
    },
    poker_bluff_catch: {
      win: 'Wait—my river bluff actually worked?!',
      loss: 'Haha, you caught my bluff right away!',
    },
    poker_all_in_sweat: {
      win: 'My all-in held!! Good hand, friend!',
      loss: 'Wild all-in river! Congrats on that pot!',
    },
    poker_cooler_clash: {
      win: 'Two mega hands—sorry mine barely edged it!',
      loss: 'What a showdown! Can’t even be mad!',
    },
    blackjack_natural_21: {
      win: 'Natural 21 right off the top—Team Table!!',
      loss: 'Aw, tough break even with a Natural 21!',
    },
    blackjack_dealer_bust: {
      win: 'Dealer busted past 21! High-fives all round!',
      loss: 'House busted right after us—so close!',
    },
    blackjack_double_sweep: {
      win: 'Brave double down paid off!! Way to go!',
      loss: 'Loved that bold double—next hand’s yours!',
    },
    session_streak_payback: {
      win: 'That’s {streak} in a row! Best table ever!',
      loss: '{streak} hands deep and still having a blast!',
    },
  },
  peacock: {
    hearts_queen_trap: {
      win: 'Trick {trick} Q♠—a masterwork of drama!',
      loss: 'Trick {trick} Q♠ ruined my entire Act Two!',
    },
    hearts_moon_drama: {
      win: 'Stole the spotlight right off that Moon!',
      loss: 'A 26-point Moon—pure opening-night opera!',
    },
    war_royal_spoils: {
      win: 'Claimed your {card} in grand style!',
      loss: 'Losing {card} in that War? Scandalous!',
    },
    gin_undercut: {
      win: 'You knocked on {dw}—standing ovation for me!',
      loss: 'Undercut on {dw}? Who wrote this script?!',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood—curtain call, darling!',
      loss: 'Clean Gin? Upstaged right in my own room!',
    },
    old_maid_bluff_trap: {
      win: 'Bought my finest bluff—hand me the Oscar!',
      loss: 'Saw through my bluff?! Tough crowd tonight.',
    },
    old_maid_razor_dodge: {
      win: 'Dodged Q♠ on a 50/50—born for suspense!',
      loss: 'Escaped Q♠ on the final flip—bravo!',
    },
    go_fish_hook_swing: {
      win: 'Hook ×2 on {rankPlural}—pure showstopper!',
      loss: 'That {rankPlural} Hook ruined my finale!',
    },
    go_fish_cap_steal: {
      win: 'Capped your {rankPlural} with flair!',
      loss: 'Capped my {rankPlural}?! Pure sabotage!',
    },
    crazy_eights_wild_trap: {
      win: 'One Wild 8 and I stole the entire show!',
      loss: 'That Wild 8 hijacked my grand exit!',
    },
    crazy_eights_draw2_stack: {
      win: 'Returned that Draw-2 with dramatic flair!',
      loss: 'A Draw-2 ambush? So terribly uncouth!',
    },
    poker_bluff_catch: {
      win: 'Sold you front-row river theater on air!',
      loss: 'You called my grand bluff? How uncultured!',
    },
    poker_all_in_sweat: {
      win: 'All-in finale—and the river applauded!',
      loss: 'Upstaged on an all-in river! Encore now!',
    },
    poker_cooler_clash: {
      win: 'High opera on the river—I took the bow!',
      loss: 'Tragic river cooler! Rewrite Act Two!',
    },
    blackjack_natural_21: {
      win: 'Natural 21 on arrival! Take a grand bow!',
      loss: 'The house spoiled our opening-night 21!',
    },
    blackjack_dealer_bust: {
      win: 'The house collapsed past 21—encore!',
      loss: 'House stumbled one beat too late. Cruel!',
    },
    blackjack_double_sweep: {
      win: 'Daring double down worthy of center stage!',
      loss: 'A glamorous double—the shoe missed its cue.',
    },
    session_streak_payback: {
      win: '{streak} straight encores—the crowd adores it!',
      loss: '{streak} hands? Act Three belongs to me!',
    },
  },
  chameleon: {
    hearts_queen_trap: {
      win: 'Trick {trick} Q♠ landed exactly as planned.',
      loss: 'Trick {trick} Q♠ slipped past my blind spot.',
    },
    hearts_moon_drama: {
      win: 'Read your Moon line and cut it clean.',
      loss: 'Full Moon sweep—you masked that well.',
    },
    war_royal_spoils: {
      win: 'Quietly folded your {card} into my deck.',
      loss: 'My {card} vanished in that War. Noted.',
    },
    gin_undercut: {
      win: 'Baited that {dw}-pt knock and undercut it.',
      loss: 'Undercut on {dw}. You mirrored my trap.',
    },
    gin_clean_sweep: {
      win: 'Zero deadwood. Didn’t even have to blink.',
      loss: 'Clean Gin before I shifted gears. Slick.',
    },
    old_maid_bluff_trap: {
      win: 'Sold that fake tell without twitching.',
      loss: 'Saw right past my decoy slot. Clever.',
    },
    old_maid_razor_dodge: {
      win: 'Cleared a 50/50 Q♠ draw—zero sweat.',
      loss: 'Dodged Q♠ on the final two. Clean nerve.',
    },
    go_fish_hook_swing: {
      win: 'Timed Hook ×2 on {rankPlural} to perfection.',
      loss: 'That {rankPlural} Hook caught me off-guard.',
    },
    go_fish_cap_steal: {
      win: 'Snatched your 4th {rankPlural} silently.',
      loss: 'Capped my {rankPlural} mid-blend. Sharp.',
    },
    crazy_eights_wild_trap: {
      win: 'Shifted suits with an 8—nowhere to hide.',
      loss: 'Your Wild 8 boxed me out cleanly.',
    },
    crazy_eights_draw2_stack: {
      win: 'Mirrored that Draw-2 straight back on you.',
      loss: 'Stacked Draw-2s left zero escape route.',
    },
    poker_bluff_catch: {
      win: 'You read the decoy beat, not the cards.',
      loss: 'Picked off my river frequency. Impressive.',
    },
    poker_all_in_sweat: {
      win: 'Full stack shoved—zero tells, clean win.',
      loss: 'Your all-in river landed. Logged your line.',
    },
    poker_cooler_clash: {
      win: 'Deck collision—my edge held on fifth.',
      loss: 'Unavoidable river cooler. Moving on.',
    },
    blackjack_natural_21: {
      win: 'Natural 21 off the shoe. Clean profit.',
      loss: 'House neutralized a natural. Resetting.',
    },
    blackjack_dealer_bust: {
      win: 'House overextended cleanly—rail collects.',
      loss: 'Dealer broke one beat late. Unlucky order.',
    },
    blackjack_double_sweep: {
      win: 'Doubled while the edge was hot—paid clean.',
      loss: 'Correct double angle, cold card off top.',
    },
    session_streak_payback: {
      win: '{streak} straight—already adapted to you.',
      loss: '{streak} hands logged. Next round shifts.',
    },
  },
};

const recentShowdownCallbacksByMascot = new Map<MascotId, string[]>();

export function buildShowdownTurningPointCallback(
  input: ShowdownTurningPointCallbackInput,
  seed = 0,
): string {
  const bank =
    SHOWDOWN_TURNING_POINT_CALLBACKS[input.mascotId] ?? SHOWDOWN_TURNING_POINT_CALLBACKS.mochi;
  const pair = bank[input.kind] ?? bank.session_streak_payback;
  const tpl = input.speakerWon ? pair.win : pair.loss;
  const trick = Math.max(1, Math.trunc(input.trickNumber ?? 1));
  const card = (input.cardCode ?? 'A♠').trim() || 'A♠';
  const rankPlural = (input.rankPlural ?? 'Aces').trim() || 'Aces';
  const dw = Math.max(0, Math.trunc(input.deadwood ?? 8));
  const warDepth = Math.max(1, Math.trunc(input.warDepth ?? 1));
  const streak = Math.max(2, Math.trunc(input.streakCount ?? 2));

  let filled = tpl
    .replace(/\{trick\}/g, String(trick))
    .replace(/\{card\}/g, card)
    .replace(/\{rankPlural\}/g, rankPlural)
    .replace(/\{dw\}/g, String(dw))
    .replace(/\{warDepth\}/g, String(warDepth))
    .replace(/\{streak\}/g, String(streak));

  filled = cleanMobileGrammar(filled);
  if (filled.length > MOBILE_ACTIVE_BANTER_MAX_CHARS) {
    filled = cleanMobileGrammar(
      extractCleanMobileClause(filled) ?? filled.slice(0, MOBILE_ACTIVE_BANTER_MAX_CHARS),
    );
  }
  if (input.useRollingMemory) {
    const prev = recentShowdownCallbacksByMascot.get(input.mascotId) ?? [];
    if (prev[prev.length - 1] === filled && input.kind !== 'session_streak_payback') {
      const altPair = bank.session_streak_payback;
      const altRaw = (input.speakerWon ? altPair.win : altPair.loss).replace(
        /\{streak\}/g,
        String(streak),
      );
      const altClean = cleanMobileGrammar(altRaw);
      if (altClean.length <= MOBILE_ACTIVE_BANTER_MAX_CHARS) {
        filled = altClean;
      }
    }
    const nextRecent = [...prev.filter((x) => x !== filled), filled].slice(-4);
    recentShowdownCallbacksByMascot.set(input.mascotId, nextRecent);
  }
  void seed;
  return filled;
}

// ============================================================================
// 95/100 AAA CASINO TABLE QUIPS — MID-HAND HOLD'EM & COOPERATIVE BLACKJACK RAIL
// ============================================================================

export type PokerTableActionQuipKind =
  | 'big_raise'
  | 'river_bet'
  | 'tough_fold'
  | 'bold_call'
  | 'all_in_shove';

const POKER_TABLE_ACTION_QUIPS: Readonly<
  Record<MascotId, Readonly<Record<PokerTableActionQuipKind, readonly [string, string]>>>
> = {
  mochi: {
    big_raise: ['Bumping the rent. Pay up or step out.', 'Making it expensive to stay at this rail.'],
    river_bet: ['One last question on the river. Answer it.', 'River’s down—let’s see who blinks first.'],
    tough_fold: ['You got me off it. Enjoy the cheap pot.', 'Folding now—remembering your sizing later.'],
    bold_call: ['Not budging off this hand. Let’s see it.', 'I’ll pay that price—show me something real.'],
    all_in_shove: ['Whole stack in the middle. Your move.', 'Shoving every chip—step up or clear out.'],
  },
  barnaby: {
    big_raise: ['Bumping it up! Let’s build a monster pot!', 'Splashing the clay—who’s coming along?!'],
    river_bet: ['River bet from pure gut! Dare ya to call!', 'Tossing chips on the river—feeling spicy!'],
    tough_fold: ['Ugh, folding hurts my soul! Keep the change!', 'Okay fine, too rich even for me!'],
    bold_call: ['Can’t fold now—pot looks way too tasty!', 'Calling! I gotta see what you’re cooking!'],
    all_in_shove: ['ALL IN!! Push the whole tray in there!', 'Every last chip—sink or swim, baby!!'],
  },
  vesper: {
    big_raise: ['Let’s raise the price of admission, darling.', 'A modest raise to thin out the amateurs.'],
    river_bet: ['Final street. Do make an entertaining mistake.', 'One last silky bet—care to look?'],
    tough_fold: ['Too tedious to contest. Take the scraps.', 'I save my chips for cleaner ambushes.'],
    bold_call: ['Your story has a tiny leak. I call.', 'Amusing bet. Let’s inspect your cards.'],
    all_in_shove: ['All in. Do try not to faint.', 'Every chip across the line—your turn, darling.'],
  },
  pip: {
    big_raise: ['Raising big—dibs on every chip in this pot!', 'Making it spicy for the good cards!'],
    river_bet: ['River heist! Pay up or scatter!', 'One big river swing—try catching me!'],
    tough_fold: ['Gah! Tossing my cards—next pot’s MINE!', 'Retreating with my stash intact!'],
    bold_call: ['Calling fast—don’t think I missed that!', 'I’m paying to peek at those royals!'],
    all_in_shove: ['ALL IN!! Whole treasure chest on the felt!', 'Shoving everything—winner takes the vault!'],
  },
  aldous: {
    big_raise: ['Rare raise from me. Think twice before calling.', 'When I raise, I actually brought cards.'],
    river_bet: ['Measured river bet. No need to rush your fold.', 'Patient value on fifth street. Your call.'],
    tough_fold: ['Cheap fold beats a noisy bust. Carry on.', 'Living to play another fifty orbits.'],
    bold_call: ['Price looks fair enough. I’ll call quiet.', 'Staying put—let’s see what you built.'],
    all_in_shove: ['Took an hour to shove—means I mean business.', 'All my chips in slow motion. Good luck.'],
  },
  bramwell: {
    big_raise: ['Pricing out draws cleanly. Your decision.', 'Correct raise sizing for this board texture.'],
    river_bet: ['Polarized river bet—do the math carefully.', 'Charging the exact price on fifth street.'],
    tough_fold: ['Pot odds aren’t there. Disciplined fold.', 'Saving chips—negative EV spot here.'],
    bold_call: ['Getting proper odds to call. Let’s see.', 'Range math says call—sliding chips in.'],
    all_in_shove: ['Maximum pressure—putting every chip to work.', 'All in. The math demanded a full shove.'],
  },
  rocco: {
    big_raise: ['BOOM—jacking up the rent just to watch you sweat!', 'Cranking the stakes! Nobody limps on my watch!'],
    river_bet: ['River bomb!! Fifty-fifty it’s pure air!', 'Slamming the river—call me if you dare!'],
    tough_fold: ['Fine, fold! Reloading chaos for next orbit!', 'Tactical bail—don’t get comfy!'],
    bold_call: ['Calling purely to ruin your bluff!', 'No way I’m folding—flip ’em over!'],
    all_in_shove: ['ALL IN!! Zero brakes, maximum fireworks!!', 'Shoving the whole tower—let’s gamble!!'],
  },
  clover: {
    big_raise: ['Raising!! Hope I didn’t make it too scary!', 'Big raise—really love these two cards!'],
    river_bet: ['Okay, betting the river! Please don’t hate me!', 'One last bet—this hand got SO exciting!'],
    tough_fold: ['Aw, gotta fold—nice bet, friend!', 'Too steep for me! Good luck, everyone!'],
    bold_call: ['Calling!! Win or lose, I HAVE to see!', 'Sliding chips in—gotta see it!!'],
    all_in_shove: ['Shoving it all in!! Heart’s racing!!', 'All my chips!! May the best hand win!!'],
  },
  peacock: {
    big_raise: ['Raising the curtain—match this elegance!', 'A grand raise worthy of opening night!'],
    river_bet: ['Behold my river finale! Applaud or fold!', 'Fifth-street drama—pay to witness greatness!'],
    tough_fold: ['A graceful exit beats an ugly showdown.', 'I fold—even stars skip a dull scene.'],
    bold_call: ['I shall call and judge your performance.', 'Paying the ticket to see this reveal.'],
    all_in_shove: ['ALL IN!! Center stage, spotlight blazing!!', 'Every golden chip forward—curtain up!!'],
  },
  chameleon: {
    big_raise: ['You paused half a beat. Raising right back.', 'Adjusting stakes to your exact tell.'],
    river_bet: ['River pressure right where your range thins.', 'One clean river bet—take your time.'],
    tough_fold: ['Bad angle. Folding without donating a chip.', 'Logged your line. Folding cleanly.'],
    bold_call: ['Your sizing gave it away. Calling.', 'Matching that bet—show the real hand.'],
    all_in_shove: ['All in. Let’s test your nerve cleanly.', 'Full stack forward—your move to adapt.'],
  },
};

const recentPokerQuipsByMascot = new Map<MascotId, string>();

/**
 * Generates a crisp <= 52-char, species-voiced Hold'em table quip strictly from public betting actions
 * (ZERO hidden hole-card peeking!).
 */
export function buildPokerTableActionQuip(
  mascotId: MascotId,
  kind: PokerTableActionQuipKind,
  seed = 0,
): string {
  const bank = POKER_TABLE_ACTION_QUIPS[mascotId] ?? POKER_TABLE_ACTION_QUIPS.mochi;
  const pair = bank[kind];
  const prev = recentPokerQuipsByMascot.get(mascotId);
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pair.length;
  let chosen = pair[idx] ?? pair[0];
  if (chosen === prev && pair.length > 1) {
    chosen = pair[(idx + 1) % pair.length];
  }
  recentPokerQuipsByMascot.set(mascotId, chosen);
  return clampMobileBanterText(chosen);
}

export type BlackjackRailCamaraderieKind =
  | 'weak_dealer_upcard'
  | 'dealer_21_groan'
  | 'side_bet_hit'
  | 'dealer_bust_roast'
  | 'hero_bust_commiserate';

const BLACKJACK_RAIL_CAMARADERIE: Readonly<
  Record<MascotId, Readonly<Record<BlackjackRailCamaraderieKind, readonly [string, string]>>>
> = {
  mochi: {
    weak_dealer_upcard: ['Dealer’s showing a bust card—hold tight!', 'House has a weak upcard—let ’em cook!'],
    dealer_21_groan: ['Dealer pulled 21 clean—shake it off.', 'House got lucky there. Next hand’s ours.'],
    side_bet_hit: ['Paid before you even touched a button. Nice.', 'That side circle actually works? Huh.'],
    dealer_bust_roast: ['House went over. Didn’t even have to sweat.', 'Dealer bust—easiest money at the table.'],
    hero_bust_commiserate: ['House busted too—just one card too late.', 'Dealer went over right after you. Brutal.'],
  },
  barnaby: {
    weak_dealer_upcard: ['Weak dealer card—time for the house to bust!', 'Dealer’s sweating that low card—let’s eat!'],
    dealer_21_groan: ['Aw man, dealer 21?! Highway robbery!', 'Boo!! House pulled magic out of that shoe!'],
    side_bet_hit: ['Side bet paid?! Put pretzels on your tab!', 'Off the top?! Almost dropped my sandwich!'],
    dealer_bust_roast: ['Dealer blew past 21! Pay the whole rail!', 'House cooked itself—pass the chip tray!'],
    hero_bust_commiserate: ['Dealer busted right after you—ouch, pal.', 'House broke 21 a second too late for us!'],
  },
  vesper: {
    weak_dealer_upcard: ['Dealer’s showing trouble—let the house stumble.', 'Weak upcard. Stand sharp and collect.'],
    dealer_21_groan: ['Dealer 21. How tediously rude of the house.', 'House took that one—we’ll collect next shoe.'],
    side_bet_hit: ['Side-bet cash before the first hit. Show-off.', 'Three-card bonus off the deal. Charming.'],
    dealer_bust_roast: ['House overplayed its hand. Sweep the felt.', 'Dealer busted cleanly. My favorite sight.'],
    hero_bust_commiserate: ['Dealer busts one beat too late. Tragic.', 'The house busted right after you did. Cold.'],
  },
  pip: {
    weak_dealer_upcard: ['Dealer’s wobbling—one big ten sinks the house!', 'Prime bust card showing—pay us all!'],
    dealer_21_groan: ['Hey!! The house stole our face cards!', 'Dealer 21?! Demand a fresh shoe!'],
    side_bet_hit: ['Bonus hit!! Split that payout with me?!', '21+3 paid! Best sound in the whole room!'],
    dealer_bust_roast: ['Too many pips for the house—rain chips!', 'House blew up! Toss the brass over here!'],
    hero_bust_commiserate: ['House busted AFTER you! Total robbery!', 'Aw no—dealer broke right after your hit!'],
  },
  aldous: {
    weak_dealer_upcard: ['Classic bust card on the house—stay patient.', 'Dealer’s in a tight spot—let them draw.'],
    dealer_21_groan: ['House hit 21. Breathe slow—we outlast ’em.', 'Tough dealer pull. Steady bets win the night.'],
    side_bet_hit: ['A side-bet win? Even I’ll smile at that.', 'Paid on the deal—no rushing required.'],
    dealer_bust_roast: ['Patience beats the house every single time.', 'Dealer rushed into a bust. Lovely.'],
    hero_bust_commiserate: ['Dealer busted too, sadly after your hand.', 'Tough timing—the house broke right behind you.'],
  },
  bramwell: {
    weak_dealer_upcard: ['Dealer upcard carries ~40% bust odds—stand tight!', 'High house-bust spot—textbook rail edge!'],
    dealer_21_groan: ['Dealer 21—painful variance, keep playing optimal.', 'House drew clean. Stay disciplined next hand.'],
    side_bet_hit: ['A 7.5% side-bet hit—statistically sweet.', 'Three-card bonus cashed. Rare math win!'],
    dealer_bust_roast: ['House bust. Variance finally apologizes.', 'Dealer drew into 22+—clean table sweep.'],
    hero_bust_commiserate: ['Dealer broke 21, sadly after your hit.', 'Brutal order of operations—next shoe.'],
  },
  rocco: {
    weak_dealer_upcard: ['Dealer’s showing a weak one—BUST ’EM!!', 'House is cooked—send a giant King!!'],
    dealer_21_groan: ['NO WAY—dealer 21?! Rematch right now!!', 'Rigged shoe!! Come on, next hand we crush ’em!'],
    side_bet_hit: ['BOOM!! Side bet cashed before we played!!', '21+3 HIT!! Somebody check that shoe!!'],
    dealer_bust_roast: ['HOUSE BUSTED!! Free chips for the rail!!', 'BOOM! Dealer drew a brick—pay everybody!'],
    hero_bust_commiserate: ['Dealer busted AFTER you?! What a tease!!', 'Nooo, the house blew up one beat too late!'],
  },
  clover: {
    weak_dealer_upcard: ['Dealer’s got a tough card—go Team Table!!', 'Rooting for a house bust—we got this!!'],
    dealer_21_groan: ['Aw, dealer 21! Don’t worry, we’ll get ’em next!', 'Ouch, tough break for the rail—keep smiling!'],
    side_bet_hit: ['YES!! Your side bet hit—way to go!!', 'Three-card bonus! Lucky seat tonight!!'],
    dealer_bust_roast: ['Dealer busted—high-fives all around!!', 'House went over! Team Table scores!!'],
    hero_bust_commiserate: ['Aw, house busted right after you—so close!', 'Brutal break! You’ll get the next one!!'],
  },
  peacock: {
    weak_dealer_upcard: ['The house falters! Watch them bust on cue!', 'A fragile upcard—prepare our victory bows!'],
    dealer_21_groan: ['Dealer 21? What a dreadful plot twist!', 'Upstaged by the house—unacceptable, deal again!'],
    side_bet_hit: ['A dazzling opening-deal bonus! Encore!', 'Side-bet glamour right on the first reveal!'],
    dealer_bust_roast: ['The house collapses right on cue! Bravo!', 'A tragic house bust—magnificent for us!'],
    hero_bust_commiserate: ['Dealer busted one act too late—how cruel.', 'The house stumbled after your exit. Pity.'],
  },
  chameleon: {
    weak_dealer_upcard: ['Weak dealer upcard—odds just tilted our way.', 'House carries the bust risk now. Stay calm.'],
    dealer_21_groan: ['House clipped 21. Reset and track the next deal.', 'Tough house draw. Our edge comes right back.'],
    side_bet_hit: ['Opening-deal bonus hit. Clean profit.', 'Side bet cleared before the action started.'],
    dealer_bust_roast: ['House overdrew. Quiet sweep for the table.', 'Dealer busted right on schedule.'],
    hero_bust_commiserate: ['Dealer busted after you—unlucky sequence.', 'House broke too late to save that bet.'],
  },
};

export function buildBlackjackRailCamaraderieQuip(
  mascotId: MascotId,
  kind: BlackjackRailCamaraderieKind,
  seed = 0,
): string {
  const bank = BLACKJACK_RAIL_CAMARADERIE[mascotId] ?? BLACKJACK_RAIL_CAMARADERIE.clover;
  const pair = bank[kind];
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pair.length;
  return clampMobileBanterText(pair[idx] ?? pair[0]);
}

export type PokerStareDownCueKind =
  | 'nervous_avert'
  | 'double_blink'
  | 'card_fidget'
  | 'calm_lock'
  | 'smug_slip'
  | 'hollywood_reverse_tell';

const POKER_STARE_DOWN_OBSERVATIONS: Readonly<
  Record<MascotId, Readonly<Record<PokerStareDownCueKind, string>>>
> = {
  mochi: {
    nervous_avert: 'Hank’s jaw clenches; eyes flick away.',
    double_blink: 'Hank blinks twice and shifts his straw.',
    card_fidget: 'Hank’s hoof taps the rail out of rhythm.',
    calm_lock: 'Hank stares straight ahead, stone-still.',
    smug_slip: 'Hank leans back on both elbows, grinning.',
    hollywood_reverse_tell: 'Hank stares hard — almost too steady.',
  },
  barnaby: {
    nervous_avert: 'Gus glances down at his donut crumbs.',
    double_blink: 'Gus double-blinks and wipes his snout.',
    card_fidget: 'Gus’s hooves tap unevenly by his stack.',
    calm_lock: 'Gus freezes mid-chew, locked on the felt.',
    smug_slip: 'Gus can’t hide a crooked grin.',
    hollywood_reverse_tell: 'Gus forces a goofy poker face.',
  },
  vesper: {
    nervous_avert: 'Cleo’s tail tip flicks once, eyes cool.',
    double_blink: 'Cleo drops one slow blink, unreadable.',
    card_fidget: 'Cleo’s claw taps her top chip twice.',
    calm_lock: 'Cleo doesn’t blink once — pure ice.',
    smug_slip: 'Cleo’s whiskers tilt up a millimeter.',
    hollywood_reverse_tell: 'Cleo holds your gaze without flinching.',
  },
  pip: {
    nervous_avert: 'Glimmer’s beak darts sideways off the pot.',
    double_blink: 'Glimmer blinks fast and ruffles her crest.',
    card_fidget: 'Glimmer fiddles rapidly with a brass coin.',
    calm_lock: 'Glimmer’s eyes gleam, locked on the felt.',
    smug_slip: 'Glimmer perches tall, guarding her stack.',
    hollywood_reverse_tell: 'Glimmer hops sharply — hard to read.',
  },
  aldous: {
    nervous_avert: 'Shelldon’s chin dips toward his collar.',
    double_blink: 'Shelldon blinks slowly, glancing at stacks.',
    card_fidget: 'Shelldon pulls his cards half an inch closer.',
    calm_lock: 'Shelldon sits like carved stone.',
    smug_slip: 'Shelldon nods once, completely relaxed.',
    hollywood_reverse_tell: 'Shelldon freezes — impossible to tell.',
  },
  bramwell: {
    nervous_avert: 'Hector’s trunk curls tighter by his cards.',
    double_blink: 'Hector blinks deliberately, weighing the pot.',
    card_fidget: 'Hector squares his chip column twice.',
    calm_lock: 'Hector meets your eyes with calm weight.',
    smug_slip: 'Hector’s trunk rests relaxed by his stack.',
    hollywood_reverse_tell: 'Hector stays utterly composed — no leak.',
  },
  rocco: {
    nervous_avert: 'Rocco bounces on the chair rail, looking off.',
    double_blink: 'Rocco blinks fast with a restless twitch.',
    card_fidget: 'Rocco shuffles two chips erratically.',
    calm_lock: 'Rocco suddenly stops moving — dead quiet.',
    smug_slip: 'Rocco flashes a wicked sideways grin.',
    hollywood_reverse_tell: 'Rocco grins wildly — bluff or monster?',
  },
  clover: {
    nervous_avert: 'Sunny’s ears droop a bit; eyes dart down.',
    double_blink: 'Sunny blinks fast and swallows hard.',
    card_fidget: 'Sunny’s paws pat the felt nervously.',
    calm_lock: 'Sunny sits upright, tail thumping under chair.',
    smug_slip: 'Sunny’s tail thumps loudly under the table!',
    hollywood_reverse_tell: 'Sunny tries holding still — tail twitches.',
  },
  peacock: {
    nervous_avert: 'Beau adjusts his cuff, dodging eye contact.',
    double_blink: 'Beau flutters a quick blink past the pot.',
    card_fidget: 'Beau spins his signet ring anxiously.',
    calm_lock: 'Beau poses chin-up with regal poise.',
    smug_slip: 'Beau fans his posture wide with pure pride.',
    hollywood_reverse_tell: 'Beau strikes a theatrical pose — pure act.',
  },
  chameleon: {
    nervous_avert: 'One of Camille’s eyes slides off the pot.',
    double_blink: 'Camille’s scales dim slightly for a beat.',
    card_fidget: 'Camille’s grip tightens around her edge.',
    calm_lock: 'Both of Camille’s eyes lock dead onto yours.',
    smug_slip: 'Camille tilts her head, cool and patient.',
    hollywood_reverse_tell: 'Camille mirrors your exact posture back.',
  },
};

export function buildPokerStareDownObservation(
  mascotId: MascotId,
  tellType: PokerStareDownCueKind,
): string {
  const bank = POKER_STARE_DOWN_OBSERVATIONS[mascotId] ?? POKER_STARE_DOWN_OBSERVATIONS.mochi;
  return clampMobileBanterText(bank[tellType] ?? bank.calm_lock);
}

const POKER_FLASH_BLUFF_QUIPS: Readonly<
  Record<MascotId, { trueBluff: readonly [string, string]; valueFlash: readonly [string, string] }>
> = {
  mochi: {
    trueBluff: ['Won’t catch me folding twice to junk.', 'You’re lucky I didn’t look you up!'],
    valueFlash: ['Fair enough—you actually had the goods.', 'Good fold by me. Keep your monster.'],
  },
  barnaby: {
    trueBluff: ['You bet THAT?! Calling you next hand!', 'Dropped my snack over pure air?!'],
    valueFlash: ['Whew, glad I folded! You had a hammer!', 'Okay, good laydown—nearly paid that!'],
  },
  vesper: {
    trueBluff: ['Flashing rags? File that under mistakes.', 'Cute stunt. Try that again on the River.'],
    valueFlash: ['Showing strength for free? Noted.', 'Clean fold on my end. Nice hand.'],
  },
  pip: {
    trueBluff: ['Not even a Jack?! Give my chips back!', 'Zero royals and you shoved?! Furious!'],
    valueFlash: ['Monster hand! Good thing I bailed!', 'Okay, fine, those cards actually hold up.'],
  },
  aldous: {
    trueBluff: ['Reckless nonsense. I won’t fold next time.', 'Fifty years here and THAT takes a pot?!'],
    valueFlash: ['Discipline rewarded. Saved my stack.', 'Knew it smelled heavy. Wise fold.'],
  },
  bramwell: {
    trueBluff: ['Bold frequency. Widening my call range.', 'Noted in ink. Won’t work twice.'],
    valueFlash: ['Sound fold confirmed. Solid hand.', 'Exact holding I put you on.'],
  },
  rocco: {
    trueBluff: ['HAHA!! Okay, war is officially on now!', 'Oh you wanna play dirty?! Watch me!'],
    valueFlash: ['Aw, you actually had it? Boring!', 'Boo! I wanted a stone-cold bluff!'],
  },
  clover: {
    trueBluff: ['Wait—you had NOTHING?! Haha, got me!', 'Bold bluff! Keeping an eye on you now!'],
    valueFlash: ['Phew! Really glad I folded that one!', 'Nice hand! Good thing I stepped aside!'],
  },
  peacock: {
    trueBluff: ['Insolent theater! Expect swift payback!', 'Bluffing ME?! Prepare for my encore!'],
    valueFlash: ['A respectable holding. Wise exit by me.', 'Hmph. Acceptable—I saved my spotlight.'],
  },
  chameleon: {
    trueBluff: ['Free data. Adjusting my calls right now.', 'You showed your gear. Thank you.'],
    valueFlash: ['Read confirmed. Clean escape.', 'Expected strength. Good laydown.'],
  },
};

export function buildPokerFlashBluffQuip(
  mascotId: MascotId,
  wasTrueBluff: boolean,
  seed = 0,
): string {
  const bank = POKER_FLASH_BLUFF_QUIPS[mascotId] ?? POKER_FLASH_BLUFF_QUIPS.barnaby;
  const pair = wasTrueBluff ? bank.trueBluff : bank.valueFlash;
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pair.length;
  return clampMobileBanterText(pair[idx] ?? pair[0]);
}

const POKER_RABBIT_HUNT_QUIPS: Readonly<
  Record<MascotId, { wouldHaveHit: string; cleanFold: string }>
> = {
  mochi: {
    wouldHaveHit: 'Folded the winner. Don’t dwell on it.',
    cleanFold: 'Smart laydown. Nothing there for you.',
  },
  barnaby: {
    wouldHaveHit: 'Ouch! Good thing you folded—my pot!',
    cleanFold: 'Hey, clean fold! Saved your stack!',
  },
  vesper: {
    wouldHaveHit: 'Painful peek. Never chase the rabbit.',
    cleanFold: 'Discipline paid off. Missed clean.',
  },
  pip: {
    wouldHaveHit: 'Brutal card! Still my pot though!',
    cleanFold: 'Total brick! Glad I scooped early!',
  },
  aldous: {
    wouldHaveHit: 'Shouldn’t have looked. Saves gray hairs.',
    cleanFold: 'Wise fold. Patience beats curiosity.',
  },
  bramwell: {
    wouldHaveHit: 'Sound fold mathematically. Brutal card.',
    cleanFold: 'Clean brick. Your fold odds held up.',
  },
  rocco: {
    wouldHaveHit: 'OHHH!! You folded the winner! HAHA!',
    cleanFold: 'Boring brick! No fireworks at all!',
  },
  clover: {
    wouldHaveHit: 'Aw man, that would’ve been huge!',
    cleanFold: 'Phew! Good fold—saved your chips!',
  },
  peacock: {
    wouldHaveHit: 'Tragic! The drama writes itself!',
    cleanFold: 'Dull card. My pressure did the work.',
  },
  chameleon: {
    wouldHaveHit: 'Ouch. That card stings a little.',
    cleanFold: 'Clean miss. Sharp fold.',
  },
};

export function buildPokerRabbitHuntQuip(
  mascotId: MascotId,
  wouldHaveHit: boolean,
): string {
  const bank = POKER_RABBIT_HUNT_QUIPS[mascotId] ?? POKER_RABBIT_HUNT_QUIPS.barnaby;
  return clampMobileBanterText(wouldHaveHit ? bank.wouldHaveHit : bank.cleanFold);
}

export function buildPokerTiltCallbackQuip(
  mascotId: MascotId,
  targetName: string,
  kind: 'tilted_call' | 'tilted_raise' | 'knockout_celebrate',
): string {
  const shortTarget = targetName.split(/\s+/)[0] || 'friend';
  if (kind === 'knockout_celebrate') {
    const lines: Record<MascotId, string> = {
      mochi: `${shortTarget}’s out of chips. One chair lighter.`,
      barnaby: `Boom!! ${shortTarget} just busted out!`,
      vesper: `${shortTarget}’s chair is empty. Who’s next?`,
      pip: `All of ${shortTarget}’s chips—cleanly vaulted!`,
      aldous: `Down a player. Slow and steady survives.`,
      bramwell: `${shortTarget} eliminated. ICM tightens now.`,
      rocco: `KNOCKOUT!! Bye-bye, ${shortTarget}!!`,
      clover: `Aw, tough bust ${shortTarget}—great game!`,
      peacock: `Exit stage left, ${shortTarget}!`,
      chameleon: `${shortTarget} is out. Adjusting to shorter table.`,
    };
    return clampMobileBanterText(lines[mascotId] ?? lines.mochi);
  }
  if (kind === 'tilted_call') {
    const lines: Record<MascotId, string> = {
      mochi: `Still remember that bluff—I’m calling.`,
      barnaby: `Not folding after that stunt! Call!`,
      vesper: `You flashed air earlier. Let’s see it.`,
      pip: `No way you’re stealing twice—call!`,
      aldous: `Fool me once. I’m looking you up.`,
      bramwell: `Adjusting for your flashed bluff—call.`,
      rocco: `Calling!! Show me another rag bluff!!`,
      clover: `Haha, gotta keep you honest—call!`,
      peacock: `Not falling for that act twice—call!`,
      chameleon: `Your bluff range is wide—easy call.`,
    };
    return clampMobileBanterText(lines[mascotId] ?? lines.barnaby);
  }
  const raiseLines: Record<MascotId, string> = {
    mochi: `Payback time—raising it right back.`,
    barnaby: `Oh I’m firing back now—raise!!`,
    vesper: `My turn to apply pressure—raise.`,
    pip: `Taking my chips back—raise!!`,
    aldous: `Enough nonsense. Putting chips in.`,
    bramwell: `Counter-adjusting your aggression—raise.`,
    rocco: `Revenge raise!! Let’s gamble!!`,
    clover: `Okay, my turn to be bold—raise!`,
    peacock: `Encore time—raising with flair!`,
    chameleon: `Punishing your loose line—raise.`,
  };
  return clampMobileBanterText(raiseLines[mascotId] ?? raiseLines.rocco);
}

export type PokerBotVsBotActionKind =
  | 'raise_at_bot'
  | 'call_bot'
  | 'fold_to_bot'
  | 'all_in_at_bot';

/**
 * Signature pair-specific Hold'em cross-talk when two seated animals clash in 6-Max
 * (zero generic "nice move!" filler, zero raw IDs, <= 52 chars, zero ellipsis!).
 */
const POKER_PAIR_ROASTS: Readonly<Record<string, readonly string[]>> = {
  'vesper:barnaby': ['Calling with crumbs on your chin, Gus?', 'Save the snack money, Gus—fold now.'],
  'bramwell:barnaby': ['Gus calls ninety percent of flops—raising.', 'Classic Gus splash. Raising for value.'],
  'mochi:barnaby': ['Quit splashing chips like water, Gus.', 'Not folding to donut crumbs, Gus.'],
  'rocco:barnaby': ['Feed me those snacks, Gus—all in!!', 'Calling you down, Gus—show the junk!!'],
  'aldous:barnaby': ['Reckless as ever, Gus. Calling.', 'Messy stack, Gus—easy call for me.'],
  'peacock:barnaby': ['Dreadfully messy stack, Gus—raise!', 'No elegance at all, Gus! Raising!'],
  'pip:barnaby': ['Slide that chip tower over, Gus!', 'Gus is leaking chips—I’m taking ’em!'],
  'chameleon:barnaby': ['Gus calls anything. Value-betting thick.', 'Easy spot against Gus—raising clean.'],
  'clover:barnaby': ['Huge splash, Gus—I’m calling!', 'Haha, love the gamble Gus—let’s go!'],

  'barnaby:vesper': ['Cleo raised?! Hold my snack—calling!', 'Ice queen’s trapping—calling anyway!'],
  'rocco:vesper': ['Cleo thinks she’s slick—re-raising!!', 'Nice icy glare, Cleo—shoving anyway!!'],
  'mochi:vesper': ['Not buying your silent act, Cleo.', 'Traps don’t scare a mule, Cleo.'],
  'bramwell:vesper': ['Cleo’s slow-play range is tight—respect.', 'Classic Cleo check-raise. Weighing odds.'],
  'peacock:vesper': ['Enough icy glares, Cleo—top THIS bet!', 'I’m stealing your scene, Cleo—raise!'],
  'chameleon:vesper': ['Two sharks in one pot, Cleo. Raising.', 'I read that trap two streets back, Cleo.'],
  'aldous:vesper': ['Cleo never raises light—saving my stack.', 'Too sharp for me, Cleo. Stepping aside.'],
  'pip:vesper': ['Betting you’re hiding Queens, Cleo!', 'Hand over that chip stack, Cleo!'],
  'clover:vesper': ['Scary raise, Cleo—still sticking in!', 'Cleo’s got the poker face on—calling!'],

  'aldous:rocco': ['Settle down, Rocco. Calling your noise.', 'Bouncing off the chair won’t win, Rocco.'],
  'vesper:rocco': ['Another manic shove, Rocco? How dull.', 'Calm down, Rocco—calling effortlessly.'],
  'bramwell:rocco': ['Rocco overbets half his rivers—call.', 'Wild sizing, Rocco. Math says call.'],
  'mochi:rocco': ['Quit bouncing on the rail, Rocco—call.', 'All noise, no weight, Rocco. Raising.'],
  'barnaby:rocco': ['Haha, let’s gamble Rocco—calling!', 'Rocco went crazy again—count me in!'],
  'peacock:rocco': ['Chaos isn’t style, Rocco—re-raise!', 'Dreadful manners, Rocco! Raising you!'],
  'chameleon:rocco': ['Predictable chaos, Rocco. Trapping you.', 'Spotted your bluff pace, Rocco—call.'],
  'clover:rocco': ['Rocco is going wild again—love it!', 'Big pile, Rocco! Gotta see what you got!'],
  'pip:rocco': ['Hands off my chip vault, Rocco!', 'No way you’re stealing this pot, Rocco!'],

  'barnaby:aldous': ['Hold up—Shelldon ACTUALLY bet?! Run!!', 'Shelldon woke up—must be pocket Aces!'],
  'rocco:aldous': ['Shelldon finally played a hand—raise!!', 'Too slow, Shelldon—stealing your pot!!'],
  'vesper:aldous': ['Shelldon put chips in? Aces or steel.', 'Rare bet from Shelldon. Careful now.'],
  'bramwell:aldous': ['Shelldon’s range is pure granite here.', 'Textbook rock bet, Shelldon. Respect.'],
  'mochi:aldous': ['Bout time you played a hand, Shelldon.', 'Two stubborn rocks—let’s clash, Shelldon.'],
  'peacock:aldous': ['A bet from Shelldon?! Front-page news!', 'At last, Shelldon joins the drama!'],
  'clover:aldous': ['Go Shelldon! Show us that monster!', 'Rooting for your big hand, Shelldon!'],
  'pip:aldous': ['Shelldon only bets pure gold—yikes!', 'Betting Shelldon’s sitting on Kings!'],
  'chameleon:aldous': ['Zero bluffs in Shelldon’s line. Noted.', 'Tightest bet on Earth, Shelldon.'],

  'vesper:peacock': ['All theater, Beau. Raising you back.', 'Save the bow for after showdown, Beau.'],
  'mochi:peacock': ['Fancy talk doesn’t beat my cards, Beau.', 'Less drama, more chips, Beau.'],
  'barnaby:peacock': ['Beau’s putting on a show—calling!', 'Fancy raise, Beau—here comes mine!'],
  'rocco:peacock': ['Stealing your spotlight, Beau—raise!!', 'Boom!! Ruined your big entrance, Beau!'],
  'bramwell:peacock': ['Beau bluffs high frequency here—call.', 'Flashy sizing, Beau—pot odds say call.'],

  'vesper:bramwell': ['Math won’t save you on this board, Hector.', 'Your odds forgot one trap, Hector.'],
  'rocco:bramwell': ['Forget the math, Hector—let’s gamble!!', 'Messing up your chart, Hector—raise!!'],
  'barnaby:bramwell': ['Hector’s counting outs—I’m trusting gut!', 'Stop doing math at me, Hector—call!'],
  'chameleon:bramwell': ['Textbooks are readable, Hector. Raising.', 'Adjusting past your odds, Hector.'],

  'vesper:mochi': ['Stubbornness gets expensive, Hank.', 'Keep digging in, Hank—I’ll collect.'],
  'barnaby:mochi': ['Hank won’t budge—guess I’m shoving!', 'Stubborn as ever, Hank—calling!'],
  'rocco:mochi': ['Can’t bully ME off this pot, Hank!!', 'Re-raising the big stack, Hank!!'],

  'vesper:chameleon': ['Stop mirroring my tempo, Camille.', 'Cute mimicry, Camille—raising back.'],
  'bramwell:chameleon': ['Adapting to your adaptation, Camille.', 'Sharp line, Camille—pot odds hold.'],
  'rocco:chameleon': ['Try reading pure chaos, Camille!!', 'Can’t mirror random, Camille—raise!!'],

  'barnaby:pip': ['Sorry Glimmer, keeping my chip stack!', 'She’s hunting Kings again—calling!'],
  'vesper:pip': ['Broadways missed this board, Glimmer.', 'Face cards don’t always hold, Glimmer.'],
  'rocco:pip': ['No royals on this flop, Glimmer—raise!!', 'Taking your chip tower, Glimmer!!'],

  'barnaby:clover': ['Sunny’s tail is wagging—uh oh!', 'Sorry buddy, gotta call you, Sunny!'],
  'vesper:clover': ['Your face gives everything away, Sunny.', 'Honest bet, Sunny. Stepping clear.'],
  'rocco:clover': ['Haha, love ya Sunny—raising anyway!!', 'Not letting you limp free, Sunny!!'],
};

const recentBotVsBotQuips = new Map<string, string>();

/**
 * Generates crisp, species-accurate Bot-vs-Bot 6-Max Hold'em cross-talk addressing
 * the exact opposing animal by canonical first name (`<= 52 chars`, zero ellipsis!).
 */
export function buildPokerBotVsBotQuip(
  speakerMascot: MascotId,
  targetMascot: MascotId,
  actionKind: PokerBotVsBotActionKind,
  seed = 0,
): string {
  const targetFirst = getMascotDef(targetMascot).name.split(/\s+/)[0] || 'friend';
  const pairKey = `${speakerMascot}:${targetMascot}`;
  const customPair = POKER_PAIR_ROASTS[pairKey];

  const fallbackByAction: Record<PokerBotVsBotActionKind, readonly string[]> = {
    raise_at_bot: [
      `Back off my pot, ${targetFirst}—raising!`,
      `Not backing down from ${targetFirst}—raise!`,
      `Your turn to sweat, ${targetFirst}!`,
    ],
    call_bot: [
      `Not folding to ${targetFirst}—call!`,
      `Show me what you got, ${targetFirst}!`,
      `Keeping ${targetFirst} honest—calling!`,
    ],
    fold_to_bot: [
      `Keep it this time, ${targetFirst}.`,
      `Too steep from ${targetFirst}—I’m out.`,
      `Smart bet, ${targetFirst}—saving chips.`,
    ],
    all_in_at_bot: [
      `All in right at you, ${targetFirst}!`,
      `Stack’s in the middle, ${targetFirst}!`,
      `Call for it all, ${targetFirst}!`,
    ],
  };

  const pool =
    customPair && actionKind !== 'fold_to_bot'
      ? [...customPair, ...fallbackByAction[actionKind]]
      : fallbackByAction[actionKind];
  const prev = recentBotVsBotQuips.get(pairKey);
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  let chosen = pool[idx] ?? pool[0];
  if (chosen === prev && pool.length > 1) {
    chosen = pool[(idx + 1) % pool.length];
  }
  recentBotVsBotQuips.set(pairKey, chosen);
  return clampMobileBanterText(chosen);
}

const BLACKJACK_PRE_DEAL_GREETINGS: Readonly<Record<MascotId, readonly [string, string]>> = {
  barnaby: [
    'Fresh shoe! Stack your chips and let it ride!',
    'Bet big—this shoe feels warm already!',
  ],
  vesper: [
    'My chips are in. Let’s see how bold you feel.',
    'Chips on the felt first, darling. Beat the house.',
  ],
  bramwell: [
    'Fresh shoe, count’s zero. What’s your bet?',
    'My stake is down. Let’s test the house.',
  ],
  mochi: [
    'Put your chips down. Shoe ain’t dealing itself.',
    'Pick a bet and stick to it. Let’s go.',
  ],
  clover: [
    'Fresh shoe! Pick your chips—good luck!',
    'Ready when you are! Set your wager!',
  ],
  pip: [
    'Stack those chips! Fresh shoe awaits!',
    'Place a bet—hunting Blackjack right off the top!',
  ],
  aldous: [
    'No rush. Set a sensible wager first.',
    'Fresh shoe. Patience starts with the bet.',
  ],
  rocco: [
    'Throw some chips down! Let’s crack this shoe!',
    'Bet something spicy—fresh shoe incoming!',
  ],
  peacock: [
    'Place a wager worthy of the spotlight.',
    'Set your chips, darling. Curtain rises on Deal.',
  ],
  chameleon: [
    'Fresh shoe. Observing your opening bet size.',
    'Wager first. Cards come second.',
  ],
};

/**
 * Species-voiced pre-deal Blackjack wagering greeting (`<= 52 chars`, zero card references!)
 * used strictly during `phase === 'betting'` before any cards are on the felt (`BUG-VS1-07B`).
 */
export function buildBlackjackPreDealGreeting(mascotId: MascotId, seed = 0): string {
  const pool = BLACKJACK_PRE_DEAL_GREETINGS[mascotId] ?? BLACKJACK_PRE_DEAL_GREETINGS.vesper;
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  return clampMobileBanterText(pool[idx] ?? pool[0]);
}

const BLACKJACK_CARDS_LIVE_QUIPS: Readonly<Record<MascotId, readonly [string, string]>> = {
  mochi: [
    'Cards are down. Don’t get cute against a ten.',
    'Cards are out—play the total, not your gut.',
  ],
  barnaby: [
    'Cards are live! Nobody bust before dessert!',
    'Two cards down—I’m already tempted to double.',
  ],
  vesper: [
    'Cards are out. Let’s see what the house hid.',
    'Live cards at last. Try not to panic on sixteen.',
  ],
  pip: [
    'Cards are out! Keep those face cards coming!',
    'Live deal—save a Blackjack for my side!',
  ],
  aldous: [
    'Cards are dealt. Respect the dealer’s upcard.',
    'Two cards each—no heroes, just clean math.',
  ],
  bramwell: [
    'Upcard’s showing. Count the tens, stay calm.',
    'Cards are live—let the basic odds guide you.',
  ],
  rocco: [
    'Cards are live! Somebody double on twelve!',
    'Live deal! I dare you to split face cards!',
  ],
  clover: [
    'Cards are out! Rooting for a table sweep!',
    'Live hand! Hope we both catch twenty-one!',
  ],
  peacock: [
    'Cards are live—time to play with some nerve.',
    'Dealt cleanly. Now let’s put on a clinic.',
  ],
  chameleon: [
    'Cards are out. Watch the dealer’s corner.',
    'Live felt. Read the upcard before you blink.',
  ],
};

/**
 * `[BUG-RM1-08B]` Post-deal Blackjack tablemate quip emitted the moment cards hit the felt,
 * cleanly preempting stale betting-phase `"Place your wager"` greetings (`<= 52` chars, zero ellipsis).
 */
export function buildBlackjackCardsLiveQuip(mascotId: MascotId, seed = 0): string {
  const pool = BLACKJACK_CARDS_LIVE_QUIPS[mascotId] ?? BLACKJACK_CARDS_LIVE_QUIPS.vesper;
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  return clampMobileBanterText(pool[idx] ?? pool[0]);
}

export type SeatDepartureQuipReason = 'poker_bust_out' | 'old_maid_safe_out';

const SEAT_DEPARTURE_QUIPS: Readonly<
  Record<MascotId, Readonly<Record<SeatDepartureQuipReason, readonly [string, string]>>>
> = {
  barnaby: {
    poker_bust_out: [
      'Zero chips left. Heading for the snack bar.',
      'Busted out! Save my chair and my pretzels.',
    ],
    old_maid_safe_out: [
      'Empty hand! Zero Queens, maximum snacks!',
      'Clean exit! Have fun with that spade Queen!',
    ],
  },
  vesper: {
    poker_bust_out: [
      'Empty stack. Enjoy the table while I’m gone.',
      'Done here. Don’t spend my chips in one orbit.',
    ],
    old_maid_safe_out: [
      'Hands clean. Good luck with what’s left.',
      'All paired out. Try not to draw the Queen.',
    ],
  },
  bramwell: {
    poker_bust_out: [
      'Math held; the river didn’t. Good table.',
      'Out of clay. I’ll remember that river card.',
    ],
    old_maid_safe_out: [
      'Safely clear. May the odds favor the brave.',
      'Zero cards left. Watching the endgame unfold.',
    ],
  },
  mochi: {
    poker_bust_out: [
      'Stack’s gone, stubbornness isn’t. See ya.',
      'Busted flat. Next buy-in’s on my terms.',
    ],
    old_maid_safe_out: [
      'Out safe. Ain’t touching that Queen tonight.',
      'Clear of the deck. Fight over her yourselves.',
    ],
  },
  clover: {
    poker_bust_out: [
      'All out! Rooting for you guys from the rail!',
      'Busted! Still had the best seat in the room!',
    ],
    old_maid_safe_out: [
      'Whew, I’m safe! Don’t get stuck with her!',
      'All paired up! Cheering from the safe bench!',
    ],
  },
  pip: {
    poker_bust_out: [
      'Cleaned out! Not one chip left in the pile!',
      'Busted! Someone pocketed all my lucky Kings!',
    ],
    old_maid_safe_out: [
      'Clear and free! Kept every Queen off my rail!',
      'Empty hand! Left the hot potato on the felt!',
    ],
  },
  aldous: {
    poker_bust_out: [
      'Even granite runs dry eventually. Good game.',
      'Out of chips. Time to stretch my legs anyway.',
    ],
    old_maid_safe_out: [
      'Out safe and unhurried. Just how I like it.',
      'Paired out clean. Patience dodges the Queen.',
    ],
  },
  rocco: {
    poker_bust_out: [
      'Broke in record time! Worth every shove!',
      'Zero chips! Catch me heckling from the rail!',
    ],
    old_maid_safe_out: [
      'I’m out! Left the Queen ticking for y’all!',
      'Safe exit! Somebody’s about to scream!',
    ],
  },
  peacock: {
    poker_bust_out: [
      'Exiting early—the lighting dropped anyway.',
      'Out of chips, never out of style. Curtain call!',
    ],
    old_maid_safe_out: [
      'Flawless exit! Zero Queens touch this star!',
      'Cleared in style! Enjoy the final act!',
    ],
  },
  chameleon: {
    poker_bust_out: [
      'Stack zeroed. Blending into the rail now.',
      'Busted cleanly. Watching the rest from shade.',
    ],
    old_maid_safe_out: [
      'Zero cards. Vanishing before the Queen lands.',
      'Out cleanly. Observing the final bluff now.',
    ],
  },
};

/**
 * Crisp species-voiced exit quip (`<= 52 chars`, zero ellipsis, zero AI filler) emitted when
 * a rival busts out (`$0` Hold'em) or clears out safely (Old Maid) and physically vacates their chair.
 */
export function buildSeatDepartureQuip(
  mascotId: MascotId,
  reason: SeatDepartureQuipReason,
  seed = 0,
): string {
  const pool = SEAT_DEPARTURE_QUIPS[mascotId]?.[reason] ?? SEAT_DEPARTURE_QUIPS.vesper[reason];
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  return clampMobileBanterText(pool[idx] ?? pool[0]);
}

const GOFISH_PUBLIC_MEMORY_TRAP_QUIPS: Readonly<
  Record<MascotId, readonly [string, string]>
> = {
  mochi: [
    'Fair—I told the whole table about {rankPlural}.',
    'Should’ve kept quiet about those {rankPlural}.',
  ],
  barnaby: [
    'Wait—I asked for {rankPlural} two turns ago!',
    'Note to self: stop advertising my {rankPlural}.',
  ],
  vesper: [
    'You logged my {rankPlural} ask. Annoying.',
    'Using my own {rankPlural} ask against me? Cute.',
  ],
  pip: [
    'Hey! Forget I ever mentioned {rankPlural}!!',
    'I advertised my own {rankPlural}?! Rookie move!',
  ],
  aldous: [
    'Sharp memory on those {rankPlural}. Well caught.',
    'Caught me off my own {rankPlural} ask. Fair.',
  ],
  bramwell: [
    'Touché—you tracked my {rankPlural} ask cleanly.',
    'My own public {rankPlural} ask came to collect.',
  ],
  rocco: [
    'You ACTUALLY remembered my {rankPlural} ask?!',
    'My own big mouth just cost me {rankPlural}!!',
  ],
  clover: [
    'Oops—I literally told you I had {rankPlural}!!',
    'Haha, you remembered my {rankPlural} ask! Fair!',
  ],
  peacock: [
    'Eavesdropping on my {rankPlural} ask?! Rude!',
    'How gauche—using my own {rankPlural} cue!',
  ],
  chameleon: [
    'Clean recall on my {rankPlural} ask. Noted.',
    'You tracked my public {rankPlural} ask. Sharp.',
  ],
};

const GOFISH_MEMORY_TRAP_BYSTANDER_ROASTS: Readonly<Record<MascotId, string>> = {
  mochi: 'Blabbed on {rankPlural}, paid up, {victim}.',
  barnaby: 'Haha!! {victim} gave away those {rankPlural}!',
  vesper: '{victim} practically mailed you {rankPlural}.',
  pip: 'Ha! {victim} advertised {rankPlural} for free!',
  aldous: 'Loose lips cost {victim} those {rankPlural}.',
  bramwell: 'Public recall beat {victim} on {rankPlural}.',
  rocco: 'HAHA!! {victim} snitched on their {rankPlural}!',
  clover: 'Nice memory catching {victim}’s {rankPlural}!',
  peacock: 'Tragic! {victim} announced {rankPlural} aloud!',
  chameleon: '{victim} forgot everyone heard {rankPlural}.',
};

/**
 * Q14: Strictly public-memory Go Fish callout (`<= 52` chars, zero ellipsis, zero hidden-card peeking!)
 * fired when Hero catches a rival using the exact rank that rival publicly asked for earlier.
 */
export function buildGoFishPublicMemoryTrapQuip(
  victimMascot: MascotId,
  rank: Rank,
  seed = 0,
): string {
  const pool =
    GOFISH_PUBLIC_MEMORY_TRAP_QUIPS[victimMascot] ?? GOFISH_PUBLIC_MEMORY_TRAP_QUIPS.barnaby;
  const idx = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % pool.length;
  const rankPlural = getRankPluralLabel(rank);
  const raw = (pool[idx] ?? pool[0]).replace(/\{rankPlural\}/g, rankPlural);
  return clampMobileBanterText(raw);
}

/**
 * Q14: 3P/4P Go Fish bystander roast (`<= 52` chars, zero ellipsis) mocking a rival who just got
 * caught red-handed from their own earlier public rank ask.
 */
export function buildGoFishMemoryTrapBystanderRoast(
  bystanderMascot: MascotId,
  victimName: string,
  rank: Rank,
): string {
  const tpl =
    GOFISH_MEMORY_TRAP_BYSTANDER_ROASTS[bystanderMascot] ??
    GOFISH_MEMORY_TRAP_BYSTANDER_ROASTS.vesper;
  const shortVictim = shortFirstName(sanitizeTargetName(victimName));
  const rankPlural = getRankPluralLabel(rank);
  const raw = tpl
    .replace(/\{victim\}/g, shortVictim)
    .replace(/\{rankPlural\}/g, rankPlural);
  return clampMobileBanterText(raw);
}
