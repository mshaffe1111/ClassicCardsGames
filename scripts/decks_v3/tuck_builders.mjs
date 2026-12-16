/**
 * Classic Card Games — 10 COMPLETELY UNIQUE TUCK BOX ARCHITECTURES (ZERO Shared Circle Template!)
 * Each tuck box matches its deck's real-world physical packaging heritage:
 *   01 Vegas Casino diamond sleeve + angled neon marquee blade
 *   02 1962 12-cent comic book cover w/ corner price box & issue banner
 *   03 1950s Sailor tattoo shop flash folder w/ curled banner ribbon
 *   04 1989 Shibuya Japanese arcade cartridge / CRT cabinet box
 *   05 Oaxaca Mexican Lotería vibrant folk-tile card box
 *   06 Edo Japanese wooden kiri box w/ vertical cartouche & red hanko seal
 *   07 1958 Technical aerospace blueprint drafting folder w/ engineering title block
 *   08 1972 Scandinavian Marimekko/Charley Harper bold typographic gallery sleeve
 *   09 1898 Alphonse Mucha curved pastel Parisian poster box
 *   10 House of Ten handcrafted storybook parlor collector box
 */

import { CARD_H, CARD_W } from './world_renderers.mjs';

export function buildUniqueTuckBoxSvg(deck) {
  const id = deck.id;
  const cx = CARD_W / 2;

  // Physical top-flap lid crease & compact thumb notch strictly near top edge (y=44..70) so it NEVER slices titles!
  const lid = (col = '#000000', op = 0.30, y = 44) =>
    `<path d="M 0,${y} L ${cx-26},${y} A 26,26 0 0 0 ${cx+26},${y} L ${CARD_W},${y}" fill="none" stroke="${col}" stroke-width="3.2" opacity="${op}"/>`;

  // 1. VEGAS STRIP JUMBO '74 — Full-bleed Crimson Bee Casino box + angled Retro Vegas Marquee Blade!
  if (id === 'vegas_jumbo_1974') {
    const diamonds = [];
    for (let r = 0; r < 22; r++) {
      for (let c = 0; c < 20; c++) {
        const px = c * 38 + (r % 2 ? 19 : 0);
        const py = r * 48;
        diamonds.push(`<polygon points="${px},${py-20} ${px+16},${py} ${px},${py+20} ${px-16},${py}" fill="none" stroke="#F6E9D2" stroke-width="1.6" opacity="0.48"/>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="20" fill="#A8111D"/>
      ${diamonds.join('')}
      ${lid('#000000', 0.42)}
      <!-- Iconic 1974 Las Vegas Angled Neon-Gold Sign Marquee -->
      <polygon points="40,260 660,210 640,560 60,610" fill="#171412" stroke="#F5C542" stroke-width="10"/>
      <polygon points="56,274 644,228 626,544 74,592" fill="none" stroke="#FFF1B8" stroke-width="3" stroke-dasharray="14 10"/>
      <text x="350" y="346" text-anchor="middle" transform="rotate(-4.5 350 346)" font-family='"Rockwell Extra Bold", serif' font-size="68" fill="#FFF4C2" letter-spacing="3">VEGAS '74</text>
      <text x="350" y="422" text-anchor="middle" transform="rotate(-4.5 350 422)" font-family='"Impact", sans-serif' font-size="56" fill="#FF3B47" stroke="#FFF4C2" stroke-width="2" letter-spacing="5">JUMBO INDEX</text>
      <text x="350" y="492" text-anchor="middle" transform="rotate(-4.5 350 492)" font-family='"Rockwell", serif' font-weight="700" font-size="24" fill="#F5C542" letter-spacing="5">CLUB SPECIAL • FULL BLEED</text>
      <!-- Bottom Casino Tax-Seal Stamp -->
      <rect x="210" y="740" width="280" height="96" rx="8" fill="#F9F4E6" stroke="#171412" stroke-width="5"/>
      <text x="350" y="784" text-anchor="middle" font-family='"Rockwell Extra Bold", serif' font-size="24" fill="#A8111D" letter-spacing="2">CASINO GRADE</text>
      <text x="350" y="816" text-anchor="middle" font-family="Consolas, monospace" font-weight="700" font-size="16" fill="#171412" letter-spacing="2">NO. 01 • POKER SIZE</text>
    </svg>`;
  }

  // 2. 1962 GOLDEN-AGE PULP COMIC — Authentic 12-cent Comic Book Cover Tuck Box!
  if (id === 'pulp_comic_1962') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="18" fill="#F6E7BC"/>
      <!-- Top Comic Masthead Bar -->
      <rect x="0" y="0" width="${CARD_W}" height="252" fill="#009FE3"/>
      <rect x="0" y="244" width="${CARD_W}" height="12" fill="#111111"/>
      <!-- Classic 12-cent Corner Price Box positioned cleanly below top thumb-notch! -->
      <rect x="24" y="72" width="118" height="158" fill="#FFFDF4" stroke="#111111" stroke-width="6"/>
      <text x="83" y="128" text-anchor="middle" font-family='"Impact", sans-serif' font-size="48" fill="#111111">12¢</text>
      <line x1="24" y1="142" x2="142" y2="142" stroke="#111111" stroke-width="4"/>
      <text x="83" y="178" text-anchor="middle" font-family='"Impact", sans-serif' font-size="25" fill="#E31E24">NO. 62</text>
      <text x="83" y="212" text-anchor="middle" font-family='"Arial Black", sans-serif' font-size="16" fill="#111111">DECK #2</text>
      <!-- Explosive Slanted Comic Masthead Title cleanly clear of top lid notch -->
      <text x="415" y="150" text-anchor="middle" transform="rotate(-3 415 150)" font-family='"Impact", sans-serif' font-size="82" fill="#FFD600" stroke="#111111" stroke-width="5">PULP</text>
      <text x="415" y="220" text-anchor="middle" transform="rotate(-3 415 220)" font-family='"Impact", sans-serif' font-size="72" fill="#E31E24" stroke="#111111" stroke-width="5">COMICS!</text>
      <!-- Central Art Panel Window (filled with real comic art or bold burst!) -->
      <rect x="34" y="274" width="${CARD_W-68}" height="520" fill="#FFD600" stroke="#111111" stroke-width="8"/>
      <!-- Bottom Comic Caption Banner -->
      <rect x="34" y="822" width="${CARD_W-68}" height="112" fill="#E31E24" stroke="#111111" stroke-width="7"/>
      <text x="${cx}" y="892" text-anchor="middle" font-family='"Impact", sans-serif' font-size="44" fill="#FFFDF4" letter-spacing="3">52 HALFTONE ACTION CARDS!</text>
      ${lid('#111111', 0.4)}
    </svg>`;
  }

  // 3. 1950s SAILOR TATTOO FLASH — Aged Tattoo Flash Sheet Sleeve w/ Curled Crimson Ribbon!
  if (id === 'sailor_tattoo_flash') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="20" fill="#EEDCB8"/>
      <rect x="26" y="26" width="${CARD_W-52}" height="${CARD_H-52}" rx="12" fill="none" stroke="#161412" stroke-width="8"/>
      <rect x="42" y="42" width="${CARD_W-84}" height="${CARD_H-84}" rx="6" fill="none" stroke="#BD1E24" stroke-width="3.5"/>
      ${lid('#161412', 0.35)}
      <!-- Curled Traditional Tattoo Top Banner -->
      <path d="M 60,175 Q ${cx},125 ${CARD_W-60},175 L ${CARD_W-80},290 Q ${cx},245 80,290 Z" fill="#BD1E24" stroke="#161412" stroke-width="7"/>
      <text x="${cx}" y="236" text-anchor="middle" font-family='"Bernard MT Condensed", serif' font-size="68" fill="#F9E8C4" letter-spacing="3">TATTOO FLASH</text>
      <!-- Art Window Frame -->
      <rect x="78" y="322" width="${CARD_W-156}" height="430" rx="18" fill="#161412" stroke="#D99B26" stroke-width="6"/>
      <!-- Bottom Curled Scroll -->
      <path d="M 90,795 Q ${cx},835 ${CARD_W-90},795 L ${CARD_W-108},895 Q ${cx},930 108,895 Z" fill="#D99B26" stroke="#161412" stroke-width="6"/>
      <text x="${cx}" y="866" text-anchor="middle" font-family='"Bernard MT Condensed", serif' font-size="38" fill="#161412" letter-spacing="4">OLD SCHOOL • EST. 1954</text>
    </svg>`;
  }

  // 4. SHIBUYA 1989 SYNTH-ARCADE — Japanese Retro-Arcade Cartridge Box!
  if (id === 'shibuya_arcade_1989') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="18" fill="#120D24"/>
      <!-- Electric Neon Dual-Color Diagonal Stripe Across Top -->
      <polygon points="0,0 ${CARD_W},0 ${CARD_W},198 0,258" fill="#FF3D9A" opacity="0.22"/>
      <line x1="0" y1="258" x2="${CARD_W}" y2="198" stroke="#3DF5FF" stroke-width="6"/>
      <line x1="0" y1="270" x2="${CARD_W}" y2="210" stroke="#FF3D9A" stroke-width="4"/>
      <text x="52" y="160" font-family='"Agency FB", sans-serif' font-weight="900" font-size="78" fill="#3DF5FF" letter-spacing="6">SHIBUYA '89</text>
      <text x="54" y="206" font-family='"Bahnschrift", sans-serif' font-weight="700" font-size="28" fill="#FF3D9A" letter-spacing="6">4-COLOR NEON ARCADE</text>
      <!-- CRT Screen Art Window -->
      <rect x="46" y="286" width="${CARD_W-92}" height="494" rx="22" fill="#0B0718" stroke="#3DF5FF" stroke-width="5"/>
      <!-- Bottom Insert Coin Marquee -->
      <rect x="46" y="814" width="${CARD_W-92}" height="104" rx="10" fill="#1D133B" stroke="#FFA42E" stroke-width="4"/>
      <text x="${cx}" y="866" text-anchor="middle" font-family="Consolas, monospace" font-weight="700" font-size="30" fill="#4EFF8C" letter-spacing="5">INSERT COIN • 4-COLOR</text>
      <text x="${cx}" y="900" text-anchor="middle" font-family="Consolas, monospace" font-weight="700" font-size="18" fill="#FFA42E" letter-spacing="3">JUMBO INDEX CRT EDITION</text>
      ${lid('#3DF5FF', 0.35)}
    </svg>`;
  }

  // 5. OAXACA LOTERÍA WOODCUT — Vibrant Mexican Talavera Lotería Box!
  if (id === 'oaxaca_loteria_folk') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="18" fill="#1A2456"/>
      <rect x="24" y="24" width="${CARD_W-48}" height="${CARD_H-48}" rx="12" fill="#F8EAD0" stroke="#F08A1A" stroke-width="10"/>
      <rect x="44" y="44" width="${CARD_W-88}" height="${CARD_H-88}" rx="6" fill="none" stroke="#008791" stroke-width="6"/>
      <!-- Top Loteria Number Badge cleanly clear of top lid thumb-notch -->
      <rect x="520" y="84" width="108" height="90" rx="10" fill="#D4264E" stroke="#1A2456" stroke-width="5"/>
      <text x="574" y="146" text-anchor="middle" font-family='"Cooper Black", serif' font-size="54" fill="#FFF8EA">05</text>
      <text x="72" y="148" font-family='"Cooper Black", serif' font-size="56" fill="#1A2456">OAXACA</text>
      <text x="74" y="198" font-family='"Cooper Black", serif' font-size="40" fill="#D4264E">LOTERIA FOLK</text>
      <rect x="68" y="222" width="${CARD_W-136}" height="560" fill="#008791" stroke="#1A2456" stroke-width="6"/>
      <rect x="68" y="808" width="${CARD_W-136}" height="96" fill="#F08A1A" stroke="#1A2456" stroke-width="5"/>
      <text x="${cx}" y="870" text-anchor="middle" font-family='"Cooper Black", serif' font-size="36" fill="#FFF8EA" letter-spacing="3">LA BARAJA DEL SOL</text>
      ${lid('#1A2456', 0.35)}
    </svg>`;
  }

  // 6. EDO UKIYO-E WOODBLOCK — Vertical Japanese Wooden Print Box + Vermilion Hanko!
  if (id === 'edo_ukiyoe_woodblock') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="16" fill="#163557"/>
      <!-- Full art canvas window on right 70%, vertical mulberry cartouche strip on left! -->
      <rect x="196" y="40" width="464" height="900" fill="#F1E6CE" stroke="#D6A647" stroke-width="4"/>
      <rect x="44" y="40" width="128" height="720" fill="#FAF2DF" stroke="#C73422" stroke-width="5"/>
      <text x="108" y="150" text-anchor="middle" font-family='"Perpetua", serif' font-weight="700" font-size="46" fill="#163557">EDO</text>
      <text x="108" y="218" text-anchor="middle" font-family='"Perpetua", serif' font-weight="700" font-size="24" fill="#C73422">UKIYO-E</text>
      ${['W','O','O','D','B','L','O','C','K'].map((ch, i) =>
        `<text x="108" y="${285 + i*48}" text-anchor="middle" font-family='"Perpetua", serif' font-weight="700" font-size="34" fill="#163557">${ch}</text>`
      ).join('')}
      <!-- Vermilion Hanko Stamp bottom-left -->
      <rect x="58" y="796" width="100" height="140" rx="8" fill="#C73422"/>
      <rect x="70" y="808" width="76" height="116" fill="none" stroke="#F1E6CE" stroke-width="4"/>
      <text x="108" y="882" text-anchor="middle" font-family='"Perpetua", serif' font-weight="700" font-size="42" fill="#F1E6CE">06</text>
      ${lid('#000000', 0.35)}
    </svg>`;
  }

  // 7. 1958 CYANOTYPE BLUEPRINT — Authentic Engineering Drafting Folder w/ Corner Title Block!
  if (id === 'cyanotype_blueprint_1958') {
    const grid = [];
    for (let x = 0; x <= CARD_W; x += 35) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${CARD_H}" stroke="#FFF" stroke-width="${x%140===0?1:0.4}" opacity="0.22"/>`);
    for (let y = 0; y <= CARD_H; y += 35) grid.push(`<line x1="0" y1="${y}" x2="${CARD_W}" y2="${y}" stroke="#FFF" stroke-width="${y%140===0?1:0.4}" opacity="0.22"/>`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="18" fill="#13467A"/>
      ${grid.join('')}
      <rect x="28" y="28" width="${CARD_W-56}" height="${CARD_H-56}" fill="none" stroke="#FFFFFF" stroke-width="4"/>
      <rect x="40" y="40" width="${CARD_W-80}" height="${CARD_H-80}" fill="none" stroke="#8ED0FF" stroke-width="1.5"/>
      <text x="72" y="156" font-family='"Stencil", monospace' font-size="64" fill="#FFFFFF" letter-spacing="4">CYANOTYPE</text>
      <text x="74" y="206" font-family='"Stencil", monospace' font-size="42" fill="#FF7C7C" letter-spacing="4">BLUEPRINT 1958</text>
      <!-- Technical schematic art viewport -->
      <rect x="64" y="228" width="${CARD_W-128}" height="462" fill="#0F3A66" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="14 6"/>
      <!-- Authentic Engineering Corner Title Block Table -->
      <rect x="64" y="724" width="${CARD_W-128}" height="186" fill="#0E365E" stroke="#FFFFFF" stroke-width="3.5"/>
      <line x1="64" y1="786" x2="${CARD_W-64}" y2="786" stroke="#FFFFFF" stroke-width="2"/>
      <line x1="64" y1="848" x2="${CARD_W-64}" y2="848" stroke="#FFFFFF" stroke-width="2"/>
      <line x1="360" y1="724" x2="360" y2="910" stroke="#FFFFFF" stroke-width="2"/>
      <text x="82" y="764" font-family="Consolas, monospace" font-weight="700" font-size="22" fill="#B8E4FF">DWG: DECK-07-JUMBO</text>
      <text x="380" y="764" font-family="Consolas, monospace" font-weight="700" font-size="22" fill="#FFFFFF">SCALE: 1:1</text>
      <text x="82" y="826" font-family="Consolas, monospace" font-weight="700" font-size="22" fill="#FFFFFF">STOCK: PRUSSIAN BLUE</text>
      <text x="380" y="826" font-family="Consolas, monospace" font-weight="700" font-size="22" fill="#FF7C7C">REV: 1958-B</text>
      <text x="82" y="888" font-family="Consolas, monospace" font-weight="700" font-size="20" fill="#8ED0FF">CLASSIC CARD GAMES LAB</text>
      <text x="380" y="888" font-family="Consolas, monospace" font-weight="700" font-size="20" fill="#FFFFFF">APPROVED</text>
      ${lid('#FFFFFF', 0.35)}
    </svg>`;
  }

  // 8. 1972 RISOGRAPH FOLK GARDEN — Ultra-Modern Asymmetric Marimekko / Scandinavian Gallery Sleeve!
  if (id === 'risograph_garden_1972') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="20" fill="#FAF6ED"/>
      <!-- Bold asymmetric Marimekko color block -->
      <rect x="0" y="0" width="${CARD_W}" height="310" fill="#124E52"/>
      <circle cx="585" cy="185" r="96" fill="#E89F17"/>
      <circle cx="555" cy="165" r="54" fill="#F0464E" opacity="0.86"/>
      <text x="48" y="164" font-family='"Gill Sans Ultra Bold", sans-serif' font-size="66" fill="#FAF6ED">RISO</text>
      <text x="48" y="232" font-family='"Gill Sans Ultra Bold", sans-serif' font-size="62" fill="#F0464E">GARDEN</text>
      <text x="52" y="282" font-family='"Gill Sans MT", sans-serif' font-weight="700" font-size="23" fill="#E89F17" letter-spacing="5">1972 • JUMBO SCREENPRINT</text>
      <!-- Crisp rounded art frame -->
      <rect x="44" y="346" width="${CARD_W-88}" height="528" rx="34" fill="#F3EBD8" stroke="#124E52" stroke-width="6"/>
      <text x="${cx}" y="928" text-anchor="middle" font-family='"Gill Sans Ultra Bold", sans-serif' font-size="22" fill="#124E52" letter-spacing="4">NO. 08 • 3-INK OVERPRINT</text>
      ${lid('#000000', 0.28)}
    </svg>`;
  }

  // 9. 1898 MUCHA ART NOUVEAU — Pastel Sage & Blush-Peach Organic Curved Parisian Poster Box!
  if (id === 'mucha_nouveau_1898') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
      <rect width="${CARD_W}" height="${CARD_H}" rx="28" fill="#DCE4D4"/>
      <path d="M 46,920 L 46,240 C 46,90 160,42 ${cx},42 C 540,42 654,90 654,240 L 654,920 Z" fill="#F6EFE6" stroke="#859E82" stroke-width="9"/>
      <circle cx="${cx}" cy="240" r="144" fill="#F0D4CC" stroke="#C49546" stroke-width="5"/>
      <text x="${cx}" y="220" text-anchor="middle" font-family='"Harrington", serif' font-weight="700" font-size="56" fill="#2E3B33">Mucha</text>
      <text x="${cx}" y="274" text-anchor="middle" font-family='"Harrington", serif' font-weight="700" font-size="40" fill="#B5404E">Art Nouveau</text>
      <text x="${cx}" y="318" text-anchor="middle" font-family='"Georgia", serif' font-size="20" fill="#6E5A3B" letter-spacing="5">PARIS 1898</text>
      <!-- Arched Poster Art Window -->
      <path d="M 94,850 L 94,450 C 94,370 180,350 ${cx},350 C 520,350 606,370 606,450 L 606,850 Z" fill="#EDF0E4" stroke="#C49546" stroke-width="4.5"/>
      <text x="${cx}" y="904" text-anchor="middle" font-family='"Georgia", serif' font-weight="700" font-size="20" fill="#2E3B33" letter-spacing="5">LITHOGRAPHIE • NO. 09</text>
      ${lid('#2E3B33', 0.25)}
    </svg>`;
  }

  // 10. HOUSE OF TEN — HANDCRAFTED STORYBOOK PARLOR COLLECTOR BOX!
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
    <rect width="${CARD_W}" height="${CARD_H}" rx="22" fill="#1D4534"/>
    <rect x="28" y="28" width="${CARD_W-56}" height="${CARD_H-56}" rx="18" fill="none" stroke="#E5B952" stroke-width="6"/>
    <rect x="44" y="44" width="${CARD_W-88}" height="${CARD_H-88}" rx="12" fill="none" stroke="#B8212C" stroke-width="5"/>
    <rect x="74" y="142" width="${CARD_W-148}" height="156" rx="18" fill="#F6EFE0" stroke="#E5B952" stroke-width="5"/>
    <text x="${cx}" y="212" text-anchor="middle" font-family='"Cooper Black", serif' font-size="50" fill="#221B17">HOUSE OF TEN</text>
    <text x="${cx}" y="264" text-anchor="middle" font-family='"Georgia", serif' font-weight="700" font-size="24" fill="#B8212C" letter-spacing="4">PARLOR CAST EDITION</text>
    <!-- Storybook Portrait Showcase Window -->
    <rect x="74" y="334" width="${CARD_W-148}" height="476" rx="22" fill="#132E23" stroke="#E5B952" stroke-width="5"/>
    <text x="${cx}" y="878" text-anchor="middle" font-family='"Cooper Black", serif' font-size="28" fill="#F8DF9A" letter-spacing="3">STARRING ALL 10 RIVALS</text>
    ${lid('#000000', 0.4)}
  </svg>`;
}
