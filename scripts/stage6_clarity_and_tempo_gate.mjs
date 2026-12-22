import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = require('playwright-core');

const tag = (process.argv.find((a) => a.startsWith('--tag=')) || '--tag=s6_run').split('=')[1];
const strict = process.argv.includes('--strict');
const BRAIN_DIR = 'C:/Users/mshaf/.gemini/antigravity/brain/efbf4953-680c-45d1-bf2f-9d74ebf8fc02/scratch';
const OUT_DIR = path.join(BRAIN_DIR, `stage6_gate_${tag}`);
const PROFILE_DIR = path.join(BRAIN_DIR, '_edge_exec_single');

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(PROFILE_DIR, { recursive: true, force: true });

const context = await chromium.launchPersistentContext(PROFILE_DIR, {
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  viewport: { width: 448, height: 998 },
  deviceScaleFactor: 2,
  args: [
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disk-cache-size=16777216',
    '--no-first-run',
    '--disable-background-networking',
  ],
});

const page = context.pages()[0] || (await context.newPage());
const consoleErrors = [];
const failed404 = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR: ${e.message}`));
page.on('response', (res) => { if (res.status() >= 400) failed404.push(`${res.status()} ${res.url()}`); });

async function injectSafeArea(portrait) {
  await page.evaluate((isP) => {
    const r = document.documentElement.style;
    r.setProperty('--safe-top', isP ? '48px' : '0px');
    r.setProperty('--safe-bottom', isP ? '24px' : '0px');
    r.setProperty('--safe-left', '0px');
    r.setProperty('--safe-right', '0px');
  }, portrait);
}

async function sampleLiveFrame() {
  return page.evaluate(() => {
    const isVis = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.08) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    };

    const preset = document.body.dataset.cameraPreset || '';
    const viewMode = window.__CLASSICS_APP__?.getCameraViewMode?.() || '';
    const mons = Array.from(document.querySelectorAll('[data-testid^="bc-dual-monitor-"]'))
      .filter((el) => /bc-dual-monitor-\d+$/.test(el.getAttribute('data-testid') || '') && isVis(el));
    const onAirEl = document.querySelector('[data-testid="bc-monitor-on-air"]');
    const activeMonSeat = onAirEl?.closest('[data-seat-id]')?.getAttribute('data-seat-id') || '';

    // Hero Action Stage Callout candidates (Stage 6 primary + Stage 5 legacy fallback)
    const calloutSelectors = [
      '[data-testid="bc-action-statement"]',
      '[data-testid="bc-hero-action"]',
      '.bc-action-statement',
      '.bc-hero-action',
      '[data-testid="bc-chyron"]',
      '.bc-chyron',
    ];
    let heroCallout = null;
    for (const sel of calloutSelectors) {
      const el = document.querySelector(sel);
      if (isVis(el)) {
        const headEl =
          el.querySelector('.bc-action-statement__text') ||
          el.querySelector('.bc-action-statement__headline') ||
          el.querySelector('.bc-hero-action__headline') ||
          el.querySelector('.bc-chyron__badge') ||
          el.querySelector('h2, h3, strong') ||
          el;
        const rawTxt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const headTxt = (headEl.textContent || rawTxt).replace(/\s+/g, ' ').trim();
        const fontPx = parseFloat(getComputedStyle(headEl).fontSize || getComputedStyle(el).fontSize || '0');
        const words = headTxt ? headTxt.split(/\s+/).filter(Boolean).length : 0;
        const r = el.getBoundingClientRect();
        heroCallout = {
          sel,
          text: rawTxt.slice(0, 90),
          headText: headTxt.slice(0, 60),
          fontPx: Math.round(fontPx * 10) / 10,
          words,
          hasCardChip: Boolean(el.querySelector('.bc-card-chip, .bc-inline-card, .bc-suit-chip, [data-card-chip]')),
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        };
        break;
      }
    }

    // Competing "book-reading" text overlays visible simultaneously during active play
    const competing = [];
    const compSels = [
      ['action_stmt', '[data-testid="bc-action-statement"], .bc-action-statement'],
      ['chyron', '[data-testid="bc-chyron"], .bc-chyron'],
      ['whisper', '.turn-whisper-pill, [data-testid="turn-whisper"]'],
      ['stat_card', '[data-testid="bc-tv-stat-card"]'],
      ['dual_ticker', '[data-testid="bc-dual-monitors-ticker"]'],
      ['dual_prompt', '[data-testid="bc-dual-monitors-prompt"]'],
      ['waveform', '[data-testid="bc-waveform-banner"], .bc-waveform-banner'],
    ];
    for (const [k, sel] of compSels) {
      const el = document.querySelector(sel);
      if (isVis(el) && (el.textContent || '').trim().length > 2) competing.push(k);
    }

    // Primary CTA readability
    const primaryCta = Array.from(
      document.querySelectorAll(
        '[data-testid="gofish-reply-cta"], [data-testid="console-primary-cta"], [data-testid="poker-btn-call"], [data-testid="poker-btn-check"], [data-testid="bj-btn-hit"], [data-testid="bj-btn-deal"], button',
      ),
    ).find((b) => isVis(b) && /(Hand Over|Go Fish!|Ask |Deal|Hit|Stand|Call|Check|Raise|Pass|Lay|Flip|Tap|Draw|Collect|Continue)/i.test(b.textContent || ''));
    const primaryCtaFontPx = primaryCta ? Math.round(parseFloat(getComputedStyle(primaryCta).fontSize || '0') * 10) / 10 : null;
    const primaryCtaText = primaryCta ? (primaryCta.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';

    // Go Fish human reply CTA check
    const goFishReplyBtn =
      document.querySelector('[data-testid="gofish-reply-cta"]') ||
      Array.from(document.querySelectorAll('button')).find(
        (b) => isVis(b) && /(Hand Over|Say.*Go Fish|^Go Fish!$|Give\s+\d)/i.test((b.textContent || '').trim()),
      );
    const goFishReplyStageEl = document.querySelector('[data-testid="gofish-human-reply-stage"]');
    let goFishReplyHeadline = '';
    let goFishReplyFontPx = null;
    if (isVis(goFishReplyStageEl)) {
      const hl = goFishReplyStageEl.querySelector('.gf-reply-stage__headline') || goFishReplyStageEl;
      goFishReplyHeadline = (hl.textContent || '').replace(/\s+/g, ' ').trim();
      goFishReplyFontPx = Math.round(parseFloat(getComputedStyle(hl).fontSize || '0') * 10) / 10;
    }

    // Floating felt event pop check
    const eventPopEl = document.querySelector('[data-testid="table-event-pop"], [data-testid="felt-event-pop"], .table-event-pop, .felt-event-pop, [data-testid="bc-event-pop"]');
    const eventPopText = isVis(eventPopEl) ? (eventPopEl.textContent || '').trim() : '';

    // Check if bc-action-statement directly overlaps turn-whisper-pill, crazy-suit-medallion, or rival-nameplate!
    const actEl = document.querySelector('[data-testid="bc-action-statement"], .bc-action-statement');
    const whispEl = document.querySelector('.turn-whisper-pill, [data-testid="turn-whisper"]');
    const crazySuitEl = document.querySelector('[data-testid="crazy-active-suit-medallion"], .crazy-suit-medallion');
    const rectOverlap = (a, b) => !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
    let actionOverlapsWhisper = false;
    let actionOverlapsCrazySuit = false;
    let actionOverlapsNameplate = false;
    if (isVis(actEl)) {
      const a = actEl.getBoundingClientRect();
      if (isVis(whispEl) && rectOverlap(a, whispEl.getBoundingClientRect())) actionOverlapsWhisper = true;
      if (isVis(crazySuitEl) && rectOverlap(a, crazySuitEl.getBoundingClientRect())) actionOverlapsCrazySuit = true;
      for (const np of Array.from(document.querySelectorAll('.rival-nameplate, [data-testid^="rival-nameplate"]'))) {
        if (isVis(np) && rectOverlap(a, np.getBoundingClientRect())) {
          actionOverlapsNameplate = true;
          break;
        }
      }
    }

    // Zero-circle audit on active UI panels/buttons (exclude poker clay chips, suit indicators, SVG inner shapes)
    const circleViolations = [];
    const uiEls = document.querySelectorAll(
      '.parlor-table-chrome button, .bc-action-statement, .bc-chyron, .bc-dual-monitor, .table-hot-streak-badge, .table-emote-strip, .table-emote-btn, .bc-showdown__dock button, .gofish-target-strip img, .gofish-target-strip button, .gf-reply-stage, .gf-reply-stage button, .table-event-pop',
    );
    for (const el of Array.from(uiEls)) {
      if (!isVis(el)) continue;
      if (el.closest('.bj-chip-tray, .poker-chip-tray') || /chip/i.test(el.className || '')) continue;
      const br = getComputedStyle(el).borderRadius;
      if (br === '50%' || br === '999px' || br === '9999px') {
        circleViolations.push(`${el.getAttribute('data-testid') || el.className.split(' ')[0]}(br=${br})`);
      }
    }

    return {
      ts: Date.now(),
      viewMode,
      preset,
      monCount: mons.length,
      activeMonSeat,
      heroCallout,
      competing,
      actionOverlapsWhisper,
      actionOverlapsCrazySuit,
      actionOverlapsNameplate,
      primaryCtaFontPx,
      primaryCtaText,
      goFishReplyCta: goFishReplyBtn ? (goFishReplyBtn.textContent || '').trim() : '',
      goFishReplyHeadline,
      goFishReplyFontPx,
      eventPopText,
      circleViolations,
    };
  });
}

async function observeTurns(label, durationMs, opts = {}) {
  const samples = [];
  const start = Date.now();
  let capturedActionShot = false;
  let actionShotPath = null;
  let lastCalloutKey = '';
  const calloutEventTs = [];
  const presetChanges = [];
  let prevPreset = null;

  while (Date.now() - start < durationMs) {
    const s = await sampleLiveFrame();
    samples.push(s);
    if (prevPreset !== null && s.preset && s.preset !== prevPreset) {
      presetChanges.push({ atMs: s.ts - start, from: prevPreset, to: s.preset, callout: s.heroCallout?.text || '' });
    }
    if (s.preset) prevPreset = s.preset;

    if (s.heroCallout?.text) {
      const key = `${s.heroCallout.sel}:${s.heroCallout.text}`;
      if (key !== lastCalloutKey) {
        lastCalloutKey = key;
        calloutEventTs.push({ atMs: s.ts - start, text: s.heroCallout.text, fontPx: s.heroCallout.fontPx, words: s.heroCallout.words, preset: s.preset });
      }
      if (!capturedActionShot && opts.actionShotName) {
        capturedActionShot = true;
        actionShotPath = path.join(OUT_DIR, `${opts.actionShotName}.png`);
        await page.screenshot({ path: actionShotPath, timeout: 60000 });
      }
    }
    // If Go Fish human reply button appears, capture it and click it to prove real human agency!
    if (s.goFishReplyCta && opts.clickGoFishReply) {
      const replyShot = path.join(OUT_DIR, `01c_gofish_human_reply_pause.png`);
      if (!fs.existsSync(replyShot)) {
        await page.screenshot({ path: replyShot, timeout: 60000 });
      }
      const btn = page.locator('[data-testid="gofish-reply-cta"], button').filter({ hasText: /(Hand Over|Say.*Go Fish|^Go Fish!$|Give\s+\d)/i }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click({ force: true, noWaitAfter: true, timeout: 60000 });
      }
    }
    if (opts.stepAction) {
      await opts.stepAction(s, Date.now() - start);
    }
    await page.waitForTimeout(200);
  }

  if (!capturedActionShot && opts.actionShotName) {
    actionShotPath = path.join(OUT_DIR, `${opts.actionShotName}.png`);
    await page.screenshot({ path: actionShotPath, timeout: 60000 });
  }

  const intervalsMs = [];
  for (let i = 1; i < calloutEventTs.length; i++) {
    const dt = calloutEventTs[i].atMs - calloutEventTs[i - 1].atMs;
    if (dt >= 400 && dt <= 9000) intervalsMs.push(dt);
  }
  const sortedInt = [...intervalsMs].sort((a, b) => a - b);
  const medianTurnMs = sortedInt.length ? sortedInt[Math.floor(sortedInt.length / 2)] : null;
  const meanInt = intervalsMs.length ? intervalsMs.reduce((a, b) => a + b, 0) / intervalsMs.length : 0;
  const stdDevMs = intervalsMs.length >= 2
    ? Math.round(Math.sqrt(intervalsMs.reduce((s, v) => s + (v - meanInt) ** 2, 0) / intervalsMs.length))
    : 0;

  const fonts = calloutEventTs.map((e) => e.fontPx).filter((x) => x > 0);
  const minCalloutFontPx = fonts.length ? Math.min(...fonts) : null;
  const maxCalloutFontPx = fonts.length ? Math.max(...fonts) : null;
  const maxWords = calloutEventTs.length ? Math.max(...calloutEventTs.map((e) => e.words)) : null;
  const maxCompeting = samples.length ? Math.max(...samples.map((s) => s.competing.length)) : 0;
  const worstCompetingSample = samples.find((s) => s.competing.length === maxCompeting)?.competing || [];
  const allCircles = Array.from(new Set(samples.flatMap((s) => s.circleViolations)));
  const sawActionWhisperSmash = samples.some((s) => Boolean(s.actionOverlapsWhisper));
  const sawActionCrazySuitSmash = samples.some((s) => Boolean(s.actionOverlapsCrazySuit));
  const sawActionNameplateSmash = samples.some((s) => Boolean(s.actionOverlapsNameplate));
  const sawGoFishReply = samples.some((s) => Boolean(s.goFishReplyCta));
  const sawEventPop = samples.find((s) => Boolean(s.eventPopText))?.eventPopText || '';
  const distinctTurnsEst = Math.max(1, calloutEventTs.length);
  const cutsPerTurn = Math.round((presetChanges.length / distinctTurnsEst) * 100) / 100;

  return {
    label,
    sampleCount: samples.length,
    presetsSeen: Array.from(new Set(samples.map((s) => s.preset).filter(Boolean))),
    presetChangesCount: presetChanges.length,
    presetChanges: presetChanges.slice(0, 8),
    cutsPerTurn,
    calloutEventsCount: calloutEventTs.length,
    calloutEvents: calloutEventTs.slice(0, 8),
    minCalloutFontPx,
    maxCalloutFontPx,
    maxWords,
    intervalsMs,
    medianTurnMs,
    stdDevMs,
    maxCompetingBanners: maxCompeting,
    worstCompeting: worstCompetingSample,
    sawActionWhisperSmash,
    sawActionCrazySuitSmash,
    sawActionNameplateSmash,
    sawGoFishReply,
    sawEventPop,
    circleViolations: allCircles,
    shot: actionShotPath ? path.basename(actionShotPath) : null,
  };
}

const report = { tag, timestamp: new Date().toISOString(), version: null, games: {}, kpiGaps: [], consoleErrors, failed404 };

try {
  const vRes = await page.goto('http://127.0.0.1:4173/version.json', { waitUntil: 'domcontentloaded', timeout: 30000 });
  try { report.version = await vRes.json(); } catch {}

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__), undefined, { timeout: 90000 });
  await injectSafeArea(true);
  await page.evaluate(() => window.__CLASSICS_APP__?.setCameraViewMode?.('tv_broadcast'));

  // 1. GO FISH (3P Aquarium — LAW 2: Dual Monitors === 2 on Hero Turn + CPU Asker->Target <= 1 cut + Human Reply Pause!)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('aquarium_slate', 'vegas_74');
    await window.__CLASSICS_APP__.startGame('go_fish', {
      worldId: 'aquarium_slate', deckId: 'vegas_74', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 6116,
    });
  });
  await page.waitForTimeout(1600);
  const gfHero = await sampleLiveFrame();
  await page.screenshot({ path: path.join(OUT_DIR, '01a_gofish_hero_p448.png'), timeout: 60000 });
  // Tap a card (center of hero fan at y=740) & click Ask button to trigger live CPU Go Fish turns!
  await page.mouse.click(210, 740);
  await page.waitForTimeout(550);
  const askBtn0 = page.locator('[data-testid="console-primary-cta"], [data-testid="bc-dual-monitor-ask-0"], button').filter({ hasText: /^Ask\s/i }).first();
  if (!(await askBtn0.isVisible().catch(() => false))) {
    await page.mouse.click(140, 750);
    await page.waitForTimeout(450);
  }
  if (await askBtn0.isVisible().catch(() => false)) {
    await askBtn0.click({ force: true, noWaitAfter: true, timeout: 60000 });
  }
  let lastGfHumanPoke = 0;
  const gfObs = await observeTurns('01_go_fish', 28000, {
    actionShotName: '01b_gofish_cpu_turn_p448',
    clickGoFishReply: true,
    stepAction: async (s, elapsed) => {
      if (s.goFishReplyCta) return;
      if (elapsed - lastGfHumanPoke < 1200) return;
      // Immediately click `Draw Pond ▸` or `Ask` CTA if visible so Hero hands the turn to CPUs fast (Law 2A/2B verification)!
      const cta = page.locator('[data-testid="console-primary-cta"]').first();
      if (await cta.isVisible().catch(() => false)) {
        lastGfHumanPoke = elapsed;
        await cta.click({ force: true, noWaitAfter: true, timeout: 60000 });
        return;
      }
      const gfState = await page.evaluate(() => {
        const vs = window.__CLASSICS_APP__?.getVisualState?.();
        return {
          isHumanTurn: Boolean(vs?.isHumanTurn),
          pendingReply: Boolean(vs?.pendingGoFishReply),
          prompt: vs?.diegeticPrompt || vs?.statusRibbon?.headline || '',
        };
      }).catch(() => ({ isHumanTurn: false, pendingReply: false, prompt: '' }));
      if (!gfState.isHumanTurn || gfState.pendingReply) return;
      lastGfHumanPoke = elapsed;
      if (/pond|fish|draw/i.test(gfState.prompt)) {
        await page.mouse.click(224, 520);
      } else {
        await page.mouse.click(170, 745);
        await page.waitForTimeout(300);
        const ab = page.locator('[data-testid="console-primary-cta"]').first();
        if (await ab.isVisible().catch(() => false)) {
          await ab.click({ force: true, noWaitAfter: true, timeout: 60000 });
        }
      }
    },
  });
  gfObs.heroDualMonitorCount = gfHero.monCount;
  gfObs.heroPreset = gfHero.preset;
  report.games.go_fish = gfObs;

  // 2. TEXAS HOLD'EM (4P Pullman — LAW 1 Sticky 3-Up, LAW 3 Big Callout, LAW 4 Calm Non-Robotic Tempo)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('pullman_express', 'vegas_74');
    await window.__CLASSICS_APP__.startGame('poker_holdem', {
      worldId: 'pullman_express', deckId: 'vegas_74', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 6301,
    });
  });
  await page.waitForTimeout(1200);
  let pokerActed = false;
  const pkObs = await observeTurns('02_poker_holdem', 14000, {
    actionShotName: '02_holdem_midturn_p448',
    stepAction: async (_s, elapsed) => {
      if (!pokerActed && elapsed > 1800) {
        const callBtn = page.locator('[data-testid="poker-btn-call"], [data-testid="poker-btn-check"]').first();
        if (await callBtn.isVisible().catch(() => false)) {
          pokerActed = true;
          await callBtn.click({ force: true, noWaitAfter: true, timeout: 60000 });
        }
      }
    },
  });
  report.games.poker_holdem = pkObs;

  // 3. HEARTS (4P Park — Pass 3 + Observe Routine Trick Plays!)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('park_bench', 'vegas_74');
    await window.__CLASSICS_APP__.startGame('hearts', {
      worldId: 'park_bench', deckId: 'vegas_74', playerCount: 4, opponents: ['bramwell', 'vesper', 'pip'], seed: 7105,
    });
  });
  await page.waitForTimeout(1400);
  // Click 3 distinct cards via real projected hand-card bounds so Pass 3 ALWAYS triggers cleanly!
  const heartClicks = await page.evaluate(() => {
    const b = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() || [];
    const pts = [];
    if (b.length >= 3) {
      const picks = [b[0], b[Math.floor(b.length / 2)], b[b.length - 1]];
      for (const c of picks) {
        const cx = Number.isFinite(c?.centerX) ? c.centerX
          : Number.isFinite(c?.x) && Number.isFinite(c?.w) ? c.x + c.w * 0.35
          : Number.isFinite(c?.left) && Number.isFinite(c?.width) ? c.left + c.width * 0.35
          : Number.isFinite(c?.minX) && Number.isFinite(c?.maxX) ? (c.minX + c.maxX) * 0.5
          : NaN;
        const cy = Number.isFinite(c?.centerY) ? c.centerY
          : Number.isFinite(c?.y) && Number.isFinite(c?.h) ? c.y + c.h * 0.45
          : Number.isFinite(c?.top) && Number.isFinite(c?.height) ? c.top + c.height * 0.45
          : Number.isFinite(c?.minY) && Number.isFinite(c?.maxY) ? (c.minY + c.maxY) * 0.5
          : NaN;
        if (Number.isFinite(cx) && Number.isFinite(cy)) pts.push({ x: Math.round(cx), y: Math.round(cy) });
      }
    }
    return pts.length === 3 ? pts : [{ x: 45, y: 740 }, { x: 185, y: 725 }, { x: 355, y: 745 }];
  });
  for (const pt of heartClicks) {
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(260);
  }
  await page.waitForTimeout(350);
  const passBtn = page.locator('[data-testid="console-primary-cta"], button').filter({ hasText: /Pass\s+3/i }).first();
  if (await passBtn.isVisible().catch(() => false)) {
    await passBtn.click({ force: true, noWaitAfter: true, timeout: 60000 });
  }
  const hObs = await observeTurns('03_hearts', 15000, { actionShotName: '03_hearts_trick_p448' });
  report.games.hearts = hObs;

  // 4. CRAZY EIGHTS (4P Conservatory — Sticky 3-Up + Suit Clarity + Calm CPU Turns)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('conservatory_hearth', 'classic_ivory');
    await window.__CLASSICS_APP__.startGame('crazy_eights', {
      worldId: 'conservatory_hearth', deckId: 'classic_ivory', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 7021,
    });
  });
  await page.waitForTimeout(1400);
  // Tap stock/draw or center card so CPUs take turns
  await page.mouse.click(175, 535);
  await page.waitForTimeout(400);
  await page.mouse.click(224, 770);
  const c8Obs = await observeTurns('04_crazy_eights', 12000, { actionShotName: '04_crazy8_midturn_p448' });
  report.games.crazy_eights = c8Obs;

  // 5. OLD MAID (3P Pullman — Lay Pairs + Observe CPU Draw/Match Callouts!)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('pullman_express', 'classic_ivory');
    await window.__CLASSICS_APP__.startGame('old_maid', {
      worldId: 'pullman_express', deckId: 'classic_ivory', playerCount: 3, opponents: ['vesper', 'shelldon'], seed: 6501,
    });
  });
  await page.waitForTimeout(1400);
  const layBtn = page.locator('[data-testid="console-primary-cta"]').first();
  if (await layBtn.isVisible().catch(() => false)) {
    await layBtn.click({ force: true, noWaitAfter: true, timeout: 60000 });
  }
  const omObs = await observeTurns('05_old_maid', 11000, { actionShotName: '05_oldmaid_midturn_p448' });
  report.games.old_maid = omObs;

  // 6. GIN RUMMY (2P Velvet — Pass Upcard + Observe CPU Draw/Discard Sticky 0°)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('velvet_club', 'classic_ivory');
    await window.__CLASSICS_APP__.startGame('gin_rummy', {
      worldId: 'velvet_club', deckId: 'classic_ivory', playerCount: 2, opponents: ['vesper'], seed: 7106,
    });
  });
  await page.waitForTimeout(1400);
  const passUp = page.locator('[data-testid="console-primary-cta"], button').filter({ hasText: /Pass Upcard/i }).first();
  if (await passUp.isVisible().catch(() => false)) {
    await passUp.click({ force: true, noWaitAfter: true, timeout: 60000 });
  }
  const ginObs = await observeTurns('06_gin_rummy', 9000, { actionShotName: '06_gin_midturn_p448' });
  report.games.gin_rummy = ginObs;

  // 7. BLACKJACK (2P Velvet — Deal + Stand + Observe Calm Dealer Reveal Sticky 0°)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('velvet_club', 'classic_ivory');
    await window.__CLASSICS_APP__.startGame('blackjack', {
      worldId: 'velvet_club', deckId: 'classic_ivory', playerCount: 2, opponents: ['bramwell'], seed: 7010,
    });
  });
  await page.waitForTimeout(1200);
  const bjDeal = page.locator('[data-testid="bj-btn-deal"]').first();
  if (await bjDeal.isVisible().catch(() => false)) {
    await bjDeal.click({ force: true, noWaitAfter: true, timeout: 60000 });
    await page.waitForTimeout(2400);
  }
  const bjStand = page.locator('[data-testid="bj-btn-stand"], button').filter({ hasText: /^Stand$/i }).first();
  if (await bjStand.isVisible().catch(() => false)) {
    await bjStand.click({ force: true, noWaitAfter: true, timeout: 60000 });
  }
  const bjObs = await observeTurns('07_blackjack', 9000, { actionShotName: '07_blackjack_reveal_p448' });
  report.games.blackjack = bjObs;

  // 8. CLASSIC WAR (2P Conservatory — 2 Flips + Big Unmistakable Outcome Callout + Sticky 0°)
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('conservatory_hearth', 'classic_ivory');
    await window.__CLASSICS_APP__.startGame('classic_war', {
      worldId: 'conservatory_hearth', deckId: 'classic_ivory', playerCount: 2, opponents: ['barnaby'], seed: 7101,
    });
  });
  await page.waitForTimeout(1300);
  await page.mouse.click(115, 680);
  const warObs = await observeTurns('08_classic_war', 7500, { actionShotName: '08_war_battle_p448' });
  report.games.classic_war = warObs;

  // 9. LANDSCAPE 998x448 HOLD'EM CALLOUT & OVERFLOW CHECK
  await page.setViewportSize({ width: 998, height: 448 });
  await injectSafeArea(false);
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('park_bench', 'vegas_74');
    await window.__CLASSICS_APP__.startGame('poker_holdem', {
      worldId: 'park_bench', deckId: 'vegas_74', playerCount: 4, opponents: ['barnaby', 'vesper', 'clover'], seed: 6302,
    });
  });
  await page.waitForTimeout(2600);
  const l998Sample = await sampleLiveFrame();
  await page.screenshot({ path: path.join(OUT_DIR, '09_holdem_midturn_l998.png'), timeout: 60000 });
  report.landscapeSpot = {
    preset: l998Sample.preset,
    monCount: l998Sample.monCount,
    heroCallout: l998Sample.heroCallout,
    circleViolations: l998Sample.circleViolations,
  };

  // 10. NARROW 390x844 PORTRAIT GO FISH ZERO-CLIP CHECK
  await page.setViewportSize({ width: 390, height: 844 });
  await injectSafeArea(true);
  await page.evaluate(async () => {
    await window.__CLASSICS_APP__.setWorldAndDeck('aquarium_slate', 'vegas_74');
    await window.__CLASSICS_APP__.startGame('go_fish', {
      worldId: 'aquarium_slate', deckId: 'vegas_74', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 6116,
    });
  });
  await page.waitForTimeout(1400);
  const p390Overflow = await page.evaluate(() => {
    const out = [];
    for (const sel of ['.bc-dual-monitors', '.parlor-top-cornice', '.table-action-console', '[data-testid="bc-action-statement"]', '[data-testid="gofish-human-reply-stage"]']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.08) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && (r.left < -2 || r.right > window.innerWidth + 2)) {
        out.push(`${sel}(L=${Math.round(r.left)},R=${Math.round(r.right)},W=${window.innerWidth})`);
      }
    }
    return out;
  });
  await page.screenshot({ path: path.join(OUT_DIR, '10_gofish_narrow_p390.png'), timeout: 60000 });
  report.narrow390Spot = { overflow: p390Overflow };

  // Compute global KPI Gaps against Stage 6 Contract!
  const gaps = [];
  if (gfObs.heroDualMonitorCount !== 2) gaps.push(`GO_FISH_DUAL_MONITORS(${gfObs.heroDualMonitorCount} !== 2)`);
  if (!gfObs.sawGoFishReply) gaps.push('GO_FISH_HUMAN_REPLY_PAUSE_NOT_SEEN');
  if (gfObs.cutsPerTurn > 1.25) gaps.push(`GO_FISH_PING_PONG(cutsPerTurn=${gfObs.cutsPerTurn})`);

  const stickyZeroGames = ['poker_holdem', 'hearts', 'crazy_eights', 'gin_rummy', 'blackjack', 'classic_war'];
  for (const gid of stickyZeroGames) {
    const g = report.games[gid];
    if (g.presetChangesCount > 0) {
      gaps.push(`STICKY_CAMERA_VIOLATION_${gid.toUpperCase()}(changes=${g.presetChangesCount}:${g.presetsSeen.join('->')})`);
    }
  }
  const allIntervals = Object.values(report.games).flatMap((g) => g.intervalsMs || []);
  const sortedAll = [...allIntervals].sort((a, b) => a - b);
  const globalMedianMs = sortedAll.length ? sortedAll[Math.floor(sortedAll.length / 2)] : null;
  const globalMean = allIntervals.length ? allIntervals.reduce((a, b) => a + b, 0) / allIntervals.length : 0;
  const globalStdMs = allIntervals.length >= 2
    ? Math.round(Math.sqrt(allIntervals.reduce((s, v) => s + (v - globalMean) ** 2, 0) / allIntervals.length))
    : 0;
  report.summary = {
    globalMedianCpuTurnMs: globalMedianMs,
    globalStdDevMs: globalStdMs,
    intervalsSampled: allIntervals.length,
    errors: consoleErrors.length,
    failed404: failed404.length,
  };
  if (globalMedianMs !== null && (globalMedianMs < 2600 || globalMedianMs > 4600)) {
    gaps.push(`TEMPO_OUT_OF_BAND(median=${globalMedianMs}ms,target=2800..4200ms)`);
  }
  for (const [gid, g] of Object.entries(report.games)) {
    if (g.minCalloutFontPx !== null && g.minCalloutFontPx < 20) {
      gaps.push(`SMALL_CALLOUT_FONT_${gid.toUpperCase()}(${g.minCalloutFontPx}px<20px)`);
    }
    if (g.maxWords !== null && g.maxWords > 7) {
      gaps.push(`WORDY_CALLOUT_${gid.toUpperCase()}(${g.maxWords}w>7w)`);
    }
    if (g.sawActionWhisperSmash) {
      gaps.push(`ACTION_SMASHES_WHISPER_${gid.toUpperCase()}`);
    }
    if (g.sawActionCrazySuitSmash) {
      gaps.push(`ACTION_SMASHES_CRAZY_SUIT_${gid.toUpperCase()}`);
    }
    if (g.sawActionNameplateSmash) {
      gaps.push(`ACTION_SMASHES_NAMEPLATE_${gid.toUpperCase()}`);
    }
    if (g.maxCompetingBanners >= 3) {
      gaps.push(`BOOK_READING_STACK_${gid.toUpperCase()}(${g.maxCompetingBanners}:${g.worstCompeting.join('+')})`);
    }
    if (g.circleViolations.length > 0) {
      gaps.push(`CIRCLE_BAN_${gid.toUpperCase()}(${g.circleViolations.join(',')})`);
    }
  }
  if (consoleErrors.length > 0) gaps.push(`CONSOLE_ERRORS(${consoleErrors.length})`);
  if (failed404.length > 0) gaps.push(`FAILED_404(${failed404.length})`);
  report.kpiGaps = gaps;

  fs.writeFileSync(path.join(OUT_DIR, 'stage6_clarity_report.json'), JSON.stringify(report, null, 2));
  console.log('STAGE6_GATE_DONE', JSON.stringify({
    tag,
    buildId: report.version?.buildId,
    summary: report.summary,
    kpiGapsCount: gaps.length,
    kpiGaps: gaps,
  }));
  if (strict && gaps.length > 0) process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  console.log('PROFILE_EXISTS=' + fs.existsSync(PROFILE_DIR));
}
