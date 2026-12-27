import type {
  AchievementDef,
  CanonicalDeckId,
  CanonicalWorldId,
  CollectorUnlockDef,
  DeckDef,
  DeckId,
  GameCatalogEntry,
  GameId,
  MascotDef,
  MascotId,
  Rank,
  WorldDef,
  WorldId,
} from './types';

export const GAMES_CATALOG: readonly GameCatalogEntry[] = [
  {
    id: 'go_fish',
    numberBadge: '01',
    title: 'Go Fish',
    tagline: 'Ask rivals for ranks you hold, collect 4-card Books & remember every table ask',
    status: 'playable',
    playerCounts: '2P / 3P',
    supportedPlayerCounts: [2, 3],
    hookSummary:
      'Ask a rival for any card rank already in your hand—if they have matches, take them and go again; if not, Go Fish and draw 1 from the Pond. Complete 4-of-a-kind Books in Classic mode, or switch to Club mode for 3-card Trios and bonus wagers.',
    plannedModes: ['Club Rules (Default)', 'Classic Traditional', 'Daily Club Challenge'],
    targetMilestone: 'Now Playing',
    accentColor: '#1F8A9C',
    charmLabel: 'Carved Driftwood Bobber',
  },
  {
    id: 'classic_war',
    numberBadge: '02',
    title: 'Classic War',
    tagline: 'True face-down deck flips, 3-down-1-up War showdowns & Shuffle Deck anytime',
    status: 'playable',
    playerCounts: '2P',
    supportedPlayerCounts: [2],
    hookSummary:
      'Flip face-down cards head-to-head—higher rank sweeps both. Ties spark a 3-down-1-up War for the entire pile; capture all 52 cards (or hold the most cards after 26 rounds in Blitz 26, or pick from 3 Reserve Cards in Tactical mode).',
    plannedModes: ['Classic Face-Down War (Default)', 'Blitz 26', 'Tactical 3-Card Hand'],
    targetMilestone: 'Now Playing',
    accentColor: '#C44D3B',
    charmLabel: 'Bronze Knights Seal',
  },
  {
    id: 'crazy_eights',
    numberBadge: '03',
    title: 'Crazy Eights',
    tagline: 'Wild 8 suit calls, Draw-2 chains & empty-hand sprints',
    status: 'playable',
    playerCounts: '2P / 3P / 4P',
    supportedPlayerCounts: [2, 3, 4],
    hookSummary:
      'Race to empty your hand by matching the discard pile’s suit or rank—drop Wild 8s anytime to call a new suit, and chain Skip Queens, Reverse Jacks, and Draw-2 Twos in Action Club. First empty hand scores rivals’ leftover cards.',
    plannedModes: ['Classic Wild 8s', 'Action Club (Skip/Reverse/Draw-2)'],
    targetMilestone: 'Now Playing',
    accentColor: '#C88D2A',
    charmLabel: 'Brass Lucky-8 Top',
  },
  {
    id: 'old_maid',
    numberBadge: '04',
    title: 'Old Maid',
    tagline: '3D blind card-picks directly from rival fans & honest Queen jitter tells',
    status: 'playable',
    playerCounts: '2P / 3P / 4P',
    supportedPlayerCounts: [2, 3, 4],
    hookSummary:
      'Lay matching rank pairs onto the felt and draw blind from your neighbor’s fan while watching for subtle tell wiggles—empty your hand safely and avoid being the last player left holding the lone unpairable Queen of Spades.',
    plannedModes: ['Tell-Hunter Stakes', 'Classic Odd Queen'],
    targetMilestone: 'Now Playing',
    accentColor: '#8B4578',
    charmLabel: 'Silver Queen Locket',
  },
  {
    id: 'gin_rummy',
    numberBadge: '05',
    title: 'Gin Rummy',
    tagline: 'Build Sets & Runs, cut unmatched Deadwood to ≤ 10, then Knock or cry Gin!',
    status: 'playable',
    playerCounts: '2P',
    supportedPlayerCounts: [2],
    hookSummary:
      'Draw and discard to group your 10 cards into Sets (3–4 of a rank) and Suited Runs (3+ in a row) while cutting unmatched Deadwood points to 10 or less. Knock early, lay off extras onto rival melds, or score +25 for zero-deadwood Gin or Undercuts.',
    plannedModes: ['Standard 100-pt Match', 'Oklahoma Gin'],
    targetMilestone: 'Now Playing',
    accentColor: '#2C7A52',
    charmLabel: 'Porcelain & Brass Coaster',
  },
  {
    id: 'hearts',
    numberBadge: '06',
    title: 'Hearts',
    tagline: 'Pass-3 strategy, dodging Hearts (+1) & Q♠ (+13), and Shooting the Moon',
    status: 'playable',
    playerCounts: '4P',
    supportedPlayerCounts: [4],
    hookSummary:
      'Pass 3 cards before each deal, lead 2♣ on Trick 1, and dodge Hearts (1 pt each) and the Queen of Spades (13 pts)—lowest score at 100 wins! Or capture all 26 penalty points to Shoot the Moon and hit every rival for +26.',
    plannedModes: ['Classic Pass-3', 'Jack of Diamonds (-10) Bonus'],
    targetMilestone: 'Now Playing',
    accentColor: '#A83240',
    charmLabel: 'Crimson Enamel Heart Pin',
  },
  {
    id: 'poker_holdem',
    numberBadge: '07',
    title: 'Texas Hold’em',
    tagline: '2–6 seat No-Limit Hold’em with clay chips, exact side pots & animal bluffs',
    status: 'playable',
    playerCounts: '2P–6P',
    supportedPlayerCounts: [2, 3, 4, 5, 6],
    hookSummary:
      'Combine your 2 private Hole Cards (dealt face-up to you) with 5 shared Community Cards (Flop, Turn, River) to make the best 5-card poker hand—or win the pot right away if every rival folds. Rotating blinds, exact side pots, and 10 distinct animal rivals.',
    plannedModes: ['No-Limit Hold’em', 'Turbo Blinds', 'Heads-Up Showdown'],
    targetMilestone: 'Now Playing',
    accentColor: '#1E6B4B',
    charmLabel: 'Clay Dealer Puck',
    coverArt: 'art/game_covers/poker_holdem.webp',
    variants: [
      {
        id: 'no_limit_club',
        label: 'No-Limit Hold’em',
        summary: 'Venue blinds ($5/$10 Park · $25/$50 Club · $100/$200 Velvet), deep starting stacks & 2–6 seat play.',
      },
      {
        id: 'turbo_blinds',
        label: 'Turbo Blinds',
        summary: 'Fast tournament starting at $15/$30 blinds with $5 antes—blinds rise every 5 hands until one winner remains.',
      },
      {
        id: 'heads_up_duel',
        label: 'Heads-Up Showdown',
        summary: '1-on-1 duel where the Dealer Button posts Small Blind and acts first before the Flop.',
      },
    ],
  },
  {
    id: 'blackjack',
    numberBadge: '08',
    title: 'Blackjack',
    tagline: 'Beat the House Dealer close to 21 — 3:2 Naturals, Doubles, Splits & live tablemates',
    status: 'playable',
    playerCounts: '1P–4P vs Dealer',
    supportedPlayerCounts: [1, 2, 3, 4],
    hookSummary:
      'Get closer to 21 than the House Dealer without going over (2–10 = face value, J/Q/K = 10, Ace = 1 or 11). Natural 21 pays 3:2 ($10 wins $15); includes Double Down, Split Pairs, Insurance, Late Surrender, and optional 21+3 poker side bets.',
    plannedModes: ['Classic 3:2 Vegas', 'Single-Deck Atlantic', 'High-Roller 6-Deck'],
    targetMilestone: 'Now Playing',
    accentColor: '#B5892E',
    charmLabel: 'Mahogany Card Shoe',
    coverArt: 'art/game_covers/blackjack.webp',
    variants: [
      {
        id: 'vegas_3_2',
        label: 'Classic 3:2 Vegas',
        summary: '6-deck shoe ($5–$500 bets), 3:2 Natural 21 ($10 wins $15), Double After Split, Late Surrender & optional 21+3 side bet. Dealer Soft-17 follows House Rules.',
      },
      {
        id: 'single_deck',
        label: 'Single-Deck Atlantic',
        summary: 'Single-deck 3:2 table ($5–$250 bets), Double After Split, optional 21+3 side bet & House Rules for Soft 17.',
      },
      {
        id: 'high_roller_6deck',
        label: 'High-Roller 6-Deck',
        summary: 'VIP 6-deck limits ($25–$500 bets), $2,500 starting bankroll, 3:2 Natural 21, Double After Split & optional 21+3 side bet. Dealer Soft-17 follows House Rules.',
      },
    ],
  },
];

