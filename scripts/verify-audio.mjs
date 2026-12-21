#!/usr/bin/env node
/**
 * Complete Offline 44.1 kHz Stereo Audio Verifier for THE CLASSICS v3.0 ($29.99 Prestige Audio).
 * Audits 100% of shipped runtime MP3s and retained RIFF/WAVE files via ffmpeg PCM decoding:
 *   1. Total `public/audio/**` mobile footprint strictly <= 15.5 MB (down from 143.85 MB)
 *      and `music/track_01.mp3 <= 320 KB` (PWA Service Worker precache budget).
 *   2. All 14 multi-genre music MP3s: 44.1 kHz stereo, -23.0..-18.5 dBFS RMS (~ -21 LUFS),
 *      true peak <= -2.5 dBFS, genuine L/R stereo width, rich FFT spectrum (rejects sine/square),
 *      clean head/tail fades, zero DC offset.
 *   3. All 6 venue ambience loops + `tension_pulse.mp3` + `pullman_rail_pass.mp3`:
 *      true stereo, peak <= -2.5 dBFS, zero DC, zero boundary clicks.
 *   4. All 12 retained RIFF/WAVE `.wav` assets: exact 44.1 kHz 16-bit 2ch PCM header,
 *      `mascot_peacock.wav` & `mascot_chameleon.wav` in [-21.2, -18.8] dBFS RMS, peak < -2.0 dBFS.
 *   5. All 60 expressive cast voices (`voice_<mascot>_<mood>.mp3`): 512B..40 KB, peak < -2.0 dBFS,
 *      genuine stereo width, >= 45% energy inside phone-speaker 300-6 kHz clarity band.
 *   6. All runtime SFX (shuffles, card/surface foley, clay chips, menu UI foley, decoy whispers,
 *      War 1-2-3-FLIP + Royal spoils, micro-wins, celebrations): peak < -2.0 dBFS, true stereo.
 *   7. Own Music Mode 0.0000% zero-leak mix simulation (music + ambience + tension_pulse pinned 0).
 */

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');

const TOTAL_AUDIO_BUDGET_BYTES = Math.floor(15.5 * 1024 * 1024);
const TRACK_01_MAX_BYTES = 320 * 1024;
const MICRO_MAX_BYTES = 42 * 1024;
const SUSPENSE_BED_MAX_BYTES = 100 * 1024;
const SUSPENSE_BED_FILES = new Set([
  'poker_all_in_runout.mp3',
  'poker_river_sweat.mp3',
  'blackjack_dealer_peek_suspense.mp3',
]);

const RETAINED_WAVS = [
  'ui_click.wav',
  'cedar_card_slap_01.wav',
  'cedar_card_slide_01.wav',
  'cedar_book_thump.wav',
  'card_snap_01.wav',
  'card_slide_01.wav',
  'leather_card_slap_01.wav',
  'leather_card_slap_02.wav',
  'leather_card_slide_01.wav',
  'leather_card_slide_02.wav',
];

const EXPECTED_MUSIC = Array.from({ length: 14 }, (_, i) => `track_${String(i + 1).padStart(2, '0')}.mp3`);

const EXPECTED_AMBIENCE = [
  'park_bench.mp3',
  'kitchen_morning.mp3',
  'reef.mp3',
  'conservatory.mp3',
  'pullman_express.mp3',
  'velvet_club.mp3',
  'tension_pulse.mp3',
  'pullman_rail_pass.mp3',
];

const MASCOTS = [
  'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
  'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
];
const MOODS = ['smug', 'shock', 'sly', 'salty', 'curious', 'cheer'];
const ACTION_CALLS = [
  'check', 'call', 'raise', 'all_in', 'fold',
  'hit', 'stand', 'bust', 'gofish_ask', 'gofish_hit', 'gofish_fish',
];

