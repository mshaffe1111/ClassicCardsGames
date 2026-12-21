import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function generateBuildId() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    '-',
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
  ].join('');
  return `${stamp}-g4`;
}

function writeFileWithRetry(filePath, content, maxAttempts = 8) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.writeFileSync(filePath, content, 'utf8');
      return;
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      const waitUntil = Date.now() + attempt * 120;
      while (Date.now() < waitUntil) {
        // brief synchronous backoff for transient Windows reader locks
      }
    }
  }
}

function main() {
  const pkg = readJsonSafe(path.join(ROOT, 'package.json')) ?? { version: '2.0.0' };
  const distDir = path.join(ROOT, 'dist');
  const distVersionPath = path.join(distDir, 'version.json');
  const publicVersionPath = path.join(ROOT, 'public', 'version.json');

  const assetsDir = path.join(distDir, 'assets');
  const indexJsName = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f))
    : null;
  const indexJsSrc = indexJsName
    ? fs.readFileSync(path.join(assetsDir, indexJsName), 'utf8')
    : '';
  const compiledMatch = indexJsSrc.match(/\b(20\d{6}-\d{6}-g4)\b/);
  const compiledBuildId = compiledMatch ? compiledMatch[1] : null;

  const existingDist = readJsonSafe(distVersionPath);
  const existingPublic = readJsonSafe(publicVersionPath);

  const buildId =
    compiledBuildId ||
    process.env.APP_BUILD_ID ||
    (existingDist?.buildId && existingDist.buildId !== 'dev-local' ? existingDist.buildId : null) ||
    (existingPublic?.buildId && existingPublic.buildId !== 'dev-local' ? existingPublic.buildId : null) ||
    generateBuildId();

  const payload = {
    buildId,
    version: pkg.version ?? '2.0.0',
    builtAt: new Date().toISOString(),
  };

  if (!fs.existsSync(distDir)) {
    fs.mkdirSync(distDir, { recursive: true });
  }
  writeFileWithRetry(distVersionPath, `${JSON.stringify(payload, null, 2)}\n`);

  // [BUG-RA-P0-01] Hard fail-closed buildId parity invariant (prevents infinite PWA reload loops!)
  if (indexJsSrc && !indexJsSrc.includes(payload.buildId)) {
    console.error(
      `[stamp-version] FATAL PARITY MISMATCH: dist/version.json buildId=${payload.buildId} not found in dist/assets/${indexJsName}`,
    );
    process.exit(1);
  }
  const swPath = path.join(distDir, 'sw.js');
  if (fs.existsSync(swPath)) {
    const swSrc = fs.readFileSync(swPath, 'utf8');
    if (swSrc.includes('classics-parlor-assets-') && !swSrc.includes(`classics-parlor-assets-${payload.buildId}`)) {
      console.error(
        `[stamp-version] FATAL PARITY MISMATCH: dist/sw.js cache name does not match buildId=${payload.buildId}`,
      );
      process.exit(1);
    }
  }
  // Sync public/version.json cleanly after dist/ passes parity so dev/local stays aligned too
  writeFileWithRetry(publicVersionPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(
    `[stamp-version] Stamped & parity-verified ${distVersionPath}: buildId=${payload.buildId} version=${payload.version} (index=${indexJsName ?? 'none'})`,
  );
}

main();
