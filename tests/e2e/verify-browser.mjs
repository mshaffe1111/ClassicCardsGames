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
const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(ROOT_DIR, 'artifacts', 'screenshots');
const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const EDGE_PATH = EDGE_CANDIDATES.find((p) => fs.existsSync(p)) || EDGE_CANDIDATES[0];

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
  const artifactsBase = path.join(ROOT_DIR, 'artifacts');
  fs.mkdirSync(artifactsBase, { recursive: true });
  const profileDir = fs.mkdtempSync(path.join(artifactsBase, '.e2e-edge-'));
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
    if (browser) {
      await Promise.race([
        browser.close().catch(() => {}),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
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
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Edge DevTools WebSocket')), 14000);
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
        console.error(
          `[E2E] Edge process (${label}) exited unexpectedly: code=${code}, signal=${signal}, stderr=${recentStderr.slice(-400)}`,
        );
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
  const d3dArgs = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];
  const swArgs = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];

  // Prefer sandbox-safe workspace-profile CDP launch first so temp-dir limits never flake
  const d3dCdp = await launchEdgeViaCdp(d3dArgs, 'angle-d3d11/headless=new', { skipProbe });
  if (d3dCdp) return d3dCdp;

  const hwCdp = await launchEdgeViaCdp(hwArgs, 'hardware/headless=new', { skipProbe });
  if (hwCdp) return hwCdp;

  const swCdp = await launchEdgeViaCdp(swArgs, 'swiftshader-fallback', { skipProbe });
  if (swCdp) return swCdp;

  const directCandidates = [
    { label: 'direct hardware/ANGLE-D3D11', headless: true, args: d3dArgs },
    { label: 'direct hardware/headless=new', headless: true, args: hwArgs },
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

  throw new Error('Failed to launch Microsoft Edge with working WebGL');
}

async function gotoApp(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  try {
    await page.locator('#stage-root canvas').first().waitFor({ state: 'visible', timeout: 18000 });
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#stage-root canvas').first().waitFor({ state: 'visible', timeout: 22000 });
  }
  await page.waitForFunction(() => Boolean(window.__CLASSICS_APP__ && window.__CLASSICS_PERF__), null, {
    timeout: 22000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(240);
}

async function assertV2DesignAndBudgets(page, label, { isMobile }) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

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
      if (!(el instanceof Element)) return false;
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) return false;
      let cur = el;
      while (cur && cur !== document.body) {
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) {
          return false;
        }
        cur = cur.parentElement;
      }
      const r = el.getBoundingClientRect();
      return r.width > 1.5 && r.height > 1.5;
    };

    const modalOpen = Boolean(document.querySelector('#modal-root.is-open'));
    const modalInspecting = Boolean(document.querySelector('#modal-root.is-open.is-inspecting'));
    const appMode = document.getElementById('app')?.getAttribute('data-mode') || 'lobby';

    const pillViolations = [];
    const darkHudViolations = [];
    const clippedViolations = [];
    const ellipsisViolations = [];
    const smallTextViolations = [];
    const bladeTextViolations = [];
    const buttonSizeViolations = [];
    const buttonBoundsViolations = [];

    const activeRoots = modalOpen && !modalInspecting
      ? Array.from(document.querySelectorAll('#modal-root *'))
      : Array.from(document.querySelectorAll('#ui-root *, #modal-root.is-open *'));
    const visibleEls = activeRoots.filter(isVisible);

    for (const el of visibleEls) {
      const st = getComputedStyle(el);
      const ident =
        el.getAttribute('data-testid') ||
        (typeof el.className === 'string' && el.className.trim()) ||
        el.tagName;

      // 1. Strict Zero-Pill Audit: ban border-radius >= 48px
      const radii = [
        parseFloat(st.borderTopLeftRadius) || 0,
        parseFloat(st.borderTopRightRadius) || 0,
        parseFloat(st.borderBottomLeftRadius) || 0,
        parseFloat(st.borderBottomRightRadius) || 0,
      ];
      if (radii.some((rad) => rad >= 48)) {
        pillViolations.push({ tag: ident, borderRadius: st.borderRadius });
      }

      // 2. Strict Zero-Ellipsis Audit
      if (st.textOverflow === 'ellipsis') {
        ellipsisViolations.push(ident);
      }

      // 3. Ban dark translucent SaaS HUD bars outside modal backdrop
      if (!modalOpen && st.backgroundColor.startsWith('rgba(')) {
        const m = st.backgroundColor.match(/rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/);
        if (m) {
          const [r, g, b, a] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
          if (a > 0.15 && r < 40 && g < 45 && b < 60) {
            darkHudViolations.push({ tag: ident, bg: st.backgroundColor });
          }
        }
      }

      // 4. Strict >= 14px Font Floor everywhere (and >= 16px on Start Screen game blades!)
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0,
      );
      if (hasDirectText && !(el instanceof SVGElement)) {
        const fontPx = parseFloat(st.fontSize) || 0;
        if (fontPx < 13.95) {
          smallTextViolations.push({
            tag: ident,
            fontPx,
            text: (el.textContent || '').trim().slice(0, 40),
          });
        }
        if (el.closest('.bookcloth-blade')) {
          if (fontPx < 15.95) {
            bladeTextViolations.push({
              tag: ident,
              fontPx,
              text: (el.textContent || '').trim().slice(0, 40),
            });
          }
        }
      }
    }

    // 5. Interactive button size (>= 44x44px) & safe horizontal/vertical viewport bounds ([4px, vw - 4px])
    const interactiveSelector = 'button, [role="button"], label.brass-plaque-btn';
    const interactiveEls = visibleEls.filter((el) => el.matches(interactiveSelector));
    for (const btn of interactiveEls) {
      const r = btn.getBoundingClientRect();
      const ident =
        btn.getAttribute('data-testid') ||
        (typeof btn.className === 'string' && btn.className.trim()) ||
        btn.tagName;
      if (r.width < 43.5 || r.height < 43.5) {
        buttonSizeViolations.push({
          tag: ident,
          width: Number(r.width.toFixed(1)),
          height: Number(r.height.toFixed(1)),
        });
      }
      const inScrollBody = Boolean(
        btn.closest('.parlor-folio__body, .parlor-popover__scroll, .spatial-filmstrip, .spatial-hairline-sheet'),
      );
      if (r.left < 3.5 || r.right > vw - 3.5) {
        if (!btn.closest('.spatial-filmstrip')) {
          buttonBoundsViolations.push({
            tag: ident,
            left: Number(r.left.toFixed(1)),
            right: Number(r.right.toFixed(1)),
            vw,
          });
        }
      }
      if (!inScrollBody && (r.top < 3.5 || r.bottom > vh - 3.5)) {
        buttonBoundsViolations.push({
          tag: ident,
          top: Number(r.top.toFixed(1)),
          bottom: Number(r.bottom.toFixed(1)),
          vh,
        });
      }
    }

    // 6. Top-level container viewport fit
    const topUiChildren = Array.from(document.querySelectorAll('#ui-root > *')).filter(isVisible);
    for (const el of topUiChildren) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) {
        clippedViolations.push({ tag: el.className, rect: r, vw, vh });
      }
    }

    if (modalOpen && !modalInspecting) {
      const folio = document.querySelector('.spatial-tray, .parlor-folio');
      if (folio instanceof HTMLElement) {
        const r = folio.getBoundingClientRect();
        if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) {
          clippedViolations.push({ tag: 'spatial-tray', rect: r, vw, vh });
        }
      }
    }

    // 7. StartScreenHub structural check when in lobby mode
    let startScreenAudit = null;
    if (appMode === 'lobby' && !modalOpen) {
      const blades = Array.from(document.querySelectorAll('.bookcloth-blade')).filter(isVisible);
      const artBlocks = Array.from(document.querySelectorAll('.collector-card-art'));
      const uniqueArt = new Set(
        artBlocks.map((el) =>
          Array.from(el.querySelectorAll('.collector-card-art__slice'))
            .map((s) => s.getAttribute('data-atlas-card'))
            .join('+'),
        ),
      ).size;
      const svgCliptArtCount = document.querySelectorAll('svg.bookcloth-blade__emblem').length;
      const clubMark = document.querySelector('[data-testid="start-club-mark"]');
      const brandPresent = Boolean(clubMark && (clubMark.textContent || '').includes('THE CLASSICS'));
      const updateTriggerVisible = isVisible(
        document.querySelector('[data-testid="start-check-updates-btn"]'),
      );
      startScreenAudit = {
        bladeCount: blades.length,
        artCount: artBlocks.length,
        uniqueArt,
        svgCliptArtCount,
        brandPresent,
        updateTriggerVisible,
      };
    }

    // 8. Rival Puppet Carousel Breakout check if rendered
    const partnerWells = Array.from(document.querySelectorAll('.rival-carousel-item__bust-well'));
    const partnerBreakoutErrors = [];
    for (const well of partnerWells) {
      if (getComputedStyle(well).overflow !== 'visible') {
        partnerBreakoutErrors.push(`bust-well overflow=${getComputedStyle(well).overflow}`);
      }
      const img = well.querySelector('img');
      if (!(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth <= 0) {
        partnerBreakoutErrors.push(`partner bust failed to decode: ${img?.getAttribute('src')}`);
      }
    }

    // 9. Table seat medallion single-line layout, zero overlap & ZERO-OCCLUSION speech balloon audit when on active table
    const seatCameoErrors = [];
    const speechOcclusionViolations = [];
    const seatMedallionViolations = [];
    if (appMode === 'table' && !modalOpen) {
      for (const img of Array.from(document.querySelectorAll('.seat-medallion__cameo-img'))) {
        if (!(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth <= 0) {
          seatCameoErrors.push(`seat cameo failed to decode: ${img?.getAttribute('src')}`);
        }
      }

      const visibleMedallions = Array.from(document.querySelectorAll('.seat-medallion')).filter((el) => {
        const anc = el.closest('.seat-medallion-anchor');
        if (anc?.classList.contains('is-offscreen')) return false;
        return isVisible(el);
      });
      const pinRects = ['pin-home', 'pin-folio', 'camera-view-btn']
        .map((tid) => {
          const pel = document.querySelector(`[data-testid="${tid}"]`);
          return pel && isVisible(pel) ? { id: tid, rect: pel.getBoundingClientRect() } : null;
        })
        .filter(Boolean);
      const visibleEdgeCues = Array.from(document.querySelectorAll('.seat-edge-cue'))
        .filter((el) => !el.classList.contains('is-hidden') && !el.classList.contains('is-yielded') && isVisible(el))
        .map((el) => ({ id: el.getAttribute('data-testid') || 'seat-cue', rect: el.getBoundingClientRect() }));

      for (let mi = 0; mi < visibleMedallions.length; mi += 1) {
        const med = visibleMedallions[mi];
        const mr = med.getBoundingClientRect();
        const tid = med.getAttribute('data-testid') || `medallion-${mi}`;
        const meta = med.querySelector('.seat-medallion__meta');
        const nameEl = med.querySelector('.seat-medallion__name');
        const statsEl = med.querySelector('.seat-medallion__stats');
        if (meta && nameEl && statsEl) {
          const lh = parseFloat(getComputedStyle(nameEl).lineHeight) || 18;
          if (meta.scrollHeight / lh > 1.38) {
            seatMedallionViolations.push({
              id: tid,
              reason: `multi-line medallion meta (${meta.scrollHeight.toFixed(1)}px / ${lh.toFixed(1)}px)`,
            });
          }
          const nr = nameEl.getBoundingClientRect();
          const sr = statsEl.getBoundingClientRect();
          if (sr.top >= nr.bottom - 1) {
            seatMedallionViolations.push({
              id: tid,
              reason: `stats wrapped below name (nameBot=${nr.bottom.toFixed(1)}, statsTop=${sr.top.toFixed(1)})`,
            });
          }
        }
        if (mr.left < 2 || mr.right > vw - 2 || mr.top < 2 || mr.bottom > vh - 2) {
          seatMedallionViolations.push({ id: tid, reason: `clipped rect ${JSON.stringify(mr)}` });
        }
        for (let mj = mi + 1; mj < visibleMedallions.length; mj += 1) {
          const om = visibleMedallions[mj];
          const omr = om.getBoundingClientRect();
          const ox = Math.max(0, Math.min(mr.right, omr.right) - Math.max(mr.left, omr.left));
          const oy = Math.max(0, Math.min(mr.bottom, omr.bottom) - Math.max(mr.top, omr.top));
          if (ox * oy > 2) {
            seatMedallionViolations.push({
              id: tid,
              reason: `overlapped ${om.getAttribute('data-testid')} by ${Math.round(ox * oy)}px2`,
            });
          }
        }
        for (const pin of pinRects) {
          const ox = Math.max(0, Math.min(mr.right, pin.rect.right) - Math.max(mr.left, pin.rect.left));
          const oy = Math.max(0, Math.min(mr.bottom, pin.rect.bottom) - Math.max(mr.top, pin.rect.top));
          if (ox * oy > 2) {
            seatMedallionViolations.push({
              id: tid,
              reason: `overlapped ${pin.id} by ${Math.round(ox * oy)}px2`,
            });
          }
        }
        for (const cue of visibleEdgeCues) {
          const ox = Math.max(0, Math.min(mr.right, cue.rect.right) - Math.max(mr.left, cue.rect.left));
          const oy = Math.max(0, Math.min(mr.bottom, cue.rect.bottom) - Math.max(mr.top, cue.rect.top));
          if (ox * oy > 2) {
            seatMedallionViolations.push({
              id: tid,
              reason: `overlapped ${cue.id} by ${Math.round(ox * oy)}px2`,
            });
          }
        }
      }

      const speechBubbles = Array.from(
        document.querySelectorAll('[data-testid^="seat-speech-"]'),
      ).filter(isVisible);
      for (const sb of speechBubbles) {
        const sr = sb.getBoundingClientRect();
        const sbId = sb.getAttribute('data-testid') || 'seat-speech';
        for (const btn of interactiveEls) {
          const br = btn.getBoundingClientRect();
          const ox = Math.max(0, Math.min(sr.right, br.right) - Math.max(sr.left, br.left));
          const oy = Math.max(0, Math.min(sr.bottom, br.bottom) - Math.max(sr.top, br.top));
          if (ox * oy > 2) {
            speechOcclusionViolations.push({
              speech: sbId,
              blocker: btn.getAttribute('data-testid') || btn.className,
              overlapArea: Math.round(ox * oy),
            });
          }
        }
        for (const otherSb of speechBubbles) {
          if (otherSb === sb) continue;
          const or = otherSb.getBoundingClientRect();
          const ox = Math.max(0, Math.min(sr.right, or.right) - Math.max(sr.left, or.left));
          const oy = Math.max(0, Math.min(sr.bottom, or.bottom) - Math.max(sr.top, or.top));
          if (ox * oy > 2) {
            speechOcclusionViolations.push({
              speech: sbId,
              blocker: otherSb.getAttribute('data-testid') || 'seat-speech',
              overlapArea: Math.round(ox * oy),
            });
          }
        }
      }
    }

    const bodyText = document.body.innerText || '';
    const jargonMatches = bodyText.match(/\bGate\s*[34]\b/gi) ?? [];
    const jazzMatches = bodyText.match(/\bjazz\b/gi) ?? [];

    return {
      glOk,
      appMode,
      modalOpen,
      pillViolations,
      darkHudViolations,
      clippedViolations,
      ellipsisViolations,
      smallTextViolations,
      bladeTextViolations,
      buttonSizeViolations,
      buttonBoundsViolations,
      startScreenAudit,
      partnerBreakoutErrors,
      seatCameoErrors,
      seatMedallionViolations,
      speechOcclusionViolations,
      jargonMatches,
      jazzMatches,
      perf: window.__CLASSICS_PERF__,
      mobileViewport,
    };
  }, isMobile);

  assert.ok(audit.glOk, `${label}: WebGL2 context missing or lost`);
  assert.deepEqual(audit.pillViolations, [], `${label}: Pill-button violation detected!`);
  assert.deepEqual(audit.darkHudViolations, [], `${label}: Dark translucent SaaS HUD bar violation!`);
  assert.deepEqual(audit.clippedViolations, [], `${label}: Viewport container clipping detected!`);
  assert.deepEqual(audit.ellipsisViolations, [], `${label}: Ellipsis truncation detected!`);
  assert.deepEqual(audit.smallTextViolations, [], `${label}: Visible DOM text < 14px detected!`);
  assert.deepEqual(audit.bladeTextViolations, [], `${label}: Start Screen game blade text < 16px detected!`);
  assert.deepEqual(audit.buttonSizeViolations, [], `${label}: Interactive button < 44x44px detected!`);
  assert.deepEqual(audit.buttonBoundsViolations, [], `${label}: Interactive button outside [4px, vw - 4px] detected!`);
  assert.deepEqual(audit.partnerBreakoutErrors, [], `${label}: Partner breakout frame error!`);
  assert.deepEqual(audit.seatCameoErrors, [], `${label}: Rival seat cameo image decode error!`);
  assert.deepEqual(audit.seatMedallionViolations, [], `${label}: Seat medallion single-line or overlap violation!`);
  assert.deepEqual(audit.speechOcclusionViolations, [], `${label}: Opponent speech bubble blocked by UI element!`);
  assert.deepEqual(audit.jargonMatches, [], `${label}: Dev jargon leaked into UI!`);
  assert.deepEqual(audit.jazzMatches, [], `${label}: Banned "jazz" string detected in UI!`);

  if (audit.startScreenAudit) {
    assert.equal(audit.startScreenAudit.bladeCount, 6, `${label}: expected 6 visible StartScreenHub game cards`);
    assert.equal(audit.startScreenAudit.artCount, 6, `${label}: expected 6 real atlas card-art compositions`);
    assert.equal(audit.startScreenAudit.uniqueArt, 6, `${label}: expected 6 unique atlas card-art compositions`);
    assert.equal(audit.startScreenAudit.svgCliptArtCount, 0, `${label}: flat inline SVG clipart banned on Start Screen cards`);
    assert.equal(audit.startScreenAudit.brandPresent, true, `${label}: StartScreenHub THE CLASSICS wordmark missing`);
    assert.equal(
      audit.startScreenAudit.updateTriggerVisible,
      false,
      `${label}: Check for Updates must stay cleanly inside Settings & Audio tray, not cluttering hero Start Screen`,
    );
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
    'art/worlds_v2/park_bench/overlook_full.webp',
    'art/worlds_v2/park_bench/park_living_atlas.webp',
    'art/decks_v3/vegas_jumbo_1974/atlas_52.webp',
    'art/characters/sloppy_pig/expr_core_2x2.webp',
    'art/characters/sloppy_pig/west_3q.webp',
    'art/characters/sloppy_pig/west_3q_blink_eyes.webp',
    'art/characters/sly_cat/expr_core_2x2.webp',
    'art/characters/sly_cat/west_3q.webp',
    'art/characters/sly_cat/west_3q_blink_eyes.webp',
    'audio/ambience/park_bench.mp3',
    'audio/music/track_01.mp3',
  ];
  for (const req of requiredHeroAssets) {
    assert.ok(seen.has(req), `Missing required Hero first-match offline asset in dist/sw.js: ${req}`);
  }

  assert.ok(
    totalBytes <= 7_500_000,
    `SW precache budget exceeded: ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (${totalBytes} bytes > 7,500,000)`,
  );

  const distAssetsDir = path.join(DIST_DIR, 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const fontFiles = fs.readdirSync(distAssetsDir).filter((f) => /\.(woff|woff2)$/i.test(f));
    assert.deepEqual(fontFiles, [], `Unused webfont binaries found in dist/assets: ${fontFiles.join(', ')}`);
  }

  console.log(
    `[E2E] SW Precache Audit PASS — ${urlMatches.length} unique entries, 0 duplicates, ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB (${(totalBytes / 1_000_000).toFixed(2)} MB <= 7.50 MB)`,
  );
}

