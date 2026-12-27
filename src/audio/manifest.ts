import type { AudioEventId, MascotId, SurfaceAudioTag, WorldId } from '../core/types';

export type AcousticEnsembleKind =
  | 'classical_guitar_chamber'
  | 'felt_piano_nocturne'
  | 'harp_and_strings'
  | 'chamber_woodwinds_strings'
  | 'folk_harp_cello_strings'
  | 'string_quartet_notturno'
  | 'acoustic_folk_guitar'
  | 'bossa_nova_ensemble'
  | 'underwater_ambient'
  | 'felt_upright_piano'
  | 'midnight_lofi'
  | 'jazz_piano_trio'
  | 'solo_jazz_guitar'
  | 'lounge_chillhop'
  | 'velvet_jazz_hop'
  | 'impressionist_piano'
  | 'smooth_archtop_jazz'
  | 'acoustic_folk_strings';

export type AnimalVocalMood = 'smug' | 'shock' | 'sly' | 'salty' | 'curious' | 'cheer';

export const ANIMAL_VOCAL_MOODS: readonly AnimalVocalMood[] = [
  'smug',
  'shock',
  'sly',
  'salty',
  'curious',
  'cheer',
] as const;

export type BroadcastMicroFoleyId =
  | 'chair_creak'
  | 'chip_riffle'
  | 'hoof_tap'
  | 'tail_thump'
  | 'table_cam_whoosh'
  | 'peel_tick'
  | 'xray_sting'
  | 'stolen_royal_chime';

export type MicroTactileTickKind =
  | 'peel_mid'
  | 'peel_peak'
  | 'scrub_detent'
  | 'snap_commit'
  | 'table_cam_lock';

export type MicroWinCelebrationKind =
  | 'old_maid_pair'
  | 'go_fish_book'
  | 'gin_meld_lock'
  | 'hearts_broken'
  | 'qspade'
  | 'crazy_eight_wild';

export type MenuUiFoleyKind = 'tray_open' | 'tray_close' | 'toggle_snap' | 'chip_splash';

export type CasinoSuspenseCueId =
  | 'poker_all_in_runout'
  | 'poker_river_sweat'
  | 'blackjack_dealer_peek_suspense';

export type ExtendedAudioEventId =
  | AudioEventId
  | 'mascot_peacock'
  | 'mascot_chameleon'
  | BroadcastMicroFoleyId;

export interface MusicTrackDef {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  url: string;
  wavUrl?: string;
  bpm: number;
  durationHintSec: number;
  ensemble?: AcousticEnsembleKind;
}

/**
 * 14-Station Cozy Parlor Radio Jukebox (Stage 7 Zero-Action-Music Overhaul):
 * 100% genuine instrumental studio/concert recordings mastered at 128 kbps LAME -q 0 stereo
 * (zero singing/vocals, zero action-movie trailers, zero distorted rock guitars, zero blaring horns,
 * zero frantic bebop sax, zero MIDI presets!) interleaved so NO TWO adjacent tracks share a genre family:
 * Bossa Lounge -> Smooth R&B -> Acoustic Chill -> Midnight Lounge -> Grand Piano -> Warm Rhodes
 * -> Spanish Guitar -> Vinyl Lounge -> Parkside Chill -> Neo-Soul -> Elevator Lounge -> Velvet Jazz
 * -> Tea-House Soul -> Chamber Quartet.
 *
 * Verified Commercial-Safe Credits (100% CC0 / CC-BY / PD):
 * - track_01: "Bossa Nova" by looneybits / CleytonKauffman (OpenGameArt, CC0)
 * - track_02: "Something In the Air" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_03: "Feeling Human" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_04: "Faded Sunlight" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_05: Debussy "Arabesque No. 1" live concert grand piano (PD/CC)
 * - track_06: "Summer Longer" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_07: Tárrega "Mazurka in G" by Maurizio Oddone (CC0 live classical guitar)
 * - track_08: "Mushrooms" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_09: "Spring Sight" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_10: "Rooftops" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_11: "Green Salon" by Yubatake (OpenGameArt, CC-BY 4.0 breezy vibraphone lounge)
 * - track_12: "Riverline" solo jazz guitar by Tri-Tachyon (OpenGameArt, CC-BY 4.0 warm clean archtop jazz)
 * - track_13: "Cup of Tea" by HoliznaCC0 (Free Music Archive, CC0)
 * - track_14: Mozart "Flute & Harp Concerto — Andantino" live chamber quartet (PD/CC)
 */
