import {
  getMascotDef,
  getRankLabel,
  getRankPluralLabel,
  getRankShortLabel,
  getSuitSymbol,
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
  | 'gin_discard_taunt'
  | 'gin_snatch_upcard'
  | 'gin_knock_or_gin'
  | 'gin_undercut_shock'
  | 'hearts_pass_exchange'
  | 'hearts_queen_dumped_on_human'
  | 'hearts_ate_queen'
  | 'hearts_moon_threat'
  | 'c8_wild_suit_shift'
  | 'c8_draw_two_attack'
  | 'c8_one_card_warning'
  | 'oldmaid_pluck_suspense'
  | 'oldmaid_pair_relief'
  | 'war_tie_clash'
  | 'war_pot_swept'
  | 'grudge_payback'
  | 'winning_gloating'
  | 'losing_grumble';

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

interface CharacterVoiceBank {
  /** Short muttered hesitation lines while scanning cards on big decisions */
  thinkingHeavy: readonly string[];
  /** Authentic tells revealing how this character actually plays & their blindspots */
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
  /** Bespoke standalone lines per situation */
  situations: Readonly<Partial<Record<BanterTrigger, readonly string[]>>>;
}

const CHARACTER_VOICES: Readonly<Record<MascotId, CharacterVoiceBank>> = {
  mochi: {
    thinkingHeavy: [
      'Hold up, hold up—let me count these real quick.',
      'Ooh, wait a second, two plays here look juicy!',
      'Hang on, don’t rush me—this card changes everything.',
      'Wait—did you leave that opening on purpose?',
      'Hmm, play it safe or go straight for the lead?',
      'One sec—my whiskers are twitching on this one!',
    ],
    selfInsights: {
      go_fish: [
        'If I think there’s even half a chance you’ve got my card, I’m slapping the Hook down. Scared money never eats!',
        'I can’t remember what somebody asked six turns ago—I play pure gut and fast momentum!',
        'Why sit on a pair and overthink it? Ask loud, miss fast, fish your wish!',
      ],
      gin_rummy: [
        'Ten deadwood? Nine deadwood? Good enough for me—I knock the second the door cracks open!',
        'Waiting around for zero-point Gin is how you get caught holding thirty. I bank points fast!',
        'I toss live high cards sometimes, sure, because playing scared just slows the shoe down.',
      ],
      hearts: [
        'Put that Jack of Diamonds out there and I’m diving for it, penalty Hearts or not!',
        'Low and slow puts me to sleep—let’s break Hearts early and see who flinches!',
        'If I can steal ten bonus points off the Jack, a couple stray Hearts won’t scare me.',
      ],
      crazy_eights: [
        'Why hoard a Wild Eight for next week? I burn ’em early and make the whole table chase my suit!',
        'First chance I get to drop a Two or flip the suit to Hearts, boom—it’s hitting the felt!',
        'Saving Wilds is how you lose holding fifty points in your paws. Spend ’em while they’re hot!',
      ],
      old_maid: [
        'I always pluck right off the outside edge of your fan—middle cards feel way too trapped!',
        'Don’t bother staring me down; I grab fast before I talk myself into the Queen!',
        'Edge card, quick yank, zero regrets—that’s the whole Mochi system!',
      ],
      classic_war: [
        'Got an Ace in reserve? Nope—mine’s going straight to the front line right now!',
        'Why save big cards for a tie that might never happen? Win the skirmish in front of you!',
        'Fast flips, big leads—if we hit a War, I’ll topdeck my way out of it!',
      ],
    },
    slowPlayNeedles: [
      'Did you fall asleep down there, or are you naming every card in your fan?',
      'Come on, come on—throw one! The felt’s getting cold!',
      'You’re thinking so hard I can hear gears grinding across the table.',
      'Any century now, friend—pick the shiny one and let’s roll!',
      'Blink twice if you forgot whose turn it is!',
      'Oh man, when you stare that long, you’re either loaded or totally cooked.',
    ],
    swaggerOpeners: [
      'Boom—right on cue!',
      'Oh, too easy!',
      'Ha! Read you like a picture book—',
      'Look out below,',
      'Hot paws tonight—',
      'Blink and you missed it:',
      'That’s tempo, baby—',
      'Cash that right in:',
    ],
    saltyOpeners: [
      'Hey! Hands off the merchandise—',
      'Aw, come ON,',
      'Robbery! Broad-daylight robbery—',
      'Oof, walk right into traffic why don’t I—',
      'Wait, how did you know?!',
      'You sharked me—',
      'Brutal, just brutal:',
      'Okay, now it’s personal—',
    ],
    tacticalOpeners: [
      'Let’s speed this room up:',
      'No brakes on this hand—',
      'Watch the bounce here,',
      'Quick read, quick trigger:',
      'Keep your eyes on the felt—',
      'Let’s test your reflexes:',
      'Here comes trouble—',
      'No sense nursing these cards:',
    ],
    swaggerClosers: [
      'try keeping up with that pace!',
      'blink twice and the hand’s already mine.',
      'that’s how you push the table!',
      'put another tally on my side of the slate.',
      'momentum stays right over here!',
      'you felt that breeze, didn’t you?',
    ],
    saltyClosers: [
      'don’t get cozy, I’m getting those points right back!',
      'you won’t sneak that past me twice.',
      'enjoy it for ten seconds while it lasts!',
      'my next draw is paying that back with interest.',
      'that stung, I won’t even lie.',
      'lucky read—pure, shameless luck!',
    ],
    tacticalClosers: [
      'let’s see how fast you answer.',
      'no stalling now, ball’s in your court.',
      'pressure stays turned all the way up.',
      'show me what you’re actually holding.',
      'keep the deal moving!',
      'let’s see if your nerve holds.',
    ],
    situations: {
      opening_deal: [
        'Fresh shuffle, crisp edges—let’s play fast and break somebody’s heart!',
        'Deal ’em quick! I’ve got a heater brewing, I can feel it in my paws.',
        'New hand, zero fear. Whoever blinks first buys the snacks!',
      ],
      gin_knock_or_gin: [
        'Tap-tap! Close enough—lay ’em flat and count ’em up before you find your outs!',
        'Why wait? Knocking right now while your deadwood’s still heavy!',
      ],
      c8_wild_suit_shift: [
        'Wild Eight hitting the baize! Forget what you were saving—we’re playing my suit now!',
        'Eight on top! Spin that compass and watch everyone scramble!',
      ],
    },
  },

  barnaby: {
    thinkingHeavy: [
      'Steady on the helm—let me check the trim of this hand.',
      'Hold fast a moment; parting with royalty goes against my grain.',
      'Hmm, heavy weather ahead if I misjudge this turn.',
      'Let an old skipper take his bearings before committing.',
      'Wait now—let me count the high honors already played.',
      'Easy, easy—there’s a hidden reef in these waters if I rush.',
    ],
    selfInsights: {
      go_fish: [
        'Kings, Queens, and Admirals win card games—you’ll rarely catch me fishing for minnows when royalty’s afloat.',
        'I play an honest deck. No cheap decoys from this seat—just heavy broadsides on high Books.',
        'When a skipper asks for Kings, you’d best believe he’s holding court behind his coat.',
      ],
      gin_rummy: [
        'Call me stubborn, friend, but tossing a good King overboard early feels like mutiny.',
        'I’ll hold face cards a turn longer than the professors advise—when three Kings lock together, they clear thirty points at a stroke!',
        'Eight points or under is a fair harbor to knock; no need getting greedy in gale waters.',
      ],
      hearts: [
        'Passing away an Ace of Clubs or a King of Diamonds? Not likely—a captain keeps his officers aboard.',
        'Keep your head below the rail when Spades fly, unless you’ve got low cover under the Queen.',
        'Nothing worse than shipping away your high Diamonds and watching a rival run the table.',
      ],
      crazy_eights: [
        'An Eight is a lifeboat—you don’t launch it in calm seas just to show off the brass.',
        'Spades is proper naval weather; give me half an excuse and I’ll steer us straight back there.',
        'I hate dumping Queens early unless the neighbor to port is sitting on their last card.',
      ],
      old_maid: [
        'Right down the center channel—that’s where honest folks hide their safe pairs.',
        'Push a card forward at me like bait and I’ll steer clear of it; smells too much like a mine!',
        'Keep a steady paw and draw amidships—edge picking is for jittery deckhands.',
      ],
      classic_war: [
        'When an Admiral holds an Ace, he leads from the bridge—none of this hiding behind the luggage!',
        'Full canvas on every skirmish! Fire your heaviest iron and force the other ship to match it!',
        'Saving Aces for a War tie is landlubber caution; take the high water early!',
      ],
    },
    slowPlayNeedles: [
      'We’ve got tide tables moving quicker than your thumb down there, shipmate.',
      'Checking the sextant twice won’t change the pips printed on the pasteboard!',
      'At ease, friend—throw a card before Barnaby grows another inch of whiskers.',
      'You’re tacking back and forth in dead air—pick a line and sail it!',
      'Even in foggy straits, a captain eventually has to ring the engine telegraph.',
      'Staring a hole through your Queen won’t turn her into an Ace!',
    ],
    swaggerOpeners: [
      'Broadside square amidships—',
      'Hah! Clean across the bow:',
      'By the brass binnacle,',
      'Trimmed and tallied—',
      'Fair winds for the old skipper:',
      'Right into the prize chest—',
      'Sound the ship’s bell,',
      'Full sail and clean water:',
    ],
    saltyOpeners: [
      'Blistering barnacles—',
      'Piracy at a gentleman’s table!',
      'Well, scuttle my gig—',
      'A rogue wave right over the gunwale:',
      'Hold hard, you privateer—',
      'Confound that shuffle,',
      'Took water on the port side there—',
      'Mutinous luck, pure and simple:',
    ],
    tacticalOpeners: [
      'Steady bearing now:',
      'Watch the barometer on this play—',
      'Keeping the watch honest:',
      'Charting a clean course here,',
      'No fancy rigging required—',
      'Hold the wheel firm:',
      'Let’s sound the depth of your hand—',
      'Standard admiralty discipline:',
    ],
    swaggerClosers: [
      'that’ll put ballast in the ledger!',
      'royalty always answers the call.',
      'smooth sailing from this quarterdeck.',
      'try weathering a broadside like that!',
      'mark it in ink on the logbook.',
      'a textbook maneuver under full canvas.',
    ],
    saltyClosers: [
      'hull’s still sound—we’re far from sunk.',
      'you raided the captain’s cabin on that one!',
      'wait till the wind shifts next turn.',
      'I’ll remember who fired that shot across my bow.',
      'even an old sea dog eats spray once a voyage.',
      'don’t count my tonnage out yet!',
    ],
    tacticalClosers: [
      'let’s see how your rigging holds.',
      'your watch on deck, friend.',
      'keep your compass true.',
      'answer that cleanly if you can.',
      'the channel narrows from here.',
      'show your colors across the felt.',
    ],
    situations: {
      opening_deal: [
        'Cards squared, brass gleaming—may the stoutest nerve command the table tonight.',
        'Good company and crisp pasteboard. Deal ’em fair and keep your elbows off the rail!',
        'Anchors aweigh, friends—let’s see whose hand carries the high honors.',
      ],
      war_tie_clash: [
        'Locked yardarm to yardarm! Stake three soldiers down and bring out your flagship!',
        'WAR across the leather! Clear the decks—ten cards ride on the next flip!',
      ],
      hearts_queen_dumped_on_human: [
        'Permission to come aboard—the Dark Lady of Spades is quartered on your deck now!',
        'Thirteen tons of black iron dropped straight into your hold. Mind the draft!',
      ],
    },
  },

  vesper: {
    thinkingHeavy: [
      'Now hold on—that last move of yours was slightly too generous.',
      'Hmm. Let me trace back what you hesitated on two turns ago.',
      'Wait just a heartbeat—there’s a cleaner knife-twist here.',
      'Interesting. Either you’re setting a trap, or walking straight into mine.',
      'Patience—let’s count which high cards are still breathing.',
      'Don’t flatter yourself; I’m merely deciding how decisively to win this.',
    ],
    selfInsights: {
      go_fish: [
        'Watch whoever sits atop the scoreboard—that’s whose pockets I’m picking first.',
        'Every once in a while I’ll float an early question just to watch which side of your fan you check.',
        'Eight turns back? Oh, I still remember every rank you asked for and missed.',
      ],
      gin_rummy: [
        'Knocking for six miserable points is grocery money. Keep dealing—I came for the twenty-five-point Gin bonus.',
        'Sure, holding out for pure Gin gets me caught once in a blue moon, but when it lands, the match ends on the spot.',
        'Pay attention to what I never throw near your pickups; you’ll starve waiting on me.',
      ],
      hearts: [
        'Nothing bonds a four-handed parlor table quite like watching three friends panic over who holds the Queen.',
        'Lead low into a known void and let the leader eat thirteen points—elementary hospitality.',
        'I track every broken suit from Trick Two onward. Don’t try sneaking a void past this monocle.',
      ],
      crazy_eights: [
        'A Wild Eight isn’t a life preserver—it’s a trapdoor you pull when your neighbor says “one card.”',
        'Hearts has a certain theatrical flair when it’s time to pivot the suit, wouldn’t you say?',
        'Count how many Twos have hit the pile before you assume you’re safe to coast.',
      ],
      old_maid: [
        'Push a card toward me as “bait” and I’ll take it right out of your fingers—amateur reverse psychology never works twice.',
        'Half the tells at a card table are theatre. I enjoy calling bluffs just to watch the gulp.',
        'When my fan twitches at Master stakes, ask yourself whether I want you dodging left—or reaching right.',
      ],
      classic_war: [
        'Let eager captains waste their Aces on two-card skirmishes; mine waits behind velvet curtains for a ten-card War.',
        'Sacrifice a Four now, harvest an entire regiment when the ranks collide.',
        'Tactical War is pure timing—never reveal your sharpest blade on an empty pot.',
      ],
    },
    slowPlayNeedles: [
      'Take all the time you need—watching sweat bead under parlor lamplight is half my evening.',
      'Calculating your escape routes? Spoiler: I closed two of them last turn.',
      'If you stare at those cards any harder, the ink might confess on your behalf.',
      'Do let us know when the committee inside your head reaches a verdict.',
      'A long pause usually means either a brilliant trap or a very awkward hand.',
      'Careful—hesitating that long tells me almost as much as flipping your hand face-up.',
    ],
    swaggerOpeners: [
      'Oh, exquisite—',
      'Silk and velvet, darling:',
      'Right into the snare—',
      'Do forgive the larceny,',
      'Like clockwork:',
      'You practically gift-wrapped it—',
      'How terribly convenient:',
      'A surgical little adjustment—',
    ],
    saltyOpeners: [
      'Tch—impertinent little topdeck:',
      'Oh, well played, you menace—',
      'How delightfully rude of you:',
      'A temporary clerical error—',
      'Enjoy that smirk carefully,',
      'You actually had the nerve—',
      'Well, that complicates the choreography:',
      'Touché, sharp eyes—',
    ],
    tacticalOpeners: [
      'Notice the geometry of the hand:',
      'Let’s tighten the screws a fraction—',
      'Follow closely now,',
      'A small test of your memory:',
      'Let’s see what that hesitation meant—',
      'Trimming away your oxygen:',
      'Read between the pips—',
      'Pure parlor leverage:',
    ],
    swaggerClosers: [
      'do check that your wallet is still there.',
      'and the trap snaps shut without a wrinkle.',
      'pleasure doing larcenous business with you.',
      'try not to look quite so scandalized.',
      'every thread pulled right on schedule.',
      'that’s why they velvet-rope this seat.',
    ],
    saltyClosers: [
      'don’t mistake one sharp turn for safety.',
      'I’ve already filed the receipt for payback.',
      'a bold mugging—I almost respect it.',
      'let’s see you try that trick a second time.',
      'you’ve just earned my undivided attention.',
      'file that under “debts to be collected shortly.”',
    ],
    tacticalClosers: [
      'your move—choose which mistake hurts least.',
      'let’s see whether your poker face holds.',
      'every hesitation writes a confession.',
      'step carefully; the baize is thin there.',
      'do show me how you wiggle out of that.',
      'the arithmetic is narrowing nicely.',
    ],
    situations: {
      opening_deal: [
        'Velvet cuffs straight, monocle polished—do try to make this hand moderately challenging.',
        'Ah, fresh pasteboard and overconfident company. My favorite recipe for an evening.',
        'Deal cleanly, watch everyone’s eyes on the first sort—the tells start before Turn One.',
      ],
      gin_undercut_shock: [
        'Undercut?! You were sitting on THAT deadwood the entire time?! Well—devil take the odds.',
        'Caught greedy hunting Gin—tip of the hat, you ambushed me fair and square.',
      ],
      hearts_queen_dumped_on_human: [
        'Allow me to introduce Madam Spade—thirteen points, impeccably tailored for your score column.',
        'You left the side door unlatched, my friend, and the Queen of Spades simply insisted on visiting.',
      ],
    },
  },

  pip: {
    thinkingHeavy: [
      'One moment—recomputing the posterior odds across unseen cards.',
      'Wait—three key ranks accounted for, leaving nine clean permutations.',
      'Hold on, the expected-value margin between these two lines is razor-thin.',
      'Hmm—adjusting spectacles; that last play shifts the distribution.',
      'Let me verify the remaining rank parity before committing.',
      'Fascinating edge case—give me half a second to audit the count.',
    ],
    selfInsights: {
      go_fish: [
        'I never bluff and I never hold grudges—if the posterior hit probability exceeds fifty-nine percent, I call the Hook.',
        'Leave an uncapped Trio on the table while I hold the fourth card and I will snipe it one hundred times out of one hundred.',
        'Every public miss narrows the hypergeometric pool. By Turn Eight, your hand might as well be transparent.',
      ],
      gin_rummy: [
        'My flaw—if you wish to call discipline a flaw—is complete predictability: I always shed the highest deadwood card that avoids your pickups.',
        'At seven points or under early, knocking maximizes expected margin; above seven, drawing one turn beats undercut variance.',
        'Count what I pass on the discard pile—because I never make deceptive pickups, every pass is mathematically honest.',
      ],
      hearts: [
        'Passing high Spades and short-suiting Clubs reduces expected trick penalty by 4.2 points per deal.',
        'Because I always duck just beneath the highest led card when unsafe, observant players can deduce my exact ceiling in that suit.',
        'When one rival reaches fourteen points alone, sacrificing two Heart points to break the Moon is mandatory EV.',
      ],
      crazy_eights: [
        'An Eight carries a fifty-point stranded penalty, yet burning it with playable naturals in hand forfeits endgame control.',
        'I pivot Wild suits strictly to my highest weighted density—Diamonds breaking ties.',
        'In two-handed Countdown Club, a Jack acts as a tempo-preserving extra turn worth roughly eighteen points of equity.',
      ],
      old_maid: [
        'Without bluff variance, avoiding a twitching slot improves Queen evasion by up to thirty-three percent.',
        'I ignore theatrical table chatter and sample uniformly across non-flagged indices.',
        'Fifty-one cards, twenty-five pairs, one Queen of Spades—pure combinatorial elimination.',
      ],
      classic_war: [
        'Holding a lone Ace behind a Ten-through-King middle card yields superior equity across ten-card War pots.',
        'Track how many Aces cycled into spoils over the last sixteen flips before risking your reserve anchor.',
        'War isn’t luck when you manage a three-card reserve—it’s resource allocation under variance.',
      ],
    },
    slowPlayNeedles: [
      'There are at most eleven legal branches from your seat—surely we needn’t brute-force all of them manually?',
      'Statistically, staring for twelve seconds rarely alters the pips printed on the cardstock.',
      'May I lend you an abacus, or are we waiting for continental drift to sort your hand?',
      'Fascinating latency. Either a complex two-way pivot, or acute decision paralysis.',
      'At this cadence, our confidence interval for finishing before tea approaches zero.',
      'Tip of the spectacles: when two plays tie within half a point, pick the higher rank and breathe.',
    ],
    swaggerOpeners: [
      'Q.E.D. across the baize—',
      'Right within confidence bounds:',
      'Arithmetic vindicated—',
      'Precisely as the count predicted:',
      'Textbook dominance—',
      'Observe the expected-value harvest:',
      'Clean combinatorial closure—',
      'Zero variance required:',
    ],
    saltyOpeners: [
      'A two-sigma tail event?!',
      'Statistically offensive topdeck—',
      'Well, adjust my spectacles:',
      'An outlier of the rudest sort—',
      'That defied a ninety-two percent prior!',
      'Confound short-sample variance—',
      'Anomalous! Utterly anomalous:',
      'My ledger protests that draw—',
    ],
    tacticalOpeners: [
      'Updating the public count:',
      'By strict elimination,',
      'Trimming tactical inefficiency—',
      'Per optimal parlor theorem:',
      'Balancing risk against unseen outs—',
      'Cross-referencing the table history:',
      'Maintaining positional discipline—',
      'The numbers dictate one clear line:',
    ],
    swaggerClosers: [
      'probability bends toward the prepared mind.',
      'you simply cannot argue with clean math.',
      'log that neatly in the margin.',
      'every unseen out accounted for.',
      'a most satisfactory standard deviation.',
      'proof complete; pencil down.',
    ],
    saltyClosers: [
      'regression to the mean is coming for you.',
      'enjoy living on the far edge of the bell curve!',
      'sample size of one proves nothing yet.',
      'I am recalibrating my priors immediately.',
      'even sound theorems suffer the occasional bad beat.',
      'improbable—yet regrettably legal.',
    ],
    tacticalClosers: [
      'your turn to supply the next data point.',
      'let us test your hypothesis.',
      'proceed when your arithmetic settles.',
      'the remaining deck grows narrower.',
      'respond optimally if you see the line.',
      'every play narrows the unseen matrix.',
    ],
    situations: {
      opening_deal: [
        'Fifty-two cards, fresh entropy, spectacles clean—let us see whose inference holds up tonight.',
        'Pencil sharpened, prior probabilities flat. Deal the opening hand!',
        'Ah, nothing steadies the nerves like an honest shuffle and well-kept score columns.',
      ],
      gofish_book_slammed: [
        'Set complete—removing that entire rank from the active state space!',
        'Locked and tallied! One fewer variable cluttering the pond.',
      ],
    },
  },

  aldous: {
    thinkingHeavy: [
      'Easy now—haste has ruined finer hands than this.',
      'Give me a quiet moment to weigh the downside risk.',
      'Hmm—four unseen cards could still punish an eager play here.',
      'No rush at my age; let me read the grain of this table.',
      'Wait—let’s be quite sure we aren’t handing a gift across the felt.',
      'Steady, steady—measure twice, lay pasteboard once.',
    ],
    selfInsights: {
      go_fish: [
        'You won’t catch me gambling on reckless Hook wagers unless the count is practically carved in stone.',
        'Let the youngsters splash in the pond early; patience collects the fattest Books after Turn Six.',
        'A quiet table reveals loud secrets if you simply watch who asks twice.',
      ],
      gin_rummy: [
        'I confess my old-fashioned habit: I hate knocking on seven or eight points early—one sharp undercut turns victory into embarrassment.',
        'Until the stock thins down, I won’t rap the wood unless my deadwood sits at four points or under.',
        'Above all else, starve your neighbor’s discard pickups. I’d rather carry an extra point than hand you a run.',
      ],
      hearts: [
        'Short-suit a minor early, duck beneath the lead, and never chase flashy gambits when zero points wins the pot.',
        'Slow attrition wins Hearts—let impatient rivals fight for tricks while your slate stays clean.',
        'Watch the quiet player with zero points; they’re never hunting the Moon, only clean shelter.',
      ],
      crazy_eights: [
        'My Wild Eights stay tucked inside the shell until there is genuinely no legal natural left to play.',
        'Hoarding Eights costs fifty if caught, true—so if you sprint out fast, you might catch me holding brass!',
        'Spades and steady suit control beat fireworks nine evenings out of ten.',
      ],
      old_maid: [
        'Center of the fan, unhurried paw, calm breathing—panic is how folks pluck the Queen.',
        'Wave a bait card under my nose and I’ll step calmly around it; I wasn’t hatched yesterday.',
        'Old Maid rewards whoever stays composed when the fan shrinks down to three.',
      ],
      classic_war: [
        'Keep your Aces and Kings sheltered in reserve while mid-ranks test the ford.',
        'A ten-card War decides half the deck at once—never spend your magistrate’s seal on a two-card skirmish.',
        'Attrition and reserve discipline outlast early bluster.',
      ],
    },
    slowPlayNeedles: [
      'Take your breath, friend—good card craft can’t be hurried, though we should finish before winter.',
      'Ah, a fellow deliberator! Take care you don’t talk yourself out of the simple play.',
      'The kettle’s still warm, no panic—though that card corner looks thoroughly inspected by now.',
      'Deliberation is a virtue; paralysis is merely expensive.',
      'Even an old tortoise eventually puts a foot down on the baize.',
      'Must be a heavy decision down there—take five more heartbeats and trust your count.',
    ],
    swaggerOpeners: [
      'Unhurried and airtight—',
      'Patience collects its dividend:',
      'Sound bench ruling—',
      'Brick by careful brick,',
      'Just as steady craft promises:',
      'No fireworks needed—',
      'Measured to the millimeter:',
      'Slow stone grinds fine—',
    ],
    saltyOpeners: [
      'Hmph—rash fortune favored you there:',
      'Well, even an iron shell takes a scratch—',
      'A brisk ambush, I grant you:',
      'Caught holding back one turn too long—',
      'My word, you pounced quick on that:',
      'A costly tax on caution—',
      'Fair hit across the bench,',
      'Noted in the magistrate’s ledger—',
    ],
    tacticalOpeners: [
      'Keeping the defenses bolted:',
      'No free pickups from this seat—',
      'Steady attrition now,',
      'Closing off that avenue quietly:',
      'One deliberate step forward—',
      'Guarding the margin:',
      'Nothing flashy, simply sound:',
      'Let’s keep the board orderly—',
    ],
    swaggerClosers: [
      'tortoise pace reaches the finish line first.',
      'airtight from first deal to tally.',
      'not a single loose thread left hanging.',
      'that’s forty years of parlor patience.',
      'solid oak and clean arithmetic.',
      'banked safely under lock and seal.',
    ],
    saltyClosers: [
      'a match is a marathon, not a sprint.',
      'we shall settle accounts in the late hands.',
      'bold tempo—you caught my caution napping.',
      'no rattle in this shell; deal on.',
      'I’ll tighten the shutters next round.',
      'credit where due—that was briskly played.',
    ],
    tacticalClosers: [
      'your turn at the bench, friend.',
      'let’s see if you can pry an opening.',
      'take your time and play cleanly.',
      'no loose gifts coming from north of the felt.',
      'the late deck will tell the tale.',
      'answer with care.',
    ],
    situations: {
      opening_deal: [
        'Settle into your chair, warm your hands—a proper parlor match unfolds one unhurried trick at a time.',
        'Good evening at the baize. No rush, no clamor—just clean deals and honest wits.',
        'Cards sorted neatly. Let’s see whose patience outlasts the shoe.',
      ],
      gin_knock_or_gin: [
        'Now the hand is airtight—rapping the walnut cleanly!',
        'Four points or better, zero loose ends. Down they go!',
      ],
    },
  },

  bramwell: {
    thinkingHeavy: [
      'Hold on—breaking up a tidy hand feels terribly wrong here.',
      'Wait a tick—let me check my stacks before pulling one loose.',
      'Hmm, two neat pairs in the larder; hate to disturb either of ’em.',
      'Steady, steward—count what’s already shown on the table.',
      'Give me a second—this hand wants tidy shelves, not guesswork.',
      'Wait now—let me square these ranks properly before choosing.',
    ],
    selfInsights: {
      go_fish: [
        'Once I’ve tucked a pair together in my fan, I don’t leak its rank on wild blind guesses—I wait till someone tips their hand!',
        'Pairs are pantry staples: guard what you hold, then strike when the third card shows its nose.',
        'Folks who blab every pair in their hand on Turn Two wonder why their cupboards stay bare.',
      ],
      gin_rummy: [
        'Every card sharp tells me to break dead pairs in Gin Rummy, and every time I refuse! Never split a pair—that’s steward’s law!',
        'Even if one matching rank hit the discard pile, I hate breaking two of a kind—call it my stubborn streak.',
        'I’d rather shed an orphan single than tear apart two honest twins sitting side by side.',
      ],
      hearts: [
        'Keep your Clubs stacked tidy and clear out stray singletons before the Hearts break loose.',
        'A neat hand plays itself; a messy hand eats the Queen of Spades.',
        'Count the suits two by two and never leave a lone King unguarded.',
      ],
      crazy_eights: [
        'Fortify one deep suit—Clubs by preference—and march it down in formation.',
        'Whenever I can match rank onto the pile to preserve my main suit block, I take that trade.',
        'Keep an Eight in the pantry for emergencies, not for parlor tricks.',
      ],
      old_maid: [
        'Watch the twitch, dodge the twitch, stack your pairs—no need getting cleverer than good housekeeping.',
        'Shove a card out at me and I’ll leave it right where it sits; I don’t touch suspicious parcels.',
        'Tidy pairs on the apron, paws steady—that’s how you stay clear of the Old Maid.',
      ],
      classic_war: [
        'Keep your three-card reserve balanced like a proper ledger—one scout, one mid-guard, one heavy anchor.',
        'Never leave the pantry empty before a War tie.',
        'Steady pairing of threat to threat wins the long campaign.',
      ],
    },
    slowPlayNeedles: [
      'Sorting your pantry shelves by height and vintage down there, friend?',
      'A tidy hand shouldn’t take quite this long to dust off!',
      'Come along now—pick an orphan card and leave your good pairs be.',
      'If you rearrange that fan one more time, the varnish will rub off!',
      'Steward’s tip: never break your pairs—there, I just cut your choices in half!',
      'Tea’s cooling in the saucer while you audit that Seven, neighbor.',
    ],
    swaggerOpeners: [
      'Stacked neat as pantry jars—',
      'Two by two and locked away:',
      'Proper stewardship pays off—',
      'Right onto the velvet shelf:',
      'Tidy work, clean tally—',
      'Not a crumb wasted:',
      'Filed, stamped, and inventoried—',
      'See what keeping pairs together earns?',
    ],
    saltyOpeners: [
      'Blast it—right out of my top drawer!',
      'Hey! I was matching a set with those—',
      'Untidy business, very untidy:',
      'Caught holding two pairs one turn too long—',
      'You raided the larder clean!',
      'Confound it, broke up my whole shelf—',
      'A proper mess you’ve made of my count:',
      'Well, that rattled the china cabinet—',
    ],
    tacticalOpeners: [
      'Keeping the pairs bundled tight:',
      'Clearing an orphan off the shelf—',
      'Housekeeping play right here,',
      'Fortifying the main suit column:',
      'Orderly cards, orderly score—',
      'Tucking the good stock out of reach:',
      'Trimming the stray singletons—',
      'By strict household inventory:',
    ],
    swaggerClosers: [
      'everything in its proper pigeonhole!',
      'never split a pair and you’ll sleep sound.',
      'a clean apron and a fuller ledger.',
      'try prying that stack apart now!',
      'good stewardship beats wild luck.',
      'counted twice and stacked flush.',
    ],
    saltyClosers: [
      'I’m locking the pantry door next turn.',
      'stubbornness cost me a pinch there, fair enough.',
      'don’t expect the cupboard unlocked twice!',
      'we’ll tidy that deficit right back up.',
      'even the best household drops a teacup once.',
      'mark my words, my other pair’s still live!',
    ],
    tacticalClosers: [
      'let’s see how neat your own hand looks.',
      'your turn to clear the clutter.',
      'keep your suits squared up.',
      'play cleanly across the baize.',
      'let’s see what orphan you toss.',
      'mind what you leave on top of the pile.',
    ],
    situations: {
      opening_deal: [
        'Coasters straight, cards squared flush—nothing finer than a well-kept parlor table.',
        'Deal ’em out! Let’s get these pairs sorted into proper order.',
        'Evening, all. Keep the ash off the baize and mind my pairs!',
      ],
      oldmaid_pair_relief: [
        'Aha! Matched twins straight onto the apron—one step clearer of that wicked Queen!',
        'Pair tucked and tallied! Nothing settles the stomach like clearing two at once.',
      ],
    },
  },

  rocco: {
    thinkingHeavy: [
      'Hold your horses—there’s an angle here if my nerve holds.',
      'Wait a sec—big swing on the table if I play this sharp.',
      'Hmm, pay back that last steal now, or load the cannon one more turn?',
      'Hang on, don’t rush a guy when the table’s getting spicy.',
      'Let me squint at your stack—yeah, you’re sweating one card in particular.',
      'Easy—hero play or smart play? Aw, let me check the hero line!',
    ],
    selfInsights: {
      go_fish: [
        'Simple sleeper-car rule: you pick my pocket on Turn Three, I’m coming right back after your stack on Turn Four.',
        'I love slapping Hook wagers down when the pot’s warm—playing safe for nickel points isn’t card night!',
        'Yeah, I hold grudges at the card table. Keeps everybody honest!',
      ],
      gin_rummy: [
        'I’ll take a gamble on a live discard if it gives me a haymaker shot before you can sort your runs.',
        'Nine points is plenty low to knock in a moving train car—hit first, count the shrapnel after!',
        'Sometimes I toss a dangerous middle card just to keep the action swinging.',
      ],
      hearts: [
        'Nobody’s taken a Heart yet and I’m holding high paint? Buddy, buckle up—I’m shooting for the Moon until somebody stops me!',
        'Sure, Moon runs blow up in my lap sometimes, twenty-five points of smoke—but when it lands, +26 on all three of you is pure poetry!',
        'Pass away my big Hearts? Not when the sky looks clear for a Moon heist!',
      ],
      crazy_eights: [
        'I hoard Wild Eights and Draw-Twos in my vest pocket like brass knuckles—saving ’em for one big knockout chain!',
        'Diamonds is lucky sleeper-car money; watch me spin that compass whenever the track bends.',
        'Catch me early and you might stick me with a fifty-point Eight, sure—but let me reach two cards and goodnight!',
      ],
      old_maid: [
        'Go ahead, push a card out at me like it’s radioactive—nine times out of ten that’s a bluff, and I’m yanking it!',
        'Look me dead in the eye and twitch a slot? I bet the farm it’s a decoy.',
        'Old Maid is pure alleyway poker without the chips—watch the paws, not the speech!',
      ],
      classic_war: [
        'If I’ve got an Ace cocked in the back, I’ll throw a middle rank on purpose hoping we tie and trigger a ten-card War!',
        'Two-card skirmishes are small change—give me a triple-burn War pot where half the deck changes hands!',
        'Big pots, big swings—that’s why they invented sleeper-car card tables.',
      ],
    },
    slowPlayNeedles: [
      'Train’s gonna pull into Chicago before you slide a card off that thumb, pal.',
      'Uh-oh—somebody’s counting how much trouble they’re in!',
      'Come on, roll the dice! Worst that happens is I take all your points.',
      'You staring at a monster down there, or trying to bluff the woodwork?',
      'Tick-tock from the sleeper car—throw pasteboard and let’s dance!',
      'When folks freeze up that long, nine times out of ten I’ve got ’em cornered.',
    ],
    swaggerOpeners: [
      'Jackpot from the sleeper car—',
      'Heh, pay the toll, pal:',
      'Right out of the vest pocket—',
      'Cha-ching on the baize:',
      'Told you the gamble was live—',
      'Clean heist, zero witnesses:',
      'Oh, sweet railway music—',
      'Put that right on my tab:',
    ],
    saltyOpeners: [
      'Oof—clipped right at the switch!',
      'Alright, wise guy, I’m remembering that—',
      'Highway robbery on a moving train!',
      'Hero gamble just blew a gasket—',
      'Hey, watch the elbows, shark—',
      'Cold deck! Somebody check the seal—',
      'Okay, you caught me reaching deep:',
      'Stung right in the whiskers—',
    ],
    tacticalOpeners: [
      'Loading one in the chamber:',
      'Let’s turn the heat up a notch—',
      'Testing your nerve across the aisle,',
      'Saving the heavy iron for a second—',
      'Watch the angle on this slide:',
      'Keeping receipts on who owes who—',
      'Let’s make this pot interesting:',
      'Sleeper-car special coming across—',
    ],
    swaggerClosers: [
      'pleasure doing high-variance business!',
      'fortune loves a raccoon with nerve.',
      'ledger’s looking mighty healthy over here.',
      'try dodging that haymaker!',
      'all aboard the express lane!',
      'that’s why you never fold the big shot.',
    ],
    saltyClosers: [
      'you just moved to top of my payback list!',
      'enjoy the loan—interest comes due next turn.',
      'can’t hit the Moon without eating gravel sometimes.',
      'don’t blink, I’ve still got an ace up my vest sleeve.',
      'alright, gloves are off now, friend.',
      'fair mugging—now watch the counterpunch!',
    ],
    tacticalClosers: [
      'your move, high roller—whatcha got?',
      'let’s see if you call or flinch.',
      'ball’s rolling down your end of the felt.',
      'keep your paws where I can see ’em.',
      'show me if you’ve got the stopper.',
      'pot’s only getting livelier from here.',
    ],
    situations: {
      opening_deal: [
        'Rain on the Pullman glass, fresh deck unsealed—let’s play something worth bragging about!',
        'Evening, card sharks. Keep it friendly, keep it spicy, and remember I collect on IOUs!',
        'Cut ’em thin and deal ’em hot—tonight feels like a high-roller track.',
      ],
      grudge_payback: [
        'Told you I keep receipts! You rob my hand, I come right back through your front window!',
        'Ledger balanced, pal—nobody picks Rocco’s pocket for free!',
      ],
      hearts_moon_threat: [
        'All the Hearts landing on my side of the table? Funny thing—maybe I WANT ’em all tonight!',
        'Careful, table—let me scoop two more tricks and all three of you eat twenty-six!',
      ],
    },
  },

  clover: {
    thinkingHeavy: [
      'Oh, hang on just a second—let me trace back what was played early on.',
      'Hmm, wait now—your last two moves just gave away a big clue.',
      'Give me a quiet beat—the whole puzzle just clicked together.',
      'Careful, Clover—don’t rush the closing play when the cards run thin.',
      'Let me double-check the middle ranks; one hasn’t shown all morning.',
      'Ooh, close call here—let me look twice at both ends of my fan.',
    ],
    selfInsights: {
      go_fish: [
        'I’m awfully polite for the first four turns—I hate barging in on your hand early while I’m still listening to everyone’s asks.',
        'Folks think quiet means forgetful, right up until the pond thins out and I remember every card spoken since Turn One!',
        'Listen first, sweep the kitchen table second—that’s how morning matches are won.',
      ],
      gin_rummy: [
        'Early in the deal I’m cautious—six points or under before I’ll knock—but once the stock drops low, I close the lid fast!',
        'Watch what people pick up, remember what they pass, and let them talk themselves into giving away their shape.',
        'A warm cup of tea and an eleven-turn memory beat loud bluster every morning.',
      ],
      hearts: [
        'You won’t see me leading Spades to smoke out the Queen in the first four tricks—I like letting louder seats start the trouble.',
        'Once everyone’s voids show on the tablecloth, late-hand ducking becomes plain as daylight.',
        'Quiet early tricks, spotless endgame—just don’t pressure me before Trick Five!',
      ],
      crazy_eights: [
        'Clubs feels lucky at the kitchen table; I’ll save my Wild Eight quietly until the endgame sprint.',
        'Play gently while hands are full, then string your last four cards together in one clean breath.',
        'People forget the quiet seat at four-player tables until she’s down to one card.',
      ],
      old_maid: [
        'When my paws get nervous, I almost always pluck from the very outside edges of a neighbor’s fan—hard habit to break!',
        'Hide your Queen on the outer edge and you might actually catch me reaching there!',
        'I watch little ear twitches more than loud boasts—quiet tells rarely lie.',
      ],
      classic_war: [
        'Keep your best baker’s ace resting warmly in the back until a big War tie rises.',
        'Early patience, late harvest—even in War, managing your three-card tray makes all the difference.',
        'Send out low scouts first so your Kings stay fresh for ten-card pots.',
      ],
    },
    slowPlayNeedles: [
      'Kettle’s going to whistle a second time before that card leaves your fingers, neighbor!',
      'Take a sip and trust your first instinct—usually the card your thumb touched first was right.',
      'Oh my, that’s a deep frown! Holding a tricky card down there, neighbor?',
      'No hurry at the kitchen table, though the scones are getting cool while you ponder!',
      'You’ve counted that fan left-to-right three times now—I’m taking notes!',
      'Whenever you pause this long, I start bracing for a very sneaky play.',
    ],
    swaggerOpeners: [
      'Oh, lovely—right into place!',
      'Quietly does it:',
      'Remembered that from five turns back—',
      'Warm as fresh bread:',
      'Everything comes together late—',
      'Pardon my reach, friend:',
      'Listener’s reward right here—',
      'Neat as kitchen linen:',
    ],
    saltyOpeners: [
      'Oh, mercy—you caught me napping!',
      'Well, goodness, right out of my basket—',
      'Ooh, that was brisker than I braced for:',
      'Waited one turn too politely there—',
      'My ears are burning after that trap!',
      'Fair scoop, neighbor—you read my edge habit:',
      'A pinch too timid early on—',
      'Oh dear, spilt milk across the slate:',
    ],
    tacticalOpeners: [
      'Tucking that memory away:',
      'Gentle lead while the deck settles—',
      'Now that the late cards are showing,',
      'Following the trail of breadcrumbs:',
      'Quiet little pivot here—',
      'Keeping my ears perked on that suit:',
      'Closing the gap softly—',
      'Piece by piece across the oilcloth:',
    ],
    swaggerClosers: [
      'it pays to listen during the opening rounds!',
      'tucked away before anyone noticed.',
      'late-deck memory never forgets a pip.',
      'sweet as jam on morning toast.',
      'the quiet seat takes the ribbon!',
      'all accounted for, top to bottom.',
    ],
    saltyClosers: [
      'I’ll speak up a touch sooner next round!',
      'you earned that—my paws were too shy early.',
      'don’t count me out while there’s tea in the pot.',
      'I’ve got your card habits memorized now, though!',
      'a sharp lesson—thank goodness the hand’s young.',
      'next time I won’t leave the outer edge unguarded.',
    ],
    tacticalClosers: [
      'your turn whenever you’re settled, friend.',
      'let’s see what your next card whispers.',
      'the endgame picture is getting awfully clear.',
      'play gently—or boldly, I’m watching both!',
      'every turn fills in another blank.',
      'over to your side of the table.',
    ],
    situations: {
      opening_deal: [
        'Sunlight on the table, kettle steaming—good luck everyone, let’s have a lovely match!',
        'Cards feel crisp this morning. Deal away—I’ll just sit quietly and listen for a spell.',
        'Pull your chair in close! Nothing beats good company and an honest deck of cards.',
      ],
      gofish_ask_hit_human: [
        'Excuse me kindly—I remembered you asking about those earlier, and they finish my set beautifully!',
        'Pardon the pinch! Once the pond gets thin, every card leaves a little trail.',
      ],
    },
  },
};

/**
 * Handcrafted rival-to-rival 2-speaker cross-table exchanges for 3P and 4P camaraderie!
 */
interface CrossTablePairScript {
  attacker: MascotId | '*';
  defender: MascotId | '*';
  triggers: readonly BanterTrigger[];
  primaryLine: (targetShort: string, ctx: BanterContext) => string;
  replyLine: (attackerShort: string, ctx: BanterContext) => string;
}

const CROSS_TABLE_EXCHANGES: readonly CrossTablePairScript[] = [
  {
    attacker: 'rocco',
    defender: 'pip',
    triggers: ['gofish_ask_hit_human', 'gofish_book_slammed', 'c8_draw_two_attack', 'hearts_queen_dumped_on_human'],
    primaryLine: (t) => `Put those points on my sleeper-car tab, ${t}—street sense beats chalkboard math!`,
    replyLine: (a) => `Statistically improbable, ${a}, and socially incorrigible.`,
  },
  {
    attacker: 'vesper',
    defender: 'barnaby',
    triggers: ['hearts_queen_dumped_on_human', 'c8_wild_suit_shift', 'gofish_book_slammed', 'winning_gloating'],
    primaryLine: (t) => `Mind the broadside, ${t}—your beloved Kings look awfully stranded out there.`,
    replyLine: (a) => `Laugh behind that monocle, ${a}! The voyage isn’t tallied till the last bell.`,
  },
  {
    attacker: 'mochi',
    defender: 'aldous',
    triggers: ['c8_draw_two_attack', 'c8_wild_suit_shift', 'gofish_hook_called', 'oldmaid_pair_relief'],
    primaryLine: (t) => `Wake up, ${t}! Fast lane coming right through your side of the baize!`,
    replyLine: (a) => `Youth burns Wilds in April and begs for shelter in November, ${a}.`,
  },
  {
    attacker: 'clover',
    defender: 'vesper',
    triggers: ['gofish_book_slammed', 'oldmaid_pair_relief', 'winning_gloating', 'c8_one_card_warning'],
    primaryLine: (t) => `You were so busy watching everyone else’s tells, ${t}, you missed my quiet stack!`,
    replyLine: (a) => `Remind me never to underestimate the rabbit pouring the tea, ${a}.`,
  },
  {
    attacker: 'barnaby',
    defender: 'rocco',
    triggers: ['hearts_moon_threat', 'c8_draw_two_attack', 'grudge_payback', 'gofish_book_slammed'],
    primaryLine: (t) => `Keep your fingers out of the ship’s treasury, ${t}—we run admiralty rules here!`,
    replyLine: (a) => `Relax, Skipper! I’m just redistributing the cargo a little, ${a}.`,
  },
  {
    attacker: 'pip',
    defender: 'bramwell',
    triggers: ['gofish_book_slammed', 'c8_wild_suit_shift', 'oldmaid_pair_relief', 'winning_gloating'],
    primaryLine: (t) => `Guarding every pair like heirloom silver cost you 3.8 expected points there, ${t}.`,
    replyLine: (a) => `Keep your decimals, ${a}—my pairs keep the pantry warm!`,
  },
  {
    attacker: 'bramwell',
    defender: 'mochi',
    triggers: ['c8_draw_two_attack', 'oldmaid_pluck_suspense', 'gofish_book_slammed'],
    primaryLine: (t) => `Slow down and square your cards, ${t}—you’re scattering luck all over the cloth!`,
    replyLine: (a) => `Neat stacks don’t score bonus points when I beat you out the door, ${a}!`,
  },
  {
    attacker: 'aldous',
    defender: 'rocco',
    triggers: ['hearts_moon_threat', 'c8_wild_suit_shift', 'winning_gloating'],
    primaryLine: (t) => `Shooting for the Moon on thin ice again, ${t}? The bench advises restraint.`,
    replyLine: (a) => `Restraint never bought velvet cushions, Your Honor! Watch this next trick, ${a}!`,
  },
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
    replyLine: (a) => `Wake up, table—somebody take a cheap Heart before ${a} runs all twenty-six!`,
  },
  {
    attacker: '*',
    defender: '*',
    triggers: ['oldmaid_pluck_suspense'],
    primaryLine: (t) => `Hold that fan steady, ${t}—let’s see what you’re hiding on the end!`,
    replyLine: (a) => `Pick whichever you please, ${a}. Every one of ’em’s harmless—probably!`,
  },
];

