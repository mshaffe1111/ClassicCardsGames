import {
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
  isSecondPersonSubject,
} from '../core/catalog';
import type { GameId, MascotId, Rank, Suit } from '../core/types';

export type BanterFrequency = 'lively' | 'balanced' | 'quiet';

export type BanterTrigger =
  | 'opening_deal'
  | 'thinking_heavy'
  | 'self_insight'
  | 'human_slow_play'
  | 'gofish_ask_hit_human'
  | 'gofish_robbed_by_human'
  | 'gofish_miss_pond'
  | 'gofish_hook_called'
  | 'gofish_book_slammed'
  | 'gofish_human_miss_go_fish'
  | 'gofish_human_wish'
  | 'gofish_refill_announce'
  | 'gofish_human_meld'
  | 'gin_discard_taunt'
  | 'gin_snatch_upcard'
  | 'gin_knock_or_gin'
  | 'gin_undercut_shock'
  | 'gin_human_pickup'
  | 'gin_human_knock_or_gin'
  | 'gin_undercut'
  | 'hearts_pass_exchange'
  | 'hearts_queen_dumped_on_human'
  | 'hearts_queen_dumped'
  | 'hearts_ate_queen'
  | 'hearts_moon_threat'
  | 'hearts_broken'
  | 'hearts_jack_diamonds'
  | 'hearts_human_dumped_queen'
  | 'c8_wild_suit_shift'
  | 'c8_draw_two_attack'
  | 'c8_one_card_warning'
  | 'crazy_human_wild_eight'
  | 'crazy_human_draw_two'
  | 'crazy_human_one_card'
  | 'oldmaid_pluck_suspense'
  | 'oldmaid_pair_relief'
  | 'oldmaid_safe_escape'
  | 'oldmaid_human_paired'
  | 'war_tie_clash'
  | 'war_pot_swept'
  | 'war_clash'
  | 'war_upset'
  | 'grudge_payback'
  | 'winning_gloating'
  | 'losing_grumble'
  | 'hand_win_celebration'
  | 'hand_loss_groan'
  | 'human_react_nice_play'
  | 'human_react_no_way'
  | 'human_react_go_fish'
  | 'human_react_bluff_check'
  | 'human_react_good_game';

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
}

export interface BanterSpeechLine {
  playerId: string;
  mascotId: MascotId;
  headline: string;
  detail: string;
  tone: 'neutral' | 'positive' | 'warning';
}

export interface BanterExchange {
  primary: BanterSpeechLine;
  reply?: BanterSpeechLine;
}

type ObservationMode = 'swagger' | 'salty' | 'tactical';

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

function isTableTargetName(targetName?: string, targetMascot?: MascotId): boolean {
  if (targetMascot || !targetName) return false;
  return targetName.trim().toLowerCase() === 'the table';
}

function formatTargetVocative(targetName?: string, targetMascot?: MascotId): string {
  if (targetMascot) {
    return `, ${getMascotDef(targetMascot).name}`;
  }
  if (!targetName || !targetName.trim()) {
    return '';
  }
  const trimmed = targetName.trim();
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
  const clean = name.trim();
  if (!clean) return 'friend';
  if (isSecondPersonSubject(clean)) return 'you';
  const lower = clean.toLowerCase();
  if (KNOWN_MASCOT_IDS.has(lower)) {
    return getMascotDef(lower as MascotId).name;
  }
  if (/^the\s+/i.test(clean)) {
    return clean;
  }
  const first = clean.split(/\s+/)[0] || clean;
  if (KNOWN_MASCOT_IDS.has(first.toLowerCase())) {
    return getMascotDef(first.toLowerCase() as MascotId).name;
  }
  return first;
}

function resolveDisplayName(name?: string, mascotId?: MascotId): string {
  if (mascotId) return getMascotDef(mascotId).name;
  if (!name || !name.trim()) return 'friend';
  return shortFirstName(name);
}

/**
 * Formats a grammatical possessive for any table target.
 * Guarantees second-person subjects ("You" / "you") become "your" (never "You’s").
 */
