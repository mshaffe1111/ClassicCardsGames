import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const BASE_URL = 'http://127.0.0.1:4173/';

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function walkRel(dir, base = dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkRel(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out.sort();
}

async function main() {
  // 1. Check exact public/audio vs dist/audio SHA-256 parity
  const pubFiles = walkRel(path.join(ROOT, 'public', 'audio'));
  const distFiles = walkRel(path.join(ROOT, 'dist', 'audio'));
  const diffs = [];
  for (const rel of pubFiles) {
    const pA = path.join(ROOT, 'public', 'audio', rel);
    const pB = path.join(ROOT, 'dist', 'audio', rel);
    if (!fs.existsSync(pB)) diffs.push(`MISSING_IN_DIST:${rel}`);
    else if (sha256(pA) !== sha256(pB)) diffs.push(`HASH_DIFF:${rel}`);
  }
  const extras = distFiles.filter((r) => !pubFiles.includes(r));
  const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'version.json'), 'utf8'));
  console.log(`VERSION=${ver.buildId} | PUBLIC=${pubFiles.length} | DIST=${distFiles.length} | DIFFS=${diffs.length} | EXTRAS=${extras.length}`);
  if (diffs.length > 0) console.log('DIFF_LIST:', diffs.join(', '));

  // 2. Launch visible foreground Edge WITHOUT --autoplay-policy=no-user-gesture-required (real mobile Chrome autoplay policy!)
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: [
      '--window-size=480,1040',
      '--disk-cache-size=1048576',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 448, height: 998 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  // Instrument AudioContext + Audio() BEFORE app loads!
  await context.addInitScript(() => {
    const stats = {
      newAudioCalls: 0,
      audioPlayRejections: 0,
      bufferSourcesCreated: 0,
      activeBufferSources: 0,
      peakActiveBufferSources: 0,
      activeLoopSources: 0,
      musicFetches: [],
      forbiddenFetches: [],
      ctxStateHistory: [],
      sampleRmsLog: [],
    };
    window.__S5_AUDIO_STATS = stats;

    const OrigAudio = window.Audio;
    if (OrigAudio) {
      const PatchedAudio = function (...args) {
        stats.newAudioCalls += 1;
        const el = new OrigAudio(...args);
        const origPlay = el.play.bind(el);
        el.play = (...pArgs) => {
          const p = origPlay(...pArgs);
          if (p && typeof p.catch === 'function') {
            p.catch(() => { stats.audioPlayRejections += 1; });
          }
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
        const origStart = src.start.bind(src);
        const origStop = src.stop.bind(src);
        src.start = (...sArgs) => {
          if (!active) {
            active = true;
            stats.activeBufferSources += 1;
            if (src.loop) stats.activeLoopSources += 1;
            if (stats.activeBufferSources > stats.peakActiveBufferSources) {
              stats.peakActiveBufferSources = stats.activeBufferSources;
            }
          }
          return origStart(...sArgs);
        };
        const markEnded = () => {
          if (active) {
            active = false;
            stats.activeBufferSources = Math.max(0, stats.activeBufferSources - 1);
            if (src.loop) stats.activeLoopSources = Math.max(0, stats.activeLoopSources - 1);
          }
        };
        src.addEventListener('ended', markEnded);
        src.stop = (...stArgs) => {
          try { return origStop(...stArgs); } finally {
            // If stopped immediately, ended will fire; ensure no leak if mock
          }
        };
        return src;
      };

      // Tap master destination with an AnalyserNode so we prove REAL audible signal RMS > 0 past 70s!
      const origConnect = AudioNode.prototype.connect;
      const hookedCtxs = new WeakSet();
      window.__S5_ANALYSER = null;
      AudioNode.prototype.connect = function (dest, ...rest) {
        try {
          if (dest && this.context && dest === this.context.destination && !hookedCtxs.has(this.context)) {
            hookedCtxs.add(this.context);
            const an = this.context.createAnalyser();
            an.fftSize = 1024;
            origConnect.call(an, dest);
            window.__S5_ANALYSER = an;
            window.__S5_CTX = this.context;
          }
          if (dest && this.context && dest === this.context.destination && window.__S5_ANALYSER && this !== window.__S5_ANALYSER) {
            return origConnect.call(this, window.__S5_ANALYSER, ...rest);
          }
        } catch { /* ignore */ }
        return origConnect.call(this, dest, ...rest);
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
      audioReqs.push({ url: u.replace(BASE_URL, ''), status: res.status(), ts: Date.now() });
      if (res.status() >= 400) failedReqs.push(`${res.status()} ${u}`);
    }
  });

  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => b.offsetParent !== null),
      undefined,
      { timeout: 45000 },
    );
    await page.waitForTimeout(1500);

    // Real TRUSTED user gesture click (Playwright mouse click — NOT evaluate().click()!) into Go Fish!
    const gfBtn = page.locator('button:visible, [role="button"]:visible').filter({ hasText: /go\s*fish/i }).first();
    if (await gfBtn.count() > 0) {
      await gfBtn.click();
      console.log('CLICK_1: trusted click Go Fish');
    } else {
      const anyPlay = page.locator('button:visible').filter({ hasText: /play|deal|start/i }).first();
      if (await anyPlay.count() > 0) {
        await anyPlay.click();
        console.log('CLICK_1: trusted click Play/Start');
      }
    }
    await page.waitForTimeout(2000);

    // Click Start / Deal CTA with exact data-testid="pregame-deal-btn" trusted click!
    const pregameBtn = page.locator('[data-testid="pregame-deal-btn"]:visible').first();
    if (await pregameBtn.count() > 0) {
      const txt = (await pregameBtn.textContent())?.trim();
      await pregameBtn.click();
      console.log('CLICK_2: trusted click [pregame-deal-btn]', txt);
    } else {
      const startCta = page.locator('[data-testid="start-play-cta"]:visible').first();
      if (await startCta.count() > 0) {
        await startCta.click();
        console.log('CLICK_2: trusted click [start-play-cta]');
        await page.waitForTimeout(1200);
        const pg2 = page.locator('[data-testid="pregame-deal-btn"]:visible').first();
        if (await pg2.count() > 0) {
          await pg2.click();
          console.log('CLICK_3: trusted click [pregame-deal-btn]');
        }
      }
    }

    // Sample live WebAudio RMS + track transitions continuously across 72 seconds (crossing 48s track transition!)
    const t0 = Date.now();
    const timeline = [];
    for (let step = 0; step < 18; step++) {
      await page.waitForTimeout(4000);
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      // Light natural trusted tap every ~16s (like tapping Ask/Draw/Next in Go Fish)
      if (step === 3 || step === 7 || step === 11) {
        const actBtn = page.locator('button:visible:not([disabled])').filter({ hasText: /ask|draw|pond|next|deal/i }).first();
        if (await actBtn.count() > 0) {
          await actBtn.click().catch(() => {});
        }
      }
      const snap = await page.evaluate(() => {
        const an = window.__S5_ANALYSER;
        const ctx = window.__S5_CTX;
        let rms = 0;
        if (an) {
          const buf = new Float32Array(an.fftSize);
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          rms = Math.sqrt(sum / buf.length);
        }
        return {
          ctxState: ctx ? ctx.state : 'none',
          ctxTime: ctx ? Number(ctx.currentTime.toFixed(2)) : 0,
          rmsDb: rms > 1e-7 ? Number((20 * Math.log10(rms)).toFixed(1)) : -120,
          stats: { ...window.__S5_AUDIO_STATS },
        };
      });
      timeline.push({ sec: Number(sec), ...snap });
      if (step % 3 === 0 || step === 17) {
        console.log(`T=${sec}s | ctx=${snap.ctxState}(${snap.ctxTime}s) | liveRms=${snap.rmsDb} dB | newAudio=${snap.stats.newAudioCalls} | activeSrc=${snap.stats.activeBufferSources} | peakSrc=${snap.stats.peakActiveBufferSources}`);
      }
    }

    const musicUrls = audioReqs.filter((r) => r.url.includes('/music/')).map((r) => r.url);
    const wipeUrls = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const tensionUrls = audioReqs.filter((r) => r.url.includes('tension_pulse') || r.url.includes('poker_staredown_heartbeat'));
    const voiceUrls = audioReqs.filter((r) => r.url.includes('voice_'));
    const finalSnap = timeline[timeline.length - 1];
    const post50sSamples = timeline.filter((t) => t.sec >= 50);
    const audiblePost50s = post50sSamples.filter((t) => t.rmsDb > -65).length;

    console.log('\n=== STAGE 5 C1 LIVE NO-AUTOPLAY-BYPASS AUDIT SUMMARY ===');
    console.log(`AUDIO_REQS=${audioReqs.length} | FAILED_404=${failedReqs.length} | CONSOLE_ERRS=${consoleErrs.length}`);
    console.log(`NEW_AUDIO_CALLS=${finalSnap.stats.newAudioCalls} (MUST BE 0) | PLAY_REJECTIONS=${finalSnap.stats.audioPlayRejections}`);
    console.log(`BUFFER_SOURCES_CREATED=${finalSnap.stats.bufferSourcesCreated} | PEAK_ACTIVE_SOURCES=${finalSnap.stats.peakActiveBufferSources}`);
    console.log(`MUSIC_URLS_LOADED=${JSON.stringify([...new Set(musicUrls)])}`);
    console.log(`POST_50S_AUDIBLE=${audiblePost50s}/${post50sSamples.length} (post-48s track transition continuity!)`);
    console.log(`WIPE_REQS=${wipeUrls.length} | GO_FISH_TENSION_DRONE_OR_HB_REQS=${tensionUrls.length} | VOICE_REQS=${voiceUrls.length}`);
  } finally {
    if (consoleErrs.length > 0) console.log('CONSOLE_ERRORS:', consoleErrs.slice(0, 8));
    if (failedReqs.length > 0) console.log('FAILED_REQS:', failedReqs.slice(0, 8));
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
