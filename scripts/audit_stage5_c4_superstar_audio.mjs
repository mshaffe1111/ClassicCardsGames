import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE_URL = 'http://127.0.0.1:4173/';
const ROOT = process.cwd();

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listAudioRelFiles(dirPath) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  const walk = (cur) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(mp3|wav)$/i.test(ent.name)) out.push(path.relative(dirPath, full).replace(/\\/g, '/'));
    }
  };
  walk(dirPath);
  return out.sort();
}

function checkAudioParity() {
  const pubDir = path.join(ROOT, 'public', 'audio');
  const distDir = path.join(ROOT, 'dist', 'audio');
  const pubFiles = listAudioRelFiles(pubDir);
  const distFiles = listAudioRelFiles(distDir);
  const pubSet = new Set(pubFiles);
  const distSet = new Set(distFiles);
  const missingInDist = pubFiles.filter((f) => !distSet.has(f));
  const extraInDist = distFiles.filter((f) => !pubSet.has(f));
  const mismatched = [];
  for (const rel of pubFiles) {
    if (!distSet.has(rel)) continue;
    if (sha256File(path.join(pubDir, rel)) !== sha256File(path.join(distDir, rel))) {
      mismatched.push(rel);
    }
  }
  const distVoices = distFiles.filter((f) => /(^|\/)voice_/i.test(f));
  let distBundleVoiceRefs = 0;
  const assetsDir = path.join(ROOT, 'dist', 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const ent of fs.readdirSync(assetsDir)) {
      if (!ent.endsWith('.js')) continue;
      const txt = fs.readFileSync(path.join(assetsDir, ent), 'utf8');
      const m = txt.match(/voice_[a-z0-9_]+\.mp3/gi);
      if (m) distBundleVoiceRefs += m.length;
    }
  }
  return {
    pubCount: pubFiles.length,
    distCount: distFiles.length,
    missingInDist,
    extraInDist,
    mismatched,
    distVoices: distVoices.length,
    distBundleVoiceRefs,
  };
}

