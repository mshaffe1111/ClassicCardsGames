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
    tagline: 'Trios, Cap 4th steals & Call the Hook wagers across living parlor tables',
    status: 'playable',
    playerCounts: '2P / 3P',
    supportedPlayerCounts: [2, 3],
    hookSummary:
      'Play Club Rules with 3-card Trios, Cap 4th steals, Clean Out bonuses, Call the Hook double-stakes wagers, and readable partner tells—or switch in 1 tap to Classic Traditional 4-card Books.',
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
      'Authentic face-down deck War with simultaneous dual card flips, optional deck shuffling anytime, 3-down-1-up War tie cascades, plus Blitz 26 and optional Tactical 3-Card Hand.',
    plannedModes: ['Classic Face-Down War (Default)', 'Blitz 26', 'Tactical 3-Card Hand'],
    targetMilestone: 'Now Playing',
    accentColor: '#C44D3B',
    charmLabel: 'Bronze Knights Seal',
  },
  {
    id: 'crazy_eights',
    numberBadge: '03',
    title: 'Crazy Eights',
    tagline: 'Wild 8 brass suit-compass spins, Draw-2 chains & empty-hand sprints',
    status: 'playable',
    playerCounts: '2P / 3P / 4P',
    supportedPlayerCounts: [2, 3, 4],
    hookSummary:
      'Shed your hand by matching suit or rank, spin the engraved Brass Suit-Compass when dropping wild 8s, and chain Skip Queens, Reverse Jacks, and Draw-2 Deuces.',
    plannedModes: ['Countdown Club (Skip/Reverse/Draw-2)', 'Classic Shedding'],
    targetMilestone: 'Now Playing',
    accentColor: '#C88D2A',
    charmLabel: 'Brass Lucky-8 Top',
  },
  {
    id: 'old_maid',
    numberBadge: '04',
    title: 'Old Maid',
    tagline: '3D blind card-picks directly from rival paws & honest Queen jitter tells',
    status: 'playable',
    playerCounts: '2P / 3P / 4P',
    supportedPlayerCounts: [2, 3, 4],
    hookSummary:
      'Pair off matching ranks onto wood lanes and pluck blind cards directly out of your neighbor’s 3D paws while reading subtle ear and card-wiggle tells to dodge the lone Queen of Spades.',
    plannedModes: ['Tell-Hunter Stakes', 'Parlor Classic'],
    targetMilestone: 'Now Playing',
    accentColor: '#8B4578',
    charmLabel: 'Silver Parlor Locket',
  },
  {
    id: 'gin_rummy',
    numberBadge: '05',
    title: 'Gin Rummy',
    tagline: 'Auto-clipped sets & runs, wooden knuckle knocks, layoffs & undercuts',
    status: 'playable',
    playerCounts: '2P',
    supportedPlayerCounts: [2],
    hookSummary:
      'Craft crisp sets and suited runs bound with antique brass clips, track discards honestly, knock on low deadwood, lay off onto rival melds, or sweep Gin and Oklahoma double-spade hands.',
    plannedModes: ['Standard 100-pt Match', 'Oklahoma Gin'],
    targetMilestone: 'Now Playing',
    accentColor: '#2C7A52',
    charmLabel: 'Porcelain & Brass Coaster',
  },
  {
    id: 'hearts',
    numberBadge: '06',
    title: 'Hearts',
    tagline: 'Leather Pass-3 envelope intrigue, dodging Q♠ & Shooting the Moon',
    status: 'playable',
    playerCounts: '4P',
    supportedPlayerCounts: [4],
    hookSummary:
      'Four-seat parlor classic with tactile leather Pass-3 rotations, 2♣ opening leads, point-card evasion, optional Jack of Diamonds (-10) bonus, and high-wire 26-point Shoot the Moon sweeps.',
    plannedModes: ['Classic Pass-3', 'Jack of Diamonds (-10) Bonus'],
    targetMilestone: 'Now Playing',
    accentColor: '#A83240',
    charmLabel: 'Crimson Wax Heart Seal',
  },
];