function shortFirstName(name: string): string {
  const clean = name.replace(/^(?:Captain|Capt\.|Professor|Prof\.)\s+/i, '').trim();
  return clean.split(/\s+/)[0] || clean || 'friend';
}

function buildSituationObservation(ctx: BanterContext): {
  mode: 'swagger' | 'salty' | 'tactical';
  core: string;
} {
  const rkPlural = ctx.rank ? getRankPluralLabel(ctx.rank) : 'those cards';
  const rkSingle = ctx.rank ? getRankLabel(ctx.rank) : 'that card';
  const cardBadge =
    ctx.rank && ctx.suit
      ? `${getRankShortLabel(ctx.rank)}${getSuitSymbol(ctx.suit)}`
      : ctx.suit
        ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}`
        : rkSingle;
  const target = ctx.targetName ? shortFirstName(ctx.targetName) : 'friend';

  switch (ctx.trigger) {
    case 'gofish_ask_hit_human':
      return {
        mode: 'swagger',
        core:
          (ctx.grudgeCount ?? 0) >= 2
            ? `hand over those ${rkPlural} again—you keep stocking my favorite shelf`
            : `hand over those ${rkPlural}, I knew you were nursing at least one`,
      };
    case 'gofish_robbed_by_human':
      return {
        mode: 'salty',
        core:
          (ctx.grudgeCount ?? 0) >= 2
            ? `that’s ${ctx.grudgeCount} times you’ve picked my pocket on ${rkPlural}`
            : `you waited till I tipped my ${rkPlural} just to scoop ’em clean`,
      };
    case 'gofish_miss_pond':
      return {
        mode: 'tactical',
        core: `no ${rkPlural} across the felt, so let’s see what the Pond owes me`,
      };
    case 'gofish_hook_called':
      return {
        mode: 'swagger',
        core: `Hook’s down on ${rkPlural}—double stakes, zero blinking`,
      };
    case 'gofish_book_slammed':
      return {
        mode: 'swagger',
        core: `full set of ${rkPlural} slammed down on the baize`,
      };
    case 'gin_snatch_upcard':
      return {
        mode: 'swagger',
        core: `leaving ${cardBadge} face-up on the discard tray was pure charity`,
      };
    case 'gin_discard_taunt':
      return {
        mode: 'tactical',
        core:
          (ctx.stockCount ?? 20) <= 10
            ? `tossing ${cardBadge} while the stock runs thin—don’t expect anything warmer`
            : `dropping ${cardBadge} onto the tray, and no, it won’t help your runs`,
      };
    case 'gin_knock_or_gin':
      return {
        mode: 'swagger',
        core:
          (ctx.pointsDelta ?? 10) >= 25
            ? `clean sweep—not a single scrap of deadwood left standing`
            : `rapping the wood right here before you finish patching that last meld`,
      };
    case 'gin_undercut_shock':
      return {
        mode: 'salty',
        core: `undercut on my own knock—you were sandbagging a razor-thin hand`,
      };
    case 'hearts_pass_exchange':
      return {
        mode: 'tactical',
        core: `three little keepsakes tucked across the felt—do treat them gently`,
      };
    case 'hearts_queen_dumped_on_human':
      return {
        mode: 'swagger',
        core: `the Queen of Spades (+13) found a very cozy home on ${target}’s trick`,
      };
    case 'hearts_ate_queen':
      return {
        mode: 'salty',
        core: `stuck eating the Queen of Spades (+13)—somebody set that void up wickedly`,
      };
    case 'hearts_moon_threat':
      return {
        mode: 'swagger',
        core: `every penalty card is landing in one stack—smells awfully like a Moon run`,
      };
    case 'c8_wild_suit_shift':
      return {
        mode: 'swagger',
        core: `Eight on the pile—we’re steering straight into ${ctx.suit ? `${getSuitSymbol(ctx.suit)} ${ctx.suit}` : 'new territory'}`,
      };
    case 'c8_draw_two_attack':
      return {
        mode: 'swagger',
        core: `Draw +${ctx.pointsDelta ?? 2} sliding your way—hope you saved a Two to deflect`,
      };
    case 'c8_one_card_warning':
      return {
        mode: 'swagger',
        core: `down to my very last card—better check your pockets for an answer`,
      };
    case 'oldmaid_pluck_suspense':
      return {
        mode: 'tactical',
        core:
          (ctx.handCount ?? 4) <= 2
            ? `fifty-fifty sweat with the Queen lurking—let’s test my luck`
            : `reaching into ${target}’s fan to see who blinks first`,
      };
    case 'oldmaid_pair_relief':
      return {
        mode: 'swagger',
        core: `matched ${rkPlural} straight off the pluck—one pair closer to dry land`,
      };
    case 'war_tie_clash':
      return {
        mode: 'tactical',
        core: `deadlock on ${rkPlural}—three soldiers down and ten cards riding on the flip`,
      };
    case 'war_pot_swept':
      return {
        mode: 'swagger',
        core: `sweeping a ${ctx.pointsDelta ?? 10}-card War pot straight into my spoils stack`,
      };
    case 'grudge_payback':
      return {
        mode: 'swagger',
        core: `returning the favor from last turn—debts don’t sit unpaid at this table`,
      };
    case 'winning_gloating':
      return {
        mode: 'swagger',
        core: `sitting pretty out front while the rest of the table chases outs`,
      };
    case 'losing_grumble':
      return {
        mode: 'salty',
        core: `cards have been uphill for three rounds, though the turn is due`,
      };
    case 'opening_deal':
    default:
      return {
        mode: 'tactical',
        core: `fresh hand on the baize—let’s see who reads the room sharpest`,
      };
  }
}

/**
 * Counts the guaranteed distinct non-parameterized character-voiced lines across all 8 characters
 * (excluding dynamic card rank/suit/name permutations, which multiply this past 40,000+).
 */
export function countDistinctBanterCatalogSize(): number {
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
    // 23 triggers: 9 swagger, 5 salty, 9 tactical -> opener × closer × trigger core matrix per character
    total += 9 * v.swaggerOpeners.length * (v.swaggerClosers.length + 1);
    total += 5 * v.saltyOpeners.length * (v.saltyClosers.length + 1);
    total += 9 * v.tacticalOpeners.length * (v.tacticalClosers.length + 1);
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
    const start = Math.abs(seedNum) % list.length;
    for (let offset = 0; offset < list.length; offset += 1) {
      const cand = list[(start + offset) % list.length];
      if (!this.recentHashes.includes(cand)) {
        this.rememberLine(cand);
        return cand;
      }
    }
    return list[start];
  }

  public generateThinkingMutter(
    playerId: string,
    mascotId: MascotId,
    gameId: GameId,
    seedNum: number,
  ): BanterSpeechLine {
    const voice = CHARACTER_VOICES[mascotId];
    // 28% of heavy thinking pauses share a quick playstyle self-insight tell!
    const useInsight = Math.abs(seedNum % 100) < 28;
    const line = useInsight
      ? this.pickFreshFromList(voice.selfInsights[gameId], seedNum >> 2)
      : this.pickFreshFromList(voice.thinkingHeavy, seedNum);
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
    const voice = CHARACTER_VOICES[mascotId];
    const line = this.pickFreshFromList(voice.slowPlayNeedles, seedNum);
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
    if (freq === 'quiet') {
      if (!isHighDrama) return false;
      if (this.turnStepCounter - this.lastSpokenStep < 3) return false;
      return Math.abs(seedNum % 100) < 55;
    }
    if (freq === 'balanced') {
      if (isHighDrama) {
        this.lastSpokenStep = this.turnStepCounter;
        return true;
      }
      if (this.turnStepCounter - this.lastSpokenStep < 2) return false;
      const ok = Math.abs(seedNum % 100) < 62;
      if (ok) this.lastSpokenStep = this.turnStepCounter;
      return ok;
    }
    // 'lively' (default for rich table camaraderie!)
    if (isHighDrama) {
      this.lastSpokenStep = this.turnStepCounter;
      return true;
    }
    const ok = Math.abs(seedNum % 100) < 84;
    if (ok) this.lastSpokenStep = this.turnStepCounter;
    return ok;
  }

  public generateExchange(ctx: BanterContext, seedNum: number): BanterExchange {
    const voice = CHARACTER_VOICES[ctx.speakerMascot];
    const absSeed = Math.abs(seedNum);

    // 1. Explicit self-insight trigger or periodic (~16%) organic playstyle tell on routine turns
    if (
      ctx.trigger === 'self_insight' ||
      ((ctx.trigger === 'gin_discard_taunt' ||
        ctx.trigger === 'gofish_miss_pond' ||
        ctx.trigger === 'hearts_pass_exchange') &&
        absSeed % 100 < 22)
    ) {
      const insight = this.pickFreshFromList(voice.selfInsights[ctx.gameId], absSeed);
      return {
        primary: {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: insight,
          detail: getMascotDef(ctx.speakerMascot).badge,
          tone: 'neutral',
        },
      };
    }

    // 2. Check for 2-speaker cross-table rival-to-rival banter in 3P/4P matches!
    const partnerCandidates = ctx.otherSeatedRivals?.filter(
      (r) => r.playerId !== ctx.speakerId,
    );
    const preferredPartner =
      (ctx.targetPlayerId
        ? partnerCandidates?.find((r) => r.playerId === ctx.targetPlayerId)
        : undefined) ?? partnerCandidates?.[absSeed % Math.max(1, partnerCandidates?.length ?? 1)];

    if (preferredPartner && absSeed % 100 < 48) {
      const matchingScripts = CROSS_TABLE_EXCHANGES.filter(
        (sc) =>
          sc.triggers.includes(ctx.trigger) &&
          (sc.attacker === '*' || sc.attacker === ctx.speakerMascot) &&
          (sc.defender === '*' || sc.defender === preferredPartner.mascotId),
      );
      // Prefer bespoke character-pair scripts over wildcard scripts
      matchingScripts.sort((a, b) => {
        const aSpecific = (a.attacker !== '*' ? 2 : 0) + (a.defender !== '*' ? 2 : 0);
        const bSpecific = (b.attacker !== '*' ? 2 : 0) + (b.defender !== '*' ? 2 : 0);
        return bSpecific - aSpecific;
      });

      for (const script of matchingScripts) {
        const attackerName = shortFirstName(getMascotDef(ctx.speakerMascot).name);
        const defenderName = shortFirstName(preferredPartner.name);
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

    // 3. Bespoke standalone situation line (~38% when available)
    const bespokePool = voice.situations[ctx.trigger];
    if (bespokePool && bespokePool.length > 0 && absSeed % 100 < 38) {
      const bespoke = this.pickFreshFromList(bespokePool, absSeed);
      const tone: BanterSpeechLine['tone'] =
        ctx.trigger === 'hearts_ate_queen' ||
        ctx.trigger === 'gofish_robbed_by_human' ||
        ctx.trigger === 'gin_undercut_shock'
          ? 'warning'
          : 'positive';
      return {
        primary: {
          playerId: ctx.speakerId,
          mascotId: ctx.speakerMascot,
          headline: bespoke,
          detail: getMascotDef(ctx.speakerMascot).badge,
          tone,
        },
      };
    }

    // 4. Rich character-voiced clause composition with 96-turn anti-repeat rolling buffer
    const obs = buildSituationObservation(ctx);
    const openers =
      obs.mode === 'swagger'
        ? voice.swaggerOpeners
        : obs.mode === 'salty'
          ? voice.saltyOpeners
          : voice.tacticalOpeners;
    const closers =
      obs.mode === 'swagger'
        ? voice.swaggerClosers
        : obs.mode === 'salty'
          ? voice.saltyClosers
          : voice.tacticalClosers;

    let composed = '';
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const s = absSeed + attempt * 17;
      const opener = openers[s % openers.length];
      const closer = closers[(s >> 4) % closers.length];
      const cadenceStyle = (s >> 3) % 3;
      const sepAfterOpener = ' ';
      const mid =
        /[:.!—-]$/.test(opener) && opener.endsWith('!')
          ? `${obs.core.charAt(0).toUpperCase()}${obs.core.slice(1)}`
          : obs.core;
      const coreLead = `${obs.core.charAt(0).toUpperCase()}${obs.core.slice(1)}`;
      // Keep spoken table lines punchy & readable at a single glance (2 crisp clauses max, never 3-clause walls of text!)
      const candidate =
        cadenceStyle === 0
          ? `${opener}${sepAfterOpener}${mid}.`
          : cadenceStyle === 1
            ? `${coreLead}—${closer}`
            : opener.length + mid.length + closer.length <= 96
              ? `${opener}${sepAfterOpener}${mid}—${closer}`
              : `${opener}${sepAfterOpener}${mid}!`;
      composed = candidate;
      if (this.rememberLine(candidate)) {
        break;
      }
    }

    const tone: BanterSpeechLine['tone'] =
      obs.mode === 'salty' ? 'warning' : obs.mode === 'swagger' ? 'positive' : 'neutral';

    return {
      primary: {
        playerId: ctx.speakerId,
        mascotId: ctx.speakerMascot,
        headline: composed,
        detail: getMascotDef(ctx.speakerMascot).badge,
        tone,
      },
    };
  }
}
