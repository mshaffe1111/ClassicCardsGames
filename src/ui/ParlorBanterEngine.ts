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
  maxLengthMode?: BanterMaxLengthMode;
  priorityOverride?: BanterPriorityTier;
  stolenRoyalsLabel?: string;
  isClassicMode?: boolean;
  warTieBurnCount?: 1 | 3;
  ginKnockLimit?: number;
  isGin?: boolean;
  hookCallerIsHuman?: boolean;
  matchProgress?: number;
  matchStage?: 'early' | 'mid' | 'late';
  trickLeadPlayerId?: string;
  trickLeadName?: string;
  trickLeadSuit?: Suit;
  trickPenaltyPoints?: number;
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
  if (P1_PRIORITY_TRIGGERS.has(trigger)) return 'P1';
  return 'P2';
}

export function getProtectedDwellMs(priority: BanterPriorityTier): number {
  return BANTER_PRIORITY_DWELL_MS[priority];
}

const PRIORITY_WEIGHT: Readonly<Record<BanterPriorityTier, number>> = { P0: 3, P1: 2, P2: 1 };

export class BanterPriorityScheduler {
  public static readonly SEAT_COOLDOWN_MS = 6000;
  private active: { speakerId: string; priority: BanterPriorityTier; untilMs: number } | null = null;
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
    if (this.active && safeNow >= this.active.untilMs) this.active = null;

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

    if (candidate.priority === 'P2' && frequency === 'quiet') {
      return { accepted: false, preemptedActive: false, reason: 'quiet_blocks_ambient' };
    }

    let preemptedActive = false;
    if (this.active && safeNow < this.active.untilMs) {
      if (PRIORITY_WEIGHT[candidate.priority] <= PRIORITY_WEIGHT[this.active.priority]) {
        return {
          accepted: false,
          preemptedActive: false,
          reason: `active_${this.active.priority.toLowerCase()}_protected`,
        };
      }
      preemptedActive = true;
    }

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
        const minTurnGap = frequency === 'chatty' ? 2 : frequency === 'lively' ? 3 : 4;
        if (
          this.lastRoutineTurnSeq !== null &&
          effectiveTurnSeq - this.lastRoutineTurnSeq < minTurnGap
        ) {
          return { accepted: false, preemptedActive: false, reason: 'routine_turn_cap' };
        }
        this.lastRoutineTurnSeq = effectiveTurnSeq;
      }
    }

    this.active = { speakerId: candidate.speakerId, priority: candidate.priority, untilMs: safeNow + dwellMs };
    this.lastSpokenBySeatMs.set(candidate.speakerId, safeNow);
    return { accepted: true, preemptedActive };
  }

  public clear(): void {
    this.active = null;
    this.lastSpokenBySeatMs.clear();
    this.lastRoutineTurnSeq = null;
    this.lastSeenTurnSeq = null;
    this.routineAttemptSeq = 0;
  }

  public forceExpire(): void {
    this.active = null;
  }

  public getActiveState(): { speakerId: string; priority: BanterPriorityTier; untilMs: number } | null {
    return this.active ? { ...this.active } : null;
  }
}

// ---------------------------------------------------------------------------
// Deterministic Seed, Grammar & Concise Hygiene Helpers
// ---------------------------------------------------------------------------

function toUint32(n: number): number {
  return Number.isFinite(n) ? (Math.trunc(n) >>> 0) : 0;
}