export const WORLDS_CATALOG: readonly WorldDef[] = [
  {
    id: 'park_bench',
    name: 'Sunlit Park Bench',
    subtitle: 'Weathered Western Red Cedar picnic planks under dappled oak shade by a stone lake bridge',
    tableShapeLabel: 'Slatted 5-Plank Picnic Table',
    surfaceMaterialLabel: 'Weathered Western Red Cedar',
    isFelt: false,
    audioSurfaceTag: 'wood_plank',
    artPath: './art/backdrops/park_bench.webp',
    backdropPath: './art/backdrops/park_bench.webp',
    modelPath: './models/park_bench_table.glb',
    feltHex: '#5E442F',
    feltAccentHex: '#8C6849',
    rimHex: '#463120',
    ambientSkyHex: '#C5DFEC',
    ambientGroundHex: '#3F3424',
    keyLightHex: '#FFE7B4',
    keyLightIntensity: 2.2,
    accentLightHex: '#A6D19C',
    bounceHex: '#C89B6E',
    fogHex: '#2C3424',
    ambienceDescription: 'Gentle willow breeze, distant lake water lap & rustling oak canopy',
  },
  {
    id: 'kitchen_morning',
    name: "Grandma's Morning Kitchen",
    subtitle: 'Warm walnut-pine farmhouse table with woven hunter-sage linen runner & steaming morning mug',
    tableShapeLabel: 'Chamfered Farmhouse Timber Table',
    surfaceMaterialLabel: 'Warm Walnut-Pine & Woven Sage Linen',
    isFelt: false,
    audioSurfaceTag: 'linen_tablecloth',
    artPath: './art/backdrops/kitchen_morning.webp',
    backdropPath: './art/backdrops/kitchen_morning.webp',
    modelPath: './models/kitchen_morning_table.glb',
    feltHex: '#3B5246',
    feltAccentHex: '#B6895B',
    rimHex: '#6F492A',
    ambientSkyHex: '#FFF1D6',
    ambientGroundHex: '#4D3828',
    keyLightHex: '#FFE5B2',
    keyLightIntensity: 2.15,
    accentLightHex: '#BFD7EA',
    bounceHex: '#D8B488',
    fogHex: '#3A2C20',
    ambienceDescription: 'Morning sunbeams through lace curtains, soft kettle warmth & distant pendulum hush',
  },
  {
    id: 'aquarium_slate',
    name: 'Abyssal Aquarium Gallery',
    subtitle: 'Monumental circular dark veined charcoal-slate slab & verdigris bronze beneath pelagic arches',
    tableShapeLabel: 'Circular Verdigris-Bronze Pedestal Slab',
    surfaceMaterialLabel: 'Honed Atlantic Charcoal Slate',
    isFelt: false,
    audioSurfaceTag: 'polished_slate',
    artPath: './art/worlds/reef.png',
    backdropPath: './art/backdrops_clean/aquarium_gallery.webp',
    modelPath: './models/aquarium_slate_table.glb',
    feltHex: '#252E34',
    feltAccentHex: '#4D8E88',
    rimHex: '#4F7A72',
    ambientSkyHex: '#83D7E8',
    ambientGroundHex: '#15252E',
    keyLightHex: '#FFDCA8',
    keyLightIntensity: 2.25,
    accentLightHex: '#48C9DF',
    bounceHex: '#4F7B78',
    fogHex: '#0F222C',
    ambienceDescription: 'Hushed pelagic water resonance, warm pendant pool & rising tank micro-bubbles',
  },
  {
    id: 'conservatory_hearth',
    name: 'Sunlit Glass Conservatory',
    subtitle: 'Architectural octagonal oxblood-mahogany & gilt-inlay parlor table between crackling marble hearth & rose garden',
    tableShapeLabel: 'Octagonal 8-Faceted Gilt-Inlay Table',
    surfaceMaterialLabel: 'Ebonized Rim & Oxblood Burled Mahogany',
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
    ambienceDescription: 'Warm crackling limestone hearth balanced against breezy sunlit garden foliage',
  },
  {
    id: 'pullman_express',
    name: 'Rainy Orient Express Pullman',
    subtitle: 'Tapered walnut marquetry booth, matte saddle-grain tobacco leather & brass storm rail by rainy glass',
    tableShapeLabel: 'Tapered Pullman Booth + Brass Fiddle Rail',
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
    ambienceDescription: 'Soothing midnight rain on compartment glass, warm silk sconce & muted sleeper-car rhythm',
  },
  {
    id: 'velvet_club',
    name: 'Velvet Parlor / Classic Club',
    subtitle: 'Heirloom oval mahogany & tufted saddle-leather table with British racing-emerald wool baize',
    tableShapeLabel: 'Heirloom Mahogany Club Table',
    surfaceMaterialLabel: 'British Racing-Emerald Worsted Baize',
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
    ambienceDescription: 'Quiet 1920s mahogany library hush, chandelier dust motes & damped wool baize warmth',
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
    name: 'Mochi',
    title: 'Hearth Regular',
    badge: 'Playful',
    tier: 'starter',
    homeWorldId: 'kitchen_morning',
    species: 'Calico Cat',
    bio: 'A spirited calico regular who loves brisk tempo streaks and bats cheerfully at matching pairs.',
    playStyle: 'Instigative tempo player who targets short hands and springs lively Hook wagers.',
    tellSignature: 'Double ginger-ear flick & brass collar tilt when holding a near-book (Pair Bounce).',
    primaryTell: 'pair_bounce',
    canBluffAtMaster: false,
    hookThresholdBias: -0.06,
    accentColor: '#D96045',
    artPath: './art/mascots/mochi.png',
    bustPath: './art/mascots/mochi_3d.png',
    normalPath: './art/mascots/mochi_normal.png',
    depthPath: './art/mascots/mochi_depth.png',
    seatedBodyPath: './art/mascots/full_seated/mochi_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/mochi_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/mochi_seated_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/mochi_forearms.webp',
    audioEvent: 'mascot_mochi',
    quips: {
      ask: "Didn't somebody ask about these a moment ago? Let's test my whiskers!",
      draw: 'Into the pond I dive! Better luck than catching kitchen crumbs.',
      meld: 'Matched neat as a folded napkin—that stack is mine!',
    },
  },
  {
    id: 'barnaby',
    name: 'Captain Barnaby',
    title: 'Harbor Skipper',
    badge: 'Jovial',
    tier: 'starter',
    homeWorldId: 'park_bench',
    species: 'River Otter',
    bio: 'Charting high-value books across weathered cedar planks with steady paws and a hearty skipper grin.',
    playStyle: 'Bold crowd-pleaser who remembers recent ranks faithfully and guards Face & Ace leads.',
    tellSignature: 'Skipper cap-brim bob & double wooden knuckle tap on confident asks (Tilt Peek).',
    primaryTell: 'tilt_peek',
    canBluffAtMaster: false,
    hookThresholdBias: 0.08,
    accentColor: '#1F7D91',
    artPath: './art/mascots/barnaby.png',
    bustPath: './art/mascots/barnaby_3d.png',
    normalPath: './art/mascots/barnaby_normal.png',
    depthPath: './art/mascots/barnaby_depth.png',
    seatedBodyPath: './art/mascots/full_seated/barnaby_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/barnaby_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/barnaby_seated_depth.webp',
    forearmsPath: './art/mascots/seated/barnaby_forearms.webp',
    audioEvent: 'mascot_barnaby',
    quips: {
      ask: "Steady hands, friend—I've got a prime hunch from the last round!",
      draw: 'Go Fish, eh? Good thing an otter never minds getting his paws wet!',
      meld: 'Aha! Hauling in a clean set—chalk one up on the scorepad!',
    },
  },
  {
    id: 'vesper',
    name: 'Vesper',
    title: 'Conservatory Sharp',
    badge: 'Cunning',
    tier: 'starter',
    homeWorldId: 'conservatory_hearth',
    species: 'Silver-Tipped Red Fox',
    bio: 'Sharp-eyed and poised in mossy herringbone tweed, Vesper probes table state and sets precision traps.',
    playStyle: 'Calculating strategist who tracks 5–6 public turns and weaves occasional Master decoy glints.',
    tellSignature: 'Spectacle sun-glint & 8-degree card-fan tighten before springing a steal (Glint Pulse).',
    primaryTell: 'glint_pulse',
    canBluffAtMaster: true,
    hookThresholdBias: -0.04,
    accentColor: '#9E4735',
    artPath: './art/mascots/vesper.png',
    bustPath: './art/mascots/vesper_3d.png',
    normalPath: './art/mascots/vesper_normal.png',
    depthPath: './art/mascots/vesper_depth.png',
    seatedBodyPath: './art/mascots/full_seated/vesper_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/vesper_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/vesper_seated_depth.webp',
    forearmsPath: './art/mascots/seated/vesper_forearms.webp',
    audioEvent: 'mascot_vesper',
    quips: {
      ask: 'Curiosity is half the game, my friend. Shall we see what turns up?',
      draw: 'Dry waters this time. One card from the center—and plenty of patience left.',
      meld: 'Laid right in the firelight. Nicely played—now watch the next turn.',
    },
  },
  {
    id: 'pip',
    name: 'Professor Pip',
    title: 'Parlor Scholar',
    badge: 'Analytical',
    tier: 'starter',
    homeWorldId: 'velvet_club',
    species: 'Snowy Owl',
    bio: 'Tracks pond depletion and public turn history with raptor precision from behind gilt wire spectacles.',
    playStyle: 'Deep probability scholar focused on mathematical locks, Cap 4th steals, and crisp melds.',
    tellSignature: '14-degree raptor head-cock & feathered tuft perk on high-certainty deductions.',
    primaryTell: 'nervous_jitter',
    canBluffAtMaster: false,
    hookThresholdBias: 0,
    accentColor: '#3A7D56',
    artPath: './art/mascots/pip.png',
    bustPath: './art/mascots/pip_3d.png',
    normalPath: './art/mascots/pip_normal.png',
    depthPath: './art/mascots/pip_depth.png',
    seatedBodyPath: './art/mascots/full_seated/pip_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/pip_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/pip_seated_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/pip_forearms.webp',
    audioEvent: 'mascot_pip',
    quips: {
      ask: 'By my tally of the last three turns, probability favors this inquiry.',
      draw: 'A statistical detour to the stock—always informative, never wasted.',
      meld: 'Splendid symmetry! Properly archived on the table.',
    },
  },
  {
    id: 'aldous',
    name: 'Aldous',
    title: 'Estate Magistrate',
    badge: 'Cautious',
    tier: 'unlockable',
    unlockRequirement: 'Parlor Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'aquarium_slate',
    species: 'Pond-Estate Toad',
    bio: 'Unrushed and immovable in walnut corduroy and chained brass monocle, Aldous excels at defensive attrition.',
    playStyle: 'Conservative tactician who guards growing pairs and thrives in War, Hearts, and long endgames.',
    tellSignature: 'Dignified throat-swell sigh & brass monocle chain sway after weathering misses.',
    primaryTell: 'glint_pulse',
    canBluffAtMaster: false,
    hookThresholdBias: 0.1,
    accentColor: '#667A3C',
    artPath: './art/mascots/aldous.webp',
    bustPath: './art/mascots/aldous_3d.webp',
    normalPath: './art/mascots/aldous_normal.webp',
    depthPath: './art/mascots/aldous_depth.webp',
    seatedBodyPath: './art/mascots/full_seated/aldous_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/aldous_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/aldous_seated_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/aldous_forearms.webp',
    audioEvent: 'mascot_aldous',
    quips: {
      ask: 'No need to rush a fine parlor evening. Let us inquire calmly.',
      draw: 'Hmmph. To the pond, then—patience rewards the steady hand.',
      meld: 'Orderly, dignified, and complete. Pray record that on the ledger.',
    },
  },
  {
    id: 'bramwell',
    name: 'Bramwell',
    title: 'Senior Club Steward',
    badge: 'Steadfast',
    tier: 'unlockable',
    unlockRequirement: 'Parlor Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'velvet_club',
    species: 'Highland Badger',
    bio: 'Draped in heavy Harris tweed and tartan wool, Bramwell guards his card fan like the crown jewels.',
    playStyle: 'Stoic book-hoarder who finishes held pairs relentlessly without scattering careless asks.',
    tellSignature: 'Stoic chin-tuck & heavy Harris-tweed shoulder settle when poised to close a book.',
    primaryTell: 'tilt_peek',
    canBluffAtMaster: false,
    hookThresholdBias: 0.05,
    accentColor: '#7A5C3E',
    artPath: './art/mascots/bramwell.webp',
    bustPath: './art/mascots/bramwell_3d.webp',
    normalPath: './art/mascots/bramwell_normal.webp',
    depthPath: './art/mascots/bramwell_depth.webp',
    seatedBodyPath: './art/mascots/full_seated/bramwell_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/bramwell_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/bramwell_seated_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/bramwell_forearms.webp',
    audioEvent: 'mascot_bramwell',
    quips: {
      ask: "Straightforward question, fair table—let's see if the deck obliges.",
      draw: 'Fair enough. One draw from the center, and we keep right on.',
      meld: 'Solid work. Cleanly squared up—the proper way to play.',
    },
  },
  {
    id: 'rocco',
    name: 'Rocco',
    title: 'Sleeper-Car Rogue',
    badge: 'Tricky',
    tier: 'unlockable',
    unlockRequirement: 'Parlor Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'pullman_express',
    species: 'Pullman Raccoon',
    bio: 'With a lucky brass penny tucked in his newsboy cap, Rocco brings sleeper-car flair to midnight train tables.',
    playStyle: 'High-variance bluff opportunist who mixes targets and loves dramatic wild-card pivots.',
    tellSignature: 'Newsboy cap tilt & 6mm corner-card thumb slide before a cheeky play.',
    primaryTell: 'decoy_shift',
    canBluffAtMaster: true,
    hookThresholdBias: -0.08,
    accentColor: '#3E7278',
    artPath: './art/mascots/rocco.webp',
    bustPath: './art/mascots/rocco_3d.webp',
    normalPath: './art/mascots/rocco_normal.webp',
    depthPath: './art/mascots/rocco_depth.webp',
    seatedBodyPath: './art/mascots/full_seated/rocco_seated.webp',
    seatedNormalPath: './art/mascots/full_seated/rocco_seated_normal.webp',
    seatedDepthPath: './art/mascots/full_seated/rocco_seated_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/rocco_forearms.webp',
    audioEvent: 'mascot_rocco',
    quips: {
      ask: 'Just stretching my luck across the aisle—care to spare a match?',
      draw: "Oof, sent packing to the deck! Don't worry, I always find something shiny.",
      meld: 'Boom—slick as brass rails! Watch the wrists, folks!',
    },
  },
  {
    id: 'clover',
    name: 'Clover',
    title: 'Cookbook Percher',
    badge: 'Observant',
    tier: 'unlockable',
    unlockRequirement: 'Parlor Club Companion • Unlocked for Full-Table Play',
    homeWorldId: 'kitchen_morning',
    species: 'Patchwork Field Mouse',
    bio: 'Perched on stacked vintage cookbooks in a knitted patchwork shawl, Clover quietly hears every spoken rank.',
    playStyle: 'Gentle early-game listener who unleashes razor-accurate memory chains in the late deck.',
    tellSignature: 'Rose-lit round ears perk forward when a held rank is spoken publicly.',
    primaryTell: 'pair_bounce',
    canBluffAtMaster: false,
    hookThresholdBias: 0.02,
    accentColor: '#B5636E',
    artPath: './art/mascots/clover.webp',
    bustPath: './art/mascots/clover_3d.webp',
    normalPath: './art/mascots/clover_normal.webp',
    depthPath: './art/mascots/clover_depth.webp',
    forearmsPath: './art/mascots/forearms_clean/clover_forearms.webp',
    audioEvent: 'mascot_clover',
    quips: {
      ask: "Excuse me—I was listening carefully earlier, and I'd love to try this rank!",
      draw: "Oh! Off to the pile—maybe there's a cozy little match tucked inside.",
      meld: 'Oh goodness, complete! Let me stack them nice and tidy on the table.',
    },
  },
];