export function formatTargetPossessive(targetName?: string, targetMascot?: MascotId): string {
  if (targetMascot) {
    return `${getMascotDef(targetMascot).name}’s`;
  }
  if (!targetName || !targetName.trim()) {
    return 'your';
  }
  const trimmed = targetName.trim();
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
  if (!targetName || !targetName.trim()) {
    return 'you';
  }
  const trimmed = targetName.trim();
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
      'Ain’t moving till I check this pair twice.',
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
      'Pick one and drop it. Even a mule moves quicker than that.',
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
        'Hand’s mine. Slow, heavy, and stubborn as Missouri clay.',
        'Told ya—you can’t move a mule who doesn’t wanna move.',
      ],
      hand_loss_groan: [
        'Alright, you earned that hand. Shuffle ’em—I’m not leaving this chair.',
        'Hmph. Took one on the chin. Run it back.',
      ],
      human_react_nice_play: [
        'Hmph. Appreciate it. Even a mule likes a clean compliment.',
        'Solid recognizes solid. Your turn to match it.',
      ],
      human_react_no_way: [
        'Believe it, pal. Cards don’t lie.',
        'Way. Better buckle up—I’m just warming up.',
      ],
      human_react_go_fish: [
        'Yeah, yeah, I hear ya. Reaching for the pond.',
        'Go Fish yourself next turn—watch.',
      ],
      human_react_bluff_check: [
        'I don’t bluff. What you see on my snout is what I’m holding.',
        'Think I’m faking? Step up and test it.',
      ],
      human_react_good_game: [
        'Good game, friend. Pull up a chair anytime.',
        'Fair match and honest cards. Can’t ask for better.',
      ],
    },
  },

  // 2. Gus — Berkshire Pig (The Sloppy Gambler, he/him)
  barnaby: {
    thinkingHeavy: [
      'Ooh, hang on—don’t bump my elbow, I got donut glaze on this Seven!',
      'Wait, wait—did you just play that, or was that last hand?',
      'Hmm... play it smart, or go full gut-instinct? Definitely gut!',
      'Hold everything! My snout is tingling on this play!',
      'One sec—let me unstick these two cards real quick.',
      'Ooh, big choice! Let me listen to my belly on this one.',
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
        'Ooh, if I’ve got big Hearts, why duck when you can try shooting the whole Moon?!',
        'Sure, I eat twenty points sometimes—but when the big splash hits, everybody screams!',
        'Safe play is boring! Pass the snacks and let’s make this trick spicy!',
      ],
      crazy_eights: [
        'Hold onto a Wild Eight? No way—I fire those babies off the second things get interesting!',
        'Spades is my lucky suit! Wait, or was it Hearts? Eh, Spades feels lucky today!',
        'Give me Draw-Twos and big swings—if I crash, I crash spectacularly!',
      ],
      old_maid: [
        'Right out of the middle! My hooves are way too jumpy to overthink the edges.',
        'Bluff? Me?! Haha, look at my face—I couldn’t hide a sneeze, let alone the Queen!',
        'If my snout wiggles when you hover over my hand, uh... ignore that!',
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
      'Pick one already! Toss it blind, live a little!',
      'Whoa, you’re staring at that card like it owes you rent!',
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
      'Whoa, rude! Totally rude—',
    ],
    tacticalOpeners: [
      'Alright, going with my gut:',
      'Watch this splash—',
      'No overthinking, just vibes:',
      'Let’s shake this table up—',
      'Feeling wild on this one:',
      'Tossing it out there hot—',
      'Let’s roll the dice here:',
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
        'Ooh, I already like this hand—wait, I haven’t even looked yet!',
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
      gofish_human_miss_go_fish: [
        'Haha, Go Fish! Swim on over to the pond, pal!',
        'Nope! Fresh out—Go Fish, baby!',
      ],
      gofish_human_wish: [
        'NO WAY! You fished your wish?! That’s MY move!',
        'Whoa, straight off the pond?! Okay, even my gut respects that!',
      ],
      gofish_refill_announce: [
        'Out of cards! Scoop me a fresh handful from the pond!',
        'Empty hooves—time for seconds from the middle!',
      ],
      gofish_human_meld: [
        'Whoa, nice book! Leave some points for the rest of us!',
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
        'Whoa, sneaky Eight! Wait—what suit are we playing again?',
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
        'Ooh, {card} sitting right on top? Yoink! Don’t mind if I snack on that!',
        'Handing me {card}?! You’re spoiling me over here!',
      ],
      gin_knock_or_gin: [
        'KNOCK-KNOCK!! Lay ’em down—nine points is practically perfection!',
        'Bam! Knocking right now before I forget what I’m holding!',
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
        'Whoa, knocking already?! Hold on, let me count—uh, yeah, that’s a lot of deadwood.',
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
        'Alright, down a bit—means my comeback’s gonna be legendary!',
        'Cold deck! Somebody check if my crumbs jammed the shuffle!',
      ],
      hand_win_celebration: [
        'WOOHOO!! Winner, winner, donut dinner!',
        'YES! Sloppy, loud, and victorious—best hand all night!',
      ],
      hand_loss_groan: [
        'Aw, busted! Haha, good hand—deal another one quick!',
        'You got me clean! Next hand my gut’s turning it up to eleven!',
      ],
      human_react_nice_play: [
        'Haha, thanks!! Wait till you see what I pull out of nowhere next!',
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
    },
  },

  // 3. Cleo — Charcoal Alley Cat (Alley-Queen Shark, she/her)
  vesper: {
    thinkingHeavy: [
      'Mmm... wait. That last play of yours was a little too neat.',
      'Hold on, mouse. Let me trace what you reached for two turns back.',
      'Patience. Cats don’t pounce until the exit is sealed.',
      'Interesting... either you’re bluffing, or you’re cornered.',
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
      'Purrfect—',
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
      'smooth as velvet, twice as sharp.',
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
      gofish_human_miss_go_fish: [
        'Go Fish, mouse. Better luck in the dark.',
        'Not in my claws. Go Fish, sweetheart.',
      ],
      gofish_human_wish: [
        'Fished your wish right off the top? Nine lives wouldn’t give me that luck.',
        'Well, well—the pond’s playing favorites tonight.',
      ],
      gofish_refill_announce: [
        'Fresh claws from the pond. Let’s reset the hunt.',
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
        'One card left. Purr—do you hear the curtain dropping?',
        'Final card in my claws. Better pray you’re holding a Two.',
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
    },
  },

  // 4. Glimmer — Eurasian Magpie (Royal-Card Hoarder, she/her)
  pip: {
    thinkingHeavy: [
      'Ooh, wait—don’t make me throw away a shiny King!',
      'Hold on, hold on—something glitters right in this hand!',
      'Hmm... dull little Four, or keep polishing my Queens?',
      'Wait a flutter! Let me check which high cards are still out there!',
      'Ooh, tricky—two sparkly choices and only one turn!',
      'Just a second—counting crowns before I drop a feather!',
    ],
    selfInsights: {
      go_fish: [
        'Kings, Queens, Jacks, Aces—if it’s gilded, I want it in my nest right now!',
        'Why waste a turn fishing for boring Threes when royalty is still floating around?',
        'Keep your dull low cards; the second a Face Card flashes, my wings ruffle!',
      ],
      gin_rummy: [
        'I know, I know—holding unmelded Kings costs ten points! They’re just SO shiny!',
        'Can’t bring myself to toss an Ace or Queen early. What if the match shows up next turn?!',
        'Seven points or under and I’ll knock—unless I’m one card away from a royal set!',
      ],
      hearts: [
        'Pass away my gleaming King of Diamonds? Ugh, fine—only if I absolutely have to!',
        'I hang onto high Diamonds and Clubs a bit too long because they sparkle so nicely.',
        'The Queen of Spades is shiny, sure—just the cursed kind of shiny! Keep her away!',
      ],
      crazy_eights: [
        'Diamonds are the shiniest suit in the whole deck—guess where my Wild Eights go!',
        'I hate dumping Jacks and Queens early when I’ve got dull little number cards to shed.',
        'Save one sparkly Eight for the finale, then swoop out gleaming!',
      ],
      old_maid: [
        'Outer edges! The corner cards always catch the light brightest!',
        'I dart straight for the outside slots—never liked poking into the dark middle!',
        'Ooh, hold that fan steady so I can see the gold trim!',
      ],
      classic_war: [
        'Throw my prettiest Aces and Kings right out front so everyone can admire ’em!',
        'Why hide your brightest crown in the back? Flash it and win the pile!',
        'Every time a King wins a skirmish, it’s like adding another brass coin to my stash!',
      ],
    },
    slowPlayNeedles: [
      'Ooh, you’re hovering! Must be hiding a shiny King down there!',
      'Come on, flash a card! My feathers are itching to see what’s next!',
      'Taking forever—are you polishing your Aces under the table?',
      'Pick one, pick one! Even dull cards deserve to see daylight!',
      'Tick-tock! If you stall any longer I’m gonna peek over your shoulder!',
      'Ooh, big frown! Stuck choosing which crown to drop, yes?',
    ],
    swaggerOpeners: [
      'Ooh, shiny—',
      'Mine, mine, all gleaming mine:',
      'Straight to the nest—',
      'Look at that sparkle:',
      'Gilded perfection—',
      'Swooped clean—',
      'A jewel of a play:',
      'Bright as brass—',
    ],
    saltyOpeners: [
      'Hey! Hands off my treasure—',
      'Squawk! That was my shiniest card!',
      'Thief! Nest-raider—',
      'Ooh, my feathers are ruffled:',
      'Not the pretty one—',
      'Clung to royalty one turn too long:',
      'Dull luck, terribly dull:',
      'Give that glint back right now—',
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
      'straight into my shiny hoard!',
      'nothing dull leaves this nest!',
      'oh, doesn’t that just gleam?!',
      'royalty always flies home to me!',
      'clink goes another brass token!',
      'sparkliest move at the whole table!',
    ],
    saltyClosers: [
      'I’m swooping right back for my sparkle!',
      'ugh, fine—keep your dull points for one turn!',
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
      'keep the shiny ones coming!',
    ],
    situations: {
      opening_deal: [
        'Ooh, fresh gold edges! Deal ’em out—let’s see who gets the crowns!',
        'Shiny new shuffle! Dibs on every King, Queen, and Ace in the deck!',
        'Eyes bright, tokens stacked—time to raid some treasure!',
      ],
      gofish_ask_hit_human: [
        'Ooh, shiny! Hand over those {rankPlural}—straight into my nest!',
        'Knew you were hiding {rankPlural}! Gimme, gimme!',
      ],
      gofish_robbed_by_human: [
        'Squawk! My {rankPlural}!! You raided the best shelf in my nest!',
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
      gofish_human_miss_go_fish: [
        'Nope—none here! Go Fish, maybe you’ll dredge up something shiny!',
        'Go Fish! My treasure stays tucked under my wing!',
      ],
      gofish_human_wish: [
        'Ooh! You fished your exact wish?! What a lucky sparkle!',
        'No fair—you pulled the exact shiny one right off the pond!',
      ],
      gofish_refill_announce: [
        'Empty wings! Back to the pond for fresh trinkets!',
        'Refilling the nest—ooh, let’s see what’s shiny in here!',
      ],
      gofish_human_meld: [
        'Ooh, pretty set! Shame it’s on YOUR side of the felt!',
        'Look at you stacking treasure—save some crowns for me!',
      ],
      oldmaid_pluck_suspense: [
        'Right off the outside edge of {targetPoss} fan—that corner caught the light!',
        'Swooping for {targetPoss} outer card! Fingers crossed it sparkles!',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural}! Clink, clink—out of my feathers!',
        'Pair of {rankPlural} tucked away! Oh, how neat and bright!',
      ],
      oldmaid_safe_escape: [
        'Dodged the gloomy old Queen! Nothing dull sticks to me!',
        'Clean swoop! All sparkle, zero curse!',
      ],
      oldmaid_human_paired: [
        'Another pair off your fan? Stop leaving me with the scary ones!',
        'Quick match! Ooh, that fan’s getting awfully tiny!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight! Changing it to {suit}—much more glamorous!',
        'Swoop! Eight on top, and we’re sparkling in {suit} now!',
      ],
      c8_draw_two_attack: [
        'Draw {delta}! Hope they’re all boring little Threes!',
        'Extra {delta} cards for you—try carrying that weight!',
      ],
      c8_one_card_warning: [
        'One shiny card left! Ready to fly right off this table!',
        'Down to my final jewel—try catching a magpie now!',
      ],
      crazy_human_wild_eight: [
        'Ooh, flashy Eight! Okay, I respect a dramatic suit flip!',
        'Hey! You stole my spotlight with that Eight!',
      ],
      crazy_human_draw_two: [
        'Squawk! Extra cards?! Better be at least one Queen in this pile!',
        'Oof—weighed down my wings with a Draw-Two!',
      ],
      crazy_human_one_card: [
        'One card left?! Quick, somebody clip their wings!',
        'Whoa—one card! Don’t let ’em fly out the window!',
      ],
      gin_discard_taunt: [
        'Tossing dull little {card}—not nearly shiny enough for my nest.',
        'Dropping {card} onto the tray. Keeping all the real glitter!',
      ],
      gin_snatch_upcard: [
        'You threw away {card}?! Ooh, swooping straight in for THAT gem!',
        'Giving away {card}?! Don’t mind if I tuck it right into my nest!',
      ],
      gin_knock_or_gin: [
        'Tap-tap! Gleaming melds all laid out—count ’em and envy!',
        'Knocking clean! Every crown right where it belongs!',
      ],
      gin_undercut_shock: [
        'Undercut?! Ugh, I held onto a shiny stray King too long, didn’t I?!',
        'Squawk! Caught greedy on my own knock!',
      ],
      gin_human_pickup: [
        'Ooh, you grabbed my discard! Was it shiny? Wait—should I have kept it?!',
        'Snatched right out from under my beak! Clever!',
      ],
      gin_human_knock_or_gin: [
        'Knocking already?! Hold on, my royalty wasn’t finished pairing up!',
        'Uh-oh—caught holding too many pretty face cards!',
      ],
      gin_undercut: [
        'UNDERCUT!! Thought my shiny cards were deadwood, yes?!',
        'Swooped right underneath your knock! Mine, mine, all mine!',
      ],
      hearts_pass_exchange: [
        'Passing three drab cards across—sorry, keeping the shiny ones!',
        'Three cards swooping over to you! Watch out for sharp edges!',
      ],
      hearts_queen_dumped_on_human: [
        'The cursed Queen goes straight to {targetPoss} nest—too gloomy for me!',
        'Keep that dark sparkle on {targetPoss} side—thirteen points!',
      ],
      hearts_ate_queen: [
        'Squawk!! Wrong kind of Queen! Thirteen dreadful points!',
        'Ugh, stuck with the Queen of Spades—she’s not even the fun shiny kind!',
      ],
      hearts_moon_threat: [
        'Whoa—someone’s collecting ALL the shiny red cards! Break it up!',
        'Hey! Are they hoarding the whole Moon over there?!',
      ],
      hearts_broken: [
        'Ruby Hearts hit the felt! Ooh, now it’s getting bright!',
        'Hearts are cracked—watch your pretty feathers!',
      ],
      hearts_jack_diamonds: [
        'THE JACK OF DIAMONDS!! Sparkling minus-ten right into my hoard!',
        'Ooh, my favorite jewel—ten bonus points off the Jack!',
      ],
      hearts_human_dumped_queen: [
        'Hey! Keep that gloomy Queen out of my shiny pile!',
        'Squawk! Thirteen points dropped right on my head—rude!',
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
        'My shiny card lost?! Unbelievable—rigged lighting!',
        'Squawk! You stole a gorgeous pile right off my beak!',
      ],
      grudge_payback: [
        'Nobody raids my nest and flies away free—payback!',
        'Steal my jewels, lose yours right back!',
      ],
      winning_gloating: [
        'Sitting on a mountain of shiny points—life is grand!',
        'Look at that glittering lead! Best nest at the table!',
      ],
      losing_grumble: [
        'Ugh, dull cards all round—bring me some Kings and Aces!',
        'Slightly behind, feathers still glossy. Watch my comeback!',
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
        'Ooh, thank you! I do have an eye for the gleaming play!',
        'Flattery! Keep talking like that and I might almost share a King—almost!',
      ],
      human_react_no_way: [
        'Yes way! Watch the feathers, blink and miss the glint!',
        'Believe it—pure magpie magic!',
      ],
      human_react_go_fish: [
        'Fine, fine—maybe the pond’s hiding an Ace anyway!',
        'Go Fish? Ooh, I love a good treasure hunt!',
      ],
      human_react_bluff_check: [
        'Me, bluffing? My feathers would ruffle too fast to hide it!',
        'Check all you want—everything shining over here is real gold!',
      ],
      human_react_good_game: [
        'What a sparkling game! Same table soon, yes?',
        'Good game! You kept my feathers on edge the whole time!',
      ],
    },
  },

  // 5. Shelldon — Galapagos Tortoise (The Iron Rock, he/him)
  aldous: {
    thinkingHeavy: [
      'Easy now... no sense rushing into a trap.',
      'Give an old tortoise a quiet moment to check the wind.',
      'Hmm... four unseen cards could still bite if I hurry.',
      'Steady, steady... pull the head back and look twice.',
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
        'Slow shell, airtight melds—wait till four or under, then tap the wood gently.',
      ],
      hearts: [
        'Duck under the big tricks, tuck into your shell when Spades fly, and stay at zero.',
        'Let everybody else chase glory while your score stays quiet as pond water.',
        'One careful pass at the start saves twenty points of trouble later.',
      ],
      crazy_eights: [
        'My Wild Eights stay tucked inside the shell till there’s genuinely nothing else left.',
        'Sure, sprinters can catch me holding an Eight if they’re fast—that’s the price of calm.',
        'Spades and steady ground beat wild fireworks nine hands out of ten.',
      ],
      old_maid: [
        'Watch the tells, skip the twitchy cards, breathe slow—panic grabs the Queen.',
        'No need to get cute in Old Maid. Calm eyes spot trouble a mile off.',
        'Slow hand, quiet pulse—that’s how you keep the Queen out of your shell.',
      ],
      classic_war: [
        'Keep your Aces tucked safely in the back while mid-ranks test the water.',
        'Save the heavy shell for a ten-card War pot, not a two-card nibble.',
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
      'Safe inside the shell:',
      'Patience pays clean—',
      'Unhurried and airtight:',
      'Not a scratch on me—',
      'Calm water wins:',
      'Quietly tucked away—',
      'Rock solid right there:',
    ],
    saltyOpeners: [
      'Whoa—brisk move there:',
      'Well, even a thick shell gets tapped—',
      'Caught me waiting one turn too long:',
      'Ooh, ducking inside for a moment—',
      'My word, you moved quick on that:',
      'Paid the caution tax right there—',
      'Fair pinch, sharp tempo:',
      'No rattle in the shell, though—',
    ],
    tacticalOpeners: [
      'Keeping the shell closed:',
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
      'let’s see if you can crack this shell.',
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
        'Oh my—right out from under my shell. Enjoy the {rankPlural}.',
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
        '{rankPlural} locked beneath the shell. Airtight.',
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
        'Empty shell—drawing a calm new set from the middle.',
      ],
      gofish_human_meld: [
        'Very tidy set. Don’t mind me—I’ll catch up at my own pace.',
        'Well built. Patience tells me my turn’s coming.',
      ],
      oldmaid_pluck_suspense: [
        'Careful look at {targetPoss} fan... dodging the nervous slot right here.',
        'Deep breath, steady reach—this calm card looks safe enough.',
      ],
      oldmaid_pair_relief: [
        'Matched {rankPlural} and laid ’em down gently. Quiet relief.',
        'Pair of {rankPlural} cleared. Still plenty of shell room.',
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
        'Extra cards? Alright—more shelter inside the shell.',
        'Oof, Draw-Two. Good thing I’m in zero hurry.',
      ],
      crazy_human_one_card: [
        'Down to one card already? Slow down there, sprinter!',
        'One card left—time to close the shutters.',
      ],
      gin_discard_taunt: [
        'Setting {card} down gently—nice and cold for the tray.',
        'A cautious discard of {card}. No free runs from this shell.',
      ],
      gin_snatch_upcard: [
        'Pulling {card} straight into my shell. Much obliged.',
        'Quiet pickup on {card}. Couldn’t leave a safe meld sitting there.',
      ],
      gin_knock_or_gin: [
        'Four points or better, zero loose ends—knocking gently now.',
        'Now it’s airtight. Tapping the wood nice and clean.',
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
        'Quick knock—let’s hope my defensive shell kept deadwood tiny.',
      ],
      gin_undercut: [
        'Undercut! See what happens when you rush an old rock?',
        'Quietly sitting lower the whole time—undercut!',
      ],
      hearts_pass_exchange: [
        'Three careful cards sliding over. Better safe than sorry.',
        'Clearing the heavy timber out of my shell—three cards coming across.',
      ],
      hearts_queen_dumped_on_human: [
        'Better on {targetPoss} side than inside my shell—Queen of Spades.',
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
        'Whoa—tucking into my shell! You dropped the Queen right on me!',
        'Thirteen points right on the carapace. Ouch, nicely aimed.',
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
        'Bit behind right now, no panic inside this shell.',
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
        'No tricks—if I look calm, I really am calm.',
      ],
      human_react_good_game: [
        'A genuinely peaceful, well-played game. Thank you, friend.',
        'Good game! Pull up a chair whenever you want another.',
      ],
    },
  },

  // 6. Hector — African Elephant (The Iron Memory, he/him)
  bramwell: {
    thinkingHeavy: [
      'One moment—recalling the exact cards played four turns back.',
      'Hold on... tapping my temple. Yes, that rank already cycled.',
      'Let me cross-check what you picked up on Turn Three.',
      'Hmm... the odds here are narrow, give me a calm beat.',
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
        'Tapping my temple... yes, slide those {rankPlural} over, friend.',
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
    },
  },

  // 7. Jinx — Capuchin Monkey (Chaos Trickster, he/him)
  rocco: {
    thinkingHeavy: [
      'Ooh-ooh, hold on! Which card causes the MOST chaos right now?!',
      'Wait a sec—smart play, or hilarious mayhem? Tough call!',
      'Hehe, hang on—plotting payback from two turns ago!',
      'Don’t rush a monkey perched on the chair rail—big swing coming!',
      'Ooh, two sneaky angles—let me pick the nastier one!',
      'Wait, wait—watch how fast I flip this whole board upside down!',
    ],
    selfInsights: {
      go_fish: [
        'Steal from me on Turn Three and I’m coming straight back at YOUR hand on Turn Four!',
        'Hook wagers?! Heck yeah! Double points, maximum chaos!',
        'I play fast, hold loud grudges, and bet ten bananas I’ll rattle you first!',
      ],
      gin_rummy: [
        'Nine deadwood? Ten deadwood? SLAM IT! Hit fast before anyone sorts their runs!',
        'Waiting around bores my tail off—I toss live cards just to watch you scramble!',
        'Careful stealing my upcards, pal—I take it very personally!',
      ],
      hearts: [
        'Nobody’s taken a Heart yet? Ooh-ooh, buckle up—I’m shooting straight for the Moon!',
        'Blow up trying? Sure, happens! Land all twenty-six on everybody else? PURE COMEDY!',
        'Break Hearts early, stir the pot, watch everyone panic!',
      ],
      crazy_eights: [
        'Why hoard Wild Eights?! I burn ’em the SECOND I can flip the suit to Diamonds and wreck your plan!',
        'Draw-Twos, Wild Eights, sudden pivots—Crazy Eights was basically invented for monkeys!',
        'Blink once and I’ll flip the suit twice before you finish blinking!',
      ],
      old_maid: [
        'Push a bait card out at me? Hehe, I’m yanking it EVERY time—love calling a bluff!',
        'Try grabbing from my fan and watch me shuffle my cards right under your fingers!',
        'Old Maid is pure prank-show poker—watch my tail, not my grin!',
      ],
      classic_war: [
        'Two-card flips? Snooze! I’m fishing for triple-burn ten-card War explosions!',
        'Big gambles, fast flips—half the deck changing hands in one shot!',
        'Throw something crazy and pray for a tie—that’s where the party starts!',
      ],
    },
    slowPlayNeedles: [
      'Ooh-ooh! Come ON already—my tail’s falling asleep up here!',
      'Pick a card, ANY card! Worst that happens is I steal all your points!',
      'You’re moving slower than Shelldon—toss one and let’s go!',
      'Ooh, long freeze! Somebody’s trapped and trying not to show it!',
      'Tap-tap-tap on the chair rail—throw pasteboard, let’s bounce!',
      'If you wait three more seconds I’m swapping two cards while you blink!',
    ],
    swaggerOpeners: [
      'BAM! Blink and you missed it—',
      'Ooh-ooh! Chaos delivered:',
      'Hehe, gotcha—',
      'Watch this monkey business:',
      'Flip the table upside down—',
      'Pure prankster magic:',
      'Pay the banana tax—',
      'Boom, straight off the chair rail:',
    ],
    saltyOpeners: [
      'HEY! Oh, it is SO on now—',
      'Whoa, who let you get sneaky?!',
      'Ack! Prank backfired—',
      'Alright, top of my payback list:',
      'Hey—watch the tail, shark!',
      'Okay, rude! Hilarious, yet rude:',
      'My wild gamble just exploded—',
      'Ooh, you poked the wrong monkey:',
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
      'try dodging THAT banana peel!',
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
      'laugh now, wait till my next Wild Eight!',
      'okay, fair burn—now watch the counter-prank!',
    ],
    tacticalClosers: [
      'your move—keep up if you can!',
      'let’s see if you flinch!',
      'no brakes on this hand!',
      'hit me back with something spicy!',
      'bet you ten bananas you blink first!',
      'pot’s boiling now—jump in!',
    ],
    situations: {
      opening_deal: [
        'Ooh-ooh! Fresh deck! Let’s break the rules—uh, nicely!',
        'Perched on the rail, grinning wide—deal ’em fast and messy!',
        'Bet you ten bananas this hand gets chaotic by Turn Two!',
      ],
      gofish_ask_hit_human: [
        'Ooh-ooh! Bet you ten bananas you’ve got {rankPlural}—fork ’em over!',
        'Yoink! Hand over those {rankPlural}, easy target!',
      ],
      gofish_robbed_by_human: [
        'HEY! You swiped my {rankPlural}?! Oh, payback is coming hot!',
        'Whoa—robbed a trickster on {rankPlural}?! Bold move, pal!',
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
        'Whoa, showing off with a quick book?! Challenge accepted!',
        'Nice slam—now watch me steal the momentum right back!',
      ],
      oldmaid_pluck_suspense: [
        'Ooh, you’re twitching on that card{targetVocative}? Yoink—I’m calling your bluff!',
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
        'Ooh-ooh! Eight on top! Everybody scramble for {suit}!',
      ],
      c8_draw_two_attack: [
        'Catch!! {delta} extra cards flying right at your forehead!',
        'Draw {delta}! Hehe, your hand was looking way too skinny!',
      ],
      c8_one_card_warning: [
        'ONE CARD LEFT!! Catch me if you can—spoiler, you can’t!',
        'Last card! Sound the siren, Jinx is about to bolt!',
      ],
      crazy_human_wild_eight: [
        'Ooh, wild suit flip! Hey, that’s MY move—I love it!',
        'Nice Eight! Let’s see how long before I spin it right back!',
      ],
      crazy_human_draw_two: [
        'HEY! Feeding me a Draw-Two?! Oh, you just started a prank war!',
        'Ack! Extra cards! Okay, now I’m hunting YOU!',
      ],
      crazy_human_one_card: [
        'One card?! Emergency! Throw every Two and Eight at ’em!',
        'Whoa—one card left! Not if I wreck the suit right now!',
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
        'Whoa—walked straight into a rake on my own knock!',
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
        'ALL {delta} CARDS!! Haha, banana jackpot!',
        'Sweeping {delta} cards straight to my perch! Woohoo!',
      ],
      war_clash: [
        'Flip it fast! Let’s see some fireworks!',
        'Clash time—no boring lows allowed!',
      ],
      war_upset: [
        'Whoa, you topped me?! Unfair—demand an instant rematch flip!',
        'Ack, robbed of a sweet stack! Next clash is mine!',
      ],
      grudge_payback: [
        'PAYBACK!! Told ya nobody pranks Jinx for free!',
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
        'WOOHOO!! Trickster takes the crown! Best prank all night!',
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
        'Guess right and win a banana—guess wrong and I take your points!',
      ],
      human_react_good_game: [
        'WHAT A GAME!! Best chaos all week—run it back anytime!',
        'Good game, pal! You kept up with monkey speed—respect!',
      ],
    },
  },

  // 8. Sunny — Golden Retriever (Zero Poker Face, he/him)
  clover: {
    thinkingHeavy: [
      'Ooh! Wait—which one should I play? They’re ALL kinda exciting!',
      'Hold on, let me think—oops, my tail’s wagging again, ignore that!',
      'Hmm... wait, what did you ask for three turns ago? Oh boy, forgot!',
      'One sec! Trying really hard to look super mysterious right now!',
      'Ooh, big choice! Don’t look at my ears, they always give it away!',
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
      crazy_eights: [
        'Clubs is my favorite—looks like a little puppy paw! Well, sort of!',
        'I try saving my Wild Eight for a bit, then get way too excited and cheer when I drop it!',
        'One card left?! Oh boy, oh boy—try not to wag, Sunny, try not to wag!',
      ],
      old_maid: [
        'I always grab right off the outside edge of your fan—nice and easy to reach!',
        'Please don’t look at my face when you reach for my cards—I literally cannot bluff!',
        'Ooh, my ears just popped straight up—totally means nothing! Definitely nothing!',
      ],
      classic_war: [
        'Yay, War!! Wait, is flipping an Ace right away bad strategy? It just feels SO cool!',
        'Every flip’s a surprise! Even when I lose a pile, that was awesome!',
        'Best part of War is cheering whenever we tie—ten cards, let’s go!!',
      ],
    },
    slowPlayNeedles: [
      'Take all the time you need! I’m just happy hanging out at the table!',
      'Ooh, deep thinking face! You must be planning something super cool!',
      'No rush, friend—my tail’s wagging slow and patient over here!',
      'Whenever you’re ready! I’m cheering for a fun play—just not TOO fun against me!',
      'Hey, take a breath—usually the first card that makes you smile is the winner!',
      'Ooh, suspense!! I love suspense! Okay, maybe drop a card soon though!',
    ],
    swaggerOpeners: [
      'YES!! Look at that—',
      'OH BOY, OH BOY—',
      'Tail’s thumping under the bench:',
      'Best day at the table—',
      'Woohoo! Nailed it—',
      'Ears straight up—',
      'Ooh, awesome!!',
      'Happy paws right here—',
    ],
    saltyOpeners: [
      'Aw shucks—',
      'Whoa, nice move!! Wait, ow—',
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
      'woohoo—still friends though, right?!',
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
      'let’s keep the good vibes rolling!',
      'hope you draw something fun—well, not TOO fun!',
      'over to you!',
    ],
    situations: {
      opening_deal: [
        'Fresh deck! Oh boy, I’m already SO excited—good luck everyone!',
        'Best seat in the park! Deal ’em out, let’s have an awesome match!',
        'Tail’s thumping, cards are crisp—this is gonna be the best game ever!',
      ],
      gofish_ask_hit_human: [
        'Ooh! Ooh! Do you have {rankPlural}?! YES!! You DO have {rankPlural}!',
        'Woohoo! Thank you for those {rankPlural}—sorry, got way too excited!',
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
        'Ooh, trying a Hook on {rankPlural}! Wait—I hope I remembered right!',
        'Calling Hook on {rankPlural}—fingers crossed, ears up!',
      ],
      gofish_book_slammed: [
        'YES!! Full set of {rankPlural}—best day at the table EVER!',
        'Look at those {rankPlural} all matched up! Thump-thump-thump!',
      ],
      gofish_human_miss_go_fish: [
        'Aw, Go Fish! Don’t worry, the pond’s full of great cards!',
        'Sorry friend, Go Fish! Hope you pull something awesome!',
      ],
      gofish_human_wish: [
        'NO WAY!! You fished your wish?! That was SO cool—wait, bad for me, still cool!',
        'WOOHOO for you! Straight off the pond—what a pull!',
      ],
      gofish_refill_announce: [
        'Out of cards! Yay, fresh shiny handful from the pond!',
        'Refill time! Wonder what awesome cards I’m about to get!',
      ],
      gofish_human_meld: [
        'Awesome book!! Look how neat you laid those down!',
        'Nice match! You’re on a roll—better catch up quick!',
      ],
      oldmaid_pluck_suspense: [
        'Ooh, reaching for the outside edge of {targetPoss} fan—hope it’s a match!',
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
        'Ooh, Wild Eight! Let’s play {suit}—sounds super fun!',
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
        'Whoa, cool Eight! Switching suits keeps everything fresh!',
        'Ooh, nice move! Let’s see if I’ve got that suit—wait, probably shouldn’t say!',
      ],
      crazy_human_draw_two: [
        'Aw man, Draw-Two! Hey, more cards means more friends in my hand!',
        'Oof, extra cards! That’s okay—I’ll bounce right back!',
      ],
      crazy_human_one_card: [
        'One card left?! Oh boy, oh boy, you’re so close—gotta find a stopper!',
        'Whoa—nice sprint! Hold on, let me check if I can slow you down!',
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
        'Whoa—you undercut me?! Haha, awesome trap!! My face was way too loud!',
        'Aw shucks, undercut! Still super impressed you pulled that off!',
      ],
      gin_human_pickup: [
        'Ooh, did that card help you?! Yay—wait, I mean, uh-oh!',
        'Good grab! Next time I’ll try tossing something less helpful!',
      ],
      gin_human_knock_or_gin: [
        'You knocked?! Awesome hand—let me count mine up quick!',
        'Whoa, beat me to it! Let’s see those melds!',
      ],
      gin_undercut: [
        'WAIT—I UNDERCUT YOU?! Woohoo!! Didn’t even plan that, what a surprise!',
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
        'Whoa—are they about to take ALL the Hearts?! That’s kinda amazing—and scary!',
        'Uh-oh, Moon alert! Somebody grab a little Heart quick!',
      ],
      hearts_broken: [
        'Ooh, Hearts are out! Now the exciting part begins!',
        'First Heart on the felt—stay sharp, everybody!',
      ],
      hearts_jack_diamonds: [
        'WOOHOO!! Jack of Diamonds—minus ten points!! Best card in the deck!',
        'Yes! Ten bonus points! Good boy, Jack!',
      ],
      hearts_human_dumped_queen: [
        'Whoa, you slipped the Queen onto me?! Haha, nicely played—ow!',
        'Aw shucks, thirteen points! Gotta admit, that was slick!',
      ],
      war_tie_clash: [
        'TIE ON {rankPlural}!! WAR!! Oh boy, this is my favorite part!',
        'WAR!! Three cards down—tail’s thumping so hard the table’s shaking!',
      ],
      war_pot_swept: [
        'WOOHOO!! {delta} cards!! What a giant pile!!',
        'YES!! Won the {delta}-card War!! High-five!!',
      ],
      war_clash: [
        'Ready, set, flip!! Hope it’s a big one!',
        'Ooh, let’s see who wins this skirmish!',
      ],
      war_upset: [
        'Whoa, you beat my big card?! Awesome flip—let’s go again!',
        'Aw shucks, huge win for you! Next pile’s mine!',
      ],
      grudge_payback: [
        'Haha, friendly payback! No hard feelings, right?!',
        'Tag, you’re it! Got a couple points right back!',
      ],
      winning_gloating: [
        'Wait—I’m in the lead?! WOOHOO!! Pinch my floppy ears!',
        'Out front and having the best time ever!',
      ],
      losing_grumble: [
        'Down a few points, still grinning ear to ear—comeback time!',
        'Aw shucks, trailing a bit—good thing comebacks are the most fun!',
      ],
      hand_win_celebration: [
        'I WON THE HAND?! YES!! Best game, best friends, best day EVER!',
        'Woohoo!! Happy dance under the bench—rematch?!',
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
        'Ooh, off to the pond! Love a good surprise draw!',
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
    },
  },

  // 9. Beau — Indian Peacock (The Vain Showboat, he/him)
  peacock: {
    thinkingHeavy: [
      'Hold your applause—genius requires a dramatic pause.',
      'One moment, darling. Do I win subtly, or with full tail-feathers?',
      'Hmm... let’s check the lighting before I unveil this masterpiece.',
      'Patience—every opening night builds suspense before the reveal.',
      'Wait. A showboat never settles for a dreary discard.',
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
        'A minor intermission—every masterpiece builds suspense from the pond.',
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
        'Ooh, stealing a bit of applause? Watch my next entrance.',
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
        'Ooh, theatrical Eight! Trying to borrow my flair, are we?',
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
        'Curtain drop!! Behold a spotless masterpiece—count your dreary deadwood!',
        'Grand finale! Lay ’em down and witness true Gin artistry!',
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
        'Black velvet suits {targetPoss} side far better—enjoy the Queen of Spades!',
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
        'The Jack of Diamonds!! Sparkling minus-ten—pure jewel craft!',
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
    },
  },

  // 10. Camille — Veiled Chameleon (The Shifty Opportunist, she/her)
  chameleon: {
    thinkingHeavy: [
      'Left eye on my fan, right eye on your chin... hold on.',
      'Wait. You shifted weight on that last card—let me read the angle.',
      'Hmm... blend in and wait, or pivot right under your nose?',
      'Hold steady. Two angles here, and one of ’em tricks you twice.',
      'One quiet beat—my scales are picking up a very interesting tell.',
      'Wait... are you laying bait, or hoping I don’t notice?',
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
      'Funny... every second you wait, your thumb drifts closer to the card you’re scared to play.',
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
        'Funny... my left eye swears you glanced straight at {rankPlural}. Hand ’em over.',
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
      gofish_human_miss_go_fish: [
        'Go Fish. Looks like my camouflage held up.',
        'Nothing here—Go Fish, and stop trying to read my scales.',
      ],
      gofish_human_wish: [
        'Pulled your own wish straight off the pond? Even my turret eyes didn’t see that.',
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
        'Scanning {targetPoss} fan... that micro-flinch says right here.',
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
        'Surprise finish—my deadwood vanished while you watched the tray.',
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
        'Mirroring your pace... until I don’t.',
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
    primaryLine: (t) => `You asked for that exact rank two turns ago, ${t}—still filed cleanly in my memory.`,
    replyLine: (a) => `Hey, powdered sugar messes with short-term recall, ${a}!`,
  },
  {
    attacker: 'bramwell',
    defender: 'barnaby',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'winning_gloating', 'hearts_moon_threat'],
    primaryLine: (t) => `Still tracking every card you dropped since Turn One, ${t}.`,
    replyLine: (a) => `Man, how do you remember all that without a snack break, ${a}?!`,
  },
  {
    attacker: 'barnaby',
    defender: 'bramwell',
    triggers: ['gofish_hook_called', 'hearts_moon_threat', 'c8_wild_suit_shift', 'winning_gloating'],
    primaryLine: (t) => `Boom! Beat THAT with your giant memory bank, ${t}!`,
    replyLine: (a) => `Nicely splashed, ${a}—though you did leave your high card sticking out two inches.`,
  },
  // Cleo needles Sunny's wagging tail; Sunny insists his tail has a mind of its own!
  {
    attacker: 'vesper',
    defender: 'clover',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'oldmaid_pluck_suspense', 'winning_gloating'],
    primaryLine: (t) => `Your tail thumped three times under the table, ${t}. You basically read your hand aloud.`,
    replyLine: (a) => `Hey, my tail has a mind of its own, ${a}! I was TRYING to look mysterious!`,
  },
  {
    attacker: 'vesper',
    defender: 'clover',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped'],
    primaryLine: (t) => `Enjoy the Queen of Spades, ${t}—your ears drooped the instant Spades led.`,
    replyLine: (a) => `Aw man, thirteen points, ${a}?! You’re still the sneakiest cat at the table!`,
  },
  {
    attacker: 'clover',
    defender: 'vesper',
    triggers: ['gofish_book_slammed', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Look at that match, ${t}! Bet even your sharp cat eyes didn’t expect that!`,
    replyLine: (a) => `Hmph. Pure sunshine luck, ${a}—enjoy it while my claws are sheathed.`,
  },
  // Beau and Glimmer spar over shiny Kings & who owns the spotlight!
  {
    attacker: 'peacock',
    defender: 'pip',
    triggers: ['gofish_book_slammed', 'c8_wild_suit_shift', 'winning_gloating', 'hearts_jack_diamonds'],
    primaryLine: (t) => `Eyes off the royal paint, ${t}—Kings belong on center stage, not in a twig nest!`,
    replyLine: (a) => `Ooh, shiny is MINE, ${a}! Your feathers aren’t even made of brass!`,
  },
  {
    attacker: 'pip',
    defender: 'peacock',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'c8_draw_two_attack', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Swooped the shiny set right out from under your spotlight, ${t}!`,
    replyLine: (a) => `How terribly gauche, ${a}! You’re upstaging my second act!`,
  },
  // Camille deadpans through Beau's showboating and calls his bluffs!
  {
    attacker: 'chameleon',
    defender: 'peacock',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'c8_wild_suit_shift', 'winning_gloating', 'grudge_payback'],
    primaryLine: (t) => `Hard to run a subtle bluff when your feathers puff out three feet wide, ${t}.`,
    replyLine: (a) => `It’s called presence, ${a}—something you wouldn’t understand hiding in the wallpaper!`,
  },
  {
    attacker: 'peacock',
    defender: 'chameleon',
    triggers: ['gofish_hook_called', 'c8_one_card_warning', 'hearts_moon_threat'],
    primaryLine: (t) => `Step out of the shadows and applaud true artistry, ${t}!`,
    replyLine: (a) => `Left eye says you’re bluffing, ${a}. Right eye says it’s almost cute.`,
  },
  // Jinx bounces off the rail telling Shelldon to hurry up; Shelldon calmly outwaits him!
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['c8_draw_two_attack', 'c8_wild_suit_shift', 'c8_one_card_warning'],
    primaryLine: (t) => `Wake up, ${t}! Fast lane coming straight through your shell!`,
    replyLine: (a) => `Burn all your Wilds early, ${a}, and I’ll stroll right past you at the finish.`,
  },
  {
    attacker: 'rocco',
    defender: 'aldous',
    triggers: ['gofish_hook_called', 'hearts_moon_threat', 'winning_gloating'],
    primaryLine: (t) => `Pick up the pace, ${t}! You’re moving slower than pond mud!`,
    replyLine: (a) => `Unhurried beats reckless every evening, ${a}.`,
  },
  {
    attacker: 'aldous',
    defender: 'rocco',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'winning_gloating', 'gofish_book_slammed', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Still bouncing off the chair rail, ${t}? Calm beats chaos every evening.`,
    replyLine: (a) => `Calm is snooze-ville, ${a}! Watch me flip this whole table next turn!`,
  },
  // Hank refuses to budge against Jinx's pranks & Gus's crumbs!
  {
    attacker: 'mochi',
    defender: 'rocco',
    triggers: ['gofish_book_slammed', 'c8_draw_two_attack', 'grudge_payback', 'winning_gloating'],
    primaryLine: (t) => `Jump around all day, ${t}—you still ain’t budging me off this lead.`,
    replyLine: (a) => `Ooh-ooh, challenge accepted, ${a}! Bet ten bananas I rattle you by Turn Five!`,
  },
  {
    attacker: 'mochi',
    defender: 'barnaby',
    triggers: ['gofish_book_slammed', 'hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'c8_wild_suit_shift'],
    primaryLine: (t) => `Keep your donut crumbs on your own half of the felt, ${t}.`,
    replyLine: (a) => `Hey, those crumbs are lucky, ${a}! Look how big my stack—okay, bad example!`,
  },
  // Cleo and Camille — two elite sharks trading icy mind games!
  {
    attacker: 'vesper',
    defender: 'chameleon',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped', 'hearts_moon_threat', 'c8_wild_suit_shift', 'winning_gloating'],
    primaryLine: (t) => `Your cheek scales warmed a fraction there, ${t}. Careful who you try to bluff.`,
    replyLine: (a) => `Maybe I warmed ’em on purpose, ${a}. Keep guessing.`,
  },
  {
    attacker: 'chameleon',
    defender: 'vesper',
    triggers: ['gofish_ask_hit_human', 'c8_draw_two_attack', 'oldmaid_pluck_suspense', 'grudge_payback'],
    primaryLine: (t) => `Clocked your trap two turns early, ${t}. Turns out two eyes beat narrowed slits.`,
    replyLine: (a) => `Tch—clever lizard. Enjoy the round while I sharpen my claws, ${a}.`,
  },
  // Hector vs Jinx — iron memory vs pure prank chaos!
  {
    attacker: 'bramwell',
    defender: 'rocco',
    triggers: ['hearts_moon_threat', 'c8_draw_two_attack', 'gofish_book_slammed'],
    primaryLine: (t) => `I remember every single card you’ve played since Turn One, ${t}.`,
    replyLine: (a) => `Yeah, well even I don’t know what I’m playing next, ${a}—beat THAT!`,
  },
  // Glimmer vs Hank — shiny-card covetousness vs immovable hooves!
  {
    attacker: 'pip',
    defender: 'mochi',
    triggers: ['gofish_ask_hit_human', 'gofish_hook_called', 'oldmaid_pluck_suspense'],
    primaryLine: (t) => `You’ve got a shiny King hidden under those big hooves, ${t}—I can feel it!`,
    replyLine: (a) => `Keep your beak off my pairs, ${a}, and nobody gets ruffled.`,
  },
  // Sunny and Shelldon — wholesome odd couple!
  {
    attacker: 'clover',
    defender: 'aldous',
    triggers: ['opening_deal', 'gofish_book_slammed', 'oldmaid_pair_relief', 'hand_win_celebration'],
    primaryLine: (t) => `Isn’t this the best card table ever, ${t}?!`,
    replyLine: (a) => `You certainly bring the sunshine, ${a}—just breathe once between turns!`,
  },
  // Gus blundering into Cleo's trap!
  {
    attacker: 'barnaby',
    defender: 'vesper',
    triggers: ['c8_draw_two_attack', 'gofish_hook_called', 'hearts_moon_threat'],
    primaryLine: (t) => `Haha, watch a real gut-instinct play, ${t}!`,
    replyLine: (a) => `Adorable, ${a}. You just walked straight into my trap—again.`,
  },
  // Wildcard table cross-talk for any remaining 3P / 4P seat pairings
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_draw_two_attack'],
    primaryLine: (t) => `Hold these extra two for me, ${t}—your hand looked a touch too light!`,
    replyLine: (a) => `Oh, real neighborly of you, ${a}. Don’t get comfortable!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['c8_one_card_warning'],
    primaryLine: (t) => `Down to my final card, ${t}—somebody better find a stopper quick!`,
    replyLine: (a) => `Table alert—don’t let ${a} coast out on a free suit!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_moon_threat'],
    primaryLine: (t) => `Nobody’s stopped my Hearts yet, ${t}—care to donate the rest?`,
    replyLine: (a) => `Wake up, table—somebody grab a cheap Heart before ${a} runs all twenty-six!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_queen_dumped_on_human', 'hearts_queen_dumped'],
    primaryLine: (t) => `Thought that Queen of Spades looked much cozier on your side, ${t}!`,
    replyLine: (a) => `Thirteen points with a grin, ${a}? Oh, I’m remembering that next deal!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['hearts_broken'],
    primaryLine: (t) => `Hearts are wide open now, ${t}—watch your voids!`,
    replyLine: (a) => `Way ahead of you, ${a}. Let’s see who eats the Queen first!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pluck_suspense'],
    primaryLine: (t) => `Hold that fan steady, ${t}—let’s see what you’re hiding on the end!`,
    replyLine: (a) => `Pick whichever you please, ${a}. Every one of ’em’s harmless—probably!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_book_slammed'],
    primaryLine: (t) => `Full set locked down, ${t}—try catching up to that tally!`,
    replyLine: (a) => `Enjoy the applause, ${a}—my next pull is closing the gap!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['gofish_hook_called'],
    primaryLine: (t) => `Double stakes on the table, ${t}—let’s see if your nerve holds!`,
    replyLine: (a) => `Bold call, ${a}! Hope your memory’s as sharp as your brag!`,
  },
];

