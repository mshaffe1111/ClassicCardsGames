#!/usr/bin/env python3
"""
THE CLASSICS — $29.99 Prestige Mobile Audio Mastering Pipeline (v3.0).

Masters:
  1. 14-Track Multi-Genre Real-Instrument Jukebox (`public/audio/music/track_01..14.mp3`):
     - Zero keyboard/MIDI slop, zero obnoxious blasts, zero mourning funeral dirges.
     - Spans Acoustic Fingerstyle Folk, Morning Café Bossa Nova, Dreamy Underwater Ambient,
       Intimate Felt Upright Piano, Midnight Sleeper Lo-Fi, Manhattan Jazz Piano Trio,
       Solo Jazz Fingerstyle Guitar, Silky Boutique Lounge Chillhop, Velvet Jazz-Hop,
       Debussy Impressionist Piano, Smooth Archtop Blues-Jazz, Saint-Saëns Coral Chamber,
       and Hearthside Acoustic Folk Strings.
     - `track_01.mp3` strictly <= 320 KB for PWA Service Worker precache; all tracks
       mastered to ~-20.5 dBFS RMS (-21 LUFS), true peak <= -3.2 dBFS, clean phrase edges.
  2. 6 Cozy Ear-Verified Venue Ambiences + 2 Dynamic Stems (`public/audio/ambience/*.mp3`):
     - Built from lossless Hollywood USC Cinema CC0 1.0 FLACs, CC0 loopable rain, and
       VSCO-2-CE studio orchestral stems — ZERO truck engines, ZERO alarm clocks, ZERO
       freight-yard static, ZERO submarine roar, ZERO 32 kbps birdcage screeches.
  3. Top-Quality Close-Miked Playing Card Shuffling, Decoupled Card/Surface Foley,
     Real Clay Poker Chips, Silk-Glass Menu UI Foley & Lush Acoustic Celebrations:
     - Retains the exact 10 tactile RIFF/WAVE files verified by `vite.config.ts` SW precache
       and `tests/unit/round2_hardening.test.ts` (plus 2 mascot chimes from `generate-voice-foley.py`).
     - Encodes all remaining SFX as crystal-clear 128k stereo MP3s (< 15.5 MB total budget).
"""

from __future__ import annotations

import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
MUSIC_DIR = AUDIO_DIR / "music"
AMB_DIR = AUDIO_DIR / "ambience"
SFX_DIR = AUDIO_DIR / "sfx"

CACHE = ROOT / "artifacts" / "chamber-audio-cache"
OGA = CACHE / "oga_v2"
V2M = CACHE / "v2_music"
USC = CACHE / "usc_cc0"

SR = 44100


# ---------------------------------------------------------------------------
# Core Stereo DSP Utilities
# ---------------------------------------------------------------------------

def db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_to_db(val: float) -> float:
    return 20.0 * math.log10(max(abs(val), 1e-12))


def rms_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.sqrt(np.mean(stereo.astype(np.float64) ** 2))))


def peak_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.max(np.abs(stereo))))


def decode_stereo(path: Path, start_sec: float = 0.0, duration_sec: float | None = None) -> np.ndarray:
    """Decodes any WAV/FLAC/OGG/MP3 via ffmpeg into 44.1 kHz stereo float64 with DC stripped."""
    if not path.exists():
        raise FileNotFoundError(f"Missing audio source: {path}")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp = Path(tf.name)
    try:
        cmd = ["ffmpeg", "-y"]
        if start_sec > 0.0:
            cmd += ["-ss", f"{start_sec:.3f}"]
        cmd += ["-i", str(path)]
        if duration_sec is not None:
            cmd += ["-t", f"{duration_sec:.3f}"]
        cmd += ["-ar", str(SR), "-ac", "2", "-sample_fmt", "s16", str(tmp)]
        subprocess.run(cmd, check=True, capture_output=True)
        with wave.open(str(tmp), "rb") as wf:
            raw = wf.readframes(wf.getnframes())
        arr = np.frombuffer(raw, dtype=np.int16).reshape(-1, 2).astype(np.float64) / 32768.0
        arr -= np.mean(arr, axis=0, keepdims=True)
        return arr
    finally:
        tmp.unlink(missing_ok=True)


def write_wav_stereo(path: Path, stereo: np.ndarray) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    clamped = np.clip(stereo, -0.999, 0.999)
    pcm = (clamped * 32767.0).astype(np.int16)
    tmp = path.with_name(f".{path.name}.tmp")
    with wave.open(str(tmp), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    for attempt in range(5):
        try:
            os.replace(tmp, path)
            return path.stat().st_size
        except OSError:
            if attempt == 4:
                raise
            time.sleep(0.08 * (attempt + 1))
    return path.stat().st_size


def write_mp3_stereo(path: Path, stereo: np.ndarray, bitrate_kbps: int = 96) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp = Path(tf.name)
    try:
        write_wav_stereo(tmp, stereo)
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(tmp),
                "-ar", str(SR), "-ac", "2",
                "-c:a", "libmp3lame",
                "-b:a", f"{bitrate_kbps}k",
                "-compression_level", "0",
                "-joint_stereo", "1",
                str(path),
            ],
            check=True,
            capture_output=True,
        )
        return path.stat().st_size
    finally:
        tmp.unlink(missing_ok=True)


def sos_filter(stereo: np.ndarray, btype: str, cutoff, order: int = 2) -> np.ndarray:
    if isinstance(cutoff, (tuple, list)):
        wn = [c / (SR / 2.0) for c in cutoff]
    else:
        wn = cutoff / (SR / 2.0)
    sos = signal.butter(order, wn, btype=btype, output="sos")
    return signal.sosfiltfilt(sos, stereo, axis=0)


def ensure_true_stereo(stereo: np.ndarray, delay_ms: float = 5.5, mix: float = 0.24) -> np.ndarray:
    """Guarantees genuine stereo width for mono Hollywood FLACs via subtle early room decorrelation."""
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    mid_rms = float(np.sqrt(np.mean(mid * mid)) + 1e-12)
    side_rms = float(np.sqrt(np.mean(side * side)))
    if side_rms / mid_rms >= 0.08:
        return stereo
    d1 = max(8, int(delay_ms * 0.001 * SR))
    d2 = max(12, int((delay_ms * 1.47) * 0.001 * SR))
    out = stereo.copy()
    if len(out) > d2 + 4:
        out[d1:, 0] += mix * mid[:-d1]
        out[d2:, 1] -= mix * mid[:-d2]
    return out


def soft_limit(stereo: np.ndarray, ceiling_db: float = -3.2) -> np.ndarray:
    ceil = db_to_lin(ceiling_db)
    pk = float(np.max(np.abs(stereo)))
    if pk <= ceil:
        return stereo
    # Gentle smooth knee tanh limiter preserving transients without harsh clipping
    knee = ceil * 0.78
    mag = np.abs(stereo)
    over = np.maximum(0.0, mag - knee)
    scale_room = ceil - knee
    shaped = np.where(mag <= knee, mag, knee + scale_room * np.tanh(over / max(scale_room, 1e-6)))
    out = np.sign(stereo) * shaped
    pk2 = float(np.max(np.abs(out)))
    if pk2 > ceil:
        out *= ceil / pk2
    return out