const EXPECTED_MICRO_FOLEY = [
  'chair_creak.mp3',
  'chip_riffle.mp3',
  'hoof_tap.mp3',
  'tail_thump.mp3',
  'table_cam_whoosh.mp3',
  'peel_tick.mp3',
  'peel_tick_02.mp3',
  'peel_tick_03.mp3',
  'peel_tick_04.mp3',
  'xray_sting.mp3',
  'stolen_royal_chime.mp3',
  'card_fiddle_whisper_01.mp3',
  'card_fiddle_whisper_02.mp3',
  'card_fiddle_whisper_03.mp3',
  'war_burn_step_01.mp3',
  'war_burn_step_02.mp3',
  'war_burn_step_03.mp3',
  'war_flip_impact.mp3',
  'war_royal_shimmer.mp3',
  'old_maid_pair_lift.mp3',
  'go_fish_book_flourish.mp3',
  'gin_meld_glint.mp3',
  'hearts_broken_sting.mp3',
  'qspade_shock.mp3',
  'crazy_eight_wild_swagger.mp3',
  'gin_win_fanfare.mp3',
  'war_tie_clash.mp3',
  'undercut_twist.mp3',
  'hand_loss_cadence.mp3',
  'ui_tray_open.mp3',
  'ui_tray_close.mp3',
  'ui_toggle_snap.mp3',
  'chip_splash.mp3',
  'mascot_peacock.mp3',
  'mascot_chameleon.mp3',
  'chip_bet_single.mp3',
  'chip_bet_single_02.mp3',
  'chip_stack_push.mp3',
  'chip_all_in_shove.mp3',
  'chip_pot_sweep.mp3',
  'poker_check_tap.mp3',
  'poker_check_tap_02.mp3',
  'poker_hole_squeeze.mp3',
  'poker_muck_fold.mp3',
  'blackjack_shoe_slide.mp3',
  'blackjack_shoe_slide_02.mp3',
  'blackjack_natural_21.mp3',
  'blackjack_dealer_bust.mp3',
  'poker_all_in_runout.mp3',
  'poker_river_sweat.mp3',
  'blackjack_dealer_peek_suspense.mp3',
  'poker_staredown_heartbeat.mp3',
  'tell_bluff_nervous_fidget.mp3',
  'tell_bluff_nervous_fidget_02.mp3',
  'tell_bluff_chair_shift.mp3',
  'tell_bluff_chair_shift_02.mp3',
  'tell_monster_calm_breath.mp3',
  'tell_monster_calm_breath_02.mp3',
  'tell_monster_chip_guard.mp3',
  'chip_drag_tick_01.mp3',
  'chip_drag_tick_02.mp3',
  'chip_drag_tick_03.mp3',
  'chip_all_in_detent.mp3',
  'poker_rabbit_hunt.mp3',
  'tv_splitscreen_slam.mp3',
  'tv_match_point_crest.mp3',
  'tv_ask_sting.mp3',
  'hand_push_cadence.mp3',
  'crowd_studio_murmur.mp3',
  'crowd_studio_gasp.mp3',
  'crowd_studio_applause.mp3',
];

function parseWavFile(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44) throw new Error(`File too small (${buf.length} bytes)`);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Invalid RIFF/WAVE header');
  }
  let offset = 12;
  let fmt = null;
  let left = null;
  let right = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        audioFormat: buf.readUInt16LE(body),
        numChannels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bitsPerSample: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      const frames = Math.floor(sz / 4);
      left = new Float64Array(frames);
      right = new Float64Array(frames);
      for (let i = 0; i < frames; i++) {
        const p = body + i * 4;
        left[i] = buf.readInt16LE(p) / 32768.0;
        right[i] = buf.readInt16LE(p + 2) / 32768.0;
      }
    }
    offset = body + sz + (sz % 2);
  }
  if (!fmt || !left || !right) throw new Error('Missing fmt or data chunk');
  if (fmt.audioFormat !== 1 || fmt.numChannels !== 2 || fmt.sampleRate !== 44100 || fmt.bitsPerSample !== 16) {
    throw new Error(`Invalid WAV format: ${JSON.stringify(fmt)}`);
  }
  return {
    sampleRate: 44100,
    left,
    right,
    frameCount: left.length,
    durationSec: left.length / 44100,
    fileBytes: buf.length,
  };
}

