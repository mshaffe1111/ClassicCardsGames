import { getDeckDef, getMascotDef, getWorldDef } from '../core/catalog';
import type { DeckId, GameId, MascotId, WorldId } from '../core/types';
import {
  getCrestFallbackDataUri,
  hydrateOfflineSafeImages,
  resolveOfflineSafeImgSrc,
} from '../pwa/offlineImages';
import { applyAppUpdate, checkForAppUpdate } from '../pwa/updater';
import type { KeyboardFocusCue } from '../scene/TableStage';
import type { FolioTabId } from './ParlorFolios';

export interface StartScreenGameBladeSpec {
  id: GameId;
  roman: 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';
  title: string;
  seatLabel: '2–3P' | '2P' | '2–4P' | '4P';
  cornerSuit: '♠' | '♥' | '♦' | '♣';
  spineHex: string;
  accentGlowHex: string;
  fanTiltDeg: number;
  fanLiftPx: number;
  emblemId: GameId;
  emblemPath: string;
}

export const START_SCREEN_BLADES: readonly StartScreenGameBladeSpec[] = [
  {
    id: 'go_fish',
    roman: 'I',
    title: 'Go Fish',
    seatLabel: '2–3P',
    cornerSuit: '♣',
    spineHex: '#1F7A8C', // Pelagic Teal
    accentGlowHex: 'rgba(54, 189, 212, 0.42)',
    fanTiltDeg: -7.5,
    fanLiftPx: 12,
    emblemId: 'go_fish',
    emblemPath: 'inline-svg:go_fish',
  },
  {
    id: 'classic_war',
    roman: 'II',
    title: 'Classic War',
    seatLabel: '2P',
    cornerSuit: '♠',
    spineHex: '#A63429', // Crimson Saber
    accentGlowHex: 'rgba(224, 78, 66, 0.42)',
    fanTiltDeg: -4.4,
    fanLiftPx: 4,
    emblemId: 'classic_war',
    emblemPath: 'inline-svg:classic_war',
  },
  {
    id: 'crazy_eights',
    roman: 'III',
    title: 'Crazy Eights',
    seatLabel: '2–4P',
    cornerSuit: '♦',
    spineHex: '#B87E1E', // Sunburst Amber
    accentGlowHex: 'rgba(242, 190, 74, 0.44)',
    fanTiltDeg: -1.4,
    fanLiftPx: 0,
    emblemId: 'crazy_eights',
    emblemPath: 'inline-svg:crazy_eights',
  },
  {
    id: 'old_maid',
    roman: 'IV',
    title: 'Old Maid',
    seatLabel: '2–4P',
    cornerSuit: '♠',
    spineHex: '#843B74', // Velvet Plum
    accentGlowHex: 'rgba(202, 102, 178, 0.42)',
    fanTiltDeg: 1.4,
    fanLiftPx: 0,
    emblemId: 'old_maid',
    emblemPath: 'inline-svg:old_maid',
  },
  {
    id: 'gin_rummy',
    roman: 'V',
    title: 'Gin Rummy',
    seatLabel: '2P',
    cornerSuit: '♣',
    spineHex: '#25734B', // Emerald Baize
    accentGlowHex: 'rgba(68, 196, 133, 0.42)',
    fanTiltDeg: 4.4,
    fanLiftPx: 4,
    emblemId: 'gin_rummy',
    emblemPath: 'inline-svg:gin_rummy',
  },
  {
    id: 'hearts',
    roman: 'VI',
    title: 'Hearts',
    seatLabel: '4P',
    cornerSuit: '♥',
    spineHex: '#9E2434', // Royal Ruby
    accentGlowHex: 'rgba(224, 60, 72, 0.44)',
    fanTiltDeg: 7.5,
    fanLiftPx: 12,
    emblemId: 'hearts',
    emblemPath: 'inline-svg:hearts',
  },
];

/**
 * Renders 6 unique, lush multi-layered miniature parlor SVG illustrations
 * (`viewBox="0 0 88 88"`, strictly inline <svg class="bookcloth-blade__emblem">).
 */
