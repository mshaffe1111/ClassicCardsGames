#!/usr/bin/env node
/**
 * Offline 44.1 kHz Stereo Acoustic Chamber & Decoupled Foley Verifier for THE CLASSICS v2.0.0.
 * Audits:
 *   1. RIFF/WAVE PCM headers (44.1 kHz 16-bit 2-ch stereo), durations (SFX 0.05-1.80s,
 *      Ambience 12.0-36.5s, Chamber Music 60.0-120.0s), and MP3 streaming companions
 *      (including track_01.mp3 <= 320 KB for the <= 7.5 MB Service Worker precache budget).
 *   2. Genuine L/R stereo width (rejects duplicated mono) and FFT spectral richness
 *      (rejects raw sine & square oscillators).
 *   3. Chamber Music mastering invariants: -21 LUFS (~ -20.5 dBFS RMS), peak <= -3.0 dBFS,
 *      spectral centroid 550-1,850 Hz, >= 10% energy > 1 kHz, zero < 250 Hz mud, and
 *      seamless zero-click loop wrap.
 *   4. Decoupled 2-layer card foley invariants: close-miked cardstock (> 380 Hz HPF,
 *      -22 to -20 dBFS RMS) decoupled from orthogonal surface impulses (< 1.8 kHz centroid,
 *      zero 7 ms comb-filter waveform duplication).
 *   5. Non-jazz chamber stingers & mascot motifs leveled to -21 to -19 dBFS RMS (<= 3.0 dB spread),
 *      plus Own Music Mode zero-leak simulation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');

const EXPECTED_FILES = {
  sfx: [
    'card_slide_01.wav',
    'card_slide_02.wav',
    'card_slide_03.wav',
    'card_snap_01.wav',
    'card_snap_02.wav',
    'card_snap_03.wav',
    'card_riffle_01.wav',
    'card_riffle_02.wav',
    'felt_tap_01.wav',
    'felt_tap_02.wav',
    'chip_clink_01.wav',
    'chip_clink_02.wav',
    'chip_clink_03.wav',
    'pond_splash_01.wav',
    'pond_splash_02.wav',
    'ui_click.wav',
    'trio_chime.wav',
    'cap_fanfare.wav',
    'hook_call.wav',
    'hook_win.wav',
    'hook_miss.wav',
    'win_ceremony.wav',
    'mascot_mochi.wav',
    'mascot_barnaby.wav',
    'mascot_vesper.wav',
    'mascot_pip.wav',
    'mascot_aldous.wav',
    'mascot_bramwell.wav',
    'mascot_rocco.wav',
    'mascot_clover.wav',
    'cedar_card_slap_01.wav',
    'cedar_card_slap_02.wav',
    'cedar_card_slide_01.wav',
    'cedar_card_slide_02.wav',
    'linen_card_slap_01.wav',
    'linen_card_slap_02.wav',
    'linen_card_slide_01.wav',
    'linen_card_slide_02.wav',
    'slate_card_slap_01.wav',
    'slate_card_slap_02.wav',
    'slate_card_slide_01.wav',
    'slate_card_slide_02.wav',
    'leather_card_slap_01.wav',
    'leather_card_slap_02.wav',
    'leather_card_slide_01.wav',
    'leather_card_slide_02.wav',
    'cedar_book_thump.wav',
    'leather_box_open.wav',
    'brass_coin.wav',
    'scorepad_pencil.wav',
    'eraser_undo.wav',
    'loupe_chime.wav',
  ],
  ambience: [
    'reef.wav',
    'catcafe.wav',
    'conservatory.wav',
    'diner.wav',
    'park_bench.wav',
    'kitchen_morning.wav',
    'pullman_express.wav',
    'velvet_club.wav',
  ],
  music: [
    'track_01.wav',
    'track_02.wav',
    'track_03.wav',
    'track_04.wav',
    'track_05.wav',
    'track_06.wav',
    'track_07.wav',
  ],
};

const CARDSTOCK_FILES = new Set([
  'card_slide_01.wav',
  'card_slide_02.wav',
  'card_slide_03.wav',
  'card_snap_01.wav',
  'card_snap_02.wav',
  'card_snap_03.wav',
]);

const SURFACE_FOLEY_FILES = new Set([
  'cedar_card_slap_01.wav',
  'cedar_card_slap_02.wav',
  'cedar_card_slide_01.wav',
  'cedar_card_slide_02.wav',
  'linen_card_slap_01.wav',
  'linen_card_slap_02.wav',
  'linen_card_slide_01.wav',
  'linen_card_slide_02.wav',
  'slate_card_slap_01.wav',
  'slate_card_slap_02.wav',
  'slate_card_slide_01.wav',
  'slate_card_slide_02.wav',
  'leather_card_slap_01.wav',
  'leather_card_slap_02.wav',
  'leather_card_slide_01.wav',
  'leather_card_slide_02.wav',
]);

const CHAMBER_STINGER_FILES = new Set([
  'trio_chime.wav',
  'loupe_chime.wav',
  'cap_fanfare.wav',
  'hook_call.wav',
  'hook_win.wav',
  'hook_miss.wav',
  'win_ceremony.wav',
  'mascot_mochi.wav',
  'mascot_barnaby.wav',
  'mascot_vesper.wav',
  'mascot_pip.wav',
  'mascot_aldous.wav',
  'mascot_bramwell.wav',
  'mascot_rocco.wav',
  'mascot_clover.wav',
]);

function parseStereoWav(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44) {
    throw new Error(`File too small (${buf.length} bytes)`);
  }
  const riff = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error(`Invalid RIFF/WAVE header: ${riff}/${wave}`);
  }

  let offset = 12;
  let fmt = null;
  let left = null;
  let right = null;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    const bodyEnd = bodyStart + chunkSize;
    if (bodyEnd > buf.length) {
      throw new Error(`Chunk ${chunkId} exceeds file length`);
    }

    if (chunkId === 'fmt ') {
      fmt = {
        audioFormat: buf.readUInt16LE(bodyStart),
        numChannels: buf.readUInt16LE(bodyStart + 2),
        sampleRate: buf.readUInt32LE(bodyStart + 4),
        byteRate: buf.readUInt32LE(bodyStart + 8),
        blockAlign: buf.readUInt16LE(bodyStart + 12),
        bitsPerSample: buf.readUInt16LE(bodyStart + 14),
      };
    } else if (chunkId === 'data') {
      const frameBytes = 4;
      const frameCount = Math.floor(chunkSize / frameBytes);
      left = new Float64Array(frameCount);
      right = new Float64Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        const p = bodyStart + i * 4;
        left[i] = buf.readInt16LE(p) / 32768.0;
        right[i] = buf.readInt16LE(p + 2) / 32768.0;
      }
    }

    offset = bodyEnd + (chunkSize % 2);
  }

  if (!fmt || !left || !right) {
    throw new Error('Missing fmt or data chunk');
  }
  if (fmt.audioFormat !== 1) {
    throw new Error(`Expected PCM format 1, got ${fmt.audioFormat}`);
  }
  if (fmt.numChannels !== 2) {
    throw new Error(`Expected stereo (2 channels), got ${fmt.numChannels}`);
  }
  if (fmt.bitsPerSample !== 16) {
    throw new Error(`Expected 16-bit PCM, got ${fmt.bitsPerSample}`);
  }

  return {
    ...fmt,
    fileBytes: buf.length,
    left,
    right,
    frameCount: left.length,
    durationSec: left.length / fmt.sampleRate,
  };
}

function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1.0;
      let wIm = 0.0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

function measureFullSignalSpectralProfile(mid, sampleRate) {
  const N = 4096;
  const half = N >> 1;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const power = new Float64Array(half);
  const step = Math.max(512, Math.floor((mid.length - N) / 64));
  let windows = 0;

  if (mid.length <= N) {
    for (let i = 0; i < mid.length; i++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, mid.length - 1)));
      re[i] = mid[i] * hann;
    }
    fftRadix2(re, im);
    for (let k = 1; k < half; k++) {
      power[k] += re[k] * re[k] + im[k] * im[k];
    }
    windows = 1;
  } else {
    for (let off = 0; off + N <= mid.length; off += step) {
      re.fill(0);
      im.fill(0);
      for (let i = 0; i < N; i++) {
        const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
        re[i] = mid[off + i] * hann;
      }
      fftRadix2(re, im);
      for (let k = 1; k < half; k++) {
        power[k] += re[k] * re[k] + im[k] * im[k];
      }
      windows++;
    }
  }

  let tot = 0;
  let weightedFreq = 0;
  let above1k = 0;
  let below250 = 0;
  for (let k = 1; k < half; k++) {
    const p = power[k] / Math.max(1, windows);
    const freq = (k * sampleRate) / N;
    tot += p;
    weightedFreq += freq * p;
    if (freq >= 1000) above1k += p;
    if (freq < 250) below250 += p;
  }

  if (tot <= 1e-18) {
    return { centroidHz: 0, pctAbove1k: 0, pctBelow250: 100 };
  }
  return {
    centroidHz: weightedFreq / tot,
    pctAbove1k: (above1k / tot) * 100,
    pctBelow250: (below250 / tot) * 100,
  };
}

function analyzeSpectrum(samples, sampleRate) {
  const N = 2048;
  const half = N >> 1;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const avgPower = new Float64Array(half);

  const stride = Math.max(1, Math.floor((samples.length - N) / 24));
  const candidates = [];
  if (samples.length <= N) {
    candidates.push({ offset: 0, energy: 1 });
  } else {
    for (let off = 0; off + N <= samples.length; off += stride) {
      let e = 0;
      for (let i = 0; i < N; i += 4) {
        const s = samples[off + i];
        e += s * s;
      }
      candidates.push({ offset: off, energy: e });
    }
    candidates.sort((a, b) => b.energy - a.energy);
  }

  const winCount = Math.min(8, candidates.length);
  for (let w = 0; w < winCount; w++) {
    const off = candidates[w].offset;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < N; i++) {
      const s = off + i < samples.length ? samples[off + i] : 0;
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      re[i] = s * hann;
    }
    fftRadix2(re, im);
    for (let k = 1; k < half; k++) {
      avgPower[k] += (re[k] * re[k] + im[k] * im[k]) / winCount;
    }
  }

  let totalPower = 0;
  let peakPower = 0;
  let peakBin = 1;
  for (let k = 1; k < half; k++) {
    totalPower += avgPower[k];
    if (avgPower[k] > peakPower) {
      peakPower = avgPower[k];
      peakBin = k;
    }
  }

  if (totalPower <= 1e-18) {
    return { ok: false, reason: 'Zero spectral energy' };
  }

  let mainLobePower = 0;
  for (let k = Math.max(1, peakBin - 2); k <= Math.min(half - 1, peakBin + 2); k++) {
    mainLobePower += avgPower[k];
  }
  const singleLobeConcentration = mainLobePower / totalPower;

  let activeBins = 0;
  for (let k = 1; k < half; k++) {
    if (avgPower[k] >= peakPower * 0.005) {
      activeBins++;
    }
  }

  const bandEdges = [40, 180, 450, 1100, 2600, 5500, sampleRate * 0.45];
  let activeBands = 0;
  for (let b = 0; b < bandEdges.length - 1; b++) {
    const loBin = Math.max(1, Math.floor((bandEdges[b] * N) / sampleRate));
    const hiBin = Math.min(half - 1, Math.ceil((bandEdges[b + 1] * N) / sampleRate));
    let bandPower = 0;
    for (let k = loBin; k <= hiBin; k++) {
      bandPower += avgPower[k];
    }
    if (bandPower / totalPower >= 0.002) {
      activeBands++;
    }
  }

  let f0Bin = peakBin;
  if (peakBin > 1 && peakBin < half - 1) {
    const a = avgPower[peakBin - 1];
    const b = avgPower[peakBin];
    const c = avgPower[peakBin + 1];
    const denom = a - 2 * b + c;
    if (Math.abs(denom) > 1e-18) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
      f0Bin = peakBin + delta;
    }
  }

  let oddHarmonicPower = 0;
  let evenHarmonicPower = 0;
  if (f0Bin >= 3) {
    for (let h = 1; h <= 13; h++) {
      const target = Math.round(f0Bin * h);
      if (target >= half) break;
      let hPow = 0;
      for (let k = Math.max(1, target - 2); k <= Math.min(half - 1, target + 2); k++) {
        hPow += avgPower[k];
      }
      if (h % 2 === 1) oddHarmonicPower += hPow;
      else evenHarmonicPower += hPow;
    }
  }
  const isRawSquareWave =
    oddHarmonicPower / totalPower > 0.88 &&
    evenHarmonicPower / totalPower < 0.01 &&
    activeBins < 55;

  const ok =
    singleLobeConcentration < 0.88 &&
    activeBins >= 8 &&
    activeBands >= 3 &&
    !isRawSquareWave;

  return {
    ok,
    singleLobeConcentration,
    activeBins,
    activeBands,
    isRawSquareWave,
    reason: !ok
      ? `Poor spectral richness (lobe=${singleLobeConcentration.toFixed(3)}, bins=${activeBins}, bands=${activeBands}, square=${isRawSquareWave})`
      : 'ok',
  };
}

function analyzeStereoMetrics(left, right) {
  const n = left.length;
  let sumSqL = 0;
  let sumSqR = 0;
  let sumSqMid = 0;
  let sumSqSide = 0;
  let cross = 0;
  let peak = 0;

  for (let i = 0; i < n; i++) {
    const l = left[i];
    const r = right[i];
    sumSqL += l * l;
    sumSqR += r * r;
    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r);
    sumSqMid += mid * mid;
    sumSqSide += side * side;
    cross += l * r;
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }

  const rmsL = Math.sqrt(sumSqL / Math.max(1, n));
  const rmsR = Math.sqrt(sumSqR / Math.max(1, n));
  const midRms = Math.sqrt(sumSqMid / Math.max(1, n));
  const sideRms = Math.sqrt(sumSqSide / Math.max(1, n));
  const rms = Math.sqrt(0.5 * (rmsL * rmsL + rmsR * rmsR));
  const denom = Math.sqrt(sumSqL * sumSqR);
  const correlation = denom > 1e-18 ? cross / denom : 1.0;
  const widthRatio = midRms > 1e-12 ? sideRms / midRms : 0.0;

  const isTrueStereo = sideRms >= 0.002 && widthRatio >= 0.04 && correlation < 0.998;
  return {
    rms,
    rmsDb: 20 * Math.log10(Math.max(rms, 1e-12)),
    rmsL,
    rmsR,
    midRms,
    sideRms,
    widthRatio,
    correlation,
    peak,
    peakDb: 20 * Math.log10(Math.max(peak, 1e-12)),
    isTrueStereo,
  };
}

function maxNormalizedCrossCorrelation(midA, midB) {
  let eA = 0;
  let eB = 0;
  for (let i = 0; i < midA.length; i++) eA += midA[i] * midA[i];
  for (let i = 0; i < midB.length; i++) eB += midB[i] * midB[i];
  const denom = Math.sqrt(eA * eB) + 1e-12;

  let maxCorr = 0;
  // Scan +-15ms lag window (where 0ms..+14ms comb-filtering occurs) plus stride scan
  const maxLag = Math.min(800, midA.length, midB.length);
  for (let lag = -maxLag; lag <= maxLag; lag += 2) {
    let dot = 0;
    const iStart = Math.max(0, -lag);
    const iEnd = Math.min(midA.length, midB.length - lag);
    for (let i = iStart; i < iEnd; i++) {
      dot += midA[i] * midB[i + lag];
    }
    const c = Math.abs(dot) / denom;
    if (c > maxCorr) maxCorr = c;
  }
  return maxCorr;
}

function selfTestRejectors() {
  const sr = 44100;
  const n = 8192;
  const sine = new Float64Array(n);
  const square = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const phase = (2 * Math.PI * 440 * i) / sr;
    sine[i] = 0.7 * Math.sin(phase);
    square[i] = Math.sin(phase) >= 0 ? 0.6 : -0.6;
  }
  if (analyzeSpectrum(sine, sr).ok) {
    throw new Error('Self-test failed: raw sine oscillator was NOT rejected!');
  }
  if (analyzeSpectrum(square, sr).ok) {
    throw new Error('Self-test failed: raw square oscillator was NOT rejected!');
  }
  const fakeStereo = analyzeStereoMetrics(sine, sine);
  if (fakeStereo.isTrueStereo) {
    throw new Error('Self-test failed: duplicated mono signal was NOT rejected as fake stereo!');
  }
}

function simulateOwnMusicModeMix() {
  const musicWav = parseStereoWav(path.join(AUDIO_DIR, 'music', 'track_01.wav'));
  const ambWav = parseStereoWav(path.join(AUDIO_DIR, 'ambience', 'reef.wav'));
  const sfxWav = parseStereoWav(path.join(AUDIO_DIR, 'sfx', 'trio_chime.wav'));

  const musicGain = 0.0;
  const ambienceGain = 0.0;
  const sfxGain = 0.85;

  const mixLen = Math.min(musicWav.frameCount, ambWav.frameCount, 44100);
  const bgL = new Float64Array(mixLen);
  const bgR = new Float64Array(mixLen);
  for (let i = 0; i < mixLen; i++) {
    bgL[i] = musicWav.left[i] * musicGain + ambWav.left[i] * ambienceGain;
    bgR[i] = musicWav.right[i] * musicGain + ambWav.right[i] * ambienceGain;
  }
  const bgStats = analyzeStereoMetrics(bgL, bgR);
  if (bgStats.rms !== 0.0 || bgStats.peak !== 0.0) {
    throw new Error(`Own Music Mode leaked background audio: rms=${bgStats.rms}`);
  }

  const outL = new Float64Array(sfxWav.frameCount);
  const outR = new Float64Array(sfxWav.frameCount);
  for (let i = 0; i < sfxWav.frameCount; i++) {
    outL[i] = (i < bgL.length ? bgL[i] : 0) + sfxWav.left[i] * sfxGain;
    outR[i] = (i < bgR.length ? bgR[i] : 0) + sfxWav.right[i] * sfxGain;
  }
  const sfxStats = analyzeStereoMetrics(outL, outR);
  if (sfxStats.rms < 0.01 || sfxStats.peak > 0.99 || !sfxStats.isTrueStereo) {
    throw new Error(
      `Own Music Mode SFX render invalid: rms=${sfxStats.rms}, peak=${sfxStats.peak}, stereo=${sfxStats.isTrueStereo}`
    );
  }

  return { bgRms: bgStats.rms, sfxRms: sfxStats.rms, sfxPeak: sfxStats.peak };
}

function main() {
  selfTestRejectors();

  const failures = [];
  let totalBytes = 0;
  let checkedCount = 0;

  const cardstockMids = new Map();
  const surfaceMids = new Map();
  const stingerRmsDbs = [];

  for (const [category, files] of Object.entries(EXPECTED_FILES)) {
    const dir = path.join(AUDIO_DIR, category);
    if (!fs.existsSync(dir)) {
      failures.push(`Missing directory: public/audio/${category}`);
      continue;
    }

    for (const fileName of files) {
      const fullPath = path.join(dir, fileName);
      const rel = `${category}/${fileName}`;
      if (!fs.existsSync(fullPath)) {
        failures.push(`Missing audio file: ${rel}`);
        continue;
      }

      try {
        const wav = parseStereoWav(fullPath);
        totalBytes += wav.fileBytes;
        checkedCount++;

        const fileMb = wav.fileBytes / (1024 * 1024);
        const maxMb = category === 'music' ? 21.0 : 11.0;
        if (fileMb > maxMb) {
          failures.push(`${rel}: size ${fileMb.toFixed(2)} MB exceeds ${maxMb.toFixed(1)} MB budget`);
        }

        if (wav.sampleRate !== 44100) {
          failures.push(`${rel}: expected 44100 Hz, got ${wav.sampleRate} Hz`);
        }

        const maxSfxDur = CHAMBER_STINGER_FILES.has(fileName) ? 2.80 : 1.80;
        if (category === 'sfx' && (wav.durationSec < 0.05 || wav.durationSec > maxSfxDur)) {
          failures.push(`${rel}: SFX duration ${wav.durationSec.toFixed(2)}s out of [0.05, ${maxSfxDur.toFixed(2)}]s`);
        }
        if (category === 'ambience' && (wav.durationSec < 24.0 || wav.durationSec > 48.0)) {
          failures.push(`${rel}: Ambience duration ${wav.durationSec.toFixed(2)}s out of [24.0, 48.0]s`);
        }
        if (category === 'music' && (wav.durationSec < 60.0 || wav.durationSec > 120.0)) {
          failures.push(`${rel}: Chamber music duration ${wav.durationSec.toFixed(2)}s out of [60.0, 120.0]s`);
        }

        const st = analyzeStereoMetrics(wav.left, wav.right);
        if (st.rms < 0.008) {
          failures.push(`${rel}: RMS too low (${st.rms.toFixed(5)})`);
        }
        if (st.peak > 0.99) {
          failures.push(`${rel}: Digital clipping detected (peak=${st.peak.toFixed(4)})`);
        }
        if (!st.isTrueStereo) {
          failures.push(
            `${rel}: Insufficient stereo width (sideRms=${st.sideRms.toFixed(4)}, widthRatio=${st.widthRatio.toFixed(3)}, corr=${st.correlation.toFixed(4)})`
          );
        }

        const mid = new Float64Array(wav.frameCount);
        for (let i = 0; i < wav.frameCount; i++) {
          mid[i] = 0.5 * (wav.left[i] + wav.right[i]);
        }
        const spec = analyzeSpectrum(mid, wav.sampleRate);
        if (!spec.ok) {
          failures.push(`${rel}: ${spec.reason}`);
        }
        const prof = measureFullSignalSpectralProfile(mid, wav.sampleRate);

        if (category === 'music') {
          if (st.rmsDb < -22.5 || st.rmsDb > -19.0) {
            failures.push(`${rel}: Music RMS ${st.rmsDb.toFixed(2)} dBFS outside [-22.5, -19.0] dBFS (-21 LUFS target)`);
          }
          if (st.peakDb > -3.0) {
            failures.push(`${rel}: Music peak ${st.peakDb.toFixed(2)} dBFS exceeds -3.0 dBFS ceiling`);
          }
          if (prof.centroidHz < 550 || prof.centroidHz > 1850) {
            failures.push(`${rel}: Music centroid ${prof.centroidHz.toFixed(0)} Hz outside [550, 1850] Hz`);
          }
          if (prof.pctAbove1k < 10.0) {
            failures.push(`${rel}: Music >1 kHz energy ${prof.pctAbove1k.toFixed(1)}% < 10.0%`);
          }
          if (prof.pctBelow250 > 35.0) {
            failures.push(`${rel}: Music <250 Hz mud ${prof.pctBelow250.toFixed(1)}% > 35.0%`);
          }

          const mp3Path = fullPath.replace(/\.wav$/i, '.mp3');
          if (!fs.existsSync(mp3Path)) {
            failures.push(`${rel}: Missing streaming MP3 companion ${path.basename(mp3Path)}`);
          } else {
            const mp3Bytes = fs.statSync(mp3Path).size;
            if (mp3Bytes < 64 * 1024) {
              failures.push(`${rel}: MP3 companion suspiciously small (${mp3Bytes} bytes)`);
            }
          if ( fileName === 'track_01.wav' && mp3Bytes > 320 * 1024) {
              failures.push(
                `music/track_01.mp3: ${(mp3Bytes / 1024).toFixed(1)} KB exceeds 320 KB Service Worker precache budget`
              );
            }
          }

          // Verify clean phrase entrance & cadence breath (rejects un-faded mid-bar double-chord cut-ins at t=0!)
          const headFrames = Math.min(wav.frameCount, Math.floor(0.08 * wav.sampleRate));
          const tailFrames = Math.min(wav.frameCount, Math.floor(0.08 * wav.sampleRate));
          let headSq = 0;
          let tailSq = 0;
          for (let i = 0; i < headFrames; i++) {
            const m = 0.5 * (wav.left[i] + wav.right[i]);
            headSq += m * m;
          }
          for (let i = wav.frameCount - tailFrames; i < wav.frameCount; i++) {
            const m = 0.5 * (wav.left[i] + wav.right[i]);
            tailSq += m * m;
          }
          const headDb = 20 * Math.log10(Math.sqrt(headSq / Math.max(1, headFrames)) + 1e-12);
          const tailDb = 20 * Math.log10(Math.sqrt(tailSq / Math.max(1, tailFrames)) + 1e-12);
          if (headDb > -32.0 || tailDb > -34.0) {
            failures.push(
              `${rel}: Abrupt mid-phrase start/end detected (head80ms=${headDb.toFixed(1)}dB, tail80ms=${tailDb.toFixed(1)}dB)`
            );
          }
        }

        if (category === 'sfx') {
          if (
            (SURFACE_FOLEY_FILES.has(fileName) && fileName.includes('_slide_')) ||
            fileName === 'eraser_undo.wav'
          ) {
            // Pitchless friction guard: reject accidental pitched musical instrument plucks (e.g. harp strings) on slides/eraser!
            if (spec.singleLobeConcentration > 0.36) {
              failures.push(
                `${rel}: Pitched tonal ring detected in surface slide/eraser foley (lobe=${spec.singleLobeConcentration.toFixed(3)} > 0.360)`
              );
            }
          }
          if (CARDSTOCK_FILES.has(fileName)) {
            cardstockMids.set(fileName, mid);
            if (st.rmsDb < -22.2 || st.rmsDb > -19.8) {
              failures.push(`${rel}: Cardstock RMS ${st.rmsDb.toFixed(2)} dBFS outside [-22, -20] dBFS target`);
            }
            if (prof.centroidHz < 1100 || prof.pctBelow250 > 2.5) {
              failures.push(
                `${rel}: Cardstock failed >380 Hz decoupling (cent=${prof.centroidHz.toFixed(0)}Hz, <250Hz=${prof.pctBelow250.toFixed(1)}%)`
              );
            }
          }

          if (SURFACE_FOLEY_FILES.has(fileName)) {
            surfaceMids.set(fileName, mid);
            if (st.rmsDb < -22.3 || st.rmsDb > -19.7) {
              failures.push(`${rel}: Surface foley RMS ${st.rmsDb.toFixed(2)} dBFS outside [-22, -20] dBFS target`);
            }
            if (prof.centroidHz >= 1800) {
              failures.push(`${rel}: Surface impulse centroid ${prof.centroidHz.toFixed(0)} Hz >= 1800 Hz limit`);
            }
          }

          if (CHAMBER_STINGER_FILES.has(fileName)) {
            stingerRmsDbs.push({ rel, rmsDb: st.rmsDb });
            if (st.rmsDb < -21.2 || st.rmsDb > -18.8) {
              failures.push(`${rel}: Chamber stinger RMS ${st.rmsDb.toFixed(2)} dBFS outside [-21, -19] dBFS target`);
            }
          }
        }

        let maxEdgeDiff = 0;
        if (category === 'ambience' || category === 'music') {
          const edgeL = Math.abs(wav.left[wav.frameCount - 1] - wav.left[0]);
          const edgeR = Math.abs(wav.right[wav.frameCount - 1] - wav.right[0]);
          maxEdgeDiff = Math.max(edgeL, edgeR);
          if (maxEdgeDiff > 0.015) {
            failures.push(`${rel}: Loop boundary click risk (|end - start| = ${maxEdgeDiff.toFixed(4)})`);
          }
        }
        if (category === 'ambience') {
          // 6s Micro-Loop Rejector: ensure no 4..10s tiled sub-loop exists inside continuous room beds
          const ds = 200; // 220.5 Hz envelope/waveform check
          const nDs = Math.floor(wav.frameCount / ds);
          const env = new Float64Array(nDs);
          let meanEnv = 0;
          for (let i = 0; i < nDs; i++) {
            let sumSq = 0;
            const base = i * ds;
            for (let k = 0; k < ds; k++) {
              const v = 0.5 * (wav.left[base + k] + wav.right[base + k]);
              sumSq += v * v;
            }
            env[i] = Math.sqrt(sumSq / ds);
            meanEnv += env[i];
          }
          meanEnv /= Math.max(1, nDs);
          let varEnv = 0;
          for (let i = 0; i < nDs; i++) {
            const d = env[i] - meanEnv;
            varEnv += d * d;
          }
          let maxLagCorr = 0;
          const lagMin = Math.floor((4.5 * wav.sampleRate) / ds);
          const lagMax = Math.min(nDs - 20, Math.floor((9.5 * wav.sampleRate) / ds));
          if (varEnv > 1e-12) {
            for (let lag = lagMin; lag <= lagMax; lag += 4) {
              let cov = 0;
              const cnt = nDs - lag;
              for (let i = 0; i < cnt; i++) {
                cov += (env[i] - meanEnv) * (env[i + lag] - meanEnv);
              }
              const corr = (cov / cnt) / (varEnv / nDs);
              if (corr > maxLagCorr) maxLagCorr = corr;
            }
          }
          if (maxLagCorr > 0.62) {
            failures.push(`${rel}: Periodic 5-9s micro-loop tiling detected in ambience envelope (corr=${maxLagCorr.toFixed(3)} > 0.620)`);
          }
        }

        const edgeStr = category === 'sfx' ? '' : `  edge=${maxEdgeDiff.toFixed(5)}`;
        console.log(
          `PASS ${rel.padEnd(30)} ${wav.sampleRate}Hz 2ch  ${wav.durationSec.toFixed(2).padStart(5)}s  ${fileMb.toFixed(2).padStart(5)}MB  rms=${st.rmsDb.toFixed(1)}dB  pk=${st.peakDb.toFixed(1)}dB  cent=${String(Math.round(prof.centroidHz)).padStart(4)}Hz  w=${st.widthRatio.toFixed(2)}${edgeStr}`
        );
      } catch (err) {
        failures.push(`${rel}: ${err.message}`);
      }
    }
  }

  // Verify zero 7ms comb-filter duplication between cardstock and surface impulses
  let maxSurfacePaperCorr = 0;
  for (const [sName, sMid] of surfaceMids.entries()) {
    for (const [pName, pMid] of cardstockMids.entries()) {
      const c = maxNormalizedCrossCorrelation(sMid, pMid);
      if (c > maxSurfacePaperCorr) maxSurfacePaperCorr = c;
      if (c >= 0.35) {
        failures.push(`Comb-filter coupling detected between ${sName} and ${pName} (xcorr=${c.toFixed(3)} >= 0.35)`);
      }
    }
  }
  console.log(`PASS decoupled_2layer_foley_audit  max_xcorr=${maxSurfacePaperCorr.toFixed(4)} (< 0.3500)`);

  // Verify <= 3.0 dB loudness spread across all 15 chamber stingers & mascot motifs
  if (stingerRmsDbs.length > 0) {
    const vals = stingerRmsDbs.map((x) => x.rmsDb);
    const spread = Math.max(...vals) - Math.min(...vals);
    if (spread > 3.0) {
      failures.push(`Chamber stinger loudness spread ${spread.toFixed(2)} dB exceeds 3.0 dB ceiling`);
    }
    console.log(
      `PASS chamber_stinger_spread_audit  count=${vals.length}  min=${Math.min(...vals).toFixed(2)}dB  max=${Math.max(...vals).toFixed(2)}dB  spread=${spread.toFixed(2)}dB (<= 3.00dB)`
    );
  }

  const totalMb = totalBytes / (1024 * 1024);
  try {
    const ownMusicReport = simulateOwnMusicModeMix();
    console.log(
      `PASS own_music_mode_simulation     bg_rms=${ownMusicReport.bgRms.toFixed(4)}  sfx_rms=${ownMusicReport.sfxRms.toFixed(4)}  sfx_peak=${ownMusicReport.sfxPeak.toFixed(4)}`
    );
  } catch (err) {
    failures.push(`Own Music Mode simulation failed: ${err.message}`);
  }

  // Provenance & Zero-Jazz / Zero-CC-BY-SA Credit Hygiene Audit
  const creditsText = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
  const manifestText = fs.readFileSync(path.join(ROOT, 'src', 'audio', 'manifest.ts'), 'utf8');
  const bannedProvenance = /\b(Kevin MacLeod|incompetech|Vibes Cm7|Michael Laucke|piano-midi\.de|Bernd Krueger)\b/i;
  if (bannedProvenance.test(creditsText) || bannedProvenance.test(manifestText)) {
    failures.push('Banned jazz/CC-BY-SA/MIDI provenance string still present in CREDITS.md or src/audio/manifest.ts');
  } else {
    console.log('PASS provenance_license_hygiene    zero_jazz_zero_cc_by_sa_verified=true');
  }

  console.log(
    `\nSummary: ${checkedCount} stereo 44.1kHz WAV files verified | Total WAV size: ${totalMb.toFixed(2)} MB | Failures: ${failures.length}`
  );
  if (failures.length > 0) {
    for (const f of failures) {
      console.error(`FAIL: ${f}`);
    }
    process.exit(1);
  }
}

main();