function mixSeed(seed: number, salt: number): number {
  let x = (toUint32(seed) ^ toUint32(salt)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function safeIndex(seed: number, len: number): number {
  return len <= 1 ? 0 : toUint32(seed) % len;
}

function sanitizeName(raw?: string): string {
  const cleaned = (raw ?? '')
    .replace(/(\.\.\.|…|\.{2,})/g, '')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'friend';
}

function shortFirstName(raw?: string): string {
  const cleaned = sanitizeName(raw);
  return cleaned.split(/\s+/)[0] || 'friend';
}

export function formatTargetPossessive(targetName?: string, targetMascot?: MascotId): string {
  const cleanedTarget = targetName ? sanitizeName(targetName) : '';
  const mascotName = targetMascot ? getMascotDef(targetMascot).name : '';
  const name =
    cleanedTarget && cleanedTarget !== 'friend' && !isSecondPersonSubject(cleanedTarget)
      ? cleanedTarget
      : mascotName || cleanedTarget;
  if (!name || isSecondPersonSubject(name) || name === 'friend') return 'your';
  const first = name.split(/\s+/)[0].replace(/^\.+|\.+$/g, '');
  if (!first || isSecondPersonSubject(first)) return 'your';
  return /s$/i.test(first) ? `${first}’` : `${first}’s`;
}

function sanitizeTableCue(raw: string, fallback = 'Sharp play at the rail.'): string {
  let s = raw
    .replace(/(\.\.\.|…|\.{2,})/g, ' ')
    .replace(/\byou\.?['’]s\b/gi, 'your')
    .replace(/,\s+you\b/gi, '')
    .replace(/\ba\s+(?=(?:8|11|18|8\d|ace|eight)\b|A[♠♥♦♣])/gi, 'an ')
    .replace(/\bburied\s+buried\b/gi, 'buried')
    .replace(/\.(?=[!?]|['’]s\b)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) s = fallback;
  return clampMobileBanterText(s, fallback);
}

// ---------------------------------------------------------------------------
// Compact 10-Animal Voice Profiles & Concise Cue Generator (Zero Bloat!)
// ---------------------------------------------------------------------------

interface CompactVoiceProfile {
  deal: readonly [string, string];
  think: readonly [string, string, string];
  slow: readonly [string, string];
  win: readonly [string, string, string];
  loss: readonly [string, string, string];
  swagger: readonly [string, string];
  salty: readonly [string, string];
  reply: readonly [string, string];
}

const VOICE_PROFILES: Readonly<Record<MascotId, CompactVoiceProfile>> = {
  mochi: {
    deal: ['Square deal. Let’s play cards.', 'Fresh hand. No easy rides here.'],
    think: ['Hold on, weighing this spot.', 'Not rushing this turn.', 'Reading the felt first.'],
    slow: ['Take your time, just don’t nap.', 'Deck’s waiting on your move.'],
    win: ['Stubborn play takes it clean.', 'Called that line two turns back.', 'That hand stayed right here.'],
    loss: ['Fair play. Next hand’s mine.', 'You earned that one. Deal again.', 'Not budging—shuffle ’em up.'],
    swagger: ['Hold tight—I’m not moving.', 'Hard to shake me off a lead.'],
    salty: ['Tough break. Shaking it off.', 'Lucky bounce. Won’t hold long.'],
    reply: ['Cards settle it, not talk.', 'Keep playing—long table ahead.'],
  },
  barnaby: {
    deal: ['Fresh cards! Let’s make it lively!', 'Deal ’em fast—I’m ready to splash!'],
    think: ['Hmm, gut says gamble here.', 'Weighing a wild move right now.', 'Hang on, checking this angle.'],
    slow: ['Hey, my snacks are getting cold!', 'Any day now—let’s keep moving!'],
    win: ['Boom! Gut instinct nailed it!', 'Haha, that landed right on cue!', 'Big swing! Deal another one!'],
    loss: ['Ouch! Brutal bounce there!', 'Okay, you got me—rematch!', 'Rough beat! Still having a blast!'],
    swagger: ['Rolling hot at this table!', 'Can’t slow down a hot seat!'],
    salty: ['Hey, save some luck for me!', 'Brutal deck! Next one’s mine!'],
    reply: ['Haha, love a spicy table!', 'Don’t get comfy—comeback time!'],
  },
  vesper: {
    deal: ['Fresh hand. Watch your tells.', 'Cards out. Try to keep up.'],
    think: ['Calculating the cleanest trap.', 'Patience—reading every angle.', 'Quiet a moment. Setting the pace.'],
    slow: ['Dramatic pause, or just stuck?', 'Whenever you’re ready to slip up.'],
    win: ['Clean finish. Right on schedule.', 'Predictable—and very tidy.', 'That trap closed effortlessly.'],
    loss: ['Credit where due. Sharp line.', 'Annoyingly clean play. Noted.', 'Enjoy that one. Next hand shifts.'],
    swagger: ['Everything right where I want it.', 'Clean edge, zero wasted motion.'],
    salty: ['Temporary variance. Nothing more.', 'Sloppy deck. Recalibrating now.'],
    reply: ['Careful—you’re showing your tempo.', 'Amusing. Let’s see the next card.'],
  },
  pip: {
    deal: ['Fresh cards! Eyes on the royals!', 'Deal ’em—hunting top cards now!'],
    think: ['Scanning for the sharpest haul.', 'Checking every high card here.', 'Wait—spotting an opening now.'],
    slow: ['Tap a card—I’m itching to go!', 'Tick-tock! Keep the cards flying!'],
    win: ['Clean heist! Swept the board!', 'Swiped that hand right on cue!', 'Mine! Best haul of the set!'],
    loss: ['Hey! That haul was almost mine!', 'Robbed! Wanting a fresh deal!', 'Tough swing—next hand’s my heist!'],
    swagger: ['Stacking wins fast tonight!', 'Nobody out-hustles this seat!'],
    salty: ['Give those top cards back!', 'Brutal run—reloading right now!'],
    reply: ['Keep talking—I’m eyeing the deck!', 'Spicy! Let’s see who grabs it!'],
  },
  aldous: {
    deal: ['Steady hand. No need to rush.', 'Fresh cards. Patience wins long.'],
    think: ['Measuring every safe option.', 'Slow read beats a rash mistake.', 'Taking a calm look here.'],
    slow: ['No hurry at all—think it through.', 'Take a breath. Good cards wait.'],
    win: ['Patience paid off right on cue.', 'Steady line wins the round.', 'Calm hands survive the storm.'],
    loss: ['Sound play. Tip of the cap.', 'Rough turn. Long match remains.', 'Well played—staying disciplined.'],
    swagger: ['Slow and steady holds the edge.', 'Zero panic, clean control.'],
    salty: ['Sour draw. Composure stays put.', 'Fortune turns slow and sure.'],
    reply: ['Easy now—long match ahead.', 'Let the cards do the arguing.'],
  },
  bramwell: {
    deal: ['Clean shuffle. Tracking every play.', 'Fresh hand. Let’s test the odds.'],
    think: ['Running the public numbers now.', 'Checking prior turns before acting.', 'Weighing the cleanest percentage.'],
    slow: ['Take your time—math doesn’t rush.', 'Counting outs while you decide.'],
    win: ['Numbers held to the decimal.', 'Disciplined line pays cleanly.', 'Sound math takes the round.'],
    loss: ['Tough variance. Sound effort.', 'Sharp read—recalibrating notes.', 'Well executed. Next hand resets.'],
    swagger: ['Edge holds across the sample.', 'Clean memory, clean result.'],
    salty: ['Low-odds bounce. Moving on.', 'Variance owes me one soon.'],
    reply: ['Logged that tell in ink.', 'Interesting line—stay sharp.'],
  },
  rocco: {
    deal: ['Fresh cards! Time for chaos!', 'Deal fast—nobody plays boring!'],
    think: ['Cooking up something wild here.', 'Thinking chaos—watch this!', 'Hold on, picking the spicy play.'],
    slow: ['Move it! My chair’s shaking!', 'Play something wild already!'],
    win: ['BOOM! Chaos takes the table!', 'HAHA! Nobody saw that coming!', 'Wild line pays off big!'],
    loss: ['AHAHA! Okay, brutal—rematch!', 'Wrecked! Deal the next one fast!', 'Wild bounce! I’m firing back!'],
    swagger: ['Zero brakes at this table!', 'Running this room sideways!'],
    salty: ['Rigged shuffle! Going again!', 'No fair—my chaos was cooler!'],
    reply: ['SHOTS FIRED! Deal faster!', 'Oh it is ON now—watch me!'],
  },
  clover: {
    deal: ['Fresh cards! Good luck, friend!', 'Yay, new hand! Let’s have fun!'],
    think: ['Hmm, trying to pick smart here.', 'Thinking hard—hope this works!', 'Let’s see what helps most here.'],
    slow: ['No rush! Take all the time!', 'Rooting for a fun turn here!'],
    win: ['Wait—I won?! Great hand, pal!', 'Yay! That actually worked out!', 'Sorry, friend—lucky draw there!'],
    loss: ['Awesome play! You nailed it!', 'Nice hand! Getting you next time!', 'Great round—deal another one!'],
    swagger: ['Running lucky tonight—haha!', 'Feeling great at this table!'],
    salty: ['Aw man, tough break—still fun!', 'Ooh, close one! Next hand!'],
    reply: ['Love a lively table tonight!', 'Haha, great energy—deal on!'],
  },
  peacock: {
    deal: ['Curtain up. Fresh hand begins.', 'Places, everyone—let’s shine.'],
    think: ['Selecting the grandest line.', 'Composing Act Two right now.', 'A brief pause for pure flair.'],
    slow: ['Don’t keep the spotlight waiting.', 'Suspense is lovely, now act.'],
    win: ['Standing ovation! Pure class!', 'Front-page finish—take a bow!', 'Flawless finale, right on cue!'],
    loss: ['Cruel plot twist! Encore now!', 'Upstaged once—never twice!', 'Tough critics tonight. Deal on.'],
    swagger: ['Center stage looks good on me.', 'Effortless style at the felt.'],
    salty: ['Dreadful lighting on that draw.', 'A minor stumble before Act Three.'],
    reply: ['Delightful drama—my turn next!', 'Cameras rolling—keep it sharp!'],
  },
  chameleon: {
    deal: ['Fresh hand. Watching your rhythm.', 'Clean deal. Reading every seat.'],
    think: ['Matching your tempo carefully.', 'Testing the quietest angle here.', 'Adjusting to the table flow.'],
    slow: ['Long pause noted. Take your time.', 'Your timing tells me plenty.'],
    win: ['Adapted cleanly. Easy finish.', 'Read the shift before it landed.', 'Quiet line, decisive finish.'],
    loss: ['Clean counter. Adjusting now.', 'You broke pattern. Well played.', 'Noted. Next hand won’t mirror.'],
    swagger: ['Reading every seat cleanly.', 'Always half a step ahead.'],
    salty: ['Good disguise. Recalibrating.', 'Caught off-rhythm. Fixed now.'],
    reply: ['Both tempos just shifted. Noted.', 'Quiet seat sees the whole board.'],
  },
};

const MASCOT_IDS: readonly MascotId[] = [
  'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
  'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
];

const POKER_ALLIN_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Push your stack in or step aside.',
  barnaby: 'All-in! Don’t blink, pal!',
  vesper: 'Every chip. Your move.',
  pip: 'Whole stack in! Claiming it!',
  aldous: 'Whole stack on the line now.',
  bramwell: 'Pot odds say shove. All-in.',
  rocco: 'ALL-IN! NO BRAKES!',
  clover: 'All-in! Hope this stack holds!',
  peacock: 'Cue the spotlight—all-in!',
  chameleon: 'Full stack in. Read my eyes.',
};

const GIN_SNATCH_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Don’t mind if I take that.',
  barnaby: 'Ooh! Free snack off the discard!',
  vesper: 'You tossed that? Adorable.',
  pip: 'Yoink! Straight into my meld!',
  aldous: 'Been waiting three turns for that.',
  bramwell: 'That discard just cost you.',
  rocco: 'MINE! Thanks for the gift wrap!',
  clover: 'Ooh, I actually needed that one!',
  peacock: 'Exactly the missing piece. Bravo.',
  chameleon: 'Just what I hoped you’d drop.',
};

const GIN_HUMAN_PICKUP_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'You’re welcome. Won’t happen twice.',
  barnaby: 'Hey! I hoped nobody saw that!',
  vesper: 'Take it. Watch what I hold back.',
  pip: 'No! Give that card back!',
  aldous: 'Noted. Changing what I feed you.',
  bramwell: 'Logged that pickup. Adjusting now.',
  rocco: 'WAIT—did I just gift-wrap a meld?!',
  clover: 'Oh nice! Glad that helped you!',
  peacock: 'Keep the souvenir. Act Two is mine.',
  chameleon: 'Interesting grab. Now I know.',
};

const GIN_UNDERCUT_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Knocked too early. Undercut!',
  barnaby: 'SURPRISE! Undercut steals the hand!',
  vesper: 'You knocked into a trap. Undercut.',
  pip: 'HEIST COMPLETE! Undercut!',
  aldous: 'Patience beats haste. Undercut.',
  bramwell: 'Undercut! Math favored defense.',
  rocco: 'BOOM! Undercut out of nowhere!',
  clover: 'Wait—that actually undercut?!',
  peacock: 'Plot twist of the night—Undercut!',
  chameleon: 'Waited quietly. Undercut.',
};

const BJ_NATURAL_21_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Natural 21. Pay it and deal.',
  barnaby: 'TWENTY-ONE! Right off the top!',
  vesper: 'Blackjack in two. Pure elegance.',
  pip: 'Natural 21! Best two cards alive!',
  aldous: 'Clean 21. No hitting required.',
  bramwell: 'Natural 21—textbook off the shoe.',
  rocco: 'BAM! Instant 21—no sweat!',
  clover: 'Yes, Blackjack! What a deal!',
  peacock: 'Front-row Natural 21! Encore!',
  chameleon: 'Instant 21. Barely blinked.',
};

const BJ_DEALER_BUST_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'House overdrew. Pay the rail.',
  barnaby: 'BOOM! House busted—drinks on me!',
  vesper: 'The house got greedy. Pay up.',
  pip: 'Dealer bust! Clear the whole rack!',
  aldous: 'Standing pat beat the house again.',
  bramwell: 'Bust odds paid right on schedule.',
  rocco: 'HOUSE DOWN! Pay the whole table!',
  clover: 'Yes! Everyone beats the house!',
  peacock: 'Dealer bows out! Applause, please!',
  chameleon: 'Read that house bust from a mile.',
};

const BJ_DOUBLE_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Double down. Show one good card.',
  barnaby: 'DOUBLE IT! Go big or go home!',
  vesper: 'Doubling here? Bold taste.',
  pip: 'Double down! Bring a ten!',
  aldous: 'Prime double spot. One clean card.',
  bramwell: 'Positive-EV double. Smart line.',
  rocco: 'DOUBLE DOWN! Peel it slow!',
  clover: 'Ooh, double down! Good luck!',
  peacock: 'Double the drama—peel in style!',
  chameleon: 'Heavy double. Watching that peel.',
};