export const DECKS_CATALOG: readonly DeckDef[] = [
  {
    id: 'hoyle_heritage',
    name: 'Vintage Hoyle Heritage',
    subtitle: '310gsm aged cotton-linen stock, 1890s double-headed woodblock courts & oxblood CLASSICS filigree',
    stockHex: '#F3E8D0',
    stockEdgeHex: '#DEC8A4',
    redInkHex: '#A11B17',
    blackInkHex: '#1A1816',
    foilHex: '#D19A2A',
    fourColor: false,
    doubleHeadedCourts: true,
    artPath: './art/decks/hoyle_heritage/back.webp',
    plateDir: './art/decks/hoyle_heritage',
    primaryColor: '#7C1921',
    trimColor: '#D19A2A',
  },
  {
    id: 'tudor_tournament',
    name: '4-Color Club Tournament',
    subtitle: 'Archival pearl cotton with Crimson ♥, Obsidian ♠, Sapphire ♦, Emerald ♣ & Tudor stained-glass courts',
    stockHex: '#F9F6EE',
    stockEdgeHex: '#E6DEC9',
    redInkHex: '#A91620',
    blackInkHex: '#16181D',
    diamondInkHex: '#0F4AA6',
    clubInkHex: '#0A6234',
    foilHex: '#D4A847',
    fourColor: true,
    doubleHeadedCourts: false,
    artPath: './art/decks/four_color_pro.png',
    plateDir: './art/decks/tudor_tournament',
    primaryColor: '#183164',
    trimColor: '#D4A847',
  },
  {
    id: 'reef_menagerie',
    name: 'Abyssal Reef Menagerie',
    subtitle: '320gsm coastal sea-parchment, brass nautical rope borders & 12 bespoke sea-kingdom courts',
    stockHex: '#F4ECDA',
    stockEdgeHex: '#DFCFB0',
    redInkHex: '#A31B16',
    blackInkHex: '#12202E',
    foilHex: '#CFA34A',
    fourColor: false,
    doubleHeadedCourts: false,
    artPath: './art/decks/reef_nautical.png',
    plateDir: './art/decks/reef_menagerie',
    primaryColor: '#165E70',
    trimColor: '#CFA34A',
  },
  {
    id: 'woodland_heraldry',
    name: 'Woodland Aristocrat Heraldry',
    subtitle: '330gsm toasted hearth-vellum rag stock, copper-gilt bookbinder foil & 12 woodland gentry courts',
    stockHex: '#EFE3C8',
    stockEdgeHex: '#D7C29B',
    redInkHex: '#96171E',
    blackInkHex: '#191512',
    foilHex: '#C9963B',
    fourColor: false,
    doubleHeadedCourts: false,
    artPath: './art/decks/woodland_heraldry/back.webp',
    plateDir: './art/decks/woodland_heraldry',
    primaryColor: '#5B1421',
    trimColor: '#C9963B',
  },
  {
    id: 'custom_photo',
    name: 'Custom Heirloom Photo',
    subtitle: 'Press your own personal photograph into gilt-bordered parlor cardstock backs',
    stockHex: '#F5EFE2',
    stockEdgeHex: '#DFD2B8',
    redInkHex: '#A11B17',
    blackInkHex: '#1A1816',
    foilHex: '#D4A847',
    fourColor: false,
    doubleHeadedCourts: true,
    plateDir: './art/decks/hoyle_heritage',
    primaryColor: '#5B4B6E',
    trimColor: '#F7D174',
    isCustomPhoto: true,
  },
];