async function main() {
  const parity = checkAudioParity();
  console.log(
    `PARITY: pub=${parity.pubCount} dist=${parity.distCount} missing=${parity.missingInDist.length} extra=${parity.extraInDist.length} mism=${parity.mismatched.length} distVoices=${parity.distVoices} distBundleVoiceRefs=${parity.distBundleVoiceRefs}`,
  );
  if (parity.missingInDist.length || parity.extraInDist.length || parity.mismatched.length) {
    console.log('PARITY_DIFFS:', JSON.stringify({ missing: parity.missingInDist, extra: parity.extraInDist, mism: parity.mismatched }));
  }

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
      emoteEvents: [],
    };
    window.__S5_C4_STATS = stats;
    window.addEventListener('classics-table-emote', (e) => {
      stats.emoteEvents.push(e?.detail?.emote ?? 'unknown');
    });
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
        const entry = { loop: false, dur: 0 };
        const origStart = src.start.bind(src);
        src.start = (...sArgs) => {
          if (!active) {
            active = true;
            entry.loop = Boolean(src.loop);
            entry.dur = Number((src.buffer?.duration ?? 0).toFixed(2));
            liveSources.add(entry);
            stats.activeBufferSources += 1;
            if (stats.activeBufferSources > stats.peakActiveBufferSources) {
              stats.peakActiveBufferSources = stats.activeBufferSources;
              stats.peakBreakdown = Array.from(liveSources).map((x) => `${x.loop ? 'L' : '1'}:${x.dur}s`);
            }
          }
          return origStart(...sArgs);
        };
        const markDone = () => {
          if (active) {
            active = false;
            liveSources.delete(entry);
            stats.activeBufferSources = Math.max(0, stats.activeBufferSources - 1);
          }
        };
        src.addEventListener('ended', markDone);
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
    const verRes = await page.request.get(`${BASE_URL}version.json`);
    const verJson = await verRes.json().catch(() => ({}));
    console.log(`LIVE_BUILD_ID=${verJson.buildId ?? 'UNKNOWN'}`);

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button, [role="button"]')).some((b) => b.offsetParent !== null),
      undefined,
      { timeout: 90000 },
    );
    await page.waitForTimeout(1200);

    // 1. Live WebAudio decodeAudioData check across all 4 C4 Superstar SFX + hero tracks/ambiences/C3 SFX!
    const decodeProbe = await page.evaluate(async () => {
      const urls = [
        '/audio/sfx/clutch_card_snap.mp3',
        '/audio/sfx/hot_streak_fanfare.mp3',
        '/audio/sfx/emote_tip_hat.mp3',
        '/audio/sfx/emote_bluff_stare.mp3',
        '/audio/sfx/hand_push_cadence.mp3',
        '/audio/sfx/hand_loss_cadence_02.mp3',
        '/audio/sfx/win_ceremony_03.mp3',
        '/audio/sfx/war_flip_impact.mp3',
        '/audio/sfx/crazy_eight_wild_swagger.mp3',
        '/audio/sfx/gin_meld_glint.mp3',
        '/audio/sfx/poker_muck_fold.mp3',
        '/audio/sfx/poker_hole_squeeze.mp3',
        '/audio/music/track_01.mp3',
        '/audio/music/track_02.mp3',
        '/audio/music/track_08.mp3',
        '/audio/music/track_09.mp3',
        '/audio/music/track_10.mp3',
        '/audio/ambience/reef.mp3',
        '/audio/ambience/kitchen_morning.mp3',
        '/audio/ambience/velvet_club.mp3',
      ];
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const fails = [];
      let hotCount = 0;
      let maxPeakDb = -99;
      for (const u of urls) {
        try {
          const r = await fetch(u);
          if (!r.ok) { fails.push(`${u}:${r.status}`); continue; }
          const ab = await r.arrayBuffer();
          const buf = await ctx.decodeAudioData(ab);
          let pk = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch += 1) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < d.length; i += 1) {
              const a = Math.abs(d[i]);
              if (a > pk) pk = a;
            }
          }
          const db = 20 * Math.log10(Math.max(pk, 1e-9));
          if (db > maxPeakDb) maxPeakDb = db;
          if (db > -0.8) hotCount += 1;
        } catch (err) {
          fails.push(`${u}:${String(err)}`);
        }
      }
      await ctx.close().catch(() => {});
      return { total: urls.length, fails, hotCount, maxPeakDb: Number(maxPeakDb.toFixed(2)) };
    });
    console.log(`DECODE_PROBE=${JSON.stringify(decodeProbe)}`);

    // 2. Launch Texas Hold'em Poker -> test live Pillar 4 Silent Physical Table-Emotes (ALL 4 buttons)!
    const launchGame = async (re) => {
      const btn = page.locator('button:visible, [role="button"]:visible').filter({ hasText: re }).first();
      if (await btn.count() > 0) {
        await btn.click();
        await page.waitForTimeout(1400);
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

    await launchGame(/hold.?em|poker/i);
    const emotesClicked = [];
    for (const em of ['tap_felt', 'tip_hat', 'bluff_stare', 'chip_riffle']) {
      const toggle = page.locator('[data-testid="console-emote-btn"]:visible').first();
      if (await toggle.count() > 0) {
        await toggle.click({ force: true });
        await page.waitForTimeout(260);
        const emBtn = page.locator(`[data-testid="table-emote-btn-${em}"]:visible`).first();
        if (await emBtn.count() > 0) {
          await emBtn.click({ force: true });
          emotesClicked.push(em);
          await page.waitForTimeout(1950);
        }
      }
    }
    console.log(`EMOTES_CLICKED=${JSON.stringify(emotesClicked)}`);

    // 3. Rapid multi-game transition stress test (Poker -> Go Fish -> Old Maid -> Classic War) proving bufPeak <= 9!
    for (const gameRe of [/go\s*fish/i, /old\s*maid/i, /classic\s*war|\bwar\b/i]) {
      await returnHome();
      await launchGame(gameRe);
      await page.waitForTimeout(1400);
    }

    const stats = await page.evaluate(() => window.__S5_C4_STATS);
    const wipeReqs = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const voiceReqs = audioReqs.filter((r) => /(^|\/)voice_/i.test(r.url));
    const emoteReqs = audioReqs.filter((r) =>
      r.url.includes('emote_tip_hat') ||
      r.url.includes('emote_bluff_stare') ||
      r.url.includes('poker_check_tap') ||
      r.url.includes('chip_riffle'),
    );
    console.log(`NEW_AUDIO_CALLS=${stats.newAudioCalls}`);
    console.log(`PLAY_REJECTIONS=${stats.audioPlayRejections}`);
    console.log(`BUFFER_SOURCES_CREATED=${stats.bufferSourcesCreated}`);
    console.log(`PEAK_ACTIVE_SOURCES=${stats.peakActiveBufferSources}`);
    console.log(`PEAK_BREAKDOWN=${JSON.stringify(stats.peakBreakdown)}`);
    console.log(`EMOTE_DOM_EVENTS=${JSON.stringify(stats.emoteEvents)}`);
    console.log(`EMOTE_AUDIO_REQS=${JSON.stringify([...new Set(emoteReqs.map((r) => `${r.url}:${r.status}`))])}`);
    console.log(`AUDIO_REQS_TOTAL=${audioReqs.length}`);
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