function interpolateTemplate(template: string, ctx: BanterContext): string {
  const hasRank = ctx.rank !== undefined;
  const rkPlural = ctx.rank ? getRankPluralLabel(ctx.rank) : 'cards';
  const rkSingle = ctx.rank ? getRankLabel(ctx.rank) : 'that card';
  const cardBadge =
    ctx.rank && ctx.suit
      ? `${getRankShortLabel(ctx.rank)}${getSuitSymbol(ctx.suit)}`
      : ctx.suit
        ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}`
        : rkSingle;
  const suitBadge = ctx.suit ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}` : 'a brand-new suit';
  const targetObj = formatTargetObject(ctx.targetName, ctx.targetMascot);
  const targetPoss = formatTargetPossessive(ctx.targetName, ctx.targetMascot);
  const targetVocative = formatTargetVocative(ctx.targetName, ctx.targetMascot);
  const defaultDelta = ctx.trigger === 'war_pot_swept' ? 10 : 2;
  const deltaNum = ctx.pointsDelta ?? defaultDelta;
  const delta = String(deltaNum);
  const aDelta = `${indefiniteArticleForNumber(deltaNum)} ${delta}`;
  const capADelta = `${aDelta.charAt(0).toUpperCase()}${aDelta.slice(1)}`;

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
    .replace(/\{rankPlural\}/g, rkPlural)
    .replace(/\{rank\}/g, rkSingle)
    .replace(/\{card\}/g, cardBadge)
    .replace(/\{suit\}/g, suitBadge)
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

  return out;
}

