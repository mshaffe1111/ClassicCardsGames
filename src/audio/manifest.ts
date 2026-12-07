import type { AudioEventId, SurfaceAudioTag, WorldId } from '../core/types';

export interface MusicTrackDef {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  bpm: number;
  durationHintSec: number;
}

export const MUSIC_TRACKS: readonly MusicTrackDef[] = [
  {
    id: 'track_01',
    title: 'BossaBossa',
    subtitle: 'Full-band acoustic bossa nova — piano, nylon guitar, upright bass & percussion (Kevin MacLeod, CC BY 4.0)',
    url: './audio/music/track_01.wav',
    bpm: 118,
    durationHintSec: 52.0,
  },
  {
    id: 'track_02',
    title: 'Lobby Time',
    subtitle: 'Smooth parlor lounge jazz — vibraphone, acoustic piano, upright bass & brushed drums (Kevin MacLeod, CC BY 4.0)',
    url: './audio/music/track_02.wav',
    bpm: 108,
    durationHintSec: 52.0,
  },
  {
    id: 'track_03',
    title: 'Vibing Over Venus',
    subtitle: 'Nocturnal glasshouse vibraphone, warm strings, piano & upright bass (Kevin MacLeod, CC BY 4.0)',
    url: './audio/music/track_03.wav',
    bpm: 88,
    durationHintSec: 52.0,
  },
  {
    id: 'track_04',
    title: 'George Street Shuffle',
    subtitle: 'Upbeat vintage parlor swing — vibraphone, piano, walking bass & jazz drums (Kevin MacLeod, CC BY 4.0)',
    url: './audio/music/track_04.wav',
    bpm: 124,
    durationHintSec: 52.0,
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
