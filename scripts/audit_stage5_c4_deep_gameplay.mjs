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
    const t0 = performance.now();
    const log = {
      newAudioCalls: 0,
      audioPlayRejections: 0,
      bufferSourcesCreated: 0,
      activeBufferSources: 0,
      peakActiveBufferSources: 0,
      peakBreakdown: [],
      audioEvents: [],
      rmsSamples: [],
    };
    window.__S5_DEEP_LOG = log;
    const liveSources = new Set();
    const OrigAudio = window.Audio;
    if (OrigAudio) {
      const PatchedAudio = function (...args) {
        log.newAudioCalls += 1;
        const el = new OrigAudio(...args);
        const origPlay = el.play.bind(el);
        el.play = (...pArgs) => {
          const p = origPlay(...pArgs);
          if (p && typeof p.catch === 'function') p.catch(() => { log.audioPlayRejections += 1; });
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
        log.bufferSourcesCreated += 1;
        let active = false;
        const entry = { loop: false, dur: 0 };
        const origStart = src.start.bind(src);
        src.start = (...sArgs) => {
          if (!active) {
            active = true;
            entry.loop = Boolean(src.loop);
            entry.dur = Number((src.buffer?.duration ?? 0).toFixed(2));
            liveSources.add(entry);
            log.activeBufferSources += 1;
            if (log.activeBufferSources > log.peakActiveBufferSources) {
              log.peakActiveBufferSources = log.activeBufferSources;
              log.peakBreakdown = Array.from(liveSources).map((x) => `${x.loop ? 'L' : '1'}:${x.dur}s`);
            }
            const tSec = Number(((performance.now() - t0) / 1000).toFixed(2));
            log.audioEvents.push({ tSec, loop: entry.loop, dur: entry.dur });
          }
          return origStart(...sArgs);
        };
        src.addEventListener('ended', () => {
          if (active) {
            active = false;
            liveSources.delete(entry);
            log.activeBufferSources = Math.max(0, log.activeBufferSources - 1);
          }
        });
        return src;
      };
      // Tap destination with a silent passive AnalyserNode to verify real continuous audible output past 55s!
      const origConnect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (...cArgs) {
        try {
          const dest = cArgs[0];
          if (dest && dest.context && dest === dest.context.destination && !dest.context.__deepAnalyser) {
            const ctx = dest.context;
            const an = ctx.createAnalyser();
            an.fftSize = 1024;
            ctx.__deepAnalyser = an;
            const buf = new Float32Array(an.fftSize);
            setInterval(() => {
              if (ctx.state !== 'running') return;
              an.getFloatTimeDomainData(buf);
              let sum = 0;
              for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
              const rms = Math.sqrt(sum / buf.length);
              const db = Number((20 * Math.log10(Math.max(rms, 1e-7))).toFixed(1));
              const tSec = Number(((performance.now() - t0) / 1000).toFixed(1));
              log.rmsSamples.push({ tSec, db });
            }, 2500);
          }
          if (dest && dest.context && dest === dest.context.destination && dest.context.__deepAnalyser && this !== dest.context.__deepAnalyser) {
            try { origConnect.call(this, dest.context.__deepAnalyser); } catch {}
          }
        } catch {}
        return origConnect.apply(this, cArgs);
      };
    }
  });

  const page = await context.newPage();
  const consoleErrs = [];
  const failedReqs = [];
  const audioReqs = [];
  const tStart = Date.now();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', (e) => consoleErrs.push(String(e)));
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('/audio/')) {
      const tSec = Number(((Date.now() - tStart) / 1000).toFixed(2));
      audioReqs.push({ tSec, url: u.replace(BASE_URL, ''), status: res.status() });
      if (res.status() >= 400) failedReqs.push(`${res.status()} ${u}`);
    }
  });

  const launchGame = async (re) => {
    const btn = page.locator('button:visible, [role="button"]:visible').filter({ hasText: re }).first();
    if (await btn.count() > 0) {
      await btn.click();
      await page.waitForTimeout(1400);
      const dealBtn = page.locator('[data-testid="pregame-deal-btn"]:visible').first();
      if (await dealBtn.count() > 0) {
        await dealBtn.click();
        await page.waitForTimeout(2000);
      }
      return true;
    }
    return false;
  };

  const returnHome = async () => {
    const backBtn = page.locator('[data-testid="console-home-btn"]:visible, button[aria-label*="Back"]:visible, button[aria-label*="Home"]:visible').first();
    if (await backBtn.count() > 0) {
      await backBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(800);
      const leaveBtn = page.locator('button:visible').filter({ hasText: /leave|hub|home|confirm|yes/i }).first();
      if (await leaveBtn.count() > 0) {
        await leaveBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(900);
      }
    }
  };

  try {
    const verRes = await page.request.get(`${BASE_URL}version.json`);
    const verJson = await verRes.json().catch(() => ({}));
    console.log(`DEEP_LIVE_BUILD_ID=${verJson.buildId ?? 'UNKNOWN'}`);

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => b.offsetParent !== null),
      undefined,
      { timeout: 90000 },
    );
    await page.waitForTimeout(1000);

    // 1. Play 2 full live Blackjack hands (Bet -> Deal -> Stand -> Dealer Reveal -> Outcome -> Rebet)!
    await launchGame(/blackjack/i);
    for (let hand = 1; hand <= 2; hand += 1) {
      const dealBet = page.locator('button:visible').filter({ hasText: /^deal|rebet/i }).first();
      if (await dealBet.count() > 0) {
        await dealBet.click({ force: true }).catch(() => {});
        await page.waitForTimeout(2600);
      }
      const standBtn = page.locator('button:visible').filter({ hasText: /^stand$/i }).first();
      if (await standBtn.count() > 0) {
        await standBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(4500);
      }
      const nextBtn = page.locator('[data-testid="bc-deal-next-btn"]:visible, button:visible').filter({ hasText: /deal next|rebet|next hand/i }).first();
      if (await nextBtn.count() > 0 && hand === 1) {
        await nextBtn.click({ force: true }).catch(() => {});
        await page.waitForTimeout(1500);
      }
    }

    // 2. Switch to Go Fish -> verify ZERO tension/heartbeat on casual turns + play turns past 60s continuous radio rotation!
    await returnHome();
    const goFishStartSec = Number(((Date.now() - tStart) / 1000).toFixed(2));
    await launchGame(/go\s*fish/i);
    for (let turn = 0; turn < 6; turn += 1) {
      await page.waitForTimeout(3500);
      const askBtn = page.locator('button:visible').filter({ hasText: /ask |draw|pond|fish/i }).first();
      if (await askBtn.count() > 0) {
        await askBtn.click({ force: true }).catch(() => {});
      }
    }

    // 3. Switch to Classic War -> trigger battles & stay alive past 62s total runtime to verify automatic 48s DJ crossfade!
    await returnHome();
    await launchGame(/classic\s*war|\bwar\b/i);
    while ((Date.now() - tStart) < 64000) {
      const flipBtn = page.locator('button:visible').filter({ hasText: /flip|battle|draw|deal/i }).first();
      if (await flipBtn.count() > 0) {
        await flipBtn.click({ force: true }).catch(() => {});
      }
      await page.waitForTimeout(2600);
    }

    const log = await page.evaluate(() => window.__S5_DEEP_LOG);
    const totalRunSec = Number(((Date.now() - tStart) / 1000).toFixed(1));
    const musicLoaded = [...new Set(audioReqs.filter((r) => r.url.includes('/music/')).map((r) => `${r.tSec}s:${r.url}`))];
    const goFishBadTension = audioReqs.filter(
      (r) =>
        r.tSec >= goFishStartSec &&
        r.tSec <= goFishStartSec + 24 &&
        (r.url.includes('tension_pulse') || r.url.includes('heartbeat')),
    );
    const outcomeReqs = audioReqs.filter((r) =>
      r.url.includes('win_ceremony') ||
      r.url.includes('hand_loss') ||
      r.url.includes('hand_push') ||
      r.url.includes('hot_streak') ||
      r.url.includes('career_coin') ||
      r.url.includes('blackjack_'),
    );
    const post50Rms = log.rmsSamples.filter((s) => s.tSec >= 50.0);
    const audiblePost50 = post50Rms.filter((s) => s.db > -65.0);
    const wipeReqs = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const voiceReqs = audioReqs.filter((r) => /(^|\/)voice_/i.test(r.url));

    console.log(`TOTAL_RUN_SEC=${totalRunSec}`);
    console.log(`NEW_AUDIO_CALLS=${log.newAudioCalls}`);
    console.log(`PLAY_REJECTIONS=${log.audioPlayRejections}`);
    console.log(`PEAK_ACTIVE_SOURCES=${log.peakActiveBufferSources}`);
    console.log(`PEAK_BREAKDOWN=${JSON.stringify(log.peakBreakdown)}`);
    console.log(`MUSIC_LOADED=${JSON.stringify(musicLoaded)}`);
    console.log(`POST_50S_AUDIBLE=${audiblePost50.length}/${post50Rms.length} samples=${JSON.stringify(post50Rms)}`);
    console.log(`GO_FISH_TENSION_OR_HB=${goFishBadTension.length}`);
    console.log(`OUTCOME_TIMELINE=${JSON.stringify(outcomeReqs.map((r) => `${r.tSec}s:${r.url.split('/').pop()}`))}`);
    console.log(`WIPE_REQS=${wipeReqs.length}`);
    console.log(`VOICE_REQS=${voiceReqs.length}`);
    console.log(`FAILED_404=${failedReqs.length}`);
    console.log(`CONSOLE_ERRS=${consoleErrs.length}`);
    if (failedReqs.length) console.log('FAILED_LIST:', failedReqs);
    if (consoleErrs.length) console.log('ERR_LIST:', consoleErrs.slice(0, 8));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