const TRIGGER_MODE_MAP: Readonly<Record<BanterTrigger, ObservationMode>> = {
  opening_deal: 'tactical',
  thinking_heavy: 'tactical',
  self_insight: 'tactical',
  human_slow_play: 'tactical',
  gofish_ask_hit_human: 'swagger',
  gofish_robbed_by_human: 'salty',
  gofish_miss_pond: 'tactical',
  gofish_hook_called: 'swagger',
  gofish_book_slammed: 'swagger',
  gofish_human_miss_go_fish: 'swagger',
  gofish_human_wish: 'salty',
  gofish_refill_announce: 'tactical',
  gofish_human_meld: 'salty',
  gin_discard_taunt: 'tactical',
  gin_snatch_upcard: 'swagger',
  gin_knock_or_gin: 'swagger',
  gin_undercut_shock: 'salty',
  gin_human_pickup: 'tactical',
  gin_human_knock_or_gin: 'salty',
  gin_undercut: 'swagger',
  hearts_pass_exchange: 'tactical',
  hearts_queen_dumped_on_human: 'swagger',
  hearts_queen_dumped: 'swagger',
  hearts_ate_queen: 'salty',
  hearts_moon_threat: 'swagger',
  hearts_broken: 'tactical',
  hearts_jack_diamonds: 'swagger',
  hearts_human_dumped_queen: 'salty',
  c8_wild_suit_shift: 'swagger',
  c8_draw_two_attack: 'swagger',
  c8_one_card_warning: 'swagger',
  crazy_human_wild_eight: 'tactical',
  crazy_human_draw_two: 'salty',
  crazy_human_one_card: 'salty',
  oldmaid_pluck_suspense: 'tactical',
  oldmaid_pair_relief: 'swagger',
  oldmaid_safe_escape: 'swagger',
  oldmaid_human_paired: 'tactical',
  war_tie_clash: 'tactical',
  war_pot_swept: 'swagger',
  war_clash: 'tactical',
  war_upset: 'salty',
  grudge_payback: 'swagger',
  winning_gloating: 'swagger',
  losing_grumble: 'salty',
  hand_win_celebration: 'swagger',
  hand_loss_groan: 'salty',
  human_react_nice_play: 'swagger',
  human_react_no_way: 'swagger',
  human_react_go_fish: 'tactical',
  human_react_bluff_check: 'tactical',
  human_react_good_game: 'swagger',
};

