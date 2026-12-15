/**
 * V3 Ten-World Preview & Shell Renderer (Headless Edge Chromium)
 * Renders 10 radically distinct card worlds (10♠, 9♥, 7♦, 4♣ + non-illustrated precision backs + Cast court shells).
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { V3_DECK_WORLDS } from './deck_worlds.mjs';
import {
  CARD_H,
  CARD_W,
  buildCyanotypeBlueprintBackSvg,
  buildV3CourtShellSvg,
  buildV3NumberCardSvg,
  buildVegasBorderlessDiamondBackSvg,
} from './world_renderers.mjs';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT_RAW =
  'C:\\Users\\mshaf\\.gemini\\antigravity\\brain\\990a9287-ff38-41c2-b9a4-c7623e5eb914\\scratch\\decks_v3_raw';

async function main() {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--disable-gpu-sandbox', '--font-render-hinting=none'],
  });

  const ctx = await browser.newContext({
    viewport: { width: CARD_W, height: CARD_H },
    deviceScaleFactor: 1.5,
  });
  const page = await ctx.newPage();
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;padding:0;width:${CARD_W}px;height:${CARD_H}px;background:transparent;overflow:hidden}
    #slot{width:${CARD_W}px;height:${CARD_H}px}
    svg{display:block;width:${CARD_W}px;height:${CARD_H}px}
  </style></head><body><div id="slot"></div></body></html>`);

  async function renderOne(svg, outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    await page.evaluate((s) => {
      document.getElementById('slot').innerHTML = s;
    }, svg);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: outPath, omitBackground: true, type: 'png' });
  }

  try {
    for (const deck of V3_DECK_WORLDS) {
      const dir = path.join(OUT_RAW, deck.id);
      await renderOne(buildV3NumberCardSvg(deck, 'spades', 10), path.join(dir, '10_spades_raw.png'));
      await renderOne(buildV3NumberCardSvg(deck, 'hearts', 9), path.join(dir, '9_hearts_raw.png'));
      await renderOne(buildV3NumberCardSvg(deck, 'diamonds', 7), path.join(dir, '7_diamonds_raw.png'));
      await renderOne(buildV3NumberCardSvg(deck, 'clubs', 4), path.join(dir, '4_clubs_raw.png'));

      if (deck.id === 'vegas_jumbo_1974') {
        await renderOne(buildVegasBorderlessDiamondBackSvg(), path.join(dir, 'back_raw.png'));
      }
      if (deck.id === 'cyanotype_blueprint_1958') {
        await renderOne(buildCyanotypeBlueprintBackSvg(), path.join(dir, 'back_raw.png'));
      }
      if (deck.id === 'house_of_ten_cast') {
        await renderOne(buildV3CourtShellSvg(deck, 'spades', 12), path.join(dir, 'queen_spades_shell.png'));
        await renderOne(buildV3CourtShellSvg(deck, 'hearts', 13), path.join(dir, 'king_hearts_shell.png'));
        await renderOne(buildV3CourtShellSvg(deck, 'diamonds', 11), path.join(dir, 'jack_diamonds_shell.png'));
      }
      console.log(`  [V3 RAW] #${String(deck.index).padStart(2, '0')} ${deck.id}`);
    }
  } finally {
    await ctx.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