export function resolveDeckId(id: DeckId): CanonicalDeckId {
  switch (id) {
    case 'classic_crisp':
      return 'hoyle_heritage';
    case 'four_color_pro':
      return 'tudor_tournament';
    case 'reef_nautical':
      return 'reef_menagerie';
    case 'cozy_botanical':
      return 'woodland_heraldry';
    default:
      return id;
  }
}

export const ACHIEVEMENTS_CATALOG: readonly AchievementDef[] = [
  {
    id: 'first_catch',
    title: 'First Catch',
    description: 'Complete your first Go Fish hand at any parlor table.',
    icon: 'fish',
    rewardUnlockId: 'trim_parlor_gilt',
  },
  {
    id: 'trio_maestro',
    title: 'Trio Maestro',
    description: 'Lay down 10 Trios across Club Rules matches.',
    icon: 'cards',
  },
  {
    id: 'fourth_card_thief',
    title: '4th Card Thief',
    description: 'Score your first Cap 4th bonus on an existing Trio.',
    icon: 'crown',
    rewardUnlockId: 'badge_coral_crown',
  },
  {
    id: 'hook_shark',
    title: 'Hook Shark',
    description: 'Win 3 Call the Hook double-stakes wagers.',
    icon: 'anchor',
    rewardUnlockId: 'trim_reef_pearl',
  },
  {
    id: 'clean_sweep',
    title: 'Clean Sweep',
    description: 'Trigger a +15 Clean Out bonus by emptying your hand.',
    icon: 'sparkles',
    rewardUnlockId: 'cloth_velvet_emerald',
  },
  {
    id: 'fished_your_wish',
    title: 'Wish Come True',
    description: 'Draw the exact rank you just asked for straight from the Pond.',
    icon: 'star',
  },
  {
    id: 'master_mind',
    title: 'Master Mind',
    description: 'Finish a hand with 85% or higher Post-Hand Analysis decision accuracy.',
    icon: 'brain',
    rewardUnlockId: 'badge_vesper_monocle',
  },
  {
    id: 'classic_purist',
    title: 'Classic Purist',
    description: 'Win a match playing Classic Traditional 4-card Books.',
    icon: 'book',
  },
  {
    id: 'three_player_champ',
    title: 'Table Commander',
    description: 'Win a 3-Player match against two mascot rivals.',
    icon: 'trophy',
    rewardUnlockId: 'emote_parlor_toast',
  },
  {
    id: 'daily_regular',
    title: 'Daily Regular',
    description: 'Complete a seeded Daily Club Challenge.',
    icon: 'calendar',
  },
  {
    id: 'streak_keeper',
    title: 'Streak Keeper',
    description: 'Maintain a 3-day Daily Club Challenge streak.',
    icon: 'flame',
    rewardUnlockId: 'cloth_sunlit_brass',
  },
  {
    id: 'high_roller',
    title: 'Parlor Legend',
    description: 'Score 200+ points in a single Go Fish hand.',
    icon: 'gem',
  },
  {
    id: 'war_commander',
    title: 'Duel Commander',
    description: 'Win a Classic War duel across the leather battle mat.',
    icon: 'swords',
  },
  {
    id: 'crazy_eight_spinner',
    title: 'Compass Spinner',
    description: 'Win a Crazy Eights match at any parlor table.',
    icon: 'compass',
  },
  {
    id: 'old_maid_escape',
    title: 'Queen Dodger',
    description: 'Win an Old Maid match without holding the lone Queen of Spades.',
    icon: 'locket',
  },
  {
    id: 'gin_architect',
    title: 'Meld Architect',
    description: 'Win a Gin Rummy match by knocking, Gin, or Undercut.',
    icon: 'clip',
    rewardUnlockId: 'trim_emerald_club',
  },
  {
    id: 'hearts_strategist',
    title: 'Moon Watcher',
    description: 'Win a 4-seat Hearts parlor match with the lowest penalty tally.',
    icon: 'heart',
  },
];

