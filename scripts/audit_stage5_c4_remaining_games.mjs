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
    const stats = { newAudioCalls: 0, audioPlayRejections: 0, rmsDb: -140 };
    window.__S5_REM_STATS = stats;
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
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...cArgs) {
      try {
        const dest = cArgs[0];
        if (dest && dest.context && dest === dest.context.destination && !dest.context.__remAn) {
          const ctx = dest.context;
          const an = ctx.createAnalyser();
          an.fftSize = 1024;
          ctx.__remAn = an;
          const buf = new Float32Array(an.fftSize);
          setInterval(() => {
            if (ctx.state !== 'running') return;
            an.getFloatTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
            stats.rmsDb = Number((20 * Math.log10(Math.max(Math.sqrt(sum / buf.length), 1e-7))).toFixed(1));
          }, 500);
        }
        if (dest && dest.context && dest === dest.context.destination && dest.context.__remAn && this !== dest.context.__remAn) {
          try { origConnect.call(this, dest.context.__remAn); } catch {}
        }
      } catch {}
      return origConnect.apply(this, cArgs);
    };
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

  const launchGame = async (re) => {
    const btn = page.locator('button:visible, [role="button"]:visible').filter({ hasText: re }).first();
    if (await btn.count() > 0) {
      await btn.click();
      await page.waitForTimeout(1300);
      const dealBtn = page.locator('[data-testid="pregame-deal-btn"]:visible').first();
      if (await dealBtn.count() > 0) {
        await dealBtn.click();
        await page.waitForTimeout(2200);
      }
      return true;
    }
    return false;
  };

  const returnHome = async () => {
    const backBtn = page.locator('[data-testid="pin-home"]:visible, [data-testid="pregame-back-btn"]:visible').first();
    if (await backBtn.count() > 0) {
      await backBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(700);
      const leaveBtn = page.locator('[data-testid="home-confirm-leave"]:visible').first();
      if (await leaveBtn.count() > 0) {
        await leaveBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(1000);
      }
    }
  };

  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => b.offsetParent !== null),
      undefined,
      { timeout: 90000 },
    );
    await page.waitForTimeout(1000);

    const launched = [];
    for (const [name, re] of [
      ['gin_rummy', /gin\s*rummy/i],
      ['hearts', /\bhearts\b/i],
      ['crazy_eights', /crazy\s*eights/i],
    ]) {
      if (await launchGame(re)) {
        launched.push(name);
        await page.waitForTimeout(2600);
        await returnHome();
      }
    }

    // Live Own Music Mode zero-leak check via Start Hub Audio Folio!
    let ownMusicCheck = 'SKIPPED';
    const settingsBtn = page.locator('[data-testid="lobby-util-audio"]:visible').first();
    if (await settingsBtn.count() > 0) {
      await settingsBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(700);
      const ownBtn = page.locator('[data-testid="toggle-own-music"]:visible').first();
      if (await ownBtn.count() > 0) {
        const rmsBefore = await page.evaluate(() => window.__S5_REM_STATS.rmsDb);
        await ownBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(1400);
        const rmsOn = await page.evaluate(() => window.__S5_REM_STATS.rmsDb);
        await ownBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(1200);
        const rmsOff = await page.evaluate(() => window.__S5_REM_STATS.rmsDb);
        ownMusicCheck = `before=${rmsBefore}dB -> ownMusicON=${rmsOn}dB -> restoredOFF=${rmsOff}dB`;
      }
    }

    const stats = await page.evaluate(() => window.__S5_REM_STATS);
    const badTension = audioReqs.filter((r) => r.url.includes('tension_pulse') || r.url.includes('heartbeat'));
    const wipeReqs = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const voiceReqs = audioReqs.filter((r) => /(^|\/)voice_/i.test(r.url));
    console.log(`REM_GAMES_LAUNCHED=${JSON.stringify(launched)}`);
    console.log(`OWN_MUSIC_LIVE=${ownMusicCheck}`);
    console.log(`NEW_AUDIO_CALLS=${stats.newAudioCalls} PLAY_REJECTIONS=${stats.audioPlayRejections}`);
    console.log(`CASUAL_TENSION_OR_HB=${badTension.length} WIPE_REQS=${wipeReqs.length} VOICE_REQS=${voiceReqs.length}`);
    console.log(`AUDIO_REQS=${audioReqs.length} FAILED_404=${failedReqs.length} CONSOLE_ERRS=${consoleErrs.length}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
