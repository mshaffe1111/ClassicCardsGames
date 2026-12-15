/**
 * Classic Card Games — Game-Ready V3 Ten-World Collector Deck Rig Contract
 * Drop-in TypeScript contract for public/art/decks_v3/<deck_id>/ shipping assets.
 *
 * Compatible 1:1 with CardAtlasComposer's 8x7 WebGL2 atlas layout:
 *   Cells 0..51  = 52 full bespoke cards (SUIT_ORDER x RANK_ORDER)
 *   Cell 52      = 0.000000% 2-way Card Back
 *   Cell 53      = Bespoke Collector Tuck Box Miniature
 *   Cell 54      = Monumental Ace of Spades Crest
 */

import type { Rank, Suit } from '../../core/types';

export type V3DeckId =
  | 'vegas_jumbo_1974'
  | 'pulp_comic_1962'
  | 'sailor_tattoo_flash'
  | 'shibuya_arcade_1989'
  | 'oaxaca_loteria_folk'
  | 'edo_ukiyoe_woodblock'
  | 'cyanotype_blueprint_1958'
  | 'risograph_garden_1972'
  | 'mucha_nouveau_1898'
  | 'house_of_ten_cast';

export interface V3SuitInkMap {
  readonly spades: string;
  readonly hearts: string;
  readonly diamonds: string;
  readonly clubs: string;
}

export interface V3DeckSpec {
  readonly id: V3DeckId;
  readonly index: number;
  readonly name: string;
  readonly tagline: string;
  readonly indexStyle: string;
  readonly borderlessBack: boolean;
  readonly stockBg: string;
  readonly darkMode: boolean;
  readonly fourColorNative: boolean;
  readonly printShader: string;
  readonly suitInks: V3SuitInkMap;
  readonly fourColorInks: V3SuitInkMap;
  readonly legacyAlias: string | null;
}

export interface V3DeckRosterManifest {
  readonly schemaVersion: string;
  readonly deckCount: number;
  readonly totalSizeMB: number;
  readonly decks: readonly (V3DeckSpec & {
    readonly atlas: { readonly path: string; readonly width: number; readonly height: number; readonly cols: 8; readonly rows: 7; readonly backCell: 52 };
    readonly qa: { readonly backRot180Pct: number; readonly outerCornerMaxAlpha: number; readonly bottomPipsInverted180: true; readonly totalSizeKB: number };
  })[];
}

export const V3_ATLAS_COLS = 8;
export const V3_ATLAS_ROWS = 7;
export const V3_CARD_CORNER_RADIUS_FRAC = 0.0065 / 0.116;