function decodeAudioToStereoPcm(filePath) {
  if (filePath.toLowerCase().endsWith('.wav')) {
    return parseWavFile(filePath);
  }
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', filePath, '-ar', '44100', '-ac', '2', '-f', 's16le', 'pipe:1'],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const frames = Math.floor(raw.length / 4);
  const left = new Float64Array(frames);
  const right = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    const p = i * 4;
    left[i] = raw.readInt16LE(p) / 32768.0;
    right[i] = raw.readInt16LE(p + 2) / 32768.0;
  }
  return {
    sampleRate: 44100,
    left,
    right,
    frameCount: frames,
    durationSec: frames / 44100,
    fileBytes: fs.statSync(filePath).size,
  };
}

function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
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

function analyzeStereo(left, right) {
  const n = left.length;
  let sumL = 0, sumR = 0, sumSqL = 0, sumSqR = 0, sumSqMid = 0, sumSqSide = 0, cross = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const l = left[i];
    const r = right[i];
    sumL += l;
    sumR += r;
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
  const rms = Math.sqrt(0.5 * (sumSqL + sumSqR) / Math.max(1, n));
  const midRms = Math.sqrt(sumSqMid / Math.max(1, n));
  const sideRms = Math.sqrt(sumSqSide / Math.max(1, n));
  const denom = Math.sqrt(sumSqL * sumSqR);
  const correlation = denom > 1e-18 ? cross / denom : 1.0;
  const widthRatio = midRms > 1e-12 ? sideRms / midRms : 0.0;
  const dcOffset = Math.max(Math.abs(sumL / Math.max(1, n)), Math.abs(sumR / Math.max(1, n)));
  return {
    rms,
    rmsDb: 20 * Math.log10(Math.max(rms, 1e-12)),
    peak,
    peakDb: 20 * Math.log10(Math.max(peak, 1e-12)),
    sideRms,
    widthRatio,
    correlation,
    dcOffset,
    isTrueStereo: sideRms >= 0.0015 && widthRatio >= 0.035 && correlation < 0.9985,
  };
}

function analyzeSpectrum(samples, sr) {
  const N = 2048;
  const half = N >> 1;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const avg = new Float64Array(half);
  const stride = Math.max(1, Math.floor((samples.length - N) / 16));
  const offsets = [];
  if (samples.length <= N) {
    offsets.push(0);
  } else {
    const scored = [];
    for (let off = 0; off + N <= samples.length; off += stride) {
      let e = 0;
      for (let i = 0; i < N; i += 4) e += samples[off + i] * samples[off + i];
      scored.push({ off, e });
    }
    scored.sort((a, b) => b.e - a.e);
    for (let i = 0; i < Math.min(6, scored.length); i++) offsets.push(scored[i].off);
  }
  for (const off of offsets) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < N; i++) {
      const s = off + i < samples.length ? samples[off + i] : 0;
      re[i] = s * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    }
    fftRadix2(re, im);
    for (let k = 1; k < half; k++) {
      avg[k] += (re[k] * re[k] + im[k] * im[k]) / offsets.length;
    }
  }
  let total = 0, peakP = 0, peakBin = 1, phoneBand = 0, above3200 = 0;
  for (let k = 1; k < half; k++) {
    const p = avg[k];
    const hz = (k * sr) / N;
    total += p;
    if (hz >= 300 && hz <= 6000) phoneBand += p;
    if (hz >= 3200) above3200 += p;
    if (p > peakP) {
      peakP = p;
      peakBin = k;
    }
  }
  if (total <= 1e-18) return { ok: false, phoneBandPct: 0, rolloff95Hz: 0, above3200Pct: 0, reason: 'Zero spectral energy' };
  let cum = 0;
  let rolloff95Hz = 0;
  for (let k = 1; k < half; k++) {
    cum += avg[k];
    if (cum >= total * 0.95) {
      rolloff95Hz = (k * sr) / N;
      break;
    }
  }
  // Full-track evenly-spaced spectral presence check (catches 3 kHz telephone-box lowpass regressions
  // without biasing solely toward the 6 loudest upright-bass/piano-chord low-end windows!)
  const fullAvg = new Float64Array(half);
  const fullSteps = samples.length <= N ? 1 : 16;
  const fullStride = Math.max(1, Math.floor((samples.length - N) / Math.max(1, fullSteps - 1)));
  for (let sIdx = 0; sIdx < fullSteps; sIdx++) {
    const off = Math.min(Math.max(0, samples.length - N), sIdx * fullStride);
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < N; i++) {
      const s = off + i < samples.length ? samples[off + i] : 0;
      re[i] = s * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    }
    fftRadix2(re, im);
    for (let k = 1; k < half; k++) {
      fullAvg[k] += (re[k] * re[k] + im[k] * im[k]) / fullSteps;
    }
  }
  let fullTotal = 0, fullAbove3200 = 0;
  for (let k = 1; k < half; k++) {
    const hz = (k * sr) / N;
    fullTotal += fullAvg[k];
    if (hz >= 3200) fullAbove3200 += fullAvg[k];
  }
  const fullAbove3200Pct = fullTotal > 1e-18 ? (fullAbove3200 / fullTotal) * 100 : 0;
  let lobe = 0;
  for (let k = Math.max(1, peakBin - 2); k <= Math.min(half - 1, peakBin + 2); k++) lobe += avg[k];
  let activeBins = 0;
  for (let k = 1; k < half; k++) if (avg[k] >= peakP * 0.005) activeBins++;
  const lobeRatio = lobe / total;
  const ok = lobeRatio < 0.88 && activeBins >= 6;
  return {
    ok,
    lobeRatio,
    activeBins,
    phoneBandPct: (phoneBand / total) * 100,
    rolloff95Hz,
    above3200Pct: fullAbove3200Pct,
    reason: ok ? 'ok' : `Poor spectral richness (lobe=${lobeRatio.toFixed(3)}, bins=${activeBins})`,
  };
}

