import { chromium } from 'playwright-core';

const BASE_URL = 'http://127.0.0.1:4173/';

async function main() {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: ['--window-size=480,1040', '--disk-cache-size=1048576'],
  });

  const context = await browser.newContext({
    viewport: { width: 448, height: 998 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  await context.addInitScript(() => {
    const stats = {
      newAudioCalls: 0,
      audioPlayRejections: 0,
      bufferSourcesCreated: 0,
      activeBufferSources: 0,
      peakActiveBufferSources: 0,
      peakBreakdown: [],
    };
    window.__S5_C2_STATS = stats;
    const liveSources = new Set();
    const OrigAudio = window.Audio;
    if (OrigAudio) {
      const PatchedAudio = function (...args) {
        stats.newAudioCalls += 1;
        const el = new OrigAudio(...args);
        const origPlay = el.play.bind(el);
        el.play = (...pArgs) => {
          const p = origPlay(...pArgs);
          if (p && typeof p.catch === 'function') p.catch(() => { stats.audioPlayRejections += 1; });
          return p;
        };
        return el;
      };
      PatchedAudio.prototype = OrigAudio.prototype;
      window.Audio = PatchedAudio;
    }
    const OrigAC = window.AudioContext || window.webkitAudioContext;
    if (OrigAC) {
      const origCreateBS = OrigAC.prototype.createBufferSource;
      OrigAC.prototype.createBufferSource = function (...args) {
        const src = origCreateBS.apply(this, args);
        stats.bufferSourcesCreated += 1;
        let active = false;
        const entry = { loop: false, dur: 0, when: 0 };
        const origStart = src.start.bind(src);
        src.start = (...sArgs) => {
          if (!active) {
            active = true;
            entry.loop = Boolean(src.loop);
            entry.dur = Number((src.buffer?.duration ?? 0).toFixed(2));
            entry.when = Number((typeof sArgs[0] === 'number' ? sArgs[0] : 0).toFixed(2));
            liveSources.add(entry);
            stats.activeBufferSources += 1;
            if (stats.activeBufferSources > stats.peakActiveBufferSources) {
              stats.peakActiveBufferSources = stats.activeBufferSources;
              stats.peakBreakdown = Array.from(liveSources).map((x) => `${x.loop ? 'L' : '1'}:${x.dur}s`);
            }
          }
          return origStart(...sArgs);
        };
        src.addEventListener('ended', () => {
          if (active) {
            active = false;
            liveSources.delete(entry);
            stats.activeBufferSources = Math.max(0, stats.activeBufferSources - 1);
          }
        });
        return src;
      };
    }
  });

  const page = await context.newPage();
  const consoleErrs = [];
  const failedReqs = [];
  const audioReqs = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', (e) => consoleErrs.push(String(e)));
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('/audio/')) {
      audioReqs.push({ url: u.replace(BASE_URL, ''), status: res.status() });
      if (res.status() >= 400) failedReqs.push(`${res.status()} ${u}`);
    }
  });

  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => b.offsetParent !== null),
      undefined,
      { timeout: 90000 },
    );
    await page.waitForTimeout(1200);

    // 1. Launch Texas Hold'em Poker to exercise Casino mix + In-Game Station Switcher HUD!
    const pokerBtn = page.locator('button:visible, [role="button"]:visible').filter({ hasText: /hold.?em|poker/i }).first();
    await pokerBtn.click();
    await page.waitForTimeout(1500);
    const dealBtn = page.locator('[data-testid="pregame-deal-btn"]:visible').first();
    if (await dealBtn.count() > 0) await dealBtn.click();
    await page.waitForTimeout(2500);

    // 2. Open In-Game Club Radio / Station Switcher HUD via trusted click!
    const musicBtn = page.locator('[data-testid="console-music-btn"]:visible').first();
    let stationBefore = 'N/A';
    let stationAfterNext = 'N/A';
    let stationAfterPick = 'N/A';
    let loopBefore = 'N/A';
    let loopAfter = 'N/A';
    if (await musicBtn.count() > 0) {
      const box = await musicBtn.boundingBox();
      if (box) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      } else {
        await musicBtn.click({ force: true });
      }
      await page.waitForTimeout(700);
      const nowPlaying = page.locator('[data-testid="table-music-now-playing"]').first();
      stationBefore = (await nowPlaying.count()) > 0 ? ((await nowPlaying.textContent()) ?? '').trim() : 'POPOVER_CLOSED';

      const loopBtn = page.locator('[data-testid="table-music-loop"]:visible').first();
      if (await loopBtn.count() > 0) {
        loopBefore = ((await loopBtn.textContent({ timeout: 3000 }).catch(() => '')) ?? '').trim();
        await loopBtn.click({ force: true, timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(450);
        const loopBtn2 = page.locator('[data-testid="table-music-loop"]:visible').first();
        loopAfter = (await loopBtn2.count()) > 0
          ? ((await loopBtn2.textContent({ timeout: 3000 }).catch(() => '')) ?? '').trim()
          : 'CLOSED';
        if ((await loopBtn2.count()) > 0) {
          await loopBtn2.click({ force: true, timeout: 3000 }).catch(() => {}); // restore Radio
          await page.waitForTimeout(300);
        }
      }

      const nextBtn = page.locator('[data-testid="table-music-next"]:visible').first();
      if (await nextBtn.count() > 0) {
        await nextBtn.click({ force: true, timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(800);
        stationAfterNext = ((await nowPlaying.textContent({ timeout: 3000 }).catch(() => '')) ?? '').trim();
      }

      const track7 = page.locator('[data-testid="table-music-track-7"]:visible').first();
      if (await track7.count() > 0) {
        await track7.click({ force: true, timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(900);
        stationAfterPick = ((await nowPlaying.textContent({ timeout: 3000 }).catch(() => '')) ?? '').trim();
      }
      // Close popover
      if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(400);
    }

    // 3. Play 2 interactive Poker actions (Check/Call/Raise) to trigger Casino betting foley & Flop!
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(2200);
      const act = page.locator('button:visible:not([disabled])').filter({ hasText: /check|call|bet|deal|next/i }).first();
      if (await act.count() > 0) await act.click().catch(() => {});
    }
    await page.waitForTimeout(2000);

    const stats = await page.evaluate(() => ({ ...window.__S5_C2_STATS }));
    const musicUrls = [...new Set(audioReqs.filter((r) => r.url.includes('/music/')).map((r) => r.url))];
    const wipeUrls = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const voiceUrls = audioReqs.filter((r) => r.url.includes('voice_'));

    const musicIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-testid*="music"], button[aria-label*="Music"], button[aria-label*="Radio"]'))
        .map((e) => `${e.dataset.testid || e.getAttribute('aria-label')}:${e.offsetParent !== null}`),
    );
    console.log('=== STAGE 5 INTERACTIVE STATION SWITCHER + POKER CASINO AUDIT ===');
    console.log(`MUSIC_UI_ELS=${JSON.stringify(musicIds)}`);
    console.log(`STATION_BEFORE="${stationBefore}" -> AFTER_NEXT="${stationAfterNext}" -> AFTER_PICK_7="${stationAfterPick}"`);
    console.log(`LOOP_TOGGLE="${loopBefore}" -> "${loopAfter}"`);
    console.log(`AUDIO_REQS=${audioReqs.length} | FAILED_404=${failedReqs.length} | CONSOLE_ERRS=${consoleErrs.length}`);
    console.log(`NEW_AUDIO_CALLS=${stats.newAudioCalls} | PLAY_REJECTIONS=${stats.audioPlayRejections} | PEAK_ACTIVE_SOURCES=${stats.peakActiveBufferSources}`);
    console.log(`PEAK_BREAKDOWN=${JSON.stringify(stats.peakBreakdown)}`);
    console.log(`MUSIC_URLS=${JSON.stringify(musicUrls)}`);
    console.log(`WIPE_REQS=${wipeUrls.length} | VOICE_REQS=${voiceUrls.length}`);
  } finally {
    if (consoleErrs.length > 0) console.log('CONSOLE_ERRORS:', consoleErrs.slice(0, 8));
    if (failedReqs.length > 0) console.log('FAILED_REQS:', failedReqs.slice(0, 8));
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