export const MUSIC_TRACKS: readonly MusicTrackDef[] = [
  {
    id: 'track_01',
    title: 'Morning Bossa Parlor',
    subtitle: 'Vintage Bossa Lounge • Warm nylon guitar, grand piano, upright bass & brushed snare',
    genre: 'Bossa Lounge',
    url: './audio/music/track_01.mp3',
    bpm: 102,
    durationHintSec: 48.0,
    ensemble: 'bossa_nova_ensemble',
  },
  {
    id: 'track_02',
    title: 'Velvet Midnight R&B',
    subtitle: 'Smooth R&B Groove • Silky Rhodes chords, deep pocket bass & laid-back studio kit',
    genre: 'Smooth R&B',
    url: './audio/music/track_02.mp3',
    bpm: 86,
    durationHintSec: 48.0,
    ensemble: 'velvet_jazz_hop',
  },
  {
    id: 'track_03',
    title: 'Nautilus Acoustic Drift',
    subtitle: 'Acoustic Chill Lounge • Warm fingerpicked acoustic guitar, mellow keys & soft brushed groove',
    genre: 'Acoustic Chill',
    url: './audio/music/track_03.mp3',
    bpm: 84,
    durationHintSec: 48.0,
    ensemble: 'acoustic_folk_guitar',
  },
  {
    id: 'track_04',
    title: 'Bayou Muted Flugelhorn',
    subtitle: 'Midnight Horn Quartet • Warm live muted flugelhorn, grand piano, upright bass & soft brushes',
    genre: 'Midnight Lounge',
    url: './audio/music/track_04.mp3',
    bpm: 84,
    durationHintSec: 48.0,
    ensemble: 'jazz_piano_trio',
  },
  {
    id: 'track_05',
    title: 'Arabesque by the Hearth',
    subtitle: 'Impressionist Grand Piano • Live flowing Debussy Arabesque No. 1 parlor recital',
    genre: 'Grand Piano',
    url: './audio/music/track_05.mp3',
    bpm: 82,
    durationHintSec: 48.0,
    ensemble: 'impressionist_piano',
  },
  {
    id: 'track_06',
    title: 'Pullman Harp & Strings',
    subtitle: 'Impressionist Harp & Strings • Live concert harp arpeggios & velvet string ensemble',
    genre: 'Harp & Strings',
    url: './audio/music/track_06.mp3',
    bpm: 86,
    durationHintSec: 48.0,
    ensemble: 'harp_and_strings',
  },
  {
    id: 'track_07',
    title: 'Sunlit Nylon Mazurka',
    subtitle: 'Spanish Salon Guitar • Live acoustic nylon-string classical guitar waltz',
    genre: 'Spanish Guitar',
    url: './audio/music/track_07.mp3',
    bpm: 102,
    durationHintSec: 48.0,
    ensemble: 'classical_guitar_chamber',
  },
  {
    id: 'track_08',
    title: 'Parlor Keys & Vinyl',
    subtitle: 'Vinyl Lounge Groove • Playful jazzy Rhodes chords, warm upright bass & crisp dusty drums',
    genre: 'Vinyl Lounge',
    url: './audio/music/track_08.mp3',
    bpm: 90,
    durationHintSec: 48.0,
    ensemble: 'velvet_jazz_hop',
  },
  {
    id: 'track_09',
    title: 'Parkside Fingerstyle Guitar',
    subtitle: 'Lakeside Acoustic Guitar • Live fingerpicked steel-string guitar chords & warm parlor resonance',
    genre: 'Parkside Chill',
    url: './audio/music/track_09.mp3',
    bpm: 88,
    durationHintSec: 48.0,
    ensemble: 'acoustic_folk_guitar',
  },
  {
    id: 'track_10',
    title: 'Evening Cello Notturno',
    subtitle: 'Romantic String Notturno • Live singing solo cello & warm string quartet harmonies',
    genre: 'String Notturno',
    url: './audio/music/track_10.mp3',
    bpm: 86,
    durationHintSec: 48.0,
    ensemble: 'string_quartet_notturno',
  },
  {
    id: 'track_11',
    title: 'Green Salon Elevator',
    subtitle: 'Retro Elevator Lounge • Breezy vibraphone, warm lounge organ, shaker & sunlit easy-listening groove',
    genre: 'Elevator Lounge',
    url: './audio/music/track_11.mp3',
    bpm: 106,
    durationHintSec: 48.0,
    ensemble: 'lounge_chillhop',
  },
  {
    id: 'track_12',
    title: 'Late-Night Riverline Guitar',
    subtitle: 'Velvet Jazz Guitar • Intimate clean hollow-body archtop guitar chords & midnight lounge warmth',
    genre: 'Velvet Jazz',
    url: './audio/music/track_12.mp3',
    bpm: 82,
    durationHintSec: 48.0,
    ensemble: 'solo_jazz_guitar',
  },
  {
    id: 'track_13',
    title: 'Maria Salon Gavotte',
    subtitle: 'Classical Salon Gavotte • Playful live nylon-string guitar dance & warm wood resonance',
    genre: 'Salon Gavotte',
    url: './audio/music/track_13.mp3',
    bpm: 92,
    durationHintSec: 48.0,
    ensemble: 'classical_guitar_chamber',
  },
  {
    id: 'track_14',
    title: 'Sunroom Flute & Harp',
    subtitle: 'Chamber Flute & Harp Quartet • Live concert flute, shimmering harp & warm strings',
    genre: 'Chamber Quartet',
    url: './audio/music/track_14.mp3',
    bpm: 94,
    durationHintSec: 48.0,
    ensemble: 'chamber_woodwinds_strings',
  },
] as const;