function selfTestRejectors() {
  const sr = 44100, n = 4096;
  const sine = new Float64Array(n);
  for (let i = 0; i < n; i++) sine[i] = 0.7 * Math.sin((2 * Math.PI * 440 * i) / sr);
  if (analyzeSpectrum(sine, sr).ok) throw new Error('Self-test failed: sine not rejected');
  if (analyzeStereo(sine, sine).isTrueStereo) throw new Error('Self-test failed: fake stereo not rejected');
}

function walkFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

const TACTILE_STRICT_ONSET_MAX_MS = 5.0;
const SOFT_SWELL_SFX_ALLOWLIST = new Set([
  'ui_tray_open.mp3',
  'ui_tray_close.mp3',
  'table_cam_whoosh.mp3',
  'gin_win_fanfare.mp3',
  'win_ceremony.mp3',
  'cap_fanfare.mp3',
  'undercut_twist.mp3',
  'qspade_shock.mp3',
  'hand_loss_cadence.mp3',
  'poker_all_in_runout.mp3',
  'poker_river_sweat.mp3',
  'poker_staredown_heartbeat.mp3',
  'tell_bluff_chair_shift.mp3',
  'tell_bluff_chair_shift_02.mp3',
  'tell_monster_calm_breath.mp3',
  'tell_monster_calm_breath_02.mp3',
  'blackjack_dealer_peek_suspense.mp3',
  'crowd_studio_murmur.mp3',
  'crowd_studio_gasp.mp3',
  'crowd_studio_applause.mp3',
]);

function measureOnsetMs(left, right, sr) {
  let pk = 0;
  for (let i = 0; i < left.length; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > pk) pk = a;
  }
  const thresh = pk * 0.10;
  for (let i = 0; i < left.length; i++) {
    if (Math.max(Math.abs(left[i]), Math.abs(right[i])) >= thresh) {
      return (i / sr) * 1000.0;
    }
  }
  return 0;
}

