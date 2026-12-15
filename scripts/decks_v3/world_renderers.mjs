/**
 * Classic Card Games — V3 Bespoke Per-World Card Renderers (ZERO Shared Template!)
 * Every single one of the 10 decks has its own dedicated layout, index typography/scale,
 * custom pip artistry, and physical surface design.
 * Illustrated Card Backs, Court Portraits, and Monumental Aces of Spades plug cleanly into
 * dedicated transparent/masked artwork slots (NEVER faked with crude SVG crowns or circles!).
 */

import { PIP_LAYOUTS, rankLabel } from './deck_worlds.mjs';

export const CARD_W = 700;
export const CARD_H = 980;
export const CORNER_R = Math.round(CARD_W * 0.0560345); // 39px matching 3D Three.js mesh

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function classicSuitPath(suit, k) {
  if (suit === 'spades') {
    return `M 0 ${(-0.96*k).toFixed(1)} C ${(0.98*k).toFixed(1)} ${(-0.14*k).toFixed(1)} ${(0.96*k).toFixed(1)} ${(0.56*k).toFixed(1)} ${(0.44*k).toFixed(1)} ${(0.56*k).toFixed(1)} C ${(0.22*k).toFixed(1)} ${(0.56*k).toFixed(1)} ${(0.11*k).toFixed(1)} ${(0.42*k).toFixed(1)} ${(0.08*k).toFixed(1)} ${(0.31*k).toFixed(1)} C ${(0.12*k).toFixed(1)} ${(0.64*k).toFixed(1)} ${(0.24*k).toFixed(1)} ${(0.84*k).toFixed(1)} ${(0.35*k).toFixed(1)} ${(0.95*k).toFixed(1)} L ${(-0.35*k).toFixed(1)} ${(0.95*k).toFixed(1)} C ${(-0.24*k).toFixed(1)} ${(0.84*k).toFixed(1)} ${(-0.12*k).toFixed(1)} ${(0.64*k).toFixed(1)} ${(-0.08*k).toFixed(1)} ${(0.31*k).toFixed(1)} C ${(-0.11*k).toFixed(1)} ${(0.42*k).toFixed(1)} ${(-0.22*k).toFixed(1)} ${(0.56*k).toFixed(1)} ${(-0.44*k).toFixed(1)} ${(0.56*k).toFixed(1)} C ${(-0.96*k).toFixed(1)} ${(0.56*k).toFixed(1)} ${(-0.98*k).toFixed(1)} ${(-0.14*k).toFixed(1)} 0 ${(-0.96*k).toFixed(1)} Z`;
  }
  if (suit === 'hearts') {
    return `M 0 ${(0.92*k).toFixed(1)} C ${(-1.06*k).toFixed(1)} ${(0.18*k).toFixed(1)} ${(-1.00*k).toFixed(1)} ${(-0.84*k).toFixed(1)} ${(-0.46*k).toFixed(1)} ${(-0.84*k).toFixed(1)} C ${(-0.16*k).toFixed(1)} ${(-0.84*k).toFixed(1)} 0 ${(-0.54*k).toFixed(1)} 0 ${(-0.34*k).toFixed(1)} C 0 ${(-0.54*k).toFixed(1)} ${(0.16*k).toFixed(1)} ${(-0.84*k).toFixed(1)} ${(0.46*k).toFixed(1)} ${(-0.84*k).toFixed(1)} C ${(1.00*k).toFixed(1)} ${(-0.84*k).toFixed(1)} ${(1.06*k).toFixed(1)} ${(0.18*k).toFixed(1)} 0 ${(0.92*k).toFixed(1)} Z`;
  }
  if (suit === 'diamonds') {
    return `M 0 ${(-0.98*k).toFixed(1)} Q ${(0.36*k).toFixed(1)} ${(-0.34*k).toFixed(1)} ${(0.82*k).toFixed(1)} 0 Q ${(0.36*k).toFixed(1)} ${(0.34*k).toFixed(1)} 0 ${(0.98*k).toFixed(1)} Q ${(-0.36*k).toFixed(1)} ${(0.34*k).toFixed(1)} ${(-0.82*k).toFixed(1)} 0 Q ${(-0.36*k).toFixed(1)} ${(-0.34*k).toFixed(1)} 0 ${(-0.98*k).toFixed(1)} Z`;
  }
  // Clubs unified single closed path for crisp outlining & hatching
  const r = k;
  return `M 0 ${(-0.86*r).toFixed(1)} C ${(0.28*r).toFixed(1)} ${(-0.86*r).toFixed(1)} ${(0.42*r).toFixed(1)} ${(-0.62*r).toFixed(1)} ${(0.34*r).toFixed(1)} ${(-0.36*r).toFixed(1)} C ${(0.56*r).toFixed(1)} ${(-0.44*r).toFixed(1)} ${(0.86*r).toFixed(1)} ${(-0.22*r).toFixed(1)} ${(0.86*r).toFixed(1)} ${(0.10*r).toFixed(1)} C ${(0.86*r).toFixed(1)} ${(0.42*r).toFixed(1)} ${(0.56*r).toFixed(1)} ${(0.56*r).toFixed(1)} ${(0.26*r).toFixed(1)} ${(0.40*r).toFixed(1)} C ${(0.18*r).toFixed(1)} ${(0.36*r).toFixed(1)} ${(0.12*r).toFixed(1)} ${(0.32*r).toFixed(1)} ${(0.10*r).toFixed(1)} ${(0.28*r).toFixed(1)} C ${(0.13*r).toFixed(1)} ${(0.60*r).toFixed(1)} ${(0.24*r).toFixed(1)} ${(0.82*r).toFixed(1)} ${(0.35*r).toFixed(1)} ${(0.95*r).toFixed(1)} L ${(-0.35*r).toFixed(1)} ${(0.95*r).toFixed(1)} C ${(-0.24*r).toFixed(1)} ${(0.82*r).toFixed(1)} ${(-0.13*r).toFixed(1)} ${(0.60*r).toFixed(1)} ${(-0.10*r).toFixed(1)} ${(0.28*r).toFixed(1)} C ${(-0.12*r).toFixed(1)} ${(0.32*r).toFixed(1)} ${(-0.18*r).toFixed(1)} ${(0.36*r).toFixed(1)} ${(-0.26*r).toFixed(1)} ${(0.40*r).toFixed(1)} C ${(-0.56*r).toFixed(1)} ${(0.56*r).toFixed(1)} ${(-0.86*r).toFixed(1)} ${(0.42*r).toFixed(1)} ${(-0.86*r).toFixed(1)} ${(0.10*r).toFixed(1)} C ${(-0.86*r).toFixed(1)} ${(-0.22*r).toFixed(1)} ${(-0.56*r).toFixed(1)} ${(-0.44*r).toFixed(1)} ${(-0.34*r).toFixed(1)} ${(-0.36*r).toFixed(1)} C ${(-0.42*r).toFixed(1)} ${(-0.62*r).toFixed(1)} ${(-0.28*r).toFixed(1)} ${(-0.86*r).toFixed(1)} 0 ${(-0.86*r).toFixed(1)} Z`;
}