const V3_SUIT_ORDER: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const V3_RANK_ORDER: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export const DECK_V3_CATALOG: readonly V3DeckSpec[] = [
  {
    id: 'vegas_jumbo_1974',
    index: 1,
    name: "Vegas Strip Jumbo '74",
    tagline: 'True Casino JUMBO Index + Full-Bleed Borderless Crimson Bee Diamond Back.',
    indexStyle: 'jumbo_casino',
    borderlessBack: true,
    stockBg: '#F9F4E6',
    darkMode: false,
    fourColorNative: false,
    printShader: 'casino_air_cushion',
    suitInks: { spades: '#121316', hearts: '#C91622', diamonds: '#C91622', clubs: '#121316' },
    fourColorInks: { spades: '#121316', hearts: '#C91622', diamonds: '#1054BA', clubs: '#117D42' },
    legacyAlias: 'hoyle_heritage',
  },
  {
    id: 'pulp_comic_1962',
    index: 2,
    name: '1962 Golden-Age Pulp Comic',
    tagline: 'Sun-aged yellow newsprint, thick black ink panels, Ben-Day halftone dots & pop-art courts.',
    indexStyle: 'comic_burst',
    borderlessBack: true,
    stockBg: '#F6E7BC',
    darkMode: false,
    fourColorNative: false,
    printShader: 'newsprint_halftone',
    suitInks: { spades: '#111111', hearts: '#E31E24', diamonds: '#E31E24', clubs: '#111111' },
    fourColorInks: { spades: '#111111', hearts: '#E31E24', diamonds: '#0077CC', clubs: '#008F4C' },
    legacyAlias: null,
  },
  {
    id: 'sailor_tattoo_flash',
    index: 3,
    name: '1950s Sailor Tattoo Flash',
    tagline: 'Aged flash-sheet buff parchment, heavy black needle outlines, crimson roses & daggers.',
    indexStyle: 'tattoo_banner',
    borderlessBack: false,
    stockBg: '#EEDCB8',
    darkMode: false,
    fourColorNative: false,
    printShader: 'aged_tattoo_flash',
    suitInks: { spades: '#161412', hearts: '#BD1E24', diamonds: '#BD1E24', clubs: '#161412' },
    fourColorInks: { spades: '#161412', hearts: '#BD1E24', diamonds: '#1A528A', clubs: '#1A6B40' },
    legacyAlias: null,
  },
  {
    id: 'shibuya_arcade_1989',
    index: 4,
    name: 'Shibuya 1989 Synth-Arcade',
    tagline: 'Midnight-violet CRT phosphor screen with 4-Color Electric Neon Suits & Arcade Jumbo Index.',
    indexStyle: 'arcade_jumbo_neon',
    borderlessBack: true,
    stockBg: '#120D24',
    darkMode: true,
    fourColorNative: true,
    printShader: 'crt_phosphor_neon',
    suitInks: { spades: '#3DF5FF', hearts: '#FF3D9A', diamonds: '#FFA42E', clubs: '#4EFF8C' },
    fourColorInks: { spades: '#3DF5FF', hearts: '#FF3D9A', diamonds: '#FFA42E', clubs: '#4EFF8C' },
    legacyAlias: 'tudor_tournament',
  },
  {
    id: 'oaxaca_loteria_folk',
    index: 5,
    name: 'Oaxaca Loteria Woodcut',
    tagline: 'Terracotta-cream folk print, hand-carved woodcut pips, Talavera mosaic & Calavera courts.',
    indexStyle: 'loteria_folk_banner',
    borderlessBack: false,
    stockBg: '#F8EAD0',
    darkMode: false,
    fourColorNative: false,
    printShader: 'linocut_folk_paper',
    suitInks: { spades: '#1A2456', hearts: '#D4264E', diamonds: '#D4264E', clubs: '#1A2456' },
    fourColorInks: { spades: '#1A2456', hearts: '#D4264E', diamonds: '#008791', clubs: '#1E7A44' },
    legacyAlias: null,
  },
  {
    id: 'edo_ukiyoe_woodblock',
    index: 6,
    name: 'Edo Ukiyo-e Woodblock',
    tagline: 'Carved cedar woodgrain mulberry paper, Prussian blue waves, vermilion hanko & Kabuki courts.',
    indexStyle: 'ukiyoe_brush',
    borderlessBack: false,
    stockBg: '#F1E6CE',
    darkMode: false,
    fourColorNative: false,
    printShader: 'cedar_woodblock',
    suitInks: { spades: '#163557', hearts: '#C73422', diamonds: '#C73422', clubs: '#163557' },
    fourColorInks: { spades: '#163557', hearts: '#C73422', diamonds: '#25679E', clubs: '#246949' },
    legacyAlias: 'reef_menagerie',
  },
  {
    id: 'cyanotype_blueprint_1958',
    index: 7,
    name: '1958 Cyanotype Blueprint',
    tagline: 'Deep Prussian blueprint blue stock, chalk-white technical CAD ink, red revision pen & Stencil Jumbo.',
    indexStyle: 'blueprint_stencil_jumbo',
    borderlessBack: true,
    stockBg: '#13467A',
    darkMode: true,
    fourColorNative: false,
    printShader: 'cyanotype_blueprint',
    suitInks: { spades: '#F4FAFF', hearts: '#FF7C7C', diamonds: '#FF7C7C', clubs: '#F4FAFF' },
    fourColorInks: { spades: '#F4FAFF', hearts: '#FF7C7C', diamonds: '#FFE066', clubs: '#72F2A8' },
    legacyAlias: null,
  },
  {
    id: 'risograph_garden_1972',
    index: 8,
    name: '1972 Risograph Folk Garden',
    tagline: 'Playful Marimekko & Charley Harper screenprint: coral, forest teal & mustard with Bold Modernist Jumbo.',
    indexStyle: 'scandi_modern_jumbo',
    borderlessBack: true,
    stockBg: '#FAF6ED',
    darkMode: false,
    fourColorNative: false,
    printShader: 'risograph_overprint',
    suitInks: { spades: '#124E52', hearts: '#F0464E', diamonds: '#F0464E', clubs: '#124E52' },
    fourColorInks: { spades: '#124E52', hearts: '#F0464E', diamonds: '#E89F17', clubs: '#1C7C54' },
    legacyAlias: null,
  },
  {
    id: 'mucha_nouveau_1898',
    index: 9,
    name: '1898 Mucha Art Nouveau',
    tagline: 'Pastel sage-mint & blush-peach lithograph with organic flowing whiplash arches & pastel portraits.',
    indexStyle: 'nouveau_organic',
    borderlessBack: false,
    stockBg: '#EDF0E4',
    darkMode: false,
    fourColorNative: false,
    printShader: 'stone_lithograph',
    suitInks: { spades: '#2E3B33', hearts: '#B5404E', diamonds: '#B5404E', clubs: '#2E3B33' },
    fourColorInks: { spades: '#2E3B33', hearts: '#B5404E', diamonds: '#3B668C', clubs: '#2E7052' },
    legacyAlias: null,
  },
  {
    id: 'house_of_ten_cast',
    index: 10,
    name: 'House of Ten — Cast Edition',
    tagline: 'Starring our 10 hand-sculpted stop-motion animal rivals with storybook parlor pips & bespoke cast back.',
    indexStyle: 'storybook_jumbo',
    borderlessBack: false,
    stockBg: '#F6EFE0',
    darkMode: false,
    fourColorNative: false,
    printShader: 'storybook_cotton',
    suitInks: { spades: '#221B17', hearts: '#B8212C', diamonds: '#B8212C', clubs: '#221B17' },
    fourColorInks: { spades: '#221B17', hearts: '#B8212C', diamonds: '#1A549E', clubs: '#1D7044' },
    legacyAlias: 'woodland_heraldry',
  },
] as const;