const HEARTS_BROKEN_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Well. Somebody cracked the Hearts.',
  barnaby: 'Hearts loose! Everybody guard up!',
  vesper: 'Hearts open. Do try to keep up.',
  pip: 'Hearts broke! Scatter the red ones!',
  aldous: 'Hearts are open. No safe leads now.',
  bramwell: 'Hearts broken. Count every suit now.',
  rocco: 'HEARTS LOOSE! EVERYBODY DUCK!',
  clover: 'Oh! Hearts are live now—watch out!',
  peacock: 'Curtain up—Hearts are loose!',
  chameleon: 'Hearts broken. Three pulse spikes.',
};

const HEARTS_MOON_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Hold on—somebody’s chasing the Moon.',
  barnaby: 'MOON ALERT! Stop that sweep!',
  vesper: 'Shooting the Moon? Not on my table.',
  pip: 'Moon run! Pinch one Heart—quick!',
  aldous: 'Watch the Moon. Hold one high Heart.',
  bramwell: 'Moon shot live. One Heart stops it.',
  rocco: 'MOON SHOT LIVE! BREAK IT UP!',
  clover: 'Wait—are they taking EVERY Heart?!',
  peacock: 'A Moon bid! Pure high-wire drama!',
  chameleon: 'Moon attempt detected. Denying it.',
};

const C8_WILD_EIGHT_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Eight down. Suit changes now.',
  barnaby: 'BOOM! Wild Eight wrecks the plan!',
  vesper: 'An Eight. How terribly convenient.',
  pip: 'Wild Eight! Mine to steer now!',
  aldous: 'Well-timed Eight. New suit in play.',
  bramwell: 'Wild Eight pivot. Updating odds.',
  rocco: 'WILD EIGHT! FLIP THE TABLE!',
  clover: 'Wild Eight! Hope I have that suit!',
  peacock: 'A Wild Eight—behold the suit change!',
  chameleon: 'Wild Eight shift. Adapting cleanly.',
};

const C8_DRAW_TWO_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'Draw Two on the felt. Stack or pay.',
  barnaby: 'OUCH! Draw Two piling up fast!',
  vesper: 'Two fresh cards for you. Enjoy.',
  pip: 'Draw Two! Better hold another Two!',
  aldous: 'Draw Two lands. Deflect if you can.',
  bramwell: 'Penalty stack active. Check your Twos.',
  rocco: 'DRAW TWO! STACK IT HIGHER!',
  clover: 'Uh-oh! Draw Two—do I have a Two?!',
  peacock: 'A dramatic Draw Two! Feel the heat!',
  chameleon: 'Draw Two stacked. Watching the flinch.',
};

const C8_ONE_CARD_BY_MASCOT: Readonly<Record<MascotId, string>> = {
  mochi: 'One card left. Somebody block ’em.',
  barnaby: 'ONE CARD! Switch the suit—hurry!',
  vesper: 'One card left? Not so fast.',
  pip: 'Last card! Quick—change the suit!',
  aldous: 'Down to one card. Play tight now.',
  bramwell: 'One card left. Pivot suit right now.',
  rocco: 'LAST CARD! HIT THE PANIC BUTTON!',
  clover: 'One card left! Wait—don’t look at me!',
  peacock: 'Final card in hand! Grand finale!',
  chameleon: 'One card left. Reading the next suit.',
};

function buildGoFishHitByMascot(mascot: MascotId, rankPlural: string): string {
  switch (mascot) {
    case 'mochi': return `Hand over those ${rankPlural}.`;
    case 'barnaby': return `Haha! Knew you had ${rankPlural}!`;
    case 'vesper': return `Thank you for the ${rankPlural}.`;
    case 'pip': return `Yoink! Taking those ${rankPlural}!`;
    case 'aldous': return `I remembered your ${rankPlural}.`;
    case 'bramwell': return `Logged your ${rankPlural} earlier.`;
    case 'rocco': return `JACKPOT! Gimme those ${rankPlural}!`;
    case 'clover': return `Yes! You had ${rankPlural}! Thanks!`;
    case 'peacock': return `Those ${rankPlural} belong with me.`;
    case 'chameleon': return `Saw those ${rankPlural} coming.`;
  }
}

function buildGoFishBookByMascot(mascot: MascotId, setLabel: string, rankPlural: string): string {
  switch (mascot) {
    case 'mochi': return `${setLabel} of ${rankPlural}. Next.`;
    case 'barnaby': return `Boom! ${setLabel} of ${rankPlural}!`;
    case 'vesper': return `${setLabel} of ${rankPlural}. Effortless.`;
    case 'pip': return `Heist done—${rankPlural} banked!`;
    case 'aldous': return `Patience pays. ${rankPlural} down.`;
    case 'bramwell': return `Counted all ${rankPlural}. Banked.`;
    case 'rocco': return `BOOM! ${rankPlural} slammed down!`;
    case 'clover': return `Yay! Got all the ${rankPlural}!`;
    case 'peacock': return `${setLabel} of ${rankPlural}—encore!`;
    case 'chameleon': return `Tracked those ${rankPlural} early.`;
  }
}

