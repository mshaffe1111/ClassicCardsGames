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
const DEFAULT_SHOT_DIR =
  'C:\\Users\\mshaf\\.gemini\\antigravity\\brain\\044f9fe0-53d1-4e80-a537-d5aa96596b11\\scratch\\.agents\\teamwork\\orchestrator_1\\screenshots';
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || DEFAULT_SHOT_DIR;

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
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(pngBuf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i += 1) {
    if (pngBuf[i] !== sig[i]) {
      throw new Error('Invalid PNG signature');
    }
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset + 8 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(offset);
    const type = pngBuf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (type === 'IHDR') {
      width = pngBuf.readUInt32BE(dataStart);
      height = pngBuf.readUInt32BE(dataStart + 4);
      bitDepth = pngBuf[dataStart + 8];
      colorType = pngBuf[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(pngBuf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  assert.equal(bitDepth, 8, `Expected 8-bit PNG, got ${bitDepth}`);
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  assert.ok(bpp > 0, `Unsupported PNG colorType=${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const rgba = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  let inOff = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[inOff];
    inOff += 1;
    for (let i = 0; i < stride; i += 1) {
      const x = raw[inOff + i];
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      curRow[i] = val;
    }
    inOff += stride;

    const outBase = y * width * 4;
    if (bpp === 4) {
      rgba.set(curRow, outBase);
    } else {
      for (let x = 0; x < width; x += 1) {
        rgba[outBase + x * 4] = curRow[x * 3];
        rgba[outBase + x * 4 + 1] = curRow[x * 3 + 1];
        rgba[outBase + x * 4 + 2] = curRow[x * 3 + 2];
        rgba[outBase + x * 4 + 3] = 255;
      }
    }
    prevRow.set(curRow);
  }
  return { width, height, rgba };
}

function diffPngBuffers(bufA, bufB, { topRegionFrac = 0.45, channelThreshold = 3 } = {}) {
  const imgA = decodePngRgba(bufA);
  const imgB = decodePngRgba(bufB);
  assert.equal(imgA.width, imgB.width, 'PNG width mismatch');
  assert.equal(imgA.height, imgB.height, 'PNG height mismatch');

  const totalPixels = imgA.width * imgA.height;
  const topRows = Math.floor(imgA.height * topRegionFrac);
  const topPixels = imgA.width * topRows;

  let changedAll = 0;
  let changedTop = 0;
  for (let y = 0; y < imgA.height; y += 1) {
    for (let x = 0; x < imgA.width; x += 1) {
      const idx = (y * imgA.width + x) * 4;
      const dr = Math.abs(imgA.rgba[idx] - imgB.rgba[idx]);
      const dg = Math.abs(imgA.rgba[idx + 1] - imgB.rgba[idx + 1]);
      const db = Math.abs(imgA.rgba[idx + 2] - imgB.rgba[idx + 2]);
      if (dr >= channelThreshold || dg >= channelThreshold || db >= channelThreshold) {
        changedAll += 1;
        if (y < topRows) {
          changedTop += 1;
        }
      }
    }
  }
  return {
    totalPixels,
    changedAll,
    changedTop,
    topPixels,
  };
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

async function launchEdgeViaCdp(args, label) {
  const artifactsBase = path.join(ROOT_DIR, 'artifacts');
  fs.mkdirSync(artifactsBase, { recursive: true });
  const profileDir = fs.mkdtempSync(path.join(artifactsBase, '.e2e-living-'));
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
  const cleanup = async () => {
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
      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString();
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Edge exited prematurely with code ${code}: ${stderrBuf.slice(-300)}`));
      });
    });

    browser = await chromium.connectOverCDP(wsUrl);
    const glRenderer = await probeBrowserWebgl(browser);
    if (!glRenderer) {
      await cleanup();
      return null;
    }
    console.log(`[LIVING-E2E] Browser connected (${label}) — WebGL: ${glRenderer}`);
    return { browser, cleanup };
  } catch (err) {
    console.warn(`[LIVING-E2E] Candidate "${label}" failed: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
    await cleanup();
    return null;
  }
}

async function launchEdgeBrowser() {
  const d3dArgs = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];
  const hwArgs = ['--headless=new', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'];
  const swArgs = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];

  for (const [args, label] of [
    [d3dArgs, 'angle-d3d11/headless=new'],
    [hwArgs, 'hardware/headless=new'],
    [swArgs, 'swiftshader-fallback'],
  ]) {
    const launched = await launchEdgeViaCdp(args, label);
    if (launched) return launched;
  }

  throw new Error('Failed to launch Microsoft Edge with working WebGL2');
}

async function gotoParkBenchApp(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#stage-root canvas').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(
    () =>
      Boolean(
        window.__CLASSICS_APP__ &&
          window.__CLASSICS_PERF__ &&
          window.__CLASSICS_APP__.getPokerTableDebugState,
      ),
    null,
    { timeout: 15000 },
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await window.__CLASSICS_APP__?.setWorldAndDeck?.('park_bench', 'hoyle_heritage');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.waitForTimeout(260);
}

async function readDebugState(page) {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const canvas = document.querySelector('#stage-root canvas');
    const gl =
      canvas instanceof HTMLCanvasElement
        ? canvas.getContext('webgl2') || canvas.getContext('webgl')
        : null;
    const glOk = Boolean(gl && !gl.isContextLost());
    const dbg = window.__CLASSICS_APP__?.getPokerTableDebugState?.();
    const backdrop = window.__CLASSICS_APP__?.getBackdropState?.();
    const perf = window.__CLASSICS_PERF__;
    return {
      glOk,
      dbg,
      backdrop,
      perf,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
}

function assertLivingWorldBudgets(snap, label, expectedLayoutMode) {
  assert.ok(snap.glOk, `${label}: WebGL2 context missing or lost`);
  assert.ok(snap.dbg, `${label}: getPokerTableDebugState() returned null/undefined`);
  assert.equal(snap.dbg.worldId, 'park_bench', `${label}: expected worldId=park_bench`);
  assert.equal(snap.dbg.isRealTimeLivingWorld, true, `${label}: expected isRealTimeLivingWorld=true`);
  assert.equal(snap.dbg.hasStaticPhotoBackdrop, false, `${label}: expected hasStaticPhotoBackdrop=false`);
  assert.equal(
    snap.backdrop?.url,
    'procedural://park_bench',
    `${label}: expected procedural://park_bench backdrop state`,
  );
  assert.equal(snap.backdrop?.isFallback, false, `${label}: expected backdrop isFallback=false`);
  if (expectedLayoutMode) {
    assert.equal(
      snap.dbg.tableLayoutMode,
      expectedLayoutMode,
      `${label}: expected tableLayoutMode=${expectedLayoutMode}`,
    );
  }
  assert.ok(
    snap.dbg.drawCalls > 0 && snap.dbg.drawCalls < 20,
    `${label}: drawCalls=${snap.dbg.drawCalls} must be < 20`,
  );
  assert.ok(
    snap.dbg.triangles > 0 && snap.dbg.triangles < 45000,
    `${label}: triangles=${snap.dbg.triangles} must be < 45000`,
  );
}