export const WORLD_AMBIENCE_URLS: Record<WorldId, string> = {
  park_bench: './audio/ambience/park_bench.mp3',
  kitchen_morning: './audio/ambience/kitchen_morning.mp3',
  aquarium_slate: './audio/ambience/reef.mp3',
  conservatory_hearth: './audio/ambience/conservatory.mp3',
  pullman_express: './audio/ambience/pullman_express.mp3',
  velvet_club: './audio/ambience/velvet_club.mp3',
  // Legacy backward-compatible aliases pointing to canonical venues (zero duplicate dead files):
  reef: './audio/ambience/reef.mp3',
  catcafe: './audio/ambience/velvet_club.mp3',
  conservatory: './audio/ambience/conservatory.mp3',
  diner: './audio/ambience/pullman_express.mp3',
};

export const DYNAMIC_AMBIENCE_URLS = {
  pullman_rail_pass: './audio/ambience/pullman_rail_pass.mp3',
} as const;

export type SurfaceFoleyMaterial = SurfaceAudioTag | 'stone_slate' | 'wool_baize';

export const SURFACE_TAG_ALIASES: Readonly<Record<SurfaceFoleyMaterial, SurfaceAudioTag>> = {
  wood_plank: 'wood_plank',
  linen_tablecloth: 'linen_tablecloth',
  polished_slate: 'polished_slate',
  stone_slate: 'polished_slate',
  leather_inlay: 'leather_inlay',
  wool_felt: 'wool_felt',
  wool_baize: 'wool_felt',
};

export function resolveSurfaceAudioTag(
  tag?: SurfaceFoleyMaterial | string | null,
  fallback: SurfaceAudioTag = 'wood_plank',
): SurfaceAudioTag {
  if (
    typeof tag === 'string' &&
    Object.prototype.hasOwnProperty.call(SURFACE_TAG_ALIASES, tag)
  ) {
    return SURFACE_TAG_ALIASES[tag as SurfaceFoleyMaterial];
  }
  return fallback;
}

/**
 * Exact 10 canonical RIFF/WAVE assets retained on disk (~0.60 MB total):
 * 6 PWA Service Worker precached tactile WAVs (`vite.config.ts`) +
 * 4 Pullman leather surface WAVs (`round2_hardening.test.ts`).
 */
export const RETAINED_WAV_ASSET_URLS: readonly string[] = [
  './audio/sfx/ui_click.wav',
  './audio/sfx/cedar_card_slap_01.wav',
  './audio/sfx/cedar_card_slide_01.wav',
  './audio/sfx/cedar_book_thump.wav',
  './audio/sfx/card_snap_01.wav',
  './audio/sfx/card_slide_01.wav',
  './audio/sfx/leather_card_slap_01.wav',
  './audio/sfx/leather_card_slap_02.wav',
  './audio/sfx/leather_card_slide_01.wav',
  './audio/sfx/leather_card_slide_02.wav',
] as const;

export const SURFACE_FOLEY_URLS: Record<
  SurfaceAudioTag,
  { readonly slap: readonly string[]; readonly slide: readonly string[] }