export const WORLDS_CATALOG: readonly WorldDef[] = [
  {
    id: 'park_bench',
    name: 'Sunlit Park Bench',
    subtitle: 'Weathered 5-plank Western Red Cedar picnic table beside a sunlit 3D lake, stone footbridge & swaying willow canopy',
    tableShapeLabel: 'Sunlit Cedar Picnic Table',
    surfaceMaterialLabel: 'Weathered Western Red Cedar',
    isFelt: false,
    audioSurfaceTag: 'wood_plank',
    artPath: './art/backdrops/park_bench.webp',
    backdropPath: './art/backdrops/park_bench.webp',
    modelPath: './models/park_bench_table.glb',
    feltHex: '#5E442F',
    feltAccentHex: '#8C6849',
    rimHex: '#463120',
    ambientSkyHex: '#C9E1F2',
    ambientGroundHex: '#5C4B34',
    keyLightHex: '#FFDF9C',
    keyLightIntensity: 2.45,
    accentLightHex: '#FFD27A',
    bounceHex: '#D8A66C',
    fogHex: '#D8CFB6',
    ambienceDescription: 'Gentle willow breeze, rippling lake water & warm dappled oak sunbeams',
  },
  {
    id: 'kitchen_morning',
    name: "Grandma's Morning Kitchen",
    subtitle: 'Chamfered honey-walnut farmhouse table with draped hunter-sage woven linen runner beside sunlit lace curtains & copper kettle hearth',
    tableShapeLabel: 'Drop-Leaf Farmhouse Walnut Table',
    surfaceMaterialLabel: 'Honey Walnut & Hunter-Sage Woven Linen',
    isFelt: false,
    audioSurfaceTag: 'linen_tablecloth',
    artPath: './art/backdrops/kitchen_morning.webp',
    backdropPath: './art/backdrops/kitchen_morning.webp',
    modelPath: './models/kitchen_morning_table.glb',
    feltHex: '#2B4236',
    feltAccentHex: '#B6895B',
    rimHex: '#6F492A',
    ambientSkyHex: '#FFF2DA',
    ambientGroundHex: '#523C2B',
    keyLightHex: '#FFE4AC',
    keyLightIntensity: 2.30,
    accentLightHex: '#FFD88A',
    bounceHex: '#D8B282',
    fogHex: '#3A2C20',
    ambienceDescription: 'Morning sunbeams through gently billowing lace curtains, warm kettle steam & pendulum hush',
  },
  {
    id: 'aquarium_slate',
    name: 'Abyssal Aquarium Gallery',
    subtitle: 'Honed Atlantic charcoal-slate slab & verdigris bronze beneath arched 3D pelagic tanks, swaying kelp & schooling fish',
    tableShapeLabel: 'Slate Aquarium Gallery Table',
    surfaceMaterialLabel: 'Honed Atlantic Charcoal Slate',
    isFelt: false,
    audioSurfaceTag: 'polished_slate',
    artPath: './art/backdrops_clean/aquarium_gallery.webp',
    backdropPath: './art/backdrops_clean/aquarium_gallery.webp',
    modelPath: './models/aquarium_slate_table.glb',
    feltHex: '#252E34',
    feltAccentHex: '#4D8E88',
    rimHex: '#4F7A72',
    ambientSkyHex: '#7AD4E6',
    ambientGroundHex: '#15252E',
    keyLightHex: '#FFE0AE',
    keyLightIntensity: 2.30,
    accentLightHex: '#48D4EC',
    bounceHex: '#4B8284',
    fogHex: '#0F222C',
    ambienceDescription: 'Hushed pelagic water resonance, sweeping caustic shafts & rising tank micro-bubbles',
  },
  {
    id: 'conservatory_hearth',
    name: 'Sunlit Glass Conservatory',
    subtitle: 'Octagonal burled oxblood-mahogany & Emperador stone table between crackling limestone hearth & sunlit glasshouse garden',
    tableShapeLabel: 'Octagonal Oxblood-Mahogany Table',
    surfaceMaterialLabel: 'Emperador Stone Rim & Burled Mahogany',
    isFelt: false,
    audioSurfaceTag: 'wood_plank',
    artPath: './art/backdrops/conservatory_hearth.webp',
    backdropPath: './art/backdrops/conservatory_hearth.webp',
    modelPath: './models/conservatory_hearth_table.glb',
    feltHex: '#49261B',
    feltAccentHex: '#C9BCA6',
    rimHex: '#302621',
    ambientSkyHex: '#DCEAF4',
    ambientGroundHex: '#321E17',
    keyLightHex: '#FFD59E',
    keyLightIntensity: 2.1,
    accentLightHex: '#F49342',
    bounceHex: '#B67B52',
    fogHex: '#241814',
    ambienceDescription: 'Warm crackling limestone hearth balanced against swaying garden rosebushes & sunlit dust motes',
  },
  {
    id: 'pullman_express',
    name: 'Rainy Orient Express Pullman',
    subtitle: 'Tapered walnut marquetry sleeper-car booth with matte tobacco saddle-leather & cast-brass storm rail by midnight alpine rain',
    tableShapeLabel: 'Pullman Booth & Brass Fiddle Rail',
    surfaceMaterialLabel: 'Matte Tobacco Saddle Leather & Walnut',
    isFelt: false,
    audioSurfaceTag: 'leather_inlay',
    artPath: './art/backdrops/pullman_express.webp',
    backdropPath: './art/backdrops/pullman_express.webp',
    modelPath: './models/pullman_express_table.glb',
    feltHex: '#4A3121',
    feltAccentHex: '#C89B4B',
    rimHex: '#B68A3A',
    ambientSkyHex: '#7A96B8',
    ambientGroundHex: '#291A12',
    keyLightHex: '#FFC980',
    keyLightIntensity: 2.15,
    accentLightHex: '#6382A8',
    bounceHex: '#7D5A3C',
    fogHex: '#181A24',
    ambienceDescription: 'Sliding midnight raindrops on compartment glass, passing station lights & gentle sleeper-car sway',
  },
  {
    id: 'velvet_club',
    name: 'Velvet Club Lounge',
    subtitle: '1920s mahogany library heirloom table with British racing-emerald wool baize & tufted saddle-leather bolster rail',
    tableShapeLabel: 'Mahogany & Emerald Baize Table',
    surfaceMaterialLabel: 'British Racing-Emerald Wool Baize',
    isFelt: true,
    audioSurfaceTag: 'wool_felt',
    artPath: './art/backdrops/velvet_club.webp',
    backdropPath: './art/backdrops/velvet_club.webp',
    modelPath: './models/velvet_club_table.glb',
    feltHex: '#1B4D38',
    feltAccentHex: '#C99A45',
    rimHex: '#3D2317',
    ambientSkyHex: '#F7DFB9',
    ambientGroundHex: '#261712',
    keyLightHex: '#FFE2B0',
    keyLightIntensity: 2.25,
    accentLightHex: '#F0A44B',
    bounceHex: '#5C7860',
    fogHex: '#1E1310',
    ambienceDescription: 'Quiet 1920s mahogany library hush, swaying chandelier glow & damped wool baize warmth',
  },
];

export function resolveWorldId(id: WorldId): CanonicalWorldId {
  switch (id) {
    case 'reef':
      return 'aquarium_slate';
    case 'catcafe':
      return 'kitchen_morning';
    case 'conservatory':
      return 'conservatory_hearth';
    case 'diner':
      return 'pullman_express';
    default:
      return id;
  }
}