function assertZeroClippingInBounds(snap, label) {
  const { dbg, vw, vh } = snap;
  const checkPoint = (pt, tag) => {
    assert.ok(pt, `${label}: missing ${tag}`);
    assert.equal(pt.inBounds, true, `${label}: ${tag} out of bounds (${JSON.stringify(pt)})`);
    assert.ok(
      pt.x >= 4 && pt.x <= vw - 4 && pt.y >= 4 && pt.y <= vh - 4,
      `${label}: ${tag} violates 4px viewport margin (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) on ${vw}x${vh}`,
    );
  };

  const tableCorners = dbg.tableCornerScreenBounds?.corners;
  assert.ok(
    Array.isArray(tableCorners) && tableCorners.length >= 4,
    `${label}: expected >= 4 tableCornerScreenBounds.corners`,
  );
  tableCorners.forEach((pt, idx) => checkPoint(pt, `tableCorner[${idx}]`));

  const chairCorners = dbg.chairCornerScreenBounds?.corners;
  assert.ok(
    Array.isArray(chairCorners) && chairCorners.length >= 4,
    `${label}: expected >= 4 chairCornerScreenBounds.corners`,
  );
  chairCorners.forEach((pt, idx) => checkPoint(pt, `chairCorner[${idx}]`));

  assert.ok(
    Array.isArray(dbg.seatScreenAnchors) && dbg.seatScreenAnchors.length === 6,
    `${label}: expected 6 seatScreenAnchors in poker_6max, got ${dbg.seatScreenAnchors?.length}`,
  );
  const expectedSeats = ['south', 'west_near', 'west_far', 'north', 'east_far', 'east_near'];
  for (const seatName of expectedSeats) {
    const found = dbg.seatScreenAnchors.find((s) => s.compass === seatName);
    assert.ok(found, `${label}: missing seatScreenAnchors entry for ${seatName}`);
    checkPoint(found.seatPos, `seatAnchor(${seatName}).seatPos`);
    if (found.handAnchorPos) checkPoint(found.handAnchorPos, `seatAnchor(${seatName}).handAnchorPos`);
    if (found.betZonePos) checkPoint(found.betZonePos, `seatAnchor(${seatName}).betZonePos`);
    if (found.stackPos) checkPoint(found.stackPos, `seatAnchor(${seatName}).stackPos`);
    if (found.dealerPuckPos) checkPoint(found.dealerPuckPos, `seatAnchor(${seatName}).dealerPuckPos`);
  }

  assert.ok(
    Array.isArray(dbg.communitySlotScreenAnchors) && dbg.communitySlotScreenAnchors.length === 5,
    `${label}: expected 5 communitySlotScreenAnchors`,
  );
  dbg.communitySlotScreenAnchors.forEach((pt, idx) => checkPoint(pt, `communitySlot[${idx}]`));

  checkPoint(dbg.mainPotScreenAnchor, 'mainPotScreenAnchor');
}