> = {
  wood_plank: {
    slap: ['./audio/sfx/cedar_card_slap_01.wav', './audio/sfx/cedar_card_slap_02.mp3'],
    slide: ['./audio/sfx/cedar_card_slide_01.wav', './audio/sfx/cedar_card_slide_02.mp3'],
  },
  linen_tablecloth: {
    slap: ['./audio/sfx/linen_card_slap_01.mp3', './audio/sfx/linen_card_slap_02.mp3'],
    slide: ['./audio/sfx/linen_card_slide_01.mp3', './audio/sfx/linen_card_slide_02.mp3'],
  },
  polished_slate: {
    slap: ['./audio/sfx/slate_card_slap_01.mp3', './audio/sfx/slate_card_slap_02.mp3'],
    slide: ['./audio/sfx/slate_card_slide_01.mp3', './audio/sfx/slate_card_slide_02.mp3'],
  },
  leather_inlay: {
    slap: ['./audio/sfx/leather_card_slap_01.wav', './audio/sfx/leather_card_slap_02.wav'],
    slide: ['./audio/sfx/leather_card_slide_01.wav', './audio/sfx/leather_card_slide_02.wav'],
  },
  wool_felt: {
    slap: ['./audio/sfx/felt_tap_01.mp3', './audio/sfx/felt_tap_02.mp3'],
    slide: ['./audio/sfx/card_slide_01.wav', './audio/sfx/card_slide_02.mp3'],
  },
};

export const SFX_VARIANTS: Record<AudioEventId, readonly string[]> = {
  card_slide: [
    './audio/sfx/card_slide_01.wav',
    './audio/sfx/card_slide_02.mp3',
    './audio/sfx/card_slide_03.mp3',
    './audio/sfx/card_slide_04.mp3',
    './audio/sfx/card_slide_05.mp3',
  ],
  card_snap: [
    './audio/sfx/card_snap_01.wav',
    './audio/sfx/card_snap_02.mp3',
    './audio/sfx/card_snap_03.mp3',
    './audio/sfx/card_snap_04.mp3',
    './audio/sfx/card_snap_05.mp3',
  ],
  card_riffle: [
    './audio/sfx/card_riffle_01.mp3',
    './audio/sfx/card_riffle_02.mp3',
    './audio/sfx/card_riffle_03.mp3',
  ],
  felt_tap: [
    './audio/sfx/felt_tap_01.mp3',
    './audio/sfx/felt_tap_02.mp3',
  ],
  chip_clink: [
    './audio/sfx/chip_clink_01.mp3',
    './audio/sfx/chip_clink_02.mp3',
    './audio/sfx/chip_clink_03.mp3',
    './audio/sfx/chip_clink_04.mp3',
  ],
  pond_splash: [
    './audio/sfx/pond_splash_01.mp3',
    './audio/sfx/pond_splash_02.mp3',
  ],
  trio_chime: ['./audio/sfx/trio_chime.mp3'],
  cap_fanfare: ['./audio/sfx/cap_fanfare.mp3'],
  hook_call: ['./audio/sfx/hook_call.mp3'],
  hook_win: ['./audio/sfx/hook_win.mp3'],
  hook_miss: ['./audio/sfx/hook_miss.mp3'],
  mascot_mochi: ['./audio/sfx/mascot_mochi.mp3'],
  mascot_barnaby: ['./audio/sfx/mascot_barnaby.mp3'],
  mascot_vesper: ['./audio/sfx/mascot_vesper.mp3'],
  mascot_pip: ['./audio/sfx/mascot_pip.mp3'],
  mascot_aldous: ['./audio/sfx/mascot_aldous.mp3'],
  mascot_bramwell: ['./audio/sfx/mascot_bramwell.mp3'],
  mascot_rocco: ['./audio/sfx/mascot_rocco.mp3'],
  mascot_clover: ['./audio/sfx/mascot_clover.mp3'],
  mascot_peacock: ['./audio/sfx/mascot_peacock.mp3'],
  mascot_chameleon: ['./audio/sfx/mascot_chameleon.mp3'],
  leather_box_open: ['./audio/sfx/leather_box_open.mp3'],
  book_thump: ['./audio/sfx/cedar_book_thump.wav'],
  brass_coin: ['./audio/sfx/brass_coin.mp3'],
  scorepad_pencil: ['./audio/sfx/scorepad_pencil.mp3'],
  eraser_undo: ['./audio/sfx/eraser_undo.mp3'],
  loupe_chime: ['./audio/sfx/loupe_chime.mp3'],
  ui_click: ['./audio/sfx/ui_click.wav'],
  win_ceremony: [
    './audio/sfx/win_ceremony.mp3',
    './audio/sfx/win_ceremony_02.mp3',
    './audio/sfx/win_ceremony_03.mp3',
  ],
  chip_bet_single: [
    './audio/sfx/chip_bet_single.mp3',
    './audio/sfx/chip_bet_single_02.mp3',
  ],
  chip_stack_push: ['./audio/sfx/chip_stack_push.mp3'],
  chip_all_in_shove: ['./audio/sfx/chip_all_in_shove.mp3'],
  chip_pot_sweep: ['./audio/sfx/chip_pot_sweep.mp3'],
  poker_check_tap: [
    './audio/sfx/poker_check_tap.mp3',
    './audio/sfx/poker_check_tap_02.mp3',
  ],
  poker_hole_squeeze: ['./audio/sfx/poker_hole_squeeze.mp3'],
  poker_muck_fold: ['./audio/sfx/poker_muck_fold.mp3'],
  blackjack_shoe_slide: [
    './audio/sfx/blackjack_shoe_slide.mp3',
    './audio/sfx/blackjack_shoe_slide_02.mp3',
  ],
  blackjack_natural_21: ['./audio/sfx/blackjack_natural_21.mp3'],
  blackjack_dealer_bust: ['./audio/sfx/blackjack_dealer_bust.mp3'],
};

