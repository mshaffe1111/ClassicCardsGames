import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const BLENDER_EXE =
  process.env.BLENDER_EXE ||
  "C:\\Users\\mshaf\\AppData\\Local\\Microsoft\\WindowsApps\\BlenderFoundation.Blender_ppwjx1n5r4v9t\\blender-launcher.exe";

const BUILD_DIR = path.join(REPO_ROOT, "assets-build", "blender");
const MODELS_DIR = path.join(REPO_ROOT, "public", "models");
const SRC_DIR = path.join(REPO_ROOT, "blender", "src");

const EXPECTED_BLENDS = [
  "shared_props.blend",
  "world_reef.blend",
  "world_catcafe.blend",
  "world_conservatory.blend",
  "world_diner.blend",
];

const EXPECTED_GLBS = [
  "parlor_table.glb",
  "card_rack.glb",
  "clay_chips.glb",
  "pond_tray.glb",
  "card_deck.glb",
  "world_reef.glb",
  "world_catcafe.glb",
  "world_conservatory.glb",
  "world_diner.glb",
];

function cleanOldSentinels() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  for (const entry of fs.readdirSync(BUILD_DIR)) {
    if (entry.endsWith(".log") || entry.endsWith(".done.json")) {
      fs.rmSync(path.join(BUILD_DIR, entry), { force: true });
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runBlenderJob(scriptName, jobName, runId, timeoutMs = 180000) {
  const scriptPath = path.join(REPO_ROOT, "blender", scriptName);
  const donePath = path.join(BUILD_DIR, `${jobName}.done.json`);
  const logPath = path.join(BUILD_DIR, `${jobName}.log`);

  console.log(`[build:blender] Launching ${scriptName} (job=${jobName}, runId=${runId})...`);
  const child = spawn(
    BLENDER_EXE,
    ["--background", "--python", scriptPath, "--", "--run-id", runId],
    {
      cwd: REPO_ROOT,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }
  );
  child.unref();

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(donePath)) {
      try {
        const raw = fs.readFileSync(donePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed.runId === runId) {
          const logText = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : "";
          if (parsed.status !== "ok") {
            console.error(`[build:blender] Job '${jobName}' failed:\n${parsed.error || logText}`);
            throw new Error(`Blender job '${jobName}' returned error status.`);
          }
          console.log(`[build:blender] Job '${jobName}' OK.`);
          return parsed;
        }
      } catch (err) {
        if (err instanceof SyntaxError) {
          // File might still be flushing; keep polling
        } else {
          throw err;
        }
      }
    }
    await sleep(400);
  }

  throw new Error(`Blender job '${jobName}' timed out after ${timeoutMs / 1000}s waiting for ${donePath}`);
}

function resolveGltfValidator() {
  const localBin = path.join(REPO_ROOT, "node_modules", ".bin", "gltf-transform.cmd");
  if (fs.existsSync(localBin)) {
    return { cmd: localBin, baseArgs: ["validate"] };
  }
  const probe = spawnSync("gltf-transform.cmd", ["--version"], { encoding: "utf8", shell: true });
  if (probe.status === 0) {
    return { cmd: "gltf-transform.cmd", baseArgs: ["validate"] };
  }
  return { cmd: "npx.cmd", baseArgs: ["--no-install", "@gltf-transform/cli", "validate"] };
}

function validateAllGlbs() {
  const validator = resolveGltfValidator();
  console.log(`[build:blender] Validating ${EXPECTED_GLBS.length} GLBs using ${validator.cmd}...`);
  for (const file of EXPECTED_GLBS) {
    const full = path.join(MODELS_DIR, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing exported GLB: ${full}`);
    }
    const res = spawnSync(validator.cmd, [...validator.baseArgs, full], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      shell: true,
    });
    if (res.status !== 0) {
      throw new Error(`GLB validation failed for ${file}:\n${res.stdout}\n${res.stderr}`);
    }
    console.log(`  [PASS] ${file} (${fs.statSync(full).size} bytes)`);
  }
}

function verifyMetadataAndBlends() {
  for (const b of EXPECTED_BLENDS) {
    const full = path.join(SRC_DIR, b);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing Blender source file: ${full}`);
    }
  }
  const metricsPath = path.join(MODELS_DIR, "rack_metrics.json");
  if (!fs.existsSync(metricsPath)) {
    throw new Error(`Missing rack_metrics.json at ${metricsPath}`);
  }
  const metrics = JSON.parse(fs.readFileSync(metricsPath, "utf8"));
  if (typeof metrics.usableWidth !== "number" || metrics.usableWidth < 0.72) {
    throw new Error(`rack_metrics.json usableWidth (${metrics.usableWidth}) must be >= 0.72m`);
  }
  if (metrics.maxNominalSlots !== 9) {
    throw new Error(`rack_metrics.json maxNominalSlots must be 9, got ${metrics.maxNominalSlots}`);
  }
  console.log("[build:blender] Verified .blend files and rack_metrics.json:", metrics);
}

async function main() {
  cleanOldSentinels();
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  await runBlenderJob("build_shared_props.py", "shared_props", runId);
  await runBlenderJob("build_worlds.py", "worlds", runId);

  verifyMetadataAndBlends();
  validateAllGlbs();
  console.log("[build:blender] All Blender 3D builds and GLB validations passed (public/art/** untouched).");
}

main().catch((err) => {
  console.error("[build:blender] FATAL:", err);
  process.exit(1);
});
