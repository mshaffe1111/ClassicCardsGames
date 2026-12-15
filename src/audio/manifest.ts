import type { AudioEventId, MascotId, SurfaceAudioTag, WorldId } from '../core/types';

export type AcousticEnsembleKind =
  | 'classical_guitar_chamber'
  | 'felt_piano_nocturne'
  | 'harp_and_strings'
  | 'chamber_woodwinds_strings'
  | 'folk_harp_cello_strings'
  | 'string_quartet_notturno';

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

export type ExtendedAudioEventId =
  | AudioEventId
  | 'mascot_peacock'
  | 'mascot_chameleon'
  | BroadcastMicroFoleyId;

export interface MusicTrackDef {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  wavUrl?: string;
  bpm: number;
  durationHintSec: number;
  ensemble?: AcousticEnsembleKind;
}

export const MUSIC_TRACKS: readonly MusicTrackDef[] = [
  {
    id: 'track_01',
    title: 'Sunlit Violin & Lute Pastorale',
    subtitle: 'Solo Baroque violin, plucked theorbo-lute & pizzicato strings to final tonic cadence — Vivaldi RV 558 Andante',
    url: './audio/music/track_01.mp3',
    wavUrl: './audio/music/track_01.wav',
    bpm: 68,
    durationHintSec: 63.2,
    ensemble: 'classical_guitar_chamber',
  },
  {
    id: 'track_02',
    title: 'Hearthside Violin & Cello Lento',
    subtitle: 'Intimate chamber violin, viola & cello cantabile dialogue resolving to quiet final chord — Dvořák Op. 96 Lento',
    url: './audio/music/track_02.mp3',
    wavUrl: './audio/music/track_02.wav',
    bpm: 62,
    durationHintSec: 74.0,
    ensemble: 'folk_harp_cello_strings',
  },
  {
    id: 'track_03',
    title: 'Pelagic String Quartet Meditation',
    subtitle: 'Expressive four-part polyphonic string quartet fantasia & gossamer opening harmonics — Suk Meditation Op. 35a',
    url: './audio/music/track_03.mp3',
    wavUrl: './audio/music/track_03.wav',
    bpm: 60,
    durationHintSec: 75.8,
    ensemble: 'harp_and_strings',
  },
  {
    id: 'track_04',
    title: 'Glasshouse Woodwind & Strings Pastorale',
    subtitle: 'Singing 6/8 pastoral woodwinds & intimate botanical chamber strings — Chamber Pastorale Adagio',
    url: './audio/music/track_04.mp3',
    wavUrl: './audio/music/track_04.wav',
    bpm: 64,
    durationHintSec: 71.6,
    ensemble: 'chamber_woodwinds_strings',
  },
  {
    id: 'track_05',
    title: 'Sleeper-Car Piano Nocturne',
    subtitle: 'Intimate cantabile solo grand piano nocturne for rainy rails — Chopin Nocturne Op. 55 No. 2',
    url: './audio/music/track_05.mp3',
    wavUrl: './audio/music/track_05.wav',
    bpm: 66,
    durationHintSec: 84.8,
    ensemble: 'felt_piano_nocturne',
  },
  {
    id: 'track_06',
    title: 'Velvet Parlor String Notturno',
    subtitle: 'Warm cantabile chamber string quartet Andante & floating harmonic coda — Borodin Quartet No. 2 Notturno',
    url: './audio/music/track_06.mp3',
    wavUrl: './audio/music/track_06.wav',
    bpm: 70,
    durationHintSec: 63.8,
    ensemble: 'string_quartet_notturno',
  },
  {
    id: 'track_07',
    title: 'Twilight Harp & Strings Pastorale',
    subtitle: 'Luminous French concert harp arpeggios, hushed chamber strings & closing bell harmonics — Debussy Danse Sacrée',
    url: './audio/music/track_07.mp3',
    wavUrl: './audio/music/track_07.wav',
    bpm: 58,
    durationHintSec: 69.2,
    ensemble: 'harp_and_strings',
  },
] as const;