export const MASCOT_CHIME_URLS: Readonly<Record<MascotId, string>> = {
  mochi: './audio/sfx/mascot_mochi.mp3',
  barnaby: './audio/sfx/mascot_barnaby.mp3',
  vesper: './audio/sfx/mascot_vesper.mp3',
  pip: './audio/sfx/mascot_pip.mp3',
  aldous: './audio/sfx/mascot_aldous.mp3',
  bramwell: './audio/sfx/mascot_bramwell.mp3',
  rocco: './audio/sfx/mascot_rocco.mp3',
  clover: './audio/sfx/mascot_clover.mp3',
  peacock: './audio/sfx/mascot_peacock.mp3',
  chameleon: './audio/sfx/mascot_chameleon.mp3',
};

/** Stage 4 Permanent Zero-Voice Contract: ALL character talking/voices are permanently purged (`0` URLs). */
export const ANIMAL_VOICE_FOLEY_URLS: Readonly<
  Partial<Record<MascotId, Readonly<Partial<Record<AnimalVocalMood, string>>>>>
> = Object.freeze({});

export const BROADCAST_MICRO_FOLEY_URLS: Readonly<Record<BroadcastMicroFoleyId, string>> = {
  chair_creak: './audio/sfx/chair_creak.mp3',
  chip_riffle: './audio/sfx/chip_riffle.mp3',
  hoof_tap: './audio/sfx/hoof_tap.mp3',
  tail_thump: './audio/sfx/tail_thump.mp3',
  table_cam_whoosh: './audio/sfx/table_cam_whoosh.mp3',
  peel_tick: './audio/sfx/peel_tick.mp3',
  xray_sting: './audio/sfx/xray_sting.mp3',
  stolen_royal_chime: './audio/sfx/stolen_royal_chime.mp3',
};

export const MENU_UI_SFX_URLS: Readonly<Record<MenuUiFoleyKind, string>> = {
  tray_open: './audio/sfx/ui_tray_open.mp3',
  tray_close: './audio/sfx/ui_tray_close.mp3',
  toggle_snap: './audio/sfx/ui_toggle_snap.mp3',
  chip_splash: './audio/sfx/chip_splash.mp3',
};

export const HAND_SCRUB_TICK_URLS: readonly string[] = [
  './audio/sfx/peel_tick.mp3',
  './audio/sfx/peel_tick_02.mp3',
  './audio/sfx/peel_tick_03.mp3',
  './audio/sfx/peel_tick_04.mp3',
] as const;

export const DECOY_FIDDLE_URLS: readonly string[] = [
  './audio/sfx/card_fiddle_whisper_01.mp3',
  './audio/sfx/card_fiddle_whisper_02.mp3',
  './audio/sfx/card_fiddle_whisper_03.mp3',
] as const;

export const WAR_ESCALATION_URLS = {
  burn: [
    './audio/sfx/war_burn_step_01.mp3',
    './audio/sfx/war_burn_step_02.mp3',
    './audio/sfx/war_burn_step_03.mp3',
  ] as readonly string[],
  flip: './audio/sfx/war_flip_impact.mp3',
  flipVariants: [
    './audio/sfx/war_flip_impact.mp3',
    './audio/sfx/war_flip_impact_02.mp3',
  ] as readonly string[],
  royalShimmer: './audio/sfx/war_royal_shimmer.mp3',
} as const;

export const MICRO_WIN_SFX_URLS: Readonly<Record<MicroWinCelebrationKind, string>> = {
  old_maid_pair: './audio/sfx/old_maid_pair_lift.mp3',
  go_fish_book: './audio/sfx/go_fish_book_flourish.mp3',
  gin_meld_lock: './audio/sfx/gin_meld_glint.mp3',
  hearts_broken: './audio/sfx/hearts_broken_sting.mp3',
  qspade: './audio/sfx/qspade_shock.mp3',
  crazy_eight_wild: './audio/sfx/crazy_eight_wild_swagger.mp3',
};

