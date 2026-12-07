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

function main() {
  const pkg = readJsonSafe(path.join(ROOT, 'package.json')) ?? { version: '1.0.0-gold' };
  const distDir = path.join(ROOT, 'dist');
  const distVersionPath = path.join(distDir, 'version.json');
  const publicVersionPath = path.join(ROOT, 'public', 'version.json');

  const existingDist = readJsonSafe(distVersionPath);
  const existingPublic = readJsonSafe(publicVersionPath);

  const buildId =
    process.env.APP_BUILD_ID ||
    (existingDist?.buildId && existingDist.buildId !== 'dev-local' ? existingDist.buildId : null) ||
    (existingPublic?.buildId && existingPublic.buildId !== 'dev-local' ? existingPublic.buildId : null) ||
    generateBuildId();

  const payload = {
    buildId,
    version: pkg.version ?? '1.0.0-gold',
    builtAt: new Date().toISOString(),
  };

  if (!fs.existsSync(distDir)) {
    fs.mkdirSync(distDir, { recursive: true });
  }
  fs.writeFileSync(distVersionPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`[stamp-version] Stamped ${distVersionPath}: buildId=${payload.buildId} version=${payload.version}`);
}

main();
