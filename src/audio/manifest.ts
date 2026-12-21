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
 * 14-Station Multi-Genre Modern Studio Ensemble Jukebox (Stage 3 Studio Overhaul):
 * Warm, wide-stereo, zero-MIDI acoustic jazz, bossa nova, vibraphone lounge, and felt piano
 * recordings designed for hours of relaxed tabletop play with automatic smooth playlist advance.
 *
 * Verified Commercial-Safe Credits:
 * - track_01: "Bossa Nova" by looneybits / CleytonKauffman (OpenGameArt, CC0)
 * - track_02: "A Cloudy Morning (Jazz)" by StumpyStrust (OpenGameArt, CC-BY 3.0)
 * - track_04: "Warm Felt Upright" (OpenGameArt, CC0)
 * - track_05: "A Conversation with Saul" by StumpyStrust (OpenGameArt, CC-BY 3.0)
 * - track_03, 06–14: Kevin MacLeod (incompetech.com, CC-BY 4.0) — Backbay Lounge, Samba Isobel,
 *   Shades of Spring, Vibing Over Venus, Bossa Antigua, Crinoline Dreams, George Street Shuffle,
 *   BossaBossa, Hard Boiled, Sidewalk Shade.
 */
export const MUSIC_TRACKS: readonly MusicTrackDef[] = [
  {
    id: 'track_01',
    title: 'Morning Bossa Parlor',
    subtitle: 'Studio Bossa Quartet • Warm nylon guitar, grand piano, upright bass & brushed snare',
    genre: 'Acoustic Bossa',
    url: './audio/music/track_01.mp3',
    bpm: 102,
    durationHintSec: 30.8,
    ensemble: 'bossa_nova_ensemble',
  },
  {
    id: 'track_02',
    title: 'Cloudy Morning Quartet',
    subtitle: 'Modern Jazz Quartet • Warm tenor sax, archtop guitar, walking bass & brushed ride',
    genre: 'Studio Jazz',
    url: './audio/music/track_02.mp3',
    bpm: 104,
    durationHintSec: 55.5,
    ensemble: 'smooth_archtop_jazz',
  },
  {
    id: 'track_03',
    title: 'Backbay Piano Trio',
    subtitle: 'Acoustic Jazz Trio • Grand piano, walking double bass & crisp brushed ride',
    genre: 'Jazz Trio',
    url: './audio/music/track_03.mp3',
    bpm: 98,
    durationHintSec: 55.5,
    ensemble: 'jazz_piano_trio',
  },
  {
    id: 'track_04',
    title: 'Warm Felt Upright',
    subtitle: 'Felt Piano • Close-miked wooden upright piano & hushed parlor air',
    genre: 'Felt Piano',
    url: './audio/music/track_04.mp3',
    bpm: 74,
    durationHintSec: 64.9,
    ensemble: 'felt_upright_piano',
  },
  {
    id: 'track_05',
    title: 'Midnight Velvet Quartet',
    subtitle: 'Blue Note Quartet • Muted trumpet, smoky piano, upright bass & brushed drums',
    genre: 'Lounge Jazz',
    url: './audio/music/track_05.mp3',
    bpm: 92,
    durationHintSec: 55.5,
    ensemble: 'velvet_jazz_hop',
  },
  {
    id: 'track_06',
    title: 'Samba Isobel Trio',
    subtitle: 'Brazilian Samba-Jazz • Acoustic piano, rim-clicks, shaker & upright bass',
    genre: 'Samba Jazz',
    url: './audio/music/track_06.mp3',
    bpm: 108,
    durationHintSec: 55.5,
    ensemble: 'bossa_nova_ensemble',
  },
  {
    id: 'track_07',
    title: 'Shades of Spring Swing',
    subtitle: 'Sunlit Piano Trio • Lively grand piano swing, walking bass & ride cymbal',
    genre: 'Parlor Swing',
    url: './audio/music/track_07.mp3',
    bpm: 110,
    durationHintSec: 55.5,
    ensemble: 'jazz_piano_trio',
  },
  {
    id: 'track_08',
    title: 'Nautilus Glass Lounge',
    subtitle: 'Evening Rhodes Lounge • Warm Rhodes & vibraphone chords over walking bass',
    genre: 'Evening Lounge',
    url: './audio/music/track_08.mp3',
    bpm: 88,
    durationHintSec: 55.5,
    ensemble: 'underwater_ambient',
  },
  {
    id: 'track_09',
    title: 'Bossa Antigua Salon',
    subtitle: 'Vintage-Modern Bossa • Warm vibraphone, nylon guitar, upright bass & brushes',
    genre: 'Acoustic Bossa',
    url: './audio/music/track_09.mp3',
    bpm: 100,
    durationHintSec: 55.5,
    ensemble: 'bossa_nova_ensemble',
  },
  {
    id: 'track_10',
    title: 'Mahogany Parlor Waltz',
    subtitle: 'Pullman Jazz Waltz • Close-miked grand piano in 3/4, upright bass & soft brushes',
    genre: 'Jazz Waltz',
    url: './audio/music/track_10.mp3',
    bpm: 94,
    durationHintSec: 55.5,
    ensemble: 'felt_piano_nocturne',
  },
  {
    id: 'track_11',
    title: 'George Street Vibraphone',
    subtitle: 'Cocktail Swing • Shimmering vibraphone, walking double bass & brushed snare',
    genre: 'Vibraphone Swing',
    url: './audio/music/track_11.mp3',
    bpm: 106,
    durationHintSec: 55.5,
    ensemble: 'lounge_chillhop',
  },
  {
    id: 'track_12',
    title: 'Sunlit Terrace Bossa',
    subtitle: 'Acoustic Bossa • Crisp nylon-string guitar, hand percussion & warm bass',
    genre: 'Acoustic Bossa',
    url: './audio/music/track_12.mp3',
    bpm: 108,
    durationHintSec: 55.5,
    ensemble: 'acoustic_folk_guitar',
  },
  {
    id: 'track_13',
    title: 'Hard Boiled Noir',
    subtitle: 'Late-Night Poker Trio • Intimate noir piano, soft snare brushes & upright bass',
    genre: 'Noir Jazz',
    url: './audio/music/track_13.mp3',
    bpm: 84,
    durationHintSec: 55.5,
    ensemble: 'midnight_lofi',
  },
  {
    id: 'track_14',
    title: 'Sidewalk Shade Quartet',
    subtitle: 'Club Piano Quartet • Sophisticated evening jazz piano, walking bass & brushes',
    genre: 'Studio Jazz',
    url: './audio/music/track_14.mp3',
    bpm: 104,
    durationHintSec: 55.5,
    ensemble: 'jazz_piano_trio',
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
  tension_pulse: './audio/ambience/tension_pulse.mp3',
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
  win_ceremony: ['./audio/sfx/win_ceremony.mp3'],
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

function makeVoiceKit(mascotId: MascotId): Readonly<Record<AnimalVocalMood, string>> {
  return {
    smug: `./audio/sfx/voice_${mascotId}_smug.mp3`,
    shock: `./audio/sfx/voice_${mascotId}_shock.mp3`,
    sly: `./audio/sfx/voice_${mascotId}_sly.mp3`,
    salty: `./audio/sfx/voice_${mascotId}_salty.mp3`,
    curious: `./audio/sfx/voice_${mascotId}_curious.mp3`,
    cheer: `./audio/sfx/voice_${mascotId}_cheer.mp3`,
  };
}

function makeVoiceVariantKit(
  mascotId: MascotId,
): Readonly<Record<AnimalVocalMood, readonly string[]>> {
  const mk = (mood: AnimalVocalMood): readonly string[] => [
    `./audio/sfx/voice_${mascotId}_${mood}.mp3`,
    `./audio/sfx/voice_${mascotId}_${mood}_v2.mp3`,
    `./audio/sfx/voice_${mascotId}_${mood}_v3.mp3`,
  ];
  return {
    smug: mk('smug'),
    shock: mk('shock'),
    sly: mk('sly'),
    salty: mk('salty'),
    curious: mk('curious'),
    cheer: mk('cheer'),
  };
}

export const ANIMAL_VOICE_FOLEY_URLS: Readonly<
  Record<MascotId, Readonly<Record<AnimalVocalMood, string>>>
> = {
  mochi: makeVoiceKit('mochi'),
  barnaby: makeVoiceKit('barnaby'),
  vesper: makeVoiceKit('vesper'),
  pip: makeVoiceKit('pip'),
  aldous: makeVoiceKit('aldous'),
  bramwell: makeVoiceKit('bramwell'),
  rocco: makeVoiceKit('rocco'),
  clover: makeVoiceKit('clover'),
  peacock: makeVoiceKit('peacock'),
  chameleon: makeVoiceKit('chameleon'),
};

/** 180 zero-word species vocal takes (10 animals × 6 moods × 3 distinct takes) for zero repetition. */
export const ANIMAL_VOICE_FOLEY_VARIANTS: Readonly<
  Record<MascotId, Readonly<Record<AnimalVocalMood, readonly string[]>>>
> = {
  mochi: makeVoiceVariantKit('mochi'),
  barnaby: makeVoiceVariantKit('barnaby'),
  vesper: makeVoiceVariantKit('vesper'),
  pip: makeVoiceVariantKit('pip'),
  aldous: makeVoiceVariantKit('aldous'),
  bramwell: makeVoiceVariantKit('bramwell'),
  rocco: makeVoiceVariantKit('rocco'),
  clover: makeVoiceVariantKit('clover'),
  peacock: makeVoiceVariantKit('peacock'),
  chameleon: makeVoiceVariantKit('chameleon'),
};

export type SpokenActionCallKind =
  | 'check'
  | 'call'
  | 'raise'
  | 'all_in'
  | 'fold'
  | 'hit'
  | 'stand'
  | 'bust'
  | 'gofish_ask'
  | 'gofish_hit'
  | 'gofish_fish';

export const SPOKEN_ACTION_CALL_KINDS: readonly SpokenActionCallKind[] = [
  'check',
  'call',
  'raise',
  'all_in',
  'fold',
  'hit',
  'stand',
  'bust',
  'gofish_ask',
  'gofish_hit',
  'gofish_fish',
] as const;

function makeSpokenActionKit(
  mascotId: MascotId,
): Readonly<Record<SpokenActionCallKind, string>> {
  return {
    check: `./audio/sfx/voice_${mascotId}_act_check.mp3`,
    call: `./audio/sfx/voice_${mascotId}_act_call.mp3`,
    raise: `./audio/sfx/voice_${mascotId}_act_raise.mp3`,
    all_in: `./audio/sfx/voice_${mascotId}_act_all_in.mp3`,
    fold: `./audio/sfx/voice_${mascotId}_act_fold.mp3`,
    hit: `./audio/sfx/voice_${mascotId}_act_hit.mp3`,
    stand: `./audio/sfx/voice_${mascotId}_act_stand.mp3`,
    bust: `./audio/sfx/voice_${mascotId}_act_bust.mp3`,
    gofish_ask: `./audio/sfx/voice_${mascotId}_act_gofish_ask.mp3`,
    gofish_hit: `./audio/sfx/voice_${mascotId}_act_gofish_hit.mp3`,
    gofish_fish: `./audio/sfx/voice_${mascotId}_act_gofish_fish.mp3`,
  };
}

/** 110 bespoke spoken table-action calls (10 animals × 11 action verbs — Check/Call/Raise/All-In/Fold/Hit/Stand/Bust/GoFish). */
export const SPOKEN_ACTION_CALL_URLS: Readonly<
  Record<MascotId, Readonly<Record<SpokenActionCallKind, string>>>
> = {
  mochi: makeSpokenActionKit('mochi'),
  barnaby: makeSpokenActionKit('barnaby'),
  vesper: makeSpokenActionKit('vesper'),
  pip: makeSpokenActionKit('pip'),
  aldous: makeSpokenActionKit('aldous'),
  bramwell: makeSpokenActionKit('bramwell'),
  rocco: makeSpokenActionKit('rocco'),
  clover: makeSpokenActionKit('clover'),
  peacock: makeSpokenActionKit('peacock'),
  chameleon: makeSpokenActionKit('chameleon'),
};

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

export const SHOWDOWN_SFX_URLS = {
  war_tie: './audio/sfx/war_tie_clash.mp3',
  gin: './audio/sfx/gin_win_fanfare.mp3',
  undercut: './audio/sfx/undercut_twist.mp3',
  hand_loss: './audio/sfx/hand_loss_cadence.mp3',
} as const;

export const CASINO_SUSPENSE_SFX_URLS: Readonly<Record<CasinoSuspenseCueId, string>> = {
  poker_all_in_runout: './audio/sfx/poker_all_in_runout.mp3',
  poker_river_sweat: './audio/sfx/poker_river_sweat.mp3',
  blackjack_dealer_peek_suspense: './audio/sfx/blackjack_dealer_peek_suspense.mp3',
};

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
  matchPointCrest: './audio/sfx/tv_match_point_crest.mp3',
  askSting: './audio/sfx/tv_ask_sting.mp3',
  handPushCadence: './audio/sfx/hand_push_cadence.mp3',
  crowdMurmur: './audio/sfx/crowd_studio_murmur.mp3',
  crowdGasp: './audio/sfx/crowd_studio_gasp.mp3',
  crowdApplause: './audio/sfx/crowd_studio_applause.mp3',
} as const;

export const VENUE_DEFAULT_TRACK_INDEX: Readonly<Record<WorldId, number>> = {
  park_bench: 8,
  kitchen_morning: 1,
  aquarium_slate: 7,
  conservatory_hearth: 3,
  pullman_express: 4,
  velvet_club: 2,
  reef: 7,
  catcafe: 2,
  conservatory: 3,
  diner: 4,
};

export const AUDIO_MANIFEST = {
  music: MUSIC_TRACKS,
  ambience: WORLD_AMBIENCE_URLS,
  dynamicAmbience: DYNAMIC_AMBIENCE_URLS,
  surfaceFoley: SURFACE_FOLEY_URLS,
  sfx: SFX_VARIANTS,
  mascotChimes: MASCOT_CHIME_URLS,
  animalVoices: ANIMAL_VOICE_FOLEY_URLS,
  animalVoiceVariants: ANIMAL_VOICE_FOLEY_VARIANTS,
  spokenActionCalls: SPOKEN_ACTION_CALL_URLS,
  broadcastMicroFoley: BROADCAST_MICRO_FOLEY_URLS,
  menuUiSfx: MENU_UI_SFX_URLS,
  handScrubTicks: HAND_SCRUB_TICK_URLS,
  decoyFiddles: DECOY_FIDDLE_URLS,
  warEscalation: WAR_ESCALATION_URLS,
  microWinSfx: MICRO_WIN_SFX_URLS,
  showdownSfx: SHOWDOWN_SFX_URLS,
  casinoSuspenseSfx: CASINO_SUSPENSE_SFX_URLS,
  grandSlamCasinoSfx: GRAND_SLAM_CASINO_SFX_URLS,
  northStarBroadcastSfx: NORTH_STAR_BROADCAST_SFX_URLS,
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
  for (const kit of Object.values(ANIMAL_VOICE_FOLEY_VARIANTS)) {
    for (const variants of Object.values(kit)) {
      for (const u of variants) urls.add(u);
    }
  }
  for (const kit of Object.values(SPOKEN_ACTION_CALL_URLS)) {
    for (const u of Object.values(kit)) {
      urls.add(u);
    }
  }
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
  urls.add(WAR_ESCALATION_URLS.royalShimmer);
  for (const u of Object.values(MICRO_WIN_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(SHOWDOWN_SFX_URLS)) {
    urls.add(u);
  }
  for (const u of Object.values(CASINO_SUSPENSE_SFX_URLS)) {
    urls.add(u);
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