async function assertHumanHudZeroCardOverlap(page, label) {
  const res = await page.evaluate(() => {
    const pill = document.querySelector('[data-testid="human-ledger-pill"]');
    if (!(pill instanceof HTMLElement)) {
      return { found: false, overlaps: [] };
    }
    const pr = pill.getBoundingClientRect();
    const handBounds = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
    const stackBounds = window.__CLASSICS_APP__?.getTableStackScreenBounds?.() ?? [];
    const overlaps = [];

    const checkBox = (id, minX, minY, maxX, maxY) => {
      const ix = Math.max(0, Math.min(pr.right, maxX) - Math.max(pr.left, minX));
      const iy = Math.max(0, Math.min(pr.bottom, maxY) - Math.max(pr.top, minY));
      if (ix > 0.5 && iy > 0.5) {
        overlaps.push({
          id,
          overlapW: Number(ix.toFixed(1)),
          overlapH: Number(iy.toFixed(1)),
          pillRect: {
            left: Number(pr.left.toFixed(1)),
            top: Number(pr.top.toFixed(1)),
            right: Number(pr.right.toFixed(1)),
            bottom: Number(pr.bottom.toFixed(1)),
          },
          cardRect: {
            minX: Number(minX.toFixed(1)),
            minY: Number(minY.toFixed(1)),
            maxX: Number(maxX.toFixed(1)),
            maxY: Number(maxY.toFixed(1)),
          },
        });
      }
    };

    for (const b of handBounds) {
      checkBox(`hand:${b.cardId}`, b.minX, b.minY, b.maxX, b.maxY);
    }
    for (const s of stackBounds) {
      checkBox(`stack:${s.stackId}`, s.minX, s.minY, s.maxX, s.maxY);
    }
    return {
      found: true,
      text: (pill.textContent || '').trim(),
      width: Number(pr.width.toFixed(1)),
      height: Number(pr.height.toFixed(1)),
      overlaps,
    };
  });

  assert.equal(res.found, true, `${label}: missing [data-testid="human-ledger-pill"] on tabletop HUD`);
  assert.ok(
    res.text && res.text.includes('You •'),
    `${label}: Human Player Ledger Pill missing "You •" score readout (got "${res.text}")`,
  );
  assert.deepEqual(
    res.overlaps,
    [],
    `${label}: Human Player Score HUD pill overlapped 3D card face(s): ${JSON.stringify(res.overlaps)}`,
  );
  console.log(`[E2E] [${label}] Human Player Score HUD PASS — "${res.text}" (0px 3D card overlap)`);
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
  return res.bounds;
}

