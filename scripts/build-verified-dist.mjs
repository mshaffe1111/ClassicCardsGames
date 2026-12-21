#!/usr/bin/env node
/**
 * Bit-Exact Atomic Production Build & Post-Build Parity Gate (`scripts/build-verified-dist.mjs`).
 * Prevents mid-build parallel write races (0-byte WebPs or stale audio MP3s in dist/) forever:
 *   1) Waits until public/ has ZERO *.tmp* files and ZERO 0-byte media files (excluding .nojekyll).
 *   2) Verifies `tsc --noEmit` exits 0.
 *   3) Runs `npm run build` (vite build + stamp-version.mjs).
 *   4) Audits 100% of dist/ for 0-byte files AND SHA-256 bit-exact parity against public/{audio,art,models,textures}/.
 *      If a parallel asset write raced mid-build, automatically retries cleanly once until 0 mismatches!
 */
import { execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const PARITY_DIRS = ['audio', 'art', 'models', 'textures'];

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else if (ent.isFile()) out.push(full);
  }
  return out;
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function findPublicInFlight() {
  const files = walkFiles(PUBLIC_DIR);
  const bad = [];
  for (const f of files) {
    const base = path.basename(f);
    if (base === '.nojekyll') continue;
    const st = fs.statSync(f);
    if (st.size === 0 || /\.tmp/i.test(base)) {
      bad.push(path.relative(ROOT, f));
    }
  }
  return bad;
}

function auditDistParity() {
  const distFiles = walkFiles(DIST_DIR);
  const zeroDist = [];
  for (const f of distFiles) {
    const base = path.basename(f);
    if (base === '.nojekyll') continue;
    if (fs.statSync(f).size === 0) zeroDist.push(path.relative(ROOT, f));
  }
  const mismatches = [];
  let checked = 0;
  for (const sub of PARITY_DIRS) {
    const pubSub = path.join(PUBLIC_DIR, sub);
    for (const pf of walkFiles(pubSub)) {
      const base = path.basename(pf);
      if (/\.tmp/i.test(base) || base === '.nojekyll') continue;
      const rel = path.relative(PUBLIC_DIR, pf);
      const df = path.join(DIST_DIR, rel);
      checked += 1;
      if (!fs.existsSync(df)) {
        mismatches.push(`MISSING:${rel}`);
        continue;
      }
      if (fs.statSync(pf).size !== fs.statSync(df).size || sha256(pf) !== sha256(df)) {
        mismatches.push(`HASH:${rel}`);
      }
    }
  }
  return { zeroDist, mismatches, checked };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    for (let w = 0; w < 15; w += 1) {
      const inflight = findPublicInFlight();
      if (inflight.length === 0) break;
      console.log(`[build-verified-dist] waiting for in-flight public/ writes (${inflight.length}): ${inflight.slice(0, 4).join(', ')}`);
      await sleep(2000);
    }
    const stillInflight = findPublicInFlight();
    if (stillInflight.length > 0) {
      console.error(`[build-verified-dist] ABORT: in-flight/0-byte public/ files: ${stillInflight.join(', ')}`);
      process.exit(1);
    }

    console.log(`[build-verified-dist] Attempt ${attempt}/${maxAttempts}: running tsc --noEmit...`);
    execSync('npx.cmd tsc --noEmit', { stdio: 'inherit', cwd: ROOT });

    console.log(`[build-verified-dist] Attempt ${attempt}/${maxAttempts}: running npm run build...`);
    execSync('npm.cmd run build', { stdio: 'inherit', cwd: ROOT });

    const { zeroDist, mismatches, checked } = auditDistParity();
    if (zeroDist.length === 0 && mismatches.length === 0) {
      const ver = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'version.json'), 'utf8'));
      console.log(
        `DIST_VERIFIED_BIT_EXACT=PASS buildId=${ver.buildId} checkedAssets=${checked} zeroDist=0 sha256Mismatches=0`,
      );
      process.exit(0);
    }
    console.warn(
      `[build-verified-dist] Post-build parity race detected on attempt ${attempt}: zeroDist=${zeroDist.length} mismatches=${mismatches.length} (${[...zeroDist, ...mismatches].slice(0, 6).join(', ')})`,
    );
    if (attempt === maxAttempts) {
      console.error('[build-verified-dist] FAIL: dist/ parity still mismatched after retries.');
      process.exit(1);
    }
    await sleep(2500);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
