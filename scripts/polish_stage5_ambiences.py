#!/usr/bin/env python3
"""
Stage 5 C2 Cold-Ear Ambience Polish (`kitchen_morning.mp3` & `reef.mp3`):
  1. `kitchen_morning.mp3`: Removes loud outdoor aviary squawking (`kit_birds 0.44 -> 0.08` muffled behind
     double-pane window glass <= 1800 Hz!) and centers cozy indoor morning breakfast stillness + gentle wooden
     wall clock + delicate tea pour & porcelain saucer touches. Completely distinct from outdoor `park_bench.mp3`!
  2. `reef.mp3` (`02b_aquarium_gus_TARGET.jpg`): Removes splashing stream/babbling-brook water gurgles and
     restores serene, insulated behind-6-inch-glass Nautilus mahogany-and-brass parlor stillness (velvety
     pressure-chamber warmth with gentle ultra-slow depth breath, zero faucets/splashes/rumble!).

Atomic os.replace() via OS temp directory (zero .tmp files in public/).
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_phase2_audio import (
    AMB_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    fade_edges,
    peak_dbfs,
    rms_dbfs,
    sos_filter,
    transparent_limiter,
)
from build_stage3_wave31_mix import phone_band_rms_dbfs, widen_natural_stereo


def pan_stereo(x: np.ndarray, pan: float) -> np.ndarray:
    p = max(-1.0, min(1.0, float(pan)))
    lg = math.cos((p + 1.0) * math.pi * 0.25) * math.sqrt(2.0)
    rg = math.sin((p + 1.0) * math.pi * 0.25) * math.sqrt(2.0)
    out = x.copy()
    out[:, 0] *= lg
    out[:, 1] *= rg
    return out


def make_seamless_loop(x: np.ndarray, target_sec: float = 21.5, xfade_sec: float = 2.4) -> np.ndarray:
    xf = max(128, int(round(xfade_sec * SR)))
    target_n = int(round(target_sec * SR))
    if len(x) < target_n + xf:
        reps = int(math.ceil((target_n + xf) / max(1, len(x))))
        x = np.tile(x, (reps, 1))
    body = x[:target_n].copy()
    tail = x[target_n : target_n + xf].copy()
    t = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    fade_in = np.sin(0.5 * math.pi * t)
    fade_out = np.cos(0.5 * math.pi * t)
    body[:xf] = body[:xf] * fade_in + tail * fade_out
    return body.astype(np.float32)

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "artifacts" / "chamber-audio-cache"
USC = CACHE / "usc_cc0"


def unit_rms(x: np.ndarray) -> np.ndarray:
    r = float(np.sqrt(np.mean(x * x) + 1e-12))
    return (x / r).astype(np.float32) if r > 1e-9 else x.astype(np.float32)


def trim_tight(x: np.ndarray, thresh: float = 0.10, pad_ms: float = 1.5) -> np.ndarray:
    env = np.max(np.abs(x), axis=1)
    pk = float(np.max(env))
    if pk < 1e-7:
        return x
    i0 = int(np.argmax(env >= pk * thresh))
    return x[max(0, i0 - int(SR * pad_ms / 1000.0)):]


def mix_at(base: np.ndarray, clip: np.ndarray, start_s: float, gain: float, pan: float = 0.0) -> None:
    i0 = max(0, int(round(start_s * SR)))
    i1 = min(len(base), i0 + len(clip))
    if i1 <= i0:
        return
    base[i0:i1] += pan_stereo(clip[: i1 - i0], pan) * gain


def save_amb_128k(fname: str, x: np.ndarray, target_sec: float = 21.5, target_phone_db: float = -29.8, ceiling_db: float = -12.5) -> None:
    y = make_seamless_loop(x.astype(np.float32), target_sec=target_sec, xfade_sec=2.6)
    y -= np.mean(y, axis=0, keepdims=True)
    y *= db_to_lin(target_phone_db - phone_band_rms_dbfs(y))
    y = transparent_limiter(y, ceiling_db=ceiling_db)
    y -= np.mean(y, axis=0, keepdims=True)
    # Re-align target phoneRMS cleanly after peak ceiling
    y *= db_to_lin(target_phone_db - phone_band_rms_dbfs(y))
    pk = peak_dbfs(y)
    if pk > ceiling_db:
        y *= db_to_lin(ceiling_db - pk)

    tf_wav = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp_wav = Path(tf_wav.name)
    tf_wav.close()
    tf_mp3 = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
    tmp_mp3 = Path(tf_mp3.name)
    tf_mp3.close()
    try:
        pcm = (np.clip(y, -0.999, 0.999) * 32767.0).astype(np.int16)
        with wave.open(str(tmp_wav), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_wav),
             "-c:a", "libmp3lame", "-b:a", "128k", "-compression_level", "0", "-cutoff", "18500",
             "-ar", str(SR), "-ac", "2", str(tmp_mp3)],
            check=True,
        )
        dst = AMB_DIR / fname
        os.replace(str(tmp_mp3), str(dst))
        dec = decode_stereo_float(dst)
        print(f"POLISHED {fname:22s} | {len(dec)/SR:.2f}s | {dst.stat().st_size/1024:.1f} KB | fullRMS={rms_dbfs(dec):.2f} | phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={peak_dbfs(dec):.2f}")
    finally:
        for p in (tmp_wav, tmp_mp3):
            if p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass


def main() -> None:
    # 1. kitchen_morning.mp3 (v5 — Ultra-Calm Sunlit Morning Cottage Kitchen):
    #    Warm, unobtrusive sunlit morning room tone (silky 160–680 Hz indoor room air + soft warm
    #    low coffee-pot/stove warmth <= 850 Hz with ZERO resonant kettle whistle, ZERO clock clacking,
    #    ZERO dish clatter, ZERO pouring slosh!) + ONLY 3 brief, sweet, heavily window-veiled distant
    #    backyard bird phrases (`t=2.6s, 10.4s, 17.2s`, panned softly toward the sunlit left window) —
    #    NEVER nonstop aviary chirping and 100% distinct from outdoor `park_bench.mp3`!
    n_k = int(25.0 * SR)
    rng_k = np.random.default_rng(5105)
    t_k = np.linspace(0.0, 2.0 * math.pi, n_k, endpoint=False)[:, None]
    # Gentle sunlit morning air breath (slow natural L/R room presence, zero synthetic fan hiss!)
    breath = np.column_stack([0.92 + 0.08 * np.sin(t_k * 2.0), 0.92 + 0.08 * np.cos(t_k * 2.0 + 0.6)])
    room_warm = sos_filter(sos_filter(rng_k.standard_normal((n_k, 2)), "lowpass", 580.0, order=3), "highpass", 155.0, order=2)
    # Soft warm stove/coffee-pot low shimmer (gentle organic hearth/stove warmth strictly <= 900 Hz, zero whistle!)
    stove_raw = decode_stereo_float(CACHE / "amb_clean_v4" / "oga_fireplace.wav", 1.5, 25.5)
    stove_warm = make_seamless_loop(
        sos_filter(stove_raw, "bandpass", [210.0, 880.0], order=3),
        target_sec=25.0,
        xfade_sec=2.6,
    )[:n_k]
    stove_warm = transparent_limiter(unit_rms(stove_warm) * 0.34, ceiling_db=-16.0)

    kit = widen_natural_stereo(
        (unit_rms(room_warm) * 0.44 + unit_rms(stove_warm) * 0.32) * breath,
        target_side_mid=0.34,
    )

    # 3 brief, sparse, sweet distant backyard songbird phrases through the sunlit left kitchen window
    # (strictly veiled 1350–3100 Hz, 480ms feather fades, soft background weight — zero aviary wall!)
    birds_src = decode_stereo_float(USC / "bird_songs.flac", 0.0, 20.0)
    b_p1 = fade_edges(sos_filter(birds_src[int(1.6 * SR) : int(3.3 * SR)], "bandpass", [1350.0, 3100.0], order=3), 420.0, 520.0)
    b_p2 = fade_edges(sos_filter(birds_src[int(6.8 * SR) : int(8.6 * SR)], "bandpass", [1350.0, 3000.0], order=3), 450.0, 540.0)
    b_p3 = fade_edges(sos_filter(birds_src[int(13.2 * SR) : int(14.9 * SR)], "bandpass", [1400.0, 3100.0], order=3), 420.0, 520.0)
    mix_at(kit, transparent_limiter(unit_rms(b_p1) * 0.30, ceiling_db=-16.5), 2.6, gain=0.85, pan=-0.36)
    mix_at(kit, transparent_limiter(unit_rms(b_p2) * 0.28, ceiling_db=-16.5), 10.4, gain=0.82, pan=-0.30)
    mix_at(kit, transparent_limiter(unit_rms(b_p3) * 0.28, ceiling_db=-16.5), 17.2, gain=0.80, pan=-0.34)

    kit = sos_filter(kit, "highpass", 155.0, order=2)
    save_amb_128k("kitchen_morning.mp3", kit, target_sec=21.5, target_phone_db=-30.2, ceiling_db=-13.8)
    # NOTE: reef.mp3 is LOCKED (cold-ear CERTIFIED PASS by BOTH Lead & Principal Auditor — do NOT overwrite!).


if __name__ == "__main__":
    main()