function toneForMode(mode: ObservationMode): BanterSpeechLine['tone'] {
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
          (ctx.pointsDelta ?? 10) >= 25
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
    case 'hearts_queen_dumped':
      return {
        mode,
        core: isTableTarget
          ? `the Queen of Spades (+13) found a very cozy home on the center trick`
          : `the Queen of Spades (+13) found a very cozy home on ${targetPoss} trick`,
      };
    case 'hearts_ate_queen':
      return {
        mode,
        core: `stuck eating the Queen of Spades (+13)—somebody set that void up wickedly`,
      };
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
    case 'hearts_human_dumped_queen':
      return {
        mode,
        core: `dropping thirteen points of Queen of Spades straight into my lap`,
      };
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
        core: `deadlock on ${rkTarget}—three cards down and ten riding on the flip`,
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
    case 'human_react_nice_play':
      return {
        mode,
        core: `appreciate the nod—good cards deserve a little applause`,
      };
    case 'human_react_no_way':
      return {
        mode,
        core: `believe your eyes—that card really just landed right on cue`,
      };
    case 'human_react_go_fish':
      return {
        mode,
        core: `off to the pond I go—let’s see what turns up next`,
      };
    case 'human_react_bluff_check':
      return {
        mode,
        core: `calling a bluff? Step up and test what’s behind this fan`,
      };
    case 'human_react_good_game':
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
  'human_react_nice_play',
  'human_react_no_way',
  'human_react_go_fish',
  'human_react_bluff_check',
  'human_react_good_game',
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
    (tr) => !EARLY_RETURN_TRIGGERS.has(tr),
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
        obs.mode === 'swagger'
          ? v.swaggerOpeners
          : obs.mode === 'salty'
            ? v.saltyOpeners
            : v.tacticalOpeners;
      const closers =
        obs.mode === 'swagger'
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

export class ParlorBanterEngine {
  private recentHashes: string[] = [];
  private readonly maxRecentMemory = 96;
  private turnStepCounter = 0;
  private lastSpokenStep = -99;

  /** Live session memory for authentic callbacks & grudges */
  private stealsAgainstSeat = new Map<string, number>();
  private queenDumpsAgainstSeat = new Map<string, number>();

  public resetSessionMemory(): void {
    this.turnStepCounter = 0;
    this.lastSpokenStep = -99;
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

  private rememberLine(line: string): boolean {
    if (this.recentHashes.includes(line)) return false;
    this.recentHashes.push(line);
    if (this.recentHashes.length > this.maxRecentMemory) {
      this.recentHashes.shift();
    }
    return true;
  }

  private pickFreshFromList(list: readonly string[], seedNum: number): string {
    if (list.length === 0) return '';
    const start = safeIndex(seedNum, list.length);
    for (let offset = 0; offset < list.length; offset += 1) {
      const cand = list[(start + offset) % list.length];
      if (!this.recentHashes.includes(cand)) {
        this.rememberLine(cand);
        return cand;
      }
    }
    return list[start];
  }

  /** Picks an unseen bespoke template line if available; returns undefined once all templates were recently spoken. */
  private pickUnseenBespoke(
    list: readonly string[],
    ctx: BanterContext,
    seedNum: number,
  ): string | undefined {
    if (list.length === 0) return undefined;
    const start = safeIndex(seedNum, list.length);
    for (let offset = 0; offset < list.length; offset += 1) {
      const rendered = interpolateTemplate(list[(start + offset) % list.length], ctx);
      if (!this.recentHashes.includes(rendered)) {
        this.rememberLine(rendered);
        return rendered;
      }
    }
    return undefined;
  }

  public generateThinkingMutter(
    playerId: string,
    mascotId: MascotId,
    gameId: GameId,
    seedNum: number,
  ): BanterSpeechLine {
    const voice = CHARACTER_VOICES[mascotId] ?? CHARACTER_VOICES.mochi;
    const uSeed = toUint32(seedNum);
    // 28% of heavy thinking pauses share a quick playstyle self-insight tell!
    const useInsight = (mixSeed(uSeed, SALT_THINK_GATE) % 100) < 28;
    const insights = voice.selfInsights[gameId] ?? voice.selfInsights.go_fish;
    const pickSeed = mixSeed(uSeed, SALT_THINK_PICK);
    const line = useInsight
      ? this.pickFreshFromList(insights, pickSeed)
      : this.pickFreshFromList(voice.thinkingHeavy, pickSeed);
    return {
      playerId,
      mascotId,
      headline: line,
      detail: getMascotDef(mascotId).badge,
      tone: 'neutral',
    };
  }

  public generateSlowPlayNeedle(
    playerId: string,
    mascotId: MascotId,
    seedNum: number,
  ): BanterSpeechLine {
    const voice = CHARACTER_VOICES[mascotId] ?? CHARACTER_VOICES.mochi;
    const line = this.pickFreshFromList(voice.slowPlayNeedles, mixSeed(seedNum, SALT_SLOW_PICK));
    return {
      playerId,
      mascotId,
      headline: line,
      detail: 'Awaiting your play',
      tone: 'neutral',
    };
  }

  public shouldEmitForFrequency(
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
      const ok = gap >= 6 || roll < 60;
      if (ok) this.lastSpokenStep = this.turnStepCounter;
      return ok;
    }
    if (freq === 'balanced') {
      if (isHighDrama) {
        this.lastSpokenStep = this.turnStepCounter;
        return true;
      }
      if (this.turnStepCounter - this.lastSpokenStep < 2) return false;
      const ok = roll < 62;
      if (ok) this.lastSpokenStep = this.turnStepCounter;
      return ok;
    }
    // 'lively' (default for rich table camaraderie!)
    if (isHighDrama) {
      this.lastSpokenStep = this.turnStepCounter;
      return true;
    }
    const ok = roll < 84;
    if (ok) this.lastSpokenStep = this.turnStepCounter;
    return ok;
  }

  public generateExchange(ctx: BanterContext, seedNum: number): BanterExchange {
    const voice = CHARACTER_VOICES[ctx.speakerMascot] ?? CHARACTER_VOICES.mochi;
    const uSeed = toUint32(seedNum);
    const badge = getMascotDef(ctx.speakerMascot).badge;

    // 0. Direct handling for thinking_heavy / human_slow_play if routed via generateExchange
    if (ctx.trigger === 'thinking_heavy') {
      return {
        primary: this.generateThinkingMutter(ctx.speakerId, ctx.speakerMascot, ctx.gameId, uSeed),
      };
    }
    if (ctx.trigger === 'human_slow_play') {
      return {
        primary: this.generateSlowPlayNeedle(ctx.speakerId, ctx.speakerMascot, uSeed),
      };
    }

    // 1. Explicit self-insight trigger or periodic (~20%) organic playstyle tell on routine turns
    if (
      ctx.trigger === 'self_insight' ||
      ((ctx.trigger === 'gin_discard_taunt' ||
        ctx.trigger === 'gofish_miss_pond' ||
        ctx.trigger === 'hearts_pass_exchange') &&
        (mixSeed(uSeed, SALT_INSIGHT_GATE) % 100) < 20)
    ) {
      const insights = voice.selfInsights[ctx.gameId] ?? voice.selfInsights.go_fish;
      const insight = this.pickFreshFromList(insights, mixSeed(uSeed, SALT_INSIGHT_PICK));
      return {
        primary: {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: insight,
          detail: badge,
          tone: 'neutral',
        },
      };
    }

    // 2. Check for 2-speaker cross-table rival-to-rival banter in 3P/4P matches!
    // Never hijack human-targeted or table-targeted actions into an unrelated CPU-CPU exchange.
    const partnerCandidates = ctx.otherSeatedRivals?.filter(
      (r) => r.playerId !== ctx.speakerId && r.mascotId !== ctx.speakerMascot,
    );
    const isTargetDirected = TARGET_DIRECTED_TRIGGERS.has(ctx.trigger);
    const isExplicitSecondPersonTarget = Boolean(
      ctx.targetName && isSecondPersonSubject(ctx.targetName),
    );
    let preferredPartner: { playerId: string; mascotId: MascotId; name: string } | undefined;
    if (partnerCandidates && partnerCandidates.length > 0) {
      if (ctx.targetPlayerId) {
        preferredPartner = partnerCandidates.find((r) => r.playerId === ctx.targetPlayerId);
      } else if (ctx.targetMascot && !isExplicitSecondPersonTarget) {
        preferredPartner = partnerCandidates.find((r) => r.mascotId === ctx.targetMascot);
      } else if (!isTargetDirected) {
        preferredPartner =
          partnerCandidates[safeIndex(mixSeed(uSeed, SALT_PARTNER_PICK), partnerCandidates.length)];
      }
    }

    if (preferredPartner && (mixSeed(uSeed, SALT_CROSSTALK_GATE) % 100) < 48) {
      const matchingScripts = CROSS_TABLE_EXCHANGES.filter(
        (sc) =>
          sc.triggers.includes(ctx.trigger) &&
          (sc.attacker === '*' || sc.attacker === ctx.speakerMascot) &&
          (sc.defender === '*' || sc.defender === preferredPartner.mascotId),
      );
      // Prefer bespoke character-pair scripts over wildcard scripts, rotating within each tier
      const specificScripts = matchingScripts.filter(
        (sc) => sc.attacker !== '*' || sc.defender !== '*',
      );
      const wildcardScripts = matchingScripts.filter(
        (sc) => sc.attacker === '*' && sc.defender === '*',
      );
      const scriptSeed = mixSeed(uSeed, SALT_SCRIPT_PICK);
      const rotateTier = (tier: CrossTablePairScript[]): CrossTablePairScript[] => {
        if (tier.length <= 1) return tier;
        const offset = safeIndex(scriptSeed, tier.length);
        return [...tier.slice(offset), ...tier.slice(0, offset)];
      };
      const orderedScripts = [...rotateTier(specificScripts), ...rotateTier(wildcardScripts)];

      for (const script of orderedScripts) {
        const attackerName = resolveDisplayName(undefined, ctx.speakerMascot);
        const defenderName = resolveDisplayName(preferredPartner.name, preferredPartner.mascotId);
        const pText = script.primaryLine(defenderName, ctx);
        const rText = script.replyLine(attackerName, ctx);
        if (!this.recentHashes.includes(pText)) {
          this.rememberLine(pText);
          this.rememberLine(rText);
          return {
            primary: {
              playerId: ctx.speakerId,
              mascotId: ctx.speakerMascot,
              headline: pText,
              detail: `To ${defenderName}`,
              tone: 'positive',
            },
            reply: {
              playerId: preferredPartner.playerId,
              mascotId: preferredPartner.mascotId,
              headline: rText,
              detail: `To ${attackerName}`,
              tone: 'warning',
            },
          };
        }
      }
    }

    // 3. Hand-crafted character-voiced bespoke line (prioritized whenever an unseen line is ready!)
    const isRivalTarget = Boolean(ctx.targetPlayerId || ctx.targetMascot);
    const secondPersonClauseRe = /\b(you|your|yours|you['’]re|you['’]ve|you['’]ll|you['’]d)\b/i;
    const rawBespokePool =
      voice.situations[ctx.trigger] ??
      (ctx.trigger === 'hearts_queen_dumped'
        ? voice.situations.hearts_queen_dumped_on_human
        : undefined);
    const bespokePool =
      rawBespokePool && isRivalTarget
        ? (() => {
            const filtered = rawBespokePool.filter((tpl) => !secondPersonClauseRe.test(tpl));
            return filtered.length > 0 ? filtered : rawBespokePool;
          })()
        : rawBespokePool;
    const isHumanQuickReact = ctx.trigger.startsWith('human_react_');
    if (
      bespokePool &&
      bespokePool.length > 0 &&
      (isHumanQuickReact || (mixSeed(uSeed, SALT_BESPOKE_GATE) % 100) < 84)
    ) {
      const bespoke = this.pickUnseenBespoke(bespokePool, ctx, mixSeed(uSeed, SALT_BESPOKE_PICK));
      if (bespoke) {
        const mode = TRIGGER_MODE_MAP[ctx.trigger] ?? 'tactical';
        return {
          primary: {
            playerId: ctx.speakerId,
            mascotId: ctx.speakerMascot,
            headline: bespoke,
            detail: badge,
            tone: toneForMode(mode),
          },
        };
      }
    }

    // 4. Rich character-voiced clause composition with 96-turn anti-repeat rolling buffer
    const obs = buildSituationObservation(ctx);
    const rawOpeners =
      obs.mode === 'swagger'
        ? voice.swaggerOpeners
        : obs.mode === 'salty'
          ? voice.saltyOpeners
          : voice.tacticalOpeners;
    const rawClosers =
      obs.mode === 'swagger'
        ? voice.swaggerClosers
        : obs.mode === 'salty'
          ? voice.saltyClosers
          : voice.tacticalClosers;
    const openers = isRivalTarget
      ? (() => {
          const filtered = rawOpeners.filter((o) => !secondPersonClauseRe.test(o));
          return filtered.length > 0 ? filtered : rawOpeners;
        })()
      : rawOpeners;
    const closers = isRivalTarget
      ? (() => {
          const filtered = rawClosers.filter((c) => !secondPersonClauseRe.test(c));
          return filtered.length > 0 ? filtered : rawClosers;
        })()
      : rawClosers;

    let composed = '';
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const s = mixSeed(uSeed, (SALT_COMPOSE_BASE + Math.imul(attempt, 0x9e3779b9)) >>> 0);
      const opener = openers[safeIndex(s, openers.length)];
      const closer = closers[safeIndex(s >>> 8, closers.length)];
      const cadenceStyle = safeIndex(s >>> 16, 3);
      const candidate = composeClauses(opener, obs.core, closer, cadenceStyle);
      composed = candidate;
      if (this.rememberLine(candidate)) {
        break;
      }
    }

    return {
      primary: {
        playerId: ctx.speakerId,
        mascotId: ctx.speakerMascot,
        headline: composed,
        detail: badge,
        tone: toneForMode(obs.mode),
      },
    };
  }
}