async function captureAndReturnPng(page, filename) {
  const outPath = path.join(SCREENSHOT_DIR, filename);
  const buf = await page.screenshot({
    path: outPath,
    fullPage: false,
    animations: 'allow',
  });
  console.log(`[LIVING-E2E] Captured ${filename} (${buf.length} bytes)`);
  return buf;
}

async function verifyMultiTimestampLife(page, prefix) {
  const s0 = await readDebugState(page);
  const png0 = await captureAndReturnPng(page, `${prefix}-t0.png`);
  await page.waitForTimeout(1500);

  const s15 = await readDebugState(page);
  const png15 = await captureAndReturnPng(page, `${prefix}-t15.png`);
  await page.waitForTimeout(1500);

  const s30 = await readDebugState(page);
  const png30 = await captureAndReturnPng(page, `${prefix}-t30.png`);

  assert.ok(
    s15.dbg.animatedUniformTime > s0.dbg.animatedUniformTime &&
      s30.dbg.animatedUniformTime > s15.dbg.animatedUniformTime,
    `${prefix}: animatedUniformTime must advance (${s0.dbg.animatedUniformTime} -> ${s15.dbg.animatedUniformTime} -> ${s30.dbg.animatedUniformTime})`,
  );

  const diff01 = diffPngBuffers(png0, png15);
  const diff12 = diffPngBuffers(png15, png30);
  assert.ok(
    diff01.changedAll > 0 && diff01.changedTop > 0,
    `${prefix}: expected visible pixel animation t=0s -> t=1.5s (changedAll=${diff01.changedAll}, changedTop=${diff01.changedTop})`,
  );
  assert.ok(
    diff12.changedAll > 0 && diff12.changedTop > 0,
    `${prefix}: expected visible pixel animation t=1.5s -> t=3.0s (changedAll=${diff12.changedAll}, changedTop=${diff12.changedTop})`,
  );
  console.log(
    `[LIVING-E2E] [${prefix}] Multi-timestamp animation PASS — t0=${s0.dbg.animatedUniformTime.toFixed(2)}s -> t1.5=${s15.dbg.animatedUniformTime.toFixed(2)}s -> t3.0=${s30.dbg.animatedUniformTime.toFixed(2)}s, diff01=${diff01.changedAll}px (top=${diff01.changedTop}px), diff12=${diff12.changedAll}px (top=${diff12.changedTop}px)`,
  );
}