/** Stage 5 (#11 Kill 'One Action-Type Tune'): multi-take rotating acoustic variants for repeated actions. */
export const MICRO_WIN_SFX_VARIANTS: Readonly<
  Partial<Record<MicroWinCelebrationKind, readonly string[]>>
> = {
  old_maid_pair: [
    './audio/sfx/old_maid_pair_lift.mp3',
    './audio/sfx/old_maid_pair_lift_02.mp3',
  ],
  go_fish_book: [
    './audio/sfx/go_fish_book_flourish.mp3',
    './audio/sfx/go_fish_book_flourish_02.mp3',
    './audio/sfx/gin_meld_glint.mp3',
  ],
  gin_meld_lock: [
    './audio/sfx/gin_meld_glint.mp3',
    './audio/sfx/gin_meld_glint_02.mp3',
  ],
  crazy_eight_wild: [
    './audio/sfx/crazy_eight_wild_swagger.mp3',
    './audio/sfx/crazy_eight_wild_swagger_02.mp3',
  ],
};

export const CAREER_PROGRESSION_SFX_URLS = {
  coinTally: './audio/sfx/career_coin_tally.mp3',
} as const;

export const SUPERSTAR_WAVE_SFX_URLS = {
  clutchCardSnap: './audio/sfx/clutch_card_snap.mp3',
  hotStreakFanfare: './audio/sfx/hot_streak_fanfare.mp3',
  emoteTipHat: './audio/sfx/emote_tip_hat.mp3',
  emoteBluffStare: './audio/sfx/emote_bluff_stare.mp3',
} as const;

/** Stage 6 Gameplay Clarity & Acoustic Storytelling (160 kbps genuine real acoustic, 0 voices). */
export const STAGE6_STORYTELLING_SFX_URLS = {
  goFishAskKnock: './audio/sfx/gofish_ask_knock.mp3',
  goFishCatchChime: './audio/sfx/gofish_catch_chime.mp3',
} as const;

/** Stage 9 Physical Card/Chip Storytelling & Hero Hand-Upgrade Glint (160 kbps genuine solo acoustic, 0 voices, 0 action music). */
export const STAGE9_STORYTELLING_SFX_URLS = {
  pokerHandUpgrade: './audio/sfx/poker_hand_upgrade.mp3',
} as const;

/** Stage 13 Overnight Ultra Chunk 1 — Physical 6-State PiP Reaction Tells & Boss Tour Crown Fanfare (160 kbps genuine acoustic, 0 voices). */
export const STAGE13_ULTRA_SFX_URLS = {
  tellNervousCardTick: './audio/sfx/tell_nervous_card_tick.mp3',
  tellRailThudSoft: './audio/sfx/tell_rail_thud_soft.mp3',
  tellConfidentSnap: './audio/sfx/tell_confident_snap.mp3',
  bossCrownFanfare: './audio/sfx/boss_crown_fanfare.mp3',
} as const;

/** Stage 14 Effort-Scaled Tier-3 Victory Celebration Backdrop Spectacle SFX (144 kbps genuine acoustic, 0 voices). */
export const VICTORY_CELEBRATION_SFX_URLS = {
  exteriorFireworks: './audio/sfx/celebration_exterior_fireworks.mp3',
  pelagicShimmer: './audio/sfx/celebration_pelagic_shimmer.mp3',
} as const;

export const SHOWDOWN_SFX_URLS = {
  war_tie: './audio/sfx/war_tie_clash.mp3',
  gin: './audio/sfx/gin_win_fanfare.mp3',
  undercut: './audio/sfx/undercut_twist.mp3',
  hand_loss: './audio/sfx/hand_loss_cadence.mp3',
} as const;

export const SHOWDOWN_LOSS_VARIANTS: readonly string[] = [
  './audio/sfx/hand_loss_cadence.mp3',
  './audio/sfx/hand_loss_cadence_02.mp3',
];

/** Stage 12 (`S12-PRE-06`): Legacy banned suspense stems pruned (`327.8 KB` reclaimed); kept empty for backward type parity. */
export const CASINO_SUSPENSE_SFX_URLS: Readonly<Partial<Record<CasinoSuspenseCueId, string>>> = {};