/**
 * 10 RADICALLY DIFFERENT PIP STYLES (NO TWO DECKS SHARE PIP ARTISTRY)
 */
export function buildWorldPip(deck, suit, cx, cy, r, inverted = false, mini = false) {
  const ink = deck.suitInks[suit];
  const tx = `translate(${cx.toFixed(1)},${cy.toFixed(1)})${inverted ? ' rotate(180)' : ''}`;
  const path = classicSuitPath(suit, r);
  const id = deck.id;

  if (id === 'vegas_jumbo_1974') {
    // Bold, chunky, zero-fuss high-velocity Las Vegas Casino Jumbo pip
    return `<g transform="${tx}"><path d="${path}" fill="${ink}"/></g>`;
  }

  if (id === 'pulp_comic_1962') {
    // 1962 Pop-Art Comic pip: hard black ink shadow offset + thick 4px comic outline + bright halftone highlight!
    const off = mini ? 2.5 : 6;
    const sw = mini ? 2.2 : 4.5;
    const hiColor = suit === 'hearts' || suit === 'diamonds' ? '#FFD600' : '#009FE3';
    return `<g transform="${tx}">
      <path d="${path}" transform="translate(${off},${off})" fill="#111111"/>
      <path d="${path}" fill="${ink}" stroke="#111111" stroke-width="${sw}" stroke-linejoin="round"/>
      ${!mini ? `<circle cx="${(-0.24*r).toFixed(1)}" cy="${(-0.22*r).toFixed(1)}" r="${(0.16*r).toFixed(1)}" fill="${hiColor}"/>` : ''}
    </g>`;
  }

  if (id === 'sailor_tattoo_flash') {
    // Old-school Sailor Jerry tattoo flash pip: heavy black needle outline + warm gold flash center star
    const sw = mini ? 2.2 : 5.0;
    const inner = !mini
      ? `<polygon points="0,${(-0.34*r).toFixed(1)} ${(0.10*r).toFixed(1)},${(-0.10*r).toFixed(1)} ${(0.34*r).toFixed(1)},0 ${(0.10*r).toFixed(1)},${(0.10*r).toFixed(1)} 0,${(0.34*r).toFixed(1)} ${(-0.10*r).toFixed(1)},${(0.10*r).toFixed(1)} ${(-0.34*r).toFixed(1)},0 ${(-0.10*r).toFixed(1)},${(-0.10*r).toFixed(1)}" fill="${deck.accentColor}" stroke="#161412" stroke-width="1.6"/>`
      : '';
    return `<g transform="${tx}">
      <path d="${path}" fill="${ink}" stroke="#161412" stroke-width="${sw}" stroke-linejoin="round"/>
      ${inner}
    </g>`;
  }

  if (id === 'shibuya_arcade_1989') {
    // Glowing 4-Color Electric Neon Glass Tube pip with white-hot plasma core!
    const swOuter = mini ? 4.5 : 10.5;
    const swCore = mini ? 1.8 : 3.2;
    return `<g transform="${tx}">
      <path d="${path}" fill="${ink}" opacity="0.22"/>
      <path d="${path}" fill="none" stroke="${ink}" stroke-width="${swOuter}" opacity="0.38" stroke-linejoin="round"/>
      <path d="${path}" fill="none" stroke="${ink}" stroke-width="${mini ? 2.6 : 5.4}" stroke-linejoin="round"/>
      <path d="${path}" fill="none" stroke="#FFFFFF" stroke-width="${swCore}" opacity="0.92" stroke-linejoin="round"/>
    </g>`;
  }

  if (id === 'oaxaca_loteria_folk') {
    // Hand-carved Mexican Lotería folk linocut pip with bright marigold/turquoise floral inner stamp
    const innerCol = suit === 'hearts' || suit === 'diamonds' ? '#F08A1A' : '#008791';
    const sw = mini ? 1.8 : 3.2;
    return `<g transform="${tx}">
      <path d="${path}" fill="${ink}" stroke="#1A2456" stroke-width="${sw}"/>
      ${!mini ? `
        <circle cx="0" cy="${suit === 'spades' ? (-0.06*r).toFixed(1) : '0'}" r="${(0.28*r).toFixed(1)}" fill="${innerCol}"/>
        <circle cx="0" cy="${suit === 'spades' ? (-0.06*r).toFixed(1) : '0'}" r="${(0.12*r).toFixed(1)}" fill="${deck.stockBg}"/>
      ` : ''}
    </g>`;
  }

  if (id === 'edo_ukiyoe_woodblock') {
    // Carved Japanese woodblock pip with subtle sumi-ink inner wave-crest cutout
    const sy = suit === 'spades' ? -0.05 * r : 0;
    return `<g transform="${tx}">
      <path d="${path}" fill="${ink}"/>
      ${!mini ? `
        <path d="M ${(-0.34*r).toFixed(1)},${(sy+0.12*r).toFixed(1)} Q 0,${(sy-0.28*r).toFixed(1)} ${(0.34*r).toFixed(1)},${(sy+0.12*r).toFixed(1)}" fill="none" stroke="${deck.stockBg}" stroke-width="${(0.09*r).toFixed(1)}" stroke-linecap="round"/>
        <circle cx="0" cy="${(sy+0.14*r).toFixed(1)}" r="${(0.09*r).toFixed(1)}" fill="${deck.stockBg}"/>
      ` : ''}
    </g>`;
  }

  if (id === 'cyanotype_blueprint_1958') {
    // Authentic 1958 Technical Drafting Blueprint pip: crisp chalk-white / luminous coral-vermilion CAD drafting (>= 5.5:1 contrast!)
    const isRed = suit === 'hearts' || suit === 'diamonds';
    const sw = mini ? 2.4 : (isRed ? 6.2 : 3.8);
    if (mini) {
      return `<g transform="${tx}"><path d="${path}" fill="${ink}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/></g>`;
    }
    const hatchId = `bpHatch_${suit}_${Math.round(cx)}_${Math.round(cy)}`;
    return `<g transform="${tx}">
      <defs>
        <clipPath id="${hatchId}"><path d="${path}"/></clipPath>
      </defs>
      <path d="${path}" fill="${isRed ? '#FF806E' : ink}" opacity="${isRed ? '0.82' : '0.24'}"/>
      <g clip-path="url(#${hatchId})">
        ${Array.from({length: 13}, (_, i) => {
          const d = (i - 6) * (r * 0.26);
          return `<line x1="${(-r*1.2).toFixed(1)}" y1="${(d - r).toFixed(1)}" x2="${(r*1.2).toFixed(1)}" y2="${(d + r).toFixed(1)}" stroke="${isRed ? '#FFD2C6' : ink}" stroke-width="${isRed ? '2.4' : '2.0'}" opacity="${isRed ? '0.68' : '0.76'}"/>`;
        }).join('')}
      </g>
      <path d="${path}" fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round"/>
      <!-- Precision technical centerlines -->
      <line x1="${(-r*1.12).toFixed(1)}" y1="0" x2="${(r*1.12).toFixed(1)}" y2="0" stroke="${ink}" stroke-width="1.4" stroke-dasharray="6 4" opacity="0.72"/>
      <line x1="0" y1="${(-r*1.15).toFixed(1)}" x2="0" y2="${(r*1.15).toFixed(1)}" stroke="${ink}" stroke-width="1.4" stroke-dasharray="6 4" opacity="0.72"/>
    </g>`;
  }

  if (id === 'risograph_garden_1972') {
    // 1972 Marimekko / Charley Harper Risograph pip: tactile 2-ink slightly offset screenprint misregistration!
    const overCol = suit === 'hearts' || suit === 'diamonds' ? '#E89F17' : '#3AB5A5';
    const dx = mini ? 1.8 : 5.5;
    const dy = mini ? -1.4 : -4.0;
    return `<g transform="${tx}">
      <path d="${path}" transform="translate(${dx},${dy})" fill="${overCol}" opacity="0.58"/>
      <path d="${path}" fill="${ink}" opacity="0.95"/>
      ${!mini ? `<circle cx="0" cy="${suit === 'spades' ? (-0.08*r).toFixed(1) : '0'}" r="${(0.18*r).toFixed(1)}" fill="${deck.stockBg}"/>` : ''}
    </g>`;
  }

  if (id === 'mucha_nouveau_1898') {
    // 1898 Alphonse Mucha Art Nouveau sinuous organic pastel-outlined pip
    const sw = mini ? 1.8 : 3.0;
    const wash = suit === 'hearts' || suit === 'diamonds' ? '#E8B8B0' : '#B7C7B4';
    return `<g transform="${tx}">
      <path d="${path}" fill="${ink}" stroke="#2E3B33" stroke-width="${sw}"/>
      ${!mini ? `<path d="${classicSuitPath(suit, r * 0.56)}" fill="${wash}" opacity="0.72"/>` : ''}
    </g>`;
  }

  // House of Ten Cast — warm storybook scalloped pip
  return `<g transform="${tx}">
    <path d="${path}" fill="${ink}"/>
    ${!mini ? `<circle cx="${(-0.20*r).toFixed(1)}" cy="${(-0.20*r).toFixed(1)}" r="${(0.11*r).toFixed(1)}" fill="#F7DF9C" opacity="0.78"/>` : ''}
  </g>`;
}