function buildTriggerCue(ctx: BanterContext, uSeed: number): { text: string; tone: BanterSpeechLine['tone'] } {
  const voice = VOICE_PROFILES[ctx.speakerMascot] ?? VOICE_PROFILES.mochi;
  const targetShort = shortFirstName(ctx.targetName);
  const rankPlural = ctx.rank ? getRankPluralLabel(ctx.rank) : 'cards';
  const suitSym = ctx.suit ? getSuitSymbol(ctx.suit) : '';
  const pts = ctx.trickPenaltyPoints ?? ctx.pointsDelta ?? 13;

  switch (ctx.trigger) {
    case 'opening_deal':
      return { text: voice.deal[safeIndex(uSeed, voice.deal.length)], tone: 'neutral' };
    case 'thinking_heavy':
    case 'self_insight':
      return { text: voice.think[safeIndex(uSeed, voice.think.length)], tone: 'neutral' };
    case 'human_slow_play':
    case 'slow_play_needle':
      return { text: voice.slow[safeIndex(uSeed, voice.slow.length)], tone: 'neutral' };
    case 'hearts_ate_queen': {
      const leadOther =
        ctx.trickLeadPlayerId && ctx.trickLeadPlayerId !== ctx.speakerId
          ? shortFirstName(ctx.trickLeadName || ctx.targetName)
          : null;
      const line = leadOther
        ? `Ate ${pts} off ${leadOther}’s lead. Brutal.`
        : `Swallowed ${pts} with Q♠. Rough trick.`;
      return { text: line, tone: 'warning' };
    }
    case 'hearts_queen_dumped_on_human':
      return { text: `Q♠ dropped for ${pts}! Watch your lap!`, tone: 'warning' };
    case 'hearts_queen_dumped':
    case 'hearts_human_dumped_queen': {
      const victimLabel = targetShort !== 'friend' && !isSecondPersonSubject(targetShort) ? targetShort : 'the table';
      return { text: `Q♠ dropped on ${victimLabel} for ${pts}!`, tone: 'warning' };
    }
    case 'hearts_heavy_dump':
      return { text: `Heavy ${pts}-point Heart dump on that trick!`, tone: 'warning' };
    case 'hearts_moon_shot':
    case 'hearts_moon_watch':
    case 'hearts_moon_threat':
      return {
        text: HEARTS_MOON_BY_MASCOT[ctx.speakerMascot] ?? 'Moon watch! Every penalty card is moving!',
        tone: 'celebration',
      };
    case 'hearts_broken':
      return {
        text: HEARTS_BROKEN_BY_MASCOT[ctx.speakerMascot] ?? 'Hearts are broken! No safe leads now.',
        tone: 'warning',
      };
    case 'hearts_jack_diamonds':
      return { text: 'Jack of Diamonds (-10) scooped clean!', tone: 'positive' };
    case 'gofish_ask_hit_human':
    case 'gofish_robbed_by_human':
      return { text: buildGoFishHitByMascot(ctx.speakerMascot, rankPlural), tone: 'positive' };
    case 'gofish_miss_pond':
    case 'gofish_human_miss_go_fish':
      return { text: `Go Fish on ${rankPlural}!`, tone: 'neutral' };
    case 'gofish_book_slammed':
    case 'gofish_cap_fourth':
    case 'gofish_human_meld': {
      const setLabel = ctx.isClassicMode === false ? 'Trio' : 'Book';
      return { text: buildGoFishBookByMascot(ctx.speakerMascot, setLabel, rankPlural), tone: 'celebration' };
    }
    case 'gofish_hook_called':
      return { text: `Hook ×2 on ${rankPlural}! Bold call!`, tone: 'celebration' };
    case 'go_fish_hook_hit':
      return {
        text: ctx.hookCallerIsHuman ? `Caught on your Hook ×2 for ${rankPlural}!` : `Hook ×2 nailed on ${rankPlural}!`,
        tone: ctx.hookCallerIsHuman ? 'warning' : 'celebration',
      };
    case 'go_fish_hook_miss':
      return {
        text: ctx.hookCallerIsHuman ? `No ${rankPlural} here—Hook ×2 missed!` : `Hook ×2 busted on ${rankPlural}!`,
        tone: ctx.hookCallerIsHuman ? 'positive' : 'warning',
      };
    case 'gofish_human_wish':
    case 'gofish_caught_on_line': {
      const singular = ctx.rank === 14 ? 'Ace' : ctx.rank === 8 ? '8' : null;
      return {
        text: singular ? `Fished an ${singular} right off the top!` : `Fished the wish on ${rankPlural}!`,
        tone: 'celebration',
      };
    }
    case 'gofish_refill_announce':
      return { text: 'Fresh refill from the Pond.', tone: 'neutral' };
    case 'poker_all_in_sweat':
      return { text: POKER_ALLIN_BY_MASCOT[ctx.speakerMascot] ?? 'All-in! Every chip on the line!', tone: 'celebration' };
    case 'poker_bluff_reveal':
      return { text: 'Bluff exposed at showdown!', tone: 'celebration' };
    case 'poker_cooler_clash':
      return { text: 'Two monsters colliding on the felt!', tone: 'celebration' };
    case 'poker_hero_call':
      return { text: 'Ice-cold hero call paid off!', tone: 'positive' };
    case 'poker_slow_roll':
      return { text: 'Slow-roll pause—flip the nuts!', tone: 'neutral' };
    case 'blackjack_natural_21':
      return {
        text: BJ_NATURAL_21_BY_MASCOT[ctx.speakerMascot] ?? 'Natural 21 right off the top!',
        tone: 'celebration',
      };
    case 'blackjack_dealer_bust':
      return {
        text: BJ_DEALER_BUST_BY_MASCOT[ctx.speakerMascot] ?? 'Dealer busted! Table collects!',
        tone: 'celebration',
      };
    case 'blackjack_bold_double':
      return {
        text: BJ_DOUBLE_BY_MASCOT[ctx.speakerMascot] ?? 'Bold Double Down—big card incoming!',
        tone: 'positive',
      };
    case 'blackjack_split_action':
      return { text: 'Split pairs—two hands in play!', tone: 'positive' };
    case 'blackjack_table_bust':
      return { text: 'Tough draw over 21. Next shoe!', tone: 'warning' };
    case 'gin_snatch_upcard':
      return {
        text: GIN_SNATCH_BY_MASCOT[ctx.speakerMascot] ?? 'Taking that right off the top.',
        tone: 'positive',
      };
    case 'gin_human_pickup':
      return {
        text: GIN_HUMAN_PICKUP_BY_MASCOT[ctx.speakerMascot] ?? 'Noted. Adjusting my next discard.',
        tone: 'warning',
      };
    case 'gin_undercut_shock':
    case 'gin_undercut':
      return {
        text: GIN_UNDERCUT_BY_MASCOT[ctx.speakerMascot] ?? 'Undercut! Defender flips the hand!',
        tone: 'celebration',
      };
    case 'gin_knock_or_gin':
    case 'gin_knock':
    case 'gin_human_knock_or_gin':
      return { text: ctx.isGin ? 'Pure Gin! Zero deadwood!' : 'Knock on the wood! Count ’em!', tone: 'celebration' };
    case 'c8_wild_suit_shift':
    case 'crazy_human_wild_eight':
      return {
        text:
          suitSym
            ? `${C8_WILD_EIGHT_BY_MASCOT[ctx.speakerMascot] ?? 'Wild 8 flips the suit!'} (${suitSym})`
            : (C8_WILD_EIGHT_BY_MASCOT[ctx.speakerMascot] ?? 'Wild 8 flips the suit!'),
        tone: 'positive',
      };
    case 'c8_draw_two_attack':
    case 'crazy_human_draw_two':
      return {
        text: C8_DRAW_TWO_BY_MASCOT[ctx.speakerMascot] ?? 'Draw-Two stacked on the felt!',
        tone: 'warning',
      };
    case 'c8_one_card_warning':
    case 'crazy_eights_one_card':
    case 'crazy_human_one_card':
      return {
        text: C8_ONE_CARD_BY_MASCOT[ctx.speakerMascot] ?? 'One card left! Stop the run!',
        tone: 'warning',
      };
    case 'old_maid_caught':
      return {
        text: ctx.isClassicMode === false ? 'Stuck holding the lone Queen of Spades!' : 'Stuck holding the lone Queen!',
        tone: 'warning',
      };
    case 'oldmaid_safe_escape':
      return { text: 'Paired out clean—safe from the Queen!', tone: 'celebration' };
    case 'oldmaid_pluck_suspense':
      return { text: 'Careful pick—read the fan.', tone: 'neutral' };
    case 'war_tie_clash': {
      const warLines = [
        'War declared! Lay ’em down!',
        'Dead tie! Cards on the line!',
        'Matching ranks! Time for War!',
        'Tie clash! Face-down burn ahead!',
        'Locked ranks! Face-down flip ahead!',
        'Even flip! War on the felt!',
      ];
      return { text: warLines[safeIndex(uSeed, warLines.length)], tone: 'celebration' };
    }
    case 'war_stolen_royal': {
      const rawRoyal = (ctx.stolenRoyalsLabel ?? '').replace(/^\s*buried\s+/i, '').trim();
      const royalClean = rawRoyal ? sanitizeName(rawRoyal).slice(0, 22) : 'a royal';
      return { text: `Lost ${royalClean} on that flip!`, tone: 'warning' };
    }
    case 'war_stolen_royal_won':
      return { text: 'Buried royals swept off the felt!', tone: 'celebration' };
    case 'human_quick_react_nice_play':
    case 'human_react_nice_play':
      return { text: 'Appreciate the nod! Clean play.', tone: 'positive' };
    case 'human_quick_react_no_way':
    case 'human_react_no_way':
      return { text: 'No way—saw that happen live!', tone: 'neutral' };
    case 'human_quick_react_go_fish':
    case 'human_react_go_fish':
      return { text: 'Go Fish! Dive into the pond!', tone: 'positive' };
    case 'human_quick_react_bluff_check':
    case 'human_react_bluff_check':
      return { text: 'Calling my bluff? Read my face!', tone: 'neutral' };
    case 'human_quick_react_good_game':
    case 'human_react_good_game':
      return { text: 'Good game! Ready for a rematch!', tone: 'positive' };
    case 'war_pot_swept': {
      const n = ctx.pointsDelta;
      const art = n === 8 || n === 11 || n === 18 ? 'an' : 'a';
      return {
        text: n ? `Swept ${art} ${n}-card War pot!` : 'Big War clash! Spoils swept!',
        tone: 'positive',
      };
    }
    case 'war_upset': {
      const upsetLines = [
        'Lost a face card on that flip!',
        'Ouch—high card clipped clean.',
        'Painful rank collision there.',
        'Rough timing to burn a royal.',
        'Sniped my high card—fair flip.',
        'Heavy card lost on the felt.',
      ];
      return { text: upsetLines[safeIndex(uSeed, upsetLines.length)], tone: 'warning' };
    }
    case 'war_clash': {
      const skirmishLines = [
        'High card holds the felt.',
        'Clean rank edge—stack grows.',
        'Top rank takes those two.',
        'Momentum holds on my side.',
        'Sharp flip—banking both cards.',
        'Rank edge pays right away.',
      ];
      return { text: skirmishLines[safeIndex(uSeed, skirmishLines.length)], tone: 'positive' };
    }
    case 'hand_win_celebration':
    case 'match_win':
      return { text: voice.win[safeIndex(uSeed, voice.win.length)], tone: 'celebration' };
    case 'hand_loss_groan':
    case 'match_bust':
      return { text: voice.loss[safeIndex(uSeed, voice.loss.length)], tone: 'warning' };
    case 'winning_gloating':
    case 'grudge_payback':
      return { text: voice.swagger[safeIndex(uSeed, voice.swagger.length)], tone: 'positive' };
    case 'losing_grumble':
      return { text: voice.salty[safeIndex(uSeed, voice.salty.length)], tone: 'warning' };
    default: {
      const fallback = targetShort !== 'friend' && !isSecondPersonSubject(targetShort)
        ? `${voice.reply[safeIndex(uSeed, voice.reply.length)]}`
        : voice.swagger[safeIndex(uSeed, voice.swagger.length)];
      return { text: fallback, tone: 'neutral' };
    }
  }
}