export const MASCOTS_CATALOG: readonly MascotDef[] = [
  {
    id: 'mochi',
    name: 'Hank',
    title: 'Stubborn Mule',
    badge: 'Immovable',
    tier: 'starter',
    homeWorldId: 'kitchen_morning',
    species: 'Missouri Mule',
    bio: 'Chewing a dry piece of hay with oversized asymmetric ears, Hank guards his cards low with dark hooves and refuses to budge.',
    playStyle: 'Stubborn early Gin knocker and immovable big-stack grinder who never folds to cheap pressure.',
    tellSignature: 'Long mule ear flicks backward & stubborn jaw clench when guarding a strong hand (Pair Bounce).',
    primaryTell: 'pair_bounce',
    canBluffAtMaster: false,
    hookThresholdBias: -0.06,
    accentColor: '#9C6B43',
    artPath: './art/characters/mule/avatar.webp',
    bustPath: './art/characters/mule/north_base.webp',
    v3CharDir: './art/characters/mule',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_mochi',
    quips: {
      ask: "Quit stalling and hand 'em over—I ain't moving till I get my match.",
      draw: 'Hmph. Dry pond. Still not folding.',
      meld: 'Stamped down solid. Try budging that.',
    },
  },
  {
    id: 'barnaby',
    name: 'Gus',
    title: 'The Sloppy Gambler',
    badge: 'Reckless',
    tier: 'starter',
    homeWorldId: 'park_bench',
    species: 'Berkshire Pig',
    bio: 'Crooked uneven card fan, donut crumbs by his elbow, and zero poker face—Gus plays on gut instinct and loves big splashes.',
    playStyle: 'Loose, greedy, reckless crowd-pleaser who chases high-reward steals and big Hook wagers.',
    tellSignature: 'Snout wiggle & crooked card sticking up too high from his cloven hooves (Tilt Peek).',
    primaryTell: 'tilt_peek',
    canBluffAtMaster: false,
    hookThresholdBias: -0.08,
    accentColor: '#D47A6A',
    artPath: './art/characters/sloppy_pig/avatar.webp',
    bustPath: './art/characters/sloppy_pig/north_base.webp',
    v3CharDir: './art/characters/sloppy_pig',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_barnaby',
    quips: {
      ask: "Come on, hand 'em over—my gut says you're sitting on 'em!",
      draw: 'Bah, fishing again! Pass the donut.',
      meld: "Boom! Didn't even have to count—just felt lucky!",
    },
  },
  {
    id: 'vesper',
    name: 'Cleo',
    title: 'Alley-Queen Shark',
    badge: 'Cunning',
    tier: 'starter',
    homeWorldId: 'velvet_club',
    species: 'Charcoal Alley Cat',
    bio: 'Sleek, unbothered, with razor-sharp emerald slit eyes—Cleo holds a surgical card fan and springs quiet traps.',
    playStyle: 'Patient slow-playing shark who tracks every public discard and sets lethal check-raise traps.',
    tellSignature: 'Emerald eye slit narrows & single claw slides across the top card before striking (Glint Pulse).',
    primaryTell: 'glint_pulse',
    canBluffAtMaster: true,
    hookThresholdBias: -0.04,
    accentColor: '#8E3B46',
    artPath: './art/characters/sly_cat/avatar.webp',
    bustPath: './art/characters/sly_cat/north_base.webp',
    v3CharDir: './art/characters/sly_cat',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_vesper',
    quips: {
      ask: 'Careful now — I clocked that exact rank three turns ago.',
      draw: "Take your time, darling. I'm very good at waiting.",
      meld: 'Neat, quiet, and right where it belongs.',
    },
  },
  {
    id: 'pip',
    name: 'Glimmer',
    title: 'Royal-Card Hoarder',
    badge: 'Flashy',
    tier: 'starter',
    homeWorldId: 'velvet_club',
    species: 'Eurasian Magpie',
    bio: 'Obsessed with shiny brass tokens and gilded face cards, Glimmer hoards Kings, Queens, Jacks, and Aces relentlessly.',
    playStyle: 'Sharp opportunistic collector who tracks high-value court cards and snatches shiny sets.',
    tellSignature: 'Iridescent head-cock & quick wing ruffle whenever a Face Card or Ace hits the felt.',
    primaryTell: 'nervous_jitter',
    canBluffAtMaster: false,
    hookThresholdBias: 0,
    accentColor: '#2E6F8E',
    artPath: './art/characters/magpie/avatar.webp',
    bustPath: './art/characters/magpie/north_base.webp',
    v3CharDir: './art/characters/magpie',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_pip',
    quips: {
      ask: 'Hand them over — I know you are sitting on something pricey.',
      draw: 'Quick rummage in the middle — bound to be good.',
      meld: 'Locked in the vault. Nobody touch that stack.',
    },
  },
  {
    id: 'aldous',
    name: 'Shelldon',
    title: 'The Iron Rock',
    badge: 'Cautious',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'aquarium_slate',
    species: 'Galapagos Tortoise',
    bio: 'Unrushed, ultra-defensive, and nearly impossible to trap—Shelldon tucks partway into his geometric shell whenever danger flies.',
    playStyle: 'Ultra-tight defensive specialist who dodges Hearts points and outlasts impatient opponents.',
    tellSignature: 'Slow head-tuck into his shell collar whenever holding dangerous penalty cards.',
    primaryTell: 'glint_pulse',
    canBluffAtMaster: false,
    hookThresholdBias: 0.1,
    accentColor: '#5B7542',
    artPath: './art/characters/tortoise/avatar.webp',
    bustPath: './art/characters/tortoise/north_base.webp',
    v3CharDir: './art/characters/tortoise',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_aldous',
    quips: {
      ask: 'No hurry. Let’s see if you are actually holding that rank.',
      draw: 'No rush at all. One card from the center suits me fine.',
      meld: 'Safe, quiet, and tucked away cleanly.',
    },
  },
  {
    id: 'bramwell',
    name: 'Hector',
    title: 'The Iron Memory',
    badge: 'Grandmaster',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'conservatory_hearth',
    species: 'African Elephant',
    bio: 'Calm, massive, and never forgets a single card ever played—Hector gently fans his cards from beneath in his dexterous trunk tip.',
    playStyle: 'Pot-odds and memory grandmaster who remembers every single draw and closes books with precision.',
    tellSignature: 'Gentle temple tap with trunk curl & calm ear-shift when locking onto your exact card.',
    primaryTell: 'tilt_peek',
    canBluffAtMaster: false,
    hookThresholdBias: 0.05,
    accentColor: '#6D7A86',
    artPath: './art/characters/elephant/avatar.webp',
    bustPath: './art/characters/elephant/north_base.webp',
    v3CharDir: './art/characters/elephant',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_bramwell',
    quips: {
      ask: 'You picked up that exact rank two turns ago. Hand them over.',
      draw: 'No hurry. Every card drawn leaves a receipt.',
      meld: 'Remembered, measured, and neatly laid down.',
    },
  },
  {
    id: 'rocco',
    name: 'Rocco',
    title: 'Chaos Trickster',
    badge: 'Wild',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'pullman_express',
    species: 'Capuchin Monkey',
    bio: 'Hyperactive, grinning ear-to-ear, and impossible to read—Rocco thrives on wild-8 suit chaos and shuffling his Old Maid fan right as you reach.',
    playStyle: 'High-variance chaos trickster who flips tempo and loves wild pivots.',
    tellSignature: 'Cheeky tail-flick & playful bounce right before springing a surprise card.',
    primaryTell: 'decoy_shift',
    canBluffAtMaster: true,
    hookThresholdBias: -0.08,
    accentColor: '#C46835',
    artPath: './art/characters/monkey/avatar.webp',
    bustPath: './art/characters/monkey/north_base.webp',
    v3CharDir: './art/characters/monkey',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_rocco',
    quips: {
      ask: 'Bet you half my stack you are sitting on this rank right now!',
      draw: 'Fine, to the pile — way more chaos in there anyway.',
      meld: 'Bam! Blink and you missed it!',
    },
  },
  {
    id: 'clover',
    name: 'Sunny',
    title: 'Zero Poker Face',
    badge: 'Friendly',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'park_bench',
    species: 'Golden Retriever',
    bio: 'Warm, over-excited, and hopelessly transparent—Sunny’s ears perk right up and his tail thumps under the bench whenever he draws a great card.',
    playStyle: 'Welcoming, upbeat table companion with bright readable tells and joyful momentum.',
    tellSignature: 'Floppy golden ears perk straight up & happy tongue-out grin whenever holding a winning match.',
    primaryTell: 'pair_bounce',
    canBluffAtMaster: false,
    hookThresholdBias: 0.02,
    accentColor: '#D69A3A',
    artPath: './art/characters/golden_retriever/avatar.webp',
    bustPath: './art/characters/golden_retriever/north_base.webp',
    v3CharDir: './art/characters/golden_retriever',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_clover',
    quips: {
      ask: 'Ooh! Do you have this rank?! Wait—don’t look at my tail!',
      draw: 'Aw shucks, dry draw! Maybe the next card turns it around!',
      meld: 'YES!! Look at that match—sorry, ears gave it away again!',
    },
  },
  {
    id: 'peacock',
    name: 'Beau',
    title: 'The Vain Showboat',
    badge: 'Showboat',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'velvet_club',
    species: 'Indian Peacock',
    bio: 'Draped in crimson silk with a gleaming gold signet ring and iridescent tail feathers fanned wide, Beau treats every hand like opening night.',
    playStyle: 'Flamboyant high-risk showboat who chases grand sweeps, flashy bluffs, and dramatic center-stage finishes.',
    tellSignature: 'Tail plume fan puffs wider & aristocratic eyebrow arches high when setting up a grand bluff (Glint Pulse).',
    primaryTell: 'glint_pulse',
    canBluffAtMaster: true,
    hookThresholdBias: -0.06,
    accentColor: '#1A6B8A',
    artPath: './art/characters/peacock/avatar.webp',
    bustPath: './art/characters/peacock/north_base.webp',
    v3CharDir: './art/characters/peacock',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_peacock',
    quips: {
      ask: 'Darling, do be gracious and pass that card over to the star of the table.',
      draw: 'A brief intermission—the spotlight always returns to me.',
      meld: 'Magnificent! Hold your applause until the final trick.',
    },
  },
  {
    id: 'chameleon',
    name: 'Camille',
    title: 'The Shifty Opportunist',
    badge: 'Bluffer',
    tier: 'unlockable',
    unlockRequirement: 'Card Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'aquarium_slate',
    species: 'Veiled Chameleon',
    bio: 'With independently swiveling turret eyes—one locked on her cards, one scanning your face—Camille reads every hesitation and adapts mid-hand.',
    playStyle: 'Adaptive exploitative bluffer who mirrors table tempo, hides her true strength, and pivots without warning.',
    tellSignature: 'Turret eyes swivel out of sync & cheek scales warm slightly to amber when running a bluff (Decoy Shift).',
    primaryTell: 'decoy_shift',
    canBluffAtMaster: true,
    hookThresholdBias: -0.02,
    accentColor: '#2F8B78',
    artPath: './art/characters/chameleon/avatar.webp',
    bustPath: './art/characters/chameleon/north_base.webp',
    v3CharDir: './art/characters/chameleon',
    v3HasWestSeat: true,
    v3HasExprSheets: true,
    audioEvent: 'mascot_chameleon',
    quips: {
      ask: 'Funny — my left eye swears you just glanced straight at that rank.',
      draw: 'Blend in, draw one, wait for the angle.',
      meld: 'Missed that? Easy to overlook what sits in plain sight.',
    },
  },
];

export const DECKS_CATALOG: readonly DeckDef[] = [
  {
    id: 'hoyle_heritage',
    name: "Vegas Strip Jumbo '74",
    subtitle: 'True Casino JUMBO Index + Full-Bleed Crimson Bee Diamond Back & 1974 Rat-Pack gouache courts',
    stockHex: '#F9F4E6',
    stockEdgeHex: '#E5D9BF',
    redInkHex: '#C91622',
    blackInkHex: '#121316',
    foilHex: '#D19A2A',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/vegas_jumbo_1974/back.webp',
    plateDir: './art/decks_v3/vegas_jumbo_1974',
    primaryColor: '#A81620',
    trimColor: '#D19A2A',
  },
  {
    id: 'woodland_heraldry',
    name: 'House of Ten — Cast Edition',
    subtitle: 'Starring all 10 hand-sculpted stop-motion animal rivals across beveled court sashes & emerald tapestry backs',
    stockHex: '#F6EFE0',
    stockEdgeHex: '#DFD2B7',
    redInkHex: '#B8212C',
    blackInkHex: '#221B17',
    foilHex: '#C9963B',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/house_of_ten_cast/back.webp',
    plateDir: './art/decks_v3/house_of_ten_cast',
    primaryColor: '#1E523A',
    trimColor: '#C9963B',
  },
  {
    id: 'tudor_tournament',
    name: 'Shibuya 1989 Synth-Arcade',
    subtitle: 'Midnight-violet CRT phosphor screen with 4-Color Electric Neon Suits, OutRun back & 1989 cel-shaded courts',
    stockHex: '#F9F6EE',
    stockEdgeHex: '#E6DEC9',
    redInkHex: '#FF3D9A',
    blackInkHex: '#3DF5FF',
    diamondInkHex: '#FFA42E',
    clubInkHex: '#4EFF8C',
    foilHex: '#FF3D9A',
    fourColor: true,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/shibuya_arcade_1989/back.webp',
    plateDir: './art/decks_v3/shibuya_arcade_1989',
    primaryColor: '#181036',
    trimColor: '#3DF5FF',
  },
  {
    id: 'reef_menagerie',
    name: 'Edo Ukiyo-e Woodblock',
    subtitle: 'Carved cedar woodgrain mulberry paper, Hokusai Great Wave back, vermilion hanko & Kabuki courts',
    stockHex: '#F1E6CE',
    stockEdgeHex: '#DFCFB0',
    redInkHex: '#C73422',
    blackInkHex: '#163557',
    foilHex: '#CFA34A',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/edo_ukiyoe_woodblock/back.webp',
    plateDir: './art/decks_v3/edo_ukiyoe_woodblock',
    primaryColor: '#163557',
    trimColor: '#C73422',
  },
  {
    id: 'pulp_comic_1962',
    name: '1962 Golden-Age Pulp Comic',
    subtitle: 'Sun-aged yellow newsprint, thick black ink panels, Ben-Day halftone dots & Kirby pop-art courts',
    stockHex: '#F6E7BC',
    stockEdgeHex: '#DFC78D',
    redInkHex: '#E31E24',
    blackInkHex: '#111111',
    foilHex: '#F2C12E',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/pulp_comic_1962/back.webp',
    plateDir: './art/decks_v3/pulp_comic_1962',
    primaryColor: '#E31E24',
    trimColor: '#F2C12E',
  },
  {
    id: 'sailor_tattoo_flash',
    name: '1950s Sailor Tattoo Flash',
    subtitle: 'Aged flash-sheet buff parchment, heavy black needle outlines, crimson roses, swallows & daggers',
    stockHex: '#EEDCB8',
    stockEdgeHex: '#D8C094',
    redInkHex: '#BD1E24',
    blackInkHex: '#161412',
    foilHex: '#C89236',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/sailor_tattoo_flash/back.webp',
    plateDir: './art/decks_v3/sailor_tattoo_flash',
    primaryColor: '#1C3552',
    trimColor: '#BD1E24',
  },
  {
    id: 'oaxaca_loteria_folk',
    name: 'Oaxaca Loteria Woodcut',
    subtitle: 'Terracotta-cream folk print, hand-carved woodcut pips, Talavera mosaic & Calavera folk courts',
    stockHex: '#F8EAD0',
    stockEdgeHex: '#E4CCA4',
    redInkHex: '#D4264E',
    blackInkHex: '#1A2456',
    foilHex: '#E59C24',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/oaxaca_loteria_folk/back.webp',
    plateDir: './art/decks_v3/oaxaca_loteria_folk',
    primaryColor: '#C4452B',
    trimColor: '#E59C24',
  },
  {
    id: 'cyanotype_blueprint_1958',
    name: '1958 Cyanotype Blueprint',
    subtitle: 'Deep Prussian blueprint stock, chalk-white technical CAD ink, red revision pen & Stencil Jumbo',
    stockHex: '#F4FAFF',
    stockEdgeHex: '#D7E7F5',
    redInkHex: '#FF9E8C',
    blackInkHex: '#0E3A69',
    foilHex: '#F4FAFF',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/cyanotype_blueprint_1958/back.webp',
    plateDir: './art/decks_v3/cyanotype_blueprint_1958',
    primaryColor: '#13467A',
    trimColor: '#F4FAFF',
  },
  {
    id: 'risograph_garden_1972',
    name: '1972 Risograph Folk Garden',
    subtitle: 'Playful 3-ink Marimekko & Charley Harper screenprint: coral, forest teal & mustard Jumbo',
    stockHex: '#FAF6ED',
    stockEdgeHex: '#E7DFCE',
    redInkHex: '#F0464E',
    blackInkHex: '#124E52',
    foilHex: '#E89F17',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/risograph_garden_1972/back.webp',
    plateDir: './art/decks_v3/risograph_garden_1972',
    primaryColor: '#124E52',
    trimColor: '#F0464E',
  },
  {
    id: 'mucha_nouveau_1898',
    name: '1898 Mucha Art Nouveau',
    subtitle: 'Pastel sage-mint & blush-peach lithograph with organic flowing whiplash arches & pastel portraits',
    stockHex: '#EDF0E4',
    stockEdgeHex: '#D6DBC8',
    redInkHex: '#B5404E',
    blackInkHex: '#2E3B33',
    foilHex: '#C7A258',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks_v3/mucha_nouveau_1898/back.webp',
    plateDir: './art/decks_v3/mucha_nouveau_1898',
    primaryColor: '#486352',
    trimColor: '#C7A258',
  },
  {
    id: 'custom_photo',
    name: 'Custom Heirloom Photo',
    subtitle: 'Press your own personal photograph into gilt-bordered linen cardstock backs',
    stockHex: '#F5EFE2',
    stockEdgeHex: '#DFD2B8',
    redInkHex: '#A11B17',
    blackInkHex: '#1A1816',
    foilHex: '#D4A847',
    fourColor: false,
    doubleHeadedCourts: true,
    plateDir: './art/decks_v3/vegas_jumbo_1974',
    primaryColor: '#5B4B6E',
    trimColor: '#F7D174',
    isCustomPhoto: true,
  },
];