/**
 * 10 RADICALLY DIFFERENT FACE FRAMES & CORNER INDEX SYSTEMS
 * Includes TRUE MASSIVE CASINO JUMBO INDICES (Vegas, Shibuya Neon, Blueprint Stencil, Risograph Modern)!
 */
function buildWorldBackgroundAndIndices(deck, suit, rank, isCourt) {
  const id = deck.id;
  const ink = deck.suitInks[suit];
  const label = rankLabel(rank);
  const isTen = label === '10';

  // Helper to mirror any corner block 180° onto bottom-right
  const mirrorCorner = (svgCorner) =>
    `<g>${svgCorner}</g><g transform="rotate(180 ${CARD_W/2} ${CARD_H/2})">${svgCorner}</g>`;

  // 1. VEGAS STRIP JUMBO '74 — MASSIVE 144px TRUE CASINO JUMBO INDEX + WIDE OPEN CASINO FACE!
  if (id === 'vegas_jumbo_1974') {
    const scale10 = isTen ? ' transform="translate(86, 152) scale(0.70, 1) translate(-86, -152)"' : '';
    const corner = `
      <g${scale10}>
        <text x="86" y="152" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 136 : 144}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 86, 224, 44, false, true)}
      <!-- Crisp 4-corner poker squeeze mini-index -->
      <text x="634" y="88" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="44" fill="${ink}" opacity="0.9">${label}</text>
      ${buildWorldPip(deck, suit, 634, 118, 16, false, true)}`;
    const courtFrame = isCourt
      ? `<rect x="172" y="128" width="356" height="724" rx="8" fill="none" stroke="${deck.accentColor}" stroke-width="5"/><rect x="180" y="136" width="340" height="708" rx="4" fill="none" stroke="${ink}" stroke-width="2"/>`
      : ''; // ZERO boxy rectangle on Vegas Jumbo number cards — pure wide-open casino face!
    return { bg: courtFrame, indices: mirrorCorner(corner), pipBox: { x: 184, y: 122, w: 332, h: 736 } };
  }

  // 2. 1962 GOLDEN-AGE PULP COMIC — HEAVY HAND-INKED COMIC PANEL + YELLOW CAPTION CORNER BOXES!
  if (id === 'pulp_comic_1962') {
    const scale10 = isTen ? ' transform="translate(84, 126) scale(0.70, 1) translate(-84, -126)"' : '';
    const bg = `
      <!-- Bold cyan/red vintage comic page accent margins -->
      <rect x="22" y="22" width="${CARD_W - 44}" height="${CARD_H - 44}" rx="18" fill="none" stroke="#111111" stroke-width="7"/>
      <rect x="34" y="34" width="${CARD_W - 68}" height="${CARD_H - 68}" rx="12" fill="none" stroke="${deck.secondaryColor}" stroke-width="4" opacity="0.55"/>
      <!-- Heavy ink central comic panel (transparent interior on Courts/Aces so real comic art shines through!) -->
      <rect x="164" y="136" width="372" height="708" fill="${isCourt ? 'none' : '#FAF0CD'}" stroke="#111111" stroke-width="6.5"/>
      <rect x="172" y="144" width="372" height="708" fill="none" stroke="#111111" stroke-width="3" opacity="0.22"/>`;
    const corner = `
      <!-- Bright comic-yellow corner caption box with heavy black offset shadow! -->
      <rect x="36" y="36" width="108" height="202" fill="#111111"/>
      <rect x="28" y="28" width="108" height="202" fill="${deck.accentColor}" stroke="#111111" stroke-width="5.5"/>
      <g${scale10}>
        <text x="84" y="126" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 100 : 108}" fill="${ink}" stroke="#111111" stroke-width="2.5">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 82, 184, 32, false, true)}
      <!-- Top-right comic squeeze bubble -->
      <rect x="602" y="34" width="64" height="96" fill="${deck.accentColor}" stroke="#111111" stroke-width="3.5"/>
      <text x="634" y="80" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="42" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 634, 108, 14, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 174, y: 146, w: 352, h: 688 } };
  }

  // 3. 1950s SAILOR TATTOO FLASH — HAND-PAINTED SCROLL BANNERS & TATTOO STARS ON BUFF PARCHMENT!
  if (id === 'sailor_tattoo_flash') {
    const bg = `
      <rect x="26" y="26" width="${CARD_W - 52}" height="${CARD_H - 52}" rx="20" fill="none" stroke="#161412" stroke-width="5.5"/>
      <rect x="38" y="38" width="${CARD_W - 76}" height="${CARD_H - 76}" rx="14" fill="none" stroke="${deck.secondaryColor}" stroke-width="2.5"/>
      ${isCourt ? `<rect x="152" y="128" width="396" height="724" rx="14" fill="none" stroke="#161412" stroke-width="5"/>` : ''}
      <!-- Traditional 4-point nautical flash stars in side margins -->
      ${[340, 490, 640].map(y => `
        <polygon points="56,${y-12} 60,${y-4} 68,${y} 60,${y+4} 56,${y+12} 52,${y+4} 44,${y} 52,${y-4}" fill="#161412"/>
        <polygon points="${CARD_W-56},${y-12} ${CARD_W-52},${y-4} ${CARD_W-44},${y} ${CARD_W-52},${y+4} ${CARD_W-56},${y+12} ${CARD_W-60},${y+4} ${CARD_W-68},${y} ${CARD_W-60},${y-4}" fill="#161412"/>
      `).join('')}`;
    const scale10 = isTen ? ' transform="translate(84, 134) scale(0.78, 1) translate(-84, -134)"' : '';
    const corner = `
      <!-- Traditional curled tattoo flash ribbon behind corner rank -->
      <path d="M 38,44 Q 84,32 132,44 L 128,144 Q 84,134 42,144 Z" fill="${deck.accentColor}" stroke="#161412" stroke-width="4"/>
      <g${scale10}>
        <text x="84" y="130" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="${isTen ? 104 : 114}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 84, 194, 34, false, true)}
      <text x="630" y="92" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="48" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 630, 122, 16, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 162, y: 132, w: 376, h: 716 } };
  }

  // 4. SHIBUYA 1989 SYNTH-ARCADE — MIDNIGHT-VIOLET CRT + 4-COLOR ELECTRIC NEON + JUMBO ARCADE SCOREBOARD!
  if (id === 'shibuya_arcade_1989') {
    // Subtle synthwave perspective horizon lines across dark violet CRT
    const grid = [];
    for (let y = 80; y < CARD_H; y += 60) {
      grid.push(`<line x1="20" y1="${y}" x2="${CARD_W - 20}" y2="${y}" stroke="#FF3D9A" stroke-width="1" opacity="0.14"/>`);
    }
    for (let x = 70; x < CARD_W; x += 70) {
      grid.push(`<line x1="${x}" y1="20" x2="${x}" y2="${CARD_H - 20}" stroke="#3DF5FF" stroke-width="1" opacity="0.12"/>`);
    }
    const bg = `
      ${grid.join('')}
      <!-- Beveled neon arcade bezel -->
      <polygon points="48,22 ${CARD_W-48},22 ${CARD_W-22},48 ${CARD_W-22},${CARD_H-48} ${CARD_W-48},${CARD_H-22} 48,${CARD_H-22} 22,${CARD_H-48} 22,48" fill="none" stroke="${ink}" stroke-width="3.5" opacity="0.72"/>
      ${isCourt ? `<rect x="166" y="132" width="368" height="716" fill="none" stroke="${ink}" stroke-width="4"/><rect x="166" y="132" width="368" height="716" fill="none" stroke="#FFFFFF" stroke-width="1.2" opacity="0.8"/>` : ''}`;
    const scale10 = isTen ? ' transform="translate(86, 152) scale(0.76, 1) translate(-86, -152)"' : '';
    const corner = `
      <!-- Glowing Arcade JUMBO Index -->
      <g${scale10}>
        <text x="86" y="152" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 132 : 142}" fill="${ink}" opacity="0.35" stroke="${ink}" stroke-width="10">${label}</text>
        <text x="86" y="152" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 132 : 142}" fill="${ink}" stroke="#FFFFFF" stroke-width="1.8">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 86, 224, 40, false, true)}
      <text x="632" y="92" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="48" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 632, 124, 16, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 178, y: 126, w: 344, h: 728 } };
  }

  // 5. OAXACA LOTERÍA WOODCUT — VIBRANT HAND-PAINTED FOLK COLOR BLOCKS & NUMBERED LOTERÍA CORNERS!
  if (id === 'oaxaca_loteria_folk') {
    const bg = `
      <!-- Multi-color Oaxaca folk border tiles -->
      <rect x="20" y="20" width="${CARD_W - 40}" height="${CARD_H - 40}" rx="16" fill="none" stroke="#1A2456" stroke-width="6"/>
      <rect x="30" y="30" width="${CARD_W - 60}" height="${CARD_H - 60}" rx="12" fill="none" stroke="#F08A1A" stroke-width="5"/>
      <rect x="38" y="38" width="${CARD_W - 76}" height="${CARD_H - 76}" rx="8" fill="none" stroke="#008791" stroke-width="3"/>
      <!-- Folk corner floral triangles -->
      <polygon points="38,38 158,38 38,158" fill="#F08A1A" opacity="0.22"/>
      <polygon points="${CARD_W-38},38 ${CARD_W-158},38 ${CARD_W-38},158" fill="#008791" opacity="0.22"/>
      <polygon points="38,${CARD_H-38} 158,${CARD_H-38} 38,${CARD_H-158}" fill="#008791" opacity="0.22"/>
      <polygon points="${CARD_W-38},${CARD_H-38} ${CARD_W-158},${CARD_H-38} ${CARD_W-38},${CARD_H-158}" fill="#F08A1A" opacity="0.22"/>
      ${isCourt ? `<rect x="156" y="132" width="388" height="716" fill="none" stroke="#D4264E" stroke-width="5"/>` : ''}`;
    const scale10 = isTen ? ' transform="translate(88, 134) scale(0.72, 1) translate(-88, -134)"' : '';
    const corner = `
      <g${scale10}>
        <text x="88" y="134" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 104 : 112}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 88, 196, 36, false, true)}
      <!-- Authentic Loteria numbered top-right badge -->
      <rect x="596" y="46" width="60" height="78" rx="8" fill="#F08A1A" stroke="#1A2456" stroke-width="3"/>
      <text x="626" y="88" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="38" fill="#FFF8EA">${label}</text>
      ${buildWorldPip(deck, suit, 626, 109, 12, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 168, y: 138, w: 364, h: 704 } };
  }

  // 6. EDO UKIYO-E WOODBLOCK — VERTICAL CARTOUCHE & VERMILION ARTIST HANKO SEAL!
  if (id === 'edo_ukiyoe_woodblock') {
    const bg = `
      <rect x="28" y="28" width="${CARD_W - 56}" height="${CARD_H - 56}" fill="none" stroke="#163557" stroke-width="5"/>
      <rect x="38" y="38" width="${CARD_W - 76}" height="${CARD_H - 76}" fill="none" stroke="#163557" stroke-width="1.6"/>
      ${isCourt ? `<rect x="158" y="134" width="384" height="712" fill="none" stroke="#163557" stroke-width="4.5"/>` : ''}
      <!-- Vermilion Japanese artist hanko stamp along left woodblock edge -->
      <rect x="48" y="446" width="38" height="88" rx="4" fill="#C73422" opacity="0.88"/>
      <rect x="53" y="451" width="28" height="78" fill="none" stroke="#F1E6CE" stroke-width="2"/>
      <line x1="67" y1="458" x2="67" y2="522" stroke="#F1E6CE" stroke-width="2.5"/>
      <line x1="57" y1="478" x2="77" y2="478" stroke="#F1E6CE" stroke-width="2.5"/>
      <line x1="57" y1="502" x2="77" y2="502" stroke="#F1E6CE" stroke-width="2.5"/>`;
    const scale10 = isTen ? ' transform="translate(90, 134) scale(0.76, 1) translate(-90, -134)"' : '';
    const corner = `
      <!-- Traditional Japanese Ukiyo-e vertical title cartouche around corner index -->
      <rect x="46" y="46" width="88" height="196" fill="#FAF2DF" stroke="#163557" stroke-width="3.2"/>
      <g${scale10}>
        <text x="90" y="134" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="${isTen ? 104 : 112}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 90, 194, 34, false, true)}
      <text x="626" y="96" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="48" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 626, 126, 16, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 168, y: 138, w: 364, h: 704 } };
  }

  // 7. 1958 CYANOTYPE BLUEPRINT — DEEP PRUSSIAN BLUE STOCK + CHALK-WHITE TECHNICAL CAD DRAFTING + STENCIL JUMBO!
  if (id === 'cyanotype_blueprint_1958') {
    // Authentic engineering graph paper grid (major 70px & minor 17.5px lines)
    const grid = [];
    for (let x = 0; x <= CARD_W; x += 35) {
      const maj = x % 140 === 0;
      grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${CARD_H}" stroke="#FFFFFF" stroke-width="${maj ? 1.1 : 0.5}" opacity="${maj ? 0.24 : 0.11}"/>`);
    }
    for (let y = 0; y <= CARD_H; y += 35) {
      const maj = y % 140 === 0;
      grid.push(`<line x1="0" y1="${y}" x2="${CARD_W}" y2="${y}" stroke="#FFFFFF" stroke-width="${maj ? 1.1 : 0.5}" opacity="${maj ? 0.24 : 0.11}"/>`);
    }
    const bg = `
      ${grid.join('')}
      <!-- Technical CAD Sheet Border + Dimension Arrows -->
      <rect x="20" y="20" width="${CARD_W - 40}" height="${CARD_H - 40}" rx="18" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.82"/>
      <rect x="28" y="28" width="${CARD_W - 56}" height="${CARD_H - 56}" rx="12" fill="none" stroke="#8ED0FF" stroke-width="1.2" opacity="0.65"/>
      <!-- Precision dimension callout across top & bottom -->
      <line x1="185" y1="54" x2="515" y2="54" stroke="#8ED0FF" stroke-width="1.4" opacity="0.75"/>
      <line x1="185" y1="44" x2="185" y2="64" stroke="#8ED0FF" stroke-width="1.4" opacity="0.75"/>
      <line x1="515" y1="44" x2="515" y2="64" stroke="#8ED0FF" stroke-width="1.4" opacity="0.75"/>
      <rect x="286" y="42" width="128" height="24" fill="${deck.stockBg}"/>
      <text x="350" y="59" text-anchor="middle" font-family="Consolas, monospace" font-size="15" font-weight="700" fill="#B8E4FF" letter-spacing="1.5">63.5mm x 88.9mm</text>
      <text x="350" y="942" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="700" fill="#8ED0FF" letter-spacing="2">DWG NO. 1958-${esc(suit.slice(0,1).toUpperCase())}${esc(label)}  •  SCALE 1:1</text>
      ${isCourt ? `<rect x="166" y="134" width="368" height="712" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-dasharray="12 5"/>` : ''}`;
    const scale10 = isTen ? ' transform="translate(86, 148) scale(0.70, 1) translate(-86, -148)"' : '';
    const corner = `
      <!-- Bold Chalk-White / Red-Revision-Pen STENCIL JUMBO INDEX -->
      <g${scale10}>
        <text x="86" y="148" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="${isTen ? 126 : 134}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 86, 218, 38, false, true)}
      <text x="630" y="88" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="44" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 630, 118, 15, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 180, y: 126, w: 340, h: 728 } };
  }

  // 8. 1972 RISOGRAPH FOLK GARDEN — ZERO BORDER BOX, BOLD MARIMEKKO CORNER COLOR DOTS & ULTRA-BOLD MODERNIST JUMBO!
  if (id === 'risograph_garden_1972') {
    const bg = `
      <!-- Subtle playful Charley Harper / Marimekko color-registration dots in open margin -->
      <circle cx="56" cy="460" r="14" fill="#E89F17" opacity="0.82"/>
      <circle cx="56" cy="520" r="14" fill="#F0464E" opacity="0.72"/>
      <circle cx="${CARD_W - 56}" cy="460" r="14" fill="#F0464E" opacity="0.72"/>
      <circle cx="${CARD_W - 56}" cy="520" r="14" fill="#E89F17" opacity="0.82"/>
      ${isCourt ? `<rect x="166" y="128" width="368" height="724" rx="28" fill="none" stroke="#124E52" stroke-width="5"/>` : ''}`;
    const scale10 = isTen ? ' transform="translate(88, 150) scale(0.70, 1) translate(-88, -150)"' : '';
    const corner = `
      <!-- Ultra-Bold Scandinavian Modernist JUMBO Index with slight risograph gold shadow! -->
      <g${scale10}>
        <text x="92" y="146" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 128 : 136}" fill="#E89F17" opacity="0.52">${label}</text>
        <text x="88" y="150" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 128 : 136}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 88, 224, 42, false, true)}
      <text x="630" y="90" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="42" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 630, 120, 16, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 184, y: 122, w: 332, h: 736 } };
  }

  // 9. 1898 MUCHA ART NOUVEAU — ZERO STRAIGHT BOXES! FLOWING ORGANIC WHIPLASH VINE ARCHES IN SAGE & BLUSH PEACH!
  if (id === 'mucha_nouveau_1898') {
    const archTop = `
      <path d="M 152,490 C 152,220 200,98 350,98 C 500,98 548,220 548,490" fill="none" stroke="#8BA188" stroke-width="6"/>
      <path d="M 164,490 C 164,232 212,114 350,114 C 488,114 536,232 536,490" fill="none" stroke="${deck.accentColor}" stroke-width="2.5"/>
      <!-- Organic Art Nouveau blush-peach circular corner medallion halo -->
      <circle cx="88" cy="100" r="52" fill="#F0D8D0" stroke="${deck.accentColor}" stroke-width="2.8" opacity="0.86"/>
      <circle cx="88" cy="100" r="44" fill="none" stroke="#8BA188" stroke-width="1.4"/>`;
    const bg = `
      <!-- Soft pastel sage frame ribbon curving organically around card edge -->
      <rect x="24" y="24" width="${CARD_W - 48}" height="${CARD_H - 48}" rx="34" fill="none" stroke="#94AA92" stroke-width="4.5"/>
      <g>${archTop}</g>
      <g transform="rotate(180 ${CARD_W/2} ${CARD_H/2})">${archTop}</g>`;
    const scale10 = isTen ? ' transform="translate(88, 124) scale(0.70, 1) translate(-88, -124)"' : '';
    const corner = `
      <g${scale10}>
        <text x="88" y="124" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="${isTen ? 84 : 92}" fill="${ink}">${label}</text>
      </g>
      ${buildWorldPip(deck, suit, 88, 194, 34, false, true)}
      <text x="626" y="94" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="44" fill="${ink}">${label}</text>
      ${buildWorldPip(deck, suit, 626, 126, 16, false, true)}`;
    return { bg, indices: mirrorCorner(corner), pipBox: { x: 176, y: 152, w: 348, h: 676 } };
  }

  // 10. HOUSE OF TEN — PARLOR CAST EDITION (Warm Storybook Jumbo Indices + Ornate Storybook Frame!)
  const bg = `
    <rect x="24" y="24" width="${CARD_W - 48}" height="${CARD_H - 48}" rx="28" fill="none" stroke="${deck.secondaryColor}" stroke-width="4.5"/>
    <rect x="34" y="34" width="${CARD_W - 68}" height="${CARD_H - 68}" rx="22" fill="none" stroke="${deck.accentColor}" stroke-width="2.2"/>
    ${isCourt ? `<rect x="158" y="128" width="384" height="724" rx="14" fill="none" stroke="${deck.accentColor}" stroke-width="4.8"/><rect x="166" y="136" width="368" height="708" rx="10" fill="none" stroke="${deck.secondaryColor}" stroke-width="2"/>` : ''}`;
  const scale10 = isTen ? ' transform="translate(84, 136) scale(0.70, 1) translate(-84, -136)"' : '';
  const corner = `
    <g${scale10}>
      <text x="84" y="136" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="900" font-size="${isTen ? 96 : 104}" fill="${ink}">${label}</text>
    </g>
    ${buildWorldPip(deck, suit, 84, 198, 36, false, true)}
    <text x="628" y="92" text-anchor="middle" font-family='${deck.fontFamily}' font-weight="700" font-size="40" fill="${ink}">${label}</text>
    ${buildWorldPip(deck, suit, 628, 124, 15, false, true)}`;
  return { bg, indices: mirrorCorner(corner), pipBox: { x: 174, y: 136, w: 352, h: 708 } };
}