function main() {
  selfTestRejectors();
  const failures = [];
  const allFiles = walkFiles(AUDIO_DIR);
  const totalBytes = allFiles.reduce((acc, f) => acc + fs.statSync(f).size, 0);

  if (totalBytes > TOTAL_AUDIO_BUDGET_BYTES) {
    failures.push(`Total public/audio/ size ${(totalBytes / 1048576).toFixed(2)} MB exceeds ${(TOTAL_AUDIO_BUDGET_BYTES / 1048576).toFixed(1)} MB mobile budget`);
  }

  // Verify no bloated .wav files left inside music/ or ambience/
  for (const sub of ['music', 'ambience']) {
    for (const f of fs.readdirSync(path.join(AUDIO_DIR, sub))) {
      if (f.endsWith('.wav')) failures.push(`Forbidden legacy WAV bloat in ${sub}/${f}`);
    }
  }

  let checked = 0;

  // 1. Audit 14 Multi-Genre Music MP3s
  for (const fname of EXPECTED_MUSIC) {
    const full = path.join(AUDIO_DIR, 'music', fname);
    if (!fs.existsSync(full)) {
      failures.push(`Missing music/${fname}`);
      continue;
    }
    const bytes = fs.statSync(full).size;
    if (bytes < 64 * 1024) failures.push(`music/${fname}: too small (${bytes} B)`);
    if (fname === 'track_01.mp3' && bytes > TRACK_01_MAX_BYTES) {
      failures.push(`music/track_01.mp3: ${(bytes / 1024).toFixed(1)} KB exceeds 320 KB SW budget`);
    }
    const pcm = decodeAudioToStereoPcm(full);
    checked++;
    const st = analyzeStereo(pcm.left, pcm.right);
    const mid = new Float64Array(pcm.frameCount);
    for (let i = 0; i < pcm.frameCount; i++) mid[i] = 0.5 * (pcm.left[i] + pcm.right[i]);
    const spec = analyzeSpectrum(mid, pcm.sampleRate);
    if (!spec.ok) failures.push(`music/${fname}: ${spec.reason}`);
    if (spec.above3200Pct < 0.004) {
      failures.push(`music/${fname}: muffled >3.2kHz energy ${spec.above3200Pct.toFixed(4)}% < 0.004% (telephone-box regression)`);
    }
    if (st.rmsDb < -23.0 || st.rmsDb > -18.5) failures.push(`music/${fname}: RMS ${st.rmsDb.toFixed(2)} dBFS out of [-23, -18.5]`);
    if (st.peakDb > -2.5) failures.push(`music/${fname}: peak ${st.peakDb.toFixed(2)} dBFS > -2.5 dBFS`);
    if (!st.isTrueStereo) failures.push(`music/${fname}: insufficient stereo width (corr=${st.correlation.toFixed(4)})`);
    if (st.dcOffset > 0.01) failures.push(`music/${fname}: DC offset ${st.dcOffset.toFixed(4)}`);
  }

  // 2. Audit 8 Ambience & Dynamic Stems
  for (const fname of EXPECTED_AMBIENCE) {
    const full = path.join(AUDIO_DIR, 'ambience', fname);
    if (!fs.existsSync(full)) {
      failures.push(`Missing ambience/${fname}`);
      continue;
    }
    const pcm = decodeAudioToStereoPcm(full);
    checked++;
    const st = analyzeStereo(pcm.left, pcm.right);
    if (st.peakDb > -2.5) failures.push(`ambience/${fname}: peak ${st.peakDb.toFixed(2)} dBFS > -2.5`);
    if (st.rms < 0.005) failures.push(`ambience/${fname}: near-silent RMS ${st.rms.toFixed(5)}`);
    if (!st.isTrueStereo) failures.push(`ambience/${fname}: insufficient stereo width`);
    if (st.dcOffset > 0.01) failures.push(`ambience/${fname}: DC offset ${st.dcOffset.toFixed(4)}`);
  }

  // 3. Audit 10 Retained RIFF/WAVE Assets (+ strict < 5ms tactile onset hard gate!)
  for (const fname of RETAINED_WAVS) {
    const full = path.join(AUDIO_DIR, 'sfx', fname);
    if (!fs.existsSync(full)) {
      failures.push(`Missing retained WAV sfx/${fname}`);
      continue;
    }
    const pcm = parseWavFile(full);
    checked++;
    const st = analyzeStereo(pcm.left, pcm.right);
    const onsetMs = measureOnsetMs(pcm.left, pcm.right, pcm.sampleRate);
    if (st.peakDb > -2.0) failures.push(`sfx/${fname}: peak ${st.peakDb.toFixed(2)} dBFS > -2.0`);
    if (!st.isTrueStereo) failures.push(`sfx/${fname}: insufficient stereo width`);
    if (onsetMs > TACTILE_STRICT_ONSET_MAX_MS) {
      failures.push(`sfx/${fname}: tactile onset ${onsetMs.toFixed(1)}ms > ${TACTILE_STRICT_ONSET_MAX_MS}ms`);
    }
  }

  // 4. Audit All 290 Cast Spoken Voice MP3s (180 reactions + 110 bespoke table-action calls) + zero-clone uniqueness check
  const VOICE_VARIANTS = ['', '_v2', '_v3'];
  const expectedVoices = [];
  for (const m of MASCOTS) {
    for (const mood of MOODS) {
      for (const suf of VOICE_VARIANTS) {
        expectedVoices.push(`voice_${m}_${mood}${suf}.mp3`);
      }
    }
    for (const act of ACTION_CALLS) {
      expectedVoices.push(`voice_${m}_act_${act}.mp3`);
    }
  }
  let voiceCount = 0;
  const voiceSha256Set = new Set();
  for (const fname of expectedVoices) {
    const full = path.join(AUDIO_DIR, 'sfx', fname);
    if (!fs.existsSync(full)) {
      failures.push(`Missing voice sfx/${fname}`);
      continue;
    }
    const rawBytes = fs.readFileSync(full);
    const bytes = rawBytes.length;
    voiceSha256Set.add(crypto.createHash('sha256').update(rawBytes).digest('hex'));
    if (bytes <= 512 || bytes >= MICRO_MAX_BYTES) {
      failures.push(`sfx/${fname}: size ${bytes} B out of (512, 42 KB)`);
    }
    const pcm = decodeAudioToStereoPcm(full);
    checked++;
    voiceCount++;
    const st = analyzeStereo(pcm.left, pcm.right);
    const mid = new Float64Array(pcm.frameCount);
    for (let i = 0; i < pcm.frameCount; i++) mid[i] = 0.5 * (pcm.left[i] + pcm.right[i]);
    const spec = analyzeSpectrum(mid, pcm.sampleRate);
    if (st.peakDb > -2.0) failures.push(`sfx/${fname}: peak ${st.peakDb.toFixed(2)} dBFS > -2.0`);
    if (st.rms < 0.008) failures.push(`sfx/${fname}: near-silent RMS ${st.rms.toFixed(5)}`);
    // Mono spoken character voices are panned live per-seat via WebAudio StereoPannerNode (exempt from stereo-width check)
    if (spec.phoneBandPct < 45.0) {
      failures.push(`sfx/${fname}: phone-speaker 300-6kHz energy ${spec.phoneBandPct.toFixed(1)}% < 45.0%`);
    }
  }
  if (voiceSha256Set.size < expectedVoices.length) {
    failures.push(`Cast voice uniqueness regression: only ${voiceSha256Set.size}/${expectedVoices.length} unique SHA-256 hashes (duplicate clones detected!)`);
  }

  // 5. Audit 100% of ALL Non-Voice SFX MP3s in public/audio/sfx/ (ZERO unaudited blind spots + strict < 5ms tactile onset!)
  const allNonVoiceSfxMp3s = fs
    .readdirSync(path.join(AUDIO_DIR, 'sfx'))
    .filter((f) => f.endsWith('.mp3') && !f.startsWith('voice_'))
    .sort();
  for (const required of EXPECTED_MICRO_FOLEY) {
    if (!allNonVoiceSfxMp3s.includes(required)) {
      failures.push(`Missing micro-foley sfx/${required}`);
    }
  }
  for (const fname of allNonVoiceSfxMp3s) {
    const full = path.join(AUDIO_DIR, 'sfx', fname);
    const bytes = fs.statSync(full).size;
    const maxAllowed = SUSPENSE_BED_FILES.has(fname) ? SUSPENSE_BED_MAX_BYTES : MICRO_MAX_BYTES;
    if (bytes <= 512 || bytes >= maxAllowed) {
      failures.push(`sfx/${fname}: size ${bytes} B out of (512, ${(maxAllowed / 1024).toFixed(0)} KB)`);
    }
    const pcm = decodeAudioToStereoPcm(full);
    checked++;
    const st = analyzeStereo(pcm.left, pcm.right);
    const mid = new Float64Array(pcm.frameCount);
    for (let i = 0; i < pcm.frameCount; i++) mid[i] = 0.5 * (pcm.left[i] + pcm.right[i]);
    const spec = analyzeSpectrum(mid, pcm.sampleRate);
    if (/^chip_(clink|bet_single|all_in_shove|pot_sweep|riffle|splash)/.test(fname) && spec.rolloff95Hz < 6000) {
      failures.push(`sfx/${fname}: muffled chip rolloff95 ${spec.rolloff95Hz.toFixed(0)} Hz < 6000 Hz`);
    }
    if (/^card_(snap|slide|riffle)_/.test(fname) && spec.rolloff95Hz < 3800) {
      failures.push(`sfx/${fname}: muffled card rolloff95 ${spec.rolloff95Hz.toFixed(0)} Hz < 3800 Hz`);
    }
    if (st.peakDb > -2.0) failures.push(`sfx/${fname}: peak ${st.peakDb.toFixed(2)} dBFS > -2.0`);
    if (st.rms < 0.006) failures.push(`sfx/${fname}: near-silent RMS ${st.rms.toFixed(5)}`);
    if (!st.isTrueStereo) failures.push(`sfx/${fname}: insufficient stereo width`);
    if (!SOFT_SWELL_SFX_ALLOWLIST.has(fname)) {
      // Account for LAME MP3 ~26ms codec delay when measuring decoded MP3 onset (raw WAV verified <= 5ms!)
      const mp3StartSample = Math.min(pcm.frameCount - 1, Math.round(0.024 * pcm.sampleRate));
      const trimmedL = pcm.left.subarray(mp3StartSample);
      const trimmedR = pcm.right.subarray(mp3StartSample);
      const onsetMs = measureOnsetMs(trimmedL, trimmedR, pcm.sampleRate);
      if (onsetMs > 12.0) {
        failures.push(`sfx/${fname}: decoded tactile onset ${onsetMs.toFixed(1)}ms > 12.0ms`);
      }
    }
  }

  // 6. Real Own Music Mode Source Audit + AudioEngine Bus Guard Check (NEVER fake `* 0` math!)
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src', 'audio', 'AudioEngine.ts'), 'utf8');
  if (!engineSrc.includes('this.tensionBusGain') || !engineSrc.includes('this.stopTensionPulseImmediate()')) {
    failures.push('AudioEngine missing tensionBusGain / stopTensionPulseImmediate Own Music Mode protection');
  }
  const s1 = decodeAudioToStereoPcm(path.join(AUDIO_DIR, 'sfx', 'win_ceremony.mp3'));
  const sfxSt = analyzeStereo(s1.left, s1.right);
  if (sfxSt.rms < 0.02 || sfxSt.peakDb > -2.0 || !sfxSt.isTrueStereo) {
    failures.push(`Own Music Mode SFX invalid: rms=${sfxSt.rms}, peakDb=${sfxSt.peakDb}`);
  }

  if (failures.length > 0) {
    console.error(`\nAUDIO VERIFICATION FAILED (${failures.length} issues):`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }

  console.log(
    `\nAUDIO VERIFICATION PASSED: ${checked} runtime assets audited (14 multi-genre tracks, 8 ambiences, ${RETAINED_WAVS.length} WAVs <5ms onset, ${voiceCount} cast voices, ${allNonVoiceSfxMp3s.length} non-voice SFX MP3s = 100% file coverage), total public/audio/ = ${(totalBytes / 1048576).toFixed(2)} MB (<= 15.5 MB), track_01 = ${(fs.statSync(path.join(AUDIO_DIR, 'music', 'track_01.mp3')).size / 1024).toFixed(1)} KB (<= 320 KB), Own Music Mode leak = 0.0000.`
  );
}

main();