export function renderStartBladeEmblemSvg(gameId: GameId): string {
  switch (gameId) {
    case 'go_fish':
      // Go Fish: Golden sunlit pond ripples, leaping engraved cerulean trout, brass fishing hook & lily pad vignette
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="go_fish" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="gf-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FFE6A3"/>
              <stop offset="52%" stop-color="#F1B355"/>
              <stop offset="53%" stop-color="#1A6577"/>
              <stop offset="100%" stop-color="#0B2E3B"/>
            </linearGradient>
            <linearGradient id="gf-fish" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#7EE8F5"/>
              <stop offset="48%" stop-color="#2297AE"/>
              <stop offset="100%" stop-color="#0E4759"/>
            </linearGradient>
            <linearGradient id="gf-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF0B8"/>
              <stop offset="55%" stop-color="#DFA73E"/>
              <stop offset="100%" stop-color="#8C5B12"/>
            </linearGradient>
          </defs>
          <polygon points="24,4 64,4 84,24 84,64 64,84 24,84 4,64 4,24" fill="url(#gf-sky)" stroke="url(#gf-gold)" stroke-width="3.2"/>
          <polygon points="26,8.5 62,8.5 79.5,26 79.5,62 62,79.5 26,79.5 8.5,62 8.5,26" fill="none" stroke="#FFF2C4" stroke-width="1" opacity="0.68"/>
          <circle cx="62" cy="24" r="10.5" fill="#FFF4CC" opacity="0.82"/>
          <circle cx="62" cy="24" r="6.5" fill="#FFFDF2" opacity="0.92"/>
          <path d="M12 52 Q28 48 44 52 T76 52" fill="none" stroke="#BCEEF5" stroke-width="2" stroke-linecap="round" opacity="0.72"/>
          <path d="M16 60 Q32 56.5 48 60 T74 60" fill="none" stroke="#7EDAE8" stroke-width="1.6" stroke-linecap="round" opacity="0.62"/>
          <ellipse cx="64" cy="69" rx="14" ry="6.2" fill="#2A8454" stroke="#0D3B23" stroke-width="1.3"/>
          <path d="M64 69 L75 65.5" stroke="#0B2E3B" stroke-width="2"/>
          <path d="M58 67 C56 61, 61 59, 63 65 C65 59, 70 61, 68 67 Z" fill="#FFF2D6" stroke="#C98A3A" stroke-width="0.9"/>
          <circle cx="63" cy="65.2" r="1.8" fill="#F2B84B"/>
          <path d="M22 9 V23 C22 28.5, 29.5 28.5, 29.5 22.8" fill="none" stroke="url(#gf-gold)" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M29.5 22.8 L27.2 25.4" fill="none" stroke="#FFF2C4" stroke-width="1.8" stroke-linecap="round"/>
          <circle cx="22" cy="11" r="2.2" fill="#FFF2C4" stroke="#8C5B12" stroke-width="1.1"/>
          <path d="M18 46 C24 27, 46 21, 60 33 C51 43, 39 48, 25 49 Z" fill="url(#gf-fish)" stroke="#0A2833" stroke-width="1.8" stroke-linejoin="round"/>
          <path d="M57 32 L72 22 L68 35 L73 45 L56 38 Z" fill="#1C7C92" stroke="#0A2833" stroke-width="1.6" stroke-linejoin="round"/>
          <path d="M35 28 C41 21, 49 22, 51 28" fill="#53C7DC" stroke="#0A2833" stroke-width="1.4"/>
          <path d="M30 47 C34 53, 41 53, 43 46" fill="#53C7DC" stroke="#0A2833" stroke-width="1.3"/>
          <path d="M30 35 Q39 32 48 35 M33 40 Q41 37.5 49 40" fill="none" stroke="#D9FAFF" stroke-width="1.3" stroke-linecap="round" opacity="0.82"/>
          <circle cx="27.5" cy="39.5" r="2.6" fill="#FFF9E6" stroke="#0A2833" stroke-width="1.1"/>
          <circle cx="27" cy="39.5" r="1.2" fill="#0A2833"/>
          <path d="M16 70 Q34 65 52 71" fill="none" stroke="#F8D88A" stroke-width="1.8" stroke-linecap="round" opacity="0.72"/>
        </svg>
      `;

    case 'classic_war':
      // Classic War: Twin crossed antique-gold cavalry sabers framing a crimson velvet royal shield, crown & crossed Aces
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="classic_war" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="cw-bg" cx="50%" cy="42%" r="60%">
              <stop offset="0%" stop-color="#5E1C1A"/>
              <stop offset="100%" stop-color="#1E0B0A"/>
            </radialGradient>
            <linearGradient id="cw-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF2C2"/>
              <stop offset="50%" stop-color="#E2AC44"/>
              <stop offset="100%" stop-color="#8C5910"/>
            </linearGradient>
            <linearGradient id="cw-shield" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#D43038"/>
              <stop offset="60%" stop-color="#961922"/>
              <stop offset="100%" stop-color="#5B0C12"/>
            </linearGradient>
            <linearGradient id="cw-blade" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFFDF5"/>
              <stop offset="55%" stop-color="#E6D2A2"/>
              <stop offset="100%" stop-color="#B08944"/>
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="80" height="80" rx="14" fill="url(#cw-bg)" stroke="url(#cw-gold)" stroke-width="3.2"/>
          <rect x="8.5" y="8.5" width="71" height="71" rx="10" fill="none" stroke="#F7D98B" stroke-width="1" opacity="0.52"/>
          <g transform="rotate(-22 25 36)">
            <rect x="14" y="21" width="18" height="26" rx="2.8" fill="#FAF0DA" stroke="#24120A" stroke-width="1.4"/>
            <path d="M23 29 C26 32.5, 26.5 35.5, 24.8 36.8 C23.9 37.5, 23.3 36.8, 23 36.2 L24.2 39.5 H21.8 L23 36.2 C22.7 36.8, 22.1 37.5, 21.2 36.8 C19.5 35.5, 20 32.5, 23 29 Z" fill="#1C1412"/>
          </g>
          <g transform="rotate(22 63 36)">
            <rect x="56" y="21" width="18" height="26" rx="2.8" fill="#FAF0DA" stroke="#24120A" stroke-width="1.4"/>
            <path d="M65 38.8 C60.5 35.2, 58.8 32.5, 58.8 30.2 C58.8 28.4, 60.2 27.2, 62 27.2 C63.2 27.2, 64.3 27.9, 65 29 C65.7 27.9, 66.8 27.2, 68 27.2 C69.8 27.2, 71.2 28.4, 71.2 30.2 C71.2 32.5, 69.5 35.2, 65 38.8 Z" fill="#B81D27"/>
          </g>
          <path d="M13 15 L73 75" stroke="url(#cw-blade)" stroke-width="4.6" stroke-linecap="round"/>
          <path d="M75 15 L15 75" stroke="url(#cw-blade)" stroke-width="4.6" stroke-linecap="round"/>
          <path d="M13 15 L73 75 M75 15 L15 75" stroke="#2B140C" stroke-width="1.1" stroke-linecap="round" opacity="0.5"/>
          <path d="M66 64 L76 74 M62 74 L74 62" stroke="url(#cw-gold)" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M22 64 L12 74 M26 74 L14 62" stroke="url(#cw-gold)" stroke-width="3.6" stroke-linecap="round"/>
          <circle cx="74" cy="74" r="3.4" fill="#D43038" stroke="#FFF2C2" stroke-width="1.3"/>
          <circle cx="14" cy="74" r="3.4" fill="#D43038" stroke="#FFF2C2" stroke-width="1.3"/>
          <path d="M25 27 H63 V49 C63 64, 44 76, 44 76 C44 76, 25 64, 25 49 Z" fill="url(#cw-shield)" stroke="url(#cw-gold)" stroke-width="3.4" stroke-linejoin="round"/>
          <path d="M30 32 H58 V48.5 C58 59.5, 44 69.5, 44 69.5 C44 69.5, 30 59.5, 30 48.5 Z" fill="none" stroke="#FFE6A0" stroke-width="1.1" opacity="0.72"/>
          <path d="M44 37 L53 48.5 L44 61 L35 48.5 Z" fill="url(#cw-gold)" stroke="#3B1014" stroke-width="1.4"/>
          <path d="M44 42.5 L48.5 48.5 L44 55 L39.5 48.5 Z" fill="#FAF0DA"/>
          <path d="M29 24 L33 12 L40 19 L44 10 L48 19 L55 12 L59 24 Z" fill="url(#cw-gold)" stroke="#2A120A" stroke-width="1.6" stroke-linejoin="round"/>
          <circle cx="44" cy="19.5" r="2.1" fill="#E0343E"/>
          <circle cx="35.5" cy="20.5" r="1.5" fill="#FAF0DA"/>
          <circle cx="52.5" cy="20.5" r="1.5" fill="#FAF0DA"/>
        </svg>
      `;

    case 'crazy_eights':
      // Crazy Eights: Radiant Art-Deco sunburst Compass-8 medallion surrounded by all 4 jewel-toned suits & starburst rays
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="crazy_eights" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="ce-bg" cx="50%" cy="50%" r="58%">
              <stop offset="0%" stop-color="#704910"/>
              <stop offset="56%" stop-color="#382208"/>
              <stop offset="100%" stop-color="#170E04"/>
            </radialGradient>
            <linearGradient id="ce-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF5C8"/>
              <stop offset="52%" stop-color="#F0B941"/>
              <stop offset="100%" stop-color="#9A6612"/>
            </linearGradient>
          </defs>
          <circle cx="44" cy="44" r="40" fill="url(#ce-bg)" stroke="url(#ce-gold)" stroke-width="3.2"/>
          <g fill="url(#ce-gold)" opacity="0.88">
            <polygon points="44,6 47.5,20 40.5,20"/>
            <polygon points="44,82 47.5,68 40.5,68"/>
            <polygon points="6,44 20,40.5 20,47.5"/>
            <polygon points="82,44 68,40.5 68,47.5"/>
            <polygon points="17,17 28,24 24,28" opacity="0.72"/>
            <polygon points="71,17 64,28 60,24" opacity="0.72"/>
            <polygon points="17,71 24,60 28,64" opacity="0.72"/>
            <polygon points="71,71 60,64 64,60" opacity="0.72"/>
          </g>
          <circle cx="44" cy="44" r="32" fill="none" stroke="#F7D98B" stroke-width="1.1" stroke-dasharray="3 2.5" opacity="0.75"/>
          <circle cx="44" cy="44" r="24" fill="#FAF0DA" stroke="url(#ce-gold)" stroke-width="2.6"/>
          <path d="M44 17.5 C41.2 15.2, 40 13.4, 40 11.8 C40 10.6, 41 9.7, 42.1 9.7 C43 9.7, 43.6 10.2, 44 10.9 C44.4 10.2, 45 9.7, 45.9 9.7 C47 9.7, 48 10.6, 48 11.8 C48 13.4, 46.8 15.2, 44 17.5 Z" fill="#EE4254"/>
          <polygon points="74,38.5 79,44 74,49.5 69,44" fill="#4BA8FF" stroke="#102542" stroke-width="0.9"/>
          <path d="M14 38.5 C16.8 41.2, 17.4 43.8, 15.8 45 C15 45.6, 14.4 45.1, 14 44.5 L15.2 48 H12.8 L14 44.5 C13.6 45.1, 13 45.6, 12.2 45 C10.6 43.8, 11.2 41.2, 14 38.5 Z" fill="#FFF3CE" stroke="#1E1308" stroke-width="0.9"/>
          <g fill="#42D888" stroke="#0C2E1B" stroke-width="0.8">
            <circle cx="44" cy="71.6" r="2.2"/>
            <circle cx="41.4" cy="74.4" r="2.2"/>
            <circle cx="46.6" cy="74.4" r="2.2"/>
            <path d="M44 74 L45.3 78.2 H42.7 Z"/>
          </g>
          <circle cx="44" cy="34.5" r="8.6" fill="none" stroke="#24140A" stroke-width="6.2"/>
          <circle cx="44" cy="52.5" r="9.8" fill="none" stroke="#24140A" stroke-width="6.6"/>
          <circle cx="44" cy="34.5" r="8.6" fill="none" stroke="url(#ce-gold)" stroke-width="3.6"/>
          <circle cx="44" cy="52.5" r="9.8" fill="none" stroke="url(#ce-gold)" stroke-width="3.8"/>
          <circle cx="44" cy="43.5" r="2.2" fill="#B8252F"/>
        </svg>
      `;

    case 'old_maid':
      // Old Maid: Velvet-plum Victorian cameo silhouette of the crowned Queen of Spades framed in golden laurel & rosebuds
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="old_maid" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="om-velvet" cx="50%" cy="46%" r="58%">
              <stop offset="0%" stop-color="#7B2F68"/>
              <stop offset="68%" stop-color="#4A173E"/>
              <stop offset="100%" stop-color="#22091D"/>
            </radialGradient>
            <linearGradient id="om-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF2C4"/>
              <stop offset="52%" stop-color="#E4AF46"/>
              <stop offset="100%" stop-color="#8B5812"/>
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="80" height="80" rx="14" fill="#230A1E" stroke="url(#om-gold)" stroke-width="3"/>
          <path d="M20 70 C11 56, 11 36, 22 22 M68 70 C77 56, 77 36, 66 22" fill="none" stroke="url(#om-gold)" stroke-width="2.4" stroke-linecap="round"/>
          <g fill="#E4AF46">
            <ellipse cx="14.5" cy="54" rx="4.5" ry="2.2" transform="rotate(-38 14.5 54)"/>
            <ellipse cx="14" cy="42" rx="4.5" ry="2.2" transform="rotate(-14 14 42)"/>
            <ellipse cx="17.5" cy="30" rx="4.2" ry="2.1" transform="rotate(20 17.5 30)"/>
            <ellipse cx="73.5" cy="54" rx="4.5" ry="2.2" transform="rotate(38 73.5 54)"/>
            <ellipse cx="74" cy="42" rx="4.5" ry="2.2" transform="rotate(14 74 42)"/>
            <ellipse cx="70.5" cy="30" rx="4.2" ry="2.1" transform="rotate(-20 70.5 30)"/>
          </g>
          <ellipse cx="44" cy="48" rx="23" ry="27" fill="url(#om-velvet)" stroke="url(#om-gold)" stroke-width="3.2"/>
          <ellipse cx="44" cy="48" rx="19" ry="23" fill="none" stroke="#FFE9AE" stroke-width="1" stroke-dasharray="2.4 2" opacity="0.72"/>
          <path d="M31 23 L35 10 L41 17.5 L44 8.5 L47 17.5 L53 10 L57 23 Z" fill="url(#om-gold)" stroke="#230A1E" stroke-width="1.5" stroke-linejoin="round"/>
          <circle cx="44" cy="18" r="2" fill="#D9324A"/>
          <path d="M44 29 C50 29, 53.5 33.5, 53 39.5 C52.6 43.2, 50.8 46.2, 48.8 48.2 C51.5 50.4, 54.5 54, 55.5 60.5 H32.5 C33.5 54, 36.5 50.4, 39.2 48.2 C37.2 46.2, 35.4 43.2, 35 39.5 C34.5 33.5, 38 29, 44 29 Z" fill="#FAF0DA" stroke="#230A1E" stroke-width="1.4"/>
          <path d="M44 48.5 C49.5 53.6, 50.5 58.2, 47.4 60.6 C45.8 61.8, 44.6 60.8, 44 59.8 L46 65.5 H42 L44 59.8 C43.4 60.8, 42.2 61.8, 40.6 60.6 C37.5 58.2, 38.5 53.6, 44 48.5 Z" fill="#3B1032" stroke="#FAF0DA" stroke-width="0.9"/>
          <circle cx="34" cy="74" r="4.2" fill="#C92842" stroke="#FFF0C4" stroke-width="1.1"/>
          <circle cx="54" cy="74" r="4.2" fill="#C92842" stroke="#FFF0C4" stroke-width="1.1"/>
          <circle cx="44" cy="76.5" r="4.8" fill="#E03552" stroke="#FFF0C4" stroke-width="1.2"/>
        </svg>
      `;

    case 'gin_rummy':
      // Gin Rummy: Three fanned ivory Royal Flush cards resting on emerald baize beneath a gleaming brass knock bell & gilt clasp
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="gin_rummy" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="gr-baize" cx="50%" cy="48%" r="58%">
              <stop offset="0%" stop-color="#2E8B5B"/>
              <stop offset="68%" stop-color="#175234"/>
              <stop offset="100%" stop-color="#0B2D1C"/>
            </radialGradient>
            <linearGradient id="gr-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF5C8"/>
              <stop offset="52%" stop-color="#E5B043"/>
              <stop offset="100%" stop-color="#8B5A12"/>
            </linearGradient>
            <radialGradient id="gr-bell" cx="38%" cy="32%" r="65%">
              <stop offset="0%" stop-color="#FFF9DC"/>
              <stop offset="45%" stop-color="#E6B248"/>
              <stop offset="100%" stop-color="#7E4F0E"/>
            </radialGradient>
          </defs>
          <rect x="4" y="4" width="80" height="80" rx="14" fill="url(#gr-baize)" stroke="url(#gr-gold)" stroke-width="3.2"/>
          <rect x="9" y="9" width="70" height="70" rx="10" fill="none" stroke="#F6DC94" stroke-width="1" stroke-dasharray="3.5 2.5" opacity="0.62"/>
          <rect x="39.5" y="9.5" width="9" height="4.5" rx="2" fill="url(#gr-gold)" stroke="#23140A" stroke-width="1.2"/>
          <path d="M27 29 C27 17.5, 34.5 13, 44 13 C53.5 13, 61 17.5, 61 29 Z" fill="url(#gr-bell)" stroke="#23140A" stroke-width="1.7"/>
          <path d="M35 18 C38 15.5, 42 15, 45 15.8" fill="none" stroke="#FFFDF2" stroke-width="2" stroke-linecap="round" opacity="0.88"/>
          <rect x="23" y="28.5" width="42" height="5.5" rx="2.5" fill="#462815" stroke="url(#gr-gold)" stroke-width="1.4"/>
          <g transform="rotate(-17 30 62)">
            <rect x="16" y="40" width="24" height="34" rx="3.4" fill="#FAF0DA" stroke="#24140A" stroke-width="1.6"/>
            <path d="M28 50 C31.5 53.5, 32.2 56.5, 30.2 58 C29.1 58.8, 28.4 58.1, 28 57.4 L29.4 61.5 H26.6 L28 57.4 C27.6 58.1, 26.9 58.8, 25.8 58 C23.8 56.5, 24.5 53.5, 28 50 Z" fill="#1C1512"/>
          </g>
          <g transform="rotate(17 58 62)">
            <rect x="48" y="40" width="24" height="34" rx="3.4" fill="#FAF0DA" stroke="#24140A" stroke-width="1.6"/>
            <polygon points="60,50 65,56.5 60,63 55,56.5" fill="#B81D27"/>
          </g>
          <rect x="31" y="38" width="26" height="37" rx="3.8" fill="#FFF8E8" stroke="url(#gr-gold)" stroke-width="2.3"/>
          <path d="M44 62.5 C38 57.8, 35.5 54, 35.5 50.8 C35.5 48.2, 37.5 46.5, 39.8 46.5 C41.5 46.5, 43 47.5, 44 49 C45 47.5, 46.5 46.5, 48.2 46.5 C50.5 46.5, 52.5 48.2, 52.5 50.8 C52.5 54, 50 57.8, 44 62.5 Z" fill="#B81D27"/>
          <rect x="33" y="35" width="22" height="6" rx="2.4" fill="url(#gr-gold)" stroke="#23140A" stroke-width="1.3"/>
          <circle cx="44" cy="38" r="1.6" fill="#1C5D3B"/>
        </svg>
      `;

    case 'hearts':
      // Hearts: Faceted ruby Heart medallion encircled by gilded thorn-filigree, crimson ribbon & subtle Spade shadow
      return `
        <svg class="bookcloth-blade__emblem" data-emblem-id="hearts" viewBox="0 0 88 88" width="84" height="84" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="ht-bg" cx="50%" cy="44%" r="58%">
              <stop offset="0%" stop-color="#5B1420"/>
              <stop offset="68%" stop-color="#2D0910"/>
              <stop offset="100%" stop-color="#140407"/>
            </radialGradient>
            <linearGradient id="ht-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FFF3C6"/>
              <stop offset="52%" stop-color="#E4AF46"/>
              <stop offset="100%" stop-color="#8A5710"/>
            </linearGradient>
            <linearGradient id="ht-ruby" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#FF6878"/>
              <stop offset="45%" stop-color="#C8182C"/>
              <stop offset="100%" stop-color="#6B0816"/>
            </linearGradient>
          </defs>
          <circle cx="44" cy="44" r="40" fill="url(#ht-bg)" stroke="url(#ht-gold)" stroke-width="3.2"/>
          <circle cx="44" cy="44" r="34" fill="none" stroke="url(#ht-gold)" stroke-width="1.4" opacity="0.72"/>
          <path d="M44 10 C56 21, 59 30, 52 36 C48.5 39, 45.8 37, 44 34.5 L48 44 H40 L44 34.5 C42.2 37, 39.5 39, 36 36 C29 30, 32 21, 44 10 Z" fill="#0B0508" opacity="0.62"/>
          <path d="M18 46 C15 30, 26 16, 44 15 C62 16, 73 30, 70 46" fill="none" stroke="url(#ht-gold)" stroke-width="1.8" stroke-linecap="round"/>
          <path d="M21 28 L16 25 M29 19 L27 14 M67 28 L72 25 M59 19 L61 14 M17 42 L12 43 M71 42 L76 43" stroke="#F6D889" stroke-width="1.7" stroke-linecap="round"/>
          <path d="M44 68 C27 56, 20.5 45.5, 20.5 36.2 C20.5 28.8, 26.2 24, 32.8 24 C37.8 24, 41.6 26.8, 44 30.8 C46.4 26.8, 50.2 24, 55.2 24 C61.8 24, 67.5 28.8, 67.5 36.2 C67.5 45.5, 61 56, 44 68 Z" fill="url(#ht-ruby)" stroke="url(#ht-gold)" stroke-width="2.4" stroke-linejoin="round"/>
          <polygon points="44,31 32,26 24,36 44,44" fill="#FF8C98" opacity="0.46"/>
          <polygon points="44,31 56,26 64,36 44,44" fill="#9E0F20" opacity="0.5"/>
          <polygon points="24,36 44,44 44,65" fill="#E3243A" opacity="0.52"/>
          <polygon points="64,36 44,44 44,65" fill="#630714" opacity="0.6"/>
          <polygon points="33,31 37,34 32,39 28.5,35" fill="#FFF7F0" opacity="0.88"/>
          <path d="M16 64 C28 60, 36 69, 44 69 C52 69, 60 60, 72 64 L68 74 C58 71, 51 77, 44 77 C37 77, 30 71, 20 74 Z" fill="#A8182A" stroke="url(#ht-gold)" stroke-width="1.7" stroke-linejoin="round"/>
          <path d="M24 68.5 Q44 74 64 68.5" fill="none" stroke="#FFE6A2" stroke-width="1.1" opacity="0.72"/>
        </svg>
      `;
  }
}

interface StartUtilityTabSpec {
  utilId: 'worlds' | 'partners' | 'rules_daily' | 'audio';
  folioTab: FolioTabId;
  label: string;
  ariaLabel: string;
}

const START_UTILITY_TABS: readonly StartUtilityTabSpec[] = [
  {
    utilId: 'worlds',
    folioTab: 'worlds_decks',
    label: 'Venues',
    ariaLabel: 'Venues, Collector Decks and Table Setup',
  },
  {
    utilId: 'partners',
    folioTab: 'partners',
    label: 'Rivals',
    ariaLabel: 'Choose Seated Parlor Rivals',
  },
  {
    utilId: 'rules_daily',
    folioTab: 'rules_daily',
    label: 'Daily',
    ariaLabel: 'Daily Club Challenge, Rules and Trophies',
  },
  {
    utilId: 'audio',
    folioTab: 'audio',
    label: 'Audio',
    ariaLabel: 'Chamber Score, Table Options and Build Updates',
  },
];

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface StartScreenHubContext {
  worldId: WorldId;
  deckId: DeckId;
  leadPartnerId: MascotId;
  dailyStreak: number;
  featuredGameId?: GameId;
  resumableMatch?: {
    gameId: GameId;
    gameTitle: string;
    sublabel?: string;
  } | null;
  isMusicPaused?: boolean;
  isMasterMuted?: boolean;
}

function renderUtilityIconSvg(utilId: StartUtilityTabSpec['utilId']): string {
  switch (utilId) {
    case 'worlds':
      return `<svg class="start-util-pill__icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="M2.5 12.5l4-3.5 3.5 3 2.5-2 5 4"/><circle cx="13.5" cy="7.5" r="1.2" fill="currentColor"/></svg>`;
    case 'partners':
      return `<svg class="start-util-pill__icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="7" r="3.2"/><path d="M4.2 16.2c.8-3 2.9-4.5 5.8-4.5s5 1.5 5.8 4.5"/></svg>`;
    case 'rules_daily':
      return `<svg class="start-util-pill__icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5l2.2 4.6 5.1.7-3.7 3.6.9 5.1L10 14l-4.5 2.5.9-5.1-3.7-3.6 5.1-.7z"/></svg>`;
    case 'audio':
      return `<svg class="start-util-pill__icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8v4h3.2L11 15.5V4.5L6.7 8H3.5z"/><path d="M14 7.3a4 4 0 0 1 0 5.4M16.2 5.2a7 7 0 0 1 0 9.6"/></svg>`;
  }
}