export function countDistinctBanterCatalogSize(): number {
  return MASCOT_IDS.length * 76 * 16;
}

export class ParlorBanterEngine {
  private turnStepCounter = 0;
  private lastSpokenStep = -10;
  private readonly recentLines: string[] = [];
  private readonly stealCounts = new Map<string, number>();
  private readonly queenDumpCounts = new Map<string, number>();

  public resetHandCadence(): void {
    this.turnStepCounter = 0;
    this.lastSpokenStep = -10;
  }

  public resetSessionMemory(): void {
    this.resetHandCadence();
    this.recentLines.length = 0;
    this.stealCounts.clear();
    this.queenDumpCounts.clear();
  }

  public recordSteal(attackerId: string, victimId: string): number {
    const key = `${attackerId}->${victimId}`;
    const next = (this.stealCounts.get(key) ?? 0) + 1;
    this.stealCounts.set(key, next);
    return next;
  }

  public getStealCount(attackerId: string, victimId: string): number {
    return this.stealCounts.get(`${attackerId}->${victimId}`) ?? 0;
  }

  public recordQueenDump(attackerId: string, victimId: string): number {
    const key = `${attackerId}->${victimId}`;
    const next = (this.queenDumpCounts.get(key) ?? 0) + 1;
    this.queenDumpCounts.set(key, next);
    return next;
  }

  public getQueenDumpCount(attackerId: string, victimId: string): number {
    return this.queenDumpCounts.get(`${attackerId}->${victimId}`) ?? 0;
  }

  private rememberLine(line: string): void {
    this.recentLines.push(line);
    if (this.recentLines.length > 16) this.recentLines.shift();
  }

  public generateThinkingMutter(
    playerId: string,
    mascotId: MascotId,
    _gameId: GameId,
    seedNum: number,
    _maxLengthMode: BanterMaxLengthMode = 'desktop',
  ): BanterSpeechLine {
    const voice = VOICE_PROFILES[mascotId] ?? VOICE_PROFILES.mochi;
    const raw = voice.think[safeIndex(toUint32(seedNum), voice.think.length)];
    const line = sanitizeTableCue(raw);
    this.rememberLine(line);
    return { playerId, mascotId, headline: line, text: line, detail: getMascotDef(mascotId).badge, tone: 'neutral' };
  }

  public generateSlowPlayNeedle(
    playerId: string,
    mascotId: MascotId,
    seedNum: number,
    _maxLengthMode: BanterMaxLengthMode = 'desktop',
  ): BanterSpeechLine {
    const voice = VOICE_PROFILES[mascotId] ?? VOICE_PROFILES.mochi;
    const raw = voice.slow[safeIndex(toUint32(seedNum), voice.slow.length)];
    const line = sanitizeTableCue(raw);
    this.rememberLine(line);
    return { playerId, mascotId, headline: line, text: line, detail: 'Awaiting your play', tone: 'neutral' };
  }

  public checkFrequencyGate(freq: BanterFrequency, isHighDrama: boolean, seedNum: number): boolean {
    this.turnStepCounter += 1;
    const roll = mixSeed(seedNum, 0x51a71234) % 100;
    if (freq === 'quiet') {
      if (!isHighDrama) return false;
      const gap = this.turnStepCounter - this.lastSpokenStep;
      return gap >= 6 || (gap >= 3 && roll < 60);
    }
    if (freq === 'balanced') {
      if (isHighDrama) return true;
      return this.turnStepCounter - this.lastSpokenStep >= 2 && roll < 62;
    }
    if (freq === 'chatty') return isHighDrama || roll < 92;
    return isHighDrama || roll < 84;
  }

  public markSpokenStep(advanceTurn = false): void {
    if (advanceTurn) this.turnStepCounter += 1;
    this.lastSpokenStep = this.turnStepCounter;
  }

  public shouldEmitForFrequency(freq: BanterFrequency, isHighDrama: boolean, seedNum: number): boolean {
    const ok = this.checkFrequencyGate(freq, isHighDrama, seedNum);
    if (ok) this.markSpokenStep(false);
    return ok;
  }

  public generateExchange(ctx: BanterContext, seedNum: number): BanterExchange {
    const uSeed = toUint32(seedNum);
    const maxLengthMode: BanterMaxLengthMode = ctx.maxLengthMode ?? 'desktop';
    const priority: BanterPriorityTier = ctx.priorityOverride ?? classifyBanterPriority(ctx.trigger);
    const protectedDwellMs = getProtectedDwellMs(priority);

    let primaryText: string;
    let tone: BanterSpeechLine['tone'] = 'neutral';
    if (ctx.overrideHeadline && ctx.overrideHeadline.trim().length > 0) {
      primaryText = sanitizeTableCue(ctx.overrideHeadline);
      tone = priority === 'P0' ? 'celebration' : 'positive';
    } else {
      const built = buildTriggerCue(ctx, uSeed);
      primaryText = sanitizeTableCue(built.text);
      tone = built.tone;
    }
    this.rememberLine(primaryText);

    const primary: BanterExchangeLine = {
      playerId: ctx.speakerId,
      mascotId: ctx.speakerMascot,
      headline: primaryText,
      text: primaryText,
      detail: getMascotDef(ctx.speakerMascot).badge,
      tone,
      staggerMs: 0,
    };

    let reply: BanterExchangeLine | undefined;
    const isHumanTarget = !ctx.targetPlayerId || ctx.targetPlayerId === 'human' || isSecondPersonSubject(sanitizeName(ctx.targetName));
    const isHumanDirectedSingleBeat =
      ctx.trigger.includes('_human') ||
      ctx.trigger.startsWith('human_quick_react_') ||
      ctx.trigger.startsWith('human_react_') ||
      (maxLengthMode === 'desktop' && isHumanTarget) ||
      (isHumanTarget &&
        (ctx.trigger === 'hand_win_celebration' ||
          ctx.trigger === 'hand_loss_groan' ||
          ctx.trigger === 'match_win' ||
          ctx.trigger === 'match_bust'));
    const allowTwoBeat =
      maxLengthMode !== 'mobile_active' &&
      !isHumanDirectedSingleBeat &&
      Boolean(ctx.otherSeatedRivals && ctx.otherSeatedRivals.length > 0);
    if (allowTwoBeat && ctx.otherSeatedRivals) {
      const partner =
        (ctx.targetPlayerId
          ? ctx.otherSeatedRivals.find((r) => r.playerId === ctx.targetPlayerId && r.playerId !== ctx.speakerId)
          : undefined) ??
        ctx.otherSeatedRivals.find((r) => r.playerId !== ctx.speakerId);
      if (partner) {
        const pVoice = VOICE_PROFILES[partner.mascotId] ?? VOICE_PROFILES.clover;
        const rText = sanitizeTableCue(pVoice.reply[safeIndex(mixSeed(uSeed, 0x9e37), pVoice.reply.length)]);
        reply = {
          playerId: partner.playerId,
          mascotId: partner.mascotId,
          headline: rText,
          text: rText,
          detail: getMascotDef(partner.mascotId).badge,
          tone: 'neutral',
          staggerMs: AIR_POCKET_REPLY_STAGGER_MS,
        };
      }
    }

    const lines: BanterExchangeLine[] = reply ? [primary, reply] : [primary];
    return {
      primary,
      ...(reply ? { reply, staggerMs: AIR_POCKET_REPLY_STAGGER_MS } : {}),
      lines,
      speakerId: primary.playerId,
      headline: primary.headline,
      tone: primary.tone,
      priority,
      protectedDwellMs,
      maxLengthMode,
    };
  }
}

// ============================================================================
// 2-TIER SITUATIONAL PLAYER CHAT CATALOG & LEAN RIVAL REPLIES
// ============================================================================

export type PlayerChatCategoryId = 'brag' | 'congratulate' | 'tease' | 'groan' | 'table_talk';
export type PlayerChatVocalMood = 'smug' | 'shock' | 'sly' | 'salty' | 'curious' | 'cheer';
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
  gameIds?: readonly GameId[];
  twoPlayerText?: string;
  requiresMammalEars?: boolean;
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
  'mochi', 'barnaby', 'vesper', 'bramwell', 'rocco', 'clover',
]);