export function resolveDeckId(id: DeckId): CanonicalDeckId {
  switch (id) {
    case 'classic_crisp':
    case 'vegas_jumbo_1974':
      return 'hoyle_heritage';
    case 'four_color_pro':
    case 'shibuya_arcade_1989':
      return 'tudor_tournament';
    case 'reef_nautical':
    case 'edo_ukiyoe_woodblock':
      return 'reef_menagerie';
    case 'cozy_botanical':
    case 'house_of_ten_cast':
      return 'woodland_heraldry';
    default:
      return id;
  }
}

export const ACHIEVEMENTS_CATALOG: readonly AchievementDef[] = [
  // --- GO FISH (3) ---
  {
    id: 'first_catch',
    title: 'First Catch',
    description: 'Complete your first Go Fish hand at any table.',
    icon: 'fish',
    gameId: 'go_fish',
    tier: 'bronze',
    rewardUnlockId: 'trim_parlor_gilt',
  },
  {
    id: 'hook_shark',
    title: 'Hook & Cap Shark',
    description: 'Win 3 Call the Hook wagers or steal a Cap 4th bonus in Go Fish.',
    icon: 'anchor',
    gameId: 'go_fish',
    tier: 'silver',
    rewardUnlockId: 'trim_reef_pearl',
  },
  {
    id: 'fished_your_wish',
    title: 'Caught on the Line',
    description: 'Draw the exact rank you asked for straight from the Pond—or score a Clean Out.',
    icon: 'star',
    gameId: 'go_fish',
    tier: 'gold',
    rewardUnlockId: 'cloth_velvet_emerald',
  },

  // --- CLASSIC WAR (3) ---
  {
    id: 'war_commander',
    title: 'Frontline Flipper',
    description: 'Win a Classic War, Blitz 26, or 3-Card Hand showdown.',
    icon: 'swords',
    gameId: 'classic_war',
    tier: 'bronze',
  },
  {
    id: 'war_double_survivor',
    title: 'Double War Victor',
    description: 'Survive a nested Double War tie-breaker and sweep the entire pot.',
    icon: 'shield',
    gameId: 'classic_war',
    tier: 'silver',
    rewardUnlockId: 'badge_war_shield',
  },
  {
    id: 'war_royal_heist',
    title: 'Crown Plunderer',
    description: 'Capture 2 or more buried Aces or Kings inside a single War spoils pile.',
    icon: 'crown',
    gameId: 'classic_war',
    tier: 'gold',
  },

  // --- CRAZY EIGHTS (3) ---
  {
    id: 'crazy_eight_spinner',
    title: 'Compass Spinner',
    description: 'Win a Crazy Eights match at any table.',
    icon: 'compass',
    gameId: 'crazy_eights',
    tier: 'bronze',
  },
  {
    id: 'crazy_draw_deflector',
    title: 'Stack Breaker',
    description: 'Deflect a rival Draw-2 attack with another 2 in Action Club.',
    icon: 'zap',
    gameId: 'crazy_eights',
    tier: 'silver',
    rewardUnlockId: 'trim_arcade_neon',
  },
  {
    id: 'crazy_wild_closer',
    title: 'Last-Card Wild',
    description: 'Close out a Crazy Eights hand by dropping a Wild 8 as your final card.',
    icon: 'sparkles',
    gameId: 'crazy_eights',
    tier: 'gold',
  },

  // --- OLD MAID (3) ---
  {
    id: 'old_maid_escape',
    title: 'Queen Dodger',
    description: 'Win an Old Maid match without getting stuck holding the odd Queen.',
    icon: 'locket',
    gameId: 'old_maid',
    tier: 'bronze',
  },
  {
    id: 'old_maid_tell_reader',
    title: 'Cold-Blooded Reader',
    description: 'Read a rival tell and pluck a clean match out of their hand in Old Maid.',
    icon: 'eye',
    gameId: 'old_maid',
    tier: 'silver',
    rewardUnlockId: 'badge_clever_cat',
  },
  {
    id: 'old_maid_final_nerve',
    title: '50/50 Ice Water',
    description: 'Escape the final 2-card Old Maid standoff and leave your rival holding the Queen.',
    icon: 'gem',
    gameId: 'old_maid',
    tier: 'gold',
  },

  // --- GIN RUMMY (3) ---
  {
    id: 'gin_architect',
    title: 'Meld Architect',
    description: 'Win a Gin Rummy match by Knock, Gin, or Undercut.',
    icon: 'clip',
    gameId: 'gin_rummy',
    tier: 'bronze',
    rewardUnlockId: 'trim_emerald_club',
  },
  {
    id: 'gin_clean_sweep',
    title: 'Pure Gin',
    description: 'Go out in Gin Rummy with zero deadwood (Gin or 11-card Big Gin).',
    icon: 'cards',
    gameId: 'gin_rummy',
    tier: 'silver',
  },
  {
    id: 'gin_undercut_bandit',
    title: 'Undercut Ambush',
    description: 'Undercut a rival Knock in Gin Rummy for the +25 defender bonus.',
    icon: 'trophy',
    gameId: 'gin_rummy',
    tier: 'gold',
    rewardUnlockId: 'badge_gin_clip',
  },

  // --- HEARTS (3) ---
  {
    id: 'hearts_strategist',
    title: 'Clean Slate',
    description: 'Win a 4-seat Hearts match with the lowest penalty score.',
    icon: 'heart',
    gameId: 'hearts',
    tier: 'bronze',
  },
  {
    id: 'hearts_jack_hunter',
    title: 'Diamond Heist',
    description: 'Snag the Jack of Diamonds (-10) or finish an entire Hearts hand with 0 penalty points.',
    icon: 'diamond',
    gameId: 'hearts',
    tier: 'silver',
    rewardUnlockId: 'cloth_ocean_slate',
  },
  {
    id: 'hearts_moon_shooter',
    title: 'Shoot the Moon',
    description: 'Sweep all 13 Hearts and the Queen of Spades in one hand to hit every rival for +26.',
    icon: 'moon',
    gameId: 'hearts',
    tier: 'gold',
    rewardUnlockId: 'emote_moon_encore',
  },

  // --- TEXAS HOLD'EM POKER (3) ---
  {
    id: 'poker_monster_hand',
    title: 'Full House Royalty',
    description: 'Win a Texas Hold’em showdown with a Full House, Four of a Kind, Straight Flush, or Royal Flush.',
    icon: 'crown',
    gameId: 'poker_holdem',
    tier: 'bronze',
  },
  {
    id: 'poker_stone_bluff',
    title: 'Stone-Cold Bluff',
    description: 'Take down a Texas Hold’em pot uncontested with a fearless bet or win a full Hold’em table.',
    icon: 'flame',
    gameId: 'poker_holdem',
    tier: 'silver',
  },
  {
    id: 'poker_hero_call',
    title: 'River Hero Call',
    description: 'Call down a rival’s bluff at Showdown or sweep a 6-Max Hold’em table.',
    icon: 'eye',
    gameId: 'poker_holdem',
    tier: 'gold',
  },

  // --- CASINO BLACKJACK (3) ---
  {
    id: 'blackjack_natural_21',
    title: 'Natural Twenty-One',
    description: 'Hit a two-card Natural Blackjack off the shoe for a 3:2 payout against the House.',
    icon: 'sparkles',
    gameId: 'blackjack',
    tier: 'bronze',
  },
  {
    id: 'blackjack_double_win',
    title: 'Bold Double Down',
    description: 'Double Down your Blackjack wager and beat the House Dealer on the single draw.',
    icon: 'zap',
    gameId: 'blackjack',
    tier: 'silver',
  },
  {
    id: 'blackjack_split_sweep',
    title: 'Split-Hand Sweep',
    description: 'Split a pair and beat the House Dealer across every split hand on the same deal.',
    icon: 'trophy',
    gameId: 'blackjack',
    tier: 'gold',
  },

  // --- CLUB & CROSS-GAME MASTERY (6) ---
  {
    id: 'three_player_champ',
    title: 'Full House Winner',
    description: 'Win any 3- to 6-Player match against seated animal rivals.',
    icon: 'users',
    gameId: 'club',
    tier: 'bronze',
    rewardUnlockId: 'emote_parlor_toast',
  },
  {
    id: 'daily_regular',
    title: 'Daily Club Regular',
    description: 'Complete a rotating Daily Club Challenge in any of the 8 games.',
    icon: 'calendar',
    gameId: 'club',
    tier: 'bronze',
  },
  {
    id: 'streak_keeper',
    title: 'Streak Keeper',
    description: 'Maintain a 3-day Daily Club Challenge streak across rotating games.',
    icon: 'flame',
    gameId: 'club',
    tier: 'silver',
    rewardUnlockId: 'cloth_sunlit_brass',
  },
  {
    id: 'hot_hand_streak',
    title: 'Three-Peat Shark',
    description: 'Win 3 matches in a row across any Classic Card Games.',
    icon: 'flame',
    gameId: 'club',
    tier: 'silver',
  },
  {
    id: 'six_game_tour',
    title: 'Table Hopper',
    description: 'Win at least one match in 3 different card games.',
    icon: 'compass',
    gameId: 'club',
    tier: 'silver',
  },
  {
    id: 'grand_slam_six',
    title: 'The Classics Grand Slam',
    description: 'Win at least one match in all 8 games: War, Go Fish, Crazy Eights, Old Maid, Gin Rummy, Hearts, Texas Hold’em & Blackjack.',
    icon: 'crown',
    gameId: 'club',
    tier: 'gold',
    rewardUnlockId: 'trim_grand_slam_gold',
  },
];

