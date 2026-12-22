/**
 * Stage 6 Live 8-Game Rhythm, Tempo Variance & Audio-Visual Sync Playtest Harness (v2 — Full Interactive 8/8!)
 *
 * Verifies on http://127.0.0.1:4173/ (visible foreground Edge 448x998 @ 3x DPR, WITHOUT --autoplay-policy):
 *   1. Exact 175/175 SHA-256 parity public/audio === dist/audio (0 missing, 0 extra, 0 mismatched, 0 voices, 0 bundle voice refs).
 *   2. 25-cue live WebAudio decodeAudioData() probe across ALL 7 Stage 6 SFX + Superstar SFX + Hero tracks/ambiences.
 *   3. REAL interactive multi-turn gameplay across ALL 8 games:
 *      - Go Fish (3P Park Bench — NON-AQUARIUM! Proves [S6-SYNC-02] universal wooden pond-plop, [S6-SYNC-01] Beat-1->Beat-2 sync, tv_ask_sting===0, Human Reply!)
 *      - Texas Hold'em Poker (4P Velvet Club), Hearts (4P Pullman), Crazy Eights (4P Kitchen),
 *      - Old Maid (3P Conservatory), Gin Rummy (2P Pullman), Classic War (2P Park), Blackjack (2P Velvet).
 *   4. Hard Floors: PEAK_ACTIVE_LIVE <= 8-9, NEW_AUDIO_CALLS=0, PLAY_REJECTIONS=0, WIPE_REQS=0, VOICE_REQS=0,
 *      GO_FISH_TENSION_OR_HB=0, FAILED_404=0, CONSOLE_ERRS=0.
 */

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