export const WORLD_AMBIENCE_URLS: Record<WorldId, string> = {
  park_bench: './audio/ambience/park_bench.mp3',
  kitchen_morning: './audio/ambience/kitchen_morning.mp3',
  aquarium_slate: './audio/ambience/reef.mp3',
  conservatory_hearth: './audio/ambience/conservatory.mp3',
  pullman_express: './audio/ambience/pullman_express.mp3',
  velvet_club: './audio/ambience/velvet_club.mp3',
  // Legacy backward-compatible aliases:
  reef: './audio/ambience/reef.mp3',
  catcafe: './audio/ambience/catcafe.mp3',
  conservatory: './audio/ambience/conservatory.mp3',
  diner: './audio/ambience/diner.mp3',
};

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

export const SURFACE_FOLEY_URLS: Record<
  SurfaceAudioTag,
  { readonly slap: readonly string[]; readonly slide: readonly string[] }
> = {
  wood_plank: {
    slap: ['./audio/sfx/cedar_card_slap_01.wav', './audio/sfx/cedar_card_slap_02.wav'],
    slide: ['./audio/sfx/cedar_card_slide_01.wav', './audio/sfx/cedar_card_slide_02.wav'],
  },
  linen_tablecloth: {
    slap: ['./audio/sfx/linen_card_slap_01.wav', './audio/sfx/linen_card_slap_02.wav'],
    slide: ['./audio/sfx/linen_card_slide_01.wav', './audio/sfx/linen_card_slide_02.wav'],
  },
  polished_slate: {
    slap: ['./audio/sfx/slate_card_slap_01.wav', './audio/sfx/slate_card_slap_02.wav'],
    slide: ['./audio/sfx/slate_card_slide_01.wav', './audio/sfx/slate_card_slide_02.wav'],
  },
  leather_inlay: {
    slap: ['./audio/sfx/leather_card_slap_01.wav', './audio/sfx/leather_card_slap_02.wav'],
    slide: ['./audio/sfx/leather_card_slide_01.wav', './audio/sfx/leather_card_slide_02.wav'],
  },
  wool_felt: {
    slap: ['./audio/sfx/felt_tap_01.wav', './audio/sfx/felt_tap_02.wav'],
    slide: ['./audio/sfx/card_slide_01.wav', './audio/sfx/card_slide_02.wav'],
  },
};

export const SFX_VARIANTS: Record<AudioEventId, readonly string[]> = {
  card_slide: [
    './audio/sfx/card_slide_01.wav',
    './audio/sfx/card_slide_02.wav',
    './audio/sfx/card_slide_03.wav',
  ],
  card_snap: [
    './audio/sfx/card_snap_01.wav',
    './audio/sfx/card_snap_02.wav',
    './audio/sfx/card_snap_03.wav',
  ],
  card_riffle: [
    './audio/sfx/card_riffle_01.wav',
    './audio/sfx/card_riffle_02.wav',
  ],
  felt_tap: [
    './audio/sfx/felt_tap_01.wav',
    './audio/sfx/felt_tap_02.wav',
  ],
  chip_clink: [
    './audio/sfx/chip_clink_01.wav',
    './audio/sfx/chip_clink_02.wav',
    './audio/sfx/chip_clink_03.wav',
  ],
  pond_splash: [
    './audio/sfx/pond_splash_01.wav',
    './audio/sfx/pond_splash_02.wav',
  ],
  trio_chime: ['./audio/sfx/trio_chime.wav'],
  cap_fanfare: ['./audio/sfx/cap_fanfare.wav'],
  hook_call: ['./audio/sfx/hook_call.wav'],
  hook_win: ['./audio/sfx/hook_win.wav'],
  hook_miss: ['./audio/sfx/hook_miss.wav'],
  mascot_mochi: ['./audio/sfx/mascot_mochi.wav'],
  mascot_barnaby: ['./audio/sfx/mascot_barnaby.wav'],
  mascot_vesper: ['./audio/sfx/mascot_vesper.wav'],
  mascot_pip: ['./audio/sfx/mascot_pip.wav'],
  mascot_aldous: ['./audio/sfx/mascot_aldous.wav'],
  mascot_bramwell: ['./audio/sfx/mascot_bramwell.wav'],
  mascot_rocco: ['./audio/sfx/mascot_rocco.wav'],
  mascot_clover: ['./audio/sfx/mascot_clover.wav'],
  leather_box_open: ['./audio/sfx/leather_box_open.wav'],
  book_thump: ['./audio/sfx/cedar_book_thump.wav'],
  brass_coin: ['./audio/sfx/brass_coin.wav'],
  scorepad_pencil: ['./audio/sfx/scorepad_pencil.wav'],
  eraser_undo: ['./audio/sfx/eraser_undo.wav'],
  loupe_chime: ['./audio/sfx/loupe_chime.wav'],
  ui_click: ['./audio/sfx/ui_click.wav'],
  win_ceremony: ['./audio/sfx/win_ceremony.wav'],
};