export const COLLECTOR_UNLOCKS_CATALOG: readonly CollectorUnlockDef[] = [
  {
    id: 'trim_parlor_gilt',
    kind: 'deck_trim',
    name: 'Burnished Brass Trim',
    description: 'Warm brushed-brass edge inlay framing every card in your hand.',
    requirementText: 'Unlock: Complete your first Go Fish hand',
  },
  {
    id: 'trim_emerald_club',
    kind: 'deck_trim',
    name: 'Emerald Club Trim',
    description: 'Racing-emerald & gold hairline border awarded to Gin Rummy winners.',
    requirementText: 'Unlock: Win a Gin Rummy match',
  },
  {
    id: 'trim_reef_pearl',
    kind: 'deck_trim',
    name: 'Seafoam Pearl Foil',
    description: 'Iridescent aquarium-pearl card border earned by sharp Go Fish wagers.',
    requirementText: 'Unlock: Win 3 Hook wagers or score a Cap 4th in Go Fish',
  },
  {
    id: 'trim_arcade_neon',
    kind: 'deck_trim',
    name: 'Shibuya Neon Edge',
    description: 'Electric cyan-gold edge accent unlocked by Crazy Eights Draw-2 deflections.',
    requirementText: 'Unlock: Deflect a Draw-2 attack in Crazy Eights',
  },
  {
    id: 'trim_grand_slam_gold',
    kind: 'deck_trim',
    name: 'Grand Slam Championship Foil',
    description: 'Championship gold edge foil celebrating mastery of all 8 games.',
    requirementText: 'Unlock: Win at least once in all 8 games',
  },
  {
    id: 'badge_war_shield',
    kind: 'mascot_badge',
    name: 'Double-War Iron Crest',
    description: 'Table champion crest awarded for sweeping a nested Double War.',
    requirementText: 'Unlock: Win a nested Double War in Classic War',
  },
  {
    id: 'badge_clever_cat',
    kind: 'mascot_badge',
    name: "Cleo's Emerald Tell Pin",
    description: 'Sharp-eyed table-reader crest awarded for catching live Old Maid tells.',
    requirementText: 'Unlock: Read a live tell & pair cleanly in Old Maid',
  },
  {
    id: 'badge_gin_clip',
    kind: 'mascot_badge',
    name: 'Undercut Brass Clip',
    description: 'Signature meld-clip badge earned by springing a Gin Rummy Undercut.',
    requirementText: 'Unlock: Undercut a rival Knock in Gin Rummy',
  },
  {
    id: 'cloth_velvet_emerald',
    kind: 'table_cloth_preset',
    name: 'Conservatory Emerald Weave',
    description: 'Deep sunlit emerald weave accent for card tables.',
    requirementText: 'Unlock: Catch your wish from the Pond or score a Clean Out',
  },
  {
    id: 'cloth_ocean_slate',
    kind: 'table_cloth_preset',
    name: 'Pelagic Slate Accent',
    description: 'Cool slate-teal table weave unlocked by clean Hearts play.',
    requirementText: 'Unlock: Snag Jack of Diamonds (-10) or play a 0-pt Hearts hand',
  },
  {
    id: 'cloth_sunlit_brass',
    kind: 'table_cloth_preset',
    name: 'Sunlit Amber Weave',
    description: 'Warm amber trim celebrating a 3-day rotating Daily Challenge streak.',
    requirementText: 'Unlock: Reach a 3-day Daily Challenge streak',
  },
  {
    id: 'emote_parlor_toast',
    kind: 'emote_pack',
    name: 'Full-Table Victory Flourish',
    description: 'Celebratory brass chime & table flourish for 3- to 6-Player champions.',
    requirementText: 'Unlock: Win any 3- to 6-Player match',
  },
  {
    id: 'emote_moon_encore',
    kind: 'emote_pack',
    name: 'Moonshot Spotlight Encore',
    description: 'Dramatic championship spotlight flourish unlocked by Shooting the Moon.',
    requirementText: 'Unlock: Shoot the Moon in Hearts',
  },
];

export function getGameDef(id: GameId): GameCatalogEntry {
  return GAMES_CATALOG.find((g) => g.id === id) ?? GAMES_CATALOG[0];
}

export function getWorldDef(id: WorldId): WorldDef {
  const canonical = resolveWorldId(id);
  return WORLDS_CATALOG.find((w) => w.id === canonical) ?? WORLDS_CATALOG[0];
}

export function getMascotDef(id: MascotId): MascotDef {
  return MASCOTS_CATALOG.find((m) => m.id === id) ?? MASCOTS_CATALOG[0];
}

export function getDeckDef(id: DeckId): DeckDef {
  const canonical = resolveDeckId(id);
  return DECKS_CATALOG.find((d) => d.id === canonical) ?? DECKS_CATALOG[0];
}

export function getRankShortLabel(rank: Rank): string {
  switch (rank) {
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    case 14:
      return 'A';
    default:
      return String(rank);
  }
}

export function getRankLabel(rank: Rank): string {
  switch (rank) {
    case 11:
      return 'Jack';
    case 12:
      return 'Queen';
    case 13:
      return 'King';
    case 14:
      return 'Ace';
    default:
      return String(rank);
  }
}

export function getRankPluralLabel(rank: Rank): string {
  switch (rank) {
    case 11:
      return 'Jacks';
    case 12:
      return 'Queens';
    case 13:
      return 'Kings';
    case 14:
      return 'Aces';
    default:
      return `${rank}s`;
  }
}

/** Uppercase broadcast plural keeping lowercase 's' on numeric ranks (`7s`, `10s`, `ACES`, `KINGS`). */
export function getRankPluralUpperLabel(rank: Rank): string {
  return rank <= 10 ? `${rank}s` : getRankPluralLabel(rank).toUpperCase();
}

export function getRankWithArticle(rank: Rank): string {
  if (rank === 14) return 'an Ace';
  if (rank === 8) return 'an 8';
  return `a ${getRankLabel(rank)}`;
}

export function isSecondPersonSubject(name: string): boolean {
  return name.trim().toLowerCase() === 'you';
}

export function conjugateSubject(
  name: string,
  secondPersonVerb: string,
  thirdPersonVerb: string,
): string {
  return `${name} ${isSecondPersonSubject(name) ? secondPersonVerb : thirdPersonVerb}`;
}

export function formatPossessive(name: string): string {
  if (isSecondPersonSubject(name)) {
    return name.trim()[0] === 'y' ? 'your' : 'Your';
  }
  return `${name}'s`;
}

export function getSuitSymbol(suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'): string {
  switch (suit) {
    case 'spades':
      return '♠';
    case 'hearts':
      return '♥';
    case 'diamonds':
      return '♦';
    case 'clubs':
      return '♣';
  }
}

/**
 * Curated per-game signature rival lineups so Quick Play across all 8 games naturally introduces
 * ALL 10 canonical animals (Hank, Gus, Cleo, Glimmer, Shelldon, Hector, Jinx, Sunny, Beau, Camille)
 * instead of repeating the same 2-3 faces on every table.
 */
export const GAME_SIGNATURE_LINEUPS: Record<GameId, readonly MascotId[]> = {
  classic_war: ['mochi', 'barnaby', 'rocco'],
  go_fish: ['barnaby', 'vesper', 'clover'],
  old_maid: ['chameleon', 'rocco', 'peacock'],
  crazy_eights: ['rocco', 'clover', 'pip'],
  gin_rummy: ['vesper', 'bramwell', 'aldous'],
  hearts: ['pip', 'peacock', 'chameleon'],
  poker_holdem: ['bramwell', 'vesper', 'barnaby', 'mochi', 'chameleon'],
  blackjack: ['bramwell', 'vesper', 'clover'],
};

export function getSignatureOpponentsForGame(gameId: GameId): MascotId[] {
  return [...GAME_SIGNATURE_LINEUPS[gameId]];
}

export interface CanonicalRulebookSection {
  num: string;
  heading: string;
  body: string;
  items?: string[];
}

export interface CanonicalRulebookChapter {
  specs: string;
  tagline: string;
  sections: CanonicalRulebookSection[];
}

/**
 * Single-source-of-truth beginner-clear, 100%-truthful rulebook chapters for ALL 8 games
 * (Go Fish, Classic War, Crazy Eights, Old Maid, Gin Rummy, Hearts, Texas Hold'em, Blackjack).
 * Zero unexplained jargon, zero contradictions, 1-for-1 parity with Rulebook diagrams.
 */