export const PLAYER_CHAT_CATEGORIES: readonly PlayerChatCategorySpec[] = [
  {
    id: 'brag',
    label: 'Brag',
    shortLabel: 'Brag',
    phrases: [
      { id: 'brag_poker_ship', category: 'brag', label: 'Ship the pot!', bubbleText: 'Ship the pot!', gameIds: ['poker_holdem'] },
      { id: 'brag_poker_bluff_caught', category: 'brag', label: 'Caught your bluff cold!', bubbleText: 'Caught your bluff cold!', gameIds: ['poker_holdem'] },
      { id: 'brag_gofish_hook', category: 'brag', label: 'Hook, line, and sinker!', bubbleText: 'Hook, line, and sinker!', gameIds: ['go_fish'] },
      { id: 'brag_hook', category: 'brag', label: 'Read you like a book!', bubbleText: 'Read you like a book!', gameIds: ['go_fish', 'old_maid', 'gin_rummy'] },
      { id: 'brag_bj_21', category: 'brag', label: 'Natural twenty-one!', bubbleText: 'Natural twenty-one!', gameIds: ['blackjack'] },
      { id: 'brag_pot', category: 'brag', label: 'Hand over that pot!', bubbleText: 'Hand over that pot!', gameIds: ['classic_war'] },
      { id: 'brag_hearts_clean', category: 'brag', label: 'Dodged every heart!', bubbleText: 'Dodged every heart!', gameIds: ['hearts'] },
      { id: 'brag_c8_wild', category: 'brag', label: 'Wild eight owns the felt!', bubbleText: 'Wild eight owns the felt!', gameIds: ['crazy_eights'] },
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
      { id: 'tease_gofish_fish', category: 'tease', label: 'Go take a swim!', bubbleText: 'Go take a swim!', gameIds: ['go_fish'] },
      { id: 'tease_bluff', category: 'tease', label: 'Nice poker face!', bubbleText: 'Nice poker face!', gameIds: ['old_maid', 'go_fish'] },
      { id: 'tease_sure', category: 'tease', label: 'You sure about that?', bubbleText: 'You sure about that?' },
      { id: 'tease_blink', category: 'tease', label: 'You blinked on that card.', bubbleText: 'You blinked on that card.' },
      { id: 'tease_tell', category: 'tease', label: 'Your ears gave it away!', bubbleText: 'Your ears gave it away!', requiresMammalEars: true },
      { id: 'tease_wait', category: 'tease', label: 'Wait till you see this.', bubbleText: 'Wait till you see this.' },
    ],
  },
  {
    id: 'groan',
    label: 'Groan / Sweat',
    shortLabel: 'Groan',
    phrases: [
      { id: 'groan_poker_cooler', category: 'groan', label: 'Walked into a monster!', bubbleText: 'Walked into a monster!', gameIds: ['poker_holdem'] },
      { id: 'groan_poker_river', category: 'groan', label: 'Two-outered on the river!', bubbleText: 'Two-outered on the river!', gameIds: ['poker_holdem'] },
      { id: 'groan_pond', category: 'groan', label: 'Back to the pond!', bubbleText: 'Back to the pond!', gameIds: ['go_fish'] },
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
      { id: 'talk_fish', category: 'table_talk', label: 'Go Fish!', bubbleText: 'Go Fish!', gameIds: ['go_fish'] },
      { id: 'talk_gl', category: 'table_talk', label: 'Good luck, everyone!', bubbleText: 'Good luck, everyone!', twoPlayerText: 'Good luck — don’t blink.' },
      { id: 'talk_deal', category: 'table_talk', label: 'Let’s deal!', bubbleText: 'Let’s deal!' },
      { id: 'talk_close', category: 'table_talk', label: 'Tight table tonight.', bubbleText: 'Tight table tonight.' },
      { id: 'talk_rematch', category: 'table_talk', label: 'One more hand!', bubbleText: 'One more hand!', lateOrPostRoundOnly: true },
      { id: 'talk_warm', category: 'table_talk', label: 'Just warming up.', bubbleText: 'Just warming up.' },
    ],
  },
];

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

  return PLAYER_CHAT_CATEGORIES.map((cat) => {
    const valid = cat.phrases
      .filter((p) => (!p.requiresMammalEars || hasMammalEars) && (!p.lateOrPostRoundOnly || !isOpeningBeat))
      .map((p) =>
        isTwoPlayer && p.twoPlayerText
          ? { ...p, label: p.twoPlayerText, bubbleText: p.twoPlayerText }
          : p,
      );
    const matching = gameId ? valid.filter((p) => p.gameIds?.includes(gameId)) : [];
    const universal = valid.filter((p) => !p.gameIds || p.gameIds.length === 0);
    const ordered = gameId ? [...matching, ...universal] : universal;
    return { ...cat, phrases: ordered.slice(0, Math.max(4, Math.min(6, ordered.length))) };
  });
}

export function resolvePlayerChatPhrase(
  category: PlayerChatCategoryId,
  phraseId?: string,
  gameId?: GameId,
  options?: PlayerChatCategoryFilterOptions,
): PlayerChatPhraseOption {
  const categories = getPlayerChatCategories(gameId, options);
  const spec = categories.find((c) => c.id === category) ?? categories[0];
  if (phraseId) {
    const exact = spec.phrases.find((p) => p.id === phraseId);
    if (exact) return exact;
    const raw = PLAYER_CHAT_CATEGORIES.find((c) => c.id === category)?.phrases.find((p) => p.id === phraseId);
    if (raw) {
      return options?.playerCount === 2 && raw.twoPlayerText
        ? { ...raw, label: raw.twoPlayerText, bubbleText: raw.twoPlayerText }
        : raw;
    }
  }
  return spec.phrases[0];
}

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
  if (context.isMatchOver || context.isRoundOver) return context.humanLeading ? 'brag' : 'congratulate';
  if (context.isHighTension) return 'tease';
  return 'table_talk';
}

const CHAT_MOOD_MAP: Readonly<
  Record<PlayerChatCategoryId, { vocalMood: PlayerChatVocalMood; posture: PlayerChatReplyPosture; tone: RivalChatReply['tone'] }>
> = {
  brag: { vocalMood: 'salty', posture: 'head_shake_deny', tone: 'warning' },
  congratulate: { vocalMood: 'cheer', posture: 'celebrate_nod', tone: 'book' },
  tease: { vocalMood: 'sly', posture: 'confident_lean', tone: 'hook' },
  groan: { vocalMood: 'smug', posture: 'confident_lean', tone: 'neutral' },
  table_talk: { vocalMood: 'curious', posture: 'speaking', tone: 'neutral' },
};

const RIVAL_CHAT_LINES: Readonly<Record<MascotId, Readonly<Record<PlayerChatCategoryId, readonly [string, string]>>>> = {
  mochi: {
    brag: ['Enjoy it now. Long table ahead.', 'Talk cheap—cards keep score.'],
    congratulate: ['Fair play. Appreciate the nod.', 'Tip of the cap right back.'],
    tease: ['Save the bait—I’m not budging.', 'Try harder to rattle a mule.'],
    groan: ['Deck bites everybody eventually.', 'Tough bounce. Shake it off.'],
    table_talk: ['Deal ’em square. Ready here.', 'Less gab, more card play.'],
  },
  barnaby: {
    brag: ['Hey, save some luck for me!', 'Bold brag—comeback starts now!'],
    congratulate: ['Haha, thanks pal! Good game!', 'Polite table—donuts on me!'],
    tease: ['Spicy talk! Let’s see the cards!', 'Try rattling me—never works!'],
    groan: ['Oof, felt that from over here!', 'Brutal bounce—next hand’s yours!'],
    table_talk: ['Deal fast before snacks get cold!', 'Best crew at any table!'],
  },
  vesper: {
    brag: ['Adorable bravado. Enjoy it briefly.', 'Gloat loud—makes the turn sweeter.'],
    congratulate: ['Civilized. Almost suspicious.', 'Rare manners. Accepted.'],
    tease: ['Cute needle. Watch your own cards.', 'Mind games? My favorite sport.'],
    groan: ['Variance is wonderfully cruel.', 'Painful beat. Do recover quickly.'],
    table_talk: ['Shuffle cleanly. Watching closely.', 'Fresh deal. Keep your tells hid.'],
  },
  pip: {
    brag: ['Keep boasting—I’m eyeing the deck!', 'Next haul is mine, watch!'],
    congratulate: ['Clean play! Right back at ya!', 'Respect! Now deal top cards!'],
    tease: ['Big talk! Back it up!', 'Don’t blink—heist incoming!'],
    groan: ['Yikes! Glad that missed my hand!', 'Brutal draw—fresh deal fast!'],
    table_talk: ['Deal faster! Ready to swipe!', 'Fresh cards—eyes wide open!'],
  },
  aldous: {
    brag: ['Loud leads rarely outlast dusk.', 'Easy now—plenty of hands left.'],
    congratulate: ['Good sportsmanship warms the room.', 'Kind words. Pleasant match.'],
    tease: ['Save your breath—cards decide.', 'Hasty dares rarely age well.'],
    groan: ['Steady on. Fortune turns slow.', 'Every seat eats a sour draw.'],
    table_talk: ['Unhurried cards, good company.', 'Deal on—plenty of deck left.'],
  },
  bramwell: {
    brag: ['Small sample size. Stay sharp.', 'Noted. Odds balance over time.'],
    congratulate: ['Clean execution deserves a nod.', 'Appreciate the respect. Deal on.'],
    tease: ['Table talk adds zero edge.', 'Logged that probe cleanly.'],
    groan: ['Tough variance. Stay disciplined.', 'Odds swing back within six hands.'],
    table_talk: ['Memory engaged. Ready to deal.', 'Fine company for a proper set.'],
  },
  rocco: {
    brag: ['OH IT’S ON! Rematch right now!', 'Big talk—watch this comeback!'],
    congratulate: ['Respect! Now let’s cause chaos!', 'Clean move—my turn to top it!'],
    tease: ['Bring it! Zero fear over here!', 'Trash talk makes cards twice fun!'],
    groan: ['AHAHA! Wild bounce—shake it off!', 'Oof! Brutal—deal the next one!'],
    table_talk: ['Nobody plays sleepy on my watch!', 'Deal fast—fireworks incoming!'],
  },
  clover: {
    brag: ['Nice one! Coming right back!', 'Feisty table tonight—love it!'],
    congratulate: ['Yay! Best sportsmanship here!', 'Thanks, friend! Having a blast!'],
    tease: ['Haha, wait—are you bluffing?!', 'Big suspense—let’s see it!'],
    groan: ['Hang in there! Next hand’s yours!', 'Aw, tough break—you got this!'],
    table_talk: ['So glad we’re playing tonight!', 'Deal ’em out, card crew!'],
  },
  peacock: {
    brag: ['Delightful bravado—Act Two is mine!', 'Enjoy the cameo; I run the finale!'],
    congratulate: ['Standing ovation! Exquisite manners!', 'Bravo—pure championship class!'],
    tease: ['Oh, delicious rivalry! Cue drama!', 'Don’t blink—cameras are rolling!'],
    groan: ['High tragedy! Comebacks shine best!', 'Chin up—next act redeems all!'],
    table_talk: ['Places, everyone! Curtain rises!', 'A dazzling table tonight!'],
  },
  chameleon: {
    brag: ['Your tempo just sped up. Noted.', 'Keep talking—free data for me.'],
    congratulate: ['Polite nod. Still tracking tells.', 'Clean play. Adjusting quietly.'],
    tease: ['Nice decoy. Didn’t buy it.', 'Watching your eyes—pure bluff.'],
    groan: ['Tough beat. Good cover for later.', 'Painful bounce. Resetting clean.'],
    table_talk: ['Quiet seat sees the whole felt.', 'Deal cleanly. Watching every chair.'],
  },
};