/**
 * NUMBER CARD (2..10) FULL SVG RENDERER FOR ANY OF THE 10 RADICALLY DISTINCT WORLDS
 */
export function buildV3NumberCardSvg(deck, suit, rank) {
  const { bg, indices, pipBox } = buildWorldBackgroundAndIndices(deck, suit, rank, false);
  const layout = PIP_LAYOUTS[rank] || [];
  // Jumbo decks get extra-bold chunky pips for 0.15s Flop scanning!
  const isJumbo = deck.indexStyle.includes('jumbo');
  const pipR = rank >= 9 ? (isJumbo ? 48 : 44) : rank >= 6 ? (isJumbo ? 53 : 48) : (isJumbo ? 58 : 53);

  const pips = layout.map(([nx, ny, inv]) => {
    const px = pipBox.x + pipBox.w * 0.5 + nx * (pipBox.w * 0.44);
    const py = pipBox.y + pipBox.h * 0.5 + ny * (pipBox.h * 0.415);
    return buildWorldPip(deck, suit, px, py, pipR, inv, false);
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip"><rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="${CORNER_R}" ry="${CORNER_R}"/></clipPath>
  </defs>
  <g clip-path="url(#cardClip)">
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="${deck.stockBg}"/>
    ${bg}
    ${pips.join('')}
    ${indices}
  </g>
</svg>`;
}

/**
 * COURT OVERLAY SHELL (Draws ONLY the per-deck custom frame, corner indices, inner suit badge &
 * beveled diagonal sash on transparent interior so REAL ULTRA-HD ILLUSTRATED COURT ART welds cleanly behind!)
 */
export function buildV3CourtShellSvg(deck, suit, rank) {
  const { bg, indices } = buildWorldBackgroundAndIndices(deck, suit, rank, true);
  const fx = 158, fy = 128, fw = 384, fh = 724, cx = 350, cy = 490;
  const ink = deck.suitInks[suit];
  const sashMain = deck.id === 'cyanotype_blueprint_1958' ? '#13467A' : deck.id === 'shibuya_arcade_1989' ? '#120D24' : deck.id === 'pulp_comic_1962' ? '#FFD600' : deck.suitInks.hearts;
  const sashEdge = deck.id === 'cyanotype_blueprint_1958' ? '#FFFFFF' : deck.id === 'pulp_comic_1962' ? '#111111' : deck.accentColor;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip"><rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="${CORNER_R}" ry="${CORNER_R}"/></clipPath>
    <clipPath id="courtClip"><rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="10"/></clipPath>
  </defs>
  <g clip-path="url(#cardClip)">
    <!-- Outer margin filled with cardstock color, leaving central court window 100% TRANSPARENT for real illustrated art! -->
    <path d="M 0,0 H ${CARD_W} V ${CARD_H} H 0 Z M ${fx},${fy} V ${fy+fh} H ${fx+fw} V ${fy} Z" fill="${deck.stockBg}" fill-rule="evenodd"/>
    ${bg}
    <!-- Beveled diagonal sash across center welding top & 180° bottom illustrated halves -->
    <g clip-path="url(#courtClip)">
      <line x1="${fx - 10}" y1="${cy + 42}" x2="${fx + fw + 10}" y2="${cy - 42}" stroke="${sashEdge}" stroke-width="20"/>
      <line x1="${fx - 10}" y1="${cy + 42}" x2="${fx + fw + 10}" y2="${cy - 42}" stroke="${sashMain}" stroke-width="11"/>
      <polygon points="${cx},${cy-19} ${cx+19},${cy} ${cx},${cy+19} ${cx-19},${cy}" fill="${sashMain}" stroke="${sashEdge}" stroke-width="3.5"/>
    </g>
    ${indices}
  </g>
</svg>`;
}

/**
 * AUTHENTIC NON-ILLUSTRATION PRECISION BACK #1:
 * VEGAS STRIP JUMBO '74 — FULL-BLEED BORDERLESS CRIMSON BEE CASINO DIAMOND BACK (0.000000% 2-way!)
 * Runs right off all 4 cut edges with ZERO white border, just like real Las Vegas Bee Club Special decks!
 */
export function buildVegasBorderlessDiamondBackSvg() {
  const stepX = 36;
  const stepY = 50;
  const cells = [];
  for (let r = -1; r <= Math.ceil(CARD_H / stepY) + 1; r++) {
    for (let c = -1; c <= Math.ceil(CARD_W / stepX) + 1; c++) {
      const cx = c * stepX + (r % 2 ? stepX / 2 : 0);
      const cy = r * stepY;
      // Classic alternating Bee casino diamond mesh + inner filigree cross
      cells.push(`
        <polygon points="${cx},${cy - stepY*0.46} ${cx + stepX*0.46},${cy} ${cx},${cy + stepY*0.46} ${cx - stepX*0.46},${cy}" fill="none" stroke="#F6E9D2" stroke-width="2.1" opacity="0.88"/>
        <polygon points="${cx},${cy - stepY*0.24} ${cx + stepX*0.24},${cy} ${cx},${cy + stepY*0.24} ${cx - stepX*0.24},${cy}" fill="#F6E9D2" opacity="0.82"/>
        <circle cx="${cx}" cy="${cy}" r="3.2" fill="#9E0F1B"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip"><rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="${CORNER_R}" ry="${CORNER_R}"/></clipPath>
    <radialGradient id="beeGlow" cx="50%" cy="50%" r="72%">
      <stop offset="0%" stop-color="#C91926"/>
      <stop offset="70%" stop-color="#A8111D"/>
      <stop offset="100%" stop-color="#7D0A13"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#cardClip)">
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="url(#beeGlow)"/>
    ${cells.join('')}
  </g>
</svg>`;
}

/**
 * AUTHENTIC NON-ILLUSTRATION PRECISION BACK #2:
 * 1958 CYANOTYPE BLUEPRINT — FULL-BLEED TECHNICAL ARCHITECTURAL GEODESIC & GEAR BLUEPRINT BACK (0.000000% 2-way!)
 */
export function buildCyanotypeBlueprintBackSvg() {
  const cx = CARD_W / 2;
  const cy = CARD_H / 2;
  const grid = [];
  for (let x = 0; x <= CARD_W; x += 28) {
    const maj = x % 140 === 0;
    grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${CARD_H}" stroke="#FFFFFF" stroke-width="${maj ? 1.1 : 0.45}" opacity="${maj ? 0.28 : 0.12}"/>`);
  }
  for (let y = 0; y <= CARD_H; y += 28) {
    const maj = y % 140 === 0;
    grid.push(`<line x1="0" y1="${y}" x2="${CARD_W}" y2="${y}" stroke="#FFFFFF" stroke-width="${maj ? 1.1 : 0.45}" opacity="${maj ? 0.28 : 0.12}"/>`);
  }
  // Geodesic dome structural ribs + drafting degree ticks + opposing planetary gear schematics
  const ribs = [];
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    ribs.push(`<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a)*260).toFixed(1)}" y2="${(cy + Math.sin(a)*260).toFixed(1)}" stroke="#E6F5FF" stroke-width="${i%3===0?2.0:0.9}" opacity="${i%3===0?0.85:0.45}"/>`);
  }
  // Concentric technical blueprint circles & geodesic chords
  const chords = [];
  for (let i = 0; i < 12; i++) {
    const a1 = (i * Math.PI * 2) / 12;
    const a2 = ((i + 5) * Math.PI * 2) / 12;
    chords.push(`<line x1="${(cx + Math.cos(a1)*228).toFixed(1)}" y1="${(cy + Math.sin(a1)*228).toFixed(1)}" x2="${(cx + Math.cos(a2)*228).toFixed(1)}" y2="${(cy + Math.sin(a2)*228).toFixed(1)}" stroke="#8ED0FF" stroke-width="1.3" opacity="0.65"/>`);
  }
  // Opposing precision involute gear wheels top & bottom (exact 180° symmetry!)
  const gearAt = (gx, gy, gr, teeth) => {
    const pts = [];
    for (let i = 0; i < teeth * 4; i++) {
      const a = (i * Math.PI * 2) / (teeth * 4);
      const rad = (i % 4 === 1 || i % 4 === 2) ? gr + 14 : gr - 4;
      pts.push(`${(gx + Math.cos(a)*rad).toFixed(1)},${(gy + Math.sin(a)*rad).toFixed(1)}`);
    }
    return `
      <polygon points="${pts.join(' ')}" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>
      <circle cx="${gx}" cy="${gy}" r="${(gr*0.62).toFixed(1)}" fill="none" stroke="#8ED0FF" stroke-width="1.6" stroke-dasharray="8 4"/>
      <circle cx="${gx}" cy="${gy}" r="${(gr*0.24).toFixed(1)}" fill="none" stroke="#FFFFFF" stroke-width="2.0"/>
      <line x1="${gx - gr - 26}" y1="${gy}" x2="${gx + gr + 26}" y2="${gy}" stroke="#FF6B6B" stroke-width="1.4" stroke-dasharray="10 4" opacity="0.85"/>`;
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <clipPath id="cardClip"><rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="${CORNER_R}" ry="${CORNER_R}"/></clipPath>
  </defs>
  <g clip-path="url(#cardClip)">
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="#13467A"/>
    ${grid.join('')}
    <!-- Technical Drafting Sheet Double Frame + Section Markers -->
    <rect x="24" y="24" width="${CARD_W - 48}" height="${CARD_H - 48}" rx="16" fill="none" stroke="#FFFFFF" stroke-width="3.2"/>
    <rect x="38" y="38" width="${CARD_W - 76}" height="${CARD_H - 76}" rx="10" fill="none" stroke="#8ED0FF" stroke-width="1.4"/>
    <!-- Vertical & Horizontal Center Reference Axes in Red Revision Ink -->
    <line x1="${cx}" y1="38" x2="${cx}" y2="${CARD_H - 38}" stroke="#FF6B6B" stroke-width="1.5" stroke-dasharray="14 6 3 6" opacity="0.75"/>
    <line x1="38" y1="${cy}" x2="${CARD_W - 38}" y2="${cy}" stroke="#FF6B6B" stroke-width="1.5" stroke-dasharray="14 6 3 6" opacity="0.75"/>
    <!-- Opposing Mechanical Gear Trains -->
    ${gearAt(cx, 152, 74, 16)}
    ${gearAt(cx, CARD_H - 152, 74, 16)}
    ${gearAt(140, 185, 42, 10)}
    ${gearAt(CARD_W - 140, CARD_H - 185, 42, 10)}
    ${gearAt(CARD_W - 140, 185, 42, 10)}
    ${gearAt(140, CARD_H - 185, 42, 10)}
    <!-- Central Orthographic Geodesic Dome Plan -->
    <circle cx="${cx}" cy="${cy}" r="260" fill="#103C6A" stroke="#FFFFFF" stroke-width="3.8"/>
    <circle cx="${cx}" cy="${cy}" r="228" fill="none" stroke="#FFFFFF" stroke-width="2.0" stroke-dasharray="12 5"/>
    <circle cx="${cx}" cy="${cy}" r="168" fill="none" stroke="#8ED0FF" stroke-width="1.8"/>
    <circle cx="${cx}" cy="${cy}" r="102" fill="none" stroke="#FFFFFF" stroke-width="2.4"/>
    ${ribs.join('')}
    ${chords.join('')}
    <polygon points="${cx},${cy-76} ${cx+76},${cy} ${cx},${cy+76} ${cx-76},${cy}" fill="#13467A" stroke="#FFFFFF" stroke-width="3.2"/>
    <circle cx="${cx}" cy="${cy}" r="36" fill="none" stroke="#FF6B6B" stroke-width="2.6"/>
    <circle cx="${cx}" cy="${cy}" r="12" fill="#FFFFFF"/>
    <!-- Engineering Title Blocks Top & Bottom (exact 180° symmetry!) -->
    <g>
      <rect x="64" y="54" width="144" height="34" fill="#103C6A" stroke="#FFFFFF" stroke-width="1.6"/>
      <text x="136" y="76" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="700" fill="#FFFFFF">SEC A-A • 1958</text>
    </g>
    <g transform="rotate(180 ${cx} ${cy})">
      <rect x="64" y="54" width="144" height="34" fill="#103C6A" stroke="#FFFFFF" stroke-width="1.6"/>
      <text x="136" y="76" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="700" fill="#FFFFFF">SEC A-A • 1958</text>
    </g>
  </g>
</svg>`;
}