async function assertCoachPopoverZeroHandOverlap(page, label, { isMobile }) {
  await page.locator('[data-testid="console-hint"]').click();
  const hintPopover = page.locator('[data-testid="coach-hint-popover"]');
  await hintPopover.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(160);

  await assertV2DesignAndBudgets(page, `${label}-hint-popover`, { isMobile });
  const overlapMetrics = await page.evaluate(() => {
    const pop = document.querySelector('[data-testid="coach-hint-popover"]');
    const pr = pop?.getBoundingClientRect();
    const bounds = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
    const minHandY = bounds.length > 0 ? Math.min(...bounds.map((b) => b.minY)) : 9999;
    return {
      popoverBottom: pr ? pr.bottom : 0,
      popoverTop: pr ? pr.top : 0,
      minHandY,
      cardCount: bounds.length,
    };
  });
  assert.ok(overlapMetrics.cardCount > 0, `${label}: expected foreground hand cards during Hint popover check`);
  assert.ok(
    overlapMetrics.popoverBottom <= overlapMetrics.minHandY,
    `${label}: Coach Hint popover bottom (${overlapMetrics.popoverBottom.toFixed(1)}px) overlapped foreground hand top (${overlapMetrics.minHandY.toFixed(1)}px)!`,
  );
  console.log(
    `[E2E] [${label}] Coach Hint Popover PASS — 0px overlap (popoverBottom=${overlapMetrics.popoverBottom.toFixed(1)}px <= handTop=${overlapMetrics.minHandY.toFixed(1)}px)`,
  );

  // Also check Sets / Pairs popover unobstructed hand view AND real scrollable body height!
  await page.locator('[data-testid="console-pairs-tracker"]').click();
  const pairsPopover = page.locator('[data-testid="table-pairs-popover"]');
  await pairsPopover.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(140);
  const pairsMetrics = await page.evaluate(() => {
    const pop = document.querySelector('[data-testid="table-pairs-popover"]');
    const scrollEl = pop?.querySelector('.parlor-popover__scroll');
    const pr = pop?.getBoundingClientRect();
    const sr = scrollEl?.getBoundingClientRect();
    const bounds = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
    const minHandY = bounds.length > 0 ? Math.min(...bounds.map((b) => b.minY)) : 9999;
    const camBtn = document.querySelector('[data-testid="camera-view-btn"]');
    const cr = camBtn?.getBoundingClientRect();
    let camHandOverlapPx2 = 0;
    if (cr) {
      for (const b of bounds) {
        const ox = Math.max(0, Math.min(cr.right, b.maxX) - Math.max(cr.left, b.minX));
        const oy = Math.max(0, Math.min(cr.bottom, b.maxY) - Math.max(cr.top, b.minY));
        camHandOverlapPx2 += ox * oy;
      }
    }
    let canScroll = false;
    let scrolledPx = 0;
    if (scrollEl instanceof HTMLElement && scrollEl.scrollHeight > scrollEl.clientHeight + 8) {
      canScroll = true;
      scrollEl.scrollTop = 90;
      scrolledPx = scrollEl.scrollTop;
      scrollEl.scrollTop = 0;
    }
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      popoverBottom: pr ? pr.bottom : 0,
      scrollHeightPx: sr ? sr.height : 0,
      minHandY,
      canScroll,
      scrolledPx,
      camHandOverlapPx2,
    };
  });
  assert.ok(
    pairsMetrics.popoverBottom <= pairsMetrics.minHandY,
    `${label}: Sets/Pairs popover bottom (${pairsMetrics.popoverBottom.toFixed(1)}px) overlapped foreground hand top (${pairsMetrics.minHandY.toFixed(1)}px)!`,
  );
  const minExpectedScrollH = pairsMetrics.vh < 500 ? 74 : 150;
  assert.ok(
    pairsMetrics.scrollHeightPx >= minExpectedScrollH,
    `${label}: Sets/Pairs popover scroll body collapsed to ${pairsMetrics.scrollHeightPx.toFixed(1)}px (expected >= ${minExpectedScrollH}px)!`,
  );
  if (pairsMetrics.canScroll) {
    assert.ok(
      pairsMetrics.scrolledPx > 0,
      `${label}: Sets/Pairs popover had overflow content but failed to scroll!`,
    );
  }
  assert.equal(
    Math.round(pairsMetrics.camHandOverlapPx2),
    0,
    `${label}: camera-view-btn overlapped foreground hand cards by ${pairsMetrics.camHandOverlapPx2.toFixed(1)}px²!`,
  );

  // Also check Log popover unobstructed hand view
  await page.locator('[data-testid="console-log"]').click();
  const logPopover = page.locator('[data-testid="table-log-popover"]');
  await logPopover.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(120);
  const logMetrics = await page.evaluate(() => {
    const pop = document.querySelector('[data-testid="table-log-popover"]');
    const pr = pop?.getBoundingClientRect();
    const bounds = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
    const minHandY = bounds.length > 0 ? Math.min(...bounds.map((b) => b.minY)) : 9999;
    return {
      popoverBottom: pr ? pr.bottom : 0,
      minHandY,
    };
  });
  assert.ok(
    logMetrics.popoverBottom <= logMetrics.minHandY,
    `${label}: Table Log popover bottom (${logMetrics.popoverBottom.toFixed(1)}px) overlapped foreground hand top (${logMetrics.minHandY.toFixed(1)}px)!`,
  );

  await page.locator('[data-close-popover]').click();
  await logPopover.waitFor({ state: 'hidden', timeout: 3000 });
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
    // PHASE 1: MOBILE PORTRAIT (390x844 @ DPR-2) & MOBILE LANDSCAPE (844x390 @ DPR-2)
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

    // Verify Phase 2 Living Lobby seats the North rival cleanly while hiding unoccupied side chairs!
    const portraitLobbyChairs = await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.deepEqual(
      portraitLobbyChairs,
      {
        seatBackCenter: true,
        seatBackLeft: false,
        seatBackRight: false,
        passEnvelopeVisible: false,
      },
      '390x844 Portrait Living Lobby must seat North rival cleanly and hide unoccupied side chairs!',
    );

    await assertV2DesignAndBudgets(portraitPage, '01-start-screen-portrait-390x844', { isMobile: true });
    await capture(portraitPage, '01-start-screen-portrait-390x844.png');

    // Open Rivals Frameless Puppet Bust Carousel (10 sculpted animals, ZERO portrait boxes!)
    await portraitPage.locator('[data-testid="lobby-util-partners"]').click();
    await portraitPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    assert.equal(await portraitPage.locator('.rival-carousel-item').count(), 10, 'Expected all 10 frameless rival busts');
    await portraitPage.locator('[data-testid="partner-card-vesper"]').click();
    await assertV2DesignAndBudgets(portraitPage, '02-partners-gallery-portrait', { isMobile: true });
    await capture(portraitPage, '02-partners-gallery-portrait.png');
    await portraitPage.locator('[data-testid="close-folio-btn"]').click();

    // Open single-purpose Decks spatial tray -> test custom photo upload, full page reload persistence, & clear!
    await portraitPage.locator('[data-testid="lobby-util-decks"]').click();
    await portraitPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    const pngBuffer = createSyntheticPng(32, 32);
    await portraitPage.locator('[data-upload-card-back]').setInputFiles({
      name: 'heirloom-back.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await portraitPage.waitForTimeout(220);
    await gotoApp(portraitPage, url);
    await portraitPage.evaluate(() => window.__CLASSICS_APP__?.openFolio('decks'));
    await portraitPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    await portraitPage.locator('[data-clear-card-back]').click();
    await portraitPage.waitForTimeout(120);
    await portraitPage.locator('[data-testid="close-folio-btn"]').click();

    // Open Daily & Trophies frameless single-sheet tray
    await portraitPage.locator('[data-testid="lobby-util-rules_daily"]').click();
    await portraitPage.locator('[data-testid="start-daily-btn"]').waitFor({ state: 'visible' });
    await assertV2DesignAndBudgets(portraitPage, '03-daily-rules-portrait', { isMobile: true });
    await capture(portraitPage, '03-daily-rules-portrait.png');
    await portraitPage.locator('[data-testid="close-folio-btn"]').click();

    // Open Settings & Audio 6-row hairline tray -> Check for Updates (must report UP TO DATE without reload!)
    await portraitPage.locator('[data-testid="lobby-util-audio"]').click();
    await portraitPage.locator('[data-testid="toggle-own-music"]').click();
    await portraitPage.locator('[data-testid="toggle-own-music"]').click();
    await portraitPage.locator('[data-testid="check-updates-btn"]').click();
    await portraitPage.waitForFunction(() => {
      const txt = document.querySelector('[data-testid="update-status-badge"]')?.textContent || '';
      return txt.includes('UP TO DATE');
    });
    await portraitPage.locator('[data-testid="close-folio-btn"]').click();

    // Open compact 3-row Pre-Game Launch Tray from StartScreenHub card (ZERO 10-rival/6-venue HTML form!), then Deal Hearts!
    await portraitPage.locator('[data-testid="lobby-game-hearts"]').click();
    await portraitPage.locator('[data-testid="pregame-setup-modal"]').waitFor({ state: 'visible', timeout: 5000 });
    await portraitPage.waitForTimeout(180);
    const launchRowCount = await portraitPage.locator('[data-launch-row]').count();
    assert.equal(launchRowCount, 3, 'Compact Pre-game launch tray must show exactly 3 clean hairline rows!');
    assert.equal(
      await portraitPage.locator('[data-testid^="pregame-partner-"]').count(),
      0,
      'Compact Pre-game launch tray must not repeat all 10 rival portrait boxes!',
    );
    await assertV2DesignAndBudgets(portraitPage, '03b-pregame-setup-portrait-390x844', { isMobile: true });
    await capture(portraitPage, '03b-pregame-setup-portrait-390x844.png');
    await portraitPage.locator('[data-testid="pregame-deal-btn"]').click();
    await portraitPage.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
      null,
      { timeout: 10000 },
    );
    await portraitPage.waitForTimeout(420);
    const heartsVis = await portraitPage.evaluate(() => window.__CLASSICS_APP__?.getVisualState());
    assert.equal(heartsVis?.gameId, 'hearts');
    assert.equal(heartsVis?.humanHand.length, 13);
    assert.ok(
      heartsVis?.rivals.every((r) => !r.speechSlip),
      'Hearts 4P Portrait: expected 0 rival speech bubbles during human Pass-3 phase!',
    );

    // Verify 4P chair visibility on park_bench (all 3 compass chairs visible under seated bodies; 3D passEnvelope hidden!)
    const hearts4pScene = await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.deepEqual(
      hearts4pScene,
      {
        seatBackCenter: true,
        seatBackLeft: true,
        seatBackRight: true,
        passEnvelopeVisible: false,
      },
      'Hearts 4P on park_bench must show all 3 compass chairs under seated characters and keep redundant 3D passEnvelope hidden!',
    );

    await assertHandCardBoundsAndHitTargets(portraitPage, '04-hearts-4p-portrait-2tier');
    await assertHumanHudZeroCardOverlap(portraitPage, '04-hearts-4p-portrait-2tier');
    await assertV2DesignAndBudgets(portraitPage, '04-hearts-4p-portrait-2tier', { isMobile: true });
    await capture(portraitPage, '04-hearts-4p-portrait-2tier.png');

    // Verify Coach Hint & Log Popovers have 0px overlap with 13-card 2-tier hand on 390x844 Portrait!
    await assertCoachPopoverZeroHandOverlap(portraitPage, '04a-hearts-portrait-popover', {
      isMobile: true,
    });

    // Simulate notched iPhone Dynamic Island (--safe-top: 47px; --safe-bottom: 34px) + lifted Row-0 Pass-3 cards!
    await portraitPage.evaluate(() => {
      document.documentElement.style.setProperty('--safe-top', '47px');
      document.documentElement.style.setProperty('--safe-bottom', '34px');
      const btns = Array.from(document.querySelectorAll('[data-hand-key]')).slice(0, 3);
      for (const b of btns) if (b instanceof HTMLButtonElement) b.click();
    });
    await portraitPage.waitForTimeout(240);
    await assertCoachPopoverZeroHandOverlap(portraitPage, '04a-hearts-portrait-notched-safe-area', {
      isMobile: true,
    });
    await portraitPage.evaluate(() => {
      document.documentElement.style.removeProperty('--safe-top');
      document.documentElement.style.removeProperty('--safe-bottom');
    });

    // Verify 4P Old Maid on 390x844 Portrait: compartment-bounded tableStacks with 0px overlap vs blind_slot/hand/whisper + dynamic West/East focus cues!
    await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('old_maid', {
        variantId: 'tell_hunter',
        playerCount: 4,
        opponents: ['vesper', 'clover', 'barnaby'],
        worldId: 'kitchen_morning',
        seed: 31415,
      }),
    );
    await portraitPage.waitForTimeout(540);
    // Verbatim Old Maid: lay any opening dealt pairs & let any randomized opening CPU turns pass until Human's blind-pluck turn!
    for (let pStep = 0; pStep < 32; pStep += 1) {
      const readyToPluck = await portraitPage.evaluate(() => {
        const vis = window.__CLASSICS_APP__?.getVisualState?.();
        if (!vis) return false;
        if ((vis.holdableOldMaidPairCount ?? 0) > 0) {
          const cta = document.querySelector('[data-testid="console-primary-cta"]');
          if (cta instanceof HTMLButtonElement && !cta.disabled) cta.click();
          return false;
        }
        if (!vis.isHumanTurn) {
          window.__CLASSICS_APP__?.hastenCpuBeat?.();
          return false;
        }
        return vis.rivals.some((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0);
      });
      if (readyToPluck) break;
      await portraitPage.waitForTimeout(140);
    }
    await portraitPage.waitForTimeout(480);
    const omEyesShot = await portraitPage.evaluate(() => ({
      directorShot: window.__CLASSICS_DIRECTOR__?.getShotState?.() ?? null,
      focusState: window.__CLASSICS_APP__?.getCameraFocusState?.() ?? null,
      blindSlotTargets: (window.__CLASSICS_APP__?.getProjectedTargets?.() ?? []).filter(
        (t) => t.kind === 'rival_blind_slot',
      ),
      hand: window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [],
    }));
    assert.equal(
      omEyesShot.directorShot?.activePreset,
      'eyes_over_cards',
      `4P Old Maid Portrait human pluck turn must auto-trigger eyes_over_cards (got ${omEyesShot.directorShot?.activePreset})`,
    );
    assert.equal(
      omEyesShot.directorShot?.focusSeatOrId,
      'east',
      `4P Old Maid Portrait eyes_over_cards must focus East donor (got ${omEyesShot.directorShot?.focusSeatOrId})`,
    );
    assert.ok(
      omEyesShot.blindSlotTargets.length > 0,
      'Expected clickable rival_blind_slot targets in 4P Old Maid Portrait eyes_over_cards close-up',
    );
    const omEyesHandTopY =
      omEyesShot.hand.length > 0 ? Math.min(...omEyesShot.hand.map((h) => h.minY)) : 844;
    for (const bt of omEyesShot.blindSlotTargets) {
      assert.ok(
        bt.y < omEyesHandTopY,
        `4P Old Maid eyes_over_cards blind slot ${bt.id} (${bt.y.toFixed(1)}) fell below foreground hand (${omEyesHandTopY.toFixed(1)})`,
      );
    }
    await assertV2DesignAndBudgets(portraitPage, '04b-old-maid-4p-portrait-stacks', { isMobile: true });
    await capture(portraitPage, '04b-old-maid-4p-portrait-stacks.png');

    // Release eyes_over_cards to manual East focus to also verify full tabletop pair-stack separation & East focus yaw!
    await portraitPage.evaluate(() => {
      window.__CLASSICS_DIRECTOR__?.releaseCamera?.(0);
      window.__CLASSICS_APP__?.focusSeat?.('east');
    });
    await portraitPage.waitForTimeout(480);
    const omPortraitStacks = await portraitPage.evaluate(() => {
      const stacks = window.__CLASSICS_APP__?.getTableStackScreenBounds?.() ?? [];
      const hand = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
      const targets = window.__CLASSICS_APP__?.getProjectedTargets?.() ?? [];
      const blindSlotTargets = targets.filter((t) => t.kind === 'rival_blind_slot');
      const pill = document.querySelector('[data-testid="turn-whisper-pill"]');
      const pr = pill ? pill.getBoundingClientRect() : null;
      const focusState = window.__CLASSICS_APP__?.getCameraFocusState?.() ?? null;
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        stacks,
        hand,
        blindSlotTargets,
        pillRect: pr ? { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom } : null,
        focusState,
      };
    });
    assert.ok(omPortraitStacks.stacks.length >= 4, 'Expected discarded initial pairs in 4P Old Maid Portrait');
    assert.ok(omPortraitStacks.blindSlotTargets.length > 0, 'Expected projected rival_blind_slot targets in 4P Old Maid Portrait');
    assert.equal(
      omPortraitStacks.focusState?.activeFocusSeat,
      'east',
      `4P Old Maid Portrait should auto-focus right-neighbor blind donor East (got ${omPortraitStacks.focusState?.activeFocusSeat})`,
    );
    assert.ok(
      (omPortraitStacks.focusState?.effectiveYawRad ?? 0) < -0.15,
      `4P Old Maid Portrait East focus yaw should be < -0.15 rad (got ${omPortraitStacks.focusState?.effectiveYawRad})`,
    );

    const omHandTopY =
      omPortraitStacks.hand.length > 0
        ? Math.min(...omPortraitStacks.hand.map((h) => h.minY))
        : omPortraitStacks.vh;
    for (const sb of omPortraitStacks.stacks) {
      assert.ok(
        sb.maxY <= omHandTopY + 1,
        `Portrait 4P Old Maid stack ${sb.stackId} overlapped foreground hand (${sb.maxY.toFixed(1)} > ${omHandTopY.toFixed(1)})`,
      );
      for (const bt of omPortraitStacks.blindSlotTargets) {
        const bx0 = bt.x - 6;
        const bx1 = bt.x + 6;
        const by0 = bt.y - 9;
        const by1 = bt.y + 9;
        const ox = Math.max(0, Math.min(sb.maxX, bx1) - Math.max(sb.minX, bx0));
        const oy = Math.max(0, Math.min(sb.maxY, by1) - Math.max(sb.minY, by0));
        assert.ok(
          ox * oy <= 2,
          `Portrait 4P Old Maid stack ${sb.stackId} overlapped rival_blind_slot ${bt.id} (${(ox * oy).toFixed(1)}px2)`,
        );
      }
      if (omPortraitStacks.pillRect) {
        const pr = omPortraitStacks.pillRect;
        const ox = Math.max(0, Math.min(sb.maxX, pr.right) - Math.max(sb.minX, pr.left));
        const oy = Math.max(0, Math.min(sb.maxY, pr.bottom) - Math.max(sb.minY, pr.top));
        assert.ok(
          ox * oy <= 2,
          `Portrait 4P Old Maid stack ${sb.stackId} overlapped turn-whisper-pill (${(ox * oy).toFixed(1)}px2)`,
        );
      }
    }

    // Verify East ► / ◄ West edge cues + focusSeat API on 390x844 4P Go Fish
    await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        variantId: 'club',
        playerCount: 4,
        opponents: ['vesper', 'clover', 'barnaby'],
        worldId: 'velvet_club',
        seed: 21,
      }),
    );
    await portraitPage.waitForTimeout(480);
    const eastCue = portraitPage.locator('[data-testid="seat-cue-east"]');
    if (await eastCue.isVisible()) {
      await eastCue.click();
      await portraitPage.waitForTimeout(480);
      const eastFocus = await portraitPage.evaluate(() =>
        window.__CLASSICS_APP__?.getCameraFocusState?.(),
      );
      assert.equal(eastFocus?.manualFocusSeat, 'east', 'Clicking East ► cue must focus East seat');
      assert.ok((eastFocus?.effectiveYawRad ?? 0) < -0.15, 'East focus yaw should be < -0.15 rad');
      await capture(portraitPage, '04b2-gofish-4p-portrait-east-cue.png');
    }
    await portraitPage.evaluate(() => window.__CLASSICS_APP__?.focusSeat('west'));
    await portraitPage.waitForTimeout(480);
    const westFocus = await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.getCameraFocusState?.(),
    );
    assert.equal(westFocus?.manualFocusSeat, 'west', 'focusSeat("west") must set manualFocusSeat=west');
    assert.ok((westFocus?.effectiveYawRad ?? 0) > 0.15, 'West focus yaw should be > 0.15 rad');
    await capture(portraitPage, '04b3-gofish-4p-portrait-west-focus.png');
    await portraitPage.evaluate(() => window.__CLASSICS_APP__?.focusSeat(null));
    await portraitPage.waitForTimeout(300);

    // Verify 11-card Gin Rummy hand bounds + invalid-tap rule rejection on 390x844 Portrait!
    await portraitPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('gin_rummy', {
        variantId: 'standard',
        opponents: ['pip'],
        worldId: 'conservatory_hearth',
        seed: 2026,
      }),
    );
    await portraitPage.waitForFunction(() => window.__CLASSICS_APP__?.getVisualState()?.isHumanTurn === true);
    await portraitPage.waitForTimeout(680);

    // Invalid tap on hand card before drawing from stock -> explicit rule-rejection whisper alert!
    const preDrawBounds = await assertHandCardBoundsAndHitTargets(
      portraitPage,
      '04c-gin-10card-portrait-390x844',
    );
    await portraitPage.touchscreen.tap(
      Math.round((preDrawBounds[0].minX + preDrawBounds[0].maxX) * 0.5),
      Math.round((preDrawBounds[0].minY + preDrawBounds[0].maxY) * 0.5),
    );
    await portraitPage.waitForSelector('[data-testid="turn-whisper-pill"].is-rejection', {
      state: 'visible',
      timeout: 4000,
    });

    // Now draw 11th card directly by tapping the physical 3D Stock pile on the table (honoring verbatim Turn-1 Upcard Pass first!)
    const portraitGinStock = await findProjectedTarget(portraitPage, 'pond');
    assert.ok(portraitGinStock, 'Portrait Gin Rummy: missing 3D stock pile target');
    const portraitHadUpcardOption = await portraitPage.evaluate(
      () => Boolean(window.__CLASSICS_APP__?.getVisualState()?.ginFirstUpcardOption?.canPass),
    );
    if (portraitHadUpcardOption) {
      await portraitPage.touchscreen.tap(portraitGinStock.x, portraitGinStock.y);
      await portraitPage.waitForFunction(
        () => {
          const v = window.__CLASSICS_APP__?.getVisualState();
          return Boolean(v && v.isHumanTurn && !v.ginFirstUpcardOption?.canPass);
        },
        null,
        { timeout: 10000 },
      );
      await portraitPage.waitForTimeout(220);
    }
    const portraitGinStock2 = (await findProjectedTarget(portraitPage, 'pond')) ?? portraitGinStock;
    await portraitPage.touchscreen.tap(portraitGinStock2.x, portraitGinStock2.y);
    await portraitPage.waitForTimeout(560);
    const gin11Bounds = await assertHandCardBoundsAndHitTargets(
      portraitPage,
      '04d-gin-11card-portrait-390x844',
    );
    await assertHumanHudZeroCardOverlap(portraitPage, '04d-gin-11card-portrait-390x844');
    await portraitPage.touchscreen.tap(
      Math.round((gin11Bounds[2].minX + gin11Bounds[2].maxX) * 0.5),
      Math.round((gin11Bounds[2].minY + gin11Bounds[2].maxY) * 0.5),
    );
    await portraitPage.waitForFunction(() => {
      const pill = document.querySelector('[data-testid="turn-whisper-pill"]');
      const cta = document.querySelector('[data-testid="console-primary-cta"]')?.textContent || '';
      return Boolean(pill?.getAttribute('data-preview-action')) && cta.includes('Discard');
    });
    await portraitCtx.close();

    // =========================================================================
    // PHASE 1B: COMPACT PORTRAIT (390x680 @ DPR-2) — 3 CAMERAS + SCROLLABLE SETS & LOG SHEETS
    // =========================================================================
    const compactCtx = await browser.newContext({
      viewport: { width: 390, height: 680 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const compactPage = await compactCtx.newPage();
    attachErrorMonitors(compactPage, 'compact-390x680');

    await gotoApp(compactPage, url);
    await assertV2DesignAndBudgets(compactPage, '04e-start-screen-390x680', { isMobile: true });
    await capture(compactPage, '04e-start-screen-390x680.png');

    await compactPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('crazy_eights', {
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['vesper', 'clover', 'barnaby'],
        worldId: 'pullman_express',
        seed: 707,
      }),
    );
    await compactPage.waitForTimeout(480);

    // Check all 3 Camera Views (Parlor / Close / Overhead) on 390x680
    for (const [camMode, shotFile] of [
      ['eye_level', '04f-cam-parlor-390x680.png'],
      ['seated', '04g-cam-close-390x680.png'],
      ['topdown', '04h-cam-overhead-390x680.png'],
    ]) {
      await compactPage.evaluate((m) => window.__CLASSICS_APP__?.setCameraMode(m), camMode);
      await compactPage.waitForTimeout(460);
      await assertV2DesignAndBudgets(compactPage, `390x680-${camMode}`, { isMobile: true });
      await capture(compactPage, shotFile);
    }
    await compactPage.evaluate(() => window.__CLASSICS_APP__?.setCameraMode('eye_level'));
    await compactPage.waitForTimeout(360);

    // Verify scrollable Sets & Log sheets on 390x680 (scrollHeight > clientHeight & zero clipping behind bottom console!)
    await compactPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('old_maid', {
        variantId: 'tell_hunter',
        playerCount: 4,
        opponents: ['vesper', 'clover', 'barnaby'],
        worldId: 'kitchen_morning',
        seed: 31415,
      }),
    );
    await compactPage.waitForTimeout(460);

    await compactPage.locator('[data-testid="console-pairs-tracker"]').click();
    await compactPage.locator('[data-testid="table-pairs-popover"]').waitFor({ state: 'visible', timeout: 5000 });
    await compactPage.waitForTimeout(180);
    await assertV2DesignAndBudgets(compactPage, '04i-sets-sheet-390x680', { isMobile: true });
    const compactSetsScroll = await compactPage.evaluate(() => {
      const pop = document.querySelector('[data-testid="table-pairs-popover"]');
      const scr = pop?.querySelector('.parlor-popover__scroll');
      const con = document.querySelector('[data-testid="parlor-thumb-console"]');
      const pr = pop?.getBoundingClientRect();
      const cr = con?.getBoundingClientRect();
      let scrolledTo = 0;
      if (scr instanceof HTMLElement && scr.scrollHeight > scr.clientHeight) {
        scr.scrollTop = 80;
        scrolledTo = scr.scrollTop;
        scr.scrollTop = 0;
      }
      return {
        scrollHeight: scr ? scr.scrollHeight : 0,
        clientHeight: scr ? scr.clientHeight : 0,
        scrolledTo,
        popBottom: pr ? pr.bottom : 0,
        consoleTop: cr ? cr.top : window.innerHeight,
      };
    });
    assert.ok(
      compactSetsScroll.scrollHeight > compactSetsScroll.clientHeight,
      `390x680 Sets sheet expected scrollHeight (${compactSetsScroll.scrollHeight}) > clientHeight (${compactSetsScroll.clientHeight})`,
    );
    assert.ok(compactSetsScroll.scrolledTo > 0, '390x680 Sets sheet failed to scroll');
    assert.ok(
      compactSetsScroll.popBottom <= compactSetsScroll.consoleTop + 1,
      `390x680 Sets sheet clipped behind bottom console (${compactSetsScroll.popBottom.toFixed(1)} > ${compactSetsScroll.consoleTop.toFixed(1)})`,
    );
    await capture(compactPage, '04i-sets-sheet-390x680.png');

    await compactPage.locator('[data-testid="console-log"]').click();
    await compactPage.locator('[data-testid="table-log-popover"]').waitFor({ state: 'visible', timeout: 5000 });
    await compactPage.waitForTimeout(180);
    await assertV2DesignAndBudgets(compactPage, '04j-log-sheet-390x680', { isMobile: true });
    const compactLogBounds = await compactPage.evaluate(() => {
      const pop = document.querySelector('[data-testid="table-log-popover"]');
      const scr = pop?.querySelector('.parlor-popover__scroll');
      const con = document.querySelector('[data-testid="parlor-thumb-console"]');
      const pr = pop?.getBoundingClientRect();
      const cr = con?.getBoundingClientRect();
      return {
        scrollHeight: scr ? scr.scrollHeight : 0,
        clientHeight: scr ? scr.clientHeight : 0,
        popBottom: pr ? pr.bottom : 0,
        consoleTop: cr ? cr.top : window.innerHeight,
      };
    });
    assert.ok(
      compactLogBounds.clientHeight >= 80,
      `390x680 Log scroll body collapsed (${compactLogBounds.clientHeight}px)`,
    );
    assert.ok(
      compactLogBounds.popBottom <= compactLogBounds.consoleTop + 1,
      `390x680 Log sheet clipped behind bottom console (${compactLogBounds.popBottom.toFixed(1)} > ${compactLogBounds.consoleTop.toFixed(1)})`,
    );
    await capture(compactPage, '04j-log-sheet-390x680.png');
    await compactPage.locator('[data-close-popover]').click();
    await compactCtx.close();

    // =========================================================================
    // MOBILE LANDSCAPE (844x390 @ DPR-2!)
    // =========================================================================
    const landscapeCtx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const landscapePage = await landscapeCtx.newPage();
    attachErrorMonitors(landscapePage, 'landscape-844x390');

    await gotoApp(landscapePage, url);
    await assertV2DesignAndBudgets(landscapePage, '05a-start-screen-landscape-844x390', { isMobile: true });
    await capture(landscapePage, '05a-start-screen-landscape-844x390.png');

    // Verify 844x390 Rivals Carousel spatial tray height, min font >= 14px, and 4P->2P->4P partner lineup preservation!
    await landscapePage.locator('[data-testid="lobby-util-partners"]').click();
    await landscapePage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    const landscapeFolioMetrics = await landscapePage.evaluate(() => {
      const tray = document.querySelector('.spatial-tray');
      const trayRect = tray?.getBoundingClientRect();
      const textEls = Array.from(
        document.querySelectorAll('.rival-carousel-item__name, .rival-carousel-item__style, .spatial-tray__title'),
      );
      const minFontPx = Math.min(...textEls.map((el) => parseFloat(getComputedStyle(el).fontSize) || 99));
      return {
        trayHeight: trayRect?.height ?? 0,
        minFontPx,
      };
    });
    assert.ok(
      landscapeFolioMetrics.trayHeight >= 150,
      `844x390 Spatial Tray collapsed to ${landscapeFolioMetrics.trayHeight}px (< 150px)`,
    );
    assert.ok(
      landscapeFolioMetrics.minFontPx >= 13.95,
      `844x390 Spatial Tray font size dropped to ${landscapeFolioMetrics.minFontPx}px (< 14px)`,
    );
    await assertV2DesignAndBudgets(landscapePage, '05b-folio-landscape-844x390', { isMobile: true });
    await capture(landscapePage, '05b-folio-landscape-844x390.png');
    await landscapePage.locator('[data-testid="close-folio-btn"]').click();

    // Verify 4P -> 2P -> 4P partner lineup preservation across spatial trays
    await landscapePage.evaluate(() => window.__CLASSICS_APP__?.openFolio('games_setup'));
    await landscapePage.locator('[data-pick-game="crazy_eights"]').click();
    await landscapePage.locator('[data-pick-seats="4"]').click();
    await landscapePage.locator('[data-testid="close-folio-btn"]').click();
    await landscapePage.locator('[data-testid="lobby-util-partners"]').click();
    await landscapePage.locator('[data-testid="partner-card-clover"]').click();
    const lineupBefore2P = await landscapePage.evaluate(() => window.__CLASSICS_APP__?.getPartnerLineup?.() ?? []);
    assert.equal(lineupBefore2P.length, 3, 'Expected 3-partner lineup in 4P setup');
    await landscapePage.locator('[data-testid="close-folio-btn"]').click();
    await landscapePage.evaluate(() => window.__CLASSICS_APP__?.openFolio('games_setup'));
    await landscapePage.locator('[data-pick-seats="2"]').click();
    await landscapePage.locator('[data-pick-seats="4"]').click();
    const lineupAfter4P = await landscapePage.evaluate(() => window.__CLASSICS_APP__?.getPartnerLineup?.() ?? []);
    assert.deepEqual(lineupAfter4P, lineupBefore2P, 'Toggling 4P -> 2P -> 4P wiped standby partner slots 2-3!');
    await landscapePage.locator('[data-testid="close-folio-btn"]').click();

    // 3P Go Fish on 844x390 Landscape: verify ALL 3 North-rim chairs hidden (rivals on West + East!)
    await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        worldId: 'park_bench',
      }),
    );
    await landscapePage.waitForTimeout(420);
    const gf3pChairs = await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.deepEqual(
      gf3pChairs,
      {
        seatBackCenter: false,
        seatBackLeft: true,
        seatBackRight: true,
        passEnvelopeVisible: false,
      },
      '3P Go Fish (rivals on West + East) must show SeatBack_Left and SeatBack_Right chairs and hide unoccupied North SeatBack_Center!',
    );

    const centerDomPins = await landscapePage.evaluate(() =>
      Array.from(document.querySelectorAll('.brass-pin'))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.right > 150 && r.left < 694),
    );
    assert.equal(centerDomPins.length, 0, 'Center landscape 3D table lane obstructed by DOM pin');
    await assertHandCardBoundsAndHitTargets(landscapePage, '05-gofish-3p-landscape');
    await assertHumanHudZeroCardOverlap(landscapePage, '05-gofish-3p-landscape');
    await assertV2DesignAndBudgets(landscapePage, '05-gofish-3p-landscape', { isMobile: true });
    await capture(landscapePage, '05-gofish-3p-landscape.png');

    // Verify 13-card Hearts hand + Coach Hint & Log Popover 0px hand overlap on 844x390 DPR-2!
    await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('hearts', {
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        worldId: 'velvet_club',
        seed: 77,
      }),
    );
    await landscapePage.waitForTimeout(440);
    const velvet4pChairs = await landscapePage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.equal(
      velvet4pChairs?.seatBackCenter,
      true,
      '4P Hearts on indoor velvet_club must show SeatBack_Center!',
    );
    assert.equal(
      velvet4pChairs?.seatBackLeft,
      true,
      '4P Hearts on indoor velvet_club must show SeatBack_Left!',
    );
    assert.equal(
      velvet4pChairs?.seatBackRight,
      true,
      '4P Hearts on indoor velvet_club must show SeatBack_Right!',
    );
    await assertHandCardBoundsAndHitTargets(landscapePage, '05c-hearts-13card-landscape-844x390');
    await assertHumanHudZeroCardOverlap(landscapePage, '05c-hearts-13card-landscape-844x390');
    await assertCoachPopoverZeroHandOverlap(landscapePage, '05d-hearts-landscape-popover', {
      isMobile: true,
    });

    // Capture Close and Overhead views on 844x390 Landscape as well
    for (const [camMode, shotFile] of [
      ['eye_level', '05e-cam-parlor-844x390.png'],
      ['seated', '05f-cam-close-844x390.png'],
      ['topdown', '05g-cam-overhead-844x390.png'],
    ]) {
      await landscapePage.evaluate((m) => window.__CLASSICS_APP__?.setCameraMode(m), camMode);
      await landscapePage.waitForTimeout(440);
      await assertV2DesignAndBudgets(landscapePage, `844x390-${camMode}`, { isMobile: true });
      await capture(landscapePage, shotFile);
    }
    await landscapePage.evaluate(() => window.__CLASSICS_APP__?.setCameraMode('eye_level'));
    await landscapeCtx.close();

    // Rotate fresh Edge process for Desktop Worlds, All 6 Games & Leak Audits
    await cleanupBrowser().catch(() => {});
    const desktopLaunched = await launchEdgeBrowser({ skipProbe: true });
    browser = desktopLaunched.browser;
    cleanupBrowser = desktopLaunched.cleanup;

    // =========================================================================
    // PHASE 2: DESKTOP (1280x800 @ DPR-2) — START SCREEN 6-GAME DEAL, 6 VENUES,
    // HAND DRAG-TO-REORDER, EXPLICIT HOVER LABELS, COACH POPOVER & LEAK CHECKS
    // =========================================================================
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 2,
    });
    const desktopPage = await desktopCtx.newPage();
    attachErrorMonitors(desktopPage, 'desktop-1280x800');

    await gotoApp(desktopPage, url);

    // Wide Desktop Living Lobby seats the North rival cleanly while hiding unoccupied side chairs
    const desktopLobbyChairs = await desktopPage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.deepEqual(
      desktopLobbyChairs,
      {
        seatBackCenter: true,
        seatBackLeft: false,
        seatBackRight: false,
        passEnvelopeVisible: false,
      },
      '1280x800 Wide Desktop Living Lobby must seat North rival and hide unoccupied side chairs!',
    );

    await assertV2DesignAndBudgets(desktopPage, '06-start-screen-desktop-1280x800', { isMobile: false });
    await capture(desktopPage, '06-start-screen-desktop-1280x800.png');

    // Verify StartScreenHub opens upfront Match Setup & deals ALL 6 games cleanly (with Classic War defaulting to true Face-Down Decks)!
    for (const gid of ['classic_war', 'crazy_eights', 'old_maid', 'gin_rummy', 'hearts', 'go_fish']) {
      await desktopPage.locator(`[data-testid="lobby-game-${gid}"]`).click();
      await desktopPage.locator('[data-testid="pregame-setup-modal"]').waitFor({ state: 'visible', timeout: 5000 });
      if (gid === 'classic_war') {
        const classicSelected = await desktopPage
          .locator('[data-testid="pregame-variant-classic"]')
          .evaluate((el) => el.classList.contains('is-selected'));
        assert.equal(
          classicSelected,
          true,
          'Classic War pre-game setup must default to Classic Face-Down War (never Tactical 3-Card)!',
        );
      }
      await desktopPage.locator('[data-testid="pregame-deal-btn"]').click();
      await desktopPage.waitForFunction(
        (expected) =>
          document.getElementById('app')?.getAttribute('data-mode') === 'table' &&
          window.__CLASSICS_APP__?.getVisualState()?.gameId === expected,
        gid,
        { timeout: 10000 },
      );
      if (gid === 'classic_war') {
        const warCheck = await desktopPage.evaluate(() => {
          const vis = window.__CLASSICS_APP__?.getVisualState();
          return {
            faceDown: vis?.humanHand?.[0]?.faceDown,
            rivalHandCount: vis?.rivals?.[0]?.handCount,
            handScreenBoundsLen: window.__CLASSICS_APP__?.getHandCardScreenBounds?.().length ?? -1,
            hasShuffleBtn: Boolean(document.querySelector('[data-testid="war-shuffle-deck"]')),
          };
        });
        assert.equal(warCheck.faceDown, true, 'Classic War default deal must keep top card strictly face-down');
        assert.equal(warCheck.rivalHandCount, 0, 'Classic War default deal must have 0 floating CPU hand fan cards');
        assert.equal(warCheck.handScreenBoundsLen, 0, 'Classic War default deal must render cards in 3D table deck, not floating mid-air hand');
        assert.equal(warCheck.hasShuffleBtn, false, 'Traditional Classic War must not expose mid-game Shuffle Deck cheat');
        await desktopPage.locator('[data-testid="console-primary-cta"]').click();
        await desktopPage.waitForTimeout(220);
      }
      if (gid !== 'go_fish') {
        await desktopPage.locator('[data-testid="pin-home"]').click();
        await desktopPage.locator('[data-testid="home-confirm-modal"]').waitFor({ state: 'visible', timeout: 4000 });
        await desktopPage.locator('[data-testid="home-confirm-leave"]').click();
        await desktopPage.waitForFunction(
          () => document.getElementById('app')?.getAttribute('data-mode') === 'lobby',
          null,
          { timeout: 6000 },
        );
        await desktopPage.locator('[data-testid="start-resume-btn"]').waitFor({ state: 'visible', timeout: 4000 });
      }
    }
    await desktopPage.waitForTimeout(360);

    // Verify Coach Hint & Log Popover 0px overlap with foreground hand on 1280x800 Desktop!
    await assertCoachPopoverZeroHandOverlap(desktopPage, '07a-gofish-desktop-popover', {
      isMobile: false,
    });

    // Verify default Go Fish is Traditional Classic (0 Hook toggles), then verify Club Hook ×2 Wager Toggle
    assert.equal(
      await desktopPage.locator('[data-testid="gofish-hook-toggle"]').count(),
      0,
      'Traditional Classic Go Fish must not expose Club Hook ×2 toggle',
    );
    await desktopPage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        variantId: 'club',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        seed: 4242,
      }),
    );
    await desktopPage.locator('[data-testid="gofish-hook-toggle"]').waitFor({ state: 'visible', timeout: 5000 });
    await desktopPage.locator('[data-testid="gofish-hook-toggle"]').click();
    const armedAfterClick = await desktopPage.evaluate(
      () => window.__CLASSICS_APP__?.getVisualState()?.coin.armed,
    );
    assert.equal(armedAfterClick, true, 'Hook ×2 toggle click should arm Hook ×2 wager');

    // Real pointer drag-to-reorder on <canvas>: drag card 0 horizontally to slot 3 -> "Sort • Custom"!
    const gfBoundsBeforeDrag = await assertHandCardBoundsAndHitTargets(
      desktopPage,
      '07-world-park-bench-gofish',
    );
    assert.ok(gfBoundsBeforeDrag.length >= 4, 'Expected >= 4 cards in Go Fish hand for drag reorder');
    const c0x = Math.round((gfBoundsBeforeDrag[0].minX + gfBoundsBeforeDrag[0].maxX) * 0.5);
    const c0y = Math.round((gfBoundsBeforeDrag[0].minY + gfBoundsBeforeDrag[0].maxY) * 0.5);
    const c3x = Math.round((gfBoundsBeforeDrag[3].minX + gfBoundsBeforeDrag[3].maxX) * 0.5);

    // Hover over card 0 first -> verify explicit card selection / hover preview labels!
    await desktopPage.mouse.move(c0x, c0y);
    await desktopPage.waitForFunction(() => {
      const pill = document.querySelector('[data-testid="turn-whisper-pill"]');
      const cta = document.querySelector('[data-testid="console-primary-cta"]')?.textContent || '';
      return (
        Boolean(pill?.getAttribute('data-preview-action')) &&
        (cta.includes('Ask') || cta.includes('Lay') || cta.includes('Cap'))
      );
    });

    // Drag card 0 horizontally across siblings to slot 3 and release inside hand band
    await desktopPage.mouse.down();
    await desktopPage.mouse.move(c0x + 36, c0y, { steps: 4 });
    await desktopPage.mouse.move(c3x + 18, c0y, { steps: 8 });
    await desktopPage.mouse.up();
    await desktopPage.waitForFunction(() => {
      const sortTxt = document.querySelector('[data-testid="console-sort"]')?.textContent || '';
      return (
        sortTxt.includes('Sort • Custom') &&
        window.__CLASSICS_APP__?.getVisualState()?.hasCustomHandOrder === true
      );
    });
    console.log('[E2E] Real Pointer Hand Drag-to-Reorder PASS — "Sort • Custom" active!');

    // Move mouse back to neutral area and capture
    await desktopPage.mouse.move(40, 200);
    await assertHumanHudZeroCardOverlap(desktopPage, '07-world-park-bench-gofish');
    await assertV2DesignAndBudgets(desktopPage, '07-world-park-bench-gofish', { isMobile: false });
    await capture(desktopPage, '07-world-park-bench-gofish.png');

    // Sighted Keyboard Focus highlight & whisper preview when Tab-focusing an .sr-only hand card!
    await desktopPage.evaluate(() => {
      const srBtn = document.querySelector('[data-testid="sr-hand-0"]');
      if (srBtn instanceof HTMLButtonElement) srBtn.focus();
    });
    await desktopPage.waitForTimeout(160);
    await capture(desktopPage, '21-keyboard-focus-3d-highlight.png');
    await desktopPage.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    // Sweep remaining 5 Non-Identical Venues & all 4 Bespoke Collector Decks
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
      await assertV2DesignAndBudgets(desktopPage, shotName, { isMobile: false });
      await capture(desktopPage, shotName);
    }

    // 10× Rapid Venue-Switch Texture / VRAM Leak Check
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
      `Texture leak across 10 venue switches: baseline=${baselineTextures}, after=${afterTextures}`,
    );
    const decodedAudioBytes = await desktopPage.evaluate(
      () => window.__CLASSICS_APP__?.getDecodedAudioBytes?.() ?? 0,
    );
    assert.ok(
      decodedAudioBytes <= 14 * 1024 * 1024,
      `AudioEngine decoded PCM RAM ${(decodedAudioBytes / (1024 * 1024)).toFixed(2)} MB exceeded <= 14 MB!`,
    );
    console.log(
      `[E2E] 10x Venue-Switch VRAM & Audio RAM Audit PASS: baseline=${baselineTextures} tex -> after=${afterTextures} tex, audioPcm=${(decodedAudioBytes / (1024 * 1024)).toFixed(2)} MB`,
    );

    // All-8-Rival Switch + Card Flight Geometry Leak Audit (steady-state geometries delta === 0!)
    const allPartners = ['barnaby', 'vesper', 'mochi', 'pip', 'aldous', 'bramwell', 'rocco', 'clover'];
    for (const warmPid of ['clover', 'barnaby']) {
      await desktopPage.evaluate(
        (p) =>
          window.__CLASSICS_APP__?.startGame('go_fish', {
            playerCount: 2,
            opponents: [p],
            worldId: 'park_bench',
            seed: 11,
          }),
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
        (p) =>
          window.__CLASSICS_APP__?.startGame('go_fish', {
            playerCount: 2,
            opponents: [p],
            worldId: 'park_bench',
            seed: 19,
          }),
        pid,
      );
      await desktopPage.waitForTimeout(130);
    }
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
      `Geometry leak across 8 rival switches + card flight: before=${geoBeforePartners}, after=${geoAfterPartners}`,
    );
    console.log(
      `[E2E] 8-Rival + Flight Geometry Leak Audit PASS: geometries=${geoBeforePartners} -> ${geoAfterPartners} (delta === 0)`,
    );

    // Go Fish On-Table 3D Showdown Dock + X-Ray Turning Point + Interactive Thumb-Riffle Scrubber!
    await desktopPage.evaluate(() => window.__CLASSICS_APP__?.openPostHandPreview?.(true));
    await desktopPage.locator('[data-testid="bc-showdown-bar"]').waitFor({ state: 'visible' });
    if ((await desktopPage.locator('[data-testid="bc-xray-toggle-btn"]').count()) > 0) {
      await desktopPage.locator('[data-testid="bc-xray-toggle-btn"]').click();
      await desktopPage.locator('[data-testid="bc-xray-overlay"]').waitFor({ state: 'visible' });
    }
    await assertV2DesignAndBudgets(desktopPage, '22-post-hand-gofish-replay', { isMobile: false });
    await capture(desktopPage, '22-post-hand-gofish-replay.png');

    await desktopPage.locator('[data-testid="bc-lobby-btn"]').click();
    await desktopPage.waitForTimeout(160);

    await desktopCtx.close();
    await cleanupBrowser().catch(() => {});

    // =========================================================================
    // PHASE 3: DESKTOP (1280x800 @ DPR-2) — LIVE PLAY ACROSS REMAINING 5 GAMES
    // + COLD-OFFLINE RELOAD & FULL MATCH PLAY VERIFICATION
    // =========================================================================
    const gamesLaunched = await launchEdgeBrowser({ skipProbe: true });
    browser = gamesLaunched.browser;
    cleanupBrowser = gamesLaunched.cleanup;

    const gamesCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 2,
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
    await assertV2DesignAndBudgets(gamesPage, '13-game-classic-war', { isMobile: false });
    await capture(gamesPage, '13-game-classic-war.png');

    // Context-honest bottom console: hidden-info Classic War drops dead Undo button cleanly!
    assert.equal(
      await gamesPage.locator('[data-testid="console-undo"]').count(),
      0,
      'Hidden-info Classic War must not render a dead Undo button',
    );

    // --- GAME 3: CRAZY EIGHTS (3P Countdown Club + Wild 8 Suit Petals on Pullman Express) ---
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

    const wildFraming = await gamesPage.evaluate(() => {
      const vis = window.__CLASSICS_APP__?.getVisualState();
      return {
        pondVisible: vis?.pond?.visible,
        pondClickable: vis?.pond?.isClickable,
        centerCount: vis?.centerCards?.length ?? 0,
        centerOffsetX: vis?.centerCards?.[0]?.offsetX ?? 99,
      };
    });
    assert.equal(wildFraming.pondVisible, true, 'Wild-8 compass must keep physical 3D draw stock visible on table');
    assert.equal(wildFraming.pondClickable, false, 'Wild-8 compass draw stock must be non-clickable while declaring suit');
    assert.equal(wildFraming.centerCount, 1, 'Wild-8 compass must frame solely the played Wild 8');
    assert.equal(wildFraming.centerOffsetX, 0, 'Played Wild 8 must be centered at offsetX === 0');

    await assertV2DesignAndBudgets(gamesPage, '14-game-crazy-eights-compass', { isMobile: false });
    await capture(gamesPage, '14-game-crazy-eights-compass.png');

    // Declare Diamonds via crisp Wild Suit Petal!
    await gamesPage.locator('[data-testid="wild-suit-petal-diamonds"]').click();

    // Mid-CPU-Turn Settings Tray Interruption Check (must NOT corrupt active Crazy Eights match!)
    await gamesPage.locator('[data-testid="pin-folio"]').click();
    await gamesPage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    assert.equal(await gamesPage.locator('[data-settings-row]').count(), 6, 'Settings & Audio tray must stay strictly 6 hairline rows');
    await gamesPage.locator('[data-testid="close-folio-btn"]').click();
    await gamesPage.waitForTimeout(260);
    const postFolioState = await gamesPage.evaluate(() => ({
      gameId: window.__CLASSICS_APP__?.getVisualState()?.gameId,
      suit: window.__CLASSICS_APP__?.getVisualState()?.activeWildSuit,
      appGameAttr: document.getElementById('app')?.getAttribute('data-game'),
    }));
    assert.equal(
      postFolioState.gameId,
      'crazy_eights',
      'Opening and closing Settings tray mid-match must NOT corrupt active Crazy Eights match!',
    );
    assert.equal(postFolioState.appGameAttr, 'crazy_eights');
    assert.ok(postFolioState.suit, 'Crazy Eights: wild suit should be active after selection');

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
    await gamesPage.waitForTimeout(640);
    const omDesktopOverlap = await gamesPage.evaluate(() => {
      const stacks = window.__CLASSICS_APP__?.getTableStackScreenBounds?.() ?? [];
      const hand = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
      const minHandTop = hand.length > 0 ? Math.min(...hand.map((h) => h.minY)) : 9999;
      return { stacks, minHandTop };
    });
    for (const sb of omDesktopOverlap.stacks) {
      assert.ok(
        sb.maxY <= omDesktopOverlap.minHandTop + 2,
        `Desktop 3P Old Maid stack ${sb.stackId} overlapped foreground player hand (${sb.maxY.toFixed(1)} > ${omDesktopOverlap.minHandTop.toFixed(1)})`,
      );
    }
    await assertV2DesignAndBudgets(gamesPage, '15-game-old-maid-paws', { isMobile: false });
    await capture(gamesPage, '15-game-old-maid-paws.png');

    // Verify 1-Tap Pairs & Queen Deduction Sheet opens cleanly with 0px foreground hand overlap!
    await gamesPage.locator('[data-testid="console-pairs-tracker"]').click();
    await gamesPage.locator('[data-testid="table-pairs-popover"]').waitFor({ state: 'visible', timeout: 4000 });
    await assertV2DesignAndBudgets(gamesPage, '15b-old-maid-pairs-tracker-sheet', { isMobile: false });
    const pairsPopOverlap = await gamesPage.evaluate(() => {
      const pop = document.querySelector('[data-testid="table-pairs-popover"]');
      const hand = window.__CLASSICS_APP__?.getHandCardScreenBounds?.() ?? [];
      if (!pop || hand.length === 0) return 0;
      const pr = pop.getBoundingClientRect();
      let maxArea = 0;
      for (const h of hand) {
        const ox = Math.max(0, Math.min(pr.right, h.maxX) - Math.max(pr.left, h.minX));
        const oy = Math.max(0, Math.min(pr.bottom, h.maxY) - Math.max(pr.top, h.minY));
        maxArea = Math.max(maxArea, ox * oy);
      }
      return maxArea;
    });
    assert.equal(pairsPopOverlap, 0, `Old Maid Pairs Tracker Sheet overlapped foreground hand by ${pairsPopOverlap}px²`);
    await capture(gamesPage, '15b-old-maid-pairs-tracker-sheet.png');
    await gamesPage.locator('[data-testid="popover-return-table"]').click();
    await gamesPage.waitForTimeout(160);

    // Hands-On Manual Pairing: lay any opening held pairs before plucking from neighbor's fan!
    for (let pStep = 0; pStep < 24; pStep += 1) {
      const readyToPluck = await gamesPage.evaluate(() => {
        const vis = window.__CLASSICS_APP__?.getVisualState?.();
        if (!vis) return false;
        if ((vis.holdableOldMaidPairCount ?? 0) > 0) {
          const cta = document.querySelector('[data-testid="console-primary-cta"]');
          if (cta instanceof HTMLButtonElement && !cta.disabled) cta.click();
          return false;
        }
        if (!vis.isHumanTurn) {
          window.__CLASSICS_APP__?.hastenCpuBeat?.();
          return false;
        }
        return vis.rivals.some((r) => Boolean(r.allowBlindSlotPick) && r.handCount > 0);
      });
      if (readyToPluck) break;
      await gamesPage.waitForTimeout(90);
    }

    const blindSlot = await findProjectedTarget(gamesPage, 'rival_blind_slot');
    assert.ok(blindSlot, 'Old Maid: missing 3D rival blind card slot target');
    await gamesPage.mouse.click(blindSlot.x, blindSlot.y);
    await gamesPage.waitForTimeout(220);

    for (let step = 0; step < 190; step += 1) {
      const done = await gamesPage.evaluate(() => {
        if (document.querySelector('[data-testid="bc-showdown-bar"]')) return true;
        const vis = window.__CLASSICS_APP__?.getVisualState?.();
        if ((vis?.holdableOldMaidPairCount ?? 0) > 0) {
          const cta = document.querySelector('[data-testid="console-primary-cta"]');
          if (cta instanceof HTMLButtonElement && !cta.disabled) {
            cta.click();
            return false;
          }
        }
        const btn = document.querySelector('[data-blind-rival]');
        if (btn instanceof HTMLButtonElement) {
          btn.click();
        } else {
          window.__CLASSICS_APP__?.hastenCpuBeat?.();
        }
        return false;
      });
      if (done) break;
      await gamesPage.waitForTimeout(75);
    }
    await gamesPage.locator('[data-testid="bc-showdown-bar"]').waitFor({ state: 'visible', timeout: 12000 });
    await assertV2DesignAndBudgets(gamesPage, '19-post-hand-parchment-ledger', { isMobile: false });
    await capture(gamesPage, '19-post-hand-parchment-ledger.png');
    await gamesPage.locator('[data-testid="bc-lobby-btn"]').click();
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
    await gamesPage.waitForTimeout(680);

    // Verify 2P chair visibility (SeatBack_Center visible; Left/Right hidden!)
    const gin2pScene = await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.deepEqual(
      gin2pScene,
      {
        seatBackCenter: true,
        seatBackLeft: false,
        seatBackRight: false,
        passEnvelopeVisible: false,
      },
      '2P Gin Rummy must show only SeatBack_Center on North rim!',
    );

    const ginStock = await findProjectedTarget(gamesPage, 'pond');
    assert.ok(ginStock, 'Gin Rummy: missing 3D stock pile target');
    const ginHadUpcardOption = await gamesPage.evaluate(
      () => Boolean(window.__CLASSICS_APP__?.getVisualState()?.ginFirstUpcardOption?.canPass),
    );
    if (ginHadUpcardOption) {
      // Verbatim Turn-1 Upcard Pass: pass opening upcard to Dealer, wait for human turn, then draw Stock
      await gamesPage.mouse.click(ginStock.x, ginStock.y);
      await gamesPage.waitForFunction(
        () => {
          const v = window.__CLASSICS_APP__?.getVisualState();
          return Boolean(v && v.isHumanTurn && !v.ginFirstUpcardOption?.canPass);
        },
        null,
        { timeout: 10000 },
      );
      await gamesPage.waitForTimeout(220);
    }
    const ginStock2 = (await findProjectedTarget(gamesPage, 'pond')) ?? ginStock;
    await gamesPage.mouse.click(ginStock2.x, ginStock2.y);
    await gamesPage.waitForTimeout(600);
    assert.equal(
      await gamesPage.evaluate(() => window.__CLASSICS_APP__?.getVisualState()?.humanHand.length),
      11,
      'Gin Rummy: expected 11 cards in hand after stock draw',
    );
    await assertHandCardBoundsAndHitTargets(gamesPage, '16-game-gin-rummy-melds');
    await assertHumanHudZeroCardOverlap(gamesPage, '16-game-gin-rummy-melds');
    await assertV2DesignAndBudgets(gamesPage, '16-game-gin-rummy-melds', { isMobile: false });
    await capture(gamesPage, '16-game-gin-rummy-melds.png');

    for (let step = 0; step < 220; step += 1) {
      const finished = await gamesPage.evaluate(() => {
        if (document.querySelector('[data-testid="bc-showdown-bar"]')) return true;
        const vis = window.__CLASSICS_APP__?.getVisualState?.();
        if (vis && !vis.isHumanTurn) {
          window.__CLASSICS_APP__?.hastenCpuBeat?.();
          return false;
        }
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
      await gamesPage.waitForTimeout(55);
    }
    await gamesPage.locator('[data-testid="bc-showdown-bar"]').waitFor({ state: 'visible', timeout: 12000 });
    await gamesPage.locator('[data-testid="bc-xray-toggle-btn"]').waitFor({ state: 'visible', timeout: 4000 });
    await gamesPage.locator('[data-testid="bc-xray-toggle-btn"]').click();
    await gamesPage.locator('[data-testid="bc-xray-gin"]').waitFor({ state: 'visible', timeout: 4000 });
    await assertV2DesignAndBudgets(gamesPage, '23-post-hand-gin-showdown', { isMobile: false });
    await capture(gamesPage, '23-post-hand-gin-showdown.png');
    await gamesPage.locator('[data-testid="bc-lobby-btn"]').click();
    await gamesPage.waitForTimeout(160);

    // --- GAME 6: HEARTS (4P Jack of Diamonds on Aquarium Slate — Clean Center Baize + Pass-3 Blade) ---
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

    // Select 3 cards for Pass-3 and verify 3D passEnvelope stays hidden while Primary Action Blade enables "Pass 3 Left ▸"!
    await gamesPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[data-hand-key]')).slice(0, 3);
      for (const b of btns) if (b instanceof HTMLButtonElement) b.click();
    });
    await gamesPage.waitForTimeout(240);
    const heartsPassScene = await gamesPage.evaluate(() =>
      window.__CLASSICS_APP__?.getSceneVisibilitySnapshot?.(),
    );
    assert.equal(
      heartsPassScene?.seatBackCenter,
      true,
      'Hearts 4P on aquarium_slate must show SeatBack_Center armchair under seated North rival!',
    );
    assert.equal(
      heartsPassScene?.passEnvelopeVisible,
      false,
      'Hearts Pass-3: 3D passEnvelope slab must remain hidden!',
    );
    const passCtaLabel = (
      await gamesPage.locator('[data-testid="console-primary-cta"]').innerText()
    ).trim();
    assert.equal(
      passCtaLabel,
      'Pass 3 Left ▸',
      `Hearts Pass-3 desktop CTA should read "Pass 3 Left ▸", got "${passCtaLabel}"`,
    );
    await assertHandCardBoundsAndHitTargets(gamesPage, '17-game-hearts-pass-clean');
    await assertV2DesignAndBudgets(gamesPage, '17-game-hearts-pass-clean', { isMobile: false });
    await capture(gamesPage, '17-game-hearts-pass-clean.png');

    // Commit Pass-3 via crisp ParlorTableChrome Primary Action Blade ("Pass 3 Left ▸")!
    await gamesPage.locator('[data-testid="console-primary-cta"]').click();
    await gamesPage.waitForTimeout(320);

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
    await gamesPage.waitForTimeout(260);
    await assertV2DesignAndBudgets(gamesPage, '18-game-hearts-trick-play', { isMobile: false });
    await capture(gamesPage, '18-game-hearts-trick-play.png');

    // Verify all 3 camera views (Parlor / Close / Overhead) on 1280x800 Desktop
    for (const [camMode, shotFile] of [
      ['seated', '18b-cam-close-1280x800.png'],
      ['topdown', '18c-cam-overhead-1280x800.png'],
      ['eye_level', '18d-cam-parlor-1280x800.png'],
    ]) {
      await gamesPage.evaluate((m) => window.__CLASSICS_APP__?.setCameraMode(m), camMode);
      await gamesPage.waitForTimeout(440);
      await assertV2DesignAndBudgets(gamesPage, `1280x800-${camMode}`, { isMobile: false });
      await capture(gamesPage, shotFile);
    }

    // Verify all 8 seated rivals across remaining seats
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
      await gamesPage.waitForTimeout(280);
      await assertV2DesignAndBudgets(gamesPage, shotName, { isMobile: false });
      await capture(gamesPage, shotName);
    }

    await gamesCtx.close();

    // Rotate fresh Edge process for Cold-Offline Service Worker Reload + Match Play
    await cleanupBrowser().catch(() => {});
    const offlineLaunched = await launchEdgeBrowser({ skipProbe: true });
    browser = offlineLaunched.browser;
    cleanupBrowser = offlineLaunched.cleanup;

    // =========================================================================
    // PHASE 4: TRUE COLD-OFFLINE SERVICE WORKER RELOAD + FULL MATCH PLAY (0 failed requests!)
    // =========================================================================
    const offlineCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 2,
    });
    const offlinePage = await offlineCtx.newPage();
    const offlineFailedUrls = [];
    attachErrorMonitors(offlinePage, 'cold-offline-hero');

    await gotoApp(offlinePage, url);
    await offlinePage.waitForFunction(
      async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await navigator.serviceWorker.ready;
        return reg.active?.state === 'activated' && Boolean(navigator.serviceWorker.controller);
      },
      null,
      { timeout: 15000 },
    );
    await offlinePage.waitForTimeout(300);

    offlinePage.on('requestfailed', (req) => {
      offlineFailedUrls.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
    });
    await offlineCtx.setOffline(true);

    // Cold-offline reload!
    await gotoApp(offlinePage, url);
    await assertV2DesignAndBudgets(offlinePage, '24-cold-offline-start-screen', { isMobile: false });

    // Cold-offline Settings & Audio Check for Updates must report Offline inline with ZERO failed network fetches!
    await offlinePage.locator('[data-testid="lobby-util-audio"]').click();
    await offlinePage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    await offlinePage.locator('[data-testid="check-updates-btn"]').click();
    await offlinePage.waitForFunction(() => {
      const txt = document.querySelector('[data-testid="update-status-badge"]')?.textContent || '';
      return /offline/i.test(txt);
    });
    await offlinePage.locator('[data-testid="close-folio-btn"]').click();

    // Cold-offline Venues & Decks switching across uncached venues (0 failed requests, 0 stale previous-venue backdrops!)
    await offlinePage.locator('[data-testid="lobby-util-worlds"]').click();
    await offlinePage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    for (const [coldWorldId, expectedBackdropToken] of [
      ['kitchen_morning', 'kitchen_morning'],
      ['aquarium_slate', 'aquarium'],
      ['velvet_club', 'velvet_club'],
      ['park_bench', 'park_bench'],
    ]) {
      await offlinePage.locator(`[data-testid="world-card-${coldWorldId}"]`).click();
      await offlinePage.waitForFunction(
        (tok) => (window.__CLASSICS_APP__?.getBackdropState?.()?.url || '').includes(tok),
        expectedBackdropToken,
        { timeout: 6000 },
      );
    }
    await offlinePage.locator('[data-testid="close-folio-btn"]').click();
    await offlinePage.locator('[data-testid="lobby-util-decks"]').click();
    await offlinePage.locator('[data-testid="parlor-folio"]').waitFor({ state: 'visible' });
    await offlinePage.locator('[data-testid="deck-card-tudor_tournament"]').click();
    await offlinePage.waitForTimeout(180);
    await offlinePage.locator('[data-testid="deck-card-hoyle_heritage"]').click();
    await offlinePage.locator('[data-testid="close-folio-btn"]').click();
    await offlinePage.waitForTimeout(160);

    // Open Match Setup & Deal Go Fish from StartScreenHub blade while completely offline!
    await offlinePage.locator('[data-testid="lobby-game-go_fish"]').click();
    await offlinePage.locator('[data-testid="pregame-setup-modal"]').waitFor({ state: 'visible', timeout: 5000 });
    await offlinePage.locator('[data-testid="pregame-deal-btn"]').click();
    await offlinePage.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
      null,
      { timeout: 10000 },
    );
    await offlinePage.waitForTimeout(260);

    // Play 3P Go Fish (Barnaby + Vesper on Park Bench with Hoyle Heritage) + open Hint popover while completely offline!
    await offlinePage.evaluate(() =>
      window.__CLASSICS_APP__?.startGame('go_fish', {
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        seed: 21,
      }),
    );
    await offlinePage.waitForTimeout(300);
    await assertCoachPopoverZeroHandOverlap(offlinePage, '25-cold-offline-gofish-3p', {
      isMobile: false,
    });

    const offlineCard = await findProjectedTarget(offlinePage, 'hand_card');
    assert.ok(offlineCard, 'Cold-offline Go Fish: missing 3D hand card');
    await offlinePage.mouse.click(offlineCard.x, offlineCard.y);
    await offlinePage.waitForTimeout(140);
    // 1-tap ask on East rival's nameplate medallion after staging 3D hand card, then verify full CPU deliberation completes back to human control!
    await offlinePage.locator('[data-testid="seat-medallion-east"]').click();
    await offlinePage.waitForTimeout(220);
    const pondClickableAfterAsk = await offlinePage.evaluate(
      () => Boolean(window.__CLASSICS_APP__?.getVisualState()?.pond.isClickable),
    );
    if (pondClickableAfterAsk) {
      const pondTarget = await findProjectedTarget(offlinePage, 'pond');
      if (pondTarget) {
        await offlinePage.mouse.click(pondTarget.x, pondTarget.y);
      } else {
        await offlinePage.locator('[data-testid="sr-pond"]').click();
      }
    }
    await offlinePage.waitForFunction(
      () => {
        const vis = window.__CLASSICS_APP__?.getVisualState();
        if (!vis) return false;
        if (vis.phase === 'hand_over' || vis.phase === 'match_over') return true;
        const pillText =
          document.querySelector('[data-testid="turn-whisper-pill"]')?.textContent || '';
        return (
          vis.isHumanTurn &&
          !pillText.includes('studying their cards') &&
          !pillText.includes('considering the table')
        );
      },
      null,
      { timeout: 14000 },
    );
    await assertV2DesignAndBudgets(offlinePage, '25-cold-offline-gofish-match', { isMobile: false });

    assert.deepEqual(
      offlineFailedUrls,
      [],
      `Cold-offline Service Worker reload + match play had failed requests:\n${offlineFailedUrls.join('\n')}`,
    );
    console.log('[E2E] Cold-Offline Service Worker Reload + Match Play PASS: 0 failed network requests!');
    await offlineCtx.close();

    assert.deepEqual(errors, [], `Browser console/page/HTTP errors occurred:\n${errors.join('\n')}`);
    console.log(
      'E2E PASS: All 4 DPR-2 viewports (390x844, 390x680, 844x390, 1280x800), StartScreenHub 6 unique emblems & update check, all 6 games, all 6 venues, all 3 camera views, hand drag-to-reorder, Coach Hint 0px overlap, GPU/VRAM/leak budgets, and cold-offline match play verified with 0 errors!',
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