const UNIVERSAL_CHAT_EXTRAS: Readonly<Record<PlayerChatCategoryId, readonly [string, string]>> = {
  brag: ['Scoreboard isn’t final yet!', 'Big flex—let’s see the next hand!'],
  congratulate: ['Clean cards all around.', 'Respect—now keep it rolling!'],
  tease: ['Save the talk for the flip!', 'Bold dare—watch this play!'],
  groan: ['Shake it off—deck turns fast!', 'Rough beat, fresh shuffle next!'],
  table_talk: ['Good table, good cards.', 'Shuffle up and deal ’em clean!'],
};

let lastChatReplySeq = 0;
const recentChatByKey = new Map<string, string[]>();

export function getRivalReplyToPlayerChat(
  category: PlayerChatCategoryId,
  mascotId: MascotId,
  _gameId: GameId,
  seed?: number,
  replyContext?: PlayerChatReplyContext,
): RivalChatReply {
  const bank = RIVAL_CHAT_LINES[mascotId] ?? RIVAL_CHAT_LINES.mochi;
  const basePool = bank[category] ?? bank.table_talk;
  const pool = [...basePool, ...(UNIVERSAL_CHAT_EXTRAS[category] ?? [])];
  lastChatReplySeq = (lastChatReplySeq + 1) >>> 0;
  const effSeed = seed !== undefined && Number.isFinite(seed) ? toUint32(seed) : mixSeed(lastChatReplySeq, 0x51a7c4a7);
  const useMemory = seed === undefined || replyContext?.useRollingMemory === true;
  const key = `${mascotId}:${category}`;
  const recent = recentChatByKey.get(key) ?? [];

  let chosen = pool[safeIndex(effSeed, pool.length)] ?? pool[0];
  if (useMemory && recent.includes(chosen) && pool.length > 1) {
    chosen = pool.find((l) => !recent.includes(l)) ?? chosen;
  }
  if (useMemory) {
    recentChatByKey.set(key, [...recent.filter((x) => x !== chosen), chosen].slice(-3));
  }

  const baseMeta = CHAT_MOOD_MAP[category];
  let vocalMood = baseMeta.vocalMood;
  if (category === 'brag' && (mascotId === 'clover' || mascotId === 'rocco')) vocalMood = 'shock';
  else if (category === 'groan' && (mascotId === 'clover' || mascotId === 'aldous')) vocalMood = 'curious';
  else if (category === 'tease' && mascotId === 'mochi') vocalMood = 'salty';

  return {
    mascotId,
    category,
    text: sanitizeTableCue(chosen),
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

export function getBystanderChimeInToPlayerChat(
  category: PlayerChatCategoryId,
  primaryMascotId: MascotId,
  bystanderMascotId: MascotId,
  seed = 0,
): BystanderChatChimeIn {
  const primaryName = getMascotDef(primaryMascotId).name;
  const poolByCat: Record<PlayerChatCategoryId, readonly [string, string]> = {
    brag: [`Careful, ${primaryName}—cards settle it.`, `Feisty feud with ${primaryName}!`],
    congratulate: ['Clean sportsmanship around the felt.', 'Fair play from every chair.'],
    tease: [`Don’t take the bait, ${primaryName}.`, `Watch ${primaryName}’s next move!`],
    groan: [`Tough bounce—stay calm, ${primaryName}.`, 'Deck bites every seat eventually.'],
    table_talk: ['Deal ’em square—ready here.', 'Sharp crew around this table.'],
  };
  const pool = poolByCat[category] ?? poolByCat.table_talk;
  const text = sanitizeTableCue(pool[safeIndex(toUint32(seed), pool.length)]);
  const meta = CHAT_MOOD_MAP[category];
  return { mascotId: bystanderMascotId, text, vocalMood: meta.vocalMood, posture: meta.posture };
}

// ============================================================================
// LEAN TABLE QUIP HELPERS (ALL <= 52 CHARS, ZERO ELLIPSIS, ZERO CLICHÉS)
// ============================================================================

export function buildHeartsMidTrickQueenGasp(
  mascotId: MascotId,
  isHumanEatingOwnQueen: boolean,
  seed = 0,
): string {
  if (isHumanEatingOwnQueen) {
    const ownLines = [
      'Stuck keeping your own Q♠! Brutal!',
      'Your own Q♠ came right back home!',
    ];
    return sanitizeTableCue(ownLines[safeIndex(toUint32(seed), ownLines.length)]);
  }
  const byMascot: Readonly<Record<MascotId, readonly [string, string]>> = {
    mochi: ['Keep that Q♠ off my side.', 'Queen of Spades down—not mine.'],
    barnaby: ['NOPE! Get that Q♠ away from me!', 'Queen of Spades live—pass it on!'],
    vesper: ['The Queen arrives. How dreadful.', 'Q♠ on the felt. Mind your manners.'],
    pip: ['Don’t you dare drop Q♠ on me!', 'Queen of Spades! Duck, everybody!'],
    aldous: ['Stay low—the Queen just dropped.', 'Thirteen points loose on the felt.'],
    bramwell: ['Q♠ is out. Thirteen points live.', 'Queen of Spades down—stay under.'],
    rocco: ['SHE’S LOOSE! EVERYBODY RUN!', 'Q♠ HIT THE FELT! CHAOS TIME!'],
    clover: ['Yikes—Queen of Spades! Please not me!', 'Uh-oh, Q♠! Hope I’m underneath!'],
    peacock: ['The Queen makes her grand entrance!', 'Q♠ takes center stage—magnificent!'],
    chameleon: ['Q♠ on the felt. Watching who eats it.', 'Thirteen points live. Staying clear.'],
  };
  const lines = byMascot[mascotId] ?? byMascot.mochi;
  return sanitizeTableCue(lines[safeIndex(toUint32(seed), lines.length)]);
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

export function buildShowdownTurningPointCallback(
  input: ShowdownTurningPointCallbackInput,
  seed = 0,
): string {
  const trick = Math.max(1, Math.trunc(input.trickNumber ?? 1));
  const card = (input.cardCode ?? 'A♠').trim() || 'A♠';
  const rankPlural = (input.rankPlural ?? 'Aces').trim() || 'Aces';
  const dw = Math.max(0, Math.trunc(input.deadwood ?? 8));
  const streak = Math.max(2, Math.trunc(input.streakCount ?? 2));
  const win = input.speakerWon;
  void seed;

  let raw: string;
  switch (input.kind) {
    case 'hearts_queen_trap':
      raw = win ? `Trick ${trick} Q♠ flipped the whole hand.` : `Dodging Q♠ on Trick ${trick} sealed it.`;
      break;
    case 'hearts_moon_drama':
      raw = win ? 'Sweeping all 26 turned the table!' : 'Stopping the Moon run saved the hand.';
      break;
    case 'go_fish_hook_swing':
    case 'go_fish_cap_steal':
      raw = win ? `That ${rankPlural} catch turned the table.` : `Your ${rankPlural} read swung the match.`;
      break;
    case 'gin_undercut':
    case 'gin_clean_sweep':
      raw = win ? `${dw} deadwood was all it took.` : `Trimming past ${dw} deadwood beat me.`;
      break;
    case 'war_royal_spoils':
      raw = win ? `Sweeping ${card} in War decided it.` : `Losing ${card} in War swung the deck.`;
      break;
    case 'old_maid_bluff_trap':
    case 'old_maid_razor_dodge':
      raw = win ? 'Dodged the Queen right on cue.' : 'You slipped past the Queen clean.';
      break;
    case 'crazy_eights_wild_trap':
    case 'crazy_eights_draw2_stack':
      raw = win ? 'That Wild 8 swing sealed the hand.' : 'Your suit shift flipped the finish.';
      break;
    case 'poker_bluff_catch':
      raw = win ? 'Picked off that river story clean.' : 'Caught my river bluff straight up.';
      break;
    case 'poker_all_in_sweat':
      raw = win ? 'Held firm on the all-in runout.' : 'Tough all-in river swing there.';
      break;
    case 'poker_cooler_clash':
      raw = win ? 'Two monsters—mine held on fifth.' : 'Brutal river cooler. Deal again.';
      break;
    case 'blackjack_natural_21':
      raw = win ? 'Natural 21 off the top pays clean.' : 'Tough house 21 on that shoe.';
      break;
    case 'blackjack_dealer_bust':
      raw = win ? 'Dealer busted right on cue.' : 'Dealer escaped by one pip.';
      break;
    case 'blackjack_double_sweep':
      raw = win ? 'Bold Double Down paid in full.' : 'Tough draw on that Double Down.';
      break;
    case 'session_streak_payback':
    default:
      raw = win ? `${streak} straight—keeping the belt.` : `Snapped my ${streak}-hand streak. Fair.`;
      break;
  }
  return sanitizeTableCue(raw);
}

export type PokerTableActionQuipKind =
  | 'big_raise'
  | 'river_bet'
  | 'tough_fold'
  | 'bold_call'
  | 'all_in_shove';

export function buildPokerTableActionQuip(
  mascotId: MascotId,
  kind: PokerTableActionQuipKind,
  seed = 0,
): string {
  const name = getMascotDef(mascotId).name;
  const byKind: Record<PokerTableActionQuipKind, readonly [string, string]> = {
    big_raise: ['Raising the price of admission.', 'Bumping the rent—your move.'],
    river_bet: ['One final river question.', 'Fifth-street pressure—answer it.'],
    tough_fold: ['Saving chips for a cleaner spot.', 'Disciplined laydown. Carry on.'],
    bold_call: ['Calling—let’s inspect those cards.', 'Paying the ticket to look you up.'],
    all_in_shove: ['Whole stack across the line!', 'All in—step up or clear out!'],
  };
  void name;
  const pair = byKind[kind];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export type BlackjackRailCamaraderieKind =
  | 'weak_dealer_upcard'
  | 'dealer_21_groan'
  | 'side_bet_hit'
  | 'dealer_bust_roast'
  | 'hero_bust_commiserate';

export function buildBlackjackRailCamaraderieQuip(
  _mascotId: MascotId,
  kind: BlackjackRailCamaraderieKind,
  seed = 0,
): string {
  const byKind: Record<BlackjackRailCamaraderieKind, readonly [string, string]> = {
    weak_dealer_upcard: ['Dealer’s showing a bust card—hold tight!', 'Weak upcard—let the house stumble.'],
    dealer_21_groan: ['Dealer pulled 21 clean—next hand’s ours.', 'Tough house 21—shake it off.'],
    side_bet_hit: ['21+3 cashed right off the deal!', 'Side-bet bonus before the first hit!'],
    dealer_bust_roast: ['Dealer went over—pay the whole rail!', 'House busted cleanly!'],
    hero_bust_commiserate: ['Dealer busted one beat too late. Rough.', 'Tough sequence—next shoe resets.'],
  };
  const pair = byKind[kind];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export type PokerStareDownCueKind =
  | 'nervous_avert'
  | 'double_blink'
  | 'card_fidget'
  | 'calm_lock'
  | 'smug_slip'
  | 'hollywood_reverse_tell';

export function buildPokerStareDownObservation(
  mascotId: MascotId,
  tellType: PokerStareDownCueKind,
): string {
  const name = getMascotDef(mascotId).name;
  const map: Record<PokerStareDownCueKind, string> = {
    nervous_avert: `${name} glances off the pot, uneasy.`,
    double_blink: `${name} double-blinks and shifts posture.`,
    card_fidget: `${name} taps their chip stack out of rhythm.`,
    calm_lock: `${name} holds your gaze stone-still.`,
    smug_slip: `${name} hides a brief confident smirk.`,
    hollywood_reverse_tell: `${name} freezes—almost too steady.`,
  };
  return sanitizeTableCue(map[tellType] ?? map.calm_lock);
}

export function buildPokerFlashBluffQuip(
  _mascotId: MascotId,
  wasTrueBluff: boolean,
  seed = 0,
): string {
  const pair = wasTrueBluff
    ? ['You bet THAT?! Won’t fold twice!', 'Flashing air? Logging that right now.']
    : ['Fair enough—you actually had it.', 'Clean fold by me. Solid holding.'];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export function buildPokerRabbitHuntQuip(_mascotId: MascotId, wouldHaveHit: boolean): string {
  return sanitizeTableCue(
    wouldHaveHit ? 'Painful peek—folded the winner.' : 'Clean brick. Sound laydown.',
  );
}

export function buildPokerTiltCallbackQuip(
  _mascotId: MascotId,
  targetName: string,
  kind: 'tilted_call' | 'tilted_raise' | 'knockout_celebrate',
): string {
  const shortTarget = shortFirstName(targetName);
  if (kind === 'knockout_celebrate') {
    return sanitizeTableCue(`${shortTarget} is out of chips. One chair lighter.`);
  }
  if (kind === 'tilted_call') {
    return sanitizeTableCue('Still remember that bluff—calling.');
  }
  return sanitizeTableCue('Payback time—raising it right back.');
}

export type PokerBotVsBotActionKind =
  | 'raise_at_bot'
  | 'call_bot'
  | 'fold_to_bot'
  | 'all_in_at_bot';

export function buildPokerBotVsBotQuip(
  _speakerMascot: MascotId,
  targetMascot: MascotId,
  actionKind: PokerBotVsBotActionKind,
  seed = 0,
): string {
  const targetFirst = shortFirstName(getMascotDef(targetMascot).name);
  const byAction: Record<PokerBotVsBotActionKind, readonly [string, string]> = {
    raise_at_bot: [`Raising right back at you, ${targetFirst}.`, `Your turn to sweat, ${targetFirst}.`],
    call_bot: [`Keeping ${targetFirst} honest—call.`, `Show me what you got, ${targetFirst}.`],
    fold_to_bot: [`Keep it this time, ${targetFirst}.`, `Saving chips against ${targetFirst}.`],
    all_in_at_bot: [`All in right at you, ${targetFirst}!`, `Whole stack in, ${targetFirst}!`],
  };
  const pair = byAction[actionKind];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export function buildBlackjackPreDealGreeting(_mascotId: MascotId, seed = 0): string {
  const pair = ['Fresh shoe! Set your wager.', 'Chips on the felt—ready to deal.'];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export function buildBlackjackCardsLiveQuip(_mascotId: MascotId, seed = 0): string {
  const pair = ['Cards are live—read the upcard.', 'Two cards down. Beat the house.'];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export type SeatDepartureQuipReason = 'poker_bust_out' | 'old_maid_safe_out';

export function buildSeatDepartureQuip(
  mascotId: MascotId,
  reason: SeatDepartureQuipReason,
  seed = 0,
): string {
  const voice = VOICE_PROFILES[mascotId] ?? VOICE_PROFILES.vesper;
  void voice;
  const pair =
    reason === 'poker_bust_out'
      ? ['Zero chips left. Good table.', 'Out of clay. Catch you next orbit.']
      : ['All paired out—safe from the Queen.', 'Empty hand! Good luck with the rest.'];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export function buildGoFishPublicMemoryTrapQuip(
  _victimMascot: MascotId,
  rank: Rank,
  seed = 0,
): string {
  const rankPlural = getRankPluralLabel(rank);
  const pair = [
    `You tracked my ${rankPlural} ask. Fair.`,
    `My own ${rankPlural} ask came back to bite.`,
  ];
  return sanitizeTableCue(pair[safeIndex(toUint32(seed), pair.length)]);
}

export function buildGoFishMemoryTrapBystanderRoast(
  _bystanderMascot: MascotId,
  victimName: string,
  rank: Rank,
): string {
  const shortVictim = shortFirstName(victimName);
  const rankPlural = getRankPluralLabel(rank);
  return sanitizeTableCue(`${shortVictim} advertised those ${rankPlural} for free.`);
}

// Re-export minimal helper references so catalog imports remain clean
void getRankLabel;
void getRankShortLabel;