export const MASCOT_CHIME_URLS: Readonly<Record<MascotId, string>> = {
  mochi: './audio/sfx/mascot_mochi.wav',
  barnaby: './audio/sfx/mascot_barnaby.wav',
  vesper: './audio/sfx/mascot_vesper.wav',
  pip: './audio/sfx/mascot_pip.wav',
  aldous: './audio/sfx/mascot_aldous.wav',
  bramwell: './audio/sfx/mascot_bramwell.wav',
  rocco: './audio/sfx/mascot_rocco.wav',
  clover: './audio/sfx/mascot_clover.wav',
  peacock: './audio/sfx/mascot_peacock.wav',
  chameleon: './audio/sfx/mascot_chameleon.wav',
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

export const AUDIO_MANIFEST = {
  music: MUSIC_TRACKS,
  ambience: WORLD_AMBIENCE_URLS,
  surfaceFoley: SURFACE_FOLEY_URLS,
  sfx: SFX_VARIANTS,
  mascotChimes: MASCOT_CHIME_URLS,
  animalVoices: ANIMAL_VOICE_FOLEY_URLS,
  broadcastMicroFoley: BROADCAST_MICRO_FOLEY_URLS,
} as const;

/**
 * Returns the canonical RIFF/WAVE verification set (preserving legacy WAV master
 * assertions across existing regression suites while `.wav` masters remain on disk).
 */
export function getAllAudioAssetUrls(): string[] {
  const urls = new Set<string>();
  for (const track of MUSIC_TRACKS) {
    urls.add(track.wavUrl ?? track.url.replace(/\.mp3$/i, '.wav'));
  }
  for (const url of Object.values(WORLD_AMBIENCE_URLS)) {
    urls.add(url.replace(/\.mp3$/i, '.wav'));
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
  return Array.from(urls);
}

/**
 * Returns every live runtime audio asset URL including MP3 chamber music,
 * MP3 world ambience, all 10 mascot chimes, all 10x6 organic animal voice-foley
 * clips, and all 8 broadcast room micro-foley cues.
 */
export function getAllRuntimeAudioAssetUrls(): string[] {
  const urls = new Set<string>();
  for (const track of MUSIC_TRACKS) {
    urls.add(track.url);
  }
  for (const url of Object.values(WORLD_AMBIENCE_URLS)) {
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
  for (const kit of Object.values(ANIMAL_VOICE_FOLEY_URLS)) {
    for (const u of Object.values(kit)) urls.add(u);
  }
  for (const u of Object.values(BROADCAST_MICRO_FOLEY_URLS)) {
    urls.add(u);
  }
  return Array.from(urls);
}