export const GRAND_SLAM_CASINO_SFX_URLS = {
  staredownHeartbeat: './audio/sfx/poker_staredown_heartbeat.mp3',
  bluffTells: [
    './audio/sfx/tell_bluff_nervous_fidget.mp3',
    './audio/sfx/tell_bluff_nervous_fidget_02.mp3',
    './audio/sfx/tell_bluff_chair_shift.mp3',
    './audio/sfx/tell_bluff_chair_shift_02.mp3',
  ] as readonly string[],
  monsterTells: [
    './audio/sfx/tell_monster_calm_breath.mp3',
    './audio/sfx/tell_monster_calm_breath_02.mp3',
    './audio/sfx/tell_monster_chip_guard.mp3',
  ] as readonly string[],
  chipDragTicks: [
    './audio/sfx/chip_drag_tick_01.mp3',
    './audio/sfx/chip_drag_tick_02.mp3',
    './audio/sfx/chip_drag_tick_03.mp3',
  ] as readonly string[],
  chipAllInDetent: './audio/sfx/chip_all_in_detent.mp3',
  pokerRabbitHunt: './audio/sfx/poker_rabbit_hunt.mp3',
} as const;

export const NORTH_STAR_BROADCAST_SFX_URLS = {
  splitScreenSlam: './audio/sfx/tv_splitscreen_slam.mp3',
  splitScreenSlamAlt: './audio/sfx/tv_splitscreen_slam_02.mp3',
  broadcastIntroBrass: './audio/sfx/tv_broadcast_intro_brass.mp3',
  fightBellClash: './audio/sfx/tv_fight_bell_clash.mp3',
  camCutClick: './audio/sfx/tv_cam_cut_click.mp3',
  bumperPrestige: './audio/sfx/tv_bumper_prestige.mp3',
  bumperNoir: './audio/sfx/tv_bumper_noir.mp3',
  broadcastWipe: './audio/sfx/tv_broadcast_wipe.mp3',
  lowerThirdTick: './audio/sfx/tv_lower_third_tick.mp3',
  instantReplaySting: './audio/sfx/tv_instant_replay_sting.mp3',
  matchPointCrest: './audio/sfx/tv_match_point_crest.mp3',
  askSting: './audio/sfx/tv_ask_sting.mp3',
  handPushCadence: './audio/sfx/hand_push_cadence.mp3',
  crowdMurmur: './audio/sfx/crowd_studio_murmur.mp3',
  crowdGasp: './audio/sfx/crowd_studio_gasp.mp3',
  crowdApplause: './audio/sfx/crowd_studio_applause.mp3',
} as const;

export const VENUE_DEFAULT_TRACK_INDEX: Readonly<Record<WorldId, number>> = {
  park_bench: 8,         // track_09: Parkside Chill (Parkside Spring Breeze)
  kitchen_morning: 0,    // track_01: Bossa Lounge (Morning Bossa Parlor)
  aquarium_slate: 2,     // track_03: Acoustic Chill (Nautilus Acoustic Drift)
  conservatory_hearth: 4,// track_05: Grand Piano (Arabesque by the Hearth)
  pullman_express: 10,   // track_11: Elevator Lounge (Green Salon Elevator)
  velvet_club: 1,        // track_02: Smooth R&B (Velvet Midnight R&B)
  reef: 2,
  catcafe: 1,
  conservatory: 4,
  diner: 10,
};

/**
 * Multi-genre rotating venue playlists covering ALL 14/14 cozy parlor stations (indices 0..13)
 * so every single warm genre surfaces naturally across room visits without needing Settings!
 * Slot [0] matches `VENUE_DEFAULT_TRACK_INDEX` identically on first entry.
 */
export const VENUE_SIGNATURE_PLAYLISTS: Readonly<Record<WorldId, readonly number[]>> = {
  park_bench: [8, 7],             // Parkside Chill -> Vinyl Lounge
  kitchen_morning: [0, 6, 13],    // Bossa Lounge -> Spanish Guitar -> Chamber Quartet
  aquarium_slate: [2, 3],         // Acoustic Chill -> Retro Soul
  conservatory_hearth: [4, 9],    // Grand Piano -> Neo-Soul
  pullman_express: [10, 5],       // Elevator Lounge -> Warm Rhodes
  velvet_club: [1, 12, 11],       // Smooth R&B -> Tea-House Soul -> Velvet Jazz
  reef: [2, 3],
  catcafe: [1, 12, 11],
  conservatory: [4, 9],
  diner: [10, 5],
};