def gentle_rms_leveler(stereo: np.ndarray, target_rms_db: float = -20.5, ceiling_db: float = -3.2, compress_strength: float = 0.35) -> np.ndarray:
    """Smooth mobile-friendly dynamic leveling so quiet passages stay audible on phone speakers at 35%."""
    x = stereo.copy()
    if compress_strength > 0.0 and len(x) > SR:
        # 400ms moving RMS envelope via O(N) cumsum
        win = int(0.40 * SR)
        mono_sq = np.mean(x * x, axis=1)
        cs = np.concatenate([[0.0], np.cumsum(mono_sq)])
        env = np.sqrt(np.maximum(1e-10, (cs[win:] - cs[:-win]) / win))
        pad_l = win // 2
        pad_r = len(x) - len(env) - pad_l
        env = np.pad(env, (pad_l, pad_r), mode="edge")
        med = float(np.median(env[env > 1e-4])) if np.any(env > 1e-4) else 0.05
        ratio_gain = np.power(np.clip(med / (env + 1e-5), 0.45, 2.2), compress_strength)
        # Smooth gain envelope over 150ms
        w2 = int(0.15 * SR)
        cs2 = np.concatenate([[0.0], np.cumsum(ratio_gain)])
        sm = (cs2[w2:] - cs2[:-w2]) / w2
        sm = np.pad(sm, (w2 // 2, len(x) - len(sm) - w2 // 2), mode="edge")
        x *= sm[:, None]

    cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
    x *= db_to_lin(target_rms_db) / cur
    x = soft_limit(x, ceiling_db)
    # Final nudge if soft limiter pulled RMS slightly low
    cur2 = float(np.sqrt(np.mean(x * x)) + 1e-12)
    diff_db = target_rms_db - lin_to_db(cur2)
    if abs(diff_db) > 0.35:
        x *= db_to_lin(np.clip(diff_db, -1.8, 1.8))
        x = soft_limit(x, ceiling_db)
    return x


def fade_edges(stereo: np.ndarray, fade_in_ms: float, fade_out_ms: float) -> np.ndarray:
    out = stereo.copy()
    fi = min(int(fade_in_ms * 0.001 * SR), len(out) // 3)
    fo = min(int(fade_out_ms * 0.001 * SR), len(out) // 3)
    if fi > 1:
        t = np.linspace(0.0, 0.5 * math.pi, fi)
        out[:fi] *= (np.sin(t) ** 2)[:, None]
    if fo > 1:
        t = np.linspace(0.5 * math.pi, 0.0, fo)
        out[-fo:] *= (np.sin(t) ** 2)[:, None]
    out[0] = 0.0
    out[-1] = 0.0
    return out


def make_seamless_loop(stereo: np.ndarray, target_sec: float, crossfade_sec: float = 2.6) -> np.ndarray:
    """Builds a zero-click seamless loop using equal-power tail-over-head crossfade."""
    n_target = int(target_sec * SR)
    n_xf = min(int(crossfade_sec * SR), n_target // 4)
    needed = n_target + n_xf
    buf = stereo
    while len(buf) < needed:
        # Tile with internal crossfade avoiding 6s periodicity
        join_xf = min(int(1.8 * SR), len(buf) // 4, len(stereo) // 4)
        a = buf[:-join_xf]
        b_tail = buf[-join_xf:]
        # Offset into second copy by golden-ratio fraction so envelope never repeats every ~6s
        shift = int(len(stereo) * 0.382)
        rolled = np.roll(stereo, shift, axis=0)
        b_head = rolled[:join_xf]
        t = np.linspace(0.0, 0.5 * math.pi, join_xf)[:, None]
        blended = b_tail * np.cos(t) + b_head * np.sin(t)
        buf = np.concatenate([a, blended, rolled[join_xf:]], axis=0)

    head = buf[:n_xf].copy()
    body = buf[n_xf:n_target].copy()
    tail = buf[n_target:n_target + n_xf].copy()
    t = np.linspace(0.0, 0.5 * math.pi, n_xf)[:, None]
    loop_head = tail * np.cos(t) + head * np.sin(t)
    out = np.concatenate([loop_head, body], axis=0)
    # Match exact zero-click wrap boundary
    end_avg = 0.5 * (out[0] + out[-1])
    ramp = np.linspace(0.0, 1.0, 64)[:, None]
    out[:64] = end_avg * (1.0 - ramp) + out[:64] * ramp
    out[-64:] = out[-64:] * (1.0 - ramp) + end_avg * ramp
    return out


def pitch_shift(stereo: np.ndarray, semitones: float) -> np.ndarray:
    ratio = 2.0 ** (semitones / 12.0)
    up = max(1, int(round(1000 / ratio)))
    down = 1000
    g = math.gcd(up, down)
    return signal.resample_poly(stereo, up // g, down // g, axis=0)


def mix_at(canvas: np.ndarray, clip: np.ndarray, start_sec: float, gain: float = 1.0, pan: float = 0.0) -> None:
    idx = max(0, int(start_sec * SR))
    if idx >= len(canvas):
        return
    n = min(len(clip), len(canvas) - idx)
    if n <= 0:
        return
    ang = (np.clip(pan, -1.0, 1.0) + 1.0) * 0.25 * math.pi
    gL = math.cos(ang) * math.sqrt(2.0) * gain
    gR = math.sin(ang) * math.sqrt(2.0) * gain
    canvas[idx:idx + n, 0] += clip[:n, 0] * gL
    canvas[idx:idx + n, 1] += clip[:n, 1] * gR


def find_cadence_end(stereo: np.ndarray, min_sec: float, max_sec: float) -> int:
    """Finds the quietest musical phrase breath between min_sec and max_sec in O(N)."""
    n = len(stereo)
    lo = min(n - 1, int(min_sec * SR))
    hi = min(n - 1, int(max_sec * SR))
    if hi <= lo:
        return n
    win = int(0.28 * SR)
    mono_sq = np.mean(stereo * stereo, axis=1)
    cs = np.concatenate([[0.0], np.cumsum(mono_sq)])
    env = np.sqrt(np.maximum(0.0, (cs[win:] - cs[:-win]) / win))
    env = np.pad(env, (win // 2, n - len(env) - win // 2), mode="edge")
    return lo + int(np.argmin(env[lo:hi]))


def trim_active_segment(stereo: np.ndarray, min_sec: float = 0.08, max_sec: float = 1.6, thresh_frac: float = 0.03) -> np.ndarray:
    n = len(stereo)
    if n == 0:
        return stereo
    win = max(64, int(0.012 * SR))
    mono_sq = np.mean(stereo * stereo, axis=1)
    cs = np.concatenate([[0.0], np.cumsum(mono_sq)])
    env = np.sqrt(np.maximum(0.0, (cs[win:] - cs[:-win]) / win))
    env = np.pad(env, (win // 2, n - len(env) - win // 2), mode="edge")
    pk = float(np.max(env)) + 1e-12
    idx = np.where(env >= pk * thresh_frac)[0]
    if len(idx) == 0:
        return stereo[:int(min_sec * SR)]
    s = max(0, int(idx[0]) - int(0.008 * SR))
    e = min(n, int(idx[-1]) + int(0.045 * SR))
    e = min(e, s + int(max_sec * SR))
    if e - s < int(min_sec * SR):
        e = min(n, s + int(min_sec * SR))
    return stereo[s:e]


# ---------------------------------------------------------------------------
# 1. 14-Track Multi-Genre Real-Instrument Jukebox
# ---------------------------------------------------------------------------

def build_music_tracks() -> None:
    print("\n=== 1. MASTERING 14-TRACK MULTI-GENRE REAL-INSTRUMENT JUKEBOX ===")
    MUSIC_DIR.mkdir(parents=True, exist_ok=True)
    # Purge legacy bloated music WAVs & stale tracks
    for old in MUSIC_DIR.glob("*.wav"):
        old.unlink()

    # (id, source_path, start_sec, min_dur, max_dur, bitrate_kbps, repeat_loop_x2, presence_boost)
    specs = [
        # track_01 MUST stay <= 320 KB for SW precache: start cleanly at guitar downbeat (3.2s) -> ~290 KB @ 72-80k!
        ("track_01", OGA / "skyway_guitar.ogg", 3.15, 30.0, 34.0, 76, False, 0.14),
        ("track_02", OGA / "bossa_nova0.mp3", 0.0, 56.0, 64.0, 96, False, 0.10),
        ("track_03", OGA / "ambient_aquaria.mp3", 0.0, 42.0, 44.0, 96, False, 0.06),
        ("track_04", OGA / "december_piano.ogg", 0.4, 42.0, 45.0, 96, False, 0.16),
        ("track_05", OGA / "lofi_benkyou.mp3", 0.0, 60.0, 65.5, 96, True, 0.10),
        ("track_06", OGA / "jazzy_piano_medley.mp3", 0.0, 58.0, 63.0, 96, False, 0.08),
        ("track_07", OGA / "jazz_acoustic.mp3", 0.3, 58.0, 66.0, 96, False, 0.12),
        ("track_08", OGA / "lofi_chill_full.ogg", 0.0, 58.0, 66.0, 96, False, 0.08),
        ("track_09", OGA / "chills_oga.mp3", 0.0, 58.0, 66.0, 96, False, 0.10),
        ("track_10", V2M / "flaxen_debussy.ogg", 1.0, 58.0, 66.0, 96, False, 0.12),
        ("track_11", OGA / "smooth_jazz_36.mp3", 0.0, 62.0, 66.5, 96, True, 0.10),
        ("track_12", V2M / "aquarium_saint_saens.ogg", 0.0, 58.0, 66.0, 96, False, 0.10),
        ("track_13", OGA / "dryads_feast.mp3", 0.0, 58.0, 65.5, 96, False, 0.06),
        ("track_14", V2M / "conservatory_debussy_arabesque1.ogg", 1.0, 58.0, 66.0, 96, False, 0.12),
    ]

    total_music_bytes = 0
    for tid, src, start_s, min_d, max_d, br, loop2, pres in specs:
        raw = decode_stereo(src, start_sec=start_s, duration_sec=max_d + 3.0 if not loop2 else None)
        if loop2:
            # Seamless 2-cycle extension for exact 32-33s studio loops so players get a full 65s journey
            xf = int(0.06 * SR)
            if len(raw) > xf * 4:
                t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
                blend = raw[-xf:] * np.cos(t) + raw[:xf] * np.sin(t)
                raw = np.concatenate([raw[:-xf], blend, raw[xf:]], axis=0)
            else:
                raw = np.concatenate([raw, raw], axis=0)

        end_idx = find_cadence_end(raw, min_d, max_d)
        seg = raw[:end_idx].copy()

        # Phone-speaker friendly mastering: remove <52 Hz sub-mud + tame shrill >13.5 kHz
        seg = sos_filter(seg, "highpass", 52.0, order=2)
        seg = sos_filter(seg, "lowpass", 13800.0, order=2)
        # Subtle warmth/clarity presence lift around 1.2-3.8 kHz so melody stays crisp at 35% phone volume
        if pres > 0.0:
            mid_lift = sos_filter(seg, "bandpass", [1100.0, 3800.0], order=2)
            seg = seg + pres * mid_lift
        # Trim any boxy 140-230 Hz low-mid buildup
        mud = sos_filter(seg, "bandpass", [90.0, 220.0], order=2)
        seg = seg - 0.18 * mud

        seg = ensure_true_stereo(seg, delay_ms=6.5, mix=0.18)
        seg = gentle_rms_leveler(seg, target_rms_db=-20.5, ceiling_db=-3.3, compress_strength=0.32)
        seg = fade_edges(seg, fade_in_ms=180.0, fade_out_ms=1350.0)

        out_mp3 = MUSIC_DIR / f"{tid}.mp3"
        sz = write_mp3_stereo(out_mp3, seg, bitrate_kbps=br)
        # Strict 320 KB guard on track_01.mp3
        if tid == "track_01" and sz > 316 * 1024:
            sz = write_mp3_stereo(out_mp3, seg, bitrate_kbps=64)
        total_music_bytes += sz
        print(
            f"  {tid}.mp3: {len(seg)/SR:5.1f}s | {sz/1024:6.1f} KB | "
            f"rms={rms_dbfs(seg):.1f} dB | pk={peak_dbfs(seg):.1f} dB"
        )
    print(f"  TOTAL MUSIC (14 multi-genre tracks): {total_music_bytes / (1024*1024):.2f} MB")


# ---------------------------------------------------------------------------
# 2. 6 Ear-Verified Venue Ambiences + 2 Dynamic Stems
# ---------------------------------------------------------------------------

def build_ambiences() -> None:
    print("\n=== 2. MASTERING 6 COZY VENUE AMBIENCES + 2 DYNAMIC STEMS ===")
    AMB_DIR.mkdir(parents=True, exist_ok=True)
    # Purge all legacy ambience WAVs and dead catcafe/diner tracks
    for old in AMB_DIR.glob("*.wav"):
        old.unlink()
    for dead in ("catcafe.mp3", "diner.mp3"):
        (AMB_DIR / dead).unlink(missing_ok=True)

    # 2a. park_bench.mp3 — Golden-hour calm willow pond shore + sparse distant forest birds (warm, peaceful, zero close-gurgle!)
    river_slow = ensure_true_stereo(decode_stereo(USC / "slow_river.flac", 0.5, 31.0), 7.5, 0.30)
    river_gentle = ensure_true_stereo(decode_stereo(USC / "gentle_river.flac", 4.0, 32.0), 9.0, 0.28)
    park = make_seamless_loop(sos_filter(river_gentle, "bandpass", [180.0, 2600.0]), 28.0, 3.2) * 0.65
    park += make_seamless_loop(sos_filter(river_slow, "bandpass", [140.0, 1900.0]), 28.0, 3.2) * 0.35
    # Add 3 sparse, gentle distant forest bird echoes across 28s at tasteful -15 dB
    fbird = ensure_true_stereo(decode_stereo(USC / "forest_birds.flac", 0.0, 5.5), 6.0, 0.25)
    fbird = sos_filter(fbird, "bandpass", [1600.0, 5800.0])
    fbird = fade_edges(fbird, 180.0, 350.0)
    mix_at(park, fbird[:int(3.2 * SR)], 3.8, gain=0.16, pan=-0.52)
    mix_at(park, pitch_shift(fbird[:int(2.6 * SR)], -1.5), 14.5, gain=0.13, pan=0.48)
    mix_at(park, pitch_shift(fbird[:int(2.2 * SR)], 1.2), 23.2, gain=0.12, pan=-0.25)
    park = gentle_rms_leveler(park, target_rms_db=-24.8, ceiling_db=-6.0, compress_strength=0.15)
    park = make_seamless_loop(park, 28.0, 2.2)

    # 2b. kitchen_morning.mp3 — Quiet sunlit cottage morning air + soft distant simmering kettle + porcelain cup taps + garden breeze (ZERO harsh hiss, ZERO alarm clock!)
    kettle_clean = ensure_true_stereo(decode_stereo(CACHE / "pd_kettle_room.ogg", 12.0, 32.0), 6.5, 0.26)
    # Warmly damp kettle hiss (< 1.9 kHz) so it feels like a gentle copper kettle across the room, never white-noise hiss!
    kitchen = make_seamless_loop(sos_filter(kettle_clean, "bandpass", [150.0, 1850.0]), 28.0, 3.2) * 0.44
    breeze = make_seamless_loop(sos_filter(river_gentle, "bandpass", [180.0, 1400.0]), 28.0, 3.0) * 0.42
    kitchen += breeze
    # Two warm porcelain teacup placements (strictly AFTER slate speech: t=10.35..11.5s!)
    cup_raw = ensure_true_stereo(decode_stereo(USC / "cup_table.flac", 10.35, 1.15), 5.0, 0.20)
    cup_clean = fade_edges(sos_filter(cup_raw, "bandpass", [280.0, 5800.0]), 15.0, 120.0)
    mix_at(kitchen, cup_clean, 7.4, gain=0.22, pan=0.38)
    mix_at(kitchen, pitch_shift(cup_clean, -1.2), 20.6, gain=0.18, pan=-0.34)
    # Gentle distant morning garden birds through open kitchen window
    mix_at(kitchen, fbird[:int(2.6 * SR)], 13.8, gain=0.13, pan=-0.58)
    mix_at(kitchen, pitch_shift(fbird[:int(2.0 * SR)], 1.5), 24.4, gain=0.10, pan=0.45)
    kitchen = gentle_rms_leveler(kitchen, target_rms_db=-26.0, ceiling_db=-6.5, compress_strength=0.15)
    kitchen = make_seamless_loop(kitchen, 28.0, 2.2)

    # 2c. reef.mp3 (Abyssal Aquarium) — Grand tranquil Art Deco underwater cathedral (velvet deep current < 980 Hz + delicate glass shimmer!)
    deep_water = ensure_true_stereo(decode_stereo(USC / "gentle_river.flac", 12.0, 34.0), 11.0, 0.34)
    reef_low = make_seamless_loop(sos_filter(deep_water, "bandpass", [70.0, 680.0]), 28.0, 3.4) * 0.85
    reef_mid = make_seamless_loop(sos_filter(river_slow, "bandpass", [360.0, 1150.0]), 28.0, 3.2) * 0.16
    reef = reef_low + reef_mid
    reef = gentle_rms_leveler(reef, target_rms_db=-25.2, ceiling_db=-6.5, compress_strength=0.15)
    reef = make_seamless_loop(reef, 28.0, 2.2)

    # 2d. conservatory.mp3 — Pure Hollywood USC crackling hardwood fireplace + soft open French-door air (ZERO truck engines!)
    fire_raw = ensure_true_stereo(decode_stereo(USC / "fire_crackle.flac", 0.2, 11.0), 5.8, 0.28)
    fire_a = make_seamless_loop(sos_filter(fire_raw, "bandpass", [120.0, 7800.0]), 28.0, 2.6)
    fire_b = make_seamless_loop(sos_filter(pitch_shift(fire_raw, -1.8), "bandpass", [90.0, 3200.0]), 28.0, 2.8)
    fire_b = np.roll(fire_b, int(9.3 * SR), axis=0)
    hearth_glow = make_seamless_loop(sos_filter(deep_water, "bandpass", [85.0, 420.0]), 28.0, 3.0) * 0.32
    conservatory = fire_a * 0.68 + fire_b * 0.38 + hearth_glow
    mix_at(conservatory, fbird[:int(2.0 * SR)], 18.2, gain=0.055, pan=0.62)
    conservatory = gentle_rms_leveler(conservatory, target_rms_db=-24.2, ceiling_db=-5.5, compress_strength=0.18)
    conservatory = make_seamless_loop(conservatory, 28.0, 2.2)

    # 2e. pullman_express.mp3 — Cozy mahogany sleeper car inside-train rhythmic sway + gentle CC0 rain on glass (ZERO freight screech!)
    train_in = ensure_true_stereo(decode_stereo(USC / "inside_train.flac", 0.5, 29.5), 8.5, 0.26)
    train_warm = make_seamless_loop(sos_filter(train_in, "bandpass", [68.0, 2300.0]), 28.0, 3.0)
    rain_cc0 = ensure_true_stereo(decode_stereo(USC / "oga_rain_0.mp3", 0.5, 32.0), 7.0, 0.28)
    rain_glass = make_seamless_loop(sos_filter(rain_cc0, "bandpass", [280.0, 4400.0]), 28.0, 3.0)
    pullman = train_warm * 0.66 + rain_glass * 0.42
    pullman = gentle_rms_leveler(pullman, target_rms_db=-24.0, ceiling_db=-5.5, compress_strength=0.20)
    pullman = make_seamless_loop(pullman, 28.0, 2.2)

    # 2f. velvet_club.mp3 — Plush damped late-night Manhattan penthouse hush (warm twilight window rain mist < 1.5 kHz + velvet room air; ZERO bonfire crackle, ZERO alarm clock!)
    room_air = make_seamless_loop(sos_filter(deep_water, "bandpass", [85.0, 750.0]), 28.0, 3.2) * 0.58
    soft_rain_far = make_seamless_loop(sos_filter(rain_cc0, "bandpass", [220.0, 1650.0]), 28.0, 3.2) * 0.42
    velvet = room_air + soft_rain_far
    velvet = gentle_rms_leveler(velvet, target_rms_db=-26.5, ceiling_db=-7.5, compress_strength=0.15)
    velvet = make_seamless_loop(velvet, 28.0, 2.2)

    # 2g. tension_pulse.mp3 — Keith Strachan inspired 14.0s seamless rhythmic Timpani + hushed Cello breath (60 BPM)
    t_len = int(14.0 * SR)
    tp = np.zeros((t_len, 2), dtype=np.float64)
    timp1 = sos_filter(ensure_true_stereo(decode_stereo(CACHE / "timpani_1.wav", 0.0, 1.3), 5.0, 0.22), "bandpass", [65.0, 950.0])
    timp2 = sos_filter(ensure_true_stereo(decode_stereo(CACHE / "timpani_2.wav", 0.0, 1.3), 5.5, 0.22), "bandpass", [65.0, 950.0])
    cello = sos_filter(ensure_true_stereo(decode_stereo(CACHE / "cello_arco_A2.wav", 0.2, 3.6), 8.0, 0.28), "bandpass", [95.0, 1100.0])
    cello = fade_edges(cello, 450.0, 700.0)
    # Heartbeat-like gentle double-pulse every 2 seconds (7 cycles = exact 14.0s!)
    for beat in range(7):
        t0 = beat * 2.0
        mix_at(tp, timp1, t0, gain=0.62, pan=-0.10)
        mix_at(tp, timp2, t0 + 0.34, gain=0.38, pan=0.10)
        if beat % 2 == 0:
            mix_at(tp, cello, t0 + 0.10, gain=0.18, pan=0.0)
    tp = gentle_rms_leveler(tp, target_rms_db=-23.5, ceiling_db=-5.0, compress_strength=0.15)
    # Exact zero-click boundary
    tp[:128] *= np.linspace(0.0, 1.0, 128)[:, None]
    tp[-128:] *= np.linspace(1.0, 0.0, 128)[:, None]

    # 2h. pullman_rail_pass.mp3 — 2.6s Hollywood Doppler railway station-light pass + rail ka-clack (synced to 7.4s sweep!)
    doppler = ensure_true_stereo(decode_stereo(USC / "train_pass_doppler.flac", 9.0, 3.0), 6.0, 0.25)
    clack = ensure_true_stereo(decode_stereo(USC / "train_wheels_sweetener.flac", 0.1, 2.2), 5.0, 0.24)
    rp_len = int(2.6 * SR)
    rp = np.zeros((rp_len, 2), dtype=np.float64)
    t_env = np.sin(np.linspace(0.0, math.pi, rp_len)) ** 1.4
    # Stereo pan sweep Left -> Right across 2.6s matching passing outside railway signal light
    pan_curve = np.linspace(-0.78, 0.78, rp_len)
    ang = (pan_curve + 1.0) * 0.25 * math.pi
    d_seg = sos_filter(doppler[:rp_len], "bandpass", [110.0, 3400.0])
    d_mono = 0.5 * (d_seg[:, 0] + d_seg[:, 1])
    rp[:, 0] = d_mono * np.cos(ang) * t_env * 0.85
    rp[:, 1] = d_mono * np.sin(ang) * t_env * 0.85
    c_seg = sos_filter(clack[:min(len(clack), int(1.6 * SR))], "bandpass", [140.0, 3600.0])
    mix_at(rp, fade_edges(c_seg, 120.0, 260.0), 0.55, gain=0.42, pan=0.0)
    rp = gentle_rms_leveler(rp, target_rms_db=-22.5, ceiling_db=-4.5, compress_strength=0.10)
    rp = fade_edges(rp, 140.0, 280.0)

    amb_outputs = [
        ("park_bench.mp3", park, 56),
        ("kitchen_morning.mp3", kitchen, 56),
        ("reef.mp3", reef, 56),
        ("conservatory.mp3", conservatory, 56),
        ("pullman_express.mp3", pullman, 56),
        ("velvet_club.mp3", velvet, 56),
        ("tension_pulse.mp3", tp, 64),
        ("pullman_rail_pass.mp3", rp, 96),
    ]
    tot = 0
    for fname, arr, br in amb_outputs:
        sz = write_mp3_stereo(AMB_DIR / fname, arr, bitrate_kbps=br)
        tot += sz
        print(f"  {fname:24s}: {len(arr)/SR:5.1f}s | {sz/1024:6.1f} KB | rms={rms_dbfs(arr):.1f} dB | pk={peak_dbfs(arr):.1f} dB")
    print(f"  TOTAL AMBIENCES (8 stems): {tot / (1024*1024):.2f} MB")


# ---------------------------------------------------------------------------
# 3. Top-Quality Card Shuffles, Decoupled Card/Surface Foley, Chips, UI & Celebrations
# ---------------------------------------------------------------------------

def shape_sfx(stereo: np.ndarray, target_rms_db: float = -20.5, ceiling_db: float = -3.0, fade_in_ms: float = 4.0, fade_out_ms: float = 28.0) -> np.ndarray:
    x = ensure_true_stereo(stereo, delay_ms=4.2, mix=0.20)
    x = fade_edges(x, fade_in_ms, fade_out_ms)
    cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
    x *= db_to_lin(target_rms_db) / cur
    x = soft_limit(x, ceiling_db)
    return x


def build_sfx_and_celebrations() -> None:
    print("\n=== 3. MASTERING TOP-QUALITY SHUFFLES, CARD/SURFACE FOLEY, CHIPS, UI & CELEBRATIONS ===")
    SFX_DIR.mkdir(parents=True, exist_ok=True)

    # Exact WAV files we MUST keep on disk (vite.config.ts SW precache + round2_hardening.test.ts + broadcast_presentation.test.ts)
    KEEP_WAVS = {
        "ui_click.wav",
        "cedar_card_slap_01.wav",
        "cedar_card_slide_01.wav",
        "cedar_book_thump.wav",
        "card_snap_01.wav",
        "card_slide_01.wav",
        "leather_card_slap_01.wav",
        "leather_card_slap_02.wav",
        "leather_card_slide_01.wav",
        "leather_card_slide_02.wav",
        "mascot_peacock.wav",
        "mascot_chameleon.wav",
    }
    for old_wav in SFX_DIR.glob("*.wav"):
        if old_wav.name not in KEEP_WAVS:
            old_wav.unlink()

    CASINO = OGA / "sfx_casino_54" / "extracted" / "Audio"
    CARDS = OGA / "sfx_playing_cards"
    COCKA = OGA / "sfx_card_game" / "extracted" / "cockatrice"

    def save_sfx(stem: str, stereo: np.ndarray, keep_wav: bool = False) -> None:
        if keep_wav:
            sz = write_wav_stereo(SFX_DIR / f"{stem}.wav", stereo)
            (SFX_DIR / f"{stem}.mp3").unlink(missing_ok=True)
            print(f"  [WAV] {stem}.wav: {len(stereo)/SR:.2f}s | {sz/1024:.1f} KB | rms={rms_dbfs(stereo):.1f} dB")
        else:
            sz = write_mp3_stereo(SFX_DIR / f"{stem}.mp3", stereo, bitrate_kbps=128)
            print(f"  [MP3] {stem}.mp3: {len(stereo)/SR:.2f}s | {sz/1024:.1f} KB | rms={rms_dbfs(stereo):.1f} dB")

    # ---- A. REAL CLOSE-MIKED PLAYING CARD SHUFFLING (3 distinct studio takes!) ----
    shuf_bridge = trim_active_segment(decode_stereo(CARDS / "shuffleandbridge.wav"), 0.5, 1.7, 0.02)
    shuf_bridge = sos_filter(shuf_bridge, "highpass", 240.0)
    shuf_bridge = shuf_bridge + 0.22 * sos_filter(shuf_bridge, "bandpass", [2200.0, 6200.0])
    save_sfx("card_riffle_01", shape_sfx(shuf_bridge, -20.5, -2.8, 5.0, 45.0))

    shuf_riff = trim_active_segment(decode_stereo(CARDS / "shuffle.wav"), 0.35, 1.4, 0.02)
    shuf_riff = sos_filter(shuf_riff, "highpass", 240.0)
    shuf_riff = shuf_riff + 0.24 * sos_filter(shuf_riff, "bandpass", [2200.0, 6200.0])
    save_sfx("card_riffle_02", shape_sfx(shuf_riff, -20.5, -2.8, 5.0, 40.0))

    shuf_over = trim_active_segment(decode_stereo(COCKA / "shuffle.wav"), 0.35, 1.4, 0.02)
    shuf_over = sos_filter(shuf_over, "highpass", 240.0)
    save_sfx("card_riffle_03", shape_sfx(shuf_over, -20.5, -2.8, 5.0, 40.0))

    # ---- B. DECOUPLED CLOSE-MIKED LINEN CARDSTOCK SNAPS & SLIDES (> 380 Hz HPF, 5 round-robins!) ----
    def make_cardstock(src: Path, start_s: float = 0.0, dur_s: float = 0.38, pitch: float = 0.0) -> np.ndarray:
        seg = trim_active_segment(decode_stereo(src, start_s, dur_s), 0.06, 0.36, 0.025)
        if abs(pitch) > 0.01:
            seg = pitch_shift(seg, pitch)
        # Strict > 440 Hz HPF so cardstock layer NEVER comb-filters with surface resonance (<1.8 kHz)
        seg = sos_filter(seg, "highpass", 460.0, order=3)
        seg = seg + 0.28 * sos_filter(seg, "bandpass", [2000.0, 5800.0], order=2)
        return shape_sfx(seg, -21.0, -3.0, 3.0, 22.0)

    # 5 distinct crisp real cardstock snaps
    save_sfx("card_snap_01", make_cardstock(COCKA / "playcard.wav", 0.0, 0.35), keep_wav=True)
    save_sfx("card_snap_02", make_cardstock(CARDS / "contact1.wav", 0.0, 0.30))
    save_sfx("card_snap_03", make_cardstock(CASINO / "card-place-1.ogg", 0.0, 0.32))
    save_sfx("card_snap_04", make_cardstock(CASINO / "card-place-2.ogg", 0.0, 0.32))
    save_sfx("card_snap_05", make_cardstock(CASINO / "card-place-3.ogg", 0.0, 0.32))

    # 5 distinct silky crisp cardstock slides
    save_sfx("card_slide_01", make_cardstock(COCKA / "draw.wav", 0.0, 0.36), keep_wav=True)
    save_sfx("card_slide_02", make_cardstock(CARDS / "cut.wav", 0.0, 0.34))
    save_sfx("card_slide_03", make_cardstock(CASINO / "card-slide-1.ogg", 0.0, 0.34))
    save_sfx("card_slide_04", make_cardstock(CASINO / "card-slide-4.ogg", 0.0, 0.34))
    save_sfx("card_slide_05", make_cardstock(USC / "mag_pages.flac", 0.60, 0.32))

    # ---- C. DECOUPLED PHYSICAL TABLE SURFACE IMPACTS (< 1.8 kHz centroid, Hollywood USC Cinema FLACs!) ----
    def make_surface_hit(src: Path, start_s: float, dur_s: float, lp_hz: float, hp_hz: float = 70.0) -> np.ndarray:
        seg = trim_active_segment(decode_stereo(src, start_s, dur_s), 0.07, 0.42, 0.025)
        seg = sos_filter(seg, "bandpass", [hp_hz, lp_hz], order=2)
        return shape_sfx(seg, -21.0, -3.2, 3.0, 30.0)

    # Cedar wood plank (Hollywood USC wood_hollow.flac — clean non-speech knocks!)
    save_sfx("cedar_card_slap_01", make_surface_hit(USC / "wood_hollow.flac", 0.72, 0.38, 1950.0), keep_wav=True)
    save_sfx("cedar_card_slap_02", make_surface_hit(USC / "wood_hollow.flac", 1.75, 0.38, 2100.0))
    save_sfx("cedar_card_slide_01", make_surface_hit(USC / "wood_hollow.flac", 15.10, 0.42, 1850.0, 120.0), keep_wav=True)
    save_sfx("cedar_card_slide_02", make_surface_hit(USC / "wood_hollow.flac", 15.80, 0.42, 1950.0, 120.0))
    save_sfx("cedar_book_thump", make_surface_hit(USC / "wood_hollow.flac", 2.95, 0.48, 1350.0, 55.0), keep_wav=True)

    # Leather inlay (Hollywood USC leather_wood_hits.flac strictly after 2.2s slate — kept as WAV for round2_hardening!)
    save_sfx("leather_card_slap_01", make_surface_hit(USC / "leather_wood_hits.flac", 2.45, 0.38, 1700.0), keep_wav=True)
    save_sfx("leather_card_slap_02", make_surface_hit(USC / "leather_wood_hits.flac", 3.55, 0.38, 1800.0), keep_wav=True)
    save_sfx("leather_card_slide_01", make_surface_hit(USC / "leather_wood_hits.flac", 5.80, 0.40, 1650.0, 120.0), keep_wav=True)
    save_sfx("leather_card_slide_02", make_surface_hit(USC / "leather_wood_hits.flac", 8.05, 0.40, 1650.0, 120.0), keep_wav=True)

    # Linen tablecloth (Hollywood USC heavy_cloth.flac + damped cloth body)
    save_sfx("linen_card_slap_01", make_surface_hit(USC / "heavy_cloth.flac", 1.2, 0.36, 1600.0, 100.0))
    save_sfx("linen_card_slap_02", make_surface_hit(USC / "heavy_cloth.flac", 2.8, 0.36, 1700.0, 100.0))
    save_sfx("linen_card_slide_01", make_surface_hit(USC / "heavy_cloth.flac", 4.5, 0.40, 1550.0, 140.0))
    save_sfx("linen_card_slide_02", make_surface_hit(USC / "heavy_cloth.flac", 6.2, 0.40, 1600.0, 140.0))

    # Polished slate (Aquarium stone — crisp ceramic/slate tap from cup_table surface 2 @ t=10.35s & 12.1s)
    save_sfx("slate_card_slap_01", make_surface_hit(USC / "cup_table.flac", 10.32, 0.32, 2200.0, 110.0))
    save_sfx("slate_card_slap_02", make_surface_hit(USC / "cup_table.flac", 12.05, 0.32, 2300.0, 110.0))
    save_sfx("slate_card_slide_01", make_surface_hit(USC / "mag_pages.flac", 2.15, 0.34, 1750.0, 160.0))
    save_sfx("slate_card_slide_02", make_surface_hit(USC / "mag_pages.flac", 3.45, 0.34, 1750.0, 160.0))

    # Wool baize / felt tap (plush warm low-mid pat)
    save_sfx("felt_tap_01", make_surface_hit(CACHE / "hide_conga_tap1.wav", 0.0, 0.28, 1250.0, 65.0))
    save_sfx("felt_tap_02", make_surface_hit(CACHE / "hide_conga_tap2.wav", 0.0, 0.28, 1320.0, 65.0))

    # ---- D. REAL CLAY POKER CHIPS, BRASS COINS & TABLETOP PROPS ----
    for i in range(1, 5):
        chip = trim_active_segment(decode_stereo(CASINO / f"chips-collide-{i}.ogg"), 0.07, 0.35, 0.02)
        chip = sos_filter(chip, "highpass", 220.0)
        chip = chip + 0.20 * sos_filter(chip, "bandpass", [1800.0, 5600.0])
        save_sfx(f"chip_clink_0{i}", shape_sfx(chip, -20.5, -2.8, 3.0, 25.0))

    # Day-1 Poker pot splash (layered real clay chip stack cascade!)
    splash = np.zeros((int(0.68 * SR), 2), dtype=np.float64)
    for k, fname in enumerate(["chips-handle-1.ogg", "chips-stack-2.ogg", "chips-collide-3.ogg", "chips-stack-5.ogg"]):
        c = trim_active_segment(decode_stereo(CASINO / fname), 0.06, 0.32, 0.02)
        mix_at(splash, ensure_true_stereo(c, 4.0, 0.22), k * 0.062, gain=0.72 - k * 0.08, pan=-0.24 + k * 0.16)
    save_sfx("chip_splash", shape_sfx(splash, -20.8, -6.8, 4.0, 45.0))

    # Brass coin (Hollywood USC metal_coins.flac)
    coin = trim_active_segment(decode_stereo(USC / "metal_coins.flac", 0.15, 0.65), 0.10, 0.60, 0.02)
    coin = sos_filter(coin, "bandpass", [380.0, 8200.0])
    save_sfx("brass_coin", shape_sfx(coin, -20.2, -3.0, 4.0, 45.0))

    # Tuck box open (real card-pack open + Hollywood wooden drawer slide!)
    pack_open = ensure_true_stereo(decode_stereo(CASINO / "cards-pack-open-1.ogg"), 4.0, 0.22)
    drawer = ensure_true_stereo(decode_stereo(USC / "drawer_close.flac", 1.8, 0.55), 5.0, 0.20)
    box_buf = np.zeros((int(0.55 * SR), 2), dtype=np.float64)
    mix_at(box_buf, sos_filter(drawer, "bandpass", [120.0, 2600.0]), 0.0, gain=0.58)
    mix_at(box_buf, sos_filter(pack_open, "highpass", 420.0), 0.08, gain=0.72)
    save_sfx("leather_box_open", shape_sfx(box_buf, -20.5, -3.0, 5.0, 45.0))

    # Pond splash (soft natural water plop from gentle_river/slow_river)
    for idx, off in [(1, 2.2), (2, 8.6)]:
        plop = trim_active_segment(decode_stereo(USC / "slow_river.flac", off, 0.42), 0.12, 0.38, 0.02)
        plop = sos_filter(plop, "bandpass", [200.0, 3800.0])
        save_sfx(f"pond_splash_0{idx}", shape_sfx(plop, -21.0, -3.2, 8.0, 60.0))

    # Scorepad pencil & eraser
    pencil = trim_active_segment(decode_stereo(USC / "mag_pages.flac", 4.6, 0.36), 0.10, 0.34, 0.02)
    pencil = sos_filter(pencil, "bandpass", [1200.0, 6800.0])
    save_sfx("scorepad_pencil", shape_sfx(pencil, -21.2, -3.2, 6.0, 35.0))

    eraser = trim_active_segment(decode_stereo(USC / "heavy_cloth.flac", 3.4, 0.34), 0.10, 0.32, 0.02)
    eraser = sos_filter(eraser, "bandpass", [300.0, 2600.0])
    save_sfx("eraser_undo", shape_sfx(eraser, -21.2, -3.2, 8.0, 40.0))

    # ---- E. APPLE DESIGN AWARD MENU & UI TACTILE FOLEY ----
    # ui_click.wav (retained WAV — warm wood/brass tactile detent, zero harsh digital pop!)
    wood_detent = trim_active_segment(decode_stereo(CACHE / "wood_clave_1.wav", 0.0, 0.12), 0.055, 0.095, 0.02)
    card_kiss = trim_active_segment(decode_stereo(CARDS / "contact1.wav", 0.0, 0.08), 0.04, 0.075, 0.02)
    ui_buf = np.zeros((int(0.085 * SR), 2), dtype=np.float64)
    mix_at(ui_buf, sos_filter(ensure_true_stereo(wood_detent, 3.0, 0.22), "bandpass", [500.0, 4600.0]), 0.0, gain=0.72)
    mix_at(ui_buf, sos_filter(ensure_true_stereo(card_kiss, 2.5, 0.22), "highpass", 1200.0), 0.004, gain=0.45)
    save_sfx("ui_click", shape_sfx(ui_buf, -21.5, -3.5, 2.0, 18.0), keep_wav=True)

    # Silk-glass tray open / close & tactile toggle snap
    tray_open = trim_active_segment(decode_stereo(CASINO / "card-fan-1.ogg", 0.0, 0.28), 0.08, 0.26, 0.02)
    tray_open = sos_filter(tray_open, "bandpass", [600.0, 5600.0])
    save_sfx("ui_tray_open", shape_sfx(tray_open, -22.0, -3.5, 6.0, 45.0))

    tray_close = trim_active_segment(decode_stereo(CASINO / "card-fan-2.ogg", 0.0, 0.24), 0.08, 0.22, 0.02)
    tray_close = pitch_shift(sos_filter(tray_close, "bandpass", [400.0, 4000.0]), -3.0)
    save_sfx("ui_tray_close", shape_sfx(tray_close, -22.2, -3.5, 5.0, 40.0))

    tog = trim_active_segment(decode_stereo(CASINO / "chip-lay-1.ogg", 0.0, 0.14), 0.055, 0.12, 0.02)
    tog = sos_filter(tog, "bandpass", [700.0, 6200.0])
    save_sfx("ui_toggle_snap", shape_sfx(tog, -21.2, -3.5, 2.0, 20.0))

    # ---- F. LUSH, JOYFUL ACOUSTIC CELEBRATIONS & MASCOT SIGNATURE CHIMES (VSCO-2-CE STUDIO SAMPLES!) ----
    harp_c5 = ensure_true_stereo(decode_stereo(CACHE / "harp_C5.wav", 0.0, 1.4), 5.0, 0.24)
    harp_e5 = ensure_true_stereo(decode_stereo(CACHE / "harp_E5.wav", 0.0, 1.4), 5.0, 0.24)
    harp_f4 = ensure_true_stereo(decode_stereo(CACHE / "harp_F4.wav", 0.0, 1.4), 5.0, 0.24)
    harp_a4 = ensure_true_stereo(decode_stereo(CACHE / "harp_A4.wav", 0.0, 1.4), 5.0, 0.24)
    harp_b5 = ensure_true_stereo(decode_stereo(CACHE / "harp_B5.wav", 0.0, 1.2), 5.0, 0.24)
    harp_d6 = ensure_true_stereo(decode_stereo(CACHE / "harp_D6.wav", 0.0, 1.2), 5.0, 0.24)
    mar_c4 = ensure_true_stereo(decode_stereo(CACHE / "marimba_C4.wav", 0.0, 0.9), 4.5, 0.22)
    mar_g4 = ensure_true_stereo(decode_stereo(CACHE / "marimba_G4.wav", 0.0, 0.9), 4.5, 0.22)
    mar_b4 = ensure_true_stereo(decode_stereo(CACHE / "marimba_B4.wav", 0.0, 0.9), 4.5, 0.22)
    mar_f5 = ensure_true_stereo(decode_stereo(CACHE / "marimba_F5.wav", 0.0, 0.9), 4.5, 0.22)
    glock_g4 = ensure_true_stereo(decode_stereo(CACHE / "glock_G4.wav", 0.0, 1.2), 5.0, 0.26)
    glock_c5 = ensure_true_stereo(decode_stereo(CACHE / "glock_C5.wav", 0.0, 1.2), 5.0, 0.26)
    glock_g5 = ensure_true_stereo(decode_stereo(CACHE / "glock_G5.wav", 0.0, 1.2), 5.0, 0.26)
    bell_tree = ensure_true_stereo(decode_stereo(CACHE / "bell_tree_1.wav", 0.0, 1.6), 6.0, 0.30)
    vpizz_a4 = ensure_true_stereo(decode_stereo(CACHE / "violin_pizz_A4.wav", 0.0, 0.7), 4.5, 0.22)
    vpizz_c4 = ensure_true_stereo(decode_stereo(CACHE / "violin_pizz_C4.wav", 0.0, 0.7), 4.5, 0.22)
    cpizz_c3 = ensure_true_stereo(decode_stereo(CACHE / "cello_pizz_C3.wav", 0.0, 0.8), 5.0, 0.24)
    cpizz_a2 = ensure_true_stereo(decode_stereo(CACHE / "cello_pizz_A2.wav", 0.0, 0.8), 5.0, 0.24)
    flute_c5 = ensure_true_stereo(decode_stereo(CACHE / "flute_C5.wav", 0.0, 0.8), 5.0, 0.24)
    clar_bb3 = ensure_true_stereo(decode_stereo(CACHE / "clar_stac_Bb3.wav", 0.0, 0.5), 4.5, 0.22)
    horn_d4 = ensure_true_stereo(decode_stereo(CACHE / "horn_mute_D4.wav", 0.0, 0.8), 5.0, 0.24)
    tamb = ensure_true_stereo(decode_stereo(CACHE / "tamb_shake.wav", 0.0, 0.5), 4.5, 0.25)

    def finish_stinger(buf: np.ndarray, rms_target: float = -20.0) -> np.ndarray:
        buf = sos_filter(buf, "highpass", 110.0)
        buf = sos_filter(buf, "lowpass", 11500.0)
        return shape_sfx(buf, rms_target, -2.8, 6.0, 110.0)

    # 1. win_ceremony.mp3 — Lush, joyful, sparkling $29.99 Celebration Fanfare! (Nukes the 4 dusty piano chords!)
    win_c = np.zeros((int(2.15 * SR), 2), dtype=np.float64)
    mix_at(win_c, mar_c4, 0.00, gain=0.65, pan=-0.20)
    mix_at(win_c, harp_c5, 0.03, gain=0.72, pan=-0.28)
    mix_at(win_c, mar_g4, 0.11, gain=0.68, pan=0.14)
    mix_at(win_c, harp_e5, 0.14, gain=0.76, pan=0.22)
    mix_at(win_c, pitch_shift(harp_e5, 3.0), 0.25, gain=0.80, pan=-0.16)  # G5
    mix_at(win_c, glock_c5, 0.34, gain=0.58, pan=0.18)
    mix_at(win_c, pitch_shift(harp_c5, 12.0), 0.38, gain=0.82, pan=0.0)   # C6 radiant tonic
    mix_at(win_c, glock_g5, 0.44, gain=0.52, pan=-0.22)
    mix_at(win_c, fade_edges(bell_tree[:int(1.25 * SR)], 40.0, 320.0), 0.36, gain=0.34, pan=0.10)
    mix_at(win_c, fade_edges(tamb[:int(0.32 * SR)], 15.0, 120.0), 0.34, gain=0.22, pan=-0.15)
    save_sfx("win_ceremony", finish_stinger(win_c, -19.8))

    # 2. cap_fanfare.mp3 — Radiant triumphant 4-note rising marimba + harp + glock shimmer
    cap_f = np.zeros((int(1.65 * SR), 2), dtype=np.float64)
    mix_at(cap_f, mar_g4, 0.00, gain=0.68, pan=-0.22)
    mix_at(cap_f, harp_a4, 0.09, gain=0.72, pan=0.16)
    mix_at(cap_f, harp_c5, 0.18, gain=0.76, pan=-0.12)
    mix_at(cap_f, glock_c5, 0.28, gain=0.62, pan=0.20)
    mix_at(cap_f, harp_e5, 0.30, gain=0.80, pan=0.0)
    mix_at(cap_f, fade_edges(bell_tree[:int(0.95 * SR)], 30.0, 260.0), 0.28, gain=0.30, pan=0.08)
    save_sfx("cap_fanfare", finish_stinger(cap_f, -19.8))

    # 3. hook_win.mp3 — Crisp rewarding ascending warm F-A-C-F marimba + harp chime
    hw = np.zeros((int(1.15 * SR), 2), dtype=np.float64)
    mix_at(hw, harp_f4, 0.00, gain=0.70, pan=-0.20)
    mix_at(hw, harp_a4, 0.08, gain=0.74, pan=0.15)
    mix_at(hw, harp_c5, 0.16, gain=0.78, pan=-0.10)
    mix_at(hw, glock_c5, 0.22, gain=0.52, pan=0.18)
    mix_at(hw, mar_f5, 0.24, gain=0.66, pan=0.0)
    save_sfx("hook_win", finish_stinger(hw, -20.0))

    # 4. trio_chime.mp3 — Crisp sparkling 3-note meld/book sparkle
    tc = np.zeros((int(0.95 * SR), 2), dtype=np.float64)
    mix_at(tc, mar_g4, 0.00, gain=0.68, pan=-0.22)
    mix_at(tc, mar_b4, 0.08, gain=0.72, pan=0.18)
    mix_at(tc, glock_g5, 0.16, gain=0.56, pan=0.0)
    mix_at(tc, harp_d6, 0.18, gain=0.62, pan=-0.12)
    save_sfx("trio_chime", finish_stinger(tc, -20.0))

    # 5. loupe_chime.mp3 — Delicate jewel-box inspection glint
    lc = np.zeros((int(0.75 * SR), 2), dtype=np.float64)
    mix_at(lc, glock_g4, 0.00, gain=0.58, pan=-0.15)
    mix_at(lc, harp_b5, 0.07, gain=0.66, pan=0.15)
    save_sfx("loupe_chime", finish_stinger(lc, -20.2))

    # 6. hook_call.mp3 & hook_miss.mp3
    hc = np.zeros((int(0.65 * SR), 2), dtype=np.float64)
    mix_at(hc, mar_c4, 0.00, gain=0.72, pan=-0.12)
    mix_at(hc, vpizz_a4, 0.09, gain=0.64, pan=0.14)
    save_sfx("hook_call", finish_stinger(hc, -20.2))

    hm = np.zeros((int(0.65 * SR), 2), dtype=np.float64)
    mix_at(hm, cpizz_c3, 0.00, gain=0.68, pan=-0.10)
    mix_at(hm, cpizz_a2, 0.13, gain=0.64, pan=0.10)
    save_sfx("hook_miss", finish_stinger(hm, -20.4))

    # 7. 8 Mascot Chamber Chimes (MP3s; peacock & chameleon stay WAV in generate-voice-foley.py)
    mascot_recipes = {
        "mascot_mochi": [(harp_e5, 0.0, 0.72, -0.15), (glock_c5, 0.10, 0.52, 0.18)],
        "mascot_barnaby": [(mar_c4, 0.0, 0.74, -0.14), (mar_g4, 0.10, 0.72, 0.16)],
        "mascot_vesper": [(cpizz_a2, 0.0, 0.70, -0.10), (harp_a4, 0.11, 0.68, 0.14)],
        "mascot_pip": [(glock_g4, 0.0, 0.62, -0.18), (glock_c5, 0.09, 0.65, 0.18), (flute_c5[:int(0.32 * SR)], 0.16, 0.35, 0.0)],
        "mascot_aldous": [(cpizz_c3, 0.0, 0.74, -0.12), (horn_d4[:int(0.36 * SR)], 0.10, 0.56, 0.12)],
        "mascot_bramwell": [(vpizz_c4, 0.0, 0.72, -0.18), (vpizz_a4, 0.10, 0.72, 0.18)],
        "mascot_rocco": [(harp_f4, 0.0, 0.70, -0.12), (harp_a4, 0.12, 0.68, 0.12)],
        "mascot_clover": [(clar_bb3, 0.0, 0.66, -0.16), (mar_f5, 0.09, 0.68, 0.16)],
    }
    for name, layers in mascot_recipes.items():
        buf = np.zeros((int(0.88 * SR), 2), dtype=np.float64)
        for clip, dt, g, pan in layers:
            mix_at(buf, clip, dt, gain=g, pan=pan)
        save_sfx(name, finish_stinger(buf, -20.0))


def main() -> None:
    if "--polish" in sys.argv:
        # Re-render track_01 + all 8 ambiences cleanly
        build_ambiences()
        raw = decode_stereo(OGA / "skyway_guitar.ogg", start_sec=3.15, duration_sec=36.0)
        end_idx = find_cadence_end(raw, 29.0, 33.5)
        seg = raw[:end_idx].copy()
        seg = sos_filter(seg, "highpass", 52.0, order=2)
        seg = sos_filter(seg, "lowpass", 13800.0, order=2)
        seg = seg + 0.14 * sos_filter(seg, "bandpass", [1100.0, 3800.0], order=2)
        seg = seg - 0.18 * sos_filter(seg, "bandpass", [90.0, 220.0], order=2)
        seg = ensure_true_stereo(seg, delay_ms=6.5, mix=0.18)
        seg = gentle_rms_leveler(seg, target_rms_db=-20.5, ceiling_db=-3.3, compress_strength=0.32)
        seg = fade_edges(seg, fade_in_ms=140.0, fade_out_ms=1350.0)
        sz = write_mp3_stereo(MUSIC_DIR / "track_01.mp3", seg, bitrate_kbps=76)
        if sz > 316 * 1024:
            sz = write_mp3_stereo(MUSIC_DIR / "track_01.mp3", seg, bitrate_kbps=68)
        print(f"  Polished track_01.mp3: {len(seg)/SR:.1f}s | {sz/1024:.1f} KB")
        return
    if "--sfx-only" not in sys.argv:
        build_music_tracks()
        build_ambiences()
    build_sfx_and_celebrations()
    # Report exact payload size
    total = sum(p.stat().st_size for p in AUDIO_DIR.rglob("*") if p.is_file())
    print(f"\n=== master-chamber-audio.py COMPLETE! Current public/audio/ size: {total/(1024*1024):.2f} MB ===")


if __name__ == "__main__":
    main()