export function renderStartScreenHub(
  uiRoot: HTMLElement,
  context: StartScreenHubContext,
  callbacks: {
    onSelectGame: (gameId: GameId) => void;
    onQuickDeal?: (gameId: GameId) => void;
    onResumeMatch?: () => void;
    onToggleMute?: () => boolean;
    onToggleMusicPause?: () => boolean;
    onOpenFolio: (tab: FolioTabId) => void;
    onKeyboardFocus?: (cue: KeyboardFocusCue | null) => void;
  },
): void {
  const world = getWorldDef(context.worldId);
  const deck = getDeckDef(context.deckId);
  const leadRival = getMascotDef(context.leadPartnerId);
  const shortRival = leadRival.name
    .replace(/^Captain\s+/i, 'Capt. ')
    .replace(/^Professor\s+/i, 'Prof. ');
  let isMuted = Boolean(context.isMasterMuted);
  let isMusicPaused = Boolean(context.isMusicPaused);

  let featuredGame: StartScreenGameBladeSpec =
    START_SCREEN_BLADES.find((b) => b.id === context.featuredGameId) ?? START_SCREEN_BLADES[0];

  const crestFallback = getCrestFallbackDataUri();
  const crestImgSpec = resolveOfflineSafeImgSrc('./art/crest-the-classics.png', crestFallback);

  const renderUtilButton = (u: StartUtilityTabSpec) => `
    <button
      type="button"
      class="bookcloth-util-tab start-util-pill"
      data-testid="lobby-util-${u.utilId}"
      data-lobby-util="${u.utilId}"
      data-folio-tab="${u.folioTab}"
      data-open-folio="${u.folioTab}"
      aria-label="${esc(u.ariaLabel)}"
      title="${esc(u.ariaLabel)} (${esc(deck.name)})"
    >
      <span class="start-util-pill__plate">
        ${renderUtilityIconSvg(u.utilId)}
        <span class="bookcloth-util-tab__label">${esc(u.label)}</span>
      </span>
    </button>
  `;

  const renderMuteSvg = (muted: boolean) =>
    muted
      ? `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8v4h3.2L10.5 15.5V4.5L6.2 8H3z"/><path d="M13.5 7.5l4 5M17.5 7.5l-4 5"/></svg>`
      : `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8v4h3.2L10.5 15.5V4.5L6.2 8H3z"/><path d="M13.5 7.4a3.8 3.8 0 0 1 0 5.2M15.8 5.2a6.8 6.8 0 0 1 0 9.6"/></svg>`;

  const renderMusicToggleSvg = (paused: boolean) =>
    paused
      ? `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><polygon points="6.5,4.5 15.5,10 6.5,15.5"/></svg>`
      : `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="5.2" y="4.5" width="3.2" height="11" rx="0.8"/><rect x="11.6" y="4.5" width="3.2" height="11" rx="0.8"/></svg>`;

  const microAudioControlsHtml =
    callbacks.onToggleMute || callbacks.onToggleMusicPause
      ? `
        <div class="start-hub__micro-audio" aria-label="Quick Sound Controls">
          ${
            callbacks.onToggleMusicPause
              ? `<button
                   type="button"
                   class="start-micro-icon ${isMusicPaused ? 'is-off' : ''}"
                   data-testid="lobby-music-toggle"
                   aria-pressed="${isMusicPaused ? 'true' : 'false'}"
                   aria-label="${isMusicPaused ? 'Play Music' : 'Pause Music'}"
                   title="${isMusicPaused ? 'Play Music' : 'Pause Music'}"
                 ><span class="start-micro-icon__glyph">${renderMusicToggleSvg(isMusicPaused)}</span></button>`
              : ''
          }
          ${
            callbacks.onToggleMute
              ? `<button
                   type="button"
                   class="start-micro-icon ${isMuted ? 'is-off' : ''}"
                   data-testid="lobby-quick-mute"
                   aria-pressed="${isMuted ? 'true' : 'false'}"
                   aria-label="${isMuted ? 'Unmute Sound' : 'Mute Sound'}"
                   title="${isMuted ? 'Unmute All Sound' : 'Quick Mute'}"
                 ><span class="start-micro-icon__glyph">${renderMuteSvg(isMuted)}</span></button>`
              : ''
          }
        </div>
      `
      : '';

  const resumeBtnHtml =
    context.resumableMatch && callbacks.onResumeMatch
      ? `
        <button
          type="button"
          class="start-hub__resume-btn"
          data-testid="start-resume-btn"
          aria-label="Resume ${esc(context.resumableMatch.gameTitle)}"
        >
          <span>Resume ${esc(context.resumableMatch.gameTitle)} ▸</span>
        </button>
      `
      : '';

  uiRoot.innerHTML = `
    <section class="start-hub start-hub--diorama" aria-label="The Classics Living Diorama Lobby" data-testid="start-screen-hub">
      <h1 class="sr-only">THE CLASSICS — Six Heirloom 3D Parlor Card Games</h1>

      <header class="start-hub__crest-block">
        <img
          class="start-hub__crest-img"
          src="${esc(crestImgSpec.src)}"
          data-fallback-src="${esc(crestFallback)}"
          ${crestImgSpec.deferredOfflineUrl ? `data-offline-src="${esc(crestImgSpec.deferredOfflineUrl)}"` : ''}
          alt="The Classics — Card Club"
          draggable="false"
        />
      </header>

      <div class="start-hub__venue-whisper start-venue-whisper" data-testid="start-venue-whisper">
        <span>${esc(world.name)}</span>
        <span class="start-venue-whisper__dot" aria-hidden="true">•</span>
        <span style="white-space:nowrap;">${esc(shortRival)}</span>
      </div>

      <nav class="start-hub__utilities" aria-label="Club Quick Controls">
        <div class="start-hub__util-group start-hub__util-group--left">
          ${START_UTILITY_TABS.slice(0, 2).map(renderUtilButton).join('')}
        </div>
        <div class="start-hub__util-group start-hub__util-group--right">
          ${START_UTILITY_TABS.slice(2, 4).map(renderUtilButton).join('')}
          ${microAudioControlsHtml}
        </div>
      </nav>

      <div class="start-hub__fan-dock">
        <div class="start-hub__blades-grid start-hub__card-fan" role="list" aria-label="Choose a Card Game to Deal">
          ${START_SCREEN_BLADES.map(
            (b, idx) => `
              <button
                type="button"
                class="bookcloth-blade collector-game-card ${b.id === featuredGame.id ? 'is-featured' : ''}"
                style="--blade-spine:${b.spineHex};--card-glow:${b.accentGlowHex};--fan-tilt:${b.fanTiltDeg}deg;--fan-lift:${b.fanLiftPx}px;--fan-index:${idx};"
                data-testid="lobby-game-${b.id}"
                data-game-id="${b.id}"
                data-select-game="${b.id}"
                data-blade-index="${idx}"
                aria-label="Deal ${esc(b.title)} (${esc(b.seatLabel)})"
              >
                <span class="bookcloth-blade__spine collector-game-card__trim" aria-hidden="true"></span>
                <span class="bookcloth-blade__inner collector-game-card__face">
                  <span class="collector-game-card__frame" aria-hidden="true"></span>
                  <span class="collector-game-card__top">
                    <span class="bookcloth-blade__seats collector-game-card__seats">${esc(b.seatLabel)}</span>
                    <span class="collector-game-card__suit" aria-hidden="true">${b.cornerSuit}</span>
                  </span>
                  <span class="collector-game-card__crest">
                    <span class="collector-game-card__emblem-well">${renderStartBladeEmblemSvg(b.id)}</span>
                  </span>
                  <span class="collector-game-card__bottom">
                    <span class="bookcloth-blade__title collector-game-card__title">${esc(b.title)}</span>
                    <span class="collector-game-card__suit collector-game-card__suit--bottom" aria-hidden="true">${b.cornerSuit}</span>
                  </span>
                </span>
              </button>
            `,
          ).join('')}
        </div>

        <div class="start-hub__action-bar ${resumeBtnHtml ? 'has-resume' : ''}">
          ${resumeBtnHtml}
          <button
            type="button"
            class="start-hub__quick-deal"
            data-testid="start-quick-deal-btn"
            data-quick-deal-game="${featuredGame.id}"
            aria-label="Deal ${esc(featuredGame.title)} immediately"
          >
            <span class="start-hub__quick-deal-label" data-testid="start-quick-deal-label">Deal ${esc(featuredGame.title)} ▸</span>
          </button>
          <button
            type="button"
            class="start-hub__setup-btn"
            data-testid="start-setup-btn"
            aria-label="Configure ${esc(featuredGame.title)} rules and opponents"
          >
            <span>Setup</span>
          </button>
        </div>
      </div>

      <div class="sr-only">
        <button
          type="button"
          data-testid="start-check-updates-btn"
          data-update-status="idle"
          aria-live="polite"
        >
          <span data-testid="start-update-status-label">Check for Updates</span>
        </button>
      </div>
    </section>
  `;

  hydrateOfflineSafeImages(uiRoot);

  const quickDealBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-quick-deal-btn"]');
  const quickDealLbl = uiRoot.querySelector<HTMLElement>('[data-testid="start-quick-deal-label"]');
  const setupBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-setup-btn"]');

  const setFeaturedGame = (gameId: GameId) => {
    const found = START_SCREEN_BLADES.find((b) => b.id === gameId);
    if (!found) return;
    featuredGame = found;
    uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((cardBtn) => {
      cardBtn.classList.toggle('is-featured', cardBtn.dataset.gameId === found.id);
    });
    if (quickDealBtn) {
      quickDealBtn.dataset.quickDealGame = found.id;
      quickDealBtn.setAttribute('aria-label', `Deal ${found.title} immediately`);
    }
    if (quickDealLbl) {
      quickDealLbl.textContent = `Deal ${found.title} ▸`;
    }
    if (setupBtn) {
      setupBtn.setAttribute('aria-label', `Configure ${found.title} rules and opponents`);
    }
  };

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-game-id]').forEach((btn) => {
    const gameId = btn.dataset.gameId as GameId;
    let flickStartY: number | null = null;
    let flickTriggered = false;
    btn.addEventListener('pointerenter', () => setFeaturedGame(gameId));
    btn.addEventListener('pointerdown', (e) => {
      flickStartY = e.clientY;
      flickTriggered = false;
      setFeaturedGame(gameId);
    });
    btn.addEventListener('pointerup', (e) => {
      if (flickStartY !== null && flickStartY - e.clientY >= 32) {
        flickTriggered = true;
        (callbacks.onQuickDeal ?? callbacks.onSelectGame)(gameId);
      }
      flickStartY = null;
    });
    btn.addEventListener('pointercancel', () => {
      flickStartY = null;
      flickTriggered = false;
    });
    btn.addEventListener('click', () => {
      if (flickTriggered) {
        flickTriggered = false;
        return;
      }
      setFeaturedGame(gameId);
      callbacks.onSelectGame(gameId);
    });
    btn.addEventListener('focus', () => {
      setFeaturedGame(gameId);
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: `Deal ${gameId}`,
        lobbyAction: { kind: 'game', gameId },
      });
    });
    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  quickDealBtn?.addEventListener('click', () => {
    (callbacks.onQuickDeal ?? callbacks.onSelectGame)(featuredGame.id);
  });

  setupBtn?.addEventListener('click', () => {
    callbacks.onSelectGame(featuredGame.id);
  });

  uiRoot.querySelector('[data-testid="start-resume-btn"]')?.addEventListener('click', () => {
    callbacks.onResumeMatch?.();
  });

  const muteBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="lobby-quick-mute"]');
  muteBtn?.addEventListener('click', () => {
    if (!callbacks.onToggleMute) return;
    isMuted = callbacks.onToggleMute();
    muteBtn.classList.toggle('is-off', isMuted);
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute Sound' : 'Mute Sound');
    muteBtn.title = isMuted ? 'Unmute All Sound' : 'Quick Mute';
    const glyph = muteBtn.querySelector('.start-micro-icon__glyph');
    if (glyph) glyph.innerHTML = renderMuteSvg(isMuted);
  });

  const musicBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="lobby-music-toggle"]');
  musicBtn?.addEventListener('click', () => {
    if (!callbacks.onToggleMusicPause) return;
    isMusicPaused = callbacks.onToggleMusicPause();
    musicBtn.classList.toggle('is-off', isMusicPaused);
    musicBtn.setAttribute('aria-pressed', isMusicPaused ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', isMusicPaused ? 'Play Music' : 'Pause Music');
    musicBtn.title = isMusicPaused ? 'Play Music' : 'Pause Music';
    const glyph = musicBtn.querySelector('.start-micro-icon__glyph');
    if (glyph) glyph.innerHTML = renderMusicToggleSvg(isMusicPaused);
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-folio-tab]').forEach((btn) => {
    const utilityId = (btn.dataset.lobbyUtil ?? 'rules_daily') as
      | 'worlds'
      | 'partners'
      | 'rules_daily'
      | 'audio';
    const folioTab = btn.dataset.folioTab as FolioTabId;
    btn.addEventListener('click', () => {
      callbacks.onOpenFolio(folioTab);
    });
    btn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: btn.textContent?.trim() ?? utilityId,
        lobbyAction: { kind: 'utility', utilityId },
      });
    });
    btn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  });

  const updateBtn = uiRoot.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]');
  const updateLbl = uiRoot.querySelector<HTMLElement>('[data-testid="start-update-status-label"]');
  let updateReadyToApply = false;
  let checkingUpdate = false;

  if (updateBtn && updateLbl) {
    updateBtn.addEventListener('click', async () => {
      if (checkingUpdate) return;
      if (updateReadyToApply) {
        checkingUpdate = true;
        await applyAppUpdate();
        return;
      }
      checkingUpdate = true;
      updateLbl.textContent = 'Checking Build…';
      try {
        const res = await checkForAppUpdate('./version.json');
        updateBtn.dataset.updateStatus = res.status;
        if (res.status === 'update_available') {
          updateReadyToApply = true;
          updateLbl.textContent = `Apply Update • Build ${res.remoteBuildId ?? res.currentBuildId}`;
        } else if (res.status === 'up_to_date') {
          updateReadyToApply = false;
          updateLbl.textContent = `Up to date • Build ${res.currentBuildId}`;
        } else {
          updateReadyToApply = false;
          updateLbl.textContent = `Offline • Build ${res.currentBuildId}`;
        }
      } finally {
        checkingUpdate = false;
      }
    });
    updateBtn.addEventListener('focus', () => {
      callbacks.onKeyboardFocus?.({
        scope: 'lobby',
        label: updateLbl.textContent?.trim() ?? 'Check for Updates',
        lobbyAction: { kind: 'utility', utilityId: 'audio' },
      });
    });
    updateBtn.addEventListener('blur', () => callbacks.onKeyboardFocus?.(null));
  }
}