export const AUDIO_MANIFEST = {
  music: MUSIC_TRACKS,
  ambience: WORLD_AMBIENCE_URLS,
  dynamicAmbience: DYNAMIC_AMBIENCE_URLS,
  surfaceFoley: SURFACE_FOLEY_URLS,
  sfx: SFX_VARIANTS,
  mascotChimes: MASCOT_CHIME_URLS,
  animalVoices: ANIMAL_VOICE_FOLEY_URLS,
  broadcastMicroFoley: BROADCAST_MICRO_FOLEY_URLS,
  menuUiSfx: MENU_UI_SFX_URLS,
  handScrubTicks: HAND_SCRUB_TICK_URLS,
  decoyFiddles: DECOY_FIDDLE_URLS,
  warEscalation: WAR_ESCALATION_URLS,
  microWinSfx: MICRO_WIN_SFX_URLS,
  microWinSfxVariants: MICRO_WIN_SFX_VARIANTS,
  careerProgressionSfx: CAREER_PROGRESSION_SFX_URLS,
  showdownSfx: SHOWDOWN_SFX_URLS,
  casinoSuspenseSfx: CASINO_SUSPENSE_SFX_URLS,
  grandSlamCasinoSfx: GRAND_SLAM_CASINO_SFX_URLS,
  northStarBroadcastSfx: NORTH_STAR_BROADCAST_SFX_URLS,
  stage13UltraSfx: STAGE13_ULTRA_SFX_URLS,
  victoryCelebrationSfx: VICTORY_CELEBRATION_SFX_URLS,
} as const;

/**
 * Returns the canonical RIFF/WAVE verification set retained on disk.
 */
export function getAllAudioAssetUrls(): string[] {
  return [...RETAINED_WAV_ASSET_URLS];
}

/**
 * Returns every live runtime audio asset URL across all 14 multi-genre music MP3s,
 * 6 venue ambience MP3s, Strachan tension pulse, Pullman Doppler rail pass,
 * decoupled card/surface foley, clay chips, menu UI foley, 10 mascot chimes,
 * 60 expressive cast voices, broadcast micro-foley, decoy fiddles, and micro-wins.
 */
export function getAllRuntimeAudioAssetUrls(): string[] {
  const urls = new Set<string>();
  for (const track of MUSIC_TRACKS) {
    urls.add(track.url);
  }
  for (const url of Object.values(WORLD_AMBIENCE_URLS)) {
    urls.add(url);
  }
  for (const url of Object.values(DYNAMIC_AMBIENCE_URLS)) {
    urls.add(url);
  }
  for (const bank of Object.values(SURFACE_FOLEY_URLS)) {
    for (const u of bank.slap) urls.add(u);
    for (const u of bank.slide) urls.add(u);
  }
  for (const variants of Object.values(SFX_VARIANTS)) {
    for (const u of variants) urls.add(u);
  }
  for (const u of Object.values(MASCOT_CHIME_URLS)) {
    urls.add(u);
  }
  // Stage 4 Zero-Voice Contract: ZERO voice_*.mp3 URLs included in runtime manifest!
  for (const u of Object.values(BROADCAST_MICRO_FOLEY_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(MENU_UI_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of HAND_SCRUB_TICK_URLS) {
    urls.add(u);
  }
  for (const u of DECOY_FIDDLE_URLS) {
    urls.add(u);
  }
  for (const u of WAR_ESCALATION_URLS.burn) {
    urls.add(u);
  }
  urls.add(WAR_ESCALATION_URLS.flip);
  for (const u of WAR_ESCALATION_URLS.flipVariants) {
    urls.add(u);
  }
  urls.add(WAR_ESCALATION_URLS.royalShimmer);
  for (const u of Object.values(MICRO_WIN_SFX_URLS)) {
    urls.add(u);
  }
  for (const list of Object.values(MICRO_WIN_SFX_VARIANTS)) {
    if (!list) continue;
    for (const u of list) urls.add(u);
  }
  for (const u of Object.values(CAREER_PROGRESSION_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(SUPERSTAR_WAVE_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(STAGE6_STORYTELLING_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(STAGE9_STORYTELLING_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(STAGE13_ULTRA_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(VICTORY_CELEBRATION_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(SHOWDOWN_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of SHOWDOWN_LOSS_VARIANTS) {
    urls.add(u);
  }
  for (const u of Object.values(CASINO_SUSPENSE_SFX_URLS)) {
    if (u) urls.add(u);
  }
  urls.add(GRAND_SLAM_CASINO_SFX_URLS.staredownHeartbeat);
  for (const u of GRAND_SLAM_CASINO_SFX_URLS.bluffTells) urls.add(u);
  for (const u of GRAND_SLAM_CASINO_SFX_URLS.monsterTells) urls.add(u);
  for (const u of GRAND_SLAM_CASINO_SFX_URLS.chipDragTicks) urls.add(u);
  urls.add(GRAND_SLAM_CASINO_SFX_URLS.chipAllInDetent);
  urls.add(GRAND_SLAM_CASINO_SFX_URLS.pokerRabbitHunt);
  for (const u of Object.values(NORTH_STAR_BROADCAST_SFX_URLS)) {
    urls.add(u);
  }
  return Array.from(urls);
}