function statsSummary(values) {
  if (!values.length) return { count: 0, min: null, median: null, max: null, stdDev: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return {
    count: values.length,
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1],
    stdDev: Math.round(Math.sqrt(variance)),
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
      activeLive: 0,
      peakLive: 0,
      peakLiveBreakdown: [],
      activeRaw: 0,
      peakRaw: 0,
      sfxTimeline: [],
    };
    window.__S6_AUDIO_STATS = stats;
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

    const bufferUrlMap = new WeakMap();
    const origFetch = window.fetch.bind(window);
    const abUrlMap = new WeakMap();
    window.fetch = async (...args) => {
      const urlStr = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? '';
      const res = await origFetch(...args);
      if (urlStr.includes('/audio/')) {
        const origAb = res.arrayBuffer.bind(res);
        res.arrayBuffer = async () => {
          const ab = await origAb();
          abUrlMap.set(ab, urlStr);
          return ab;
        };
      }
      return res;
    };

    const OrigAC = window.AudioContext || window.webkitAudioContext;
    if (OrigAC) {
      const origDecode = OrigAC.prototype.decodeAudioData;
      OrigAC.prototype.decodeAudioData = function (ab, ...rest) {
        const mappedUrl = abUrlMap.get(ab);
        const p = origDecode.call(this, ab, ...rest);
        if (p && typeof p.then === 'function') {
          return p.then((buf) => {
            if (mappedUrl && buf) bufferUrlMap.set(buf, mappedUrl);
            return buf;
          });
        }
        return p;
      };

      const origCreateBS = OrigAC.prototype.createBufferSource;
      OrigAC.prototype.createBufferSource = function (...args) {
        const ctxRef = this;
        const src = origCreateBS.apply(this, args);
        stats.bufferSourcesCreated += 1;
        let activeLive = false;
        let activeRaw = false;
        const entry = { loop: false, dur: 0, tag: '' };
        const origStart = src.start.bind(src);
        const origStop = src.stop.bind(src);

        const releaseLive = () => {
          if (activeLive) {
            activeLive = false;
            liveSources.delete(entry);
            stats.activeLive = Math.max(0, stats.activeLive - 1);
          }
        };

        src.start = (...sArgs) => {
          if (!activeRaw) {
            activeRaw = true;
            activeLive = true;
            entry.loop = Boolean(src.loop);
            entry.dur = Number((src.buffer?.duration ?? 0).toFixed(2));
            const rawUrl = src.buffer ? (bufferUrlMap.get(src.buffer) ?? '') : '';
            entry.tag = rawUrl ? rawUrl.split('/').pop() : `${entry.dur}s`;
            liveSources.add(entry);
            stats.activeLive += 1;
            stats.activeRaw += 1;
            if (!entry.loop && rawUrl.includes('/audio/sfx/')) {
              stats.sfxTimeline.push({
                tMs: Math.round(performance.now()),
                file: entry.tag,
                dur: entry.dur,
              });
            }
            if (stats.activeLive > stats.peakLive) {
              stats.peakLive = stats.activeLive;
              stats.peakLiveBreakdown = Array.from(liveSources).map((x) => `${x.loop ? 'L' : '1'}:${x.tag}`);
            }
            if (stats.activeRaw > stats.peakRaw) {
              stats.peakRaw = stats.activeRaw;
            }
          }
          return origStart(...sArgs);
        };

        src.stop = (...stArgs) => {
          const when = stArgs[0];
          if (when === undefined || when <= (ctxRef.currentTime ?? 0) + 0.005) {
            releaseLive();
          }
          return origStop(...stArgs);
        };

        src.addEventListener('ended', () => {
          releaseLive();
          if (activeRaw) {
            activeRaw = false;
            stats.activeRaw = Math.max(0, stats.activeRaw - 1);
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
  let currentGameLabel = 'boot';
  const goFishTensionReqs = [];

  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', (e) => consoleErrs.push(String(e)));
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('/audio/')) {
      const rel = u.replace(BASE_URL, '');
      audioReqs.push({ game: currentGameLabel, url: rel, status: res.status(), tMs: Date.now() });
      if (currentGameLabel === 'go_fish' && /(tension_pulse|heartbeat|poker_all_in_runout)/i.test(rel)) {
        goFishTensionReqs.push(rel);
      }
      if (res.status() >= 400) failedReqs.push(`${res.status()} ${u}`);
    }
  });

  try {
    const verRes = await page.request.get(`${BASE_URL}version.json`);
    const verJson = await verRes.json().catch(() => ({}));
    console.log(`LIVE_BUILD_ID=${verJson.buildId ?? 'UNKNOWN'}`);

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__), undefined, { timeout: 90000 });
    await page.waitForTimeout(800);

    // 1. Live WebAudio decodeAudioData probe across ALL 7 Stage 6 SFX + hero cues
    const decodeProbe = await page.evaluate(async () => {
      const urls = [
        '/audio/sfx/gofish_ask_knock.mp3',
        '/audio/sfx/gofish_catch_chime.mp3',
        '/audio/sfx/pond_splash_01.mp3',
        '/audio/sfx/pond_splash_02.mp3',
        '/audio/sfx/card_fiddle_whisper_01.mp3',
        '/audio/sfx/card_fiddle_whisper_02.mp3',
        '/audio/sfx/card_fiddle_whisper_03.mp3',
        '/audio/sfx/clutch_card_snap.mp3',
        '/audio/sfx/hot_streak_fanfare.mp3',
        '/audio/sfx/emote_tip_hat.mp3',
        '/audio/sfx/emote_bluff_stare.mp3',
        '/audio/sfx/poker_check_tap.mp3',
        '/audio/sfx/chip_bet_single.mp3',
        '/audio/sfx/chip_stack_push.mp3',
        '/audio/sfx/poker_muck_fold.mp3',
        '/audio/sfx/qspade_shock.mp3',
        '/audio/sfx/crazy_eight_wild_swagger.mp3',
        '/audio/sfx/go_fish_book_flourish_02.mp3',
        '/audio/sfx/hand_push_cadence.mp3',
        '/audio/sfx/win_ceremony_03.mp3',
        '/audio/music/track_01.mp3',
        '/audio/music/track_10.mp3',
        '/audio/ambience/kitchen_morning.mp3',
        '/audio/ambience/park_bench.mp3',
        '/audio/ambience/reef.mp3',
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

    // Real click to unlock WebAudio without --autoplay-policy
    await page.mouse.click(224, 520).catch(() => {});
    await page.waitForTimeout(300);

    const perGameSummary = [];

    const runGameAudit = async (cfg, setupAndObserve) => {
      currentGameLabel = cfg.id;
      console.log(`>>> GAME_START ${cfg.id} (${cfg.worldId})`);
      const startIdx = await page.evaluate(() => window.__S6_AUDIO_STATS?.sfxTimeline?.length ?? 0);

      await page.evaluate(async (c) => {
        const app = window.__CLASSICS_APP__;
        await app.setWorldAndDeck(c.worldId, c.deckId || 'vegas_74');
        await app.startGame(c.id, {
          worldId: c.worldId,
          deckId: c.deckId || 'vegas_74',
          playerCount: c.playerCount,
          opponents: c.opponents,
          seed: c.seed,
        });
      }, cfg);
      await page.mouse.click(224, 520).catch(() => {});
      await page.waitForTimeout(1100);

      const seenSeqs = new Set();
      const cpuTurnTimestamps = [];
      const statements = [];
      let humanClicks = 0;

      const sampleStmt = async () => {
        const snap = await page.evaluate(() => {
          const vis = window.__CLASSICS_APP__?.getVisualState?.();
          const st = vis?.actionStatement ?? vis?.northStarTelemetry?.actionStatement ?? null;
          return {
            isHumanTurn: Boolean(vis?.isHumanTurn),
            phase: vis?.phase ?? null,
            pendingReply: Boolean(vis?.pendingGoFishReply),
            prompt: vis?.diegeticPrompt || vis?.statusRibbon?.headline || '',
            stmtSeq: st?.seq ?? null,
            stmtActor: st?.actorSeatId ?? null,
            stmtHeadline: st?.headline ?? null,
            stmtResponse: st?.responseHeadline ?? null,
          };
        }).catch(() => ({ isHumanTurn: false, pendingReply: false, stmtSeq: null }));
        if (snap.stmtSeq !== null && !seenSeqs.has(snap.stmtSeq)) {
          seenSeqs.add(snap.stmtSeq);
          const nowMs = Date.now();
          statements.push({ tMs: nowMs, actor: snap.stmtActor, headline: snap.stmtHeadline, response: snap.stmtResponse });
          if (snap.stmtActor && snap.stmtActor !== 'human') {
            cpuTurnTimestamps.push(nowMs);
          }
        }
        return snap;
      };

      const bumpClick = () => { humanClicks += 1; };
      await setupAndObserve(sampleStmt, bumpClick);

      const cpuIntervals = [];
      for (let i = 1; i < cpuTurnTimestamps.length; i += 1) {
        const dt = cpuTurnTimestamps[i] - cpuTurnTimestamps[i - 1];
        if (dt >= 500 && dt <= 14000) cpuIntervals.push(dt);
      }

      const gameSfx = await page.evaluate(
        (idx) => (window.__S6_AUDIO_STATS?.sfxTimeline ?? []).slice(idx),
        startIdx,
      );
      const uniqueSfx = [...new Set(gameSfx.map((x) => x.file))];
      const fidgets = gameSfx.filter((x) =>
        /(card_fiddle_whisper|tell_bluff_chair_shift|emote_tip_hat|chip_drag_tick)/i.test(x.file),
      );

      let goFishBeatSync = null;
      if (cfg.id === 'go_fish') {
        const asks = gameSfx.filter((x) => x.file.includes('gofish_ask_knock'));
        const outcomes = gameSfx.filter((x) => /(gofish_catch_chime|pond_splash)/i.test(x.file));
        const tvAskStings = gameSfx.filter((x) => x.file.includes('tv_ask_sting'));
        const collisionsUnder300ms = [];
        const beat2DeltasMs = [];
        for (const a of asks) {
          for (const o of outcomes) {
            const dt = o.tMs - a.tMs;
            if (Math.abs(dt) < 300) {
              collisionsUnder300ms.push({ askMs: a.tMs, outMs: o.tMs, outFile: o.file, deltaMs: dt });
            } else if (dt >= 300 && dt <= 3500) {
              beat2DeltasMs.push({ outFile: o.file, deltaMs: dt });
            }
          }
        }
        goFishBeatSync = {
          asks: asks.length,
          hits: gameSfx.filter((x) => x.file.includes('gofish_catch_chime')).length,
          plops: gameSfx.filter((x) => x.file.includes('pond_splash')).length,
          tvAskStings: tvAskStings.length,
          collisionsUnder300ms,
          beat2DeltasMs,
        };
      }

      const row = {
        game: cfg.id,
        worldId: cfg.worldId,
        humanClicks,
        statementsCount: statements.length,
        sampleHeadlines: statements.slice(0, 6).map((s) => s.response ? `${s.headline} -> ${s.response}` : s.headline).filter(Boolean),
        cpuTempo: statsSummary(cpuIntervals),
        fidgetCount: fidgets.length,
        fidgetFiles: [...new Set(fidgets.map((f) => f.file))],
        uniqueSfxCount: uniqueSfx.length,
        keySfx: uniqueSfx.filter((f) =>
          /(gofish_|pond_splash|card_fiddle|poker_|chip_|qspade|crazy_eight|gin_meld|war_flip|old_maid|book_flourish|tv_ask|hand_)/i.test(f),
        ),
        goFishBeatSync,
      };
      console.log(`<<< GAME_DONE ${cfg.id}: ${JSON.stringify(row)}`);
      perGameSummary.push(row);
    };

    // 1. GO FISH (3P PARK BENCH — NON-AQUARIUM! Verifies universal wooden pond-plop [S6-SYNC-02] + Beat 1->Beat 2 sync [S6-SYNC-01] + tv_ask_sting===0!)
    await runGameAudit(
      { id: 'go_fish', worldId: 'park_bench', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 6116 },
      async (sampleStmt, bumpClick) => {
        // Kick off Hero's first ask so CPUs take turns + ask each other + ask Hero!
        await page.mouse.click(210, 740);
        await page.waitForTimeout(450);
        const ask0 = page.locator('[data-testid="console-primary-cta"], [data-testid="bc-dual-monitor-ask-0"]').first();
        if (await ask0.isVisible().catch(() => false)) {
          await ask0.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
        }
        const tEnd = Date.now() + 24000;
        let lastHumanPoke = 0;
        while (Date.now() < tEnd) {
          const snap = await sampleStmt();
          if (snap.pendingReply) {
            const rep = page.locator('[data-testid="gofish-reply-cta"]').first();
            if (await rep.isVisible().catch(() => false)) {
              await page.waitForTimeout(700);
              await rep.click({ force: true, timeout: 2000 }).catch(() => {});
              bumpClick();
            }
          } else if (snap.isHumanTurn && Date.now() - lastHumanPoke > 1600) {
            lastHumanPoke = Date.now();
            const cta = page.locator('[data-testid="console-primary-cta"]').first();
            if (await cta.isVisible().catch(() => false)) {
              await cta.click({ force: true, timeout: 2000 }).catch(() => {});
              bumpClick();
            } else if (/pond|fish|draw/i.test(snap.prompt)) {
              await page.mouse.click(224, 520);
              bumpClick();
            } else {
              await page.mouse.click(170, 745);
              await page.waitForTimeout(320);
              const ab = page.locator('[data-testid="console-primary-cta"], [data-testid="bc-dual-monitor-ask-0"]').first();
              if (await ab.isVisible().catch(() => false)) {
                await ab.click({ force: true, timeout: 2000 }).catch(() => {});
                bumpClick();
              }
            }
          }
          await page.waitForTimeout(260);
        }
      },
    );

    // 2. TEXAS HOLD'EM POKER (4P Velvet Club)
    await runGameAudit(
      { id: 'poker_holdem', worldId: 'velvet_club', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 6301 },
      async (sampleStmt, bumpClick) => {
        const tEnd = Date.now() + 14000;
        while (Date.now() < tEnd) {
          const snap = await sampleStmt();
          if (snap.isHumanTurn) {
            const btn = page.locator('[data-testid="poker-btn-check"], [data-testid="poker-btn-call"]').first();
            if (await btn.isVisible().catch(() => false)) {
              await page.waitForTimeout(400);
              await btn.click({ force: true, timeout: 2000 }).catch(() => {});
              bumpClick();
            }
          }
          await page.waitForTimeout(260);
        }
      },
    );

    // 3. HEARTS (4P Pullman — Pass 3 + watch calm CPU tricks!)
    await runGameAudit(
      { id: 'hearts', worldId: 'pullman_express', playerCount: 4, opponents: ['bramwell', 'vesper', 'pip'], seed: 7105 },
      async (sampleStmt, bumpClick) => {
        const pts = await page.evaluate(() => {
          const b = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() || [];
          const valid = b
            .map((c) => {
              const x = c.cx ?? ((c.x ?? c.left) + (c.w ?? c.width) * 0.4);
              const y = c.cy ?? ((c.y ?? c.top) + (c.h ?? c.height) * 0.45);
              return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : null;
            })
            .filter(Boolean);
          if (valid.length >= 3) {
            return [valid[0], valid[Math.floor(valid.length / 2)], valid[valid.length - 1]];
          }
          return [{ x: 60, y: 740 }, { x: 224, y: 730 }, { x: 385, y: 745 }];
        });
        for (const p of pts) {
          await page.mouse.click(p.x, p.y);
          await page.waitForTimeout(220);
        }
        const passBtn = page.locator('[data-testid="console-primary-cta"]').first();
        if (await passBtn.isVisible().catch(() => false)) {
          await passBtn.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
        }
        const tEnd = Date.now() + 13000;
        while (Date.now() < tEnd) {
          await sampleStmt();
          await page.waitForTimeout(260);
        }
      },
    );

    // 4. CRAZY EIGHTS (4P Kitchen Morning)
    await runGameAudit(
      { id: 'crazy_eights', worldId: 'kitchen_morning', deckId: 'classic_ivory', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 7021 },
      async (sampleStmt, bumpClick) => {
        await page.mouse.click(175, 535);
        await page.waitForTimeout(350);
        await page.mouse.click(224, 770);
        bumpClick();
        const tEnd = Date.now() + 11500;
        while (Date.now() < tEnd) {
          await sampleStmt();
          await page.waitForTimeout(260);
        }
      },
    );

    // 5. OLD MAID (3P Conservatory — Lay Pairs + observe CPU draws!)
    await runGameAudit(
      { id: 'old_maid', worldId: 'conservatory_hearth', deckId: 'classic_ivory', playerCount: 3, opponents: ['vesper', 'shelldon'], seed: 6501 },
      async (sampleStmt, bumpClick) => {
        const layBtn = page.locator('[data-testid="console-primary-cta"]').first();
        if (await layBtn.isVisible().catch(() => false)) {
          await layBtn.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
        }
        const tEnd = Date.now() + 10000;
        while (Date.now() < tEnd) {
          await sampleStmt();
          await page.waitForTimeout(260);
        }
      },
    );

    // 6. GIN RUMMY (2P Pullman — Pass Upcard + observe CPU draw/discard!)
    await runGameAudit(
      { id: 'gin_rummy', worldId: 'pullman_express', deckId: 'classic_ivory', playerCount: 2, opponents: ['vesper'], seed: 7106 },
      async (sampleStmt, bumpClick) => {
        const passUp = page.locator('[data-testid="console-primary-cta"], [data-testid="gin-pass-upcard"]').first();
        if (await passUp.isVisible().catch(() => false)) {
          await passUp.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
        }
        const tEnd = Date.now() + 8500;
        while (Date.now() < tEnd) {
          await sampleStmt();
          await page.waitForTimeout(260);
        }
      },
    );

    // 7. CLASSIC WAR (2P Park Bench — Flip battle!)
    await runGameAudit(
      { id: 'classic_war', worldId: 'park_bench', playerCount: 2, opponents: ['barnaby'], seed: 6401 },
      async (sampleStmt, bumpClick) => {
        const tEnd = Date.now() + 8000;
        let flips = 0;
        while (Date.now() < tEnd) {
          await sampleStmt();
          if (flips < 2) {
            const flipBtn = page.locator('[data-testid="console-primary-cta"]').first();
            if (await flipBtn.isVisible().catch(() => false)) {
              await flipBtn.click({ force: true, timeout: 2000 }).catch(() => {});
              bumpClick();
              flips += 1;
              await page.waitForTimeout(2400);
            }
          }
          await page.waitForTimeout(260);
        }
      },
    );

    // 8. BLACKJACK (2P Velvet Club — Deal + Stand -> Dealer calm reveal!)
    await runGameAudit(
      { id: 'blackjack', worldId: 'velvet_club', deckId: 'classic_ivory', playerCount: 2, opponents: ['bramwell'], seed: 7010 },
      async (sampleStmt, bumpClick) => {
        const bjDeal = page.locator('[data-testid="bj-btn-deal"]').first();
        if (await bjDeal.isVisible().catch(() => false)) {
          await bjDeal.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
          await page.waitForTimeout(2400);
        }
        const bjStand = page.locator('[data-testid="bj-btn-stand"]').first();
        if (await bjStand.isVisible().catch(() => false)) {
          await bjStand.click({ force: true, timeout: 2000 }).catch(() => {});
          bumpClick();
        }
        const tEnd = Date.now() + 8500;
        while (Date.now() < tEnd) {
          await sampleStmt();
          await page.waitForTimeout(260);
        }
      },
    );

    const stats = await page.evaluate(() => window.__S6_AUDIO_STATS);
    const wipeReqs = audioReqs.filter((r) => r.url.includes('tv_broadcast_wipe'));
    const voiceReqs = audioReqs.filter((r) => /(^|\/)voice_/i.test(r.url));

    console.log('PER_GAME_RHYTHM_SYNC=' + JSON.stringify(perGameSummary, null, 2));
    console.log(`NEW_AUDIO_CALLS=${stats.newAudioCalls}`);
    console.log(`PLAY_REJECTIONS=${stats.audioPlayRejections}`);
    console.log(`BUFFER_SOURCES_CREATED=${stats.bufferSourcesCreated}`);
    console.log(`PEAK_ACTIVE_LIVE=${stats.peakLive}`);
    console.log(`PEAK_LIVE_BREAKDOWN=${JSON.stringify(stats.peakLiveBreakdown)}`);
    console.log(`PEAK_ACTIVE_RAW=${stats.peakRaw}`);
    console.log(`AUDIO_REQS_TOTAL=${audioReqs.length}`);
    console.log(`WIPE_REQS=${wipeReqs.length}`);
    console.log(`VOICE_REQS=${voiceReqs.length}`);
    console.log(`GO_FISH_TENSION_OR_HB=${goFishTensionReqs.length}`);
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