async function run() {
  assert.ok(fs.existsSync(DIST_DIR), `Missing dist/ at ${DIST_DIR}; build production bundle first.`);
  assert.ok(fs.existsSync(EDGE_PATH), `Microsoft Edge not found at ${EDGE_PATH}`);
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const { server, url } = await startDistServer(DIST_DIR);
  const { browser, cleanup } = await launchEdgeBrowser();
  const errors = [];

  const attachMonitors = (page, tag) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`[${tag}] console.error: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`[${tag}] pageerror: ${err.message}`);
    });
    page.on('requestfailed', (req) => {
      errors.push(`[${tag}] requestfailed: ${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });
  };

  const viewports = [
    { key: '1440x900', width: 1440, height: 900, isMobile: false, hasTouch: false, runMultiTs: true, runOrbit: true },
    { key: '1280x800', width: 1280, height: 800, isMobile: false, hasTouch: false, runMultiTs: false, runOrbit: false },
    { key: '390x844', width: 390, height: 844, isMobile: true, hasTouch: true, runMultiTs: true, runOrbit: true },
    { key: '844x390', width: 844, height: 390, isMobile: true, hasTouch: true, runMultiTs: false, runOrbit: true },
  ];

  try {
    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        isMobile: vp.isMobile,
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      attachMonitors(page, vp.key);

      await gotoParkBenchApp(page, url);

      // 1. LOBBY (classic_4)
      const lobbySnap = await readDebugState(page);
      assertLivingWorldBudgets(lobbySnap, `${vp.key}-lobby`, 'classic_4');
      console.log(
        `[LIVING-E2E] [${vp.key}-lobby] PASS — draws=${lobbySnap.dbg.drawCalls}/19, tris=${lobbySnap.dbg.triangles}/45000`,
      );

      if (vp.runMultiTs) {
        await verifyMultiTimestampLife(page, `${vp.key}-lobby`);
      } else {
        await captureAndReturnPng(page, `${vp.key}-lobby.png`);
      }

      if (vp.runOrbit) {
        for (const [orbitTag, yaw] of [
          ['orbit-left', -0.52],
          ['orbit-right', 0.52],
        ]) {
          await page.evaluate((y) => window.__CLASSICS_APP__?.setCameraOrbitAndZoom(y, 0.0, 1.0), yaw);
          await page.waitForTimeout(240);
          const orbitSnap = await readDebugState(page);
          assertLivingWorldBudgets(orbitSnap, `${vp.key}-lobby-${orbitTag}`, 'classic_4');
          await captureAndReturnPng(page, `${vp.key}-lobby-${orbitTag}.png`);
        }
        await page.evaluate(() => window.__CLASSICS_APP__?.resetCameraOrbitAndZoom());
        await page.waitForTimeout(200);
      }

      // 2. ACTIVE 4P CLASSIC_4 GAMEPLAY (3 live rivals + human hand on park_bench)
      await page.evaluate(async () => {
        await window.__CLASSICS_APP__?.startGame('crazy_eights', {
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'clover'],
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          seed: 11,
        });
        window.__CLASSICS_APP__?.setTableLayoutMode?.('classic_4');
      });
      await page.waitForFunction(
        () => document.getElementById('app')?.getAttribute('data-mode') === 'table',
        null,
        { timeout: 10000 },
      );
      await page.waitForTimeout(420);

      const active4pSnap = await readDebugState(page);
      assertLivingWorldBudgets(active4pSnap, `${vp.key}-active-4p`, 'classic_4');
      console.log(
        `[LIVING-E2E] [${vp.key}-active-4p] PASS — draws=${active4pSnap.dbg.drawCalls}/19, tris=${active4pSnap.dbg.triangles}/45000`,
      );
      if (vp.key === '1440x900') {
        await verifyMultiTimestampLife(page, `${vp.key}-active-4p`);
      } else {
        await captureAndReturnPng(page, `${vp.key}-active-4p.png`);
      }

      // 3. POKER_6MAX TABLE SHOWCASE (table mode: isLobby=false, SeatBack_Center + SeatBack_6MaxWings + TableLeaf_6Max)
      await page.evaluate(async () => {
        // Switch to a clean 2P table state so west/east classic busts aren't orphaned over hidden side chairs
        await window.__CLASSICS_APP__?.startGame('go_fish', {
          playerCount: 2,
          opponents: ['barnaby'],
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          seed: 17,
        });
        window.__CLASSICS_APP__?.setTableLayoutMode?.('poker_6max');
        window.__CLASSICS_APP__?.setCameraMode?.('eye_level');
      });
      await page.waitForTimeout(420);

      const pokerSnap = await readDebugState(page);
      assertLivingWorldBudgets(pokerSnap, `${vp.key}-poker-6max`, 'poker_6max');
      assertZeroClippingInBounds(pokerSnap, `${vp.key}-poker-6max`);
      console.log(
        `[LIVING-E2E] [${vp.key}-poker-6max] PASS — draws=${pokerSnap.dbg.drawCalls}/19, tris=${pokerSnap.dbg.triangles}/45000, 6-max bounds 0px clipped`,
      );
      await captureAndReturnPng(page, `${vp.key}-poker-6max.png`);

      if (vp.runOrbit) {
        for (const [orbitTag, yaw] of [
          ['orbit-left', -0.48],
          ['orbit-right', 0.48],
        ]) {
          await page.evaluate((y) => window.__CLASSICS_APP__?.setCameraOrbitAndZoom(y, 0.0, 1.0), yaw);
          await page.waitForTimeout(220);
          const orbitPokerSnap = await readDebugState(page);
          assertLivingWorldBudgets(orbitPokerSnap, `${vp.key}-poker-6max-${orbitTag}`, 'poker_6max');
          await captureAndReturnPng(page, `${vp.key}-poker-6max-${orbitTag}.png`);
        }
        await page.evaluate(() => window.__CLASSICS_APP__?.resetCameraOrbitAndZoom());
      }

      await ctx.close();
    }

    assert.deepEqual(errors, [], `Browser console/page/HTTP errors occurred:\n${errors.join('\n')}`);
    console.log(
      '[LIVING-E2E] PASS — All 4 viewports (1440x900, 1280x800, 390x844, 844x390), Lobby, Active 4P, poker_6max, multi-timestamp animation, orbital checks, <20 draws, <45k tris, and 0px clipping verified!',
    );
  } finally {
    await cleanup().catch(() => {});
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

run().catch((err) => {
  console.error('[LIVING-E2E] FAIL:', err);
  process.exit(1);
});