export const COLLECTOR_UNLOCKS_CATALOG: readonly CollectorUnlockDef[] = [
  {
    id: 'trim_emerald_club',
    kind: 'deck_trim',
    name: 'Velvet Club Emerald Trim',
    description: 'British racing-emerald & gilt border awarded to Gin Rummy champions.',
    requirementText: 'Unlock: Win a Gin Rummy match',
  },
  {
    id: 'trim_parlor_gilt',
    kind: 'deck_trim',
    name: 'Burnished Gilt Trim',
    description: 'Warm parlor-brass filigree edge along every card in your hand.',
    requirementText: 'Unlock: Complete your first Go Fish hand',
  },
  {
    id: 'trim_reef_pearl',
    kind: 'deck_trim',
    name: 'Nautical Pearl Foil',
    description: 'Iridescent seafoam-pearl card border inspired by the Aquarium Slate table.',
    requirementText: 'Unlock: Win 3 Call the Hook wagers',
  },
  {
    id: 'badge_coral_crown',
    kind: 'mascot_badge',
    name: 'Coral Crown Medallion',
    description: 'Collector crest badge recorded on your parlor ledger.',
    requirementText: 'Unlock: Score a Cap 4th steal',
  },
  {
    id: 'badge_vesper_monocle',
    kind: 'mascot_badge',
    name: "Vesper's Gilt Monocle",
    description: 'Sharp-eyed tactician crest awarded for Master Mind accuracy.',
    requirementText: 'Unlock: Achieve >= 85% Decision Accuracy',
  },
  {
    id: 'cloth_velvet_emerald',
    kind: 'table_cloth_preset',
    name: 'Botanical Velvet Weave',
    description: 'Deep conservatory emerald weave preset for table accents.',
    requirementText: 'Unlock: Trigger a Clean Out bonus',
  },
  {
    id: 'cloth_sunlit_brass',
    kind: 'table_cloth_preset',
    name: 'Sunlit Brass Brocade',
    description: 'Burnished brass parlor brocade trim celebrating dedicated daily play.',
    requirementText: 'Unlock: Reach a 3-day Daily Challenge streak',
  },
  {
    id: 'emote_parlor_toast',
    kind: 'emote_pack',
    name: 'Parlor Victory Flourish',
    description: 'Celebratory table chime and wax-seal shimmer for 3P champions.',
    requirementText: 'Unlock: Win a 3-Player match',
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
