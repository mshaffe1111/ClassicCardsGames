import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SCREENSHOT_DIR = path.join(ROOT_DIR, 'artifacts', 'screenshots');
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

function startDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const rawUrl = (req.url || '/').split('?')[0];
      const relPath = rawUrl === '/' ? 'index.html' : decodeURIComponent(rawUrl.replace(/^\/+/, ''));
      const fullPath = path.resolve(distDir, relPath);
      if (!fullPath.startsWith(distDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end(`Not found: ${relPath}`);
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        const headers = {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        };
        if (relPath.endsWith('version.json')) {
          headers['Cache-Control'] = 'no-store';
        }
        res.writeHead(200, headers);
        res.end(data);
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind static server'));
        return;
      }
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}/`,
      });
    });
  });
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function createSyntheticPng(width = 32, height = 32) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rawRows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0;
    for (let x = 0; x < width; x += 1) {
      const off = 1 + x * 4;
      row[off] = (x * 8) & 0xff;
      row[off + 1] = (y * 8) & 0xff;
      row[off + 2] = 180;
      row[off + 3] = 255;
    }
    rawRows.push(row);
  }
  const idat = zlib.deflateSync(Buffer.concat(rawRows));
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function probeBrowserWebgl(browser) {
  const probeCtx = await browser.newContext({ viewport: { width: 320, height: 240 }, deviceScaleFactor: 1 });
  const probePage = await probeCtx.newPage();
  try {
    await probePage.setContent('<canvas id="gl" width="64" height="64"></canvas>');
    return await probePage.evaluate(() => {
      const c = document.getElementById('gl');
      if (!(c instanceof HTMLCanvasElement)) return null;
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl || gl.isContextLost()) return null;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'webgl-ok';
    });
  } finally {
    await probeCtx.close().catch(() => {});
  }
}

async function launchEdgeViaCdp(args, label, { skipProbe = false } = {}) {
  const profileDir = fs.mkdtempSync(path.join(ROOT_DIR, 'artifacts', '.e2e-edge-'));
  const child = spawn(
    EDGE_PATH,
    [
      ...args,
      '--remote-debugging-port=0',
      '--remote-allow-origins=*',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--no-service-autorun',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-hang-monitor',
      '--disable-ipc-flooding-protection',
      '--disable-gpu-watchdog',
      '--disable-component-update',
      '--disable-breakpad',
      '--disable-edgeupdater',
      '--disable-updater-scheduler',
      '--disable-sync',
      '--disable-extensions',
      '--disable-default-apps',
      '--disable-field-trial-config',
      '--disable-domain-reliability',
      '--disable-client-side-phishing-detection',
      '--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,AvoidCorsURLLoaderRestartOnRedirect,TcpPortRandomizationWin,OptimizationHints,NetworkTimeServiceQuerying,AimEnabled,PreconnectToSearch,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let browser = null;
  let intentionalShutdown = false;
  let recentStderr = '';
  const cleanup = async () => {
    intentionalShutdown = true;
    if (browser) await browser.close().catch(() => {});
    if (child.pid && !child.killed) {
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } catch {
          try {
            child.kill();
          } catch {}
        }
      } else {
        child.kill();
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  };

  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let stderrBuf = '';
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Edge DevTools WebSocket')), 12000);
      const onData = (chunk) => {
        const txt = chunk.toString();
        stderrBuf += txt;
        recentStderr = (recentStderr + txt).slice(-1200);
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      };
      child.stderr.on('data', onData);
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Edge exited prematurely with code ${code}: ${stderrBuf.slice(-300)}`));
      });
    });

    browser = await chromium.connectOverCDP(wsUrl);
    if (!skipProbe) {
      const glRenderer = await probeBrowserWebgl(browser);
      if (!glRenderer) {
        await cleanup();
        return null;
      }
      console.log(`[E2E] Browser connected via CDP (${label}) — WebGL renderer: ${glRenderer}`);
    } else {
      console.log(`[E2E] Browser connected via CDP (${label}) — fast launch`);
    }
    child.on('exit', (code, signal) => {
      if (!intentionalShutdown) {
        console.error(`[E2E] Edge process (${label}) exited unexpectedly: code=${code}, signal=${signal}, stderr=${recentStderr.slice(-400)}`);
      }
    });
    return { browser, cleanup };
  } catch (err) {
    console.warn(`[E2E] CDP candidate "${label}" failed: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
    await cleanup();
    return null;
  }
}

async function launchEdgeBrowser({ skipProbe = false } = {}) {
  const hwArgs = ['--headless=new', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'];
  const swArgs = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];

  const directCandidates = [
    {
      label: 'direct hardware/ANGLE-D3D11',
      headless: true,
      args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'],
    },
    { label: 'direct hardware/headless=new', headless: false, args: hwArgs },
  ];

  for (const cfg of directCandidates) {
    let browser = null;
    try {
      browser = await chromium.launch({
        executablePath: EDGE_PATH,
        headless: cfg.headless,
        args: cfg.args,
      });
      const ok = await probeBrowserWebgl(browser);
      if (ok) {
        console.log(`[E2E] Browser launched (${cfg.label}) — WebGL renderer: ${ok}`);
        return { browser, cleanup: async () => browser.close().catch(() => {}) };
      }
      await browser.close().catch(() => {});
    } catch {
      if (browser) await browser.close().catch(() => {});
    }
  }

  const hwCdp = await launchEdgeViaCdp(hwArgs, 'hardware/headless=new', { skipProbe });
  if (hwCdp) return hwCdp;

  const swCdp = await launchEdgeViaCdp(swArgs, 'swiftshader-fallback', { skipProbe });
  if (swCdp) return swCdp;

  throw new Error('Failed to launch Microsoft Edge with working WebGL');
}

async function gotoApp(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#stage-root canvas').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__ && window.__CLASSICS_PERF__), null, {
    timeout: 15000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(220);
}

async function assertZeroBoxSoupAndBudgets(page, label, { isMobile }) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  // 1. Verify WebGL2 canvas is live and rendering real scene content
  const canvas = page.locator('#stage-root canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 10000 });
  const box = await canvas.boundingBox();
  assert.ok(box && box.width >= 300 && box.height >= 240, `${label}: invalid canvas box ${JSON.stringify(box)}`);

  const audit = await page.evaluate((mobileViewport) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const c = document.querySelector('#stage-root canvas');
    const gl = c instanceof HTMLCanvasElement ? c.getContext('webgl2') || c.getContext('webgl') : null;
    const glOk = Boolean(gl && !gl.isContextLost());

    const isVisible = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1.5 && r.height > 1.5;
    };

    const pillViolations = [];
    const darkHudViolations = [];
    const clippedViolations = [];
    const ellipsisViolations = [];

    const allEls = Array.from(document.querySelectorAll('#ui-root *, #modal-root *')).filter(isVisible);
    const modalOpen = Boolean(document.querySelector('#modal-root.is-open'));
    const appMode = document.getElementById('app')?.getAttribute('data-mode') || 'lobby';

    for (const el of allEls) {
      const st = getComputedStyle(el);
      // Strict Zero-Pill Audit: ban any border-radius >= 48px (catches 999px/9999px pills!)
      const radii = [
        parseFloat(st.borderTopLeftRadius) || 0,
        parseFloat(st.borderTopRightRadius) || 0,
        parseFloat(st.borderBottomLeftRadius) || 0,
        parseFloat(st.borderBottomRightRadius) || 0,
      ];
      if (radii.some((rad) => rad >= 48)) {
        pillViolations.push({
          tag: el.getAttribute('data-testid') || el.className || el.tagName,
          borderRadius: st.borderRadius,
        });
      }

      if (st.textOverflow === 'ellipsis') {
        ellipsisViolations.push(el.className || el.tagName);
      }

      // Ban dark translucent SaaS HUD bars outside modal backdrop
      if (!modalOpen && st.backgroundColor.startsWith('rgba(')) {
        const m = st.backgroundColor.match(/rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/);
        if (m) {
          const [r, g, b, a] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
          if (a > 0.15 && r < 40 && g < 45 && b < 60) {
            darkHudViolations.push({
              tag: el.className || el.tagName,
              bg: st.backgroundColor,
            });
          }
        }
      }
    }

    // Check top-level visible #ui-root children count & viewport fit
    const topUiChildren = Array.from(document.querySelectorAll('#ui-root > *')).filter(isVisible);
    for (const el of topUiChildren) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) {
        clippedViolations.push({ tag: el.className, rect: r, vw, vh });
      }
    }

    if (modalOpen) {
      const folio = document.querySelector('.parlor-folio');
      if (folio instanceof HTMLElement) {
        const r = folio.getBoundingClientRect();
        if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) {
          clippedViolations.push({ tag: 'parlor-folio', rect: r, vw, vh });
        }
      }
    }

    // Check Partner Breakout Gallery if rendered
    const partnerWells = Array.from(document.querySelectorAll('.leather-frame-card__portrait-well'));
    const partnerBreakoutErrors = [];
    for (const well of partnerWells) {
      if (getComputedStyle(well).overflow !== 'visible') {
        partnerBreakoutErrors.push(`portrait-well overflow=${getComputedStyle(well).overflow}`);
      }
      const img = well.querySelector('img');
      if (!(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth <= 0) {
        partnerBreakoutErrors.push(`partner portrait failed to decode: ${img?.getAttribute('src')}`);
      }
    }

    const bodyText = document.body.innerText || '';
    const jargonMatches = bodyText.match(/\bGate\s*[34]\b/gi) ?? [];

    return {
      glOk,
      appMode,
      modalOpen,
      visibleTopUiCount: topUiChildren.length,
      pillViolations,
      darkHudViolations,
      clippedViolations,
      ellipsisViolations,
      partnerBreakoutErrors,
      jargonMatches,
      perf: window.__CLASSICS_PERF__,
      mobileViewport,
    };
  }, isMobile);

  assert.ok(audit.glOk, `${label}: WebGL2 context missing or lost`);
  assert.deepEqual(audit.pillViolations, [], `${label}: Pill-button violation detected!`);
  assert.deepEqual(audit.darkHudViolations, [], `${label}: Dark translucent SaaS HUD bar violation detected!`);
  assert.deepEqual(audit.clippedViolations, [], `${label}: Viewport clipping detected!`);
  assert.deepEqual(audit.ellipsisViolations, [], `${label}: Ellipsis truncation detected!`);
  assert.deepEqual(audit.partnerBreakoutErrors, [], `${label}: Partner breakout frame error!`);
  assert.deepEqual(audit.jargonMatches, [], `${label}: Dev jargon leaked into UI!`);

    if (!audit.modalOpen) {
      if (audit.appMode === 'lobby') {
        assert.equal(
          audit.visibleTopUiCount,
          0,
          `${label}: 3D Diegetic Lobby must have 0 visible DOM HUD boxes (got ${audit.visibleTopUiCount})`,
        );
      } else {
        assert.ok(
          audit.visibleTopUiCount <= 3,
          `${label}: Active 3D table must have <= 3 visible DOM corner brass tokens (0 HTML hint boxes!), got ${audit.visibleTopUiCount}`,
        );
      }
    }

  // Enforce hard GPU Draw-Call and VRAM budgets!
  assert.ok(audit.perf, `${label}: window.__CLASSICS_PERF__ missing`);
  const maxDraws = isMobile ? 42 : 55;
  const maxVramMB = isMobile ? 42 : 72;
  assert.ok(
    audit.perf.drawCalls > 0 && audit.perf.drawCalls <= maxDraws,
    `${label}: drawCalls=${audit.perf.drawCalls} exceeded budget <= ${maxDraws}`,
  );
  assert.ok(
    audit.perf.estimatedVramMB <= maxVramMB,
    `${label}: estimatedVramMB=${audit.perf.estimatedVramMB} MB exceeded budget <= ${maxVramMB} MB`,
  );

  if (!audit.modalOpen) {
    const pngBuf = await page.screenshot({
      type: 'png',
      clip: { x: 40, y: 40, width: 220, height: 160 },
      animations: 'allow',
    });
    assert.ok(pngBuf.length > 1500, `${label}: WebGL canvas clip suspiciously small (${pngBuf.length} bytes)`);
  }

  console.log(
    `[E2E] [${label}] PASS — draws=${audit.perf.drawCalls}/${maxDraws}, vram=${audit.perf.estimatedVramMB}/${maxVramMB}MB, tex=${audit.perf.textures}, tier=${audit.perf.qualityTier}`,
  );
}

async function capture(page, filename) {
  await page.waitForTimeout(220);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: false,
    animations: 'allow',
  });
  console.log(`[E2E] Captured ${filename}`);
}

function auditServiceWorkerPrecache() {
  const swPath = path.join(DIST_DIR, 'sw.js');
  assert.ok(fs.existsSync(swPath), `Missing dist/sw.js at ${swPath}`);
  const swCode = fs.readFileSync(swPath, 'utf8');
  const match = swCode.match(/precacheAndRoute\((\[\{[\s\S]*?\}\])\s*,/);
  assert.ok(match, 'Failed to locate precacheAndRoute([...]) manifest in dist/sw.js');
  // Parse url entries from minified object literal list
  const urlMatches = [...match[1].matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(urlMatches.length >= 35, `Unexpectedly few SW precache entries: ${urlMatches.length}`);

  const seen = new Set();
  let totalBytes = 0;
  for (const rel of urlMatches) {
    assert.ok(!seen.has(rel), `Duplicate URL in dist/sw.js precache: ${rel}`);
    seen.add(rel);
    const fp = path.join(DIST_DIR, rel);
    assert.ok(fs.existsSync(fp), `SW precached file missing from dist/: ${rel}`);
    totalBytes += fs.statSync(fp).size;
  }

  const requiredHeroAssets = [
    'manifest.webmanifest',
    'models/lobby_oak_table.glb',
    'models/lobby_hearth_tray.glb',
    'models/park_bench_table.glb',
    'art/mascots/barnaby_3d.png',
    'art/mascots/barnaby_normal.png',
    'art/mascots/vesper_3d.png',
    'art/mascots/vesper_normal.png',
    'art/mascots/seated/barnaby_forearms.webp',
    'art/mascots/seated/vesper_forearms.webp',
    'audio/ambience/park_bench.mp3',
    'audio/music/track_01.mp3',
  ];
  for (const req of requiredHeroAssets) {
    assert.ok(seen.has(req), `Missing required Hero first-match offline asset in dist/sw.js: ${req}`);
  }

  // Must stay <= 7.50 MB (7,500,000 decimal bytes and 7.5 MiB!)
  assert.ok(
    totalBytes <= 7_500_000,
    `SW precache budget exceeded: ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (${totalBytes} bytes > 7,500,000)`,
  );

  // Verify zero unused @fontsource woff/woff2 bundles in dist/assets
  const distAssetsDir = path.join(DIST_DIR, 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const fontFiles = fs.readdirSync(distAssetsDir).filter((f) => /\.(woff|woff2)$/i.test(f));
    assert.deepEqual(fontFiles, [], `Unused webfont binaries found in dist/assets: ${fontFiles.join(', ')}`);
  }

  console.log(
    `[E2E] SW Precache Audit PASS — ${urlMatches.length} unique entries, 0 duplicates, ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (${(totalBytes / 1_000_000).toFixed(2)} MB <= 7.50 MB)`,
  );
}

async function assertHandCardBoundsAndHitTargets(page, label, { minWidthPx = 44, minHeightPx = 44 } = {}) {
  const res = await page.evaluate(() => {
    const bounds = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      bounds,
    };
  });
  assert.ok(res.bounds.length > 0, `${label}: getHandCardScreenBounds() returned 0 cards`);
  for (const b of res.bounds) {
    assert.ok(
      b.minX >= -0.5 && b.maxX <= res.vw + 0.5 && b.minY >= -0.5 && b.maxY <= res.vh + 0.5,
      `${label}: outer card ${b.cardId} clipped outside ${res.vw}x${res.vh} viewport: [${b.minX.toFixed(1)}..${b.maxX.toFixed(1)}, ${b.minY.toFixed(1)}..${b.maxY.toFixed(1)}]`,
    );
    assert.ok(
      b.visibleHitWidth >= minWidthPx && b.visibleHitHeight >= minHeightPx,
      `${label}: card ${b.cardId} visible hit target ${b.visibleHitWidth}x${b.visibleHitHeight}px < ${minWidthPx}x${minHeightPx}px`,
    );
  }
  const minW = Math.min(...res.bounds.map((b) => b.visibleHitWidth));
  const minH = Math.min(...res.bounds.map((b) => b.visibleHitHeight));
  console.log(
    `[E2E] [${label}] Hand Bounds PASS — ${res.bounds.length} cards, 0px clipped, min hit target=${minW}x${minH}px (>= ${minWidthPx}x${minHeightPx}px)`,
  );
}

async function findProjectedTarget(page, kind, idPrefix = '') {
  return page.evaluate(
    ([k, pref]) => {
      const targets = window.__CLASSICS_APP__?.getProjectedTargets() ?? [];
      return (
        targets.find((t) => t.kind === k && (!pref || t.id === pref || t.id.startsWith(pref))) ?? null
      );
    },
    [kind, idPrefix],
  );
}

async function runE2E() {
  assert.ok(fs.existsSync(DIST_DIR), `dist/ missing at ${DIST_DIR}; run build first`);
  assert.ok(fs.existsSync(EDGE_PATH), `Microsoft Edge not found at ${EDGE_PATH}`);
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  auditServiceWorkerPrecache();

  const { server, url } = await startDistServer(DIST_DIR);
  let browser;
  let cleanupBrowser = async () => {};
  const errors = [];

  const attachErrorMonitors = (page, ctxLabel) => {
    page.on('crash', () => errors.push(`[${ctxLabel}] page crashed!`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`[${ctxLabel}] console.error: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`[${ctxLabel}] pageerror: ${err.message}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        errors.push(`[${ctxLabel}] HTTP ${res.status()} on ${res.url()}`);
      }
    });
  };

  try {
    // =========================================================================
    // PHASE 1: MOBILE PORTRAIT (390x844) & MOBILE LANDSCAPE (844x390)
    // =========================================================================
    const mobileLaunched = await launchEdgeBrowser();
    browser = mobileLaunched.browser;
    cleanupBrowser = mobileLaunched.cleanup;

    const portraitCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const portraitPage = await portraitCtx.newPage();
    attachErrorMonitors(portraitPage, 'portrait-390x844');

    await gotoApp(portraitPage, url);

    // Verify all 6 3D game stations AND all 4 3D utility badges project cleanly inside the 390x844 Hearth Lap Tray viewport!
    const portraitTargets = await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.getProjectedTargets() ?? [],
    );
    const portraitStations = portraitTargets.filter((t) => t.kind === 'lobby_game');
    const portraitUtils = portraitTargets.filter((t) => t.kind === 'lobby_utility');
    assert.equal(portraitStations.length, 6, 'Expected 6 raycastable 3D game stations in Portrait Hearth Tray');
    assert.equal(portraitUtils.length, 4, 'Expected 4 raycastable 3D utilities in Portrait Hearth Tray');
    for (const st of [...portraitStations, ...portraitUtils]) {
      assert.ok(
        st.x >= 24 && st.x <= 366 && st.y >= 40 && st.y <= 824,
        `Portrait 3D lobby target ${st.kind}:${st.id} projected outside safe bounds: (${st.x}, ${st.y})`,
      );
    }

    await assertZeroBoxSoupAndBudgets(portraitPage, '01-lobby-portrait-hearth-tray', { isMobile: true });
    await capture(portraitPage, '01-lobby-portrait-hearth-tray.png');

    // Open Partners Folio (8 carved stitched-leather breakout frames)
    await portraitPage.evaluate(() => window.__CLASSICS_APP__?.openFolio('partners'));
    await portraitPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    assert.equal(await portraitPage.locator('.leather-frame-card').count(), 8, 'Expected all 8 partner frames');
    await portraitPage.locator('[data-testid="partner-card-vesper"]').click();
    await assertZeroBoxSoupAndBudgets(portraitPage, '02-partners-gallery-portrait', { isMobile: true });
    await capture(portraitPage, '02-partners-gallery-portrait.png');

    // Switch to Tables & Decks tab -> test custom photo upload, full page reload persistence, & clear!
    await portraitPage.locator('[data-tab="worlds_decks"]').click();
    const pngBuffer = createSyntheticPng(32, 32);
    await portraitPage.locator('[data-upload-card-back]').setInputFiles({
      name: 'heirloom-back.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await portraitPage.waitForTimeout(220);
    await gotoApp(portraitPage, url);
    await portraitPage.evaluate(() => window.__CLASSICS_APP__?.openFolio('worlds_decks'));
    await portraitPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    await portraitPage.locator('[data-clear-card-back]').click();
    await portraitPage.waitForTimeout(120);

    // Switch to Daily & Trophies tab
    await portraitPage.locator('[data-tab="rules_daily"]').click();
    await portraitPage.locator('[data-testid="start-daily-btn"]').waitFor({ state: 'visible' });
    await assertZeroBoxSoupAndBudgets(portraitPage, '03-daily-rules-portrait', { isMobile: true });
    await capture(portraitPage, '03-daily-rules-portrait.png');

    // Switch to Audio & Build tab -> Check for Updates (must report UP TO DATE without reload!)
    await portraitPage.locator('[data-tab="audio"]').click();
    await portraitPage.locator('[data-testid="toggle-own-music"]').click();
    await portraitPage.locator('[data-testid="toggle-own-music"]').click();
    await portraitPage.locator('[data-testid="check-updates-btn"]').click();
    await portraitPage.waitForFunction(() => {
      const txt = document.querySelector('[data-testid="update-status-badge"]')?.textContent || '';
      return txt.includes('UP TO DATE');
    });
    await portraitPage.locator('[data-testid="close-folio-btn"]').click();

    // Real 3D Canvas Tap on Hearts (4P, 13 cards -> exercises 2-Tier Stepped Parlor Rack on 390x844!)
    const heartsStation = await findProjectedTarget(portraitPage, 'lobby_game', 'hearts');
    assert.ok(heartsStation, 'Missing 3D Hearts station target');
    await portraitPage.mouse.click(heartsStation.x, heartsStation.y);
    await portraitPage.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
      null,
      { timeout: 10000 },
    );
    await portraitPage.waitForTimeout(450);
    const heartsVis = await portraitPage.evaluate(() => window.__CLASSICS_APP__?.getVisualState());
    assert.equal(heartsVis?.gameId, 'hearts');
    assert.equal(heartsVis?.humanHand.length, 13);
    // D.1: Verify zero permanent idle speech bubbles on Hearts opening pass phase!
    assert.ok(
      heartsVis?.rivals.every((r) => !r.speechSlip),
      'Hearts 4P Portrait: expected 0 rival speech bubbles during human Pass-3 phase!',
    );

    await assertHandCardBoundsAndHitTargets(portraitPage, '04-hearts-4p-portrait-2tier');
    await assertZeroBoxSoupAndBudgets(portraitPage, '04-hearts-4p-portrait-2tier', { isMobile: true });
    await capture(portraitPage, '04-hearts-4p-portrait-2tier.png');

    // Also verify 11-card Gin Rummy hand bounds on 390x844 DPR-2!
    await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('gin_rummy', {
        variantId: 'standard',
        opponents: ['pip'],
        worldId: 'conservatory_hearth',
        seed: 2026,
      }),
    );
    await portraitPage.waitForFunction(() => window.__CLASSICS_APP__?.getVisualState()?.isHumanTurn === true);
    await portraitPage.waitForTimeout(260);
    const portraitGinStock = await findProjectedTarget(portraitPage, 'pond');
    assert.ok(portraitGinStock, 'Portrait Gin Rummy: missing 3D stock target');
    await portraitPage.mouse.click(portraitGinStock.x, portraitGinStock.y);
    await portraitPage.waitForTimeout(320);
    await assertHandCardBoundsAndHitTargets(portraitPage, '04b-gin-11card-portrait-390x844');
    await portraitCtx.close();

    // Mobile Landscape (844x390 @ DPR-2!)
    const landscapeCtx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const landscapePage = await landscapeCtx.newPage();
    attachErrorMonitors(landscapePage, 'landscape-844x390');

    await gotoApp(landscapePage, url);
    // B.4: Verify 844x390 Mobile Landscape 3D Lobby stays <= 42 draw calls and <= 42 MB VRAM!
    await assertZeroBoxSoupAndBudgets(landscapePage, '05a-lobby-landscape-844x390', { isMobile: true });
    await capture(landscapePage, '05a-lobby-landscape-844x390.png');

    // D.3: Verify 844x390 Parlor Folio body height >= 180px (never an 85px slit!), min font >= 12px, and 4P->2P->4P partner lineup preservation!
    await landscapePage.evaluate(() => window.__CLASSICS_APP__?.openFolio('partners'));
    await landscapePage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    const landscapeFolioMetrics = await landscapePage.evaluate(() => {
      const body = document.querySelector('.parlor-folio__body');
      const bodyRect = body?.getBoundingClientRect();
      const textEls = Array.from(
        document.querySelectorAll('.folio-tab, .leather-frame-card__nameplate, .leather-frame-card__badge, .leather-frame-card__meta, .wax-seal-btn, .brass-plaque-btn'),
      );
      const minFontPx = Math.min(...textEls.map((el) => parseFloat(getComputedStyle(el).fontSize) || 99));
      return {
        bodyHeight: bodyRect?.height ?? 0,
        minFontPx,
      };
    });
    assert.ok(
      landscapeFolioMetrics.bodyHeight >= 180,
      `844x390 Folio body collapsed to ${landscapeFolioMetrics.bodyHeight}px (< 180px)`,
    );
    assert.ok(
      landscapeFolioMetrics.minFontPx >= 12,
      `844x390 Folio font size dropped to ${landscapeFolioMetrics.minFontPx}px (< 12px)`,
    );
    await capture(landscapePage, '05b-folio-landscape-844x390.png');

    // Verify 4P -> 2P -> 4P partner lineup preservation
    await landscapePage.locator('[data-tab="games_setup"]').click();
    await landscapePage.locator('[data-pick-game="crazy_eights"]').click();
    await landscapePage.locator('[data-pick-seats="4"]').click();
    await landscapePage.locator('[data-tab="partners"]').click();
    await landscapePage.locator('[data-testid="partner-card-clover"]').click();
    const lineupBefore2P = await landscapePage.evaluate(() => window.__CLASSICS_APP__?.getPartnerLineup?.() ?? []);
    assert.equal(lineupBefore2P.length, 3, 'Expected 3-partner lineup in 4P setup');
    await landscapePage.locator('[data-tab="games_setup"]').click();
    await landscapePage.locator('[data-pick-seats="2"]').click();
    await landscapePage.locator('[data-pick-seats="4"]').click();
    const lineupAfter4P = await landscapePage.evaluate(() => window.__CLASSICS_APP__?.getPartnerLineup?.() ?? []);
    assert.deepEqual(lineupAfter4P, lineupBefore2P, 'Toggling 4P -> 2P -> 4P wiped standby partner slots 2-3!');
    await landscapePage.locator('[data-testid="close-folio-btn"]').click();

    await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        worldId: 'park_bench',
      }),
    );
    await landscapePage.waitForTimeout(480);

    // Verify center 3D table lane (x: 150..694) has zero DOM pin obstructions
    const centerDomPins = await landscapePage.evaluate(() =>
      Array.from(document.querySelectorAll('.brass-pin'))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.right > 150 && r.left < 694),
    );
    assert.equal(centerDomPins.length, 0, 'Center landscape 3D table lane obstructed by DOM pin');
    await assertHandCardBoundsAndHitTargets(landscapePage, '05-gofish-3p-landscape');
    await assertZeroBoxSoupAndBudgets(landscapePage, '05-gofish-3p-landscape', { isMobile: true });
    await capture(landscapePage, '05-gofish-3p-landscape.png');

    // Also verify 13-card Hearts hand on 844x390 DPR-2 meets >= 44x44px hit targets and 0px off-screen!
    await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('hearts', {
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        worldId: 'velvet_club',
        seed: 77,
      }),
    );
    await landscapePage.waitForTimeout(480);
    await assertHandCardBoundsAndHitTargets(landscapePage, '05c-hearts-13card-landscape-844x390');
    await landscapeCtx.close();

    // Rotate fresh Edge process for Desktop Worlds & Decks sweep
    await cleanupBrowser().catch(() => {});
    const desktopLaunched = await launchEdgeBrowser({ skipProbe: true });
    browser = desktopLaunched.browser;
    cleanupBrowser = desktopLaunched.cleanup;

    // =========================================================================
    // PHASE 2: DESKTOP (1280x800) — OAK LOBBY, ALL 6 WORLDS, 4 DECKS & LEAK CHECK
    // =========================================================================
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 1,
    });
    const desktopPage = await desktopCtx.newPage();
    attachErrorMonitors(desktopPage, 'desktop-1280x800');

    await gotoApp(desktopPage, url);
    const desktopLobbyTargets = await desktopPage.evaluate(() =>
      window.__CLASSICS_APP__?.getProjectedTargets() ?? [],
    );
    assert.equal(
      desktopLobbyTargets.filter((t) => t.kind === 'lobby_game').length,
      6,
      'Desktop Oak Table must expose 6 raycastable 3D game stations',
    );
    assert.equal(
      desktopLobbyTargets.filter((t) => t.kind === 'lobby_utility').length,
      4,
      'Desktop Oak Table must expose 4 raycastable 3D utility props',
    );

    await assertZeroBoxSoupAndBudgets(desktopPage, '06-lobby-desktop-oak-table', { isMobile: false });
    await capture(desktopPage, '06-lobby-desktop-oak-table.png');

    // Real 3D Canvas Click on Go Fish station on the Carved Oak Table!
    const gfStation = await findProjectedTarget(desktopPage, 'lobby_game', 'go_fish');
    assert.ok(gfStation, 'Missing 3D Go Fish station on Desktop Oak Table');
    await desktopPage.mouse.click(gfStation.x, gfStation.y);
    await desktopPage.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
      null,
      { timeout: 10000 },
    );
    await desktopPage.waitForTimeout(500);

    // Real 3D Canvas Click on Brass Loupe (D.1: renders diegetically on 3D table & 3D Scorepad — ZERO HTML .parchment-coach-slip box!)
    const loupeTarget = await findProjectedTarget(desktopPage, 'diegetic_control', 'brass_loupe');
    assert.ok(loupeTarget, 'Missing 3D Brass Loupe raycast target');
    await desktopPage.mouse.click(loupeTarget.x, loupeTarget.y);
    await desktopPage.waitForFunction(
      () => Boolean(window.__CLASSICS_APP__?.getVisualState()?.hintCaption),
      null,
      { timeout: 4000 },
    );
    assert.equal(
      await desktopPage.locator('.parchment-coach-slip').count(),
      0,
      'D.1 Violation: HTML .parchment-coach-slip box must not exist!',
    );

    // Real 3D Canvas Click on Brass Hook ×2 Coin
    const coinTarget = await findProjectedTarget(desktopPage, 'diegetic_control', 'hook_coin');
    assert.ok(coinTarget, 'Missing 3D Brass Hook Coin raycast target');
    await desktopPage.mouse.click(coinTarget.x, coinTarget.y);
    const armedAfterClick = await desktopPage.evaluate(
      () => window.__CLASSICS_APP__?.getVisualState()?.coin.armed,
    );
    assert.equal(armedAfterClick, true, '3D Brass Hook Coin click should arm Hook ×2');

    await assertHandCardBoundsAndHitTargets(desktopPage, '07-world-park-bench-gofish');
    await assertZeroBoxSoupAndBudgets(desktopPage, '07-world-park-bench-gofish', { isMobile: false });
    await capture(desktopPage, '07-world-park-bench-gofish.png');

    // E.2: Verify sighted Keyboard Focus highlight & 3D tabletop caption when Tab-focusing an .sr-only control!
    await desktopPage.evaluate(() => {
      const srBtn = document.querySelector('[data-testid="sr-hand-0"]');
      if (srBtn instanceof HTMLButtonElement) srBtn.focus();
    });
    await desktopPage.waitForTimeout(180);
    await capture(desktopPage, '21-keyboard-focus-3d-highlight.png');
    await desktopPage.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    // Sweep remaining 5 Non-Identical Worlds & all 4 Bespoke Collector Decks
    const worldDeckPairs = [
      ['kitchen_morning', 'woodland_heraldry', '08-world-kitchen-morning.png'],
      ['aquarium_slate', 'reef_menagerie', '09-world-aquarium-slate.png'],
      ['conservatory_hearth', 'hoyle_heritage', '10-world-conservatory-hearth.png'],
      ['pullman_express', 'tudor_tournament', '11-world-pullman-express.png'],
      ['velvet_club', 'hoyle_heritage', '12-world-velvet-club.png'],
    ];
    for (const [wId, dId, shotName] of worldDeckPairs) {
      await desktopPage.evaluate(
        ([w, d]) => window.__CLASSICS_APP__?.setWorldAndDeck(w, d),
        [wId, dId],
      );
      await desktopPage.waitForTimeout(340);
      await assertZeroBoxSoupAndBudgets(desktopPage, shotName, { isMobile: false });
      await capture(desktopPage, shotName);
    }

    // 10× Rapid World-Switch Texture / VRAM Leak Check
    const baselineTextures = await desktopPage.evaluate(() => window.__CLASSICS_PERF__.textures);
    const cycleWorlds = [
      'park_bench',
      'kitchen_morning',
      'aquarium_slate',
      'conservatory_hearth',
      'pullman_express',
      'velvet_club',
      'park_bench',
      'aquarium_slate',
      'pullman_express',
      'velvet_club',
    ];
    for (const wId of cycleWorlds) {
      await desktopPage.evaluate((w) => window.__CLASSICS_APP__?.setWorldAndDeck(w, 'hoyle_heritage'), wId);
    }
    await desktopPage.waitForTimeout(200);
    const afterTextures = await desktopPage.evaluate(() => window.__CLASSICS_PERF__.textures);
    assert.ok(
      Math.abs(afterTextures - baselineTextures) <= 2,
      `Texture leak across 10 world switches: baseline=${baselineTextures}, after=${afterTextures}`,
    );
    const decodedAudioBytes = await desktopPage.evaluate(
      () => window.__CLASSICS_APP__?.getDecodedAudioBytes?.() ?? 0,
    );
    assert.ok(
      decodedAudioBytes <= 14 * 1024 * 1024,
      `AudioEngine decoded PCM RAM ${(decodedAudioBytes / (1024 * 1024)).toFixed(2)} MB exceeded <= 14 MB!`,
    );
    console.log(
      `[E2E] 10x World-Switch VRAM & Audio RAM Audit PASS: baseline=${baselineTextures} tex -> after=${afterTextures} tex, audioPcm=${(decodedAudioBytes / (1024 * 1024)).toFixed(2)} MB`,
    );

    // A.1 & A.2: All-8-Partner Switch + Card Flight Geometry Leak Audit (steady-state geometries delta MUST equal 0!)
    const allPartners = ['barnaby', 'vesper', 'mochi', 'pip', 'aldous', 'bramwell', 'rocco', 'clover'];
    // Warm lazy first-render VBOs once (Clover's 3 shared cookbook VBOs + shared waxSeal/speech VBO)
    for (const warmPid of ['clover', 'barnaby']) {
      await desktopPage.evaluate(
        (p) => window.__CLASSICS_APP__?.startGame('go_fish', { playerCount: 2, opponents: [p], worldId: 'park_bench', seed: 11 }),
        warmPid,
      );
      await desktopPage.waitForTimeout(160);
    }
    const warmCard = await findProjectedTarget(desktopPage, 'hand_card');
    if (warmCard) {
      await desktopPage.mouse.click(warmCard.x, warmCard.y);
      await desktopPage.waitForTimeout(60);
      await desktopPage.mouse.click(warmCard.x, warmCard.y);
      await desktopPage.waitForTimeout(420);
    }

    const geoBeforePartners = await desktopPage.evaluate(() => window.__CLASSICS_PERF__.geometries);
    for (const pid of [...allPartners, 'barnaby']) {
      await desktopPage.evaluate(
        (p) => window.__CLASSICS_APP__?.startGame('go_fish', { playerCount: 2, opponents: [p], worldId: 'park_bench', seed: 19 }),
        pid,
      );
      await desktopPage.waitForTimeout(130);
    }
    // Trigger real card ask/flight and wait 500ms at 60 FPS
    const gfCard = await findProjectedTarget(desktopPage, 'hand_card');
    if (gfCard) {
      await desktopPage.mouse.click(gfCard.x, gfCard.y);
      await desktopPage.waitForTimeout(80);
      await desktopPage.mouse.click(gfCard.x, gfCard.y);
      await desktopPage.waitForTimeout(480);
    }
    const geoAfterPartners = await desktopPage.evaluate(() => window.__CLASSICS_PERF__.geometries);
    assert.equal(
      geoAfterPartners - geoBeforePartners,
      0,
      `Geometry leak across 8 partner switches + card flight: before=${geoBeforePartners}, after=${geoAfterPartners}`,
    );
    console.log(`[E2E] 8-Partner + Flight Geometry Leak Audit PASS: geometries=${geoBeforePartners} -> ${geoAfterPartners} (delta === 0)`);

    // E.2: Verify Go Fish Post-Hand EV Coaching + Interactive Replay Scrubber + Escape Inspect-Table Toggle!
    await desktopPage.evaluate(() => window.__CLASSICS_APP__?.openPostHandPreview?.());
    await desktopPage.locator('[data-testid="gofish-coaching-section"]').waitFor({ state: 'visible' });
    const hasScrubber = await desktopPage.locator('[data-testid="replay-scrubber"]').count();
    assert.equal(hasScrubber, 1, 'Expected Go Fish Replay Scrubber in Post-Hand Ledger');
    await capture(desktopPage, '22-post-hand-gofish-replay.png');

    // Press Escape -> MUST toggle to Inspect Table Dock (NOT destroy modal & soft-lock!)
    await desktopPage.keyboard.press('Escape');
    await desktopPage.locator('[data-testid="post-hand-inspect-dock"]').waitFor({ state: 'visible' });
    await desktopPage.keyboard.press('Escape');
    await desktopPage.locator('[data-testid="post-hand-ledger"]').waitFor({ state: 'visible' });
    await desktopPage.locator('[data-testid="post-hand-lobby"]').click();
    await desktopPage.waitForTimeout(160);

    await desktopCtx.close();
    await cleanupBrowser().catch(() => {});

    // =========================================================================
    // PHASE 3: DESKTOP (1280x800) — LIVE PLAY & SCREENSHOTS ACROSS REMAINING 5 GAMES
    // =========================================================================
    const gamesLaunched = await launchEdgeBrowser({ skipProbe: true });
    browser = gamesLaunched.browser;
    cleanupBrowser = gamesLaunched.cleanup;

    const gamesCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 1,
    });
    const gamesPage = await gamesCtx.newPage();
    await gamesPage.addInitScript(() => {
      const origSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => {
        const clamped = typeof ms === 'number' && ms >= 180 ? 45 : ms;
        return origSetTimeout(fn, clamped, ...args);
      };
    });
    attachErrorMonitors(gamesPage, 'desktop-6games');

    await gotoApp(gamesPage, url);

    // --- GAME 2: CLASSIC WAR (Tactical 3-Card Reserve on Velvet Club) ---
    await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('classic_war', {
        variantId: 'tactical',
        opponents: ['barnaby'],
        worldId: 'velvet_club',
        deckId: 'hoyle_heritage',
        seed: 707,
      }),
    );
    await gamesPage.waitForTimeout(250);
    const warCardTarget = await findProjectedTarget(gamesPage, 'hand_card');
    assert.ok(warCardTarget, 'Classic War: missing 3D reserve card raycast target');
    await gamesPage.mouse.click(warCardTarget.x, warCardTarget.y);
    await gamesPage.waitForTimeout(220);
    await assertZeroBoxSoupAndBudgets(gamesPage, '13-game-classic-war', { isMobile: false });
    await capture(gamesPage, '13-game-classic-war.png');

    // Test 3D Eraser Undo in Classic War
    const warEraser = await findProjectedTarget(gamesPage, 'diegetic_control', 'eraser_undo');
    assert.ok(warEraser, 'Missing 3D Eraser Undo target');
    await gamesPage.mouse.click(warEraser.x, warEraser.y);
    await gamesPage.waitForTimeout(150);

    // --- GAME 3: CRAZY EIGHTS (3P Countdown Club + Wild 8 Brass Suit-Compass on Pullman Express) ---
    // Seed 3 gives human an 8 in hand for deterministic 3D Suit-Compass verification
    await gamesPage.evaluate(async () => {
      for (let s = 1; s <= 40; s += 1) {
        await window.__CLASSICS_APP__?.startGame('crazy_eights', {
          variantId: 'countdown_club',
          playerCount: 3,
          opponents: ['rocco', 'vesper'],
          worldId: 'pullman_express',
          deckId: 'tudor_tournament',
          seed: s,
        });
        const vis = window.__CLASSICS_APP__?.getVisualState();
        if (vis?.isHumanTurn && vis.humanHand.some((h) => h.card.rank === 8)) break;
      }
    });
    await gamesPage.waitForTimeout(240);
    const eightKey = await gamesPage.evaluate(
      () => window.__CLASSICS_APP__?.getVisualState()?.humanHand.find((h) => h.card.rank === 8)?.clickKey,
    );
    assert.ok(eightKey, 'Crazy Eights: expected Wild 8 in hand');
    const eightTarget = await findProjectedTarget(gamesPage, 'hand_card', eightKey);
    assert.ok(eightTarget, 'Crazy Eights: Wild 8 3D card target missing');
    await gamesPage.mouse.click(eightTarget.x, eightTarget.y);
    await gamesPage.waitForFunction(
      () => window.__CLASSICS_APP__?.getVisualState()?.phase === 'choosing_wild_suit',
    );
    await gamesPage.waitForTimeout(240);

    await assertZeroBoxSoupAndBudgets(gamesPage, '14-game-crazy-eights-compass', { isMobile: false });
    await capture(gamesPage, '14-game-crazy-eights-compass.png');

    // Click 3D Brass Suit-Compass Diamonds arm directly on <canvas>!
    const diamondArm = await findProjectedTarget(gamesPage, 'wild_suit', 'diamonds');
    assert.ok(diamondArm, 'Crazy Eights: 3D Suit-Compass diamonds arm missing');
    await gamesPage.mouse.click(diamondArm.x, diamondArm.y);

    // Mid-CPU-Turn Folio Interruption & Staged Config Isolation Check:
    // Immediately open Parlor Folio while CPUs are mid-turn, click Classic War in Folio, and click Close (NOT Deal) -> active Crazy Eights match must stay intact!
    await gamesPage.locator('[data-testid="pin-folio"]').click();
    await gamesPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    await gamesPage.locator('[data-testid="folio-game-classic_war"]').click();
    await gamesPage.locator('[data-testid="close-folio-btn"]').click();
    await gamesPage.waitForTimeout(300);
    const postFolioState = await gamesPage.evaluate(() => ({
      gameId: window.__CLASSICS_APP__?.getVisualState()?.gameId,
      suit: window.__CLASSICS_APP__?.getVisualState()?.activeWildSuit,
      appGameAttr: document.getElementById('app')?.getAttribute('data-game'),
    }));
    assert.equal(postFolioState.gameId, 'crazy_eights', 'Closing Folio after browsing Classic War must NOT corrupt active Crazy Eights match!');
    assert.equal(postFolioState.appGameAttr, 'crazy_eights');
    assert.ok(postFolioState.suit, 'Crazy Eights: wild suit should be active after compass selection');

    // --- GAME 4: OLD MAID (3P Tell-Hunter Stakes on Kitchen Morning + Complete Hand to Ledger!) ---
    await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('old_maid', {
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        worldId: 'kitchen_morning',
        deckId: 'woodland_heraldry',
        seed: 31415,
      }),
    );
    await gamesPage.waitForTimeout(260);
    await assertZeroBoxSoupAndBudgets(gamesPage, '15-game-old-maid-paws', { isMobile: false });
    await capture(gamesPage, '15-game-old-maid-paws.png');

    // Pluck a blind card directly from rival's 3D paws on <canvas>!
    const blindSlot = await findProjectedTarget(gamesPage, 'rival_blind_slot');
    assert.ok(blindSlot, 'Old Maid: missing 3D rival blind card slot target');
    await gamesPage.mouse.click(blindSlot.x, blindSlot.y);
    await gamesPage.waitForTimeout(260);

    // Finish Old Maid hand rapidly via sr-only mirror buttons to verify Post-Hand Parchment Ledger!
    for (let step = 0; step < 90; step += 1) {
      const done = await gamesPage.evaluate(() => {
        if (document.querySelector('[data-testid="post-hand-ledger"]')) return true;
        const btn = document.querySelector('[data-blind-rival]');
        if (btn instanceof HTMLButtonElement) btn.click();
        return false;
      });
      if (done) break;
      await gamesPage.waitForTimeout(80);
    }
    await gamesPage.locator('[data-testid="post-hand-ledger"]').waitFor({ state: 'visible', timeout: 10000 });
    await assertZeroBoxSoupAndBudgets(gamesPage, '19-post-hand-parchment-ledger', { isMobile: false });
    await capture(gamesPage, '19-post-hand-parchment-ledger.png');
    await gamesPage.locator('[data-testid="post-hand-lobby"]').click();
    await gamesPage.waitForTimeout(180);

    // --- GAME 5: GIN RUMMY (Oklahoma Gin on Conservatory Hearth with Brass Meld Clasps) ---
    await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('gin_rummy', {
        variantId: 'oklahoma',
        opponents: ['pip'],
        worldId: 'conservatory_hearth',
        deckId: 'hoyle_heritage',
        seed: 2026,
      }),
    );
    await gamesPage.waitForFunction(
      () => window.__CLASSICS_APP__?.getVisualState()?.isHumanTurn === true,
      null,
      { timeout: 8000 },
    );
    await gamesPage.waitForTimeout(220);

    // Draw from 3D Stock pile on <canvas>
    const ginStock = await findProjectedTarget(gamesPage, 'pond');
    assert.ok(ginStock, 'Gin Rummy: missing 3D stock pile target');
    await gamesPage.mouse.click(ginStock.x, ginStock.y);
    await gamesPage.waitForTimeout(240);
    assert.equal(
      await gamesPage.evaluate(() => window.__CLASSICS_APP__?.getVisualState()?.humanHand.length),
      11,
      'Gin Rummy: expected 11 cards in hand after stock draw',
    );
    await assertHandCardBoundsAndHitTargets(gamesPage, '16-game-gin-rummy-melds');
    await assertZeroBoxSoupAndBudgets(gamesPage, '16-game-gin-rummy-melds', { isMobile: false });
    await capture(gamesPage, '16-game-gin-rummy-melds.png');

    // E.2: Verify Gin Rummy Post-Hand Showdown Spread renders cleanly when hand finishes
    for (let step = 0; step < 180; step += 1) {
      const finished = await gamesPage.evaluate(() => {
        if (document.querySelector('[data-testid="gin-showdown-section"]')) return true;
        const coin = document.querySelector('[data-testid="sr-coin"]');
        if (coin instanceof HTMLButtonElement) {
          coin.click();
          return false;
        }
        const pond = document.querySelector('[data-testid="sr-pond"]');
        if (pond instanceof HTMLButtonElement) {
          pond.click();
          return false;
        }
        const handBtns = Array.from(document.querySelectorAll('[data-hand-key]'));
        const last = handBtns[handBtns.length - 1];
        if (last instanceof HTMLButtonElement) last.click();
        return false;
      });
      if (finished) break;
      await gamesPage.waitForTimeout(45);
    }
    await gamesPage.locator('[data-testid="gin-showdown-section"]').waitFor({ state: 'visible', timeout: 8000 });
    await capture(gamesPage, '23-post-hand-gin-showdown.png');
    await gamesPage.locator('[data-testid="post-hand-lobby"]').click();
    await gamesPage.waitForTimeout(160);

    // --- GAME 6: HEARTS (4P Jack of Diamonds on Aquarium Slate with Pass-3 Leather Envelope & Trick Play) ---
    await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('hearts', {
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['aldous', 'bramwell', 'mochi'],
        worldId: 'aquarium_slate',
        deckId: 'reef_menagerie',
        seed: 8888,
      }),
    );
    await gamesPage.waitForTimeout(260);

    // Select 3 cards into the 3D Stitched-Leather Pass-3 Envelope
    await gamesPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[data-hand-key]')).slice(0, 3);
      for (const b of btns) if (b instanceof HTMLButtonElement) b.click();
    });
    await gamesPage.waitForTimeout(240);
    await assertHandCardBoundsAndHitTargets(gamesPage, '17-game-hearts-pass-envelope');
    await assertZeroBoxSoupAndBudgets(gamesPage, '17-game-hearts-pass-envelope', { isMobile: false });
    await capture(gamesPage, '17-game-hearts-pass-envelope.png');

    // Click the 3D Stitched-Leather Pass-3 Envelope on <canvas> to exchange cards & open Trick 1!
    const passEnv = await findProjectedTarget(gamesPage, 'pass_envelope');
    assert.ok(passEnv, 'Hearts: missing 3D Pass-3 Envelope raycast target');
    await gamesPage.mouse.click(passEnv.x, passEnv.y);
    await gamesPage.waitForTimeout(340);

    // If it's human's turn in Trick 1, play a legal card so center trick cards are visible
    await gamesPage.evaluate(() => {
      const vis = window.__CLASSICS_APP__?.getVisualState();
      if (vis?.isHumanTurn) {
        const legal = vis.humanHand.find((h) => h.isPlayable);
        if (legal) {
          const btn = document.querySelector(`[data-hand-key="${legal.clickKey}"]`);
          if (btn instanceof HTMLButtonElement) btn.click();
        }
      }
    });
    await gamesPage.waitForTimeout(280);
    await assertZeroBoxSoupAndBudgets(gamesPage, '18-game-hearts-trick-play', { isMobile: false });
    await capture(gamesPage, '18-game-hearts-trick-play.png');

    // C.1-C.3: Dedicated close-up verification shots so ALL 8 seated partners are clearly inspected across seats!
    // (Barnaby+Vesper in 05/07/13, Rocco+Vesper in 14, Vesper+Clover in 15, Pip in 16, Aldous+Bramwell+Mochi in 17/18 + 2P close-ups below!)
    for (const [partnerId, worldId, shotName] of [
      ['mochi', 'kitchen_morning', '20a-partner-mochi-seated.png'],
      ['aldous', 'aquarium_slate', '20b-partner-aldous-seated.png'],
      ['bramwell', 'velvet_club', '20c-partner-bramwell-seated.png'],
      ['clover', 'kitchen_morning', '20d-partner-clover-seated.png'],
    ]) {
      await gamesPage.evaluate(
        ([p, w]) =>
          window.__CLASSICS_APP__?.startGame('go_fish', {
            playerCount: 2,
            opponents: [p],
            worldId: w,
            deckId: 'woodland_heraldry',
            seed: 19,
          }),
        [partnerId, worldId],
      );
      await gamesPage.waitForTimeout(320);
      await assertZeroBoxSoupAndBudgets(gamesPage, shotName, { isMobile: false });
      await capture(gamesPage, shotName);
    }

    // PHASE 4: TRUE COLD-OFFLINE SERVICE WORKER HERO FIRST-MATCH VERIFICATION (0 failed requests!)
    const offlineCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 1,
    });
    const offlinePage = await offlineCtx.newPage();
    const offlineFailedUrls = [];
    attachErrorMonitors(offlinePage, 'cold-offline-hero');
    await gotoApp(offlinePage, url);
    await offlinePage.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await offlinePage.waitForTimeout(350);

    offlinePage.on('requestfailed', (req) => {
      offlineFailedUrls.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
    });
    await offlineCtx.setOffline(true);
    await gotoApp(offlinePage, url);
    const offlineGf = await findProjectedTarget(offlinePage, 'lobby_game', 'go_fish');
    assert.ok(offlineGf, 'Cold-offline Lobby: missing 3D Go Fish station');
    await offlinePage.mouse.click(offlineGf.x, offlineGf.y);
    await offlinePage.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
      null,
      { timeout: 10000 },
    );
    await offlinePage.waitForTimeout(300);
    await offlinePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        seed: 21,
      }),
    );
    await offlinePage.waitForTimeout(260);
    const offlineCard = await findProjectedTarget(offlinePage, 'hand_card');
    assert.ok(offlineCard, 'Cold-offline Go Fish: missing 3D hand card');
    await offlinePage.mouse.click(offlineCard.x, offlineCard.y);
    await offlinePage.waitForTimeout(260);
    assert.deepEqual(
      offlineFailedUrls,
      [],
      `Cold-offline Service Worker Hero First-Match had failed requests:\n${offlineFailedUrls.join('\n')}`,
    );
    console.log('[E2E] Cold-Offline Service Worker Hero First-Match PASS: 0 failed network requests!');
    await offlineCtx.close();

    await gamesCtx.close();

    assert.deepEqual(errors, [], `Browser console/page/HTTP errors occurred:\n${errors.join('\n')}`);
    console.log(
      'E2E PASS: All 3 viewports, all 6 games, all 6 non-identical worlds, all 4 collector decks, 8-partner breakout gallery, real 3D raycast clicks, Zero-Box-Soup audit, and GPU/VRAM budgets verified with 0 errors!',
    );
  } finally {
    await cleanupBrowser().catch(() => {});
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

runE2E().catch((err) => {
  console.error('E2E FAIL:', err);
  process.exit(1);
});
