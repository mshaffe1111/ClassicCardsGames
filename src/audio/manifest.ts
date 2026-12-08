import type { AudioEventId, SurfaceAudioTag, WorldId } from '../core/types';

export type AcousticEnsembleKind =
  | 'classical_guitar_chamber'
  | 'felt_piano_nocturne'
  | 'harp_and_strings'
  | 'chamber_woodwinds_strings'
  | 'folk_harp_cello_strings'
  | 'string_quartet_notturno';

export interface MusicTrackDef {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  bpm: number;
  durationHintSec: number;
  ensemble?: AcousticEnsembleKind;
}

export const MUSIC_TRACKS: readonly MusicTrackDef[] = [
  {
    id: 'track_01',
    title: 'Sunlit Violin & Lute Pastorale',
    subtitle: 'Solo Baroque violin, plucked theorbo-lute & pizzicato strings to final tonic cadence — Vivaldi RV 558 Andante',
    url: './audio/music/track_01.wav',
    bpm: 68,
    durationHintSec: 63.2,
    ensemble: 'classical_guitar_chamber',
  },
  {
    id: 'track_02',
    title: 'Hearthside Violin & Cello Lento',
    subtitle: 'Intimate chamber violin, viola & cello cantabile dialogue resolving to quiet final chord — Dvořák Op. 96 Lento',
    url: './audio/music/track_02.wav',
    bpm: 62,
    durationHintSec: 74.0,
    ensemble: 'folk_harp_cello_strings',
  },
  {
    id: 'track_03',
    title: 'Pelagic String Quartet Meditation',
    subtitle: 'Expressive four-part polyphonic string quartet fantasia & gossamer opening harmonics — Suk Meditation Op. 35a',
    url: './audio/music/track_03.wav',
    bpm: 60,
    durationHintSec: 75.8,
    ensemble: 'harp_and_strings',
  },
  {
    id: 'track_04',
    title: 'Glasshouse Woodwind & Strings Pastorale',
    subtitle: 'Singing 6/8 pastoral woodwinds & intimate botanical chamber strings — Chamber Pastorale Adagio',
    url: './audio/music/track_04.wav',
    bpm: 64,
    durationHintSec: 71.6,
    ensemble: 'chamber_woodwinds_strings',
  },
  {
    id: 'track_05',
    title: 'Sleeper-Car Piano Nocturne',
    subtitle: 'Intimate cantabile solo grand piano nocturne for rainy rails — Chopin Nocturne Op. 55 No. 2',
    url: './audio/music/track_05.wav',
    bpm: 66,
    durationHintSec: 84.8,
    ensemble: 'felt_piano_nocturne',
  },
  {
    id: 'track_06',
    title: 'Velvet Parlor String Notturno',
    subtitle: 'Warm cantabile chamber string quartet Andante & floating harmonic coda — Borodin Quartet No. 2 Notturno',
    url: './audio/music/track_06.wav',
    bpm: 70,
    durationHintSec: 63.8,
    ensemble: 'string_quartet_notturno',
  },
  {
    id: 'track_07',
    title: 'Twilight Harp & Strings Pastorale',
    subtitle: 'Luminous French concert harp arpeggios, hushed chamber strings & closing bell harmonics — Debussy Danse Sacrée',
    url: './audio/music/track_07.wav',
    bpm: 58,
    durationHintSec: 69.2,
    ensemble: 'harp_and_strings',
  },
] as const;

export const WORLD_AMBIENCE_URLS: Record<WorldId, string> = {
  park_bench: './audio/ambience/park_bench.wav',
  kitchen_morning: './audio/ambience/kitchen_morning.wav',
  aquarium_slate: './audio/ambience/reef.wav',
  conservatory_hearth: './audio/ambience/conservatory.wav',
  pullman_express: './audio/ambience/pullman_express.wav',
  velvet_club: './audio/ambience/velvet_club.wav',
  // Legacy backward-compatible aliases:
  reef: './audio/ambience/reef.wav',
  catcafe: './audio/ambience/catcafe.wav',
  conservatory: './audio/ambience/conservatory.wav',
  diner: './audio/ambience/diner.wav',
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

export const AUDIO_MANIFEST = {
  music: MUSIC_TRACKS,
  ambience: WORLD_AMBIENCE_URLS,
  surfaceFoley: SURFACE_FOLEY_URLS,
  sfx: SFX_VARIANTS,
} as const;

export function getAllAudioAssetUrls(): string[] {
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
  return Array.from(urls);
}