const BY_ID = new Map<string, V3DeckSpec>(DECK_V3_CATALOG.map((d) => [d.id, d]));
const BY_LEGACY = new Map<string, V3DeckSpec>(
  DECK_V3_CATALOG.filter((d) => d.legacyAlias !== null).map((d) => [d.legacyAlias!, d]),
);

export function resolveV3DeckId(rawId: string | null | undefined): V3DeckId {
  if (!rawId) return 'vegas_jumbo_1974';
  return BY_ID.get(rawId)?.id ?? BY_LEGACY.get(rawId)?.id ?? 'vegas_jumbo_1974';
}

export function getV3DeckSpec(deckId: string | null | undefined): V3DeckSpec {
  return BY_ID.get(resolveV3DeckId(deckId)) ?? DECK_V3_CATALOG[0];
}

export function getV3DeckAtlasCellIndex(suit: Suit, rank: Rank): number {
  return V3_SUIT_ORDER.indexOf(suit) * 13 + V3_RANK_ORDER.indexOf(rank);
}

export function getV3DeckAtlasUvRect(cellIndex: number): [number, number, number, number] {
  const col = cellIndex % V3_ATLAS_COLS;
  const row = Math.floor(cellIndex / V3_ATLAS_COLS);
  const uScale = 1 / V3_ATLAS_COLS;
  const vScale = 1 / V3_ATLAS_ROWS;
  const padU = 0.0012;
  const padV = 0.0012;
  return [col * uScale + padU, 1 - (row + 1) * vScale + padV, uScale - padU * 2, vScale - padV * 2];
}

export function getV3DeckAssetUrls(deckId: V3DeckId, baseUrl = './') {
  const b = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const dir = `${b}art/decks_v3/${deckId}`;
  return {
    atlas52: `${dir}/atlas_52.webp`,
    back: `${dir}/back.webp`,
    tuckBox: `${dir}/tuck_box.webp`,
    meta: `${dir}/meta.json`,
    heroCard: (suit: Suit, rank: 11 | 12 | 13 | 14) => {
      const k = rank === 11 ? 'jack' : rank === 12 ? 'queen' : rank === 13 ? 'king' : 'ace';
      return `${dir}/${k}_${suit}.webp`;
    },
  };
}

export async function loadV3DeckRosterManifest(baseUrl = './'): Promise<V3DeckRosterManifest> {
  const b = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const res = await fetch(`${b}art/decks_v3/deck_roster_manifest.json`);
  if (!res.ok) throw new Error(`Failed to load V3 deck manifest (${res.status})`);
  return (await res.json()) as V3DeckRosterManifest;
}