export const BEGINNER_RULEBOOK_CHAPTERS: Readonly<Record<GameId, CanonicalRulebookChapter>> = {
  go_fish: {
    specs: '2–3 Players · 52 Cards · Classic 4-Card Books & Club Mode',
    tagline: 'Ask rivals for card ranks you hold, collect complete sets, and remember every ask.',
    sections: [
      {
        num: '01',
        heading: 'Goal',
        body: 'In Classic Go Fish, win by collecting the most complete 4-of-a-kind Books (all 4 cards of the same rank, like [7♠][7♥][7♦][7♣]) out of 13 total Books. In optional Club Mode, earn the highest score from 3-card Trios and bonus plays.',
      },
      {
        num: '02',
        heading: 'Setup & Deal',
        body: 'Each player starts with 7 cards in a 2-player game (or 5 cards in 3-player). All remaining cards sit face-down in the center Pond.',
      },
      {
        num: '03',
        heading: 'How to Play Your Turn',
        body: 'You can only ask for a card rank you already hold in your hand:',
        items: [
          'Pick a card in your hand (and tap a rival monitor in 3-player to choose who to ask), then tap Ask.',
          'MATCH (HIT): That rival gives you every card of that rank they hold, and you keep your turn to ask again!',
          'GO FISH (MISS): If they have none, tap the center Pond to draw 1 card. If you draw the exact rank you just asked for, you earn another turn!',
        ],
      },
      {
        num: '04',
        heading: 'Classic Mode vs. Club Mode (Table Setup)',
        body: 'Choose either ruleset in Table Setup before dealing:',
        items: [
          'Traditional Classic: Collect all 4 cards of a rank to lay down a Book automatically (1 point each). Play continues until all 13 Books are claimed.',
          'Club Mode: Any 3 of a rank lays down right away as a Trio for points; you can add ("Cap") the 4th matching card onto any laid Trio for bonus points; and tapping Call the Hook risks ±20 bonus points on a confident ask.',
        ],
      },
      {
        num: '05',
        heading: 'Empty Hand & Winning',
        body: 'If your hand runs empty while cards remain in the Pond, you draw automatically so play never stalls. Highest Books (Classic) or highest points (Club) wins!',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Tap any card in your hand to select its rank, tap a rival monitor in 3-player to pick your target, and watch each rival’s past asks—if Gus asked for Kings, he is holding at least one King!',
      },
    ],
  },
  gin_rummy: {
    specs: '2 Players · 52 Cards · Standard Gin & Oklahoma Gin',
    tagline: 'Group 10 cards into Sets and Runs, shrink unmatched Deadwood to ≤ 10, and Knock or cry Gin!',
    sections: [
      {
        num: '01',
        heading: 'Goal & Card Values',
        body: 'Group your 10 cards into Melds so your leftover unmatched cards ("Deadwood") add up to as few points as possible (lower is better!). Card points: Ace = 1, 2–9 = face value, and 10 / [J♠] / [Q♥] / [K♦] = 10.',
        items: [
          'Set (Meld): 3 or 4 cards of the same rank (e.g. [7♠][7♥][7♦]).',
          'Run (Meld): 3 or more consecutive cards of the same suit (e.g. [9♥][10♥][J♥]; Ace is low only: [A♣][2♣][3♣]).',
          'Deadwood (DW): Any card NOT inside a Set or Run counts against you—your live DW counter always shows your best grouping automatically!',
        ],
      },
      {
        num: '02',
        heading: 'Deal & Turn-1 Upcard Option',
        body: 'Each player gets 10 cards, and 1 card flips face-up to start the Discard tray. On Turn 1 only, the non-dealer may Take or Pass that first upcard; if both players pass, the non-dealer draws blind from the Stock deck.',
      },
      {
        num: '03',
        heading: 'How to Play Your Turn',
        body: 'Every turn has three simple steps:',
        items: [
          '1. DRAW 1 card — either take the face-up top Discard card or draw a hidden card from the Stock deck.',
          '2. DISCARD 1 card — tap any card in your hand to toss it onto the Discard tray (you cannot immediately toss back the exact Discard card you just picked up).',
          '3. KNOCK OR GIN — when discarding leaves your remaining 10 cards at ≤ 10 unmatched Deadwood points (or 0 for pure Gin!), tap Knock or Declare Gin to end the hand!',
        ],
      },
      {
        num: '04',
        heading: 'Layoffs, Undercuts & Oklahoma Gin',
        body: 'Ending a hand early creates huge swings:',
        items: [
          'Layoffs & Undercut (+25): On a regular Knock (not pure Gin), the defender may add ("lay off") unmatched cards onto the Knocker’s Melds. If the defender’s remaining Deadwood ties or beats the Knocker, the defender wins an Undercut (+25 bonus + the difference)!',
          'Oklahoma Gin (Table Setup): The first face-up card sets the Knock limit for that hand (e.g., [8♥] means Knock ≤ 8; an Ace means 0-Deadwood Gin Only!), and a Spade upcard doubles the entire hand score (2×♠).',
        ],
      },
      {
        num: '05',
        heading: 'Scoring & Winning',
        body: 'Regular Knock earns the Deadwood point difference. Pure 10-card Gin (0 Deadwood) blocks all Layoffs and adds a +25 bonus; 11-card Big Gin adds +31! First player to the match target (50 / 100 / 150 pts) wins.',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Your grouped Melds automatically lift on the left of your hand. Tap Stock or Take to draw, tap any card once to discard, and check the Cards Out log to see what your rival has picked up.',
      },
    ],
  },
  poker_holdem: {
    specs: '2–6 Players · 52 Cards · No-Limit Hold’em, Turbo Blinds & Heads-Up',
    tagline: 'Combine your 2 private cards with 5 shared board cards to make the strongest 5-card hand.',
    sections: [
      {
        num: '01',
        heading: 'Goal',
        body: 'Win the chip pot either by holding the strongest 5-card poker hand at Showdown (using any best 5 cards from your 2 private Hole Cards + the 5 shared Community Cards) OR by betting so every other player Folds.',
      },
      {
        num: '02',
        heading: 'Dealer Button (D) & Blinds (SB / BB)',
        body: 'Before each deal, the Dealer Button (D) moves clockwise. To seed the pot, the seat left of D posts the Small Blind (SB) and the next seat posts the Big Blind (BB). Every player then gets 2 private Hole Cards—dealt face-up to you and hidden from rivals.',
      },
      {
        num: '03',
        heading: 'Four Betting Rounds',
        body: 'On your turn, Fold (give up the hand), Check (stay in free if no bet is owed), Call (match the current bet), or Bet/Raise:',
        items: [
          'Pre-Flop: Bet using only your 2 private Hole Cards.',
          'Flop (3 Cards): Three shared Community Cards flip face-up in the middle, followed by betting.',
          'Turn (4th Card) & River (5th Card): One shared card flips on each round, followed by final betting and Showdown.',
        ],
      },
      {
        num: '04',
        heading: 'Hand Rankings (Strongest to Weakest)',
        body: '1. Royal Flush ([A♠][K♠][Q♠][J♠][10♠]) → 2. Straight Flush → 3. Four of a Kind → 4. Full House (3 of a kind + Pair) → 5. Flush (5 same suit) → 6. Straight (5 in a row) → 7. Three of a Kind → 8. Two Pair → 9. One Pair → 10. High Card.',
      },
      {
        num: '05',
        heading: 'All-In & Side Pots',
        body: 'Going All-In bets your entire remaining chip stack. You can never be forced out of a pot you matched—any extra bets between deeper stacks automatically settle in a separate Side Pot.',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Your live best 5-card hand name appears right beside your stack. Tap Fold, Check/Call, or Raise ▸ to pick ½ Pot, Pot, custom chips, or All-In—and tap Hint anytime for plain-English pot-odds advice.',
      },
    ],
  },
  blackjack: {
    specs: '1–4 Players vs. House Dealer · 3:2 Naturals · Customizable Soft-17 Rules',
    tagline: 'Get closer to 21 than the House Dealer without going over.',
    sections: [
      {
        num: '01',
        heading: 'Goal & Card Values',
        body: 'Beat the House Dealer’s total without going over 21 ("Busting"). You play ONLY against the Dealer, never against other seated players:',
        items: [
          'Number cards (2–10) count as their printed face value.',
          'Face cards ([J♠][Q♥][K♦]) all count as 10.',
          'Aces ([A♠]) count as 11 or 1—whichever helps you most! A hand using an Ace as 11 (like [A♠][6♥] = Soft 17) is called "Soft" because one hit can never bust you.',
        ],
      },
      {
        num: '02',
        heading: 'Betting, Payouts & 21+3 Side Bet',
        body: 'Tap chips ($5, $25, $100, $500) to set your bet, then tap Deal. Standard wins pay 1:1 ($10 bet wins $10 profit); ties ("Push") return your bet:',
        items: [
          'Natural Blackjack (3:2): Opening with an Ace + any 10-value card ([A♠][K♦]) pays 3:2 instantly ($10 bet wins $15 profit; $25 wins $37.50) unless the Dealer also has Natural 21 (Push).',
          'Optional 21+3 Diamond: A bonus side bet using your 2 opening cards + the Dealer’s face-up card to form a 3-card poker hand—Flush pays 5:1, Straight 10:1, Three of a Kind 30:1, Straight Flush 40:1, Suited Trips 100:1.',
        ],
      },
      {
        num: '03',
        heading: 'Your Decisions on Each Hand',
        body: 'Everyone gets 2 face-up cards; the Dealer gets 1 face-up card and 1 hidden Hole Card:',
        items: [
          'Hit / Stand: Draw another card (Hit) or keep your current total (Stand).',
          'Double Down: Double your bet in exchange for exactly 1 final card (also allowed after splitting a pair).',
          'Split Pairs: Split two equal-value cards (e.g. [8♠][8♥]) into separate hands with a matching second bet.',
          'Insurance (2:1) & Late Surrender: When the Dealer shows an Ace, Insurance costs half your bet and pays 2:1 if the Dealer has 21. Late Surrender lets you give up a tough opening hand and keep half your bet back.',
        ],
      },
      {
        num: '04',
        heading: 'Dealer Play (Stand vs. Hit Soft 17)',
        body: 'After all seats finish, the Dealer flips the Hole Card and must Hit on 16 or less and Stand on Hard 17+. Whether the Dealer stands on Soft 17 (S17) or hits Soft 17 (H17) matches the active Soft-17 toggle in your Table Setup House Rules.',
      },
      {
        num: '05',
        heading: 'Busting & Winning',
        body: 'Going over 21 loses immediately. If you stay at 21 or under, you win whenever the Dealer busts or finishes with a lower total than yours.',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Tap Clear to zero your bet before staking a big chip, toggle 21+3 before dealing if you want the side bet, and tap Hint anytime for Vegas Basic Strategy guidance.',
      },
    ],
  },
  hearts: {
    specs: '4 Players · 52 Cards · Classic Pass-3 & Jack of Diamonds',
    tagline: 'Avoid taking Hearts (+1) and the Queen of Spades (+13) — lowest score wins!',
    sections: [
      {
        num: '01',
        heading: 'Goal & Penalty Cards',
        body: 'In Hearts, the LOWEST score wins when any player reaches the match limit (50 / 100 / 150 pts). Try to avoid winning tricks that contain penalty cards:',
        items: [
          'Every Heart ([2♥]–[A♥]) counts as +1 penalty point.',
          'The Queen of Spades ([Q♠]) counts as a massive +13 penalty points!',
          'Optional Jack of Diamonds ([J♦]) mode (Table Setup): capturing [J♦] subtracts -10 bonus points from your score!',
        ],
      },
      {
        num: '02',
        heading: 'Deal & 4-Way Pass-3',
        body: 'All 52 cards are dealt evenly (13 cards each). Before Trick 1, choose 3 cards to pass to a neighbor (usually high Hearts, [Q♠], or high Spades): Hand 1 passes Left, Hand 2 passes Right, Hand 3 passes Across, and Hand 4 is a Hold (no pass).',
      },
      {
        num: '03',
        heading: 'How to Play Each Trick',
        body: 'Play 13 tricks per hand:',
        items: [
          'Whoever holds the Two of Clubs ([2♣]) ALWAYS leads Trick 1.',
          'You MUST follow the led suit if you hold any card of that suit. The highest card of the led suit wins the trick and leads the next one.',
          'Out of the led suit? You may discard ANY legal card — the classic moment to drop [Q♠] or high Hearts onto a rival!',
        ],
      },
      {
        num: '04',
        heading: 'Trick-1 Safety, Breaking Hearts & Shoot the Moon',
        body: 'Three signature rules shape every hand:',
        items: [
          'Trick-1 Safety: No Heart or [Q♠] may be played on Trick 1 (unless your hand has nothing else).',
          'Breaking Hearts: You cannot lead a Heart until someone discards a Heart off-suit on an earlier trick (or you hold only Hearts).',
          'Shoot the Moon: If one player captures ALL 13 Hearts plus [Q♠] (all 26 penalty points), every rival takes +26 pts instead (or the shooter subtracts -26 to survive!).',
        ],
      },
      {
        num: '05',
        heading: 'Scoring & Winning',
        body: 'After all 13 tricks finish, each player adds their penalty points to their match total. As soon as anyone hits the match limit, the player with the lowest total score wins!',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'During Passing, tap 3 cards and hit Pass 3 — the 3 cards sent to you glow briefly so you can spot them immediately. During play, tap any bright legal card once to play it right onto the trick (dimmed cards cannot be played yet), and tap Hint anytime for plain-English advice.',
      },
    ],
  },
  crazy_eights: {
    specs: '2–4 Players · 52 Cards · Classic Wild 8s & Action Club',
    tagline: 'Match the active suit or rank, drop any Wild 8 to change suits, and empty your hand first!',
    sections: [
      {
        num: '01',
        heading: 'Goal',
        body: 'Be the first player to play every card from your hand. When you empty your hand, you score points for every card still left in your rivals’ hands.',
      },
      {
        num: '02',
        heading: 'Deal & Starter Card',
        body: 'In 2-player games each seat starts with 7 cards (5 cards in 3–4 player games). One card flips face-up from the Stock deck to start the center Discard pile (if an 8 flips first, it is tucked back into Stock and redrawn).',
      },
      {
        num: '03',
        heading: 'How to Play Your Turn',
        body: 'On your turn, play a legal card or draw from Stock:',
        items: [
          'Play any card that matches EITHER the active Suit OR the Rank of the top discard card.',
          'Play ANY Eight ([8♠], [8♥], [8♦], [8♣]) at any time as a Wild Card, then tap one of the 4 suit medallions to name the new active suit!',
          'No legal play? Tap Draw Card (or the Stock deck). In Classic mode you draw until you find a playable card; in Action Club you draw 1 card and either play it or pass.',
          'Empty Stock: If the Stock deck runs out, the center discard pile automatically reshuffles into a fresh Stock deck!',
        ],
      },
      {
        num: '04',
        heading: 'Classic Mode vs. Action Club (Table Setup)',
        body: 'Pick pure Classic or high-tempo Action Club before dealing:',
        items: [
          'Classic Wild 8s: Only 8s are special (Wild Suit change), and you draw until you pull a playable card.',
          'Action Club: Twos ([2♥]) force the next player to Draw +2 (and can be stacked with another 2 for +4 / +6!), Queens ([Q♠]) Skip the next player, and Jacks ([J♦]) Reverse turn direction (giving you an extra turn in 2-player!).',
        ],
      },
      {
        num: '05',
        heading: 'Scoring & Winning',
        body: 'When a player empties their hand (watch for the LAST CARD! warning), they earn points for every card trapped in rivals’ hands: any 8 = 50 pts, Face cards ([K♠][Q♥][J♣]) = 10 pts, Aces ([A♦]) = 1 pt, and 2–10 = face value. First player to reach the match target (50 / 100 / 200 pts) wins!',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Bright cards are legal right now; dimmed cards cannot be played on the current suit or rank. Tap any legal card once to play it immediately, tap Draw Card (or Stock) whenever you have no match, and save an 8 to escape tough suits or clear a 50-point risk!',
      },
    ],
  },
  old_maid: {
    specs: '2–4 Players · 51 Cards (Q♣ Removed) · Classic & Tell-Hunter',
    tagline: 'Pluck blind from your neighbor’s fan, clear every matching pair, and dodge the lone Old Maid!',
    sections: [
      {
        num: '01',
        heading: 'Goal',
        body: 'Empty your hand by matching every card into 2-of-a-kind pairs (such as [9♣][9♦]). Once your hand hits 0 cards you are SAFE! The final player left holding the lone unpairable Queen (any odd Queen in Classic, or [Q♠] in Tell-Hunter) is stuck as the Old Maid and loses the round.',
      },
      {
        num: '02',
        heading: 'Setup & Opening Pairs',
        body: 'One Queen ([Q♣]) is removed before dealing, leaving 51 cards (25 pairs plus 1 lone unpairable Queen). All 51 cards are dealt clockwise — rivals clear their opening pairs, and you tap Lay Pairs (or tap a glowing matching card) to lay your own opening pairs face-up on the felt.',
      },
      {
        num: '03',
        heading: 'How to Play Your Turn',
        body: 'Turns rotate clockwise, automatically skipping players who are already SAFE:',
        items: [
          'On your turn, tap any face-down card in your clockwise neighbor’s (the Donor’s) fanned hand to pluck it blind.',
          'Lay Matching Pairs: Whenever you hold a matching pair (like [9♣][9♦]), tap Lay Pairs (or tap either highlighted card) to drop the pair face-up onto the felt!',
          'Safe Out: As soon as your last pair drops and you hold 0 cards, you exit the round SAFE and watch the remaining rivals battle to the Final Two.',
          'Shuffle My Fan & Bait: Before a rival draws from you, tap Shuffle to scramble your card order — or tap one of your own cards to jut it forward as psychological bait!',
        ],
      },
      {
        num: '04',
        heading: 'Classic Mode vs. Tell-Hunter (Table Setup)',
        body: 'Choose pure blind luck or animal body-language reads before dealing:',
        items: [
          'Classic Old Maid: Pure blind drawing with ZERO tells — any two remaining Queens can pair off, leaving whichever 3rd Queen cannot pair ([Q♠], [Q♥], or [Q♦]) as the Old Maid.',
          'Tell-Hunter: [Q♠] is ALWAYS the sole unpairable Old Maid — it NEVER pairs with [Q♦] or [Q♥] (pair [Q♦]+[Q♥] together instead!). Hover across a rival’s fan to spot physical Tells (ear twitches, shell ducks, eye darts) — just remember sharp Club/Master rivals can bluff a fake tell!',
        ],
      },
      {
        num: '05',
        heading: 'The Final Two (50/50 Showdown)',
        body: 'When only 2 players and 3 cards remain (1 final pair + the lone Old Maid), every draw is a nerve-wracking 50/50 coin flip: pull the matching card to pair out and win immediately, or pull the Old Maid and keep the showdown alive!',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Tap Lay Pairs first whenever matching cards highlight in your hand, then tap any card in the spotlighted Donor’s fan to pluck it. Tap Hint anytime for coaching (and watch for tells in Tell-Hunter mode!).',
      },
    ],
  },
  classic_war: {
    specs: '2 Players · 52 Cards · Classic Flip, Blitz 26 & Tactical 3-Card',
    tagline: 'Flip head-to-head, clash on ties with 3-down War burns, and sweep the entire 52-card deck!',
    sections: [
      {
        num: '01',
        heading: 'Goal',
        body: 'Win every card in the 52-card deck (or hold the most cards after 26 rounds in Blitz 26). Aces are highest ([A♠] beats [K♠] down to 2); suits never break ties.',
      },
      {
        num: '02',
        heading: 'Head-to-Head Duels',
        body: 'Both players start with 26 cards. Tap Flip (or your face-down stack) to reveal your top card simultaneously against your rival’s top card — the higher rank sweeps both cards into their Won pile (which automatically reshuffles back into your Draw stack when empty).',
      },
      {
        num: '03',
        heading: 'I Declare War! (Tie Clashes)',
        body: 'Whenever both players flip the exact same rank (such as [K♠] vs [K♥]), WAR is declared:',
        items: [
          'Burn Face-Down: Both players stake 3 face-down burn cards (or 1 card in Quick-War) onto the center duel mat.',
          'Champion Flip: Both players flip a decisive face-up Champion card ([A♠] beats lower ranks) to sweep ALL staked cards in the pot!',
          'Double & Triple War: If the Champion cards tie again, another War stacks straight on top for a massive spoils haul!',
          'Short-Stack Protection: If you are down to your last few cards during a War, your final card is always preserved face-up as your all-in Champion.',
        ],
      },
      {
        num: '04',
        heading: '3 Ways to Play (Table Setup)',
        body: 'Pick your favorite War format before dealing:',
        items: [
          'Classic War: Pure 26-vs-26 battle until one player captures all 52 cards (with automatic Won-pile shuffling so hands never loop infinitely).',
          'Blitz 26: Fast 26-round sprint — highest card count after Round 26 wins (tied 26–26 triggers a Sudden-Death Tiebreak flip!).',
          'Tactical 3-Card War: Hold 3 visible Reserve soldiers and choose WHICH card to send into each clash — sacrifice a low 2–6 to soak a rival’s Ace, or save your heavy Royals for a massive War pot!',
        ],
      },
      {
        num: '05',
        heading: 'Spoils Reveal & Collecting',
        body: 'After every War clash, all buried face-down burn cards flip face-up so you can see every stolen Ace and King before tapping Collect Spoils to sweep the pot.',
      },
      {
        num: '06',
        heading: 'Controls & Tips',
        body: 'Tap Flip Card (or tap your face-down stack) in Classic & Blitz 26, or tap any of your 3 face-up Reserve cards in Tactical War. During War ties, tap to lay each face-down burn and flip your Champion, then tap Collect Spoils to sweep the pot — tap Cards Out anytime to inspect the duel ledger!',
      },
    ],
  },
};

