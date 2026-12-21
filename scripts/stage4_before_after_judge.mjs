/**
 * Stage 4 Automated BEFORE-vs-AFTER Visual Collage & AI-Slop Rejection Judge
 * Modes:
 *   --mode=before  Captures untouched Release C ($7.99) baseline into scratch/stage4_before/
 *   --mode=after   Captures live Stage 4 build into scratch/stage4_after/, runs hard AI-Slop & Zero-Voice checks,
 *                  and stitches direct side-by-side BEFORE vs AFTER PNG collages for Producer & Lead review!
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const modeArg = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] || 'after';
const isBefore = modeArg === 'before';
const ROOT = process.cwd();
const BEFORE_DIR = 'C:/Users/mshaf/.gemini/antigravity/brain/ffcb9624-e3f2-432e-88c8-ad8f7e6c2fb6/scratch/stage4_before';
const AFTER_DIR = 'C:/Users/mshaf/.gemini/antigravity/brain/ffcb9624-e3f2-432e-88c8-ad8f7e6c2fb6/scratch/stage4_after';
const COLLAGE_DIR = path.join(AFTER_DIR, 'compare_before_after');
const OUT_DIR = isBefore ? BEFORE_DIR : AFTER_DIR;
fs.mkdirSync(OUT_DIR, { recursive: true });
if (!isBefore) fs.mkdirSync(COLLAGE_DIR, { recursive: true });

const violations = [];
const checks = [];

function countVoiceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...countVoiceFiles(full));
    else if (/^voice_.*\.mp3$/i.test(entry.name)) found.push(full);
  }
  return found;
}

if (!isBefore) {
  const pubVoices = countVoiceFiles(path.join(ROOT, 'public', 'audio'));
  const distVoices = countVoiceFiles(path.join(ROOT, 'dist', 'audio'));
  checks.push({ id: 'ZERO_VOICE_PUBLIC', pass: pubVoices.length === 0, count: pubVoices.length });
  checks.push({ id: 'ZERO_VOICE_DIST', pass: distVoices.length === 0, count: distVoices.length });
  if (pubVoices.length > 0) violations.push(`VOICE_FILES_IN_PUBLIC: ${pubVoices.length} surviving`);
  if (distVoices.length > 0) violations.push(`VOICE_FILES_IN_DIST: ${distVoices.length} surviving`);
}

const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profileDir = `C:/Users/mshaf/.gemini/antigravity/brain/ffcb9624-e3f2-432e-88c8-ad8f7e6c2fb6/scratch/_edge_s4_${modeArg}`;
fs.rmSync(profileDir, { recursive: true, force: true });

const ctx = await chromium.launchPersistentContext(profileDir, {
  executablePath: edgePath,
  headless: true,
  viewport: { width: 448, height: 998 },
  deviceScaleFactor: 2,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--disk-cache-size=1048576'],
});

const page = ctx.pages()[0] || (await ctx.newPage());
const consoleErrors = [];
const failed404 = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400) failed404.push(`${r.status()} ${r.url()}`); });

async function injectSafeArea() {
  await page.addStyleTag({
    content: `:root { --safe-top: 48px !important; --safe-bottom: 24px !important; --safe-left: 0px !important; --safe-right: 0px !important; }`,
  });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
}

try {
  // 1. Start Screen Portrait 448x998
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__), undefined, { timeout: 60000 });
  await injectSafeArea();
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(OUT_DIR, '01_start_p448.png') });

  if (!isBefore) {
    const startAudit = await page.evaluate(() => {
      const pulsing = document.querySelectorAll('.start-world-pin__pulse').length;
      const midAirHex = document.querySelectorAll('.start-world-pin').length;
      const playCta = document.querySelector(
        '[data-testid="start-play-cta"], [data-testid="start-deal-cta"], .start-play-cta, button[data-action="play-selected"], .start-hub__play-cta'
      );
      const playRect = playCta ? playCta.getBoundingClientRect() : null;
      const hasFlickMystery = (document.body.innerText || '').includes('Flick up to deal');
      const gameCards = Array.from(document.querySelectorAll('.s4-game-card, .collector-game-card'));
      let visibleTitledCards = 0;
      const truncatedTitles = [];
      for (const c of gameCards) {
        const t = c.querySelector('.s4-game-card__title, .bookcloth-blade__title');
        if (t) {
          const cs = getComputedStyle(t);
          const tr = t.getBoundingClientRect();
          if (cs.display !== 'none' && cs.visibility !== 'hidden' && Number.parseFloat(cs.opacity) >= 0.7 && tr.height >= 10 && tr.width >= 16) {
            visibleTitledCards += 1;
            if (t.scrollWidth > t.clientWidth + 2) {
              truncatedTitles.push(t.textContent?.trim() || '');
            }
          }
        }
      }
      return {
        pulsing,
        midAirHex,
        hasPlayCta: Boolean(playRect && playRect.width >= 120 && playRect.height >= 42),
        playCtaText: playCta?.textContent?.trim() || '',
        hasFlickMystery,
        gameCardCount: gameCards.length,
        visibleTitledCards,
        truncatedTitles,
      };
    });
    checks.push({ id: 'START_ZERO_PULSING_BEACONS', pass: startAudit.pulsing === 0, detail: startAudit });
    checks.push({ id: 'START_ZERO_MIDAIR_HEX_PILLS', pass: startAudit.midAirHex === 0, detail: startAudit.midAirHex });
    checks.push({ id: 'START_CLEAR_PLAY_CTA', pass: startAudit.hasPlayCta && !startAudit.hasFlickMystery, detail: startAudit });
    checks.push({ id: 'START_VISIBLE_GAME_CARD_TITLES', pass: startAudit.visibleTitledCards >= 8 && startAudit.truncatedTitles.length === 0, detail: startAudit });
    if (startAudit.pulsing > 0) violations.push(`START_PULSING_BEACON_SLOP: ${startAudit.pulsing}`);
    if (startAudit.midAirHex > 0) violations.push(`START_MIDAIR_HEX_PILL_SLOP: ${startAudit.midAirHex}`);
    if (!startAudit.hasPlayCta || startAudit.hasFlickMystery) violations.push(`START_MISSING_PLAY_CTA_OR_FLICK: ${JSON.stringify(startAudit)}`);
    if (startAudit.visibleTitledCards < 8) violations.push(`START_GAME_CARD_TITLES_INVISIBLE: ${startAudit.visibleTitledCards}/${startAudit.gameCardCount}`);
    if (startAudit.truncatedTitles.length > 0) violations.push(`START_GAME_CARD_TITLE_TRUNCATED: ${startAudit.truncatedTitles.join(', ')}`);
  }

  // 2. Settings Folio Portrait 448x998
  const settingsBtn = page.locator('[data-testid="lobby-util-audio"], [data-open-folio="settings"]').first();
  if (await settingsBtn.isVisible()) {
    await settingsBtn.click({ force: true });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT_DIR, '02_settings_p448.png') });
    if (!isBefore) {
      const settingsAudit = await page.evaluate(() => {
        const txt = document.body.innerText || '';
        const hasVoicesLabel = /\bVoices\b/i.test(txt) && /\bSparse\b/i.test(txt);
        const sheet = document.querySelector('.folio-sheet, .parlor-folio, [data-folio-panel], .studio-drawer');
        const clipped = [];
        let woodTroughs = 0;
        if (sheet) {
          for (const el of sheet.querySelectorAll('button, [role="radio"], [role="switch"]')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && (r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1)) {
              clipped.push(el.textContent?.trim() || el.className);
            }
          }
          for (const el of sheet.querySelectorAll('*')) {
            const bg = getComputedStyle(el).backgroundImage || '';
            if (bg.includes('walnut_switch_trough')) woodTroughs += 1;
          }
        }
        return { hasVoicesLabel, clippedCount: clipped.length, clippedSample: clipped.slice(0, 5), woodTroughs };
      });
      checks.push({ id: 'SETTINGS_ZERO_VOICES_CONTROL', pass: !settingsAudit.hasVoicesLabel, detail: settingsAudit });
      checks.push({ id: 'SETTINGS_ZERO_CLIPPED_CONTROLS', pass: settingsAudit.clippedCount === 0, detail: settingsAudit });
      checks.push({ id: 'SETTINGS_ZERO_LEGACY_WOOD_TROUGHS', pass: settingsAudit.woodTroughs === 0, detail: settingsAudit.woodTroughs });
      if (settingsAudit.hasVoicesLabel) violations.push('SETTINGS_STILL_HAS_VOICES_TOGGLE');
      if (settingsAudit.clippedCount > 0) violations.push(`SETTINGS_CLIPPED_CONTROLS: ${settingsAudit.clippedSample.join(', ')}`);
      if (settingsAudit.woodTroughs > 0) violations.push(`SETTINGS_LEGACY_WOOD_TROUGHS: ${settingsAudit.woodTroughs}`);
    }
    const closeBtn = page.locator('[data-folio-close], .folio-close-btn, .folio-sheet__close, button[aria-label="Close"]').first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(550);
  }

  // 3. Venues Folio Portrait 448x998
  const venuesBtn = page.locator('[data-testid="lobby-util-worlds"], [data-open-folio="worlds_decks"]').first();
  if (await venuesBtn.isVisible()) {
    await venuesBtn.click({ force: true });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT_DIR, '03_venues_p448.png') });
    const closeBtn2 = page.locator('[data-folio-close], .folio-close-btn, .folio-sheet__close, button[aria-label="Close"]').first();
    if (await closeBtn2.isVisible().catch(() => false)) {
      await closeBtn2.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(450);
  }

  // 4. ALL 8 GAMES LIVE (2P / 3P / 4P) Portrait 448x998
  const games = [
    { file: '04_gofish3p_p448.png', gameId: 'go_fish', worldId: 'aquarium_slate', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 4101 },
    { file: '05_poker4p_p448.png', gameId: 'poker_holdem', worldId: 'aquarium_slate', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 4102 },
    { file: '06_hearts4p_p448.png', gameId: 'hearts', worldId: 'park_bench', playerCount: 4, opponents: ['bramwell', 'barnaby', 'vesper'], seed: 4103 },
    { file: '07_bj4p_p448.png', gameId: 'blackjack', worldId: 'velvet_club', playerCount: 4, opponents: ['bramwell', 'barnaby', 'vesper'], seed: 4104 },
    { file: '08_oldmaid3p_p448.png', gameId: 'old_maid', worldId: 'pullman_express', playerCount: 3, opponents: ['vesper', 'aldous'], seed: 4105 },
    { file: '09_crazy8s4p_p448.png', gameId: 'crazy_eights', worldId: 'kitchen_morning', playerCount: 4, opponents: ['clover', 'mochi', 'rocco'], seed: 4106 },
    { file: '10_gin2p_p448.png', gameId: 'gin_rummy', worldId: 'pullman_express', playerCount: 2, opponents: ['vesper'], seed: 4107 },
    { file: '11_war2p_p448.png', gameId: 'classic_war', worldId: 'conservatory_hearth', playerCount: 2, opponents: ['barnaby'], seed: 4108 },
  ];

  for (const g of games) {
    await page.evaluate(async (cfg) => {
      await window.__CLASSICS_APP__.setWorldAndDeck(cfg.worldId, 'classic_ivory');
      await window.__CLASSICS_APP__.startGame(cfg.gameId, {
        worldId: cfg.worldId,
        deckId: 'classic_ivory',
        playerCount: cfg.playerCount,
        opponents: cfg.opponents,
        seed: cfg.seed,
      });
    }, g);
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(OUT_DIR, g.file) });
    if (!isBefore) {
      const gAudit = await page.evaluate(() => {
        const txt = document.body.innerText || '';
        const hasTargetedSticker = /✓\s*TARGETED/i.test(txt);
        const chatBtns = document.querySelectorAll(
          '.quick-react-toggle, [data-quick-react-toggle="1"], .quick-react-bar, [data-testid="banter-quick-chat"], .parlor-quick-chat-btn, .bc-chat-pin, [data-testid="quick-chat-btn"]'
        ).length;
        const wordSaladBanter = Array.from(document.querySelectorAll('.bc-banter, [data-testid="bc-banter-rail"]')).filter(
          (el) => el.offsetParent !== null && (el.textContent || '').trim().length > 0
        ).length;
        const preset = document.body.dataset.cameraPreset || '';
        const hasMultiOrSplit = Boolean(
          document.querySelector('.bc-dual-monitors, .bc-triple-monitors, .bc-diagonal-split, .bc-split-screen, .bc-pip, [data-testid="bc-pip-cam"], [data-broadcast-layout]')
        );
        const pipEl = document.querySelector('.bc-pip-monitor, .bc-pip, [data-testid="bc-pip-cam"]');
        const pipRect = pipEl ? pipEl.getBoundingClientRect() : null;
        const pipActive = Boolean(pipRect && pipRect.width > 40 && pipRect.height > 40 && getComputedStyle(pipEl).display !== 'none' && getComputedStyle(pipEl).visibility !== 'hidden');
        const bugEl = document.querySelector('.bc-network-bug, [data-testid="bc-network-bug"]');
        const bugRect = bugEl ? bugEl.getBoundingClientRect() : null;
        const bugHeight = bugRect && bugRect.width > 10 ? Math.round(bugRect.height) : 0;
        const actionEl = document.querySelector('[data-testid="bc-action-statement"], .bc-action-statement');
        const actionRect = actionEl ? actionEl.getBoundingClientRect() : null;
        const actionBugOverlap = Boolean(
          bugRect && actionRect && bugRect.width > 10 && actionRect.width > 10 &&
          Math.min(bugRect.right, actionRect.right) - Math.max(bugRect.left, actionRect.left) > 4 &&
          Math.min(bugRect.bottom, actionRect.bottom) - Math.max(bugRect.top, actionRect.top) > 4
        );
        const actionFontPx = actionEl ? Number.parseFloat(getComputedStyle(actionEl).fontSize || '0') : 0;
        const monitorCount = Number(
          document.querySelector('[data-testid="bc-dual-monitors"]')?.getAttribute('data-monitor-count') || '0',
        );
        const footerLeftClips = [];
        for (const el of document.querySelectorAll('.parlor-bottom-bar *, .table-bottom-rail *, .parlor-footer-bar *')) {
          const r = el.getBoundingClientRect();
          if (r.width > 8 && r.height > 8 && (el.textContent || '').trim().length > 0 && r.left < -1) {
            footerLeftClips.push(`${el.textContent?.trim()} (x=${Math.round(r.left)})`);
          }
        }
        return { hasTargetedSticker, chatBtns, wordSaladBanter, preset, hasMultiOrSplit, pipActive, bugHeight, actionBugOverlap, actionFontPx, monitorCount, footerLeftClips };
      });
      if (gAudit.hasTargetedSticker) violations.push(`${g.gameId}: STILL_HAS_TARGETED_PILL_STICKER`);
      if (gAudit.chatBtns > 0) violations.push(`${g.gameId}: STILL_HAS_CHAT_BUBBLE_BTN (${gAudit.chatBtns})`);
      if (gAudit.wordSaladBanter > 0) violations.push(`${g.gameId}: STILL_SHOWING_WORD_SALAD_BANTER (${gAudit.wordSaladBanter})`);
      if (gAudit.footerLeftClips.length > 0) violations.push(`${g.gameId}: FOOTER_LEFT_CLIP (${gAudit.footerLeftClips.join(', ')})`);
      if (gAudit.bugHeight > 64) violations.push(`${g.gameId}: STRETCHED_NETWORK_BUG_SLAB (h=${gAudit.bugHeight}px)`);
      if (gAudit.actionBugOverlap) violations.push(`${g.gameId}: ACTION_STATEMENT_COLLIDES_NETWORK_BUG`);
      if ((g.gameId === 'poker_holdem' || g.gameId === 'crazy_eights') && g.playerCount === 4 && gAudit.monitorCount < 3) {
        violations.push(`${g.gameId}: 4P_EXPECTED_3UP_MONITORS_GOT_${gAudit.monitorCount}`);
      }
      if (g.gameId === 'hearts' && g.playerCount === 4 && gAudit.monitorCount < 3 && !gAudit.pipActive) {
        violations.push(`${g.gameId}: 4P_HEARTS_EXPECTED_3UP_OR_GRANDSLAM_PIP_GOT_NONE`);
      }
      checks.push({ id: `GAME_${g.gameId.toUpperCase()}`, pass: !gAudit.hasTargetedSticker && gAudit.chatBtns === 0 && gAudit.wordSaladBanter === 0 && gAudit.footerLeftClips.length === 0, detail: gAudit });
    }
  }

  // 4.5. Interactive Live Action Statement + Diagonal Split Proof (War Clash & Go Fish Ask)
  if (!isBefore) {
    // War Clash capture: trigger a flip to prove live Action Statement & Diagonal Split!
    await page.evaluate(async () => {
      await window.__CLASSICS_APP__.setWorldAndDeck('conservatory_hearth', 'classic_ivory');
      await window.__CLASSICS_APP__.startGame('classic_war', {
        worldId: 'conservatory_hearth',
        deckId: 'classic_ivory',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 4108,
      });
    });
    await page.waitForTimeout(1000);
    await page.mouse.click(120, 680);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT_DIR, '13_war_clash_live_p448.png') });

    // 4.6. Secondary Screens Parity Sweep ("Zero Atari Side-Games" — Setup, Rivals, Decks, Daily, Poker Raise Drawer, Landscape Go Fish)
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__), undefined, { timeout: 60000 });
    await injectSafeArea();
    await page.waitForTimeout(900);
    const secButtons = [
      { sel: '[data-testid="start-setup-btn"]', file: '14_setup_modal_p448.png' },
      { sel: '[data-testid="lobby-util-partners"], [data-open-folio="partners"]', file: '15_rivals_folio_p448.png' },
      { sel: '[data-testid="lobby-util-decks"], [data-open-folio="decks"]', file: '16_decks_folio_p448.png' },
      { sel: '[data-testid="lobby-util-rules_daily"], [data-open-folio="daily"]', file: '17_daily_folio_p448.png' },
    ];
    for (const sb of secButtons) {
      const btn = page.locator(sb.sel).first();
      if (await btn.isVisible()) {
        await btn.click({ force: true });
        await page.waitForTimeout(750);
        if (sb.file === '16_decks_folio_p448.png') {
          const deckArt = await page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll('.deck-strip-item img, img.deck-choice__tuck, img.deck-choice__back, img.deck-choice__face-thumb, .deck-choice img, [data-pick-deck] img, [data-deck-id] img'));
            const loaded = imgs.filter((el) => el.complete && el.naturalWidth >= 48).length;
            const bgCards = Array.from(document.querySelectorAll('.deck-strip-item *, .deck-choice *, [data-pick-deck] *, [data-deck-id] *')).filter((el) => {
              const bg = getComputedStyle(el).backgroundImage || '';
              return bg.includes('url(') && !bg.includes('none');
            }).length;
            return { imgs: imgs.length, loaded, bgCards };
          });
          if (deckArt.loaded < 6 && deckArt.bgCards < 6) {
            violations.push(`DECKS_FOLIO_BLANK_BLACK_CARDS: loadedImgs=${deckArt.loaded}/${deckArt.imgs} bgCards=${deckArt.bgCards}`);
          }
          checks.push({ id: 'DECKS_FOLIO_REAL_ART', pass: deckArt.loaded >= 6 || deckArt.bgCards >= 6, detail: deckArt });
        }
        await page.screenshot({ path: path.join(OUT_DIR, sb.file) });
        const closeSec = page.locator('[data-folio-close], .folio-close-btn, .folio-sheet__close, button[aria-label="Close"]').first();
        if (await closeSec.isVisible().catch(() => false)) {
          await closeSec.click();
        } else {
          await page.keyboard.press('Escape');
        }
        await page.waitForTimeout(400);
      }
    }

    // Landscape 998x448 Go Fish 3P Dual Monitors check
    await page.setViewportSize({ width: 998, height: 448 });
    await page.evaluate(async () => {
      await window.__CLASSICS_APP__.setWorldAndDeck('aquarium_slate', 'classic_ivory');
      await window.__CLASSICS_APP__.startGame('go_fish', {
        worldId: 'aquarium_slate',
        deckId: 'classic_ivory',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        seed: 4101,
      });
    });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT_DIR, '18_gofish3p_l998.png') });

    // 4.7. Wave 4.5 All-4-TV-Broadcast-Styles Live Visual Proof (Portrait 448x998 @ 3x DPR)
    await page.setViewportSize({ width: 448, height: 998 });
    const tvStyleShots = [
      { style: 'championship_wsop', gameId: 'poker_holdem', worldId: 'aquarium_slate', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], file: '19_style_wsop_p448.png' },
      { style: 'grand_slam_invitational', gameId: 'hearts', worldId: 'park_bench', playerCount: 4, opponents: ['bramwell', 'barnaby', 'vesper'], file: '20_style_grandslam_p448.png' },
      { style: 'studio_showtime', gameId: 'crazy_eights', worldId: 'kitchen_morning', playerCount: 4, opponents: ['clover', 'mochi', 'rocco'], file: '21_style_showtime_p448.png' },
      { style: 'late_night_cinema', gameId: 'blackjack', worldId: 'velvet_club', playerCount: 4, opponents: ['bramwell', 'barnaby', 'vesper'], file: '22_style_noir_p448.png' },
    ];
    for (const st of tvStyleShots) {
      await page.evaluate(async (cfg) => {
        try {
          const raw = localStorage.getItem('the_classics_save_v1');
          const parsed = raw ? JSON.parse(raw) : { profile: {} };
          parsed.profile = { ...(parsed.profile || {}), broadcastStyle: cfg.style };
          localStorage.setItem('the_classics_save_v1', JSON.stringify(parsed));
        } catch {}
        document.body.dataset.broadcastStyle = cfg.style;
        document.body.dataset.tvTelevisedStyle = cfg.style;
        await window.__CLASSICS_APP__.setWorldAndDeck(cfg.worldId, 'classic_ivory');
        await window.__CLASSICS_APP__.startGame(cfg.gameId, {
          worldId: cfg.worldId,
          deckId: 'classic_ivory',
          playerCount: cfg.playerCount,
          opponents: cfg.opponents,
          seed: 4199,
        });
      }, st);
      await page.waitForTimeout(1600);
      await page.screenshot({ path: path.join(OUT_DIR, st.file) });
    }
    // Restore 'auto' style cleanly after capturing all 4 network looks
    await page.evaluate(() => {
      try {
        const raw = localStorage.getItem('the_classics_save_v1');
        const parsed = raw ? JSON.parse(raw) : { profile: {} };
        parsed.profile = { ...(parsed.profile || {}), broadcastStyle: 'auto' };
        localStorage.setItem('the_classics_save_v1', JSON.stringify(parsed));
      } catch {}
    });

    // 4.8. HARD 6-Max TV Mode 5-Up Gate (`15/100` Cardboard Wide-View Ban — MUST have monitorCount >= 5!)
    for (const cfg of [
      { w: 998, h: 448, file: '23_poker6max_tv_l998.png', id: 'POKER_6MAX_L998_5UP' },
      { w: 1280, h: 800, file: '24_poker6max_tv_d1280.png', id: 'POKER_6MAX_D1280_5UP' },
    ]) {
      await page.setViewportSize({ width: cfg.w, height: cfg.h });
      await page.evaluate(async () => {
        await window.__CLASSICS_APP__.setWorldAndDeck('park_bench', 'classic_ivory');
        await window.__CLASSICS_APP__.startGame('poker_holdem', {
          worldId: 'park_bench',
          deckId: 'classic_ivory',
          playerCount: 6,
          opponents: ['barnaby', 'vesper', 'mochi', 'bramwell', 'pip'],
          seed: 4606,
        });
      });
      await page.waitForTimeout(2200);
      await page.screenshot({ path: path.join(OUT_DIR, cfg.file) });
      const sixAudit = await page.evaluate(() => {
        const bugEl = document.querySelector('.bc-network-bug, [data-testid="bc-network-bug"], .bc-channel-bug');
        const bugRect = bugEl ? bugEl.getBoundingClientRect() : null;
        const pipEl = document.querySelector('.bc-pip-monitor, .bc-pip, [data-testid="bc-pip-cam"]');
        const pipRect = pipEl ? pipEl.getBoundingClientRect() : null;
        const ghostPip = Boolean(
          pipRect && pipRect.width > 30 && pipRect.height > 30 &&
          getComputedStyle(pipEl).display !== 'none' && getComputedStyle(pipEl).visibility !== 'hidden' &&
          Number(getComputedStyle(pipEl).opacity || '1') > 0.05
        );
        return {
          monitorCount: Number(
            document.querySelector('[data-testid="bc-dual-monitors"]')?.getAttribute('data-monitor-count') || '0',
          ),
          preset: document.body.dataset.cameraPreset || '',
          bugHeight: bugRect && bugRect.width > 10 ? Math.round(bugRect.height) : 0,
          ghostPip,
        };
      });
      if (sixAudit.monitorCount < 5) {
        violations.push(`${cfg.id}: 6MAX_TV_MODE_DROPPED_TO_WIDE_CARDBOARD (monitorCount=${sixAudit.monitorCount}, preset=${sixAudit.preset})`);
      }
      if (sixAudit.bugHeight > 64) {
        violations.push(`${cfg.id}: STRETCHED_NETWORK_BUG_SLAB (h=${sixAudit.bugHeight}px)`);
      }
      if (sixAudit.ghostPip) {
        violations.push(`${cfg.id}: GHOST_PIP_WIREFRAME_OVER_5UP_MONITORS`);
      }
      checks.push({ id: cfg.id, pass: sixAudit.monitorCount >= 5 && sixAudit.bugHeight <= 64 && !sixAudit.ghostPip, detail: sixAudit });
    }
    // Also capture Classic Seated 6-Max Park at 1280x800 to inspect Graphics's 04b rebuild vs Producer's 15/100 wide shot!
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      window.__CLASSICS_APP__.setCameraViewMode?.('classic_seated');
    });
    await page.waitForTimeout(1400);
    const classicGhostPip = await page.evaluate(() => {
      const pipEl = document.querySelector('.bc-pip-monitor, .bc-pip, [data-testid="bc-pip-cam"]');
      const pipRect = pipEl ? pipEl.getBoundingClientRect() : null;
      return Boolean(
        pipRect && pipRect.width > 30 && pipRect.height > 30 &&
        getComputedStyle(pipEl).display !== 'none' && getComputedStyle(pipEl).visibility !== 'hidden' &&
        Number(getComputedStyle(pipEl).opacity || '1') > 0.05
      );
    });
    if (classicGhostPip) {
      violations.push('POKER_6MAX_CLASSIC_D1280: GHOST_PIP_WIREFRAME_LEAKED_INTO_CLASSIC');
    }
    await page.screenshot({ path: path.join(OUT_DIR, '25_poker6max_classic_d1280.png') });

    // 4.9. Official North Star Portrait Plates 02b (Aquarium + Gus) & 01b (Park + Hector) for north_star_visual_gate.py
    await page.setViewportSize({ width: 448, height: 998 });
    await page.evaluate(async () => {
      window.__CLASSICS_APP__.setCameraViewMode?.('tv_broadcast');
      await window.__CLASSICS_APP__.setWorldAndDeck('aquarium_slate', 'classic_ivory');
      await window.__CLASSICS_APP__.startGame('poker_holdem', {
        worldId: 'aquarium_slate',
        deckId: 'classic_ivory',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 4202,
      });
    });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT_DIR, '26_ns_02b_aquarium_gus_p448.png') });

    await page.evaluate(async () => {
      await window.__CLASSICS_APP__.setWorldAndDeck('park_bench', 'classic_ivory');
      await window.__CLASSICS_APP__.startGame('poker_holdem', {
        worldId: 'park_bench',
        deckId: 'classic_ivory',
        playerCount: 2,
        opponents: ['bramwell'],
        seed: 4201,
      });
    });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT_DIR, '27_ns_01b_park_hector_p448.png') });
  }

  // 5. Desktop Start Screen 1280x800 + Hard 8/8 Loaded Game Cover Image Verification
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__), undefined, { timeout: 60000 });
  await page.waitForTimeout(1800);
  if (!isBefore) {
    const deskCovers = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('.s4-game-card img, .collector-game-card__artwork, .start-game-card img'));
      const total = imgs.length;
      const loaded = imgs.filter((img) => {
        const el = img;
        const r = el.getBoundingClientRect();
        return el.complete && el.naturalWidth >= 64 && r.width >= 32 && r.height >= 32 && getComputedStyle(el).opacity !== '0';
      }).length;
      return { total, loaded };
    });
    if (deskCovers.total < 8 || deskCovers.loaded < 8) {
      violations.push(`DESKTOP_START_BLANK_COVERS: loaded=${deskCovers.loaded}/${deskCovers.total} (expected 8/8)`);
    }
    checks.push({ id: 'DESKTOP_START_8_LOADED_COVERS', pass: deskCovers.loaded >= 8, detail: deskCovers });
  }
  await page.screenshot({ path: path.join(OUT_DIR, '12_start_d1280.png') });

  if (!isBefore) {
    // Stitch side-by-side BEFORE vs AFTER collages + HARD LAPLACIAN BLUR / SHARPNESS AUDIT (Producer 12:20 PM Mandate!)
    const pyStitch = `
import os, glob, json
import numpy as np
from PIL import Image, ImageDraw
bdir = ${JSON.stringify(BEFORE_DIR)}
adir = ${JSON.stringify(AFTER_DIR)}
cdir = ${JSON.stringify(COLLAGE_DIR)}

def lap_var(arr_gray):
    g = arr_gray.astype(np.float32)
    lap = (-4.0 * g[1:-1, 1:-1] + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:])
    return float(np.var(lap))

blur_scores = {}
blur_alerts = []
for fn in sorted(os.listdir(adir)):
    if not fn.endswith('.png'): continue
    ap = os.path.join(adir, fn)
    ai = Image.open(ap).convert('RGB')
    gray_nat = np.asarray(ai.convert('L'))
    Hn, Wn = gray_nat.shape
    bg_nat_crop = gray_nat[int(Hn*0.10):int(Hn*0.42), int(Wn*0.04):int(Wn*0.96)]
    mid_nat_crop = gray_nat[int(Hn*0.30):int(Hn*0.65), int(Wn*0.05):int(Wn*0.95)]
    tbl_nat_crop = gray_nat[int(Hn*0.58):int(Hn*0.88), int(Wn*0.05):int(Wn*0.95)]
    s_full = round(lap_var(gray_nat), 1)
    s_bg = round(lap_var(bg_nat_crop), 1)
    s_mid = round(lap_var(mid_nat_crop), 1)
    s_tbl = round(lap_var(tbl_nat_crop), 1)
    bg_rat = round(s_bg / (lap_var(bg_nat_crop[::2, ::2]) + 1e-6), 3)
    mid_rat = round(s_mid / (lap_var(mid_nat_crop[::2, ::2]) + 1e-6), 3)
    # 6x4 Zonal Tile Blur Scan (catches localized soft floor voids, wall seams & blurry monitor tiles!)
    th, tw = max(16, Hn // 6), max(16, Wn // 4)
    worst_tile_lap = 999999.0
    worst_tile_id = 'r0c0'
    for r in range(1, 5):  # skip solid obsidian top/bottom HUD chrome rows 0 & 5
        for c in range(4):
            tile = gray_nat[r*th:(r+1)*th, c*tw:(c+1)*tw]
            tl = round(lap_var(tile), 1)
            if tl < worst_tile_lap:
                worst_tile_lap = tl
                worst_tile_id = f'r{r}c{c}'
    entry = {
        'full': s_full, 'bgTop': s_bg, 'bgRatio': bg_rat,
        'midChar': s_mid, 'midRatio': mid_rat, 'bottomTable': s_tbl,
        'worstTileLap': worst_tile_lap, 'worstTileId': worst_tile_id,
    }
    bp = os.path.join(bdir, fn)
    if os.path.exists(bp):
        bi = Image.open(bp).convert('RGB')
        b_gray = np.asarray(bi.convert('L'))
        bHn, bWn = b_gray.shape
        entry['beforeFull'] = round(lap_var(b_gray), 1)
        entry['beforeBgTop'] = round(lap_var(b_gray[int(bHn*0.10):int(bHn*0.42), int(bWn*0.04):int(bWn*0.96)]), 1)
        h = max(bi.height, ai.height)
        pad = 24
        hdr = 54
        canvas = Image.new('RGB', (bi.width + ai.width + pad * 3, h + hdr + pad), (16, 18, 22))
        draw = ImageDraw.Draw(canvas)
        draw.text((pad, 16), f'BEFORE ($7.99 Release C): {fn} | NatSharp={entry["beforeFull"]} Bg={entry["beforeBgTop"]}', fill=(240, 170, 110))
        draw.text((pad * 2 + bi.width, 16), f'AFTER (Stage 4 Overhaul): {fn} | NatSharp={s_full} Bg={s_bg} (r={bg_rat}) MinTile={worst_tile_lap}@{worst_tile_id}', fill=(130, 240, 160))
        canvas.paste(bi, (pad, hdr))
        canvas.paste(ai, (pad * 2 + bi.width, hdr))
        canvas.save(os.path.join(cdir, 'COMPARE_' + fn))
    blur_scores[fn] = entry
    # Flag native 3x-DPR upscaling blur & zonal dead-floor voids on 3D gameplay frames (ignore dark obsidian modal backdrops)
    if not any(k in fn for k in ('settings', 'setup', 'folio')):
        if s_bg < 700.0 or bg_rat < 0.26:
            blur_alerts.append(f'{fn}: BLURRY_BG_TOP (natLap={s_bg}, ratio={bg_rat})')
        if s_mid < 700.0 or mid_rat < 0.26:
            blur_alerts.append(f'{fn}: BLURRY_MID_CHAR (natLap={s_mid}, ratio={mid_rat})')
        if worst_tile_lap < 45.0:
            blur_alerts.append(f'{fn}: ZONAL_BLUR_VOID ({worst_tile_id} lap={worst_tile_lap} < 45)')

with open(os.path.join(adir, 'stage4_blur_audit.json'), 'w') as f:
    json.dump({'blurScores': blur_scores, 'blurAlerts': blur_alerts}, f, indent=2)
print('STITCHED_COLLAGES=' + str(len(glob.glob(os.path.join(cdir, 'COMPARE_*.png')))))
print('BLUR_ALERTS=' + str(len(blur_alerts)))
for a in blur_alerts[:12]:
    print('  BLUR_ALERT: ' + a)
`;
    const stitchOut = execFileSync('python', ['-c', pyStitch], { encoding: 'utf8' });
    console.log(stitchOut.trim());
    let blurAudit = { blurScores: {}, blurAlerts: [] };
    try {
      blurAudit = JSON.parse(fs.readFileSync(path.join(AFTER_DIR, 'stage4_blur_audit.json'), 'utf8'));
    } catch {}

    const report = {
      timestamp: new Date().toISOString(),
      consoleErrorCount: consoleErrors.length,
      failed404Count: failed404.length,
      consoleErrors: consoleErrors.slice(0, 10),
      failed404: failed404.slice(0, 10),
      violations,
      blurAlerts: blurAudit.blurAlerts ?? [],
      blurScores: blurAudit.blurScores ?? {},
      checks,
      overallPass: violations.length === 0 && consoleErrors.length === 0 && failed404.length === 0,
    };
    fs.writeFileSync(path.join(AFTER_DIR, 'stage4_judge_report.json'), JSON.stringify(report, null, 2));
    console.log(`STAGE4_JUDGE=${report.overallPass ? 'PASS' : 'FAIL'} violations=${violations.length} errors=${consoleErrors.length} failed404=${failed404.length}`);
    if (violations.length) console.log('VIOLATIONS:\n - ' + violations.join('\n - '));
  } else {
    console.log('STAGE4_BEFORE_BASELINE=CAPTURED (12 PNGs locked)');
  }
} finally {
  await ctx.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
}
