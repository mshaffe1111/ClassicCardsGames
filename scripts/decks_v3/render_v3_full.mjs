/**
 * V3 Full 52-Card + 10 Unique Tuck-Box + Court/Ace Shell Renderer (Headless Edge Chromium)
 * Generates all 36 number cards (2..10), 12 transparent-window Court Shells (J/Q/K),
 * 4 Ace shells, 10 unique Tuck Box shells, and precision non-illustrated backs for all 10 V3 decks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { RANKS, SUITS, V3_DECK_WORLDS, rankFileKey } from './deck_worlds.mjs';
import { buildUniqueTuckBoxSvg } from './tuck_builders.mjs';
import {
  CARD_H,
  CARD_W,
  CORNER_R,
  buildCyanotypeBlueprintBackSvg,
  buildV3CourtShellSvg,
  buildV3NumberCardSvg,
  buildVegasBorderlessDiamondBackSvg,
  buildWorldPip,
} from './world_renderers.mjs';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT_RAW =
  'C:\\Users\\mshaf\\.gemini\\antigravity\\brain\\990a9287-ff38-41c2-b9a4-c7623e5eb914\\scratch\\decks_v3_full_raw';

const SAMPLE_NUMS = new Set(['10_spades', '9_hearts', '7_diamonds', '4_clubs']);

function buildAceOverlaySvg(deck, suit) {
  // Ace of Spades gets a transparent center for the monumental illustrated A♠ plate;
  // A♥, A♦, A♣ get an oversized sculpted bespoke suit pip in the deck's exact world style!
  if (suit === 'spades') {
    return buildV3CourtShellSvg(deck, 'spades', 14).replace(/<g clip-path="url\(#courtClip\)">[\s\S]*?<\/g>/, '');
  }
  // Build clean face using rank 14 with giant center pip
  const base = buildV3NumberCardSvg(deck, suit, 2);
  // Swap the two-pip center for one monumental bespoke center pip!
  const pipSvg = buildWorldPip(deck, suit, CARD_W / 2, CARD_H / 2, 134, false, false);
  const labelSvg = buildV3NumberCardSvg(deck, suit, 14);
  return labelSvg.replace('</g>\n</svg>', `${pipSvg}</g>\n</svg>`);
}

async function createPool(browser, count, dpr) {
  const pool = [];
  for (let i = 0; i < count; i++) {
    const ctx = await browser.newContext({
      viewport: { width: CARD_W, height: CARD_H },
      deviceScaleFactor: dpr,
    });
    const page = await ctx.newPage();
    await page.setContent(`<!doctype html><html><head><style>
      html,body{margin:0;padding:0;width:${CARD_W}px;height:${CARD_H}px;background:transparent;overflow:hidden}
      #slot{width:${CARD_W}px;height:${CARD_H}px}
      svg{display:block;width:${CARD_W}px;height:${CARD_H}px}
    </style></head><body><div id="slot"></div></body></html>`);
    pool.push({ ctx, page });
  }
  return pool;
}

async function runPool(pool, jobs) {
  let cursor = 0;
  async function worker(p) {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      fs.mkdirSync(path.dirname(job.out), { recursive: true });
      await p.page.evaluate((s) => {
        document.getElementById('slot').innerHTML = s;
      }, job.svg);
      await p.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await p.page.screenshot({ path: job.out, omitBackground: true, type: 'png' });
    }
  }
  await Promise.all(pool.map((p) => worker(p)));
}

async function main() {
  const arg = process.argv.find((a) => a.startsWith('--decks='));
  const raw = arg ? arg.split('=')[1] : 'all';
  const wanted = raw === 'all' ? null : new Set(raw.split(',').map((s) => s.trim()));
  const decks = wanted ? V3_DECK_WORLDS.filter((d) => wanted.has(d.id)) : V3_DECK_WORLDS;

  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--disable-gpu-sandbox', '--font-render-hinting=none'],
  });
  const hiPool = await createPool(browser, 4, 1.5);
  const stdPool = await createPool(browser, 4, 1);

  try {
    for (const deck of decks) {
      const t0 = Date.now();
      const dir = path.join(OUT_RAW, deck.id);
      const hiJobs = [];
      const stdJobs = [];

      hiJobs.push({ svg: buildUniqueTuckBoxSvg(deck), out: path.join(dir, 'tuck_raw.png') });
      if (deck.id === 'vegas_jumbo_1974') {
        hiJobs.push({ svg: buildVegasBorderlessDiamondBackSvg(), out: path.join(dir, 'back_raw.png') });
      } else if (deck.id === 'cyanotype_blueprint_1958') {
        hiJobs.push({ svg: buildCyanotypeBlueprintBackSvg(), out: path.join(dir, 'back_raw.png') });
      }

      for (const suit of SUITS) {
        for (const rank of RANKS) {
          const key = `${rankFileKey(rank)}_${suit}`;
          let svg;
          if (rank === 14) svg = buildAceOverlaySvg(deck, suit);
          else if (rank >= 11) svg = buildV3CourtShellSvg(deck, suit, rank);
          else svg = buildV3NumberCardSvg(deck, suit, rank);

          const target = rank >= 11 || SAMPLE_NUMS.has(key) ? hiJobs : stdJobs;
          target.push({ svg, out: path.join(dir, `${key}_raw.png`) });
        }
      }

      await runPool(hiPool, hiJobs);
      await runPool(stdPool, stdJobs);
      console.log(`  [V3 FULL RAW] #${String(deck.index).padStart(2, '0')} ${deck.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
  } finally {
    for (const p of [...hiPool, ...stdPool]) await p.ctx.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