export type { BeginnerQuickStartGuide } from './types';
import type { BeginnerQuickStartGuide } from './types';

/**
 * Stage 14 (Chunk 2): Upfront First-Time Beginner `"How to Play in 15 Seconds"` Guides across ALL 8 Games.
 * Plain-English Goal / On Your Turn / How You Win bullets with zero casino jargon walls.
 */
export const BEGINNER_QUICK_START_GUIDES: Readonly<Record<GameId, BeginnerQuickStartGuide>> = {
  go_fish: {
    gameId: 'go_fish',
    title: 'Go Fish in 15 Seconds',
    oneLineHook: 'Ask rivals for card ranks you already hold and collect 4-of-a-kind Books.',
    goalBullet: 'Collect more 4-card Books (like all four 7s) than your rivals out of 13 total Books.',
    turnBullet: 'Tap a card in your hand to pick its rank, tap a rival screen to ask—keep asking on a match, or draw 1 from the Pond on "Go Fish!"',
    winBullet: 'When the Pond and every hand run out, the player with the most Books takes the Pond Purse!',
    proTip: 'Watch each rival’s "Last Asked" badge—if Gus asked for Kings, he is holding at least one King!',
    bullets: [
      'Collect more 4-card Books (like all four 7s) than your rivals out of 13 total Books.',
      'Tap a card in your hand to pick its rank, tap a rival screen to ask—keep asking on a match, or draw 1 from the Pond on "Go Fish!"',
      'When the Pond and every hand run out, the player with the most Books takes the Pond Purse!',
    ],
  },
  classic_war: {
    gameId: 'classic_war',
    title: 'Classic War in 15 Seconds',
    oneLineHook: 'Flip head-to-head—highest rank sweeps both cards, and ties trigger a 3-down War!',
    goalBullet: 'Capture all 52 cards (or finish ahead after 26 rounds in Blitz 26). Aces beat Kings down to 2s.',
    turnBullet: 'Tap your deck to flip against your rival (or pick 1 of your 3 face-up Reserve cards in Tactical War).',
    winBullet: 'Matching ranks trigger WAR: stake 3 face-down burn cards and flip 1 face-up Champion to sweep the whole pot!',
    proTip: 'Every buried Royal stolen during a War flips face-up before you tap Collect Spoils.',
    bullets: [
      'Capture all 52 cards (or finish ahead after 26 rounds in Blitz 26). Aces beat Kings down to 2s.',
      'Tap your deck to flip against your rival (or pick 1 of your 3 face-up Reserve cards in Tactical War).',
      'Matching ranks trigger WAR: stake 3 face-down burn cards and flip 1 face-up Champion to sweep the whole pot!',
    ],
  },
  crazy_eights: {
    gameId: 'crazy_eights',
    title: 'Crazy Eights in 15 Seconds',
    oneLineHook: 'Match the center card’s suit or rank, drop any Wild 8 to switch suits, and shed out first.',
    goalBullet: 'Empty your hand before anyone else to score points for every card trapped in rivals’ hands.',
    turnBullet: 'Tap any bright card matching the top discard’s Suit or Rank (any 8 is Wild!), or tap Draw if you have no match.',
    winBullet: 'First player to hit the match target sweeps the Shedder’s Purse (watch out: getting caught holding an 8 costs 50 pts!).',
    proTip: 'In Action Club mode, 2s force Draw +2, Queens Skip, and Jacks Reverse turn order!',
    bullets: [
      'Empty your hand before anyone else to score points for every card trapped in rivals’ hands.',
      'Tap any bright card matching the top discard’s Suit or Rank (any 8 is Wild!), or tap Draw if you have no match.',
      'First player to hit the match target sweeps the Shedder’s Purse (watch out: getting caught holding an 8 costs 50 pts!).',
    ],
  },
  old_maid: {
    gameId: 'old_maid',
    title: 'Old Maid in 15 Seconds',
    oneLineHook: 'Clear every matching pair, pluck blind from your neighbor, and dodge the lone Queen!',
    goalBullet: 'Pair off every card in your hand until you hold 0 cards (SAFE!)—never get stuck last with the unpairable Queen.',
    turnBullet: 'Tap Lay Pairs whenever matching ranks glow in your hand, then tap 1 face-down card in your neighbor’s fan to draw.',
    winBullet: 'Every SAFE player escapes clean (and splits the loser’s forfeited stake in 3P/4P); only the final Queen holder loses!',
    proTip: 'In Tell-Hunter mode, Q♠ is always the Old Maid—drag across a rival’s fan to spot nervous ear/eye tells (or bluffs!).',
    bullets: [
      'Pair off every card in your hand until you hold 0 cards (SAFE!)—never get stuck last with the unpairable Queen.',
      'Tap Lay Pairs whenever matching ranks glow in your hand, then tap 1 face-down card in your neighbor’s fan to draw.',
      'Every SAFE player escapes clean (and splits the loser’s forfeited stake in 3P/4P); only the final Queen holder loses!',
    ],
  },
  gin_rummy: {
    gameId: 'gin_rummy',
    title: 'Gin Rummy in 15 Seconds',
    oneLineHook: 'Build 3+ card Sets and Runs, shrink unmatched Deadwood to 10 or less, and Knock or cry Gin!',
    goalBullet: 'Group your 10 cards into Sets (7-7-7) or same-suit Runs (9♥-10♥-J♥) so leftover unmatched cards ("Deadwood") total ≤ 10.',
    turnBullet: '1) Draw 1 card from Stock or face-up Discard, then 2) tap 1 card in your hand to Discard (or Knock / Declare Gin!).',
    winBullet: 'Pure 0-Deadwood Gin earns +25 bonus; if you Knock with 1–10 Deadwood and your rival ties or beats you, they Undercut (+25)!',
    proTip: 'Your formed Melds lift automatically on the left of your hand—only ungrouped cards count as Deadwood.',
    bullets: [
      'Group your 10 cards into Sets (7-7-7) or same-suit Runs (9♥-10♥-J♥) so leftover unmatched cards ("Deadwood") total ≤ 10.',
      '1) Draw 1 card from Stock or face-up Discard, then 2) tap 1 card in your hand to Discard (or Knock / Declare Gin!).',
      'Pure 0-Deadwood Gin earns +25 bonus; if you Knock with 1–10 Deadwood and your rival ties or beats you, they Undercut (+25)!',
    ],
  },
  hearts: {
    gameId: 'hearts',
    title: 'Hearts in 15 Seconds',
    oneLineHook: 'Follow the led suit, dodge Hearts (+1) and the Queen of Spades (+13)—LOWEST score wins!',
    goalBullet: 'Finish with the LOWEST penalty total when any player hits the match limit. Every ♥ = +1 pt; Q♠ = +13 pts!',
    turnBullet: 'Pass 3 risky cards before Trick 1 (2♣ leads first). You must follow the led suit if able; if void, dump Q♠ or Hearts!',
    winBullet: 'Lowest total sweeps the 4-way Moonshot Purse—or capture ALL 13 Hearts + Q♠ to Shoot the Moon (+26 to every rival)!',
    proTip: 'Hearts cannot be led until broken off-suit, and no points can drop on Trick 1.',
    bullets: [
      'Finish with the LOWEST penalty total when any player hits the match limit. Every ♥ = +1 pt; Q♠ = +13 pts!',
      'Pass 3 risky cards before Trick 1 (2♣ leads first). You must follow the led suit if able; if void, dump Q♠ or Hearts!',
      'Lowest total sweeps the 4-way Moonshot Purse—or capture ALL 13 Hearts + Q♠ to Shoot the Moon (+26 to every rival)!',
    ],
  },
  poker_holdem: {
    gameId: 'poker_holdem',
    title: 'Texas Hold’em in 15 Seconds',
    oneLineHook: 'Combine your 2 private cards with 5 shared board cards to make the best 5-card poker hand.',
    goalBullet: 'Win the pot at Showdown with the strongest 5-card hand—or bet convincingly so every rival Folds first.',
    turnBullet: 'Across 4 streets (Pre-Flop, 3-card Flop, Turn, River), choose Fold, Check/Call, or Raise (½ Pot, Pot, or All-In).',
    winBullet: 'Your live best hand name sits beside your stack; going All-In protects your main-pot share while deeper stacks contest a Side Pot.',
    proTip: 'Tap Hint anytime for plain-English pot odds and exact outs—no poker math required.',
    bullets: [
      'Win the pot at Showdown with the strongest 5-card hand—or bet convincingly so every rival Folds first.',
      'Across 4 streets (Pre-Flop, 3-card Flop, Turn, River), choose Fold, Check/Call, or Raise (½ Pot, Pot, or All-In).',
      'Your live best hand name sits beside your stack; going All-In protects your main-pot share while deeper stacks contest a Side Pot.',
    ],
  },
  blackjack: {
    gameId: 'blackjack',
    title: 'Blackjack in 15 Seconds',
    oneLineHook: 'Beat the House Dealer’s total without going over 21—you play only against the Dealer.',
    goalBullet: 'Finish closer to 21 than the Dealer without busting over 21 (J/Q/K = 10; Aces count as 11 or 1 automatically).',
    turnBullet: 'Stake chips and tap Deal, then Hit (draw 1), Stand (hold), Double 2× (double bet for 1 final card), or Split equal pairs.',
    winBullet: 'Standard wins pay 1:1, ties ("Push") return your bet, and a 2-card Ace + 10 ("Natural 21") pays 3:2 instantly!',
    proTip: 'The Dealer must draw to 17+ after you finish—tap Hint anytime for optimal Vegas Basic Strategy.',
    bullets: [
      'Finish closer to 21 than the Dealer without busting over 21 (J/Q/K = 10; Aces count as 11 or 1 automatically).',
      'Stake chips and tap Deal, then Hit (draw 1), Stand (hold), Double 2× (double bet for 1 final card), or Split equal pairs.',
      'Standard wins pay 1:1, ties ("Push") return your bet, and a 2-card Ace + 10 ("Natural 21") pays 3:2 instantly!',
    ],
  },
};

export function getBeginnerQuickStartGuide(gameId: GameId): BeginnerQuickStartGuide {
  return BEGINNER_QUICK_START_GUIDES[gameId] ?? BEGINNER_QUICK_START_GUIDES.go_fish;
}
